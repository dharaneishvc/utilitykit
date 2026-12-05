import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/clinical-lab-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { convertAcuity, letterHeightMm, chartLines, whoCategory, etdrsSteps } from '../../site/src/lib/clinical-lab-b-acuity.js';
import { exposureFactor, distanceMas, magnification, gridFactor } from '../../site/src/lib/clinical-lab-b-xray.js';
import { walkReference, gaitSpeed, gaitClass, tugBand, disabilityPercent, odiBand, ndiBand } from '../../site/src/lib/clinical-lab-b-physio.js';
import { robinsonDays, hadlockCrlDays, hadlock4, hadlock3, weeksDays, dueDate, afiClass, fundalFit } from '../../site/src/lib/clinical-lab-b-obstetric.js';
import { parseAsfr, totalFertility } from '../../site/src/lib/clinical-lab-b-health.js';

const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found;
};
const value = (id, values, label) => row(id, values, label).value;
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, tol = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} is not within ${tol} of ${expected}`);
};

test('every clinical-lab-b tool sits in a topic of the clinical subject, with a short description', () => {
  const topics = CATEGORY_BY_ID.clinical.topics;
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a clinical topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
});

// ---- Visual acuity converter ----

const VA = 'visual-acuity-converter';

test('acuity: 6/12 is decimal 0.5, logMAR 0.301, 20/40 and 2 arcmin', () => {
  const a = convertAcuity('snellen6', 12);
  near(a.mar, 2);
  near(a.decimal, 0.5);
  near(a.logMar, 0.30103, 1e-5);
  near(a.snellen20, 40);
  assert.equal(value(VA, {}, 'Snellen 20/x'), '20/40');
  assert.equal(value(VA, {}, 'Snellen 6/x'), '6/12');
  assert.equal(value(VA, {}, 'MAR'), 2);
});

test('acuity: every scale reaches the same MAR (textbook pairs)', () => {
  for (const [scale, x] of [['snellen6', 6], ['snellen20', 20], ['decimal', 1], ['logmar', 0], ['mar', 1]]) near(convertAcuity(scale, x).mar, 1);
  near(convertAcuity('snellen20', 200).logMar, 1, 1e-12);
  near(convertAcuity('decimal', 0.1).mar, 10);
  near(convertAcuity('decimal', 2).snellen6, 3);
  near(convertAcuity('logmar', -0.3).snellen20, 10, 0.03);
  near(convertAcuity('mar', 20).decimal, 0.05);
});

test('acuity: a 6/6 letter is 8.73 mm at 6 m, 5 arcmin tall, and sizes scale with MAR and distance', () => {
  near(letterHeightMm(1, 6), 8.7266, 1e-3);
  near(letterHeightMm(10, 6), 87.266, 1e-2);
  near(letterHeightMm(1, 3), letterHeightMm(1, 6) / 2, 1e-9);
  const r = row(VA, { scale: 'snellen6', value: '6', dist: '6' }, 'Letter height');
  near(r.value, 8.73, 1e-9);
  assert.equal(r.unit, 'mm');
});

test('acuity: the nearest chart line is found on the logMAR scale and the chart has two ends', () => {
  const lines = (scale, x) => chartLines(convertAcuity(scale, x).logMar);
  assert.deepEqual(lines('decimal', 0.45), { metric: 12, feet: 40 });
  assert.deepEqual(lines('logmar', 0.55), { metric: 24, feet: 70 });
  assert.deepEqual(lines('snellen6', 60), { metric: 60, feet: 200 });
  assert.deepEqual(lines('snellen6', 3), { metric: 3, feet: 10 });
  assert.equal(lines('snellen6', 120), null);
  assert.equal(lines('snellen6', 2), null);
  assert.equal(value(VA, { scale: 'decimal', value: '0.45' }, 'Nearest Snellen'), '6/12 · 20/40');
  assert.match(value(VA, { scale: 'decimal', value: '0.05' }, 'Nearest Snellen'), /^Beyond the lines/);
  assert.equal(value(VA, { scale: 'snellen6', value: '13.33' }, 'Snellen 20/x'), '20/44');
});

test('acuity: ETDRS lines and letters count 0.1 and 0.02 logMAR from 6/6', () => {
  near(etdrsSteps(0.3).lines, 3);
  near(etdrsSteps(0.3).letters, 15);
  near(etdrsSteps(-0.1).lines, -1);
  assert.equal(value(VA, { scale: 'logmar', value: '0.3' }, 'ETDRS'), '3 lines (15 letters) worse than 6/6');
  assert.equal(value(VA, { scale: 'logmar', value: '-0.1' }, 'ETDRS'), '1 line (5 letters) better than 6/6');
  assert.equal(value(VA, { scale: 'snellen6', value: '6' }, 'ETDRS'), 'Same as 6/6');
});

test('acuity: WHO categories change exactly after 6/12, 6/18, 6/60 and 3/60', () => {
  const name = (scale, x) => whoCategory(convertAcuity(scale, x).mar).name;
  assert.equal(name('snellen6', 6), 'No vision impairment');
  assert.equal(name('snellen6', 12), 'No vision impairment');
  assert.equal(name('logmar', 0.3), 'No vision impairment');
  assert.equal(name('snellen6', 12.5), 'Mild vision impairment');
  assert.equal(name('snellen6', 18), 'Mild vision impairment');
  assert.equal(name('decimal', 0.333333), 'Moderate vision impairment');
  assert.equal(name('snellen6', 60), 'Moderate vision impairment');
  assert.equal(name('snellen20', 200), 'Moderate vision impairment');
  assert.equal(name('snellen6', 61), 'Severe vision impairment');
  assert.equal(name('decimal', 0.05), 'Severe vision impairment');
  assert.equal(name('snellen6', 121), 'Blindness');
  assert.equal(value(VA, { scale: 'snellen6', value: '24' }, 'WHO'), 'Moderate vision impairment');
});

test('acuity: values that are not measurable acuities are rejected with a clear message', () => {
  fails(VA, { scale: 'snellen6', value: '0' }, /greater than 0/);
  fails(VA, { scale: 'decimal', value: '-0.2' }, /greater than 0/);
  fails(VA, { scale: 'snellen6', value: '0.5' }, /range/);
  fails(VA, { scale: 'decimal', value: '1000' }, /range/);
  fails(VA, { scale: 'logmar', value: '1000' }, /range/);
  assert.equal(run(tool(VA), { scale: 'mar', value: '1000' }).ok, true);
  assert.equal(run(tool(VA), { scale: 'logmar', value: '-0.5' }).ok, true);
});

// ---- Tooth numbering and eruption chart ----

const TOOTH = 'dental-tooth-chart';
const teeth = () => tool(TOOTH).rows();
const byFdi = (fdi) => {
  const found = teeth().find((r) => r[3] === fdi);
  assert.ok(found, `no tooth with FDI ${fdi}`);
  return found;
};

test('dental chart: 32 permanent and 20 primary teeth, every row as wide as the head', () => {
  const rows = teeth();
  assert.equal(rows.length, 52);
  assert.equal(rows.filter((r) => r[0] === 'Permanent').length, 32);
  assert.equal(rows.filter((r) => r[0] === 'Primary').length, 20);
  for (const r of rows) {
    assert.equal(r.length, tool(TOOTH).head.length);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim());
  }
  for (const column of [3, 5]) assert.equal(new Set(rows.map((r) => r[column])).size, 52, `column ${column} must be unique`);
});

test('dental chart: FDI covers quadrants 1-4 by teeth 1-8 and 5-8 by teeth 1-5', () => {
  const rows = teeth();
  const permanent = rows.filter((r) => r[0] === 'Permanent').map((r) => r[3]).sort();
  const primary = rows.filter((r) => r[0] === 'Primary').map((r) => r[3]).sort();
  assert.deepEqual(permanent, [1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${q}${n}`)).sort());
  assert.deepEqual(primary, [5, 6, 7, 8].flatMap((q) => [1, 2, 3, 4, 5].map((n) => `${q}${n}`)).sort());
});

test('dental chart: Universal numbers run 1 to 32 then A to T, in the order of the rows', () => {
  const rows = teeth();
  assert.deepEqual(rows.slice(0, 32).map((r) => r[4]), Array.from({ length: 32 }, (_, i) => String(i + 1)));
  assert.deepEqual(rows.slice(32).map((r) => r[4]), [...'ABCDEFGHIJKLMNOPQRST']);
});

test('dental chart: known FDI, Universal and Palmer correspondences', () => {
  const same = (fdi, universal, palmer, name) => {
    const r = byFdi(fdi);
    assert.deepEqual([r[4], r[5]], [universal, palmer], `FDI ${fdi}`);
    if (name) assert.equal(r[2], name);
  };
  same('18', '1', 'UR8', 'Third molar (wisdom tooth)');
  same('11', '8', 'UR1', 'Central incisor');
  same('21', '9', 'UL1');
  same('28', '16', 'UL8');
  same('38', '17', 'LL8');
  same('31', '24', 'LL1');
  same('41', '25', 'LR1');
  same('48', '32', 'LR8');
  same('26', '14', 'UL6', 'First molar');
  same('24', '12', 'UL4', 'First premolar');
  same('55', 'A', 'URE', 'Second molar');
  same('51', 'E', 'URA', 'Central incisor');
  same('61', 'F', 'ULA');
  same('65', 'J', 'ULE');
  same('75', 'K', 'LLE');
  same('71', 'O', 'LLA');
  same('81', 'P', 'LRA');
  same('85', 'T', 'LRE');
});

test('dental chart: the Universal number follows the closed formula from the FDI code', () => {
  const closed = { 1: (n) => 9 - n, 2: (n) => 8 + n, 3: (n) => 25 - n, 4: (n) => 24 + n };
  for (const r of teeth().filter((x) => x[0] === 'Permanent')) assert.equal(Number(r[4]), closed[r[3][0]](Number(r[3][1])), `FDI ${r[3]}`);
  const letters = { 5: (n) => 5 - n, 6: (n) => 4 + n, 7: (n) => 15 - n, 8: (n) => 14 + n };
  for (const r of teeth().filter((x) => x[0] === 'Primary')) assert.equal('ABCDEFGHIJKLMNOPQRST'[letters[r[3][0]](Number(r[3][1]))], r[4], `FDI ${r[3]}`);
});

test('dental chart: ADA eruption and shedding ages for the spot teeth', () => {
  assert.equal(byFdi('11')[6], '7–8 years');
  assert.equal(byFdi('12')[6], '8–9 years');
  assert.equal(byFdi('13')[6], '11–12 years');
  assert.equal(byFdi('14')[6], '10–11 years');
  assert.equal(byFdi('15')[6], '10–12 years');
  assert.equal(byFdi('16')[6], '6–7 years');
  assert.equal(byFdi('17')[6], '12–13 years');
  assert.equal(byFdi('41')[6], '6–7 years');
  assert.equal(byFdi('42')[6], '7–8 years');
  assert.equal(byFdi('43')[6], '9–10 years');
  assert.equal(byFdi('44')[6], '10–12 years');
  assert.equal(byFdi('45')[6], '11–12 years');
  assert.equal(byFdi('37')[6], '11–13 years');
  for (const fdi of ['18', '28', '38', '48']) assert.equal(byFdi(fdi)[6], '17–21 years');
  assert.equal(byFdi('81')[6], '6–10 months');
  assert.equal(byFdi('51')[6], '8–12 months');
  assert.equal(byFdi('62')[6], '9–13 months');
  assert.equal(byFdi('72')[6], '10–16 months');
  assert.equal(byFdi('53')[6], '16–22 months');
  assert.equal(byFdi('83')[6], '17–23 months');
  assert.equal(byFdi('54')[6], '13–19 months');
  assert.equal(byFdi('84')[6], '14–18 months');
  assert.equal(byFdi('65')[6], '25–33 months');
  assert.equal(byFdi('75')[6], '23–31 months');
  assert.match(byFdi('51')[7], /^Shed at 6–7 years/);
  assert.match(byFdi('52')[7], /^Shed at 7–8 years/);
  assert.match(byFdi('53')[7], /^Shed at 10–12 years/);
  assert.match(byFdi('83')[7], /^Shed at 9–12 years/);
  assert.match(byFdi('54')[7], /^Shed at 9–11 years; replaced by the permanent first premolar/);
  assert.match(byFdi('85')[7], /^Shed at 10–12 years; replaced by the permanent second premolar/);
});

test('dental chart: both sides of a jaw agree, ranges are ordered and in a plausible span', () => {
  const rows = teeth();
  for (const r of rows) {
    const [, from, to, unit] = /^(\d+)–(\d+) (years|months)$/.exec(r[6]) ?? [];
    assert.ok(unit, `eruption "${r[6]}"`);
    assert.ok(Number(from) < Number(to), r[6]);
    if (r[0] === 'Permanent') assert.ok(unit === 'years' && Number(from) >= 6 && Number(to) <= 21, r[6]);
    else assert.ok(unit === 'months' && Number(from) >= 6 && Number(to) <= 33, r[6]);
  }
  for (const [right, left] of [['1', '2'], ['4', '3'], ['5', '6'], ['8', '7']]) {
    for (let n = 1; n <= 8; n += 1) {
      const a = rows.find((r) => r[3] === `${right}${n}`);
      const b = rows.find((r) => r[3] === `${left}${n}`);
      if (a) assert.deepEqual([a[2], a[6], a[7]], [b[2], b[6], b[7]], `${right}${n} against ${left}${n}`);
    }
  }
  const molar = rows.filter((r) => /^[1-4]6$/.test(r[3])).map((r) => r[6]);
  assert.deepEqual(molar, ['6–7 years', '6–7 years', '6–7 years', '6–7 years']);
});

// ---- Radiography exposure calculator ----

const XR = 'xray-exposure-calculator';

test('x-ray: mAs, heat units and energy with each generator factor', () => {
  assert.equal(value(XR, {}, 'mAs'), 20);
  assert.equal(value(XR, {}, 'Heat units'), 1400);
  near(value(XR, {}, 'Tube energy'), 989.8, 1e-9);
  assert.equal(value(XR, { gen: '1.35' }, 'Heat units'), 1890);
  assert.equal(value(XR, { gen: '1.41' }, 'Heat units'), 1974);
  assert.equal(value(XR, { ma: '500', time: '0.05', kvp1: '90' }, 'Heat units'), 2250);
  assert.equal(value(XR, { ma: '300', time: '0.2' }, 'mAs'), 60);
});

test('x-ray: a 15% rise in kVp doubles the exposure and halves the mAs', () => {
  assert.equal(exposureFactor(100, 115), 2);
  near(exposureFactor(70, 80.5), 2, 1e-12);
  assert.equal(exposureFactor(80, 80), 1);
  near(exposureFactor(70, 80), 1.9391, 1e-4);
  near(exposureFactor(100, 85), 0.4466, 1e-4);
  const k = { mode: 'kvp', kvp1: '100', kvp2: '115', mas1: '20' };
  assert.equal(value(XR, k, 'mAs for the same'), 10);
  assert.equal(value(XR, k, 'Exposure factor'), 2);
  assert.equal(value(XR, k, 'Change in kVp'), 15);
  near(value(XR, { mode: 'kvp' }, 'mAs for the same'), 5.157, 1e-9);
  near(value(XR, { mode: 'kvp' }, 'Change in kVp'), 14.29, 1e-9);
  near(value(XR, { mode: 'kvp', kvp1: '100', kvp2: '85', mas1: '10' }, 'mAs for the same'), 22.39, 1e-9);
});

test('x-ray: the inverse square law scales mAs with the square of the distance', () => {
  near(distanceMas(10, 100, 180), 32.4, 1e-9);
  assert.equal(value(XR, { mode: 'distance' }, 'mAs at the new'), 32.4);
  near(value(XR, { mode: 'distance' }, 'Relative intensity'), 30.86, 1e-9);
  assert.equal(value(XR, { mode: 'distance', d1: '100', d2: '50' }, 'mAs at the new'), 2.5);
  assert.equal(value(XR, { mode: 'distance', d1: '100', d2: '50' }, 'Relative intensity'), 400);
  assert.equal(value(XR, { mode: 'distance', d1: '100', d2: '100' }, 'mAs at the new'), 10);
});

test('x-ray: magnification factor, image size and geometric unsharpness', () => {
  const m = magnification(100, 15, 1);
  near(m.sod, 85);
  near(m.mf, 100 / 85, 1e-12);
  near(m.ug, 15 / 85, 1e-12);
  near(magnification(180, 20, 0.6).mf, 1.125, 1e-12);
  near(magnification(180, 20, 0.6).ug, 0.075, 1e-12);
  near(magnification(100, 10, 1).ug, 0.1111, 1e-4);
  for (const [sid, oid, focal] of [[100, 15, 1], [150, 30, 0.6], [180, 5, 1.2]]) {
    const r = magnification(sid, oid, focal);
    near(r.ug, focal * (r.mf - 1), 1e-12);
  }
  const rows = { mode: 'magnification' };
  near(value(XR, rows, 'Magnification factor'), 1.1765, 1e-9);
  near(value(XR, rows, 'Image size'), 11.765, 1e-9);
  near(value(XR, rows, 'Geometric unsharpness'), 0.176, 1e-9);
  assert.equal(value(XR, rows, 'Source-object'), 85);
  assert.equal(value(XR, { ...rows, oid: '0' }, 'Magnification factor'), 1);
  assert.equal(value(XR, { ...rows, oid: '0' }, 'Geometric unsharpness'), 0);
});

test('x-ray: the object must sit between the source and the receptor', () => {
  fails(XR, { mode: 'magnification', sid: '100', oid: '100' }, /less than the source-image distance/);
  fails(XR, { mode: 'magnification', sid: '100', oid: '120' }, /less than the source-image distance/);
});

test('x-ray: grid conversion factors follow the grid ratio', () => {
  for (const [ratio, gcf] of [['none', 1], ['5:1', 2], ['6:1', 3], ['8:1', 4], ['12:1', 5], ['16:1', 6]]) assert.equal(gridFactor(ratio), gcf);
  assert.equal(value(XR, { mode: 'grid' }, 'mAs with the grid'), 40);
  assert.equal(value(XR, { mode: 'grid' }, 'Grid conversion factor'), 4);
  assert.equal(value(XR, { mode: 'grid', ratio: 'none' }, 'mAs with the grid'), 10);
  assert.equal(value(XR, { mode: 'grid', ratio: '16:1', mas1: '5' }, 'mAs with the grid'), 30);
  assert.equal(value(XR, { mode: 'grid', ratio: '8:1', mas1: '40' }, 'mAs without the grid'), 10);
});

// ---- Physiotherapy outcome measures ----

const PH = 'physio-outcome-measures';

test('physio: Enright and Sherrill predicted 6-minute walk distance and lower limit of normal', () => {
  const man = walkReference({ sex: 'male', age: 60, ht: 165, wt: 70 });
  near(man.predicted, 515.65, 1e-9);
  near(man.lln, 362.65, 1e-9);
  const woman = walkReference({ sex: 'female', age: 60, ht: 165, wt: 70 });
  near(woman.predicted, 508.05, 1e-9);
  near(woman.lln, 369.05, 1e-9);
  near(walkReference({ sex: 'male', age: 60, ht: 175, wt: 80 }).predicted, 573.75, 1e-9);
  near(walkReference({ sex: 'female', age: 60, ht: 162, wt: 68 }).predicted, 506.3, 1e-9);
  assert.ok(walkReference({ sex: 'male', age: 70, ht: 165, wt: 70 }).predicted < man.predicted, 'older men walk less');
  assert.ok(walkReference({ sex: 'male', age: 60, ht: 165, wt: 90 }).predicted < man.predicted, 'heavier men walk less');
});

test('physio: 6-minute walk rows give % predicted and the lower-limit verdict', () => {
  const rows = (v) => ({ mode: '6mwt', ...v });
  assert.equal(value(PH, rows({}), 'Predicted 6-minute'), 516);
  assert.equal(value(PH, rows({}), 'Lower limit'), 363);
  near(value(PH, rows({}), 'Distance walked as %'), 81.5, 1e-9);
  assert.equal(value(PH, rows({}), 'Against the lower'), 'Within the normal range');
  assert.equal(value(PH, rows({ dist: '360' }), 'Against the lower'), 'Below the lower limit of normal');
  near(value(PH, rows({ sex: 'female', dist: '508.05' }), 'Distance walked as %'), 100, 1e-9);
  assert.equal(value(PH, rows({ sex: 'female' }), 'Lower limit'), 369);
  assert.match(row(PH, rows({ age: '30' }), 'Predicted 6-minute').hint, /extrapolation/);
  assert.doesNotMatch(row(PH, rows({}), 'Predicted 6-minute').hint, /extrapolation/);
  fails(PH, rows({ age: '90', ht: '120', wt: '200' }), /no usable normal range/);
});

test('physio: gait speed and the Perry walking classes', () => {
  near(gaitSpeed(9.5), 1.0526, 1e-4);
  assert.equal(gaitClass(0.39), 'Household ambulator');
  assert.equal(gaitClass(0.4), 'Limited community ambulator');
  assert.equal(gaitClass(0.8), 'Limited community ambulator');
  assert.equal(gaitClass(0.81), 'Community ambulator');
  const g = (secs) => ({ mode: 'gait', secs });
  assert.equal(value(PH, g('9.5'), 'Gait speed'), 1.05);
  assert.equal(value(PH, g('9.5'), 'Walking class'), 'Community ambulator');
  assert.equal(value(PH, g('25'), 'Gait speed'), 0.4);
  assert.equal(value(PH, g('25'), 'Walking class'), 'Limited community ambulator');
  assert.equal(value(PH, g('12.5'), 'Walking class'), 'Limited community ambulator');
  assert.equal(value(PH, g('26'), 'Walking class'), 'Household ambulator');
  near(value(PH, g('10'), 'Speed'), 3.6, 1e-9);
});

test('physio: Timed Up and Go bands change at 10, 20 and 30 s, with a 13.5 s fall screen', () => {
  assert.equal(tugBand(9.9), 'Freely mobile (normal)');
  assert.equal(tugBand(10), 'Mostly independent');
  assert.equal(tugBand(19.9), 'Mostly independent');
  assert.equal(tugBand(20), 'Variable mobility');
  assert.equal(tugBand(29.9), 'Variable mobility');
  assert.equal(tugBand(30), 'Impaired mobility (often dependent)');
  const t = (secs) => ({ mode: 'tug', secs });
  assert.equal(value(PH, t('9.5'), 'Mobility band'), 'Freely mobile (normal)');
  assert.equal(value(PH, t('9.5'), 'Fall-risk'), 'Below the cut-off');
  assert.equal(value(PH, t('13.4'), 'Fall-risk'), 'Below the cut-off');
  assert.match(value(PH, t('13.5'), 'Fall-risk'), /^At or above the cut-off/);
  assert.equal(value(PH, t('35'), 'Mobility band'), 'Impaired mobility (often dependent)');
  assert.equal(value(PH, t('12.25'), 'Timed Up and Go'), 12.25);
});

test('physio: Oswestry % is total ÷ (5 × sections) and the bands end at 20, 40, 60 and 80%', () => {
  near(disabilityPercent(18, 10), 36, 1e-12);
  near(disabilityPercent(18, 9), 40, 1e-12);
  const band = (total, answered = 10) => odiBand(disabilityPercent(total, answered))[1];
  assert.equal(band(0), 'Minimal disability');
  assert.equal(band(10), 'Minimal disability');
  assert.equal(band(11), 'Moderate disability');
  assert.equal(band(20), 'Moderate disability');
  assert.equal(band(21), 'Severe disability');
  assert.equal(band(30), 'Severe disability');
  assert.equal(band(31), 'Crippled');
  assert.equal(band(40), 'Crippled');
  assert.equal(band(41), 'Bed-bound or exaggerating symptoms');
  assert.equal(band(50), 'Bed-bound or exaggerating symptoms');
  assert.equal(band(18, 9), 'Moderate disability');
  assert.equal(band(19, 9), 'Severe disability');
  const o = { mode: 'odi' };
  assert.equal(value(PH, o, 'Oswestry'), 36);
  assert.equal(value(PH, o, 'Category'), 'Moderate disability');
  assert.match(row(PH, o, 'Category').hint, /^21–40%/);
  assert.equal(value(PH, { ...o, total: '18', answered: '9' }, 'Oswestry'), 40);
  assert.equal(value(PH, { ...o, total: '1', answered: '3' }, 'Oswestry'), 6.7);
});

test('physio: Neck Disability Index bands are 0-4, 5-14, 15-24, 25-34 and 35-50 points', () => {
  const band = (total, answered = 10) => ndiBand(disabilityPercent(total, answered))[1];
  for (const [total, name] of [[0, 'No disability'], [4, 'No disability'], [5, 'Mild disability'], [14, 'Mild disability'], [15, 'Moderate disability'], [24, 'Moderate disability'],
    [25, 'Severe disability'], [34, 'Severe disability'], [35, 'Complete disability'], [50, 'Complete disability']]) assert.equal(band(total), name, `${total} points`);
  assert.equal(band(4, 9), 'No disability');
  assert.equal(band(5, 9), 'Mild disability');
  assert.equal(band(22, 9), 'Moderate disability');
  assert.equal(band(23, 9), 'Severe disability');
  const n = { mode: 'ndi' };
  assert.equal(value(PH, n, 'Neck Disability Index'), 36);
  assert.equal(value(PH, n, 'Score out of 50'), 18);
  assert.equal(value(PH, n, 'Category'), 'Moderate disability');
  assert.equal(value(PH, { ...n, total: '50' }, 'Neck Disability Index'), 100);
});

test('physio: a total above 5 points per answered section is rejected', () => {
  fails(PH, { mode: 'odi', total: '30', answered: '5' }, /cannot be more than 25/);
  fails(PH, { mode: 'ndi', total: '6', answered: '1' }, /cannot be more than 5 \(5 points for each of the 1 section answered\)/);
  assert.equal(run(tool(PH), { mode: 'odi', total: '25', answered: '5' }).ok, true);
});

// ---- Obstetric dating and fetal weight ----

const OB = 'obstetric-biometry-calculator';
const days = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;

test('obstetrics: CRL 50 mm is 81.7 days (11 weeks 4 days) by Robinson and about 82 days by Hadlock', () => {
  near(robinsonDays(50), 81.71, 0.01);
  near(hadlockCrlDays(50), 82.13, 0.01);
  assert.equal(weeksDays(robinsonDays(50)), '11 weeks 4 days');
  assert.equal(weeksDays(hadlockCrlDays(50)), '11 weeks 5 days');
  assert.equal(weeksDays(robinsonDays(10)), '7 weeks 0 days');
  assert.equal(weeksDays(robinsonDays(20)), '8 weeks 4 days');
  assert.equal(weeksDays(hadlockCrlDays(20)), '8 weeks 4 days');
  near(robinsonDays(84), 98.88, 0.01);
  near(hadlockCrlDays(84), 100.3, 0.05);
});

test('obstetrics: the two CRL formulas agree within 1.5 days from 6 to 84 mm and rise with CRL', () => {
  let previous = 0;
  for (let crl = 6; crl <= 84; crl += 1) {
    assert.ok(Math.abs(robinsonDays(crl) - hadlockCrlDays(crl)) < 1.5, `${crl} mm`);
    assert.ok(robinsonDays(crl) > previous && hadlockCrlDays(crl) > 0, `${crl} mm`);
    previous = robinsonDays(crl);
  }
});

test('obstetrics: CRL rows give both estimates and a due date from the scan date', () => {
  const v = { scandate: '2025-01-01' };
  assert.equal(value(OB, v, 'Gestational age (Robinson)'), '11 weeks 4 days');
  assert.equal(value(OB, v, 'Gestational age (Hadlock)'), '11 weeks 5 days');
  assert.equal(value(OB, v, 'EDD (Robinson)'), 'Saturday, 19 July 2025');
  assert.equal(value(OB, v, 'EDD (Hadlock)'), 'Friday, 18 July 2025');
  assert.equal(run(tool(OB), { crl: '5' }).ok, false);
  assert.equal(run(tool(OB), { crl: '85' }).ok, false);
  assert.equal(run(tool(OB), { crl: '6' }).ok, true);
  assert.equal(run(tool(OB), { crl: '84' }).ok, true);
});

test('obstetrics: Hadlock fetal weight from biometry, with kg, lb and an error range', () => {
  near(hadlock4({ bpd: 9, hc: 32, ac: 31, fl: 7 }), 2687.6, 0.1);
  near(hadlock3({ hc: 32, ac: 31, fl: 7 }), 2659.4, 0.1);
  const small = hadlock4({ bpd: 4.6, hc: 17.5, ac: 15, fl: 3.3 });
  assert.ok(small > 300 && small < 400, `20 weeks: ${small}`);
  const mid = hadlock4({ bpd: 7.3, hc: 26.2, ac: 24.2, fl: 5.4 });
  assert.ok(mid > 1100 && mid < 1300, `28 weeks: ${mid}`);
  const base = { bpd: 9, hc: 32, ac: 31, fl: 7 };
  for (const key of ['bpd', 'hc', 'ac', 'fl']) assert.ok(hadlock4({ ...base, [key]: base[key] + 0.5 }) > hadlock4(base), `${key} raises the weight`);
  const v = { mode: 'efw' };
  assert.equal(value(OB, v, 'Estimated fetal weight'), 2688);
  assert.equal(value(OB, v, 'Hadlock, 3'), 2659);
  assert.equal(value(OB, v, 'In kilograms'), 2.69);
  assert.equal(value(OB, v, 'In pounds'), 5.93);
  assert.equal(row(OB, v, 'In pounds').hint, '5 lb 15 oz');
  assert.match(row(OB, v, 'Estimated fetal weight').hint, /2,284 to 3,091 g$/);
  assert.match(row(OB, { ...v, bpd: '2', hc: '8', ac: '7', fl: '1' }, 'Estimated fetal weight').hint, /Outside the roughly 400–5,000 g range/);
});

test('obstetrics: McDonald\'s rule gives weeks as fundal height × 8 ÷ 7 and the ± 2 cm check works from 20 to 36 weeks', () => {
  const v = { mode: 'fh' };
  assert.equal(value(OB, v, "Gestation by McDonald"), '32 weeks 0 days');
  assert.equal(value(OB, { ...v, fh: '32' }, "Gestation by McDonald"), '36 weeks 4 days');
  assert.equal(value(OB, v, 'In lunar months'), 8);
  assert.equal(fundalFit(28, 28), 'within');
  assert.equal(fundalFit(26, 28), 'within');
  assert.equal(fundalFit(30, 28), 'within');
  assert.equal(fundalFit(30.5, 28), 'above');
  assert.equal(fundalFit(25.5, 28), 'below');
  assert.equal(fundalFit(20, 20), 'within');
  assert.equal(fundalFit(36, 36), 'within');
  assert.equal(fundalFit(30, 19.9), null);
  assert.equal(fundalFit(30, 36.1), null);
  assert.match(value(OB, { ...v, gaw: '28', gad: '0' }, 'Fundal height against'), /^Within ± 2 cm/);
  assert.match(value(OB, { ...v, gaw: '24', gad: '3' }, 'Fundal height against'), /^More than 2 cm above/);
  assert.match(value(OB, { ...v, gaw: '34', gad: '0' }, 'Fundal height against'), /^More than 2 cm below/);
  assert.equal(value(OB, v, 'Fundal height against'), 'Not applicable');
});

test('obstetrics: AFI classes change at 5 and 25 cm', () => {
  assert.equal(afiClass(4.9), 'Oligohydramnios');
  assert.equal(afiClass(5), 'Normal');
  assert.equal(afiClass(25), 'Normal');
  assert.equal(afiClass(25.1), 'Polyhydramnios');
  assert.equal(value(OB, { mode: 'afi' }, 'Amniotic fluid'), 'Normal');
  assert.equal(value(OB, { mode: 'afi', afi: '3.5' }, 'Amniotic fluid'), 'Oligohydramnios');
  assert.equal(value(OB, { mode: 'afi', afi: '28' }, 'Amniotic fluid'), 'Polyhydramnios');
  assert.equal(value(OB, { mode: 'afi', afi: '0' }, 'Amniotic fluid'), 'Oligohydramnios');
});

test('obstetrics: the due date from a scan is the scan date plus 280 minus the gestation, 280 days after day 0', () => {
  const v = { mode: 'edd', scandate: '2025-01-01', gaw: '11', gad: '4' };
  assert.equal(value(OB, v, 'Estimated date'), 'Saturday, 19 July 2025');
  assert.equal(value(OB, v, 'Gestation at'), '11 weeks 4 days');
  assert.equal(value(OB, v, 'Left to 40'), '28 weeks 3 days');
  assert.equal(value(OB, v, 'Equivalent first day'), 'Saturday, 12 October 2024');
  assert.equal(value(OB, { ...v, scandate: '2024-02-20', gaw: '20', gad: '0' }, 'Estimated date'), 'Tuesday, 9 July 2024');
  assert.equal(value(OB, { ...v, gaw: '40', gad: '0' }, 'Estimated date'), 'Wednesday, 1 January 2025');
  assert.equal(value(OB, { ...v, gaw: '40', gad: '0' }, 'Left to 40'), '0 weeks 0 days');
  assert.equal(dueDate('2025-01-01', 81).toISOString().slice(0, 10), '2025-07-19');
  for (const [scan, weeks, extra] of [['2024-02-27', 6, 0], ['2023-12-31', 33, 5], ['2100-12-31', 12, 1], ['1900-01-01', 41, 6]]) {
    const gestation = weeks * 7 + extra;
    const due = dueDate(scan, gestation).toISOString().slice(0, 10);
    assert.equal(days(due) - (days(scan) - gestation), 280, `${scan} at ${gestation} days`);
  }
  assert.equal(value(OB, { ...v, gaw: '42', gad: '0' }, 'Past 40 weeks'), '2 weeks 0 days');
  fails(OB, { ...v, gaw: '42', gad: '1' }, /cannot be more than 42 weeks 0 days/);
  fails(OB, { ...v, scandate: '2025-02-30' }, /valid date/);
  assert.equal(run(tool(OB), { mode: 'efw', scandate: '' }).ok, true);
  fails(OB, { mode: 'edd', scandate: '' }, /Scan date/);
  fails(OB, { mode: 'crl', scandate: '' }, /Scan date/);
});

// ---- Vital and health indicators ----

const VH = 'vital-health-indicators';

test('indicators: child and maternal rates from the counts (defaults)', () => {
  const v = { mode: 'mortality' };
  near(value(VH, v, 'Infant mortality'), 30, 1e-9);
  near(value(VH, v, 'Neonatal mortality'), 20.8, 1e-9);
  near(value(VH, v, 'Post-neonatal'), 9.2, 1e-9);
  near(value(VH, v, 'Under-5'), 36, 1e-9);
  near(value(VH, v, 'Maternal mortality ratio'), 80, 1e-9);
  near(value(VH, v, 'Stillbirth rate'), 15.748031, 1e-6);
  near(value(VH, v, 'Perinatal'), 30.708661, 1e-6);
  assert.equal(row(VH, v, 'Maternal mortality ratio').unit, 'per 100,000 live births');
  assert.equal(row(VH, v, 'Stillbirth rate').unit, 'per 1,000 total births');
  assert.equal(row(VH, v, 'Infant mortality').hint, 'Deaths under 1 year ÷ live births × 1,000: 750 ÷ 25,000 × 1,000');
});

test('indicators: textbook mortality examples and identities', () => {
  const v = { mode: 'mortality', lb: '10000', infdeaths: '400', neodeaths: '250', u5deaths: '520', stillb: '200', earlyneo: '150', matdeaths: '12' };
  near(value(VH, v, 'Infant mortality'), 40, 1e-9);
  near(value(VH, v, 'Neonatal mortality') + value(VH, v, 'Post-neonatal'), value(VH, v, 'Infant mortality'), 1e-9);
  near(value(VH, v, 'Under-5'), 52, 1e-9);
  near(value(VH, v, 'Maternal mortality ratio'), 120, 1e-9);
  near(value(VH, v, 'Stillbirth rate'), (200 / 10200) * 1000, 1e-5);
  near(value(VH, v, 'Perinatal'), (350 / 10200) * 1000, 1e-5);
  near(value(VH, { ...v, matdeaths: '0', stillb: '0', earlyneo: '0' }, 'Perinatal'), 0, 1e-12);
});

test('indicators: the mortality counts must be consistent', () => {
  const m = { mode: 'mortality' };
  fails(VH, { ...m, neodeaths: '800' }, /Neonatal deaths cannot be more than infant deaths/);
  fails(VH, { ...m, u5deaths: '700' }, /Infant deaths cannot be more than under-5 deaths/);
  fails(VH, { ...m, earlyneo: '600' }, /Early neonatal deaths .* cannot be more than neonatal deaths/);
  fails(VH, { ...m, lb: '800' }, /Under-5 deaths cannot be more than live births/);
  fails(VH, { ...m, matdeaths: '30000' }, /Maternal deaths cannot be more than live births/);
  assert.equal(run(tool(VH), { ...m, lb: '900', stillb: '0' }).ok, true);
});

test('indicators: ASFR lines may carry a label, a colon or only the rate', () => {
  const plain = [13, 138, 166, 85, 27, 7, 2];
  assert.deepEqual(parseAsfr('13\n138\n166\n85\n27\n7\n2'), plain);
  assert.deepEqual(parseAsfr('15-19: 13\r\n20–24 = 138\n\n25-29, 166\n30-34 85\n35-39; 27\n40-44, 7\n45-49,2\n'), plain);
  assert.deepEqual(parseAsfr('0\n0\n0\n0\n0\n0\n1000'), [0, 0, 0, 0, 0, 0, 1000]);
  assert.throws(() => parseAsfr('1, 2, 3'), /Enter 7 lines.*found 1/);
  assert.throws(() => parseAsfr(''), /found 0/);
  assert.throws(() => parseAsfr('1\n2\n3\n4\n5\n6\n7\n8'), /found 8/);
  assert.throws(() => parseAsfr('15-19\n2\n3\n4\n5\n6\n7'), /Line 1 \(15–19\) must end with the births per 1,000 women/);
  assert.throws(() => parseAsfr('1\n2\n3\n4\n5\n6\n1001'), /Line 7 \(45–49\)/);
  assert.throws(() => parseAsfr('1\n2\n3\n4\n5\n6\n-3'), /Line 7/);
  assert.ok(totalFertility([100, 100, 100, 100, 100, 100, 100]) === 3.5);
});

test('indicators: GFR, TFR and GRR (defaults and a textbook TFR)', () => {
  const f = { mode: 'fertility' };
  near(value(VH, f, 'General fertility'), 62.5, 1e-9);
  near(value(VH, f, 'Total fertility'), 2.19, 1e-9);
  near(value(VH, f, 'Gross reproduction'), 2.19 * 0.488, 1e-4);
  const textbook = '15-19, 100\n20-24, 100\n25-29, 100\n30-34, 100\n35-39, 100\n40-44, 100\n45-49, 100';
  near(value(VH, { ...f, asfr: textbook }, 'Total fertility'), 3.5, 1e-12);
  near(value(VH, { ...f, asfr: textbook, fem: '50' }, 'Gross reproduction'), 1.75, 1e-12);
  const out = calc(VH, f);
  assert.equal(out.table.rows.length, 8);
  assert.deepEqual(out.table.rows.at(-1), ['15–49', 438, 2.19]);
  near(out.table.rows[1][2], 0.69, 1e-12);
  fails(VH, { ...f, asfr: '1, 2, 3' }, /Enter 7 lines/);
  fails(VH, { ...f, lb: '500000' }, /Live births cannot be more than the number of women/);
  fails(VH, { ...f, asfr: '' }, /Enter 7 lines/);
});

test('indicators: hospital statistics (defaults, a textbook hospital and the identities)', () => {
  const h = { mode: 'hospital' };
  near(value(VH, h, 'Bed occupancy'), 80, 1e-9);
  near(value(VH, h, 'Average length'), 4.363636, 1e-6);
  near(value(VH, h, 'Bed turnover'), 5.5, 1e-9);
  near(value(VH, h, 'Turnover interval'), 1.090909, 1e-6);
  near(value(VH, h, 'Gross death'), 3.64, 1e-9);
  near(value(VH, h, 'Net death'), 2.57, 1e-9);
  assert.equal(row(VH, h, 'Bed occupancy').fmt, 'pct');
  const book = { ...h, beds: '300', days: '365', ipdays: '90000', disch: '6000', hdeaths: '300', deaths48: '60' };
  near(value(VH, book, 'Bed occupancy'), 82.19, 1e-9);
  near(value(VH, book, 'Average length'), 15, 1e-9);
  near(value(VH, book, 'Bed turnover'), 20, 1e-9);
  near(value(VH, book, 'Turnover interval'), 3.25, 1e-9);
  near(value(VH, book, 'Gross death'), 5, 1e-9);
  near(value(VH, book, 'Net death'), 4.04, 1e-9);
  for (const v of [h, book]) {
    const n = (label) => value(VH, v, label);
    const { days } = run(tool(VH), v).values;
    near(n('Average length') * n('Bed turnover'), (n('Bed occupancy') / 100) * days, 0.05);
    near(n('Turnover interval'), (n('Average length') * (100 - n('Bed occupancy'))) / n('Bed occupancy'), 0.05);
  }
});

test('indicators: hospital counts must be consistent, and the net death rate can be undefined', () => {
  const h = { mode: 'hospital' };
  fails(VH, { ...h, ipdays: '6001' }, /cannot be more than the bed-days available \(200 beds × 30 days = 6,000\)/);
  assert.equal(run(tool(VH), { ...h, ipdays: '6000' }).ok, true);
  fails(VH, { ...h, hdeaths: '1200' }, /Deaths cannot be more than discharges/);
  fails(VH, { ...h, deaths48: '41' }, /within 48 hours cannot be more than all deaths/);
  const allEarly = { ...h, disch: '10', hdeaths: '10', deaths48: '10' };
  assert.equal(value(VH, allEarly, 'Net death'), 'Not defined');
  near(value(VH, allEarly, 'Gross death'), 100, 1e-9);
  near(value(VH, { ...h, ipdays: '0' }, 'Bed occupancy'), 0, 1e-12);
});

test('every mode of every multi-mode tool survives edge-case values', () => {
  const edge = ['0', '1', '-1', '0.5', '2', '7', '100', '1e6', '1e9', '1e-9', '1e10'];
  for (const id of ['vital-health-indicators', 'obstetric-biometry-calculator', 'physio-outcome-measures', 'xray-exposure-calculator', 'visual-acuity-converter']) {
    const t = tool(id);
    const modeInput = t.inputs.find((i) => i.id === 'mode' || i.id === 'scale');
    const base = Object.fromEntries(t.inputs.map((i) => [i.id, i.value === 'today' ? '2025-01-01' : String(i.value)]));
    for (const option of modeInput.options) {
      const choice = { ...base, [modeInput.id]: String(Array.isArray(option) ? option[0] : option) };
      for (const input of t.inputs.filter((i) => ['number', 'int'].includes(i.type))) {
        for (const x of [...edge, String(input.min ?? 0), String(input.max ?? 1), String((input.max ?? 1) + 1), String((input.min ?? 0) - 1)]) {
          const r = run(t, { ...choice, [input.id]: x });
          if (!r.ok) assert.equal(typeof r.error, 'string');
          else for (const o of r.out.rows) {
            const where = `${id} ${modeInput.id}=${choice[modeInput.id]} ${input.id}=${x}: ${o.label}`;
            assert.ok(typeof o.value === 'string' ? !/NaN|undefined|null|Infinity/.test(o.value) : Number.isFinite(o.value), where);
            assert.ok(!/NaN|undefined|null|Infinity/.test(o.hint ?? ''), `${where} (hint)`);
          }
        }
      }
    }
  }
});
