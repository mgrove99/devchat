"""Devin account usage — daily/weekly quota, plan cycle, on-demand balance.

Calls the same GetUserStatus Connect-RPC the CLI's /usage panel uses,
authenticated with the windsurf_api_key in devin's credentials.toml —
no extra secrets. Cached briefly so the phone's corner pill doesn't
hammer the API on every poll.
"""

import json
import os
import re
import time
import urllib.request
from datetime import datetime

_CRED = os.path.join(
    os.environ.get("APPDATA") or os.path.expanduser(r"~\AppData\Roaming"),
    "devin",
    "credentials.toml",
)
_SERVICE = "/exa.seat_management_pb.SeatManagementService/GetUserStatus"
_DEFAULT_HOST = "https://server.codeium.com"
_TTL = 60
_cache = {"at": 0.0, "data": None}


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _iso_to_unix(s):
    try:
        return int(datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp())
    except Exception:
        return None


def _credentials():
    try:
        with open(_CRED, encoding="utf-8") as fh:
            text = fh.read()
    except OSError:
        return None, _DEFAULT_HOST
    key = re.search(r'windsurf_api_key\s*=\s*"([^"]+)"', text)
    host = re.search(r'api_server_url\s*=\s*"([^"]+)"', text)
    return (
        key.group(1) if key else None,
        (host.group(1).rstrip("/") if host else _DEFAULT_HOST),
    )


def _fetch(key, host):
    meta = {
        "api_key": key,
        "ide_name": "devin-cli",
        "ide_version": "1.0.0",
        "extension_name": "chisel",
        "extension_version": "1.0.0",
        "locale": "en",
    }
    req = urllib.request.Request(
        host + _SERVICE,
        data=json.dumps({"metadata": meta}).encode(),
        headers={
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


def get_usage(force=False):
    """Normalized usage dict for the UI. Raises on failure."""
    now = time.time()
    if not force and _cache["data"] and now - _cache["at"] < _TTL:
        return _cache["data"]
    key, host = _credentials()
    if not key:
        raise RuntimeError("devin credentials not found")
    raw = _fetch(key, host)
    us = raw.get("userStatus") or {}
    ps = us.get("planStatus") or {}
    pi = ps.get("planInfo") or {}
    di = pi.get("devinInfo") or {}
    overage = _int(ps.get("overageBalanceMicros"))
    data = {
        "ok": True,
        "plan": pi.get("planName") or us.get("teamsTier") or "",
        "billing": pi.get("billingStrategy") or "",
        "day_pct": ps.get("dailyQuotaRemainingPercent"),
        "week_pct": ps.get("weeklyQuotaRemainingPercent"),
        "day_reset": _int(ps.get("dailyQuotaResetAtUnix")),
        "week_reset": _int(ps.get("weeklyQuotaResetAtUnix")),
        "plan_start": _iso_to_unix(ps.get("planStart")),
        "plan_end": _iso_to_unix(ps.get("planEnd")),
        "overage_usd": overage / 1e6 if overage is not None else None,
        "manage_url": "https://app.devin.ai/settings/usage",
        "org": di.get("accountDisplayName") or "",
        "fetched_at": int(now),
    }
    _cache.update(at=now, data=data)
    return data
