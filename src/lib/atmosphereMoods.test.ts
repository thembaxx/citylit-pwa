import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATMOSPHERE_MOODS,
  ERA_MORPH_STAGES,
  getDefaultEraMorphForLandmark,
  getEraMorphStage,
} from './atmosphereMoods.ts';

test('ATMOSPHERE_MOODS exposes 4 distinct presets including Karoo Starlight', () => {
  assert.equal(ATMOSPHERE_MOODS.length, 4);
  const starlight = ATMOSPHERE_MOODS.find((m) => m.id === 'karoo-starlight');
  assert.ok(starlight);
  assert.equal(starlight.stargazing, true);
  assert.ok(starlight.hour >= 21 || starlight.hour <= 4);
});

test('ERA_MORPH_STAGES scales modern vehicles from zero in Deep Time to full in Contemporary', () => {
  assert.equal(ERA_MORPH_STAGES.length, 4);
  assert.equal(getEraMorphStage('deep-time').vehicleScale, 0);
  assert.equal(getEraMorphStage('contemporary').vehicleScale, 1);
  assert.equal(getDefaultEraMorphForLandmark('Castle of Good Hope'), 'colonial');
  assert.equal(getDefaultEraMorphForLandmark('Table Mountain'), 'deep-time');
});
