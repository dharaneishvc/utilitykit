import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/clinical-lab.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { SCORES, isTick, points, range, startSelection, evaluate, readCuts, signed } from '../../site/src/lib/clinical-lab-scores.js';
import { TESTS, convertLab, factorRows } from '../../site/src/lib/clinical-lab-units.js';
import * as haem from '../../site/src/lib/clinical-lab-haem.js';
import * as idx from '../../site/src/lib/clinical-lab-indices.js';
import * as gas from '../../site/src/lib/clinical-lab-gas.js';
import { wilson, rateInterval, prevalenceFromRate } from '../../site/src/lib/clinical-lab-epi.js';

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
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

test('every clinical-lab tool sits in a topic of the clinical subject', () => {
  const topics = CATEGORY_BY_ID.clinical.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a clinical topic`);
});

// ---- Clinical scoring systems ----

const score = (id) => SCORES.find((s) => s.id === id);
/** Selection from {item label prefix: true | option text prefix}; unnamed items keep their defaults. */
function choose(id, picks = {}, cutTexts) {
  const s = score(id);
  const selection = startSelection(s);
  for (const [prefix, what] of Object.entries(picks)) {
    const i = s.items.findIndex((item) => item.label.startsWith(prefix));
    assert.ok(i >= 0, `${id}: no item "${prefix}"`);
    if (isTick(s.items[i])) selection[i] = what ? 1 : 0;
    else {
      const k = s.items[i].options.findIndex(([text]) => text.startsWith(what));
      assert.ok(k >= 0, `${id}/${prefix}: no option "${what}"`);
      selection[i] = k;
    }
  }
  return evaluate(s, selection, cutTexts);
}

test('scoring tool: 14 scores, each with a source, a valid default and a band for every possible total', () => {
  assert.equal(SCORES.length, 14);
  assert.equal(new Set(SCORES.map((s) => s.id)).size, 14);
  const expected = {
    'curb-65': [0, 5], 'cha2ds2-vasc': [0, 9], 'has-bled': [0, 9], qsofa: [0, 3], 'wells-dvt': [-2, 9], 'wells-pe': [0, 12.5],
    alvarado: [0, 10], centor: [-1, 5], 'child-pugh': [5, 15], news2: [0, 20], bishop: [0, 13], braden: [6, 23], 'morse-fall': [0, 125], naranjo: [-4, 13],
  };
  for (const s of SCORES) {
    assert.deepEqual(range(s), expected[s.id], s.id);
    assert.match(s.ref, /\d{4}/, `${s.id}: cite a year`);
    assert.ok(s.items.every((item) => item.options.length >= 1 && item.options.every(([text, pts]) => text && Number.isFinite(pts))), s.id);
    const start = evaluate(s, startSelection(s));
    assert.equal(start.total, s.id === 'child-pugh' ? 5 : s.id === 'braden' ? 23 : 0, `${s.id} default total`);
    assert.equal(typeof start.band, 'string');
    if (typeof s.bands !== 'function') {
      const [lo, hi] = range(s);
      const from = s.bands.map(([f]) => f);
      assert.equal(from[0], -Infinity, `${s.id}: the first band catches every low total`);
      from.slice(1).forEach((f, i) => assert.ok(f > from[i] && f > lo && f <= hi, `${s.id}: band start ${f} must ascend inside ${lo}–${hi}`));
    }
  }
});

test('CURB-65: bands at 0–1, 2 and 3–5', () => {
  assert.equal(choose('curb-65').total, 0);
  assert.match(choose('curb-65').band, /^Low risk/);
  const three = choose('curb-65', { 'New confusion': true, Urea: true, Age: true });
  assert.equal(three.total, 3);
  assert.match(three.band, /^High risk/);
  assert.match(choose('curb-65', { 'New confusion': true, Age: true }).band, /^Moderate risk/);
  assert.match(choose('curb-65', { Age: true }).band, /^Low risk/);
  assert.equal(choose('curb-65', { 'New confusion': true, Urea: true, Respiratory: true, Systolic: true, Age: true }).total, 5);
});

test('CHA₂DS₂-VASc: age points, 9 at most, and sex-specific thresholds', () => {
  const woman75 = choose('cha2ds2-vasc', { Hypertension: true, Diabetes: true, Age: '75', Female: true });
  assert.equal(woman75.total, 5);
  assert.match(woman75.band, /^Oral anticoagulation recommended/);
  assert.equal(choose('cha2ds2-vasc', { Heart: true, Hypertension: true, Age: '75', Diabetes: true, Previous: true, Vascular: true, Female: true }).total, 9);
  assert.equal(choose('cha2ds2-vasc', { Age: '65' }).total, 1);
  assert.match(choose('cha2ds2-vasc', { Age: '65' }).band, /^Consider/); // a man of 65–74 with nothing else
  assert.match(choose('cha2ds2-vasc', { Female: true }).band, /^Low risk/); // sex alone is not a risk factor
  assert.match(choose('cha2ds2-vasc', { Heart: true, Female: true }).band, /^Consider/);
  assert.match(choose('cha2ds2-vasc', { Heart: true, Hypertension: true }).band, /^Oral anticoagulation recommended/);
  assert.match(choose('cha2ds2-vasc', { Heart: true, Hypertension: true, Female: true }).band, /^Oral anticoagulation recommended/);
  assert.equal(choose('cha2ds2-vasc', { Previous: true }).total, 2); // stroke or TIA scores 2
});

test('HAS-BLED and qSOFA cut-offs', () => {
  assert.match(choose('has-bled', { Uncontrolled: true, Age: true }).band, /^Moderate/);
  const high = choose('has-bled', { Uncontrolled: true, Age: true, Alcohol: true });
  assert.equal(high.total, 3);
  assert.match(high.band, /^High risk/);
  assert.match(choose('has-bled', { Uncontrolled: true }).band, /^Low/);
  assert.match(choose('qsofa', { Respiratory: true }).band, /^Lower risk/);
  assert.match(choose('qsofa', { Respiratory: true, Altered: true }).band, /^Higher risk/);
  assert.equal(choose('qsofa', { Respiratory: true, Altered: true, Systolic: true }).total, 3);
});

test('Wells DVT: the −2 alternative-diagnosis item, three bands and the two-level flag', () => {
  const all = choose('wells-dvt', Object.fromEntries(score('wells-dvt').items.slice(0, 9).map((item) => [item.label, true])));
  assert.equal(all.total, 9);
  assert.match(all.band, /^High/);
  const low = choose('wells-dvt', { 'Active cancer': true, Alternative: true });
  assert.equal(low.total, -1);
  assert.match(low.band, /^Low/);
  assert.match(low.picked.join(), /Alternative diagnosis at least as likely as DVT \(−2\)/);
  const moderate = choose('wells-dvt', { Tenderness: true, 'Entire leg': true });
  assert.equal(moderate.total, 2);
  assert.match(moderate.band, /^Moderate/);
  assert.match(moderate.flags[0], /DVT likely/);
  assert.match(choose('wells-dvt', { Tenderness: true }).flags[0], /DVT unlikely/);
  assert.match(choose('wells-dvt', { Tenderness: true, 'Entire leg': true, Collateral: true }).band, /^High/);
});

test('Wells PE: the two-level cut-off is above 4, and half points add up', () => {
  const likely = choose('wells-pe', { Heart: true, Immobilisation: true, Previous: true });
  assert.equal(likely.total, 4.5);
  assert.match(likely.band, /^PE likely/);
  const unlikely = choose('wells-pe', { Clinical: true, Haemoptysis: true });
  assert.equal(unlikely.total, 4);
  assert.match(unlikely.band, /^PE unlikely/);
  assert.match(unlikely.flags[0], /moderate \(2–6\)/);
  assert.match(choose('wells-pe', { Haemoptysis: true }).flags[0], /low/);
  assert.match(choose('wells-pe', { Clinical: true, 'PE is': true, Heart: true }).flags[0], /high \(above 6\)/);
});

test('Alvarado: MANTRELS weights 2 for right-iliac-fossa tenderness and leucocytosis', () => {
  const everything = choose('alvarado', Object.fromEntries(score('alvarado').items.map((item) => [item.label, true])));
  assert.equal(everything.total, 10);
  assert.match(everything.band, /^Very probable/);
  assert.match(choose('alvarado', { Migration: true, Anorexia: true, Nausea: true, Temperature: true }).band, /^Appendicitis unlikely/);
  const five = choose('alvarado', { Migration: true, Anorexia: true, Nausea: true, Tenderness: true });
  assert.equal(five.total, 5);
  assert.match(five.band, /^Possible/);
  const six = choose('alvarado', { Tenderness: true, Leucocytosis: true, Rebound: true, Migration: true });
  assert.equal(six.total, 6);
  assert.match(six.band, /^Possible/);
  assert.match(choose('alvarado', { Tenderness: true, Leucocytosis: true, Rebound: true, Migration: true, Anorexia: true }).band, /^Probable/); // 7
  assert.match(choose('alvarado', { Tenderness: true, Leucocytosis: true, Rebound: true, Migration: true, Anorexia: true, Nausea: true, Temperature: true }).band, /^Very probable/); // 9
});

test('modified Centor: age adjustment from −1 to +1', () => {
  assert.equal(choose('centor', { Tonsillar: true, Tender: true, Temperature: true, 'No cough': true, Age: '3–14' }).total, 5);
  assert.equal(choose('centor', { Tonsillar: true, Age: '45' }).total, 0);
  assert.match(choose('centor', { Tonsillar: true, Age: '45' }).band, /^Low/);
  assert.match(choose('centor', { Tonsillar: true, Tender: true }).band, /^Intermediate/);
  assert.match(choose('centor', { Tonsillar: true, Tender: true, Temperature: true, Age: '3–14' }).band, /^High/);
});

test('Child-Pugh: A 5–6, B 7–9, C 10–15, with a worked example', () => {
  const start = evaluate(score('child-pugh'), startSelection(score('child-pugh')));
  assert.equal(start.total, 5);
  assert.match(start.band, /^Class A/);
  const b = choose('child-pugh', { Bilirubin: '2–3', Albumin: '2.8–3.5', INR: '1.7–2.3', Ascites: 'Mild' });
  assert.equal(b.total, 9);
  assert.match(b.band, /^Class B/);
  const six = choose('child-pugh', { Bilirubin: '2–3' });
  assert.equal(six.total, 6);
  assert.match(six.band, /^Class A/);
  assert.match(choose('child-pugh', { Bilirubin: '2–3', Albumin: '2.8–3.5' }).band, /^Class B/); // 7
  const c = choose('child-pugh', { Bilirubin: 'Above', Albumin: 'Below', INR: 'Above', Ascites: 'Moderate', Hepatic: 'Grade 3' });
  assert.equal(c.total, 15);
  assert.match(c.band, /^Class C/);
});

test('NEWS2: worked example, bands and the single-parameter red flag', () => {
  const sick = choose('news2', {
    Respiration: '21–24', Oxygen: '92–93', Air: 'Supplemental', Systolic: '91–100', Pulse: '91–110', Consciousness: 'Alert', Temperature: '38.1–39.0',
  });
  assert.equal(sick.total, 10);
  assert.match(sick.band, /^High clinical risk/);
  assert.equal(sick.flags.length, 0);
  const red = choose('news2', { Respiration: '8 or less' });
  assert.equal(red.total, 3);
  assert.match(red.band, /^Low clinical risk/);
  assert.match(red.flags[0], /single parameter/);
  assert.equal(choose('news2', { Consciousness: 'New' }).total, 3);
  assert.match(choose('news2', { Respiration: '21–24', Oxygen: '92–93', Pulse: '111–130' }).band, /^Medium/); // 2 + 2 + 2 = 6
  assert.equal(choose('news2', {}).total, 0);
  assert.equal(choose('news2', { Respiration: '25', Oxygen: '91', Air: 'Supplemental', Systolic: '220', Pulse: '131', Consciousness: 'New', Temperature: '35.0' }).total, 20);
});

test('Bishop: cervix sub-scores add to 13 and 8 or more is favourable', () => {
  const ripe = choose('bishop', { Dilation: '3–4', Effacement: '60–70', Station: '−1', Consistency: 'Soft', Position: 'Anterior' });
  assert.equal(ripe.total, 10);
  assert.match(ripe.band, /^Favourable/);
  assert.equal(choose('bishop', { Dilation: '5', Effacement: '80', Station: '+1', Consistency: 'Soft', Position: 'Anterior' }).total, 13);
  assert.match(choose('bishop').band, /^Unfavourable/);
  assert.match(choose('bishop', { Dilation: '5', Effacement: '80', Station: '+1' }).band, /^Favourable/); // 9
  assert.match(choose('bishop', { Dilation: '5', Effacement: '60', Station: '−2' }).band, /^Intermediate/); // 3 + 2 + 1 = 6
});

test('Braden: 6 to 23 with the five published risk bands', () => {
  const worst = Object.fromEntries(score('braden').items.map((item) => [item.label, item.options.at(-1)[0]]));
  const worstResult = choose('braden', worst);
  assert.equal(worstResult.total, 6);
  assert.match(worstResult.band, /^Very high risk/);
  assert.equal(choose('braden').total, 23);
  assert.match(choose('braden').band, /^No risk/);
  const at = (total) => {
    const s = score('braden');
    const sel = startSelection(s);
    let drop = 23 - total;
    for (let i = 0; i < sel.length && drop > 0; i++) {
      const step = Math.min(drop, s.items[i].options.length - 1);
      sel[i] = step;
      drop -= step;
    }
    return evaluate(s, sel);
  };
  for (const [total, label] of [[9, 'Very high'], [10, 'High risk'], [12, 'High risk'], [13, 'Moderate'], [14, 'Moderate'], [15, 'Mild'], [18, 'Mild'], [19, 'No risk']]) {
    assert.equal(at(total).total, total);
    assert.match(at(total).band, new RegExp(`^${label}`), `Braden ${total}`);
  }
});

test('Morse fall scale: weights, default cut-offs and editable cut-offs', () => {
  const all = choose('morse-fall', { History: true, Secondary: true, 'Walking aid': 'Furniture', IV: true, Gait: 'Impaired', Mental: 'Forgets' });
  assert.equal(all.total, 125);
  assert.match(all.band, /^High risk/);
  const s = score('morse-fall');
  assert.match(choose('morse-fall').band, /^No risk/);
  assert.match(choose('morse-fall', { Mental: 'Forgets' }).band, /^No risk/); // 15
  assert.match(choose('morse-fall', { History: true }).band, /^Moderate risk/); // 25
  const forty = choose('morse-fall', { History: true, Secondary: true });
  assert.equal(forty.total, 40);
  assert.match(forty.band, /^Moderate risk/);
  const fortyFive = choose('morse-fall', { History: true, IV: true });
  assert.equal(fortyFive.total, 45);
  assert.match(fortyFive.band, /^High risk/);
  assert.match(choose('morse-fall', { History: true, IV: true }, ['25', '51']).band, /^Moderate risk/); // the original paper's cut-off is 51
  const seventy = choose('morse-fall', { History: true, IV: true, Secondary: true, Gait: 'Weak' }, ['25', '51']);
  assert.equal(seventy.total, 70);
  assert.match(seventy.band, /^High risk/);
  assert.match(choose('morse-fall', { History: true, Secondary: true }, ['', '40']).band, /^High risk/);
  assert.throws(() => readCuts(s, ['30', '30']), /higher than the one before/);
  assert.throws(() => readCuts(s, ['abc', '45']), /Moderate risk from: enter a whole number/);
  assert.throws(() => readCuts(s, ['0', '45']), /between 1 and 1000/);
  assert.deepEqual(readCuts(s, ['', '']), [-Infinity, 25, 45]);
});

test('Naranjo: yes/no/do-not-know scoring and the four categories', () => {
  const s = score('naranjo');
  assert.equal(evaluate(s, startSelection(s)).total, 0);
  assert.match(evaluate(s, startSelection(s)).band, /^Doubtful/);
  const yes = (i) => s.items[i].options.findIndex(([text]) => text === 'Yes');
  const no = (i) => s.items[i].options.findIndex(([text]) => text === 'No');
  const definite = s.items.map((_, i) => (i === 4 || i === 5 ? no(i) : yes(i)));
  assert.equal(evaluate(s, definite).total, 13);
  assert.match(evaluate(s, definite).band, /^Definite/);
  const picks = (...yesAt) => s.items.map((_, i) => (yesAt.includes(i) ? yes(i) : 0));
  assert.equal(evaluate(s, picks(0, 1)).total, 3);
  assert.match(evaluate(s, picks(0, 1)).band, /^Possible/);
  assert.match(evaluate(s, picks(0, 1, 3)).band, /^Probable/); // 1 + 2 + 2 = 5
  assert.equal(evaluate(s, picks(0, 1, 3, 6, 7)).total, 7);
  assert.match(evaluate(s, picks(0, 1, 3, 6, 7, 8)).band, /^Probable/); // 8
  assert.match(evaluate(s, picks(0, 1, 3, 6, 7, 8, 9)).band, /^Definite/); // 9
  assert.equal(evaluate(s, s.items.map((_, i) => (i === 1 || i === 3 ? no(i) : 0))).total, -2); // reaction before the drug, no re-challenge reaction
  assert.match(evaluate(s, s.items.map((_, i) => (i === 1 ? no(i) : 0))).band, /^Doubtful/);
});

test('the scoring helpers: ticked items are listed with signed points', () => {
  const r = choose('cha2ds2-vasc', { Age: '75', Female: true });
  assert.deepEqual(r.picked, ['Age: 75 years or more (+2)', 'Female sex (+1)']);
  assert.equal(r.max, 9);
  assert.equal(points(score('curb-65').items[0], 1), 1);
  assert.equal(points(score('curb-65').items[0], 0), 0);
  assert.equal(signed(-2), '−2');
  assert.equal(signed(1.5), '+1.5');
  assert.equal(choose('curb-65').picked.length, 0);
});

// A minimal fake DOM: enough to run the tool's screen code and click its controls.
function fakeDom() {
  const el = (tag, props = {}, ...kids) => ({
    tag, props, kids: kids.flat(Infinity),
    append(...k) { this.kids.push(...k); },
    replaceChildren(...k) { this.kids = k; },
  });
  const all = (n) => (typeof n === 'string' ? [] : [n, ...n.kids.flatMap(all)]);
  return { h: el, all };
}

test('scoring tool screen: switches score, ticks items, resets and reports bad cut-offs', () => {
  const { h, all } = fakeDom();
  const shown = [];
  const results = (el, out) => { el.shown = out; shown.push(out); };
  const root = h('div');
  tool('clinical-scoring-systems').render(root, { h, results });
  const out = () => all(root).find((n) => n.props.class === 'out');
  const rows = () => out().shown.rows;
  assert.equal(rows()[0].label, 'Total score');
  assert.equal(rows()[0].value, 0);
  assert.equal(rows()[0].unit, 'of 5');
  const picker = all(root).find((n) => n.tag === 'select');
  assert.equal(picker.kids.length, 14);
  const boxes = () => all(root).filter((n) => n.props.type === 'checkbox');
  assert.equal(boxes().length, 5);
  boxes()[0].props.onchange({ target: { checked: true } });
  boxes()[4].props.onchange({ target: { checked: true } });
  assert.equal(rows()[0].value, 2);
  assert.match(rows().find((r) => r.label === 'Interpretation').value, /^Moderate risk/);
  assert.equal(rows().find((r) => r.label === 'Items scored').value, 'New confusion (+1); Age 65 years or more (+1)');

  picker.props.onchange({ target: { value: 'news2' } });
  assert.equal(boxes().length, 0);
  const selects = () => all(root).filter((n) => n.tag === 'select' && n !== picker);
  assert.equal(selects().length, 7);
  selects()[0].props.onchange({ target: { value: '3' } }); // respiration rate 8 or less
  assert.equal(rows()[0].value, 3);
  assert.ok(rows().some((r) => r.label === 'Also' && /single parameter/.test(r.value)));
  all(root).find((n) => n.props.class === 'toolbar').kids[0].props.onclick();
  assert.equal(rows()[0].value, 0);

  picker.props.onchange({ target: { value: 'morse-fall' } });
  const cut = all(root).filter((n) => n.props.inputmode === 'numeric');
  assert.deepEqual(cut.map((n) => n.props.value), ['25', '45']);
  cut[0].props.oninput({ target: { value: '50' } });
  assert.equal(out().kids[0].tag, 'p');
  assert.match(out().kids[0].kids[0], /higher than the one before/);
  cut[0].props.oninput({ target: { value: '25' } });
  assert.equal(rows()[0].label, 'Total score');
  assert.equal(rows().at(-1).label, 'Source');
});

// ---- Lab unit converter ----

// [test, molar mass in g/mol, scale]: the SI factor is scale ÷ molar mass (scale 10 for mg/dL → mmol/L, 10⁴ for g/dL → mmol/L or µg/dL → nmol/L)
const MOLAR_MASSES = [
  ['creatinine', 113.12, 1e4], ['urea', 60.06, 10], ['bun', 28.014, 10], ['bilirubin', 584.66, 1e4], ['haemoglobin-mmol', 16114, 1e4],
  ['calcium', 40.078, 10], ['magnesium', 24.305, 10], ['phosphate', 30.974, 10], ['uric-acid', 168.11, 1e4], ['glucose', 180.16, 10],
  ['cholesterol', 386.65, 10], ['triglycerides', 885.4, 10], ['iron', 55.845, 10], ['ferritin', 445000, 1e6], ['vitamin-d', 400.64, 1000],
  ['vitamin-b12', 1355.37, 1000], ['folate', 441.4, 1000], ['lactate', 90.08, 10], ['ammonia', 17.031, 10], ['cortisol', 362.46, 1e4],
  ['free-t4', 776.87, 1e4], ['total-t3', 650.97, 10], ['testosterone', 288.42, 10], ['sodium', 22.99, 10], ['potassium', 39.098, 10], ['chloride', 35.45, 10],
];
const convert = (test, v, dir = 'toSi') => value('lab-unit-converter', { test, value: v, dir }, 'Converted value');
const sameValue = (test, v, dir) => row('lab-unit-converter', { test, value: v, dir }, 'Same value in');

test('lab converter: every factor matches the molar mass of its analyte', () => {
  const factor = (id) => TESTS.find((t) => t.id === id).factor;
  for (const [id, mass, scale] of MOLAR_MASSES) near(factor(id), scale / mass, 3e-3);
  near(factor('blood-gas-pressure'), 101.325 / 760, 1e-3);
  near(factor('urine-acr'), 1 / 8.84, 2e-3); // 1 g of creatinine is 8.84 mmol
  assert.equal(factor('haemoglobin'), 10);
});

test('lab converter: 30 or more tests, each with a select option and a table row, and no duplicates', () => {
  assert.ok(TESTS.length >= 30);
  assert.equal(new Set(TESTS.map((t) => t.id)).size, TESTS.length);
  assert.deepEqual(tool('lab-unit-converter').inputs[0].options.map(([id]) => id), TESTS.map((t) => t.id));
  const { table } = calc('lab-unit-converter');
  assert.equal(table.rows.length, TESTS.length);
  for (const [, , , factor, back] of table.rows) near(factor * back, 1, 1e-3);
});

test('lab converter: textbook values in both directions', () => {
  near(convert('creatinine', 1), 88.4, 1e-3);
  near(convert('creatinine', 88.4, 'toConv'), 1, 1e-3);
  near(convert('glucose', 100), 5.55, 1e-3);
  near(convert('glucose', 7, 'toConv'), 126.1, 1e-3); // 7.0 mmol/L, the diabetes threshold, is about 126 mg/dL
  near(convert('cholesterol', 200), 5.172, 1e-3);
  near(convert('haemoglobin', 14), 140, 1e-9);
  near(convert('vitamin-d', 30), 74.88, 1e-3);
  near(convert('free-t4', 1.2), 15.44, 1e-3);
  near(convert('insulin', 10), 69.45, 1e-3);
  near(convert('blood-gas-pressure', 100), 13.33, 1e-3);
});

test('lab converter: mEq/L and BUN equivalents, and the factor shown', () => {
  near(sameValue('calcium', 9.5).value, 4.74, 1e-3);
  assert.equal(sameValue('calcium', 9.5).unit, 'mEq/L');
  near(sameValue('magnesium', 2).value, 1.646, 1e-3);
  near(sameValue('sodium', 140, 'toConv').value, 140, 1e-9); // 1 mEq of a monovalent ion is 1 mmol
  near(sameValue('urea', 30).value, 14, 1e-3); // BUN is urea ÷ 2.14
  near(sameValue('bun', 14).value, 30, 1e-3);
  assert.equal(calc('lab-unit-converter', { test: 'creatinine' }).rows.some((r) => r.label === 'Same value in'), false);
  assert.equal(row('lab-unit-converter', { test: 'creatinine' }, 'Factor used').value, '× 88.4');
  assert.equal(row('lab-unit-converter', { test: 'creatinine', dir: 'toConv' }, 'Factor used').value, '÷ 88.4');
});

test('lab converter: every test round-trips; zero, negative and unknown inputs', () => {
  for (const t of TESTS) near(convertLab(t, convertLab(t, 7.3, true).to.value, false).to.value, 7.3, 2e-3);
  assert.deepEqual(factorRows().map((r) => r[0]), TESTS.map((t) => t.name));
  fails('lab-unit-converter', { value: 0 }, /greater than 0/);
  fails('lab-unit-converter', { value: -5 }, /greater than 0/);
  assert.equal(convert('nonsense', 1), 88.4); // an unknown test falls back to creatinine
});

// ---- Haematology calculator ----

const NO_HAEM = { hb: '', hct: '', rbc: '', retic: '', wbc: '', seg: '', band: '', lymph: '', nrbc: '', count: '' };
const haemRow = (values, label) => row('haematology-calculator', { ...NO_HAEM, ...values }, label);

test('haematology: red-cell indices and the Mentzer index for four typical counts', () => {
  const cases = [
    // hb, hct, rbc, then MCV, MCH, MCHC, Mentzer and the flags of MCV, MCHC and Mentzer
    [13.5, 40.5, 4.5, 90, 30, 33.3, 20, /^Normocytic/, /^Normochromic/, /Meant for microcytic/],
    [10.5, 33, 5.8, 56.9, 18.1, 31.8, 9.8, /^Microcytic/, /^Hypochromic/, /Below 13 favours thalassaemia/],
    [8, 27, 3.6, 75, 22.2, 29.6, 20.8, /^Microcytic/, /^Hypochromic/, /Above 13 favours iron deficiency/],
    [9, 30, 2.5, 120, 36, 30, 48, /^Macrocytic/, /^Hypochromic/, /Meant for microcytic/],
  ];
  for (const [hb, hct, rbc, mcv, mch, mchc, mentzer, mcvFlag, mchcFlag, mentzerFlag] of cases) {
    const at = (label) => haemRow({ hb, hct, rbc }, label);
    assert.deepEqual([at('MCV').value, at('MCH').value, at('MCHC').value, at('Mentzer').value], [mcv, mch, mchc, mentzer]);
    assert.match(at('MCV').hint, mcvFlag);
    assert.match(at('MCHC').hint, mchcFlag);
    assert.match(at('Mentzer').hint, mentzerFlag);
  }
  assert.equal(haem.mcvClass(80), 'Normocytic (80–100 fL)');
  assert.match(haem.mchcClass(37), /^Hyperchromic/);
  assert.match(haem.mchClass(26.9), /^Low/);
});

test('haematology: rule of three and reticulocyte index (standard worked example)', () => {
  assert.match(haemRow({ hb: 13.5, hct: 40.5 }, 'Rule of three').hint, /agrees/);
  assert.match(haemRow({ hb: 13.5, hct: 50 }, 'Rule of three').hint, /more than 3 away/);
  assert.equal(haem.ruleOfThree(13.5, 43.5).agrees, true);
  assert.equal(haem.ruleOfThree(13.5, 43.6).agrees, false);
  // retic 5 %, Hct 25 %, normal Hct 45 %: corrected 2.78 %, divided by 2 days = RPI 1.4
  const worked = { retic: 5, hct: 25, normhct: 45, rbc: 2.5 };
  assert.equal(haemRow(worked, 'Corrected reticulocyte').value, 2.78);
  assert.equal(haemRow(worked, 'Reticulocyte production index').value, 1.39);
  assert.equal(haemRow(worked, 'Absolute reticulocyte').value, 125);
  assert.equal(haemRow({ ...worked, rbc: '' }, 'Reticulocyte production index').value, 1.39);
  assert.ok(!calc('haematology-calculator', { ...NO_HAEM, ...worked, rbc: '' }).rows.some((r) => r.label.startsWith('Absolute reticulocyte')));
  for (const [hct, days] of [[45, 1], [36, 1], [35, 1.5], [26, 1.5], [25, 2], [16, 2], [15, 2.5], [8, 2.5]]) assert.equal(haem.maturationDays(hct), days, `Hct ${hct}`);
});

test('haematology: ANC, absolute lymphocytes, NRBC correction and the neutropenia grades', () => {
  const low = { wbc: 2, seg: 30, band: 5, lymph: 55 };
  assert.equal(haemRow(low, 'Absolute neutrophil').value, 0.7);
  assert.match(haemRow(low, 'Absolute neutrophil').hint, /^Moderate neutropenia/);
  assert.equal(haemRow(low, 'Absolute lymphocyte').value, 1.1);
  assert.equal(haemRow({ wbc: 7.5, seg: 55, band: 3 }, 'Absolute neutrophil').value, 4.35);
  assert.equal(haemRow({ wbc: 0, seg: 55 }, 'Absolute neutrophil').value, 0);
  // 25 nucleated RBCs per 100 WBC: the true WBC is 10 × 100 ÷ 125 = 8, and the ANC comes from it
  const nrbc = { wbc: 10, seg: 50, band: 0, lymph: 30, nrbc: 25 };
  assert.equal(haemRow(nrbc, 'WBC corrected').value, 8);
  assert.equal(haemRow(nrbc, 'Absolute neutrophil').value, 4);
  assert.equal(haemRow(nrbc, 'Absolute lymphocyte').value, 2.4);
  const grades = [[0.49, /^Severe/], [0.5, /^Moderate/], [0.99, /^Moderate/], [1, /^Mild/], [1.49, /^Mild/], [1.5, /^Not neutropenic/]];
  for (const [anc, grade] of grades) assert.match(haem.neutropeniaGrade(anc), grade, `ANC ${anc}`);
});

test('haematology: Neubauer chamber counts for WBC, RBC, platelets and a custom area', () => {
  const chamber = (values, name) => [haemRow(values, `${name} chamber count`), haemRow(values, `${name} count in usual units`)];
  // WBC: cells × dilution 20 × 10 (depth 0.1 mm) ÷ 4 squares
  let [perMicrolitre, usual] = chamber({ count: 150, cell: 'wbc' }, 'WBC');
  assert.deepEqual([perMicrolitre.value, perMicrolitre.unit, usual.value, usual.unit], [7500, 'cells/µL', 7.5, '×10³/µL']);
  assert.match(perMicrolitre.hint, /^150 counted × 20 ÷ \(4 mm² × 0.1 mm\)$/);
  assert.equal(chamber({ count: 200, cell: 'wbc' }, 'WBC')[0].value, 10000);
  [perMicrolitre, usual] = chamber({ count: 450, cell: 'rbc' }, 'RBC'); // 5 small squares of 0.04 mm², 1:200
  assert.deepEqual([perMicrolitre.value, usual.value, usual.unit], [4500000, 4.5, '×10⁶/µL']);
  [perMicrolitre, usual] = chamber({ count: 220, cell: 'plt' }, 'Platelet');
  assert.deepEqual([perMicrolitre.value, usual.value, usual.unit], [44000, 44, '×10³/µL']);
  const custom = { count: 100, cell: 'custom', area: 2, df: 10 };
  assert.equal(chamber(custom, 'Custom')[0].value, 5000);
  assert.equal(chamber({ ...custom, depth: 0.2 }, 'Custom')[0].value, 2500);
  assert.equal(chamber({ count: 0 }, 'WBC')[0].value, 0);
  assert.equal(haem.chamberCount(150, haem.CHAMBERS.wbc.dilution, haem.CHAMBERS.wbc.area, 0.1), 7500);
});

test('haematology: impossible or empty input is reported', () => {
  fails('haematology-calculator', { ...NO_HAEM, seg: 60, band: 30, lymph: 20 }, /add up to more than 100%/);
  fails('haematology-calculator', NO_HAEM, /at least one calculation/);
  fails('haematology-calculator', { ...NO_HAEM, count: 100, cell: 'custom' }, /area counted and the dilution factor/);
  fails('haematology-calculator', { ...NO_HAEM, hct: 40, rbc: 0 }, /at least 0.1/);
});

// ---- Derived lab indices ----

const NO_IDX = { tc: '', hdl: '', tg: '', glu: '', ins: '', age: '', ast: '', alt: '', plt: '', uln: '', pt: '', mnpt: '', iron: '', tibc: '' };
const idxRow = (values, label) => row('lab-derived-indices', { ...NO_IDX, ...values }, label);

test('derived indices: LDL by Friedewald and Sampson, VLDL, non-HDL, ratios and the atherogenic index', () => {
  const lipids = { tc: 200, hdl: 45, tg: 160 };
  assert.equal(idxRow(lipids, 'LDL cholesterol (Friedewald)').value, 123); // 200 − 45 − 160 ÷ 5
  assert.equal(idxRow(lipids, 'LDL cholesterol (Sampson)').value, 126.5); // 210.97 − 46.34 − 28.69 − 9.44
  assert.equal(idxRow(lipids, 'VLDL').value, 32);
  assert.equal(idxRow(lipids, 'Non-HDL').value, 155);
  assert.equal(idxRow(lipids, 'Total cholesterol : HDL').value, 4.44);
  assert.equal(idxRow(lipids, 'Triglycerides : HDL').value, 3.56);
  assert.equal(idxRow({ tc: 180, hdl: 50, tg: 100 }, 'LDL cholesterol (Sampson)').value, 111.8);
  // TG 150 and HDL 50 mg/dL are 1.694 and 1.293 mmol/L: log₁₀(1.310) = 0.117
  assert.equal(idxRow({ tc: 200, hdl: 50, tg: 150 }, 'Atherogenic').value, 0.12);
  near(idx.aip(150, 50), 0.1172, 1e-3);
  assert.match(idxRow({ tc: 200, hdl: 50, tg: 150 }, 'Atherogenic').hint, /^Intermediate/);
  assert.deepEqual([0.1, 0.11, 0.21, 0.22].map((v) => idx.aipClass(v).split(' ')[0]), ['Low', 'Intermediate', 'Intermediate', 'High']);
});

test('derived indices: the LDL equations flag triglycerides beyond their range and negative results', () => {
  const at = (tg, label) => idxRow({ tc: 250, hdl: 40, tg }, label);
  assert.equal(at(400, 'LDL cholesterol (Friedewald)').hint, undefined);
  assert.match(at(401, 'LDL cholesterol (Friedewald)').hint, /Not valid above triglycerides of 400/);
  assert.equal(at(800, 'LDL cholesterol (Sampson)').hint, undefined);
  assert.match(at(801, 'LDL cholesterol (Sampson)').hint, /Not valid above triglycerides of 800/);
  assert.match(idxRow({ tc: 100, hdl: 90, tg: 100 }, 'LDL cholesterol (Friedewald)').hint, /^Negative/);
});

test('derived indices: HOMA-IR, HOMA-β and QUICKI agree with the mmol/L forms', () => {
  // glucose 90 mg/dL is 5 mmol/L: HOMA-IR = 5 × 10 ÷ 22.5, HOMA-β = 20 × 10 ÷ (5 − 3.5)
  const fasting = { glu: 90, ins: 10 };
  assert.equal(idxRow(fasting, 'HOMA-IR').value, 2.22);
  assert.equal(idxRow(fasting, 'HOMA-β').value, 133.3);
  assert.equal(idxRow(fasting, 'QUICKI').value, 0.338);
  near(idx.homaIr(90, 10), (5 * 10) / 22.5, 1e-9);
  near(idx.homaBeta(90, 10), (20 * 10) / (5 - 3.5), 1e-9);
  near(idx.quicki(90, 10), 1 / (1 + Math.log10(90)), 1e-12);
  assert.equal(idxRow({ glu: 60, ins: 10 }, 'HOMA-β').value, 'Not defined');
  assert.equal(idxRow({ glu: 63, ins: 10 }, 'HOMA-β').value, 'Not defined');
});

test('derived indices: FIB-4 (age cut-off), APRI and De Ritis ratio', () => {
  const fib = (age, ast, alt, plt) => idxRow({ age, ast, alt, plt }, 'FIB-4');
  assert.equal(fib(50, 40, 36, 200).value, 1.67); // 50 × 40 ÷ (200 × √36)
  assert.match(fib(50, 40, 36, 200).hint, /^Indeterminate \(1\.3–2\.67\)/);
  assert.match(fib(35, 20, 25, 250).hint, /^Low risk/);
  assert.match(fib(60, 100, 36, 100).hint, /^High risk/);
  assert.equal(fib(70, 30, 36, 200).value, 1.75);
  assert.match(fib(70, 30, 36, 200).hint, /^Low risk of advanced fibrosis \(below 2\)/); // the lower cut-off is 2 from age 65
  assert.match(fib(70, 40, 36, 200).hint, /^Indeterminate \(2–2\.67\)/);
  assert.deepEqual([1.29, 1.3, 2.67, 2.68].map((v) => idx.fib4Class(v, 50).split(' ')[0]), ['Low', 'Indeterminate', 'Indeterminate', 'High']);
  const apri = (ast, uln = 40, plt = 100) => idxRow({ ast, uln, plt }, 'APRI');
  assert.equal(apri(80).value, 2); // (80 ÷ 40) ÷ 100 × 100
  assert.match(apri(80).hint, /^Significant fibrosis likely/);
  assert.match(apri(80.4).hint, /^Cirrhosis likely/);
  assert.match(apri(30).hint, /^Indeterminate/);
  assert.match(apri(35, 40, 220).hint, /^Significant fibrosis unlikely/);
  assert.deepEqual([0.49, 0.5, 1.5, 1.51, 2, 2.01].map((v) => idx.apriClass(v).split(' ')[0]), ['Significant', 'Indeterminate', 'Indeterminate', 'Significant', 'Significant', 'Cirrhosis']);
  const ritis = (ast, alt) => idxRow({ ast, alt }, 'De Ritis');
  assert.equal(ritis(80, 40).value, 2);
  assert.match(ritis(80, 40).hint, /^1–2/);
  assert.match(ritis(90, 40).hint, /^Above 2/);
  assert.match(ritis(30, 60).hint, /^Below 1/);
});

test('derived indices: INR with the ISI and transferrin saturation, banded on the value shown', () => {
  assert.equal(idxRow({ pt: 18, mnpt: 12, isi: 1.2 }, 'INR').value, 1.63); // 1.5 raised to 1.2
  assert.equal(idxRow({ pt: 14, mnpt: 12 }, 'INR').value, 1.17);
  assert.equal(idxRow({ pt: 12, mnpt: 12, isi: 2 }, 'INR').value, 1);
  const tsat = (iron, tibc = 300) => idxRow({ iron, tibc }, 'Transferrin saturation');
  assert.equal(tsat(60).value, 20);
  assert.match(tsat(60).hint, /^Usual range/);
  assert.match(tsat(59.9).hint, /^Usual range/); // 19.97 is shown as 20.0
  assert.match(tsat(50).hint, /^Below 20%/);
  assert.match(tsat(150).hint, /^Above 45%/);
});

test('derived indices: only the indices whose values are given are shown', () => {
  const out = calc('lab-derived-indices', { ...NO_IDX, tc: 200, hdl: 45, tg: 160 });
  assert.ok(out.rows.every((r) => !/HOMA|QUICKI|FIB|APRI|INR|Transferrin|De Ritis/.test(r.label)));
  assert.match(out.note, /missing: HOMA-IR, HOMA-β and QUICKI, FIB-4, APRI, De Ritis ratio, INR, transferrin saturation/);
  assert.equal(calc('lab-derived-indices').note, undefined);
  fails('lab-derived-indices', NO_IDX, /at least one index/);
  fails('lab-derived-indices', { age: 45.5 }, /whole number/);
});

// ---- Blood gas interpreter ----

const gasRow = (label, [ph, paco2, hco3], extra) => row('abg-interpreter', { ph, paco2, hco3, pao2: '', na: '', cl: '', alb: '', hb: '', sao2: '', ...extra }, label);

test('ABG: the primary disorder and its compensation for the classic patterns', () => {
  const mixed = /^Not assessed/;
  const cases = [
    // pH, PaCO₂, HCO₃, disorder, compensation
    [7.4, 40, 24, /^Normal acid–base status$/],
    [7.28, 30, 14, /^Metabolic acidosis$/, /^Appropriate respiratory compensation$/],
    [7.15, 40, 14, /^Metabolic acidosis$/, /additional respiratory acidosis/],
    [7.52, 48, 38, /^Metabolic alkalosis$/, /^Appropriate respiratory compensation$/],
    [7.25, 60, 26, /^Respiratory acidosis$/, /Fits an acute disorder/],
    [7.336, 60, 31, /^Respiratory acidosis$/, /Fits a chronic disorder/],
    [7.55, 25, 22, /^Respiratory alkalosis$/, /Fits an acute disorder/],
    [7.44, 30, 21, /^Compensated respiratory alkalosis$/, /Fits an acute disorder/],
    [7.1, 60, 18, /^Mixed respiratory and metabolic acidosis$/, mixed],
    [7.6, 30, 28, /^Mixed respiratory and metabolic alkalosis$/, mixed],
    [7.376, 60, 34, /^Mixed disorders with opposing effects: respiratory acidosis and metabolic alkalosis$/, mixed],
    [7.37, 18, 10, /^Mixed disorders with opposing effects: respiratory alkalosis and metabolic acidosis$/, mixed],
    [7.3, 40, 24, /^No acid–base disorder fits this pH/],
  ];
  for (const [ph, paco2, hco3, disorder, compensation] of cases) {
    const context = `pH ${ph}, PaCO₂ ${paco2}, HCO₃ ${hco3}`;
    const rows = calc('abg-interpreter', { ph, paco2, hco3 }).rows;
    assert.match(rows.find((r) => r.label === 'Acid–base disorder').value, disorder, context);
    const verdict = rows.find((r) => r.label === 'Compensation');
    if (compensation) assert.match(verdict.value, compensation, context);
    else assert.equal(verdict, undefined, context);
  }
});

test('ABG: expected compensation by Winter, the metabolic alkalosis rule and the acute and chronic respiratory rules', () => {
  assert.equal(gasRow('Expected compensation', [7.28, 30, 14]).value, '27–31'); // 1.5 × 14 + 8 = 29, ± 2
  assert.equal(gas.compensation('ma', 23, 10).expected, '21–25');
  assert.equal(gasRow('Expected compensation', [7.52, 48, 38]).value, '44.8–54.8'); // 40 + 0.7 × 14 = 49.8, ± 5
  assert.equal(gasRow('Expected compensation', [7.25, 60, 26]).value, '26 if acute, 31 if chronic'); // +1 and +3.5 per 10 mmHg
  assert.equal(gasRow('Expected compensation', [7.55, 25, 22]).value, '21 if acute, 17.3 if chronic'); // −2 and −4.5 per 10 mmHg
  assert.equal(gas.compensation('ma', 31.1, 14).extra, 'respiratory acidosis');
  assert.equal(gas.compensation('ma', 31, 14).extra, null);
  assert.equal(gas.compensation('ma', 26.9, 14).extra, 'respiratory alkalosis');
  assert.equal(gas.compensation('ra', 60, 22).extra, 'metabolic acidosis');
  assert.equal(gas.compensation('ra', 60, 36).extra, 'metabolic alkalosis');
  assert.equal(gas.compensation('rk', 25, 26).extra, 'metabolic alkalosis');
});

test('ABG: Henderson–Hasselbalch pH and its agreement with the measured pH', () => {
  near(gas.hendersonHasselbalch(24, 40), 7.401, 1e-3); // 6.1 + log₁₀(24 ÷ 1.2)
  assert.equal(gasRow('pH from Henderson', [7.4, 40, 24]).value, 7.4);
  assert.match(gasRow('pH from Henderson', [7.28, 30, 14]).hint, /^Agrees/);
  assert.match(gasRow('pH from Henderson', [7.37, 40, 24]).hint, /^Agrees/); // 0.031 is shown as 0.03
  assert.match(gasRow('pH from Henderson', [7.36, 40, 24]).hint, /^Differs from the measured pH by 0\.04:/);
  assert.match(gasRow('pH class', [7.3, 40, 24]).value, /^Acidaemia/);
  assert.equal(gas.phClass(7.35), 'Normal pH');
  assert.equal(gas.phClass(7.46), 'Alkalaemia');
});

test('ABG: anion gap, albumin correction and the delta-ratio bands', () => {
  const at = (label, na, cl, hco3, extra) => gasRow(label, [7.28, 30, hco3], { na, cl, ...extra });
  assert.equal(at('Anion gap', 140, 104, 14).value, 22);
  assert.match(at('Anion gap', 140, 104, 14).hint, /^Raised/);
  assert.match(at('Anion gap', 140, 116, 12).hint, /^Not raised/);
  assert.equal(at('Albumin-corrected', 140, 104, 14, { alb: 2 }).value, 27); // 22 + 2.5 × (4 − 2)
  assert.equal(at('Delta ratio', 140, 104, 14).value, 1); // (22 − 12) ÷ (24 − 14)
  assert.match(at('Delta ratio', 140, 104, 14).hint, /^Pure high-gap acidosis/);
  assert.equal(at('Delta ratio', 140, 104, 14, { alb: 2 }).value, 1.5); // from the corrected gap: 15 ÷ 10
  const bands = [[140, 116, 10, 0.14, /normal-gap/], [140, 114, 6, 0.44, /^Mixed/], [150, 100, 20, 4.5, /added metabolic alkalosis/]];
  for (const [na, cl, hco3, delta, meaning] of bands) {
    assert.equal(at('Delta ratio', na, cl, hco3).value, delta);
    assert.match(at('Delta ratio', na, cl, hco3).hint, meaning);
  }
  assert.equal(at('Delta ratio', 140, 116, 12).value, 'Not applicable'); // the gap is not raised
  assert.equal(gasRow('Delta ratio', [7.5, 40, 26], { na: 140, cl: 100 }).value, 'Not applicable'); // HCO₃ is not low
  assert.deepEqual([0.39, 0.4, 0.79, 0.8, 2, 2.1].map((r) => gas.deltaMeaning(r).split(' ')[0]), ['Mostly', 'Mixed', 'Mixed', 'Pure', 'Pure', 'High-gap']);
  assert.equal(calc('abg-interpreter', { na: '', cl: '' }).rows.some((r) => r.label.startsWith('Anion gap')), false);
});

test('ABG: alveolar gas equation, A–a gradient, PaO₂/FiO₂ ratio and oxygen content', () => {
  const o2 = (label, extra) => gasRow(label, [7.4, 40, 24], { pao2: 90, ...extra });
  // room air at sea level: PAO₂ = 0.21 × (760 − 47) − 40 ÷ 0.8 = 99.73
  assert.equal(o2('Alveolar PAO₂').value, 99.7);
  assert.equal(o2('A–a gradient').value, 9.7);
  assert.match(o2('A–a gradient').hint, /^Within the expected 14 mmHg/);
  assert.match(o2('A–a gradient', { pao2: 80 }).hint, /^Above the expected 14 mmHg for age 40/);
  assert.match(o2('A–a gradient', { pao2: 80, age: 80 }).hint, /^Within the expected 24 mmHg/);
  assert.match(o2('A–a gradient', { pao2: 120 }).hint, /^Negative/);
  assert.equal(o2('PaO₂/FiO₂ ratio').value, 429); // 90 ÷ 0.21
  // 40% oxygen: PAO₂ = 0.4 × 713 − 50 = 235.2, and the age limit is for room air only
  assert.equal(o2('Alveolar PAO₂', { pao2: 60, fio2: 40 }).value, 235.2);
  assert.match(o2('A–a gradient', { pao2: 60, fio2: 40 }).hint, /room air only/);
  assert.equal(o2('PaO₂/FiO₂ ratio', { pao2: 60, fio2: 40 }).value, 150);
  assert.match(o2('PaO₂/FiO₂ ratio', { pao2: 60, fio2: 40 }).hint, /^Moderate/);
  assert.equal(gasRow('A–a gradient', [7, 150, 40], { pao2: 60 }).value, 'Not calculable');
  assert.deepEqual([100, 101, 200, 201, 300, 301].map((pf) => gas.berlinClass(pf).split(' ')[0]), ['Severe', 'Moderate', 'Moderate', 'Mild', 'Mild', 'Above']);
  near(gas.alveolarO2(21, 760, 40), 99.73, 1e-4);
  assert.equal(gas.expectedAaGradient(40), 14);
  const content = (extra) => gasRow('Arterial oxygen content', [7.4, 40, 24], extra);
  assert.equal(content({ hb: 15, sao2: 98, pao2: 100 }).value, 20); // 1.34 × 15 × 0.98 + 0.003 × 100 = 19.998
  assert.equal(content({ hb: 15, sao2: 98 }).value, 19.7);
  assert.match(content({ hb: 15, sao2: 98 }).hint, /Haemoglobin-bound only/);
  assert.equal(calc('abg-interpreter', { hb: '', sao2: '' }).rows.some((r) => /oxygen content/.test(r.label)), false);
});

test('ABG: values outside the physiological bounds are rejected', () => {
  fails('abg-interpreter', { ph: 6.7 }, /at least 6\.8/);
  fails('abg-interpreter', { ph: 7.9 }, /at most 7\.8/);
  fails('abg-interpreter', { paco2: 0 }, /at least 5/);
  fails('abg-interpreter', { hco3: 1 }, /at least 2/);
  fails('abg-interpreter', { fio2: 20 }, /at least 21/);
});

// ---- Disease frequency and mortality measures ----

const freq = (values, label) => row('disease-frequency-measures', values, label);

test('epidemiology: Wilson and rate intervals against known values', () => {
  const [lo, hi] = wilson(50, 100);
  near(lo, 0.4038, 5e-4);
  near(hi, 0.5962, 5e-4);
  const [half, rest] = wilson(5, 10);
  near(half, 0.2366, 1e-3);
  near(rest, 0.7634, 1e-3);
  assert.deepEqual([wilson(0, 10)[0], wilson(10, 10)[1]], [0, 1]); // exact ends, without rounding noise
  near(wilson(0, 10)[1], 0.2775, 1e-3);
  const [rateLo, rateHi] = rateInterval(45, 12000); // 3.75 per 1000 × exp(± 1.96 ÷ √45)
  near(rateLo, 0.0028, 1e-3);
  near(rateHi, 0.005022, 1e-3);
  near(rateInterval(0, 12000)[1] * 12000, 3.689, 1e-3); // exact Poisson upper limit for no cases
  const { approx, exact } = prevalenceFromRate(0.00375, 4);
  near(approx, 0.015, 1e-12);
  near(exact, 0.015 / 1.015, 1e-12);
});

test('epidemiology: prevalence and risk with the Wilson interval, and the "per" scale', () => {
  assert.equal(freq({}, 'Prevalence').value, 30); // 45 ÷ 1500 × 1000
  assert.equal(freq({}, 'Prevalence').unit, 'per 1,000 population');
  assert.equal(freq({}, '95% confidence interval').value, '22.5 to 39.9');
  assert.equal(freq({}, 'Working').value, '45 ÷ 1,500 × 1,000 = 30');
  assert.match(freq({}, 'Meaning').value, /^Stock, not flow/);
  assert.equal(freq({ scale: '100' }, 'Prevalence').value, 3);
  const risk = { mode: 'risk', cases: 20, pop: 400 };
  assert.equal(freq(risk, 'Cumulative incidence').value, 50);
  assert.equal(freq(risk, '95% confidence interval').value, '32.6 to 76');
  assert.equal(freq({ cases: 0 }, 'Prevalence').value, 0);
  assert.equal(freq({ cases: 0 }, '95% confidence interval').value, '0 to 2.55');
  assert.equal(freq({ cases: 1500 }, '95% confidence interval').value, '997 to 1,000');
});

test('epidemiology: incidence rate, attack rates, case fatality and prevalence from incidence × duration', () => {
  const rate = { mode: 'rate' };
  assert.equal(freq(rate, 'Incidence rate').value, 3.75); // 45 ÷ 12 000 person-years, per 1000
  assert.equal(freq(rate, 'Incidence rate').unit, 'per 1,000 person-years');
  assert.equal(freq(rate, '95% confidence interval').value, '2.8 to 5.02');
  assert.equal(freq({ ...rate, cases: 0 }, '95% confidence interval').value, '0 to 0.307'); // 3.689 ÷ 12 000
  assert.match(freq({ ...rate, cases: 0 }, '95% confidence interval').hint, /Exact Poisson/);
  const attack = { mode: 'attack', cases: 40, pop: 100, secondary: 6, contacts: 40 };
  assert.equal(freq(attack, 'Attack rate').value, 40);
  assert.equal(freq(attack, 'Attack rate').unit, '%');
  assert.equal(freq(attack, 'Attack rate: 95% confidence interval').value, '30.9 to 49.8');
  assert.equal(freq(attack, 'Secondary attack rate').value, 15);
  const fatality = { mode: 'fatality' }; // 5 deaths among 45 cases, 100 deaths from all causes
  assert.equal(freq(fatality, 'Case fatality rate').value, 11.11);
  assert.equal(freq(fatality, 'Proportional mortality').value, 5);
  assert.equal(freq(fatality, 'Case fatality rate: 95% confidence interval').value, '4.84 to 23.5');
  const duration = { mode: 'duration' }; // incidence 0.00375 per person-year, mean duration 4 years
  assert.equal(freq(duration, 'Prevalence (exact)').value, 14.78); // P ÷ (1 − P) = 0.015
  assert.equal(freq(duration, 'Prevalence (approximation').value, 15);
  assert.equal(freq(duration, 'Incidence rate').value, 3.75);
});

test('epidemiology: counts that cannot exist are rejected', () => {
  fails('disease-frequency-measures', { cases: 1501 }, /cannot be more than the population/);
  fails('disease-frequency-measures', { mode: 'risk', cases: 1501 }, /more than the persons at risk/);
  fails('disease-frequency-measures', { mode: 'attack', cases: 1501 }, /more than the persons exposed/);
  fails('disease-frequency-measures', { mode: 'attack', secondary: 41 }, /more than the susceptible contacts/);
  fails('disease-frequency-measures', { mode: 'fatality', cases: 0, deaths: 0 }, /at least one case/);
  fails('disease-frequency-measures', { mode: 'fatality', deaths: 46 }, /more than its cases/);
  fails('disease-frequency-measures', { mode: 'fatality', cases: 200, deaths: 101 }, /more than deaths from all causes/);
  fails('disease-frequency-measures', { pop: 0 }, /greater than 0/);
  fails('disease-frequency-measures', { mode: 'rate', persontime: 0 }, /greater than 0/);
});

test('clinical lab calculators: an educational note and the sources in the working', () => {
  for (const id of ['lab-unit-converter', 'haematology-calculator', 'lab-derived-indices', 'abg-interpreter', 'disease-frequency-measures']) {
    assert.match(tool(id).note, /Educational estimate, not medical advice/, id);
    assert.match(tool(id).formula, /\nSources: /, id);
  }
});
