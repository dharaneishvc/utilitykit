import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engineering-thermal.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import * as psy from '../../site/src/lib/engineering-thermal-psychro.js';
import * as shop from '../../site/src/lib/engineering-thermal-workshop.js';
import * as heat from '../../site/src/lib/engineering-thermal-heat.js';
import * as fuel from '../../site/src/lib/engineering-thermal-fuel.js';
import * as engine from '../../site/src/lib/engineering-thermal-engine.js';
import * as weld from '../../site/src/lib/engineering-thermal-weld.js';
import * as shaft from '../../site/src/lib/engineering-thermal-shaft.js';

const IDS = ['psychrometric-calculator', 'lathe-milling-shop-calculations', 'heat-transfer-fins-lumped-insulation', 'combustion-fuel-air', 'ic-engine-test-analysis', 'welding-calculator', 'shaft-design-asme'];
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const val = (id, v, label) => {
  const row = label ? out(id, v).rows.find((x) => x.label === label) : out(id, v).rows[0];
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);
const rel = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} ≉ ${b} (rel ${tol})`);

test('every thermal-pack tool sits in a real engineering topic with tidy metadata', () => {
  const topics = CATEGORY_BY_ID.engineering.topics;
  assert.deepEqual(tools.map((t) => t.id).sort(), IDS.slice().sort());
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not an engineering topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.ok(t.note && t.formula, `${t.id}: note and formula are needed`);
  }
});

// ---------- Psychrometrics ----------

test('saturation pressure follows ASHRAE Table 3 (Hyland–Wexler) over ice and water', () => {
  for (const [t, pa] of [[-20, 103.24], [-5, 401.74], [5, 872.6], [25, 3169.7], [50, 12351.3], [100, 101418]]) rel(psy.satPressure(t) * 1000, pa, 3e-4);
  rel(psy.satPressure(0.01), 0.611657, 1e-3);
  rel(psy.satPressure(0.01), psy.satPressure(0.01 + 1e-9), 5e-4);
});

test('moist-air formulas reproduce published reference values', () => {
  rel(psy.humidityRatio(3.1697, 95.461), 0.0213603998, 1e-6);
  rel(psy.ratioFromWetBulb(30, 25, 95.461), 0.0192281274, 3e-4);
  rel(psy.ratioFromWetBulb(-1, -5, 95.461), 0.0012039982, 3e-4);
  rel(psy.enthalpy(30, 0.02), 81.316, 3e-4);
  rel(psy.volume(30, 0.02, 95.461), 0.9408553744, 3e-4);
  rel(1.02 / psy.volume(30, 0.02, 95.461), 1.0841198635, 3e-4);
  rel(psy.stateFrom('rh', 7, 61, 100).twb, 3.9266743378, 1e-3);
});

test('state point at 35 °C and 50 % RH matches the chart', () => {
  const s = psy.stateFrom('rh', 35, 50, 101.325);
  close(s.w * 1000, 17.77, 0.01);
  close(s.h, 80.80, 0.01);
  close(s.v, 0.898, 0.001);
  close(s.tdp, 23.0, 0.05);
  close(s.twb, 26.1, 0.1);
  close(s.rho, (1 + s.w) / s.v, 1e-12);
  close(s.mu, s.w / psy.satRatio(35, 101.325), 1e-12);
  const o = out('psychrometric-calculator', {});
  assert.equal(o.rows[0].label, 'Humidity ratio');
  close(o.rows[0].value, 17.765, 0.005);
});

test('every second property gives the same state back', () => {
  const s = psy.stateFrom('rh', 40, 20, 101.325);
  for (const [basis, v] of [['wb', s.twb], ['dp', s.tdp], ['w', s.w * 1000]]) close(psy.stateFrom(basis, 40, v, 101.325).rh, 20, 1e-6);
  close(psy.stateFrom('wb', 40, 20, 101.325).rh, 13.98, 0.05);
  close(psy.stateFrom('wb', 40, 20, 101.325).tdp, 7.43, 0.05);
});

test('saturated air and sub-zero air behave', () => {
  const sat = psy.stateFrom('rh', 25, 100, 101.325);
  close(sat.tdp, 25, 1e-6);
  close(sat.twb, 25, 1e-6);
  close(sat.mu, 1, 1e-12);
  const cold = psy.stateFrom('rh', -10, 50, 101.325);
  assert.ok(cold.tdp < -10 && cold.twb < -10 && cold.twb > cold.tdp);
  rel(cold.pws, 0.2599, 2e-3);
  const high = psy.stateFrom('rh', 30, 60, 90);
  assert.ok(high.w > psy.stateFrom('rh', 30, 60, 101.325).w);
});

test('state point reports clear errors', () => {
  const base = { mode: 'state', dbt: '35' };
  fails('psychrometric-calculator', { ...base, basis: 'rh', value: '0' }, /above 0/);
  fails('psychrometric-calculator', { ...base, basis: 'rh', value: '101' }, /at most 100/);
  fails('psychrometric-calculator', { ...base, basis: 'wb', value: '36' }, /wet-bulb temperature cannot be above/);
  fails('psychrometric-calculator', { ...base, basis: 'wb', value: '-5' }, /too low/);
  fails('psychrometric-calculator', { ...base, basis: 'dp', value: '36' }, /dew point cannot be above/);
  fails('psychrometric-calculator', { ...base, basis: 'w', value: '60' }, /above saturation/);
  fails('psychrometric-calculator', { ...base, basis: 'w', value: '0' }, /above 0/);
  fails('psychrometric-calculator', { ...base, basis: 'dp', value: '-100' }, /too dry/);
});

test('mixing conserves moisture and enthalpy', () => {
  const a = { m: 1, ...psy.stateFrom('rh', 30, 60, 101.325) };
  const b = { m: 0.5, ...psy.stateFrom('rh', 15, 80, 101.325) };
  const { m, fog, state } = psy.mix(a, b, 101.325);
  assert.equal(m, 1.5);
  assert.equal(fog, false);
  close(state.w, (a.w + 0.5 * b.w) / 1.5, 1e-12);
  close(state.h, (a.h + 0.5 * b.h) / 1.5, 1e-9);
  close(psy.mix(a, { ...a, m: 3 }, 101.325).state.t, a.t, 1e-9);
  const o = out('psychrometric-calculator', { mode: 'mix' });
  assert.equal(o.rows[0].label, 'Mixed dry-bulb temperature');
  close(o.rows[0].value, state.t, 0.005);
  assert.equal(o.table.rows.length, 3);
});

test('mixing two saturated streams makes fog', () => {
  const o = out('psychrometric-calculator', { mode: 'mix', t1: '30', rh1: '100', t2: '5', rh2: '100', m1: '1', m2: '1' });
  assert.ok(o.rows.find((r) => r.label === 'Mixed relative humidity').value > 100);
  assert.match(o.note, /fog/);
  assert.ok(!o.rows.some((r) => /dew-point/.test(r.label)));
});

test('cooling coil: energy split, condensate and ton of refrigeration', () => {
  const inlet = psy.stateFrom('rh', 32, 60, 101.325);
  const c = psy.coil(inlet, 1, 10, 0.15, 101.325);
  close(c.leaving.t, 13.3, 1e-9);
  const wAdp = psy.satRatio(10, 101.325);
  close(c.leaving.w, wAdp + 0.15 * (inlet.w - wAdp), 1e-12);
  close(c.total, inlet.h - c.leaving.h, 1e-9);
  close(c.sensible + c.latent, c.total, 1e-9);
  close(c.latent, (inlet.w - c.leaving.w) * (2501 + 1.86 * 13.3), 1e-9);
  close(c.shf, c.sensible / c.total, 1e-12);
  close(c.condensate, (inlet.w - c.leaving.w) * 3600, 1e-9);
  close(c.tons, c.total / 3.5168528, 1e-9);
  close(c.total, 41.77, 0.05);
  const o = out('psychrometric-calculator', { mode: 'coil', flow: '2' });
  close(o.rows[0].value, 2 * c.total, 0.02);
  assert.equal(o.table.rows.length, 3);
});

test('a coil above the dew point only cools and bad coil data is refused', () => {
  const dry = out('psychrometric-calculator', { mode: 'coil', adp: '25' });
  assert.equal(dry.rows.find((r) => r.label === 'Condensate').value, 0);
  assert.equal(dry.rows.find((r) => r.label === 'Sensible heat factor (SHF)').value, 1);
  assert.match(dry.note, /only cools/);
  fails('psychrometric-calculator', { mode: 'coil', adp: '32' }, /below the entering/);
  fails('psychrometric-calculator', { mode: 'coil', rhIn: '100', bf: '0.1' }, /fog/);
});

// ---------- Workshop calculations ----------

test('taper turning: 50 to 40 mm over 100 mm', () => {
  const t = shop.taper({ big: 50, small: 40, taperLen: 100, jobLen: 200 });
  close(t.offset, 10);
  close(t.half, 2.862405, 1e-5);
  close(t.included, 5.72481, 1e-4);
  close(t.ratio, 0.1);
  close(t.perFoot, 1.2);
  assert.equal(shop.dms(2.862405), '2° 51′ 45″');
  assert.equal(val('lathe-milling-shop-calculations', {}), 2.8624);
  assert.equal(val('lathe-milling-shop-calculations', {}, 'Tailstock set-over'), 10);
  assert.equal(val('lathe-milling-shop-calculations', {}, 'Taper ratio'), '1 in 10');
  fails('lathe-milling-shop-calculations', { small: '50' }, /large diameter must be greater/);
  assert.equal(val('lathe-milling-shop-calculations', { small: '0' }, 'Included angle'), 28.0725);
});

test('fractions by continued fractions', () => {
  assert.deepEqual(shop.toFraction(0.25), [1, 4]);
  assert.deepEqual(shop.toFraction(60 / 127), [60, 127]);
  assert.deepEqual(shop.toFraction(Math.PI, 1000), [355, 113]);
  assert.deepEqual(shop.toFraction(3), [3, 1]);
});

test('change gears: exact trains from the standard set, every gear used once', () => {
  const trains = shop.changeGears(0.25, shop.STANDARD_GEARS);
  assert.equal(trains.length, 5);
  for (const t of trains) {
    assert.ok(t.err < 1e-9);
    close((t.drivers[0] * t.drivers[1]) / (t.driven[0] * t.driven[1]), 0.25, 1e-12);
    assert.equal(new Set([...t.drivers, ...t.driven]).size, 4);
  }
  const best = shop.changeGears(1.2345, shop.STANDARD_GEARS)[0];
  assert.ok(best.err < 5e-4);
  const o = out('lathe-milling-shop-calculations', { mode: 'gears' });
  assert.equal(o.rows[1].value, '1/4');
  assert.equal(o.rows[2].hint, 'exact');
  assert.equal(o.table.rows.length, 5);
});

test('mixed millimetre and inch pitches bring in the 127-tooth gear', () => {
  close(shop.gearRatio({ pitch: 1.5, lead: 4, leadTpi: true }), (1.5 * 4) / 25.4, 1e-12);
  close(shop.gearRatio({ pitch: 8, pitchTpi: true, lead: 6 }), 25.4 / 8 / 6, 1e-12);
  close(shop.gearRatio({ pitch: 8, pitchTpi: true, lead: 4, leadTpi: true }), 0.5, 1e-12);
  const o = out('lathe-milling-shop-calculations', { mode: 'gears', leadUnit: 'tpi', lead: '4' });
  assert.equal(o.rows[1].value, '30/127');
  assert.equal(o.rows[2].hint, 'exact');
  assert.ok(o.rows.some((r) => r.label === 'Translating gear'));
  assert.ok(o.table.rows.every((r) => `${r[1]} ${r[2]}`.includes('127')));
  const same = out('lathe-milling-shop-calculations', { mode: 'gears', leadUnit: 'tpi', lead: '4', pitchUnit: 'tpi', pitch: '8' });
  assert.ok(!same.rows.some((r) => r.label === 'Translating gear'));
});

test('change gears: custom sets and limits', () => {
  const o = out('lathe-milling-shop-calculations', { mode: 'gears', gearSet: 'custom', gears: '20, 40, 30, 60, 25, 50', lead: '6', pitch: '1.5' });
  assert.equal(o.rows[2].hint, 'exact');
  fails('lathe-milling-shop-calculations', { mode: 'gears', gearSet: 'custom', gears: '' }, /at least 4/);
  fails('lathe-milling-shop-calculations', { mode: 'gears', gearSet: 'custom', gears: '20, 30, abc, 40' }, /not a number/);
  fails('lathe-milling-shop-calculations', { mode: 'gears', gearSet: 'custom', gears: '20, 30, 40, 2.5' }, /whole number/);
  fails('lathe-milling-shop-calculations', { mode: 'gears', pitch: '1000', lead: '1' }, /outside what four gears/);
});

test('simple indexing on the Brown & Sharpe plates', () => {
  const bs = shop.circlesOf('bs');
  assert.equal(bs.length, 18);
  const s17 = shop.simpleIndexing(17, 40, bs);
  assert.deepEqual([s17.whole, s17.p, s17.q], [2, 6, 17]);
  assert.deepEqual(s17.usable.map((c) => [c.holes, c.advance]), [[17, 6]]);
  const s28 = shop.simpleIndexing(28, 40, bs);
  assert.deepEqual([s28.whole, s28.p, s28.q], [1, 3, 7]);
  assert.deepEqual(s28.usable.map((c) => [c.holes, c.advance]), [[21, 9], [49, 21]]);
  assert.equal(shop.simpleIndexing(40, 40, bs).p, 0);
  assert.equal(shop.simpleIndexing(53, 40, bs).usable.length, 0);
  assert.deepEqual(shop.simpleIndexing(100, 40, bs).usable.map((c) => [c.holes, c.advance]), [[15, 6], [20, 8]]);
  assert.deepEqual(shop.simpleIndexing(17, 60, bs).usable.map((c) => c.advance), [9]);
  assert.equal(shop.circlesOf('cincinnati').length, 11);
  assert.equal(shop.circlesOf('both').find((c) => c.holes === 37).plates, 'Brown & Sharpe plate 3 and Cincinnati plate');
});

test('indexing tool output', () => {
  const id = 'lathe-milling-shop-calculations';
  assert.equal(val(id, { mode: 'index' }), '2 turns + 6 holes on the 17-hole circle');
  assert.equal(val(id, { mode: 'index', n: '28' }), '1 turn + 9 holes on the 21-hole circle');
  assert.equal(val(id, { mode: 'index', n: '28', plates: 'cincinnati' }), '1 turn + 12 holes on the 28-hole circle');
  assert.equal(val(id, { mode: 'index', n: '8' }), '5 turns');
  assert.equal(val(id, { mode: 'index', n: '53' }), 'No suitable circle on these plates');
  assert.match(out(id, { mode: 'index', n: '53' }).rows.find((r) => r.label === 'Method').value, /Differential/);
  assert.equal(val(id, { mode: 'index', n: '17' }, 'Angle between divisions'), 21.17647);
  assert.equal(out(id, { mode: 'index', n: '17' }).table.rows.length, 1);
});

test('angular indexing: turns = angle / 9° on a 40:1 head', () => {
  const bs = shop.circlesOf('bs');
  const a = shop.angularIndexing(36, 40, bs);
  close(a.turns, 4);
  assert.equal(a.whole, 4);
  const b = shop.angularIndexing(20, 40, bs);
  assert.equal(b.whole, 2);
  assert.deepEqual([b.usable[0].holes, b.usable[0].advance], [18, 4]);
  close(b.usable[0].error, 0, 1e-9);
  const c = shop.angularIndexing(10.3, 40, bs);
  const best = c.usable[0];
  close(best.error, (Math.abs(best.advance / best.holes - c.rest) * 360) / 40, 1e-12);
  assert.ok(c.usable.every((x) => x.error >= best.error));
  assert.ok(best.error < 0.1);
  const id = 'lathe-milling-shop-calculations';
  assert.equal(val(id, { mode: 'index', indexBy: 'angle' }), '4 turns');
  assert.equal(val(id, { mode: 'index', indexBy: 'angle', angle: '17.5' }), '1 turn + 17 holes on the 18-hole circle');
  assert.equal(out(id, { mode: 'index', indexBy: 'angle', angle: '17.5' }).table.rows[0][2], 17);
  assert.equal(val(id, { mode: 'index', indexBy: 'angle', angle: '360' }), '40 turns');
});

test('sine bar', () => {
  close(shop.sineHeight(200, 30), 100, 1e-9);
  close(shop.sineHeight(127, 15), 127 * Math.sin(Math.PI / 12), 1e-9);
  close(shop.sineAngle(200, 100), 30, 1e-9);
  const id = 'lathe-milling-shop-calculations';
  assert.equal(val(id, { mode: 'sine' }), 100);
  assert.equal(val(id, { mode: 'sine', sineFind: 'angle' }), 30);
  close(val(id, { mode: 'sine' }, 'Angle change for a 0.01 mm error in h'), (0.01 / (200 * Math.cos(Math.PI / 6))) * 206264.806, 0.01);
  assert.equal(val(id, { mode: 'sine', sineFind: 'angle', sineH: '200' }), 90);
  fails(id, { mode: 'sine', sineFind: 'angle', sineH: '201' }, /cannot be more than/);
});

test('three-wire thread measurement', () => {
  const m = shop.threeWire({ thread: 'metric', major: 20, pitch: 2.5 });
  close(m.effective, 18.37620, 1e-4);
  close(m.best, 1.443375, 1e-6);
  close(m.over, 20.5413, 1e-3);
  close(shop.threeWire({ thread: 'metric', major: 20, pitch: 2.5, wire: 1.5 }).over, 18.3762 + 4.5 - 0.866025 * 2.5, 1e-4);
  const half = 27.5 * (Math.PI / 180);
  const p = 25.4 / 12;
  const w = shop.threeWire({ thread: 'whitworth', major: 12.7, pitch: p });
  close(w.over, w.effective + w.best * (1 + 1 / Math.sin(half)) - (p / 2) / Math.tan(half), 2e-4);
  close(w.best, p / (2 * Math.cos(half)), 1e-4);
  const id = 'lathe-milling-shop-calculations';
  assert.equal(val(id, { mode: 'wire' }), 20.5413);
  assert.equal(val(id, { mode: 'wire', wire: '1.5' }, 'Wire check'), 'Within the usual 0.5P to 0.9P');
  assert.match(val(id, { mode: 'wire', wire: '3' }, 'Wire check'), /Outside/);
  fails(id, { mode: 'wire', major: '1', tpitch: '2.5' }, /too small/);
});

// ---------- Fins, lumped capacitance and critical radius ----------

const HEAT = 'heat-transfer-fins-lumped-insulation';
const FIN = { shape: 'rect', tip: 'insulated', k: 200, h: 25, len: 0.05, t: 0.003, w: 0.1, tb: 100, tinf: 30 };

test('rectangular fin with an insulated tip', () => {
  const f = heat.fin(FIN);
  close(f.P, 0.206, 1e-12);
  close(f.Ac, 3e-4, 1e-12);
  close(f.m, 9.2646, 1e-3);
  close(f.q, 16.84, 0.01);
  close(f.efficiency, Math.tanh(f.x) / f.x, 1e-12);
  close(f.effectiveness, 32.07, 0.01);
  close(f.tipT, 30 + 70 / Math.cosh(f.x), 1e-9);
  close(f.profile(0), 1, 1e-12);
  close(f.profile(0.5), Math.cosh(f.x / 2) / Math.cosh(f.x), 1e-12);
  assert.ok(f.biot < 0.001);
  close(f.biot, (25 * 0.003) / (2 * 200), 1e-12);
  const o = out(HEAT, {});
  assert.equal(o.rows[0].label, 'Heat rate of one fin');
  close(o.rows[0].value, 16.8375, 1e-3);
  close(val(HEAT, {}, 'Fin efficiency'), 93.41, 0.01);
  close(val(HEAT, {}, 'Fin effectiveness'), 32.07, 0.01);
  close(val(HEAT, {}, 'Tip temperature'), 93.107, 0.001);
  assert.equal(o.table.rows.length, 6);
  assert.deepEqual(o.table.rows[0].slice(0, 2), [0, 100]);
  assert.equal(o.table.rows[5][0], 50);
  close(val(HEAT, { nFins: '5' }, 'Heat rate of 5 fins'), 5 * 16.8375, 5e-3);
});

test('a very long pin fin reproduces the copper, aluminium and steel rods of Incropera example 3.7', () => {
  for (const [k, q] of [[398, 8.3], [180, 5.6], [14, 1.6]]) {
    const f = heat.fin({ shape: 'pin', tip: 'long', k, h: 100, len: 2, t: 0.005, w: 0, tb: 100, tinf: 25 });
    close(f.P, Math.PI * 0.005, 1e-12);
    close(f.Ac, (Math.PI * 0.005 ** 2) / 4, 1e-15);
    close(f.q, q, 0.06);
    close(f.efficiency, 1 / f.x, 1e-12);
  }
});

test('a convective tip lies between the insulated tip and the infinite fin', () => {
  const insulated = heat.fin(FIN);
  const convective = heat.fin({ ...FIN, tip: 'convective' });
  const long = heat.fin({ ...FIN, tip: 'long' });
  assert.ok(insulated.q < convective.q && convective.q < long.q);
  const corrected = heat.fin({ ...FIN, len: 0.05 + 3e-4 / 0.206 });
  close(convective.q, corrected.q, 0.01 * corrected.q);
  const a = 25 / (convective.m * 200);
  close(convective.tipT, 30 + 70 / (Math.cosh(convective.x) + a * Math.sinh(convective.x)), 1e-9);
  close(convective.profile(0), 1, 1e-12);
  assert.ok(convective.tipT < insulated.tipT);
});

test('very long fins are only accepted as such when mL is large', () => {
  const short = out(HEAT, { tip: 'long' });
  assert.equal(short.rows.find((r) => r.label === 'Very-long-fin check').value, 'Not satisfied');
  assert.ok(!short.rows.some((r) => r.label === 'Fin efficiency'));
  const longFin = out(HEAT, { tip: 'long', len: '1' });
  assert.equal(longFin.rows.find((r) => r.label === 'Very-long-fin check').value, 'Satisfied');
  close(longFin.rows.find((r) => r.label === 'Fin efficiency').value, 100 / (9.2646 * 1), 0.01);
});

test('fins stay finite for extreme sections and work in cold surroundings', () => {
  const f = heat.fin({ ...FIN, len: 100, t: 1e-9, k: 0.01, h: 1e5 });
  assert.ok([f.q, f.efficiency, f.effectiveness, f.tipT].every(Number.isFinite));
  const cold = heat.fin({ ...FIN, tb: 20 });
  close(cold.q, -heat.fin({ ...FIN, tb: 40 }).q, 1e-9);
  assert.match(out(HEAT, { tb: '20' }).rows[0].hint, /fluid into the base/);
  assert.equal(val(HEAT, { tb: '30' }), 0);
});

test('lumped capacitance: the thermocouple junction of a textbook example', () => {
  const r = heat.lumped({ body: 'sphere', dia: 0.001, k: 35, h: 210, rho: 8500, c: 320, ti: 20, tinf: 130, target: 128.9 });
  close(r.lc, 0.001 / 6, 1e-12);
  close(r.biot, 0.001, 1e-9);
  close(r.tau, 2.1587, 1e-3);
  close(r.reach, 2.1587 * Math.log(100), 0.01);
  close(r.at(r.tau), 130 - 110 * Math.exp(-1), 1e-9);
  assert.equal(r.at(0), 20);
  assert.ok(r.at(1e9) > 129.999);
  assert.equal(heat.lumpedLength('cylinder', 0.04), 0.01);
  assert.equal(heat.lumpedLength('slab', 0.04), 0.02);
  assert.equal(heat.lumpedLength('custom', 0.04, 0.007), 0.007);
});

test('lumped capacitance tool: default aluminium sphere', () => {
  const o = out(HEAT, { mode: 'lumped' });
  close(o.rows[0].value, 30 + 170 * Math.exp(-60 / 324), 1e-3);
  close(val(HEAT, { mode: 'lumped' }, 'Time to reach the target'), 324 * Math.log(170 / 70), 1e-3);
  close(val(HEAT, { mode: 'lumped' }, 'Time constant τ = ρcLc/h'), 324, 1e-3);
  close(val(HEAT, { mode: 'lumped' }, 'Characteristic length Lc = V/A'), 20 / 6, 1e-3);
  assert.equal(o.table.rows.length, 7);
  close(o.table.rows[2][2], 30 + 170 / Math.E, 1e-3);
  assert.equal(val(HEAT, { mode: 'lumped', body: 'cylinder' }, 'Characteristic length Lc = V/A'), 5);
  assert.equal(val(HEAT, { mode: 'lumped', body: 'slab' }, 'Characteristic length Lc = V/A'), 10);
  assert.equal(val(HEAT, { mode: 'lumped', body: 'custom', va: '0.004' }, 'Characteristic length Lc = V/A'), 4);
  assert.match(out(HEAT, { mode: 'lumped', k: '0.5' }).rows.find((r) => r.label.startsWith('Biot')).hint, /not accurate/);
  const heating = out(HEAT, { mode: 'lumped', ti: '10', target: '20' });
  assert.ok(heating.rows[0].value > 10 && heating.rows[0].value < 30);
  assert.ok(heating.rows[1].value > 0);
  assert.ok(!out(HEAT, { mode: 'lumped', target: '' }).rows.some((r) => r.label === 'Time to reach the target'));
});

test('lumped capacitance reports unusable data', () => {
  fails(HEAT, { mode: 'lumped', body: 'custom' }, /V\/A/);
  fails(HEAT, { mode: 'lumped', ti: '30' }, /nothing changes/);
  fails(HEAT, { mode: 'lumped', target: '250' }, /between the ambient and the initial/);
  fails(HEAT, { mode: 'lumped', target: '30' }, /between the ambient and the initial/);
});

test('critical radius of insulation', () => {
  const r = heat.criticalRadii(0.15, 12);
  close(r.cylinder, 0.0125, 1e-12);
  close(r.sphere, 0.025, 1e-12);
  for (const ro of [0.001, 0.003, 0.0039]) {
    const eq = heat.breakEvenRadius(ro, 0.04, 10);
    assert.ok(eq > 0.004);
    rel(heat.pipeLoss(eq, ro, 0.04, 10), heat.pipeLoss(ro, ro, 0.04, 10), 1e-9);
  }
  assert.equal(heat.breakEvenRadius(0.01, 0.04, 10), null);
  assert.equal(heat.breakEvenRadius(0.004, 0.04, 10), null);
  assert.equal(heat.breakEvenRadius(1e-9, 0.04, 10), Infinity);
  const peak = heat.pipeLoss(0.004, 0.003, 0.04, 10);
  assert.ok(peak > heat.pipeLoss(0.0036, 0.003, 0.04, 10) && peak > heat.pipeLoss(0.0044, 0.003, 0.04, 10));
  close(heat.pipeLoss(0.003, 0.003, 0.04, 10), 2 * Math.PI * 0.003 * 10, 1e-12);
});

test('critical radius tool: a thin tube is made worse by thin insulation, a fat pipe is not', () => {
  const thin = out(HEAT, { mode: 'critical' });
  assert.equal(thin.rows[0].value, 4);
  assert.equal(thin.rows[0].unit, 'mm');
  assert.equal(thin.rows[1].value, 'Not at first');
  assert.equal(val(HEAT, { mode: 'critical' }, 'Critical radius, sphere (2k/h)'), 8);
  close(val(HEAT, { mode: 'critical' }, 'Heat flow per metre, bare pipe'), 2 * Math.PI * 0.003 * 10 * 70, 1e-3);
  close(val(HEAT, { mode: 'critical' }, 'Heat flow per metre at the critical radius'), (2 * Math.PI * 70) / (Math.log(4 / 3) / 0.04 + 1 / 0.04), 1e-3);
  close(val(HEAT, { mode: 'critical' }, 'Outer radius where the loss is back to the bare value'), 5.498, 0.001);
  assert.equal(thin.table.rows.length, 8);
  assert.equal(thin.table.rows[0][3], 100);
  assert.ok(thin.table.rows[1][3] > 100 && thin.table.rows[2][3] < 100);
  const fat = out(HEAT, { mode: 'critical', ro: '0.01' });
  assert.equal(fat.rows[1].value, 'Yes, from the first layer');
  const fatLabels = fat.rows.map((r) => r.label);
  assert.ok(!fatLabels.includes('Heat flow per metre at the critical radius') && !fatLabels.includes('Outer radius where the loss is back to the bare value'));
  assert.ok(fat.table.rows.every((row, i, all) => i === 0 || row[3] < all[i - 1][3]));
  assert.match(out(HEAT, { mode: 'critical', ro: '1e-9' }).rows[1].hint, /impractically large/);
});

// ---------- Combustion ----------

const FUEL = 'combustion-fuel-air';
const COAL = { c: 70, h: 4.5, o: 8, n: 1.5, s: 1, ash: 10, moist: 5 };
const pure = (x) => fuel.combustion({ c: 0, h: 0, o: 0, n: 0, s: 0, ash: 0, moist: 0, ...x }, 0);

test('combustion of the default coal by Dulong and the stoichiometric air', () => {
  const r = fuel.combustion(COAL, 20);
  close(r.hhv / 1000, 28.82, 0.01);
  close(r.lhv / 1000, 27.71, 0.01);
  close(r.o2, 2.1567, 1e-4);
  close(r.theoretical, 9.296, 1e-3);
  close(r.actual, 11.155, 1e-3);
  close(r.flue['Carbon dioxide (CO₂)'], (11 * 0.7) / 3, 1e-12);
  close(r.flue['Water vapour (H₂O)'], 9 * 0.045 + 0.05, 1e-12);
  close(r.flue['Sulphur dioxide (SO₂)'], 0.02, 1e-12);
  close(r.flue['Excess oxygen (O₂)'], 0.232 * 9.296 * 0.2, 1e-3);
});

test('combustion of the pure elements gives the classic air requirements', () => {
  close(pure({ c: 100 }).theoretical, 11.49, 0.01);
  close(pure({ c: 100 }).flue['Carbon dioxide (CO₂)'], 3.667, 1e-3);
  close(pure({ c: 100 }).hhv, 33823, 1e-9);
  close(pure({ h: 100 }).theoretical, 34.48, 0.01);
  close(pure({ h: 100 }).flue['Water vapour (H₂O)'], 9, 1e-12);
  close(pure({ h: 100 }).lhv, 144250 - 2442 * 9, 1e-6);
  close(pure({ s: 100 }).theoretical, 4.31, 0.01);
  close(pure({ s: 100 }).flue['Sulphur dioxide (SO₂)'], 2, 1e-12);
});

test('flue gas obeys the mass balance: fuel less ash plus air', () => {
  for (const [a, excess] of [[COAL, 0], [COAL, 50], [{ c: 85, h: 12, o: 1, n: 0.5, s: 1.5, ash: 0, moist: 0 }, 15], [{ c: 45, h: 5.5, o: 38, n: 0.5, s: 0, ash: 5, moist: 6 }, 40]]) {
    const r = fuel.combustion(a, excess);
    close(r.fluePerKg, 1 - a.ash / 100 + r.actual, 1e-9);
    assert.equal(r.flue['Excess oxygen (O₂)'] === 0, excess === 0);
  }
});

test('combustion tool: default analysis and its checks', () => {
  const o = out(FUEL, {});
  assert.equal(o.rows[0].label, 'Higher heating value (HHV, Dulong)');
  close(o.rows[0].value, 28.819, 1e-3);
  close(val(FUEL, {}, 'Lower heating value (LHV)'), 27.708, 1e-3);
  close(val(FUEL, {}, 'Theoretical air'), 9.296, 1e-3);
  close(val(FUEL, {}, 'Actual air'), 11.1552, 1e-3);
  assert.equal(o.table.rows.length, 5);
  close(o.table.rows.reduce((s, r) => s + r[2], 0), 100, 0.02);
  assert.ok(!o.rows.some((r) => r.label === 'Analysis total'));
  assert.equal(val(FUEL, { c: '65' }, 'Analysis total'), 95);
  fails(FUEL, { c: '80' }, /adds up to 110 %/);
  fails(FUEL, { c: '0', h: '0', s: '0', o: '8' }, /no positive heating value/);
  fails(FUEL, { c: '0', h: '1', o: '60', s: '0', n: '0', ash: '0', moist: '0' }, /no air is required|no positive heating value/);
  assert.equal(val(FUEL, { excess: '0' }, 'Actual air'), val(FUEL, { excess: '0' }, 'Theoretical air'));
});

test('Orsat analysis: excess air from the flue-gas readings', () => {
  close(fuel.orsat({ co2: 12, o2: 6.5, co: 0 }).excess, 43.29, 0.01);
  close(fuel.orsat({ co2: 12, o2: 6.5, co: 0 }).n2, 81.5, 1e-12);
  close(fuel.orsat({ co2: 9.594, o2: 3.837, co: 0 }).excess, 20, 0.3);
  assert.equal(fuel.orsat({ co2: 15, o2: 0, co: 0 }).excess, 0);
  close(fuel.orsat({ co2: 10, o2: 4, co: 1 }).excess, (3.5 / (0.264 * 85 - 3.5)) * 100, 1e-9);
  assert.equal(val(FUEL, { mode: 'orsat' }), 43.29);
  close(val(FUEL, { mode: 'orsat' }, 'Air supplied'), 1.4329, 1e-4);
  assert.equal(val(FUEL, { mode: 'orsat' }, 'Nitrogen by difference'), 81.5);
  assert.match(out(FUEL, { mode: 'orsat' }).rows[3].hint, /within the 21 %/);
  assert.match(out(FUEL, { mode: 'orsat', co2: '18', o2: '6' }).rows[3].hint, /above 21 %/);
  fails(FUEL, { mode: 'orsat', co2: '60', o2: '40' }, /below 100 %/);
  fails(FUEL, { mode: 'orsat', o2: '0', co: '2' }, /short of air/);
  fails(FUEL, { mode: 'orsat', co2: '0', o2: '20.9' }, /no room/);
});

// ---------- IC engine tests ----------

const ENG = 'ic-engine-test-analysis';

test('Morse test: indicated power, friction power and mechanical efficiency', () => {
  const m = engine.morse(20, [14.2, 13.8, 14.6, 14.0]);
  assert.deepEqual(m.ip.map((x) => Math.round(x * 1e9) / 1e9), [5.8, 6.2, 5.4, 6]);
  close(m.total, 23.4, 1e-9);
  close(m.friction, 3.4, 1e-9);
  close(m.mechanical, 20 / 23.4, 1e-12);
  const o = out(ENG, {});
  assert.equal(o.rows[0].label, 'Indicated power, all cylinders');
  assert.equal(o.rows[0].value, 23.4);
  assert.equal(val(ENG, {}, 'Friction power'), 3.4);
  close(val(ENG, {}, 'Mechanical efficiency'), 85.47, 0.01);
  assert.equal(o.table.rows.length, 4);
  assert.deepEqual(o.table.rows[2], [3, 14.6, 5.4]);
  assert.equal(val(ENG, { bpCut: '15; 15\n15,15,15,15' }, 'Indicated power, all cylinders'), 30);
});

test('Morse test refuses inconsistent readings', () => {
  fails(ENG, { bpCut: '14.2' }, /at least 2/);
  fails(ENG, { bpCut: '14.2\nabc' }, /not a number/);
  fails(ENG, { bpCut: '14.2\n20' }, /Cylinder 2.*below the all-cylinder value/);
  fails(ENG, { bpCut: '14.2\n-1' }, /cannot be negative/);
  fails(ENG, { bpCut: '19.9\n19.9' }, /must exceed the brake power/);
  fails(ENG, { bpCut: Array(25).fill('10').join('\n') }, /at most 24/);
});

test('heat balance sheet of the default diesel test', () => {
  const b = engine.heatBalance({ fuel: 6, cv: 44000, bp: 20, mw: 900, dtw: 10, mg: 180, te: 380, ta: 27, cpg: 1.05 });
  close(b.input, 73.333, 1e-3);
  close(b.water, 900 * 4.187 * 10 / 3600, 1e-9);
  close(b.gas, 180 * 1.05 * 353 / 3600, 1e-9);
  close(b.brake + b.water + b.gas + b.rest, b.input, 1e-9);
  const o = out(ENG, { mode: 'heat' });
  close(o.rows[0].value, 73.333, 1e-3);
  close(val(ENG, { mode: 'heat' }, 'Brake thermal efficiency'), 27.27, 0.01);
  assert.equal(o.table.rows.length, 5);
  close(o.table.rows.slice(1).reduce((s, r) => s + r[2], 0), 100, 0.02);
  assert.equal(o.table.rows[0][2], 100);
  const hot = out(ENG, { mode: 'heat', mg: '600' });
  assert.ok(hot.rows[2].value < 0);
  assert.match(hot.rows[2].hint, /recheck/);
  fails(ENG, { mode: 'heat', bp: '80' }, /cannot exceed the heat supplied/);
  fails(ENG, { mode: 'heat', te: '20' }, /below the ambient/);
});

test('air consumption: orifice flow and volumetric efficiency', () => {
  const dp = 1000 * 9.81 * 0.04;
  const rho = 101.3 / (0.287 * 300.15);
  const q = 0.62 * (Math.PI / 4) * 0.025 ** 2 * Math.sqrt((2 * dp) / rho);
  const a = engine.airConsumption({ cd: 0.62, orifice: 25, hw: 40, bore: 85, stroke: 90, cyl: 4, rpm: 3000, twoStroke: false, ta: 27, pa: 101.3, fuel: 6 });
  close(a.volume, q, 1e-9);
  close(a.rho, 1.176, 1e-3);
  close(a.swept, (Math.PI / 4) * 0.085 ** 2 * 0.09 * 4 * 25, 1e-12);
  close(a.mass, q * rho * 3600, 1e-9);
  close(a.ratio, a.mass / 6, 1e-12);
  const two = engine.airConsumption({ cd: 0.62, orifice: 25, hw: 40, bore: 85, stroke: 90, cyl: 4, rpm: 3000, twoStroke: true, ta: 27, pa: 101.3, fuel: 6 });
  close(two.etaV, a.etaV / 2, 1e-12);
  const o = out(ENG, { mode: 'air' });
  assert.equal(o.rows[0].label, 'Volumetric efficiency');
  close(o.rows[0].value, 81.46, 0.01);
  close(val(ENG, { mode: 'air' }, 'Air–fuel ratio'), 29.35, 0.01);
  close(val(ENG, { mode: 'air', strokes: 'two' }), 81.46 / 2, 0.01);
  assert.match(out(ENG, { mode: 'air', dOrifice: '200' }).rows[0].hint, /above 100 %/);
});

// ---------- Welding ----------

const WELD = 'welding-calculator';

test('weld cross-sections', () => {
  close(weld.weldArea({ joint: 'fillet', leg: 6, rein: 15 }), 20.7, 1e-9);
  close(weld.weldArea({ joint: 'fillet', leg: 6, rein: 0 }), 18, 1e-9);
  close(weld.weldArea({ joint: 'vee', t: 10, gap: 0, ang: 90, rein: 0 }), 100, 1e-9);
  close(weld.weldArea({ joint: 'vee', t: 12, gap: 2, ang: 60, rein: 0 }), 24 + 144 * Math.tan(Math.PI / 6), 1e-9);
  close(weld.weldArea({ joint: 'square', t: 12, gap: 2, rein: 15 }), 27.6, 1e-9);
  assert.throws(() => weld.weldArea({ joint: 'square', t: 12, gap: 0, rein: 0 }), /root gap/);
});

test('weld metal and electrode consumption', () => {
  const m = weld.weldMetal({ area: 20.7, length: 10, rho: 7.85, eff: 65, ew: 30 });
  close(m.perMetre, 0.162495, 1e-9);
  close(m.metal, 1.62495, 1e-9);
  close(m.consumable, 1.62495 / 0.65, 1e-9);
  close(m.count, 83.33, 0.01);
  const o = out(WELD, {});
  assert.equal(o.rows[0].label, 'Weld metal, total');
  close(o.rows[0].value, 1.62495, 1e-4);
  close(val(WELD, {}, 'Electrode or wire needed'), 2.5, 1e-3);
  assert.equal(val(WELD, {}, 'Number of electrodes'), 84);
  assert.equal(val(WELD, {}, 'Weld cross-section'), 20.7);
  close(val(WELD, { joint: 'vee' }, 'Weld cross-section'), 1.15 * (24 + 144 * Math.tan(Math.PI / 6)), 1e-3);
  close(val(WELD, { joint: 'square' }, 'Weld cross-section'), 27.6, 1e-9);
  close(val(WELD, { wl: '20' }), 2 * 1.62495, 1e-3);
  fails(WELD, { joint: 'square', gap: '0' }, /root gap/);
});

test('arc heat input and carbon equivalent', () => {
  close(weld.heatInput(0.8, 24, 130, 150), 0.9984, 1e-9);
  close(weld.heatInput(1, 30, 600, 500), 2.16, 1e-9);
  close(weld.carbonEquivalent({ c: 0.2, mn: 1, cr: 0, mo: 0, vn: 0, ni: 0, cu: 0.1 }), 0.2 + 1 / 6 + 0.1 / 15, 1e-12);
  close(weld.carbonEquivalent({ c: 0.25, mn: 1.2, cr: 0.3, mo: 0.1, vn: 0.05, ni: 0.2, cu: 0.2 }), 0.5667, 1e-4);
  assert.match(weld.weldability(0.39), /below 0\.40/);
  assert.match(weld.weldability(0.4), /0\.40 to 0\.45/);
  assert.match(weld.weldability(0.45), /0\.40 to 0\.45/);
  assert.match(weld.weldability(0.46), /above 0\.45/);
  const o = out(WELD, { mode: 'heat' });
  assert.equal(o.rows[0].label, 'Heat input');
  close(o.rows[0].value, 0.9984, 1e-4);
  close(val(WELD, { mode: 'heat' }, 'Net energy per metre of weld'), 998.4, 0.01);
  close(val(WELD, { mode: 'heat' }, 'Arc power'), 3.12, 1e-9);
  close(val(WELD, { mode: 'heat' }, 'Carbon equivalent (IIW)'), 0.3733, 1e-4);
  close(val(WELD, { mode: 'heat', proc: 'tig' }), 0.9984 * 0.75, 1e-4);
  close(val(WELD, { mode: 'heat', proc: 'sub' }), 0.9984 * 1.25, 1e-4);
  assert.match(out(WELD, { mode: 'heat', c: '0.3', cr: '0.5' }).rows[3].hint, /above 0\.45/);
});

// ---------- Shaft design ----------

const SHAFT = 'shaft-design-asme';
const LOAD = { M: 600, T: 477.5, F: 0, km: 1.5, kt: 1, tau: 30, k: 0 };

test('ASME code shaft: the textbook defaults', () => {
  close(shaft.shaftTorque(15, 300), 477.5, 1e-9);
  const m = shaft.equivalentMoments(600, 477.5, 1.5, 1);
  close(m.te, 1018.83, 0.01);
  close(m.me, (900 + m.te) / 2, 1e-9);
  const d = shaft.designDiameter(LOAD);
  close(d, 55.72, 0.01);
  close(d ** 3, (16 * m.te * 1000) / (Math.PI * 30), 1e-6);
  assert.deepEqual(shaft.standardDiameter(d), { size: 60, listed: true });
  close(shaft.maxShear({ ...LOAD, d: 60 }), 24.02, 0.01);
  close(shaft.maxShear({ ...LOAD, d }), 30, 1e-9);
});

test('ASME code shaft: hollow section, axial load and twist', () => {
  const solid = shaft.designDiameter(LOAD);
  close(shaft.designDiameter({ ...LOAD, k: 0.5 }), solid / Math.cbrt(1 - 0.5 ** 4), 1e-9);
  for (const k of [0, 0.5]) {
    const F = 20000;
    const d = shaft.designDiameter({ ...LOAD, k, F });
    assert.ok(d > shaft.designDiameter({ ...LOAD, k }));
    const lhs = d ** 3 * (1 - k ** 4);
    const rhs = (16 / (Math.PI * 30)) * Math.hypot(1.5 * 600e3 + (F * d * (1 + k * k)) / 8, 477.5e3);
    close(lhs, rhs, 1e-6 * rhs);
    close(shaft.maxShear({ ...LOAD, k, F, d }), 30, 1e-9);
  }
  close(shaft.twistAngle({ T: 477.5, len: 1, g: 80, d: 60, k: 0 }), 0.2688, 1e-4);
  close(shaft.twistAngle({ T: 477.5, len: 2, g: 80, d: 60, k: 0 }), 0.5376, 1e-3);
  const stiff = shaft.stiffDiameter({ T: 477.5, g: 80, k: 0 });
  close(stiff, 61.1, 0.05);
  close(shaft.twistAngle({ T: 477.5, len: 1, g: 80, d: stiff, k: 0 }), 0.25, 1e-9);
  assert.ok(shaft.twistAngle({ T: 477.5, len: 1, g: 80, d: 60, k: 0.5 }) > 0.2688);
});

test('standard shaft diameters', () => {
  assert.equal(shaft.STANDARD_DIAMETERS.length, 24);
  assert.ok(shaft.STANDARD_DIAMETERS.every((s, i, a) => i === 0 || s > a[i - 1]));
  assert.deepEqual(shaft.standardDiameter(15), { size: 15, listed: true });
  assert.deepEqual(shaft.standardDiameter(15.01), { size: 16, listed: true });
  assert.deepEqual(shaft.standardDiameter(60), { size: 60, listed: true });
  assert.deepEqual(shaft.standardDiameter(120), { size: 120, listed: true });
  assert.deepEqual(shaft.standardDiameter(121), { size: 130, listed: false });
  assert.deepEqual(shaft.standardDiameter(3), { size: 15, listed: true });
});

test('shaft design tool: design mode', () => {
  const o = out(SHAFT, {});
  assert.equal(o.rows[0].label, 'Shaft diameter required');
  close(o.rows[0].value, 55.72, 0.01);
  assert.equal(val(SHAFT, {}, 'Next standard diameter'), 60);
  close(val(SHAFT, {}, 'Torque T'), 477.5, 1e-9);
  close(val(SHAFT, {}, 'Equivalent twisting moment Te'), 1018.83, 0.01);
  close(val(SHAFT, {}, 'Equivalent bending moment Me'), 959.41, 0.01);
  close(val(SHAFT, {}, 'Angle of twist over the length'), 0.2688, 1e-4);
  assert.match(o.rows.find((r) => r.label === 'Angle of twist over the length').hint, /above the 0\.25 °\/m.*61\.1 mm/);
  assert.equal(o.rows.find((r) => r.label === 'Shaft diameter required').hint, 'at 30 MPa allowable shear stress');
  close(val(SHAFT, { keyway: '' }), 50.6, 0.05);
  close(val(SHAFT, { torque: '1000' }, 'Torque T'), 1000, 1e-9);
  assert.ok(val(SHAFT, { torque: '1000' }) > 55.72);
  assert.ok(val(SHAFT, { axial: '20000' }) > 55.72);
});

test('shaft design tool: hollow shaft, big shaft and check mode', () => {
  const hollow = out(SHAFT, { k: '0.5' });
  assert.equal(hollow.rows[0].label, 'Outer diameter required');
  close(hollow.rows[0].value, 55.72 / Math.cbrt(0.9375), 0.01);
  assert.equal(hollow.rows.find((r) => r.label === 'Hollow shaft, outer / inner diameter').value, '60 / 30 mm');
  assert.ok(!out(SHAFT, {}).rows.some((r) => /Hollow/.test(r.label)));
  const big = out(SHAFT, { power: '900' });
  assert.equal(big.rows[1].hint, 'above the preferred list: the next 10 mm');
  const safe = out(SHAFT, { mode: 'check' });
  assert.equal(safe.rows[0].label, 'Maximum shear stress');
  close(safe.rows[0].value, 24.02, 0.01);
  assert.equal(val(SHAFT, { mode: 'check' }, 'Allowable shear stress'), 30);
  close(val(SHAFT, { mode: 'check' }, 'Factor against the allowable stress'), 1.249, 1e-3);
  assert.equal(val(SHAFT, { mode: 'check' }, 'Verdict'), 'Safe by the ASME code equation');
  assert.match(val(SHAFT, { mode: 'check', dGiven: '45' }, 'Verdict'), /Not safe/);
  assert.equal(val(SHAFT, { mode: 'check', keyway: '' }, 'Allowable shear stress'), 40);
  close(val(SHAFT, { mode: 'check', dGiven: '40' }, 'Angle of twist over the length'), shaft.twistAngle({ T: 477.5, len: 1, g: 80, d: 40, k: 0 }), 1e-3);
});
