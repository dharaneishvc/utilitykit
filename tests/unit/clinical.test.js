import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/clinical.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { convert } from '../../site/src/core/units.js';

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

const MOVED = {
  'Lab values and reports': ['blood-sugar-converter', 'hba1c-eag', 'cholesterol-converter', 'egfr-ckd-epi', 'creatinine-clearance', 'anion-gap', 'corrected-calcium'],
  'Cardiovascular and vital signs': ['blood-pressure-category', 'qtc-calculator', 'mean-arterial-pressure'],
  'Clinical scores': ['glasgow-coma-scale', 'apgar-score'],
  'Dosing and infusion': ['dose-by-weight', 'iv-drip-rate', 'iu-to-mg'],
};

test('the tools moved out of health use clinical topics', () => {
  for (const [group, ids] of Object.entries(MOVED)) {
    assert.ok(CATEGORY_BY_ID.clinical.topics.includes(group), `${group} is not a clinical topic`);
    for (const id of ids) assert.equal(T(id)?.group, group, id);
  }
  assert.equal(tools.length, Object.values(MOVED).flat().length);
});

test('lab values: HbA1c, glucose, cholesterol, eGFR, creatinine clearance, anion gap, calcium', () => {
  const a = go('hba1c-eag', { dir: 'a1c', v: '7' });
  near(val(a, 'Average glucose'), 154);
  near(val(a, 'IFCC HbA1c'), 53);
  near(convert(T('blood-sugar-converter'), 180.156, 'mgdl', 'mmol'), 10);
  near(val(go('cholesterol-converter', { an: 'tc', v: '200', u: 'mg' }), 'In mmol/L'), 5.17);
  assert.equal(val(go('cholesterol-converter', { an: 'ldl', v: '4', u: 'mmol' }), 'Category (NCEP ATP III)'), 'Borderline high');
  // CKD-EPI 2021: male 50 y, Scr 1.0 mg/dL → 142 × (1/0.9)^−1.2 × 0.9938^50 ≈ 91.7.
  near(val(go('egfr-ckd-epi', { sex: 'm', age: '50', scr: '1', cu: 'mg' }), 'eGFR'), 92);
  near(val(go('creatinine-clearance', { sex: 'm', age: '60', w: '72', scr: '1', cu: 'mg' }), 'Creatinine clearance'), 80);
  near(val(go('anion-gap', { na: '140', cl: '104', hco3: '24' }), 'Anion gap'), 12);
  near(val(go('corrected-calcium', { u: 'conv', ca: '8.4', alb: '3' }), 'Corrected calcium'), 9.2);
  bad('creatinine-clearance', { sex: 'm', age: '140', w: '70', scr: '1' });
});

test('vital signs: QTc, MAP and the pulse pressure', () => {
  near(val(go('qtc-calculator', { qt: '400', hr: '60' }), 'QTc (Bazett)'), 400);
  near(val(go('mean-arterial-pressure', { sys: '120', dia: '80' }), 'MAP'), 93.3, 1e-3);
  bad('mean-arterial-pressure', { sys: '80', dia: '90' });
});

test('blood pressure category follows the chosen guideline and keeps ACC/AHA as the default', () => {
  bad('blood-pressure-category', { sys: '80', dia: '90' });
  const cat = (sys, dia, scheme) => val(go('blood-pressure-category', { sys: String(sys), dia: String(dia), ...(scheme && { scheme }) }), 'Category');
  assert.equal(cat(135, 70), 'Stage 1 hypertension');
  assert.equal(cat(128, 82), 'Stage 1 hypertension');
  const cases = [
    // [sys, dia, ACC/AHA 2017, ESC/ESH 2018, JNC 7]
    [110, 70, 'Normal', 'Optimal', 'Normal'],
    [125, 70, 'Elevated', 'Normal', 'Prehypertension'],
    [118, 85, 'Stage 1 hypertension', 'High-normal', 'Prehypertension'],
    [135, 70, 'Stage 1 hypertension', 'High-normal', 'Prehypertension'],
    [145, 85, 'Stage 2 hypertension', 'Grade 1 hypertension', 'Stage 1 hypertension'],
    [150, 95, 'Stage 2 hypertension', 'Grade 1 hypertension', 'Stage 1 hypertension'],
    [165, 95, 'Stage 2 hypertension', 'Grade 2 hypertension', 'Stage 2 hypertension'],
    [150, 112, 'Stage 2 hypertension', 'Grade 3 hypertension', 'Stage 2 hypertension'],
    [180, 100, 'Stage 2 hypertension', 'Grade 3 hypertension', 'Stage 2 hypertension'],
  ];
  for (const [sys, dia, acc, esc, jnc] of cases) {
    assert.equal(cat(sys, dia, 'acc'), acc, `${sys}/${dia} ACC/AHA`);
    assert.equal(cat(sys, dia, 'esc'), esc, `${sys}/${dia} ESC/ESH`);
    assert.equal(cat(sys, dia, 'jnc'), jnc, `${sys}/${dia} JNC 7`);
  }
  for (const scheme of ['acc', 'esc', 'jnc']) {
    assert.match(cat(185, 100, scheme), /^Hypertensive crisis/);
    assert.match(cat(150, 125, scheme), /^Hypertensive crisis/);
  }
  assert.equal(val(go('blood-pressure-category', { sys: '135', dia: '70', scheme: 'esc' }), 'Guideline'), 'ESC/ESH 2018');
});

test('clinical scores: Glasgow Coma Scale and APGAR', () => {
  assert.equal(val(go('glasgow-coma-scale', { e: '1', v: '1', m: '1' }), 'GCS'), 3);
  assert.match(val(go('glasgow-coma-scale', { e: '3', v: '3', m: '4' }), 'Severity'), /^Moderate/);
  assert.equal(val(go('apgar-score'), 'APGAR score'), 10);
});

test('dosing: dose by weight, drip rate and IU conversion', () => {
  const d = go('dose-by-weight', { w: '15', dose: '15', freq: '3', conc: '50', cap: '' });
  near(val(d, 'Dose'), 225);
  near(val(d, 'Volume per dose'), 4.5);
  assert.match(val(go('dose-by-weight', { w: '15', dose: '15', cap: '200' }), 'Capped'), /exceeds the maximum/);
  near(val(go('iv-drip-rate', { vol: '1000', hrs: '8', df: '20' }), 'Exact'), 41.67);
  near(val(go('iu-to-mg', { s: 'd', dir: 'iu', v: '1000' }), 'Mass'), 25);
});
