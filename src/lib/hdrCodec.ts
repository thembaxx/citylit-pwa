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
  const out = new Uint16Array(width * height * 4);
  const halfOne = toHalfFloat(1);

  const writePixel = (outOffset: number, rb: number, gb: number, bb: number, eb: number): void => {
    if (eb === 0) {
      out[outOffset] = 0;
      out[outOffset + 1] = 0;
      out[outOffset + 2] = 0;
      out[outOffset + 3] = halfOne;
      return;
    }
    const scale = Math.pow(2.0, eb - 128.0) / 255.0;
    let r = rb * scale;
    let g = gb * scale;
    let b = bb * scale;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > maxLuminance) {
      const s = (maxLuminance + Math.log1p(lum - maxLuminance) * 0.92) / lum;
      r *= s;
      g *= s;
      b *= s;
    }
    out[outOffset] = toHalfFloat(r);
    out[outOffset + 1] = toHalfFloat(g);
    out[outOffset + 2] = toHalfFloat(b);
    out[outOffset + 3] = halfOne;
  };

  const isRle =
    width >= 8 &&
    width <= 0x7fff &&
    dataStart + 3 < bytes.length &&
    bytes[dataStart] === 2 &&
    bytes[dataStart + 1] === 2 &&
    (bytes[dataStart + 2] & 0x80) === 0;

  if (!isRle) {
    const flatStart = dataStart;
    const need = width * height * 4;
    if (bytes.length - flatStart < need) throw new Error('HDR: truncated flat pixel data');
    for (let pixel = 0; pixel < width * height; pixel++) {
      const src = flatStart + pixel * 4;
      writePixel(pixel * 4, bytes[src], bytes[src + 1], bytes[src + 2], bytes[src + 3]);
    }
    return { width, height, data: out };
  }

  const scanlineWidth = width;
  const scanline = new Uint8Array(scanlineWidth * 4);
  let pos = dataStart;
  let outOffset = 0;
  for (let row = 0; row < height; row++) {
    if (pos + 4 > bytes.length) throw new Error('HDR: truncated scanline header');
    if (bytes[pos] !== 2 || bytes[pos + 1] !== 2) throw new Error('HDR: bad scanline marker');
    if (((bytes[pos + 2] << 8) | bytes[pos + 3]) !== scanlineWidth) {
      throw new Error('HDR: wrong scanline width');
    }
    pos += 4;
    let ptr = 0;
    const ptrEnd = scanlineWidth * 4;
    while (ptr < ptrEnd) {
      if (pos >= bytes.length) throw new Error('HDR: truncated scanline data');
      let count = bytes[pos++];
      if (count > 128) {
        count -= 128;
        if (count === 0 || ptr + count > ptrEnd) throw new Error('HDR: bad scanline run');
        if (pos >= bytes.length) throw new Error('HDR: truncated scanline run value');
        const value = bytes[pos++];
        for (let i = 0; i < count; i++) scanline[ptr++] = value;
      } else {
        if (count === 0 || ptr + count > ptrEnd) throw new Error('HDR: bad scanline literal');
        if (pos + count > bytes.length) throw new Error('HDR: truncated scanline literal data');
        scanline.set(bytes.subarray(pos, pos + count), ptr);
        ptr += count;
        pos += count;
      }
    }
    const channelStride = scanlineWidth;
    for (let x = 0; x < scanlineWidth; x++) {
      writePixel(
        outOffset,
        scanline[x],
        scanline[x + channelStride],
        scanline[x + channelStride * 2],
        scanline[x + channelStride * 3]
      );
      outOffset += 4;
    }
  }
  return { width, height, data: out };
}
