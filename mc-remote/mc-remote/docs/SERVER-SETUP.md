# Part 1 — Prepare your Minecraft server (on your PC)

This works with a **vanilla Java Edition server** (and Paper/Spigot/Fabric), from
**1.13 up to the newest release** (including the year-numbered versions, e.g. 26.x).
It needs **Java Edition** because control uses RCON, which Bedrock/console editions
don't have.

## 1. Have a server folder
If you don't already run a server, download `server.jar` from minecraft.net, put it in
a folder like `C:\minecraft-server\`, run it once, accept the EULA (`eula.txt` →
`eula=true`), and run it once more so the world generates.

## 2. Turn on RCON
Open **`server.properties`** in that folder and set these lines (add them if missing):

```properties
enable-rcon=true
rcon.port=25575
rcon.password=PICK-A-STRONG-PASSWORD
broadcast-rcon-to-ops=false
```

RCON is how the app runs console commands, changes the time, and reads player
positions. It listens only on your PC; nothing is exposed to the internet by this step.

## 3. Install Node.js (for the agent)
Download the **LTS** build from <https://nodejs.org> and install it. That's the only
dependency — the agent uses **zero npm packages**.

## 4. Configure the agent
In the `agent/` folder, copy `config.example.json` to **`config.json`** and edit:

```jsonc
{
  "serverName": "Quiet Plains",              // shown at the top of the app
  "publicAddress": "10.10.20.167:25565",     // what friends type to join

  "minecraftDir": "C:\\minecraft-server",    // your server folder (use \\ on Windows)
  "startCommand": "java -Xmx4G -Xms2G -jar server.jar nogui",

  "rconHost": "127.0.0.1",
  "rconPort": 25575,
  "rconPassword": "PICK-A-STRONG-PASSWORD",  // MUST match server.properties

  "apiPort": 8765,
  "apiToken": "generate-a-long-random-token",// leave as-is to auto-generate one

  "mapWorldName": "world"                     // your level-name (see server.properties)
}
```

## 5. Start the agent
From the `agent/` folder:

```bash
node server.js
```

- On **Windows** you can double-click **`start-windows.bat`**.
- On **Mac/Linux** run **`./start-unix.sh`**.

It prints your **access token** and the addresses to open. If you let the agent start
the server (the Home screen's Start button), it controls the Minecraft process directly
and can show the live console + chat. If your server is already running separately,
that's fine too — the agent connects over RCON (console/chat history is limited then).

## 6. Open the panel
On the **same PC**: <http://localhost:8765/>
On your **phone (same Wi‑Fi)**: `http://YOUR-PC-LAN-IP:8765/` (e.g. `http://192.168.1.50:8765/`).
Paste the token once. Done — now see **Part 2 (REMOTE-ACCESS.md)** to use it from anywhere.
