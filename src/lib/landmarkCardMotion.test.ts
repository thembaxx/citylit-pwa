import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  CARD_SWITCH_OFFSETS,
  CARD_SWITCH_REST_POSE,
  CARD_SWITCH_SPRING,
  computeSwitchDirection,
  getCardSwitchEnterPose,
  getCompactContentMotion,
} from './landmarkCardMotion.ts';
import { SPRING } from './motion.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('computeSwitchDirection resolves shortest path including wrap-around', () => {
  assert.equal(computeSwitchDirection(0, 1, 10), 1);
  assert.equal(computeSwitchDirection(3, 2, 10), -1);
  assert.equal(computeSwitchDirection(9, 0, 10), 1);
  assert.equal(computeSwitchDirection(0, 9, 10), -1);
  assert.equal(computeSwitchDirection(4, 4, 10), 1);
  assert.equal(computeSwitchDirection(0, 0, 1), 1);
});

test('CARD_SWITCH_SPRING is a lively underdamped spring synced with SPRING.card', () => {
  assert.deepEqual(CARD_SWITCH_SPRING, SPRING.card);
  assert.equal(CARD_SWITCH_SPRING.type, 'spring');
  assert.ok(CARD_SWITCH_SPRING.stiffness > 0);
  assert.ok(CARD_SWITCH_SPRING.damping > 0);
  assert.ok(CARD_SWITCH_SPRING.mass > 0);

  const zeta =
    CARD_SWITCH_SPRING.damping /
    (2 * Math.sqrt(CARD_SWITCH_SPRING.stiffness * CARD_SWITCH_SPRING.mass));
  // Subtle tactile overshoot without bouncy wobble.
  assert.ok(zeta >= 0.7 && zeta < 0.9, `expected damping ratio in [0.7, 0.9), got ${zeta}`);
});

test('getCardSwitchEnterPose applies directional offsets and collapses under reduced motion', () => {
  const nextPose = getCardSwitchEnterPose(1, false);
  const prevPose = getCardSwitchEnterPose(-1, false);

  assert.equal(nextPose.x, CARD_SWITCH_OFFSETS.x);
  assert.equal(prevPose.x, -CARD_SWITCH_OFFSETS.x);
  assert.equal(nextPose.y, CARD_SWITCH_OFFSETS.y);
  assert.equal(prevPose.y, CARD_SWITCH_OFFSETS.y);
  assert.ok(nextPose.scale < 1 && nextPose.scale > 0.9);
  assert.ok(nextPose.opacity < 1 && nextPose.opacity > 0.5);

  assert.deepEqual(getCardSwitchEnterPose(1, true), CARD_SWITCH_REST_POSE);
  assert.deepEqual(getCardSwitchEnterPose(-1, true), CARD_SWITCH_REST_POSE);
});

test('getCompactContentMotion uses directional spring slide and disables motion when reduced', () => {
  const next = getCompactContentMotion(1, false);
  const prev = getCompactContentMotion(-1, false);
  const reduced = getCompactContentMotion(1, true);

  assert.notEqual(next.initial, false);
  assert.notEqual(prev.initial, false);
  if (next.initial !== false && prev.initial !== false) {
    assert.ok(next.initial.x > 0);
    assert.equal(prev.initial.x, -next.initial.x);
    assert.ok(next.initial.y > 0);
  }
  assert.deepEqual(next.animate, { opacity: 1, x: 0, y: 0 });
  assert.equal(reduced.initial, false);
  assert.deepEqual(reduced.transition, { duration: 0 });
});

test('full and compact landmark cards wire GPU-only spring switch stage', () => {
  const card = read('src/components/LandmarkCard.tsx');
  const compact = read('src/components/LandmarkCardCompact.tsx');
  const model = read('src/lib/landmarkCardModel.ts');
  const hook = read('src/components/useLandmarkSwitchSpring.ts');

  for (const src of [card, compact]) {
    assert.match(src, /useLandmarkSwitchSpring\(/);
    assert.match(src, /data-landmark-switch-stage=\{index\}/);
    assert.match(src, /transformOrigin:\s*'50% 100%'/);
    assert.match(src, /className="[^"]*will-change-transform[^"]*"/);
  }

  assert.match(card, /computeSwitchDirection\(/);
  assert.match(card, /direction=\{direction\}/);
  assert.match(compact, /key=\{index\}/);
  assert.match(compact, /getCompactContentMotion\(/);

  assert.match(hook, /useLayoutEffect/);
  assert.match(hook, /CARD_SWITCH_SPRING/);
  assert.match(hook, /if \(!active \|\| reducedMotion\)/);
  assert.match(hook, /animX\.stop\(\)/);

  // Content transitions stay GPU-composited (no expensive blur filters on mobile).
  assert.match(model, /SPRING\.card/);
  assert.doesNotMatch(model, /filter:\s*'blur\(/);
});
