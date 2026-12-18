import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LANDMARKS } from '../data/landmarks.ts';
import { PLACE_SLICE_SPECS } from '../data/placeSliceSpecs.ts';
import {
  HIGHLIGHT_FOCUS,
  SLICE_HIGHLIGHT_MAP,
  getSliceHighlightFocus,
  resolveExplorerEditorial,
  resolvePlaceEditorial,
} from './placeEditorial.ts';

describe('place editorial grammar', () => {
  it('resolves a curated landmark with narrative, tags and source links', () => {
    const editorial = resolvePlaceEditorial(0);
    assert.ok(editorial);
    assert.equal(editorial.title, 'Table Mountain');
    assert.equal(editorial.category, 'Cape Town · Western Cape');
    assert.match(editorial.narrative, /Khoi/);
    assert.ok(editorial.tags.includes('Natural'));
    assert.equal(editorial.positionsAreIllustrative, true);
    assert.ok(editorial.sources.some((s) => s.url.includes('Table_Mountain')));
    assert.ok(editorial.sources.some((s) => s.label === 'OpenStreetMap'));
  });

  it('caps highlights at three and gives each a bounded per-site focus point', () => {
    for (let index = 0; index < LANDMARKS.length; index++) {
      const editorial = resolvePlaceEditorial(index);
      const expected = getSliceHighlightFocus(index);
      assert.ok(editorial, `missing editorial for ${index}`);
      assert.ok(editorial.highlights.length > 0);
      assert.ok(editorial.highlights.length <= HIGHLIGHT_FOCUS.length);
      editorial.highlights.forEach((highlight, i) => {
        assert.deepEqual(highlight.focus, expected[i]);
        const [x, y, z] = highlight.focus;
        assert.ok(Math.abs(x) <= 1.5, `x out of bounds for ${editorial.title}: ${x}`);
        assert.ok(Math.abs(z) <= 1.5, `z out of bounds for ${editorial.title}: ${z}`);
        assert.ok(y >= 0.2 && y <= 2.4, `y out of bounds for ${editorial.title}: ${y}`);
        assert.ok(highlight.text.length > 0);
        assert.ok(highlight.label.length > 0);
      });
    }
  });

  it('provides bespoke focus coordinates for every Places slice', () => {
    assert.equal(PLACE_SLICE_SPECS.length, 24);
    for (const spec of PLACE_SLICE_SPECS) {
      const bespoke = SLICE_HIGHLIGHT_MAP[spec.landmarkName];
      assert.ok(bespoke, `missing SLICE_HIGHLIGHT_MAP entry for ${spec.landmarkName}`);
      assert.equal(bespoke.length, 3);
      assert.deepEqual(getSliceHighlightFocus(spec.landmarkIndex), bespoke);
    }
    assert.deepEqual(getSliceHighlightFocus(-1), HIGHLIGHT_FOCUS);
  });

  it('returns null for an out-of-range landmark', () => {
    assert.equal(resolvePlaceEditorial(-1), null);
    assert.equal(resolvePlaceEditorial(9999), null);
  });

  it('gives coordinate explorers the same grammar with real OSM stats', () => {
    const editorial = resolveExplorerEditorial({
      label: 'Stellenbosch',
      detail: 'A 400 m radius around the dropped pin.',
      stats: { buildings: 128, roads: 12, water: 0, green: 4, elevation: 136 },
      coords: { lat: -33.93, lon: 18.42 },
    });
    assert.equal(editorial.title, 'Stellenbosch');
    assert.equal(editorial.highlights.length, 3);
    editorial.highlights.forEach((h, i) => {
      assert.deepEqual(h.focus, HIGHLIGHT_FOCUS[i]);
    });
    assert.match(editorial.highlights[0].text, /128 buildings/);
    assert.match(editorial.highlights[2].text, /136 m/);
    assert.ok(editorial.sources[0].url.includes('-33.93/18.42'));
  });
});
