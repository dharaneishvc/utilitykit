import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { heatIndexF, windChill } from '../../site/src/tools/science.js';

const tools = await loadTools({ cats: ['science'], strict: true });
const tool = (id) => tools.find((t) => t.id === id);
const rows = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return (r.out.rows ?? r.out).filter(Boolean);
};
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('dew point (Magnus) and humidity round trip', () => {
  const td = rows('dew-point', { t: '25', rh: '60' })[0].value;
  close(td, 16.7, 0.05);
  close(rows('relative-humidity', { t: '25', td: String(td) })[0].value, 60, 0.01);
});

test('NWS wind chill and heat index', () => {
  close(rows('wind-chill', { t: '-10', v: '30' })[0].value, -19.5, 0.05);
  close(heatIndexF(90, 70), 106, 0.5);
  close(heatIndexF(80, 40), 79.9, 0.5);
  close(windChill(-10, 30), -19.52, 0.01);
  // Outside the NWS range (> 10 °C) the air temperature is returned with a note.
  const warm = rows('wind-chill', { t: '20', v: '30' });
  assert.equal(warm[0].value, 20);
  assert.ok(warm.some((r) => r.label === 'Note'));
});

test('haversine distance and bearing', () => {
  const r = rows('haversine-distance', { lat1: '28.6139', lon1: '77.209', lat2: '19.076', lon2: '72.8777' });
  close(r[0].value, 1148, 2);
  // Due east along the equator: bearing 90°, a quarter circle = 10 007.5 km
  const q = rows('haversine-distance', { lat1: '0', lon1: '0', lat2: '0', lon2: '90' });
  close(q[0].value, (Math.PI / 2) * 6371.0088, 0.01);
  close(rows('bearing-calculator', { lat1: '0', lon1: '0', lat2: '0', lon2: '90' })[0].value, 90, 1e-9);
  assert.equal(run(tool('haversine-distance'), { lat1: '91' }).ok, false);
});

test('Beaufort, Richter, boiling point', () => {
  assert.equal(rows('beaufort-scale', { v: '40', unit: '1' })[0].value, 6);
  assert.equal(rows('beaufort-scale', { v: '0', unit: '1' })[0].value, 0);
  assert.equal(rows('beaufort-scale', { v: '33', unit: '3.6' })[0].value, 12);
  close(rows('richter-energy', { mode: 'm', m: '6' })[0].value, 10 ** 13.8, 1e3);
  close(rows('boiling-point-altitude', { alt: '0' })[0].value, 100, 0.05);
  close(rows('boiling-point-altitude', { alt: '8849' })[0].value, 71, 1.5);
});

test('DMS conversion and light travel time', () => {
  close(rows('dms-decimal', { q: '28° 36′ 50″ N', axis: 'lat' })[0].value, 28.613889, 1e-6);
  close(rows('dms-decimal', { q: '33 52 S', axis: 'lat' })[0].value, -33.866667, 1e-6);
  assert.equal(run(tool('dms-decimal'), { q: '95 0 0 N', axis: 'lat' }).ok, false);
  assert.equal(rows('light-travel-time', { d: '1', unit: 'au' })[0].value, '8 min 19 s');
});
