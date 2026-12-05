import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/chemistry-more-b.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { molarMass } from '../../site/src/lib/chemistry-formula.js';
import { COMMON_CHEMICALS } from '../../site/src/lib/chemistry-common-chemicals.js';
import { ACID_BASE_ROWS, universalColour } from '../../site/src/lib/chemistry-indicators.js';
import { liebig, oxygenByDifference, volumeAtStp, dumas, kjeldahl, carius, empirical, ratioText } from '../../site/src/lib/chemistry-organic-analysis.js';
import { ACIDS, proximate, netTitre, backTitre, acidityPercent, dornic, acidValue, ffaAsOleic, saponificationValue, iodineValue, peroxideValue } from '../../site/src/lib/chemistry-food-analysis.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const val = (id, v, label) => {
  const r = out(id, v).rows.find((x) => x.label === label);
  assert.ok(r, `${id}: no row "${label}"`);
  return r.value;
};
const first = (id, v) => out(id, v).rows[0];
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);
// The tools show four significant digits, so tool output is compared with that rounding allowed
const near = (a, b, rel = 6e-4) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + 1e-12, `${a} ≉ ${b} (rel ${rel})`);

const EXPECTED_IDS = ['organic-elemental-analysis', 'common-chemicals-alloys-table', 'acid-base-indicators-ph-table', 'proximate-analysis-calculator', 'food-titration-analysis'];

test('every tool sits in a chemistry topic and has tidy metadata', () => {
  const topics = CATEGORY_BY_ID.chemistry.topics;
  assert.deepEqual(tools.map((t) => t.id).sort(), EXPECTED_IDS.slice().sort());
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a chemistry topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.equal(t.name, t.name.charAt(0).toUpperCase() + t.name.slice(1));
  }
  assert.equal(tool('organic-elemental-analysis').group, 'Organic chemistry');
  assert.equal(tool('common-chemicals-alloys-table').group, 'Inorganic chemistry');
  assert.equal(tool('acid-base-indicators-ph-table').group, 'Acids and bases');
  assert.equal(tool('proximate-analysis-calculator').group, 'Analytical chemistry');
  assert.equal(tool('food-titration-analysis').group, 'Analytical chemistry');
});

// ---------- organic-elemental-analysis: library ----------

test('Liebig: NCERT worked example gives 21.95% C and 4.58% H', () => {
  const x = liebig(0.246, 0.198, 0.1014);
  close(x.c, 21.95, 0.005);
  close(x.h, 4.58, 0.005);
  assert.equal(x.steps.length, 4);
});

test('oxygen by difference allows a small rounding overshoot and rejects a larger one', () => {
  close(oxygenByDifference(80, 6.667, 0), 13.333, 1e-9);
  close(oxygenByDifference(40, 6.7, 10), 43.3, 1e-9);
  assert.equal(oxygenByDifference(93.3, 6.9, 0), 0);
  assert.throws(() => oxygenByDifference(95, 6, 0), /more than 100%/);
});

test('empirical formula from percentage composition', () => {
  const f = (p) => empirical(p).formula;
  assert.equal(f({ C: 80, H: 6.667, O: 13.333 }), 'C₈H₈O');
  assert.equal(f({ C: 40, H: 6.667, O: 53.333 }), 'CH₂O');
  assert.equal(f({ C: 85.7, H: 14.3, O: 0 }), 'CH₂');
  assert.equal(f({ C: 80, H: 20, O: 0 }), 'CH₃');
  assert.equal(f({ C: 88.24, H: 11.76, O: 0 }), 'C₅H₈');
  assert.equal(f({ C: 54.55, H: 9.09, O: 36.36 }), 'C₂H₄O');
  assert.equal(f({ C: 59.99, H: 4.476, O: 35.52 }), 'C₉H₈O₄', 'aspirin, from percentages made with exact atomic masses');
  assert.equal(f({ C: 78.9, H: 10.59, O: 10.51 }), 'C₁₀H₁₆O', 'camphor');
  assert.equal(f({ C: 84.1, H: 15.9, O: 0 }), 'C₄H₉', 'octane');
  assert.equal(f({ C: 92.31, H: 7.69, O: 0 }), 'CH', 'benzene');
  assert.equal(f({ C: 52.2, H: 13, O: 34.8 }), 'C₂H₆O', 'ethanol');
  const isoprene = empirical({ C: 88.24, H: 11.76 });
  assert.equal(isoprene.multiplier, 5);
  assert.deepEqual(isoprene.counts, [5, 8]);
  assert.equal(empirical({ C: 40, H: 6.667, O: 53.333 }).mass, 30);
  assert.equal(ratioText([8, 8, 1]), '8 : 8 : 1');
  const odd = empirical({ C: 47.3, H: 10.2, O: 42.5 });
  assert.equal(odd.formula, null, 'a ratio that is not whole is not forced into a formula');
  assert.throws(() => empirical({ C: 0, H: 0, O: 0 }), /no formula/);
});

test('Dumas: volume at STP and percentage nitrogen (NCERT worked example)', () => {
  close(volumeAtStp(50, { t: 300, p: 715, aq: 15 }), 41.9079, 1e-3);
  const x = dumas(0.3, 50, { t: 300, p: 715, aq: 15 });
  close(x.n, 17.46, 0.01);
  close(dumas(0.3, 28, null).n, 11.6667, 1e-3);
  assert.equal(dumas(0.3, 28, null).steps.length, 2);
  assert.equal(x.steps.length, 3);
});

test('Kjeldahl: NCERT worked example gives 56% nitrogen', () => {
  const acidTaken = 50 * 1;
  const alkali = 60 * 0.5;
  close(kjeldahl(0.5, 1, acidTaken - alkali).n, 56, 1e-9);
  close(kjeldahl(0.3, 0.5, 12).n, 28, 1e-9);
  close(kjeldahl(0.3, 0.5, 12).n, (1.4 * 0.5 * 12) / 0.3, 1e-9);
});

test('Carius: NCERT worked examples for bromine, sulphur, chlorine, iodine and phosphorus', () => {
  close(carius(0.15, 'Br', 0.12).percent, 34.04, 0.005);
  close(carius(0.32, 'S', 0.466).percent, 20, 1e-9);
  close(carius(0.3, 'Cl', 0.287).percent, 23.667, 0.001);
  close(carius(0.4, 'Cl', 0.287).percent, 17.75, 0.01);
  close(carius(0.3, 'I', 0.235).percent, 42.333, 0.001);
  close(carius(0.3, 'P', 0.222).percent, 20.667, 0.001);
  assert.equal(carius(0.3, 'P', 0.222).salt, 'Mg2P2O7');
});

// ---------- organic-elemental-analysis: tool ----------

const ELEMENTAL = 'organic-elemental-analysis';

test('elemental analysis defaults: Liebig data for C₈H₈O', () => {
  const o = out(ELEMENTAL);
  assert.deepEqual(o.rows.map((r) => r.label), ['Carbon (C)', 'Hydrogen (H)', 'Oxygen by difference', 'Simplest mole ratio C : H : O', 'Empirical formula', 'Empirical formula mass']);
  close(o.rows[0].value, 80, 1e-9);
  close(o.rows[1].value, 6.667, 1e-9);
  close(o.rows[2].value, 13.33, 1e-9);
  assert.equal(o.rows[3].value, '8 : 8 : 1');
  assert.equal(o.rows[4].value, 'C₈H₈O');
  assert.equal(o.rows[5].value, 120);
  assert.deepEqual(o.table.head, ['Step', 'Working', 'Result']);
  assert.equal(o.table.rows.at(-1)[0], 'Empirical formula');
  assert.ok(o.table.rows.every((r) => r.length === 3));
});

test('elemental analysis: Liebig with other elements, hydrocarbons and impossible data', () => {
  const liebigData = { method: 'liebig', mass: '0.3', co2: '0.44', h2o: '0.18' };
  assert.equal(val(ELEMENTAL, liebigData, 'Empirical formula'), 'CH₂O');
  close(val(ELEMENTAL, { ...liebigData, others: '10' }, 'Oxygen by difference'), 43.33, 0.005);
  const glycine = { method: 'liebig', mass: '0.3', co2: '0.352', h2o: '0.18', others: '18.667' };
  close(val(ELEMENTAL, glycine, 'Oxygen by difference'), 42.67, 0.005);
  assert.equal(val(ELEMENTAL, glycine, 'Empirical formula'), 'C₂H₅O₂', 'the ratio covers C, H and O only; N is left out');
  assert.match(out(ELEMENTAL, glycine).note, /C, H and O only/);
  const ethane = { method: 'liebig', mass: '0.3', co2: '0.88', h2o: '0.54' };
  const o = out(ELEMENTAL, ethane);
  close(o.rows[2].value, 0, 1e-9);
  assert.equal(o.rows.find((r) => r.label.startsWith('Simplest mole ratio')).label, 'Simplest mole ratio C : H');
  assert.equal(val(ELEMENTAL, ethane, 'Empirical formula'), 'CH₃');
  fails(ELEMENTAL, { ...liebigData, co2: '1.2' }, /more than 100%/);
  fails(ELEMENTAL, { ...liebigData, others: '60' }, /more than 100%/);
  fails(ELEMENTAL, { ...liebigData, co2: '0', h2o: '0' }, /No carbon or hydrogen/);
  fails(ELEMENTAL, { ...liebigData, mass: '0' }, /greater than 0/);
});

test('elemental analysis: Dumas with and without gas conditions', () => {
  const stp = { method: 'dumas', mass: '0.3', n2vol: '28' };
  const o = out(ELEMENTAL, stp);
  assert.equal(o.rows[0].label, 'Nitrogen (N)');
  close(o.rows[0].value, 11.667, 0.01);
  close(val(ELEMENTAL, stp, 'Volume of N₂ at STP'), 28, 1e-9);
  const lab = { method: 'dumas', mass: '0.3', n2vol: '50', tk: '300', pmm: '715', aq: '15' };
  close(val(ELEMENTAL, lab, 'Nitrogen (N)'), 17.46, 0.01);
  close(val(ELEMENTAL, lab, 'Volume of N₂ at STP'), 41.91, 0.01);
  close(val(ELEMENTAL, { ...lab, aq: '' }, 'Nitrogen (N)'), 17.46 * (715 / 700), 0.02);
  fails(ELEMENTAL, { ...stp, tk: '300' }, /both the temperature and the pressure/);
  fails(ELEMENTAL, { ...stp, pmm: '700' }, /both the temperature and the pressure/);
  fails(ELEMENTAL, { ...lab, aq: '800' }, /aqueous tension/);
  fails(ELEMENTAL, { ...stp, n2vol: '500' }, /more than 100%/);
});

test('elemental analysis: Kjeldahl and Carius results', () => {
  assert.equal(first(ELEMENTAL, { method: 'kjeldahl' }).label, 'Nitrogen (N)');
  close(first(ELEMENTAL, { method: 'kjeldahl' }).value, 28, 1e-9);
  close(first(ELEMENTAL, { method: 'kjeldahl', mass: '0.5', acidN: '1', acidV: '20' }).value, 56, 1e-9);
  close(val(ELEMENTAL, { method: 'kjeldahl', mass: '0.5', acidN: '1', acidV: '20' }, 'Acid neutralised by the ammonia'), 20, 1e-9);
  fails(ELEMENTAL, { method: 'kjeldahl', acidV: '1000' }, /more than 100%/);
  assert.equal(first(ELEMENTAL, { method: 'halogen' }).label, 'Chlorine (Cl)');
  close(first(ELEMENTAL, { method: 'halogen' }).value, 23.67, 0.005);
  const br = first(ELEMENTAL, { method: 'halogen', halide: 'Br', mass: '0.15', agx: '0.12' });
  assert.equal(br.label, 'Bromine (Br)');
  close(br.value, 34.04, 0.005);
  assert.equal(first(ELEMENTAL, { method: 'halogen', halide: 'I', mass: '0.3', agx: '0.235' }).label, 'Iodine (I)');
  const s = first(ELEMENTAL, { method: 'sulphur', mass: '0.32' });
  assert.equal(s.label, 'Sulphur (S)');
  close(s.value, 20, 1e-9);
  const p = first(ELEMENTAL, { method: 'phosphorus' });
  assert.equal(p.label, 'Phosphorus (P)');
  close(p.value, 20.67, 0.005);
  fails(ELEMENTAL, { method: 'halogen', agx: '1.5' }, /more than 100%/);
});

test('elemental analysis: every method returns a working table with three columns', () => {
  for (const method of ['liebig', 'dumas', 'kjeldahl', 'halogen', 'sulphur', 'phosphorus']) {
    const o = out(ELEMENTAL, { method });
    assert.ok(o.table.rows.length >= 2, method);
    assert.ok(o.table.rows.every((r) => r.length === 3 && r.every((c) => typeof c === 'string')), method);
    assert.ok(Number.isFinite(o.rows[0].value) && o.rows[0].fmt === 'pct', method);
  }
});

// ---------- proximate-analysis-calculator ----------

const PROXIMATE = 'proximate-analysis-calculator';

test('proximate analysis: composition on both bases adds up and the energy follows Atwater factors', () => {
  const p = proximate({ wet: 5, dried: 4.52, ash: 0.085, sdry: 2, fatw: 0.14, sfat: 2, fibw: 0.11, sfib: 2, prot: 12.5 });
  close(p.moisture, 9.6, 1e-9);
  close(p.dryMatter, 90.4, 1e-9);
  close(p.moistureDry, (9.6 / 90.4) * 100, 1e-9);
  assert.deepEqual([p.db.ash, p.db.fat, p.db.fibre, p.db.protein].map((x) => +x.toFixed(6)), [4.25, 7, 5.5, 12.5]);
  close(p.db.nfe, 70.75, 1e-9);
  close(p.db.ash + p.db.fat + p.db.fibre + p.db.protein + p.db.nfe, 100, 1e-9);
  close(p.wet.ash + p.wet.fat + p.wet.fibre + p.wet.protein + p.wet.nfe + p.moisture, 100, 1e-9);
  close(p.wet.protein, 11.3, 1e-9);
  close(p.wet.nfe, 63.958, 1e-9);
  close(p.kcal, 4 * 11.3 + 9 * 6.328 + 4 * 63.958, 1e-9);
  close(p.kj, p.kcal * 4.184, 1e-9);
});

test('proximate analysis tool: defaults, table and the textbook identities', () => {
  const o = out(PROXIMATE);
  assert.equal(o.rows[0].label, 'Moisture (wet basis)');
  close(o.rows[0].value, 9.6, 1e-9);
  assert.equal(o.rows[0].fmt, 'pct');
  close(val(PROXIMATE, {}, 'Dry matter'), 90.4, 1e-9);
  close(val(PROXIMATE, {}, 'Moisture on a dry basis'), 10.619, 1e-3);
  close(val(PROXIMATE, {}, 'Nitrogen-free extract (carbohydrate by difference)'), 70.75, 1e-9);
  const energy = o.rows.filter((r) => r.label === 'Energy');
  assert.deepEqual(energy.map((r) => r.unit), ['kcal per 100 g', 'kJ per 100 g']);
  close(energy[0].value, 357.98, 0.01);
  close(energy[1].value, 1497.8, 0.1);
  assert.deepEqual(o.table.head, ['Component', 'As-is basis (%)', 'Dry basis (%)']);
  assert.deepEqual(o.table.rows.map((r) => r[0]), ['Moisture', 'Ash', 'Crude fat', 'Crude fibre', 'Crude protein', 'Nitrogen-free extract (NFE)', 'Total']);
  const asIs = o.table.rows.slice(0, -1).reduce((s, r) => s + r[1], 0);
  const dry = o.table.rows.slice(1, -1).reduce((s, r) => s + r[2], 0);
  close(asIs, 100, 1e-3);
  close(dry, 100, 1e-3);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 100, 100]);
});

test('proximate analysis: a fully dry sample and impossible weights', () => {
  const dry = { dried: '5', wet: '5' };
  close(val(PROXIMATE, dry, 'Moisture (wet basis)'), 0, 1e-9);
  close(val(PROXIMATE, dry, 'Dry matter'), 100, 1e-9);
  const o = out(PROXIMATE, dry);
  assert.deepEqual(o.table.rows[1].slice(1), [4.25, 4.25], 'as-is equals dry basis at 100% dry matter');
  fails(PROXIMATE, { dried: '5.5' }, /dried weight cannot be more than the wet weight/);
  fails(PROXIMATE, { ash: '3' }, /ash cannot be more than the sample/);
  fails(PROXIMATE, { fatw: '2.5' }, /fat cannot be more than the sample/);
  fails(PROXIMATE, { fibw: '2.5' }, /fibre cannot be more than the sample/);
  fails(PROXIMATE, { prot: '90' }, /more than 100% of the dry matter/);
  fails(PROXIMATE, { dried: '0' }, /greater than 0/);
  fails(PROXIMATE, { wet: '0' }, /greater than 0/);
  close(val(PROXIMATE, { prot: '80.25' }, 'Nitrogen-free extract (carbohydrate by difference)'), 3, 1e-9);
  close(val(PROXIMATE, { prot: '83.25' }, 'Nitrogen-free extract (carbohydrate by difference)'), 0, 1e-9);
});

// ---------- food-titration-analysis ----------

const TITRATION = 'food-titration-analysis';

test('acid equivalent weights agree with the molar masses divided by the acidity', () => {
  const formula = { citric: ['C6H8O7', 3], 'citric-h': ['C6H8O7·H2O', 3], malic: ['C4H6O5', 2], tartaric: ['C4H6O6', 2], lactic: ['C3H6O3', 1], acetic: ['C2H4O2', 1], oxalic: ['C2H2O4', 2] };
  assert.deepEqual(ACIDS.map(([key]) => key), Object.keys(formula));
  for (const [key, , eq] of ACIDS) close(eq, molarMass(formula[key][0]) / formula[key][1], 0.015);
  close(56.1, molarMass('KOH'), 0.02);
  close(28.2, molarMass('C18H34O2') / 10, 0.1);
  close(12.69, molarMass('I2') / 20, 0.01);
});

test('titration formulas: textbook worked examples', () => {
  close(acidityPercent(7.5, 0.1, 64.04, 10), 0.4803, 1e-4);
  close(acidityPercent(1.6, 1 / 9, 90.08, 10), 0.16013, 1e-4);
  close(dornic(1.6, 1 / 9, 10), 16.0142, 1e-3);
  close(dornic(1.6, 1 / 9, 10), acidityPercent(1.6, 1 / 9, 90.08, 10) * 100, 1e-9);
  close(acidValue(2.8, 0.1, 10), 1.5708, 1e-4);
  close(ffaAsOleic(2.8, 0.1, 10), 0.7896, 1e-4);
  close(ffaAsOleic(2.8, 0.1, 10) / acidValue(2.8, 0.1, 10), 282.47 / 561, 2e-3);
  close(saponificationValue(14, 0.5, 2), 196.35, 1e-9);
  close(iodineValue(19.8, 0.1, 0.25), 100.5048, 1e-4);
  close(peroxideValue(2.4, 0.01, 5), 4.8, 1e-9);
  assert.equal(netTitre(7.5, 0.5), 7);
  assert.equal(backTitre(31, 45), 14);
  assert.throws(() => netTitre(1, 2), /smaller than the blank/);
  assert.throws(() => backTitre(2, 1), /blank titre must be larger/);
});

test('food titration defaults: titratable acidity of a juice as citric acid', () => {
  const o = out(TITRATION);
  assert.equal(o.rows[0].label, 'Titratable acidity as citric acid, anhydrous');
  close(o.rows[0].value, 0.4803, 1e-4);
  assert.equal(o.rows[0].fmt, 'pct');
  close(val(TITRATION, {}, 'Acid in the sample'), 48.03, 1e-2);
  assert.equal(o.rows.length, 2, 'no Dornic row unless the acid is lactic');
});

test('food titration: acidity as other acids, custom acids and Dornic degrees for milk', () => {
  const milk = { acid: 'lactic', w: '10', v: '1.6', n: '1/9' };
  const o = out(TITRATION, milk);
  assert.equal(o.rows[0].label, 'Titratable acidity as lactic acid');
  close(o.rows[0].value, 0.1601, 1e-4);
  close(val(TITRATION, milk, 'Dornic degrees (°D)'), 16.01, 0.01);
  near(first(TITRATION, { acid: 'tartaric' }).value, (7.5 * 0.1 * 75.04) / 100);
  near(first(TITRATION, { acid: 'acetic', w: '25', v: '12', n: '0.5' }).value, (12 * 0.5 * 60.05) / 250);
  const custom = out(TITRATION, { acid: 'custom', eq: '100' });
  assert.equal(custom.rows[0].label, 'Titratable acidity as the custom acid');
  close(custom.rows[0].value, 0.75, 1e-9);
  near(first(TITRATION, { b: '0.5' }).value, (7 * 0.1 * 64.04) / 100);
  fails(TITRATION, { v: '0.2', b: '0.5' }, /smaller than the blank/);
  fails(TITRATION, { w: '0' }, /greater than 0/);
  fails(TITRATION, { n: '0' }, /greater than 0/);
});

test('food titration: acid value, free fatty acids and ester value', () => {
  const acid = { mode: 'acid', w: '10', v: '2.8', n: '0.1' };
  const o = out(TITRATION, acid);
  assert.deepEqual(o.rows.map((r) => r.label), ['Acid value', 'Free fatty acids (as oleic acid)']);
  near(o.rows[0].value, 1.5708);
  assert.equal(o.rows[0].unit, 'mg KOH/g');
  near(o.rows[1].value, 0.7896);
  const sap = { mode: 'sap', w: '2', v: '31', b: '45', n: '0.5' };
  assert.equal(out(TITRATION, sap).rows.length, 1);
  near(val(TITRATION, sap, 'Saponification value'), 196.35);
  const ester = val(TITRATION, { ...sap, av: '2' }, 'Ester value');
  close(ester, 194.35, 0.1);
  fails(TITRATION, { ...sap, av: '300' }, /acid value cannot be larger than the saponification value/);
  fails(TITRATION, { mode: 'sap' }, /blank titre must be larger/);
  fails(TITRATION, { mode: 'acid', v: '1', b: '2' }, /smaller than the blank/);
});

test('food titration: iodine value and peroxide value', () => {
  const iodine = { mode: 'iodine', w: '0.25', v: '20.2', b: '40', n: '0.1' };
  const o = out(TITRATION, iodine);
  assert.equal(o.rows[0].label, 'Iodine value (Wijs)');
  assert.equal(o.rows[0].unit, 'g I₂/100 g');
  close(o.rows[0].value, 100.5, 0.05);
  fails(TITRATION, { mode: 'iodine', v: '50', b: '40' }, /blank titre must be larger/);
  const pv = { mode: 'peroxide', w: '5', v: '2.5', b: '0.1', n: '0.01' };
  assert.equal(first(TITRATION, pv).label, 'Peroxide value');
  assert.equal(first(TITRATION, pv).unit, 'meq O₂/kg');
  close(first(TITRATION, pv).value, 4.8, 1e-9);
  close(first(TITRATION, { ...pv, b: '0' }).value, 5, 1e-9);
  close(first(TITRATION, { ...pv, v: '0.1' }).value, 0, 1e-9);
  fails(TITRATION, { ...pv, v: '0.05' }, /smaller than the blank/);
});

test('food titration: every determination returns finite numbers with its defaults', () => {
  for (const mode of ['acidity', 'acid', 'peroxide']) {
    for (const r of out(TITRATION, { mode }).rows) assert.ok(typeof r.value === 'number' && Number.isFinite(r.value), `${mode}: ${r.label}`);
  }
  for (const mode of ['sap', 'iodine']) {
    for (const r of out(TITRATION, { mode, b: '30', v: '20', w: '1' }).rows) assert.ok(Number.isFinite(r.value), `${mode}: ${r.label}`);
  }
});

// ---------- common-chemicals-alloys-table ----------

const CHEMICALS = 'common-chemicals-alloys-table';
const chemical = (name) => COMMON_CHEMICALS.find((r) => r[0].toLowerCase().startsWith(name.toLowerCase()));
const PLAIN_FORMULA = /^[A-Za-z0-9₀-₉()·½]+$/;

test('common chemicals table: about 100 complete rows in the five columns', () => {
  const t = tool(CHEMICALS);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Common name', 'Chemical name', 'Formula or composition', 'Kind', 'Main uses']);
  assert.equal(t.rows, COMMON_CHEMICALS);
  assert.ok(COMMON_CHEMICALS.length >= 90 && COMMON_CHEMICALS.length <= 110, `${COMMON_CHEMICALS.length} rows`);
  const names = COMMON_CHEMICALS.map((r) => r[0].toLowerCase());
  assert.equal(new Set(names).size, names.length);
  for (const r of COMMON_CHEMICALS) {
    assert.equal(r.length, 5, r[0]);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim(), `${r[0]}: empty cell`);
  }
  const kinds = {};
  for (const r of COMMON_CHEMICALS) kinds[r[3]] = (kinds[r[3]] || 0) + 1;
  assert.deepEqual(Object.keys(kinds).sort(), ['acid', 'alloy', 'base', 'gas', 'mineral', 'organic', 'other', 'oxide', 'salt']);
  assert.ok(kinds.alloy >= 15 && kinds.salt >= 15 && kinds.gas >= 10 && kinds.acid >= 10 && kinds.base >= 6, JSON.stringify(kinds));
});

test('common chemicals table lists every item of the syllabus list', () => {
  const must = ['baking soda', 'washing soda', 'bleaching powder', 'plaster of paris', 'gypsum', 'quicklime', 'slaked lime', 'limestone', 'common salt',
    'caustic soda', 'caustic potash', 'blue vitriol', 'green vitriol', 'epsom salt', 'milk of magnesia', 'laughing gas', 'dry ice', 'marsh gas', 'vinegar',
    'aqua regia', 'urea', 'rust', 'brass', 'bronze', 'steel', 'stainless steel', 'duralumin', 'solder', 'amalgam', 'german silver', 'nichrome', 'magnalium',
    'gunmetal', '22-carat gold'];
  for (const m of must) assert.ok(chemical(m), `missing ${m}`);
});

test('common chemicals table gives the textbook names and formulas', () => {
  const cases = [
    ['Baking soda', 'Sodium hydrogencarbonate (sodium bicarbonate)', 'NaHCO₃', 'salt'], ['Washing soda', 'Sodium carbonate decahydrate', 'Na₂CO₃·10H₂O', 'salt'],
    ['Bleaching powder', 'Calcium oxychloride', 'CaOCl₂', 'salt'], ['Plaster of Paris', 'Calcium sulphate hemihydrate', 'CaSO₄·½H₂O', 'salt'],
    ['Gypsum', 'Calcium sulphate dihydrate', 'CaSO₄·2H₂O', 'mineral'], ['Quicklime', 'Calcium oxide', 'CaO', 'base'], ['Slaked lime', 'Calcium hydroxide', 'Ca(OH)₂', 'base'],
    ['Limestone', 'Calcium carbonate', 'CaCO₃', 'mineral'], ['Common salt', 'Sodium chloride', 'NaCl', 'salt'], ['Caustic soda', 'Sodium hydroxide', 'NaOH', 'base'],
    ['Caustic potash', 'Potassium hydroxide', 'KOH', 'base'], ['Blue vitriol', 'Copper(II) sulphate pentahydrate', 'CuSO₄·5H₂O', 'salt'],
    ['Green vitriol', 'Iron(II) sulphate heptahydrate', 'FeSO₄·7H₂O', 'salt'], ['Epsom salt', 'Magnesium sulphate heptahydrate', 'MgSO₄·7H₂O', 'salt'],
    ['Milk of magnesia', 'Magnesium hydroxide', 'Mg(OH)₂', 'base'], ['Laughing gas', 'Nitrous oxide', 'N₂O', 'gas'], ['Marsh gas', 'Methane', 'CH₄', 'gas'],
    ['Urea', 'Carbamide', 'CO(NH₂)₂', 'organic'], ['Muriatic acid', 'Hydrochloric acid', 'HCl', 'acid'], ['Oil of vitriol', 'Sulphuric acid', 'H₂SO₄', 'acid'],
    ['Aqua fortis', 'Nitric acid', 'HNO₃', 'acid'], ['Hypo', 'Sodium thiosulphate pentahydrate', 'Na₂S₂O₃·5H₂O', 'salt'], ['Borax', 'Sodium tetraborate decahydrate', 'Na₂B₄O₇·10H₂O', 'salt'],
    ['Alum', 'Potassium aluminium sulphate dodecahydrate', 'KAl(SO₄)₂·12H₂O', 'salt'], ['Lunar caustic', 'Silver nitrate', 'AgNO₃', 'salt'], ['Rust', 'Hydrated iron(III) oxide', 'Fe₂O₃·xH₂O', 'oxide'],
    ['Haematite', 'Iron(III) oxide', 'Fe₂O₃', 'mineral'], ['Bauxite', 'Hydrated aluminium oxide', 'Al₂O₃·2H₂O', 'mineral'], ['Galena', 'Lead(II) sulphide', 'PbS', 'mineral'],
  ];
  for (const [name, chemicalName, formula, kind] of cases) {
    const r = chemical(name);
    assert.deepEqual([r[1], r[2], r[3]], [chemicalName, formula, kind], name);
  }
  assert.match(chemical('Aqua regia')[2], /3 parts HCl : 1 part HNO₃/);
  assert.match(chemical('Dry ice')[1], /carbon dioxide/i);
  assert.match(chemical('Vinegar')[1], /acetic/);
});

test('every plain formula parses and has the textbook molar mass', () => {
  const MASS = {
    'HCl': 36.46, 'H₂SO₄': 98.08, 'HNO₃': 63.01, 'C₆H₈O₇': 192.12, 'C₆H₈O₆': 176.12, 'H₃BO₃': 61.83, 'H₃PO₄': 98.0, 'NaOH': 40.0, 'KOH': 56.11, 'Ca(OH)₂': 74.09,
    'CaO': 56.08, 'Mg(OH)₂': 58.32, 'NaCl': 58.44, 'NaHCO₃': 84.01, 'Na₂CO₃·10H₂O': 286.14, 'Na₂CO₃': 105.99, 'CaOCl₂': 126.99, 'CuSO₄·5H₂O': 249.68,
    'FeSO₄·7H₂O': 278.01, 'ZnSO₄·7H₂O': 287.55, 'MgSO₄·7H₂O': 246.47, 'KAl(SO₄)₂·12H₂O': 474.39, 'KNO₃': 101.1, 'Na₂B₄O₇·10H₂O': 381.37, 'Na₂S₂O₃·5H₂O': 248.18,
    'AgNO₃': 169.87, 'NH₄Cl': 53.49, '(NH₄)₂Fe(SO₄)₂·6H₂O': 392.14, 'KMnO₄': 158.03, 'N₂O': 44.01, 'CH₄': 16.04, 'O₃': 48.0, 'Cl₂': 70.9, 'CO': 28.01,
    'NH₃': 17.03, 'H₂S': 34.08, 'SO₂': 64.07, 'C₂H₂': 26.04, 'CO₂': 44.01, 'CaSO₄·2H₂O': 172.17, 'CaCO₃': 100.09, 'Al₂O₃·2H₂O': 138.0, 'Fe₂O₃': 159.69,
    'Fe₃O₄': 231.54, 'HgS': 232.66, 'PbS': 239.27, 'ZnS': 97.47, 'CuFeS₂': 183.52, 'Na₃AlF₆': 209.94, 'SiO₂': 60.08, 'C₂H₅OH': 46.07, 'CH₃OH': 32.04,
    'C₃H₅(OH)₃': 92.09, 'CH₃COCH₃': 58.08, 'HCHO': 30.03, 'CHCl₃': 119.38, 'C₁₀H₈': 128.17, 'C₁₂H₂₂O₁₁': 342.3, 'C₆H₁₂O₆': 180.16, 'C₉H₈O₄': 180.16,
    'CO(NH₂)₂': 60.06, 'C₁₀H₁₆O': 152.23, 'C₆H₅OH': 94.11, 'H₂O₂': 34.01,
  };
  let parsed = 0;
  for (const [common, , formula] of COMMON_CHEMICALS) {
    if (!PLAIN_FORMULA.test(formula) || formula.includes('x')) continue;
    const half = formula.includes('½');
    const mass = molarMass(half ? formula.replace('·½H₂O', '') : formula) + (half ? 0.5 * molarMass('H2O') : 0);
    parsed++;
    if (MASS[formula]) close(mass, MASS[formula], 0.06);
    else assert.ok(mass > 0, common);
  }
  assert.ok(parsed >= 60, `only ${parsed} formulas parsed`);
  for (const f of Object.keys(MASS)) assert.ok(COMMON_CHEMICALS.some((r) => r[2] === f), `${f} is not in the table`);
  close(molarMass('CaSO4') + 0.5 * molarMass('H2O'), 145.15, 0.02);
});

test('alloy compositions are consistent: the stated percentages can add up to 100', () => {
  const SPEC = {
    'Brass': { Cu: [60, 70], Zn: [30, 40] }, 'Bronze': { Cu: [88, 95], Sn: [5, 12] }, 'Bell metal': { Cu: [78], Sn: [22] }, 'Gunmetal': { Cu: [88], Sn: [10], Zn: [2] },
    'Duralumin': { Al: [95], Cu: [4], Mg: [0.5], Mn: [0.5] }, 'Magnalium': { Al: [90, 95], Mg: [5, 10] }, 'German silver': { Cu: [60], Zn: [20], Ni: [20] },
    'Nichrome': { Ni: [80], Cr: [20] }, 'Constantan': { Cu: [55, 60], Ni: [40, 45] }, 'Manganin': { Cu: [84], Mn: [12], Ni: [4] }, 'Invar': { Fe: [64], Ni: [36] },
    'Sterling silver': { Ag: [92.5], Cu: [7.5] },
  };
  for (const [name, parts] of Object.entries(SPEC)) {
    const row = chemical(name);
    assert.equal(row[3], 'alloy', name);
    let low = 0;
    let high = 0;
    for (const [symbol, [a, b = a]] of Object.entries(parts)) {
      const m = new RegExp(`${symbol}(?: about)? (\\d+(?:\\.\\d+)?)(?:–(\\d+(?:\\.\\d+)?))?%`).exec(row[2]);
      assert.ok(m, `${name}: ${symbol} is missing from "${row[2]}"`);
      assert.deepEqual([+m[1], +(m[2] ?? m[1])], [a, b], `${name}: ${symbol}`);
      low += a;
      high += b;
    }
    assert.ok(low <= 100 && high >= 100, `${name}: ${low}–${high}%`);
  }
  assert.match(chemical('Stainless steel')[2], /18% Cr and 8% Ni/);
  assert.match(chemical('Solder')[2], /Sn : Pb about 50 : 50 to 60 : 40/);
  assert.match(chemical('German silver')[2], /no silver/);
  assert.match(chemical('Cast iron')[2], /2–4% C/);
  assert.match(chemical('Amalgam')[1], /mercury/);
  for (const [name, carat] of [['22-carat gold', 22], ['18-carat gold', 18]]) {
    const percent = (carat / 24) * 100;
    const row = chemical(name);
    assert.ok(row[2].includes(`${Math.floor(percent * 10) / 10}%`) || row[2].includes(`${percent}%`), `${name}: ${row[2]}`);
  }
});

// ---------- acid-base-indicators-ph-table ----------

const INDICATORS = 'acid-base-indicators-ph-table';
const phRow = (item) => ACID_BASE_ROWS.find((r) => r[0].toLowerCase().startsWith(item.toLowerCase()));
const numbers = (text) => (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
const midpoint = (text) => numbers(text).reduce((a, b) => a + b, 0) / numbers(text).length;

test('indicator table: six columns, about 55 unique rows of three kinds', () => {
  const t = tool(INDICATORS);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Item', 'Type', 'pH or range', 'Colour or result in acid', 'Colour or result in base', 'Notes']);
  assert.equal(t.rows, ACID_BASE_ROWS);
  assert.ok(ACID_BASE_ROWS.length >= 50 && ACID_BASE_ROWS.length <= 70, `${ACID_BASE_ROWS.length} rows`);
  const items = ACID_BASE_ROWS.map((r) => r[0].toLowerCase());
  assert.equal(new Set(items).size, items.length);
  for (const r of ACID_BASE_ROWS) {
    assert.equal(r.length, 6, r[0]);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim(), `${r[0]}: empty cell`);
  }
  const types = new Set(ACID_BASE_ROWS.map((r) => r[1]));
  for (const type of ['Indicator', 'Natural indicator', 'Universal indicator', 'Common substance', 'Strong acid or base']) assert.ok(types.has(type), type);
  assert.equal(ACID_BASE_ROWS.filter((r) => /indicator/i.test(r[1])).length, 24);
});

test('indicator colours and transition ranges follow the textbooks', () => {
  const cases = [
    ['Blue litmus', '4.5–8.3', 'Turns red', 'Stays blue'], ['Red litmus', '4.5–8.3', 'Stays red', 'Turns blue'], ['Phenolphthalein', '8.2–10.0', 'Colourless', 'Pink'],
    ['Methyl orange', '3.1–4.4', 'Red', 'Yellow'], ['Methyl red', '4.4–6.2', 'Red', 'Yellow'], ['Bromothymol blue', '6.0–7.6', 'Yellow', 'Blue'],
    ['Bromocresol green', '3.8–5.4', 'Yellow', 'Blue'], ['Phenol red', '6.8–8.4', 'Yellow', 'Red'], ['Thymol blue', '1.2–2.8', 'Red', 'Yellow'],
    ['Thymolphthalein', '9.3–10.5', 'Colourless', 'Blue'], ['Turmeric', 'about 7.4–8.6', 'Yellow', 'Reddish-brown'], ['China rose', '—', 'Dark pink (magenta)', 'Green'],
  ];
  for (const [item, range, acid, base] of cases) assert.deepEqual(phRow(item).slice(2, 5), [range, acid, base], item);
  for (const r of ACID_BASE_ROWS.filter((x) => x[1] === 'Indicator')) {
    const [low, high] = numbers(r[2]);
    assert.ok(low < high && low >= 0 && high <= 14, `${r[0]}: ${r[2]}`);
  }
  assert.match(phRow('Red cabbage')[3], /Red/);
  assert.match(phRow('Onion')[4], /lost/);
  assert.match(phRow('Phenolphthalein')[5], /weak acids with strong bases/);
});

test('universal indicator bands cover pH 0 to 14 in rainbow order', () => {
  const bands = ACID_BASE_ROWS.filter((r) => r[1] === 'Universal indicator');
  assert.deepEqual(bands.map((r) => r[0].replace('Universal indicator, ', '').replace(' band', '')), ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet']);
  let next = 0;
  for (const band of bands) {
    const [low, high = low] = numbers(band[2]);
    assert.equal(low, next, band[0]);
    for (let ph = low; ph <= high; ph++) assert.equal(universalColour(ph), band[0].split(', ')[1].split(' ')[0], `pH ${ph}`);
    next = high + 1;
  }
  assert.equal(next, 15);
  assert.equal(universalColour(7.4), 'green');
  assert.equal(universalColour(1.75), 'red');
  assert.deepEqual(bands.map((r) => [r[3], r[4]]), [['Strongly acidic', '—'], ['Acidic', '—'], ['Weakly acidic', '—'], ['—', '—'], ['—', 'Weakly basic'], ['—', 'Basic'], ['—', 'Strongly basic']]);
});

test('pH values of common substances agree with independent calculations at 25 °C', () => {
  const strongAcid = (c) => -Math.log10(c);
  const strongBase = (c) => 14 + Math.log10(c);
  const weakAcid = (c, ka) => -Math.log10((-ka + Math.sqrt(ka * ka + 4 * ka * c)) / 2);
  const weakBase = (c, kb) => 14 + Math.log10((-kb + Math.sqrt(kb * kb + 4 * kb * c)) / 2);
  const pH = (item) => midpoint(phRow(item)[2]);
  close(pH('Hydrochloric acid, 1'), strongAcid(1), 1e-9);
  close(pH('Hydrochloric acid, 0.1'), strongAcid(0.1), 1e-9);
  close(pH('Sodium hydroxide, 0.1'), strongBase(0.1), 1e-9);
  close(pH('Sodium hydroxide, 1'), strongBase(1), 1e-9);
  close(pH('Acetic acid, 0.1'), weakAcid(0.1, 1.8e-5), 0.05);
  close(pH('Ammonia solution, 0.1'), weakBase(0.1, 1.8e-5), 0.05);
  close(pH('Baking soda'), (6.35 + 10.33) / 2, 0.05);
  const carbonate = weakBase(0.1, 1e-14 / 4.69e-11);
  assert.ok(carbonate > 11.5 && carbonate < 11.7, `Na₂CO₃ 0.1 mol/L: ${carbonate}`);
  assert.match(phRow('Washing soda')[5], /about 11\.6/);
  close(14 + Math.log10(2 * Math.cbrt(5.5e-6 / 4)), 12.4, 0.1);
  assert.match(phRow('Pure water')[5], /6\.1 at 100 °C/);
  close(-Math.log10(Math.sqrt(5.13e-13)), 6.1, 0.05);
  assert.equal(phRow('Pure water')[2], '7.0');
  assert.deepEqual(numbers(phRow('Blood')[2]), [7.35, 7.45]);
});

test('colour columns of the substances agree with their pH, and notes are present', () => {
  const substances = ACID_BASE_ROWS.filter((r) => ['Common substance', 'Strong acid or base', 'Weak acid or base'].includes(r[1]));
  assert.ok(substances.length >= 25, `${substances.length} substances`);
  for (const r of substances) {
    const ph = midpoint(r[2]);
    assert.ok(ph >= 0 && ph <= 14, r[0]);
    assert.equal(r[3] !== '—', ph < 6.5, `${r[0]}: acid column for pH ${ph}`);
    assert.equal(r[4] !== '—', ph > 7.5, `${r[0]}: base column for pH ${ph}`);
    assert.match(r[3] + r[4] + r[5], /universal indicator/, r[0]);
  }
  const lemon = phRow('Lemon juice');
  assert.equal(lemon[2], '2.0–2.6');
  assert.match(lemon[3], /Turns blue litmus red; universal indicator red/);
  assert.match(phRow('Vinegar')[3], /universal indicator orange/);
  assert.match(phRow('Sea water')[4], /Turns slightly red litmus blue|Turns red litmus blue|universal indicator blue/);
  assert.match(phRow('Lime water')[4], /Turns red litmus blue; universal indicator violet/);
  assert.match(phRow('Pure water')[5], /Neutral or nearly neutral.*universal indicator green/);
  const filtered = (q) => ACID_BASE_ROWS.filter((r) => r.some((c) => c.toLowerCase().includes(q))).map((r) => r[0]);
  assert.ok(filtered('pink').includes('Phenolphthalein'));
  assert.ok(filtered('lemon').includes('Lemon juice'));
  assert.ok(filtered('green').includes('Universal indicator, green band'));
});
