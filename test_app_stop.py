import time
import unittest
from unittest.mock import patch

import app
import turn_control


def job(jid, status):
    return {
        "id": jid,
        "status": status,
        "text": "",
        "spoken": "",
        "error": "",
        "started": time.time(),
    }


class AppStopTest(unittest.TestCase):
    def tearDown(self):
        with app._jobs_lock:
            for jid in ("queued-test", "running-test"):
                app._jobs.pop(jid, None)
        with app._controls_lock:
            for jid in ("queued-test", "running-test"):
                app._controls.pop(jid, None)

    def test_stop_cancels_queued_and_running_jobs(self):
        queued_control = turn_control.TurnControl()
        running_control = turn_control.TurnControl()
        with app._jobs_lock:
            app._jobs["queued-test"] = job("queued-test", "queued")
            app._jobs["running-test"] = job("running-test", "running")
        with app._controls_lock:
            app._controls["queued-test"] = queued_control
            app._controls["running-test"] = running_control

        with patch.object(app.store, "append_msg", lambda *args: None):
            result = app.api_stop()

        self.assertEqual(result, {"stopped": 2, "chat": None})
        self.assertTrue(queued_control.cancelled())
        self.assertTrue(running_control.cancelled())
        with app._jobs_lock:
            self.assertEqual(app._jobs["queued-test"]["status"], "cancelled")
            self.assertEqual(app._jobs["running-test"]["status"], "running")


if __name__ == "__main__":
    unittest.main()
