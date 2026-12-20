import assert from 'node:assert/strict';
import test from 'node:test';
import { computePostcardFrameLayout } from './postcardFrame.ts';

test('computePostcardFrameLayout wraps source canvas with balanced archival matte margins', () => {
  const layout = computePostcardFrameLayout(1080, 1350);
  assert.equal(layout.innerWidth, 1080);
  assert.equal(layout.innerHeight, 1350);
  assert.ok(layout.width > layout.innerWidth);
  assert.ok(layout.height > layout.innerHeight);
  assert.ok(layout.padBottom > layout.padTop, 'bottom footer margin should leave room for caption');
  assert.ok(
    layout.stampX > layout.padX &&
      layout.stampX + layout.stampWidth < layout.padX + layout.innerWidth
  );
  assert.ok(
    layout.stampY > layout.padTop &&
      layout.stampY + layout.stampHeight < layout.padTop + layout.innerHeight
  );
});
