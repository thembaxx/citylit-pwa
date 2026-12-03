import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { gaitLegOffsets, gaitPose, strideLengthFor } from './gait.ts';

describe('gaitPose', () => {
  it('keeps a planted foot moving backwards at a constant rate', () => {
    const duty = 0.62;
    const a = gaitPose('walk', 0.1, 1, { duty });
    const b = gaitPose('walk', 0.1 + 0.1 * duty, 1, { duty });
    assert.ok(Math.abs(a.strides[0] - b.strides[0] - 0.2) < 1e-9);
    assert.equal(a.lifts[0], 0);
    assert.equal(b.lifts[0], 0);
  });

  it('lifts a foot only during swing', () => {
    const duty = 0.62;
    // Front-left sits at a quarter of the cycle, so subtract its offset.
    const swingLocal = duty + (1 - duty) * 0.5;
    const midSwing = gaitPose('walk', swingLocal - 0.25, 1, { duty, lift: 1 });
    assert.ok(midSwing.lifts[0] > 0.9, 'mid-swing lift ' + midSwing.lifts[0]);
  });

  it('uses a four-beat walk order', () => {
    const offsets = gaitLegOffsets('walk');
    assert.equal(offsets.length, 4);
    assert.equal(new Set(offsets).size, 4);
  });

  it('puts diagonal legs in phase for a trot', () => {
    const pose = gaitPose('trot', 0.37);
    assert.ok(Math.abs(pose.phases[0] - pose.phases[3]) < 1e-9);
    assert.ok(Math.abs(pose.phases[1] - pose.phases[2]) < 1e-9);
  });

  it('fades heave and pitch as the animal slows to a stop', () => {
    const moving = gaitPose('walk', 0.31, 1);
    const still = gaitPose('walk', 0.31, 0);
    assert.equal(Math.abs(still.heave), 0);
    assert.equal(Math.abs(still.pitch), 0);
    assert.ok(Math.abs(moving.heave) > 0 || Math.abs(moving.pitch) > 0);
  });

  it('counters head pitch against body pitch', () => {
    const pose = gaitPose('walk', 0.2, 1, { pitch: 0.1 });
    assert.ok(pose.headCounter * pose.pitch <= 0);
  });
});

describe('strideLengthFor', () => {
  it('grows with speed and cycle length', () => {
    assert.ok(strideLengthFor(2, 1, 0.6) > strideLengthFor(1, 1, 0.6));
    assert.ok(strideLengthFor(1, 2, 0.6) > strideLengthFor(1, 1, 0.6));
  });

  it('never returns a negative stride', () => {
    assert.equal(strideLengthFor(-4, 1, 0.6), 0);
    assert.equal(strideLengthFor(1, 1, 0), 0);
  });
});
