# Deleron DevChat

**Talk to the Devin app from your android phone.** Speak or type — Devin answers
out loud. ([Devin](https://devin.ai) is the AI software engineer from
Cognition — it writes and runs code for you on your computer.)

A tiny helper app (the *bridge*) runs on your computer, and your phone
reaches it through a secure tunnel (**ngrok** — or Cloudflare if you own a
domain). It's the same Devin you already use, so everything stays in sync.

**v142** · Android phones (iPhone users: use the official Devin app instead).

**→ [Start Here guide](https://mgrove99.github.io/devchat/)** — the full setup
walkthrough with one-line installers. Start there.

## Demo

https://github.com/mgrove99/devchat/raw/main/assets/Devchat-android.mp4

DevChat on Android — voice in, voice out, live while Devin works.

## How it works

```
Your phone (DevChat app icon)
        │  secure tunnel (ngrok / Cloudflare)
This computer (bridge + Devin CLI)
```

## What you get

- Voice in, voice out — tap the mic, talk, hear the answer
- Live progress while Devin works, plus a floating activity bubble
- Multiple chats, attachments (photos/screenshots), per-chat stop
- Settings: text size, chat width, activity bubble look, scrollbars,
  usage readouts, finished-chime, send feedback (replies badge the ⋮ menu)

## Before you start

- **Python 3.10+** — from python.org/downloads (the only manual install)
- **A free ngrok account** — the setup wizard asks for one authtoken
  (Cloudflare Tunnel works too if you own a domain)

## Install

One line per OS — it fetches, unzips, and installs everything, then opens
the setup wizard (installs Devin, connects your tunnel, gives your phone link):

- **Windows** (PowerShell):
  `irm https://github.com/mgrove99/devchat/releases/download/v1.0/DevChat-1.0.zip -OutFile DevChat.zip; Expand-Archive DevChat.zip DevChat; & "DevChat\Install DevChat.cmd"`
- **Mac** (Terminal):
  `curl -L https://github.com/mgrove99/devchat/releases/download/v1.0/DevChat-1.0.zip -o DevChat.zip && unzip DevChat.zip -d DevChat && bash DevChat/devchat/install.sh`

Then on your phone: open the link the wizard gives you, tap
**Add to Home Screen** — DevChat is now an icon like any other app.

Prefer a zip? Grab `DevChat-1.0.zip` from
[Releases](https://github.com/mgrove99/devchat/releases) — Windows users
double-click `Install DevChat.cmd`, Mac users `Install DevChat.command`.

## Uninstall

- **Windows:** `Unregister-ScheduledTask -TaskName DevChatBridge,DevChatTunnel`
- **Mac:** `launchctl unload ~/Library/LaunchAgents/com.deleron.devchat.plist`

## Repo layout

- `app.py` — the bridge server (FastAPI, `127.0.0.1:8765`)
- `static/` — the phone app (index.html, app.js, sw.js, start-here.html)
- `dist/` — the installer payload (`DevChat.zip`, `Install DevChat.*`, `START HERE.html`)
- `install.ps1` / `install.sh` — installers; `make-dist.ps1` rebuilds the zip
