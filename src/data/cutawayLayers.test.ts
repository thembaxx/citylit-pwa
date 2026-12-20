import assert from 'node:assert/strict';
import test from 'node:test';
import { getCutawayLayerForDepth, getCutawayLayersForLandmark } from './cutawayLayers.ts';

test('cutaway layers cover Ponte City, The Big Hole, and SALT Telescope across 0.15..0.88', () => {
  for (const name of ['Ponte City', 'The Big Hole', 'SALT Telescope']) {
    const layers = getCutawayLayersForLandmark(name);
    assert.ok(layers.length >= 4, `${name} should define at least 4 layers`);
    assert.equal(layers[0].min, 0.15);
    assert.equal(layers[layers.length - 1].max, 0.88);
    for (let i = 1; i < layers.length; i++) {
      assert.equal(layers[i].min, layers[i - 1].max, `${name} layers should be contiguous`);
      assert.ok(layers[i].fact.length > 20, `${name} layer fact should be descriptive`);
    }
  }
});

test('getCutawayLayerForDepth maps ratios monotonically and falls back for unknown landmarks', () => {
  const early = getCutawayLayerForDepth('Ponte City', 0.2);
  const middle = getCutawayLayerForDepth('Ponte City', 0.65);
  const deep = getCutawayLayerForDepth('Ponte City', 0.88);
  assert.equal(early.index, 0);
  assert.equal(middle.index, 2);
  assert.equal(deep.index, 3);
  assert.equal(deep.active.label, 'Crown Ring & Sky Sign');

  const nanFallback = getCutawayLayerForDepth('Unknown Monument', Number.NaN);
  assert.equal(nanFallback.layers.length, 3);
  assert.equal(nanFallback.index, 1);
});
