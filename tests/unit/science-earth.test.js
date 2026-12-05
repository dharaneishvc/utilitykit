import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTool } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import tools from '../../site/src/tools/science-earth.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { sunParams, noonAltitude } from '../../site/src/lib/datetime-astro.js';
import { dateToJdn } from '../../site/src/lib/datetime-cal.js';
import { molarMass } from '../../site/src/lib/chemistry-formula.js';
import { altAz, sunPosition, compassPoint, sunStatus } from '../../site/src/lib/science-sun.js';
import { exceedanceRisk, periodForRisk, reducedVariate, reducedMoments, gumbelFit, plottingPositions } from '../../site/src/lib/science-hydrology.js';
import { GASES, molarVolume, ppmToMgPerM3, mgPerM3ToPpm } from '../../site/src/lib/science-gas.js';

const RAD = Math.PI / 180;
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${a} ≉ ${b}`);
const within = (a, b, abs) => assert.ok(Math.abs(a - b) <= abs, `${a} is not within ${abs} of ${b}`);
const go = (id, raw = {}) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing tool ${id}`);
  const r = run(t, { ...defaults(t), ...raw });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const bad = (id, raw, re) => {
  const t = tools.find((x) => x.id === id);
  const r = run(t, { ...defaults(t), ...raw });
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, re);
};
const rowsOf = (out) => (Array.isArray(out) ? out : out.rows);
const val = (out, label) => {
  const r = rowsOf(out).find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)));
  assert.ok(r, `no row ${label} in ${rowsOf(out).map((x) => x.label).join(' | ')}`);
  return r.value;
};
const utcJd = (y, m, d, hh, mm) => dateToJdn(new Date(Date.UTC(y, m - 1, d))) - 0.5 + (hh * 60 + mm) / 1440;
const jdnOf = (y, m, d) => dateToJdn(new Date(Date.UTC(y, m - 1, d)));
// Clock minutes of solar noon at a longitude and UTC offset (the equation of time is found by iteration).
const noonMinutes = (jdn, lon, tz) => {
  let m = 720 - 4 * lon + 60 * tz;
  for (let i = 0; i < 4; i++) m = 720 - 4 * lon + 60 * tz - sunParams(jdn - 0.5 + (m - 60 * tz) / 1440).eot;
  return m;
};
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.round(minutes % 60)).padStart(2, '0')}`;

test('pack tools are valid and sit in the declared Earth, space and environment topics', () => {
  const topics = CATEGORIES.find((c) => c.id === 'science').topics;
  const groups = { 'sun-position': 'Observational astronomy', 'return-period-gumbel': 'Weather and atmosphere', 'ppm-mg-m3-gas': 'Environment and pollution' };
  assert.deepEqual(tools.map((t) => t.id), Object.keys(groups));
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.equal(t.group, groups[t.id]);
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a science topic`);
    assert.ok(t.desc.length <= 140 && t.keywords.length >= 8 && t.keywords.length <= 12, t.id);
  }
});

// ---- Sun position ----

test('altitude and azimuth formulas reproduce Meeus’s worked example 13.b (Venus at Washington)', () => {
  const lat = 38 + 55 / 60 + 17 / 3600;
  const decl = -(6 + 43 / 60 + 11.61 / 3600);
  const { elevation, azimuth } = altAz(lat, decl, 64.352133);
  within(elevation, 15.1249, 1e-4);
  within(azimuth, 68.0337 + 180, 1e-4); // Meeus measures azimuth from the south
});

test('altitude and azimuth: noon, symmetry and the poles', () => {
  const noon = altAz(40, 23.44, 0);
  close(noon.elevation, 90 - 40 + 23.44, 1e-12);
  assert.equal(noon.azimuth, 180);
  assert.equal(altAz(10, 23.44, 0).azimuth, 0); // the Sun is north of the observer
  const south = altAz(-33.87, -22, 0); // southern hemisphere: the Sun is towards the equator, i.e. north
  close(south.elevation, 90 - Math.abs(-33.87 + 22), 1e-12);
  assert.equal(south.azimuth, 0);
  const am = altAz(28.6, 15, -50);
  const pm = altAz(28.6, 15, 50);
  close(am.elevation, pm.elevation, 1e-12);
  close(am.azimuth + pm.azimuth, 360, 1e-12);
  assert.ok(am.azimuth < 180 && pm.azimuth > 180);
  close(altAz(0, 0, 0).elevation, 90, 1e-12);
  close(altAz(80, 23.44, 180).elevation, 80 + 23.44 - 90, 1e-9); // midnight sun
  close(altAz(80, -23.44, 0).elevation, -(80 + 23.44 - 90), 1e-9); // polar night at noon
});

test('declination from the NOAA/Meeus series: Meeus example 25.a and published equinox and solstice instants', () => {
  within(sunParams(2448908.5).decl / RAD, -7.78507, 1e-5); // 1992 October 13, 0h TD
  for (const jd of [utcJd(2024, 3, 20, 3, 6), utcJd(2023, 9, 23, 6, 50), utcJd(2000, 3, 20, 7, 35)]) within(sunParams(jd).decl / RAD, 0, 0.003);
  within(sunParams(utcJd(2024, 6, 20, 20, 51)).decl / RAD, 23.4386, 5e-4);
  within(sunParams(utcJd(2024, 12, 21, 9, 21)).decl / RAD, -23.4386, 5e-4);
});

test('equation of time has its known extremes: about −14 min in February, +16 min in November', () => {
  within(sunParams(utcJd(2023, 2, 11, 12, 0)).eot, -14.2, 0.2);
  within(sunParams(utcJd(2023, 11, 3, 12, 0)).eot, 16.4, 0.2);
  within(sunParams(utcJd(2023, 4, 15, 12, 0)).eot, 0, 0.3);
});

test('at solar noon the elevation is 90° − |latitude − declination| (Boulder, summer solstice)', () => {
  const jdn = jdnOf(2023, 6, 21);
  const noon = noonMinutes(jdn, -105.27, -6);
  const s = sunPosition(40, -105.27, jdn, noon, -6);
  within(s.hourAngle, 0, 1e-6);
  within(s.elevation, 73.44, 0.02); // 90 − 40 + 23.44
  close(s.elevation, 90 - 40 + s.declination, 1e-9);
  assert.equal(Math.round(s.azimuth), 180);
  close(noonAltitude(jdn, 40, -105.27), s.elevation, 1e-6);
});

test('sun position: hemispheres, morning and afternoon, hour angle sign', () => {
  const jdn = jdnOf(2024, 6, 21);
  const sydney = sunPosition(-33.87, 151.21, jdn, noonMinutes(jdn, 151.21, 10), 10);
  within(sydney.azimuth > 180 ? sydney.azimuth - 360 : sydney.azimuth, 0, 0.01); // winter noon: Sun in the north
  const noon = noonMinutes(jdn, 77.21, 5.5);
  const before = sunPosition(28.61, 77.21, jdn, noon - 120, 5.5);
  const after = sunPosition(28.61, 77.21, jdn, noon + 120, 5.5);
  within(before.hourAngle, -30, 0.1);
  within(after.hourAngle, 30, 0.1);
  assert.ok(before.azimuth < 180 && after.azimuth > 180);
  within(before.elevation, after.elevation, 0.05);
  const equator = sunPosition(0, 0, jdnOf(2024, 3, 20), 12 * 60, 0);
  assert.ok(equator.elevation > 88 && equator.elevation < 90);
});

test('midnight sun and polar night', () => {
  const jdn = jdnOf(2024, 6, 21);
  assert.ok(sunPosition(78, 15, jdn, 0, 0).elevation > 0); // Svalbard, local midnight
  assert.ok(sunPosition(78, 15, jdnOf(2024, 12, 21), 12 * 60, 0).elevation < -10);
});

test('compass points and sun status', () => {
  assert.deepEqual([0, 11.2, 11.3, 45, 90, 135, 180, 225, 270, 315, 359.9].map(compassPoint), ['N', 'N', 'NNE', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N']);
  assert.deepEqual([60, 0, -0.8, -0.9, -6, -6.1, -12, -12.1, -18, -18.1, -40].map(sunStatus).map((s) => s.split(':')[0]),
    ['Day', 'Day', 'Day', 'Civil twilight', 'Nautical twilight', 'Nautical twilight', 'Astronomical twilight', 'Astronomical twilight', 'Night', 'Night', 'Night']);
});

test('tool: Delhi on the 2024 June solstice at 12:00 IST', () => {
  const out = go('sun-position', { date: '2024-06-20' });
  within(val(out, 'Solar elevation'), 82.72, 0.01);
  close(val(out, 'Zenith angle'), 90 - val(out, 'Solar elevation'), 1e-12);
  within(val(out, /^Azimuth/), 133.97, 0.05);
  within(val(out, 'Solar declination'), 23.437, 0.003);
  within(val(out, 'Equation of time'), -1.66, 0.03);
  within(val(out, /^Hour angle/), -5.70, 0.02);
  within(val(out, 'Highest elevation today (solar noon)'), 84.83, 0.01);
  close(val(out, /^Shadow length/), 1 / Math.tan(val(out, 'Solar elevation') * RAD), 1e-12);
  assert.equal(val(out, 'Sun status'), 'Day: the Sun is above the horizon');
  assert.equal(rowsOf(out).find((r) => /^Azimuth/.test(r.label)).hint, 'Towards SE');
});

test('tool: solar noon in Boulder, then twilight, night and the shadow rule of thumb', () => {
  const jdn = jdnOf(2023, 6, 21);
  const noon = clock(noonMinutes(jdn, -105.27, -6));
  const out = go('sun-position', { lat: '40', lon: '-105.27', date: '2023-06-21', time: noon, tz: '-6' });
  within(val(out, 'Solar elevation'), 73.44, 0.03);
  within(val(out, /^Azimuth/), 180, 2);
  within(val(out, 'Highest elevation today (solar noon)'), 73.44, 0.02);
  const dawn = go('sun-position', { lat: '40', lon: '-105.27', date: '2023-06-21', time: '04:45', tz: '-6' });
  assert.match(val(dawn, 'Sun status'), /twilight/);
  const night = go('sun-position', { lat: '40', lon: '-105.27', date: '2023-06-21', time: '00:30', tz: '-6' });
  assert.equal(val(night, 'Sun status'), 'Night');
  assert.match(val(night, /^Shadow length/), /No shadow/);
});

test('tool: input checks and seconds in the time', () => {
  assert.ok(Number.isFinite(val(go('sun-position', { date: '2024-06-20', time: '12:00:30' }), 'Solar elevation')));
  bad('sun-position', { lat: '91' }, /at most 90/);
  bad('sun-position', { lon: '-181' }, /at least -180/);
  bad('sun-position', { tz: '15' }, /at most 14/);
  bad('sun-position', { date: '2023-02-29' }, /valid date/);
  bad('sun-position', { time: '25:00' }, /valid time/);
});

// ---- Return period and Gumbel ----

test('return period risk: classic textbook values', () => {
  close(exceedanceRisk(100, 100), 1 - 0.99 ** 100, 1e-12); // 63.4 %
  close(exceedanceRisk(100, 100), 0.634, 1e-3);
  close(exceedanceRisk(50, 50), 0.636, 1e-3);
  close(exceedanceRisk(100, 10), 0.0956, 1e-3);
  close(exceedanceRisk(2, 1), 0.5, 1e-15);
  close(exceedanceRisk(1e9, 10), 1e-8, 1e-8);
  close(periodForRisk(0.1, 25), 237.78, 1e-4); // about 238 years
  for (const [R, n] of [[0.01, 50], [0.5, 50], [0.1, 25], [0.63, 100]]) close(exceedanceRisk(periodForRisk(R, n), n), R, 1e-12);
});

test('Gumbel frequency factors reproduce the published large-sample table (Chow)', () => {
  const K = (T) => (reducedVariate(T) - 0.5772) / (Math.PI / Math.sqrt(6));
  for (const [T, k] of [[2, -0.164], [5, 0.719], [10, 1.305], [25, 2.044], [50, 2.592], [100, 3.137], [200, 3.679], [1000, 4.936]]) within(K(T), k, 1e-3);
  close(reducedVariate(2), -Math.log(Math.log(2)), 1e-14);
  close(reducedVariate(1e9), -Math.log(1e-9), 1e-8);
});

test('Gumbel’s reduced mean and standard deviation match his published table', () => {
  for (const [N, y, s] of [[10, 0.4952, 0.9496], [15, 0.5128, 1.0206], [20, 0.5236, 1.0628], [30, 0.5362, 1.1124], [40, 0.5436, 1.1413], [50, 0.5485, 1.1607], [100, 0.56, 1.2065]]) {
    const m = reducedMoments(N);
    within(m.mean, y, 5e-5);
    within(m.sd, s, 5e-5);
  }
});

test('Gumbel fit: design value from the mean, standard deviation and K', () => {
  const raw = Array.from({ length: 30 }, (_, i) => i - 14.5);
  const sd0 = Math.sqrt(raw.reduce((s, v) => s + v * v, 0) / 29);
  const record = raw.map((v) => 5000 + (1000 * v) / sd0); // mean 5000, sample SD 1000, N = 30
  const large = gumbelFit(record, false);
  close(large.mean, 5000, 1e-12);
  close(large.sd, 1000, 1e-12);
  within(large.quantile(100), 5000 + 1000 * 3.1367, 0.2);
  const corrected = gumbelFit(record, true);
  within(corrected.yBar, 0.5362, 5e-5);
  within(corrected.sN, 1.1124, 5e-5);
  within(corrected.factor(100), (4.600149 - 0.5362) / 1.1124, 2e-3); // Subramanya-style K for N = 30
  within(corrected.quantile(100), 5000 + 1000 * 3.6535, 0.5);
  close(large.scale, 1000 / (Math.PI / Math.sqrt(6)), 1e-12);
  close(large.location, 5000 - 0.5772156649015329 * large.scale, 1e-12);
  close(large.location + large.scale * reducedVariate(100), large.quantile(100), 1e-12); // x_T = u + β·y_T
});

test('Weibull plotting positions', () => {
  const rows = plottingPositions([10, 40, 20, 30]);
  assert.deepEqual(rows.map((r) => r.value), [40, 30, 20, 10]);
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 3, 4]);
  assert.deepEqual(rows.map((r) => r.T), [5, 2.5, 5 / 3, 1.25]);
  close(rows[0].p, 0.2, 1e-15);
  close(rows[0].p * rows[0].T, 1, 1e-15);
});

test('tool: Gumbel analysis of the 20-year rainfall record', () => {
  const out = go('return-period-gumbel');
  const values = [98, 112, 85, 140, 120, 105, 160, 92, 130, 118, 175, 101, 88, 145, 125, 110, 95, 152, 135, 108];
  const mean = values.reduce((s, v) => s + v, 0) / 20;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / 19);
  close(val(out, 'Mean x̄'), mean, 1e-12);
  close(val(out, /^Standard deviation/), sd, 1e-12);
  within(val(out, 'Frequency factor K'), 3.1367, 5e-5);
  close(val(out, /^Design value x_T/), mean + sd * 3.136668, 1e-6);
  close(val(out, /^Annual exceedance probability/), 1, 1e-12);
  close(val(out, /^Risk of at least one/), 39.4994, 1e-5);
  assert.equal(val(out, 'Years of record N'), 20);
  close(val(out, /^Gumbel scale/) * val(out, 'Reduced standard deviation Sₙ used'), sd, 1e-3);
  assert.equal(out.table.rows.length, 20);
  assert.deepEqual(out.table.rows[0].slice(0, 4), [1, 175, 4.7619, 21]);
  assert.deepEqual(out.table.rows[19].slice(0, 2), [20, 85]);
  const fitted = out.table.rows.map((r) => r[4]);
  assert.deepEqual(fitted, [...fitted].sort((a, b) => b - a));
});

test('tool: sample-size correction raises the design value for short records', () => {
  const large = val(go('return-period-gumbel'), /^Design value x_T/);
  const corrected = go('return-period-gumbel', { method: 'sample' });
  assert.ok(val(corrected, /^Design value x_T/) > large);
  within(val(corrected, 'Reduced mean ȳₙ used'), 0.5236, 5e-5);
  within(val(corrected, 'Reduced standard deviation Sₙ used'), 1.0628, 5e-5);
  within(val(corrected, 'Frequency factor K'), 3.8356, 5e-4);
  const t10 = go('return-period-gumbel', { t: '10' });
  within(val(t10, 'Frequency factor K'), 1.3046, 5e-4);
});

test('tool: return period, probability and risk only', () => {
  const out = go('return-period-gumbel', { mode: 'rp', t: '100', years: '50', data: '', risk: '10' });
  close(val(out, /^Annual exceedance probability/), 1, 1e-12);
  close(val(out, 'Probability of no exceedance in a year'), 99, 1e-12);
  close(val(out, /^Risk of at least one exceedance in 50/), 39.4994, 1e-5);
  close(val(out, /^Probability of no exceedance in 50/), 60.5006, 1e-5);
  close(val(out, /^Expected number/), 0.5, 1e-12);
  close(val(out, /^Return period for 10 % risk/), periodForRisk(0.1, 50), 1e-9);
  assert.equal(out.table.rows.length, 8);
  assert.deepEqual(out.table.rows[0], [1, 1, 99]);
  close(out.table.rows[6][1], 63.3968, 1e-5); // 100-year flood over 100 years
  assert.equal(rowsOf(go('return-period-gumbel', { mode: 'rp' })).some((r) => /^Return period for/.test(r.label)), false);
});

test('tool: optional acceptable risk adds the design return period and value', () => {
  const out = go('return-period-gumbel', { risk: '10', years: '25' });
  close(val(out, /^Return period for 10 % risk in 25/), 237.7809, 1e-6);
  assert.ok(val(out, 'Design value for that return period') > 0);
});

test('tool: Gumbel input errors', () => {
  bad('return-period-gumbel', { data: '1 2 3' }, /at least 5/);
  bad('return-period-gumbel', { data: '5 5 5 5 5' }, /variation/);
  bad('return-period-gumbel', { data: '1 2 3 4 x' }, /not a number/);
  bad('return-period-gumbel', { data: '' }, /at least 5/);
  bad('return-period-gumbel', { data: Array.from({ length: 201 }, (_, i) => i + 1).join(' ') }, /at most 200/);
  bad('return-period-gumbel', { t: '1' }, /greater than 1/);
  bad('return-period-gumbel', { years: '0' }, /at least 1/);
  bad('return-period-gumbel', { risk: '100' }, /less than 100/);
  bad('return-period-gumbel', { risk: '0' }, /greater than 0/);
});

// ---- Gas concentrations ----

test('molar volume of an ideal gas', () => {
  close(molarVolume(25, 101.325), 24.4654, 1e-6);
  close(molarVolume(0, 101.325), 22.41397, 1e-6);
  close(molarVolume(20, 101.325), 24.0551, 1e-5);
  close(molarVolume(25, 202.65), molarVolume(25, 101.325) / 2, 1e-12);
});

test('1 ppm in mg/m³ at 25 °C for the listed gases matches published conversion factors', () => {
  const Vm = molarVolume(25, 101.325);
  const published = { CO: 1.145, CO2: 1.80, SO2: 2.62, NO2: 1.88, NO: 1.23, O3: 1.96, NH3: 0.696, H2S: 1.39, CH4: 0.656, C6H6: 3.19, CH2O: 1.23 };
  assert.deepEqual(GASES.map(([f]) => f).sort(), Object.keys(published).sort());
  for (const [formula, mg] of Object.entries(published)) close(ppmToMgPerM3(1, molarMass(formula), Vm), mg, 6e-3);
});

test('ppm and mg/m³ conversions are inverses', () => {
  for (const [ppm, M, Vm] of [[10, 28.01, 24.4654], [0.05, 64.06, 22.414], [1234, 17.031, 25.2]]) close(mgPerM3ToPpm(ppmToMgPerM3(ppm, M, Vm), M, Vm), ppm, 1e-14);
});

test('tool: 10 ppm CO at 25 °C', () => {
  const out = go('ppm-mg-m3-gas');
  close(val(out, 'Concentration in mg/m³'), (10 * 28.01) / molarVolume(25, 101.325), 1e-4);
  close(val(out, 'Concentration in mg/m³'), 11.4488, 1e-5);
  close(val(out, 'Concentration in µg/m³'), 11448.8, 1e-5);
  close(val(out, 'Concentration in ppb'), 10000, 1e-12);
  close(val(out, /^Molar volume/), 24.4654, 1e-6);
  close(val(out, 'Molar mass used'), 28.01, 1e-3);
  assert.equal(rowsOf(out)[0].unit, 'mg/m³');
});

test('tool: mg/m³ to ppm, other gases, temperature and pressure', () => {
  const back = go('ppm-mg-m3-gas', { direction: 'mg', value: '11.45' });
  close(val(back, 'Concentration in ppm'), 10.001, 1e-4);
  assert.equal(rowsOf(back)[0].unit, 'ppm');
  close(val(back, 'Concentration in µg/m³'), 11450, 1e-12);
  const so2 = go('ppm-mg-m3-gas', { gas: 'SO2', value: '0.05' });
  close(val(so2, 'Concentration in mg/m³'), 0.05 * 2.618, 1e-3);
  const co2 = go('ppm-mg-m3-gas', { gas: 'CO2', value: '415', t: '0' });
  close(val(co2, 'Concentration in mg/m³'), (415 * 44.009) / 22.41397, 1e-4);
  close(val(go('ppm-mg-m3-gas', { t: '0' }), /^Molar volume/), 22.414, 1e-4);
  const half = val(go('ppm-mg-m3-gas', { p: '50.6625' }), 'Concentration in mg/m³'); // half the pressure doubles the molar volume
  close(half, val(go('ppm-mg-m3-gas'), 'Concentration in mg/m³') / 2, 1e-12);
});

test('tool: custom gases and input errors', () => {
  const out = go('ppm-mg-m3-gas', { gas: 'custom', mw: '44', t: '0', value: '10' });
  close(val(out, 'Concentration in mg/m³'), 19.6306, 1e-5);
  close(val(out, 'Molar mass used'), 44, 1e-12);
  bad('ppm-mg-m3-gas', { gas: 'custom' }, /molar mass of the custom gas/);
  bad('ppm-mg-m3-gas', { value: '0' }, /greater than 0/);
  bad('ppm-mg-m3-gas', { t: '101' }, /at most 100/);
  bad('ppm-mg-m3-gas', { p: '9' }, /at least 10/);
  assert.ok(Number.isFinite(val(go('ppm-mg-m3-gas', { t: '-50', p: '200', value: '1e9' }), 'Concentration in mg/m³')));
});
