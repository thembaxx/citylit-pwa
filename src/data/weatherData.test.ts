import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchLiveWeather, liveWeatherVisual, scalePrecipitationIntensity } from './weatherData.ts';

test('live weather reports upstream HTTP failures', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('unavailable', { status: 503 });
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  await assert.rejects(fetchLiveWeather(0), /Weather fetch failed/);
});

test('live weather reports malformed JSON and incomplete observations', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => new Response('{not json', { status: 200 });
  await assert.rejects(fetchLiveWeather(0));

  globalThis.fetch = async () => new Response(JSON.stringify({ hourly: {} }), { status: 200 });
  await assert.rejects(fetchLiveWeather(0), /missing a valid current observation/);
});

test('live weather omits malformed hourly forecast rows instead of inventing defaults', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        current: {
          time: '2026-01-01T10:00',
          temperature_2m: 20,
          relative_humidity_2m: 50,
          apparent_temperature: 20,
          is_day: 1,
          precipitation: 0,
          weather_code: 0,
          cloud_cover: 0,
          wind_speed_10m: 2,
          wind_direction_10m: 180,
          wind_gusts_10m: 3,
        },
        hourly: {
          time: ['2026-01-01T10:00', 'bad-time'],
          temperature_2m: [20],
          weather_code: [0, 0],
          is_day: [1, 1],
        },
      }),
      { status: 200 }
    );
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await fetchLiveWeather(0);
  assert.deepEqual(
    result.forecast.map(({ label }) => label),
    ['Now']
  );
});

test('live weather timeout errors propagate so callers can keep their fallback state', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new DOMException('The operation timed out', 'TimeoutError');
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  await assert.rejects(fetchLiveWeather(0), { name: 'TimeoutError' });
});

test('scalePrecipitationIntensity keeps drizzle visible and differentiates showers from downpours', () => {
  assert.equal(scalePrecipitationIntensity(0), 0);
  assert.equal(scalePrecipitationIntensity(-2), 0);
  assert.equal(scalePrecipitationIntensity(Number.NaN), 0);

  const drizzle = scalePrecipitationIntensity(0.2);
  const light = scalePrecipitationIntensity(1.0);
  const moderate = scalePrecipitationIntensity(3.0);
  const heavy = scalePrecipitationIntensity(6.0);
  const downpour = scalePrecipitationIntensity(12.0);
  const extreme = scalePrecipitationIntensity(25.0);

  assert.ok(drizzle > 0.08 && drizzle < light, 'drizzle should remain subtly visible');
  assert.ok(light < moderate && moderate < heavy && heavy < downpour);
  assert.equal(downpour, 1);
  assert.equal(extreme, 1);

  const sample = liveWeatherVisual({
    temp: 16,
    feelsLike: 15,
    humidity: 88,
    precipitation: 3.0,
    cloudCover: 90,
    windSpeed: 12,
    windDirection: 220,
    windGusts: 18,
    code: 61,
    isDay: true,
    observedAt: '2026-01-01T10:00',
  });
  assert.equal(sample.rain, moderate);
});
