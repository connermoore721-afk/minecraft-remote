# Minecraft Remote 🎮📱

Works with current Minecraft **Java Edition** (1.13 → the latest year-numbered
releases like **26.x**). Control and monitor your server from your phone — start/stop it,
use the console, change the time & weather, read & send chat, get join/leave alerts,
and see a live **world map with player markers in every dimension**
(Overworld · Nether · End). Use it at home or **from anywhere over the internet**.

Modeled on the handheld controller in your photos — "Quiet Plains", the big server
address, the player list, the action buttons, the terrain map with player icons, the
"X joined" banner, and the chat feed.

---

## ⚠️ Read this first (the honest limits)

Your original idea was *"a phone app that hosts the server in the background."* Two
things make that impossible on a normal iPhone, so this project does the achievable,
genuinely-useful version instead:

1. **A phone can't host a Minecraft server in the background.** iOS suspends apps
   seconds after they leave the screen and forbids long‑running servers (it's a
   heavy Java process). So the **server runs on your PC**, and the phone is its
   **remote control** — exactly how the device in your photos works.
2. **An `.ipa` can't be built without a Mac + Xcode** (Apple's signing requirement).
   So you get **both**: a **web app** you can use on your iPhone *right now* (no Mac),
   and the **full native iOS source** to build an `.ipa` when you have a Mac.

Everything else you asked for works: on/off, console, time of day, chat, join
notifications, and a per‑dimension map with player icons.

---

## What's in the box

```
mc-remote/
├── agent/        ← runs on your PC (pure Node.js, no installs). The brain.
├── web/          ← the phone control panel (PWA). Served by the agent.
├── ios/          ← full native iPhone app source (build in Xcode → .ipa)
└── docs/         ← step-by-step setup + remote-access guides
```

### How it fits together
```
   your PC                                   your phone (anywhere)
 ┌─────────────────────────────┐           ┌──────────────────────┐
 │  Minecraft server (Java)    │           │  Web panel  or  iOS   │
 │        ▲  RCON  ▲           │           │        app            │
 │        │        │           │  https    │                       │
 │   ┌────┴────────┴────┐      │◀─tunnel──▶│   (token-secured)     │
 │   │  agent (Node.js) │──────┼───────────┤                       │
 │   └──────────────────┘ HTTP+SSE         └──────────────────────┘
 └─────────────────────────────┘
```

---

## Quick start (3 steps)

1. **On your PC:** enable RCON and run the agent — follow
   **[docs/SERVER-SETUP.md](docs/SERVER-SETUP.md)**. (Install Node, copy
   `config.example.json` → `config.json`, `node server.js`.)
2. **On your phone (same Wi‑Fi):** open `http://YOUR-PC-IP:8765/`, paste the token,
   and tap Share ▸ **Add to Home Screen** to install it like an app.
3. **From anywhere:** set up a free tunnel —
   **[docs/REMOTE-ACCESS.md](docs/REMOTE-ACCESS.md)** — and use that address in the app.

Want the native app too? See **[ios/README-iOS.md](ios/README-iOS.md)**.

---

## Features (and where they came from in your screenshots)

| Your screenshot | In this app |
|---|---|
| "Quiet Plains" + big `10.10.20.167` | **Home** — server name + tappable address |
| player list with `1min` | **Home** — live players with head icons + uptime |
| Music / Light / **Stop** buttons | **Home** — Day / Night / **Start‑Stop** quick bar |
| `2 of 8 — server up 1min` | **Home** — live status line |
| terrain map with player head + name | **Map** — player markers, pan/zoom, grid + optional terrain |
| `manchegos joined` banner | **Map** toast + global notification |
| **Chat**, `2 playing`, join feed | **Chat** — live chat + join/leave, send messages |
| (implied console) | **Console** — live server log + run any command |
| — | **Every dimension**: Overworld / Nether / End tabs on the map |

## Controls you get
- **Server:** Start, Stop, Restart
- **Time:** Day, Night, Noon, Midnight, or exact tick (0–24000)
- **Weather:** Clear, Rain, Storm
- **Console:** run any command (`gamemode`, `give`, `tp`, `whitelist`, …) with live output
- **Chat:** read all chat + join/leave/deaths; send messages as the server
- **Map:** live player positions with head icons & names, in all three dimensions

---

## The world map
- **Always works:** a coordinate map that plots each online player's head icon + name
  at their real X/Z, per dimension, with pan & zoom (no plugins needed).
- **Bonus terrain (experimental):** the agent can read your world's region files and
  render a height‑shaded top‑down map (blue water → green land → gray peaks) as the
  background, like your photo. It's version‑tolerant and **falls back to the
  coordinate map** if a world can't be parsed. Set `minecraftDir` + `mapWorldName`
  in `config.json` to enable it.
  *Want photo-perfect terrain with textures?* Drop in [BlueMap](https://bluemap.bluecolored.de/)
  and point the Map tab at it — ask and I'll wire that in.

---

## Security (important)
The **access token** protects everything, including the console (full command access).
Keep it secret, use the **https tunnel** when away from home, and never port‑forward
RCON. Details in [docs/REMOTE-ACCESS.md](docs/REMOTE-ACCESS.md).

## Requirements
- Minecraft **Java Edition** server (vanilla / Paper / Spigot / Fabric). Works from
  **1.13 up to the latest release** — including Mojang's new year-numbered versions
  (e.g. **26.2 "Chaos Cubed"** and newer). The control features use stable RCON
  commands, and the terrain map auto-detects your world's height format, so no part
  is pinned to a specific version. *(Java only — not Bedrock/console, which lack RCON.)*
- **Node.js** LTS on the PC (no other installs)
- For the native app: a **Mac with Xcode**

## Troubleshooting
- **"Unauthorized"** → token mismatch; copy it exactly from the agent console.
- **RCON offline** → check `enable-rcon=true` and that `rcon.password`/`rcon.port`
  match `config.json`.
- **Can't connect from phone** → same Wi‑Fi? Right LAN IP? PC firewall may block
  port 8765 (allow it), or just use the tunnel.
- **Map empty** → players must be online; terrain underlay needs a valid `minecraftDir`.
