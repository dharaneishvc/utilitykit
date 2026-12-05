import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/clinical-dosing-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { correctedSodium, osmolality, deficit, sodiumChangePerLitre, fena, KATZ, HILLIER } from '../../site/src/lib/clinical-dosing-electrolytes.js';
import { flowIndex, flowTable, FLOW_CLASSES, carrIndex, hausnerRatio, reposeAngle, porosity, WEIGHT_LIMITS, weightVariation, friability, friabilityPasses } from '../../site/src/lib/clinical-dosing-qc.js';
import { estimateWeight, airway, hypotension, medianSystolic, bsa, doseFractions } from '../../site/src/lib/clinical-dosing-paeds.js';
import { localAnaesthetic, ANAESTHETICS } from '../../site/src/lib/clinical-dosing-drugs.js';

const T = (id) => tools.find((t) => t.id === id);
const go = (id, raw = {}) => {
  const r = run(T(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (out, label) => {
  const r = out.rows.find((x) => (label instanceof RegExp ? label.test(x.label) : x.label === label));
  assert.ok(r, `row ${label} missing in: ${out.rows.map((x) => x.label).join(' | ')}`);
  return r;
};
const val = (out, label) => row(out, label).value;
const has = (out, label) => out.rows.some((x) => (label instanceof RegExp ? label.test(x.label) : x.label === label));
const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const bad = (id, raw, pattern) => {
  const r = run(T(id), raw);
  assert.equal(r.ok, false, `${id} should fail`);
  if (pattern) assert.match(r.error, pattern);
};

const EXPECTED = {
  'electrolyte-osmolality-calculator': 'Fluids and electrolytes',
  'pharmaceutical-qc-calculator': 'Pharmacy and pharmacokinetics',
  'paediatric-calculators': 'Paediatrics and obstetrics',
  'local-anaesthetic-max-dose': 'Dental and oral health',
};

test('the second dosing pack uses clinical topics', () => {
  assert.deepEqual(tools.map((t) => t.id), Object.keys(EXPECTED));
  for (const t of tools) {
    assert.equal(t.group, EXPECTED[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.clinical.topics.includes(t.group), `${t.id}: ${t.group} is not a clinical topic`);
    assert.match(t.note, /[Ee]ducational|teaching tools/, `${t.id} needs an educational note`);
  }
});

// ---- Sodium, osmolality and fluid deficits ----

test('electrolytes: defaults give the corrected sodium, osmolality and the deficit from the corrected sodium', () => {
  const o = go('electrolyte-osmolality-calculator');
  assert.equal(val(o, 'Corrected sodium (Katz)'), 134.4);
  assert.equal(val(o, 'Corrected sodium (Hillier)'), 137.6);
  assert.equal(val(o, 'Calculated osmolality'), 293.8);
  assert.equal(val(o, 'Effective osmolality (tonicity)'), 283.8);
  assert.equal(val(o, 'Total body water'), 36);
  assert.equal(val(o, 'Sodium deficit'), 202);
  assert.equal(val(o, 'The deficit as 0.9% saline'), 1309);
  assert.equal(val(o, 'The deficit as 3% saline'), 393);
  assert.equal(val(o, 'BUN : creatinine ratio'), 23.3);
  assert.ok(!has(o, 'Osmolar gap') && !has(o, 'FENa'));
});

test('electrolytes: the measured sodium gives the textbook deficit and the Adrogué–Madias rise per litre', () => {
  const o = go('electrolyte-osmolality-calculator', { basis: 'measured' });
  assert.equal(val(o, 'Sodium deficit'), 432);
  assert.equal(val(o, 'The deficit as 0.9% saline'), 2805);
  assert.equal(val(o, 'The deficit as 3% saline'), 842);
  assert.match(row(o, 'The deficit as 3% saline').hint, /about 10\.4 mmol\/L per litre/);
  assert.match(row(o, 'The deficit as 0.9% saline').hint, /about 0\.7 mmol\/L per litre/);
  // 60 kg woman, Na 120, glucose normal: TBW 30 L, 30 × (140 − 120) = 600 mmol
  const w = go('electrolyte-osmolality-calculator', { na: '120', glucose: '100', wt: '60', tbw: 'woman' });
  assert.equal(val(w, 'Sodium deficit'), 600);
  assert.equal(val(w, 'The deficit as 0.9% saline'), 3896);
  assert.equal(val(w, 'The deficit as 3% saline'), 1170);
  assert.match(row(w, 'The deficit as 3% saline').hint, /about 12\.7 mmol\/L per litre/);
});

test('electrolytes: free-water deficit when sodium is above the target, and nothing at the target', () => {
  const o = go('electrolyte-osmolality-calculator', { na: '160', glucose: '100', wt: '70', tbw: 'man' });
  assert.equal(val(o, 'Free-water deficit'), 6);
  assert.equal(val(o, 'Total body water'), 42);
  assert.ok(!has(o, 'Sodium deficit'));
  const older = go('electrolyte-osmolality-calculator', { na: '160', glucose: '100', wt: '60', tbw: 'oldwoman' });
  assert.equal(val(older, 'Total body water'), 27);
  assert.equal(val(older, 'Free-water deficit'), 3.9);
  assert.match(val(go('electrolyte-osmolality-calculator', { na: '140', glucose: '100' }), 'Sodium or water deficit'), /None/);
  // a high glucose lowers the measured sodium: the corrected value drives the deficit
  const hhs = go('electrolyte-osmolality-calculator', { na: '135', glucose: '1500' });
  near(val(hhs, 'Corrected sodium (Katz)'), 157.4);
  assert.ok(has(hhs, 'Free-water deficit'));
});

test('electrolytes: glucose correction by Katz and Hillier, and no correction at 100 mg/dL or less', () => {
  const o = go('electrolyte-osmolality-calculator', { na: '125', glucose: '600' });
  assert.equal(val(o, 'Corrected sodium (Katz)'), 133);
  assert.equal(val(o, 'Corrected sodium (Hillier)'), 137);
  const low = go('electrolyte-osmolality-calculator', { na: '128', glucose: '60' });
  assert.equal(val(low, 'Corrected sodium (Katz)'), 128);
  assert.match(row(low, 'Corrected sodium (Katz)').hint, /nothing to correct/);
  assert.equal(correctedSodium(125, 600, KATZ), 133);
  assert.equal(correctedSodium(125, 600, HILLIER), 137);
});

test('electrolytes: calculated osmolality, tonicity, ethanol and the osmolar gap', () => {
  // 2 × 140 + 90 ÷ 18 + 14 ÷ 2.8 = 290
  const o = go('electrolyte-osmolality-calculator', { na: '140', glucose: '90', bun: '14', measured: '320' });
  assert.equal(val(o, 'Calculated osmolality'), 290);
  assert.equal(val(o, 'Effective osmolality (tonicity)'), 285);
  assert.equal(val(o, 'Osmolar gap'), 30);
  assert.match(row(o, 'Osmolar gap').hint, /raised/);
  assert.match(row(go('electrolyte-osmolality-calculator', { na: '140', glucose: '90', bun: '14', measured: '295' }), 'Osmolar gap').hint, /not raised/);
  const eth = go('electrolyte-osmolality-calculator', { na: '140', glucose: '90', bun: '14', ethanol: '200', measured: '350' });
  near(val(eth, 'Calculated osmolality'), 344.1, 1e-4);
  near(val(eth, 'Osmolar gap'), 5.9, 1e-3);
  assert.match(row(eth, 'Calculated osmolality').hint, /ethanol/);
  assert.match(row(go('electrolyte-osmolality-calculator', { na: '120', glucose: '90' }), 'Effective osmolality (tonicity)').hint, /hypotonic/);
  assert.match(row(go('electrolyte-osmolality-calculator', { na: '160', glucose: '90' }), 'Effective osmolality (tonicity)').hint, /hypertonic/);
});

test('electrolytes: blood urea converts to BUN, and the BUN:creatinine ratio flags a prerenal pattern', () => {
  const o = go('electrolyte-osmolality-calculator', { bun: '60', bunu: 'urea', cr: '1.2' });
  near(val(o, 'BUN : creatinine ratio'), 23.4, 1e-3);
  assert.match(row(o, 'BUN : creatinine ratio').hint, /prerenal/);
  assert.match(row(go('electrolyte-osmolality-calculator', { bun: '12', cr: '1' }), 'BUN : creatinine ratio').hint, /not above 20/);
});

test('electrolytes: FENa from urine and plasma values', () => {
  // (40 × 2) ÷ (140 × 100) × 100 = 0.571%
  const pre = go('electrolyte-osmolality-calculator', { na: '140', cr: '2', una: '40', ucr: '100' });
  assert.equal(val(pre, 'FENa'), 0.57);
  assert.match(row(pre, 'FENa').hint, /prerenal/);
  const atn = go('electrolyte-osmolality-calculator', { na: '140', cr: '3', una: '60', ucr: '50' });
  assert.equal(val(atn, 'FENa'), 2.57);
  assert.match(row(atn, 'FENa').hint, /intrinsic/);
  assert.match(row(go('electrolyte-osmolality-calculator', { na: '140', cr: '3', una: '70', ucr: '100' }), 'FENa').hint, /indeterminate/);
  bad('electrolyte-osmolality-calculator', { una: '40' }, /both the urine sodium and the urine creatinine/);
  bad('electrolyte-osmolality-calculator', { ucr: '100' }, /both the urine sodium and the urine creatinine/);
});

test('electrolyte lib: osmolality, deficits and sodium change per litre', () => {
  const o = osmolality({ na: 140, glucose: 180, bun: 28 });
  assert.equal(o.tonicity, 290);
  assert.equal(o.calculated, 300);
  near(sodiumChangePerLitre(513, 110, 30), 13, 1e-9); // Adrogué and Madias: 3% saline in a 60 kg man with Na 110
  assert.deepEqual(deficit({ na: 140, target: 140, tbw: 30 }), { kind: 'none' });
  near(deficit({ na: 154, target: 140, tbw: 42 }).litres, 42 * (154 / 140 - 1), 1e-12);
  near(fena({ una: 20, ucr: 80, na: 140, cr: 1 }), 0.1786, 1e-3);
});

// ---- Pharmaceutical QC ----

test('qc powder flow: Carr, Hausner, angle of repose and porosity with their flow classes', () => {
  const o = go('pharmaceutical-qc-calculator');
  assert.equal(val(o, 'Carr’s compressibility index'), 18.8);
  assert.equal(row(o, 'Carr’s compressibility index').hint, 'Fair flow');
  assert.equal(val(o, 'Hausner ratio'), 1.23);
  assert.equal(row(o, 'Hausner ratio').hint, 'Fair flow');
  assert.equal(val(o, 'Angle of repose'), 35.4);
  assert.equal(row(o, 'Angle of repose').hint, 'Fair flow');
  assert.equal(val(o, 'Porosity'), 64.1);
  assert.equal(o.table.rows.length, 7);
  assert.deepEqual(o.table.rows[2], ['Fair', 20, 1.25, 40, 'Carr, Hausner, Angle']);
  assert.equal(o.table.rows[0][4], '');
  assert.equal(o.table.rows[6][1], 'above 37');
});

test('qc powder flow: classes at the scale boundaries and without the angle or the true density', () => {
  const at = (scale, x) => FLOW_CLASSES[flowIndex(scale, x)];
  assert.equal(at('carr', 10), 'Excellent');
  assert.equal(at('carr', 10.01), 'Good');
  assert.equal(at('carr', 31), 'Poor');
  assert.equal(at('carr', 37), 'Very poor');
  assert.equal(at('carr', 40), 'Very, very poor');
  assert.equal(at('hausner', 1.11), 'Excellent');
  assert.equal(at('hausner', 1.12), 'Good');
  assert.equal(at('hausner', 1.59), 'Very poor');
  assert.equal(at('hausner', 1.6), 'Very, very poor');
  assert.equal(at('angle', 25), 'Excellent');
  assert.equal(at('angle', 30), 'Excellent');
  assert.equal(at('angle', 45), 'Passable');
  assert.equal(at('angle', 66), 'Very, very poor');
  // 0.5 and 0.625 g/mL: Carr exactly 20 and Hausner exactly 1.25 are both still "fair"
  const o = go('pharmaceutical-qc-calculator', { bulk: '0.5', tapped: '0.625', ttrue: '', height: '', radius: '' });
  assert.equal(val(o, 'Carr’s compressibility index'), 20);
  assert.equal(row(o, 'Carr’s compressibility index').hint, 'Fair flow');
  assert.equal(row(o, 'Hausner ratio').hint, 'Fair flow');
  assert.ok(!has(o, 'Angle of repose') && !has(o, 'Porosity'));
  assert.deepEqual(flowTable().map((r) => r[0]), FLOW_CLASSES);
});

test('qc powder flow: impossible densities and a half-entered cone are explained', () => {
  bad('pharmaceutical-qc-calculator', { bulk: '0.7', tapped: '0.6' }, /tapped density cannot be less/);
  bad('pharmaceutical-qc-calculator', { bulk: '0.5', tapped: '0.6', ttrue: '0.4' }, /true density cannot be less/);
  bad('pharmaceutical-qc-calculator', { height: '' }, /both the height and the radius/);
  bad('pharmaceutical-qc-calculator', { bulk: '' }, /bulk density/);
  near(carrIndex(0.64, 0.8), 20, 1e-9);
  near(hausnerRatio(0.5, 0.625), 1.25, 1e-9);
  near(reposeAngle(1, 1), 45, 1e-9);
  near(reposeAngle(3, 4), 36.8699, 1e-6);
  near(porosity(0.5, 1), 50, 1e-9);
});

test('qc weight variation: the default sample passes with one tablet outside the limit', () => {
  const o = go('pharmaceutical-qc-calculator', { mode: 'weight' });
  assert.equal(val(o, 'Result'), 'PASS');
  assert.equal(val(o, 'Average weight'), 602.9);
  assert.equal(val(o, 'Allowed deviation'), '±5%');
  assert.equal(val(o, 'Tablets outside the limit'), 1);
  assert.equal(val(o, 'Tablets beyond twice the limit'), 0);
  assert.equal(val(o, 'Standard deviation'), 10.74); // sum of squares 2189.8 ÷ 19, square root
  near(o.table.rows[7][2], 5.49, 1e-9);
  assert.equal(o.table.rows.length, 20);
  assert.equal(o.table.rows[7][3], 'Outside the limit');
  assert.equal(o.table.rows[0][3], 'Within the limit');
});

test('qc weight variation: pass needs at most two tablets outside and none beyond twice the limit', () => {
  const weights = (list) => ({ mode: 'weight', weights: list.join(' ') });
  const same = Array(20).fill(100);
  const result = (list, extra = {}) => val(go('pharmaceutical-qc-calculator', { ...weights(list), ...extra }), 'Result');
  assert.equal(result(same), 'PASS');
  // IP 7.5% below 250 mg: two 110 mg tablets (mean 101, +8.9%) are outside but not beyond 15%
  assert.equal(result([...Array(18).fill(100), 110, 110]), 'PASS');
  assert.equal(result([...Array(17).fill(100), 110, 110, 110]), 'FAIL');
  assert.equal(result([...Array(18).fill(100), 120, 120]), 'FAIL');
  const beyond = go('pharmaceutical-qc-calculator', weights([...Array(19).fill(100), 130]));
  assert.equal(val(beyond, 'Tablets beyond twice the limit'), 1);
  assert.equal(val(beyond, 'Result'), 'FAIL');
  // a deviation exactly on the limit is not "more than" it
  assert.equal(result([95, 105, ...Array(8).fill(100)], { pharm: 'custom', custom: '5' }), 'PASS');
  assert.equal(result([94, 106, ...Array(8).fill(100)], { pharm: 'custom', custom: '5' }), 'PASS');
  assert.match(row(go('pharmaceutical-qc-calculator', weights([95, 105, ...Array(8).fill(100)])), 'Result').hint, /the pharmacopoeial test uses 20 tablets, not 10/);
});

test('qc weight variation: limits follow the pharmacopoeia and the average weight', () => {
  const [ip, usp] = [WEIGHT_LIMITS.ip, WEIGHT_LIMITS.usp];
  assert.deepEqual([80, 80.5, 249.9, 250, 600].map(ip), [10, 7.5, 7.5, 5, 5]);
  assert.deepEqual([130, 130.1, 324, 324.1, 600].map(usp), [10, 7.5, 7.5, 5, 5]);
  const r = weightVariation([10, 12, 14], () => 5);
  assert.equal(r.mean, 12);
  assert.equal(r.sd, 2);
  near(r.dev[0], -100 / 6, 1e-12);
  assert.equal(r.outside, 2);
  const usp500 = go('pharmaceutical-qc-calculator', { mode: 'weight', weights: Array(20).fill(300).join(' '), pharm: 'usp' });
  assert.equal(val(usp500, 'Allowed deviation'), '±7.5%');
  assert.equal(val(go('pharmaceutical-qc-calculator', { mode: 'weight', weights: Array(20).fill(300).join(' '), pharm: 'ip' }), 'Allowed deviation'), '±5%');
});

test('qc weight variation: bad lists are explained', () => {
  bad('pharmaceutical-qc-calculator', { mode: 'weight', weights: '100 abc 100' }, /not a number/);
  bad('pharmaceutical-qc-calculator', { mode: 'weight', weights: '100' }, /at least 2/);
  bad('pharmaceutical-qc-calculator', { mode: 'weight', weights: '100 -5 100' }, /greater than 0/);
  bad('pharmaceutical-qc-calculator', { mode: 'weight', weights: Array(101).fill(5).join(' '), custom: '5' }, /at most 100|too long/);
  bad('pharmaceutical-qc-calculator', { mode: 'weight', pharm: 'custom', custom: '' }, /custom limit/);
});

test('qc friability: weight loss against the limit', () => {
  const o = go('pharmaceutical-qc-calculator', { mode: 'friability' });
  assert.equal(val(o, 'Weight loss (friability)'), 0.62);
  assert.equal(val(o, 'Result'), 'PASS');
  near(val(o, 'Weight lost'), 0.04, 1e-9);
  assert.equal(val(go('pharmaceutical-qc-calculator', { mode: 'friability', w1: '6.40' }), 'Result'), 'FAIL');
  assert.equal(val(go('pharmaceutical-qc-calculator', { mode: 'friability', w0: '10', w1: '9.9' }), 'Result'), 'PASS');
  assert.equal(val(go('pharmaceutical-qc-calculator', { mode: 'friability', flimit: '0.5' }), 'Result'), 'FAIL');
  bad('pharmaceutical-qc-calculator', { mode: 'friability', w1: '7' }, /cannot be more/);
  bad('pharmaceutical-qc-calculator', { mode: 'friability', w0: '' }, /weight before/);
  near(friability(6.5, 6.46), 0.6154, 1e-3);
  assert.equal(friabilityPasses(1, 1), true);
  assert.equal(friabilityPasses(1.01, 1), false);
});

// ---- Paediatric estimates and dose rules ----

test('paediatrics quick estimates for a 5-year-old by Weech', () => {
  const o = go('paediatric-calculators');
  assert.equal(val(o, 'Estimated weight'), 18);
  assert.equal(val(o, 'Uncuffed tube (internal diameter)'), 5.25);
  assert.equal(val(o, 'Cuffed tube (internal diameter)'), 4.75);
  assert.equal(val(o, 'Oral tube depth at the lips'), 14.5);
  assert.equal(val(o, 'Hypotension: systolic below'), 80);
  assert.equal(val(o, 'Median systolic pressure'), 100);
  assert.equal(val(o, 'Fluid bolus (20 mL/kg)'), 360);
});

test('paediatrics weight formulas: APLS and Weech worked values', () => {
  const w = (formula, years, months = 0) => estimateWeight(formula, years, months);
  assert.equal(w('apls', 0, 0), 3.5);
  assert.equal(w('apls', 0, 6), 7);
  assert.equal(w('apls', 1), 10);
  assert.equal(w('apls', 5), 18);
  assert.equal(w('apls', 8), 31);
  near(w('apls', 12, 11), 45.75, 1e-9);
  assert.equal(w('weech', 0, 3), 6);
  assert.equal(w('weech', 0, 6), 7.5);
  assert.equal(w('weech', 1), 10);
  assert.equal(w('weech', 4), 16);
  assert.equal(w('weech', 7), 22);
  assert.equal(w('weech', 9), 29);
  assert.equal(w('weech', 12), 39.5);
  assert.throws(() => w('weech', 0, 2), /Weech/);
  assert.throws(() => w('apls', 13), /0 to 12 years/);
  bad('paediatric-calculators', { formula: 'weech', ageyr: '0', agemo: '1' }, /Weech’s formula starts at 3 months/);
  bad('paediatric-calculators', { ageyr: '14' }, /0 to 12 years/);
  assert.equal(val(go('paediatric-calculators', { formula: 'apls' }), 'Estimated weight'), 18);
  assert.equal(val(go('paediatric-calculators', { formula: 'apls', ageyr: '8' }), 'Fluid bolus (20 mL/kg)'), 620);
});

test('paediatrics airway and blood pressure by age', () => {
  assert.deepEqual(airway(4), { uncuffed: 5, cuffed: 4.5, depth: 14 });
  assert.deepEqual(airway(8), { uncuffed: 6, cuffed: 5.5, depth: 16 });
  assert.deepEqual([0.01, 0.5, 1, 5, 10, 12].map((a) => hypotension(Math.floor(a), Math.round((a % 1) * 12))), [60, 70, 72, 80, 90, 90]);
  assert.equal(hypotension(0, 0), 60);
  assert.equal(hypotension(0, 11), 70);
  assert.equal(hypotension(9, 11), 70 + 2 * (9 + 11 / 12));
  assert.equal(medianSystolic(5), 100);
  const infant = go('paediatric-calculators', { ageyr: '0', agemo: '6', formula: 'apls' });
  assert.equal(val(infant, 'Estimated weight'), 7);
  assert.equal(val(infant, 'Hypotension: systolic below'), 70);
  assert.match(val(infant, 'Endotracheal tube'), /infant size chart/);
  assert.ok(!has(infant, /^Uncuffed/) && !has(infant, 'Median systolic pressure'));
  assert.equal(val(go('paediatric-calculators', { ageyr: '0', agemo: '0', formula: 'apls' }), 'Hypotension: systolic below'), 60);
});

test('paediatrics dose rules for a 5-year-old, 18 kg, 108 cm and a 500 mg adult dose', () => {
  const o = go('paediatric-calculators', { mode: 'rules' });
  near(val(o, 'Body surface area'), 0.735, 1e-3);
  near(val(o, 'Dose by the BSA rule'), 212.4, 1e-3);
  const dose = (rule) => o.table.rows.find((r) => r[0].startsWith(rule))[3];
  near(dose('Clark'), 128.6, 1e-3);
  near(dose('Young'), 147.1, 1e-3);
  near(dose('Cowling'), 125, 1e-3);
  assert.equal(o.table.rows.length, 4);
  assert.ok(!o.table.rows.some((r) => r[0].startsWith('Fried')));
  const infant = go('paediatric-calculators', { mode: 'rules', ageyr: '1', agemo: '6', wt: '11', ht: '80' });
  assert.equal(infant.table.rows.length, 5);
  near(infant.table.rows.find((r) => r[0].startsWith('Fried'))[3], 60, 1e-9);
  near(infant.table.rows.find((r) => r[0].startsWith('Cowling'))[3], (500 * 2) / 24, 1e-3);
  bad('paediatric-calculators', { mode: 'rules', ageyr: '0', agemo: '0' }, /at least 1 month/);
  bad('paediatric-calculators', { mode: 'rules', wt: '' }, /Enter the weight/);
});

test('paediatrics dose rules lib: textbook examples', () => {
  const frac = (years, months, wt = 20, ht = 110) => Object.fromEntries(doseFractions({ years, months, wt, ht }).map((r) => [r.rule.split(/[’ ]/)[0], r.fraction]));
  near(300 * frac(6, 0).Young, 100, 1e-9); // Young: 300 mg × 6 ÷ 18
  near(100 * frac(5, 0, 30).Clark, (100 * 30) / 70, 1e-9);
  near(150 * frac(0, 10).Fried, 10, 1e-9); // Fried: 150 mg × 10 ÷ 150
  near(240 * frac(4, 0).Cowling, 50, 1e-9); // Cowling: next birthday 5
  near(bsa(175, 70), 1.8447, 1e-3);
  assert.equal(frac(2, 0).Fried, undefined);
  near(frac(0, 6).Young, 0.5 / 12.5, 1e-9);
});

// ---- Local anaesthetic maximum dose ----

test('local anaesthetic: lidocaine 2% with epinephrine 1:100,000 in a 60 kg adult', () => {
  const o = go('local-anaesthetic-max-dose');
  assert.equal(val(o, 'Whole cartridges allowed'), 11);
  assert.match(row(o, 'Whole cartridges allowed').hint, /11\.11 before rounding down; limited by: epinephrine ceiling/);
  assert.equal(val(o, 'Maximum dose'), 420);
  assert.equal(val(o, 'Maximum volume'), 21);
  assert.equal(val(o, 'Concentration'), 20);
  assert.equal(val(o, 'Drug per cartridge'), 36);
  assert.equal(val(o, 'Epinephrine per cartridge'), 0.018);
  assert.equal(row(o, 'Epinephrine per cartridge').hint, '1 : 100,000 is 0.01 mg/mL');
  assert.equal(val(o, 'Cartridges allowed by the epinephrine ceiling'), 11.1);
});

test('local anaesthetic: a heart patient is limited to about two cartridges by the 0.04 mg epinephrine ceiling', () => {
  const o = go('local-anaesthetic-max-dose', { epimax: '0.04' });
  assert.equal(val(o, 'Whole cartridges allowed'), 2);
  assert.equal(val(o, 'Cartridges allowed by the epinephrine ceiling'), 2.2);
});

test('local anaesthetic: the other presets at 60 kg', () => {
  const at = (drug, extra = {}) => go('local-anaesthetic-max-dose', { drug, ...extra });
  const plain = at('lido');
  assert.equal(val(plain, 'Maximum dose'), 264);
  assert.equal(val(plain, 'Whole cartridges allowed'), 7);
  assert.ok(!has(plain, 'Epinephrine per cartridge'));
  const artic = at('artic-epi');
  assert.equal(val(artic, 'Drug per cartridge'), 72);
  assert.equal(val(artic, 'Maximum dose'), 420);
  assert.equal(val(artic, 'Whole cartridges allowed'), 5);
  const mepi = at('mepi');
  assert.equal(val(mepi, 'Maximum dose'), 396);
  assert.equal(val(mepi, 'Drug per cartridge'), 54);
  assert.equal(val(mepi, 'Whole cartridges allowed'), 7);
  assert.equal(val(at('prilo'), 'Maximum dose'), 480);
  assert.equal(val(at('prilo'), 'Whole cartridges allowed'), 6);
  const bupi = at('bupi-epi');
  assert.equal(val(bupi, 'Maximum dose'), 78);
  assert.equal(val(bupi, 'Drug per cartridge'), 9);
  assert.equal(val(bupi, 'Whole cartridges allowed'), 8);
  assert.equal(val(bupi, 'Epinephrine per cartridge'), 0.009);
  assert.match(row(bupi, 'Whole cartridges allowed').hint, /limited by: weight/);
});

test('local anaesthetic: the absolute ceiling, other epinephrine dilutions and custom values', () => {
  // 100 kg: 7 mg/kg would be 700 mg but the ceiling is 500 mg
  const heavy = go('local-anaesthetic-max-dose', { wt: '100', epi: 'none' });
  assert.equal(val(heavy, 'Maximum dose'), 500);
  assert.equal(val(heavy, 'Whole cartridges allowed'), 13);
  assert.match(row(heavy, 'Whole cartridges allowed').hint, /absolute ceiling/);
  assert.ok(!has(heavy, 'Epinephrine per cartridge'));
  const e80 = go('local-anaesthetic-max-dose', { epi: '80000' });
  assert.equal(val(e80, 'Epinephrine per cartridge'), 0.0225);
  assert.equal(val(e80, 'Whole cartridges allowed'), 8);
  assert.equal(val(go('local-anaesthetic-max-dose', { epi: '200000' }), 'Whole cartridges allowed'), 11);
  // custom 1% solution, 3 mg/kg, no ceiling and no epinephrine
  const custom = go('local-anaesthetic-max-dose', { drug: 'custom', pct: '1', mgkg: '3' });
  assert.equal(val(custom, 'Concentration'), 10);
  assert.equal(val(custom, 'Drug per cartridge'), 18);
  assert.equal(val(custom, 'Maximum dose'), 180);
  assert.equal(val(custom, 'Whole cartridges allowed'), 10);
  assert.equal(val(go('local-anaesthetic-max-dose', { pct: '1' }), 'Concentration'), 10);
  bad('local-anaesthetic-max-dose', { drug: 'custom', mgkg: '3' }, /strength/);
  bad('local-anaesthetic-max-dose', { drug: 'custom', pct: '2' }, /mg\/kg/);
  bad('local-anaesthetic-max-dose', { wt: '4' }, /at least 5/);
});

test('local anaesthetic lib: whole cartridges are not lost to float error', () => {
  const r = localAnaesthetic({ pct: 2, mgkg: 6, cap: 500, wt: 60, cart: 1.8, epi: 0, epimax: 0.2 });
  assert.equal(r.maxMg, 360);
  assert.equal(r.whole, 10);
  assert.equal(r.limit, 'Weight (mg/kg)');
  assert.equal(r.cartsByEpi, Infinity);
  assert.deepEqual(Object.keys(ANAESTHETICS), ['lido-epi', 'lido', 'artic-epi', 'mepi', 'prilo', 'bupi-epi']);
  assert.equal(localAnaesthetic({ pct: 2, mgkg: 7, cap: 300, wt: 100, cart: 1.8, epi: 0, epimax: 0.2 }).limit, 'Absolute ceiling (mg)');
});
