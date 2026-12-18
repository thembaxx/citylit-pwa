import assert from 'node:assert/strict';
import test from 'node:test';
import { computeLunarPhase } from './lunarPhase.ts';

test('computeLunarPhase identifies New Moon and Full Moon accurately with bounded outputs', () => {
  // Known New Moon: 2026-02-17
  const newMoon = computeLunarPhase(2026, 2, 17);
  assert.equal(newMoon.phaseName, 'New Moon');
  assert.ok(newMoon.illumination < 0.05);
  assert.equal(newMoon.tidalKind, 'Spring Tide');
  assert.ok(newMoon.tidalRangeMultiplier > 1.15);

  // Known Full Moon: 2026-03-03 (total lunar eclipse in skyEvents)
  const fullMoon = computeLunarPhase(2026, 3, 3);
  assert.equal(fullMoon.phaseName, 'Full Moon');
  assert.ok(fullMoon.illumination > 0.95);
  assert.ok(fullMoon.radiance > 0.94);
  assert.equal(fullMoon.tidalKind, 'Spring Tide');
  assert.ok(fullMoon.tidalRangeMultiplier > 1.15);
});

test('computeLunarPhase identifies Quarter Neap Tides and waxing/waning progression', () => {
  // First quarter ~ 7.4 days after 2026-02-17 -> 2026-02-24
  const firstQuarter = computeLunarPhase(2026, 2, 24);
  assert.equal(firstQuarter.waxing, true);
  assert.equal(firstQuarter.phaseName, 'First Quarter');
  assert.equal(firstQuarter.tidalKind, 'Neap Tide');
  assert.ok(firstQuarter.tidalRangeMultiplier < 0.9);
  assert.ok(firstQuarter.radiance > 0.35 && firstQuarter.radiance < 0.78);

  // Waning phase after full moon -> 2026-03-11
  const waning = computeLunarPhase(2026, 3, 11);
  assert.equal(waning.waxing, false);
  assert.ok(waning.illumination >= 0.3 && waning.illumination <= 0.7);
});
