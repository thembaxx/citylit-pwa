import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  createDioramaArrivalState,
  stepDioramaArrival,
  triggerDioramaArrival,
} from './dioramaArrival.ts';
import { formatFieldTripMarkdown } from './itineraryExport.ts';
import { createPostRainWetness, stepPostRainWetness, wetnessEnvBoost } from './postRainWetness.ts';
import {
  IDLE_COOLING_DELAY_S,
  isThermalCoolingActive,
  resolveAdaptiveShadowStride,
} from './thermalPacing.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('postRainWetness charges rapidly during rain and dries slowly afterward', () => {
  const state = createPostRainWetness();
  assert.equal(state.wetness, 0);

  for (let i = 0; i < 20; i++) stepPostRainWetness(state, 1, 0.1);
  assert.ok(state.wetness > 0.9, `expected wetness > 0.9 during rain, got ${state.wetness}`);
  assert.ok(wetnessEnvBoost(state.wetness) > 0.12);

  // One second after rain stops, surfaces remain glossy rather than snapping dry.
  for (let i = 0; i < 10; i++) stepPostRainWetness(state, 0, 0.1);
  assert.ok(state.wetness > 0.8, `expected lingering wetness, got ${state.wetness}`);

  // After extended dry period, wetness decays toward zero.
  for (let i = 0; i < 400; i++) stepPostRainWetness(state, 0, 0.25);
  assert.ok(state.wetness < 0.05, `expected dry surface, got ${state.wetness}`);
});

test('dioramaArrival settles smoothly to rest and snaps cleanly under reduced motion', () => {
  const state = createDioramaArrivalState();
  triggerDioramaArrival(state, false);
  assert.ok(state.offsetY < -0.15);

  let maxAbs = 0;
  for (let i = 0; i < 90; i++) {
    stepDioramaArrival(state, 1 / 60, false);
    maxAbs = Math.max(maxAbs, Math.abs(state.offsetY));
  }
  assert.ok(maxAbs > 0.1);
  assert.ok(Math.abs(state.offsetY) < 0.01, `expected arrival settled, got ${state.offsetY}`);

  triggerDioramaArrival(state, true);
  assert.equal(state.offsetY, 0);
  assert.equal(state.velocityY, 0);
});

test('resolveAdaptiveShadowStride cools gently when idle and wakes on orbit or transition', () => {
  assert.equal(
    resolveAdaptiveShadowStride({
      isMobileGpu: true,
      isUserOrbiting: false,
      idleSeconds: 0,
      hasActiveTransition: true,
    }),
    1
  );
  assert.equal(
    resolveAdaptiveShadowStride({
      isMobileGpu: true,
      isUserOrbiting: true,
      idleSeconds: 10,
      hasActiveTransition: false,
    }),
    12
  );
  const mobileActive = resolveAdaptiveShadowStride({
    isMobileGpu: true,
    isUserOrbiting: false,
    idleSeconds: 1,
    hasActiveTransition: false,
  });
  const mobileIdle = resolveAdaptiveShadowStride({
    isMobileGpu: true,
    isUserOrbiting: false,
    idleSeconds: IDLE_COOLING_DELAY_S + 1,
    hasActiveTransition: false,
  });
  assert.ok(mobileIdle > mobileActive);
  assert.equal(isThermalCoolingActive(IDLE_COOLING_DELAY_S + 1, false), true);
  assert.equal(isThermalCoolingActive(IDLE_COOLING_DELAY_S + 1, true), false);
});

test('formatFieldTripMarkdown produces readable offline itinerary with notes and legs', () => {
  const md = formatFieldTripMarkdown(
    'Eastern Cape Coast',
    [
      {
        order: 1,
        name: 'Hole in the Wall',
        location: 'Coffee Bay · Eastern Cape',
        coordinates: [-32.0372, 29.1066],
        biome: 'coastal',
        bestMonths: 'Mar – May',
        notes: [{ text: 'Arrive near low tide', category: 'photo' }],
      },
      {
        order: 2,
        name: 'Valley of Desolation',
        location: 'Graaff-Reinet · Eastern Cape',
        coordinates: [-32.2649, 24.4926],
        biome: 'mountain',
        bestMonths: 'Apr – Sep',
        distanceFromPrevKm: 435.4,
      },
    ],
    '2026-12-24T10:00:00.000Z'
  );
  assert.match(md, /# Eastern Cape Coast/);
  assert.match(md, /01\. Hole in the Wall/);
  assert.match(md, /-32\.0372, 29\.1066/);
  assert.match(md, /\[photo\] Arrive near low tide/);
  assert.match(md, /435 km/);
});

test('motion, 3D, exploration, and mobile landscape enhancements are wired end-to-end', () => {
  assert.match(read('src/components/ui/sheetParts.tsx'), /SHEET_OPEN_SPRING/);
  assert.match(read('src/components/ui/sheetParts.tsx'), /SHEET_CLOSE_SPRING/);
  assert.match(read('src/components/FieldCallouts.tsx'), /calloutMotion/);
  assert.match(read('src/components/AmbientSoundPanel.tsx'), /SOUND_CLOSE_SPRING/);
  assert.match(read('src/components/AmbientLoopToggles.tsx'), /staggerIndex/);
  assert.match(read('src/components/AudioVisualizerBar.tsx'), /bandVelocities/);
  assert.match(read('src/components/LandmarkCard.tsx'), /LandmarkCardSwipePeek/);
  assert.match(read('src/components/HourlyForecast.tsx'), /ForecastScrubSurface/);
  assert.match(read('src/components/weather/ForecastScrubSurface.tsx'), /Release to jump/);
  assert.match(read('src/three/windParticles.ts'), /uBiomeMode/);
  assert.match(read('src/three/CitylitEngine.ts'), /stepPostRainWetness/);
  assert.match(read('src/three/CitylitEngine.ts'), /stepDioramaArrival/);
  assert.match(read('src/three/CitylitEngine.ts'), /resolveAdaptiveShadowStride/);
  assert.match(read('src/components/PostcardModal.tsx'), /PostcardPhotoModeRow/);
  assert.match(read('src/components/PostcardPhotoModeRow.tsx'), /Golden Hour Shot/);
  assert.match(read('src/components/PostcardPreview.tsx'), /data-rule-of-thirds=""/);
  assert.match(read('src/audio/ambientAudio.ts'), /headingPan = Math\.sin\(this\.cameraYaw\)/);
  assert.match(read('src/components/ScaleRulerModal.tsx'), /LandmarkCompareCard/);
  assert.match(read('src/components/my-citylit/PlanTab.tsx'), /Field card/);
  assert.match(read('src/index.css'), /Dynamic Island–friendly landscape clearance/);
});
