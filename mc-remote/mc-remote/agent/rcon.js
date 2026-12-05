'use strict';
// Minimal, dependency-free Source/Minecraft RCON client.
// Protocol: https://wiki.vg/RCON  (little-endian int32 framing)

const net = require('net');
const EventEmitter = require('events');

const TYPE_AUTH = 3;
const TYPE_EXEC = 2;
const TYPE_RESP = 0;
// Note: an auth success is echoed back as a type-2 packet.

function buildPacket(id, type, body) {
  const bodyBuf = Buffer.from(body, 'utf8');
  const len = 4 /*id*/ + 4 /*type*/ + bodyBuf.length + 2 /*two nulls*/;
  const buf = Buffer.alloc(4 + len);
  buf.writeInt32LE(len, 0);
  buf.writeInt32LE(id, 4);
  buf.writeInt32LE(type, 8);
  bodyBuf.copy(buf, 12);
  buf.writeInt8(0, 12 + bodyBuf.length);
  buf.writeInt8(0, 12 + bodyBuf.length + 1);
  return buf;
}

class Rcon extends EventEmitter {
  constructor({ host = '127.0.0.1', port = 25575, password = '', timeoutMs = 5000 } = {}) {
    super();
    this.host = host;
    this.port = port;
    this.password = password;
    this.timeoutMs = timeoutMs;
    this.socket = null;
    this.connected = false;
    this.authed = false;
    this._nextId = 10;
    this._pending = new Map(); // id -> {resolve, reject, timer}
    this._buf = Buffer.alloc(0);
  }

  connect() {
    if (this._connecting) return this._connecting;
    this._connecting = new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      this.socket = sock;
      let settled = false;
      const fail = (err) => {
        if (!settled) { settled = true; reject(err); }
        this._teardown();
      };
      sock.setTimeout(this.timeoutMs);
      sock.on('timeout', () => fail(new Error('RCON connect timeout')));
      // Guard the emit: an EventEmitter with no 'error' listener throws, which
      // would crash the whole agent when the server simply isn't up yet.
      sock.on('error', (err) => { if (this.listenerCount('error') > 0) this.emit('error', err); fail(err); });
      sock.on('close', () => { this._teardown(); this.emit('close'); });
      sock.on('data', (chunk) => this._onData(chunk));
      sock.on('connect', async () => {
        sock.setTimeout(0);
        this.connected = true;
        try {
          await this._auth();
          this.authed = true;
          settled = true;
          this.emit('ready');
          resolve(this);
        } catch (e) {
          fail(e);
        }
      });
    });
    // Reset the cached promise when done. The extra .catch keeps this bookkeeping
    // chain from surfacing as an unhandled rejection; the real rejection is still
    // delivered to the caller via the returned promise below.
    this._connecting.finally(() => { this._connecting = null; }).catch(() => {});
    return this._connecting;
  }

  _auth() {
    return new Promise((resolve, reject) => {
      const id = this._nextId++;
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error('RCON auth timeout'));
      }, this.timeoutMs);
      this._pending.set(id, {
        resolve: () => { clearTimeout(timer); resolve(); },
        reject: (e) => { clearTimeout(timer); reject(e); },
        isAuth: true,
        authId: id,
      });
      this.socket.write(buildPacket(id, TYPE_AUTH, this.password));
    });
  }

  send(command) {
    if (!this.connected || !this.authed) return Promise.reject(new Error('RCON not connected'));
    return new Promise((resolve, reject) => {
      const id = this._nextId++;
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error('RCON command timeout: ' + command));
      }, this.timeoutMs);
      this._pending.set(id, {
        resolve: (txt) => { clearTimeout(timer); resolve(txt); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.socket.write(buildPacket(id, TYPE_EXEC, command));
    });
  }

  _onData(chunk) {
    this._buf = Buffer.concat([this._buf, chunk]);
    while (this._buf.length >= 4) {
      const len = this._buf.readInt32LE(0);
      if (this._buf.length < 4 + len) break; // wait for the rest
      const frame = this._buf.slice(4, 4 + len);
      this._buf = this._buf.slice(4 + len);
      const id = frame.readInt32LE(0);
      const type = frame.readInt32LE(4);
      const body = frame.slice(8, Math.max(8, len - 2)).toString('utf8');
      this._handleFrame(id, type, body);
    }
  }

  _handleFrame(id, type, body) {
    // Auth failure arrives as id === -1.
    if (id === -1) {
      for (const [pid, p] of this._pending) {
        if (p.isAuth) { this._pending.delete(pid); p.reject(new Error('RCON auth failed (bad password)')); return; }
      }
      return;
    }
    const p = this._pending.get(id);
    if (!p) return; // stray (e.g. the empty echo before auth response) — ignore
    if (p.isAuth) {
      // Any non -1 response to our auth id means success.
      this._pending.delete(id);
      p.resolve();
      return;
    }
    this._pending.delete(id);
    p.resolve(body);
  }

  _teardown() {
    this.connected = false;
    this.authed = false;
    for (const [id, p] of this._pending) { p.reject(new Error('RCON connection closed')); }
    this._pending.clear();
    if (this.socket) { try { this.socket.destroy(); } catch (_) {} }
  }

  close() { this._teardown(); }
}

module.exports = { Rcon };
