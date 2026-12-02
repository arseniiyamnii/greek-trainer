const td = new TextDecoder();
const te = new TextEncoder();

export function pb(buf) {
  const f = {};
  if (!buf) return f;
  let p = 0;
  const varint = () => {
    let r = 0n, s = 0n;
    for (;;) { const b = buf[p++]; r |= BigInt(b & 127) << s; s += 7n; if (b < 128) return r; }
  };
  while (p < buf.length) {
    const key = Number(varint());
    const no = key >> 3, wt = key & 7;
    let v;
    if (wt === 0) v = varint();
    else if (wt === 1) { v = { f64: buf.subarray(p, p + 8) }; p += 8; }
    else if (wt === 2) { const n = Number(varint()); v = buf.subarray(p, p + n); p += n; }
    else if (wt === 5) { v = new DataView(buf.buffer, buf.byteOffset + p, 4).getFloat32(0, true); p += 4; }
    else throw new Error('protobuf wire type ' + wt);
    (f[no] ||= []).push(v);
  }
  return f;
}

export const pbStr = (f, n, d = '') => (f[n] ? td.decode(f[n][0]) : d);
export const pbInt = (f, n, d = 0) => (f[n] ? Number(BigInt.asIntN(64, f[n][0])) : d);
export const pbBool = (f, n) => !!(f[n] && f[n][0]);
export const pbFloat = (f, n, d = 0) => (f[n] && typeof f[n][0] === 'number' ? f[n][0] : d);
export function pbFloats(f, n) {
  const out = [];
  for (const v of f[n] || []) {
    if (typeof v === 'number') out.push(v);
    else if (v instanceof Uint8Array) { const dv = new DataView(v.buffer, v.byteOffset, v.byteLength); for (let i = 0; i + 4 <= v.byteLength; i += 4) out.push(dv.getFloat32(i, true)); }
  }
  return out;
}

function varintBytes(v) {
  let n = BigInt.asUintN(64, BigInt(v));
  const out = [];
  do { let b = Number(n & 127n); n >>= 7n; if (n) b |= 128; out.push(b); } while (n);
  return out;
}

export class PbWriter {
  constructor() { this.parts = []; }
  int(no, v) { if (v) this.parts.push(...varintBytes(no << 3), ...varintBytes(Math.trunc(v))); return this; }
  bool(no, v) { return this.int(no, v ? 1 : 0); }
  float(no, v) { if (v) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); this.parts.push(...varintBytes((no << 3) | 5), ...b); } return this; }
  floats(no, arr) {
    if (!arr || !arr.length) return this;
    const b = new Uint8Array(arr.length * 4); const dv = new DataView(b.buffer);
    arr.forEach((x, i) => dv.setFloat32(i * 4, x, true));
    return this.bytes(no, b, true);
  }
  str(no, s) { if (s) this.bytes(no, te.encode(s)); return this; }
  bytes(no, b, force) { if (force || (b && b.length)) this.parts.push(...varintBytes((no << 3) | 2), ...varintBytes(b.length), ...b); return this; }
  msg(no, w) { return this.bytes(no, w.done(), true); }
  done() { return new Uint8Array(this.parts); }
}

export function pbPatchInts(buf, values) {
  const f = pb(buf);
  const w = [];
  const nos = new Set([...Object.keys(f).map(Number), ...Object.keys(values).map(Number)]);
  for (const no of [...nos].sort((a, b) => a - b)) {
    if (no in values) { if (values[no]) w.push(...varintBytes(no << 3), ...varintBytes(values[no])); continue; }
    for (const v of f[no]) {
      if (typeof v === 'bigint') w.push(...varintBytes(no << 3), ...varintBytes(v));
      else if (typeof v === 'number') { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); w.push(...varintBytes((no << 3) | 5), ...b); }
      else if (v.f64) w.push(...varintBytes((no << 3) | 1), ...v.f64);
      else w.push(...varintBytes((no << 3) | 2), ...varintBytes(v.length), ...v);
    }
  }
  return new Uint8Array(w);
}
