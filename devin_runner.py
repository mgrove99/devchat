"""Spawn headless `devin -p` turns and capture session IDs.

One process per prompt; `-r <session_id>` continues the conversation.
Verified on this machine: print mode + resume works, /ask works in prompts,
swe-2-1 is the Free tier model.
"""

import json
import os
import re
import shutil
import sqlite3
import subprocess
import time

from turn_control import kill_process_tree

DEFAULT_EXE = (
    r"C:\Users\Security\AppData\Local\Programs\Devin\resources\app"
    r"\extensions\windsurf\devin\bin\devin.exe"
)
MODEL = os.environ.get("DEVIN_BRIDGE_MODEL", "swe-2-1")
MODEL_LABEL = os.environ.get("DEVIN_BRIDGE_MODEL_LABEL", "SWE-2.1 · Free")
TURN_TIMEOUT = int(os.environ.get("DEVIN_BRIDGE_TIMEOUT", "900"))

ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\x1b[@-Z\\-_]")
SPOKEN_RE = re.compile(r"<spoken>(.*?)</spoken>", re.DOTALL | re.IGNORECASE)

# Picker catalog — agent profiles (ask/plan) + CLI permission modes.
# Served by GET /api/modes; the phone renders one row per entry.
MODES = [
    {"key": "ask", "label": "Ask",
     "desc": "Questions and answers only — never touches anything."},
    {"key": "plan", "label": "Plan",
     "desc": "Thinks it through and writes a plan — no actions taken."},
    {"key": "normal", "label": "Normal",
     "desc": "Standard mode. Unapproved actions get refused — the bridge can't answer prompts."},
    {"key": "accept-edits", "label": "Accept edits",
     "desc": "File edits run free; commands and risky actions still refused."},
    {"key": "smart", "label": "Smart",
     "desc": "Routine safe work runs on its own; risky actions refused."},
    {"key": "bypass", "label": "Bypass",
     "desc": "Runs everything, never asks — full power."},
    {"key": "autonomous", "label": "Autonomous",
     "desc": "Full run inside the OS sandbox (research preview)."},
]
MODE_KEYS = {m["key"] for m in MODES}
DEFAULT_MODE = "bypass"

# --permission-mode flag value per picker key (CLI accepts: normal,
# accept-edits, smart, dangerous, autonomous).
PERMISSION_FLAG = {
    "ask": "normal",
    "plan": "normal",
    "normal": "normal",
    "accept-edits": "accept-edits",
    "smart": "smart",
    "bypass": "dangerous",
    "autonomous": "autonomous",
}

# Slash command that both switches the session's mode AND runs the rest
# of the line as a prompt (per CLI docs: "with a prompt they switch and
# then run it under the new mode"). Prepended on every turn so a session
# stuck in a read-only profile (the /ask mode-switch incident) snaps back
# to the UI-selected mode instead of staying tool-locked. /ask is the
# documented oneshot; /code is the write-code mode (normal/accept-edits
# were folded into it); /autonomous can't take a prompt so it rides /code
# plus the --sandbox/--permission-mode flags.
MODE_PREFIX = {
    "ask": "/ask",
    "plan": "/plan",
    "normal": "/code",
    "accept-edits": "/code",
    "smart": "/smart",
    "bypass": "/bypass",
    "autonomous": "/code",
}

# Reply-text backstop for a tool-locked session: the agent admitting it
# can't write. Only checked when the UI mode is a write mode — in
# ask/plan these phrases are expected, not a fault.
LOCK_RE = re.compile(
    r"(don['’]?t|do not) have (the )?tools"
    r"|read[- ]only (mode|session|profile|tools)"
    r"|can(['’]?t|not) (make|perform) (any )?(changes|edits|writes)",
    re.IGNORECASE,
)

SPOKEN_SUFFIX = (
    "\n\n[Bridge formatting note — applies to every reply: give your full normal "
    "technical answer first (code, tables, paths, links all fine — it renders in "
    "the chat UI). Then, on the very last line, repeat your reply for "
    "listening wrapped exactly in <spoken>...</spoken> tags. Say the SAME "
    "thing in the SAME order — as close to your exact words as natural "
    "speech allows — just with anything un-readable translated into "
    "plain English: no URLs, no file paths, no markdown symbols, no "
    "code, no tables (describe or skip those, e.g. 'the details are in "
    "the chat'). If the reply was already plain conversational text, "
    "the spoken version should match it almost word for word.]"
)

SPOKEN_SUFFIX_SUMMARY = (
    "\n\n[Bridge formatting note — applies to every reply: give your full normal "
    "technical answer first (code, tables, paths, links all fine — it renders in "
    "the chat UI). Then, on the very last line, add a spoken recap wrapped "
    "exactly in <spoken>...</spoken> tags. Cover the MAIN POINTS of your reply "
    "in a few conversational sentences — enough that a listener gets the whole "
    "idea without every detail. No URLs, no file paths, no markdown symbols, "
    "no code, no tables — describe anything important in plain English.]"
)


def find_devin():
    exe = os.environ.get("DEVIN_EXE") or shutil.which("devin")
    if exe:
        return exe
    return DEFAULT_EXE if os.path.exists(DEFAULT_EXE) else "devin"


def _flags():
    return subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0


def _clean(text):
    return ANSI_RE.sub("", text or "").strip()


def build_prompt(text, mode, voice="full"):
    """Re-assert the UI-selected mode on every message: prepend the
    mode's slash command so the session's agent profile follows the
    picker even if a previous turn left it in a read-only profile.
    voice = the device's readback mode — 'full' mirrors the reply
    near-verbatim, 'summary' asks for a short spoken recap."""
    prompt = text.strip()
    cmd = MODE_PREFIX.get(mode)
    if cmd and not prompt.lower().startswith("/"):
        prompt = f"{cmd} {prompt}"
    suffix = SPOKEN_SUFFIX_SUMMARY if voice == "summary" else SPOKEN_SUFFIX
    return prompt + suffix


_models_cache = {"at": 0.0, "models": []}
MODELS_TTL = 300

# `devin models list` doesn't report vision support, so we keep a curated
# map. Verified by test turns on 2026-12-20: swe-2-1 and swe-2 read images,
# swe-2-flash does not. Frontier families (Claude/GPT/Gemini/Grok/Kimi)
# are multimodal; unlisted families stay None = unknown.
IMAGE_OK_FAMILIES = {
    "swe-2-1", "swe-2",
    "claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5",
    "claude-opus-4.7", "claude-opus-4.8", "claude-opus-5",
    "claude-5-fable", "claude-fable-5-1", "claude-sonnet-5",
    "claude-haiku-5-5", "claude-opus-4.6", "claude-sonnet-4.6",
    "gpt-6-3-astra", "gpt-6-2-astra", "gpt-6-astra", "gpt-6-sol",
    "gpt-6-luna", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna",
    "gpt-6-2-sol", "gpt-6-1-sol", "gpt-6-1-terra",
    "gpt-5.4", "gpt-5.5", "gpt-5.4-mini",
    "gemini-4-carbon", "gemini-3.8-flash", "gemini-3.5-flash",
    "gemini-3.6-flash", "gemini-3.7-flash", "gemini-4-argon",
    "gemini-4-hydrogen", "gemini-4-neon", "gemini-helium",
    "grok-4-6", "grok-4-7", "kimi-k3-1-pro", "kimi-k3", "kimi-k2.6",
    "kimi-k2.7",
}
IMAGE_NO_FAMILIES = {"swe-2-flash", "swe-1.6", "swe-1.7"}


def _image_support(family_uid):
    if family_uid in IMAGE_OK_FAMILIES:
        return True
    if family_uid in IMAGE_NO_FAMILIES:
        return False
    return None


def list_models():
    """Flatten `devin models list --format json` into picker rows (cached ~5 min)."""
    now = time.time()
    if _models_cache["models"] and now - _models_cache["at"] < MODELS_TTL:
        return _models_cache["models"]
    try:
        cp = subprocess.run(
            [find_devin(), "models", "list", "--format", "json"],
            cwd=os.path.dirname(os.path.abspath(__file__)),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
            creationflags=_flags(),
        )
        data = json.loads(cp.stdout or "{}")
    except Exception:
        return _models_cache["models"] or []
    out = []
    for fam in data.get("families") or []:
        flabel = fam.get("family_label") or ""
        fuuid = (fam.get("family_uid") or "").lower()
        for v in fam.get("variants") or []:
            out.append(
                {
                    "uid": v.get("model_uid"),
                    "label": v.get("label") or v.get("model_uid"),
                    "family": flabel,
                    "desc": v.get("description") or v.get("cost_summary") or "",
                    "tier": v.get("cost_tier") or "",
                    "new": bool(v.get("is_new")),
                    "beta": bool(v.get("is_beta")),
                    "img": _image_support(fuuid),
                }
            )
    # Free tier first — that's what this account uses — then family/label order.
    out.sort(key=lambda m: ("free" not in m["tier"].lower(), m["family"], m["label"]))
    _models_cache.update(at=now, models=out)
    return out


def run_turn(prompt, cwd, session_id=None, mode=DEFAULT_MODE, model=None, timeout=TURN_TIMEOUT, control=None, on_start=None):
    """One devin -p turn. Returns {ok, text|error}; control can cancel it."""
    args = [find_devin()]
    if session_id:
        args += ["-r", session_id]
    args += ["--model", model or MODEL, "--respect-workspace-trust", "false"]
    if mode == "autonomous":
        args += ["--sandbox"]
    args += ["--permission-mode", PERMISSION_FLAG.get(mode, "normal")]
    args += ["-p", "--", prompt]

    try:
        proc = subprocess.Popen(
            args,
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=_flags(),
        )
    except Exception as exc:  # exe missing, cwd missing, etc.
        return {"ok": False, "error": f"Could not start devin: {exc}"}

    if control:
        control.attach(proc)
    if on_start:
        try:
            on_start(proc)
        except Exception:
            pass

    deadline = time.monotonic() + timeout
    while True:
        if control and control.cancelled():
            control.kill()
            proc.communicate()
            return {"ok": False, "cancelled": True, "error": "Stopped."}
        try:
            stdout, stderr = proc.communicate(timeout=0.25)
            break
        except subprocess.TimeoutExpired:
            if time.monotonic() >= deadline:
                kill_process_tree(proc)
                proc.communicate()
                return {"ok": False, "error": "Devin took too long and was stopped."}

    out, err = _clean(stdout), _clean(stderr)
    if control and control.cancelled():
        # Stop raced the poll: taskkill ended communicate() before the top-of-
        # loop check could run. Report a clean stop, not the raw exit code.
        return {"ok": False, "cancelled": True, "error": "Stopped."}
    if proc.returncode != 0:
        detail = err or out or f"devin exited with code {proc.returncode}"
        return {"ok": False, "error": detail[:2000]}
    return {"ok": True, "text": out or "(empty reply)"}


def latest_session_id(cwd):
    """Newest session in this directory (the turn we just ran)."""
    try:
        cp = subprocess.run(
            [find_devin(), "list", "--format", "json"],
            cwd=cwd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
            creationflags=_flags(),
        )
        rows = json.loads(cp.stdout or "[]")
    except Exception:
        return None
    if not rows:
        return None
    rows.sort(key=lambda r: r.get("last_activity_at") or 0, reverse=True)
    return rows[0].get("id")


def extract_spoken(text):
    m = SPOKEN_RE.search(text or "")
    return m.group(1).strip() if m else ""


SESSIONS_DB = os.path.join(
    os.environ.get("APPDATA") or os.path.expanduser(r"~\AppData\Roaming"),
    "devin",
    "cli",
    "sessions.db",
)


def session_tools_ok(session_id):
    """True when the session DB shows a tool-enabled profile (anything but
    ask/plan). None when unknown — no session yet or no DB row — which the
    UI treats as unconfirmed, not failed."""
    m = session_agent_mode(session_id)
    if m is None:
        return None
    return m not in ("ask", "plan")


def session_agent_mode(session_id):
    """The session's stored agent mode ('ask'/'plan'/'bypass'/…) from the
    CLI's session DB. Authoritative tool-lock signal: 'ask' or 'plan'
    here while the UI shows a write mode means the session is read-only."""
    if not session_id:
        return None
    try:
        db = sqlite3.connect(
            "file:%s?mode=ro" % SESSIONS_DB.replace("\\", "/"),
            uri=True,
            timeout=1,
        )
        try:
            row = db.execute(
                "select agent_mode from sessions where id=?",
                (session_id,),
            ).fetchone()
        finally:
            db.close()
    except Exception:
        return None
    return row[0] if row else None


def session_activity(session_id):
    """Real progress signal for a running turn: the session's latest
    tool-call title ("Ran npm test", "Read file") and seconds since it
    last wrote to the session DB — the difference between working and
    stuck. None when the session isn't known/derivable."""
    if not session_id:
        return None
    try:
        db = sqlite3.connect(
            "file:%s?mode=ro" % SESSIONS_DB.replace("\\", "/"),
            uri=True,
            timeout=1,
        )
        try:
            row = db.execute(
                "select tool_call_json from tool_call_state "
                "where session_id=? order by rowid desc limit 1",
                (session_id,),
            ).fetchone()
            act = db.execute(
                "select last_activity_at from sessions where id=?",
                (session_id,),
            ).fetchone()
        finally:
            db.close()
    except Exception:
        return None
    title = ""
    if row and row[0]:
        try:
            title = (json.loads(row[0]).get("title") or "")[:80]
        except Exception:
            title = ""
    age = None
    if act and act[0]:
        ts = act[0]
        # Writers disagree on units (CLI stores epoch seconds; guard for ms).
        age = max(0, int(time.time() - (ts / 1000 if ts > 1e11 else ts)))
    return {"line": title, "age": age}


def _last_role_message(session_id, role):
    """Latest message of a given role recorded for a session in the CLI's
    session DB — the ground truth for what Devin saw/produced."""
    if not session_id:
        return ""
    try:
        db = sqlite3.connect(
            "file:%s?mode=ro" % SESSIONS_DB.replace("\\", "/"),
            uri=True,
            timeout=1,
        )
        try:
            rows = db.execute(
                "select chat_message from message_nodes "
                "where session_id=? order by rowid desc limit 40",
                (session_id,),
            ).fetchall()
        finally:
            db.close()
    except Exception:
        return ""
    for (blob,) in rows:
        try:
            msg = json.loads(blob)
        except Exception:
            continue
        if msg.get("role") == role and (msg.get("content") or "").strip():
            return msg["content"].strip()
    return ""


def last_assistant_message(session_id):
    """Latest assistant reply text recorded for a session — used to
    recover a reply when the bridge that spawned the turn restarted and
    the devin process finished orphaned."""
    return _last_role_message(session_id, "assistant")


def session_user_received(session_id, sent_text):
    """Did a specific send land in this session? Scans user-role rows for
    one containing the sent text's normalized head — position-proof (the
    CLI re-appends transcripts per node, and internal jobs like the
    summarizer also write 'user' rows, so 'latest' is meaningless).
    Returns True/False, or None when we can't judge (no session/text)."""
    if not session_id or not sent_text:
        return None
    needle = " ".join(str(sent_text).split())[:24].lower()
    if not needle:
        return None
    try:
        db = sqlite3.connect(
            "file:%s?mode=ro" % SESSIONS_DB.replace("\\", "/"),
            uri=True,
            timeout=1,
        )
        try:
            rows = db.execute(
                "select chat_message from message_nodes "
                "where session_id=? order by rowid desc limit 4000",
                (session_id,),
            ).fetchall()
        finally:
            db.close()
    except Exception:
        return None
    for (blob,) in rows:
        try:
            msg = json.loads(blob)
        except Exception:
            continue
        if msg.get("role") != "user":
            continue
        hay = " ".join(str(msg.get("content") or "").split()).lower()
        if needle in hay:
            return True
    return False


def latest_activity():
    """Newest write anywhere in the CLI sessions DB, regardless of which
    session wrote it — a liveness signal for turns that aren't linked to
    a session row yet (new chats have no session_id until the first reply
    lands, so per-job activity is blind for them)."""
    try:
        db = sqlite3.connect(
            "file:%s?mode=ro" % SESSIONS_DB.replace("\\", "/"),
            uri=True,
            timeout=1,
        )
        try:
            act = db.execute(
                "select last_activity_at from sessions "
                "order by last_activity_at desc limit 1"
            ).fetchone()
        finally:
            db.close()
    except Exception:
        return None
    if not act or not act[0]:
        return None
    ts = act[0]
    return {"age": max(0, int(time.time() - (ts / 1000 if ts > 1e11 else ts)))}


def strip_spoken(text):
    return SPOKEN_RE.sub("", text or "").strip()
