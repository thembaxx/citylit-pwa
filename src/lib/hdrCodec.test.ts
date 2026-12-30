import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { decodeRgbeToHalfFloat, toHalfFloat } from './hdrCodec.ts';

function makeFlatHdr(width: number, height: number, pixels: number[][]): ArrayBuffer {
  // Width < 8 forces the flat (non-RLE) pixel path in the decoder.
  const header = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`;
  const headerBytes = new TextEncoder().encode(header);
  const out = new Uint8Array(headerBytes.length + pixels.length * 4);
  out.set(headerBytes, 0);
  pixels.forEach((p, i) => out.set(p, headerBytes.length + i * 4));
  return out.buffer;
}

test('toHalfFloat matches THREE.DataUtils.toHalfFloat across encoded sky values', () => {
  const values = [0, 1, 3, 3.5, 0.125, 10, 255, 1000, 65504, 7.25];
  for (const v of values) {
    assert.equal(toHalfFloat(v), THREE.DataUtils.toHalfFloat(v), `value ${v}`);
  }
  // Subnormal rounding may differ by one ULP from three's table implementation.
  assert.ok(Math.abs(toHalfFloat(0.001) - THREE.DataUtils.toHalfFloat(0.001)) <= 1);
});

test('decodeRgbeToHalfFloat decodes flat RGBE and applies the >3 luminance knee', () => {
  // Pixel 0: linear (1, 0.5, 0.25) -> e=129, scale 2/255? RGBE: value * 256 / 2^e.
  // Use simple RGBE bytes: (128, 128, 128, 129) == 128 * 2^(129-128)/255 = 256/255.
  const buffer = makeFlatHdr(3, 1, [
    [128, 128, 128, 129],
    [255, 255, 255, 200], // very bright: triggers the knee
    [0, 0, 0, 0],
  ]);
  const decoded = decodeRgbeToHalfFloat(buffer);
  assert.equal(decoded.width, 3);
  assert.equal(decoded.height, 1);
  assert.equal(decoded.data.length, 3 * 4);
  const halfOne = THREE.DataUtils.toHalfFloat(1);
  assert.equal(decoded.data[3], halfOne);

  const rgb = [0, 1, 2].map((i) => THREE.DataUtils.fromHalfFloat(decoded.data[i]));
  const expected = (128 * Math.pow(2, 1)) / 255;
  assert.ok(Math.abs(rgb[0] - expected) < 0.01, `r ${rgb[0]} vs ${expected}`);

  const bright = [4, 5, 6].map((i) => THREE.DataUtils.fromHalfFloat(decoded.data[i]));
  const raw = (255 * Math.pow(2, 72)) / 255;
  const lum = raw;
  const knee = (3 + Math.log1p(lum - 3) * 0.92) / lum;
  assert.ok(
    Math.abs(bright[0] - raw * knee) < Math.max(1, raw * knee * 0.02),
    'bright pixel kneed'
  );
  assert.ok(bright[0] < 200 && bright[0] < raw / 1e15, 'knee keeps sun spikes bounded');

  assert.equal(decoded.data[8], 0);
  assert.equal(decoded.data[11], halfOne);
});

test('decodeRgbeToHalfFloat decodes the shipped RLE sky asset at 512x256', () => {
  const file = readFileSync(new URL('../assets/env/sky.hdr', import.meta.url));
  const decoded = decodeRgbeToHalfFloat(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  );
  assert.equal(decoded.width, 512);
  assert.equal(decoded.height, 256);
  assert.equal(decoded.data.length, 512 * 256 * 4);
  assert.ok(
    decoded.data.some((v) => v !== 0),
    'decoded data is non-empty'
  );
});
