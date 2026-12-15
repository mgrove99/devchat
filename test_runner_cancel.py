import subprocess
import threading
import time
import unittest
from unittest.mock import patch

import devin_runner
from turn_control import TurnControl


class FakeProc:
    def __init__(self):
        self.pid = 12345
        self.returncode = None
        self.killed = False

    def poll(self):
        return self.returncode

    def kill(self):
        self.killed = True
        self.returncode = -9

    def communicate(self, timeout=None):
        if self.killed:
            return "", ""
        raise subprocess.TimeoutExpired(["fake-devin"], timeout or 0)


class RunnerCancelTest(unittest.TestCase):
    def test_run_turn_returns_cancelled_when_control_is_cancelled(self):
        fake = FakeProc()
        control = TurnControl()
        result = {}

        def run():
            result.update(
                devin_runner.run_turn(
                    "test prompt", cwd=".", control=control, timeout=10
                )
            )

        with patch("devin_runner.subprocess.Popen", return_value=fake), patch(
            "turn_control.kill_process_tree", lambda proc: proc.kill()
        ):
            thread = threading.Thread(target=run)
            thread.start()
            time.sleep(0.3)
            control.cancel()
            thread.join(3)

        self.assertFalse(thread.is_alive())
        self.assertFalse(result["ok"])
        self.assertTrue(result["cancelled"])
        self.assertTrue(fake.killed)


if __name__ == "__main__":
    unittest.main()
