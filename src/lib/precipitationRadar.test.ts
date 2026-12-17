import assert from 'node:assert/strict';
import test from 'node:test';
import { LANDMARKS } from '../data/landmarks.ts';
import {
  buildPrecipitationRadarFrame,
  classifyRadarBand,
  projectRadarCoord,
  RADAR_ENCLAVE_PATHS,
  RADAR_PROVINCE_PATHS,
  RADAR_VIEW_H,
  RADAR_VIEW_W,
} from './precipitationRadar.ts';

test('South Africa radar map precomputes all 9 provinces and enclave contours within viewBox bounds', () => {
  assert.equal(RADAR_PROVINCE_PATHS.length, 9);
  assert.ok(RADAR_ENCLAVE_PATHS.length >= 2);
  for (const p of RADAR_PROVINCE_PATHS) {
    assert.ok(p.d.startsWith('M') && p.d.endsWith('Z'), `${p.name} path should be closed`);
  }
  for (const lm of LANDMARKS) {
    const [x, y] = projectRadarCoord(lm.coords[0], lm.coords[1]);
    assert.ok(x >= 0 && x <= RADAR_VIEW_W, `${lm.k} x=${x} out of radar viewport`);
    assert.ok(y >= 0 && y <= RADAR_VIEW_H, `${lm.k} y=${y} out of radar viewport`);
  }
});

test('buildPrecipitationRadarFrame anchors live precipitation and formats storm vs dry sweeps', () => {
  assert.equal(classifyRadarBand(0).band, 'dry');
  assert.equal(classifyRadarBand(11).band, 'storm');

  const liveStorm = buildPrecipitationRadarFrame({
    month: 1,
    hour: 16,
    activeIndex: 0,
    liveSample: {
      code: 95,
      temp: 19,
      feelsLike: 18,
      humidity: 88,
      cloudCover: 95,
      precipitation: 10.4,
      windSpeed: 34,
      windGusts: 48,
      windDirection: 135,
      isDay: true,
      observedAt: '2026-01-15T16:00',
    },
  });
  assert.equal(liveStorm.activeCell.index, 0);
  assert.equal(liveStorm.activeCell.band, 'storm');
  assert.equal(liveStorm.activeCell.mmPerHour, 10.4);
  assert.match(liveStorm.headline, /Live echo · 10\.4 mm\/h/);
  assert.equal(liveStorm.windLabel, 'SE 34 km/h');
  assert.ok(liveStorm.wetStationCount >= 1);

  const winterCape = buildPrecipitationRadarFrame({
    month: 7,
    hour: 12,
    activeIndex: 0,
  });
  assert.ok(winterCape.activeCell.mmPerHour > 0, 'Western Cape July should show winter rain echo');

  const advected = buildPrecipitationRadarFrame({
    month: 1,
    hour: 14,
    activeIndex: 1,
    forecastOffsetHours: 4,
  });
  assert.equal(advected.forecastOffsetHours, 4);
  assert.match(advected.headline, /^\+4h/);
  assert.notEqual(advected.cells[1].lat, LANDMARKS[1].coords[0]);
});
