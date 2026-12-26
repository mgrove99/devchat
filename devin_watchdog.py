"""Devin session watchdog.

Polls %APPDATA%\\devin\\cli\\sessions.db every POLL_SECS seconds and alerts on:
  - NEW_REPLY:   an assistant reply landed in a session (catches replies the UI dropped)
  - UNANSWERED:  the last node is a user message older than ANSWER_GRACE_SECS
                 (message was delivered but never got a reply)

Run in a spare terminal:  python devin_watchdog.py
"""

import json
import os
import sqlite3
import sys
import time
import datetime
import subprocess

DB = os.path.join(os.environ["APPDATA"], "devin", "cli", "sessions.db")
POLL_SECS = 30
ANSWER_GRACE_SECS = 90    # don't flag unanswered until a reply is this overdue
MAX_UNANSWERED_AGE = 3600 # ignore user messages older than this (abandoned sessions)
NOTIFY = True           # Windows toast via NotifyIcon balloon


def notify(title, text):
    if not NOTIFY:
        return
    ps = (
        "Add-Type -AssemblyName System.Windows.Forms,System.Drawing;"
        "$n=New-Object System.Windows.Forms.NotifyIcon;"
        "$n.Icon=[System.Drawing.SystemIcons]::Information;"
        f"$n.BalloonTipTitle={json.dumps(title)};"
        f"$n.BalloonTipText={json.dumps(text[:250])};"
        "$n.Visible=$true;$n.ShowBalloonTip(8000);Start-Sleep 9;$n.Dispose()"
    )
    subprocess.Popen(["powershell", "-NoProfile", "-Command", ps],
                     creationflags=subprocess.CREATE_NO_WINDOW)


def last_nodes(db):
    q = """
    SELECT m.session_id, m.node_id, m.chat_message, m.created_at, s.title
    FROM message_nodes m
    JOIN sessions s ON s.id = m.session_id
    WHERE m.row_id = (SELECT MAX(row_id) FROM message_nodes WHERE session_id = m.session_id)
      AND s.hidden = 0
    """
    out = {}
    for sid, nid, raw, ts, title in db.execute(q):
        try:
            role = json.loads(raw).get("role")
        except Exception:
            role = None
        out[sid] = {"node": nid, "role": role, "ts": ts, "title": title or sid}
    return out


def main():
    print(f"Watching {DB} every {POLL_SECS}s — Ctrl+C to stop")
    prev = {}
    flagged_unanswered = set()
    while True:
        try:
            db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
            cur = last_nodes(db)
            db.close()
        except Exception as e:
            print(f"[watchdog] db read failed: {e}")
            time.sleep(POLL_SECS)
            continue

        now = time.time()
        for sid, info in cur.items():
            old = prev.get(sid)
            if old and info["node"] != old["node"] and info["role"] == "assistant":
                line = f"[{datetime.datetime.now():%H:%M:%S}] NEW_REPLY  {info['title']}  (session {sid})"
                print(line, flush=True)
                notify("Devin replied", info["title"])
                flagged_unanswered.discard(sid)
            if (info["role"] == "user"
                    and ANSWER_GRACE_SECS < now - info["ts"] < MAX_UNANSWERED_AGE
                    and sid not in flagged_unanswered):
                line = (f"[{datetime.datetime.now():%H:%M:%S}] UNANSWERED {info['title']}  (session {sid}) — "
                        f"user message {int(now - info['ts'])}s old, no reply")
                print(line, flush=True)
                notify("Devin: message unanswered", info["title"])
                flagged_unanswered.add(sid)
            if info["role"] != "user":
                flagged_unanswered.discard(sid)

        prev = cur
        time.sleep(POLL_SECS)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
