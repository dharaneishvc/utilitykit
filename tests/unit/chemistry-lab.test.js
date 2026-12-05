import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { molarMass } from '../../site/src/lib/chemistry-formula.js';
import { calibrate, parseStandards, parseResponses, equationText } from '../../site/src/lib/chemistry-analytical.js';
import { BUFFERS, bufferRecipe, protonLadder, subscripts, indicatorFor, titrationPH, titrationCurve, STRONG_ACID, STRONG_BASE } from '../../site/src/lib/chemistry-acidbase.js';
import { crystalField } from '../../site/src/lib/chemistry-crystal-field.js';
import { ANTOINE, MMHG_PER_KPA, antoinePressure, antoineTemperature, clausiusPressure, clausiusTemperature, clausiusEnthalpy } from '../../site/src/lib/chemistry-vapour.js';

const tools = await loadTools({ cats: ['chemistry'], strict: true });
const IDS = ['calibration-curve', 'chromatography-metrics', 'buffer-recipe', 'titration-curve', 'crystal-field-cfse', 'concentrated-reagent-dilution', 'vapour-pressure-temperature', 'kjeldahl-protein'];
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const rows = (id, v) => out(id, v).rows;
const val = (id, v, label) => {
  const r = label ? rows(id, v).find((x) => x.label === label) : rows(id, v)[0];
  assert.ok(r, `${id}: no row "${label}"`);
  return r.value;
};
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);

test('the eight pack tools are registered in the agreed topics with tidy metadata', () => {
  const groups = {
    'calibration-curve': 'Analytical chemistry', 'chromatography-metrics': 'Analytical chemistry', 'kjeldahl-protein': 'Analytical chemistry',
    'buffer-recipe': 'Acids and bases', 'titration-curve': 'Acids and bases', 'crystal-field-cfse': 'Bonding and molecular structure',
    'concentrated-reagent-dilution': 'Concentration and dilution', 'vapour-pressure-temperature': 'States of matter',
  };
  const topics = CATEGORIES.find((c) => c.id === 'chemistry').topics;
  assert.deepEqual(IDS.slice().sort(), Object.keys(groups).sort());
  for (const id of IDS) {
    const t = tool(id);
    assert.equal(t.group, groups[id], id);
    assert.ok(topics.includes(t.group), `${id}: "${t.group}" is not a chemistry topic`);
    assert.ok(t.desc.length <= 140, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
    assert.ok(t.note, `${id}: a note is needed`);
  }
});

// ---------- Calibration curve ----------

const ANSCOMBE = [[10, 8.04], [8, 6.95], [13, 7.58], [9, 8.81], [11, 8.33], [14, 9.96], [6, 7.24], [4, 4.26], [12, 10.84], [7, 4.82], [5, 5.68]];
const ANSCOMBE_TEXT = ANSCOMBE.map(([x, y]) => `${x}, ${y}`).join('\n');

test('calibration fit reproduces the textbook regression of Anscombe set I', () => {
  const c = calibrate(ANSCOMBE);
  close(c.slope, 0.5000909, 1e-6);
  close(c.intercept, 3.0000909, 1e-6);
  close(c.r2, 0.6665425, 1e-6);
  close(c.sd, 1.2366033, 1e-6);
  close(c.lod, (3.3 * 1.2366033) / 0.5000909, 1e-5);
  close(c.loq, (10 * 1.2366033) / 0.5000909, 1e-5);
  assert.equal(c.n, 11);
  assert.deepEqual([c.min, c.max], [4, 14]);
  close(c.inverse(5), (5 - 3.0000909) / 0.5000909, 1e-6);
});

test('calibration through the origin, semi-log and log–log fits', () => {
  const o = calibrate([[1, 2.1], [2, 3.9], [3, 6.1]], 'origin');
  close(o.slope, 28.2 / 14, 1e-12);
  assert.equal(o.intercept, 0);
  close(o.sd, Math.sqrt(0.0271428571 / 2), 1e-6);
  close(o.lod, (3.3 * o.sd) / o.slope, 1e-12);
  const s = calibrate([[1, 1], [10, 1.5], [100, 2], [1000, 2.5]], 'semilog');
  close(s.slope, 0.5, 1e-12);
  close(s.intercept, 1, 1e-12);
  close(s.r2, 1, 1e-12);
  assert.equal(s.lod, null);
  close(s.inverse(1.75), 10 ** 1.5, 1e-9);
  const l = calibrate([[1, 2], [10, 2 * 10 ** 1.5], [100, 2 * 100 ** 1.5], [1000, 2 * 1000 ** 1.5]], 'loglog');
  close(l.slope, 1.5, 1e-12);
  close(l.intercept, Math.log10(2), 1e-12);
  close(l.inverse(2 * 50 ** 1.5), 50, 1e-9);
  assert.ok(Number.isNaN(l.inverse(0)));
});

test('calibration input checks and equation text', () => {
  assert.throws(() => calibrate([[1, 1], [2, 2]]), /at least 3/);
  assert.throws(() => calibrate([[0, 1], [1, 2], [2, 3]], 'semilog'), /above 0/);
  assert.throws(() => calibrate([[1, 0], [2, 2], [3, 3]], 'loglog'), /response above 0/);
  assert.throws(() => calibrate([[1, 1], [1, 2], [1, 3]]), /different concentrations/);
  assert.throws(() => calibrate([[1, 5], [2, 5], [3, 5]]), /slope is zero|equal/);
  assert.deepEqual(parseStandards('0, 0.012\n2 0.118\n\n4;0.231'), [[0, 0.012], [2, 0.118], [4, 0.231]]);
  assert.deepEqual(parseResponses('0.3 0.4,0.5\n0.6'), [0.3, 0.4, 0.5, 0.6]);
  assert.deepEqual(parseResponses(''), []);
  assert.throws(() => parseStandards('1, 2, 3'), /line 1: enter two numbers/);
  assert.throws(() => parseStandards('0, 0.1\nabc, 2'), /line 2: "abc" is not a number/);
  assert.equal(equationText('linear', 0.05444, -0.0113), 'y = 0.05444·x − 0.0113');
  assert.equal(equationText('origin', 2.0143, 0), 'y = 2.014·x');
  assert.equal(equationText('semilog', 0.5, 1), 'y = 0.5·log₁₀(x) + 1');
  assert.equal(equationText('loglog', 1.5, 0.301), 'log₁₀(y) = 1.5·log₁₀(x) + 0.301');
});

test('calibration-curve tool: defaults, unknowns, dilution and range flags', () => {
  const o = out('calibration-curve');
  assert.match(o.rows[0].value, /^y = 0\.0544\d·x \+ 0\.0112\d$/);
  const lab = (l) => o.rows.find((r) => r.label === l).value;
  close(lab('Slope m'), 0.054443, 1e-6);
  assert.ok(lab('R²') > 0.999);
  assert.ok(lab('LOD = 3.3σ/m') < lab('LOQ = 10σ/m'));
  assert.deepEqual(o.table.rows.map((r) => r[3]), ['Within the standards', 'Within the standards', 'Above the top standard (extrapolated)']);
  const a = out('calibration-curve', { std: ANSCOMBE_TEXT, unknown: '5\n10\n11\n3', dilution: '2' });
  const x = (y) => (y - 3.0000909) / 0.5000909;
  close(a.table.rows[0][1], x(5), 1e-3);
  close(a.table.rows[0][2], 2 * x(5), 2e-3);
  assert.equal(a.table.rows[2][3], 'Above the top standard (extrapolated)');
  assert.equal(a.table.rows[3][3], 'Below the lowest standard (extrapolated)');
  assert.equal(a.rows.find((r) => r.label === 'Residual SD σ').value, 1.2366);
  const none = out('calibration-curve', { unknown: '' });
  assert.equal(none.table, undefined);
  assert.equal(out('calibration-curve', { fit: 'origin' }).rows.some((r) => r.label === 'Intercept b'), false);
  assert.equal(out('calibration-curve', { std: '1, 10\n10, 15\n100, 20\n1000, 25', fit: 'semilog', unknown: '17.5' }).rows.some((r) => r.label.startsWith('LOD')), false);
});

test('calibration-curve tool: helpful errors', () => {
  fails('calibration-curve', { std: '0, 0.1\n1, 0.2' }, /at least 3 standards/);
  fails('calibration-curve', { fit: 'semilog' }, /remove the blank/);
  fails('calibration-curve', { unknown: '0.3\nabc' }, /not a number/);
  fails('calibration-curve', { std: Array.from({ length: 201 }, (_, i) => `${i}, ${i * 2}`).join('\n') }, /at most 200/);
  fails('calibration-curve', { unknown: Array.from({ length: 101 }, () => '0.3').join('\n') }, /at most 100/);
  fails('calibration-curve', { dilution: '0' });
});

// ---------- Chromatography ----------

test('chromatography: retention, plates, resolution and tailing', () => {
  const v = (label) => val('chromatography-metrics', {}, label);
  close(v('Retention factor k′₁'), 2.75, 1e-12);
  close(v('Retention factor k′₂'), 3.5, 1e-12);
  close(v('Selectivity α = k′₂/k′₁'), 3.5 / 2.75, 1e-3);
  close(v('Plates N₁'), 3600, 1e-9);
  close(v('Plates N₂'), 16 * (5.4 / 0.34) ** 2, 1e-9);
  close(v('Resolution Rs'), 2.8125, 1e-3);
  close(v('HETP of peak 1 (L / N₁)'), 150000 / 3600, 5e-3);
  close(v('Tailing factor T = W₀.₀₅ / 2f'), 1.3, 1e-12);
  assert.equal(v('Separation'), 'Baseline resolved (Rs ≥ 1.5)');
  assert.match(val('chromatography-metrics', { tr2: '4.8', w2: '0.5' }, 'Separation'), /Poorly resolved/);
  assert.match(val('chromatography-metrics', { tr2: '5.0', w2: '0.4' }, 'Separation'), /Partly resolved/);
  assert.equal(rows('chromatography-metrics', { w005: '', f: '' }).some((r) => r.label.startsWith('Tailing')), false);
});

test('chromatography: TLC Rf and errors', () => {
  close(val('chromatography-metrics', { mode: 'tlc' }, 'Rf'), 0.4, 1e-12);
  assert.match(val('chromatography-metrics', { mode: 'tlc', dspot: '1', dfront: '10' }, 'Assessment'), /Low Rf/);
  assert.match(val('chromatography-metrics', { mode: 'tlc', dspot: '9', dfront: '10' }, 'Assessment'), /High Rf/);
  close(val('chromatography-metrics', { mode: 'tlc', dspot: '8', dfront: '8' }, 'Rf'), 1, 1e-12);
  fails('chromatography-metrics', { mode: 'tlc', dspot: '9', dfront: '8' }, /farther than the solvent front/);
  fails('chromatography-metrics', { tr1: '1' }, /longer than the dead time/);
  fails('chromatography-metrics', { tr1: '6' }, /Peak 2 must elute after peak 1/);
  fails('chromatography-metrics', { f: '' }, /both W₀\.₀₅ and f/);
});

// ---------- Buffers ----------

test('proton ladder: one pKa, and several pKa values against the textbook polynomial', () => {
  assert.deepEqual(protonLadder([4.76], 4.76), { mean: 0.5, variance: 0.25 });
  const [pk1, pk2, pk3] = [3.13, 4.76, 6.4];
  const [k1, k2, k3] = [pk1, pk2, pk3].map((p) => 10 ** -p);
  const h = 1e-5;
  const w = [h ** 3, k1 * h ** 2, k1 * k2 * h, k1 * k2 * k3];
  const total = w.reduce((a, b) => a + b);
  const mean = w.reduce((a, x, i) => a + (i * x) / total, 0);
  close(protonLadder([pk1, pk2, pk3], 5).mean, mean, 1e-12);
  close(mean, 1.6606, 1e-3);
});

test('buffer recipe: Henderson–Hasselbalch for one pKa and the useful range', () => {
  const acetate = BUFFERS.find((b) => b.id === 'acetate');
  const r = bufferRecipe(acetate, 5, 100, 1000);
  close(r.ratio, 10 ** 0.24, 1e-12);
  close(r.base, 10 ** 0.24 / (1 + 10 ** 0.24), 1e-12);
  close(r.acidMmol + r.baseMmol, 100, 1e-9);
  const mid = bufferRecipe(acetate, 4.76, 50, 100);
  close(mid.ratio, 1, 1e-12);
  close(mid.capacity, (Math.LN10 / 4) * 0.05, 1e-12);
  close(mid.capacity / 0.05, 0.576, 1e-3);
  assert.equal(mid.nearest, 4.76);
  assert.ok(bufferRecipe(acetate, 6.76, 50, 100).capacity < mid.capacity / 20);
});

test('buffer recipe: citrate uses all three pKa values and some pH cannot be reached', () => {
  const citrate = BUFFERS.find((b) => b.id === 'citrate');
  const r = bufferRecipe(citrate, 5, 50, 1000);
  close(r.base, 1.6606 / 3, 1e-4);
  const phosphate = BUFFERS.find((b) => b.id === 'phosphate');
  close(bufferRecipe(phosphate, 7.21, 50, 1000).ratio, 1, 2e-3);
  close(bufferRecipe(phosphate, 7.4, 50, 1000).ratio, 10 ** 0.19, 2e-3);
  assert.throws(() => bufferRecipe(phosphate, 2, 50, 1000), /cannot reach pH 2.*adjust with strong acid/);
  assert.throws(() => bufferRecipe(phosphate, 13, 50, 1000), /strong base/);
  assert.throws(() => bufferRecipe(BUFFERS.find((b) => b.id === 'carbonate'), 7.4, 50, 1000), /cannot reach/);
});

test('buffer table: formulas parse and formula weights match the supplier values', () => {
  const known = { // g/mol from supplier catalogues
    'CH3COOH': 60.05, 'CH3COONa': 82.03, 'C6H8O7·H2O': 210.14, 'Na3C6H5O7·2H2O': 294.10, 'C6H13NO4S': 195.24, 'C6H12NNaO4S': 217.22,
    'C8H18N2O6S2': 302.37, 'C8H16N2Na2O6S2': 346.33, 'NaH2PO4': 119.98, 'Na2HPO4': 141.96, 'C7H15NO4S': 209.26, 'C7H14NNaO4S': 231.24,
    'C8H18N2O4S': 238.30, 'C8H17N2NaO4S': 260.29, 'C4H11NO3·HCl': 157.60, 'C4H11NO3': 121.14, 'C6H13NO5': 179.17, 'C6H12NNaO5': 201.15,
    'C6H13NO4': 163.17, 'C6H12NNaO4': 185.15, 'C8H17NO3S': 207.29, 'C8H16NNaO3S': 229.27, 'C9H19NO3S': 221.32, 'C9H18NNaO3S': 243.30,
    'NaHCO3': 84.01, 'Na2CO3': 105.99,
  };
  const seen = new Set();
  for (const b of BUFFERS) {
    assert.ok(!seen.has(b.id), b.id);
    seen.add(b.id);
    assert.ok(b.from < b.to && b.to <= b.pkas.length, b.id);
    assert.deepEqual([...b.pkas], [...b.pkas].sort((x, y) => x - y), `${b.id}: pKa values ascend`);
    for (const [, formula] of [b.acid, b.base]) {
      assert.ok(formula in known, `${formula} has no reference weight`);
      close(molarMass(formula), known[formula], 0.02);
    }
  }
  assert.equal(subscripts('Na3C6H5O7·2H2O'), 'Na₃C₆H₅O₇·2H₂O');
});

test('buffer-recipe tool: phosphate pH 7.4 and masses from the formula weights', () => {
  const o = out('buffer-recipe');
  const r = 10 ** (7.4 - 7.21);
  const base = (50 * r) / (1 + r);
  close(o.table.rows[1][3], base, 5e-3);
  close(o.table.rows[0][3], 50 - base, 5e-3);
  close(o.rows[0].value, ((50 - base) * 119.976) / 1000, 2e-3);
  close(o.rows[1].value, (base * 141.958) / 1000, 2e-3);
  close(val('buffer-recipe', {}, 'Ratio base form : acid form'), r, 2e-3);
  close(val('buffer-recipe', {}, 'Buffer capacity β'), 0.02745, 1e-4);
  assert.match(val('buffer-recipe', {}, 'Buffering range'), /^Good/);
  assert.match(val('buffer-recipe', { system: 'acetate', ph: '7.4' }, 'Buffering range'), /^Poor/);
  assert.match(o.rows[0].label, /^Acid form: Sodium dihydrogen phosphate/);
  assert.match(o.rows[0].hint, /^NaH₂PO₄, 119\.98 g\/mol/);
  const tris = out('buffer-recipe', { system: 'tris', ph: '8.07', conc: '100', vol: '250' });
  close(tris.table.rows[0][3], 12.5, 1e-6);
  close(tris.table.rows[1][4], (12.5 * 121.136) / 1000, 1e-3);
});

test('buffer-recipe tool: custom pKa and errors', () => {
  const o = out('buffer-recipe', { system: 'custom', pka: '6.5', ph: '6', conc: '50', vol: '1000' });
  assert.equal(o.table, undefined);
  close(o.rows[0].value + o.rows[1].value, 50, 0.01);
  close(val('buffer-recipe', { system: 'custom', pka: '6.5', ph: '6' }, 'Ratio base form : acid form'), 10 ** -0.5, 1e-3);
  fails('buffer-recipe', { system: 'custom' }, /Enter the pKa/);
  fails('buffer-recipe', { system: 'phosphate', ph: '3' }, /cannot reach pH 3/);
  fails('buffer-recipe', { ph: '15' });
});

// ---------- Titration curves ----------

test('titration pH: 0.1 M HCl with 0.1 M NaOH (strong acid + strong base)', () => {
  const s = { base: false, strong: true, pkas: [STRONG_ACID] };
  const ph = (v) => titrationPH(s, 0.1, 25, 0.1, v);
  close(ph(0), 1, 1e-6);
  close(ph(12.5), 1.4771, 1e-4);
  close(ph(24.9), 3.6981, 1e-4);
  close(ph(25), 7, 1e-6);
  close(ph(25.1), 10.3002, 1e-4);
  close(ph(50), 12.5229, 1e-4);
});

test('titration pH: 0.1 M acetic acid with 0.1 M NaOH (equivalence near 8.7)', () => {
  const s = { base: false, pkas: [4.76] };
  const ph = (v) => titrationPH(s, 0.1, 25, 0.1, v);
  [[0, 2.8829], [5, 4.1602], [12.5, 4.7605], [20, 5.3623], [24.9, 7.156], [25, 8.7295], [25.1, 10.3005], [30, 11.9586], [50, 12.5229]].forEach(([v, p]) => close(ph(v), p, 1e-4));
});

test('titration pH: weak base, diprotic acid and strong base against an independent solver', () => {
  const nh3 = { base: true, pkas: [9.25] };
  [[0, 11.1221], [12.5, 9.2495], [24.9, 6.8539], [25, 5.2755], [25.1, 3.6995], [50, 1.4771]].forEach(([v, p]) => close(titrationPH(nh3, 0.1, 25, 0.1, v), p, 1e-4));
  const di = { base: false, pkas: [4.76, 9.2] };
  [[12.5, 4.7604], [25, 6.98], [37.5, 9.1994], [50, 10.8567]].forEach(([v, p]) => close(titrationPH(di, 0.1, 25, 0.1, v), p, 1e-4));
  const oxalic = { base: false, pkas: [1.25, 4.27] };
  [[0, 1.2838], [25, 2.9312], [50, 8.3968]].forEach(([v, p]) => close(titrationPH(oxalic, 0.1, 25, 0.1, v), p, 1e-4));
  const naoh = { base: true, strong: true, pkas: [STRONG_BASE] };
  close(titrationPH(naoh, 0.1, 25, 0.1, 0), 13, 1e-6);
  close(titrationPH(naoh, 0.1, 25, 0.1, 25), 7, 1e-6);
  close(titrationPH({ base: false, pkas: [STRONG_ACID] }, 1e-9, 25, 0.1, 0), 6.9979, 1e-3);
});

test('titration curve: equivalence points, table size and special rows', () => {
  const c = titrationCurve({ base: false, pkas: [4.76] }, { c0: 0.1, v0: 25, ct: 0.1, step: 2.5 });
  assert.equal(c.points.length, 1);
  close(c.points[0].volume, 25, 1e-12);
  close(c.points[0].half, 4.76, 1e-3);
  close(c.points[0].ph, 8.7295, 1e-4);
  close(c.points[0].jump[0], 7.7548, 1e-3);
  close(c.points[0].jump[1], 9.7037, 1e-3);
  assert.equal(c.rows.length, 21);
  assert.deepEqual(c.rows.map((r) => r[2]).filter(Boolean), ['Start', 'Half-equivalence (pH ≈ pKa)', 'Equivalence point']);
  const wide = titrationCurve({ base: false, pkas: [4.76] }, { c0: 0.1, v0: 25, ct: 0.001, step: 0.1 });
  assert.ok(wide.rows.length <= 60);
  assert.deepEqual(wide.rows.map((r) => r[0]), [...wide.rows.map((r) => r[0])].sort((a, b) => a - b));
  const odd = titrationCurve({ base: false, pkas: [4.76] }, { c0: 0.1, v0: 20, ct: 0.15, step: 3 });
  assert.ok(odd.rows.some((r) => r[2] === 'Equivalence point' && Math.abs(r[0] - 13.3333333) < 1e-5));
  const di = titrationCurve({ base: false, pkas: [4.76, 9.2] }, { c0: 0.1, v0: 25, ct: 0.1, step: 2.5 });
  close(di.points[1].volume, 50, 1e-12);
  assert.ok(di.rows.some((r) => r[2] === 'Half-equivalence 2 (pH ≈ pKa₂)'));
});

test('indicator choice follows the colour-change range', () => {
  assert.equal(indicatorFor(3.5)[0], 'Methyl orange');
  assert.equal(indicatorFor(5.28)[0], 'Methyl red');
  assert.equal(indicatorFor(7)[0], 'Bromothymol blue');
  assert.equal(indicatorFor(8.73)[0], 'Phenolphthalein');
  assert.equal(indicatorFor(6.1)[0], 'Bromothymol blue');
  assert.equal(indicatorFor(2), undefined);
  assert.equal(indicatorFor(7.9), undefined);
  assert.equal(indicatorFor(10.86), undefined);
});

test('titration-curve tool: acetic acid, strong acid, weak base and diprotic acid', () => {
  const lab = (v, l) => val('titration-curve', v, l);
  close(lab({}, 'Equivalence volume'), 25, 1e-9);
  close(lab({}, 'Starting pH'), 2.8829, 1e-3);
  close(lab({}, 'pH at half-equivalence'), 4.76, 5e-3);
  const eq = lab({}, 'pH at equivalence');
  assert.ok(eq > 8.65 && eq < 8.8, `${eq}`);
  assert.match(lab({}, 'Suggested indicator'), /^Phenolphthalein \(pH 8\.2–10\.0\)$/);
  close(lab({ kind: 'sa-sb' }, 'pH at equivalence'), 7, 1e-6);
  assert.match(lab({ kind: 'sa-sb' }, 'Suggested indicator'), /^Bromothymol blue/);
  assert.equal(rows('titration-curve', { kind: 'sa-sb' }).some((r) => r.label.includes('half-equivalence')), false);
  close(lab({ kind: 'wb-sa', pka: '9.25' }, 'pH at equivalence'), 5.2755, 1e-3);
  assert.match(lab({ kind: 'wb-sa', pka: '9.25' }, 'Suggested indicator'), /^Methyl red/);
  close(lab({ kind: 'sb-sa' }, 'Starting pH'), 13, 1e-6);
  close(lab({ kind: 'da-sb' }, 'Equivalence volume 2'), 50, 1e-9);
  close(lab({ kind: 'da-sb' }, 'pH at equivalence 1'), 6.98, 1e-3);
  close(lab({ kind: 'da-sb' }, 'pH at equivalence 2'), 10.8567, 1e-3);
  assert.match(lab({ kind: 'da-sb' }, 'Suggested indicator 2'), /^None of the four/);
  assert.equal(out('titration-curve', { kind: 'da-sb', pka2: '6' }).note?.includes('close'), true);
  assert.equal(out('titration-curve').note, undefined);
  fails('titration-curve', { kind: 'da-sb', pka2: '4' }, /second pKa must be larger/);
  assert.ok(out('titration-curve', { ct: '0.001', step: '0.1' }).table.rows.length <= 60);
});

// ---------- Crystal field ----------

test('crystal field: CFSE, unpaired electrons and extra pairs of d⁰–d¹⁰ (textbook table)', () => {
  const table = {
    'octahedral high': { cfse: [0, -0.4, -0.8, -1.2, -0.6, 0, -0.4, -0.8, -1.2, -0.6, 0], unpaired: [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 0], extra: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    'octahedral low': { cfse: [0, -0.4, -0.8, -1.2, -1.6, -2, -2.4, -1.8, -1.2, -0.6, 0], unpaired: [0, 1, 2, 3, 2, 1, 0, 1, 2, 1, 0], extra: [0, 0, 0, 0, 1, 2, 2, 1, 0, 0, 0] },
    tetrahedral: { cfse: [0, -0.6, -1.2, -0.8, -0.4, 0, -0.6, -1.2, -0.8, -0.4, 0], unpaired: [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 0], extra: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  };
  for (const [name, t] of Object.entries(table)) {
    const [geometry, spin] = name.split(' ');
    for (let d = 0; d <= 10; d++) {
      const r = crystalField(d, geometry, spin === 'low');
      assert.equal(r.cfse, t.cfse[d], `${name} d${d} CFSE`);
      assert.equal(r.unpaired, t.unpaired[d], `${name} d${d} unpaired`);
      assert.equal(r.extraPairs, t.extra[d], `${name} d${d} extra pairs`);
    }
  }
});

test('crystal field: configuration text, orbitals and spin-only moment', () => {
  assert.equal(crystalField(6, 'octahedral', true).config, 't₂g⁶ eg⁰');
  assert.equal(crystalField(6, 'octahedral', false).config, 't₂g⁴ eg²');
  assert.equal(crystalField(3, 'tetrahedral', false).config, 'e² t₂¹');
  assert.deepEqual(crystalField(8, 'octahedral', false).levels.map((l) => l.orbitals), [[2, 2, 2], [1, 1]]);
  close(crystalField(5, 'octahedral', false).moment, Math.sqrt(35), 1e-12);
  close(crystalField(4, 'octahedral', false).moment, Math.sqrt(24), 1e-12);
  close(crystalField(1, 'octahedral', false).moment, Math.sqrt(3), 1e-12);
  assert.equal(crystalField(10, 'tetrahedral', false).moment, 0);
});

test('crystal-field-cfse tool: low-spin d⁶ is −2.4 Δo + 2P', () => {
  const o = out('crystal-field-cfse');
  assert.equal(o.rows[0].value, '−2.4 Δo + 2P');
  const lab = (l) => o.rows.find((r) => r.label === l).value;
  assert.equal(lab('Electron configuration'), 't₂g⁶ eg⁰');
  assert.equal(lab('Unpaired electrons'), 0);
  assert.equal(lab('Magnetic behaviour'), 'Diamagnetic');
  assert.equal(lab('Extra electron pairs formed'), 2);
  close(lab('CFSE without pairing energy'), -2.4 * 395, 1e-6);
  close(lab('CFSE including pairing energy'), -2.4 * 395 + 2 * 229, 1e-6);
  assert.match(lab('Spin state expected from Δo and P'), /^Low spin \(Δo > P\)/);
  assert.deepEqual(o.table.rows, [['eg (2 orbitals)', '+0.6 Δo', '–  –'], ['t₂g (3 orbitals)', '−0.4 Δo', '↑↓  ↑↓  ↑↓']]);
});

test('crystal-field-cfse tool: high spin, tetrahedral, optional energies', () => {
  assert.equal(val('crystal-field-cfse', { field: 'weak' }), '−0.4 Δo');
  assert.equal(val('crystal-field-cfse', { field: 'weak' }, 'Unpaired electrons'), 4);
  close(val('crystal-field-cfse', { field: 'weak' }, 'Spin-only magnetic moment'), 4.899, 1e-3);
  assert.match(val('crystal-field-cfse', { field: 'weak', delta: '124', pairing: '210' }, 'Spin state expected from Δo and P'), /^High spin/);
  assert.equal(val('crystal-field-cfse', { d: '4', field: 'weak' }), '−0.6 Δo');
  assert.equal(val('crystal-field-cfse', { d: '4' }), '−1.6 Δo + P');
  assert.equal(val('crystal-field-cfse', { d: '5' }), '−2 Δo + 2P');
  assert.equal(val('crystal-field-cfse', { d: '7' }), '−1.8 Δo + P');
  assert.equal(val('crystal-field-cfse', { d: '5', field: 'weak' }), '0');
  const td = out('crystal-field-cfse', { d: '6', geometry: 'tetrahedral', field: 'strong' });
  assert.equal(td.rows[0].value, '−0.6 Δt');
  assert.match(td.rows.find((r) => r.label === 'Spin state').value, /^High spin/);
  assert.deepEqual(td.table.rows[0], ['t₂ (3 orbitals)', '+0.4 Δt', '↑  ↑  ↑']);
  const bare = rows('crystal-field-cfse', { delta: '', pairing: '' }).map((r) => r.label);
  assert.equal(bare.some((l) => l.includes('kJ') || l.startsWith('CFSE ')), false);
  assert.equal(bare.includes('Spin state expected from Δo and P'), false);
  assert.equal(val('crystal-field-cfse', { d: '3' }, 'Spin state'), 'High and low spin are the same for this d count');
  fails('crystal-field-cfse', { d: '11' });
  fails('crystal-field-cfse', { d: '2.5' }, /whole number/);
});

// ---------- Concentrated reagents ----------

test('concentrated reagent: 37 % HCl needs 83.5 mL per litre of 1 M', () => {
  const lab = (l, v) => val('concentrated-reagent-dilution', v, l);
  close(lab('Stock molarity'), (10 * 37 * 1.18) / 36.458, 6e-3);
  close(lab('Volume of stock to take'), 83.5, 0.05);
  close(lab('Mass of stock to take'), (83.5 * 1.18), 0.1);
  close(lab('Water to add (approx.)'), 1000 - 83.5, 0.05);
  close(lab('Stock normality'), 11.975, 6e-3);
  close(lab('Volume of stock to take', { target: '0.1' }), 8.35, 0.01);
  assert.equal(rows('concentrated-reagent-dilution').some((r) => r.label === 'Check the label values'), false);
});

test('concentrated reagent: other acids and bases', () => {
  const lab = (l, v) => val('concentrated-reagent-dilution', v, l);
  const h2so4 = { reagent: 'h2so4', pct: '98', dens: '1.84', target: '0.5' };
  close(lab('Stock molarity', h2so4), 18.39, 0.01);
  close(lab('Volume of stock to take', h2so4), 27.2, 0.02);
  close(lab('Stock normality', h2so4), 36.77, 0.01);
  close(lab('Stock molarity', { reagent: 'naoh', pct: '50', dens: '1.52' }), 19.0, 0.01);
  close(lab('Stock molarity', { reagent: 'h3po4', pct: '85', dens: '1.685' }), 14.62, 0.01);
  close(lab('Stock normality', { reagent: 'h3po4', pct: '85', dens: '1.685' }), 43.86, 0.02);
  close(lab('Stock molarity', { reagent: 'acetic', pct: '99.7', dens: '1.049' }), 17.42, 0.01);
  close(lab('Stock molarity', { reagent: 'nh3', pct: '25', dens: '0.91' }), 13.36, 0.01);
  close(lab('Stock molarity', { reagent: 'hno3', pct: '70', dens: '1.41' }), 15.66, 0.01);
  close(lab('Stock molarity', { reagent: 'hclo4', pct: '70', dens: '1.67' }), 11.64, 0.01);
  close(lab('Stock molarity', { reagent: 'custom', pct: '30', dens: '1.1', mw: '100' }), 3.3, 1e-9);
  assert.equal(lab('Stock normality', { reagent: 'custom', pct: '30', dens: '1.1', mw: '100', nfac: '2' }), 6.6);
});

test('concentrated reagent: warnings and errors', () => {
  assert.match(val('concentrated-reagent-dilution', { reagent: 'h2so4' }, 'Check the label values'), /far from the usual grade of Sulfuric acid.*98 %, 1\.84/);
  assert.equal(rows('concentrated-reagent-dilution', { reagent: 'h2so4', pct: '96', dens: '1.835' }).some((r) => r.label === 'Check the label values'), false);
  fails('concentrated-reagent-dilution', { target: '12' }, /only 11\.98 M.*stronger 12 M/);
  fails('concentrated-reagent-dilution', { reagent: 'custom' }, /Enter the molar mass/);
  fails('concentrated-reagent-dilution', { pct: '101' });
  assert.equal(val('concentrated-reagent-dilution', { target: '11.97' }, 'Volume of stock to take') < 1000, true);
});

// ---------- Vapour pressure ----------

test('Antoine sets reproduce the normal boiling points and the 25 °C vapour pressures', () => {
  const normalBp = { water: 100.0, ethanol: 78.37, methanol: 64.7, acetone: 56.05, benzene: 80.1, toluene: 110.6, hexane: 68.73, ether: 34.6, chloroform: 61.2, 'ethyl-acetate': 77.1 };
  const kpa25 = { water: 3.169, ethanol: 7.87, methanol: 16.9, acetone: 30.8, benzene: 12.7, toluene: 3.79, hexane: 20.2, ether: 71.7, chloroform: 26.2, 'ethyl-acetate': 12.6 };
  assert.deepEqual(ANTOINE.map((s) => s.id).sort(), Object.keys(normalBp).sort());
  for (const s of ANTOINE) {
    close(antoineTemperature(s, 760), normalBp[s.id], 0.3);
    const p = antoinePressure(s, 25) / MMHG_PER_KPA;
    assert.ok(Math.abs(p / kpa25[s.id] - 1) < 0.02, `${s.id}: ${p.toFixed(2)} kPa vs ${kpa25[s.id]}`);
    assert.ok(s.tmin < s.tmax);
    close(antoineTemperature(s, antoinePressure(s, 50)), 50, 1e-9);
  }
});

test('Antoine anchors against CRC Handbook tabulated points', () => {
  const crc = { // [t °C, P mmHg] from CRC Handbook of Chemistry and Physics, 44th ed.
    ether: [[17.9, 400], [34.6, 760], [56, 1520]], benzene: [[26.1, 100], [60.6, 400], [80.1, 760]],
    chloroform: [[10.4, 100], [42.7, 400], [61.3, 760], [83.9, 1520]], hexane: [[15.8, 100], [49.6, 400], [68.7, 760], [93, 1520]],
  };
  for (const [id, points] of Object.entries(crc)) {
    const s = ANTOINE.find((x) => x.id === id);
    for (const [t, p] of points) assert.ok(Math.abs(antoinePressure(s, t) / p - 1) < 0.02, `${id} at ${t} °C`);
  }
  assert.equal(subscripts('H2O'), 'H₂O');
});

test('Antoine and Clausius–Clapeyron edge cases', () => {
  assert.throws(() => antoinePressure({ a: 8, b: 1700, c: 230 }, -230), /breaks down/);
  assert.throws(() => antoineTemperature({ a: 8.07131, b: 1730.63, c: 233.426 }, 1e12), /too high/);
  close(antoineTemperature({ a: 8.07131, b: 1730.63, c: 233.426 }, 760), 100, 0.01);
  close(clausiusEnthalpy(25, 3.169, 100, 101.325), 42.735, 1e-3);
  close(clausiusEnthalpy(100, 101.325, 25, 3.169), 42.735, 1e-3);
  const dh = clausiusEnthalpy(25, 7.9, 78.4, 101.325);
  close(clausiusPressure(dh, 25, 7.9, 78.4), 101.325, 1e-9);
  close(clausiusTemperature(dh, 25, 7.9, 101.325), 78.4, 1e-9);
  close(clausiusPressure(40.7, 80, 47.4, 80), 47.4, 1e-12);
  assert.throws(() => clausiusEnthalpy(25, 3, 25, 4), /temperatures must be different/);
  assert.throws(() => clausiusEnthalpy(25, 3, 50, 3), /pressures must be different/);
  assert.throws(() => clausiusEnthalpy(25, 30, 50, 3), /rise with temperature/);
  assert.throws(() => clausiusPressure(40, -300, 5, 20), /above −273\.15/);
  assert.throws(() => clausiusTemperature(1, 25, 1, 1e9), /too high/);
});

test('vapour-pressure-temperature tool: Antoine modes', () => {
  const lab = (v, l) => val('vapour-pressure-temperature', v, l);
  close(lab({}), 101.325, 0.05);
  close(lab({}, 'Vapour pressure in mmHg (torr)'), 760, 0.2);
  close(lab({}, 'Vapour pressure in atm'), 1, 1e-3);
  assert.match(lab({}, 'Water constants valid for'), /^1 to 100 °C: inside this range$/);
  close(lab({}, 'Normal boiling point (101.325 kPa)'), 100, 0.01);
  close(lab({ substance: 'ethanol', t: '60' }), 46.75, 0.05);
  close(lab({ mode: 'antoine-t', substance: 'ethanol' }), 78.32, 0.01);
  close(lab({ mode: 'antoine-t', substance: 'water' }, 'Boiling point in kelvin'), 373.15, 0.01);
  close(lab({ mode: 'antoine-t', substance: 'water', p: '47.4' }), 80, 0.3);
  close(lab({ mode: 'antoine-t', substance: 'benzene', p: '53.33' }), 60.6, 0.3);
  assert.match(lab({ substance: 'ethyl-acetate', t: '90' }, 'Ethyl acetate constants valid for'), /OUTSIDE this range/);
  assert.match(lab({ mode: 'antoine-t', substance: 'acetone', p: '0.01' }, 'Acetone constants valid for'), /OUTSIDE/);
  const table = out('vapour-pressure-temperature', { substance: 'ether' }).table;
  assert.equal(table.rows.length, 8);
  assert.deepEqual([table.rows[0][0], table.rows[7][0]], [-60, 60]);
  assert.ok(table.rows.every((r, i) => i === 0 || r[1] > table.rows[i - 1][1]));
  const custom = { substance: 'custom', a: '8.07131', b: '1730.63', c: '233.426', t: '50' };
  close(lab(custom), 12.3, 0.01);
  assert.equal(out('vapour-pressure-temperature', custom).table, undefined);
  assert.equal(rows('vapour-pressure-temperature', custom).some((r) => r.label.includes('constants valid')), false);
  fails('vapour-pressure-temperature', { substance: 'custom' }, /Enter A, B and C/);
  fails('vapour-pressure-temperature', { substance: 'custom', a: '8', b: '1700', c: '230', t: '-231' }, /breaks down/);
  fails('vapour-pressure-temperature', { mode: 'antoine-t', substance: 'custom', a: '2', b: '1700', c: '230' }, /too high/);
  fails('vapour-pressure-temperature', { t: '-273.15' });
});

test('vapour-pressure-temperature tool: Clausius–Clapeyron modes', () => {
  const lab = (v, l) => val('vapour-pressure-temperature', v, l);
  const kelvin = (t) => t + 273.15;
  const p = 47.4 * Math.exp(-(40700 / 8.314462618) * (1 / kelvin(100) - 1 / kelvin(80)));
  close(lab({ mode: 'cc-p' }), p, 0.01);
  close(lab({ mode: 'cc-p', t: '80' }), 47.4, 1e-3);
  close(lab({ mode: 'cc-t' }), 100.5, 0.05);
  close(lab({ mode: 'cc-h' }), 41.62, 0.01);
  close(lab({ mode: 'cc-h' }, 'ΔHvap in kcal/mol'), 41.62 / 4.184, 0.01);
  close(lab({ mode: 'cc-h', t1: '25', p1: '3.169', t: '100', p: '101.325' }), 42.74, 0.01);
  assert.equal(lab({ mode: 'cc-p' }, 'ΔHvap used'), 40.7);
  fails('vapour-pressure-temperature', { mode: 'cc-h', t1: '100' }, /temperatures must be different/);
  fails('vapour-pressure-temperature', { mode: 'cc-h', p1: '200' }, /rise with temperature/);
  fails('vapour-pressure-temperature', { mode: 'cc-t', p: '1e7', dh: '1' }, /too high/);
});

// ---------- Kjeldahl ----------

test('Kjeldahl: nitrogen, crude protein and dry-matter basis', () => {
  const lab = (v, l) => val('kjeldahl-protein', v, l);
  const pctN = (12.5 - 0.3) * 0.1 * 1.4007;
  close(lab({}, 'Nitrogen'), pctN, 1e-3);
  close(lab({}), pctN * 6.25, 5e-3);
  close(lab({}, 'Crude protein, dry-matter basis'), (pctN * 6.25) / 0.9, 5e-3);
  close(lab({}, 'Nitrogen in the sample'), 12.2 * 0.1 * 14.007, 5e-3);
  close(lab({}, 'Net titre'), 12.2, 1e-12);
  close(lab({ vs: '10.3', vb: '0.3', factor: '5.7', moisture: '' }), 1.4007 * 5.7, 5e-3);
  close(lab({ vs: '10.3', vb: '0.3', factor: '6.38' }), 1.4007 * 6.38, 5e-3);
  close(lab({ factor: '5.95' }), pctN * 5.95, 5e-3);
  close(lab({ factor: '5.46' }), pctN * 5.46, 5e-3);
  close(lab({ w: '2' }, 'Nitrogen'), pctN / 2, 1e-3);
  close(lab({ factor: 'custom', custom: '6.1' }), pctN * 6.1, 5e-3);
  assert.equal(rows('kjeldahl-protein', { moisture: '' }).some((r) => r.label.includes('dry-matter')), false);
});

test('Kjeldahl: back titration and errors', () => {
  const back = { receiver: 'acid', w: '0.5', vs: '12.3', vb: '50', n: '0.1', moisture: '' };
  close(val('kjeldahl-protein', back, 'Net titre'), 37.7, 1e-9);
  close(val('kjeldahl-protein', back, 'Nitrogen in the sample'), 37.7 * 0.1 * 14.007, 5e-3);
  close(val('kjeldahl-protein', back, 'Nitrogen'), 10.56, 5e-3);
  close(val('kjeldahl-protein', back), 10.56 * 6.25, 0.05);
  fails('kjeldahl-protein', { vs: '0.1', vb: '0.3' }, /sample titre cannot be smaller/);
  fails('kjeldahl-protein', { receiver: 'acid', vs: '12', vb: '1' }, /blank titre cannot be smaller/);
  fails('kjeldahl-protein', { factor: 'custom' }, /Enter your own conversion factor/);
  fails('kjeldahl-protein', { w: '0' });
  fails('kjeldahl-protein', { moisture: '100' });
  assert.equal(val('kjeldahl-protein', { vs: '0.3', vb: '0.3' }, 'Nitrogen'), 0);
});

test('every tool in the pack produces output from its defaults', () => {
  for (const id of IDS) {
    const r = run(tool(id), defaults(tool(id)));
    assert.ok(r.ok, `${id}: ${r.error}`);
    assert.ok(r.out.rows.length >= 3, id);
  }
});
