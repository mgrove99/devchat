#!/bin/bash
# DevChat installer (macOS) — run via "Install DevChat.sh" at the zip root.
# Flow: Python >=3.10 -> venv+deps -> devin CLI check -> launchd auto-start
#       -> open the /setup wizard. Lives INSIDE the devchat/ folder.
set -e
cd "$(dirname "$0")"
PORT=8765

step() { printf '\n=== %s ===\n' "$1"; }
ok()   { printf '  + %s\n' "$1"; }
warn() { printf '  ! %s\n' "$1"; }

step "Python 3.10+"
PY="$(command -v python3 || true)"
if [ -z "$PY" ]; then
  echo "Python 3.10 or newer is required. Get it from https://www.python.org/downloads/ then re-run."
  exit 1
fi
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)' \
  || { echo "Python 3.10 or newer is required."; exit 1; }
ok "Found $($PY --version 2>&1)"

step "Virtual environment + dependencies"
if [ ! -d .venv ]; then
  "$PY" -m venv .venv && ok "Created .venv"
else
  ok ".venv already exists"
fi
./.venv/bin/pip install --quiet --upgrade pip
./.venv/bin/pip install --quiet -r requirements.txt
ok "Dependencies installed"

step "Devin CLI"
if command -v devin >/dev/null 2>&1; then
  ok "devin found: $(command -v devin)"
else
  warn "The Devin CLI isn't installed or signed in yet."
  warn "No problem — the setup wizard that opens next can install it for you."
fi

step "Auto-start at login (launchd)"
PLIST="$HOME/Library/LaunchAgents/com.deleron.devchat.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.deleron.devchat</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(pwd)/.venv/bin/python</string>
    <string>$(pwd)/app.py</string>
  </array>
  <key>WorkingDirectory</key><string>$(pwd)</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$(pwd)/bridge.log</string>
  <key>StandardErrorPath</key><string>$(pwd)/bridge.log</string>
</dict>
</plist>
EOF
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"
ok "Bridge registered and started on port $PORT"

step "Always-on (optional)"
FV="$(fdesetup status 2>/dev/null || true)"
AL="$(defaults read /Library/Preferences/com.apple.loginwindow autoLoginUser 2>/dev/null || true)"
if [ -n "$AL" ] && ! printf '%s' "$FV" | grep -qi "on"; then
  ok "Automatic login is on and FileVault is off — DevChat comes back after a reboot."
else
  warn "After a reboot this Mac waits at the login screen — DevChat won't answer."
  printf '%s' "$FV" | grep -qi "on" \
    && warn "FileVault is on: System Settings → Privacy & Security → FileVault → Turn Off."
  [ -z "$AL" ] \
    && warn "Automatic login is off: System Settings → Users & Groups → 'Automatically log in as'."
  warn "Optional — skip it if this Mac never reboots unattended."
fi

step "Phone access (tunnel)"
warn "The setup wizard can install and auto-start ngrok for you —"
warn "have your ngrok authtoken handy (dashboard.ngrok.com → Your Authtoken)."

read -r -p "Press Enter to open the setup wizard... " _
open "http://127.0.0.1:$PORT/setup" 2>/dev/null \
  || echo "Open http://127.0.0.1:$PORT/setup in your browser."
