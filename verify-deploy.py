"""End-to-end deploy check: fetch every shipped asset through the PUBLIC
URL and compare to the bridge's own manifest. Catches staleness anywhere
in the serving chain (Cloudflare edge, proxy, SW precache) — the class of
bug that let a v96 stylesheet ride along with a v123 app.

Run after any UI deploy:  python verify-deploy.py
Exit 0 = every byte on the wire matches disk. Exit 1 = named mismatches.

Defaults to the local origin: the public hostname sits behind Cloudflare
Access, which a bare script can't authenticate through — the PHONE covers
the edge side itself (app.js verifyAssets() runs the same hash diff at
boot with its Access session and reports into bridge.log).
"""
import hashlib
import json
import re
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
if not BASE.endswith("/"):
    BASE += "/"
UA = {"User-Agent": "DevChat-Bridge/1.0"}  # Cloudflare blocks python-urllib


def fetch(url, binary=True):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=20) as r:
        body = r.read()
    return body if binary else body.decode("utf-8")


def sha(b):
    return hashlib.sha256(b).hexdigest()


def main():
    man = json.loads(fetch(BASE + "api/ui_manifest"))
    version = man["version"]
    print(f"build v{version}")

    bad = []

    # 1) The served index.html: pins must all read the current version,
    #    and the body must hash to the manifest entry.
    html = fetch(BASE, binary=False)
    pins = re.findall(r'static/([^?"\']+)\?v=(\d+)', html)
    for name, v in pins:
        if v != version:
            bad.append(f"index.html pins {name} at v{v}")
    if sha(html.encode()) != man["files"]["index.html"]["sha256"]:
        bad.append("index.html body hash mismatch")

    # 2) Every static asset over the wire vs the manifest hash.
    for name, meta in man["files"].items():
        if name == "index.html":
            continue
        body = fetch(BASE + "static/" + name)
        if name == "sw.js":
            # cache name is re-stamped per request; compare hash anyway —
            # manifest hashes the same rewritten form.
            pass
        if sha(body) != meta["sha256"]:
            bad.append(f"{name} hash mismatch ({len(body)} bytes on wire)")

    # 3) The SW itself must advertise the current cache name.
    sw = fetch(BASE + "static/sw.js", binary=False)
    m = re.search(r'dvb-v(\d+)', sw)
    if not m or m.group(1) != version:
        bad.append(f"sw.js cache name is dvb-v{m.group(1) if m else '?'}")

    if bad:
        print("STALE:")
        for b in bad:
            print("  - " + b)
        return 1
    print(f"all {len(man['files'])} assets verified over the wire")
    return 0


if __name__ == "__main__":
    sys.exit(main())
