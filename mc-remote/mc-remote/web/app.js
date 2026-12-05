'use strict';
/* Minecraft Remote — web control panel */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const DIM_SHORT = { 'minecraft:overworld': 'Overworld', 'minecraft:the_nether': 'Nether', 'minecraft:the_end': 'End' };
const HEAD = (name, px = 32) => `https://mc-heads.net/avatar/${encodeURIComponent(name)}/${px}.png`;

const S = {
  url: localStorage.getItem('mcr.url') || location.origin,
  token: localStorage.getItem('mcr.token') || '',
  status: null,
  events: [], lastEventId: 0,
  view: 'home',
  dim: 'minecraft:overworld',
  firstSeen: {},
  map: { centerX: 0, centerZ: 0, scale: 0.5, userMoved: false, terrain: {} },
  es: null,
};

/* ------------------------------------------------- API */
async function api(path, opts = {}) {
  const r = await fetch(S.url.replace(/\/$/, '') + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (r.status === 401) throw new Error('Unauthorized — check your token');
  return r;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) }).then((r) => r.json());

/* ------------------------------------------------- toasts */
function toast(msg, isErr = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (isErr ? ' err' : '');
  el.textContent = msg;
  $('#toast-stack').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => el.remove(), 2600);
}

/* ------------------------------------------------- connect */
async function tryConnect() {
  try {
    const r = await api('/api/status');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    S.status = await r.json();
    showApp();
    await backfill();
    startStream();
    render();
    return true;
  } catch (e) {
    showConnect(e.message);
    return false;
  }
}
function showConnect(msg = '') {
  $('#app').classList.add('hidden');
  $('#connect').classList.remove('hidden');
  $('#in-url').value = S.url;
  $('#in-token').value = S.token;
  $('#connect-msg').textContent = msg;
}
function showApp() {
  $('#connect').classList.add('hidden');
  $('#app').classList.remove('hidden');
}

/* ------------------------------------------------- backfill history */
async function backfill() {
  try {
    const ev = await (await api('/api/events')).json();
    S.events = ev.events || [];
    S.lastEventId = S.events.reduce((m, e) => Math.max(m, e.id), 0);
    renderChat();
  } catch (_) {}
  try {
    const c = await (await api('/api/console')).json();
    (c.rows || []).forEach((r) => appendConsole(r.line, false));
  } catch (_) {}
}

/* ------------------------------------------------- live stream (SSE) */
function startStream() {
  if (S.es) S.es.close();
  const es = new EventSource(S.url.replace(/\/$/, '') + '/api/stream?token=' + encodeURIComponent(S.token));
  S.es = es;
  es.onmessage = (m) => {
    let d; try { d = JSON.parse(m.data); } catch { return; }
    if (d.type === 'status') { S.status = d.status; render(); }
    else if (d.type === 'event') { onEvent(d.event); }
    else if (d.type === 'console') { appendConsole(d.row.line, true); }
  };
  es.onerror = () => { /* EventSource auto-reconnects */ };
}

function onEvent(ev) {
  if (ev.id && ev.id <= S.lastEventId) return;
  if (ev.id) S.lastEventId = ev.id;
  S.events.push(ev);
  if (S.events.length > 400) S.events.shift();
  if (ev.kind === 'join') { toast('🟢 ' + ev.player + ' joined'); mapToast(ev); }
  if (ev.kind === 'leave') { toast('⚪ ' + ev.player + ' left'); }
  renderChat();
}

/* ================================================= RENDER */
function render() {
  renderHome();
  renderMapTabs();
  drawMap();
  renderSettings();
}

/* ---------- home ---------- */
function fmtDur(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return '<1m';
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  return h + 'h ' + (m % 60) + 'm';
}
function renderHome() {
  const s = S.status; if (!s) return;
  $('#home-name').textContent = s.serverName || 'Server';
  $('#home-address').textContent = s.publicAddress || '—';
  const dot = $('#home-dot');
  dot.className = 'status-dot ' + (s.running ? 'on' : 'off');

  // track first-seen for uptime estimate
  const now = Date.now();
  const names = new Set((s.players || []).map((p) => p.name));
  for (const n of names) if (!S.firstSeen[n]) S.firstSeen[n] = now;
  for (const n of Object.keys(S.firstSeen)) if (!names.has(n)) delete S.firstSeen[n];

  const rows = $('#player-rows');
  rows.innerHTML = '';
  (s.players || []).forEach((p) => {
    const row = document.createElement('div'); row.className = 'player-row';
    row.innerHTML =
      `<img class="player-head" src="${HEAD(p.name)}" onerror="this.replaceWith(initHead('${p.name}'))"/>` +
      `<div class="player-name">${esc(p.name)}<div class="player-sub">${DIM_SHORT[p.dim] || 'Overworld'}</div></div>` +
      `<div class="player-sub">${fmtDur(now - S.firstSeen[p.name])}</div>`;
    rows.appendChild(row);
  });

  const line = $('#server-line');
  if (!s.running) line.textContent = 'server offline';
  else if (s.uptimeMs > 1000) line.textContent = `${s.playerCount} of ${s.maxPlayers} · server up ${fmtDur(s.uptimeMs)}`;
  else line.textContent = `${s.playerCount} of ${s.maxPlayers} players online`;

  const power = $('#q-power');
  if (s.running) { power.classList.remove('is-start'); $('#q-power-label').textContent = 'Stop'; power.dataset.act = 'stop'; }
  else { power.classList.add('is-start'); $('#q-power-label').textContent = 'Start'; power.dataset.act = 'start'; }
}
function initHead(name) {
  const d = document.createElement('div');
  d.className = 'player-head';
  d.style.display = 'grid'; d.style.placeItems = 'center'; d.style.fontWeight = '700';
  d.style.background = colorFor(name); d.textContent = (name[0] || '?').toUpperCase();
  return d;
}
window.initHead = initHead;

/* ---------- map ---------- */
function renderMapTabs() {
  const s = S.status; if (!s) return;
  const tabs = $('#dim-tabs');
  const dims = s.dimensions || ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];
  tabs.innerHTML = '';
  dims.forEach((d) => {
    const n = (s.dimensionCounts || {})[d] || 0;
    const b = document.createElement('button');
    b.className = 'dim-tab' + (d === S.dim ? ' active' : '');
    b.dataset.dim = d;
    b.innerHTML = `${DIM_SHORT[d] || d}<span class="dim-count">${n ? n : ''}</span>`;
    b.onclick = () => { S.dim = d; S.map.userMoved = false; render(); loadTerrain(d); };
    tabs.appendChild(b);
  });
  // legend
  $('#map-legend').innerHTML = (s.players || []).filter((p) => p.dim === S.dim)
    .map((p) => `<span class="lg"><span class="dot" style="background:${colorFor(p.name)}"></span>${esc(p.name)} <span class="muted">${Math.round(p.x)}, ${Math.round(p.z)}</span></span>`).join('');
}

const mapToastImgCache = {};
function mapToast(ev) {
  if (S.view !== 'map') return;
  const el = document.createElement('div');
  el.className = 'map-toast';
  el.innerHTML = `<img src="${HEAD(ev.player, 20)}" onerror="this.remove()"/> ${esc(ev.player)} joined`;
  $('#map-toasts').appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; }, 2600);
  setTimeout(() => el.remove(), 3100);
}

const headImg = {};
function headImage(name) {
  if (headImg[name]) return headImg[name];
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = HEAD(name, 32);
  img.onload = () => drawMap(); img.onerror = () => { headImg[name] = 'fail'; };
  headImg[name] = img;
  return img;
}

function loadTerrain(dim) {
  if (S.map.terrain[dim] !== undefined) return;
  S.map.terrain[dim] = null;
  const img = new Image();
  img.onload = () => { S.map.terrain[dim] = img; drawMap(); };
  img.onerror = () => { S.map.terrain[dim] = 'none'; };
  img.src = S.url.replace(/\/$/, '') + '/api/map?dim=' + encodeURIComponent(dim) + '&token=' + encodeURIComponent(S.token);
}

function fitMap(players, w, h) {
  if (S.map.userMoved) return;
  if (!players.length) { S.map.centerX = 0; S.map.centerZ = 0; S.map.scale = 0.4; return; }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  players.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); });
  const pad = 80;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const spanX = Math.max(64, maxX - minX), spanZ = Math.max(64, maxZ - minZ);
  S.map.centerX = (minX + maxX) / 2;
  S.map.centerZ = (minZ + maxZ) / 2;
  S.map.scale = Math.min(w / spanX, h / spanZ);
  S.map.scale = Math.max(0.03, Math.min(4, S.map.scale));
}

function drawMap() {
  const cv = $('#map-canvas'); if (!cv || S.view !== 'map') return;
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const s = S.status || {};
  const players = (s.players || []).filter((p) => p.dim === S.dim);
  fitMap(players, w, h);
  const { centerX, centerZ, scale } = S.map;
  const toX = (x) => (x - centerX) * scale + w / 2;
  const toY = (z) => (z - centerZ) * scale + h / 2;

  // terrain underlay (origin-centered region if available)
  const terr = S.map.terrain[S.dim];
  const R = 384; // must match agent mapRadius output window (blocks)
  if (terr && terr !== 'none') {
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.95;
    ctx.drawImage(terr, toX(-R), toY(-R), 2 * R * scale, 2 * R * scale);
    ctx.globalAlpha = 1;
  }

  // grid
  const step = scale > 1.2 ? 16 : scale > 0.4 ? 64 : scale > 0.12 ? 256 : 1024;
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(120,200,110,0.10)'; ctx.fillStyle = 'rgba(155,177,150,0.5)';
  ctx.font = '10px ui-monospace, monospace';
  const x0 = Math.floor((centerX - w / 2 / scale) / step) * step;
  const x1 = centerX + w / 2 / scale;
  for (let x = x0; x <= x1; x += step) { const px = toX(x); ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke(); if (step * scale > 42) ctx.fillText(x, px + 3, 12); }
  const z0 = Math.floor((centerZ - h / 2 / scale) / step) * step;
  const z1 = centerZ + h / 2 / scale;
  for (let z = z0; z <= z1; z += step) { const py = toY(z); ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke(); if (step * scale > 42) ctx.fillText(z, 3, py - 3); }

  // origin crosshair
  ctx.strokeStyle = 'rgba(120,200,110,0.4)';
  const ox = toX(0), oy = toY(0);
  ctx.beginPath(); ctx.moveTo(ox - 6, oy); ctx.lineTo(ox + 6, oy); ctx.moveTo(ox, oy - 6); ctx.lineTo(ox, oy + 6); ctx.stroke();

  // players
  players.forEach((p) => {
    const px = toX(p.x), py = toY(p.z);
    const img = headImage(p.name);
    const sz = 30;
    // marker glow
    ctx.beginPath(); ctx.arc(px, py, sz / 2 + 4, 0, 7); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
    if (img && img !== 'fail' && img.complete && img.naturalWidth) {
      ctx.save(); ctx.beginPath(); roundRect(ctx, px - sz / 2, py - sz / 2, sz, sz, 6); ctx.clip();
      ctx.imageSmoothingEnabled = false; ctx.drawImage(img, px - sz / 2, py - sz / 2, sz, sz); ctx.restore();
    } else {
      ctx.fillStyle = colorFor(p.name); roundRect(ctx, px - sz / 2, py - sz / 2, sz, sz, 6); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((p.name[0] || '?').toUpperCase(), px, py); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; roundRect(ctx, px - sz / 2, py - sz / 2, sz, sz, 6); ctx.stroke();
    // name pill
    ctx.font = 'bold 11px system-ui'; const tw = ctx.measureText(p.name).width;
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; roundRect(ctx, px - tw / 2 - 6, py + sz / 2 + 4, tw + 12, 16, 8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(p.name, px, py + sz / 2 + 16); ctx.textAlign = 'start';
  });

  $('#map-empty').style.display = players.length ? 'none' : 'grid';
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

/* map gestures */
function wireMapGestures() {
  const cv = $('#map-canvas');
  let drag = null, pinch = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    S.map.userMoved = true;
    S.map.centerX -= (e.clientX - drag.x) / S.map.scale;
    S.map.centerZ -= (e.clientY - drag.y) / S.map.scale;
    drag = { x: e.clientX, y: e.clientY };
    drawMap();
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  cv.addEventListener('pointercancel', () => { drag = null; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); S.map.userMoved = true; const f = e.deltaY < 0 ? 1.15 : 0.87; S.map.scale = Math.max(0.02, Math.min(6, S.map.scale * f)); drawMap(); }, { passive: false });
  // double-tap to recenter
  let lastTap = 0;
  cv.addEventListener('pointerup', () => { const t = Date.now(); if (t - lastTap < 300) { S.map.userMoved = false; drawMap(); } lastTap = t; });
}

/* ---------- chat ---------- */
function renderChat() {
  const feed = $('#chat-feed'); if (!feed) return;
  const count = S.status ? S.status.playerCount : 0;
  $('#playing-count').textContent = count + ' playing';
  feed.innerHTML = '';
  S.events.slice(-150).forEach((ev) => {
    let el = document.createElement('div');
    if (ev.kind === 'chat') {
      el.className = 'chat-msg' + (ev.player === 'Server' ? ' me' : '');
      el.innerHTML = `<div class="who" style="color:${colorFor(ev.player)}">${esc(ev.player)}</div><div class="txt">${esc(ev.text)}</div>`;
    } else if (ev.kind === 'join') { el.className = 'chat-sys join'; el.textContent = ev.player + ' joined'; }
    else if (ev.kind === 'leave') { el.className = 'chat-sys leave'; el.textContent = ev.player + ' left'; }
    else if (ev.kind === 'death') { el.className = 'chat-sys'; el.textContent = '☠ ' + ev.text; }
    else if (ev.kind === 'advancement') { el.className = 'chat-sys'; el.textContent = '★ ' + ev.text; }
    else { el.className = 'chat-sys'; el.textContent = ev.text; }
    feed.appendChild(el);
  });
  feed.scrollTop = feed.scrollHeight;
}

/* ---------- console ---------- */
function appendConsole(line, scroll) {
  const out = $('#console-out'); if (!out) return;
  const div = document.createElement('div');
  if (line.startsWith('>')) div.className = 'cmd';
  else if (/WARN|ERROR/.test(line)) div.className = 'warn';
  div.textContent = line;
  out.appendChild(div);
  while (out.children.length > 500) out.removeChild(out.firstChild);
  if (scroll !== false) out.scrollTop = out.scrollHeight;
}

/* ---------- settings ---------- */
function renderSettings() {
  const s = S.status;
  $('#set-conn').textContent = s ? 'connected' : 'offline';
  $('#set-rcon').textContent = s ? (s.rconOk ? 'online' : 'offline') : '—';
  $('#set-url').textContent = S.url;
}

/* ------------------------------------------------- helpers */
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function colorFor(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 45%)`; }

/* ------------------------------------------------- navigation */
function goto(view) {
  S.view = view;
  $$('.view').forEach((v) => v.classList.toggle('hidden', v.dataset.view !== view));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  if (view === 'map') { loadTerrain(S.dim); requestAnimationFrame(drawMap); }
  if (view === 'chat') renderChat();
}

/* ------------------------------------------------- wire up */
function wire() {
  $('#btn-connect').onclick = async () => {
    S.url = $('#in-url').value.trim() || location.origin;
    S.token = $('#in-token').value.trim();
    localStorage.setItem('mcr.url', S.url);
    localStorage.setItem('mcr.token', S.token);
    $('#connect-msg').textContent = 'connecting…';
    await tryConnect();
  };

  $$('.tab').forEach((t) => (t.onclick = () => goto(t.dataset.view)));
  $$('[data-goto]').forEach((b) => (b.onclick = () => goto(b.dataset.goto)));

  $('#copy-addr').onclick = () => { navigator.clipboard?.writeText(S.status?.publicAddress || ''); toast('address copied'); };

  $('#q-day').onclick = () => act(() => post('/api/time', { value: 'day' }), 'set to day');
  $('#q-night').onclick = () => act(() => post('/api/time', { value: 'night' }), 'set to night');
  $('#q-power').onclick = (e) => {
    const act2 = e.currentTarget.dataset.act;
    if (act2 === 'start') act(() => post('/api/server/start'), 'starting server…');
    else if (confirm('Stop the server?')) act(() => post('/api/server/stop'), 'stopping server…');
  };

  $$('[data-time]').forEach((c) => (c.onclick = () => act(() => post('/api/time', { value: Number(c.dataset.time) }), 'time set')));
  $$('[data-weather]').forEach((c) => (c.onclick = () => act(() => post('/api/weather', { type: c.dataset.weather }), 'weather set')));

  $('#chat-form').onsubmit = (e) => { e.preventDefault(); const t = $('#chat-text').value.trim(); if (!t) return; $('#chat-text').value = ''; act(() => post('/api/say', { text: t })); };
  $('#console-form').onsubmit = (e) => { e.preventDefault(); const t = $('#console-text').value.trim(); if (!t) return; $('#console-text').value = ''; runCmd(t); };

  $('#set-save').onclick = async () => {
    S.url = $('#set-url-in').value.trim() || S.url;
    S.token = $('#set-token-in').value.trim() || S.token;
    localStorage.setItem('mcr.url', S.url); localStorage.setItem('mcr.token', S.token);
    toast('saved'); await tryConnect();
  };
  $('#set-logout').onclick = () => { localStorage.removeItem('mcr.url'); localStorage.removeItem('mcr.token'); S.token = ''; location.reload(); };

  // prefill settings inputs
  $('#set-url-in').value = S.url; $('#set-token-in').value = S.token;

  wireMapGestures();
  window.addEventListener('resize', () => { if (S.view === 'map') drawMap(); });
}

async function act(fn, okMsg) {
  try { const r = await fn(); if (r && r.error) throw new Error(r.error); if (okMsg) toast(okMsg); }
  catch (e) { toast(e.message || 'failed', true); }
}
async function runCmd(cmd) {
  appendConsole('> ' + cmd);
  try { const r = await post('/api/command', { command: cmd }); if (r.error) throw new Error(r.error); }
  catch (e) { appendConsole('[error] ' + e.message); }
}

/* ------------------------------------------------- service worker */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ------------------------------------------------- go */
wire();
if (S.token) tryConnect(); else showConnect();
