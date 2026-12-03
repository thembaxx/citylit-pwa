import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fitAssetToHeight } from './assetFit.ts';

describe('fitAssetToHeight', () => {
  it('scales uniformly to the target height', () => {
    const fit = fitAssetToHeight({ min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 2, z: 1 } }, 0.8);
    assert.equal(fit.scale, 0.4);
    assert.equal(fit.lift, 0);
  });

  it('lifts an asset whose feet are below the origin', () => {
    const fit = fitAssetToHeight({ min: { x: 0, y: -1, z: 0 }, max: { x: 1, y: 1, z: 1 } }, 1);
    assert.equal(fit.scale, 0.5);
    assert.equal(fit.lift, 0.5);
  });

  it('tolerates a degenerate asset', () => {
    const fit = fitAssetToHeight({ min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }, 1);
    assert.equal(fit.scale, 1);
    assert.equal(fit.lift, 0);
  });

  it('never divides by zero', () => {
    const fit = fitAssetToHeight({ min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } }, 0);
    assert.ok(Number.isFinite(fit.scale) && fit.scale > 0);
  });
});
