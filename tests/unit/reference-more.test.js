import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { BODIES } from '../../site/src/lib/science-planets.js';
import { recurring, percent, fractionRows } from '../../site/src/lib/reference-math.js';

const tools = await loadTools({ cats: ['math', 'numbers', 'physics', 'chemistry', 'biology', 'science', 'engineering', 'electrical', 'health', 'languages', 'humanities', 'cs'], strict: true });
const GROUPS = {
  'fraction-percentage-equivalents-table': 'math/Fractions and percentages',
  'calculus-reference-table': 'math/Calculus',
  'irregular-verbs-table': 'languages/English grammar',
  'tenses-chart-with-passive-voice': 'languages/English grammar',
  'direct-indirect-speech-rules': 'languages/English grammar',
  'spectroscopy-correlation-tables': 'chemistry/Analytical chemistry',
  'amino-acid-genetic-code-table': 'biology/Molecular biology',
  'solar-system-data-table': 'science/Solar system and orbits',
  'geologic-time-scale': 'science/Rocks, minerals and geologic time',
};
const tool = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing ${id}`);
  return t;
};
const rowsOf = (id) => {
  const t = tool(id);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (±${tol})`);
const rel = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} vs ${b}: off by ${(Math.abs(a / b - 1) * 100).toFixed(2)}%`);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

test('every table sits in a declared topic and has clean metadata', () => {
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = tool(id);
    assert.equal(t.type, 'table');
    assert.equal(`${t.cat}/${t.group}`, group);
    assert.ok(CATEGORY_BY_ID[t.cat].topics.includes(t.group), `${t.group} is not a topic of ${t.cat}`);
    assert.ok(!/class|exam|college|school|ssc|neet|jee/i.test(t.group), t.group);
    assert.ok(t.desc.length <= 140 && t.desc.length > 40, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
    assert.ok(t.note.length > 40, `${id}: note`);
    const rows = rowsOf(id);
    assert.ok(rows.length >= 11, id);
    if (t.fmt) assert.equal(t.fmt.length, t.head.length, `${id}: fmt per column`);
    for (const r of rows) {
      assert.equal(r.length, t.head.length, `${id}: ${r}`);
      for (const c of r) assert.ok(typeof c === 'string' || Number.isFinite(c), `${id}: bad cell ${c}`);
    }
  }
  assert.equal(Object.keys(GROUPS).length, 9);
});

test('fractions: recurring decimals and exact percentages', () => {
  assert.deepEqual([[1, 3], [1, 6], [1, 7], [1, 8], [1, 12], [5, 6], [1, 13], [3, 16]].map(([n, d]) => recurring(n, d)),
    ['0.(3)', '0.1(6)', '0.(142857)', '0.125', '0.08(3)', '0.8(3)', '0.(076923)', '0.1875']);
  for (const [d, len] of [[7, 6], [13, 6], [17, 16], [19, 18], [23, 22], [29, 28]]) assert.equal(recurring(1, d).match(/\((\d+)\)/)[1].length, len, `1/${d}`);
  assert.equal(percent(1, 2), '50 %');
  assert.equal(percent(1, 7), '14 2/7 % ≈ 14.29%');
  assert.equal(percent(1, 8), '12 1/2 % = 12.5%');
  assert.equal(percent(3, 16), '18 3/4 % = 18.75%');
  assert.equal(percent(1, 6), '16 2/3 % ≈ 16.67%');
});

// Exact value of "w.a(b)" as an integer fraction [numerator, denominator].
const exactDecimal = (text) => {
  const [, whole, head, loop] = /^(\d+)\.(\d*)(?:\((\d+)\))?$/.exec(text);
  const lead = BigInt(whole + head);
  const scale = 10n ** BigInt(head.length);
  if (!loop) return [lead, scale];
  const nines = 10n ** BigInt(loop.length) - 1n;
  return [lead * nines + BigInt(loop), scale * nines];
};

test('fractions table: every decimal and percentage re-parses to the exact fraction', () => {
  const rows = rowsOf('fraction-percentage-equivalents-table');
  assert.deepEqual(rows, fractionRows());
  assert.equal(rows.length, 70);
  const FULL = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16];
  const expected = [];
  for (let d = 2; d <= 30; d++) for (let n = 1; n < (FULL.includes(d) ? d : 2); n++) if (gcd(n, d) === 1) expected.push(`${n}/${d}`);
  assert.deepEqual(rows.map((r) => r[0]), expected);
  for (let d = 2; d <= 30; d++) assert.ok(rows.some((r) => r[0] === `1/${d}`), `1/${d}`);
  for (const [frac, dec, pct] of rows) {
    const [n, d] = frac.split('/').map(BigInt);
    const [num, den] = exactDecimal(dec);
    assert.equal(num * d, n * den, `${frac} = ${dec}`);
    const m = /^(\d+)(?: (\d+)\/(\d+))? %(?: ([≈=]) ([\d.]+)%)?$/.exec(pct);
    assert.ok(m, `${frac}: ${pct}`);
    const [, whole, pn = '0', pd = '1', sign, shown] = m;
    assert.equal(100n * n * BigInt(pd), (BigInt(whole) * BigInt(pd) + BigInt(pn)) * d, `${frac} = ${pct}`);
    if (pn !== '0') assert.equal(gcd(+pn, +pd), 1, `${frac}: ${pn}/${pd} is not in lowest terms`);
    if (sign) {
      const exact = (100 * Number(n)) / Number(d);
      assert.equal(sign === '=', !dec.includes('('), `${frac}: = marks exact decimals only`);
      assert.equal(shown, sign === '=' ? String(exact) : exact.toFixed(2), frac);
    }
  }
  const by = Object.fromEntries(rows.map((r) => [r[0], r[2]]));
  for (const [f, text] of [['1/9', '11 1/9 %'], ['1/11', '9 1/11 %'], ['1/12', '8 1/3 %'], ['3/8', '37 1/2 %'], ['5/8', '62 1/2 %'], ['7/8', '87 1/2 %'], ['1/16', '6 1/4 %'], ['1/20', '5 %'], ['1/25', '4 %'], ['1/30', '3 1/3 %']]) assert.ok(by[f].startsWith(text), `${f}: ${by[f]}`);
});

// Standard forms written out independently of the table: [V1, V2, V3].
const CANON = [
  ['be', 'was / were', 'been'], ['begin', 'began', 'begun'], ['break', 'broke', 'broken'], ['bring', 'brought', 'brought'], ['buy', 'bought', 'bought'],
  ['catch', 'caught', 'caught'], ['choose', 'chose', 'chosen'], ['come', 'came', 'come'], ['cut', 'cut', 'cut'], ['dive', 'dived / dove', 'dived'],
  ['do', 'did', 'done'], ['draw', 'drew', 'drawn'], ['drink', 'drank', 'drunk'], ['drive', 'drove', 'driven'], ['eat', 'ate', 'eaten'],
  ['fall', 'fell', 'fallen'], ['feel', 'felt', 'felt'], ['fly', 'flew', 'flown'], ['forget', 'forgot', 'forgotten'], ['freeze', 'froze', 'frozen'],
  ['get', 'got', 'got / gotten'], ['give', 'gave', 'given'], ['go', 'went', 'gone'], ['grow', 'grew', 'grown'], ['hang', 'hung', 'hung'],
  ['have', 'had', 'had'], ['hear', 'heard', 'heard'], ['hide', 'hid', 'hidden'], ['hit', 'hit', 'hit'], ['hold', 'held', 'held'],
  ['keep', 'kept', 'kept'], ['know', 'knew', 'known'], ['lead', 'led', 'led'], ['leave', 'left', 'left'], ['lend', 'lent', 'lent'],
  ['let', 'let', 'let'], ['lie', 'lay', 'lain'], ['light', 'lit / lighted', 'lit / lighted'], ['lose', 'lost', 'lost'], ['make', 'made', 'made'],
  ['mean', 'meant', 'meant'], ['meet', 'met', 'met'], ['pay', 'paid', 'paid'], ['put', 'put', 'put'], ['read', 'read', 'read'],
  ['ride', 'rode', 'ridden'], ['ring', 'rang', 'rung'], ['rise', 'rose', 'risen'], ['run', 'ran', 'run'], ['say', 'said', 'said'],
  ['see', 'saw', 'seen'], ['sell', 'sold', 'sold'], ['send', 'sent', 'sent'], ['shake', 'shook', 'shaken'], ['shoot', 'shot', 'shot'],
  ['show', 'showed', 'shown / showed'], ['sing', 'sang', 'sung'], ['sink', 'sank', 'sunk'], ['sit', 'sat', 'sat'], ['sleep', 'slept', 'slept'],
  ['speak', 'spoke', 'spoken'], ['spend', 'spent', 'spent'], ['stand', 'stood', 'stood'], ['steal', 'stole', 'stolen'], ['swim', 'swam', 'swum'],
  ['take', 'took', 'taken'], ['teach', 'taught', 'taught'], ['tear', 'tore', 'torn'], ['tell', 'told', 'told'], ['think', 'thought', 'thought'],
  ['throw', 'threw', 'thrown'], ['understand', 'understood', 'understood'], ['wake', 'woke', 'woken'], ['wear', 'wore', 'worn'], ['win', 'won', 'won'],
  ['write', 'wrote', 'written'],
];

test('irregular verbs: standard forms, no regular verbs, UK/US variants, Hindi meanings', () => {
  const rows = rowsOf('irregular-verbs-table');
  assert.ok(rows.length >= 120 && rows.length <= 140, `${rows.length} verbs`);
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  assert.deepEqual(rows.map((r) => r[0]), [...rows.map((r) => r[0])].sort());
  const by = Object.fromEntries(rows.map(([v1, v2, v3, note]) => [v1, [v2, v3, note]]));
  for (const [v1, v2, v3] of CANON) assert.deepEqual(by[v1]?.slice(0, 2), [v2, v3], v1);
  const regular = (v1, f) => f === `${v1}ed` || f === `${v1}d` || (v1.endsWith('y') && f === `${v1.slice(0, -1)}ied`);
  for (const [v1, v2, v3] of rows) {
    const forms = [...v2.split(' / '), ...v3.split(' / ')];
    assert.ok(forms.every(Boolean), v1);
    // "heard" is spelt like a regular past tense but is said /hɜːrd/, so hear stays on the list.
    assert.ok(v1 === 'hear' || !forms.every((f) => regular(v1, f)), `${v1} looks regular`);
  }
  for (const v of ['burn', 'dream', 'learn', 'lean', 'leap', 'smell', 'spell', 'spill', 'spoil']) {
    assert.ok(by[v][0].includes(' / ') && by[v][1].includes(' / '), `${v}: both forms listed`);
    assert.match(by[v][2], /UK \w+ or \w+; US \w+ed/, v);
  }
  assert.match(by.get[2], /UK got; US gotten/);
  assert.match(by.dive[2], /US also dove/);
  assert.match(by.read[2], /red/);
  assert.match(by.hang[2], /hanged/);
  assert.match(by.lie[2], /lied/);
  for (const [v1, , , note] of rows) assert.match(note, /[\u0900-\u097F]/, `${v1}: Hindi meaning missing`);
});

test('tenses chart: 12 tenses in order with correct active and passive forms, plus modals and be going to', () => {
  const rows = rowsOf('tenses-chart-with-passive-voice');
  assert.ok(rows.length >= 20 && rows.length <= 26, `${rows.length} rows`);
  // Per tense: active structure, active example fragment, passive structure, passive example fragment (null where the passive is rare).
  const TENSES = [
    ['Simple present', 'S + V1', 'writes', 'am/is/are + V3', 'is written'],
    ['Present continuous', 'S + am/is/are + V-ing', 'is writing', 'am/is/are + being + V3', 'is being written'],
    ['Present perfect', 'S + has/have + V3', 'has written', 'has/have + been + V3', 'has been written'],
    ['Present perfect continuous', 'S + has/have + been + V-ing', 'has been writing', 'has/have + been + being + V3', null],
    ['Simple past', 'S + V2', 'wrote', 'was/were + V3', 'was written'],
    ['Past continuous', 'S + was/were + V-ing', 'was writing', 'was/were + being + V3', 'was being written'],
    ['Past perfect', 'S + had + V3', 'had written', 'had + been + V3', 'had been written'],
    ['Past perfect continuous', 'S + had + been + V-ing', 'had been writing', 'had + been + being + V3', null],
    ['Simple future', 'S + will/shall + V1', 'will write', 'will/shall + be + V3', 'will be written'],
    ['Future continuous', 'S + will/shall + be + V-ing', 'will be writing', 'will/shall + be + being + V3', null],
    ['Future perfect', 'S + will/shall + have + V3', 'will have written', 'will/shall + have been + V3', 'will have been written'],
    ['Future perfect continuous', 'S + will/shall + have been + V-ing', 'will have been writing', 'will/shall + have been + being + V3', null],
  ];
  TENSES.forEach(([name, active, activeEx, passive, passiveEx], i) => {
    const [tense, structure, , example, passiveCell] = rows[i];
    assert.equal(tense, name);
    assert.ok(structure.startsWith(active), `${name}: ${structure}`);
    assert.ok(example.includes(activeEx), `${name}: ${example}`);
    assert.ok(passiveCell.startsWith(passive), `${name}: ${passiveCell}`);
    if (passiveEx) assert.ok(passiveCell.includes(` · `) && passiveCell.includes(passiveEx), `${name}: ${passiveCell}`);
    else assert.match(passiveCell, /rarely used/, name);
  });
  const by = Object.fromEntries(rows.map((r) => [r[0], r]));
  assert.ok(by['Be going to'][4].startsWith('am/is/are + going to be + V3'));
  assert.ok(by['Modal verbs (can, may, must, should…)'][4].startsWith('modal + be + V3'));
  assert.match(tool('tenses-chart-with-passive-voice').note, /can, could, may, might, must, should, would, ought to/);
  assert.ok(by['Modal perfect'][4].startsWith('modal + have been + V3'));
  assert.ok(by.Imperative[4].startsWith('Let + object + be + V3'));
  assert.ok(by.Infinitive[4].startsWith('to be + V3'));
  assert.ok(by.Gerund[4].startsWith('being + V3'));
  assert.ok(by['Yes/no question'][4].includes('Was the letter written by her?'));
  assert.ok(by['Wh- question'][4].includes('By whom was the letter written?'));
  assert.ok(by['Two objects'][4].includes('I was given a book'));
  for (const r of rows.slice(12)) assert.match(r[4].split(' · ')[1] ?? '', /written|opened|laughed at|given/, r[0]);
});

test('direct and indirect speech: backshift, pronoun, time, place and reporting-verb rules', () => {
  const rows = rowsOf('direct-indirect-speech-rules');
  assert.ok(rows.length >= 40 && rows.length <= 60, `${rows.length} rows`);
  const cats = new Set(rows.map((r) => r[0]));
  for (const c of ['Tense', 'No change', 'Pronoun', 'Time', 'Place', 'Statement', 'Wh- question', 'Yes/no question', 'Command', 'Request', 'Advice', 'Exclamation']) assert.ok(cats.has(c), c);
  const reported = (example) => example.split(' → ')[1];
  for (const [, , , example] of rows) {
    const parts = example.split(' → ');
    assert.equal(parts.length, 2, example);
    assert.match(parts[0], /"/, example);
    assert.ok(!parts[1].includes('"') && /^[A-Z].*[.?]$/.test(parts[1]), example);
  }
  // Backshift: [direct tense, reported tense, verb group in the direct example, verb group in the reported example].
  const BACKSHIFT = [
    ['Simple present', 'Simple past', /work/, /worked/], ['Present continuous', 'Past continuous', /am reading/, /was reading/],
    ['Present perfect', 'Past perfect', /have finished/, /had finished/], ['Present perfect continuous', 'Past perfect continuous', /have been waiting/, /had been waiting/],
    ['Simple past', 'Past perfect', /met/, /had met/], ['Past continuous', 'Past perfect continuous', /was sleeping/, /had been sleeping/],
    ['Past perfect', 'No change', /had left/, /had left/], ['will, shall', 'would, should', /will go/, /would go/],
    ['will be', 'would be', /will have finished/, /would have finished/], ['can', 'could', /can swim/, /could swim/], ['may', 'might', /may come/, /might come/],
    ['must', 'had to', /must go/, /had to go/], ['would, could', 'No change', /should rest/, /should rest/],
  ];
  const tense = rows.filter((r) => r[0] === 'Tense');
  assert.equal(tense.length, BACKSHIFT.length);
  BACKSHIFT.forEach(([from, to, direct, indirect], i) => {
    assert.ok(tense[i][1].startsWith(from), `${from}: ${tense[i][1]}`);
    assert.ok(tense[i][2].startsWith(to), `${to}: ${tense[i][2]}`);
    assert.match(tense[i][3].split(' → ')[0], direct);
    assert.match(reported(tense[i][3]), indirect);
  });
  for (const r of rows.filter((x) => x[0] === 'No change')) assert.ok(r[3].length > 20);
  // Time and place words: direct word, reported word.
  const WORDS = [['now', 'then'], ['today', 'that day'], ['tomorrow', 'the next day'], ['yesterday', 'the previous day'], ['last week', 'the previous week'], ['next week', 'the following week'],
    ['ago', 'before'], ['the day after tomorrow', 'in two days\' time'], ['the day before yesterday', 'two days before'], ['here', 'there'], ['this', 'that'], ['come', 'go']];
  for (const [from, to] of WORDS) {
    const row = rows.find((r) => ['Time', 'Place'].includes(r[0]) && r[1].toLowerCase().startsWith(from));
    assert.ok(row, from);
    assert.ok(row[2].startsWith(to), `${from} → ${row[2]}`);
    assert.ok(row[3].split(' → ')[0].toLowerCase().includes(from), `${from}: ${row[3]}`);
    assert.ok(reported(row[3]).toLowerCase().includes(to), `${from}: ${row[3]}`);
  }
  const pron = rows.filter((r) => r[0] === 'Pronoun');
  assert.match(reported(pron[0][3]), /he liked his work/);
  assert.match(reported(pron[1][3]), /told me that I was late/);
  assert.match(reported(pron[2][3]), /he was ill/);
  // Sentence types: a reporting verb named in the rule must appear in the example.
  for (const type of ['Statement', 'Wh- question', 'Yes/no question', 'Command', 'Negative command', 'Request', 'Advice', 'Suggestion', 'Offer', 'Exclamation', 'Wish or prayer', 'Greeting', 'Thanks', 'Congratulation', 'Promise', 'Warning']) {
    const row = rows.find((r) => r[0] === type);
    assert.ok(row, type);
    const verbs = row[2].split(/[^a-z]+/).filter((w) => w.length > 3 && /(ed|ld)$/.test(w) && !['kept', 'order'].includes(w));
    assert.ok(verbs.some((v) => reported(row[3]).includes(v)), `${type}: ${row[2]} vs ${row[3]}`);
  }
  const wh = rows.find((r) => r[0] === 'Wh- question')[3];
  assert.ok(!/[?]|\b(do|does|did)\b/.test(reported(wh)), wh);
  assert.match(reported(rows.find((r) => r[0] === 'Yes/no question')[3]), / (if|whether) /);
  assert.match(reported(rows.find((r) => r[0] === 'Command')[3]), /ordered .* to /);
  assert.match(reported(rows.find((r) => r[0] === 'Negative command')[3]), /not to /);
});

// Numbers in a range cell such as "3650–3600" or "1830–1800 and 1775–1740": [low, high] per piece.
const ranges = (text) => [...text.matchAll(/(-?\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))?/g)].map(([, a, b]) => [Math.min(+a, +(b ?? a)), Math.max(+a, +(b ?? a))]);

test('spectroscopy table: row counts, bounds and ordering', () => {
  const rows = rowsOf('spectroscopy-correlation-tables');
  const by = (t) => rows.filter((r) => r[0] === t);
  assert.deepEqual([...new Set(rows.map((r) => r[0]))], ['IR', '¹H NMR', '¹³C NMR']);
  assert.ok(by('IR').length >= 35 && by('IR').length <= 45, `IR ${by('IR').length}`);
  assert.ok(by('¹H NMR').length >= 20 && by('¹H NMR').length <= 32, `1H ${by('¹H NMR').length}`);
  assert.ok(by('¹³C NMR').length >= 20 && by('¹³C NMR').length <= 27, `13C ${by('¹³C NMR').length}`);
  assert.ok(rows.length >= 80 && rows.length <= 95, `${rows.length} rows`);
  for (const [t, lo, hi] of [['IR', 400, 4000], ['¹H NMR', 0, 17], ['¹³C NMR', 0, 230]]) {
    for (const r of by(t)) {
      const pieces = ranges(r[2]);
      assert.ok(pieces.length >= 1 && pieces.length <= 2, r.join(' | '));
      for (const [a, b] of pieces) assert.ok(a >= lo && b <= hi && a <= b, `${t}: ${r[1]} ${r[2]}`);
      assert.ok(r[1] && r[3] !== undefined);
    }
  }
  const upper = by('IR').map((r) => ranges(r[2])[0][1]);
  assert.deepEqual(upper, [...upper].sort((a, b) => b - a), 'IR rows run from high to low wavenumber');
  assert.equal(new Set(rows.map((r) => `${r[0]}|${r[1]}`)).size, rows.length);
});

test('spectroscopy table: textbook ranges', () => {
  const rows = rowsOf('spectroscopy-correlation-tables');
  const get = (t, group) => {
    const r = rows.find((x) => x[0] === t && x[1].startsWith(group));
    assert.ok(r, `${t} ${group}`);
    return r;
  };
  for (const [t, group, range] of [
    ['IR', 'C=O, ketone', '1725–1705'], ['IR', 'C=O, ester', '1750–1735'], ['IR', 'C=O, carboxylic acid', '1725–1700'], ['IR', 'C=O, aldehyde', '1740–1720'],
    ['IR', 'C=O, amide', '1690–1630'], ['IR', 'C=O, acid chloride', '1815–1785'], ['IR', 'C=O, anhydride', '1830–1800 and 1775–1740'], ['IR', 'C≡N', '2260–2220'],
    ['IR', 'C≡C, alkyne', '2260–2100'], ['IR', '≡C–H', '3330–3270'], ['IR', 'O–H, alcohol or phenol (H-bonded)', '3550–3200'], ['IR', 'O–H, carboxylic acid', '3300–2500'],
    ['IR', 'C–H, alkane', '3000–2850'], ['IR', 'N–H, primary amine', '3500–3300'], ['IR', 'C=C, alkene', '1680–1620'], ['IR', 'C–O, alcohol', '1300–1000'],
    ['¹H NMR', 'R–CHO', '9.0–10.0'], ['¹H NMR', 'R–COOH', '10–13'], ['¹H NMR', 'Ar–H', '6.5–8.0'], ['¹H NMR', 'C=C–H, vinyl', '4.5–6.5'], ['¹H NMR', 'R–CH₃', '0.7–1.3'],
    ['¹³C NMR', 'C=O, ketone', '200–220'], ['¹³C NMR', 'C=O, aldehyde', '190–205'], ['¹³C NMR', 'C=O, ester', '165–175'], ['¹³C NMR', 'C=O, carboxylic acid', '170–185'],
    ['¹³C NMR', 'C≡C', '65–90'], ['¹³C NMR', 'Ar–C, aromatic', '110–160'], ['¹³C NMR', 'C≡N', '110–125'],
  ]) assert.equal(get(t, group)[2], range, `${t} ${group}`);
  const mid = (t, group) => ranges(get(t, group)[2])[0].reduce((a, b) => a + b) / 2;
  // Carbonyl stretch rises with the electron-withdrawing power of the attached group and falls with conjugation.
  const carbonyl = ['anhydride', 'acid chloride', 'ester', 'aldehyde', 'ketone', 'carboxylic acid', 'conjugated or aryl ketone', 'amide'].map((x) => mid('IR', `C=O, ${x}`));
  assert.deepEqual(carbonyl, [...carbonyl].sort((a, b) => b - a));
  const bonds = ['O–H, alcohol or phenol (free)', 'N–H, primary amine', 'C–H, alkane', 'C≡N', 'C=O, ketone', 'C=C, alkene', 'C–O, alcohol', 'C–Cl'].map((x) => mid('IR', x));
  assert.deepEqual(bonds, [...bonds].sort((a, b) => b - a), 'O–H > N–H > C–H > C≡N > C=O > C=C > C–O > C–Cl');
  const proton = ['R–CH₃', 'C=C–CH', 'H–C–C=O', 'H–C–O, alcohol', 'C=C–H, vinyl', 'Ar–H', 'R–CHO', 'R–COOH'].map((x) => mid('¹H NMR', x));
  assert.deepEqual(proton, [...proton].sort((a, b) => a - b), '¹H: alkyl < allylic < α-carbonyl < O–CH < vinyl < aromatic < aldehyde < acid');
  assert.ok(mid('¹H NMR', 'R–CH₂–I') < mid('¹H NMR', 'R–CH₂–Br') && mid('¹H NMR', 'R–CH₂–Br') < mid('¹H NMR', 'R–CH₂–Cl'), 'more electronegative halogen → larger shift');
  const carbon = ['R–CH₃', 'C–O, alcohol', 'C≡C', 'C=C, alkene', 'C=O, ester', 'C=O, carboxylic acid', 'C=O, aldehyde', 'C=O, ketone'].map((x) => mid('¹³C NMR', x));
  assert.deepEqual(carbon, [...carbon].sort((a, b) => a - b), '¹³C: alkyl < C–O < alkyne < alkene < ester < acid < aldehyde < ketone');
  assert.ok(mid('¹³C NMR', 'C–Br') < mid('¹³C NMR', 'C–Cl'), 'heavy-atom effect');
});

test('spectroscopy table: real compounds fall inside their ranges', () => {
  const rows = rowsOf('spectroscopy-correlation-tables');
  const inside = (t, group, value, what) => {
    const r = rows.find((x) => x[0] === t && x[1].startsWith(group));
    assert.ok(r, `${t} ${group}`);
    assert.ok(ranges(r[2]).some(([a, b]) => value >= a && value <= b), `${what}: ${value} not in ${group} ${r[2]}`);
  };
  // Measured values quoted in Silverstein, Pavia and SDBS-style spectra (CDCl₃ for NMR).
  const FACTS = [
    ['IR', 'C=O, ketone', 1715, 'acetone'], ['IR', 'C=O, ester', 1740, 'ethyl acetate'], ['IR', 'C=O, carboxylic acid', 1710, 'acetic acid dimer'],
    ['IR', 'C=O, aldehyde', 1730, 'acetaldehyde'], ['IR', 'C=O, acid chloride', 1800, 'acetyl chloride'], ['IR', 'C=O, anhydride', 1820, 'acetic anhydride'],
    ['IR', 'C=O, anhydride', 1750, 'acetic anhydride'], ['IR', 'C=O, conjugated or aryl ketone', 1685, 'acetophenone'], ['IR', 'C=O, conjugated or aryl ketone', 1665, 'benzophenone'],
    ['IR', 'C=O, amide', 1660, 'N-methylacetamide'], ['IR', 'C≡N', 2250, 'acetonitrile'], ['IR', 'C≡N', 2230, 'benzonitrile'], ['IR', 'C≡C, alkyne', 2120, '1-hexyne'],
    ['IR', '≡C–H', 3310, '1-hexyne'], ['IR', 'O–H, alcohol or phenol (H-bonded)', 3350, 'ethanol'], ['IR', 'O–H, alcohol or phenol (free)', 3630, 'dilute tert-butanol'],
    ['IR', 'O–H, carboxylic acid', 3000, 'acetic acid dimer'], ['IR', 'N–H, primary amine', 3380, 'butylamine'], ['IR', 'N–H, amide', 3180, 'acetamide'],
    ['IR', 'C–H, alkane', 2960, 'methyl asymmetric stretch'], ['IR', 'C–H, alkane', 2870, 'methyl symmetric stretch'], ['IR', 'C–H, aldehyde', 2720, 'aldehyde Fermi doublet'],
    ['IR', 'C–H, aldehyde', 2820, 'aldehyde Fermi doublet'], ['IR', '=C–H, alkene', 3080, '1-hexene'], ['IR', 'C=C, alkene', 1640, '1-hexene'], ['IR', 'C–H, aromatic', 3030, 'toluene'],
    ['IR', 'C=C, aromatic ring', 1500, 'toluene'], ['IR', 'N–O, nitro', 1520, 'nitrobenzene'], ['IR', 'N–O, nitro', 1345, 'nitrobenzene'], ['IR', 'S–H', 2570, 'ethanethiol'],
    ['IR', 'N=C=O', 2270, 'methyl isocyanate'], ['IR', 'S=O', 1050, 'DMSO'], ['IR', 'C–O, alcohol', 1240, 'ethyl acetate'], ['IR', 'C–F', 1220, 'fluorobenzene'],
    ['IR', 'C–Cl', 760, 'chloroform'], ['IR', 'C–Br', 560, 'bromoethane'], ['IR', 'C–I', 500, 'iodomethane'], ['IR', 'C–N', 1100, 'ethylamine'], ['IR', 'C=N', 1660, 'imine'],
    ['IR', 'COO⁻', 1580, 'sodium acetate'], ['IR', '=C–H bend', 990, '1-hexene'], ['IR', 'C–H bend, aromatic', 730, 'toluene'],
    ['¹H NMR', 'TMS', 0, 'TMS'], ['¹H NMR', 'R–CH₃', 0.86, 'ethane'], ['¹H NMR', 'R–CH₃', 1.22, 'ethanol CH₃'], ['¹H NMR', 'R–CH₂–R', 1.43, 'cyclohexane'],
    ['¹H NMR', 'R–CH₂–R', 1.26, 'hexane'], ['¹H NMR', 'C=C–CH', 1.72, 'propene CH₃'], ['¹H NMR', 'H–C–C=O', 2.17, 'acetone'], ['¹H NMR', 'H–C–C=O', 2.45, 'butanone CH₂'],
    ['¹H NMR', 'Ar–CH', 2.34, 'toluene CH₃'], ['¹H NMR', 'Ar–CH', 2.65, 'ethylbenzene CH₂'], ['¹H NMR', 'C≡C–H', 3.06, 'phenylacetylene'], ['¹H NMR', 'C≡C–H', 1.93, '1-hexyne'],
    ['¹H NMR', 'H–C–N', 2.53, 'triethylamine'], ['¹H NMR', 'R–CH₂–I', 3.2, 'iodoethane'], ['¹H NMR', 'R–CH₂–Br', 3.43, 'bromoethane'], ['¹H NMR', 'R–CH₂–Cl', 3.57, 'chloroethane'],
    ['¹H NMR', 'CH₃–O', 3.67, 'methyl acetate'], ['¹H NMR', 'CH₃–O', 3.8, 'anisole'], ['¹H NMR', 'H–C–O, alcohol', 3.69, 'ethanol CH₂'], ['¹H NMR', 'H–C–O, alcohol', 3.47, 'diethyl ether'],
    ['¹H NMR', 'H–C–O–C=O', 4.12, 'ethyl acetate'], ['¹H NMR', 'C=C–H, vinyl', 4.95, '1-hexene =CH₂'], ['¹H NMR', 'C=C–H, vinyl', 5.66, 'cyclohexene'],
    ['¹H NMR', 'Ar–H', 7.27, 'benzene'], ['¹H NMR', 'Ar–H', 7.2, 'toluene'], ['¹H NMR', 'R–CHO', 9.8, 'acetaldehyde'], ['¹H NMR', 'R–CHO', 10, 'benzaldehyde'],
    ['¹H NMR', 'R–COOH', 11.5, 'acetic acid'], ['¹H NMR', 'R–OH', 2.6, 'ethanol OH'], ['¹H NMR', 'Ar–OH', 4.8, 'phenol OH'], ['¹H NMR', 'R–CO–NH', 5.9, 'acetamide NH₂'],
    ['¹H NMR', 'R–NH₂', 3.6, 'aniline NH₂'],
    ['¹³C NMR', 'TMS', 0, 'TMS'], ['¹³C NMR', 'R–CH₃', 5.7, 'ethane'], ['¹³C NMR', 'R–CH₃', 15.9, 'propane CH₃'], ['¹³C NMR', 'R–CH₃', 14.1, 'hexane CH₃'],
    ['¹³C NMR', 'R–CH₂–R', 26.9, 'cyclohexane'], ['¹³C NMR', 'R–CH₂–R', 31.9, 'hexane CH₂'], ['¹³C NMR', 'R₃C–H', 25, 'isobutane CH'], ['¹³C NMR', 'CH₃–C=O', 30.6, 'acetone CH₃'],
    ['¹³C NMR', 'CH₃–C=O', 20.8, 'acetic acid CH₃'], ['¹³C NMR', 'Ar–CH₃', 21.4, 'toluene CH₃'], ['¹³C NMR', 'C–Br', 28.3, 'bromoethane CH₂'], ['¹³C NMR', 'C–Br', 10.2, 'bromomethane'],
    ['¹³C NMR', 'C–Cl', 39.9, 'chloroethane CH₂'], ['¹³C NMR', 'C–Cl', 25.6, 'chloromethane'], ['¹³C NMR', 'C–N', 28.3, 'methylamine'], ['¹³C NMR', 'C–N', 46.4, 'triethylamine CH₂'],
    ['¹³C NMR', 'C–O, alcohol or ether', 49.9, 'methanol'], ['¹³C NMR', 'C–O, alcohol or ether', 57.8, 'ethanol CH₂'], ['¹³C NMR', 'C–O, alcohol or ether', 65.9, 'diethyl ether CH₂'],
    ['¹³C NMR', 'C–O, alcohol or ether', 67.9, 'THF'], ['¹³C NMR', 'C–O, alcohol or ether', 69, 'tert-butanol'], ['¹³C NMR', 'CH₃–O', 51.5, 'methyl acetate OCH₃'], ['¹³C NMR', 'CH₃–O', 55, 'anisole OCH₃'],
    ['¹³C NMR', 'C≡C', 71.9, 'acetylene'], ['¹³C NMR', 'C≡C', 83.8, 'phenylacetylene'], ['¹³C NMR', '=CH₂', 114, '1-hexene'], ['¹³C NMR', 'C=C, alkene', 123.3, 'ethene'],
    ['¹³C NMR', 'C=C, alkene', 127.3, 'cyclohexene'], ['¹³C NMR', 'Ar–C, aromatic', 128.5, 'benzene'], ['¹³C NMR', 'C≡N', 117.7, 'acetonitrile'], ['¹³C NMR', 'C=O, ester', 170.7, 'ethyl acetate'],
    ['¹³C NMR', 'C=O, amide', 172.7, 'acetamide'], ['¹³C NMR', 'C=O, amide', 162.6, 'DMF'], ['¹³C NMR', 'C=O, acid chloride', 170.1, 'acetyl chloride'], ['¹³C NMR', 'C=O, acid chloride', 167, 'acetic anhydride'],
    ['¹³C NMR', 'C=O, carboxylic acid', 178.1, 'acetic acid'], ['¹³C NMR', 'C=O, carboxylic acid', 172.6, 'benzoic acid'], ['¹³C NMR', 'C=O, aldehyde', 199.6, 'acetaldehyde'],
    ['¹³C NMR', 'C=O, aldehyde', 192.3, 'benzaldehyde'], ['¹³C NMR', 'C=O, ketone', 206.7, 'acetone'], ['¹³C NMR', 'C=O, ketone', 211.8, 'cyclohexanone'],
  ];
  for (const [t, group, value, what] of FACTS) inside(t, group, value, what);
  assert.ok(FACTS.length >= 100);
});

test('spectroscopy table: Hooke\'s law puts each stretch in its IR window', () => {
  const rows = rowsOf('spectroscopy-correlation-tables');
  const C = 2.99792458e10; // cm/s
  const AMU = 1.66053907e-27; // kg
  const MASS = { H: 1.00783, C: 12, N: 14.00307, O: 15.99491, Cl: 34.96885 };
  // Bond, force constant in N/m (typical textbook values), table row.
  for (const [a, b, k, group] of [['O', 'H', 770, 'O–H, alcohol or phenol (free)'], ['N', 'H', 650, 'N–H, primary amine'], ['C', 'H', 480, 'C–H, alkane'], ['C', 'N', 1800, 'C≡N'],
    ['C', 'C', 1560, 'C≡C, alkyne'], ['C', 'O', 1200, 'C=O, ketone'], ['C', 'C', 960, 'C=C, alkene'], ['C', 'O', 500, 'C–O, alcohol'], ['C', 'Cl', 350, 'C–Cl']]) {
    const mu = ((MASS[a] * MASS[b]) / (MASS[a] + MASS[b])) * AMU;
    const wavenumber = Math.sqrt(k / mu) / (2 * Math.PI * C);
    const row = rows.find((r) => r[0] === 'IR' && r[1].startsWith(group));
    const [low, high] = ranges(row[2])[0];
    assert.ok(wavenumber >= low - 150 && wavenumber <= high + 150, `${group}: Hooke ${wavenumber.toFixed(0)} cm⁻¹ vs ${row[2]}`);
  }
});

// One-letter code, three-letter code, name, residue formula (C, H, N, O, S) and degeneracy, written out independently of the table.
const AMINO = [
  ['A', 'Ala', 'Alanine', 'C3H5NO', 4], ['R', 'Arg', 'Arginine', 'C6H12N4O', 6], ['N', 'Asn', 'Asparagine', 'C4H6N2O2', 2], ['D', 'Asp', 'Aspartic acid', 'C4H5NO3', 2],
  ['C', 'Cys', 'Cysteine', 'C3H5NOS', 2], ['Q', 'Gln', 'Glutamine', 'C5H8N2O2', 2], ['E', 'Glu', 'Glutamic acid', 'C5H7NO3', 2], ['G', 'Gly', 'Glycine', 'C2H3NO', 4],
  ['H', 'His', 'Histidine', 'C6H7N3O', 2], ['I', 'Ile', 'Isoleucine', 'C6H11NO', 3], ['L', 'Leu', 'Leucine', 'C6H11NO', 6], ['K', 'Lys', 'Lysine', 'C6H12N2O', 2],
  ['M', 'Met', 'Methionine', 'C5H9NOS', 1], ['F', 'Phe', 'Phenylalanine', 'C9H9NO', 2], ['P', 'Pro', 'Proline', 'C5H7NO', 4], ['S', 'Ser', 'Serine', 'C3H5NO2', 6],
  ['T', 'Thr', 'Threonine', 'C4H7NO2', 4], ['W', 'Trp', 'Tryptophan', 'C11H10N2O', 1], ['Y', 'Tyr', 'Tyrosine', 'C9H9NO2', 2], ['V', 'Val', 'Valine', 'C5H9NO', 4],
];
// Free amino acid pI, pKa1 (COOH), pKa2 (NH₃⁺) from the CRC Handbook, as an independent source for the Lehninger values in the table.
const CRC = { A: [6.01, 2.35, 9.87], C: [5.05, 1.92, 10.7], D: [2.85, 1.99, 9.9], E: [3.15, 2.1, 9.47], F: [5.49, 2.2, 9.31], G: [6.06, 2.35, 9.78], H: [7.6, 1.8, 9.33], I: [6.05, 2.32, 9.76], K: [9.6, 2.16, 9.06], L: [6.01, 2.33, 9.74],
  M: [5.74, 2.13, 9.28], N: [5.41, 2.14, 8.72], P: [6.3, 1.95, 10.64], Q: [5.65, 2.17, 9.13], R: [10.76, 1.82, 8.99], S: [5.68, 2.19, 9.21], T: [5.6, 2.09, 9.1], V: [6, 2.39, 9.74], W: [5.89, 2.46, 9.41], Y: [5.64, 2.2, 9.21] };

test('amino acid table: names, codes, classes and codons', () => {
  const rows = rowsOf('amino-acid-genetic-code-table');
  assert.equal(rows.length, 21);
  assert.deepEqual(rows.slice(0, 20).map((r) => [r[2], r[1], r[0]]), AMINO.map(([one, three, name]) => [one, three, name]));
  assert.deepEqual(rows.slice(0, 20).map((r) => r[1]), rows.slice(0, 20).map((r) => r[1]).sort(), 'alphabetical by three-letter code');
  assert.deepEqual(rows[20].slice(0, 3), ['Stop codons', 'Ter', '*']);
  const cls = Object.fromEntries(rows.slice(0, 20).map((r) => [r[2], r[3]]));
  const members = (c) => Object.keys(cls).filter((k) => cls[k] === c).sort().join('');
  assert.equal(members('Nonpolar, aliphatic'), 'AGILMPV');
  assert.equal(members('Aromatic'), 'FWY');
  assert.equal(members('Polar, uncharged'), 'CNQST');
  assert.equal(members('Positively charged'), 'HKR');
  assert.equal(members('Negatively charged'), 'DE');
  // Codons: 64 distinct, 61 sense + 3 stop, degeneracy as in the standard code (NCBI table 1).
  const codonOf = {};
  rows.forEach((r) => {
    const m = /^((?:[ACGU]{3} ?)+) \((\d+)\)$/.exec(r[8]);
    assert.ok(m, `${r[0]}: ${r[8]}`);
    const list = m[1].trim().split(' ');
    assert.equal(list.length, Number(m[2]), `${r[0]} count`);
    for (const c of list) {
      assert.ok(!(c in codonOf), `${c} listed twice`);
      codonOf[c] = r[2];
    }
  });
  assert.equal(Object.keys(codonOf).length, 64);
  assert.equal(rows.slice(0, 20).reduce((n, r) => n + Number(/\((\d+)\)$/.exec(r[8])[1]), 0), 61);
  for (const [one, , , , n] of AMINO) assert.equal(Object.values(codonOf).filter((x) => x === one).length, n, one);
  assert.deepEqual(Object.keys(codonOf).filter((c) => codonOf[c] === '*').sort(), ['UAA', 'UAG', 'UGA']);
  for (const [codon, aa] of [['AUG', 'M'], ['UGG', 'W'], ['UUU', 'F'], ['UUC', 'F'], ['GAA', 'E'], ['AAA', 'K'], ['CAU', 'H'], ['GGG', 'G'], ['AGA', 'R'], ['AUA', 'I'], ['UGA', '*'], ['UCA', 'S'], ['AGU', 'S']]) assert.equal(codonOf[codon], aa, codon);
  // Structure of the code: every first-two-base box is four-fold or split into pyrimidine and purine pairs.
  for (const box of ['UU', 'UC', 'UA', 'UG', 'CU', 'CC', 'CA', 'CG', 'AU', 'AC', 'AA', 'AG', 'GU', 'GC', 'GA', 'GG']) {
    const groups = {};
    for (const third of 'UCAG') groups[codonOf[box + third]] = (groups[codonOf[box + third]] ?? '') + third;
    for (const [aa, thirds] of Object.entries(groups)) assert.ok(['UCAG', 'UC', 'AG', 'UCA', 'U', 'C', 'A', 'G'].includes(thirds), `${box}N for ${aa}: ${thirds}`);
  }
  for (const box of ['CU', 'GU', 'UC', 'CC', 'AC', 'GC', 'CG', 'GG']) assert.equal(new Set([...'UCAG'].map((x) => codonOf[box + x])).size, 1, `${box}N is four-fold degenerate`);
  assert.match(tool('amino-acid-genetic-code-table').note, /AUG codes for Met and is the usual start codon/);
});

test('amino acid table: residue masses match the elemental formulas', () => {
  const rows = rowsOf('amino-acid-genetic-code-table');
  const ATOM = { C: 12.011, H: 1.008, N: 14.007, O: 15.999, S: 32.06 };
  const mass = (formula) => [...formula.matchAll(/([CHNOS])(\d*)/g)].reduce((s, [, el, n]) => s + ATOM[el] * Number(n || 1), 0);
  for (const [one, , , formula] of AMINO) close(rows.find((r) => r[2] === one)[4], mass(formula), 0.02);
  const masses = rows.slice(0, 20).map((r) => r[4]);
  assert.deepEqual([Math.round(Math.min(...masses)), Math.round(Math.max(...masses))], [57, 186], 'Gly lightest, Trp heaviest');
  assert.equal(rows.find((r) => r[2] === 'L')[4], rows.find((r) => r[2] === 'I')[4], 'Leu and Ile are isomers');
});

test('amino acid table: pKa, pI and hydropathy are consistent', () => {
  const rows = rowsOf('amino-acid-genetic-code-table').slice(0, 20);
  for (const r of rows) {
    const [one, pka, pi, kd] = [r[2], r[5], r[6], r[7]];
    const m = /^(\d+\.\d\d) \/ (\d+\.\d\d) \/ (\d+\.\d\d|—)$/.exec(pka);
    assert.ok(m, `${one}: ${pka}`);
    const [pk1, pk2, pkr] = [Number(m[1]), Number(m[2]), m[3] === '—' ? null : Number(m[3])];
    // pI is the mean of the two pKa values that flank the neutral zwitterion.
    const flank = 'DEC'.includes(one) ? [pk1, pkr] : 'KRH'.includes(one) ? [pk2, pkr] : [pk1, pk2];
    close(pi, (flank[0] + flank[1]) / 2, 0.011);
    assert.equal(pkr !== null, 'DECKRHY'.includes(one), `${one}: side-chain pKa`);
    assert.ok(pk1 > 1.5 && pk1 < 3 && pk2 > 8.5 && pk2 < 11.5, one);
    const [crcPi, crc1, crc2] = CRC[one];
    close(pi, crcPi, 0.3);
    close(pk1, crc1, 0.4);
    close(pk2, crc2, 0.55);
    if ('KRH'.includes(one)) assert.ok(pi > 7, one);
    else if ('DE'.includes(one)) assert.ok(pi < 4, one);
    else assert.ok(pi > 5 && pi < 6.5, one);
    assert.ok(Number.isFinite(kd), one);
  }
  const kd = Object.fromEntries(rows.map((r) => [r[2], r[7]]));
  assert.deepEqual(kd, { A: 1.8, R: -4.5, N: -3.5, D: -3.5, C: 2.5, Q: -3.5, E: -3.5, G: -0.4, H: -3.2, I: 4.5, L: 3.8, K: -3.9, M: 1.9, F: 2.8, P: -1.6, S: -0.8, T: -0.7, W: -0.9, Y: -1.3, V: 4.2 });
  assert.equal(Object.keys(kd).filter((k) => kd[k] > 0).sort().join(''), 'ACFILMV');
  assert.deepEqual([Math.max(...Object.values(kd)), Math.min(...Object.values(kd))], [4.5, -4.5]);
});

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
// "5.97 × 10²⁴" → 5.97e24
const parseMass = (cell) => {
  const m = /^(\d\.\d\d) × 10(⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/.exec(cell);
  assert.ok(m, `mass cell "${cell}" is not 3 significant figures`);
  return Number(`${m[1]}e${[...m[2]].map((c) => (c === '⁻' ? '-' : SUPER.indexOf(c))).join('')}`);
};

test('solar system table: planets in order, masses to 3 significant figures, consistent physics', () => {
  const rows = rowsOf('solar-system-data-table');
  assert.deepEqual(tool('solar-system-data-table').head, ['Body', 'Mass (kg)', 'Mean radius (km)', 'Density (g/cm³)', 'Gravity (m/s²)', 'Escape velocity (km/s)', 'Semi-major axis (AU)', 'Orbital period (yr)', 'Rotation period (h)', 'Axial tilt (°)']);
  const names = ['Sun', 'Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto (dwarf planet)'];
  assert.deepEqual(rows.map((r) => r[0]), names);
  const G = 6.6743e-11;
  const AU_KM = 149597870.7;
  const body = Object.fromEntries(rows.map((r) => [r[0], { mass: parseMass(r[1]), radius: r[2], density: r[3], g: r[4], esc: r[5], a: r[6], T: r[7], rot: r[8], tilt: r[9] }]));
  // NASA full-precision masses: the table must be these rounded to 3 significant figures.
  const NASA = { Sun: 1.9885e30, Mercury: 3.3011e23, Venus: 4.8675e24, Earth: 5.9722e24, Moon: 7.346e22, Mars: 6.4171e23, Jupiter: 1.89813e27, Saturn: 5.6832e26, Uranus: 8.6811e25, Neptune: 1.02409e26, 'Pluto (dwarf planet)': 1.303e22 };
  for (const n of names) assert.equal(body[n].mass, Number(NASA[n].toPrecision(3)), `${n} mass`);
  // The repo's own planet data (lib/science-planets.js) agrees on mass, radius, gravity and period.
  for (const b of BODIES) {
    const row = body[b.name.replace(' (dwarf)', ' (dwarf planet)')];
    rel(row.mass, b.mass, 0.006);
    rel(row.radius, b.radius, 0.001);
    rel(row.g, b.g, 0.01);
    if (b.year) rel(row.T, b.year, 0.001);
  }
  const planets = names.slice(1).filter((n) => n !== 'Moon');
  for (let i = 1; i < planets.length; i++) {
    assert.ok(body[planets[i]].a > body[planets[i - 1]].a, `${planets[i]}: semi-major axis must increase outward`);
    assert.ok(body[planets[i]].T > body[planets[i - 1]].T, `${planets[i]}: period must increase outward`);
  }
  for (const n of planets) {
    const { mass, radius, density, g, esc, a, T } = body[n];
    rel(T / a ** 1.5, 1, 0.01); // Kepler's third law: T² = a³ with T in years and a in AU
    const r = radius * 1000;
    rel(density, mass / ((4 / 3) * Math.PI * r ** 3) / 1000, 0.01);
    rel(esc, Math.sqrt((2 * G * mass) / r) / 1000, 0.025);
    rel(g, (G * mass) / r ** 2, 0.08);
  }
  const { Sun, Moon, Earth, Jupiter, Saturn, Venus, Uranus, Mercury } = body;
  rel(Sun.density, Sun.mass / ((4 / 3) * Math.PI * (Sun.radius * 1000) ** 3) / 1000, 0.01);
  rel(Sun.esc, Math.sqrt((2 * G * Sun.mass) / (Sun.radius * 1000)) / 1000, 0.01);
  rel(Sun.g, (G * Sun.mass) / (Sun.radius * 1000) ** 2, 0.01);
  rel(Moon.density, Moon.mass / ((4 / 3) * Math.PI * (Moon.radius * 1000) ** 3) / 1000, 0.01);
  rel(Moon.esc, Math.sqrt((2 * G * Moon.mass) / (Moon.radius * 1000)) / 1000, 0.025);
  // Moon: orbit around Earth, locked rotation.
  rel(Moon.a * AU_KM, 384400, 0.002);
  close(Moon.T * 365.25, 27.32, 0.05);
  close(Moon.rot / 24, 27.32, 0.05);
  assert.deepEqual([Sun.a, Sun.T], ['—', '—']);
  // Known facts: Earth is the densest planet, Saturn would float, Jupiter outweighs the other planets 2.5 times, the Sun holds 99.86% of the mass.
  assert.deepEqual(planets.slice(0, 8).sort((p, q) => body[q].density - body[p].density)[0], 'Earth');
  assert.ok(Saturn.density < 1 && Mercury.density < Earth.density && Venus.density < Mercury.density);
  const others = planets.slice(0, 8).filter((n) => n !== 'Jupiter').reduce((s, n) => s + body[n].mass, 0);
  close(Jupiter.mass / others, 2.5, 0.1);
  close((100 * Sun.mass) / (Sun.mass + others + Jupiter.mass), 99.86, 0.02);
  // Retrograde rotation goes with an axial tilt above 90°.
  for (const n of names) assert.equal(body[n].rot < 0, body[n].tilt > 90, `${n}: retrograde ⇔ tilt > 90°`);
  assert.deepEqual(names.filter((n) => body[n].rot < 0), ['Venus', 'Uranus', 'Pluto (dwarf planet)']);
  assert.ok(Uranus.tilt > 90 && Jupiter.rot < Earth.rot && Jupiter.rot === Math.min(...planets.map((n) => body[n].rot).filter((x) => x > 0)));
  assert.deepEqual([Earth.a, Earth.T, Earth.radius, Earth.g, Earth.esc, Earth.tilt], [1, 1, 6371, 9.81, 11.2, 23.4]);
  assert.match(tool('solar-system-data-table').note, /NASA/);
});

test('geologic time scale: monotonic, rounded ages with the hierarchy intact', () => {
  const t = tool('geologic-time-scale');
  const rows = rowsOf('geologic-time-scale');
  assert.deepEqual(t.head, ['Eon', 'Era', 'Period', 'Epoch', 'Start (Ma)', 'End (Ma)', 'Key events']);
  assert.ok(rows.length >= 24 && rows.length <= 30, `${rows.length} rows`);
  assert.equal(rows[0][5], 0, 'the youngest unit ends today');
  rows.forEach((r, i) => {
    assert.ok(r[4] > r[5], `${r[2]}: start must be older than end`);
    if (i) {
      assert.ok(r[4] > rows[i - 1][4], `${r[1]}/${r[2]}: start ages must increase down the table`);
      assert.equal(r[5], rows[i - 1][4], `${r[1]}/${r[2]}: ends where the younger unit starts`);
    }
    assert.ok(r[4] >= 10 ? Number.isInteger(r[4]) : Math.round(r[4] * 100) === r[4] * 100, `${r[2]}: ${r[4]} is not rounded`);
    assert.ok(r[6].length > 15);
  });
  // Hierarchy written out independently: eon → era → periods (youngest first).
  const TREE = [
    ['Phanerozoic', 'Cenozoic', ['Quaternary', 'Quaternary', 'Neogene', 'Neogene', 'Paleogene', 'Paleogene', 'Paleogene'], ['Holocene', 'Pleistocene', 'Pliocene', 'Miocene', 'Oligocene', 'Eocene', 'Paleocene']],
    ['Phanerozoic', 'Mesozoic', ['Cretaceous', 'Jurassic', 'Triassic']],
    ['Phanerozoic', 'Paleozoic', ['Permian', 'Carboniferous', 'Devonian', 'Silurian', 'Ordovician', 'Cambrian']],
    ['Proterozoic', 'Neoproterozoic', ['Ediacaran', 'Cryogenian', 'Tonian']],
    ['Proterozoic', 'Mesoproterozoic', ['—']], ['Proterozoic', 'Paleoproterozoic', ['—']],
    ['Archean', 'Neoarchean', ['—']], ['Archean', 'Mesoarchean', ['—']], ['Archean', 'Paleoarchean', ['—']], ['Archean', 'Eoarchean', ['—']],
    ['Hadean', '—', ['—']],
  ];
  assert.deepEqual(rows.map((r) => [r[0], r[1], r[2]]), TREE.flatMap(([eon, era, periods]) => periods.map((p) => [eon, era, p])));
  assert.deepEqual(rows.slice(0, 7).map((r) => r[3]), TREE[0][3]);
  assert.ok(rows.slice(7).every((r) => r[3] === '—'));
  // Boundary ages (ICS chart v2024/12) rounded the way the table states.
  const ICS = { Holocene: 0.0117, Pleistocene: 2.58, Pliocene: 5.333, Miocene: 23.04, Oligocene: 33.9, Eocene: 56, Paleocene: 66, Cretaceous: 143.1, Jurassic: 201.4, Triassic: 251.902, Permian: 298.9, Carboniferous: 358.86,
    Devonian: 419.62, Silurian: 443.1, Ordovician: 486.85, Cambrian: 538.8, Ediacaran: 635, Cryogenian: 720, Tonian: 1000 };
  const start = (name) => rows.find((r) => r[3] === name || r[2] === name)[4];
  for (const [name, age] of Object.entries(ICS)) assert.equal(start(name), age < 10 ? Number(age.toFixed(2)) : Math.round(age), name);
  // An older chart (ICS 2013) as a second source: boundaries have moved by at most about 2 Ma.
  const OLD = { Cretaceous: 145, Jurassic: 201.3, Triassic: 252.2, Permian: 298.9, Carboniferous: 358.9, Devonian: 419.2, Silurian: 443.4, Ordovician: 485.4, Cambrian: 541, Paleocene: 66, Eocene: 56, Oligocene: 33.9, Miocene: 23.03, Pliocene: 5.333, Pleistocene: 2.58 };
  for (const [name, age] of Object.entries(OLD)) close(start(name), age, 2.5);
  for (const [name, age] of Object.entries({ Mesoproterozoic: 1600, Paleoproterozoic: 2500, Neoarchean: 2800, Mesoarchean: 3200, Paleoarchean: 3600, Eoarchean: 4000 })) assert.equal(rows.find((r) => r[1] === name)[4], age, name);
  close(rows.at(-1)[4], 4540, 30); // Earth is 4.54 ± 0.05 billion years old
  // Era lengths: Cenozoic 66 Ma, Mesozoic 186 Ma, Paleozoic 287 Ma, Phanerozoic 539 Ma.
  const eraStart = (era) => Math.max(...rows.filter((r) => r[1] === era).map((r) => r[4]));
  assert.deepEqual(['Cenozoic', 'Mesozoic', 'Paleozoic'].map(eraStart), [66, 252, 539]);
  assert.deepEqual([66, 252 - 66, 539 - 252, 539], [66, 186, 287, 539]);
  const events = Object.fromEntries(rows.map((r) => [[r[3], r[2], r[1], r[0]].find((x) => x !== '—'), r[6]]));
  assert.match(events.Cambrian, /explosion/);
  assert.match(events.Cretaceous, /mass extinction/);
  assert.match(events.Permian, /largest mass extinction/);
  assert.match(events.Triassic, /first dinosaurs/i);
  assert.match(events.Cryogenian, /Snowball Earth/);
  assert.match(events.Paleoproterozoic, /Great Oxidation/);
  assert.match(events.Hadean, /Earth forms/);
  assert.match(t.note, /^Approximate boundary ages.*ICS International Chronostratigraphic Chart \(v20\d\d\/\d\d\).*revises/);
});

const sec = (x) => 1 / Math.cos(x);
const csc = (x) => 1 / Math.sin(x);
const cot = (x) => 1 / Math.tan(x);
const slope = (f, x) => (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;
const simpson = (f, a, b, n = 2000) => {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
};
const same = (a, b, what, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

// [f(x) as printed, result as printed, f, expected derivative, test points]; constants: a = 3 for aˣ, n = 2.5.
const DERIVATIVES = [
  ['c (constant)', '0', () => 5, () => 0, [1.3]], ['xⁿ', 'n xⁿ⁻¹', (x) => x ** 2.5, (x) => 2.5 * x ** 1.5, [1.9]], ['√x', '1/(2√x)', Math.sqrt, (x) => 1 / (2 * Math.sqrt(x)), [2.3]],
  ['1/x', '−1/x²', (x) => 1 / x, (x) => -1 / x ** 2, [1.7, -1.7]], ['eˣ', 'eˣ', Math.exp, Math.exp, [0.4]], ['aˣ', 'aˣ ln a', (x) => 3 ** x, (x) => 3 ** x * Math.log(3), [1.1]],
  ['xˣ', 'xˣ (1 + ln x)', (x) => x ** x, (x) => x ** x * (1 + Math.log(x)), [1.6]], ['ln x', '1/x', Math.log, (x) => 1 / x, [2.2]],
  ['ln|x|', '1/x', (x) => Math.log(Math.abs(x)), (x) => 1 / x, [2.1, -2.1]], ['logₐx', '1/(x ln a)', (x) => Math.log(x) / Math.log(3), (x) => 1 / (x * Math.log(3)), [2.7]],
  ['sin x', 'cos x', Math.sin, Math.cos, [0.9]], ['cos x', '−sin x', Math.cos, (x) => -Math.sin(x), [0.9]], ['tan x', 'sec²x', Math.tan, (x) => sec(x) ** 2, [0.6]],
  ['cot x', '−cosec²x', cot, (x) => -(csc(x) ** 2), [0.8]], ['sec x', 'sec x tan x', sec, (x) => sec(x) * Math.tan(x), [0.6]], ['cosec x (csc x)', '−cosec x cot x', csc, (x) => -csc(x) * cot(x), [0.8]],
  ['sin⁻¹x (arcsin x)', '1/√(1 − x²)', Math.asin, (x) => 1 / Math.sqrt(1 - x * x), [0.35, -0.35]], ['cos⁻¹x (arccos x)', '−1/√(1 − x²)', Math.acos, (x) => -1 / Math.sqrt(1 - x * x), [0.35, -0.35]],
  ['tan⁻¹x (arctan x)', '1/(1 + x²)', Math.atan, (x) => 1 / (1 + x * x), [0.7, -0.7]], ['cot⁻¹x (arccot x)', '−1/(1 + x²)', (x) => Math.PI / 2 - Math.atan(x), (x) => -1 / (1 + x * x), [0.7, -0.7]],
  ['sec⁻¹x (arcsec x)', '1/(|x|√(x² − 1))', (x) => Math.acos(1 / x), (x) => 1 / (Math.abs(x) * Math.sqrt(x * x - 1)), [2.4, -2.4]],
  ['cosec⁻¹x (arccsc x)', '−1/(|x|√(x² − 1))', (x) => Math.asin(1 / x), (x) => -1 / (Math.abs(x) * Math.sqrt(x * x - 1)), [2.4, -2.4]],
  ['sinh x', 'cosh x', Math.sinh, Math.cosh, [0.6]], ['cosh x', 'sinh x', Math.cosh, Math.sinh, [0.6]], ['tanh x', 'sech²x', Math.tanh, (x) => 1 / Math.cosh(x) ** 2, [0.6]],
  ['sinh⁻¹x (arsinh x)', '1/√(x² + 1)', Math.asinh, (x) => 1 / Math.sqrt(x * x + 1), [0.8]], ['cosh⁻¹x (arcosh x)', '1/√(x² − 1)', Math.acosh, (x) => 1 / Math.sqrt(x * x - 1), [1.9]],
  ['tanh⁻¹x (artanh x)', '1/(1 − x²)', Math.atanh, (x) => 1 / (1 - x * x), [0.4, -0.4]],
];
// [integrand, antiderivative as printed, F, integrand function, test points, optional second printed form]; constants: a = 2, b = 3, n = 2.5.
const INTEGRALS = [
  ['xⁿ', 'xⁿ⁺¹/(n + 1) + C', (x) => x ** 3.5 / 3.5, (x) => x ** 2.5, [1.9]], ['1/x', 'ln|x| + C', (x) => Math.log(Math.abs(x)), (x) => 1 / x, [2.2, -2.2]], ['eˣ', 'eˣ + C', Math.exp, Math.exp, [0.4]],
  ['aˣ', 'aˣ/ln a + C', (x) => 3 ** x / Math.log(3), (x) => 3 ** x, [1.1]], ['ln x', 'x ln x − x + C', (x) => x * Math.log(x) - x, Math.log, [2.2]],
  ['sin x', '−cos x + C', (x) => -Math.cos(x), Math.sin, [0.9]], ['cos x', 'sin x + C', Math.sin, Math.cos, [0.9]],
  ['tan x', '−ln|cos x| + C = ln|sec x| + C', (x) => -Math.log(Math.abs(Math.cos(x))), Math.tan, [0.6, 2.2], (x) => Math.log(Math.abs(sec(x)))],
  ['cot x', 'ln|sin x| + C', (x) => Math.log(Math.abs(Math.sin(x))), cot, [0.8]], ['sec x', 'ln|sec x + tan x| + C', (x) => Math.log(Math.abs(sec(x) + Math.tan(x))), sec, [0.6]],
  ['cosec x', 'ln|cosec x − cot x| + C = −ln|cosec x + cot x| + C', (x) => Math.log(Math.abs(csc(x) - cot(x))), csc, [0.8, 2.4], (x) => -Math.log(Math.abs(csc(x) + cot(x)))],
  ['sec²x', 'tan x + C', Math.tan, (x) => sec(x) ** 2, [0.6]], ['cosec²x', '−cot x + C', (x) => -cot(x), (x) => csc(x) ** 2, [0.8]],
  ['sec x tan x', 'sec x + C', sec, (x) => sec(x) * Math.tan(x), [0.6]], ['cosec x cot x', '−cosec x + C', (x) => -csc(x), (x) => csc(x) * cot(x), [0.8]],
  ['sin²x', 'x/2 − sin 2x/4 + C', (x) => x / 2 - Math.sin(2 * x) / 4, (x) => Math.sin(x) ** 2, [0.9]], ['cos²x', 'x/2 + sin 2x/4 + C', (x) => x / 2 + Math.sin(2 * x) / 4, (x) => Math.cos(x) ** 2, [0.9]],
  ['tan²x', 'tan x − x + C', (x) => Math.tan(x) - x, (x) => Math.tan(x) ** 2, [0.6]],
  ['sec³x', '½ sec x tan x + ½ ln|sec x + tan x| + C', (x) => 0.5 * sec(x) * Math.tan(x) + 0.5 * Math.log(Math.abs(sec(x) + Math.tan(x))), (x) => sec(x) ** 3, [0.6]],
  ['sinh x', 'cosh x + C', Math.cosh, Math.sinh, [0.6]], ['cosh x', 'sinh x + C', Math.sinh, Math.cosh, [0.6]], ['sech²x', 'tanh x + C', Math.tanh, (x) => 1 / Math.cosh(x) ** 2, [0.6]],
  ['1/(ax + b)', '(1/a) ln|ax + b| + C', (x) => Math.log(Math.abs(2 * x + 3)) / 2, (x) => 1 / (2 * x + 3), [1.4, -3]],
  ['(ax + b)ⁿ', '(ax + b)ⁿ⁺¹/[a(n + 1)] + C', (x) => (2 * x + 3) ** 3.5 / (2 * 3.5), (x) => (2 * x + 3) ** 2.5, [1.4]],
  ['1/(x² + a²)', '(1/a) tan⁻¹(x/a) + C', (x) => Math.atan(x / 2) / 2, (x) => 1 / (x * x + 4), [1.3, -1.3]],
  ['1/(x² − a²)', '(1/2a) ln|(x − a)/(x + a)| + C', (x) => Math.log(Math.abs((x - 2) / (x + 2))) / 4, (x) => 1 / (x * x - 4), [3.4, -3.4, 0.7]],
  ['1/(a² − x²)', '(1/2a) ln|(a + x)/(a − x)| + C', (x) => Math.log(Math.abs((2 + x) / (2 - x))) / 4, (x) => 1 / (4 - x * x), [1.1, -1.1, 3.2]],
  ['1/√(a² − x²)', 'sin⁻¹(x/a) + C', (x) => Math.asin(x / 2), (x) => 1 / Math.sqrt(4 - x * x), [1.2, -1.2]],
  ['1/√(x² + a²)', 'ln|x + √(x² + a²)| + C', (x) => Math.log(Math.abs(x + Math.sqrt(x * x + 4))), (x) => 1 / Math.sqrt(x * x + 4), [1.2, -1.2]],
  ['1/√(x² − a²)', 'ln|x + √(x² − a²)| + C', (x) => Math.log(Math.abs(x + Math.sqrt(x * x - 4))), (x) => 1 / Math.sqrt(x * x - 4), [3.1]],
  ['1/(x√(x² − a²))', '(1/a) sec⁻¹(|x|/a) + C', (x) => Math.acos(2 / Math.abs(x)) / 2, (x) => 1 / (x * Math.sqrt(x * x - 4)), [3.3]],
  ['√(a² − x²)', '(x/2)√(a² − x²) + (a²/2) sin⁻¹(x/a) + C', (x) => (x / 2) * Math.sqrt(4 - x * x) + 2 * Math.asin(x / 2), (x) => Math.sqrt(4 - x * x), [1.2, -1.2]],
  ['√(x² + a²)', '(x/2)√(x² + a²) + (a²/2) ln|x + √(x² + a²)| + C', (x) => (x / 2) * Math.sqrt(x * x + 4) + 2 * Math.log(Math.abs(x + Math.sqrt(x * x + 4))), (x) => Math.sqrt(x * x + 4), [1.2, -1.2]],
  ['√(x² − a²)', '(x/2)√(x² − a²) − (a²/2) ln|x + √(x² − a²)| + C', (x) => (x / 2) * Math.sqrt(x * x - 4) - 2 * Math.log(Math.abs(x + Math.sqrt(x * x - 4))), (x) => Math.sqrt(x * x - 4), [3.1]],
  ['eᵃˣ sin bx', 'eᵃˣ (a sin bx − b cos bx)/(a² + b²) + C', (x) => (Math.exp(2 * x) * (2 * Math.sin(3 * x) - 3 * Math.cos(3 * x))) / 13, (x) => Math.exp(2 * x) * Math.sin(3 * x), [0.5]],
  ['eᵃˣ cos bx', 'eᵃˣ (a cos bx + b sin bx)/(a² + b²) + C', (x) => (Math.exp(2 * x) * (2 * Math.cos(3 * x) + 3 * Math.sin(3 * x))) / 13, (x) => Math.exp(2 * x) * Math.cos(3 * x), [0.5]],
  ['x eˣ', '(x − 1) eˣ + C', (x) => (x - 1) * Math.exp(x), (x) => x * Math.exp(x), [0.8]], ['x sin x', 'sin x − x cos x + C', (x) => Math.sin(x) - x * Math.cos(x), (x) => x * Math.sin(x), [0.8]],
  ['x cos x', 'cos x + x sin x + C', (x) => Math.cos(x) + x * Math.sin(x), (x) => x * Math.cos(x), [0.8]], ['sin⁻¹x', 'x sin⁻¹x + √(1 − x²) + C', (x) => x * Math.asin(x) + Math.sqrt(1 - x * x), Math.asin, [0.4, -0.4]],
  ['tan⁻¹x', 'x tan⁻¹x − ½ ln(1 + x²) + C', (x) => x * Math.atan(x) - 0.5 * Math.log(1 + x * x), Math.atan, [0.7, -0.7]],
  ['f′(x)/f(x)', 'ln|f(x)| + C', (x) => Math.log(Math.abs(x * x - 1)), (x) => (2 * x) / (x * x - 1), [0.9, 2.5]],
  ['eˣ [f(x) + f′(x)]', 'eˣ f(x) + C', (x) => Math.exp(x) * x * x, (x) => Math.exp(x) * (x * x + 2 * x), [0.7]],
];

test('calculus table: shape and balanced brackets', () => {
  const rows = rowsOf('calculus-reference-table');
  assert.ok(rows.length >= 110 && rows.length <= 125, `${rows.length} rows`);
  const count = {};
  for (const r of rows) count[r[0]] = (count[r[0]] ?? 0) + 1;
  assert.deepEqual(Object.keys(count).sort(), ['Derivative', 'Derivative rule', 'Integral', 'Integral rule', 'Limit', 'Series']);
  assert.equal(new Set(rows.map((r) => `${r[0]}|${r[1]}`)).size, rows.length, 'duplicate type and f(x)');
  for (const [type, f, result] of rows) {
    assert.ok(f && result, `${type}: empty cell`);
    for (const s of [f, result]) {
      for (const [open, close_] of ['()', '[]']) assert.equal(s.split(open).length, s.split(close_).length, `${open}${close_} unbalanced in ${s}`);
      assert.equal(s.split('|').length % 2, 1, `absolute-value bars unbalanced in ${s}`);
    }
    if (type === 'Integral') assert.match(result, /\+ C$/, `${f}: integrals end in + C`);
  }
  assert.ok(count.Derivative >= 25 && count.Integral >= 40 && count.Series >= 15 && count.Limit >= 18, JSON.stringify(count));
});

test('calculus table: every derivative and integral row is numerically correct', () => {
  const rows = rowsOf('calculus-reference-table');
  const find = (type, f) => {
    const r = rows.find((x) => x[0] === type && x[1] === f);
    assert.ok(r, `${type} row "${f}" missing`);
    return r;
  };
  for (const [f, result, fn, df, points] of DERIVATIVES) {
    assert.equal(find('Derivative', f)[2], result, f);
    for (const x of points) same(slope(fn, x), df(x), `d/dx ${f} at ${x}`, 1e-5);
  }
  for (const [f, result, F, fn, points, F2] of INTEGRALS) {
    assert.equal(find('Integral', f)[2], result, f);
    for (const x of points) {
      same(slope(F, x), fn(x), `∫ ${f} dx at ${x}`, 1e-5);
      if (F2) same(slope(F2, x), fn(x), `∫ ${f} dx (second form) at ${x}`, 1e-5);
    }
  }
  const covered = (type, list) => assert.deepEqual(rows.filter((r) => r[0] === type).map((r) => r[1]).sort(), list.map((x) => x[0]).sort(), `${type} rows not all verified`);
  covered('Derivative', DERIVATIVES);
  covered('Integral', INTEGRALS);
});

// [f(x), series as printed, conditions as printed, f, displayed coefficients of x⁰…xᴷ, power and coefficient of the first omitted non-zero term]
const SERIES = [
  ['eˣ', '1 + x + x²/2! + x³/3! + … = Σ xⁿ/n!', 'All x (R = ∞)', Math.exp, [1, 1, 1 / 2, 1 / 6], [4, 1 / 24]],
  ['sin x', 'x − x³/3! + x⁵/5! − … = Σ (−1)ⁿ x²ⁿ⁺¹/(2n + 1)!', 'All x (R = ∞)', Math.sin, [0, 1, 0, -1 / 6, 0, 1 / 120], [7, -1 / 5040]],
  ['cos x', '1 − x²/2! + x⁴/4! − … = Σ (−1)ⁿ x²ⁿ/(2n)!', 'All x (R = ∞)', Math.cos, [1, 0, -1 / 2, 0, 1 / 24], [6, -1 / 720]],
  ['sinh x', 'x + x³/3! + x⁵/5! + …', 'All x (R = ∞)', Math.sinh, [0, 1, 0, 1 / 6, 0, 1 / 120], [7, 1 / 5040]],
  ['cosh x', '1 + x²/2! + x⁴/4! + …', 'All x (R = ∞)', Math.cosh, [1, 0, 1 / 2, 0, 1 / 24], [6, 1 / 720]],
  ['tan x', 'x + x³/3 + 2x⁵/15 + 17x⁷/315 + …', '|x| < π/2', Math.tan, [0, 1, 0, 1 / 3, 0, 2 / 15, 0, 17 / 315], [9, 62 / 2835]],
  ['ln(1 + x)', 'x − x²/2 + x³/3 − … = Σ (−1)ⁿ⁺¹ xⁿ/n', '−1 < x ≤ 1 (R = 1)', (x) => Math.log(1 + x), [0, 1, -1 / 2, 1 / 3], [4, -1 / 4]],
  ['ln(1 − x)', '−x − x²/2 − x³/3 − …', '−1 ≤ x < 1 (R = 1)', (x) => Math.log(1 - x), [0, -1, -1 / 2, -1 / 3], [4, -1 / 4]],
  ['ln[(1 + x)/(1 − x)]', '2(x + x³/3 + x⁵/5 + …)', '|x| < 1 (R = 1)', (x) => Math.log((1 + x) / (1 - x)), [0, 2, 0, 2 / 3, 0, 2 / 5], [7, 2 / 7]],
  ['tan⁻¹x (arctan x)', 'x − x³/3 + x⁵/5 − … = Σ (−1)ⁿ x²ⁿ⁺¹/(2n + 1)', '|x| ≤ 1 (R = 1)', Math.atan, [0, 1, 0, -1 / 3, 0, 1 / 5], [7, -1 / 7]],
  ['sin⁻¹x (arcsin x)', 'x + x³/6 + 3x⁵/40 + 5x⁷/112 + …', '|x| ≤ 1 (R = 1)', Math.asin, [0, 1, 0, 1 / 6, 0, 3 / 40, 0, 5 / 112], [9, 35 / 1152]],
  ['(1 + x)ⁿ', '1 + nx + n(n − 1)x²/2! + n(n − 1)(n − 2)x³/3! + …', '|x| < 1 (R = 1); ends if n is a whole number', (x) => (1 + x) ** 2.5, [1, 2.5, (2.5 * 1.5) / 2, (2.5 * 1.5 * 0.5) / 6], [4, (2.5 * 1.5 * 0.5 * -0.5) / 24]],
  ['√(1 + x)', '1 + x/2 − x²/8 + x³/16 − 5x⁴/128 + …', '|x| ≤ 1', (x) => Math.sqrt(1 + x), [1, 1 / 2, -1 / 8, 1 / 16, -5 / 128], [5, 7 / 256]],
  ['1/√(1 − x)', '1 + x/2 + 3x²/8 + 5x³/16 + …', '|x| < 1', (x) => 1 / Math.sqrt(1 - x), [1, 1 / 2, 3 / 8, 5 / 16], [4, 35 / 128]],
  ['1/(1 − x)', '1 + x + x² + x³ + …', '|x| < 1 (R = 1)', (x) => 1 / (1 - x), [1, 1, 1, 1], [4, 1]],
  ['1/(1 + x)', '1 − x + x² − x³ + …', '|x| < 1 (R = 1)', (x) => 1 / (1 + x), [1, -1, 1, -1], [4, 1]],
  ['1/(1 − x)²', '1 + 2x + 3x² + 4x³ + …', '|x| < 1 (R = 1)', (x) => 1 / (1 - x) ** 2, [1, 2, 3, 4], [4, 5]],
];
// [limit as printed, result as printed, function, expected value, point where it is evaluated]; constants: a = 3 for (aˣ − 1)/x, a = 2 in (1 + a/x)ˣ, n = 2.5, p = 0.5.
const LIMITS = [
  ['lim (x→0) sin x / x', '1', (x) => Math.sin(x) / x, 1, 1e-4], ['lim (x→0) tan x / x', '1', (x) => Math.tan(x) / x, 1, 1e-4],
  ['lim (x→0) (1 − cos x) / x²', '1/2', (x) => (1 - Math.cos(x)) / x ** 2, 0.5, 1e-3], ['lim (x→0) sin⁻¹x / x', '1', (x) => Math.asin(x) / x, 1, 1e-4],
  ['lim (x→0) tan⁻¹x / x', '1', (x) => Math.atan(x) / x, 1, 1e-4], ['lim (x→0) (eˣ − 1) / x', '1', (x) => (Math.exp(x) - 1) / x, 1, 1e-5],
  ['lim (x→0) (aˣ − 1) / x', 'ln a', (x) => (3 ** x - 1) / x, Math.log(3), 1e-5], ['lim (x→0) ln(1 + x) / x', '1', (x) => Math.log(1 + x) / x, 1, 1e-5],
  ['lim (x→0) (1 + x)^(1/x)', 'e', (x) => (1 + x) ** (1 / x), Math.E, 1e-6], ['lim (n→∞) (1 + 1/n)ⁿ', 'e', (n) => (1 + 1 / n) ** n, Math.E, 1e8],
  ['lim (x→∞) (1 + a/x)ˣ', 'eᵃ', (x) => (1 + 2 / x) ** x, Math.exp(2), 1e8], ['lim (x→a) (xⁿ − aⁿ) / (x − a)', 'n aⁿ⁻¹', (x) => (x ** 2.5 - 1.7 ** 2.5) / (x - 1.7), 2.5 * 1.7 ** 1.5, 1.7 + 1e-6],
  ['lim (x→0) [(1 + x)ⁿ − 1] / x', 'n', (x) => ((1 + x) ** 2.5 - 1) / x, 2.5, 1e-6], ['lim (x→0) (eˣ − 1 − x) / x²', '1/2', (x) => (Math.exp(x) - 1 - x) / x ** 2, 0.5, 1e-3],
  ['lim (x→0) (sin x − x) / x³', '−1/6', (x) => (Math.sin(x) - x) / x ** 3, -1 / 6, 1e-2], ['lim (x→0) (tan x − x) / x³', '1/3', (x) => (Math.tan(x) - x) / x ** 3, 1 / 3, 1e-2],
  ['lim (x→∞) xⁿ / eˣ', '0', (x) => x ** 3 / Math.exp(x), 0, 200], ['lim (x→∞) (ln x) / xᵖ', '0', (x) => Math.log(x) / x ** 0.5, 0, 1e14],
  ['lim (x→0⁺) xᵖ ln x', '0', (x) => x ** 0.5 * Math.log(x), 0, 1e-14], ['lim (x→∞) x^(1/x)', '1', (x) => x ** (1 / x), 1, 1e10],
];

test('calculus table: Maclaurin series match their functions and state the right radius', () => {
  const rows = rowsOf('calculus-reference-table').filter((r) => r[0] === 'Series');
  assert.deepEqual(rows.map((r) => r[1]).sort(), SERIES.map((s) => s[0]).sort());
  const x = 0.05;
  for (const [f, text, conditions, fn, coefficients, [power, next]] of SERIES) {
    const row = rows.find((r) => r[1] === f);
    assert.deepEqual([row[2], row[3]], [text, conditions], f);
    // The printed terms leave a remainder of order x^power: its coefficient must be the next true Taylor coefficient.
    const polynomial = coefficients.reduce((s, c, k) => s + c * x ** k, 0);
    const ratio = (fn(x) - polynomial) / x ** power;
    assert.ok(Math.abs(ratio - next) <= 0.15 * Math.abs(next), `${f}: remainder/x^${power} = ${ratio}, expected ${next}`);
  }
  // Radius of convergence: whole-line series versus singularities at ±1 or ±π/2.
  const R = (f) => rows.find((r) => r[1] === f)[3];
  for (const f of ['eˣ', 'sin x', 'cos x', 'sinh x', 'cosh x']) assert.ok(R(f).includes('R = ∞'), f);
  for (const f of ['ln(1 + x)', 'ln(1 − x)', 'tan⁻¹x (arctan x)', 'sin⁻¹x (arcsin x)', '1/(1 − x)', '1/(1 + x)', '1/(1 − x)²', '(1 + x)ⁿ']) assert.ok(R(f).includes('1'), f);
  assert.ok(R('tan x').includes('π/2'));
  // Alternating harmonic and Leibniz series converge at x = 1 (that is why the end points are included).
  const partial = (term, n) => Array.from({ length: n }, (_, k) => term(k + 1)).reduce((s, t) => s + t, 0);
  close(partial((k) => (-1) ** (k + 1) / k, 200000), Math.LN2, 1e-5);
  close(partial((k) => (-1) ** (k + 1) / (2 * k - 1), 200000), Math.PI / 4, 1e-5);
});

test('calculus table: standard limits evaluate to the printed values', () => {
  const rows = rowsOf('calculus-reference-table').filter((r) => r[0] === 'Limit');
  assert.deepEqual(rows.map((r) => r[1]).sort(), LIMITS.map((l) => l[0]).sort());
  for (const [f, result, fn, value, at] of LIMITS) {
    assert.equal(rows.find((r) => r[1] === f)[2], result, f);
    close(fn(at), value, 1e-3 * Math.max(1, Math.abs(value)));
  }
});

test('calculus table: differentiation and integration rules hold', () => {
  const rows = rowsOf('calculus-reference-table');
  const rule = (type) => rows.filter((r) => r[0] === type).map((r) => r.slice(1, 3));
  assert.deepEqual(rule('Derivative rule'), [['u ± v', 'u′ ± v′'], ['c·u', 'c·u′'], ['u·v', 'u′v + uv′'], ['u/v', '(u′v − uv′)/v²'], ['f(g(x))', 'f′(g(x))·g′(x)'], ['x = x(t), y = y(t)', 'dy/dx = (dy/dt)/(dx/dt)']]);
  assert.deepEqual(rule('Integral rule'), [['u·v′', 'uv − ∫u′v dx'], ['f(g(x))·g′(x)', '∫f(u) du with u = g(x)'], ['∫ₐᵇ f(x) dx', 'F(b) − F(a)'], ['∫₋ₐᵃ f(x) dx', '2∫₀ᵃ f(x) dx, or 0'], ['∫₀ᵃ f(x) dx', '∫₀ᵃ f(a − x) dx']]);
  const [u, du, v, dv, x] = [Math.sin, Math.cos, (t) => t * t + 1, (t) => 2 * t, 0.9];
  same(slope((t) => u(t) * v(t), x), du(x) * v(x) + u(x) * dv(x), 'product rule');
  same(slope((t) => u(t) / v(t), x), (du(x) * v(x) - u(x) * dv(x)) / v(x) ** 2, 'quotient rule');
  same(slope((t) => Math.exp(t * t), x), Math.exp(x * x) * 2 * x, 'chain rule');
  const t = 1.3;
  same(slope((s) => s ** 1.5, t * t), (3 * t * t) / (2 * t), 'parametric: x = t², y = t³ gives y = x^1.5 and dy/dx = 3t²/2t');
  same(simpson((s) => s * Math.exp(s), 0, 1), Math.E - (Math.E - 1), 'integration by parts: ∫₀¹ x eˣ dx = [x eˣ] − ∫ eˣ dx');
  same(simpson((s) => 2 * s * Math.exp(s * s), 0, 1), Math.E - 1, 'substitution u = x²');
  same(simpson((s) => s * s, 0, 2), 8 / 3, 'fundamental theorem: [x³/3]₀²');
  same(simpson((s) => s * s, -2, 2), 2 * simpson((s) => s * s, 0, 2), 'even function', 1e-9);
  same(simpson((s) => s ** 3, -2, 2), 0, 'odd function', 1e-9);
  const f = (s) => Math.exp(s) * Math.sin(s);
  same(simpson(f, 0, 2), simpson((s) => f(2 - s), 0, 2), 'reflection property', 1e-9);
});
