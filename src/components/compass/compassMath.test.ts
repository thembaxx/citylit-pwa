import assert from 'node:assert/strict';
import test from 'node:test';
import { formatBearing, shortestWrappedAngle } from './compassMath.ts';

test('shortestWrappedAngle takes shortest arc across 0/360 and preserves multi-turn winding', () => {
  assert.equal(shortestWrappedAngle(355, 5), 365);
  assert.equal(shortestWrappedAngle(5, 355), -5);
  assert.equal(shortestWrappedAngle(715, 10), 730);
  assert.equal(shortestWrappedAngle(-355, 10), -350);
  assert.equal(shortestWrappedAngle(90, 90), 90);
});

test('formatBearing normalizes negative and >360 headings cleanly', () => {
  assert.deepEqual(formatBearing(0), { padded: '000', cardinal: 'N' });
  assert.deepEqual(formatBearing(-45), { padded: '315', cardinal: 'NW' });
  assert.deepEqual(formatBearing(450), { padded: '090', cardinal: 'E' });
});
