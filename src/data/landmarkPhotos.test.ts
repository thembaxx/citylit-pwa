import assert from 'node:assert/strict';
import test from 'node:test';
import { LANDMARKS } from './landmarks.ts';
import { LANDMARK_PHOTOS } from './landmarkPhotos.ts';

test('every landmark has a curated real photograph thumbnail', () => {
  const photoKeys = Object.keys(LANDMARK_PHOTOS);
  assert.equal(photoKeys.length, LANDMARKS.length);

  for (const lm of LANDMARKS) {
    const photo = LANDMARK_PHOTOS[lm.k];
    assert.ok(photo, `Missing photo for "${lm.k}"`);
    assert.match(
      photo.src,
      /^https:\/\/(thumb|upload)\.wikimedia\.org\//,
      `Unexpected host for "${lm.k}"`
    );
    assert.ok(!photo.src.includes('?'), `Unexpected query string in URL for "${lm.k}"`);
    assert.ok(Number.isFinite(photo.w) && photo.w > 0, `Invalid width for "${lm.k}"`);
    assert.ok(Number.isFinite(photo.h) && photo.h > 0, `Invalid height for "${lm.k}"`);
    const ratio = photo.w / photo.h;
    assert.ok(
      ratio >= 1.0 && ratio <= 2.3,
      `Photo aspect ratio for "${lm.k}" (${ratio.toFixed(2)}) crops poorly in landscape thumbnails`
    );
  }
});
