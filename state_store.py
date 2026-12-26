"""Tiny JSON state file: workspace, mode, model, and per-chat state.

Each chat owns its session_id + transcript + last_spoken, so Chat 1 and
Chat 2 are independent Devin conversations. The legacy flat transcript /
session_id / last_spoken keys are migrated into chat c1 on first load.
"""

import json
import os
import re
import threading
import time

_HERE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(_HERE, "state.json")

DEFAULTS = {
    "workspace": r"C:\Projects",
    "session_id": None,      # legacy — migrated into chat c1
    "mode": "bypass",
    "model": None,
    "transcript": [],        # legacy — migrated into chat c1
    "last_spoken": "",       # legacy — migrated into chat c1
    "chats": [],
    "active_chat": "c1",
    "chat_counter": 0,
    "counter": 0,
    "install_id": None,      # minted on first feedback use (devportal_feedback)
    "feedback_name": "",     # optional sender name — saved after first use
    "active_jobs": {},       # live job snapshot — survives bridge restarts
}
MAX_TRANSCRIPT = 300

_lock = threading.Lock()
_state = None


def _load():
    global _state
    if _state is not None:
        return _state
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception:
        data = {}
    _state = dict(DEFAULTS)
    _state.update({k: v for k, v in data.items() if k in DEFAULTS})
    # Mode never persists — every bridge start begins in bypass.
    _state["mode"] = DEFAULTS["mode"]
    if not isinstance(_state["chats"], list) or not _state["chats"]:
        legacy_transcript = _state["transcript"]
        _state["chats"] = [{
            "id": "c1",
            "title": "Chat 1",
            "session_id": _state["session_id"],
            "transcript": legacy_transcript if isinstance(legacy_transcript, list) else [],
            "last_spoken": _state["last_spoken"] or "",
        }]
        _state["chat_counter"] = max(_state["chat_counter"] or 0, 1)
    if not any(c["id"] == _state["active_chat"] for c in _state["chats"]):
        _state["active_chat"] = _state["chats"][0]["id"]
    # Chats saved before the share-target fallback have no "updated" stamp —
    # seed it from list position so "most recently updated" still resolves to
    # the newest chat until real activity writes real timestamps.
    for i, c in enumerate(_state["chats"]):
        c.setdefault("updated", float(i))
    return _state


def save():
    with _lock:
        _load()
        try:
            with open(STATE_FILE, "w", encoding="utf-8") as fh:
                json.dump(_state, fh, indent=2, ensure_ascii=False)
        except Exception:
            pass


def get(key, default=None):
    with _lock:
        return _load().get(key, default)


def set_state(**kw):
    with _lock:
        _load().update(kw)
    save()


def _chat(chat_id=None):
    st = _load()
    cid = chat_id or st["active_chat"]
    for c in st["chats"]:
        if c["id"] == cid:
            return c
    return st["chats"][0]


def chat_session(chat_id=None):
    with _lock:
        return _chat(chat_id).get("session_id")


def _custom_title(c):
    """The user's own name for the chat — anything that isn't the
    auto 'Chat N' pattern."""
    t = (c.get("title") or "").strip()
    return t if t and not re.match(r"^chat\s*\d+$", t, re.I) else ""


def _chat_desc(c):
    """One-line 'what this chat is about' — the user's custom name if set,
    else a snippet of the first user message like Devin Desktop's
    session titles."""
    t = _custom_title(c)
    if t:
        return t
    for m in c.get("transcript") or []:
        if m.get("role") == "user" and (m.get("text") or "").strip():
            t = " ".join(m["text"].split())
            return t[:42] + ("…" if len(t) > 42 else "")
    return ""


def _display_title(c, idx):
    """Position in the list (Chat 1..N) — always the reference number, so
    numbering stays contiguous as chats are deleted. A custom name rides
    in desc instead. Internal ids (c1/c2/…) never change."""
    return "Chat %d" % (idx + 1)


def rename_chat(chat_id, title):
    with _lock:
        c = _chat(chat_id)
        c["title"] = (title or "").strip()
        c["updated"] = time.time()
    save()


def chats_list():
    with _lock:
        return [
            {
                "id": c["id"],
                "title": _display_title(c, i),
                "desc": _chat_desc(c),
                "custom": _custom_title(c),
                "updated": c.get("updated") or 0,
            }
            for i, c in enumerate(_load()["chats"])
        ]


def append_msg(role, text, chat_id=None, attachments=None, warn=False, continued=None):
    with _lock:
        st = _load()
        st["counter"] += 1
        c = _chat(chat_id)
        msg = {"id": st["counter"], "role": role, "text": text}
        if warn:
            msg["warn"] = True
        if continued:
            msg["continued"] = continued
        if attachments:
            msg["attachments"] = attachments
        c["transcript"].append(msg)
        c["transcript"] = c["transcript"][-MAX_TRANSCRIPT:]
        c["updated"] = time.time()
        cid = st["counter"]
    save()
    return cid


def set_chat(chat_id, **kw):
    with _lock:
        c = _chat(chat_id)
        c.update(kw)
        c["updated"] = time.time()
    save()


def defer_prompt(chat_id, prompt):
    """Save a prompt whose turn was interrupted so it can be re-run once
    the interrupting turn finishes (FIFO backlog per chat)."""
    with _lock:
        c = _chat(chat_id)
        c.setdefault("deferred", []).append({"prompt": prompt, "at": time.time()})
        c["updated"] = time.time()
    save()


def pop_deferred(chat_id):
    """Oldest deferred prompt entry for this chat, or None."""
    with _lock:
        c = _chat(chat_id)
        dq = c.get("deferred") or []
        entry = dq.pop(0) if dq else None
        c["deferred"] = dq
    if entry is not None:
        save()
    return entry


def new_chat(title=None):
    with _lock:
        st = _load()
        st["chat_counter"] = (st["chat_counter"] or len(st["chats"])) + 1
        c = {
            "id": "c%d" % st["chat_counter"],
            "title": title or "Chat %d" % st["chat_counter"],
            "session_id": None,
            "transcript": [],
            "last_spoken": "",
            "updated": time.time(),
        }
        st["chats"].append(c)
        st["active_chat"] = c["id"]
        # New chats always open in bypass mode.
        st["mode"] = DEFAULTS["mode"]
    save()
    return dict(c)


def set_active(chat_id):
    with _lock:
        st = _load()
        for c in st["chats"]:
            if c["id"] == chat_id:
                st["active_chat"] = chat_id
                c["updated"] = time.time()
                break
    save()
    return get("active_chat")


def delete_chat(chat_id):
    """Close a chat. Deleting the only chat just wipes it clean (keeps the
    slot); otherwise the neighbor takes over as active when needed."""
    with _lock:
        st = _load()
        chats = st["chats"]
        idx = next((i for i, c in enumerate(chats) if c["id"] == chat_id), None)
        if idx is None:
            return {"ok": False, "error": "no such chat"}
        if len(chats) == 1:
            chats[0].update(session_id=None, transcript=[], last_spoken="")
        else:
            del chats[idx]
            if st["active_chat"] == chat_id:
                st["active_chat"] = chats[min(idx, len(chats) - 1)]["id"]
        active = st["active_chat"]
    save()
    return {"ok": True, "active": active}


def clear_chat(chat_id=None):
    set_chat(chat_id, session_id=None, transcript=[], last_spoken="")


def clear_all_sessions():
    with _lock:
        for c in _load()["chats"]:
            c["session_id"] = None
    save()


def snapshot(chat_id=None):
    with _lock:
        st = _load()
        c = dict(_chat(chat_id))
        c["transcript"] = list(c["transcript"])
        idx = next((i for i, x in enumerate(st["chats"]) if x["id"] == c["id"]), 0)
        return {
            "workspace": st["workspace"],
            "mode": st["mode"],
            "chat": c["id"],
            "chat_title": _display_title(c, idx),
            "chat_desc": _chat_desc(c),
            "chats": [
                {
                    "id": x["id"],
                    "title": _display_title(x, i),
                    "desc": _chat_desc(x),
                    "custom": _custom_title(x),
                    "updated": x.get("updated") or 0,
                }
                for i, x in enumerate(st["chats"])
            ],
            "active_chat": st["active_chat"],
            "session_id": c["session_id"],
            "transcript": c["transcript"],
            "last_spoken": c["last_spoken"],
        }
