'use strict';
/*
 * Minecraft Remote — companion agent
 * Pure Node.js (no npm install needed). Runs on the PC next to your server.
 *
 *   node server.js
 *
 * It: starts/stops the server, runs console commands over RCON, tracks player
 * positions in every dimension, parses chat/join/leave, and serves the web
 * control panel + a live event stream (SSE) that the phone apps subscribe to.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { Rcon } = require('./rcon');
const { MinecraftProcess } = require('./mcprocess');
const { parseLine } = require('./logparse');

// Safety net: a long-running home agent must never die from a transient network
// error (e.g. the Minecraft server not being up yet). Log and keep running.
process.on('unhandledRejection', (e) => console.error('[agent] (ignored) rejection:', (e && e.message) || e));
process.on('uncaughtException', (e) => console.error('[agent] (ignored) error:', (e && e.message) || e));

// ---------------------------------------------------------------- config
const AGENT_DIR = __dirname;
const WEB_DIR = path.join(AGENT_DIR, '..', 'web');

function loadConfig() {
  const file = path.join(AGENT_DIR, 'config.json');
  if (!fs.existsSync(file)) {
    console.error('\n[!] No config.json found.');
    console.error('    Copy config.example.json to config.json and edit it.\n');
    process.exit(1);
  }
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  // env overrides
  const E = process.env;
  if (E.MCR_API_TOKEN) cfg.apiToken = E.MCR_API_TOKEN;
  if (E.MCR_RCON_PASSWORD) cfg.rconPassword = E.MCR_RCON_PASSWORD;
  if (E.MCR_API_PORT) cfg.apiPort = Number(E.MCR_API_PORT);

  // Ensure a stable API token exists.
  if (!cfg.apiToken || cfg.apiToken === 'generate-a-long-random-token') {
    const tokenFile = path.join(AGENT_DIR, '.token');
    if (fs.existsSync(tokenFile)) {
      cfg.apiToken = fs.readFileSync(tokenFile, 'utf8').trim();
    } else {
      cfg.apiToken = crypto.randomBytes(24).toString('hex');
      fs.writeFileSync(tokenFile, cfg.apiToken);
    }
  }
  cfg.apiPort = cfg.apiPort || 8765;
  cfg.pollIntervalMs = cfg.pollIntervalMs || 3000;
  cfg.serverName = cfg.serverName || 'My Server';
  cfg.dimensions = cfg.dimensions || ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];
  return cfg;
}

const cfg = loadConfig();

// -------------------------------------------------------------- components
const mc = new MinecraftProcess({ startCommand: cfg.startCommand, cwd: cfg.minecraftDir });
let rcon = null;
let rconReady = false;

// optional best-effort world-map renderer (reads region files)
let mapRenderer = null;
try {
  const { MapRenderer } = require('./maprender');
  if (cfg.minecraftDir) mapRenderer = new MapRenderer(cfg);
} catch (e) { /* maprender is optional */ }

// ------------------------------------------------------------------- state
const state = {
  serverName: cfg.serverName,
  publicAddress: cfg.publicAddress || '',
  running: false,
  rconOk: false,
  startedAt: null,
  players: [],          // [{name, dim, x, y, z, yaw}]
  playerCount: 0,
  maxPlayers: 0,
  time: { daytime: 0, phase: 'day' },
  dimensionCounts: {},
  lastUpdate: 0,
};

const EVENTS = [];        // chat / join / leave / death feed
const CONSOLE = [];       // raw console lines
let eventSeq = 0;
let consoleSeq = 0;
const MAX_BUFFER = 500;

function pushEvent(ev) {
  ev.id = ++eventSeq;
  ev.ts = Date.now();
  EVENTS.push(ev);
  if (EVENTS.length > MAX_BUFFER) EVENTS.shift();
  broadcast({ type: 'event', event: ev });
}
function pushConsole(line) {
  const row = { id: ++consoleSeq, ts: Date.now(), line };
  CONSOLE.push(row);
  if (CONSOLE.length > MAX_BUFFER) CONSOLE.shift();
  broadcast({ type: 'console', row });
}

// ------------------------------------------------------------------- RCON
async function ensureRcon() {
  if (rcon && rcon.connected && rcon.authed) return rcon;
  try {
    rcon = new Rcon({ host: cfg.rconHost || '127.0.0.1', port: cfg.rconPort || 25575, password: cfg.rconPassword });
    await rcon.connect();
    rconReady = true;
    return rcon;
  } catch (e) {
    rconReady = false;
    rcon = null;
    return null;
  }
}
async function rconSend(command) {
  const r = await ensureRcon();
  if (!r) throw new Error('Server not reachable (RCON offline). Is the server running and RCON enabled?');
  return r.send(command);
}

// --------------------------------------------------------------- parsing
function parsePlayerList(text) {
  const m = text.match(/of a max of (\d+) players online:?\s*(.*)$/s);
  const max = m ? Number(m[1]) : 0;
  let names = [];
  if (m && m[2]) names = m[2].split(/,\s*/).map((s) => s.trim()).filter(Boolean);
  return { max, names };
}
function parseVec(text, n) {
  const inside = (text.match(/\[([^\]]*)\]/) || [, text])[1];
  const nums = (inside.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  return nums.slice(0, n);
}
function parseQuoted(text) { const m = text.match(/"([^"]+)"/); return m ? m[1] : null; }
function parseDaytime(text) { const m = text.match(/(\d+)/); return m ? Number(m[1]) : 0; }
function phaseFor(daytime) {
  const t = ((daytime % 24000) + 24000) % 24000;
  if (t < 6000) return 'morning';
  if (t < 12000) return 'day';
  if (t < 13000) return 'sunset';
  if (t < 23000) return 'night';
  return 'sunrise';
}

// ------------------------------------------------------------- poll loop
let prevNames = new Set();

async function poll() {
  const alive = mc.running;
  const r = await ensureRcon();
  state.rconOk = !!r;
  // running = our child is alive OR rcon answers (server started outside the agent)
  state.running = alive || !!r;
  state.startedAt = mc.startedAt;

  if (r) {
    try {
      const listTxt = await r.send('list');
      const { max, names } = parsePlayerList(listTxt);
      state.maxPlayers = max;
      state.playerCount = names.length;

      // join/leave from list diff ONLY when we don't have stdout to parse
      if (!mc.spawnedByUs) {
        const now = new Set(names);
        for (const n of now) if (!prevNames.has(n)) pushEvent({ kind: 'join', player: n, text: `${n} joined` });
        for (const n of prevNames) if (!now.has(n)) pushEvent({ kind: 'leave', player: n, text: `${n} left` });
        prevNames = now;
      }

      const players = [];
      const dimCounts = {};
      for (const name of names) {
        const player = { name, dim: 'minecraft:overworld', x: 0, y: 0, z: 0, yaw: 0 };
        try {
          const posTxt = await r.send(`data get entity ${name} Pos`);
          const [x, y, z] = parseVec(posTxt, 3);
          if (x !== undefined) { player.x = x; player.y = y; player.z = z; }
          const dimTxt = await r.send(`data get entity ${name} Dimension`);
          player.dim = parseQuoted(dimTxt) || player.dim;
          const rotTxt = await r.send(`data get entity ${name} Rotation`);
          const [yaw] = parseVec(rotTxt, 2);
          if (yaw !== undefined) player.yaw = yaw;
        } catch (_) { /* player may have just left */ }
        players.push(player);
        dimCounts[player.dim] = (dimCounts[player.dim] || 0) + 1;
      }
      state.players = players;
      state.dimensionCounts = dimCounts;

      try {
        const timeTxt = await r.send('time query daytime');
        const dt = parseDaytime(timeTxt);
        state.time = { daytime: dt, phase: phaseFor(dt) };
      } catch (_) {}
    } catch (e) {
      state.rconOk = false;
    }
  } else {
    state.players = [];
    state.playerCount = 0;
    state.dimensionCounts = {};
  }

  state.lastUpdate = Date.now();
  broadcast({ type: 'status', status: snapshot() });
}

function snapshot() {
  return {
    serverName: state.serverName,
    publicAddress: state.publicAddress,
    running: state.running,
    rconOk: state.rconOk,
    uptimeMs: mc.uptimeMs(),
    players: state.players,
    playerCount: state.playerCount,
    maxPlayers: state.maxPlayers,
    time: state.time,
    dimensions: cfg.dimensions,
    dimensionCounts: state.dimensionCounts,
    lastUpdate: state.lastUpdate,
  };
}

// --------------------------------------------- hook server stdout -> events
mc.on('line', (line) => {
  pushConsole(line);
  const ev = parseLine(line);
  if (['chat', 'join', 'leave', 'death', 'advancement'].includes(ev.kind)) {
    pushEvent(ev);
    if (ev.kind === 'join') prevNames.add(ev.player);
    if (ev.kind === 'leave') prevNames.delete(ev.player);
  }
});
mc.on('starting', () => pushConsole('[agent] starting Minecraft server...'));
mc.on('exit', ({ code, stopping }) => {
  pushConsole(`[agent] server process exited (code ${code})`);
  state.running = false;
  prevNames = new Set();
  broadcast({ type: 'status', status: snapshot() });
});
mc.on('error', (e) => pushConsole(`[agent] process error: ${e.message}`));

// ------------------------------------------------------------------- SSE
const sseClients = new Set();
function broadcast(obj) {
  const data = `data: ${JSON.stringify(obj)}\n\n`;
  for (const res of sseClients) { try { res.write(data); } catch (_) {} }
}
setInterval(() => { for (const res of sseClients) { try { res.write(': ping\n\n'); } catch (_) {} } }, 25000);

// --------------------------------------------------------------- HTTP API
function authed(req, url) {
  const hdr = req.headers['authorization'] || '';
  const bearer = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
  const q = url.searchParams.get('token');
  const given = bearer || q;
  if (!given) return false;
  // constant-time compare
  const a = Buffer.from(given);
  const b = Buffer.from(cfg.apiToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
  });
}

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon',
};
function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const full = path.normalize(path.join(WEB_DIR, rel));
  if (!full.startsWith(WEB_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    const ext = path.extname(full);
    res.writeHead(200, { 'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    });
    return res.end();
  }

  if (!p.startsWith('/api/')) return serveStatic(req, res, p);

  // all /api/* requires token
  if (!authed(req, url)) return sendJson(res, 401, { error: 'unauthorized' });

  try {
    if (p === '/api/status' && req.method === 'GET') return sendJson(res, 200, snapshot());

    if (p === '/api/events' && req.method === 'GET') {
      const since = Number(url.searchParams.get('since') || 0);
      return sendJson(res, 200, { events: EVENTS.filter((e) => e.id > since) });
    }
    if (p === '/api/console' && req.method === 'GET') {
      const since = Number(url.searchParams.get('since') || 0);
      return sendJson(res, 200, { rows: CONSOLE.filter((e) => e.id > since) });
    }

    if (p === '/api/stream' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
        Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*',
      });
      res.write(`data: ${JSON.stringify({ type: 'status', status: snapshot() })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (p === '/api/server/start' && req.method === 'POST') {
      const r = mc.start();
      return sendJson(res, r.ok ? 200 : 409, r);
    }
    if (p === '/api/server/stop' && req.method === 'POST') {
      if (mc.running && mc.spawnedByUs) { const r = await mc.stop(); return sendJson(res, 200, r); }
      // not spawned by us: try graceful rcon stop
      try { await rconSend('stop'); return sendJson(res, 200, { ok: true, via: 'rcon' }); }
      catch (e) { return sendJson(res, 409, { ok: false, reason: e.message }); }
    }
    if (p === '/api/server/restart' && req.method === 'POST') {
      if (mc.running) await (mc.spawnedByUs ? mc.stop() : rconSend('stop').catch(() => {}));
      await new Promise((r) => setTimeout(r, 1500));
      const r = mc.start();
      return sendJson(res, 200, { ok: true, start: r });
    }

    if (p === '/api/command' && req.method === 'POST') {
      const { command } = await readBody(req);
      if (!command) return sendJson(res, 400, { error: 'missing command' });
      const clean = String(command).replace(/[\r\n]+/g, ' ').trim().replace(/^\//, '');
      const output = await rconSend(clean);
      pushConsole(`> ${clean}`);
      if (output && output.trim()) pushConsole(output.trim());
      return sendJson(res, 200, { ok: true, output });
    }

    if (p === '/api/time' && req.method === 'POST') {
      const { value } = await readBody(req);
      const allowed = ['day', 'night', 'noon', 'midnight'];
      let v;
      if (allowed.includes(value)) v = value;
      else if (/^\d+$/.test(String(value)) && Number(value) >= 0 && Number(value) <= 24000) v = String(value);
      else return sendJson(res, 400, { error: 'value must be day/night/noon/midnight or 0-24000' });
      const output = await rconSend(`time set ${v}`);
      return sendJson(res, 200, { ok: true, output });
    }

    if (p === '/api/weather' && req.method === 'POST') {
      const { type } = await readBody(req);
      if (!['clear', 'rain', 'thunder'].includes(type)) return sendJson(res, 400, { error: 'type must be clear/rain/thunder' });
      const output = await rconSend(`weather ${type}`);
      return sendJson(res, 200, { ok: true, output });
    }

    if (p === '/api/say' && req.method === 'POST') {
      const { text } = await readBody(req);
      if (!text) return sendJson(res, 400, { error: 'missing text' });
      const clean = String(text).replace(/[\r\n]+/g, ' ').slice(0, 256);
      const output = await rconSend(`say ${clean}`);
      // echo into our own chat feed so the sender sees it immediately
      pushEvent({ kind: 'chat', player: 'Server', text: clean });
      return sendJson(res, 200, { ok: true, output });
    }

    if (p === '/api/map' && req.method === 'GET') {
      if (!mapRenderer) return sendJson(res, 503, { error: 'terrain map not available; using coordinate map' });
      const dim = url.searchParams.get('dim') || 'minecraft:overworld';
      try {
        const png = await mapRenderer.render(dim);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
        return res.end(png);
      } catch (e) {
        return sendJson(res, 503, { error: 'map render failed: ' + e.message });
      }
    }

    return sendJson(res, 404, { error: 'unknown endpoint' });
  } catch (e) {
    return sendJson(res, 500, { error: e.message });
  }
});

// ------------------------------------------------------------------- boot
server.listen(cfg.apiPort, () => {
  console.log('==================================================');
  console.log(`  ${cfg.serverName} — Minecraft Remote agent`);
  console.log('==================================================');
  console.log(`  Control panel : http://localhost:${cfg.apiPort}/`);
  console.log(`  On your phone : http://<this-pc-LAN-ip>:${cfg.apiPort}/`);
  console.log(`  API token     : ${cfg.apiToken}`);
  console.log('  (open the panel, paste the token once, done)');
  console.log('==================================================\n');
  poll();
  setInterval(poll, cfg.pollIntervalMs);
});
