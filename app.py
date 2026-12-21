"""Devin Voice Bridge — FastAPI backend on 127.0.0.1:8765.

Async job queue: POST /api/send returns a job id; the phone polls it.
This survives Cloudflare's ~100s proxy timeout and lets you queue a
follow-up while Devin is still working.
"""

import os
import queue
import re
import shutil
import sys
import threading
import time
import uuid

# pythonw has no console: sys.stdout/sys.stderr are None and any write
# (logging, tracebacks, print) can kill the process with no diagnostics.
# Point them at bridge.log before anything else can write/fail.
if sys.stderr is None:
    _log = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "bridge.log"), "a", buffering=1)
    sys.stderr = _log
    if sys.stdout is None:
        sys.stdout = _log
elif sys.stdout is None:
    sys.stdout = open(os.devnull, "w")

# The bridge must run as the signed-in user: devin CLI credentials live in
# the user profile (%APPDATA%\devin\credentials.toml). A service account
# (SYSTEM etc.) makes a "healthy" bridge where models/sends silently fail —
# refuse to start so the failure is visible instead of zombie-alive.
import getpass

if getpass.getuser().lower() in ("system", "local service", "network service"):
    sys.stderr.write(
        "devin-voice-bridge must run as a real user (devin CLI creds live in "
        "the user profile) - refusing to run as a service account. Launch via "
        "the DevinVoiceBridge scheduled task, not directly.\n"
    )
    sys.exit(1)

import uvicorn
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from urllib.parse import quote

import devin_runner as runner
import devin_usage as usage
import state_store as store
import turn_control

_HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(_HERE, "static")
ATTACH_DIR = os.path.join(_HERE, "attachments")
ATTACH_MAX = 12 * 1024 * 1024
ATTACH_ID_RE = re.compile(r"^[a-f0-9]{16}$")
ATTACH_EXTS = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}
PROJECTS_ROOT = os.environ.get("DEVIN_BRIDGE_PROJECTS", r"C:\Projects")

app = FastAPI(title="Devin Voice Bridge")

_jobs = {}          # id -> {status, text, spoken, error, started, done_at}
_jobs_lock = threading.Lock()
_controls = {}      # id -> TurnControl for the queued/running devin process
_controls_lock = threading.Lock()
_queue = queue.Queue()
_worker_started = False
_started = time.time()


def _set_job(jid, **kw):
    with _jobs_lock:
        _jobs[jid].update(kw)


def _worker():
    while True:
        jid, text, mode, model, workspace, session_id, control, chat_id = _queue.get()
        try:
            if control.cancelled():
                _set_job(jid, status="cancelled", error="Stopped.")
                continue
            _set_job(jid, status="running")
            try:
                prompt = runner.build_prompt(text, mode)
                res = runner.run_turn(
                    prompt,
                    cwd=workspace,
                    session_id=session_id,
                    mode=mode,
                    model=model,
                    control=control,
                )
                if res["ok"]:
                    reply = res["text"]
                    if not session_id:
                        sid = runner.latest_session_id(workspace)
                        if sid:
                            store.set_chat(chat_id, session_id=sid)
                    spoken = runner.extract_spoken(reply)
                    store.append_msg("devin", reply, chat_id)
                    store.set_chat(chat_id, last_spoken=spoken)
                    _set_job(jid, status="done", text=reply, spoken=spoken)
                elif res.get("cancelled"):
                    _set_job(jid, status="cancelled", error=res["error"])
                else:
                    store.append_msg("devin", "⚠ " + res["error"], chat_id)
                    _set_job(jid, status="error", error=res["error"])
            except Exception as exc:  # never let the worker die
                _set_job(jid, status="error", error=str(exc))
        finally:
            with _controls_lock:
                _controls.pop(jid, None)
            _set_job(jid, done_at=time.time())
            _queue.task_done()


def _ensure_worker():
    global _worker_started
    if not _worker_started:
        threading.Thread(target=_worker, daemon=True).start()
        _worker_started = True


def _busy():
    with _jobs_lock:
        return any(j["status"] in ("queued", "running") for j in _jobs.values())


def _pending_jobs():
    with _jobs_lock:
        out = []
        for j in _jobs.values():
            if j["status"] not in ("queued", "running"):
                continue
            row = {
                "id": j["id"],
                "status": j["status"],
                "started": j["started"],
                "chat": j.get("chat"),
            }
            if j["status"] == "running":
                row["activity"] = runner.session_activity(j.get("session_id"))
            out.append(row)
        return out


def list_workspaces():
    """Subdirs of the projects root and one level deeper (e.g. MyPC\\MyProject)."""
    found = []
    try:
        for top in sorted(os.listdir(PROJECTS_ROOT)):
            tp = os.path.join(PROJECTS_ROOT, top)
            if not os.path.isdir(tp) or top.startswith("."):
                continue
            found.append(tp)
            try:
                for sub in sorted(os.listdir(tp)):
                    sp = os.path.join(tp, sub)
                    if os.path.isdir(sp) and not sub.startswith("."):
                        found.append(sp)
            except OSError:
                pass
    except OSError:
        pass
    cur = store.get("workspace")
    if cur and cur not in found:
        found.insert(0, cur)
    return found


class AttachmentBody(BaseModel):
    id: str
    name: str = ""


class SendBody(BaseModel):
    text: str = ""
    chat: str = ""
    interrupt: bool = False
    attachments: list[AttachmentBody] = []


class ChatBody(BaseModel):
    id: str = ""
    title: str = ""


class PathBody(BaseModel):
    path: str


class ModeBody(BaseModel):
    mode: str


class ModelBody(BaseModel):
    model: str


class LogBody(BaseModel):
    line: str = ""


@app.get("/api/health")
def api_health():
    return {"ok": True, "busy": _busy()}


def _log_tail(max_lines=25):
    """Last lines of bridge.log — the phone's only window into bridge-side
    errors (tracebacks, runner failures) for the diagnose sheet."""
    path = os.path.join(_HERE, "bridge.log")
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            f.seek(max(0, f.tell() - 65536))
            tail = f.read().decode("utf-8", errors="replace")
        return [l for l in tail.splitlines() if l.strip()][-max_lines:]
    except Exception:
        return []


def _ensure_attach_dir():
    os.makedirs(ATTACH_DIR, exist_ok=True)


def _image_sig(data):
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif", "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp", "image/webp"
    return None, None


def _find_attachment(aid):
    if not ATTACH_ID_RE.match(aid or "") or not os.path.isdir(ATTACH_DIR):
        return None
    for name in os.listdir(ATTACH_DIR):
        if not name.startswith(aid + "."):
            continue
        ext = os.path.splitext(name)[1].lower()
        mime = ATTACH_EXTS.get(ext)
        if not mime:
            continue
        path = os.path.join(ATTACH_DIR, name)
        if os.path.isfile(path):
            return {
                "id": aid,
                "path": path,
                "mime": mime,
                "size": os.path.getsize(path),
            }
    return None


def _clean_attach_name(name, fallback):
    name = (name or fallback or "image").replace("\\", "/").split("/")[-1].strip()
    return (name or fallback or "image")[:120]


def _resolve_attachments(items):
    items = list(items or [])
    if len(items) > 8:
        raise HTTPException(status_code=400, detail="Attach no more than 8 images.")
    out = []
    for item in items:
        found = _find_attachment(item.id)
        if not found:
            raise HTTPException(status_code=400, detail="Attachment is missing — attach it again.")
        out.append({**found, "name": _clean_attach_name(item.name, "image")})
    return out


def _store_image(data, filename):
    """Validate magic bytes and save one image under attachments/. Returns
    the metadata the client needs to reference it on send."""
    _ensure_attach_dir()
    ext, mime = _image_sig(data)
    if not ext:
        raise HTTPException(status_code=400, detail="Only PNG, JPEG, WebP, or GIF images can be attached.")
    aid = uuid.uuid4().hex[:16]
    path = os.path.join(ATTACH_DIR, aid + ext)
    with open(path, "wb") as fh:
        fh.write(data)
    name = _clean_attach_name(filename, "screenshot" + ext)
    return {
        "id": aid,
        "name": name,
        "path": path,
        "size": len(data),
        "mime": mime,
        "url": "api/attachments/" + aid,
    }


def _share_prefix(request):
    """The portal proxies /devin/* here with x-forwarded-prefix=/devin; the
    standalone subdomain has no prefix. Share-target redirects must land
    back on the app view under whichever mount served the POST."""
    try:
        return (request.headers.get("x-forwarded-prefix") or "").rstrip("/")
    except Exception:
        return ""


def _share_redirect(request, **params):
    qs = "&".join(f"{k}={quote(str(v), safe='')}" for k, v in params.items())
    return RedirectResponse(f"{_share_prefix(request)}/?{qs}", status_code=303)


@app.get("/api/diagnose")
def api_diagnose():
    """What the bridge sees right now, structured for the phone's
    'What's happening' sheet — explain a stuck-looking state instead of
    leaving the UI silent."""
    exe = runner.find_devin()
    ws = store.get("workspace") or ""
    jobs = _pending_jobs()
    # A fresh chat's turn has no session_id until the first reply lands,
    # so its activity row is blind. The newest write anywhere in the CLI
    # DB still proves whether Devin itself is alive.
    latest = None
    if any(j["status"] == "running" and not j.get("activity") for j in jobs):
        latest = runner.latest_activity()
    return {
        "ok": True,
        "uptime": int(time.time() - _started),
        "busy": _busy(),
        "pending": jobs,
        "latest_cli_activity": latest,
        "devin_exe": exe,
        "devin_exe_exists": os.path.exists(exe) or bool(shutil.which(exe)),
        "workspace": ws,
        "workspace_exists": os.path.isdir(ws) if ws else False,
        "sessions_db_exists": os.path.exists(runner.SESSIONS_DB),
        "log_tail": _log_tail(),
    }


@app.post("/api/shutdown")
def api_shutdown():
    """Graceful self-exit. Lets a restart stop this process over HTTP — no
    OS kill rights needed, which matters when the old instance is owned by
    SYSTEM or another account."""
    threading.Timer(0.5, os._exit, args=(0,)).start()
    return {"ok": True, "stopping": True}


@app.get("/api/state")
def api_state(chat: str = ""):
    snap = store.snapshot(chat or None)
    snap.update(
        model=store.get("model") or runner.MODEL,
        model_label=runner.MODEL_LABEL,
        busy=_busy(),
        pending=_pending_jobs(),
    )
    return snap


@app.get("/api/usage")
def api_usage(fresh: int = 0):
    """Account quota/plan for the corner pill + Usage info sheet.
    ?fresh=1 bypasses the 60s cache (sheet open / manual refresh)."""
    try:
        return usage.get_usage(force=bool(fresh))
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


@app.get("/api/workspaces")
def api_workspaces():
    return {"workspaces": list_workspaces(), "current": store.get("workspace")}


@app.post("/api/attachments")
async def api_attachment_upload(file: UploadFile = File(...)):
    """Store one image for the next send. The file is validated by magic
    bytes (PNG/JPEG/WebP/GIF only) — the browser's MIME type is not trusted."""
    data = await file.read(ATTACH_MAX + 1)
    if len(data) > ATTACH_MAX:
        raise HTTPException(status_code=413, detail="Image is too large (12 MB max).")
    return _store_image(data, file.filename)


@app.get("/api/attachments/{aid}")
def api_attachment_file(aid: str):
    found = _find_attachment(aid)
    if not found:
        raise HTTPException(status_code=404, detail="Attachment not found.")
    return FileResponse(
        found["path"],
        media_type=found["mime"],
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


@app.post("/share-target")
async def share_target(request: Request, image: UploadFile = File(...)):
    """Android PWA share target: screenshot -> Share -> DevCHAT lands here.
    Saves the image like a paperclip upload, then redirects back to the app
    with ?shared_image=<id> so the client can stage it as a pending chip."""
    data = await image.read(ATTACH_MAX + 1)
    if len(data) > ATTACH_MAX:
        return _share_redirect(request, shared_error="Image is too large (12 MB max).")
    try:
        meta = _store_image(data, image.filename)
    except HTTPException as exc:
        return _share_redirect(request, shared_error=exc.detail or "That file is not a supported image.")
    return _share_redirect(request, shared_image=meta["id"], shared_name=meta["name"])


@app.post("/api/send")
def api_send(body: SendBody):
    _ensure_worker()
    text = body.text.strip()
    attachments = _resolve_attachments(body.attachments)
    if not text and not attachments:
        return JSONResponse({"error": "empty"}, status_code=400)
    jid = uuid.uuid4().hex[:10]
    mode = store.get("mode") or runner.DEFAULT_MODE
    model = store.get("model") or runner.MODEL
    workspace = store.get("workspace")
    chat_id = body.chat or store.get("active_chat")
    session_id = store.chat_session(chat_id)
    if body.interrupt:
        # Devin-Desktop semantics: a new send takes over mid-turn — this
        # chat's queued/running work is cancelled and the new prompt
        # resumes the same session below. Other chats are untouched.
        _cancel_pending(chat_id, "■ Interrupted.")
    prompt_text = text
    if attachments:
        paths = "\n".join(f"- {a['path']} ({a['name']})" for a in attachments)
        note = "Attached image file(s) — open each with the read tool before answering:\n" + paths
        prompt_text = (prompt_text + "\n\n" + note) if prompt_text else note
    with _jobs_lock:
        _jobs[jid] = {
            "id": jid,
            "status": "queued",
            "text": "",
            "spoken": "",
            "error": "",
            "started": time.time(),
            "prompt": prompt_text,
            "mode": mode,
            "model": model,
            "chat": chat_id,
            "session_id": session_id,
        }
    control = turn_control.TurnControl()
    with _controls_lock:
        _controls[jid] = control
    display = text or ("📎 " + ", ".join(a["name"] for a in attachments))
    store.append_msg(
        "user",
        display,
        chat_id,
        attachments=[{k: a[k] for k in ("id", "name", "size", "mime")} for a in attachments],
    )
    _queue.put((jid, prompt_text, mode, model, workspace, session_id, control, chat_id))
    return {"job_id": jid, "queued": _busy()}


@app.get("/api/job/{jid}")
def api_job(jid: str):
    with _jobs_lock:
        job = dict(_jobs.get(jid) or {})
    if not job:
        return JSONResponse({"error": "unknown job"}, status_code=404)
    return job


def _cancel_pending(scope_chat=None, label="■ Stopped."):
    """Cancel queued/running jobs — every chat, or one chat when
    scope_chat is set. Chatless jobs count as every chat's, matching
    the client's micHold rule. Returns how many were stopped."""
    with _jobs_lock:
        pending = [
            jid
            for jid, job in _jobs.items()
            if job["status"] in ("queued", "running")
            and (scope_chat is None or not job.get("chat") or job.get("chat") == scope_chat)
        ]
    stopped = 0
    stopped_chats = set()
    for jid in pending:
        with _jobs_lock:
            job = _jobs.get(jid)
            if not job or job["status"] not in ("queued", "running"):
                continue
            if job["status"] == "queued":
                job.update(status="cancelled", error="Stopped.", done_at=time.time())
        with _controls_lock:
            control = _controls.get(jid)
        if control:
            control.cancel()
        stopped += 1
        with _jobs_lock:
            stopped_chats.add((_jobs.get(jid) or {}).get("chat"))
    for cid in stopped_chats:
        if cid:
            store.append_msg("devin", label, cid)
    return stopped


@app.post("/api/stop")
def api_stop(chat: str = ""):
    """Stop queued/running turns — every chat (the panic button), or one
    chat via ?chat=<id> for the send button's per-chat stop morph."""
    scope = chat or None
    stopped = _cancel_pending(scope)
    return {"stopped": stopped, "chat": scope}


@app.get("/api/modes")
def api_modes():
    return {"modes": runner.MODES, "current": store.get("mode") or runner.DEFAULT_MODE}


@app.post("/api/mode")
def api_mode(body: ModeBody):
    mode = body.mode if body.mode in runner.MODE_KEYS else runner.DEFAULT_MODE
    store.set_state(mode=mode)
    return {"mode": mode}


@app.get("/api/models")
def api_models():
    return {"models": runner.list_models(), "current": store.get("model") or runner.MODEL}


@app.post("/api/model")
def api_model(body: ModelBody):
    uid = body.model.strip()
    known = {m["uid"] for m in runner.list_models()}
    if not uid or (known and uid not in known):
        return JSONResponse({"error": "unknown model"}, status_code=400)
    store.set_state(model=uid)
    return {"model": uid}


@app.post("/api/workspace")
def api_workspace(body: PathBody):
    path = os.path.normpath(body.path.strip())
    root = os.path.normpath(PROJECTS_ROOT)
    if not path.lower().startswith(root.lower() + os.sep):
        return JSONResponse({"error": "outside projects root"}, status_code=400)
    if not os.path.isdir(path):
        return JSONResponse({"error": "no such folder"}, status_code=400)
    store.set_state(workspace=path)
    store.clear_all_sessions()
    return {"workspace": path}


@app.get("/api/chats")
def api_chats():
    return {"chats": store.chats_list(), "active": store.get("active_chat")}


@app.post("/api/chats/new")
def api_chats_new(body: ChatBody | None = None):
    # Body is optional — the /devin/ proxy can arrive with it stripped,
    # which used to hard-422 the whole "new chat" flow.
    c = store.new_chat(body.title if body else None)
    # Hand back the position-based display title ("Chat 4"), not the raw
    # internal counter title ("Chat 10") — the topbar painted that number
    # for a beat until the next state poll corrected it.
    row = next((r for r in store.chats_list() if r["id"] == c["id"]), None)
    if row:
        c["title"], c["desc"] = row["title"], row["desc"]
    return c


@app.post("/api/chat")
def api_chat(body: ChatBody):
    return {"active": store.set_active(body.id)}


@app.post("/api/chat/delete")
def api_chat_delete(body: ChatBody):
    return store.delete_chat(body.id)


@app.post("/api/chat/rename")
def api_chat_rename(body: ChatBody):
    store.rename_chat(body.id, body.title)
    return {"ok": True}


@app.post("/api/new")
def api_new(chat: str = ""):
    store.clear_chat(chat or None)
    return {"ok": True}


@app.post("/api/client-log")
def api_client_log(body: LogBody):
    """Phone-side diagnostics (mic flow etc.) land in bridge.log."""
    line = (body.line or "").strip()[:300]
    if line:
        try:
            sys.stderr.write("client: " + line + "\n")
        except Exception:
            pass
    return {"ok": True}


@app.get("/")
def index():
    return FileResponse(os.path.join(STATIC, "index.html"))


@app.get("/static/sw.js")
def service_worker():
    # Registered with scope "./" — under the /devin proxy that's /devin/,
    # broader than the script's own /static/ dir, so it needs this header.
    return FileResponse(
        os.path.join(STATIC, "sw.js"),
        media_type="application/javascript",
        headers={"Service-Worker-Allowed": "/"},
    )


app.mount("/static", StaticFiles(directory=STATIC), name="static")


if __name__ == "__main__":
    host = os.environ.get("DEVIN_BRIDGE_HOST", "127.0.0.1")
    port = int(os.environ.get("DEVIN_BRIDGE_PORT", "8765"))
    uvicorn.run(app, host=host, port=port, log_level="warning")
