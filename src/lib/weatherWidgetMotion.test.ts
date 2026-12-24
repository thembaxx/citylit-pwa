import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  INSTANT_TRANSITION,
  WEATHER_COLLAPSE_SPRING,
  WEATHER_CONTENT_SPRING,
  WEATHER_EXPAND_SPRING,
  getWeatherPanelMotion,
} from './weatherWidgetMotion.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

function dampingRatio(spring: { stiffness: number; damping: number; mass: number }): number {
  return spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass));
}

test('weather expansion uses lively spring on entry and near-critically damped spring on exit', () => {
  const expandZeta = dampingRatio(WEATHER_EXPAND_SPRING);
  const collapseZeta = dampingRatio(WEATHER_COLLAPSE_SPRING);
  const contentZeta = dampingRatio(WEATHER_CONTENT_SPRING);

  // Subtle organic settle on open without sloppy bounce.
  assert.ok(expandZeta >= 0.7 && expandZeta < 0.88, `unexpected expand zeta ${expandZeta}`);
  assert.ok(contentZeta >= 0.72 && contentZeta < 0.9, `unexpected content zeta ${contentZeta}`);
  // Near-critical damping on collapse prevents height overshooting below 0.
  assert.ok(
    collapseZeta >= 0.92 && collapseZeta <= 1.05,
    `unexpected collapse zeta ${collapseZeta}`
  );
  // Collapse responds faster than expand so closing feels crisp.
  assert.ok(WEATHER_COLLAPSE_SPRING.stiffness > WEATHER_EXPAND_SPRING.stiffness);
});

test('getWeatherPanelMotion pairs shell/caret springs and staggers inner sections', () => {
  const open = getWeatherPanelMotion(true, false);
  const close = getWeatherPanelMotion(false, false);

  assert.deepEqual(open.panelTransition, WEATHER_EXPAND_SPRING);
  assert.deepEqual(open.caretTransition, WEATHER_EXPAND_SPRING);
  assert.deepEqual(close.panelTransition, WEATHER_COLLAPSE_SPRING);
  assert.deepEqual(close.caretTransition, WEATHER_COLLAPSE_SPRING);

  assert.equal(open.detailsInitial.height, 0);
  assert.equal(open.detailsAnimate.height, 'auto');
  assert.equal(open.detailsExit.height, 0);
  assert.deepEqual(open.detailsAnimate.transition.height, WEATHER_EXPAND_SPRING);
  assert.deepEqual(open.detailsExit.transition.height, WEATHER_COLLAPSE_SPRING);

  assert.equal(typeof open.forecastAnimate.transition.delay, 'number');
  assert.equal(typeof open.controlsAnimate.transition.delay, 'number');
  assert.ok((open.forecastAnimate.transition.delay ?? 0) > 0);
  assert.ok(
    (open.controlsAnimate.transition.delay ?? 0) > (open.forecastAnimate.transition.delay ?? 0)
  );
  assert.equal(open.forecastExit.opacity, 0);
  assert.equal(open.controlsExit.opacity, 0);
  assert.equal(open.globeLayout, 'position');
});

test('getWeatherPanelMotion collapses all transitions to instant under reduced motion', () => {
  const reduced = getWeatherPanelMotion(true, true);

  assert.deepEqual(reduced.panelTransition, INSTANT_TRANSITION);
  assert.deepEqual(reduced.caretTransition, INSTANT_TRANSITION);
  assert.deepEqual(reduced.detailsAnimate.transition, INSTANT_TRANSITION);
  assert.deepEqual(reduced.detailsExit.transition, INSTANT_TRANSITION);
  assert.equal(reduced.forecastInitial, false);
  assert.equal(reduced.controlsInitial, false);
  assert.equal(reduced.globeLayout, false);
  assert.equal('height' in reduced.detailsInitial, false);
});

test('WeatherWidget and WeatherTrigger wire coordinated entry/exit motion cleanly', () => {
  const widget = read('src/components/WeatherWidget.tsx');
  const trigger = read('src/components/weather/WeatherTrigger.tsx');

  assert.match(widget, /getWeatherPanelMotion\(expanded,\s*reducedMotion\)/);
  assert.match(widget, /style=\{\{\s*originY:\s*0\s*\}\}/);
  assert.match(widget, /caretTransition=\{motionProps\.caretTransition\}/);
  assert.match(widget, /data-weather-expansion-panel=""/);
  assert.match(widget, /exit=\{motionProps\.forecastExit\}/);
  assert.match(widget, /exit=\{motionProps\.controlsExit\}/);
  assert.match(widget, /will-change-\[height,transform,opacity\]/);

  assert.match(trigger, /caretTransition\?:\s*Transition/);
  assert.match(trigger, /transition=\{caretTransition \?\? tm\.caretTrans\}/);
});
