"""Devin Voice Bridge — FastAPI backend on 127.0.0.1:8765.

Async job queue: POST /api/send returns a job id; the phone polls it.
This survives Cloudflare's ~100s proxy timeout and lets you queue a
follow-up while Devin is still working.
"""

import json
import os
import queue
import re
import shutil
import subprocess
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
import hashlib

if getpass.getuser().lower() in ("system", "local service", "network service"):
    sys.stderr.write(
        "devin-voice-bridge must run as a real user (devin CLI creds live in "
        "the user profile) - refusing to run as a service account. Launch via "
        "the DevinVoiceBridge scheduled task, not directly.\n"
    )
    sys.exit(1)

import socket
import uvicorn
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from urllib.parse import quote

import devin_runner as runner
import devin_usage as usage
import devportal_feedback as devportal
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
_interrupt_pending = set()  # chats mid-interrupt: new send is on its way to the queue
_started = time.time()


def _set_job(jid, **kw):
    with _jobs_lock:
        _jobs[jid].update(kw)
    _persist_pending()


def _persist_pending():
    """Snapshot live jobs into state.json so a bridge restart can re-attach
    to in-flight devin processes instead of reporting nothing running.
    Only queued/running jobs are kept — terminal states drop out."""
    with _jobs_lock:
        snap = {
            jid: {
                "id": jid,
                "status": j["status"],
                "chat": j.get("chat"),
                "session_id": j.get("session_id"),
                "pid": j.get("pid"),
                "started": j.get("started"),
                "workspace": j.get("workspace"),
                "prompt": j.get("prompt"),
            }
            for jid, j in _jobs.items()
            if j["status"] in ("queued", "running")
        }
    store.set_state(active_jobs=snap)


def _pid_alive(pid):
    """Is this Windows pid still running? Used to track devin processes
    that outlived the bridge instance that spawned them."""
    if not pid:
        return False
    if os.name != "nt":
        try:
            os.kill(int(pid), 0)
            return True
        except OSError:
            return False
    import ctypes

    h = ctypes.windll.kernel32.OpenProcess(0x1000, False, int(pid))
    if not h:
        return False
    code = ctypes.c_ulong()
    ctypes.windll.kernel32.GetExitCodeProcess(h, ctypes.byref(code))
    ctypes.windll.kernel32.CloseHandle(h)
    return code.value == 259  # STILL_ACTIVE


def _recover_orphan(jid):
    """Re-attach to a devin process that outlived a bridge restart. While
    the pid lives the job stays 'running' (live activity still flows via
    the session DB); when it exits we pull the reply back out of the
    session and file it like a normal finish."""
    while True:
        with _jobs_lock:
            job = dict(_jobs.get(jid) or {})
        if not job or job["status"] != "running":
            return
        if not _pid_alive(job.get("pid")):
            break
        time.sleep(2)
    time.sleep(2)  # let the CLI flush sessions.db before we read it
    chat_id = job.get("chat")
    sid = job.get("session_id") or runner.latest_session_id(
        job.get("workspace") or store.get("workspace")
    )
    if sid and not job.get("session_id"):
        store.set_chat(chat_id, session_id=sid)
        _set_job(jid, session_id=sid)
    reply = runner.last_assistant_message(sid) if sid else ""
    last_devin = ""
    for c in store.get("chats") or []:
        if c.get("id") == chat_id:
            for m in reversed(c.get("transcript") or []):
                if m.get("role") == "devin":
                    last_devin = (m.get("text") or "").strip()
                    break
    if reply and reply != last_devin:
        spoken = runner.extract_spoken(reply)
        store.append_msg("devin", reply, chat_id)
        store.set_chat(chat_id, last_spoken=spoken)
        _set_job(jid, status="done", text=reply, spoken=spoken, done_at=time.time())
    elif reply:
        _set_job(jid, status="done", text=reply, done_at=time.time())
    else:
        _set_job(
            jid,
            status="done",
            error="Turn ended while the bridge was restarting.",
            done_at=time.time(),
        )
    _drain_deferred(chat_id)


def _restore_jobs():
    """On boot, re-adopt devin processes the previous bridge instance left
    running — the activity feed keeps reporting instead of folding to a
    false Done. Jobs that never spawned (queued) can't be re-run and are
    marked cancelled."""
    for jid, j in (store.get("active_jobs") or {}).items():
        if j.get("status") not in ("queued", "running"):
            continue
        with _jobs_lock:
            _jobs[jid] = dict(j, orphaned=True)
        if j.get("status") == "queued":
            _set_job(
                jid,
                status="cancelled",
                error="Bridge restarted before this turn could start.",
                done_at=time.time(),
            )
            if j.get("chat"):
                if (j.get("prompt") or "").strip():
                    store.defer_prompt(j["chat"], j["prompt"])
                store.append_msg("devin", "■ Stopped — bridge restarted.", j["chat"])
        else:
            threading.Thread(target=_recover_orphan, args=(jid,), daemon=True).start()


def _drain_deferred(chat_id):
    """Interrupt semantics: a send mid-turn pauses the earlier request,
    it doesn't delete it. When this chat's queue empties, re-queue the
    oldest saved prompt so it still gets addressed — oldest first."""
    if not chat_id:
        return
    with _jobs_lock:
        if chat_id in _interrupt_pending:
            return
        if any(
            j["status"] in ("queued", "running") and j.get("chat") == chat_id
            for j in _jobs.values()
        ):
            return
    entry = store.pop_deferred(chat_id)
    if not entry:
        return
    jid = uuid.uuid4().hex[:10]
    mode = store.get("mode") or runner.DEFAULT_MODE
    model = store.get("model") or runner.MODEL
    workspace = store.get("workspace")
    session_id = store.chat_session(chat_id)
    prompt = entry.get("prompt") or ""
    text = (
        "[This chat was interrupted before this earlier request could be "
        "addressed — handle it now]\n\n" + prompt
    )
    control = turn_control.TurnControl()
    with _jobs_lock:
        _jobs[jid] = {
            "id": jid,
            "status": "queued",
            "text": "",
            "spoken": "",
            "error": "",
            "started": time.time(),
            "prompt": prompt,
            "mode": mode,
            "model": model,
            "chat": chat_id,
            "session_id": session_id,
            "workspace": workspace,
            "resumed": True,
            "voicemode": entry.get("voicemode") or "full",
        }
    with _controls_lock:
        _controls[jid] = control
    _persist_pending()
    store.append_msg("note", "▶ Resuming your interrupted request…", chat_id)
    _queue.put((jid, text, mode, model, workspace, session_id, control, chat_id, _jobs[jid]["voicemode"]))


def _worker():
    while True:
        jid, text, mode, model, workspace, session_id, control, chat_id, voicemode = _queue.get()
        try:
            if control.cancelled():
                _set_job(jid, status="cancelled", error="Stopped.")
                continue
            _set_job(jid, status="running")
            try:
                prompt = runner.build_prompt(text, mode, voice=voicemode)
                res = runner.run_turn(
                    prompt,
                    cwd=workspace,
                    session_id=session_id,
                    mode=mode,
                    model=model,
                    control=control,
                    on_start=lambda p: _set_job(jid, pid=p.pid),
                )
                if res["ok"]:
                    reply = res["text"]
                    if not session_id:
                        sid = runner.latest_session_id(workspace)
                        if sid:
                            store.set_chat(chat_id, session_id=sid)
                            session_id = sid
                    spoken = runner.extract_spoken(reply)
                    store.append_msg("devin", reply, chat_id)
                    store.set_chat(chat_id, last_spoken=spoken)
                    _set_job(jid, status="done", text=reply, spoken=spoken)
                    # Mode-lock watchdog: the session ended up read-only
                    # (agent profile in the session DB, or the reply
                    # admitting it can't write) while the UI is in a
                    # write mode → repair into a fresh chat.
                    if mode not in ("ask", "plan"):
                        agent_mode = runner.session_agent_mode(session_id)
                        if agent_mode in ("ask", "plan") or runner.LOCK_RE.search(reply):
                            if os.path.exists(os.path.join(_HERE, "PAUSE_AUTOREPAIR")):
                                # Detection stays on for the mode-lock test
                                # matrix; only the auto-replacement is paused.
                                store.append_msg(
                                    "note",
                                    "⚠ Read-only session detected — auto-repair "
                                    "is paused (PAUSE_AUTOREPAIR flag set).",
                                    chat_id,
                                    warn=True,
                                )
                            else:
                                # Runs two extra turns (handoff + probe) —
                                # off-thread so the send queue isn't blocked.
                                threading.Thread(
                                    target=_repair_mode_lock,
                                    args=(chat_id, mode, model, workspace),
                                    daemon=True,
                                ).start()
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
            _drain_deferred(chat_id)


def _repair_mode_lock(chat_id, mode, model, workspace):
    """The CLI session is stuck in a read-only profile while the UI is in
    a write mode — un-sticking from the same session is unreliable, so:
    warn, ask the old session for a handoff summary (read-only work, so
    the lock doesn't block it), spin a fresh chat in bypass, probe that
    tools actually work, then transplant the transcript across."""
    store.append_msg(
        "note",
        "⚠ This chat lost its write tools — DevChat is repairing it automatically…",
        chat_id,
        warn=True,
    )
    old = next((c for c in store.get("chats") or [] if c.get("id") == chat_id), {})
    old_sid = old.get("session_id")
    handoff = ""
    if old_sid:
        res = runner.run_turn(
            runner.build_prompt(
                "[DevChat bridge repair] This session lost its write tools and "
                "is being replaced. No tools needed — just reply with a short "
                "handoff summary: what we were doing, what's done, what remains.",
                "bypass",
            ),
            cwd=workspace,
            session_id=old_sid,
            mode="bypass",
            model=model,
            timeout=180,
        )
        if res.get("ok"):
            handoff = res["text"]
    newc = store.new_chat()
    new_id = newc["id"]
    store.set_state(mode=mode)
    sid2 = None
    probe = runner.run_turn(
        runner.build_prompt(
            "[DevChat bridge repair probe] A previous chat session lost its "
            "write tools. Confirm this session has working tools by replying "
            "with the single word 'ready'."
            + ("\n\nHandoff from the previous session:\n" + handoff if handoff else ""),
            "bypass",
        ),
        cwd=workspace,
        session_id=None,
        mode="bypass",
        model=model,
        timeout=180,
    )
    if probe.get("ok") and not runner.LOCK_RE.search(probe["text"]):
        sid2 = runner.latest_session_id(workspace)
        if sid2:
            store.set_chat(new_id, session_id=sid2)
        store.append_msg("devin", "✅ Repaired — this chat has working tools. Continue here.", new_id)
    else:
        store.append_msg(
            "note",
            "⚠ Repair probe didn't confirm working tools — the new chat may still be limited.",
            new_id,
            warn=True,
        )
    prior = (old.get("transcript") or [])[-store.MAX_TRANSCRIPT:]
    cur = next((c for c in store.get("chats") or [] if c.get("id") == new_id), {})
    merged = (prior + (cur.get("transcript") or []))[-store.MAX_TRANSCRIPT:]
    store.set_chat(new_id, transcript=merged)
    row = next((r for r in store.chats_list() if r["id"] == new_id), {})
    store.append_msg(
        "note",
        "🔧 This chat was repaired — continued in %s. Tap to open it."
        % (row.get("title") or new_id),
        chat_id,
        warn=True,
        continued={"id": new_id, "title": row.get("title") or new_id},
    )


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
    voicemode: str = ""  # "full" | "summary" — the sending device's readback style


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


class FeedbackBody(BaseModel):
    subject: str = ""
    message: str = ""
    wantReply: bool = False
    name: str = ""
    device: dict = {}               # submitter's device info from navigator.*


class FeedbackReadBody(BaseModel):
    threadId: str = ""


class FeedbackReplyBody(BaseModel):
    threadId: str = ""
    message: str = ""
    wantReply: bool | None = None
    reopen: bool = False
    device: dict = {}               # submitter's device info from navigator.*


class SetupBody(BaseModel):
    tunnel: str = "none"            # ngrok | cloudflare | none
    ngrokToken: str = ""
    authUser: str = ""
    authPass: str = ""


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


_ui_ver = {"v": "", "mt": 0.0}


def _ui_version():
    """Current UI build, parsed from static/app.js APP_VERSION. The phone
    compares this to its running build on every state poll: a mismatch
    means a cache somewhere (Cloudflare edge, HTTP, SW) handed it a stale
    shell, and it reloads itself onto a fresh ?v= URL. Re-reads the file
    only when mtime changes."""
    p = os.path.join(STATIC, "app.js")
    try:
        mt = os.path.getmtime(p)
        if mt != _ui_ver["mt"]:
            m = re.search(r'APP_VERSION\s*=\s*"([^"]+)"', open(p, encoding="utf-8").read(2000))
            _ui_ver.update(v=m.group(1) if m else "", mt=mt)
    except OSError:
        pass
    return _ui_ver["v"]


_rel_ver = {"v": "", "mt": 0.0}


def _release_version():
    """Distribution version from the VERSION file — compared by the client
    against the repo's latest GitHub release for the update banner."""
    p = os.path.join(_HERE, "VERSION")
    try:
        mt = os.path.getmtime(p)
        if mt != _rel_ver["mt"]:
            with open(p, encoding="utf-8") as fh:
                _rel_ver.update(v=fh.read().strip(), mt=mt)
    except OSError:
        pass
    return _rel_ver["v"]


_fb_unread_cache = {"at": 0.0, "n": 0}


def _feedback_unread():
    """Unread portal replies, folded into /api/state so the phone's 3s poll
    can badge the feedback bar — cached 15s server-side so we don't hammer
    the portal on every tick."""
    if not devportal.configured():
        return 0
    now = time.time()
    if now - _fb_unread_cache["at"] < 15:
        return _fb_unread_cache["n"]
    _fb_unread_cache["at"] = now
    try:
        _fb_unread_cache["n"] = devportal.unread_count()
    except Exception:
        pass  # portal unreachable — keep the last known count
    return _fb_unread_cache["n"]


@app.get("/api/state")
def api_state(chat: str = ""):
    snap = store.snapshot(chat or None)
    snap.update(
        model=store.get("model") or runner.MODEL,
        model_label=runner.MODEL_LABEL,
        busy=_busy(),
        pending=_pending_jobs(),
        feedback_unread=_feedback_unread(),
        ui_version=_ui_version(),
        release_version=_release_version(),
    )
    # Tools-confirmed signal for the header badge: only lights up when the
    # UI is in a write mode AND the CLI's own session DB shows a
    # tool-enabled profile. ask/plan or an unknown session → badge hidden.
    mode = snap.get("mode") or runner.DEFAULT_MODE
    snap["tools_ok"] = (
        mode not in ("ask", "plan")
        and runner.session_tools_ok(snap.get("session_id")) is True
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
        # Cancelled prompts aren't dropped: they go to the chat's deferred
        # backlog and re-run after this turn finishes (see _drain_deferred).
        # _interrupt_pending keeps the backlog from draining before this
        # new job reaches the queue, so the newest send always runs first.
        with _jobs_lock:
            _interrupt_pending.add(chat_id)
    try:
        return _do_send(jid, body, text, attachments, mode, model, workspace, chat_id, session_id)
    finally:
        with _jobs_lock:
            _interrupt_pending.discard(chat_id)


def _do_send(jid, body, text, attachments, mode, model, workspace, chat_id, session_id):
    if body.interrupt:
        _cancel_pending(chat_id, "⏸ Paused — will resume after this reply.", defer=True)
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
            "workspace": workspace,
            "voicemode": body.voicemode if body.voicemode in ("full", "summary") else "full",
        }
    _persist_pending()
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
    # What was sent + when — the sync-check endpoint compares this against
    # the session DB's last user row to catch sends that never landed.
    store.set_chat(
        chat_id,
        last_send={"text": display, "at": time.time()},
        sync_flags={},
    )
    _queue.put((jid, prompt_text, mode, model, workspace, session_id, control, chat_id, _jobs[jid]["voicemode"]))
    return {"job_id": jid, "queued": _busy()}


@app.get("/api/job/{jid}")
def api_job(jid: str):
    with _jobs_lock:
        job = dict(_jobs.get(jid) or {})
    if not job:
        return JSONResponse({"error": "unknown job"}, status_code=404)
    return job


@app.get("/api/sync-check")
def api_sync_check(chat_id: str = ""):
    """Background disconnect check. When the UI's last bubble is a user
    message and nothing is showing as active, this answers why:
    - working    → a job/session still lives; UI re-attaches its feed
    - recovered  → a reply landed in the session DB but never displayed;
                   it's appended to the transcript here and returned
    - unreceived → the last send never registered in the session DB;
                   UI flags it for resend
    - waiting    → Devin got it but produced no reply/activity yet"""
    cid = chat_id or store.get("active_chat")
    chat = next((c for c in store.get("chats") or [] if c.get("id") == cid), {})
    transcript = chat.get("transcript") or []
    sid = chat.get("session_id")
    # Internal "note" rows are DevChat's own markers, not conversation —
    # skip them when deciding whether the last real bubble was a send.
    last_row = next(
        (m for m in reversed(transcript) if m.get("role") in ("user", "devin")),
        None,
    )
    last_devin = next(
        (m.get("text") or "" for m in reversed(transcript) if m.get("role") == "devin"),
        "",
    )

    def sync_note(key, text, warn=False):
        """Leave a small internal line in the chat (once per send) so the
        self-heal stays visible in history instead of silent."""
        flags = chat.get("sync_flags") or {}
        if flags.get(key):
            return
        flags[key] = True
        store.set_chat(cid, sync_flags=flags)
        store.append_msg("note", text, cid, warn=warn)
    out = {
        "ok": True,
        "chat": cid,
        "awaiting": bool(last_row and last_row.get("role") == "user"),
        "verdict": "ok",
    }
    if not out["awaiting"]:
        return out
    pending = _pending_jobs()
    own = [j for j in pending if not j.get("chat") or j["chat"] == cid]
    act = runner.session_activity(sid) if sid else None
    fresh = act is not None and act.get("age") is not None and act["age"] <= 240
    if own or fresh:
        sync_note("reconnected", "⟳ DevChat reconnected — Devin is still working.")
        out["verdict"] = "working"
        out["job_id"] = own[0]["id"] if own else None
        out["activity"] = act
        return out
    if sid:
        reply = runner.last_assistant_message(sid)
        if reply and reply != last_devin:
            store.append_msg(
                "note",
                "⌁ DevChat retrieved Devin's reply — it hadn't shown up.",
                cid,
            )
            mid = store.append_msg("devin", reply, cid)
            store.set_chat(cid, last_spoken=runner.extract_spoken(reply))
            out["verdict"] = "recovered"
            out["msg"] = {"id": mid, "role": "devin", "text": reply}
            return out
        # Session lags a few seconds after send — only flag 'unreceived'
        # once the send is old enough to have certainly been recorded.
        last_send = chat.get("last_send") or {}
        sent_at = last_send.get("at") or 0
        if sent_at and time.time() - sent_at > 30:
            if runner.session_user_received(sid, last_send.get("text")) is False:
                sync_note(
                    "unreceived",
                    "Your last message may not have reached Devin — try sending it again.",
                    warn=True,
                )
                out["verdict"] = "unreceived"
                out["sent"] = last_send.get("text") or ""
                return out
    else:
        last_send = chat.get("last_send") or {}
        if (last_send.get("at") or 0) and time.time() - last_send["at"] > 45:
            # First send of a chat never produced a session at all.
            sync_note(
                "unreceived",
                "Your last message may not have reached Devin — try sending it again.",
                warn=True,
            )
            out["verdict"] = "unreceived"
            out["sent"] = last_send.get("text") or ""
            return out
    out["verdict"] = "waiting"
    return out


def _cancel_pending(scope_chat=None, label="■ Stopped.", defer=False):
    """Cancel queued/running jobs — every chat, or one chat when
    scope_chat is set. Chatless jobs count as every chat's, matching
    the client's micHold rule. Returns how many were stopped.
    With defer=True (a new send interrupting), each cancelled prompt is
    saved to its chat's deferred backlog so it still gets addressed
    after the interrupting turn; defer=False (Stop) discards."""
    with _jobs_lock:
        pending = sorted(
            (
                (jid, job)
                for jid, job in _jobs.items()
                if job["status"] in ("queued", "running")
                and (scope_chat is None or not job.get("chat") or job.get("chat") == scope_chat)
            ),
            key=lambda x: x[1].get("started") or 0,
        )
    stopped = 0
    stopped_chats = set()
    deferred = []
    for jid, _ in pending:
        with _jobs_lock:
            job = _jobs.get(jid)
            if not job or job["status"] not in ("queued", "running"):
                continue
            if defer and (job.get("prompt") or "").strip():
                deferred.append((job.get("chat"), job["prompt"]))
            if job["status"] == "queued":
                job.update(status="cancelled", error="Stopped.", done_at=time.time())
        with _controls_lock:
            control = _controls.get(jid)
        if control:
            control.cancel()
        elif job.get("orphaned") and job.get("pid"):
            # Re-adopted process — no TurnControl exists; taskkill the tree.
            subprocess.run(
                ["taskkill", "/PID", str(job["pid"]), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            with _jobs_lock:
                _jobs[jid].update(status="cancelled", error="Stopped.", done_at=time.time())
            _persist_pending()
        stopped += 1
        with _jobs_lock:
            stopped_chats.add((_jobs.get(jid) or {}).get("chat"))
    for cid, prompt in deferred:
        if cid:
            store.defer_prompt(cid, prompt)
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


# ---------- feedback loop → DevPortal ----------
# The phone never talks to the portal directly: these endpoints forward
# with the shared app secret, so the secret stays on the bridge machine.

def _submitter(request, device):
    """Who actually sent this — the browser's navigator.* payload plus the
    request's real User-Agent (ground truth for phone model + OS; a forged
    body field can't overwrite it)."""
    sub = {}
    for k, v in (device or {}).items():
        if isinstance(v, str):
            sub[k] = v[:300]
        elif isinstance(v, (bool, int, float)):
            sub[k] = v
        elif isinstance(v, dict):
            sub[k] = {str(kk)[:40]: str(vv)[:200] for kk, vv in list(v.items())[:20]}
    ua = request.headers.get("user-agent")
    if ua:
        sub["ua"] = ua[:500]
    return sub or None


@app.post("/api/feedback")
def api_feedback(body: FeedbackBody, request: Request):
    if not devportal.configured():
        return JSONResponse(
            {"ok": False, "error": "Feedback is not configured on this bridge yet."},
            status_code=503,
        )
    if not body.message.strip():
        return JSONResponse({"ok": False, "error": "empty"}, status_code=400)
    try:
        res = devportal.send_feedback(
            body.subject,
            body.message,
            want_reply=body.wantReply,
            name=body.name,
            ui_version=_ui_version(),
            submitter=_submitter(request, body.device),
        )
        return {"ok": True, "result": res}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


@app.get("/api/feedback/meta")
def api_feedback_meta():
    """Drives the settings feedback bar: hidden when unconfigured, name
    prefill, unread-reply count for the dot."""
    meta = {"configured": devportal.configured(), "name": store.get("feedback_name") or "", "unread": 0}
    if meta["configured"]:
        try:
            meta["unread"] = devportal.unread_count()
        except Exception:
            pass  # portal unreachable — bar still opens, count just stays 0
    return meta


@app.get("/api/feedback/threads")
def api_feedback_threads():
    """Full reply threads for the feedback sheet — each thread carries its
    messages so the UI can show the whole conversation."""
    if not devportal.configured():
        return JSONResponse({"ok": False, "error": "not configured"}, status_code=503)
    try:
        data = devportal.replies()
        threads = data.get("threads") if isinstance(data, dict) else data
        unread = data.get("unread") if isinstance(data, dict) else None
        return {"ok": True, "unread": unread, "threads": threads or []}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


@app.post("/api/feedback/read")
def api_feedback_read(body: FeedbackReadBody):
    if not devportal.configured():
        return JSONResponse({"ok": False, "error": "not configured"}, status_code=503)
    try:
        devportal.mark_read(body.threadId)
        return {"ok": True}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


@app.post("/api/feedback/reply")
def api_feedback_reply(body: FeedbackReplyBody, request: Request):
    """User replies inside a thread — the chat half of the feedback loop."""
    if not devportal.configured():
        return JSONResponse({"ok": False, "error": "not configured"}, status_code=503)
    if not body.threadId.strip() or not body.message.strip():
        return JSONResponse({"ok": False, "error": "empty"}, status_code=400)
    try:
        res = devportal.reply(
            body.threadId,
            body.message,
            want_reply=body.wantReply,
            reopen=body.reopen,
            ui_version=_ui_version(),
            submitter=_submitter(request, body.device),
        )
        return {"ok": True, "result": res}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


@app.post("/api/feedback/close")
def api_feedback_close(body: FeedbackReadBody):
    if not devportal.configured():
        return JSONResponse({"ok": False, "error": "not configured"}, status_code=503)
    try:
        return {"ok": True, "result": devportal.close_thread(body.threadId)}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


@app.post("/api/feedback/reopen")
def api_feedback_reopen(body: FeedbackReadBody):
    if not devportal.configured():
        return JSONResponse({"ok": False, "error": "not configured"}, status_code=503)
    try:
        return {"ok": True, "result": devportal.reopen_thread(body.threadId)}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:300]}, status_code=502)


FB_BUNDLE_CACHE = os.path.join(_HERE, "fb-bundle-cache.html")


@app.get("/api/feedback/ui")
def api_feedback_ui():
    """Hosted feedback bundle: version-check the portal on every open and
    re-download when /fb/version.json changed; otherwise serve the cache.
    The FB_CONFIG the bundle expects is injected here (proxy mode — the
    app secret never leaves the bridge)."""
    try:
        latest = str((devportal._get("/fb/version.json") or {}).get("v") or "")
        if latest and latest != (store.get("fb_ui_version") or ""):
            html = devportal.get_text("/fb/bundle.html")
            if "<html" in html.lower():
                with open(FB_BUNDLE_CACHE, "w", encoding="utf-8") as f:
                    f.write(html)
                store.set_state(fb_ui_version=latest)
    except Exception:
        pass  # portal unreachable — serve whatever we have cached
    try:
        with open(FB_BUNDLE_CACHE, encoding="utf-8") as f:
            html = f.read()
    except OSError:
        return JSONResponse({"ok": False, "error": "feedback ui unavailable"}, status_code=503)
    inject = '<script>window.FB_CONFIG={"mode":"proxy","api":"/api/feedback"};</script>'
    html = html.replace("</body>", inject + "</body>", 1) if "</body>" in html else html + inject
    return HTMLResponse(html)


# ---------- first-run setup wizard ----------
# Served at /setup by install.ps1 after the scheduled tasks register.
# Choices land in setup.json (tunnel) and auth-policy.json (basic-auth
# policy) — the tunnel task / proxy layer reads them, the bridge just
# keeps them.

SETUP_FILE = os.path.join(_HERE, "setup.json")
AUTH_POLICY_FILE = os.path.join(_HERE, "auth-policy.json")


def _setup_state():
    try:
        with open(SETUP_FILE, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return {}


@app.get("/setup")
def setup_page():
    return FileResponse(os.path.join(STATIC, "setup.html"))


# --- environment detection for the guided setup ---

def _devin_exe():
    found = shutil.which("devin")
    if found:
        return found
    if os.name == "nt":
        cand = os.path.join(os.environ.get("LOCALAPPDATA", ""),
                            r"Programs\Devin\resources\app\extensions\windsurf\devin\bin\devin.exe")
        if os.path.exists(cand):
            return cand
    return ""


def _devin_credentials():
    if os.name == "nt":
        return os.path.join(os.environ.get("APPDATA", ""), "devin", "credentials.toml")
    return os.path.expanduser("~/.config/devin/credentials.toml")


def _devin_signed_in():
    try:
        return os.path.getsize(_devin_credentials()) > 0
    except OSError:
        return False


def _ngrok_exe():
    found = shutil.which("ngrok")
    if found:
        return found
    if os.name == "nt":
        cand = os.path.join(os.environ.get("LOCALAPPDATA", ""),
                            r"Microsoft\WinGet\Links\ngrok.exe")
        if os.path.exists(cand):
            return cand
    for cand in (os.path.expanduser("~/.local/bin/ngrok"),
                 "/usr/local/bin/ngrok", "/opt/homebrew/bin/ngrok"):
        if os.path.exists(cand):
            return cand
    return ""


def _ngrok_configs():
    if os.name == "nt":
        return [os.path.expanduser(r"~\.ngrok2\ngrok.yml"),
                os.path.join(os.environ.get("LOCALAPPDATA", ""), r"ngrok\ngrok.yml")]
    return [os.path.expanduser("~/.ngrok2/ngrok.yml"),
            os.path.expanduser("~/.config/ngrok/ngrok.yml"),
            os.path.expanduser("~/Library/Application Support/ngrok/ngrok.yml")]


def _ngrok_authed():
    for cfg in _ngrok_configs():
        try:
            if "authtoken" in open(cfg, encoding="utf-8", errors="ignore").read():
                return True
        except OSError:
            pass
    return False


def _ngrok_public_url():
    """Ask the local ngrok agent API what it's serving — None when the
    agent isn't running."""
    try:
        import urllib.request
        with urllib.request.urlopen("http://127.0.0.1:4040/api/tunnels", timeout=2) as r:
            for t in json.loads(r.read().decode()).get("tunnels", []):
                if t.get("public_url", "").startswith("https://"):
                    return t["public_url"]
    except Exception:
        pass
    return None


def _always_on_status():
    """Would this machine get back to answering on its own after a reboot?
    The bridge task/agent starts at login, so that only helps if the OS
    actually logs in — automatic login enabled, and on macOS FileVault
    off (it demands a password before the login screen is even usable)."""
    if os.name == "nt":
        try:
            import winreg
            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon",
            ) as k:
                val, _ = winreg.QueryValueEx(k, "AutoAdminLogon")
            return {"auto_login": val == "1", "auto_login_known": True}
        except Exception:
            return {"auto_login": None, "auto_login_known": False}
    if sys.platform == "darwin":
        filevault = None
        try:
            cp = subprocess.run(
                ["fdesetup", "status"],
                capture_output=True, text=True, timeout=5,
            )
            filevault = "on" in (cp.stdout or "").lower()
        except Exception:
            pass
        try:
            cp = subprocess.run(
                ["defaults", "read",
                 "/Library/Preferences/com.apple.loginwindow", "autoLoginUser"],
                capture_output=True, text=True, timeout=5,
            )
            autologin = bool((cp.stdout or "").strip())
        except Exception:
            autologin = False
        return {
            "auto_login": autologin and filevault is False,
            "auto_login_known": filevault is not None or autologin,
            "autologin_user": autologin,
            "filevault_on": filevault,
        }
    return {"auto_login": None, "auto_login_known": False}


def _env_status():
    return {
        "os": "windows" if os.name == "nt" else ("mac" if sys.platform == "darwin" else "linux"),
        "devin_installed": bool(_devin_exe()),
        "devin_signed_in": _devin_signed_in(),
        "ngrok_installed": bool(_ngrok_exe()),
        "ngrok_authed": _ngrok_authed(),
        "ngrok_url": _ngrok_public_url(),
        "cloudflared_installed": bool(shutil.which("cloudflared")),
        "always_on": _always_on_status(),
    }


@app.get("/api/setup")
def api_setup_get():
    st = _setup_state()
    return {
        "tunnel": st.get("tunnel") or "none",
        "ngrok_token_set": bool(st.get("ngrok_token")),
        "ngrok_domain": st.get("ngrok_domain") or "",
        "auth_set": os.path.exists(AUTH_POLICY_FILE),
        "install_id": devportal.install_id(),
        "feedback_configured": devportal.configured(),
        "version": _release_version(),
        "port": int(os.environ.get("DEVIN_BRIDGE_PORT", "8765")),
        "env": _env_status(),
    }


# --- guided setup actions (install devin / wire the tunnel) ---

_SETUP_JOBS = {}


def _setup_job_start(name, fn):
    jid = uuid.uuid4().hex[:10]
    _SETUP_JOBS[jid] = {"name": name, "done": False, "ok": False, "log": []}

    def run():
        job = _SETUP_JOBS[jid]
        try:
            job["ok"] = bool(fn(job["log"]))
        except Exception as exc:
            job["log"].append("error: " + str(exc)[:300])
            job["ok"] = False
        job["done"] = True

    threading.Thread(target=run, daemon=True).start()
    return jid


def _job_run(log, cmd, timeout=300, **kw):
    log.append("$ " + (cmd if isinstance(cmd, str) else " ".join(cmd)))
    shell = isinstance(cmd, str)
    if os.name == "nt":
        kw.setdefault("creationflags", subprocess.CREATE_NO_WINDOW)
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                       shell=shell, **kw)
    out = ((p.stdout or "") + (p.stderr or "")).strip()
    if out:
        log.append(out[-1500:])
    return p.returncode == 0


def _act_devin_signin(log):
    # Pop a real terminal running 'devin' so the user can complete the
    # browser sign-in. The bridge is a trusted local process, so spawning a
    # terminal hits no quarantine or Gatekeeper prompts.
    try:
        if os.name == "nt":
            subprocess.Popen(["cmd", "/c", "start", "Devin sign-in", "cmd", "/k", "devin"])
            log.append("opened a terminal - sign in there, then come back")
        elif sys.platform == "darwin":
            subprocess.Popen(["osascript", "-e",
                              'tell application "Terminal" to activate', "-e",
                              'tell application "Terminal" to do script "devin"'])
            log.append("opened Terminal - sign in there, then come back")
        else:
            for term in (["x-terminal-emulator", "-e", "devin"],
                         ["gnome-terminal", "--", "devin"],
                         ["konsole", "-e", "devin"]):
                try:
                    subprocess.Popen(term)
                    break
                except FileNotFoundError:
                    continue
            else:
                log.append("no terminal found - run 'devin' yourself")
                return False
            log.append("opened a terminal - sign in there, then come back")
        return True
    except Exception as exc:
        log.append("couldn't open a terminal: " + str(exc)[:200])
        return False


def _act_install_devin(log):
    if _devin_exe():
        log.append("devin already installed")
        return True
    if os.name == "nt":
        ok = _job_run(log, ["powershell", "-NoProfile", "-Command",
                            "irm https://static.devin.ai/cli/setup.ps1 | iex"], timeout=600)
    else:
        ok = _job_run(log, "curl -fsSL https://cli.devin.ai/install.sh | bash", timeout=600)
    if ok and not _devin_exe():
        log.append("installer finished — 'devin' may need a new shell to appear on PATH")
    return ok


def _ngrok_download_url():
    import platform
    arch = platform.machine().lower()
    arm = arch in ("arm64", "aarch64")
    if sys.platform == "darwin":
        return ("https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-darwin-arm64.zip" if arm
                else "https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-darwin-amd64.zip")
    if os.name == "nt":
        return ("https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-windows-arm64.zip" if arm
                else "https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-windows-amd64.zip")
    return ("https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-arm64.zip" if arm
            else "https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-amd64.zip")


def _install_ngrok(log):
    ngrok = _ngrok_exe()
    if ngrok:
        return ngrok
    if os.name == "nt" and shutil.which("winget"):
        _job_run(log, ["winget", "install", "--id", "Ngrok.ngrok", "-e",
                       "--accept-source-agreements", "--accept-package-agreements"], timeout=600)
        return _ngrok_exe()
    if shutil.which("brew"):
        _job_run(log, ["brew", "install", "ngrok"], timeout=600)
        return _ngrok_exe()
    # manual zip install into ~/.local/bin (mac/linux) or %LOCALAPPDATA%\ngrok (win)
    dest_dir = (os.path.join(os.environ.get("LOCALAPPDATA", ""), "ngrok") if os.name == "nt"
                else os.path.expanduser("~/.local/bin"))
    os.makedirs(dest_dir, exist_ok=True)
    zip_path = os.path.join(dest_dir, "ngrok.zip")
    if not _job_run(log, ["curl", "-fsSL", "-o", zip_path, _ngrok_download_url()], timeout=300):
        return ""
    import zipfile
    try:
        with zipfile.ZipFile(zip_path) as z:
            z.extractall(dest_dir)
    except Exception as exc:
        log.append("unzip failed: " + str(exc)[:200])
        return ""
    os.remove(zip_path)
    exe = os.path.join(dest_dir, "ngrok.exe" if os.name == "nt" else "ngrok")
    if os.name != "nt":
        os.chmod(exe, 0o755)
    return exe if os.path.exists(exe) else ""


def _register_tunnel_autostart(log, ngrok, domain):
    port = int(os.environ.get("DEVIN_BRIDGE_PORT", "8765"))
    args = ["http"] + (["--url=" + domain] if domain else []) + [str(port)]
    if os.name == "nt":
        cmdline = '"{}" {}'.format(ngrok, " ".join(args))
        ok = _job_run(log, ["schtasks", "/Create", "/TN", "DevChatTunnel", "/SC", "ONLOGON",
                            "/F", "/TR", cmdline])
        if ok:
            _job_run(log, ["schtasks", "/Run", "/TN", "DevChatTunnel"], timeout=30)
        return ok
    plist_dir = os.path.expanduser("~/Library/LaunchAgents")
    os.makedirs(plist_dir, exist_ok=True)
    plist = os.path.join(plist_dir, "com.deleron.devchat-tunnel.plist")
    argxml = "".join("    <string>{}</string>\n".format(a) for a in [ngrok] + args)
    body = ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" '
            '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
            '<plist version="1.0">\n<dict>\n'
            '  <key>Label</key><string>com.deleron.devchat-tunnel</string>\n'
            '  <key>ProgramArguments</key>\n  <array>\n' + argxml + '  </array>\n'
            '  <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><true/>\n'
            '  <key>StandardOutPath</key><string>' + os.path.join(_HERE, "tunnel.log") + '</string>\n'
            '  <key>StandardErrorPath</key><string>' + os.path.join(_HERE, "tunnel.log") + '</string>\n'
            '</dict>\n</plist>\n')
    try:
        with open(plist, "w", encoding="utf-8") as fh:
            fh.write(body)
    except OSError as exc:
        log.append("plist write failed: " + str(exc)[:200])
        return False
    subprocess.run(["launchctl", "unload", plist], capture_output=True)
    return _job_run(log, ["launchctl", "load", plist], timeout=30)


def _act_setup_ngrok(log, token, domain):
    ngrok = _ngrok_exe() or _install_ngrok(log)
    if not ngrok:
        log.append("couldn't install ngrok automatically")
        return False
    log.append("ngrok: " + ngrok)
    if token:
        if not _job_run(log, [ngrok, "config", "add-authtoken", token], timeout=30):
            return False
    elif not _ngrok_authed():
        log.append("no authtoken given and none saved")
        return False
    st = _setup_state()
    st["tunnel"] = "ngrok"
    if token:
        st["ngrok_token"] = token
    if domain:
        st["ngrok_domain"] = domain
    with open(SETUP_FILE, "w", encoding="utf-8") as fh:
        json.dump(st, fh, indent=2)
    if not _register_tunnel_autostart(log, ngrok, domain):
        return False
    import time
    for _ in range(15):
        url = _ngrok_public_url()
        if url:
            log.append("tunnel live: " + url)
            return True
        time.sleep(1)
    log.append("tunnel started but no public URL yet — check it in a moment")
    return True


class SetupActionBody(BaseModel):
    action: str
    ngrokToken: str = ""
    ngrokDomain: str = ""


@app.post("/api/setup/action")
def api_setup_action(body: SetupActionBody, request: Request):
    # These actions install software and register auto-start entries —
    # localhost only, never reachable through the public tunnel.
    if request.client and request.client.host not in ("127.0.0.1", "::1"):
        return JSONResponse({"ok": False, "error": "local only"}, status_code=403)
    if body.action == "install_devin":
        jid = _setup_job_start("install_devin",
                               lambda log: _act_install_devin(log))
    elif body.action == "devin_signin":
        jid = _setup_job_start("devin_signin",
                               lambda log: _act_devin_signin(log))
    elif body.action == "setup_ngrok":
        jid = _setup_job_start("setup_ngrok",
                               lambda log: _act_setup_ngrok(log, body.ngrokToken.strip(),
                                                            body.ngrokDomain.strip()))
    else:
        return JSONResponse({"ok": False, "error": "unknown action"}, status_code=400)
    return {"ok": True, "job": jid}


@app.get("/api/setup/job/{jid}")
def api_setup_job(jid: str, request: Request):
    if request.client and request.client.host not in ("127.0.0.1", "::1"):
        return JSONResponse({"ok": False, "error": "local only"}, status_code=403)
    job = _SETUP_JOBS.get(jid)
    if not job:
        return JSONResponse({"ok": False, "error": "no such job"}, status_code=404)
    return {"ok": True, "done": job["done"], "success": job["ok"],
            "log": job["log"][-12:], "env": _env_status() if job["done"] else None}


@app.post("/api/setup")
def api_setup_post(body: SetupBody):
    st = _setup_state()
    if body.tunnel in ("ngrok", "cloudflare", "none"):
        st["tunnel"] = body.tunnel
    if body.ngrokToken.strip():
        st["ngrok_token"] = body.ngrokToken.strip()
        # Best effort: hand the token to a locally installed ngrok agent so
        # the tunnel task needs no extra args. Failure is non-fatal — the
        # token stays in setup.json either way.
        ngrok = shutil.which("ngrok")
        if ngrok:
            try:
                subprocess.run(
                    [ngrok, "config", "add-authtoken", st["ngrok_token"]],
                    capture_output=True, timeout=20,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                )
            except Exception:
                pass
    try:
        with open(SETUP_FILE, "w", encoding="utf-8") as fh:
            json.dump(st, fh, indent=2)
    except OSError as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:200]}, status_code=500)
    if body.authUser.strip() and body.authPass:
        import hashlib

        policy = {
            "user": body.authUser.strip()[:64],
            "pass_sha256": hashlib.sha256(body.authPass.encode()).hexdigest(),
        }
        try:
            with open(AUTH_POLICY_FILE, "w", encoding="utf-8") as fh:
                json.dump(policy, fh, indent=2)
        except OSError as exc:
            return JSONResponse({"ok": False, "error": str(exc)[:200]}, status_code=500)
    return {"ok": True, "tunnel": st.get("tunnel") or "none"}


# ---------- asset integrity ----------

_ASSET_FILES = [
    "index.html", "style.css", "color-chart.js", "app.js", "pull-refresh.js",
    "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png",
    "icon-maskable-512.png", "devchat-wordmark.png", "devchat-header.png",
    "fonts/orbitron-700.woff2",
]


def _asset_bytes(name):
    """The exact bytes a client receives — index.html and sw.js get their
    version stamps re-written at serve time, so hash the rewritten body."""
    raw = open(os.path.join(STATIC, name), "rb").read()
    if name == "index.html":
        return re.sub(r"\?v=\d+", "?v=" + _ui_version(), raw.decode("utf-8")).encode()
    if name == "sw.js":
        return re.sub(r"dvb-v\d+", "dvb-v" + _ui_version(), raw.decode("utf-8")).encode()
    return raw


@app.get("/api/ui_manifest")
def api_ui_manifest():
    """Expected build + sha256 of every shipped asset. The phone hashes the
    files it fetched and diffs against this — a stale cache anywhere in the
    chain (SW, browser, Cloudflare edge) shows up as a named mismatch
    instead of a mystery 'old UI'."""
    files = {}
    for name in _ASSET_FILES:
        try:
            b = _asset_bytes(name)
            files[name] = {"sha256": hashlib.sha256(b).hexdigest(), "bytes": len(b)}
        except OSError:
            pass
    return {"version": _ui_version(), "files": files}


# --- Panasonic projector control (PJLink, port 4352) -----------------------
# LAN-only HTTP shim for the SmartThings "HTTP Devices" Edge driver.
# GET /projector/left/on|off|status -> plain "on"/"off" so the driver's
# polling keeps the switch truthful even when the IR remote is used.
PROJECTORS = {"left": "192.0.2.10", "right": "192.0.2.11"}


def _pjlink(ip, cmd):
    with socket.create_connection((ip, 4352), timeout=5) as s:
        s.settimeout(5)
        s.recv(64)  # "PJLINK 0" banner (no auth on these units)
        s.sendall(cmd.encode("ascii") + b"\r")
        return s.recv(256).decode("ascii", "replace").strip()


@app.get("/projector/{which}/{action}")
def projector(which: str, action: str, request: Request):
    # Power control over HTTP: restrict to localhost + private LAN clients so
    # this stays out of reach of the public Cloudflare tunnel.
    c = request.client.host if request.client else ""
    if not (c in ("127.0.0.1", "::1") or c.startswith(("10.", "192.168.", "169.254."))
            or re.match(r"172\.(1[6-9]|2\d|3[01])\.", c)):
        return PlainTextResponse("local only", status_code=403)
    ip = PROJECTORS.get(which.lower())
    if not ip:
        return PlainTextResponse("unknown projector", status_code=404)
    try:
        if action == "on":
            r = _pjlink(ip, "%1POWR 1")
            return PlainTextResponse("on" if r.endswith("=OK") else r)
        if action == "off":
            r = _pjlink(ip, "%1POWR 0")
            return PlainTextResponse("off" if r.endswith("=OK") else r)
        if action == "status":
            r = _pjlink(ip, "%1POWR ?")
            # 1=on, 3=warming -> on; 0=standby, 2=cooling -> off
            return PlainTextResponse("on" if r.endswith(("=1", "=3")) else "off")
        return PlainTextResponse("unknown action", status_code=404)
    except OSError as e:
        return PlainTextResponse("unreachable", status_code=502)


@app.get("/")
def index():
    # Asset ?v= pins are re-stamped to the current UI build at serve time —
    # bumping APP_VERSION busts every cache key (css, sw, manifest) without
    # hand-editing each pin, which is how stale stylesheets shipped.
    html = open(os.path.join(STATIC, "index.html"), encoding="utf-8").read()
    html = re.sub(r"\?v=\d+", "?v=" + _ui_version(), html)
    return HTMLResponse(html)


@app.get("/static/sw.js")
def service_worker():
    # Registered with scope "./" — under the /devin proxy that's /devin/,
    # broader than the script's own /static/ dir, so it needs this header.
    # The cache name is re-stamped to the UI build too, so each release
    # reinstalls the worker and drops the old precache automatically.
    js = open(os.path.join(STATIC, "sw.js"), encoding="utf-8").read()
    js = re.sub(r"dvb-v\d+", "dvb-v" + _ui_version(), js)
    return HTMLResponse(
        js,
        media_type="application/javascript",
        headers={"Service-Worker-Allowed": "/"},
    )


@app.middleware("http")
async def no_cache_static(request, call_next):
    res = await call_next(request)
    p = request.url.path
    # UI shell must revalidate every load — heuristic browser/PWA caching
    # pinned stale index.html/app.js builds (version stayed old after
    # refresh). no-cache still allows cheap 304s via ETag.
    if request.method == "GET" and (p == "/" or p.startswith("/static/")):
        res.headers["Cache-Control"] = "no-cache"
    return res


app.mount("/static", StaticFiles(directory=STATIC), name="static")


if __name__ == "__main__":
    _restore_jobs()
    host = os.environ.get("DEVIN_BRIDGE_HOST", "127.0.0.1")
    port = int(os.environ.get("DEVIN_BRIDGE_PORT", "8765"))
    uvicorn.run(app, host=host, port=port, log_level="warning")
