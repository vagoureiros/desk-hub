# Desk Hub as a Mac app (Claude desktop "Install as app")

Artifact: https://claude.ai/artifact/SQPG82ZY1yX18w8kuLruFH  (slug cdb84ab7-4c79-4285-8384-8eb3dd019f24)
Build:    python3 tools/build_nd.py && python3 tools/build_artifact.py   -> /home/claude/artifact/{index.html,turntable3d.js}
Publish:  publish_files (index.html, turntable3d.js) to the slug above; capabilities: {desktop:{}}

Why a bridge: artifact pages run under a CSP (no remote audio/images/fetch). Inside the installed app,
with "full-access", tools/desktop.js routes the network through curl:
- radio streams: curl | base64 -> MediaSource -> blob: URL on the same <audio> element
- JSON (radiojar now-playing, radio-browser, iTunes JSONP): curl
- logos / covers: curl -> data: URLs (Image.src and inline style url())
Also: app icon, hidden-inset title bar, menu-bar item (play/pause), Alt+Shift+P shortcut.

Mac-day checklist
1. Open the artifact link in the Claude desktop app -> "Install as app" (banner or artifact menu).
2. Open the app -> press "Allow" on the banner -> allow full access.
3. Test: a station plays; logos + now-playing show; records from Files; 3D turntable loads.
4. If a stream is silent: check its format (MP3 vs AAC) and the MediaSource path in desktop.js.
5. Window drag region on the header, menu-bar item, shortcut, notifications for alarms/timer.
