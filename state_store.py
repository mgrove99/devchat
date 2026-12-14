"""Tiny JSON state file: workspace, session id, mode, transcript."""

import json
import os
import threading

_HERE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(_HERE, "state.json")

DEFAULTS = {
    "workspace": r"C:\Projects",
    "session_id": None,
    "mode": "bypass",
    "transcript": [],
    "last_spoken": "",
    "counter": 0,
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
    if not isinstance(_state["transcript"], list):
        _state["transcript"] = []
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


def append_msg(role, text):
    with _lock:
        st = _load()
        st["counter"] += 1
        st["transcript"].append(
            {"id": st["counter"], "role": role, "text": text}
        )
        st["transcript"] = st["transcript"][-MAX_TRANSCRIPT:]
    save()
    return _state["counter"]


def clear_chat():
    set_state(session_id=None, transcript=[], last_spoken="")


def snapshot():
    with _lock:
        st = _load()
        return {
            "workspace": st["workspace"],
            "session_id": st["session_id"],
            "mode": st["mode"],
            "transcript": list(st["transcript"]),
            "last_spoken": st["last_spoken"],
        }
