import { decompress } from './vendor/fzstd.mjs';

export function zstdRaw(data) {
  const BLK = 128 * 1024;
  const n = Math.max(1, Math.ceil(data.length / BLK));
  const out = new Uint8Array(13 + n * 3 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0xFD2FB528, true);
  out[4] = 0xE0;
  dv.setBigUint64(5, BigInt(data.length), true);
  let p = 13;
  for (let i = 0; i < n; i++) {
    const chunk = data.subarray(i * BLK, (i + 1) * BLK);
    const h = (i === n - 1 ? 1 : 0) | (chunk.length << 3);
    out[p] = h & 255; out[p + 1] = (h >> 8) & 255; out[p + 2] = (h >> 16) & 255;
    out.set(chunk, p + 3);
    p += 3 + chunk.length;
  }
  return out;
}

export const isZstd = (b) => b.length >= 4 && b[0] === 0x28 && b[1] === 0xB5 && b[2] === 0x2F && b[3] === 0xFD;
export const unzstd = (b) => (isZstd(b) ? decompress(b) : b);
