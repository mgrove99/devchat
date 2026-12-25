# Deleron DevChat

**Talk to the Devin app from your phone.** Speak or type — Devin answers
out loud. ([Devin](https://devin.ai) is the AI software engineer from
Cognition — it writes and runs code for you on your computer.)

A tiny helper app (the *bridge*) runs on your computer, and your phone
reaches it through a secure tunnel (**ngrok** — or Cloudflare if you own a
domain). It's the same Devin you already use, so everything stays in sync.

**v1.0** · Android phones (iPhone users: use the official Devin app instead).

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

- **Python 3.10+** — from python.org/downloads
- **Devin already set up on this computer** — devin.ai, open once, sign in
- **One connection option** (pick during setup):
  - **ngrok** — the easy one. Free account, paste one code, done. Free
    plan includes one permanent address.
  - **Cloudflare Tunnel** — only if you already own a domain on Cloudflare.

## Install

1. Unzip `DevChat.zip` somewhere permanent (e.g. `Documents/DevChat`).
2. Run the installer:
   - **Windows:** double-click `Install DevChat.cmd`
   - **Mac:** `bash "Install DevChat.sh"`
3. On your phone: open the link the setup page gives you, tap
   **Add to Home Screen** — DevChat is now an icon like any other app.

The installer sets everything up in its own space, starts DevChat on
every login, configures your chosen tunnel, and opens a setup page in
your browser for the last details.

## Uninstall

- **Windows:** `Unregister-ScheduledTask -TaskName DevChatBridge,DevChatTunnel`
- **Mac:** `launchctl unload ~/Library/LaunchAgents/com.deleron.devchat.plist`

## Repo layout

- `app.py` — the bridge server (FastAPI, `127.0.0.1:8765`)
- `static/` — the phone app (index.html, app.js, sw.js, start-here.html)
- `dist/` — the installer payload (`DevChat.zip`, `Install DevChat.*`, `START HERE.html`)
- `install.ps1` / `install.sh` — installers; `make-dist.ps1` rebuilds the zip
