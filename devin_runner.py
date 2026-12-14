"""Spawn headless `devin -p` turns and capture session IDs.

One process per prompt; `-r <session_id>` continues the conversation.
Verified on this machine: print mode + resume works, /ask works in prompts,
swe-2-1 is the Free tier model.
"""

import json
import os
import re
import shutil
import subprocess

DEFAULT_EXE = (
    r"C:\Users\Security\AppData\Local\Programs\Devin\resources\app"
    r"\extensions\windsurf\devin\bin\devin.exe"
)
MODEL = os.environ.get("DEVIN_BRIDGE_MODEL", "swe-2-1")
MODEL_LABEL = os.environ.get("DEVIN_BRIDGE_MODEL_LABEL", "SWE-2.1 · Free")
TURN_TIMEOUT = int(os.environ.get("DEVIN_BRIDGE_TIMEOUT", "900"))

ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\x1b[@-Z\\-_]")
SPOKEN_RE = re.compile(r"<spoken>(.*?)</spoken>", re.DOTALL | re.IGNORECASE)

SPOKEN_SUFFIX = (
    "\n\n[Bridge formatting note — applies to every reply: give your full normal "
    "technical answer first (code, tables, paths, links all fine — it renders in "
    "the chat UI). Then, on the very last line, add a one or two sentence "
    "plain-English spoken summary wrapped exactly in <spoken>...</spoken> tags. "
    "Inside the tags: no URLs, no file paths, no markdown symbols, no code — "
    "just words a person can listen to.]"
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


def build_prompt(text, mode):
    prompt = text.strip()
    if mode == "ask" and not prompt.lower().startswith("/"):
        prompt = "/ask " + prompt
    return prompt + SPOKEN_SUFFIX


def run_turn(prompt, cwd, session_id=None, mode="bypass", timeout=TURN_TIMEOUT):
    """One devin -p turn. Returns {ok, text|error, raw_err}."""
    args = [find_devin()]
    if session_id:
        args += ["-r", session_id]
    args += ["--model", MODEL, "--respect-workspace-trust", "false"]
    if mode == "bypass":
        args += ["--permission-mode", "bypass"]
    args += ["-p", "--", prompt]

    try:
        cp = subprocess.run(
            args,
            cwd=cwd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=_flags(),
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "Devin took too long and was stopped."}
    except Exception as exc:  # exe missing, cwd missing, etc.
        return {"ok": False, "error": f"Could not start devin: {exc}"}

    out, err = _clean(cp.stdout), _clean(cp.stderr)
    if cp.returncode != 0:
        detail = err or out or f"devin exited with code {cp.returncode}"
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


def strip_spoken(text):
    return SPOKEN_RE.sub("", text or "").strip()
