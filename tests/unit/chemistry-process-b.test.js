import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/chemistry-process-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import * as dry from '../../site/src/lib/chemistry-process-b-drying.js';
import * as rx from '../../site/src/lib/chemistry-process-b-reactor.js';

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

const DRY = 'moisture-content-drying';
const RX = 'reactor-design-cstr-pfr';
const BASE = { ws: 100, x1: 0.4, xc: 0.2, x2: 0.05, xeq: 0.02, rc: 1.5, area: 8 };

test('both tools sit in the Chemical process engineering topic with tidy metadata', () => {
  const topics = CATEGORY_BY_ID.chemistry.topics;
  assert.deepEqual(tools.map((t) => t.id).sort(), [DRY, RX].sort());
  for (const t of tools) {
    assert.equal(t.group, 'Chemical process engineering');
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a chemistry topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.ok(t.note && t.formula, `${t.id}: note and formula are needed`);
  }
});

// ---------- Moisture and drying library ----------

test('wet and dry basis conversions agree and round-trip', () => {
  close(dry.bases(25, 'wet').dry, 100 / 3, 1e-12);
  assert.deepEqual(dry.bases(100, 'dry'), { wet: 50, dry: 100 });
  assert.deepEqual(dry.bases(0, 'wet'), { wet: 0, dry: 0 });
  close(dry.bases(99, 'wet').dry, 9900, 1e-9);
  for (const wb of [1, 12.5, 20, 50, 80, 95]) close(dry.bases(dry.bases(wb, 'wet').dry, 'dry').wet, wb, 1e-9);
  assert.throws(() => dry.bases(100, 'wet'), /below 100/);
  assert.throws(() => dry.bases(120, 'wet'), /below 100/);
  close(dry.solidFraction(25, 'wet'), 0.75, 1e-12);
  close(dry.solidFraction(100, 'dry'), 0.5, 1e-12);
});

test('mass after drying or wetting: 1000 kg from 25 % to 12 %, paddy and wetting cases', () => {
  const a = dry.massChange(1000, 25, 12, 'wet');
  close(a.w2, 852.2727, 1e-3);
  close(a.removed, 147.7273, 1e-3);
  close(a.solid, 750, 1e-9);
  const b = dry.massChange(1000, 100 / 3, (12 / 88) * 100, 'dry');
  close(b.w2, a.w2, 1e-6);
  close(dry.massChange(1000, 20, 14, 'wet').w2, 1000 * 80 / 86, 1e-9);
  const wetting = dry.massChange(1000, 10, 15, 'wet');
  close(wetting.w2, 1058.8235, 1e-3);
  assert.ok(wetting.removed < 0);
  close(dry.massChange(500, 18, 18, 'wet').removed, 0, 1e-9);
  assert.throws(() => dry.massChange(1000, 25, 100, 'wet'), /below 100/);
});

test('drying times: spec defaults and the Geankoplis worked example (399 kg, 18.58 m², 1.51 kg/m²·h)', () => {
  const t = dry.dryingTime(BASE);
  close(t.constant, 100 * 0.2 / 12, 1e-12);
  close(t.falling, 1.5 * Math.log(6), 1e-12);
  close(t.total, 4.3543, 1e-4);
  close(t.water, 35, 1e-9);
  const g = { ws: 399, xc: 0.195, xeq: 0, rc: 1.51, area: 18.58 };
  close(dry.dryingTime({ ...g, x1: 0.38, x2: 0.25 }).total, 1.849, 5e-4);
  const both = dry.dryingTime({ ...g, x1: 0.38, x2: 0.04 });
  close(both.constant, 2.631, 5e-4);
  close(both.falling, 4.393, 5e-4);
  assert.equal(dry.dryingTime({ ...BASE, x2: 0.2 }).falling, 0);
  assert.equal(dry.dryingTime({ ...BASE, x1: 0.15 }).constant, 0);
});

test('drying time matches a numerical integral of Ws/A ∫ dX/R for every case', () => {
  const integral = ({ ws, x1, xc, x2, xeq, rc, area }) => {
    const n = 200000;
    const h = (x1 - x2) / n;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const x = x2 + (i + 0.5) * h;
      sum += h / (x >= xc ? rc : (rc * (x - xeq)) / (xc - xeq));
    }
    return (ws / area) * sum;
  };
  for (const over of [{}, { x1: 0.15 }, { x2: 0.3 }, { x2: 0.2 }, { x1: 0.9, xeq: 0 }, { xeq: 0.1, x2: 0.12 }]) {
    const c = { ...BASE, ...over };
    rel(dry.dryingTime(c).total, integral(c), 1e-6);
  }
});

test('drying time input checks', () => {
  assert.throws(() => dry.dryingTime({ ...BASE, xeq: 0.2 }), /below the critical/);
  assert.throws(() => dry.dryingTime({ ...BASE, xeq: 0.3 }), /below the critical/);
  assert.throws(() => dry.dryingTime({ ...BASE, x2: 0.02 }), /above the equilibrium/);
  assert.throws(() => dry.dryingTime({ ...BASE, x2: 0.4 }), /below the initial/);
  assert.throws(() => dry.dryingTime({ ...BASE, x2: 0.5 }), /below the initial/);
});

test('clock text and regain', () => {
  assert.equal(dry.clock(4.35431), '4 h 21 min');
  assert.equal(dry.clock(0.5), '0 h 30 min');
  assert.equal(dry.clock(1.9999), '2 h 0 min');
  const r = dry.regain({ wet: 108.5, dry: 100, comm: 8.5 });
  close(r.regain, 8.5, 1e-9);
  close(r.moisture, 8.5 / 1.085, 1e-9);
  close(r.commercial, 108.5, 1e-9);
  close(r.moisture, dry.bases(r.regain, 'dry').wet, 1e-9);
  assert.equal(dry.regain({ wet: 100, dry: 100, comm: 0 }).regain, 0);
  assert.throws(() => dry.regain({ wet: 90, dry: 100, comm: 8.5 }), /cannot be less/);
});

// ---------- Moisture and drying tool ----------

test('wet ↔ dry basis mode', () => {
  const l = (label, v = {}) => val(DRY, { mode: 'basis', ...v }, label);
  rel(l('Moisture content, dry basis'), 33.333, 1e-4);
  assert.equal(l('Moisture content, wet basis (as entered)'), 25);
  rel(l('Water per kg of dry solid'), 0.33333, 1e-4);
  assert.equal(l('Water per kg of wet material'), 0.25);
  assert.equal(l('Dry solid per kg of wet material'), 0.75);
  assert.equal(out(DRY, { mode: 'basis' }).rows[0].label, 'Moisture content, dry basis');
  assert.equal(l('Moisture content, wet basis', { basis: 'dry', m1: '100' }), 50);
  assert.equal(l('Water per kg of dry solid', { basis: 'dry', m1: '100' }), 1);
  assert.equal(l('Moisture content, dry basis', { m1: '0' }), 0);
  fails(DRY, { mode: 'basis', m1: '100' }, /below 100/);
  fails(DRY, { mode: 'basis', m1: '-1' });
  assert.ok(run(tool(DRY), { mode: 'basis', m1: '99.9' }).ok);
});

test('mass after drying or wetting mode: 852.3 kg left and 147.7 kg of water out', () => {
  const l = (label, v = {}) => val(DRY, { mode: 'mass', ...v }, label);
  rel(l('Final mass'), 852.27, 1e-5);
  rel(l('Water removed'), 147.73, 1e-4);
  assert.equal(l('Dry solid (unchanged)'), 750);
  assert.equal(l('Water in the starting mass'), 250);
  rel(l('Water in the final mass'), 102.27, 1e-4);
  assert.equal(out(DRY, { mode: 'mass' }).rows[0].label, 'Final mass');
  rel(l('Final mass', { basis: 'dry', m1: '33.3333333', m2: '13.6363636' }), 852.27, 1e-5);
  rel(l('Water to add', { m1: '10', m2: '15' }), 58.82, 1e-4);
  rel(l('Final mass', { m1: '10', m2: '15' }), 1058.82, 1e-5);
  assert.ok(!out(DRY, { mode: 'mass', m1: '10', m2: '15' }).rows.some((r) => r.label === 'Water removed'));
  assert.equal(l('Water removed', { m2: '25' }), 0);
  fails(DRY, { mode: 'mass', m2: '100' }, /below 100/);
  fails(DRY, { mode: 'mass', w1: '0' });
});

test('drying time mode: 1.67 h constant-rate plus 2.69 h falling-rate gives 4.35 h', () => {
  const l = (label, v = {}) => val(DRY, { mode: 'time', ...v }, label);
  rel(l('Total drying time'), 4.3543, 1e-4);
  rel(l('Constant-rate period'), 1.6667, 1e-4);
  rel(l('Falling-rate period'), 2.6876, 1e-4);
  assert.equal(l('Water to evaporate'), 35);
  assert.equal(out(DRY, { mode: 'time' }).rows[0].hint, '4 h 21 min');
  assert.equal(out(DRY, { mode: 'time' }).note, undefined);
  assert.match(out(DRY, { mode: 'time', x1: '0.1' }).note, /only in the falling-rate/);
  assert.match(out(DRY, { mode: 'time', x2: '0.3' }).note, /all the drying is in the constant-rate/);
  assert.equal(l('Falling-rate period', { x2: '0.3' }), 0);
  rel(l('Total drying time', { area: '16' }), 4.3543 / 2, 1e-4);
  fails(DRY, { mode: 'time', xeq: '0.2' }, /below the critical/);
  fails(DRY, { mode: 'time', x2: '0.02' }, /above the equilibrium/);
  fails(DRY, { mode: 'time', x2: '0.5' }, /below the initial/);
});

test('regain and commercial weight mode', () => {
  const l = (label, v = {}) => val(DRY, { mode: 'regain', ...v }, label);
  assert.equal(l('Moisture regain R'), 8.5);
  rel(l('Moisture content (wet basis)'), 7.8341, 1e-4);
  assert.equal(l('Commercial weight of the sample'), 108.5);
  assert.equal(l('Commercial weight less the weighed mass'), 0);
  assert.equal(l('Correction factor for the lot'), 1);
  assert.equal(out(DRY, { mode: 'regain' }).rows[0].label, 'Moisture regain R');
  const wetter = { wet: '110' };
  assert.equal(l('Moisture regain R', wetter), 10);
  assert.equal(l('Commercial weight less the weighed mass', wetter), -1.5);
  rel(l('Correction factor for the lot', wetter), 108.5 / 110, 1e-5);
  assert.equal(l('Commercial weight of the sample', { regainComm: '0' }), 100);
  fails(DRY, { mode: 'regain', wet: '90' }, /cannot be less/);
});

// ---------- Reactor library ----------

test('first-order volumes from the spec: PFR 160.9 L, CSTR 400 L', () => {
  close(10 * rx.pfrTau(1, 0.1, 1, 0.8), 160.9438, 1e-3);
  close(10 * rx.cstrTau(1, 0.1, 1, 0.8), 400, 1e-9);
  close(10 * rx.pfrTau(2, 0.1, 1, 0.8), 400, 1e-9);
  close(10 * rx.cstrTau(2, 0.1, 1, 0.8), 2000, 1e-9);
  assert.equal(rx.pfrTau(0, 0.1, 1, 0.8), rx.cstrTau(0, 0.1, 1, 0.8));
  close(rx.pfrTau(0, 0.1, 2, 0.5), 10, 1e-12);
  close(rx.pfrTau(2, 0.5, 4, 0.5), 0.5 / (0.5 * 4 * 0.5), 1e-12);
});

test('conversion functions invert the space-time functions', () => {
  for (const order of [0, 1, 2]) {
    for (let x = 0.1; x < 0.96; x += 0.05) {
      close(rx.pfrConversion(order, 0.3, 2, rx.pfrTau(order, 0.3, 2, x)), x, 1e-12);
      close(rx.cstrConversion(order, 0.3, 2, rx.cstrTau(order, 0.3, 2, x)), x, 1e-12);
    }
  }
  close(rx.pfrConversion(1, 0.1, 1, 10), 1 - Math.exp(-1), 1e-12);
  close(rx.cstrConversion(1, 0.1, 1, 10), 0.5, 1e-12);
  close(rx.pfrConversion(2, 0.1, 1, 10), 0.5, 1e-12);
  close(rx.cstrConversion(2, 0.1, 1, 10), (3 - Math.sqrt(5)) / 2, 1e-12);
  assert.equal(rx.pfrConversion(0, 0.1, 1, 10), 1);
  assert.equal(rx.cstrConversion(0, 0.1, 1, 50), 1);
  close(rx.cstrConversion(0, 0.1, 2, 10), 0.5, 1e-12);
});

test('conversions stay accurate for tiny and huge Damköhler numbers', () => {
  for (const order of [1, 2]) {
    rel(rx.cstrConversion(order, 1e-12, 1, 1), 1e-12, 1e-9);
    rel(rx.pfrConversion(order, 1e-12, 1, 1), 1e-12, 1e-9);
    assert.ok(rx.cstrConversion(order, 1e12, 1, 1) <= 1);
    assert.ok(rx.pfrConversion(order, 1e12, 1, 1) <= 1);
  }
});

test('equal CSTRs in series: Levenspiel first-order values at X = 0.9 and the PFR limit', () => {
  close(rx.seriesTau(1, 1, 1, 0.9, 1), 9, 1e-9);
  close(2 * rx.seriesTau(1, 1, 1, 0.9, 2), 2 * (Math.sqrt(10) - 1), 1e-9);
  close(2 * rx.seriesTau(1, 1, 1, 0.9, 2), 4.3246, 1e-4);
  close(3 * rx.seriesTau(1, 1, 1, 0.9, 3), 3.4633, 1e-4);
  close(30 * rx.seriesTau(1, 0.1, 1, 0.8, 3) / 10, 21.299, 1e-3);
  for (const order of [1, 2]) {
    let before = rx.cstrTau(order, 0.4, 1.5, 0.9);
    for (let n = 2; n <= 20; n++) {
      const total = n * rx.seriesTau(order, 0.4, 1.5, 0.9, n);
      assert.ok(total < before, `order ${order}: ${n} tanks should need less volume than ${n - 1}`);
      assert.ok(total > rx.pfrTau(order, 0.4, 1.5, 0.9), `order ${order}: ${n} tanks cannot beat a PFR`);
      before = total;
    }
  }
  close(rx.seriesTau(0, 0.1, 1, 0.8, 4) * 4, rx.pfrTau(0, 0.1, 1, 0.8), 1e-12);
});

test('second-order series is solved tank by tank and checked against back-substitution', () => {
  // N = 2, X = 0.8, cA0 = 1: τ satisfies c0 = T + 2aT² + 2a²T³ + a³T⁴ with T = 0.2 and a = kτ
  const tau = rx.seriesTau(2, 0.1, 1, 0.8, 2);
  const [a, T] = [0.1 * tau, 0.2];
  close(T + 2 * a * T ** 2 + 2 * a ** 2 * T ** 3 + a ** 3 * T ** 4, 1, 1e-12);
  close(10 * tau * 2, 881.24, 0.01);
  const left = rx.seriesLeft(2, 0.1, 1, tau, 2);
  close(left[1], 0.2, 1e-12);
  // each tank obeys the CSTR balance c_in = c_out + kτ·c_out²
  close(left[0] + a * left[0] ** 2, 1, 1e-12);
  close(left[1] + a * left[1] ** 2, left[0], 1e-12);
  for (const n of [3, 7, 20]) {
    const t = rx.seriesTau(2, 0.25, 3, 0.95, n);
    close(rx.seriesLeft(2, 0.25, 3, t, n)[n - 1], 0.05, 1e-12);
  }
});

test('series profiles: geometric for first order, linear for zero order', () => {
  const left = rx.seriesLeft(1, 0.1, 1, 7.1, 3);
  close(left[0], 1 / 1.71, 1e-12);
  close(left[2], 1 / 1.71 ** 3, 1e-12);
  const close0 = (u) => Number(u.toFixed(12));
  assert.deepEqual(rx.seriesLeft(0, 0.1, 1, 2, 3).map(close0), [0.8, 0.6, 0.4]);
  assert.deepEqual(rx.seriesLeft(0, 0.1, 1, 6, 3).map(close0), [0.4, 0, 0]);
  assert.equal(rx.seriesLeft(1, 0.1, 1, 5, 20).length, 20);
});

// ---------- Reactor tool ----------

test('volume mode with the defaults: PFR 160.9 L, CSTR 400 L, ratio 2.49', () => {
  const l = (label, v = {}) => val(RX, { mode: 'volume', ...v }, label);
  rel(l('PFR volume'), 160.94, 1e-4);
  assert.equal(l('CSTR volume'), 400);
  rel(l('CSTR ÷ PFR volume ratio'), 2.4853, 1e-4);
  rel(l('PFR space time τ'), 16.094, 1e-4);
  assert.equal(l('CSTR space time τ'), 40);
  assert.equal(out(RX, {}).rows[0].label, 'PFR volume');
  const { table } = out(RX, {});
  assert.equal(table.rows.length, 18);
  assert.equal(table.rows[0][0], 0.1);
  assert.equal(table.rows[17][0], 0.95);
  assert.deepEqual(table.rows.map((r) => r[0]), table.rows.map((r) => r[0]).slice().sort((a, b) => a - b));
  for (let i = 1; i < table.rows.length; i++) {
    assert.ok(table.rows[i][1] > table.rows[i - 1][1] && table.rows[i][3] > table.rows[i - 1][3]);
  }
  const at80 = table.rows[14];
  assert.equal(at80[0], 0.8);
  rel(at80[1], (10 / 0.1) * Math.log(1 / (1 - 0.8)), 1e-4);
  assert.equal(at80[2], 400);
});

test('volume mode for zero and second order', () => {
  assert.equal(val(RX, { order: '0' }, 'PFR volume'), 80);
  assert.equal(val(RX, { order: '0' }, 'CSTR volume'), 80);
  assert.equal(val(RX, { order: '0' }, 'CSTR ÷ PFR volume ratio'), 1);
  assert.equal(val(RX, { order: '2' }, 'PFR volume'), 400);
  assert.equal(val(RX, { order: '2' }, 'CSTR volume'), 2000);
  assert.equal(val(RX, { order: '2' }, 'CSTR ÷ PFR volume ratio'), 5);
  assert.equal(val(RX, { order: '2', ca0: '2' }, 'PFR volume'), 200);
  assert.equal(val(RX, { order: '9' }, 'CSTR volume'), 400);
});

test('series mode: three CSTRs need 213.0 L, with a tank-by-tank profile', () => {
  const l = (label, v = {}) => val(RX, { mode: 'series', ...v }, label);
  const o = out(RX, { mode: 'series' });
  assert.equal(o.rows[0].label, 'Total volume of 3 CSTRs in series');
  rel(o.rows[0].value, 212.99, 1e-4);
  rel(l('Volume of each tank'), 70.998, 1e-4);
  rel(l('Space time of each tank'), 7.0998, 1e-4);
  assert.equal(l('One CSTR for the same conversion'), 400);
  rel(l('PFR for the same conversion'), 160.94, 1e-4);
  rel(l('Volume saved against one CSTR'), 46.75, 1e-3);
  assert.equal(o.table.rows.length, 3);
  assert.deepEqual(o.table.rows.map((r) => r[0]), [1, 2, 3]);
  close(o.table.rows[2][1], 0.8, 1e-9);
  close(o.table.rows[2][2], 0.2, 1e-9);
  rel(o.table.rows[0][1], 0.70998 / 1.70998, 1e-4);
  rel(o.table.rows[2][3], 212.99, 1e-4);
  assert.equal(out(RX, { mode: 'series', tanks: '1' }).rows[0].label, 'Total volume of 1 CSTR in series');
  assert.equal(l('Total volume of 1 CSTR in series', { tanks: '1' }), 400);
  assert.equal(l('Volume saved against one CSTR', { tanks: '1' }), 0);
  rel(val(RX, { mode: 'series', order: '2', tanks: '2' }, 'Total volume of 2 CSTRs in series'), 881.24, 1e-4);
  const second = out(RX, { mode: 'series', order: '2', tanks: '2' }).table.rows;
  rel(second[0][1], 0.62375, 1e-4);
  assert.equal(second[1][1], 0.8);
  assert.equal(val(RX, { mode: 'series', order: '0' }, 'Total volume of 3 CSTRs in series'), 80);
  assert.equal(out(RX, { mode: 'series', tanks: '20', order: '2' }).table.rows.length, 20);
});

test('given-volume mode: τ = 10 min with k = 0.1 per minute', () => {
  const l = (label, v = {}) => val(RX, { mode: 'conversion', ...v }, label);
  rel(l('Conversion in the PFR'), 0.63212, 1e-4);
  assert.equal(l('Conversion in one CSTR'), 0.5);
  rel(l('Conversion in 3 CSTRs in series'), 0.578125, 1e-5);
  assert.equal(l('Space time τ'), 10);
  assert.equal(out(RX, { mode: 'conversion' }).rows[0].label, 'Conversion in the PFR');
  assert.equal(out(RX, { mode: 'conversion' }).table.rows.length, 18);
  assert.equal(l('Conversion in the PFR', { order: '2' }), 0.5);
  rel(l('Conversion in one CSTR', { order: '2' }), 0.38197, 1e-4);
  const zero = out(RX, { mode: 'conversion', order: '0' }).rows;
  assert.equal(zero[0].value, 1);
  assert.match(zero[0].hint, /uses the reactant up/);
  rel(l('Conversion in the PFR', { order: '0', vGiven: '40' }), 0.4, 1e-9);
  assert.equal(l('Conversion in 1 CSTR in series', { tanks: '1' }), 0.5);
  assert.ok(l('Conversion in the PFR', { tanks: '20' }) > l('Conversion in 20 CSTRs in series', { tanks: '20' }));
  assert.ok(l('Conversion in 20 CSTRs in series', { tanks: '20' }) > l('Conversion in 2 CSTRs in series', { tanks: '2' }));
  assert.ok(l('Conversion in 2 CSTRs in series', { tanks: '2' }) > l('Conversion in one CSTR'));
});

test('given volume and target conversion are consistent in every mode and order', () => {
  for (const order of ['1', '2']) {
    const v = val(RX, { mode: 'volume', order, k: '0.37', ca0: '1.6', v0: '25', xa: '0.7' }, 'PFR volume');
    rel(val(RX, { mode: 'conversion', order, k: '0.37', ca0: '1.6', v0: '25', vGiven: String(v) }, 'Conversion in the PFR'), 0.7, 1e-4);
    const c = val(RX, { mode: 'volume', order, k: '0.37', ca0: '1.6', v0: '25', xa: '0.7' }, 'CSTR volume');
    rel(val(RX, { mode: 'conversion', order, k: '0.37', ca0: '1.6', v0: '25', vGiven: String(c) }, 'Conversion in one CSTR'), 0.7, 1e-4);
    const s = val(RX, { mode: 'series', order, k: '0.37', ca0: '1.6', v0: '25', xa: '0.7', tanks: '4' }, 'Total volume of 4 CSTRs in series');
    rel(val(RX, { mode: 'conversion', order, k: '0.37', ca0: '1.6', v0: '25', vGiven: String(s), tanks: '4' }, 'Conversion in 4 CSTRs in series'), 0.7, 1e-4);
  }
});

test('reactor input limits', () => {
  fails(RX, { xa: '1' }, /at most 0.999/);
  fails(RX, { xa: '0' }, /at least 0.01/);
  fails(RX, { tanks: '21' }, /at most 20/);
  fails(RX, { tanks: '0' }, /at least 1/);
  fails(RX, { tanks: '2.5' }, /whole number/);
  fails(RX, { k: '0' }, /greater than 0/);
  fails(RX, { v0: '-1' });
  fails(RX, { mode: 'conversion', vGiven: '0' }, /greater than 0/);
  assert.ok(run(tool(RX), { xa: '0.999', order: '2', mode: 'series', tanks: '20' }).ok);
});
