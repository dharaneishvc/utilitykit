import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engineering-water-soil.js';
import { run, defaults, options } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import * as soil from '../../site/src/lib/engineering-water-soil-geotech.js';
import * as hydro from '../../site/src/lib/engineering-water-soil-hydro.js';
import * as treatment from '../../site/src/lib/engineering-water-soil-treatment.js';
import * as gas from '../../site/src/lib/engineering-water-soil-gasdyn.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, label) => {
  const rows = out(id, v).rows;
  const found = rows.find((x) => x.label === label) || rows.find((x) => x.label.startsWith(label));
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const val = (id, v, label) => row(id, v, label).value;
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);
const near = (a, b, rel) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} ≉ ${b} (relative ${rel})`);

test('the tools sit in topics of the engineering category', () => {
  assert.deepEqual(Object.fromEntries(tools.map((t) => [t.id, t.group])), {
    'sieve-analysis-grain-size': 'Geotechnical engineering',
    'earth-pressure-retaining-wall': 'Geotechnical engineering',
    'consolidation-settlement': 'Geotechnical engineering',
    'scs-curve-number-runoff': 'Hydrology',
    'water-treatment-unit-sizing': 'Environmental engineering',
    'open-channel-critical-normal-depth': 'Open-channel flow',
    'compressible-flow-isentropic-shock': 'Gas dynamics and aerospace',
  });
  for (const t of tools) {
    assert.ok(CATEGORY_BY_ID.engineering.topics.includes(t.group), `${t.id}: unknown topic ${t.group}`);
    assert.ok(t.desc.length <= 140, `${t.id}: description too long`);
  }
});

// ---------- Sieve analysis ----------

const SIEVE = 'sieve-analysis-grain-size';
// A well-graded sand: finer 100, 86, 66, 46, 29, 17, 7 % on 4.75 … 0.075 mm and 7% in the pan
const WELL_GRADED = '4.75, 0\n2.36, 140\n1.18, 200\n0.6, 200\n0.3, 170\n0.15, 120\n0.075, 100\npan, 70';
const COARSE = '80, 0\n40, 0\n20, 300\n10, 2400\n4.75, 1900\n2.36, 300\n1.18, 50\n0.6, 20\n0.3, 15\n0.15, 10\npan, 5';

test('sieve analysis: the default sand matches an independent log-interpolation', () => {
  // D10, D30, D60 interpolated linearly against log10(size) in a separate Python script
  near(val(SIEVE, {}, 'D10'), 0.17082, 1e-3);
  near(val(SIEVE, {}, 'D30'), 0.35266, 1e-3);
  near(val(SIEVE, {}, 'D60'), 0.73084, 1e-3);
  assert.equal(val(SIEVE, {}, 'Uniformity coefficient Cu = D60/D10'), 4.28);
  assert.equal(val(SIEVE, {}, 'Coefficient of curvature Cc'), 1);
  assert.match(val(SIEVE, {}, 'Grading'), /^Poorly graded: Cu 4\.28 is below 6 \(sand criterion\)$/);
  assert.deepEqual(['Gravel', 'Sand', 'Fines'].map((l) => val(SIEVE, {}, l)), [4, 95, 1]);
  const { table } = out(SIEVE, {});
  assert.deepEqual(table.rows.at(-1), ['Pan', 5, 1, 100, 0]);
  assert.deepEqual(table.rows.map((r) => r[4]), [96, 89, 77, 53, 23, 7, 1, 0]);
  assert.equal(row(SIEVE, {}, 'Mass lost').hint, 'Within the 2% allowed');
});

test('sieve analysis: fineness modulus and IS 383 zone of the default sand, and of a coarse aggregate', () => {
  const sand = { material: 'sand' };
  assert.equal(val(SIEVE, sand, 'Fineness modulus'), 2.55); // (4 + 11 + 23 + 47 + 77 + 93) / 100
  assert.equal(val(SIEVE, sand, 'IS 383 sand grading zone'), 'Zone II');
  assert.match(row(SIEVE, sand, 'IS 383 sand grading zone').hint, /^53% passes 600 µm/);
  const coarse = { material: 'coarse', data: COARSE };
  assert.equal(val(SIEVE, coarse, 'Fineness modulus'), 6.48); // (0 + 0 + 6 + 54 + 92 + 98 + 99 + 99.4 + 99.7 + 99.9) / 100
  assert.ok(!out(SIEVE, coarse).rows.some((r) => r.label.startsWith('IS 383')));
  assert.match(val(SIEVE, coarse, 'Grading'), /gravel criterion/);
});

test('sieve analysis: well graded sand, fines, missing sieves and the loss check', () => {
  const sw = { data: WELL_GRADED };
  assert.equal(val(SIEVE, sw, 'Uniformity coefficient Cu = D60/D10'), 10.43);
  assert.equal(val(SIEVE, sw, 'Coefficient of curvature Cc'), 1.1);
  assert.match(val(SIEVE, sw, 'Grading'), /^Well graded: Cu is at least 6 \(sand criterion\)/);
  assert.equal(val(SIEVE, sw, 'Fines'), 7);
  const silt = { data: '4.75, 2\n2.0, 5\n0.425, 20\n0.075, 60\npan, 313' };
  assert.match(val(SIEVE, silt, 'Grading'), /^Fine-grained soil/);
  assert.match(val(SIEVE, silt, 'D10'), /Outside the sieve range/);
  assert.equal(out(SIEVE, silt).rows[0].label, 'Grading');
  assert.match(val(SIEVE, { data: '10, 100\n4.75, 300' }, 'Grading'), /Needs sieves at 4.75 mm and 0.075 mm/);
  assert.equal(val(SIEVE, { material: 'sand', data: '2.36, 100\n0.6, 300\n0.15, 100' }, 'Fineness-modulus sieves not in the list'), '4.75, 1.18, 0.3 mm');
  assert.equal(val(SIEVE, { material: 'sand', data: '4.75, 0\n2.36, 100\n1.18, 200' }, 'IS 383 sand grading zone'), 'Needs a 600 µm sieve or finer');
  assert.equal(val(SIEVE, { material: 'sand', data: '4.75, 0\n2.36, 100\n1.18, 100\n0.6, 700\n0.3, 50\n0.15, 50' }, 'IS 383 sand grading zone'), 'Coarser than Zone I');
  assert.match(row(SIEVE, { total: '526.3' }, 'Mass lost').hint, /^Above the 2% allowed/);
  close(val(SIEVE, { total: '526.3' }, 'Mass lost'), 5, 1e-2);
  close(val(SIEVE, { total: '480' }, 'Mass lost'), -4.17, 1e-2);
  assert.match(row(SIEVE, { total: '505' }, 'Mass lost').hint, /^Within/);
  assert.match(row(SIEVE, { total: '526.3', tol: '6' }, 'Mass lost').hint, /^Within the 6%/);
});

test('sieve analysis: input errors', () => {
  fails(SIEVE, { data: '4.75, 20' }, /at least two sieves/);
  fails(SIEVE, { data: '4.75, 20\n4.75, 30' }, /listed twice/);
  fails(SIEVE, { data: '4.75, 20\n2.36, abc' }, /Line 2/);
  fails(SIEVE, { data: '4.75 mm, 20 g\n2.36, 30' }, /Line 1/);
  fails(SIEVE, { data: '4.75, -5\n2.36, 30' }, /Line 1/);
  fails(SIEVE, { data: '4.75, 0\n2.36, 0' }, /All the retained masses are zero/);
  fails(SIEVE, { data: Array.from({ length: 61 }, (_, i) => `${100 - i}, 1`).join('\n') }, /at most 60 sieves/);
});

test('sieve library: parsing, interpolation and classification', () => {
  const { sieves, pan } = soil.parseSieves('0.15, 80\r\n4.75; 20\n\nPAN 5\npan, 1');
  assert.deepEqual(sieves, [{ size: 4.75, mass: 20 }, { size: 0.15, mass: 80 }]);
  assert.equal(pan, 6);
  const pts = [{ size: 4, finer: 100 }, { size: 2, finer: 60 }, { size: 1, finer: 60 }, { size: 0.5, finer: 20 }];
  close(soil.sizeAt(pts, 80), Math.sqrt(8), 1e-9); // halfway between 4 and 2 on the log axis
  close(soil.sizeAt(pts, 40), Math.sqrt(0.5), 1e-9);
  assert.equal(soil.sizeAt(pts, 10), null);
  assert.equal(soil.finerAt(pts, 8), 100);
  assert.equal(soil.finerAt(pts, 1), 60);
  close(soil.finerAt(pts, Math.sqrt(8)), 80, 1e-9);
  assert.equal(soil.finerAt(pts, Math.sqrt(2)), 60);
  assert.equal(soil.finerAt(pts, 0.3), null);
  assert.deepEqual([14.9, 15, 34.9, 35, 59.9, 60, 79.9, 80, 100].map(soil.sandZone), [null, 'I', 'I', 'II', 'II', 'III', 'III', 'IV', 'IV']);
  assert.match(soil.gradingVerdict('gravel', 4, 1), /^Well graded/);
  assert.match(soil.gradingVerdict('sand', 4, 1), /^Poorly graded: Cu 4 is below 6/);
  assert.match(soil.gradingVerdict('sand', 7, 3.2), /^Poorly graded: Cc 3\.2 is outside 1 to 3/);
});

// ---------- Rankine earth pressure and gravity wall ----------

const WALL = 'earth-pressure-retaining-wall';

test('earth pressure coefficients: Rankine values, sloping backfill and Coulomb equivalence', () => {
  const level = soil.earthPressureCoefficients(30);
  close(level.ka, 1 / 3, 1e-12);
  close(level.kp, 3, 1e-12);
  close(level.k0, 0.5, 1e-12);
  const flat = soil.earthPressureCoefficients(0);
  assert.deepEqual([flat.ka, flat.k0], [1, 1]);
  close(flat.kp, 1, 1e-12);
  close(soil.earthPressureCoefficients(30, 10).ka, 0.3495, 1e-4);
  close(soil.earthPressureCoefficients(30, 30).ka, Math.cos(Math.PI / 6), 1e-9); // β = φ: Ka = cos β
  // Coulomb's Ka for a vertical wall with wall friction δ = β equals Rankine's
  const [p, b] = [(35 * Math.PI) / 180, (12 * Math.PI) / 180];
  const coulomb = Math.cos(p) ** 2 / (Math.cos(b) * (1 + Math.sqrt((Math.sin(p + b) * Math.sin(p - b)) / Math.cos(b) ** 2)) ** 2);
  close(soil.earthPressureCoefficients(35, 12).ka, coulomb, 1e-9);
});

test('retaining wall: the defaults reproduce the hand calculation', () => {
  // Ka = 1/3, Pa = 48 + 13.33 = 61.33 kN/m at (48 × 4/3 + 13.33 × 2)/61.33 = 1.478 m; W = 57.6 + 105.6 = 163.2 kN/m
  close(val(WALL, {}, 'Active thrust Pa'), 61.33, 1e-2);
  close(val(WALL, {}, 'Wall weight W'), 163.2, 1e-9);
  close(val(WALL, {}, 'Overturning moment'), 90.67, 1e-2);
  close(val(WALL, {}, 'Resisting moment'), 298.88, 1e-2);
  close(val(WALL, {}, 'Factor of safety against overturning'), 3.3, 1e-2);
  close(val(WALL, {}, 'Factor of safety against sliding'), 1.6, 1e-2);
  close(val(WALL, {}, 'Eccentricity'), 0.124, 1e-3);
  close(val(WALL, {}, 'Maximum base pressure'), 73.8, 0.05);
  close(val(WALL, {}, 'Minimum base pressure'), 42.78, 0.01);
  assert.match(row(WALL, {}, 'Factor of safety against overturning').hint, /^Safe/);
  assert.match(row(WALL, {}, 'Eccentricity').hint, /^Inside the middle third \(B\/6 = 0\.467 m\)/);
  assert.match(row(WALL, {}, 'Maximum base pressure').hint, /^Within the allowable 200 kPa, at the toe/);
  assert.equal(out(WALL, {}).table.rows.length, 4);
});

test('retaining wall: sloping backfill gives an inclined thrust with a vertical component at the heel', () => {
  const v = { beta: '10', q: '0' };
  const ka = soil.earthPressureCoefficients(30, 10).ka;
  const pa = 0.5 * ka * 18 * 16;
  const ph = pa * Math.cos(Math.PI / 18);
  const pv = pa * Math.sin(Math.PI / 18);
  close(val(WALL, v, 'Active thrust Pa'), pa, 0.01);
  close(val(WALL, v, 'Total horizontal force'), ph, 0.01);
  close(val(WALL, v, 'Total vertical force'), 163.2 + pv, 0.01);
  close(val(WALL, v, 'Factor of safety against overturning'), (298.88 + pv * 2.8) / (ph * (4 / 3)), 0.01);
  close(val(WALL, v, 'Factor of safety against sliding'), (0.6 * (163.2 + pv)) / ph, 0.01);
});

test('retaining wall: overturning, partial base contact and the cohesive tension crack', () => {
  const slim = out(WALL, { t: '0.3', bw: '0.5' });
  assert.ok(slim.rows[0].value < 1);
  assert.match(slim.rows[0].hint, /^Unsafe/);
  assert.match(slim.rows.find((r) => r.label === 'Maximum base pressure').value, /overturns/);
  // The resultant is outside the middle third but inside the base: triangular bearing pressure over 3x
  const w = soil.gravityWall({ h: 4, t: 0.6, bw: 2, gw: 24, mu: 0.6, thrust: 61.333, arm: 1.4783, beta: 0 });
  close(w.x, (160.64 - 90.667) / 124.8, 1e-3);
  assert.equal(w.inside, false);
  close(w.contact, 3 * w.x, 1e-9);
  close(w.qmax, (2 * 124.8) / (3 * w.x), 1e-9);
  assert.equal(w.qmin, 0);
  // c = 10 kPa: tension crack zc = 2c/(γ√Ka) = 1.9245 m, Pa = ½Kaγh² − 2c√Ka·h + 2c²/γ = 12.92 kN/m
  const clay = { mode: 'pressure', c: '10', q: '0' };
  close(val(WALL, clay, 'Depth of tension crack'), 1.9245, 1e-3);
  close(val(WALL, clay, 'Active thrust Pa'), 12.923, 6e-3);
  close(val(WALL, clay, 'Height of Pa above the base'), (4 - 1.9245) / 3, 1e-3);
  assert.match(row(WALL, { c: '10', q: '0' }, 'Factor of safety against sliding').hint, /^Safe/);
  const deep = out(WALL, { mode: 'pressure', c: '100', q: '0' });
  assert.equal(deep.rows[0].value, 0);
  assert.match(deep.rows.find((r) => r.label.startsWith('Depth of tension crack')).hint, /no active thrust/);
  assert.equal(val(WALL, { c: '100', q: '0' }, 'Factor of safety against sliding'), 'No thrust acts on the wall');
});

test('earth pressure only: Kp, K0, passive and at-rest thrust of the default soil', () => {
  const only = { mode: 'pressure' };
  close(val(WALL, only, 'Active coefficient Ka'), 0.3333, 1e-4);
  assert.equal(val(WALL, only, 'Passive coefficient Kp'), 3);
  assert.equal(val(WALL, only, 'At-rest coefficient K0'), 0.5);
  close(val(WALL, only, 'Passive thrust Pp'), 0.5 * 3 * 18 * 16 + 3 * 10 * 4, 1e-6);
  close(val(WALL, only, 'At-rest thrust P0'), 0.5 * (0.5 * 18 * 16 + 10 * 4), 1e-6);
  const { table } = out(WALL, only);
  assert.deepEqual(table.rows[0], [0, 3.33, 5, 30]);
  assert.deepEqual(table.rows.at(-1), [4, 27.33, 41, 246]); // σ = K (18 × 4 + 10)
  fails(WALL, { phi: '20', beta: '25' }, /cannot be steeper than the friction angle/);
  fails(WALL, { c: '5', beta: '10' }, /level backfill only/);
  fails(WALL, { t: '3' }, /top width t cannot be more than the base width/);
  assert.ok(run(tool(WALL), { ...defaults(tool(WALL)), mode: 'pressure', t: '3' }).ok);
});

// ---------- Consolidation ----------

const CONS = 'consolidation-settlement';

test('consolidation settlement: the normally consolidated default and the overconsolidated branches', () => {
  // Sc = Cc·H/(1 + e0)·log10((σ0′ + Δσ)/σ0′) = 0.3 × 4/1.9 × log10(130/80) = 0.13317 m
  assert.equal(val(CONS, {}, 'Primary consolidation settlement Sc'), 133.2);
  assert.match(row(CONS, {}, 'Primary consolidation settlement Sc').hint, /^Normally consolidated/);
  assert.equal(val(CONS, {}, 'Vertical strain'), 3.329);
  assert.equal(val(CONS, {}, 'Void ratio after consolidation'), 0.8367); // e0 − ΔH(1 + e0)/H
  assert.equal(val(CONS, {}, 'Coefficient of volume compressibility mv'), 0.6659);
  assert.equal(val(CONS, {}, 'Coefficient of compressibility av'), 1.265); // mv (1 + e0)
  assert.equal(val(CONS, { sigc: '' }, 'Primary consolidation settlement Sc'), 133.2);
  const cross = { sigc: '100' }; // Cs from 80 to 100 kPa, then Cc from 100 to 130 kPa
  assert.equal(val(CONS, cross, 'Primary consolidation settlement Sc'), 82.2);
  assert.match(row(CONS, cross, 'Primary consolidation settlement Sc').hint, /^Overconsolidated: Cs up to/);
  assert.equal(val(CONS, cross, 'Overconsolidation ratio'), 1.25);
  const recompression = { sigc: '200' }; // the whole increase stays on the recompression curve
  assert.equal(val(CONS, recompression, 'Primary consolidation settlement Sc'), 22.2);
  assert.match(row(CONS, recompression, 'Primary consolidation settlement Sc').hint, /recompression curve/);
  assert.equal(val(CONS, { dsig: '0' }, 'Primary consolidation settlement Sc'), 0);
  fails(CONS, { sigc: '50' }, /cannot be below the present effective stress/);
  fails(CONS, { cc: '5', e0: '0.2', dsig: '1e5' }, /use up all the voids/);
});

test('consolidation settlement: time rate follows Terzaghi’s Tv and U table', () => {
  const time = { mode: 'time' };
  assert.equal(val(CONS, time, 'Time factor Tv'), 0.5); // cv·t/Hdr² = 2 × 1/2²
  assert.equal(val(CONS, time, 'Degree of consolidation U'), 76.4);
  assert.equal(val(CONS, time, 'Settlement at time t'), 101.7);
  assert.equal(val(CONS, time, 'Settlement still to come'), 31.4);
  assert.equal(val(CONS, time, 'Time to reach U = 90%'), 1.696); // Tv = 0.848, t = 0.848 × 2²/2
  assert.equal(val(CONS, time, 'Drainage path Hdr'), 2);
  assert.equal(val(CONS, { mode: 'time', drainage: 'single' }, 'Drainage path Hdr'), 4);
  assert.equal(val(CONS, { mode: 'time', drainage: 'single' }, 'Degree of consolidation U'), 39.89); // U = √(4Tv/π), Tv = 0.125
  assert.equal(val(CONS, { mode: 'time', t: '0' }, 'Settlement at time t'), 0);
  assert.equal(val(CONS, { mode: 'time', t: '100' }, 'Settlement still to come'), 0);
  assert.equal(val(CONS, { mode: 'time', u: '50' }, 'Time to reach U = 50%'), 0.3935); // Tv = 0.1967
  const { table } = out(CONS, time);
  assert.deepEqual(table.rows.map((r) => r[0]), [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99]);
  assert.deepEqual(table.rows.filter((r) => [50, 90, 99].includes(r[0])).map((r) => r[1]), [0.197, 0.848, 1.78]);
});

test('consolidation library: U(Tv), Tv(U), laboratory cv and Cc correlations', () => {
  for (const [u, tv] of [[0.1, 0.00785], [0.5, 0.197], [0.6, 0.286], [0.9, 0.848], [0.95, 1.129], [0.99, 1.781]]) {
    close(soil.timeFactor(u), tv, 6e-4);
    close(soil.degreeOfConsolidation(tv), u, 6e-4);
  }
  assert.equal(soil.degreeOfConsolidation(0), 0);
  close(soil.degreeOfConsolidation(0.05), 0.2523, 1e-3);
  close(soil.degreeOfConsolidation(100), 1, 1e-12);
  const lab = soil.cvFromLab({ hLab: 20, t90: 12, t50: 3 });
  close(lab.t90, (0.848 * 100) / 12, 1e-9);
  close(lab.t50, (0.197 * 100) / 3, 1e-9);
  assert.equal(soil.cvFromLab({ hLab: 20, t90: null, t50: 3 }).t90, null);
  close(soil.compressionIndexFromLL(55).undisturbed, 0.405, 1e-12);
  close(soil.compressionIndexFromLL(55).remoulded, 0.315, 1e-12);
});

test('consolidation settlement: Cv from oedometer data and Cc from the liquid limit', () => {
  const lab = { mode: 'cv' };
  assert.equal(val(CONS, lab, 'Cv from t90'), 3.714); // 0.848 × 10²/12 mm²/min × 525600 min/year
  assert.equal(val(CONS, lab, 'Cv from t50'), 3.451);
  assert.equal(val(CONS, lab, 'Drainage path of the specimen Hdr'), 10);
  assert.match(row(CONS, lab, 'Cv from t90').hint, /0\.00118 cm²\/s/);
  assert.ok(!out(CONS, { mode: 'cv', t90: '' }).rows.some((r) => r.label.startsWith('Cv from t90')));
  fails(CONS, { mode: 'cv', t90: '', t50: '' }, /Enter t90, t50 or both/);
  assert.equal(val(CONS, { mode: 'cc' }, 'Cc of undisturbed clay'), 0.405);
  assert.equal(val(CONS, { mode: 'cc' }, 'Cc of remoulded clay'), 0.315);
  fails(CONS, { mode: 'cc', ll: '10' }, /liquid limit must be above 10%/);
});

// ---------- SCS curve number ----------

const SCS = 'scs-curve-number-runoff';
const runoff = (p, cn, lambda = 0.2) => {
  const s = 25400 / cn - 254;
  return p > lambda * s ? (p - lambda * s) ** 2 / (p + (1 - lambda) * s) : 0;
};

test('SCS curve number: the worked example P = 100 mm, CN = 75 over 25 ha', () => {
  close(val(SCS, {}, 'Potential maximum retention S'), 84.67, 1e-2);
  close(val(SCS, {}, 'Initial abstraction Ia'), 16.93, 1e-2);
  close(val(SCS, {}, 'Direct runoff depth Q'), 41.14, 5e-3);
  close(val(SCS, {}, 'Runoff volume'), 10284.3, 0.1); // 41.137 mm × 25 ha × 10 m³ per mm per ha
  close(out(SCS, {}).rows.find((r) => r.unit === 'ha·m').value, 1.0284, 1e-4);
  close(val(SCS, {}, 'Runoff coefficient Q/P'), 0.411, 1e-3);
  close(val(SCS, {}, 'Rainfall retained'), 58.86, 5e-3);
  assert.equal(val(SCS, { p: '10' }, 'Direct runoff depth Q'), 0);
  assert.match(row(SCS, { p: '10' }, 'Direct runoff depth Q').hint, /no runoff/);
  assert.equal(val(SCS, { p: '0' }, 'Runoff coefficient Q/P'), 0);
  assert.equal(val(SCS, { cn: '100', p: '50' }, 'Direct runoff depth Q'), 50);
  close(val(SCS, { lambda: '0.3' }, 'Direct runoff depth Q'), runoff(100, 75, 0.3), 5e-3);
  close(val(SCS, { lambda: '0' }, 'Direct runoff depth Q'), 100 ** 2 / (100 + 84.667), 5e-3);
});

test('SCS curve number: moisture conditions and the land-use table', () => {
  close(val(SCS, { amc: 'I' }, 'Curve number used'), (4.2 * 75) / (10 - 0.058 * 75), 5e-3); // 55.75
  close(val(SCS, { amc: 'III' }, 'Curve number used'), (23 * 75) / (10 + 0.13 * 75), 5e-3); // 87.34
  assert.ok(val(SCS, { amc: 'I' }, 'Direct runoff depth Q') < val(SCS, {}, 'Direct runoff depth Q'));
  assert.ok(val(SCS, { amc: 'III' }, 'Direct runoff depth Q') > val(SCS, {}, 'Direct runoff depth Q'));
  assert.equal(val(SCS, { landUse: 'residential', soil: 'C' }, 'Curve number used'), 90);
  assert.equal(val(SCS, { landUse: 'paved', soil: 'A' }, 'Curve number used'), 98);
  close(val(SCS, { landUse: 'woods-good', soil: 'D', amc: 'III' }, 'Curve number used'), 88.51, 5e-3);
  assert.match(row(SCS, { landUse: 'fallow', soil: 'A' }, 'Curve number used').hint, /^Fallow \(bare soil\), soil group A: CN 77 for AMC II/);
  assert.equal(val(SCS, { landUse: 'fallow', soil: 'B', cn: '40' }, 'Curve number used'), 86);
  // USDA NEH-4 / TR-55 values for soil groups A, B, C, D (AMC II)
  const table = Object.fromEntries(hydro.LAND_USES.map(([id, , cns]) => [id, cns.join('/')]));
  assert.deepEqual(table, {
    fallow: '77/86/91/94', 'row-straight': '67/78/85/89', 'row-contour': '65/75/82/86', 'small-grain': '63/75/83/87',
    'pasture-fair': '49/69/79/84', 'pasture-good': '39/61/74/80', meadow: '30/58/71/78', 'woods-fair': '36/60/73/79',
    'woods-good': '30/55/70/77', farmstead: '59/74/82/86', 'dirt-road': '72/82/87/89', residential: '77/85/90/92',
    commercial: '89/92/94/95', paved: '98/98/98/98',
  });
  for (const [, , cns] of hydro.LAND_USES) assert.ok(cns.every((c, i) => i === 0 || c >= cns[i - 1]), 'CN never falls from soil group A to D');
  assert.equal(options(tool(SCS).inputs.find((i) => i.id === 'landUse')).length, 15);
  for (const cn of [1, 50, 100]) for (const amc of ['I', 'II', 'III']) assert.ok(hydro.adjustForMoisture(cn, amc) <= 100);
});

test('SCS curve number: daily rainfall series treats every day as a separate storm', () => {
  const days = [5, 12, 0, 48, 95, 30, 0, 8];
  const q = days.map((p) => runoff(p, 75));
  const series = { mode: 'series' };
  close(val(SCS, series, 'Total direct runoff'), q.reduce((a, b) => a + b), 5e-3);
  close(val(SCS, series, 'Total runoff volume'), q.reduce((a, b) => a + b) * 250, 0.1);
  assert.equal(val(SCS, series, 'Total rainfall'), 198);
  assert.match(row(SCS, series, 'Total direct runoff').hint, /^3 of 8 days/);
  const { table } = out(SCS, series);
  assert.equal(table.rows.length, 8);
  assert.deepEqual(table.rows[4].slice(0, 4), [5, 95, 37.45, 160]);
  close(table.rows[7][4], q.reduce((a, b) => a + b), 5e-3);
  assert.equal(val(SCS, { mode: 'series', series: '1, 2\n3' }, 'Total rainfall'), 6);
  fails(SCS, { mode: 'series', series: '' }, /Daily rainfall/);
  fails(SCS, { mode: 'series', series: '10\nabc' }, /"abc" is not a number/);
  fails(SCS, { mode: 'series', series: '10\n-3' }, /between 0 and 5000/);
  fails(SCS, { mode: 'series', series: Array(367).fill(1).join('\n') }, /at most 366/);
  assert.ok(run(tool(SCS), { ...defaults(tool(SCS)), series: '' }).ok);
});

// ---------- Water treatment ----------

const WTP = 'water-treatment-unit-sizing';

test('water treatment: sedimentation tank sizing and the Stokes particle', () => {
  const sed = { mode: 'sed' };
  close(val(WTP, sed, 'Area for the surface overflow rate'), 250, 1e-9); // 10 000 m³/d ÷ 40
  close(val(WTP, sed, 'Area for the detention time'), 357.14, 5e-3); // 10 000 × 3/24 ÷ 3.5
  close(val(WTP, sed, 'Plan area adopted'), 357.14, 5e-3);
  assert.match(row(WTP, sed, 'Plan area adopted').hint, /detention time/);
  assert.match(val(WTP, sed, 'Rectangular tank'), /^9\.45 m × 37\.8 m$/);
  close(val(WTP, sed, 'Weir length needed'), 33.33, 5e-3);
  close(val(WTP, sed, 'Tank volume'), 1250, 1e-9);
  close(val(WTP, sed, 'Surface overflow rate provided'), 28, 1e-9);
  close(val(WTP, sed, 'Detention time provided'), 3, 1e-9);
  // v = 28 m/d = 3.24e-4 m/s; d = √(18μv/(g(ρs − ρ))) with μ = 1.002e-3 Pa·s, ρ = 998.2 kg/m³: 19.0 µm
  close(val(WTP, sed, 'Smallest particle removed'), 19, 0.05);
  assert.match(row(WTP, sed, 'Smallest particle removed').hint, /Stokes’ law holds/);
  assert.match(row(WTP, { mode: 'sed', det: '1', depth: '10' }, 'Plan area adopted').hint, /surface overflow rate/);
  close(val(WTP, { mode: 'sed', shape: 'circ' }, 'Diameter of the circular tank'), Math.sqrt((4 * 357.14) / Math.PI), 5e-3);
  assert.match(row(WTP, { mode: 'sed', shape: 'circ' }, 'Weir length needed').hint, /is enough/);
  assert.match(row(WTP, { mode: 'sed', shape: 'circ', weirLoad: '100' }, 'Weir length needed').hint, /too short/);
  assert.match(row(WTP, { mode: 'sed', sor: '1000', det: '0.01', depth: '20' }, 'Smallest particle removed').hint, /only approximate/);
  assert.match(val(WTP, { mode: 'sed', ratio: '2' }, 'Rectangular tank'), /^13\.36 m × 26\.73 m$/);
});

test('water treatment: rapid sand filters, mixers and chemical doses', () => {
  const filter = { mode: 'filter' };
  close(val(WTP, filter, 'Total filter area'), 83.33, 5e-3); // 10 000 ÷ 24 ÷ 5 m/h
  assert.equal(val(WTP, filter, 'Number of filter units'), 4); // ⌈1.22 √10⌉
  close(val(WTP, filter, 'Area of each unit'), 20.83, 5e-3);
  assert.match(val(WTP, filter, 'Plan size of each unit'), /^4\.08 m × 5\.1 m$/); // L : B = 1.25
  assert.match(val(WTP, { mode: 'filter', fRatio: '2', ratio: '9' }, 'Plan size of each unit'), /^3\.23 m × 6\.45 m$/);
  close(val(WTP, filter, 'Backwash water per cycle'), 125, 1e-9); // 36 m/h × 20.83 m² × 10 min
  close(val(WTP, filter, 'Backwash flow rate'), 12.5, 1e-9);
  close(val(WTP, filter, 'Filtration rate with one unit out'), 6.67, 5e-3);
  assert.deepEqual([0.5, 1, 4, 10, 100].map((q) => treatment.rapidSandFilter({ q, rate: 5, bwRate: 36, bwTime: 10, ratio: 1.25 }).units), [2, 2, 3, 4, 13]);

  const mix = { mode: 'mix' };
  close(val(WTP, mix, 'Flash mixer volume'), 3.47, 5e-3); // 10 000 m³/d × 30 s
  close(val(WTP, mix, 'Flash mixer power'), (700 ** 2 * 1.002e-3 * 3.4722) / 1000, 0.02);
  assert.equal(val(WTP, mix, 'Flash mixer G·t'), 21000);
  close(val(WTP, mix, 'Flocculator volume'), 138.89, 5e-3);
  close(val(WTP, mix, 'Flocculator power'), (50 ** 2 * 1.002e-3 * 138.89) / 1000, 5e-3);
  assert.equal(val(WTP, mix, 'Flocculator G·t'), 60000);
  assert.ok(val(WTP, { mode: 'mix', temp: '5' }, 'Flocculator power') > val(WTP, mix, 'Flocculator power'));

  const chem = { mode: 'chem' };
  assert.equal(val(WTP, chem, 'Chlorine required'), 17); // 10 000 m³/d × (1.2 + 0.5) mg/L
  close(val(WTP, chem, 'Bleaching powder required'), 56.67, 5e-3);
  assert.equal(val(WTP, chem, 'Alum required'), 300);
  assert.equal(val(WTP, chem, 'Alkalinity consumed by the alum'), 15);
  assert.equal(val(WTP, chem, 'Alkalinity consumed per day'), 150);
  assert.equal(val(WTP, { mode: 'chem', avail: '100', alum: '0' }, 'Bleaching powder required'), 17);
});

test('water treatment library: water properties', () => {
  near(treatment.waterViscosity(20), 1.002e-3, 2e-3);
  near(treatment.waterViscosity(40), 0.653e-3, 5e-3);
  near(treatment.waterViscosity(0), 1.787e-3, 0.02);
  near(treatment.waterDensity(20), 998.2, 1e-4);
  near(treatment.waterDensity(4), 1000, 1e-4);
  near(treatment.waterDensity(40), 992.2, 1e-4);
});

// ---------- Open-channel flow ----------

const CHANNEL = 'open-channel-critical-normal-depth';
const G = 9.80665;
const rect = { shape: 'rect', b: '3' };
const energy = (sec, q, y) => y + q ** 2 / (2 * G * sec.a ** 2);

test('open channel: the default trapezoid (b = 3 m, z = 1.5, S0 = 0.0004, n = 0.015, Q = 10 m³/s)', () => {
  // Normal and critical depths from a separate Newton solution of Manning and A³/T = Q²/g
  near(val(CHANNEL, {}, 'Normal depth yn'), 1.49608, 1e-3);
  near(val(CHANNEL, {}, 'Critical depth yc'), 0.89174, 1e-3);
  near(val(CHANNEL, {}, 'Flow velocity V'), 1.2746, 1e-3);
  near(val(CHANNEL, {}, 'Flow area A'), 7.8456, 1e-3);
  near(val(CHANNEL, {}, 'Froude number Fr'), 0.3976, 2e-3);
  assert.match(row(CHANNEL, {}, 'Froude number Fr').hint, /^Subcritical flow/);
  near(val(CHANNEL, {}, 'Critical velocity Vc'), 2.585, 1e-3);
  near(val(CHANNEL, {}, 'Critical slope Sc'), 0.0028279, 1e-3);
  assert.match(row(CHANNEL, {}, 'Critical slope Sc').hint, /^Mild slope/);
  near(val(CHANNEL, {}, 'Minimum specific energy Emin'), 1.2324, 1e-3);
  near(val(CHANNEL, {}, 'Specific energy at yn'), 1.4961 + 1.2746 ** 2 / (2 * G), 1e-3);
  assert.match(row(CHANNEL, { s0: '0.01' }, 'Froude number Fr').hint, /^Supercritical flow/);
  assert.match(row(CHANNEL, { s0: '0.01' }, 'Critical slope Sc').hint, /^Steep slope/);
  near(val(CHANNEL, { s0: '0.0028279' }, 'Normal depth yn'), val(CHANNEL, {}, 'Critical depth yc'), 2e-3);
});

test('open channel: rectangular and triangular sections against closed forms', () => {
  near(val(CHANNEL, rect, 'Normal depth yn'), 2.58774, 1e-3);
  near(val(CHANNEL, rect, 'Critical depth yc'), (100 / (G * 9)) ** (1 / 3), 1e-3); // yc = (q²/g)^(1/3)
  near(val(CHANNEL, { shape: 'rect', b: '1', q: '4' }, 'Critical depth yc'), 1.177, 1e-3);
  near(val(CHANNEL, rect, 'Minimum specific energy Emin'), 1.5 * val(CHANNEL, rect, 'Critical depth yc'), 2e-3); // Emin = 1.5 yc
  const z = 1.5;
  const tri = { shape: 'tri' };
  near(val(CHANNEL, tri, 'Normal depth yn'), ((10 * 0.015 * (2 * Math.sqrt(1 + z * z)) ** (2 / 3)) / (z ** (5 / 3) * Math.sqrt(0.0004))) ** (3 / 8), 1e-3);
  near(val(CHANNEL, tri, 'Critical depth yc'), ((2 * 100) / (G * z * z)) ** (1 / 5), 1e-3); // A³/T = z²y⁵/2
  near(val(CHANNEL, { shape: 'trap', z: '0' }, 'Normal depth yn'), val(CHANNEL, rect, 'Normal depth yn'), 1e-9);
  fails(CHANNEL, { shape: 'tri', z: '0' }, /needs a side slope z above 0/);
});

test('open channel: circular pipe, full-pipe ratios and pipes that are too small', () => {
  const pipe = { shape: 'circ', b: '1.5', q: '1.2' };
  near(val(CHANNEL, pipe, 'Normal depth yn'), 1.2024, 1e-3);
  near(val(CHANNEL, pipe, 'Critical depth yc'), 0.55683, 1e-3);
  near(val(CHANNEL, pipe, 'Depth ratio yn/D'), 1.2024 / 1.5, 1e-3);
  const full = ((Math.PI * 1.5 ** 2) / 4) * (1.5 / 4) ** (2 / 3) * Math.sqrt(0.0004) / 0.015; // Qfull = A R^(2/3) S^½ / n
  near(val(CHANNEL, pipe, 'Discharge ratio Q/Qfull'), 1.2 / full, 2e-3);
  assert.match(row(CHANNEL, pipe, 'Discharge ratio Q/Qfull').hint, new RegExp(`Qfull = ${full.toPrecision(4)}`));
  near(val(CHANNEL, pipe, 'Velocity ratio V/Vfull'), 1.14, 5e-3);
  // y/D = 0.5 gives A³/T = π³D⁵/512, so Q² = g π³ D⁵/512 puts the critical depth at exactly D/2
  near(val(CHANNEL, { mode: 'energy', shape: 'circ', b: '2', y: '0.5', q: String(Math.sqrt((G * Math.PI ** 3 * 32) / 512)) }, 'Critical depth yc'), 1, 1e-6);
  fails(CHANNEL, { shape: 'circ', b: '0.3', q: '5' }, /at most .* m³\/s with a free surface/);
  fails(CHANNEL, { shape: 'circ', mode: 'depth', b: '1', y: '1' }, /less than the pipe diameter/);
  assert.equal(hydro.normalDepth({ shape: 'circ', b: '1', z: 0, q: 100, s0: 0.001, n: 0.013 }).y, null);
  assert.ok(Number.isFinite(hydro.normalDepth({ shape: 'circ', b: '1', z: 0, q: 100, s0: 0.001, n: 0.013 }).capacity));
});

test('open channel: properties at a depth, specific energy and the alternate depth', () => {
  const depth = { mode: 'depth' };
  near(val(CHANNEL, depth, 'Froude number Fr'), 0.5934, 2e-3);
  near(val(CHANNEL, depth, 'Flow velocity V'), 10 / 5.76, 1e-3);
  near(val(CHANNEL, depth, 'Specific energy E'), 1.2 + (10 / 5.76) ** 2 / (2 * G), 1e-3);
  near(val(CHANNEL, depth, 'Uniform-flow discharge'), 6.542, 1e-3);
  assert.match(row(CHANNEL, depth, 'Froude number Fr').hint, /above the critical depth/);
  assert.match(row(CHANNEL, { mode: 'depth', y: '0.5' }, 'Froude number Fr').hint, /^Supercritical flow: the depth is below/);

  const mode = { mode: 'energy' };
  near(val(CHANNEL, mode, 'Specific energy E'), 1.35368, 1e-3);
  near(val(CHANNEL, mode, 'Alternate depth'), 0.68583, 1e-3);
  assert.match(row(CHANNEL, mode, 'Alternate depth').hint, /^Supercritical flow/);
  const lower = { mode: 'energy', shape: 'rect', b: '1', q: '4', y: '0.5' }; // supercritical depth: the alternate is subcritical
  const alt = val(CHANNEL, lower, 'Alternate depth');
  const rectSection = (d) => ({ a: d });
  near(energy(rectSection(alt), 4, alt), energy(rectSection(0.5), 4, 0.5), 1e-3);
  assert.ok(alt > 1.177);
  assert.match(row(CHANNEL, lower, 'Alternate depth').hint, /^Subcritical flow/);
  const { table } = out(CHANNEL, mode);
  assert.equal(table.rows.length, 15);
  assert.deepEqual(table.rows.map((r) => r[0]), [...table.rows.map((r) => r[0])].sort((a, b) => a - b));
  const emin = Math.min(...table.rows.map((r) => r[4]));
  near(emin, val(CHANNEL, mode, 'Minimum specific energy Emin'), 1e-2);
  const half = { mode: 'energy', shape: 'circ', b: '1', q: '0.5' }; // pipe: yc = 0.398 m, E at the crown = 1.02 m
  const pipeAlt = val(CHANNEL, { ...half, y: '0.3' }, 'Alternate depth');
  const pipeEnergy = (d) => energy(hydro.section('circ', 1, 0, d), 0.5, d);
  near(pipeEnergy(pipeAlt), pipeEnergy(0.3), 1e-3);
  assert.ok(pipeAlt > 0.5 && pipeAlt < 0.6);
  assert.equal(val(CHANNEL, { ...half, y: '0.2' }, 'Alternate depth'), 'None inside the pipe');
});

test('open channel: the best hydraulic section carries Q with R = y/2', () => {
  const sec = (shape, b, z, y) => hydro.section(shape, b, z, y);
  const best = (v, label) => val(CHANNEL, { mode: 'best', ...v }, label);
  // Rectangle: y^(8/3) = Q n / (2 (1/2)^(2/3) √S0), b = 2y
  const y = ((10 * 0.015) / (2 * 0.5 ** (2 / 3) * Math.sqrt(0.0004))) ** (3 / 8);
  near(best({ shape: 'rect' }, 'Depth y'), y, 1e-3);
  near(best({ shape: 'rect' }, 'Bottom width b'), 2 * y, 1e-3);
  const yt = best({}, 'Depth y');
  const bt = best({}, 'Bottom width b');
  near(bt, 2 * yt * (Math.sqrt(1 + 1.5 ** 2) - 1.5), 2e-3);
  near(hydro.manningFlow(sec('trap', bt, 1.5, yt), 0.015, 0.0004), 10, 3e-3);
  near(best({}, 'Hydraulic radius R = A/P'), yt / 2, 2e-3);
  const yd = best({ shape: 'circ' }, 'Depth y');
  near(best({ shape: 'circ' }, 'Pipe diameter D'), 2 * yd, 1e-3);
  near(hydro.manningFlow(sec('circ', 2 * yd, 0, yd), 0.015, 0.0004), 10, 3e-3);
  const yr = best({ shape: 'tri' }, 'Depth y');
  assert.equal(best({ shape: 'tri' }, 'Side slope z'), 1);
  near(hydro.manningFlow(sec('tri', 0, 1, yr), 0.015, 0.0004), 10, 3e-3);
  near(best({ shape: 'tri' }, 'Hydraulic radius R = A/P'), yr / (2 * Math.SQRT2), 2e-3);
});

// ---------- Compressible flow ----------

const GAS = 'compressible-flow-isentropic-shock';

test('isentropic relations match the standard gas-dynamics tables', () => {
  // [M, T/T0, p/p0, ρ/ρ0, A/A*] for γ = 1.4 (NACA Report 1135, Anderson Appendix A)
  for (const [M, t, p, rho, a] of [[0.5, 0.952381, 0.843019, 0.88517, 1.339844], [1, 0.833333, 0.528282, 0.633938, 1], [2, 0.555556, 0.127805, 0.230048, 1.6875], [3, 0.357143, 0.027224, 0.076226, 4.234568], [5, 0.166667, 0.00189, 0.01134, 25]]) {
    near(gas.temperatureRatio(M, 1.4), t, 1e-5);
    near(gas.pressureRatio(M, 1.4), p, 5e-4);
    near(gas.densityRatio(M, 1.4), rho, 5e-4);
    near(gas.areaRatio(M, 1.4), a, 1e-5);
  }
  near(gas.temperatureRatio(2, 1.3), 0.625, 1e-9);
  near(gas.pressureRatio(2, 1.3), 0.130461, 1e-5);
  near(gas.densityRatio(2, 1.3), 0.208737, 1e-5);
  near(gas.areaRatio(2, 1.3), 1.773188, 1e-6);
  for (const [M, nu] of [[1.5, 11.9052], [2, 26.3798], [3, 49.7573], [5, 76.9202]]) near(gas.prandtlMeyer(M, 1.4), nu, 1e-5);
  near(gas.machAngle(2), 30, 1e-12);
  near(gas.machAngle(3), 19.4712, 1e-5);
  close(gas.prandtlMeyer(1, 1.4), 0, 1e-12);
  near(gas.chokedFlow(101325, 300, 1e-3, 1.4, 287), 0.23645, 1e-4); // 0.0404 p0 A*/√T0
});

test('isentropic inverse problems and the tool rows', () => {
  near(gas.machFromAreaRatio(1.6875, 1.4, true), 2, 1e-9);
  near(gas.machFromAreaRatio(1.6875, 1.4, false), 0.372244, 1e-5);
  near(gas.machFromAreaRatio(25, 1.4, true), 5, 1e-9);
  assert.equal(gas.machFromAreaRatio(1, 1.4, true), 1);
  for (const ar of [1.01, 2, 10, 1000]) for (const sup of [true, false]) near(gas.areaRatio(gas.machFromAreaRatio(ar, 1.4, sup), 1.4), ar, 1e-8);
  near(gas.machFromPressureRatio(0.127805, 1.4), 2, 1e-5);
  assert.equal(gas.machFromPressureRatio(1, 1.4), 0);

  near(val(GAS, {}, 'Temperature ratio T/T₀'), 0.55556, 1e-4);
  near(val(GAS, {}, 'Pressure ratio p/p₀'), 0.1278, 1e-3);
  near(val(GAS, {}, 'Density ratio ρ/ρ₀'), 0.23005, 1e-4);
  assert.equal(val(GAS, {}, 'Area ratio A/A*'), 1.6875);
  near(val(GAS, {}, 'Mach angle μ'), 30, 1e-9);
  near(val(GAS, {}, 'Prandtl–Meyer angle ν'), 26.38, 1e-4);
  // T0 = 300 K, p0 = 101.325 kPa, R = 287, A* = 10 cm²
  near(val(GAS, {}, 'Static temperature T'), 166.67, 1e-4);
  near(val(GAS, {}, 'Static pressure p'), 12.95, 1e-3);
  near(val(GAS, {}, 'Density ρ'), 12950.1 / (287 * 166.667), 1e-3);
  near(val(GAS, {}, 'Speed of sound a'), Math.sqrt(1.4 * 287 * 166.667), 1e-4);
  near(val(GAS, {}, 'Flow velocity V'), 2 * Math.sqrt(1.4 * 287 * 166.667), 1e-4);
  near(val(GAS, {}, 'Choked mass flow'), 0.23645, 1e-4);
  near(val(GAS, {}, 'Flow area A at this Mach number'), 16.875, 1e-9);
  const bare = out(GAS, { t0: '', p0: '', aStar: '' }).rows.map((r) => r.label);
  assert.deepEqual(bare, ['Temperature ratio T/T₀', 'Pressure ratio p/p₀', 'Density ratio ρ/ρ₀', 'Area ratio A/A*', 'Mach angle μ', 'Prandtl–Meyer angle ν']);
  assert.equal(val(GAS, { M: '0' }, 'Area ratio A/A*'), 'Infinite at M = 0');
  assert.equal(val(GAS, { M: '0.5' }, 'Pressure ratio p/p₀'), 0.84302);
  assert.ok(!out(GAS, { M: '0.5' }).rows.some((r) => r.label.startsWith('Mach angle')));
  const area = { mode: 'area' };
  near(val(GAS, area, 'Mach number M'), 2, 1e-5);
  near(val(GAS, { ...area, branch: 'sub' }, 'Mach number M'), 0.37224, 1e-4);
  assert.equal(row(GAS, { ...area, branch: 'sub' }, 'Mach number M').hint, 'Subsonic flow');
  assert.equal(row(GAS, { ...area, aRatio: '1' }, 'Mach number M').hint, 'Sonic flow');
  near(val(GAS, { mode: 'p' }, 'Mach number M'), 2, 1e-4);
  const { table } = out(GAS, {});
  assert.equal(table.rows.length, 30);
  assert.deepEqual(table.rows[0], [0.1, 0.998, 0.99303, 0.99502, 5.8218]);
  assert.deepEqual(table.rows[19].slice(0, 2), [2, 0.55556]);
  near(val(GAS, { gamma: '1.67' }, 'Pressure ratio p/p₀'), (1 + (0.67 / 2) * 4) ** (-1.67 / 0.67), 1e-4);
});

test('normal shock relations match the tables', () => {
  // [M1, γ, M2, p2/p1, ρ2/ρ1, T2/T1, p02/p01]
  for (const [M1, g, ...expected] of [[1.5, 1.4, 0.70109, 2.45833, 1.86207, 1.32022, 0.92979], [2, 1.4, 0.57735, 4.5, 2.66667, 1.6875, 0.72087], [3, 1.4, 0.47519, 10.33333, 3.85714, 2.67901, 0.32834], [2, 1.3, 0.56288, 4.3913, 2.875, 1.52741, 0.70057], [2, 1.67, 0.60728, 4.75281, 2.28205, 2.08269, 0.76342]]) {
    const s = gas.normalShock(M1, g);
    [s.M2, s.p, s.rho, s.T, s.p0].forEach((x, i) => near(x, expected[i], 2e-5));
  }
  const m1 = gas.normalShock(1, 1.4);
  assert.deepEqual([m1.M2, m1.p, m1.rho, m1.T], [1, 1, 1, 1]);
  close(m1.p0, 1, 1e-12);
  const s = gas.normalShock(2, 1.001); // γ → 1 would overflow the power form of p02/p01
  assert.ok(s.p0 > 0 && s.p0 <= 1);

  const normal = { mode: 'normal' };
  near(val(GAS, normal, 'Downstream Mach number M₂'), 0.57735, 1e-4);
  assert.equal(row(GAS, normal, 'Downstream Mach number M₂').hint, 'Subsonic flow');
  assert.equal(val(GAS, normal, 'Static pressure ratio p₂/p₁'), 4.5);
  near(val(GAS, normal, 'Density ratio ρ₂/ρ₁'), 2.6667, 1e-4);
  assert.equal(val(GAS, normal, 'Temperature ratio T₂/T₁'), 1.6875);
  near(val(GAS, normal, 'Stagnation pressure ratio p₀₂/p₀₁'), 0.72087, 1e-4);
  near(val(GAS, normal, 'Entropy rise'), -287 * Math.log(0.72087), 1e-3);
  const { table } = out(GAS, normal);
  assert.equal(table.rows.length, 21);
  assert.deepEqual(table.rows[0], [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(table.rows[10].slice(0, 3), [2, 0.57735, 4.5]);
  fails(GAS, { mode: 'normal', M: '1' }, /greater than 1/);
  fails(GAS, { mode: 'oblique', M: '0.8' }, /greater than 1/);
  assert.ok(run(tool(GAS), { ...defaults(tool(GAS)), mode: 'normal', gamma: '1.001' }).ok);
});

test('oblique shock: weak and strong solutions against θ–β–M charts', () => {
  // [M1, θ, γ, β weak, β strong, M2 weak, p2/p1 weak, M2 strong]
  for (const [M1, theta, g, weak, strong, M2, p, M2s] of [[2, 10, 1.4, 39.31393, 83.70008, 1.64052, 1.70658, 0.6037], [3, 20, 1.4, 37.76363, 82.14667, 1.99413, 3.77126, 0.53936]]) {
    const a = gas.obliqueAngles(M1, theta, g);
    assert.equal(a.detached, false);
    near(a.weak, weak, 1e-6);
    near(a.strong, strong, 1e-6);
    const w = gas.obliqueShock(M1, a.weak, theta, g);
    near(w.M2, M2, 1e-5);
    near(w.p, p, 1e-5);
    near(gas.obliqueShock(M1, a.strong, theta, g).M2, M2s, 1e-4);
    for (const beta of [a.weak, a.strong]) { // the returned angles satisfy tan θ = 2 cot β (M² sin²β − 1)/(M²(γ + cos 2β) + 2)
      const b = (beta * Math.PI) / 180;
      close(Math.atan((2 / Math.tan(b)) * (M1 ** 2 * Math.sin(b) ** 2 - 1) / (M1 ** 2 * (g + Math.cos(2 * b)) + 2)) * (180 / Math.PI), theta, 1e-9);
    }
  }
  near(gas.obliqueAngles(5, 15, 1.4).weak, 24.32171, 1e-6);
  near(gas.obliqueShock(5, 24.32171, 15, 1.4).M2, 3.50405, 1e-5);
  near(gas.obliqueAngles(2, 15, 1.3).weak, 44.3543, 1e-6);
  for (const [M1, max] of [[1.5, 12.1127], [2, 22.9735], [3, 34.0734], [5, 41.1177], [10, 44.429]]) near(gas.obliqueAngles(M1, 1, 1.4).thetaMax, max, 1e-5);
  assert.equal(gas.obliqueAngles(2, 23, 1.4).detached, true);
  const flat = gas.obliqueAngles(2, 0, 1.4); // no turning: a Mach wave or a normal shock
  close(flat.weak, 30, 1e-6);
  close(flat.strong, 90, 1e-6);

  const oblique = { mode: 'oblique' };
  near(val(GAS, oblique, 'Shock angle β (weak solution)'), 39.314, 1e-5);
  near(val(GAS, oblique, 'Shock angle β (strong solution)'), 83.7, 1e-5);
  near(val(GAS, oblique, 'Largest deflection'), 22.974, 1e-4);
  near(val(GAS, oblique, 'Upstream normal Mach number'), 1.26714, 1e-4);
  near(val(GAS, oblique, 'Downstream Mach number M₂'), 1.6405, 1e-4);
  assert.equal(row(GAS, oblique, 'Downstream Mach number M₂').hint, 'Supersonic flow');
  near(val(GAS, oblique, 'Static pressure ratio p₂/p₁'), 1.7066, 1e-4);
  near(val(GAS, oblique, 'Temperature ratio T₂/T₁'), 1.1702, 1e-4);
  near(val(GAS, oblique, 'Stagnation pressure ratio p₀₂/p₀₁'), 0.98464, 1e-4);
  const strong = { mode: 'oblique', shockType: 'strong' };
  near(val(GAS, strong, 'Downstream Mach number M₂'), 0.6037, 1e-4);
  assert.equal(row(GAS, strong, 'Downstream Mach number M₂').hint, 'Subsonic flow');
  near(val(GAS, strong, 'Static pressure ratio p₂/p₁'), 4.4438, 1e-4);
  fails(GAS, { mode: 'oblique', theta: '25' }, /detaches into a bow shock/);
  assert.match(run(tool(GAS), { ...defaults(tool(GAS)), mode: 'oblique', theta: '25' }).error, /θmax = 22\.97°/);
});

// ---------- Every mode and shape ----------

test('every mode and shape returns a clean result or a user error for extreme inputs', () => {
  const NUMBERS = [0, 1, -1, 0.5, 2, 7, 45, 89.9, 100, 1e6, 1e9, 1e-9];
  const dirty = (x) => (typeof x === 'number' ? !Number.isFinite(x) : /\b(NaN|undefined|null|Infinity)\b|\[object/.test(String(x)));
  let runs = 0;
  for (const t of tools) {
    const base = defaults(t);
    const combos = t.inputs.filter((i) => i.type === 'select').reduce((all, s) => all.flatMap((c) => options(s).map((o) => ({ ...c, [s.id]: o.value }))), [{}]);
    for (const combo of combos) {
      for (const input of t.inputs.filter((i) => i.type === 'number')) {
        const bounds = ['min', 'max', 'gt', 'lt'].filter((k) => input[k] != null).flatMap((k) => [input[k], input[k] * 0.999, input[k] * 1.001]);
        for (const x of new Set([...NUMBERS, ...bounds, ...(input.optional ? [''] : [])])) {
          const ctx = `${t.id} ${JSON.stringify(combo)} ${input.id}=${x}`;
          const r = run(t, { ...base, ...combo, [input.id]: String(x) });
          runs++;
          if (!r.ok) {
            assert.doesNotMatch(r.error, /No valid result/, ctx);
            continue;
          }
          for (const x2 of r.out.rows) assert.ok(!dirty(x2.label) && !dirty(x2.value) && !dirty(x2.hint ?? ''), `${ctx}: ${x2.label} = ${x2.value}`);
          for (const cells of r.out.table?.rows ?? []) assert.ok(!cells.some(dirty), `${ctx}: table row ${cells}`);
        }
      }
    }
  }
  assert.ok(runs > 5000);
});
