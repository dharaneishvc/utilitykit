import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engineering-structures.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import {
  GRADES, xuMaxRatio, steelStress, tauC, tauCMax, designFlexure, checkFlexure, stirrups, barOptions, bestBars, development, bendAnchorage,
} from '../../site/src/lib/engineering-structures-rcc.js';
import { mixDesign, assumedSd, durability } from '../../site/src/lib/engineering-structures-mix.js';
import { parseParts, sectionProps, MAX_PARTS } from '../../site/src/lib/engineering-structures-section.js';
import { cutLength, unitWeight } from '../../site/src/lib/engineering-structures-bars.js';

const tool = (id) => tools.find((t) => t.id === id);
const calc = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (out, label) => out.rows.find((r) => r.label === label);
const val = (out, label) => row(out, label)?.value;
const near = (actual, expected, tol, what = '') => assert.ok(Math.abs(actual - expected) <= tol, `${what} expected ${expected} ± ${tol}, got ${actual}`);

const IDS = ['rcc-beam-design-is456', 'development-length-lap-is456', 'concrete-mix-design-is10262', 'composite-section-properties', 'failure-theories-fos', 'bar-bending-schedule', 'far-fsi-plot-calculator'];

test('structures pack: ids, groups and descriptions', () => {
  assert.deepEqual(tools.map((t) => t.id), IDS);
  for (const t of tools) {
    assert.ok(CATEGORY_BY_ID.engineering.topics.includes(t.group), `${t.id}: group "${t.group}" is not a topic of engineering`);
    assert.ok(t.desc.length <= 140, `${t.id}: description has ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: keywords`);
  }
});

// ---------- IS 456 helpers ----------

test('xu,max/d reproduces the Fig. 23 note (0.53, 0.48, 0.46)', () => {
  near(xuMaxRatio(250), 0.53, 0.005);
  near(xuMaxRatio(415), 0.48, 0.005);
  near(xuMaxRatio(500), 0.46, 0.005);
});

test('steel stress follows the Fig. 23 curves (SP 16 values of fsc)', () => {
  near(steelStress(415, 0.00144), 288.7, 1); // the table strains are rounded to three digits
  near(steelStress(415, 0.0038), 360.9, 0.2);
  near(steelStress(500, 0.00277), 413, 0.3);
  near(steelStress(500, 0.00417), 434.8, 0.2);
  assert.equal(steelStress(415, 0.01), 415 / 1.15);
  assert.equal(steelStress(415, -0.001), 0);
  near(steelStress(250, 0.0005), 100, 1e-9);
  near(steelStress(250, 0.005), 250 / 1.15, 1e-9);
  // d'/d = 0.05, 0.10, 0.15, 0.20 at the limiting neutral axis (SP 16 Table F)
  const fsc = (fy, k) => steelStress(fy, 0.0035 * (1 - k / xuMaxRatio(fy)));
  [[0.05, 355], [0.1, 352], [0.15, 342], [0.2, 329]].forEach(([k, f]) => near(fsc(415, k), f, 1.2, `Fe415 d'/d ${k}`));
  [[0.05, 424], [0.1, 412], [0.15, 395], [0.2, 370]].forEach(([k, f]) => near(fsc(500, k), f, 1.2, `Fe500 d'/d ${k}`));
});

test('closed form of τc reproduces IS 456 Table 19 and Table 20 values', () => {
  const pt = [0.15, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];
  const table = {
    20: [0.28, 0.36, 0.48, 0.56, 0.62, 0.67, 0.72, 0.75, 0.79, 0.81, 0.82, 0.82, 0.82],
    25: [0.29, 0.36, 0.49, 0.57, 0.64, 0.7, 0.74, 0.78, 0.82, 0.85, 0.88, 0.9, 0.92],
    30: [0.29, 0.37, 0.5, 0.59, 0.66, 0.71, 0.76, 0.8, 0.84, 0.88, 0.91, 0.94, 0.96],
    35: [0.29, 0.37, 0.5, 0.59, 0.67, 0.73, 0.78, 0.82, 0.86, 0.9, 0.93, 0.96, 0.99],
    40: [0.3, 0.38, 0.51, 0.6, 0.68, 0.74, 0.79, 0.84, 0.88, 0.92, 0.95, 0.98, 1.01],
  };
  for (const g of GRADES) pt.forEach((p, i) => near(tauC(g, p), table[g][i], 0.01, `M${g} pt ${p}`));
  assert.equal(tauC(25, 0.01), tauC(25, 0.15));
  assert.equal(tauC(25, 5), tauC(25, 3));
  assert.deepEqual(GRADES.map(tauCMax), [2.8, 3.1, 3.5, 3.7, 4]);
});

test('singly reinforced design: M25, Fe500, 230 x 450, Mu 150 kN·m', () => {
  const s = { b: 230, bf: 0, df: 0, d: 450, dc: 50, fck: 25, fy: 500, xuMax: xuMaxRatio(500) * 450 };
  const r = designFlexure(s, 150e6);
  assert.equal(r.doubly, false);
  near(r.muLim / 1e6, 154.5, 0.1);
  near(r.ast, 935.3, 0.5); // 936 with the rounded 4.6 of the SP 16 chart formula
  const c = checkFlexure(s, r.ast, 0);
  near(c.mu / 1e6, 150, 0.01);
  near(c.xu, (0.87 * 500 * r.ast) / (0.36 * 25 * 230), 0.5);
});

test('doubly reinforced design matches a hand calculation and round-trips', () => {
  const s = { b: 230, bf: 0, df: 0, d: 450, dc: 50, fck: 25, fy: 415, xuMax: xuMaxRatio(415) * 450 };
  const r = designFlexure(s, 200e6);
  assert.equal(r.doubly, true);
  near(r.muLim / 1e6, 160.4, 0.1);
  near(r.fsc, 350, 0.5);
  near(r.asc, 292, 1);
  near(r.ast, 1510.2, 1);
  const c = checkFlexure(s, r.ast, r.asc);
  near(c.mu / 1e6, 200, 0.05);
  assert.throws(() => designFlexure({ ...s, dc: 250 }, 200e6), /not smaller than xu,max/);
});

test('T-beam: flange in compression and neutral axis in the web', () => {
  const t = { b: 230, bf: 600, df: 100, d: 450, dc: 50, fck: 25, fy: 415, xuMax: xuMaxRatio(415) * 450 };
  const c = checkFlexure(t, 1943.4, 0);
  near(c.xu, 160, 0.1);
  near(c.mu / 1e6, 277, 0.1); // hand calculation with yf = 0.15xu + 0.65Df = 89 mm
  near(designFlexure(t, 277e6).ast, 1943.4, 1);
  const shallow = { ...t, bf: 1000, df: 120 }; // xu stays inside the flange, so it acts as a 1000 mm wide rectangle
  const r = designFlexure(shallow, 150e6);
  near(r.ast, 957.6, 1);
  assert.ok(r.xu < 120);
});

test('over-reinforced check is capped at Mu,lim', () => {
  const s = { b: 230, bf: 0, df: 0, d: 450, dc: 50, fck: 25, fy: 500, xuMax: xuMaxRatio(500) * 450 };
  const c = checkFlexure(s, 3000, 0);
  assert.equal(c.over, true);
  near(c.mu / 1e6, c.muLim / 1e6, 1e-9);
});

test('stirrup design: Vus, spacing limits and τc,max', () => {
  const a = { vu: 100000, b: 230, d: 450, fck: 25, pt: 0.9037, fy: 415, asv: 100.53 };
  const r = stirrups(a);
  near(r.tv, 0.966, 0.001);
  near(r.tc, 0.617, 0.005);
  near(r.needed, 452.5, 1);
  assert.equal(r.max, 300);
  assert.equal(r.adopted, 300);
  assert.equal(stirrups({ ...a, vu: 40000 }).needed, null);
  assert.equal(stirrups({ ...a, vu: 600000 }).over, true);
  assert.equal(stirrups({ ...a, fy: 500 }).needed, r.needed); // fy of stirrups is limited to 415
  assert.equal(stirrups({ ...a, vu: 220000 }).adopted % 5, 0);
});

test('bar choice picks the least excess area', () => {
  const best = bestBars(barOptions(936));
  assert.deepEqual([best.n, best.dia], [3, 20]);
  assert.equal(barOptions(100).find((o) => o.dia === 10).n, 2);
  assert.ok(barOptions(1e6).length === 0);
  assert.equal(bestBars([]), null);
});

test('development and lap length: IS 456 cl. 26.2', () => {
  const d = development({ phi: 16, fck: 25, fy: 500, deformed: true, ratio: 1 });
  near(d.tension, 2.24, 1e-9);
  near(d.ld, 776.8, 0.1);
  near(d.ldc, 621.4, 0.1);
  near(d.lapDirect, 1553.6, 0.1);
  assert.equal(d.straightLap, 240);
  near(development({ phi: 1, fck: 20, fy: 415, deformed: true, ratio: 1 }).ld, 47, 0.02); // the familiar 47φ
  near(development({ phi: 20, fck: 20, fy: 250, deformed: false, ratio: 1 }).ld, (20 * 0.87 * 250) / (4 * 1.2), 1e-9);
  assert.equal(development({ phi: 8, fck: 40, fy: 250, deformed: true, ratio: 1 }).lapFlexure, 240); // 30φ governs
  assert.deepEqual([0, 45, 90, 135, 180, 270].map((a) => bendAnchorage(a, 10)), [0, 40, 80, 120, 160, 160]);
});

// ---------- rcc-beam-design-is456 ----------

test('rcc-beam-design-is456: defaults match the worked values', () => {
  const out = calc('rcc-beam-design-is456');
  near(val(out, 'Tension steel Ast required'), 935.3, 0.5);
  assert.equal(val(out, 'Section type'), 'Singly reinforced');
  assert.equal(val(out, 'Bars for Ast'), '3-20 mm = 942 mm²');
  near(val(out, 'Limiting depth of neutral axis xu,max/d'), 0.456, 0.001);
  near(val(out, 'Limiting moment Mu,lim'), 154.5, 0.1);
  near(val(out, 'Nominal shear stress τv'), 0.966, 0.001);
  near(val(out, 'Design shear strength τc'), 0.617, 0.005);
  near(val(out, 'Stirrup spacing needed for strength'), 452.5, 1);
  assert.equal(val(out, 'Stirrups to adopt'), '2L-8 mm @ 300 mm c/c');
  assert.equal(val(out, 'Steel limits'), '176 to 4600 mm²');
  assert.equal(out.table.rows.length, 5);
  assert.ok(!row(out, 'Warning'));
});

test('rcc-beam-design-is456: doubly reinforced design and warnings', () => {
  const out = calc('rcc-beam-design-is456', { fy: '415', mu: '200' });
  assert.equal(val(out, 'Section type'), 'Doubly reinforced');
  near(val(out, 'Compression steel Asc'), 292, 1);
  near(val(out, 'Tension steel Ast required'), 1510.2, 1);
  assert.ok(val(out, 'Bars for Asc'));
  const tiny = calc('rcc-beam-design-is456', { mu: '1' });
  near(val(tiny, 'Tension steel Ast required'), 175.95, 0.01);
  assert.match(row(tiny, 'Tension steel Ast required').hint, /minimum steel governs/);
  const hot = calc('rcc-beam-design-is456', { vu: '600' });
  assert.match(val(hot, 'Warning'), /τc,max/);
  assert.ok(!row(hot, 'Stirrups to adopt'));
  const heavy = calc('rcc-beam-design-is456', { mu: '3000', b: '300', d: '300' });
  assert.ok(out.rows.every((r) => r.label !== 'Warning'));
  assert.ok(heavy.rows.some((r) => r.label === 'Warning' && /0\.04bD/.test(r.value)));
});

test('rcc-beam-design-is456: check mode', () => {
  const out = calc('rcc-beam-design-is456', { mode: 'check' });
  near(val(out, 'Moment capacity Mu'), 150.8, 0.2);
  assert.equal(val(out, 'Section type'), 'Under-reinforced');
  assert.match(row(out, 'Moment capacity Mu').hint, /^Safe/);
  const weak = calc('rcc-beam-design-is456', { mode: 'check', mu: '200' });
  assert.match(val(weak, 'Warning'), /more than the capacity/);
  const over = calc('rcc-beam-design-is456', { mode: 'check', ast: '3000' });
  assert.equal(val(over, 'Section type'), 'Over-reinforced');
  near(val(over, 'Moment capacity Mu'), 154.5, 0.1);
  const thin = calc('rcc-beam-design-is456', { mode: 'check', ast: '100' });
  assert.ok(thin.rows.some((r) => r.label === 'Warning' && /minimum/.test(r.value)));
  const doubly = calc('rcc-beam-design-is456', { mode: 'check', fy: '415', ast: '1510', asc: '292' });
  assert.equal(val(doubly, 'Section type'), 'Doubly reinforced');
  near(val(doubly, 'Moment capacity Mu'), 200, 0.5);
});

test('rcc-beam-design-is456: T-beam and input rules', () => {
  const tee = calc('rcc-beam-design-is456', { bf: '1000', df: '120', fy: '415' });
  near(val(tee, 'Tension steel Ast required'), 957.6, 1);
  assert.equal(run(tool('rcc-beam-design-is456'), { bf: '1000' }).ok, false);
  assert.match(run(tool('rcc-beam-design-is456'), { bf: '100', df: '100' }).error, /at least the web width/);
  assert.match(run(tool('rcc-beam-design-is456'), { bf: '1000', df: '450' }).error, /less than the effective depth/);
  assert.match(run(tool('rcc-beam-design-is456'), { mode: 'check', ast: '' }).error, /Enter the tension steel/);
  assert.match(run(tool('rcc-beam-design-is456'), { dc: '450' }).error, /smaller than the effective depth/);
});

// ---------- development-length-lap-is456 ----------

test('development-length-lap-is456: defaults and table', () => {
  const out = calc('development-length-lap-is456');
  near(val(out, 'Development length Ld (tension)'), 776.8, 0.1);
  near(val(out, 'Design bond stress τbd in tension'), 2.24, 1e-9);
  near(val(out, 'Development length in compression Ldc'), 621.4, 0.1);
  near(val(out, 'Lap length in direct tension'), 1553.6, 0.1);
  assert.equal(val(out, 'Anchorage value of the bend or hook'), 128);
  near(val(out, 'Straight length still needed beyond it'), 648.8, 0.1);
  assert.equal(out.table.rows.length, 5);
  near(out.table.rows[0][2], 47, 0.05); // M20, Fe415
  near(out.table.rows[1][3], 48.5, 0.05); // M25, Fe500
});

test('development-length-lap-is456: plain bars, hooks, lap factors and warnings', () => {
  const plain = calc('development-length-lap-is456', { barType: 'plain', fy: '250', bend: '180', phi: '20' });
  near(val(plain, 'Development length Ld (tension)'), (20 * 0.87 * 250) / (4 * 1.4), 0.05);
  assert.equal(val(plain, 'Anchorage value of the bend or hook'), 320);
  const lap = calc('development-length-lap-is456', { lapFactor: '1.4' });
  near(val(lap, 'Lap length in flexural tension'), 776.8 * 1.4, 0.2);
  near(val(lap, 'Lap length in compression'), 621.4, 0.1);
  const none = calc('development-length-lap-is456', { bend: '0', barType: 'plain' });
  assert.ok(!row(none, 'Anchorage value of the bend or hook'));
  assert.match(val(none, 'Warning'), /end hooks/);
  assert.match(val(calc('development-length-lap-is456', { phi: '40' }), 'Warning'), /over 36 mm/);
  near(val(calc('development-length-lap-is456', { stressRatio: '0.5' }), 'Development length Ld (tension)'), 388.4, 0.1);
});

// ---------- concrete-mix-design-is10262 ----------

const MIX = {
  grade: 30, sd: null, exposure: 'moderate', member: 'rc', size: 20, slump: 100, shape: 'angular', zone: 'II', wc: 0.45,
  spPct: 1, spRed: 20, pump: false, sgCement: 3.15, sgFa: 2.64, sgCa: 2.74, sgSp: 1.145, freeFa: 0, freeCa: 0,
};

test('mix design reproduces the worked example of IS 10262:2009 Annex A (M40, severe, pumped)', () => {
  const m = mixDesign({ ...MIX, grade: 40, exposure: 'severe', wc: 0.4, spPct: 2, spRed: 29, pump: true, zone: 'I', sgFa: 2.74 });
  near(m.target, 48.25, 1e-9);
  near(m.water, 140, 0.05);
  near(m.cement, 350, 0.1);
  near(m.sp, 7, 0.01);
  assert.equal(m.fraction, 0.56);
  near(m.fine, 896, 1);
  near(m.coarse, 1140, 1);
  assert.equal(m.limit.cement, 320);
});

test('mix design: defaults (M30, 20 mm, 100 mm slump, Zone II, w/c 0.45, 1 % superplasticiser)', () => {
  const m = mixDesign(MIX);
  near(m.target, 38.25, 1e-9);
  near(m.water, 186 * 1.06 * 0.8, 1e-9);
  near(m.cement, 350.5, 0.05);
  near(m.sp, 3.505, 0.001);
  assert.equal(m.fraction, 0.63);
  near(m.fine, 711.1, 0.2);
  near(m.coarse, 1256.6, 0.2);
  near(m.vCement + m.vWater + m.vSp + m.vFine + m.vCoarse, 1, 1e-12);
  assert.equal(m.density, m.cement + m.water + m.sp + m.fine + m.coarse);
});

test('mix design: Table 1, Table 5 and Table 6 values', () => {
  assert.deepEqual([10, 15, 20, 25, 30, 50].map(assumedSd), [3.5, 3.5, 4, 4, 5, 5]);
  const rc = ['mild', 'moderate', 'severe', 'very-severe', 'extreme'].map((e) => durability(e, 'rc', 20));
  assert.deepEqual(rc.map((l) => [l.wc, l.cement, l.grade]), [[0.55, 300, 20], [0.5, 300, 25], [0.45, 320, 30], [0.45, 340, 35], [0.4, 360, 40]]);
  const pcc = ['mild', 'moderate', 'severe', 'very-severe', 'extreme'].map((e) => durability(e, 'pcc', 20));
  assert.deepEqual(pcc.map((l) => [l.wc, l.cement, l.grade]), [[0.6, 220, 0], [0.6, 240, 15], [0.5, 250, 20], [0.45, 260, 20], [0.4, 280, 25]]);
  assert.deepEqual([10, 20, 40].map((s) => durability('moderate', 'rc', s).cement), [340, 300, 270]);
});

test('mix design: water corrections for shape, slump and admixture', () => {
  const w = (o) => mixDesign({ ...MIX, spPct: 0, ...o }).water;
  near(w({ slump: 50 }), 186, 1e-9);
  near(w({ slump: 25 }), 186, 1e-9);
  near(w({ slump: 75 }), 186 * 1.03, 1e-9);
  near(w({ slump: 200 }), 186 * 1.18, 1e-9);
  near(w({ slump: 50, shape: 'sub-angular' }), 176, 1e-9);
  near(w({ slump: 50, shape: 'crushed' }), 166, 1e-9);
  near(w({ slump: 50, shape: 'rounded' }), 161, 1e-9);
  near(w({ slump: 50, size: 10 }), 208, 1e-9);
  near(w({ slump: 50, size: 40 }), 165, 1e-9);
  near(mixDesign({ ...MIX, spRed: 25 }).water, 186 * 1.06 * 0.75, 1e-9);
  near(mixDesign({ ...MIX, spPct: 0, spRed: 25 }).water, 186 * 1.06, 1e-9); // no dose, no reduction
});

test('mix design: coarse aggregate fraction by size, zone and w/c', () => {
  const f = (o) => mixDesign({ ...MIX, wc: 0.5, exposure: 'moderate', ...o }).fraction;
  assert.deepEqual(['IV', 'III', 'II', 'I'].map((z) => f({ zone: z, size: 10 })), [0.5, 0.48, 0.46, 0.44]);
  assert.deepEqual(['IV', 'III', 'II', 'I'].map((z) => f({ zone: z, size: 20 })), [0.66, 0.64, 0.62, 0.6]);
  assert.deepEqual(['IV', 'III', 'II', 'I'].map((z) => f({ zone: z, size: 40 })), [0.75, 0.73, 0.71, 0.69]);
  assert.equal(f({ wc: 0.4 }), 0.64);
  assert.equal(f({ wc: 0.55, exposure: 'mild' }), 0.61);
  assert.equal(f({ pump: true }), 0.56); // 0.62 × 0.9 = 0.558
});

test('mix design: w/c limit, minimum cement and moisture correction', () => {
  const limited = mixDesign({ ...MIX, exposure: 'severe', wc: 0.6 });
  assert.equal(limited.wcAdopted, 0.45);
  near(limited.cement, limited.water / 0.45, 1e-9);
  assert.equal(mixDesign({ ...MIX, wc: null }).wcAdopted, 0.5);
  const lean = mixDesign({ ...MIX, size: 40, shape: 'rounded', slump: 50, spRed: 35, wc: 0.6, exposure: 'mild' });
  assert.equal(lean.cement, 270); // IS 456 Table 5 minimum 300 less 30 kg for 40 mm
  near(lean.wc, lean.water / 270, 1e-12);
  const wet = mixDesign({ ...MIX, freeFa: 2, freeCa: 1 });
  near(wet.fineField, wet.fine * 1.02, 1e-9);
  near(wet.coarseField, wet.coarse * 1.01, 1e-9);
  near(wet.waterField, wet.water - wet.fine * 0.02 - wet.coarse * 0.01, 1e-9);
  const dry = mixDesign({ ...MIX, freeFa: -1, freeCa: -0.5 });
  assert.ok(dry.waterField > dry.water);
  assert.throws(() => mixDesign({ ...MIX, freeFa: 20, freeCa: 10 }), /more than the mixing water/);
  near(mixDesign({ ...MIX, sd: 4 }).target, 36.6, 1e-9);
});

test('concrete-mix-design-is10262: defaults, table and warnings', () => {
  const out = calc('concrete-mix-design-is10262');
  assert.equal(out.rows[0].value, '1 : 2.03 : 3.59');
  near(val(out, 'Target mean strength f′ck'), 38.25, 1e-9);
  near(val(out, 'Water'), 157.7, 0.05);
  near(val(out, 'Cement'), 350.5, 0.05);
  near(val(out, 'Cement bags (50 kg) per m³'), 7.01, 0.01);
  assert.equal(out.table.rows.length, 6);
  near(out.table.rows[5][2], 1, 1e-9);
  assert.ok(!row(out, 'Warning'));
  const rich = calc('concrete-mix-design-is10262', { grade: '50', exposure: 'extreme', wc: '0.3' });
  assert.match(val(rich, 'Warning'), /above 450 kg\/m³/);
  const weak = calc('concrete-mix-design-is10262', { grade: '20', exposure: 'severe' });
  assert.match(val(weak, 'Warning'), /at least M30/);
  assert.ok(!row(calc('concrete-mix-design-is10262', { member: 'pcc', grade: '20', exposure: 'mild' }), 'Warning'));
  const example = calc('concrete-mix-design-is10262', { grade: '40', exposure: 'severe', wc: '0.4', spPct: '2', spRed: '29', pump: '1', zone: 'I', sgFa: '2.74' });
  assert.equal(example.rows[0].value, '1 : 2.56 : 3.26');
  assert.match(row(example, 'Free water-cement ratio').hint, /limit for severe exposure: 0\.45/);
  assert.match(run(tool('concrete-mix-design-is10262'), { freeFa: '20', freeCa: '10' }).error, /free moisture/);
});

// ---------- composite-section-properties ----------

const props = (text) => sectionProps(parseParts(text));

test('section parts: syntax, holes and errors', () => {
  const parts = parseParts('R, 100, 50, 0, 0\n-C 20 20 10 10\n\n  t; 30; 40; 1; 2\n− R, 5, 5, 0, 0\n- T, 5, 5, 0, 0');
  assert.deepEqual(parts.map((p) => [p.type, p.hole]), [['R', false], ['C', true], ['T', false], ['R', true], ['T', true]]);
  assert.deepEqual(parts[2], { type: 'T', hole: false, b: 30, h: 40, x: 1, y: 2 });
  assert.deepEqual(parseParts('C, 8, 3, 4')[0], { type: 'C', hole: false, b: 8, h: 8, x: 3, y: 4 });
  assert.deepEqual(parseParts('C, 8, 99, 3, 4')[0].h, 99);
  assert.throws(() => parseParts('X, 1, 1, 0, 0'), /Line 1: start with R/);
  assert.throws(() => parseParts('R, 1, 1, 0'), /Line 1: write the part as/);
  assert.throws(() => parseParts('R, 1, 1, 0, 0, 5'), /Line 1: write the part as/);
  assert.throws(() => parseParts('R, 1, 1, 0, 0\nR, a, 1, 0, 0'), /Line 2: write the part as/);
  assert.throws(() => parseParts('R, 0, 1, 0, 0'), /greater than zero/);
  assert.throws(() => parseParts('T, 5, -2, 0, 0'), /greater than zero/);
  assert.doesNotThrow(() => parseParts('C, 5, 0, 0, 0'));
  assert.throws(() => parseParts('  \n '), /at least one part/);
  assert.throws(() => parseParts('R, 1, 1, 0, 0\n'.repeat(MAX_PARTS + 1)), /at most 50 parts/);
});

test('section properties: standard shapes', () => {
  const r = props('R, 200, 300, 10, 20');
  near(r.area, 60000, 1e-6);
  near(r.xc, 110, 1e-9);
  near(r.yc, 170, 1e-9);
  near(r.ixx, (200 * 300 ** 3) / 12, 1e-3);
  near(r.iyy, (300 * 200 ** 3) / 12, 1e-3);
  assert.equal(r.symmetric, true);
  near(r.top, 150, 1e-9);
  const c = props('C, 100, 0, 0, 0');
  near(c.area, (Math.PI * 100 ** 2) / 4, 1e-6);
  near(c.ixx, (Math.PI * 100 ** 4) / 64, 1e-3);
  near(c.rx, 25, 1e-9);
  const t = props('T, 300, 450, 0, 0');
  near(t.area, 67500, 1e-6);
  near(t.yc, 150, 1e-9);
  near(t.ixx, (300 * 450 ** 3) / 36, 1e-3);
  near(t.iyy, (450 * 300 ** 3) / 48, 1e-3);
  near(t.top, 300, 1e-9);
  near(t.bottom, 150, 1e-9);
});

test('section properties: T-section from the spec', () => {
  const s = props('R, 1000, 120, 0, 380\nR, 230, 380, 385, 0');
  near(s.area, 207400, 1e-6);
  near(s.yc, 334.6, 0.05);
  near(s.xc, 500, 1e-9);
  near(s.ixx / 1e9, 4.356, 0.0005);
  near(s.ixx / s.top / 1e6, 26.35, 0.005);
  near(s.ixx / s.bottom / 1e6, 13.02, 0.005);
  near(s.iyy, (120 * 1000 ** 3) / 12 + (380 * 230 ** 3) / 12, 1e-3);
});

test('section properties: holes, parallel axis and principal axes', () => {
  const ring = props('R, 200, 100, 0, 0\n-C, 50, 50, 75, 25');
  near(ring.area, 20000 - (Math.PI * 50 ** 2) / 4, 1e-6);
  near(ring.ixx, (200 * 100 ** 3) / 12 - (Math.PI * 50 ** 4) / 64, 1e-3);
  const off = props('R, 200, 100, 0, 0\n-C, 50, 10, 25');
  near(off.xc, (20000 * 100 - ((Math.PI * 50 ** 2) / 4) * 35) / off.area, 1e-9);
  assert.equal(off.symmetric, true);
  assert.throws(() => props('R, 10, 10, 0, 0\n-R, 20, 20, 0, 0'), /remove all of the section/);
  assert.throws(() => props('R, 10, 10, 0, 0\n-R, 5, 5, 8, 8'), /do not lie inside/);
  // L-section 100 x 10 with a 90 x 10 leg: principal axes at 45 degrees
  const l = props('R, 100, 10, 0, 0\nR, 10, 90, 0, 10');
  near(l.xc, 28.684, 0.001);
  near(l.ixx, 1.80004e6, 50);
  near(l.ixy, -1.06579e6, 50);
  near(l.angle, 45, 1e-9);
  near(l.i1 + l.i2, l.ixx + l.iyy, 1e-3);
  near(l.i1 * l.i2, l.ixx * l.iyy - l.ixy ** 2, 1e3);
  near(l.i1, 2.8658e6, 100);
  near(props('R, 100, 10, 0, 0\nR, 10, 90, 90, 10').angle, -45, 1e-9);
  assert.equal(l.symmetric, false);
  // symmetric sections: the I1 axis is the one with the larger second moment
  assert.equal(props('R, 10, 100, 0, 0').angle, 0);
  assert.equal(props('R, 100, 10, 0, 0').angle, 90);
});

test('composite-section-properties: defaults, units and errors', () => {
  const out = calc('composite-section-properties');
  near(val(out, 'Total area A'), 207400, 1e-6);
  near(val(out, 'Centroid ȳ from the origin'), 334.65, 0.01);
  near(val(out, 'Section modulus Zt (top fibre)') / 1e6, 26.35, 0.005);
  assert.equal(row(out, 'Total area A').unit, 'mm²');
  assert.ok(!row(out, 'Principal moment I1 (maximum)'));
  assert.equal(out.table.rows.length, 3);
  assert.equal(out.table.rows[2][0], 'Total');
  near(out.table.rows[2][4] + out.table.rows[2][5], val(out, 'Second moment of area Ixx'), 1);
  const inch = calc('composite-section-properties', { unit: 'in', parts: 'R, 2, 6, 0, 0\n-C, 1, 0.5, 2.5' });
  assert.equal(row(inch, 'Second moment of area Ixx').unit, 'in⁴');
  const tilted = calc('composite-section-properties', { parts: 'R, 100, 10, 0, 0\nR, 10, 90, 0, 10' });
  near(val(tilted, 'Angle of the I1 axis from the x-axis'), 45, 1e-9);
  assert.match(tilted.table.rows[0][0], /^1\. Rectangle 100 × 10$/);
  assert.match(calc('composite-section-properties', { parts: 'R, 10, 10, 0, 0\n-C, 4, 0, 3, 3' }).table.rows[1][0], /^2\. Hole: Circle ⌀4$/);
  assert.match(run(tool('composite-section-properties'), { parts: 'Z, 1, 1, 0, 0' }).error, /Line 1/);
});

// ---------- Failure theories ----------

const theoryRow = (out, start) => out.table.rows.find((r) => r[0].includes(start));

test('failure theories: the plane-stress defaults give σ1 87.08, σ3 −47.08, Tresca n 1.86 and von Mises 117.9 MPa (n 2.12)', () => {
  const out = calc('failure-theories-fos');
  near(val(out, 'Principal stress σ1'), 87.08, 0.005);
  near(val(out, 'Principal stress σ2'), 0, 1e-12);
  near(val(out, 'Principal stress σ3'), -47.08, 0.005);
  near(val(out, 'Maximum shear stress τmax'), 67.08, 0.005);
  near(theoryRow(out, 'Tresca')[3], 1.86, 0.005);
  near(theoryRow(out, 'von Mises')[1], 117.9, 0.05);
  near(theoryRow(out, 'von Mises')[3], 2.12, 0.005);
  near(val(out, 'Governing factor of safety'), 1.86, 0.005);
  assert.equal(row(out, 'Governing factor of safety').hint, 'Maximum shear stress (Tresca)');
  assert.equal(val(out, 'Result'), 'Safe');
  assert.equal(out.table.rows.length, 5);
});

test('failure theories: von Mises matches the plane-stress closed form and Tresca is never the less cautious one', () => {
  for (const [sx, sy, txy] of [[80, -40, 30], [100, 100, 0], [-60, 20, 45], [0, 0, 80], [150, -150, 0], [-90, -30, 10]]) {
    const out = calc('failure-theories-fos', { sx, sy, txy });
    near(theoryRow(out, 'von Mises')[1], Math.sqrt(sx * sx - sx * sy + sy * sy + 3 * txy * txy), 0.006);
    assert.ok(theoryRow(out, 'Tresca')[3] <= theoryRow(out, 'von Mises')[3] + 0.006, `${sx}, ${sy}, ${txy}`);
  }
});

test('failure theories: principal stresses in any order, a hydrostatic state, a failing state and a brittle material', () => {
  const p = calc('failure-theories-fos', { state: 'principal', p1: 0, p2: 120, p3: 40 });
  near(val(p, 'Principal stress σ1'), 120, 1e-12);
  near(theoryRow(p, 'Tresca')[3], 250 / 120, 0.006);
  const hydro = calc('failure-theories-fos', { state: 'principal', p1: 100, p2: 100, p3: 100 });
  assert.equal(theoryRow(hydro, 'Tresca')[3], '∞');
  assert.equal(theoryRow(hydro, 'von Mises')[3], '∞');
  near(val(hydro, 'Governing factor of safety'), 250 / Math.sqrt(12000), 1e-9);
  const fails = calc('failure-theories-fos', { sx: 300, sy: 0, txy: 0 });
  assert.equal(val(fails, 'Result'), 'Fails');
  assert.match(row(fails, 'Result').hint, /Tresca/);
  const brittle = calc('failure-theories-fos', { state: 'principal', p1: 100, p2: 0, p3: -50, material: 'brittle' });
  assert.equal(brittle.table.rows.length, 2);
  near(theoryRow(brittle, 'Coulomb-Mohr')[3], 3, 0.006);
  near(val(brittle, 'Governing factor of safety'), 3, 1e-9);
  const squeezed = calc('failure-theories-fos', { state: 'principal', p1: -10, p2: -20, p3: -120, material: 'brittle' });
  near(theoryRow(squeezed, 'Coulomb-Mohr')[3], 5, 0.006); // both compressive: Suc / |σ3|
});

test('failure theories: fields of the other mode may be blank, the needed ones are asked for and zero stress has no limit', () => {
  calc('failure-theories-fos', { p1: '', p2: '', p3: '', sut: '', suc: '' });
  calc('failure-theories-fos', { material: 'brittle', sy0: '', nu: '' });
  const error = (raw) => run(tool('failure-theories-fos'), raw).error;
  assert.match(error({ sx: '' }), /Enter σx/);
  assert.match(error({ state: 'principal', p3: '' }), /Enter σ3/);
  assert.match(error({ sy0: '' }), /Enter the yield strength/);
  assert.match(error({ material: 'brittle', suc: '' }), /Enter the ultimate compressive strength/);
  assert.ok(error({ sy0: 0 }));
  const zero = calc('failure-theories-fos', { sx: 0, sy: 0, txy: 0 });
  assert.equal(val(zero, 'Governing factor of safety'), 'No limit');
  assert.equal(val(zero, 'Result'), 'Safe');
});

// ---------- Bar bending schedule ----------

test('bar bending schedule: the defaults give a 1256 mm stirrup, a 6336 mm crank bar and 64.1 kg of steel', () => {
  const out = calc('bar-bending-schedule');
  const by = Object.fromEntries(out.table.rows.map((r) => [r[0], r]));
  assert.deepEqual(by.B4.slice(0, 4), ['B4', 'ST', 8, 40]);
  near(by.B4[4], 1256, 1e-9);
  near(by.B2[4], 6336, 1e-9);
  near(by.B1[4], 6000, 1e-9);
  near(by.B1[6], 256 / 162.2, 5e-5);
  near(val(out, 'Total steel before wastage'), 64.09, 0.01);
  near(val(out, 'Total steel with wastage'), 64.09 * 1.03, 0.02);
  near(val(out, '8 mm bars') + val(out, '12 mm bars') + val(out, '16 mm bars'), val(out, 'Total steel before wastage'), 1e-9);
  assert.ok(!row(out, 'Steel per m³ of concrete'));
  near(val(calc('bar-bending-schedule', { concVol: 0.5 }), 'Steel per m³ of concrete'), 64.09 / 0.5, 0.05);
});

test('bar bending schedule: every shape, editable allowances and the ring', () => {
  const k = { hookAllow: 9, stirHook: 10, bend90: 2, crankK: 0.42 };
  const len = (shape, d, a, b) => cutLength({ shape, d, a, b }, k);
  near(len('S', 12, 3000), 3000, 1e-9);
  near(len('H', 12, 3000), 3000 + 2 * 9 * 12, 1e-9);
  near(len('L', 16, 2000, 300), 2000 + 300 - 2 * 16, 1e-9);
  near(len('U', 10, 600, 400), 600 + 800 - 2 * 2 * 10, 1e-9);
  near(len('C', 16, 6000, 400), 6336, 1e-9);
  near(len('ST', 8, 180, 400), 1256, 1e-9);
  near(len('R', 8, 300), Math.PI * 292 + 2 * 10 * 8, 1e-9);
  const custom = calc('bar-bending-schedule', { bars: 'S1, st, 10, 1, 1, 200, 300', stirHook: 6, bend90: 1.5 });
  near(custom.table.rows[0][4], 2 * 500 + 2 * 6 * 10 - 4 * 1.5 * 10, 0.05);
  near(unitWeight(10), 100 / 162.2, 1e-12);
  const members = calc('bar-bending-schedule', { bars: 'C1, S, 20, 4, 12, 3000' });
  assert.equal(members.table.rows[0][3], 48);
});

test('bar bending schedule: bad lines are explained with their line number', () => {
  const error = (bars) => {
    const r = run(tool('bar-bending-schedule'), { bars });
    assert.equal(r.ok, false, bars);
    return r.error;
  };
  assert.match(error('B1, X, 16, 2, 1, 6000'), /^Line 1: the shape "X" is not one of S, H, L, U, C, ST, R/);
  assert.match(error('B1, ST, 8, 40, 1, 180'), /^Line 1: a rectangular stirrup needs B/);
  assert.match(error('B1, S, 16, 2, 1, 6000\nB2, S, 0, 2, 1, 6000'), /^Line 2: the bar diameter/);
  assert.match(error('B1, S, 16, 2.5, 1, 6000'), /nos per member must be a whole number/);
  assert.match(error('B1, S, 16'), /write mark, shape/);
  assert.match(error('B1, L, 50, 1, 1, 10, 10'), /allowances are longer than the bar/);
  assert.match(error('R1, R, 10, 1, 1, 8'), /ring diameter A must be larger/);
  assert.match(error(Array.from({ length: 61 }, (_, i) => `M${i}, S, 8, 1, 1, 1000`).join('\n')), /at most 60 bars/);
  assert.equal(run(tool('bar-bending-schedule'), { bars: '' }).ok, false);
});

// ---------- FAR / FSI ----------

test('FAR calculator: the defaults give 900 m² built up, a 360 m² footprint and 2 full floors plus a partial floor of 180 m²', () => {
  const out = calc('far-fsi-plot-calculator');
  near(val(out, 'Plot area'), 600, 1e-9);
  near(val(out, 'Permissible built-up area'), 900, 1e-9);
  near(val(out, 'Footprint allowed by ground coverage'), 360, 1e-9);
  near(val(out, 'Envelope inside the setbacks'), 408, 1e-9);
  near(val(out, 'Footprint to build'), 360, 1e-9);
  assert.equal(val(out, 'Floors possible'), '2 full floors plus a partial floor of 180 m²');
  near(val(out, 'Ground coverage used'), 60, 1e-9);
  near(val(out, 'Open space left'), 40, 1e-9);
  assert.equal(row(out, 'Plot area').hint, '6458.3 sq ft · 717.6 sq yd (gaj)');
  assert.equal(row(out, 'Footprint to build').hint, 'Set by the ground-coverage limit');
  assert.equal(val(out, 'FAR used'), undefined);
});

test('FAR calculator: setbacks that govern, exempt area, whole and fractional floors, feet and the FAR balance', () => {
  const tight = calc('far-fsi-plot-calculator', { plotL: 10, plotW: 10, cov: 100, far: 2, front: 3, rear: 3, side1: 2, side2: 2 });
  near(val(tight, 'Envelope inside the setbacks'), 24, 1e-9);
  near(val(tight, 'Footprint to build'), 24, 1e-9);
  assert.match(row(tight, 'Footprint to build').hint, /^Set by the setbacks/);
  assert.equal(val(tight, 'Floors possible'), '8 full floors plus a partial floor of 8 m²');
  near(val(calc('far-fsi-plot-calculator', { exempt: 20 }), 'Permissible built-up area'), 1125, 1e-9);
  const flat = { plotL: 10, plotW: 10, front: 0, rear: 0, side1: 0, side2: 0 };
  assert.equal(val(calc('far-fsi-plot-calculator', { ...flat, far: 2, cov: 50 }), 'Floors possible'), '4 full floors');
  assert.equal(val(calc('far-fsi-plot-calculator', { ...flat, far: 1, cov: 100 }), 'Floors possible'), '1 full floor');
  assert.equal(val(calc('far-fsi-plot-calculator', { ...flat, far: 0.3, cov: 100 }), 'Floors possible'), 'Less than one full floor: 30 m² on the footprint');
  const feet = calc('far-fsi-plot-calculator', { unit: 'ft', plotL: 100, plotW: 50, far: 1.75, cov: 50, front: 10, rear: 10, side1: 5, side2: 5 });
  assert.equal(row(feet, 'Plot area').unit, 'sq ft');
  near(val(feet, 'Permissible built-up area'), 8750, 1e-9);
  assert.equal(row(feet, 'Plot area').hint, '464.52 m² · 555.56 sq yd (gaj)');
  const used = calc('far-fsi-plot-calculator', { built: 600 });
  near(val(used, 'FAR used'), 1, 1e-12);
  near(val(used, 'Balance built-up area under FAR'), 300, 1e-9);
  const over = calc('far-fsi-plot-calculator', { built: 1000 });
  near(val(over, 'Balance built-up area under FAR'), -100, 1e-9);
  assert.match(row(over, 'Balance built-up area under FAR').hint, /above the FAR limit/);
});

test('FAR calculator: setbacks that leave no room and out-of-range limits are reported', () => {
  const error = (raw) => {
    const r = run(tool('far-fsi-plot-calculator'), raw);
    assert.equal(r.ok, false, JSON.stringify(raw));
    return r.error;
  };
  assert.match(error({ front: 15, rear: 15 }), /front and rear setbacks \(30\) leave no depth on a plot 30 long/);
  assert.match(error({ side1: 10, side2: 10 }), /side setbacks \(20\) leave no width on a plot 20 wide/);
  for (const raw of [{ cov: 0 }, { cov: 101 }, { far: 0 }, { exempt: 60 }, { plotL: 0 }, { front: -1 }]) error(raw);
});
