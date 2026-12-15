import subprocess
import sys
import unittest

from turn_control import TurnControl


def sleeper():
    return subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(60)"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


class TurnControlTest(unittest.TestCase):
    def test_cancel_kills_attached_process(self):
        proc = sleeper()
        try:
            control = TurnControl()
            control.attach(proc)
            control.cancel()
            self.assertIsNotNone(proc.wait(timeout=5))
        finally:
            if proc.poll() is None:
                proc.kill()

    def test_cancel_before_attach_still_kills_process(self):
        proc = sleeper()
        try:
            control = TurnControl()
            control.cancel()
            control.attach(proc)
            self.assertIsNotNone(proc.wait(timeout=5))
        finally:
            if proc.poll() is None:
                proc.kill()


if __name__ == "__main__":
    unittest.main()
