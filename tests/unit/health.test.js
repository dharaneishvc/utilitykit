import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { fastingStatus, eyeBreakPhase, breathPhase, BREATH_PATTERNS, clock } from '../../site/src/lib/health-timers.js';

const tools = await loadTools({ cats: ['health'], strict: true });
const T = (id) => tools.find((t) => t.id === id);
const go = (id, raw = {}) => {
  const r = run(T(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (out, label) => {
  const row = out.rows.find((r) => r.label === label);
  assert.ok(row, `row "${label}" missing`);
  return row.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const bad = (id, raw) => assert.equal(run(T(id), raw).ok, false);

test('BMI shows WHO and Asian categories', () => {
  const o = go('bmi', { w: '70', h: '170' });
  near(val(o, 'BMI'), 24.2);
  assert.equal(val(o, 'WHO category'), 'Normal');
  assert.match(val(o, 'Asian category (WHO 2004)'), /Overweight/);
});

test('BMR formulas and body composition', () => {
  near(val(go('bmr', { f: 'mifflin', sex: 'm', age: '30', w: '70', h: '170' }), 'BMR'), 1618);
  near(val(go('body-fat-navy', { sex: 'm', h: '178', neck: '38', waist: '86' }), 'Body fat'), 17.2);
  near(val(go('body-surface-area', { w: '70', h: '170' }), 'BSA (Mosteller)'), 1.818);
  bad('body-fat-navy', { sex: 'm', h: '178', neck: '90', waist: '86' });
});

test('heart-rate zones support established age-based max-heart-rate equations and overrides', () => {
  assert.equal(val(go('heart-rate-zones', { age: '30', formula: 'fox' }), 'Max heart rate'), 190);
  assert.equal(val(go('heart-rate-zones', { age: '30', formula: 'tanaka' }), 'Max heart rate'), 187);
  assert.equal(val(go('heart-rate-zones', { age: '30', formula: 'gellish' }), 'Max heart rate'), 186);
  near(val(go('heart-rate-zones', { age: '30', formula: 'nes' }), 'Max heart rate'), 191.8);
  near(val(go('heart-rate-zones', { age: '30', formula: 'gulati' }), 'Max heart rate'), 179.6);
  assert.equal(val(go('heart-rate-zones', { age: '30', formula: 'tanaka', max: '200' }), 'Max heart rate'), 200);
});

test('child BMI percentile uses WHO 2007 LMS (median boy aged 10 → 50th)', () => {
  // WHO 2007 boys, 120 months: M = 16.4433. Weight chosen so BMI = M at 140 cm.
  const o = go('child-bmi-percentile', { sex: 'm', age: '10', h: '140', w: String(16.4433 * 1.96) });
  near(val(o, 'Percentile'), 50, 0.01);
  near(val(o, 'BMI-for-age z-score'), 0, 0.01);
});

test('strength scores', () => {
  near(val(go('one-rep-max', { w: '80', r: '5' }), '1RM (Epley)'), 93.3);
  const o = go('wilks-dots-score', { sex: 'm', bw: '100', total: '700' });
  near(val(o, 'DOTS coefficient'), 0.6155, 1e-3);
  near(val(o, 'DOTS score'), 430.9, 1e-3);
  near(val(o, 'Wilks coefficient'), 0.6086, 1e-3);
});

test('pregnancy dates (Naegele, IVF)', () => {
  assert.match(val(go('pregnancy-due-date', { lmp: '2026-01-01', cycle: '28' }), 'Estimated due date'), /8 October 2026/);
  assert.match(val(go('ivf-due-date', { d: '2026-01-10', type: '5' }), 'Estimated due date'), /28 September 2026/);
});

test('alcohol and tobacco reference values', () => {
  const b = go('bac-estimate', { sex: 'm', w: '80', n: '3', ml: '330', abv: '5', hrs: '1' });
  near(val(b, 'Estimated BAC'), 56.8, 2e-3);
  near(val(go('pack-years', { cpd: '20', yrs: '10' }), 'Pack-years'), 10);
});

test('the BAC driving limit and the pack-year screening threshold are editable inputs', () => {
  const drinks = { sex: 'm', w: '80', n: '3', ml: '330', abv: '5', hrs: '1' };
  assert.equal(val(go('bac-estimate', drinks), 'Against the driving limit'), 'Over the 30 mg/100 mL limit');
  assert.equal(val(go('bac-estimate', { ...drinks, limit: '60' }), 'Against the driving limit'), 'Below the 60 mg/100 mL limit (still unsafe to drive)');
  assert.match(val(go('bac-estimate', { ...drinks, n: '0', limit: '0' }), 'Against the driving limit'), /^Below the 0 mg/);
  bad('bac-estimate', { ...drinks, limit: '-1' });
  assert.equal(val(go('pack-years', { cpd: '20', yrs: '10' }), 'Against the screening threshold'), 'Below 20 pack-years');
  assert.equal(val(go('pack-years', { cpd: '20', yrs: '10', threshold: '10' }), 'Against the screening threshold'), 'Meets 10 pack-years');
  bad('pack-years', { cpd: '20', yrs: '10', threshold: '0' });
});

test('health keeps only its own topics; the clinical tools live in the clinical subject', () => {
  const topics = new Set(CATEGORY_BY_ID.health.topics);
  const own = ['Body composition', 'Nutrition', 'Exercise and training', 'Sleep and wellbeing', 'Alcohol and tobacco', 'Reproductive and child health'];
  for (const t of tools) assert.ok(own.includes(t.group) && topics.has(t.group), `${t.id}: ${t.group}`);
  for (const id of ['blood-sugar-converter', 'hba1c-eag', 'cholesterol-converter', 'egfr-ckd-epi', 'creatinine-clearance', 'anion-gap', 'corrected-calcium', 'blood-pressure-category',
    'qtc-calculator', 'mean-arterial-pressure', 'glasgow-coma-scale', 'apgar-score', 'dose-by-weight', 'iv-drip-rate', 'iu-to-mg']) assert.equal(T(id), undefined, `${id} should have moved`);
});

test('sleep and caffeine', () => {
  assert.equal(val(go('sleep-calculator', { mode: 'wake', t: '06:30', fall: '15' }), 'Go to bed at'), '21:15 or 22:45');
  const customCycle = go('sleep-calculator', { mode: 'wake', t: '06:30', fall: '15', cycle: '100' });
  assert.equal(val(customCycle, 'Go to bed at'), '20:15 or 21:55');
  assert.deepEqual(customCycle.table.rows[0], [6, '10.0 h', '20:15']);
  bad('sleep-calculator', { mode: 'wake', t: '06:30', fall: '15', cycle: '69' });
  bad('sleep-calculator', { mode: 'wake', t: '06:30', fall: '15', cycle: '121' });
  near(val(go('caffeine-half-life', { mg: '100', at: '18:00', bed: '23:00', hl: '5' }), 'Caffeine at bedtime'), 50);
  near(val(go('caffeine-half-life', { mg: '100', at: '22:00', bed: '01:00', hl: '5' }), 'Hours until bedtime'), 3);
});

test('timer helpers', () => {
  const s = fastingStatus(0, 16, 8 * 3600e3);
  near(s.pct, 50);
  assert.equal(s.done, false);
  assert.equal(eyeBreakPhase(1210).phase, 'break');
  assert.equal(eyeBreakPhase(1225).phase, 'work');
  assert.equal(eyeBreakPhase(1225).round, 2);
  assert.equal(breathPhase(BREATH_PATTERNS.box, 5).label, BREATH_PATTERNS.box[1][0]);
  assert.equal(breathPhase(BREATH_PATTERNS['478'], 19 + 1).round, 2);
  assert.equal(clock(3723000), '1:02:03');
});
