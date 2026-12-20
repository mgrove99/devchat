import os
import tempfile
import unittest
from unittest.mock import patch

import app


PNG_SIG = b"\x89PNG\r\n\x1a\n" + b"fake-png-body"


class AttachmentTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_attach_dir = app.ATTACH_DIR
        self.job_ids = []
        app.ATTACH_DIR = os.path.join(self.tmp.name, "attachments")
        os.makedirs(app.ATTACH_DIR, exist_ok=True)

    def tearDown(self):
        app.ATTACH_DIR = self.old_attach_dir
        self.tmp.cleanup()
        with app._jobs_lock:
            for jid in self.job_ids:
                app._jobs.pop(jid, None)

    def test_image_sig_accepts_png_and_rejects_text(self):
        self.assertEqual(app._image_sig(PNG_SIG), (".png", "image/png"))
        self.assertEqual(app._image_sig(b"not an image"), (None, None))

    def test_send_with_attachment_puts_path_in_prompt_and_meta_in_transcript(self):
        aid = "a" * 16
        path = os.path.join(app.ATTACH_DIR, aid + ".png")
        with open(path, "wb") as fh:
            fh.write(PNG_SIG)

        body = app.SendBody(
            text="what is on this screenshot?",
            chat="c1",
            attachments=[app.AttachmentBody(id=aid, name="screen one.png")],
        )
        state = {
            "mode": "ask",
            "model": "test-model",
            "workspace": ".",
            "active_chat": "c1",
        }
        with patch.object(app, "_ensure_worker", lambda: None), patch.object(
            app.store, "get", lambda key, default=None: state.get(key, default)
        ), patch.object(app.store, "chat_session", lambda chat_id=None: None), patch.object(
            app.store, "append_msg"
        ) as append_msg, patch.object(app._queue, "put") as queue_put:
            result = app.api_send(body)

        self.assertIn("job_id", result)
        self.job_ids.append(result["job_id"])
        queued = queue_put.call_args[0][0]
        prompt = queued[1]
        self.assertIn(path, prompt)
        self.assertIn("read tool", prompt)
        self.assertIn("what is on this screenshot?", prompt)
        append_msg.assert_called_once()
        attachments = append_msg.call_args.kwargs["attachments"]
        self.assertEqual(attachments[0]["id"], aid)
        self.assertEqual(attachments[0]["name"], "screen one.png")
        self.assertNotIn("path", attachments[0])

    def test_send_allows_attachment_only_message(self):
        aid = "b" * 16
        path = os.path.join(app.ATTACH_DIR, aid + ".png")
        with open(path, "wb") as fh:
            fh.write(PNG_SIG)

        body = app.SendBody(chat="c1", attachments=[app.AttachmentBody(id=aid)])
        state = {
            "mode": "ask",
            "model": "test-model",
            "workspace": ".",
            "active_chat": "c1",
        }
        with patch.object(app, "_ensure_worker", lambda: None), patch.object(
            app.store, "get", lambda key, default=None: state.get(key, default)
        ), patch.object(app.store, "chat_session", lambda chat_id=None: None), patch.object(
            app.store, "append_msg"
        ) as append_msg, patch.object(app._queue, "put") as queue_put:
            result = app.api_send(body)

        self.assertIn("job_id", result)
        self.job_ids.append(result["job_id"])
        prompt = queue_put.call_args[0][0][1]
        self.assertIn("Attached image file(s)", prompt)
        self.assertTrue(append_msg.call_args.args[1].startswith("📎 "))


if __name__ == "__main__":
    unittest.main()
