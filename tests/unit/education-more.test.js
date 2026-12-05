import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/education-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { normCdf } from '../../site/src/lib/stats-dist.js';
import { STANINE_PCT, stanineBand, iqDescriptor, ratioIq, percentileRank, stanineOf, stenOf, allScales, toZ } from '../../site/src/lib/education-scores.js';
import { parseMatrix, analyse, rightWrongRemark, ratingRemark } from '../../site/src/lib/education-items.js';
import { parseMarks, parseBands, parseGrades, rankMarks, analyseClass } from '../../site/src/lib/education-results.js';
import { parseRelations, buildGraph, feasible, answerText } from '../../site/src/lib/education-more-inequality.js';
import { rng } from '../../site/src/lib/education-practice.js';
import { TOPICS, makeDrill, parseTyped, isCorrect, startRun, summarise, clock } from '../../site/src/lib/education-more-speed.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (o, label) => o.rows.find((r) => r.label === label) ?? assert.fail(`no row "${label}" in ${o.rows.map((r) => r.label).join(' | ')}`);
const val = (id, raw, label) => row(out(id, raw), label).value;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should be rejected: ${JSON.stringify(raw)}`);
  if (pattern) assert.match(r.error, pattern);
};

// ---------- standard-score-converter ----------

test('standard scores: the default raw score 64 (mean 50, SD 10) matches the worked example', () => {
  const o = out('standard-score-converter', {});
  const v = (label) => row(o, label).value;
  assert.equal(v('z-score'), 1.4);
  assert.equal(v('Percentile rank'), 91.9);
  assert.equal(v('T-score'), 64);
  assert.equal(v('Stanine'), 8);
  assert.equal(v('Sten'), 8);
  assert.equal(v('IQ (SD 15)'), 121);
  assert.equal(v('IQ (SD 16)'), 122.4);
  assert.equal(v('NCE'), 79.5);
  assert.equal(v('CEEB score'), 640);
  assert.equal(v('IQ band (Wechsler-style)'), 'Superior');
  assert.match(v('Stanine 8 band'), /z from 1\.25 to 1\.75 · percentile rank 89\.4 to 96 · about 7%/);
  assert.equal(o.rows.some((r) => r.label === 'Ratio IQ'), false);
});

test('standard scores: every scale converts back to the same z-score', () => {
  const z = (from, value) => val('standard-score-converter', { from, value: String(value) }, 'z-score');
  assert.equal(z('z', 1.4), 1.4);
  assert.equal(z('t', 60), 1);
  assert.equal(z('iq15', 115), 1);
  assert.equal(z('iq16', 84), -1);
  assert.equal(z('ceeb', 400), -1);
  assert.equal(z('nce', 71.06), 1);
  assert.equal(z('stanine', 7), 1);
  assert.equal(z('sten', 8), 1.25);
  assert.equal(z('pct', 50), 0);
  assert.equal(z('pct', 84.1345), 1);
  assert.equal(z('pct', 2.275), -2);
  assert.equal(val('standard-score-converter', { from: 'raw', value: '30', mean: '40', sd: '5' }, 'z-score'), -2);
});

test('standard scores: NCE 1, 50 and 99 sit at percentile ranks 1, 50 and 99', () => {
  for (const nce of [1, 50, 99]) near(val('standard-score-converter', { from: 'nce', value: String(nce) }, 'Percentile rank'), nce, 0.06);
});

test('standard scores: stanine and sten bands split exactly at the half-SD limits', () => {
  const at = (raw, label) => val('standard-score-converter', { value: String(raw) }, label);
  assert.equal(at(47.5, 'Stanine'), 5); // z = −0.25
  assert.equal(at(47.4, 'Stanine'), 4);
  assert.equal(at(52.5, 'Stanine'), 6); // z = +0.25
  assert.equal(at(52.4, 'Stanine'), 5);
  assert.equal(at(50, 'Sten'), 6); // z = 0 starts sten 6
  assert.equal(at(49.9, 'Sten'), 5);
  assert.equal(at(70, 'Sten'), 10); // z = 2
  assert.equal(at(69.9, 'Sten'), 9);
  assert.equal(at(-1000, 'Stanine'), 1);
  assert.equal(at(1000, 'Stanine'), 9);
  assert.equal(at(1000, 'Sten'), 10);
});

test('standard scores: the stanine shares are the textbook 4, 7, 12, 17, 20, 17, 12, 7, 4%', () => {
  assert.equal(STANINE_PCT.reduce((a, b) => a + b), 100);
  for (let s = 1; s <= 9; s++) {
    const b = stanineBand(s);
    near(b.pctHi - b.pctLo, STANINE_PCT[s - 1], 0.6);
    assert.equal(b.share, STANINE_PCT[s - 1]);
    if (s > 1) near(stanineBand(s - 1).pctHi, b.pctLo, 1e-9);
  }
  near(stanineBand(1).pctHi, 4.01, 0.01);
  near(stanineBand(5).pctLo, 40.13, 0.01);
  near(stanineBand(8).pctHi, 95.99, 0.01);
  assert.equal(stanineBand(1).lo, -Infinity);
  assert.equal(stanineBand(9).hi, Infinity);
});

test('standard scores: normal-curve percentiles match the standard table', () => {
  for (const [z, p] of [[0, 50], [1, 84.134], [-1, 15.866], [1.96, 97.5], [2, 97.725], [-2.5, 0.621], [3, 99.865]]) near(percentileRank(z), p, 0.01);
  near(percentileRank(1.4), 100 * normCdf(1.4), 1e-12);
  assert.equal(percentileRank(1e300), 100);
  assert.equal(percentileRank(-Infinity), 0);
  assert.equal(stanineOf(0), 5);
  assert.equal(stenOf(-0.0001), 5);
  assert.equal(toZ('pct', 99.865, {}) > 2.9, true);
  assert.equal(allScales(0).t, 50);
});

test('standard scores: IQ bands follow the Wechsler classes at their boundaries', () => {
  const bands = [[145, 'Very superior'], [130, 'Very superior'], [129.4, 'Superior'], [120, 'Superior'], [119, 'High average'], [110, 'High average'], [109, 'Average'], [90, 'Average'],
    [89, 'Low average'], [80, 'Low average'], [79, 'Borderline'], [70, 'Borderline'], [69, 'Extremely low'], [40, 'Extremely low']];
  for (const [iq, name] of bands) assert.equal(iqDescriptor(iq), name, `IQ ${iq}`);
});

test('standard scores: ratio IQ is mental age over chronological age times 100', () => {
  assert.equal(ratioIq(120, 96), 125);
  assert.equal(ratioIq(96, 120), 80);
  assert.equal(val('standard-score-converter', { ma: '120', ca: '96' }, 'Ratio IQ'), 125);
  assert.equal(val('standard-score-converter', { ma: '10*12', ca: '8*12' }, 'Ratio IQ'), 125);
  err('standard-score-converter', { ma: '120' }, /both the mental age and the chronological age/);
  err('standard-score-converter', { ca: '96' }, /both the mental age and the chronological age/);
  err('standard-score-converter', { ma: '120', ca: '0' }, /greater than 0/);
});

test('standard scores: invalid values are explained', () => {
  err('standard-score-converter', { from: 'stanine', value: '10' }, /whole number from 1 to 9/);
  err('standard-score-converter', { from: 'stanine', value: '6.5' }, /whole number from 1 to 9/);
  err('standard-score-converter', { from: 'stanine', value: '0' }, /whole number from 1 to 9/);
  err('standard-score-converter', { from: 'sten', value: '11' }, /whole number from 1 to 10/);
  err('standard-score-converter', { from: 'pct', value: '0' }, /between 0 and 100/);
  err('standard-score-converter', { from: 'pct', value: '100' }, /between 0 and 100/);
  err('standard-score-converter', { sd: '0' }, /greater than 0/);
});

test('standard scores: the reference table runs from z = −3 to +3 in steps of 0.5', () => {
  const { table } = out('standard-score-converter', {});
  assert.equal(table.rows.length, 13);
  assert.deepEqual(table.rows.map((r) => r[0]), [-3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3]);
  assert.deepEqual(table.rows[6], [0, 50, 50, 5, 6, 100, 100, 50, 500]);
  assert.deepEqual(table.rows[0].slice(0, 2), [-3, 0.13]);
  assert.deepEqual(table.rows[10].slice(0, 5), [2, 97.72, 70, 9, 10]);
  table.rows.forEach((r, i) => {
    assert.equal(r[2], 50 + 10 * r[0]);
    assert.equal(r[5], 100 + 15 * r[0]);
    assert.equal(r[6], 100 + 16 * r[0]);
    assert.equal(r[8], 500 + 100 * r[0]);
    if (i) assert.ok(r[1] > table.rows[i - 1][1], 'percentiles rise with z');
  });
});

test('standard scores: huge values stay finite', () => {
  const o = out('standard-score-converter', { value: '1e9', sd: '1e-9' });
  assert.equal(row(o, 'Percentile rank').value, 100);
  assert.equal(row(o, 'Stanine').value, 9);
});

// ---------- item-analysis-reliability ----------

const ITEMS = 'item-analysis-reliability';
const rowsOf = (id, raw) => out(id, raw).table.rows;

test('item analysis: the default 10 × 6 test gives KR-20 0.72 and SEM 0.92 (checked against an independent calculation)', () => {
  const o = out(ITEMS, {});
  const v = (label) => row(o, label).value;
  assert.equal(o.rows[0].label, 'KR-20 reliability');
  near(v('KR-20 reliability'), 0.722, 5e-4);
  assert.equal(v('Respondents'), 10);
  assert.equal(v('Items'), 6);
  assert.equal(v('Mean total score'), 3.2);
  assert.equal(v('SD of total score'), 1.75);
  near(v('Standardised alpha'), 0.711, 5e-4);
  near(v('Mean inter-item r'), 0.291, 5e-4);
  near(v('Split-half r (odd–even items)'), 0.38, 5e-4);
  near(v('Split-half reliability (Spearman–Brown)'), 0.551, 5e-4);
  assert.equal(v('Standard error of measurement (SEM)'), 0.92);
  assert.equal(v('95% score band half-width'), 1.81);
  assert.equal(v('Upper and lower group size'), 3);
});

test('item analysis: per-item p, q, D, r_pb and alpha-if-deleted for the default data', () => {
  const rows = rowsOf(ITEMS, {});
  assert.equal(rows.length, 6);
  assert.deepEqual(rows.map((r) => r[1]), [0.9, 0.8, 0.6, 0.4, 0.3, 0.2]);
  assert.deepEqual(rows.map((r) => r[2]), [0.1, 0.2, 0.4, 0.6, 0.7, 0.8]);
  // upper group = respondents 1 to 3; the lower group is respondents 9 and 10 plus half each of the two tied at total 2 (respondents 7 and 8)
  assert.deepEqual(rows.map((r) => r[3]), [0.33, 0.5, 0.83, 1, 0.67, 0.67]);
  [0.279, 0.301, 0.512, 0.585, 0.524, 0.53].forEach((x, i) => near(rows[i][4], x, 1.5e-3));
  [0.726, 0.725, 0.666, 0.639, 0.661, 0.662].forEach((x, i) => near(rows[i][5], x, 1.5e-3));
  assert.equal(rows[0][6], 'Too easy; discrimination good');
  assert.equal(rows[1][6], 'Fair difficulty; discrimination very good');
});

test('item analysis: KR-20 equals Cronbach alpha for 0/1 items', () => {
  const m = parseMatrix(tool(ITEMS).inputs.find((i) => i.id === 'data').value, { binary: true });
  const a = analyse(m, { groupPct: 27 });
  const k = 6;
  const totals = m.map((r) => r.reduce((x, y) => x + y));
  const mt = totals.reduce((x, y) => x + y) / totals.length;
  const varT = totals.reduce((x, t) => x + (t - mt) ** 2, 0) / totals.length;
  const pq = [0, 1, 2, 3, 4, 5].map((j) => { const p = m.reduce((x, r) => x + r[j], 0) / m.length; return p * (1 - p); });
  near(a.alpha, (k / (k - 1)) * (1 - pq.reduce((x, y) => x + y) / varT), 1e-12);
});

// five respondents rating five statements 1 to 5; reference values from an independent calculation
const RATINGS = '4 5 4 3 5\n3 4 3 3 4\n5 5 4 4 5\n2 3 2 3 2\n4 4 5 4 4\n1 2 2 1 3\n3 3 4 2 3\n5 4 5 5 5';

test('item analysis: rating-scale items give Cronbach alpha, item means and corrected item-total r', () => {
  const o = out(ITEMS, { type: 'rating', data: RATINGS });
  assert.equal(o.rows[0].label, 'Cronbach alpha (α)');
  near(o.rows[0].value, 0.94, 5e-4);
  near(row(o, 'Standardised alpha').value, 0.941, 5e-4);
  near(row(o, 'Mean inter-item r').value, 0.76, 5e-4);
  near(row(o, 'Split-half reliability (Spearman–Brown)').value, 0.934, 5e-4);
  near(row(o, 'Standard error of measurement (SEM)').value, 1.33, 5e-3);
  assert.equal(row(o, 'Standard error of measurement (SEM)').unit, 'points');
  assert.deepEqual(o.table.head.slice(0, 3), ['Item', 'Mean', 'SD']);
  const rows = o.table.rows;
  assert.deepEqual(rows.map((r) => r[1]), [3.38, 3.75, 3.63, 3.13, 3.88]);
  [1.41, 1.04, 1.19, 1.25, 1.13].forEach((x, i) => near(rows[i][2], x, 6e-3));
  [0.978, 0.822, 0.799, 0.796, 0.823].forEach((x, i) => near(rows[i][4], x, 1.5e-3));
  [0.899, 0.931, 0.933, 0.934, 0.929].forEach((x, i) => near(rows[i][5], x, 1.5e-3));
  assert.equal(rows[0][6], 'Item–total r strong');
  assert.ok(rows[0][5] < o.rows[0].value, 'dropping the best item lowers alpha');
});

test('item analysis: a constant item has no correlation, and a bad item is flagged', () => {
  const o = out(ITEMS, { data: '1 1 0\n1 0 0\n1 1 1\n1 0 0' });
  near(o.rows[0].value, 0.545, 5e-4);
  const first = o.table.rows[0];
  assert.deepEqual(first.slice(0, 5), ['Item 1', 1, 0, 0, '—']);
  assert.equal(first[6], 'Too easy; discrimination poor; α rises if dropped');
  near(first[5], 0.727, 5e-4); // a constant item only costs the k/(k − 1) factor, so α is higher without it
  const bad = out(ITEMS, { data: '1 1 0\n1 1 0\n1 1 1\n0 1 1\n0 0 1\n0 0 1' });
  assert.ok(bad.table.rows.some((r) => r[6].endsWith('; α rises if dropped')));
  const rating = out(ITEMS, { type: 'rating', data: '1 1 1\n2 2 2\n3 3 3\n4 4 3\n5 5 4\n3 3 5' });
  assert.ok(rating.table.rows.every((r) => typeof r[6] === 'string'));
});

test('item analysis: group size follows the percentage and the respondents', () => {
  assert.equal(val(ITEMS, { groupPct: '27' }, 'Upper and lower group size'), 3);
  assert.equal(val(ITEMS, { groupPct: '50' }, 'Upper and lower group size'), 5);
  assert.equal(val(ITEMS, { groupPct: '10' }, 'Upper and lower group size'), 1);
  assert.equal(val(ITEMS, { data: '1 0\n0 1\n1 1' }, 'Upper and lower group size'), 1);
  assert.equal(analyse(parseMatrix('1 1 0\n0 1 0\n1 0 1\n1 1 1', { binary: true }), { groupPct: 50 }).groupSize, 2);
  // with the top and bottom half and no ties, D = p(upper) − p(lower) is a plain difference of proportions
  const a = analyse(parseMatrix('1 1 1\n1 1 0\n1 0 0\n0 0 0', { binary: true }), { groupPct: 50 });
  assert.deepEqual(a.items.map((i) => i.D), [0.5, 1, 0.5]);
});

test('item analysis: respondents tied at the edge of a group share its places, so the line order does not matter', () => {
  const lines = tool(ITEMS).inputs.find((i) => i.id === 'data').value.split('\n');
  const D = (ls, groupPct = 27) => analyse(parseMatrix(ls.join('\n'), { binary: true }), { groupPct }).items.map((i) => i.D);
  const expected = [1 / 3, 1 / 2, 5 / 6, 1, 2 / 3, 2 / 3];
  D(lines).forEach((x, i) => near(x, expected[i]));
  D([...lines].reverse()).forEach((x, i) => near(x, expected[i]));
  D([...lines.slice(5), ...lines.slice(0, 5)]).forEach((x, i) => near(x, expected[i]));
  // totals 2, 1, 1, 0 with the top and bottom half: the two tied respondents sit half in each group
  D(['1 1', '1 0', '0 1', '0 0'], 50).forEach((x) => near(x, 0.5));
});

test('item analysis: remarks follow the difficulty and discrimination cut-offs', () => {
  assert.equal(rightWrongRemark(0.81, 0.45), 'Too easy; discrimination very good');
  assert.equal(rightWrongRemark(0.8, 0.4), 'Fair difficulty; discrimination very good');
  assert.equal(rightWrongRemark(0.5, 0.39), 'Fair difficulty; discrimination good');
  assert.equal(rightWrongRemark(0.5, 0.3), 'Fair difficulty; discrimination good');
  assert.equal(rightWrongRemark(0.5, 0.2999), 'Fair difficulty; discrimination marginal');
  assert.equal(rightWrongRemark(0.5, 0.2), 'Fair difficulty; discrimination marginal');
  assert.equal(rightWrongRemark(0.2, 0.19), 'Fair difficulty; discrimination poor');
  assert.equal(rightWrongRemark(0.19, 0), 'Too hard; discrimination poor');
  assert.equal(rightWrongRemark(0.5, -0.2), 'Fair difficulty; discrimination negative, check the key');
  assert.equal(rightWrongRemark(0.7, 0.1 + 0.2), 'Fair difficulty; discrimination good');
  assert.equal(ratingRemark(null), 'No variation: everyone gave the same rating');
  assert.equal(ratingRemark(0.4), 'Item–total r strong');
  assert.equal(ratingRemark(0.35), 'Item–total r good');
  assert.equal(ratingRemark(0.25), 'Item–total r fair');
  assert.equal(ratingRemark(0.1), 'Item–total r weak');
  assert.equal(ratingRemark(-0.1), 'Item–total r negative: reverse-score or drop');
});

test('item analysis: bad data is explained', () => {
  err(ITEMS, { data: '1 1 0\n1 2 0' }, /Line 2, item 2: right-wrong data must be 1 \(right\) or 0 \(wrong\)/);
  err(ITEMS, { data: '1 1 0\n1 0' }, /Line 2 has 2 items but line 1 has 3/);
  err(ITEMS, { data: '1 1 0' }, /at least 2 respondents/);
  err(ITEMS, { data: '1\n0\n1' }, /at least 2 items/);
  err(ITEMS, { data: '1 0\n0 1\n1 0\n0 1' }, /same total score/);
  err(ITEMS, { type: 'rating', data: '3 4 x\n2 2 2' }, /Line 1, item 3: "x" is not a number/);
  err(ITEMS, { data: Array.from({ length: 501 }, () => '1 0').join('\n') }, /At most 500 respondents/);
  err(ITEMS, { data: `${Array.from({ length: 61 }, () => '1').join(' ')}\n${Array.from({ length: 61 }, () => '0').join(' ')}` }, /at most 60 items/);
  err(ITEMS, { groupPct: '9' }, /at least 10/);
  err(ITEMS, { groupPct: '51' }, /at most 50/);
});

test('item analysis: the largest allowed matrix is fast', () => {
  let seed = 7;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const data = Array.from({ length: 500 }, () => Array.from({ length: 60 }, () => (next() < 0.6 ? 1 : 0)).join(' ')).join('\n');
  const t0 = performance.now();
  const o = out(ITEMS, { data });
  assert.ok(performance.now() - t0 < 400);
  assert.equal(o.table.rows.length, 60);
  assert.equal(row(o, 'Respondents').value, 500);
});

// ---------- class-result-analysis ----------

const CLASS = 'class-result-analysis';

test('class result: the default 12 students give the worked-example statistics', () => {
  const o = out(CLASS, {});
  const v = (label) => row(o, label).value;
  assert.equal(o.rows[0].label, 'Pass percentage');
  assert.equal(o.rows[0].value, 83.3);
  assert.equal(v('Appeared'), 12);
  assert.equal(v('Passed'), 10);
  assert.equal(v('Failed'), 2);
  assert.equal(v('Mean marks'), 57.67);
  assert.equal(v('Median marks'), 58);
  assert.equal(v('Standard deviation'), 22.05);
  assert.equal(v('Highest marks'), 92);
  assert.equal(v('Lowest marks'), 24);
  assert.equal(v('Distinction'), 3);
  assert.deepEqual(['First division', 'Second division', 'Third division'].map(v), [6, 1, 3]);
  assert.deepEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E1', 'E2'].map((g) => v(`Grade ${g}`)),
    ['1 (8.3%)', '1 (8.3%)', '2 (16.7%)', '2 (16.7%)', '1 (8.3%)', '2 (16.7%)', '1 (8.3%)', '2 (16.7%)', '0 (0%)']);
  assert.equal(v('Toppers (rank 3 or better)'), 'Aarav (92), Diya (85), Kabir (78)');
  assert.equal(o.rows.some((r) => r.label === 'Absent'), false);
  assert.deepEqual(o.table.head, ['Rank', 'Name', 'Marks', '%', 'Grade', 'Result']);
  assert.equal(o.table.rows.length, 12);
  assert.deepEqual(o.table.rows[0], [1, 'Aarav', 92, 92, 'A1', 'Pass']);
  assert.deepEqual(o.table.rows[11], [12, 'Tara', 24, 24, 'E1', 'Fail']);
});

test('class result: ties share a rank and the next rank is skipped', () => {
  assert.deepEqual(rankMarks([90, 80, 80, 70]), [1, 2, 2, 4]);
  assert.deepEqual(rankMarks([50]), [1]);
  assert.deepEqual(rankMarks([5, 5, 5]), [1, 1, 1]);
  const o = out(CLASS, { data: 'A, 70\nB, 90\nC, 80\nD, 80\nE, 40', top: '2' });
  assert.deepEqual(o.table.rows.map((r) => r[0]), [1, 2, 2, 4, 5]);
  assert.deepEqual(o.table.rows.map((r) => r[1]), ['B', 'C', 'D', 'A', 'E']);
  assert.equal(row(o, 'Toppers (rank 2 or better)').value, 'B (90), C (80), D (80)');
});

test('class result: lines may hold only marks, "name marks" or AB for an absent student', () => {
  const students = parseMarks('45\nAsha Rao 55\nKumar, Ravi, 62.5\nIna, AB\n\n# a comment\n7', 100);
  assert.deepEqual(students, [
    { name: 'Student 1', marks: 45 }, { name: 'Asha Rao', marks: 55 }, { name: 'Kumar, Ravi', marks: 62.5 }, { name: 'Ina', marks: null }, { name: 'Student 5', marks: 7 },
  ]);
  const o = out(CLASS, { data: 'Ina, AB\nRavi, 60\nAsha, 30' });
  assert.equal(row(o, 'Absent').value, 1);
  assert.equal(row(o, 'Appeared').value, 2);
  assert.equal(o.table.rows.length, 2);
  assert.equal(row(o, 'Pass percentage').value, 50);
});

test('class result: pass mark, grades and divisions use the typed limits on the percentage', () => {
  const marks = (list, raw = {}) => out(CLASS, { max: '80', data: list.map((m, i) => `S${i}, ${m}`).join('\n'), ...raw });
  const o = marks([39.9, 40, 47.9, 48, 64, 80]); // pass 33% of 80 = 26.4; second division 50% = 40; first 60% = 48; distinction 75% = 60
  assert.equal(row(o, 'Passed').value, 6);
  assert.deepEqual(['First division', 'Second division', 'Third division'].map((l) => row(o, l).value), [3, 2, 1]);
  assert.equal(row(o, 'Distinction').value, 2);
  const edge = marks([26.4, 26.3]);
  assert.equal(row(edge, 'Passed').value, 1);
  const custom = out(CLASS, { data: 'A, 95\nB, 80\nC, 60\nD, 20', bands: '90, 75, 50', grades: 'Distinction, First, Second, Fail' });
  assert.deepEqual(custom.table.rows.map((r) => r[4]), ['Distinction', 'First', 'Second', 'Fail']);
  assert.equal(row(custom, 'Grade Fail').value, '1 (25%)');
});

test('class result: the standard deviation uses n − 1 and is not defined for one student', () => {
  const r = analyseClass(parseMarks('10\n20\n30', 100), { max: 100, pass: 33, bands: [50], grades: ['A', 'B'], div1: 60, div2: 50, distinction: 75, top: 1 });
  assert.equal(r.sd, 10);
  assert.equal(r.median, 20);
  assert.equal(val(CLASS, { data: 'Solo, 50' }, 'Standard deviation'), '—');
  assert.equal(analyseClass(parseMarks('10\n20', 100), { max: 100, pass: 33, bands: [50], grades: ['A', 'B'], div1: 60, div2: 50, distinction: 75, top: 1 }).median, 15);
});

test('class result: invalid marks and settings are explained', () => {
  err(CLASS, { data: 'A, 90\nB, 101' }, /Line 2: marks must be between 0 and 100/);
  err(CLASS, { data: 'A, -3' }, /Line 1: marks must be between 0 and 100/);
  err(CLASS, { data: 'A, abc' }, /Line 1: "abc" is not a number of marks/);
  err(CLASS, { data: 'Ravi, AB' }, /Every student is marked absent/);
  err(CLASS, { bands: '91, 81, 95' }, /high to low/);
  err(CLASS, { bands: '91, 0' }, /between 0 and 100/);
  err(CLASS, { bands: '91, 81' }, /Give 3 grade names/);
  err(CLASS, { grades: 'A, B, C, D, E, F, G, H' }, /Give 9 grade names/);
  err(CLASS, { div1: '40' }, /Division limits must satisfy/);
  err(CLASS, { pass: '55', div2: '50' }, /Division limits must satisfy/);
  err(CLASS, { data: Array.from({ length: 301 }, (_, i) => `S${i}, 50`).join('\n') }, /At most 300 students/);
  assert.deepEqual(parseBands('91, 81, 71'), [91, 81, 71]);
  assert.deepEqual(parseGrades('A, B', 2), ['A', 'B']);
});

// ---------- reference sheets ----------

const sheetRows = (id) => (typeof tool(id).rows === 'function' ? tool(id).rows() : tool(id).rows);
const sheetRow = (id, ...keys) => sheetRows(id).find((r) => keys.every((k, i) => r[i] === k)) ?? assert.fail(`${id}: no row ${keys.join(' / ')}`);
const SHEET_TEXT = (rows) => rows.every((r) => r.every((c) => typeof c === 'string' && c === c.trim()));

const ECON = 'economics-formula-sheet';

test('economics sheet: three text columns, no duplicate rows and no figures that can go out of date', () => {
  assert.deepEqual(tool(ECON).head, ['Topic', 'Formula', 'Notes']);
  const rows = sheetRows(ECON);
  assert.ok(rows.length >= 120 && rows.length <= 200, `${rows.length} rows`);
  assert.ok(rows.every((r) => r.length === 3 && r[0] && r[1] && r[2]) && SHEET_TEXT(rows));
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'duplicate topic');
  assert.equal(new Set(rows.map((r) => r[1])).size, rows.length, 'duplicate formula');
  assert.doesNotMatch(rows.flat().join('\n'), /₹|\bRs\b|\$|\b(19|20)\d\d\b/);
});

test('economics sheet: key formulas are written as the textbooks give them', () => {
  const cases = [
    ['Arc elasticity', '(P₁ + P₂) ÷ (Q₁ + Q₂)'],
    ['MR and elasticity', 'MR = P × (1 − 1 ÷ |Ed|)'],
    ['Marginal rate of substitution', 'MUx ÷ MUy'],
    ['Expenditure method', 'C + I + G + (X − M)'],
    ['Net indirect taxes', 'GDP at MP = GDP at FC + NIT'],
    ['Investment multiplier', '1 ÷ (1 − MPC) = 1 ÷ MPS'],
    ['Tax multiplier', '−MPC ÷ (1 − MPC)'],
    ['Balanced budget multiplier', 'ΔY = ΔG'],
    ['Money multiplier', '(1 + c) ÷ (c + r)'],
    ['Quantity equation (income form)', 'MV = PY'],
    ['Fiscal deficit', 'total expenditure − total receipts excluding borrowing'],
    ['Laspeyres index', 'Σp1q0 ÷ Σp0q0'],
    ['Paasche index', 'Σp1q1 ÷ Σp0q1'],
    ['Fisher ideal index', '√(Laspeyres × Paasche)'],
    ['Spearman rank correlation', '6ΣD²'],
    ['Gini from grouped data', '1 − Σ'],
  ];
  for (const [topic, part] of cases) assert.ok(sheetRow(ECON, topic)[1].includes(part), `${topic}: ${sheetRow(ECON, topic)[1]}`);
});

test('economics sheet: the areas follow the syllabus order, from demand to development', () => {
  const topics = sheetRows(ECON).map((r) => r[0]);
  const anchors = ['Price elasticity of demand', 'Budget line', 'Isoquant and MRTS', 'Marginal cost', 'Monopoly', 'Personal disposable income', 'Tax multiplier',
    'Money multiplier', 'Primary deficit', 'Purchasing power parity', 'Gini coefficient', 'Laspeyres index', 'Human Development Index'];
  const at = anchors.map((a) => topics.indexOf(a));
  assert.ok(at.every((i) => i >= 0), `missing anchor in ${at}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

const SCHOOL = 'school-maths-formula-sheet';
const CLASS_ORDER = ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 10 (ICSE)'];
const hasRule = (cls, chapter, part) => sheetRows(SCHOOL).some((r) => r[0] === cls && r[1] === chapter && r[2].includes(part));

test('school maths sheet: Class, Chapter, Formula and Notes columns, grouped from Class 6 up to ICSE', () => {
  assert.deepEqual(tool(SCHOOL).head, ['Class', 'Chapter', 'Formula or rule', 'Notes']);
  const rows = sheetRows(SCHOOL);
  assert.ok(rows.length >= 120 && rows.length <= 200, `${rows.length} rows`);
  assert.ok(rows.every((r) => r.length === 4 && r[0] && r[1] && r[2] && r[3]) && SHEET_TEXT(rows));
  const at = rows.map((r) => CLASS_ORDER.indexOf(r[0]));
  assert.ok(at.every((i) => i >= 0), 'unknown class label');
  assert.deepEqual(at, [...at].sort((a, b) => a - b), 'rows must run class by class');
  for (const cls of CLASS_ORDER) assert.ok(rows.filter((r) => r[0] === cls).length >= 12, `${cls} has too few rows`);
  assert.equal(new Set(rows.map((r) => r.slice(0, 3).join('|'))).size, rows.length, 'duplicate row');
});

test('school maths sheet: the key rule of each class is present as the textbooks write it', () => {
  const cases = [
    ['Class 6', 'Playing with numbers', 'HCF × LCM = product of the two numbers'],
    ['Class 7', 'Comparing quantities', 'SI = P × R × T / 100'],
    ['Class 8', 'Comparing quantities', 'A = P(1 + R/100)ⁿ'],
    ['Class 8', 'Algebraic expressions and identities', '(a + b)² = a² + 2ab + b²'],
    ['Class 9', 'Polynomials', 'x³ + y³ + z³ − 3xyz = (x + y + z)(x² + y² + z² − xy − yz − zx)'],
    ['Class 9', 'Heron’s formula', 'A = √[s(s − a)(s − b)(s − c)], s = (a + b + c)/2'],
    ['Class 9', 'Surface areas and volumes', 'V = 4/3 πr³'],
    ['Class 10', 'Real numbers', 'a = bq + r with 0 ≤ r < b'],
    ['Class 10', 'Quadratic equations', 'x = [−b ± √(b² − 4ac)] / 2a'],
    ['Class 10', 'Quadratic equations', 'D = b² − 4ac'],
    ['Class 10', 'Arithmetic progressions', 'Sₙ = n/2 [2a + (n − 1)d]'],
    ['Class 10', 'Introduction to trigonometry', 'sin²θ + cos²θ = 1'],
    ['Class 10', 'Coordinate geometry', '((m₁x₂ + m₂x₁)/(m₁ + m₂), (m₁y₂ + m₂y₁)/(m₁ + m₂))'],
    ['Class 10', 'Statistics', 'Mode = 3 × Median − 2 × Mean'],
    ['Class 10 (ICSE)', 'GST', 'input tax credit'],
    ['Class 10 (ICSE)', 'Banking', 'n(n + 1)/2'],
    ['Class 10 (ICSE)', 'Ratio and proportion', '(a + b)/(a − b) = (c + d)/(c − d)'],
    ['Class 10 (ICSE)', 'Remainder and factor theorem', 'leaves remainder f(a)'],
    ['Class 10 (ICSE)', 'Matrices', 'AB exists when the columns of A equal the rows of B'],
  ];
  for (const [cls, chapter, part] of cases) assert.ok(hasRule(cls, chapter, part), `${cls} / ${chapter}: missing "${part}"`);
});

test('school maths sheet: the worked examples in the notes are arithmetically right', () => {
  const noteOf = (cls, chapter, part) => (sheetRows(SCHOOL).find((r) => r[0] === cls && r[1] === chapter && r[3].includes(part)) ?? assert.fail(`no note "${part}"`))[3];
  const checks = [
    ['Class 6', 'Playing with numbers', '6 × 36 = 12 × 18 = 216', [6 * 36, 12 * 18], [216, 216]],
    ['Class 7', 'Comparing quantities', 'SI = 1,200, A = 6,200', [(5000 * 8 * 3) / 100, 5000 + (5000 * 8 * 3) / 100], [1200, 6200]],
    ['Class 8', 'Comparing quantities', 'A = 12,100, CI = 2,100', [10000 * 1.1 ** 2, 10000 * 1.1 ** 2 - 10000], [12100, 2100]],
    ['Class 8', 'Comparing quantities', '8,000 × 1.05² = 8,820', [8000 * 1.05 ** 2], [8820]],
    ['Class 9', 'Heron’s formula', '= 84', [Math.sqrt(21 * 8 * 7 * 6)], [84]],
    ['Class 9', 'Surface areas and volumes', 'l = 5, CSA = 15π', [Math.hypot(3, 4), 3 * Math.hypot(3, 4)], [5, 15]],
    ['Class 10', 'Arithmetic progressions', 'S₁₀ = 5 × (4 + 27) = 155', [(10 / 2) * (2 * 2 + 9 * 3)], [155]],
    ['Class 10', 'Coordinate geometry', 'at (3, 4)', [(1 * 7 + 2 * 1) / 3, (1 * 8 + 2 * 2) / 3], [3, 4]],
    ['Class 10', 'Statistics', 'mode ≈ 10', [3 * 12 - 2 * 13], [10]],
    ['Class 10', 'Surface areas and volumes', 'l = 5', [Math.hypot(4, 5 - 2)], [5]],
    ['Class 10 (ICSE)', 'Banking', 'maturity 12,390', [(1000 * ((12 * 13) / 2) * 6) / 1200, 12 * 1000 + (1000 * ((12 * 13) / 2) * 6) / 1200], [390, 12390]],
    ['Class 10 (ICSE)', 'Arithmetic and geometric progressions', 'a₅ = 162 and S₅ = 242', [2 * 3 ** 4, (2 * (3 ** 5 - 1)) / 2], [162, 242]],
  ];
  for (const [cls, chapter, part, actual, expected] of checks) {
    assert.ok(noteOf(cls, chapter, part), `${cls} / ${chapter}`);
    actual.forEach((x, k) => near(x, expected[k], 1e-9));
  }
});

// ---------- inequality-chain-checker ----------

const INEQ = 'inequality-chain-checker';
const ineq = (statements, conclusions) => out(INEQ, { statements, conclusions });
const verdicts = (statements, conclusions) => ineq(statements, conclusions).rows.slice(1).map((r) => r.value);

test('inequality checker: the default example gives "Only I and III follow" with the chain as proof', () => {
  const o = out(INEQ, {});
  assert.equal(row(o, 'Answer').value, 'Only I and III follow');
  assert.equal(row(o, 'I. P > S').value, 'True');
  assert.equal(row(o, 'I. P > S').hint, 'P > Q ≥ R = S');
  assert.equal(row(o, 'II. T < R').value, 'Possible');
  assert.equal(row(o, 'III. S ≤ P').value, 'True');
  assert.equal(row(o, 'III. S ≤ P').hint, 'S = R ≤ Q < P');
  assert.equal(o.table.rows.length, 10);
  assert.deepEqual(o.table.rows.find((r) => r[0] === 'P and T').slice(1), ['P > T', 'P > Q > T']);
  assert.deepEqual(o.table.rows.find((r) => r[0] === 'Q and S').slice(1), ['Q ≥ S', 'Q ≥ R = S']);
  assert.deepEqual(o.table.rows.find((r) => r[0] === 'R and T').slice(1), ['None', '—']);
});

test('inequality checker: textbook chains (A ≥ B > C = D ≤ E)', () => {
  const o = ineq('A ≥ B > C = D ≤ E', 'A > D\nE > B\nC < A\nD ≥ C\nA = E');
  assert.deepEqual(o.rows.slice(1).map((r) => r.value), ['True', 'Possible', 'True', 'True', 'Possible']);
  assert.equal(row(o, 'I. A > D').hint, 'A ≥ B > C = D');
  assert.equal(row(o, 'III. C < A').hint, 'C < B ≤ A');
  assert.equal(row(o, 'Answer').value, 'Only I, III and IV follow');
});

test('inequality checker: a conclusion that the statements rule out is False and says why', () => {
  const o = ineq('P > Q ≥ R = S', 'S > P\nP = S\nP < S\nP ≠ S\nQ > R');
  assert.deepEqual(o.rows.slice(1).map((r) => r.value), ['False', 'False', 'False', 'True', 'Possible']);
  assert.equal(row(o, 'I. S > P').hint, 'S < P follows (S = R ≤ Q < P), which rules this out');
  assert.equal(row(o, 'V. Q > R').hint, 'Q ≥ R follows; it can be > or =');
});

test('inequality checker: symbols in the statements are shared across lines and equal symbols chain both ways', () => {
  assert.deepEqual(verdicts('A = B\nB = C\nD > C', 'A = C\nD > A\nA > D'), ['True', 'True', 'False']);
  assert.deepEqual(verdicts('A ≥ B\nB ≥ C\nC ≥ A', 'A = B\nB = C\nA > C'), ['True', 'True', 'False']);
});

test('inequality checker: "either … or …" needs two conclusions that together cover every case left open', () => {
  assert.equal(row(ineq('P ≥ Q', 'P > Q\nP = Q'), 'Answer').value, 'Either I or II follows');
  assert.equal(row(ineq('P > R\nQ > R', 'P ≥ Q\nP < Q'), 'Answer').value, 'Either I or II follows');
  assert.equal(row(ineq('P > R\nQ > R', 'P ≥ Q\nQ > P'), 'Answer').value, 'Either I or II follows');
  assert.equal(row(ineq('P > R\nQ > R', 'P > Q\nP < Q'), 'Answer').value, 'Neither I nor II follows');
  assert.equal(row(ineq('P > R\nQ > R', 'P > R\nP ≥ Q\nP < Q'), 'Answer').value, 'Only I and either II or III follow');
  assert.equal(row(ineq('P > R\nQ > R', 'P > R\nQ > R'), 'Answer').value, 'Both I and II follow');
  assert.equal(row(ineq('P > R\nQ > R', 'P > Q'), 'Answer').value, 'I does not follow');
  assert.equal(row(ineq('P > R\nQ > R', 'P > R\nP < R\nQ < R'), 'Answer').value, 'Only I follows');
});

test('inequality checker: >=, <=, lower case, ; separators and numbering such as "I." are accepted', () => {
  const o = ineq('a >= b; b >= c', 'I. A ≥ C.\nII) a > c\n3. c <= a');
  assert.deepEqual(o.rows.slice(1).map((r) => [r.label, r.value]), [['I. A ≥ C', 'True'], ['II. A > C', 'Possible'], ['III. C ≤ A', 'True']]);
  assert.equal(verdicts('P > Q, Q > R', 'P > R').join(), 'True');
});

test('inequality checker: a symbol missing from the statements cannot be judged', () => {
  const o = ineq('P > Q', 'P > Z\nZ > Y');
  assert.deepEqual(o.rows.slice(1).map((r) => r.value), ['Possible', 'Possible']);
  assert.match(row(o, 'I. P > Z').hint, /Z is not in the statements/);
  assert.match(row(o, 'II. Z > Y').hint, /Z and Y are not in the statements/);
});

test('inequality checker: contradicting statements are reported with the cycle', () => {
  err(INEQ, { statements: 'P > Q\nQ ≥ P', conclusions: 'P > Q' }, /contradict.*P > Q ≥ P/);
  err(INEQ, { statements: 'A = B\nA > B', conclusions: 'A > B' }, /contradict/);
  err(INEQ, { statements: 'P > P', conclusions: 'P > P' }, /contradict/);
  err(INEQ, { statements: 'A < B < C\nC ≤ A', conclusions: 'A < C' }, /contradict/);
});

test('inequality checker: bad input is explained', () => {
  err(INEQ, { statements: 'P Q', conclusions: 'P > Q' }, /Statement 1.*needs a sign/);
  err(INEQ, { statements: 'P > Q >', conclusions: 'P > Q' }, /no symbol beside it/);
  err(INEQ, { statements: 'P > 1.5', conclusions: 'P > Q' }, /not a symbol/);
  err(INEQ, { statements: 'P ≠ Q', conclusions: 'P > Q' }, /≠ gives no order/);
  err(INEQ, { statements: 'P > Q', conclusions: 'P > Q > R' }, /Conclusion 1.*one sign per conclusion/);
  err(INEQ, { statements: 'P > Q', conclusions: 'P Q' }, /Conclusion 1.*needs a sign/);
  err(INEQ, { statements: Array.from({ length: 41 }, (_, i) => `A${i} > B`).join('\n'), conclusions: 'A1 > B' }, /Up to 40 statements/);
  err(INEQ, { statements: 'P > Q', conclusions: Array.from({ length: 9 }, () => 'P > Q').join('\n') }, /Up to 8 conclusions/);
  err(INEQ, { statements: Array.from({ length: 21 }, (_, i) => `S${i} > S${i + 1}`).join('\n'), conclusions: 'S1 > S2' }, /22 different symbols/);
});

test('inequality checker: the largest allowed input is quick and its table lists every pair', () => {
  const statements = Array.from({ length: 19 }, (_, i) => `S${i} ≥ S${i + 1}`).join('\n');
  const t0 = performance.now();
  const o = ineq(statements, 'S0 > S19\nS0 ≥ S19\nS19 ≤ S0');
  assert.ok(performance.now() - t0 < 100);
  assert.equal(o.table.rows.length, 190);
  assert.deepEqual(o.rows.slice(1).map((r) => r.value), ['Possible', 'True', 'True']);
});

const NAMES = 'ABCDE';
const SIGNS = ['>', '<', '≥', '≤', '='];
const holds = (x, s, y) => ({ '>': x > y, '<': x < y, '≥': x >= y, '≤': x <= y, '=': x === y, '≠': x !== y })[s];
const relOf = (x, y) => (x > y ? 'gt' : x < y ? 'lt' : 'eq');

test('inequality checker: relations and verdicts match a brute-force search over every ordering', () => {
  const r = rng(2024);
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  for (let round = 0; round < 250; round++) {
    const letters = [...NAMES.slice(0, 3 + Math.floor(r() * 3))];
    const chains = Array.from({ length: 1 + Math.floor(r() * 4) }, () => {
      const len = 2 + Math.floor(r() * 2);
      return { names: Array.from({ length: len }, () => pick(letters)), signs: Array.from({ length: len - 1 }, () => pick(SIGNS)) };
    });
    const used = [...new Set(chains.flatMap((c) => c.names))];
    const n = used.length;
    const fits = [];
    for (let code = 0; code < n ** n; code++) {
      const v = used.map((_, k) => Math.floor(code / n ** k) % n);
      if (chains.every(({ names, signs }) => signs.every((s, k) => holds(v[used.indexOf(names[k])], s, v[used.indexOf(names[k + 1])])))) fits.push(v);
    }
    const statements = chains.map(({ names, signs }) => names.map((x, k) => x + (k < signs.length ? ` ${signs[k]} ` : '')).join('')).join('\n');
    const parse = () => buildGraph(parseRelations(statements, 'Statement', { max: 40 }));
    if (!fits.length) { assert.throws(parse, /contradict/, statements); continue; }
    const g = parse();
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const expected = ['gt', 'eq', 'lt'].filter((rel) => fits.some((v) => relOf(v[a], v[b]) === rel));
        assert.deepEqual(feasible(g.rel, g.index.get(used[a]), g.index.get(used[b])), expected, `${statements} :: ${used[a]} ? ${used[b]}`);
      }
    }
    for (let q = 0; q < 3; q++) {
      const [a, b] = [Math.floor(r() * n), Math.floor(r() * n)];
      const sign = pick([...SIGNS, '≠']);
      const sat = fits.filter((v) => holds(v[a], sign, v[b])).length;
      const expected = sat === fits.length ? 'True' : sat === 0 ? 'False' : 'Possible';
      assert.equal(verdicts(statements, `${used[a]} ${sign} ${used[b]}`)[0], expected, `${statements} :: ${used[a]} ${sign} ${used[b]}`);
    }
  }
});

test('inequality checker: the answer wording follows the exam options', () => {
  assert.equal(answerText(['True'], []), 'I follows');
  assert.equal(answerText(['True', 'True', 'True'], []), 'All 3 follow');
  assert.equal(answerText(['False', 'Possible'], []), 'Neither I nor II follows');
  assert.equal(answerText(['Possible', 'False', 'Possible'], []), 'None of them follows');
  assert.equal(answerText(['False', 'True', 'True', 'False'], []), 'Only II and III follow');
  assert.equal(answerText(['Possible', 'Possible', 'True', 'Possible'], [[0, 1]]), 'Only III and either I or II follow');
  assert.equal(answerText(['Possible', 'Possible', 'Possible', 'Possible'], [[0, 1], [2, 3]]), 'Either I or II and either III or IV follow');
});

// ---------- blood-relation-reference ----------

const KIN = 'blood-relation-reference';

test('blood relation reference: Hindi in Devanagari with a Roman spelling, and the gender stated in the notes', () => {
  assert.deepEqual(tool(KIN).head, ['Relation described', 'Standard term', 'Hindi term', 'Notes']);
  const rows = sheetRows(KIN);
  assert.ok(rows.length >= 40 && rows.length <= 70, `${rows.length} rows`);
  assert.ok(rows.every((r) => r.length === 4 && r.every(Boolean)) && SHEET_TEXT(rows));
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'duplicate relation');
  for (const [relation, , hindi, notes] of rows) {
    assert.match(hindi, /[\u0900-\u097F]/, relation);
    assert.match(hindi, /\([a-z -]+\)/, relation);
    assert.match(notes, /^(Male|Female|Gender not known)\b/, relation);
  }
});

test('blood relation reference: the standard English and Hindi terms are paired correctly', () => {
  const cases = [
    ['Father’s father', 'Paternal grandfather', 'दादा'], ['Mother’s father', 'Maternal grandfather', 'नाना'],
    ['Father’s younger brother', 'Paternal uncle', 'चाचा'], ['Father’s elder brother', 'Paternal uncle', 'ताऊ'],
    ['Father’s brother’s wife', 'Aunt (paternal uncle’s wife)', 'चाची'], ['Father’s sister', 'Paternal aunt', 'बुआ'],
    ['Father’s sister’s husband', 'Uncle (paternal aunt’s husband)', 'फूफा'], ['Mother’s brother', 'Maternal uncle', 'मामा'],
    ['Mother’s brother’s wife', 'Aunt (maternal uncle’s wife)', 'मामी'], ['Mother’s sister', 'Maternal aunt', 'मौसी'],
    ['Mother’s sister’s husband', 'Uncle (maternal aunt’s husband)', 'मौसा'], ['Brother’s wife', 'Sister-in-law', 'भाभी'],
    ['Sister’s husband', 'Brother-in-law', 'जीजा'], ['Wife’s brother', 'Brother-in-law', 'साला'], ['Wife’s sister', 'Sister-in-law', 'साली'],
    ['Husband’s elder brother', 'Brother-in-law', 'जेठ'], ['Husband’s younger brother', 'Brother-in-law', 'देवर'], ['Husband’s sister', 'Sister-in-law', 'ननद'],
    ['Son’s wife', 'Daughter-in-law', 'बहू'], ['Daughter’s husband', 'Son-in-law', 'दामाद'], ['Brother’s son', 'Nephew', 'भतीजा'],
    ['Sister’s son', 'Nephew', 'भांजा'], ['Brother’s daughter', 'Niece', 'भतीजी'], ['Sister’s daughter', 'Niece', 'भांजी'],
    ['Son’s son', 'Grandson', 'पोता'], ['Daughter’s son', 'Grandson', 'नाती'], ['Daughter’s daughter', 'Granddaughter', 'नातिन'],
  ];
  for (const [relation, term, hindi] of cases) assert.ok(sheetRow(KIN, relation, term)[2].includes(hindi), `${relation}: ${hindi}`);
});

test('blood relation reference: side and gender words agree with the relation described', () => {
  const rows = sheetRows(KIN);
  const sides = [['Father’s', ['चाचा', 'ताऊ', 'बुआ', 'फूफा', 'चाची', 'दादा', 'दादी'], /[Pp]aternal/], ['Mother’s', ['मामा', 'मामी', 'मौसी', 'मौसा', 'नाना', 'नानी'], /[Mm]aternal/]];
  for (const [owner, words, pattern] of sides) {
    for (const [relation, term, hindi] of rows.filter((r) => r[0].startsWith(owner) && /^(Father|Mother)’s (father|mother|brother|sister)/.test(r[0]))) {
      if (words.some((w) => hindi.includes(w))) assert.match(term, pattern, relation);
    }
  }
  const male = ['मामा', 'मौसा', 'चाचा', 'ताऊ', 'फूफा', 'दादा', 'नाना', 'जीजा', 'साला', 'जेठ', 'देवर', 'दामाद', 'पोता', 'नाती', 'भतीजा', 'भांजा', 'ससुर', 'साढ़ू', 'ननदोई', 'भाई'];
  const female = ['मामी', 'मौसी', 'चाची', 'बुआ', 'दादी', 'नानी', 'भाभी', 'साली', 'ननद', 'बहू', 'पोती', 'नातिन', 'भतीजी', 'भांजी', 'सास', 'जेठानी', 'बहन'];
  for (const [relation, , hindi, notes] of rows) {
    const [isMale, isFemale] = [male, female].map((words) => words.some((w) => hindi.includes(w)));
    if (isMale !== isFemale) assert.match(notes, isMale ? /^Male\b/ : /^Female\b/, `${relation}: ${hindi}`);
  }
});

// ---------- speed-maths-drill ----------

const SPEED = 'speed-maths-drill';
const POOL_SIZE = { squares: 50, cubes: 20, roots: 49, cuberoots: 19, tables: 180, frac2pct: 49, pct2frac: 49 };
const drillOf = (topic, count, seed = 7) => makeDrill(topic, count, rng(seed));
const KINDS = { squares: /^\d+² = \?$/, cubes: /^\d+³ = \?$/, roots: /^√\d+ = \?$/, cuberoots: /^∛\d+ = \?$/, tables: /^\d+ × \d+ = \?$/, frac2pct: /^\d+\/\d+ = \?%$/, pct2frac: /%.* = \?\/\?$/ };

test('speed drill: squares, cubes, roots and tables have exact answers within their ranges', () => {
  for (const q of drillOf('squares', 50)) { const n = parseInt(q.text, 10); assert.ok(n >= 1 && n <= 50); assert.equal(q.answer, n * n); }
  for (const q of drillOf('cubes', 20)) { const n = parseInt(q.text, 10); assert.ok(n >= 1 && n <= 20); assert.equal(q.answer, n * n * n); }
  for (const q of drillOf('roots', 49)) { const sq = parseInt(q.text.slice(1), 10); assert.equal(q.answer * q.answer, sq); assert.ok(q.answer >= 2 && q.answer <= 50); }
  for (const q of drillOf('cuberoots', 19)) { const cube = parseInt(q.text.slice(1), 10); assert.equal(q.answer ** 3, cube); assert.ok(q.answer >= 2 && q.answer <= 20); }
  for (const q of drillOf('tables', 180)) {
    const [a, b] = q.text.split(' = ')[0].split(' × ').map(Number);
    assert.ok(a >= 11 && a <= 30 && b >= 2 && b <= 10, q.text);
    assert.equal(q.answer, a * b);
  }
  assert.equal(drillOf('squares', 50).find((q) => q.text === '37² = ?').answer, 1369);
  assert.equal(drillOf('cubes', 20).find((q) => q.text === '17³ = ?').answer, 4913);
  assert.equal(drillOf('tables', 180).find((q) => q.text === '27 × 8 = ?').answer, 216);
});

test('speed drill: a topic never repeats a question until its whole pool has been asked', () => {
  for (const [topic, size] of Object.entries(POOL_SIZE)) {
    const qs = drillOf(topic, size);
    assert.equal(new Set(qs.map((q) => q.text)).size, size, topic);
    assert.ok(qs.every((q) => KINDS[topic].test(q.text)), topic);
  }
  const cubes = drillOf('cubes', 50).map((q) => q.text);
  for (const start of [0, 20]) assert.equal(new Set(cubes.slice(start, start + 20)).size, 20, `round from ${start}`);
  assert.ok(cubes.every((t, i) => i === 0 || t !== cubes[i - 1]), 'no question twice in a row');
});

test('speed drill: fraction to percent gives the exact percentage', () => {
  const find = (text) => drillOf('frac2pct', 49).find((q) => q.text === `${text} = ?%`);
  assert.equal(find('1/8').answer, 12.5);
  assert.equal(find('3/8').answer, 37.5);
  assert.equal(find('3/16').answer, 18.75);
  assert.equal(find('1/25').answer, 4);
  near(find('1/3').answer, 33.333333, 1e-5);
  near(find('1/7').answer, 14.285714, 1e-5);
  near(find('5/6').answer, 83.333333, 1e-5);
  assert.equal(find('1/8').tol, 0);
  assert.equal(find('1/3').tol, 0.1);
  assert.equal(find('1/7').show, '14 2/7% ≈ 14.29%');
  assert.equal(find('3/8').show, '37.5%');
});

test('speed drill: percent to fraction shows the percentage as an exact mixed number', () => {
  const qs = drillOf('pct2frac', 49);
  const find = (text) => qs.find((q) => q.text === `${text} = ?/?`);
  const cases = [['12.5%', '1/8'], ['33 1/3%', '1/3'], ['66 2/3%', '2/3'], ['16 2/3%', '1/6'], ['83 1/3%', '5/6'], ['14 2/7%', '1/7'], ['11 1/9%', '1/9'],
    ['9 1/11%', '1/11'], ['8 1/3%', '1/12'], ['7 9/13%', '1/13'], ['7 1/7%', '1/14'], ['6 2/3%', '1/15'], ['6.25%', '1/16'], ['62.5%', '5/8'], ['41 2/3%', '5/12'], ['4%', '1/25']];
  for (const [pct, fraction] of cases) assert.equal(find(pct)?.show, fraction, pct);
  for (const q of qs) {
    const pct = parseTyped(q.text.replace(' = ?/?', ''));
    near(pct.value, (100 * q.num) / q.den, 1e-9);
  }
});

test('speed drill: mixed rounds draw from every topic', () => {
  const qs = drillOf('mixed', 50);
  assert.equal(qs.length, 50);
  for (const [topic, kind] of Object.entries(KINDS)) assert.ok(qs.some((q) => kind.test(q.text)), `no ${topic} question`);
});

test('speed drill: answers may be typed as decimals, fractions, mixed numbers, with commas or Devanagari digits', () => {
  const q = (topic, text) => drillOf(topic, POOL_SIZE[topic]).find((x) => x.text === text);
  const square = q('squares', '37² = ?');
  for (const typed of ['1369', ' 1369 ', '1,369', '1369.0', '१३६९']) assert.ok(isCorrect(square, typed), typed);
  for (const typed of ['1368', '', 'abc', '37', '-1369', '1369x']) assert.equal(isCorrect(square, typed), false, typed);
  const exact = q('frac2pct', '3/8 = ?%');
  for (const typed of ['37.5', '37.50', '37.5%', '75/2', '37 1/2']) assert.ok(isCorrect(exact, typed), typed);
  for (const typed of ['37.6', '37', '38']) assert.equal(isCorrect(exact, typed), false, typed);
  const recurring = q('frac2pct', '1/3 = ?%');
  for (const typed of ['33.33', '33.3', '33.34', '33 1/3', '100/3']) assert.ok(isCorrect(recurring, typed), typed);
  for (const typed of ['33', '34', '33.2']) assert.equal(isCorrect(recurring, typed), false, typed);
  const fraction = q('pct2frac', '12.5% = ?/?');
  for (const typed of ['1/8', '2/16', ' 1 / 8 ', '3/24']) assert.ok(isCorrect(fraction, typed), typed);
  for (const typed of ['1/7', '0.125', '8', '1/0', '', '18']) assert.equal(isCorrect(fraction, typed), false, typed);
});

test('speed drill: parseTyped reads only plain numbers, fractions and mixed numbers', () => {
  assert.deepEqual(parseTyped('12.5'), { value: 12.5 });
  assert.deepEqual(parseTyped('3/8'), { value: 0.375, num: 3, den: 8 });
  assert.deepEqual(parseTyped('33 1/3%'), { value: 33 + 1 / 3, num: 100, den: 3 });
  assert.equal(parseTyped('5/0'), null);
  assert.equal(parseTyped('1 2/0'), null);
  for (const bad of ['', ' ', '1e3', '--1', '1.2.3', '😀', '<b>1</b>']) assert.equal(parseTyped(bad), null, bad);
});

test('speed drill: a round logs answers in order, then reports score, pace and the questions to revise', () => {
  const run = startRun('squares', 4, rng(3));
  assert.equal(run.questions.length, 4);
  const first = run.current();
  const answers = run.questions.map((q) => String(q.answer));
  assert.equal(run.submit(answers[0]).ok, true);
  assert.equal(run.submit('0').ok, false);
  assert.equal(run.submit(answers[2]).ok, true);
  assert.equal(run.current(), run.questions[3]);
  assert.equal(run.submit('').ok, false);
  assert.equal(run.current(), null);
  assert.equal(run.submit('5'), null);
  assert.equal(run.log[0].q, first);
  const s = summarise(run.log, 30);
  assert.equal(s.right, 2);
  assert.equal(s.total, 4);
  assert.equal(s.pct, 50);
  assert.equal(s.perQuestion, 7.5);
  assert.deepEqual(s.missed.map((m) => m.typed), ['0', '']);
  assert.deepEqual(summarise([], 5).perQuestion, 0);
});

test('speed drill: the clock shows minutes and seconds', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(9.9), '0:09');
  assert.equal(clock(75.9), '1:15');
  assert.equal(clock(600), '10:00');
});

test('speed drill: every topic offered can be drilled', () => {
  assert.deepEqual(TOPICS.map(([v]) => v), ['squares', 'cubes', 'roots', 'cuberoots', 'frac2pct', 'pct2frac', 'tables', 'mixed']);
  for (const [topic] of TOPICS) assert.equal(drillOf(topic, 10).length, 10, topic);
});

// A minimal element stub: enough of the DOM for the tool's render function to run in Node.
const stubEl = (tag, props = {}, ...kids) => {
  const node = {
    tag, props, kids: kids.flat(Infinity).filter((k) => k != null && k !== false), listeners: {}, attrs: {}, value: '', disabled: Boolean(props.disabled),
    get textContent() { return this.text ?? this.kids.filter((k) => typeof k === 'string').join(''); },
    set textContent(v) { this.text = v; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    setAttribute(k, v) { this.attrs[k] = v; },
    focus() {},
    append(...n) { this.kids.push(...n); },
    replaceChildren(...n) { this.kids = n; },
  };
  for (const [k, v] of Object.entries(props)) if (k.startsWith('on') && typeof v === 'function') node.listeners[k.slice(2)] = v;
  return node;
};
const findEl = (node, test) => (test(node) ? node : node.kids.filter((k) => typeof k === 'object').map((k) => findEl(k, test)).find(Boolean));

test('speed drill: the screen runs a round from Start to the summary and stops its timer', () => {
  const [setTimer, clearTimer] = [globalThis.setInterval, globalThis.clearInterval];
  const started = [];
  const stopped = [];
  globalThis.setInterval = (fn) => started.push(fn);
  globalThis.clearInterval = (id) => { if (id) stopped.push(id); };
  try {
    let summary = null;
    const root = stubEl('div');
    const cleanup = tool(SPEED).render(root, { h: stubEl, results: (el, o) => { summary = o; } });
    const by = (aria) => findEl(root, (n) => n.props?.['aria-label'] === aria);
    const [topic, count, answer] = ['Topic', 'Number of questions', 'Your answer'].map(by);
    const ask = findEl(root, (n) => n.props?.class === 'big mono');
    const button = (label) => findEl(root, (n) => n.tag === 'button' && n.textContent === label);
    assert.equal(answer.disabled, true);
    topic.value = 'squares';
    count.value = '10';
    button('Start').listeners.click();
    assert.equal(started.length, 1);
    assert.equal(answer.disabled, false);
    const submit = (typed, how = 'enter') => {
      answer.value = typed;
      if (how === 'enter') answer.listeners.keydown({ key: 'Enter' }); else button('Check').listeners.click();
    };
    for (let i = 0; i < 10; i++) {
      const n = parseInt(ask.textContent, 10);
      assert.ok(n >= 1 && n <= 50, ask.textContent);
      submit(i < 7 ? String(n * n) : '0', i % 2 ? 'enter' : 'click');
    }
    assert.equal(ask.textContent, 'Finished');
    assert.equal(answer.disabled, true);
    assert.deepEqual(stopped, [1]);
    assert.equal(summary.rows[0].value, '7 / 10');
    assert.equal(summary.rows[1].value, 70);
    assert.equal(summary.table.rows.length, 3);
    assert.ok(summary.table.rows.every((r) => /^\d+² = \?$/.test(r[0]) && r[2] === '0'));
    assert.ok(summary.rows.every((r) => ['number', 'string'].includes(typeof r.value) && (typeof r.value !== 'number' || Number.isFinite(r.value))));
    button('Start').listeners.click();
    assert.equal(started.length, 2);
    cleanup();
    assert.equal(stopped.length, 2);
  } finally {
    [globalThis.setInterval, globalThis.clearInterval] = [setTimer, clearTimer];
  }
});

// ---------- topics ----------

test('every tool of the pack sits in a declared education topic', () => {
  const topics = CATEGORY_BY_ID.education.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not an education topic`);
});

test('the new tools use the topics they were assigned', () => {
  const assigned = {
    'inequality-chain-checker': 'Aptitude and reasoning', 'blood-relation-reference': 'Aptitude and reasoning', 'speed-maths-drill': 'Skill practice',
    'economics-formula-sheet': 'Formula references', 'school-maths-formula-sheet': 'Formula references',
  };
  for (const [id, group] of Object.entries(assigned)) assert.equal(tool(id).group, group, id);
});
