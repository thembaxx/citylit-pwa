// One-off asset pipeline step: downsample an RGBE .hdr equirectangular sky by
// an integer factor and re-encode it as RLE RGBE. Usage:
//   node scripts/optimize-sky-hdr.mjs <input.hdr> <output.hdr> [factor=2]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const [, , inputPath, outputPath, factorArg] = process.argv;
if (!inputPath || !outputPath) {
  console.error('usage: node scripts/optimize-sky-hdr.mjs <input.hdr> <output.hdr> [factor]');
  process.exit(1);
}
const factor = Math.max(1, Number.parseInt(factorArg || '2', 10));

function decode(buffer) {
  const bytes = new Uint8Array(buffer);
  let pos = 0;
  const nextLine = () => {
    const start = pos;
    while (pos < bytes.length && bytes[pos] !== 0x0a) pos++;
    let line = '';
    for (let i = start; i < pos; i++) line += String.fromCharCode(bytes[i]);
    if (pos < bytes.length) pos++;
    return line.replace(/\r$/, '');
  };
  nextLine(); // magic
  let width = 0;
  let height = 0;
  for (;;) {
    const line = nextLine();
    const dim = line.match(/^\s*-Y\s+(\d+)\s+\+X\s+(\d+)\s*$/);
    if (dim) {
      height = parseInt(dim[1], 10);
      width = parseInt(dim[2], 10);
      break;
    }
    if (pos >= bytes.length) throw new Error('missing dimensions');
  }
  const out = new Float32Array(width * height * 3);
  const scanline = new Uint8Array(width * 4);
  for (let row = 0; row < height; row++) {
    if (bytes[pos] !== 2 || bytes[pos + 1] !== 2) throw new Error('expected RLE scanline');
    if (((bytes[pos + 2] << 8) | bytes[pos + 3]) !== width) throw new Error('wrong width');
    pos += 4;
    let ptr = 0;
    const ptrEnd = width * 4;
    while (ptr < ptrEnd) {
      let count = bytes[pos++];
      if (count > 128) {
        count -= 128;
        const value = bytes[pos++];
        for (let i = 0; i < count; i++) scanline[ptr++] = value;
      } else {
        scanline.set(bytes.subarray(pos, pos + count), ptr);
        ptr += count;
        pos += count;
      }
    }
    for (let x = 0; x < width; x++) {
      const e = scanline[x + width * 3];
      const scale = e === 0 ? 0 : Math.pow(2, e - 128) / 255;
      const o = (row * width + x) * 3;
      out[o] = scanline[x] * scale;
      out[o + 1] = scanline[x + width] * scale;
      out[o + 2] = scanline[x + width * 2] * scale;
    }
  }
  return { width, height, data: out };
}

function encode(width, height, data) {
  const header = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`, 'ascii');
  const out = [];
  for (let row = 0; row < height; row++) {
    const scan = new Uint8Array(width * 4);
    for (let x = 0; x < width; x++) {
      const i = (row * width + x) * 3;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const v = Math.max(r, g, b);
      const o = x;
      if (v < 1e-32) {
        scan[o] = scan[o + width] = scan[o + width * 2] = scan[o + width * 3] = 0;
        continue;
      }
      const e = Math.floor(Math.log2(v)) + 1;
      const scale = (256 / Math.pow(2, e));
      scan[o] = Math.min(255, Math.max(0, Math.floor(r * scale)));
      scan[o + width] = Math.min(255, Math.max(0, Math.floor(g * scale)));
      scan[o + width * 2] = Math.min(255, Math.max(0, Math.floor(b * scale)));
      scan[o + width * 3] = Math.min(255, Math.max(0, e + 128));
    }
    out.push(2, 2, (width >> 8) & 0xff, width & 0xff);
    for (let c = 0; c < 4; c++) {
      const channel = scan.subarray(c * width, (c + 1) * width);
      let x = 0;
      while (x < width) {
        let run = 1;
        while (x + run < width && run < 127 && channel[x + run] === channel[x]) run++;
        if (run >= 4) {
          out.push(128 + run, channel[x]);
          x += run;
          continue;
        }
        const start = x;
        let literal = 0;
        while (x < width && literal < 128) {
          if (
            x + 4 <= width &&
            channel[x] === channel[x + 1] &&
            channel[x] === channel[x + 2] &&
            channel[x] === channel[x + 3]
          ) {
            break;
          }
          x++;
          literal++;
        }
        if (literal === 0) {
          literal = 1;
          x++;
        }
        out.push(literal);
        for (let k = 0; k < literal; k++) out.push(channel[start + k]);
      }
    }
  }
  return Buffer.concat([header, Buffer.from(out)]);
}

const source = decode(readFileSync(inputPath).buffer);
const outWidth = Math.max(1, Math.floor(source.width / factor));
const outHeight = Math.max(1, Math.floor(source.height / factor));
const down = new Float32Array(outWidth * outHeight * 3);
const samples = factor * factor;
for (let y = 0; y < outHeight; y++) {
  for (let x = 0; x < outWidth; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let dy = 0; dy < factor; dy++) {
      for (let dx = 0; dx < factor; dx++) {
        const i = ((y * factor + dy) * source.width + (x * factor + dx)) * 3;
        r += source.data[i];
        g += source.data[i + 1];
        b += source.data[i + 2];
      }
    }
    const o = (y * outWidth + x) * 3;
    down[o] = r / samples;
    down[o + 1] = g / samples;
    down[o + 2] = b / samples;
  }
}
const encoded = encode(outWidth, outHeight, down);
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, encoded);
console.log(
  `${source.width}x${source.height} -> ${outWidth}x${outHeight}, ${encoded.length} bytes -> ${outputPath}`
);
