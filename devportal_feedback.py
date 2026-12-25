"""DevPortal feedback loop — outbound feedback plus unread-reply polling.

The portal is a separate service; this module is the thin urllib client
(no new deps). Auth is a shared app secret in X-App-Secret identifying
DevChat itself — installs are distinguished by a persisted uuid, not a
user login.

Paste the real secret into the environment before publishing:
    setx DEVPORTAL_APP_SECRET "<value>"   (then restart the bridge)
"""

import json
import os
import platform
import urllib.request
import uuid

import state_store as store

PORTAL_URL = "https://devportal.example.com"
APP_ID = "devchat"
APP_SECRET = os.environ.get("DEVPORTAL_APP_SECRET", "")
_TIMEOUT = 15


def configured():
    """False until DEVPORTAL_APP_SECRET is set — the UI hides the whole
    feedback bar rather than offering a form that can only fail."""
    return bool(APP_SECRET)


def install_id():
    """Stable per-install uuid, minted on first use and kept in state.json."""
    iid = store.get("install_id")
    if not iid:
        iid = uuid.uuid4().hex
        store.set_state(install_id=iid)
    return iid


def client_info(ui_version="", submitter=None):
    """Bridge-side facts plus, when given, a 'submitter' block describing
    the device actually held by the user (the phone browser's UA etc.) —
    without it every ticket only ever describes the PC running this."""
    info = {
        "version": ui_version or "",
        "app": APP_ID,
        "os": "%s %s" % (platform.system(), platform.release()),
        "platform": platform.platform(),
        "machine": platform.machine(),
        "python": platform.python_version(),
        "installId": install_id(),
    }
    if submitter:
        info["submitter"] = submitter
        # Portal sanitizeClientInfo only keeps whitelisted SCALARS — nested
        # objects are dropped — so the phone facts also go out flat as sub*.
        flat = {
            "subUa": submitter.get("ua"),
            "subPlatform": submitter.get("platform"),
            "subOsName": submitter.get("osName"),
            "subOsVersion": submitter.get("osVersion"),
            "subModel": submitter.get("model"),
            "subMobile": submitter.get("mobile"),
            "subScreen": submitter.get("screen"),
            "subLang": submitter.get("lang"),
            "subTouch": submitter.get("touch"),
        }
        info.update({k: v for k, v in flat.items() if v is not None and v != ""})
    return info


def _headers():
    # Cloudflare bans the default Python-urllib agent (error 1010), so we
    # must send our own UA on every request.
    return {
        "Content-Type": "application/json",
        "X-App-Secret": APP_SECRET,
        "User-Agent": "DevChat-Bridge/1.0",
    }


def _post(path, payload):
    req = urllib.request.Request(
        PORTAL_URL + path,
        data=json.dumps(payload).encode(),
        headers=_headers(),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=_TIMEOUT) as resp:
        body = resp.read().decode()
        return json.loads(body) if body.strip() else {}


def _get(path):
    req = urllib.request.Request(PORTAL_URL + path, headers=_headers())
    with urllib.request.urlopen(req, timeout=_TIMEOUT) as resp:
        body = resp.read().decode()
        return json.loads(body) if body.strip() else {}


def get_text(path, timeout=8):
    """Raw text fetch — for the hosted feedback UI bundle (not JSON)."""
    req = urllib.request.Request(PORTAL_URL + path, headers=_headers())
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", "replace")


def send_feedback(subject, message, want_reply=False, name="", ui_version="", submitter=None):
    """Forward one feedback submission to the portal. A non-blank name is
    remembered locally so the form never asks twice; blank is never
    re-prompted either — the field just stays empty."""
    name = (name or "").strip()
    if name:
        store.set_state(feedback_name=name)
    return _post("/feedback", {
        "app": APP_ID,
        "installId": install_id(),
        "subject": (subject or "").strip()[:200],
        "message": (message or "").strip()[:8000],
        "wantReply": bool(want_reply),
        "name": name,
        "clientInfo": client_info(ui_version, submitter),
    })


def reply(thread_id, message, want_reply=None, reopen=False, ui_version="", submitter=None):
    """User reply on an existing thread — same endpoint TrayOps uses.
    reopen=True resurrects a closed ticket with the reply attached."""
    return _post("/feedback/reply", {
        "threadId": (thread_id or "").strip(),
        "installId": install_id(),
        "message": (message or "").strip()[:8000],
        "wantReply": want_reply,
        "reopen": bool(reopen),
        "clientInfo": client_info(ui_version, submitter),
    })


def close_thread(thread_id):
    return _post("/feedback/close", {
        "threadId": (thread_id or "").strip(),
        "installId": install_id(),
    })


def reopen_thread(thread_id):
    return _post("/feedback/reopen", {
        "threadId": (thread_id or "").strip(),
        "installId": install_id(),
    })


def replies():
    """All reply threads for this install (portal-side schema)."""
    return _get("/replies?app=%s&installId=%s" % (APP_ID, install_id()))


def unread_count():
    """Dot on the feedback bar — replies the user hasn't opened yet.
    Accepts either a top-level unread count or per-thread flags."""
    data = replies()
    if isinstance(data, dict):
        if isinstance(data.get("unread"), int):
            return data["unread"]
        threads = data.get("threads") or data.get("replies") or []
    elif isinstance(data, list):
        threads = data
    else:
        threads = []
    return sum(1 for t in threads if isinstance(t, dict) and (t.get("unread") or t.get("unreadCount")))


def mark_read(thread_id):
    return _post("/replies/read", {
        "app": APP_ID,
        "installId": install_id(),
        "threadId": thread_id,
    })
