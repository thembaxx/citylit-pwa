/**
 * Minimal RGBE (.hdr) decoder that converts directly to half-float RGBA while
 * applying the same >3.0 luminance knee the engine previously ran on the main
 * thread. Kept independent of three so it can run inside a small Web Worker
 * without pulling the renderer bundle into the worker chunk.
 */

export interface DecodedHdr {
  readonly width: number;
  readonly height: number;
  /** Half-float RGBA pixels (Uint16Array, length width * height * 4). */
  readonly data: Uint16Array;
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

// Exact RGBE exponent scale table: 2^(e - 128) / 255 for e = 1..255 (2 KB, L1-resident).
const RGBE_SCALE_LUT = new Float64Array(256);
for (let e = 1; e < 256; e++) {
  RGBE_SCALE_LUT[e] = Math.pow(2.0, e - 128.0) / 255.0;
}

// L1-resident direct (exponent, byte) -> IEEE-754 float16 bit pattern table.
// Below eb=96 every byte maps to 0; above eb=144 only kneed high-luminance pixels
// need float math. Covers 49 * 256 = 12,544 entries (~25 KB, fits in L1D cache).
const LUT_MIN_EXP = 96;
const LUT_MAX_EXP = 144;
const RGBE_TO_HALF_LUT = new Uint16Array((LUT_MAX_EXP - LUT_MIN_EXP + 1) * 256);

/** IEEE-754 float32 -> float16 bit pattern, matching THREE.DataUtils.toHalfFloat. */
export function toHalfFloat(value: number): number {
  const v = value > 65504 ? 65504 : value < -65504 ? -65504 : value;
  f32[0] = v;
  const x = u32[0];
  let bits = (x >> 16) & 0x8000;
  const e = (x >> 23) & 0xff;
  let m = (x >> 12) & 0x07ff;
  if (e < 103) return bits;
  if (e > 142) {
    bits |= 0x7c00;
    if (e === 255 && (x & 0x007fffff) !== 0) bits |= 0x0200;
    return bits;
  }
  if (e < 113) {
    m |= 0x0800;
    bits |= (m >> (114 - e)) + ((m >> (113 - e)) & 1);
    return bits;
  }
  bits |= ((e - 112) << 10) | (m >> 1);
  bits += m & 1;
  return bits;
}

/** Non-negative float32 -> float16 bit pattern for RGBE radiance channels. */
function toHalfFloatNonNeg(value: number): number {
  f32[0] = value > 65504 ? 65504 : value;
  const x = u32[0];
  const e = (x >>> 23) & 0xff;
  if (e < 103) return 0;
  if (e > 142) return 0x7c00;
  let m = (x >>> 12) & 0x07ff;
  if (e < 113) {
    m |= 0x0800;
    return (m >>> (114 - e)) + ((m >>> (113 - e)) & 1);
  }
  return (((e - 112) << 10) | (m >>> 1)) + (m & 1);
}

for (let e = LUT_MIN_EXP; e <= LUT_MAX_EXP; e++) {
  const scale = RGBE_SCALE_LUT[e];
  const base = (e - LUT_MIN_EXP) << 8;
  for (let b = 0; b < 256; b++) {
    RGBE_TO_HALF_LUT[base | b] = toHalfFloatNonNeg(b * scale);
  }
}

function readLine(bytes: Uint8Array, start: number): { line: string; next: number } | null {
  if (start >= bytes.length) return null;
  let end = start;
  while (end < bytes.length && bytes[end] !== 0x0a) end++;
  let textEnd = end;
  if (textEnd > start && bytes[textEnd - 1] === 0x0d) textEnd--;
  let line = '';
  for (let i = start; i < textEnd; i++) line += String.fromCharCode(bytes[i]);
  return { line, next: end < bytes.length ? end + 1 : end };
}

interface HdrHeader {
  readonly width: number;
  readonly height: number;
  readonly dataStart: number;
}

function parseHeader(bytes: Uint8Array): HdrHeader {
  const first = readLine(bytes, 0);
  if (!first || !/^#\?(\S+)/.test(first.line)) throw new Error('HDR: missing magic token');
  let pos = first.next;
  let format = '';
  let width = 0;
  let height = 0;
  for (let i = 0; i < 64; i++) {
    const entry = readLine(bytes, pos);
    if (!entry) break;
    pos = entry.next;
    const match = entry.line.match(/^\s*-Y\s+(\d+)\s+\+X\s+(\d+)\s*$/);
    if (match) {
      height = parseInt(match[1], 10);
      width = parseInt(match[2], 10);
      break;
    }
    const formatMatch = entry.line.match(/^\s*FORMAT=(\S+)\s*$/);
    if (formatMatch) format = formatMatch[1];
  }
  if (width <= 0 || height <= 0) throw new Error('HDR: missing image dimensions');
  if (format && format !== '32-bit_rle_rgbe') throw new Error(`HDR: unsupported format ${format}`);
  return { width, height, dataStart: pos };
}

/**
 * Decode an RGBE file to half-float RGBA, applying a smooth luminance knee above
 * `maxLuminance` so physical sky sun spikes cannot clip diffuse PBR albedo.
 */
export function decodeRgbeToHalfFloat(buffer: ArrayBuffer, maxLuminance = 3.0): DecodedHdr {
  const bytes = new Uint8Array(buffer);
  const { width, height, dataStart } = parseHeader(bytes);
  const totalPixels = width * height;
  const out = new Uint16Array(totalPixels * 4);
  const out32 = new Uint32Array(out.buffer);
  const halfOne = 0x3c00; // IEEE-754 float16 bit pattern for 1.0
  const halfOneHigh = 0x3c000000;
  // Any RGBE exponent whose max channel (255 * scale = 2^(eb - 128)) <= maxLuminance
  // cannot trigger the luminance knee, allowing direct LUT lookup with zero float math.
  const safeMaxExp = Math.min(
    LUT_MAX_EXP,
    maxLuminance > 0 ? Math.floor(Math.log2(maxLuminance)) + 128 : -1
  );

  const isRle =
    width >= 8 &&
    width <= 0x7fff &&
    dataStart + 3 < bytes.length &&
    bytes[dataStart] === 2 &&
    bytes[dataStart + 1] === 2 &&
    (bytes[dataStart + 2] & 0x80) === 0;

  if (!isRle) {
    const need = totalPixels * 4;
    if (bytes.length - dataStart < need) throw new Error('HDR: truncated flat pixel data');
    let src = dataStart;
    let outIdx32 = 0;
    for (let pixel = 0; pixel < totalPixels; pixel++) {
      const eb = bytes[src + 3];
      if (eb < LUT_MIN_EXP) {
        out32[outIdx32 + 1] = halfOneHigh;
      } else if (eb <= safeMaxExp) {
        const base = (eb - LUT_MIN_EXP) << 8;
        const rh = RGBE_TO_HALF_LUT[base | bytes[src]];
        const gh = RGBE_TO_HALF_LUT[base | bytes[src + 1]];
        const bh = RGBE_TO_HALF_LUT[base | bytes[src + 2]];
        out32[outIdx32] = rh | (gh << 16);
        out32[outIdx32 + 1] = bh | halfOneHigh;
      } else {
        const scale = RGBE_SCALE_LUT[eb];
        let r = bytes[src] * scale;
        let g = bytes[src + 1] * scale;
        let b = bytes[src + 2] * scale;
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum > maxLuminance) {
          const s = (maxLuminance + Math.log1p(lum - maxLuminance) * 0.92) / lum;
          r *= s;
          g *= s;
          b *= s;
        }
        const outOffset = outIdx32 << 1;
        out[outOffset] = toHalfFloatNonNeg(r);
        out[outOffset + 1] = toHalfFloatNonNeg(g);
        out[outOffset + 2] = toHalfFloatNonNeg(b);
        out[outOffset + 3] = halfOne;
      }
      src += 4;
      outIdx32 += 2;
    }
    return { width, height, data: out };
  }

  const scanlineWidth = width;
  const gBase = scanlineWidth;
  const bBase = scanlineWidth * 2;
  const eBase = scanlineWidth * 3;
  const ptrEnd = scanlineWidth * 4;
  const scanline = new Uint8Array(ptrEnd);
  let pos = dataStart;
  let outIdx32 = 0;

  for (let row = 0; row < height; row++) {
    if (pos + 4 > bytes.length) throw new Error('HDR: truncated scanline header');
    if (bytes[pos] !== 2 || bytes[pos + 1] !== 2) throw new Error('HDR: bad scanline marker');
    if (((bytes[pos + 2] << 8) | bytes[pos + 3]) !== scanlineWidth) {
      throw new Error('HDR: wrong scanline width');
    }
    pos += 4;
    let ptr = 0;
    while (ptr < ptrEnd) {
      if (pos >= bytes.length) throw new Error('HDR: truncated scanline data');
      let count = bytes[pos++];
      if (count > 128) {
        count -= 128;
        if (count === 0 || ptr + count > ptrEnd) throw new Error('HDR: bad scanline run');
        if (pos >= bytes.length) throw new Error('HDR: truncated scanline run value');
        const value = bytes[pos++];
        scanline.fill(value, ptr, ptr + count);
        ptr += count;
      } else {
        if (count === 0 || ptr + count > ptrEnd) throw new Error('HDR: bad scanline literal');
        if (pos + count > bytes.length) throw new Error('HDR: truncated scanline literal data');
        if (count <= 16) {
          for (let i = 0; i < count; i++) scanline[ptr + i] = bytes[pos + i];
        } else {
          scanline.set(bytes.subarray(pos, pos + count), ptr);
        }
        ptr += count;
        pos += count;
      }
    }
    for (let x = 0; x < scanlineWidth; x++) {
      const eb = scanline[x + eBase];
      if (eb < LUT_MIN_EXP) {
        out32[outIdx32 + 1] = halfOneHigh;
      } else if (eb <= safeMaxExp) {
        const base = (eb - LUT_MIN_EXP) << 8;
        const rh = RGBE_TO_HALF_LUT[base | scanline[x]];
        const gh = RGBE_TO_HALF_LUT[base | scanline[x + gBase]];
        const bh = RGBE_TO_HALF_LUT[base | scanline[x + bBase]];
        out32[outIdx32] = rh | (gh << 16);
        out32[outIdx32 + 1] = bh | halfOneHigh;
      } else {
        const scale = RGBE_SCALE_LUT[eb];
        let r = scanline[x] * scale;
        let g = scanline[x + gBase] * scale;
        let b = scanline[x + bBase] * scale;
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum > maxLuminance) {
          const s = (maxLuminance + Math.log1p(lum - maxLuminance) * 0.92) / lum;
          r *= s;
          g *= s;
          b *= s;
        }
        const outOffset = outIdx32 << 1;
        out[outOffset] = toHalfFloatNonNeg(r);
        out[outOffset + 1] = toHalfFloatNonNeg(g);
        out[outOffset + 2] = toHalfFloatNonNeg(b);
        out[outOffset + 3] = halfOne;
      }
      outIdx32 += 2;
    }
  }
  return { width, height, data: out };
}
