import os
import tempfile
import unittest
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient

import app


PNG_SIG = b"\x89PNG\r\n\x1a\n" + b"shared-png-body"


class ShareTargetTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_attach_dir = app.ATTACH_DIR
        app.ATTACH_DIR = os.path.join(self.tmp.name, "attachments")
        os.makedirs(app.ATTACH_DIR, exist_ok=True)

    def tearDown(self):
        app.ATTACH_DIR = self.old_attach_dir
        self.tmp.cleanup()

    def test_share_target_saves_image_and_redirects_with_id(self):
        client = TestClient(app.app)
        r = client.post(
            "/share-target",
            files={"image": ("shot one.png", PNG_SIG, "image/png")},
            follow_redirects=False,
        )
        self.assertIn(r.status_code, (303, 307))
        loc = r.headers["location"]
        self.assertTrue(loc.startswith("/?shared_image="), loc)
        qs = parse_qs(urlparse(loc).query)
        aid = qs["shared_image"][0]
        self.assertRegex(aid, r"^[a-f0-9]{16}$")
        self.assertEqual(qs["shared_name"][0], "shot one.png")
        self.assertTrue(os.path.exists(os.path.join(app.ATTACH_DIR, aid + ".png")))

    def test_share_target_honors_forwarded_prefix(self):
        client = TestClient(app.app)
        r = client.post(
            "/share-target",
            files={"image": ("shot.png", PNG_SIG, "image/png")},
            headers={"x-forwarded-prefix": "/devin"},
            follow_redirects=False,
        )
        self.assertIn(r.status_code, (303, 307))
        self.assertTrue(r.headers["location"].startswith("/devin/?shared_image="), r.headers["location"])

    def test_share_target_rejects_non_image_with_error_redirect(self):
        client = TestClient(app.app)
        r = client.post(
            "/share-target",
            files={"image": ("notes.txt", b"not an image", "text/plain")},
            follow_redirects=False,
        )
        self.assertIn(r.status_code, (303, 307))
        self.assertIn("shared_error=", r.headers["location"])


if __name__ == "__main__":
    unittest.main()
