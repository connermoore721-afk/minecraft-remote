# Part 2 — Control the server from anywhere (not just home)

On your home Wi‑Fi, the phone reaches the agent directly at
`http://your-pc-ip:8765/`. To use it on cellular data or away from home, you need a
way in from the internet. **Don't port‑forward** the control panel or RCON — a tunnel
is safer and needs no router setup.

Pick **one** of these.

---

## Option A — Cloudflare Tunnel (recommended: free, encrypted, no account needed for quick use)

This gives you an `https://something.trycloudflare.com` address that points at your
agent, with real TLS, and nothing opened on your router.

1. Download **cloudflared** for your OS: <https://developers.cloudflare.com/cloudflare-tunnel/downloads/>
2. With the agent already running on port 8765, open a second terminal and run:

   ```bash
   cloudflared tunnel --url http://localhost:8765
   ```

3. It prints a line like
   `https://brave-forest-1234.trycloudflare.com` — that's your **agent address**.
   Put it in the app's "Agent address" field (with your token). Works from anywhere.

   > The quick tunnel URL changes each time you restart cloudflared. For a **permanent**
   > URL, make a free Cloudflare account and a *named tunnel* (same docs page) — then it
   > stays the same and you can auto‑start it.

**Keep it running:** the tunnel only works while both `node server.js` and
`cloudflared` are running. See "Run it 24/7" below.

---

## Option B — Tailscale (private, device-to-device VPN)

Best if it's just for *you* (not sharing a public URL).

1. Install **Tailscale** on your PC and your iPhone: <https://tailscale.com/download>
2. Sign in to the same account on both. Your PC gets a private IP like `100.x.y.z`.
3. In the app, use `http://100.x.y.z:8765/` as the agent address. Encrypted, private,
   and the address never changes.

---

## Option C — Port forwarding (only if you know what you're doing)

Forward a port on your router to `your-pc-ip:8765`, then use
`http://your-public-ip:PORT/`. This exposes the panel to the whole internet, so:
your **token is the only thing protecting it** — keep it long and secret, and prefer
putting it behind https (Options A/B) rather than plain http.

---

## Run it 24/7

So your phone always has something to talk to:

- **Windows:** easiest is to leave the two terminal windows open, or use
  [NSSM](https://nssm.cc/) to run `node server.js` (and `cloudflared`) as services.
- **Mac/Linux:** use `pm2` (`npm i -g pm2; pm2 start server.js`) or a `systemd` unit,
  plus a cloudflared service (`cloudflared service install`).

## Security notes
- The token guards **everything** (including the console = full server command access).
  Treat it like a password. Rotate it by changing `apiToken` in `config.json` (or
  deleting `agent/.token`) and restarting.
- Prefer the **https** tunnel over plain http when off your home network.
- The agent only ever talks to your **local** RCON; it never exposes RCON to the net.
