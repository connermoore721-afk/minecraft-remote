'use strict';
// Starts/stops the Minecraft server as a child process and streams its stdout.

const { spawn } = require('child_process');
const EventEmitter = require('events');
const readline = require('readline');

class MinecraftProcess extends EventEmitter {
  constructor({ startCommand, cwd }) {
    super();
    this.startCommand = startCommand;
    this.cwd = cwd;
    this.child = null;
    this.startedAt = null;
    this.spawnedByUs = false;
    this.stopping = false;
  }

  get running() {
    return !!(this.child && this.child.exitCode === null && !this.child.killed);
  }

  start() {
    if (this.running) return { ok: false, reason: 'already running' };
    this.stopping = false;
    // shell:true lets the user give a full command string with args.
    const child = spawn(this.startCommand, {
      cwd: this.cwd,
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    this.startedAt = Date.now();
    this.spawnedByUs = true;

    const onLine = (line) => { if (line && line.length) this.emit('line', line); };
    readline.createInterface({ input: child.stdout }).on('line', onLine);
    readline.createInterface({ input: child.stderr }).on('line', onLine);

    child.on('exit', (code, signal) => {
      this.emit('exit', { code, signal, stopping: this.stopping });
      this.child = null;
      this.startedAt = null;
      this.spawnedByUs = false;
      this.stopping = false;
    });
    child.on('error', (err) => this.emit('error', err));

    this.emit('starting');
    return { ok: true };
  }

  // Graceful stop: send "stop" to stdin, then force-kill after a grace period.
  async stop({ graceMs = 20000 } = {}) {
    if (!this.running) return { ok: false, reason: 'not running' };
    this.stopping = true;
    try { this.child.stdin.write('stop\n'); } catch (_) {}
    const child = this.child;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch (_) {}
        resolve({ ok: true, forced: true });
      }, graceMs);
      child.once('exit', () => { clearTimeout(timer); resolve({ ok: true, forced: false }); });
    });
  }

  // Send a raw line to the server console stdin (used as an RCON fallback).
  writeStdin(text) {
    if (!this.running) return false;
    try { this.child.stdin.write(text.replace(/\n?$/, '\n')); return true; } catch (_) { return false; }
  }

  uptimeMs() { return this.startedAt ? Date.now() - this.startedAt : 0; }
}

module.exports = { MinecraftProcess };
