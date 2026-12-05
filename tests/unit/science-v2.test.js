import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { convert } from '../../site/src/core/units.js';
import { CPCB, EPA, subIndex } from '../../site/src/lib/science-aqi.js';
import { degreeLengths, waveDispersion, clockText, minutesText, zToBeta, betaToZ } from '../../site/src/lib/science-geo.js';

const tools = await loadTools({ cats: ['science'], strict: true });
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const rows = (id, v) => { const o = out(id, v); return (o.rows ?? o).filter(Boolean); };
const val = (id, v, label) => {
  const rs = rows(id, v);
  const r = label ? rs.find((x) => x.label === label) : rs[0];
  assert.ok(r, `${id}: no row "${label}"`);
  return r.value;
};
const bad = (id, v) => assert.equal(run(tool(id), v).ok, false, `${id} should fail for ${JSON.stringify(v)}`);
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('lib: clock and duration text', () => {
  assert.equal(clockText(12 * 60 + 308.8), '17:08:48');
  assert.equal(clockText(-60), '23:00:00 (previous day)');
  assert.equal(clockText(25 * 60), '01:00:00 (next day)');
  assert.equal(minutesText(-308.8), '5 h 8 min 48 s');
  assert.equal(minutesText(0), '0 min');
});

test('local time from longitude (4 min per degree)', () => {
  assert.equal(val('local-time-from-longitude', { t: '12:00', lon1: '0', lon2: '77.2' }), '17:08:48');
  assert.equal(val('local-time-from-longitude', { t: '12:00', lon1: '0', lon2: '-75' }), '07:00:00');
  assert.equal(val('local-time-from-longitude', { t: '23:00', lon1: '0', lon2: '30' }), '01:00:00 (next day)');
  assert.match(val('local-time-from-longitude', { t: '10:00', lon1: '82.5', lon2: '82.5' }, 'Time difference'), /Same/);
  assert.equal(val('local-time-from-longitude', { t: '12:00', lon2: '77.2', preset: 'ist' }), '11:38:48');
  assert.ok(out('local-time-from-longitude', {}).table.rows.length === 4);
});

test('degree length on WGS-84', () => {
  close(degreeLengths(0).lat, 110.574, 0.001);
  close(degreeLengths(0).lon, 111.320, 0.001);
  close(degreeLengths(45).lat, 111.132, 0.001);
  close(degreeLengths(45).lon, 78.847, 0.001);
  close(degreeLengths(90).lon, 0, 1e-9);
  close(val('degree-length-at-latitude', { lat: '0' }), 111.32, 0.001);
  assert.equal(out('degree-length-at-latitude', {}).table.rows.length, 10);
});

test('population density, sex ratio, literacy (Census 2011)', () => {
  close(val('population-density', {}), 368.32, 0.01);
  close(val('population-density', { p: '1000', a: '100', u: 'ha' }), 1000, 1e-9);
  close(val('population-density', { p: '2589.988110336', a: '1', u: 'mi2' }), 1000, 1e-6);
  close(val('sex-ratio', {}), 942.74, 0.01);
  close(val('sex-ratio', { m: '1000', f: '1000' }, 'Males per 100 females'), 100, 1e-9);
});

test('birth/death rates, doubling time, dependency and urbanisation', () => {
  const v = { pop: '1000000', b: '20000', d: '7000' };
  close(val('birth-death-growth-rate', v), 1.3, 1e-9);
  close(val('birth-death-growth-rate', v, 'Crude birth rate'), 20, 1e-9);
  close(val('birth-death-growth-rate', v, 'Crude death rate'), 7, 1e-9);
  assert.equal(val('birth-death-growth-rate', v, 'Doubling time'), '53.7 years');
  close(val('birth-death-growth-rate', v, 'Rule-of-70 estimate'), 53.85, 0.01);
  assert.match(val('birth-death-growth-rate', { pop: '1000', b: '5', d: '9' }, 'Doubling time'), /Not growing/);
  bad('birth-death-growth-rate', { pop: '100', b: '0', d: '50', mig: '-60' });

  const d = { y: '372', w: '763', o: '66' };
  close(val('dependency-ratio', d), 57.40, 0.01);
  close(val('dependency-ratio', d, 'Child dependency ratio'), 48.75, 0.01);
  close(val('dependency-ratio', d, 'Old-age dependency ratio'), 8.65, 0.01);

});

test('temperature lapse rate', () => {
  close(val('temperature-lapse-rate', {}), 17.44, 1e-9);
  close(val('temperature-lapse-rate', {}, 'Freezing level (0 °C)'), 4923.08, 0.01);
  close(val('temperature-lapse-rate', { t0: '20', h0: '1000', h: '0', lr: '9.8' }), 29.8, 1e-9);
  close(val('temperature-lapse-rate', { lr: 'c', cr: '5', t0: '10', h: '1000' }), 5, 1e-9);
});

test('earthquake epicentre and moment magnitude', () => {
  close(val('earthquake-epicentre-distance', {}), 84, 1e-9);
  close(val('earthquake-epicentre-distance', {}, 'P-wave travel time'), 14, 1e-9);
  bad('earthquake-epicentre-distance', { vp: '3', vs: '3.5' });
  close(val('moment-magnitude', { mode: 'm0', m0: '4e22' }), 9.0014, 1e-4);
  close(val('moment-magnitude', { mode: 'mw', mw: '7' }), 3.981e19, 1e16);
  close(val('moment-magnitude', { mode: 'fault' }), 7.119, 1e-3);
  close(val('moment-magnitude', { mode: 'm0', m0: '1e16' }), 4.6, 1e-12);
});

test('ocean waves: deep, shallow and intermediate', () => {
  const deep = waveDispersion(10, 1000);
  close(deep.c, (9.80665 * 10) / (2 * Math.PI), 1e-6);
  close(deep.L, (9.80665 * 100) / (2 * Math.PI), 1e-4);
  close(deep.cg, deep.c / 2, 1e-6);
  close(waveDispersion(1200, 4000).c, Math.sqrt(9.80665 * 4000), 0.5);
  close(waveDispersion(10, 10).L, 92.3, 0.3);
  assert.match(val('ocean-wave-speed', { T: '10', h: '1000' }, 'Regime'), /Deep/);
  assert.match(val('ocean-wave-speed', { T: '1200', h: '4000' }, 'Regime'), /Shallow/);
  assert.match(val('ocean-wave-speed', { T: '10', h: '10' }, 'Regime'), /Intermediate/);
});

test('water hardness converter', () => {
  const t = tool('water-hardness-converter');
  close(convert(t, 1, 'gpg', 'ppm'), 17.1181, 1e-4);
  close(convert(t, 1, 'dh', 'ppm'), 17.848, 1e-3);
  close(convert(t, 100, 'ppm', 'fh'), 10, 1e-9);
  close(convert(t, 1, 'mmol', 'dh'), 5.608, 1e-3);
  close(convert(t, 1, 'clark', 'ppm'), 14.254, 1e-3);
  close(convert(t, 2, 'meq', 'mmol'), 1, 1e-12);
});

test('AQI sub-index interpolation (CPCB & EPA tables)', () => {
  const pm25 = CPCB.pm25[3];
  assert.equal(subIndex(pm25, 30).index, 50);
  assert.equal(subIndex(pm25, 31).index, 51);
  assert.equal(subIndex(pm25, 85).index, 183);
  assert.equal(subIndex(pm25, 250).index, 400);
  assert.equal(subIndex(pm25, 251).index, 401);
  assert.deepEqual(subIndex(pm25, 400), { index: 500, beyond: true });
  assert.equal(subIndex(CPCB.pm10[3], 160).index, 140);
  assert.equal(subIndex(CPCB.co[3], 1.2).index, 56);
  const e = EPA.pm25;
  assert.equal(subIndex(e[3], 12.0, e[4]).index, 56);
  assert.equal(subIndex(e[3], 9.05, e[4]).index, 50);
  assert.equal(subIndex(e[3], 35.4, e[4]).index, 100);
  assert.equal(subIndex(e[3], 55.5, e[4]).index, 151);
  assert.equal(subIndex(EPA.o3[3], 0.06, 3).index, 67);
  assert.equal(subIndex(EPA.o31[3], 0.1, 3), null);
  assert.equal(subIndex(EPA.pm10[3], 155, 0).index, 101);
});

test('India AQI calculator', () => {
  const o = out('india-aqi-calculator', {});
  assert.equal(o.rows[0].value, 183);
  assert.equal(o.rows[1].value, 'Moderately polluted');
  assert.equal(o.rows[2].value, 'PM2.5');
  assert.equal(o.table.rows.length, 7);
  assert.match(o.note, /satisfied/);
  const only = { pm25: '', pm10: '50', no2: '', o3: '', co: '', so2: '', nh3: '' };
  const o2 = out('india-aqi-calculator', only);
  assert.equal(o2.rows[0].value, 50);
  assert.equal(o2.rows[1].value, 'Good');
  assert.match(o2.note, /Indicative/);
  assert.match(String(out('india-aqi-calculator', { ...only, pm10: '900' }).rows[0].value), /500\+/);
  bad('india-aqi-calculator', { ...only, pm10: '' });
});

test('US EPA AQI calculator', () => {
  const o = out('us-epa-aqi-calculator', {});
  assert.equal(o.rows[0].value, 99);
  assert.equal(o.rows[1].value, 'Moderate');
  assert.equal(o.rows[2].value, 'PM2.5');
  assert.equal(val('us-epa-aqi-calculator', { pm25: '55.5', o3: '' }, 'Category'), 'Unhealthy');
  assert.match(String(val('us-epa-aqi-calculator', { pm25: '400', o3: '' })), /500\+/);
  bad('us-epa-aqi-calculator', { pm25: '', o3: '0.25' });
  bad('us-epa-aqi-calculator', { pm25: '', o3: '', o31: '0.1' });
  assert.equal(val('us-epa-aqi-calculator', { pm25: '', o3: '0.25', o31: '0.2' }), 195);
});

test('parallax, Hubble law and redshift', () => {
  close(val('stellar-parallax-distance', {}), 1.30197, 1e-5);
  close(val('stellar-parallax-distance', {}, 'Distance'), 1.30197, 1e-5);
  close(rows('stellar-parallax-distance', {})[1].value, 4.2465, 1e-4);
  close(val('stellar-parallax-distance', { p: '1', u: 'as' }), 1, 1e-12);
  close(val('hubble-law', {}), 100, 1e-9);
  close(val('hubble-law', { mode: 'v', d: '10' }), 700, 1e-9);
  close(val('hubble-law', {}, 'Hubble time 1/H₀'), 13.968, 1e-3);
  close(zToBeta(1), 0.6, 1e-12);
  close(betaToZ(0.6), 1, 1e-12);
  close(val('redshift-velocity', { mode: 'z', z: '1' }), 179875.4748, 1e-3);
  close(val('redshift-velocity', { mode: 'v', v: '179875.4748' }), 1, 1e-8);
  close(val('redshift-velocity', { mode: 'z', z: '1' }, 'Observed wavelength'), 1312.56, 1e-9);
  assert.ok(val('redshift-velocity', { mode: 'v', v: '-30000' }) < 0);
});

test('Schwarzschild radius, synodic period, angular size', () => {
  close(val('schwarzschild-radius', {}), 2.9533, 1e-4);
  close(val('schwarzschild-radius', { m: '1', u: 'earth' }, 'Schwarzschild radius'), 8.87e-3, 1e-5);
  close(val('synodic-sidereal-period', {}), 779.94, 0.01);
  close(val('synodic-sidereal-period', { p: '27.321661', pos: 'inner' }), 29.5306, 1e-4);
  close(val('synodic-sidereal-period', { mode: 'sid', p: '29.530589', pos: 'inner' }), 27.3217, 1e-4);
  close(val('synodic-sidereal-period', { mode: 'sid', p: '779.94', pos: 'outer' }), 686.98, 0.01);
  bad('synodic-sidereal-period', { p: '400', pos: 'inner' });
  bad('synodic-sidereal-period', { p: '365.256363' });
  bad('synodic-sidereal-period', { mode: 'sid', p: '300', pos: 'outer' });
  close(val('angular-size-distance', {}), 0.51793, 1e-5);
  close(rows('angular-size-distance', {})[1].value, 31.076, 1e-3);
  close(val('angular-size-distance', { find: 's', d: '384400', a: '31.0758' }), 3474.8, 0.1);
  close(val('angular-size-distance', { find: 'd', s: '1', a: '1', u: 'deg' }), 57.29, 0.01);
  bad('angular-size-distance', { find: 'd', a: '200', u: 'deg' });
});

test('star luminosity, Roche limit, surface gravity', () => {
  close(val('star-luminosity', { find: 'L', R: '1.711', T: '9940' }), 25.75, 0.01);
  close(val('star-luminosity', { find: 'L', R: '1', T: '5772' }), 1, 1e-12);
  close(val('star-luminosity', { find: 'T', L: '1', R: '1' }), 5772, 1e-9);
  close(val('star-luminosity', { find: 'R', L: '1', T: '5772' }), 1, 1e-12);
  close(val('star-luminosity', { find: 'L', R: '1', T: '5772' }, 'Absolute bolometric magnitude'), 4.74, 1e-9);
  close(val('roche-limit', {}), 18365, 5);
  close(val('roche-limit', {}, 'Roche limit (rigid satellite)'), 9483, 5);
  close(val('planet-surface-gravity', {}), 9.820, 1e-3);
  close(val('planet-surface-gravity', {}, 'Escape velocity'), 11.186, 1e-3);
  close(val('planet-surface-gravity', { m: '6.4171e23', mu: 'kg', r: '3389.5', ru: 'km' }), 3.728, 1e-3);
  close(val('planet-surface-gravity', { m: '1', mu: 'jup', r: '1', ru: 'jup' }), 25.92, 0.01);
  const all = out('age-weight-on-planets', {});
  assert.equal(all.table.head[3], 'Weight force (N)');
  close(all.table.rows.find((row) => row[0] === 'Mars')[3], 222.6, 1e-9);
  close(val('age-weight-on-planets', { mode: 'one', body: 'mars', kg: '60' }, 'Weight force on Mars'), 222.6, 1e-9);
  close(val('age-weight-on-planets', { mode: 'one', body: 'mars', kg: '60' }, 'Scale reading on Mars'), 60 * 3.71 / 9.80665, 1e-9);
});
