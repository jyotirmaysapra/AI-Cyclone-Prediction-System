// Report section 31 checks plus Appendix C. Run: `npm test` (no install needed).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../dist/lib/engine.mjs';
import { createApp } from '../dist/server.mjs';

delete process.env.GEMINI_API_KEY;
let server, base;
before(async () => {
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const get = (p) => fetch(base + p);
const post = (p, body, type = 'application/json') =>
  fetch(base + p, { method: 'POST', headers: { 'Content-Type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const sample = (stage, seed = 10000 + 100 * stage) => {
  const rng = e.createRng(seed);
  const wind = Math.round(e.windSpeedForStage(stage, rng));
  const m = e.generateSatelliteChannels(stage, wind, rng);
  return { wind, m, c: e.classifySatelliteSystem(m) };
};

test('same seed and stage give identical matrices and classification', () => {
  assert.deepEqual(sample(3, 7), sample(3, 7));
  assert.notDeepEqual(sample(3, 7).m.ir, sample(3, 8).m.ir);
});

test('four 64 x 64 finite channels, probabilities sum to about 1', () => {
  for (let s = 0; s < 6; s++) {
    const { m, c } = sample(s);
    assert.equal(Object.keys(m).length, 4);
    for (const a of Object.values(m)) {
      assert.equal(a.length, 64);
      assert.ok(a.every((row) => row.length === 64 && row.every(Number.isFinite)));
    }
    assert.ok(Math.abs(c.probabilities.reduce((x, y) => x + y) - 1) < 0.005);
  }
});

test('matches report section 16: nominal winds and predicted stages', () => {
  const rows = [0, 1, 2, 3, 4, 5].map((s) => sample(s));
  assert.deepEqual(rows.map((r) => r.wind), [12, 20, 30, 41, 59, 83]);
  assert.deepEqual(rows.map((r) => r.c.stage), [1, 1, 3, 4, 5, 5]);
});

test('matches report Appendix C forecast record', () => {
  const f = e.forecastTrajectory(15, 88, 41, 3, 330, 16);
  assert.deepEqual(f.map((p) => [p.hours, p.lat, p.lon, p.wind_kt, p.pressure_hpa, p.uncertainty_km]), [
    [24, 18.073, 86.355, 49, 999, 100],
    [48, 21.288, 85.011, 58, 994, 145],
    [72, 24.623, 83.975, 66, 988, 190],
  ]);
});

test('API: health, events, detail, forecast', async () => {
  assert.equal((await (await get('/api/health')).json()).status, 'ok');
  const list = await (await get('/api/events')).json();
  assert.ok(list.length && list.every((x) => !x.matrices));
  const one = await (await get(`/api/events/${list[0].id}`)).json();
  assert.equal(one.matrices.ir.length, 64);
  const f = await (await get(`/api/events/${list[0].id}/forecast`)).json();
  assert.deepEqual(f.forecast.map((p) => p.hours), [24, 48, 72]);
});

test('API: errors are explicit', async () => {
  assert.equal((await get('/api/events/nope')).status, 404);
  assert.equal((await get('/api/nope')).status, 404);
  assert.equal((await post('/api/classify', { stage: 9 })).status, 400);
  assert.equal((await post('/api/classify', {})).status, 400);
  assert.equal((await post('/api/classify', '{bad')).status, 400);
  assert.equal((await post('/api/classify', 'null')).status, 400);
  assert.equal((await post('/api/classify', '{"stage":1}', 'text/plain')).status, 415);
  assert.equal((await get('/..%2f..%2fpackage.json')).status, 404);
});

test('API: classify', async () => {
  const r = await (await post('/api/classify', { stage: 5, seed: 1 })).json();
  assert.equal(r.true_stage, 5);
  assert.equal(r.event.matrices.wind.length, 64);
  assert.equal(r.event.forecast.length, 3);
});

test('API: without an AI key the advisory is a labelled fallback', async () => {
  const list = await (await get('/api/events')).json();
  const a = await (await post('/api/gemini/advisory', { id: list[0].id })).json();
  assert.equal(a.source, 'fallback');
  assert.match(a.headline, /\[SIMULATION\]/);
  assert.match(a.disclaimer, /Not an official warning/);
  assert.equal((await post('/api/gemini/advisory', { id: 'nope' })).status, 404);
});

test('dashboard files and source bundle are served', async () => {
  for (const p of ['/', '/app.js', '/styles.css']) assert.equal((await get(p)).status, 200, p);
  const zip = Buffer.from(await (await get('/api/download-bundle')).arrayBuffer());
  assert.equal(zip.subarray(0, 2).toString(), 'PK');
});
