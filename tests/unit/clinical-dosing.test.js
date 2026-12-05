import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/clinical-dosing.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { scaleMass, hoursText, clockAfter, convertDrugUnit, infusion } from '../../site/src/lib/clinical-dosing-drugs.js';
import { maintenance, burns } from '../../site/src/lib/clinical-dosing-fluids.js';
import { kinetics, ivBolus, oralDose, multipleDose, regimen, doseDesign, niceStep, profile } from '../../site/src/lib/clinical-dosing-pk.js';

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
const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const bad = (id, raw, pattern) => {
  const r = run(T(id), raw);
  assert.equal(r.ok, false, `${id} should fail`);
  if (pattern) assert.match(r.error, pattern);
};

const EXPECTED = {
  'infusion-rate-calculator': 'Dosing and infusion',
  'drug-dose-volume-calculator': 'Dosing and infusion',
  'iv-fluid-therapy-calculator': 'Fluids and electrolytes',
  'pk-one-compartment-calculator': 'Pharmacy and pharmacokinetics',
};

test('the dosing tools use clinical topics', () => {
  assert.deepEqual(tools.map((t) => t.id), Object.keys(EXPECTED));
  for (const t of tools) {
    assert.equal(t.group, EXPECTED[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.clinical.topics.includes(t.group), `${t.id}: ${t.group} is not a clinical topic`);
    assert.match(t.note, /educational|Educational/, `${t.id} needs an educational-estimate note`);
  }
});

// ---- Infusion pump rate ----

test('infusion: dopamine 400 mg in 250 mL at 5 mcg/kg/min and 70 kg runs at 13.1 mL/h', () => {
  const o = go('infusion-rate-calculator');
  assert.equal(val(o, 'Pump rate'), 13.1);
  near(val(o, 'Concentration'), 1.6);
  assert.equal(row(o, 'Concentration').unit, 'mg/mL');
  assert.equal(row(o, 'Concentration').hint, '1600 mcg/mL');
  near(val(o, 'Drug per hour'), 21);
  assert.equal(row(o, 'Drug per hour').unit, 'mg/h');
  near(val(o, 'Drug per minute'), 350);
  assert.equal(row(o, 'Drug per minute').unit, 'mcg/min');
  assert.equal(val(o, 'Bag lasts'), '19 h 3 min');
  assert.equal(val(o, 'Change the bag at'), '03:03 (+1 day)');
  near(val(o, 'Drops per minute'), 13.1);
});

test('infusion: drops per minute follow the drop factor and the titration chart scales with the dose', () => {
  near(val(go('infusion-rate-calculator', { df: '20' }), 'Drops per minute'), 4.4);
  const o = go('infusion-rate-calculator');
  assert.equal(o.table.rows.length, 7);
  assert.deepEqual(o.table.rows[2], [5, 13.1, '19 h 3 min']);
  assert.deepEqual(o.table.rows[6].slice(0, 2), [10, 26.3]);
});

test('infusion: heparin, noradrenaline and oxytocin examples', () => {
  const heparin = go('infusion-rate-calculator', { amount: '25000', aunit: 'units', vol: '250', wt: '80', dose: '18', dunit: 'units/kg/h' });
  near(val(heparin, 'Pump rate'), 14.4);
  assert.equal(row(heparin, 'Concentration').unit, 'units/mL');
  near(val(heparin, 'Concentration'), 100);
  near(val(heparin, 'Drug per hour'), 1440);
  const nor = go('infusion-rate-calculator', { amount: '4', vol: '50', dose: '8', dunit: 'mcg/min', wt: '' });
  assert.equal(val(nor, 'Pump rate'), 6);
  near(val(nor, 'Concentration'), 80);
  const oxy = go('infusion-rate-calculator', { amount: '10', aunit: 'units', vol: '500', dose: '2', dunit: 'mU/min', wt: '' });
  assert.equal(val(oxy, 'Pump rate'), 6);
  const mgkgh = go('infusion-rate-calculator', { amount: '500', vol: '50', dose: '2', dunit: 'mg/kg/h', wt: '25' });
  assert.equal(val(mgkgh, 'Pump rate'), 5);
  near(val(go('infusion-rate-calculator', { amount: '1', aunit: 'g', vol: '100', dose: '0.5', dunit: 'g/h', wt: '' }), 'Pump rate'), 50);
});

test('infusion: the reverse and bag-life modes agree with the forward mode', () => {
  const rev = go('infusion-rate-calculator', { mode: 'dose', rate: '13.125' });
  near(val(rev, 'Dose delivered'), 5);
  assert.equal(row(rev, 'Dose delivered').unit, 'mcg/kg/min');
  assert.equal(rev.rows[0].label, 'Dose delivered');
  const last = go('infusion-rate-calculator', { mode: 'last', rate: '25' });
  assert.equal(last.rows[0].label, 'Bag lasts');
  assert.equal(last.rows[0].value, '10 h');
  assert.equal(val(last, 'Change the bag at'), '18:00');
  assert.throws(() => row(go('infusion-rate-calculator', { mode: 'last', rate: '25', start: '' }), 'Change the bag at'));
});

test('infusion: unit mismatches, missing values and impossible pump rates are explained', () => {
  bad('infusion-rate-calculator', { aunit: 'units' }, /needs the drug amount in mg, mcg or g/);
  bad('infusion-rate-calculator', { amount: '10', aunit: 'mg', dunit: 'units/h' }, /needs the drug amount in units/);
  bad('infusion-rate-calculator', { wt: '' }, /weight/);
  bad('infusion-rate-calculator', { dose: '' }, /Enter the dose/);
  bad('infusion-rate-calculator', { mode: 'dose', rate: '' }, /pump rate/);
  bad('infusion-rate-calculator', { amount: '1', vol: '250' }, /more than a drug infusion pump/);
  bad('infusion-rate-calculator', { amount: '1000', vol: '10', dose: '0.001' }, /too slow/);
});

test('infusion helpers: readable amounts and times', () => {
  assert.deepEqual(scaleMass(21000), [21, 'mg']);
  assert.deepEqual(scaleMass(350), [350, 'mcg']);
  assert.deepEqual(scaleMass(2.5e6), [2.5, 'g']);
  assert.equal(hoursText(0.75), '45 min');
  assert.equal(hoursText(19.1), '19 h 6 min');
  assert.equal(hoursText(6), '6 h');
  assert.equal(hoursText(50), '2 d 2 h');
  assert.equal(clockAfter('08:00', 6.5), '14:30');
  assert.equal(clockAfter('22:30', 3), '01:30 (+1 day)');
  assert.equal(clockAfter('08:00', 49), '09:00 (+2 days)');
  const r = infusion({ mode: 'rate', amount: 400, aunit: 'mg', vol: 250, wt: 70, dose: 5, dunit: 'mcg/kg/min' });
  near(r.mlh, 13.125, 1e-12);
  near(r.dose, 5, 1e-12);
});

// ---- Dose, volume and strength ----

test('dose and volume: desired over have times quantity', () => {
  const o = go('drug-dose-volume-calculator');
  near(val(o, 'Amount to give'), 10);
  assert.equal(row(o, 'Amount to give').unit, 'mL');
  assert.equal(val(o, 'Stock strength'), '125 mg in 5 mL');
  assert.equal(val(o, 'Doses in the container'), 6);
  // 0.5 g ordered from 250 mg tablets: 2 tablets, after converting g to mg
  const tab = go('drug-dose-volume-calculator', { ordered: '0.5', ounit: 'g', have: '250', per: '1', form: 'tab', pack: '10' });
  near(val(tab, 'Amount to give'), 2);
  assert.equal(row(tab, 'Amount to give').unit, 'tablets');
  near(val(tab, 'Ordered dose in the stock unit'), 500);
  assert.equal(val(tab, 'Doses in the container'), 5);
  // mEq: 20 mEq from KCl 40 mEq per 20 mL
  near(val(go('drug-dose-volume-calculator', { ordered: '20', ounit: 'mEq', have: '40', hunit: 'mEq', per: '20' }), 'Amount to give'), 10);
  // mcg to mg: 0.25 mg ordered from 0.5 mg per mL = 0.5 mL
  near(val(go('drug-dose-volume-calculator', { ordered: '250', ounit: 'mcg', have: '0.5', per: '1' }), 'Amount to give'), 0.5);
  assert.equal(convertDrugUnit(1, 'g', 'mcg'), 1e6);
  bad('drug-dose-volume-calculator', { ounit: 'units' }, /cannot be converted/);
  bad('drug-dose-volume-calculator', { have: '' }, /strength on hand/);
});

test('dose and volume: tablets that cannot be split in halves are flagged', () => {
  const part = (ordered) => row(go('drug-dose-volume-calculator', { ordered, have: '250', per: '1', form: 'tab', pack: '' }), 'Amount to give');
  assert.equal(part('375').hint, undefined);
  assert.equal(part('375').value, 1.5);
  assert.match(part('100').hint, /halves/);
});

test('dose and volume: reconstituted vial', () => {
  const o = go('drug-dose-volume-calculator', { mode: 'vial' });
  near(val(o, 'Volume to draw up'), 2.5);
  near(val(o, 'Concentration'), 100);
  assert.equal(row(o, 'Concentration').unit, 'mg/mL');
  near(val(o, 'Doses per vial'), 4);
  near(val(o, 'Powder displacement'), 0.4);
  // a 1 g vial in the stock unit g gives the same draw volume
  near(val(go('drug-dose-volume-calculator', { mode: 'vial', hunit: 'g', vial: '1' }), 'Volume to draw up'), 2.5);
  // the final volume left blank is taken as the diluent added
  const blank = go('drug-dose-volume-calculator', { mode: 'vial', added: '10', final: '' });
  near(val(blank, 'Concentration'), 100);
  near(val(blank, 'Powder displacement'), 0);
  assert.match(row(blank, 'Powder displacement').hint, /taken as the diluent/);
  bad('drug-dose-volume-calculator', { mode: 'vial', added: '12', final: '10' }, /cannot be less/);
  bad('drug-dose-volume-calculator', { mode: 'vial', ounit: 'units' }, /cannot be converted/);
});

test('dose and volume: ratio strength (1 : x means 1 g in x mL)', () => {
  const r = (ratio) => go('drug-dose-volume-calculator', { mode: 'ratio', ratio: String(ratio) });
  const a = r(1000);
  near(val(a, 'Percentage strength (w/v)'), 0.1);
  near(val(a, 'Milligrams per mL'), 1);
  near(val(a, 'Micrograms per mL'), 1000);
  near(val(a, 'In a 1 mL ampoule'), 1);
  near(val(a, 'In a 10 mL ampoule'), 10);
  near(val(r(10000), 'Milligrams per mL'), 0.1);
  near(val(r(10000), 'Percentage strength (w/v)'), 0.01);
  near(val(r(200000), 'Micrograms per mL'), 5);
});

// ---- IV fluids ----

test('iv fluids: Holliday–Segar maintenance by weight bands', () => {
  const o = go('iv-fluid-therapy-calculator');
  assert.equal(val(o, 'Maintenance rate (4-2-1)'), 60);
  assert.equal(val(o, 'Maintenance per day (100-50-20)'), 1500);
  assert.equal(val(o, 'Per kg per day'), 75);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 20, 1500, 60]);
  const at = (wt) => go('iv-fluid-therapy-calculator', { wt: String(wt), cap: '' });
  assert.equal(val(at(8), 'Maintenance rate (4-2-1)'), 32);
  assert.equal(val(at(8), 'Maintenance per day (100-50-20)'), 800);
  assert.equal(val(at(25), 'Maintenance rate (4-2-1)'), 65);
  assert.equal(val(at(25), 'Maintenance per day (100-50-20)'), 1600);
  assert.equal(val(at(70), 'Maintenance rate (4-2-1)'), 110);
  assert.equal(val(at(70), 'Maintenance per day (100-50-20)'), 2500);
});

test('iv fluids: the adult ceiling limits maintenance and can be left blank', () => {
  const o = go('iv-fluid-therapy-calculator', { wt: '70' });
  assert.equal(val(o, 'Maintenance rate (4-2-1)'), 100);
  assert.equal(val(o, 'Maintenance per day (100-50-20)'), 2400);
  assert.ok(row(o, 'Adult ceiling applied'));
  assert.throws(() => row(go('iv-fluid-therapy-calculator', { wt: '70', cap: '' }), 'Adult ceiling applied'));
  assert.equal(maintenance(70, 2400).capped, true);
  assert.equal(maintenance(20, 2400).capped, false);
});

test('iv fluids: dehydration deficit is 10 mL per kg for each 1%, given half in 8 h and half in 16 h', () => {
  const o = go('iv-fluid-therapy-calculator', { mode: 'deficit' });
  assert.equal(val(o, 'Fluid deficit'), 1000);
  assert.equal(val(o, 'Deficit plus 24 h maintenance'), 2500);
  assert.equal(val(o, 'First 8 h'), 125);
  assert.equal(val(o, 'Next 16 h'), 93.8);
  const ors = row(o, /^ORS/);
  assert.equal(ors.value, 1500);
  assert.match(ors.hint, /75 mL\/kg over 4 h, 375 mL\/h/);
  assert.deepEqual(o.table.rows.map((r) => r[3]), [1000, 1500, 2500]);
  assert.equal(val(go('iv-fluid-therapy-calculator', { mode: 'deficit', dehyd: '0' }), 'Fluid deficit'), 0);
  bad('iv-fluid-therapy-calculator', { mode: 'deficit', dehyd: '' }, /dehydration/);
});

test('iv fluids: newborn schedule by day of life', () => {
  const day = (dol) => go('iv-fluid-therapy-calculator', { mode: 'newborn', wt: '3', dol: String(dol) });
  assert.equal(val(day(1), 'Fluid for day 1'), 60);
  assert.equal(val(day(3), 'Fluid for day 3'), 100);
  assert.equal(val(day(3), 'Per day'), 300);
  assert.equal(val(day(3), 'Per hour'), 12.5);
  assert.equal(val(day(4), 'Fluid for day 4'), 120);
  assert.equal(val(day(28), 'Fluid for day 28'), 150);
  assert.equal(day(3).table.rows.length, 5);
  assert.match(day(3).table.rows[2][0], /selected/);
  assert.match(day(9).table.rows[4][0], /selected/);
  assert.ok(row(go('iv-fluid-therapy-calculator', { mode: 'newborn', wt: '60' }), 'Check the weight'));
});

test('iv fluids: Parkland burns formula', () => {
  const adult = go('iv-fluid-therapy-calculator', { mode: 'burns', wt: '70', tbsa: '40' });
  assert.equal(val(adult, /^24-hour total/), 11200);
  assert.equal(val(adult, 'First 8 h from the burn'), 700);
  assert.equal(val(adult, /^Next 16 h/), 350);
  assert.equal(val(adult, 'Urine output target'), 35);
  assert.throws(() => row(adult, /^Plus maintenance/));
  const child = go('iv-fluid-therapy-calculator', { mode: 'burns' });
  assert.equal(val(child, /^24-hour total/), 2400);
  assert.equal(val(child, 'First 8 h from the burn'), 150);
  assert.equal(val(child, 'Urine output target'), 20);
  assert.equal(val(child, /^Plus maintenance/), 60);
  assert.equal(val(go('iv-fluid-therapy-calculator', { mode: 'burns', wt: '70', tbsa: '40', factor: '2' }), /^24-hour total/), 5600);
});

test('iv fluids: burns seen late get a catch-up rate for the rest of the first 8 hours', () => {
  const o = go('iv-fluid-therapy-calculator', { mode: 'burns', wt: '70', tbsa: '40', hrs: '2' });
  near(val(o, /^Catch-up rate/), 933.3, 1e-4);
  assert.deepEqual(o.table.rows[0], ['2 to 8 h (catch-up)', 5600, 933.3]);
  assert.match(val(go('iv-fluid-therapy-calculator', { mode: 'burns', wt: '70', tbsa: '40', hrs: '9' }), 'First 8 h'), /Over/);
  assert.equal(burns({ wt: 70, tbsa: 40, factor: 4, hrs: 8 }).first, null);
});

// ---- Pharmacokinetics ----

test('pk: IV bolus (500 mg, Vd 40 L, t½ 6 h)', () => {
  const o = go('pk-one-compartment-calculator');
  near(val(o, 'Concentration at 4 h'), 7.875);
  near(val(o, 'Initial concentration C₀'), 12.5);
  near(val(o, 'AUC from 0 to ∞'), 108.2);
  near(val(o, 'Eliminated by 4 h'), 37);
  near(val(o, 'Time to fall to 10 mg/L'), 1.932);
  near(val(o, 'Elimination rate constant k'), 0.1155);
  near(val(o, 'Clearance CL'), 4.621);
  assert.equal(val(o, 'Half-life t½'), 6);
  assert.equal(o.table.rows.length, 24);
  assert.deepEqual(o.table.rows[0].slice(0, 2), [0, 12.5]);
  assert.equal(val(go('pk-one-compartment-calculator', { css: '20' }), 'Time to fall to 20 mg/L'), 'Already below it at time 0');
  assert.equal(val(go('pk-one-compartment-calculator', { css: '12.5' }), 'Time to fall to 12.5 mg/L'), 0);
});

test('pk: a given clearance replaces the half-life', () => {
  const o = go('pk-one-compartment-calculator', { cl: '4', thalf: '' });
  near(val(o, 'Clearance CL'), 4);
  near(val(o, 'Elimination rate constant k'), 0.1);
  near(val(o, 'Half-life t½'), 6.931);
  assert.match(row(go('pk-one-compartment-calculator', { cl: '4' }), 'Half-life t½').hint, /clearance replaces/);
  bad('pk-one-compartment-calculator', { thalf: '', cl: '' }, /half-life or the clearance/);
});

test('pk: constant-rate infusion approaches Css = rate ÷ CL', () => {
  const o = go('pk-one-compartment-calculator', { mode: 'infusion' });
  near(val(o, 'Steady-state concentration Css'), 10.82);
  near(val(o, 'Concentration at 4 h'), 4.004);
  near(val(o, 'Time to 90% of Css'), 19.93);
  assert.equal(o.table.rows.length, 24);
  assert.equal(o.table.rows[0][1], 0);
});

test('pk: oral dose with first-order absorption, tmax and Cmax checked against a numerical integration', () => {
  const o = go('pk-one-compartment-calculator', { mode: 'oral' });
  near(val(o, 'Time of the peak tmax'), 1.852);
  near(val(o, 'Peak concentration Cmax'), 10.09);
  near(val(o, 'Concentration at 4 h'), 8.498);
  near(val(o, 'AUC from 0 to ∞'), 108.2);
  const flip = go('pk-one-compartment-calculator', { mode: 'oral', ka: '0.05' });
  assert.match(row(flip, 'Time of the peak tmax').hint, /flip-flop/);
  near(val(go('pk-one-compartment-calculator', { mode: 'oral', f: '0.5' }), 'Peak concentration Cmax'), 10.09 / 2);
});

test('pk: multiple dosing every 8 h reaches the accumulation factor and steady-state levels', () => {
  const o = go('pk-one-compartment-calculator', { mode: 'multiple' });
  near(val(o, 'Accumulation factor R'), 1.658);
  near(val(o, 'Peak at steady state Cmax,ss'), 20.72);
  near(val(o, 'Trough at steady state Cmin,ss'), 8.224);
  near(val(o, 'Average at steady state Cavg,ss'), 13.53);
  near(val(o, 'Time to about 95% of steady state'), 25.93);
  near(val(o, /^Concentration at 4 h after/), 7.875);
  assert.equal(o.table.rows[4][2], 2);
});

test('pk: dose design gives the loading dose and the maintenance rate for a target', () => {
  const o = go('pk-one-compartment-calculator', { mode: 'design' });
  near(val(o, 'Loading dose'), 400);
  near(val(o, 'Maintenance rate'), 46.21);
  near(val(o, 'Maintenance dose'), 369.7);
  near(val(o, 'Maintenance per day'), 1109);
  assert.equal(o.table.rows[0][1], 10);
  bad('pk-one-compartment-calculator', { mode: 'design', css: '' }, /target concentration/);
  bad('pk-one-compartment-calculator', { mode: 'infusion', rate: '' }, /infusion rate/);
});

test('pk lib: oral AUC from the curve matches F·dose ÷ CL, and ka = k is continuous', () => {
  const k = Math.LN2 / 6;
  const o = oralDose({ dose: 500, f: 1, vd: 40, k, ka: 1.5 });
  let auc = 0;
  for (let t = 0; t < 400; t += 0.01) auc += ((o.conc(t) + o.conc(t + 0.01)) / 2) * 0.01;
  near(auc, o.auc, 1e-4);
  const equal = oralDose({ dose: 500, f: 1, vd: 40, k, ka: k });
  near(equal.tmax, 1 / k, 1e-9);
  const near1 = oralDose({ dose: 500, f: 1, vd: 40, k, ka: k * (1 + 1e-7) });
  near(near1.cmax, equal.cmax, 1e-6);
  // swapping ka and k gives the same curve scaled by ka ÷ k (flip-flop)
  const [a, b] = [oralDose({ dose: 100, f: 1, vd: 10, k: 0.2, ka: 0.05 }), oralDose({ dose: 100, f: 1, vd: 10, k: 0.05, ka: 0.2 })];
  near(a.conc(7) / b.conc(7), 0.05 / 0.2, 1e-9);
});

test('pk lib: the dosing regimen equals the sum of the single-dose curves', () => {
  const [vd, k, tau, f] = [40, Math.LN2 / 6, 8, 0.8];
  const c = regimen({ vd, k, f, tau, first: 800, dose: 500 });
  const brute = (t) => {
    let s = 800 * Math.exp(-k * t);
    for (let j = 1; j * tau <= t + 1e-9; j++) s += 500 * Math.exp(-k * (t - j * tau));
    return (s * f) / vd;
  };
  for (const t of [0, 3, 8, 11.5, 16, 40, 79.9, 80]) near(c(t), brute(t), 1e-9);
  const s = multipleDose({ dose: 500, f, vd, k, tau });
  const late = regimen({ vd, k, f, tau, first: 500, dose: 500 });
  near(late(100 * tau), s.peak, 1e-9);
  near(late(100 * tau - 1e-6), s.trough, 1e-6);
});

test('pk lib: kinetics, bolus, dose design and the profile table', () => {
  const kin = kinetics({ vd: 40, thalf: 6, cl: null });
  near(kin.cl, 4.6210, 1e-4);
  near(kinetics({ vd: 40, thalf: null, cl: 4 }).thalf, 6.9315, 1e-4);
  const b = ivBolus({ dose: 500, vd: 40, k: kin.k });
  near(b.conc(6), 6.25, 1e-9);
  const d = doseDesign({ css: 10, vd: 40, k: kin.k, f: 0.5, tau: 12 });
  near(d.loading, 800, 1e-9);
  near(d.rate, 92.42, 1e-4);
  [[0.07, 0.08], [0.3, 0.3], [1, 1], [1.01, 1.5], [7, 8], [12, 15]].forEach(([x, step]) => near(niceStep(x), step, 1e-9));
  assert.equal(profile(b.conc, 2).length, 24);
});
