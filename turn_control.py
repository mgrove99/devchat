"""Cancellation handle for one headless Devin turn.

The phone Stop button needs to kill the actual `devin -p` process, not just
stop speech playback. This tiny module owns process-tree termination so the
runner and job queue stay small.
"""

import os
import subprocess
import threading


def _flags():
    return subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0


def kill_process_tree(proc):
    """Best-effort kill of proc plus children (taskkill /T on Windows)."""
    if not proc or proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=_flags(),
            check=False,
        )
        try:
            proc.wait(timeout=3)
            return
        except subprocess.TimeoutExpired:
            pass
    try:
        proc.kill()
    except Exception:
        pass


class TurnControl:
    """Thread-safe cancel flag + late-bound child process handle."""

    def __init__(self):
        self._cancelled = threading.Event()
        self._proc = None
        self._lock = threading.Lock()

    def attach(self, proc):
        with self._lock:
            self._proc = proc
        if self.cancelled():
            self.kill()

    def cancel(self):
        self._cancelled.set()
        self.kill()

    def cancelled(self):
        return self._cancelled.is_set()

    def kill(self):
        with self._lock:
            proc = self._proc
        kill_process_tree(proc)
