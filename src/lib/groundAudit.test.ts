import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { auditGrounding, settleOffset } from './groundAudit.ts';
import { auditOpenShells } from './openShellAudit.ts';

describe('auditGrounding', () => {
  const flat = () => 0;

  it('passes props sitting on the surface', () => {
    const report = auditGrounding([{ label: 'car', x: 0, y: 0.02, z: 0 }], flat);
    assert.equal(report.ok, true);
    assert.equal(report.checked, 1);
  });

  it('flags a floating prop with its clearance', () => {
    const report = auditGrounding([{ label: 'car', x: 0, y: 0.4, z: 0 }], flat);
    assert.equal(report.ok, false);
    assert.equal(report.offenders[0].reason, 'floating');
    assert.ok(Math.abs(report.offenders[0].gap - 0.4) < 1e-9);
  });

  it('flags a buried prop', () => {
    const report = auditGrounding([{ label: 'rock', x: 0, y: -0.5, z: 0 }], flat);
    assert.equal(report.offenders[0].reason, 'buried');
  });

  it('flags props with no surface beneath them', () => {
    const report = auditGrounding([{ label: 'sign', x: 5, y: 1, z: 0 }], () => null);
    assert.equal(report.offenders[0].reason, 'unsupported');
  });

  // Props are judged as bodies, not as individual points. One outlier foot
  // over a kerb or one wheel beside a railing must not condemn the whole prop,
  // but contact points that cannot agree at all mean the ray is hitting
  // something that is not the ground.
  it('judges a prop by its median contact, not its worst point', () => {
    const kerb = (x: number) => (x > 0.5 ? 0.08 : 0);
    const report = auditGrounding(
      [
        { label: 'person', x: 0, y: 0, z: 0 },
        { label: 'person', x: 0, y: 0, z: 0.1 },
        { label: 'person', x: 0.6, y: 0, z: 0 },
      ],
      kerb
    );
    assert.equal(report.ok, true);
  });

  it('reports the average height of two contact points', () => {
    // A gentle crown: the two tyres straddle the camber by 4 cm.
    const crown = (x: number) => (x > 0 ? 0.04 : 0);
    const report = auditGrounding(
      [
        { label: 'car', x: 0, y: 0.2, z: 0 },
        { label: 'car', x: 1, y: 0.2, z: 0 },
      ],
      crown
    );
    assert.equal(report.offenders[0].reason, 'floating');
    // 0.2 - (0 + 0.04) / 2: the prop floats by the average of its two contacts.
    assert.ok(Math.abs(report.offenders[0].gap - 0.18) < 1e-9, String(report.offenders[0].gap));
  });

  it('flags contact points that cannot agree on a surface', () => {
    const rail = (x: number) => (x > 0.5 ? 1 : 0);
    const report = auditGrounding(
      [
        { label: 'car', x: 0, y: 0, z: 0 },
        { label: 'car', x: 1, y: 0, z: 0 },
      ],
      rail
    );
    assert.equal(report.ok, false);
    assert.equal(report.offenders[0].reason, 'unsupported');
  });

  it('tolerates a gap below the threshold', () => {
    const report = auditGrounding([{ label: 'car', x: 0, y: 0.03, z: 0 }], flat, {
      tolerance: 0.05,
    });
    assert.equal(report.ok, true);
  });

  it('catches a single floating vehicle when grouped per instance id and applies base spreadByLabel', () => {
    const kerb = (x: number) => (x > 0.5 ? 0.45 : 0);
    const report = auditGrounding(
      [
        { label: 'vehicle:sedan#1', x: 0, y: 0, z: 0 },
        { label: 'vehicle:sedan#2', x: 0, y: 0.5, z: 2 },
        { label: 'person#3', x: 0, y: 0, z: 0 },
        { label: 'person#3', x: 0.1, y: 0, z: 0 },
        { label: 'person#3', x: 1, y: 0, z: 0 },
      ],
      kerb,
      { spreadByLabel: { person: 0.55 } }
    );
    assert.equal(report.ok, false);
    assert.equal(report.offenders.length, 1);
    assert.equal(report.offenders[0].label, 'vehicle:sedan#2');
    assert.equal(report.offenders[0].reason, 'floating');
  });
});

describe('auditOpenShells', () => {
  it('accepts a closed tetrahedron', () => {
    const indices = [0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2];
    const report = auditOpenShells(indices, 4);
    assert.equal(report.boundaryEdges, 0);
    assert.equal(report.ok, true);
  });

  it('flags an open tube as boundary edges', () => {
    // Two triangles sharing one edge, open on three sides.
    const report = auditOpenShells([0, 1, 2, 1, 3, 2], 4);
    assert.ok(report.boundaryEdges > 0);
    assert.equal(report.ok, false);
  });

  it('flags an edge shared by more than two triangles', () => {
    const report = auditOpenShells([0, 1, 2, 0, 1, 3, 0, 1, 4], 5);
    assert.ok(report.nonManifoldEdges > 0);
    assert.equal(report.ok, false);
  });

  it('counts triangles independently of the index length', () => {
    const report = auditOpenShells([0, 1, 2], 3);
    assert.equal(report.triangles, 1);
    assert.equal(report.boundaryEdges, 3);
  });
});
describe('settleOffset', () => {
  it('centres on the median so one stray point cannot drag a prop', () => {
    // Three legs flat on a deck, one hanging over the edge and finding nothing:
    // the median keeps the prop on the deck instead of dropping it.
    assert.equal(settleOffset([0.4, 0.4, 0.42, -3]), 0.4);
    assert.equal(settleOffset([0.4, 0.4, 0.42]), 0.4);
    // Two points average, because there is no middle sample to prefer.
    assert.equal(settleOffset([0.2, 0.6]), 0.4);
    // Nothing measurable means no correction at all, never a guess.
    assert.equal(settleOffset([]), null);
    assert.equal(settleOffset([Number.NaN]), null);
  });
});
