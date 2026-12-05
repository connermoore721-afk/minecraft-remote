'use strict';
/*
 * Best-effort world map renderer.
 * Reads the server's region files and produces a top-down, height-shaded PNG
 * of a fixed window [-R, R] around world origin for a given dimension.
 * Uses only the WORLD_SURFACE heightmap (robust across versions; no block
 * palette decoding). Any chunk that fails to parse is simply skipped.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { readNBT } = require('./nbt');
const { encodePNG } = require('./png');

const R = 384;               // window radius in blocks (must match the web app)
const SIZE = R * 2;          // image is SIZE x SIZE pixels (1px per block)

// Fallback defaults only. The renderer auto-detects the real bit width and base
// Y from each chunk, so it adapts to any world height / Minecraft version
// (1.18 through the latest year-numbered releases) and custom datapack dimensions.
const DIM = {
  'minecraft:overworld': { minY: -64, bits: 9 },
  'minecraft:the_nether': { minY: 0, bits: 8 },
  'minecraft:the_end': { minY: 0, bits: 8 },
};

class MapRenderer {
  constructor(cfg) {
    this.cfg = cfg;
    this.world = cfg.mapWorldName || 'world';
    this.cache = {}; // dim -> { ts, png }
    this.cacheMs = 15000;
  }

  regionDirs(dim) {
    const mc = this.cfg.minecraftDir;
    const w = this.world;
    if (dim.endsWith('overworld')) return [path.join(mc, w, 'region')];
    if (dim.endsWith('nether')) return [
      path.join(mc, w, 'DIM-1', 'region'),
      path.join(mc, w + '_nether', 'DIM-1', 'region'),
      path.join(mc, w + '_nether', 'region'),
    ];
    return [
      path.join(mc, w, 'DIM1', 'region'),
      path.join(mc, w + '_the_end', 'DIM1', 'region'),
      path.join(mc, w + '_the_end', 'region'),
    ];
  }
  pickDir(dim) { return this.regionDirs(dim).find((d) => { try { return fs.existsSync(d); } catch { return false; } }); }

  async render(dim) {
    const c = this.cache[dim];
    if (c && Date.now() - c.ts < this.cacheMs) return c.png;
    const dir = this.pickDir(dim);
    if (!dir) throw new Error('no region folder for ' + dim);
    const params = DIM[dim] || DIM['minecraft:overworld'];

    const heights = new Int16Array(SIZE * SIZE).fill(-32768);
    const regions = {}; // "rx,rz" -> Buffer|null

    const cMin = -Math.floor(R / 16), cMax = Math.floor(R / 16) - 1;
    for (let cx = cMin; cx <= cMax; cx++) {
      for (let cz = cMin; cz <= cMax; cz++) {
        const rx = cx >> 5, rz = cz >> 5;
        const key = rx + ',' + rz;
        if (!(key in regions)) {
          const f = path.join(dir, `r.${rx}.${rz}.mca`);
          try { regions[key] = fs.existsSync(f) ? fs.readFileSync(f) : null; } catch { regions[key] = null; }
        }
        const buf = regions[key];
        if (!buf) continue;
        try { this._chunk(buf, cx, cz, dim, params, heights); } catch (_) { /* skip bad chunk */ }
      }
    }
    const png = this._colorize(heights, dim, params);
    this.cache[dim] = { ts: Date.now(), png };
    return png;
  }

  _chunk(regionBuf, cx, cz, dim, params, heights) {
    const lx = ((cx % 32) + 32) % 32, lz = ((cz % 32) + 32) % 32;
    const hdr = 4 * (lx + lz * 32);
    const off = (regionBuf[hdr] << 16) | (regionBuf[hdr + 1] << 8) | regionBuf[hdr + 2];
    const count = regionBuf[hdr + 3];
    if (off === 0 || count === 0) return;
    const start = off * 4096;
    const len = regionBuf.readUInt32BE(start);
    const comp = regionBuf[start + 4];
    const payload = regionBuf.subarray(start + 5, start + 5 + len - 1);
    let data;
    if (comp === 1) data = zlib.gunzipSync(payload);
    else if (comp === 2) data = zlib.inflateSync(payload);
    else if (comp === 3) data = payload;
    else return;

    const nbt = readNBT(data);
    const root = nbt.Level || nbt; // pre-1.18 chunks wrap data in "Level"
    const hm = (root.Heightmaps || {}).WORLD_SURFACE;
    if (!hm || !hm.length) return;

    // Version-agnostic: infer the bit width from the packed array length and the
    // base Y from the chunk's own section list, instead of hardcoding per-version
    // world heights. Works from 1.18 to the latest release and custom dimensions.
    const bits = bitsFromLongs(hm.length) || params.bits;
    const minY = detectMinY(root, params.minY);

    const hs = unpack(hm, bits);
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const val = hs[(z << 4) | x];
        if (val <= 0) continue;
        const topY = minY + val - 1;
        const bx = cx * 16 + x, bz = cz * 16 + z;
        const px = bx + R, py = bz + R;
        if (px < 0 || py < 0 || px >= SIZE || py >= SIZE) continue;
        heights[py * SIZE + px] = topY;
      }
    }
  }

  _colorize(heights, dim, params) {
    const rgba = Buffer.alloc(SIZE * SIZE * 4);
    for (let py = 0; py < SIZE; py++) {
      for (let px = 0; px < SIZE; px++) {
        const i = py * SIZE + px;
        const y = heights[i];
        let col;
        if (y === -32768) col = [8, 16, 8];
        else col = baseColor(dim, y);
        // simple hillshade from west + north neighbours
        let shade = 1;
        const wN = px > 0 ? heights[i - 1] : y;
        const nN = py > 0 ? heights[i - SIZE] : y;
        if (y !== -32768 && wN !== -32768 && nN !== -32768) {
          const d = (y - wN) + (y - nN);
          shade = Math.max(0.65, Math.min(1.35, 1 + d * 0.06));
        }
        const o = i * 4;
        rgba[o] = clamp(col[0] * shade);
        rgba[o + 1] = clamp(col[1] * shade);
        rgba[o + 2] = clamp(col[2] * shade);
        rgba[o + 3] = 255;
      }
    }
    return encodePNG(SIZE, SIZE, rgba);
  }
}

// Minecraft packs 256 heightmap entries with the fewest bits that fit the world
// height; recover that bit width from the number of longs (unique for each width).
function bitsFromLongs(L) {
  for (let bits = 1; bits <= 16; bits++) {
    const epl = Math.floor(64 / bits);
    if (Math.ceil(256 / epl) === L) return bits;
  }
  return 0;
}

// The lowest build Y: from the chunk's yPos (1.18+) or its section list.
function detectMinY(root, fallback) {
  if (typeof root.yPos === 'number') return root.yPos * 16;
  const secs = root.sections || root.Sections;
  if (Array.isArray(secs) && secs.length) {
    let min = Infinity;
    for (const s of secs) { const y = s && (s.Y != null ? s.Y : s.y); if (typeof y === 'number') min = Math.min(min, y); }
    if (min !== Infinity) return min * 16;
  }
  return fallback;
}

function unpack(longArr, bits) {
  const entriesPerLong = Math.floor(64 / bits);
  const mask = (1n << BigInt(bits)) - 1n;
  const out = new Array(256);
  for (let i = 0; i < 256; i++) {
    const li = Math.floor(i / entriesPerLong);
    const within = i % entriesPerLong;
    const L = BigInt.asUintN(64, BigInt(longArr[li]));
    out[i] = Number((L >> BigInt(within * bits)) & mask);
  }
  return out;
}
function clamp(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function baseColor(dim, y) {
  if (dim.endsWith('nether')) {
    const t = Math.max(0, Math.min(1, (y - 20) / 100));
    return [110 + t * 90, 40 + t * 30, 30];
  }
  if (dim.endsWith('end')) {
    if (y < 1) return [20, 16, 30];
    return [200, 195, 150];
  }
  // overworld
  if (y <= 58) return [28, 58, 130];
  if (y <= 62) return [44, 86, 168];
  if (y === 63) return [196, 180, 130];
  if (y <= 74) return [86, 150, 62];
  if (y <= 95) return [58, 118, 50];
  if (y <= 120) return [120, 120, 120];
  return [232, 236, 240];
}

module.exports = { MapRenderer, R };
