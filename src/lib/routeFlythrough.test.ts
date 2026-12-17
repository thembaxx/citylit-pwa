import assert from 'node:assert/strict';
import test from 'node:test';
import { HERITAGE_ROUTES } from '../data/routes.ts';
import { computeRouteElevationProfile, sampleRouteFlythrough } from './routeFlythrough.ts';

test('computeRouteElevationProfile computes ascending cumulative distances and South African altitudes', () => {
  const route = HERITAGE_ROUTES[2]; // Drakensberg, Canyons & Bush
  const profile = computeRouteElevationProfile(route.stopIndices);
  assert.equal(profile.stops.length, route.stopIndices.length);
  assert.ok(profile.totalKm > 500);
  assert.ok(profile.maxElevationM >= 2000);
  for (let i = 1; i < profile.stops.length; i++) {
    assert.ok(profile.stops[i].cumulativeKm >= profile.stops[i - 1].cumulativeKm);
  }
});

test('sampleRouteFlythrough interpolates smoothly from start stop (0) to end stop (1)', () => {
  const stops = HERITAGE_ROUTES[0].stopIndices;
  const start = sampleRouteFlythrough(stops, 0);
  const mid = sampleRouteFlythrough(stops, 0.5);
  const end = sampleRouteFlythrough(stops, 1);

  assert.equal(start.distanceKm, 0);
  assert.equal(start.activeStopIndex, stops[0]);
  assert.equal(end.activeStopIndex, stops[stops.length - 1]);
  assert.equal(end.distanceKm, end.totalKm);
  assert.ok(mid.distanceKm > 0 && mid.distanceKm < end.totalKm);
});
