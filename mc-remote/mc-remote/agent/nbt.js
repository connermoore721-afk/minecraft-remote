'use strict';
// Minimal big-endian NBT reader (enough to read chunk heightmaps).

function readNBT(buf) {
  let o = 0;
  const u8 = () => buf.readUInt8(o++);
  const i8 = () => buf.readInt8(o++);
  const i16 = () => { const v = buf.readInt16BE(o); o += 2; return v; };
  const u16 = () => { const v = buf.readUInt16BE(o); o += 2; return v; };
  const i32 = () => { const v = buf.readInt32BE(o); o += 4; return v; };
  const f32 = () => { const v = buf.readFloatBE(o); o += 4; return v; };
  const f64 = () => { const v = buf.readDoubleBE(o); o += 8; return v; };
  const i64 = () => { const v = buf.readBigInt64BE(o); o += 8; return v; };
  const str = () => { const len = u16(); const s = buf.toString('utf8', o, o + len); o += len; return s; };

  function payload(type) {
    switch (type) {
      case 1: return i8();
      case 2: return i16();
      case 3: return i32();
      case 4: return i64();
      case 5: return f32();
      case 6: return f64();
      case 7: { const len = i32(); const a = buf.subarray(o, o + len); o += len; return a; }
      case 8: return str();
      case 9: { const et = u8(); const len = i32(); const arr = []; for (let i = 0; i < len; i++) arr.push(payload(et)); return arr; }
      case 10: { const obj = {}; for (;;) { const t = u8(); if (t === 0) break; const name = str(); obj[name] = payload(t); } return obj; }
      case 11: { const len = i32(); const a = new Array(len); for (let i = 0; i < len; i++) a[i] = i32(); return a; }
      case 12: { const len = i32(); const a = new Array(len); for (let i = 0; i < len; i++) a[i] = i64(); return a; }
      default: throw new Error('bad NBT tag ' + type);
    }
  }

  const rootType = u8();
  if (rootType !== 10) throw new Error('NBT root not compound');
  str(); // root name
  return payload(10);
}

module.exports = { readNBT };
