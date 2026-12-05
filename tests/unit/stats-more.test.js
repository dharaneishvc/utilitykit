import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import tools from '../../site/src/tools/stats-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import {
  likertBands, bandIndex, scaleLabels, parseItemNumbers, parseCounts, parseRaw, analyseLikert,
  systematicUnit, roundToTotal, parseStrata, allocate, clusterDesign,
} from '../../site/src/lib/stats-research.js';
import { toNumber, labelValue } from '../../site/src/lib/stats-entry.js';
import { parseSurvival, kaplanMeier, MAX_SUBJECTS } from '../../site/src/lib/stats-survival.js';
import { parseSeries, periodChanges, compound, MAX_PERIODS } from '../../site/src/lib/stats-growth.js';
import { RULES, TOOLS, GOALS, ruleKey, chooseTest } from '../../site/src/lib/stats-guide.js';
import { HEAD as METHODS_HEAD, ROWS as METHOD_ROWS, TOPIC_NAMES } from '../../site/src/lib/stats-methods.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const t = tool(id), r = run(t, { ...defaults(t), ...raw });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (o, label) => (o.rows.find((x) => x.label.startsWith(label)) ?? assert.fail(`no row "${label}" in ${o.rows.map((x) => x.label).join(' | ')}`)).value;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const err = (id, raw, pattern) => {
  const t = tool(id), r = run(t, { ...defaults(t), ...raw });
  assert.equal(r.ok, false, `${id} should be rejected`);
  if (pattern) assert.match(r.error, pattern);
};

test('stats-more tools sit in declared Statistics topics', () => {
  const topics = CATEGORY_BY_ID.stats.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a stats topic`);
  const groups = { 'likert-scale-scorer': 'Research methods', 'statistical-test-selector': 'Research methods', 'research-methods-reference': 'Research methods', 'sampling-plan-calculator': 'Research methods', 'kaplan-meier': 'Survival and reliability', 'yoy-growth-table': 'Time series' };
  for (const [id, group] of Object.entries(groups)) assert.equal(tool(id).group, group, id);
});

// ---------- shared parsers ----------

test('toNumber and labelValue read pasted label–value lines', () => {
  assert.equal(toNumber('1,20,000'), 120000);
  assert.equal(toNumber('12,000.5'), 12000.5);
  assert.equal(toNumber('7%'), 7);
  assert.equal(toNumber('2e3'), 2000);
  assert.ok(Number.isNaN(toNumber('12,34,5')));
  assert.ok(Number.isNaN(toNumber('abc')));
  assert.deepEqual(labelValue('Rent, 12,000'), { label: 'Rent', value: 12000 });
  assert.deepEqual(labelValue('2021, 120'), { label: '2021', value: 120 });
  assert.deepEqual(labelValue('Q1 FY24 1.5'), { label: 'Q1 FY24', value: 1.5 });
  assert.deepEqual(labelValue('Class 10, 45'), { label: 'Class 10', value: 45 });
  assert.deepEqual(labelValue('Jan, 2021, 120'), { label: 'Jan, 2021', value: 120 });
  assert.deepEqual(labelValue('1,20,000'), { label: '', value: 120000 });
  assert.equal(labelValue('Rent'), null);
});

// ---------- likert-scale-scorer ----------

test('likert library: bands follow the equal-range rule of width (k − 1)/k', () => {
  assert.deepEqual(likertBands(5).map((b) => [b.lo, b.hi]), [[1, 1.8], [1.81, 2.6], [2.61, 3.4], [3.41, 4.2], [4.21, 5]]);
  assert.deepEqual(likertBands(3).map((b) => [b.lo, b.hi]), [[1, 1.67], [1.68, 2.33], [2.34, 3]]);
  assert.deepEqual(likertBands(4).map((b) => b.hi), [1.75, 2.5, 3.25, 4]);
  assert.deepEqual(likertBands(7).map((b) => b.hi), [1.86, 2.71, 3.57, 4.43, 5.29, 6.14, 7]);
  const b5 = likertBands(5);
  assert.equal(bandIndex(b5, 1.8), 0);
  assert.equal(bandIndex(b5, 1.81), 1);
  assert.equal(bandIndex(b5, 1.804), 0, 'the mean is rounded to 2 decimals like the printed limits');
  assert.equal(bandIndex(b5, 3.4), 2);
  assert.equal(bandIndex(b5, 5), 4);
  assert.equal(bandIndex(b5, 1), 0);
});

test('likert library: labels and reverse-coded item numbers', () => {
  assert.deepEqual(scaleLabels('Low, Mid, High', 3), { labels: ['Low', 'Mid', 'High'], replaced: false });
  assert.equal(scaleLabels('', 4).replaced, false);
  assert.equal(scaleLabels('a, b', 5).replaced, true);
  assert.deepEqual([...parseItemNumbers('2, 5  7', 8)], [2, 5, 7]);
  assert.equal(parseItemNumbers('', 4).size, 0);
  assert.throws(() => parseItemNumbers('9', 4), /not an item number from 1 to 4/);
  assert.throws(() => parseItemNumbers('0', 4), /not an item number/);
  assert.throws(() => parseItemNumbers('x', 4), /not an item number/);
});

test('likert library: counts are the last k fields of each line', () => {
  const items = parseCounts('Q one, with comma, 1, 2, 3\n4 5 6\nLabel words 7 8 9', 3);
  assert.deepEqual(items.map((i) => i.label), ['Q one, with comma', 'Item 2', 'Label words']);
  assert.deepEqual(items.map((i) => i.counts), [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  assert.throws(() => parseCounts('a, 1', 3), /enter the label followed by 3 counts/);
  assert.throws(() => parseCounts('a, 1, 2, 3.5', 3), /not a whole-number count/);
});

test('likert library: raw answers become counts and complete totals', () => {
  const { items, answers } = parseRaw('5, 4, 2\n4 4 3\n3,,4', 5);
  assert.deepEqual(items.map((i) => i.counts), [[0, 0, 1, 1, 1], [0, 0, 0, 2, 0], [0, 1, 1, 1, 0]]);
  assert.deepEqual(answers[2], [3, null, 4]);
  const r = analyseLikert(items, 5, new Set([3]), answers);
  assert.deepEqual(r.totals, [13, 11, null]);
  assert.throws(() => parseRaw('1 2 3\n1 2', 5), /Respondent 2 has 2 answers but respondent 1 has 3/);
  assert.throws(() => parseRaw('1 6 3', 5), /not a whole number from 1 to 5/);
});

test('likert-scale-scorer: default example gives item means 3.84, 3.08, 2.80 and grand mean 3.24 (Neutral)', () => {
  const o = out('likert-scale-scorer');
  assert.equal(row(o, 'Grand mean'), 3.24);
  assert.equal(row(o, 'Interpretation of the grand mean'), 'Neutral');
  assert.equal(row(o, 'Items'), 3);
  assert.equal(row(o, 'Respondents'), 100);
  assert.match(row(o, 'Class limits'), /^1\.00–1\.80 Strongly disagree · 1\.81–2\.60 Disagree · 2\.61–3\.40 Neutral · 3\.41–4\.20 Agree · 4\.21–5\.00 Strongly agree$/);
  assert.deepEqual(o.table.rows.map((r) => r[2]), [3.84, 3.08, 2.8]);
  assert.deepEqual(o.table.rows.map((r) => r[4]), ['Agree', 'Neutral', 'Neutral']);
  assert.deepEqual(o.table.rows.map((r) => r[5]), [70, 42, 30], 'top-two-box share, after reversing item 3 (15 + 30 → 10 + 20)');
  assert.deepEqual(o.table.rows.map((r) => r[6]), [1, 2, 3]);
  assert.match(o.table.rows[2][0], /\(reversed\)$/);
  near(o.table.rows[0][3], 1.07, 1e-9);
});

test('likert-scale-scorer: without reversing, item 3 keeps its raw mean of 3.20 (Neutral) and the grand mean is 3.37', () => {
  const o = out('likert-scale-scorer', { reverse: '' });
  assert.deepEqual(o.table.rows.map((r) => r[2]), [3.84, 3.08, 3.2]);
  assert.equal(row(o, 'Grand mean'), 3.37);
  assert.equal(o.rows.some((x) => x.label === 'Reverse-coded items'), false);
});

test('likert-scale-scorer: ties share a rank and equal-range bands hold at the limits', () => {
  const o = out('likert-scale-scorer', { data: 'A, 0, 0, 0, 0, 10\nB, 0, 0, 0, 0, 10\nC, 5, 5, 0, 0, 0', reverse: '' });
  assert.deepEqual(o.table.rows.map((r) => r[6]), [1, 1, 3]);
  assert.equal(o.table.rows[2][2], 1.5);
  assert.equal(o.table.rows[2][4], 'Strongly disagree');
  const edge = out('likert-scale-scorer', { data: 'X, 2, 0, 0, 0, 8', reverse: '' }); // mean 4.2 is the top of "Agree"
  assert.equal(edge.table.rows[0][2], 4.2);
  assert.equal(edge.table.rows[0][4], 'Agree');
});

test('likert-scale-scorer: other scale lengths use their own class width and labels', () => {
  const o = out('likert-scale-scorer', { points: '3', data: 'A, 2, 3, 5', reverse: '', labels: '' });
  near(o.table.rows[0][2], 2.3);
  assert.equal(o.table.rows[0][4], 'Neutral', '2.30 is inside 1.68–2.33');
  assert.equal(o.table.rows[0][5], 50, 'a 3-point scale counts the top point only');
  assert.match(o.table.head[5], /top point/);
  const seven = out('likert-scale-scorer', { points: '7', data: 'A, 0, 0, 0, 0, 0, 0, 5', reverse: '', labels: '' });
  assert.equal(seven.table.rows[0][4], 'Strongly agree');
  assert.match(row(seven, 'Class limits'), /6\.15–7\.00 Strongly agree/);
});

test('likert-scale-scorer: custom labels, and a note when the label count does not match', () => {
  const o = out('likert-scale-scorer', { points: '3', data: 'A, 1, 1, 8', reverse: '', labels: 'Low, Medium, High' });
  assert.equal(o.table.rows[0][4], 'High');
  assert.equal(o.note.includes('standard'), false);
  const o2 = out('likert-scale-scorer', { points: '3', data: 'A, 1, 1, 8', reverse: '' });
  assert.equal(o2.table.rows[0][4], 'Agree');
  assert.match(o2.note, /had 5 labels, so the standard 3-point labels were used/);
});

test('likert-scale-scorer: raw responses add respondent totals, mean total and range', () => {
  const o = out('likert-scale-scorer', { layout: 'raw', data: '5 4 2\n4 4 3\n3 - 4\n5 5 1', reverse: '3' });
  assert.equal(row(o, 'Respondents'), 4);
  assert.equal(row(o, 'Mean total score'), 13);
  assert.equal(row(o, 'Range of total scores'), '11–15');
  assert.equal(row(o, 'SD of total scores'), 2);
  assert.equal(row(o, 'Total score of each respondent'), '1: 13 · 2: 11 · 3: — · 4: 15');
  assert.deepEqual(o.table.rows.map((r) => r[1]), [4, 3, 4], 'the missing answer lowers N of item 2 only');
  assert.equal(o.table.rows[2][2], 3.5);
});

test('likert-scale-scorer: invalid data is rejected with a clear message', () => {
  err('likert-scale-scorer', { reverse: '4' }, /not an item number from 1 to 3/);
  err('likert-scale-scorer', { reverse: 'x' }, /not an item number/);
  err('likert-scale-scorer', { data: 'A, 1, 2, 3', reverse: '' }, /followed by 5 counts/);
  err('likert-scale-scorer', { data: 'A, 0, 0, 0, 0, 0', reverse: '' }, /has no responses/);
  err('likert-scale-scorer', { data: 'A, 1, -2, 3, 4, 5', reverse: '' }, /not a whole-number count/);
  err('likert-scale-scorer', { layout: 'raw', data: '1 2 9' }, /not a whole number from 1 to 5/);
  err('likert-scale-scorer', { layout: 'raw', data: '1 2 3\n1 2' }, /respondent 1 has 3/);
  err('likert-scale-scorer', { data: '   ' }, /required/);
  const one = out('likert-scale-scorer', { data: 'A, 1, 0, 0, 0, 0', reverse: '' });
  assert.equal(one.table.rows[0][3], '—', 'SD needs two or more responses');
});

// ---------- statistical-test-selector ----------

const pick = (raw) => out('statistical-test-selector', raw);

test('statistical-test-selector: the default answer is the independent-samples t-test with Mann–Whitney as the fallback', () => {
  const o = pick({});
  assert.equal(o.rows[0].label, 'Recommended test');
  assert.match(row(o, 'Recommended test'), /^Independent-samples t-test \(Welch's t-test if the variances differ\)$/);
  assert.equal(row(o, 'Fallback when assumptions fail'), 'Mann–Whitney U test');
  assert.match(row(o, 'Effect size to report'), /^Cohen's d/);
  assert.match(row(o, 'In UtilityKit'), /T-test calculator \(t-test-calculator\)/);
  assert.match(row(o, 'Your situation'), /^Compare groups · Continuous, roughly normal · 2 independent groups$/);
  assert.match(o.note, /supervisor or statistician/);
});

test('statistical-test-selector: classic choices follow the textbook decision tree', () => {
  const cases = [
    [{ outcome: 'continuous', normal: '' }, /^Mann–Whitney U/],
    [{ outcome: 'ordinal', normal: '1' }, /^Mann–Whitney U/],
    [{ design: 'paired' }, /^Paired-samples t-test/],
    [{ design: 'paired', normal: '' }, /^Wilcoxon signed-rank/],
    [{ groups: '3' }, /^One-way ANOVA/],
    [{ groups: '3', normal: '' }, /^Kruskal–Wallis/],
    [{ groups: '3', design: 'paired' }, /^Repeated-measures ANOVA/],
    [{ groups: '3', design: 'paired', outcome: 'ordinal' }, /^Friedman/],
    [{ outcome: 'binary' }, /^Chi-square test of independence \(2×2\)/],
    [{ outcome: 'binary', design: 'paired' }, /^McNemar/],
    [{ outcome: 'binary', groups: '3', design: 'paired' }, /^Cochran's Q/],
    [{ outcome: 'categorical', groups: '3' }, /^Chi-square test of independence \(groups × categories\)/],
    [{ outcome: 'counts' }, /^Poisson regression/],
    [{ goal: 'one' }, /^One-sample t-test/],
    [{ goal: 'one', normal: '' }, /^Wilcoxon signed-rank test against a hypothesised median/],
    [{ goal: 'one', outcome: 'binary' }, /^One-proportion z-test/],
    [{ goal: 'one', outcome: 'categorical' }, /^Chi-square goodness-of-fit/],
    [{ goal: 'relate' }, /^Pearson/],
    [{ goal: 'relate', normal: '' }, /^Spearman/],
    [{ goal: 'relate', outcome: 'ordinal', other: 'ordinal' }, /^Spearman/],
    [{ goal: 'relate', outcome: 'binary', other: 'continuous' }, /^Point-biserial/],
    [{ goal: 'relate', outcome: 'categorical', other: 'continuous' }, /^One-way ANOVA/],
    [{ goal: 'relate', outcome: 'categorical', other: 'binary' }, /^Chi-square test of independence \(2 × k table\)/],
    [{ goal: 'relate', outcome: 'counts', other: 'continuous' }, /^Spearman/],
    [{ goal: 'predict' }, /^Simple linear regression/],
    [{ goal: 'predict', predictors: 'several' }, /^Multiple linear regression/],
    [{ goal: 'predict', outcome: 'binary' }, /^Binary logistic regression/],
    [{ goal: 'predict', outcome: 'counts' }, /^Poisson regression/],
    [{ goal: 'agree', outcome: 'continuous' }, /^Intraclass correlation/],
    [{ goal: 'agree', outcome: 'binary' }, /^Cohen's κ/],
    [{ goal: 'agree', outcome: 'categorical', groups: '3' }, /^Fleiss' κ/],
    [{ goal: 'agree', outcome: 'ordinal', groups: '3' }, /^Kendall's coefficient of concordance/],
  ];
  for (const [raw, pattern] of cases) assert.match(row(pick(raw), 'Recommended test'), pattern, JSON.stringify(raw));
});

test('statistical-test-selector: tools with no UtilityKit page say so, and repeated-measures ANOVA points to the nearest one', () => {
  const logistic = pick({ goal: 'predict', outcome: 'binary' });
  assert.equal(row(logistic, 'In UtilityKit'), 'Not available here');
  const rm = pick({ groups: '3', design: 'paired' });
  assert.match(row(rm, 'In UtilityKit'), /two-way-anova-calculator/);
  assert.match(rm.rows.find((r) => r.label === 'In UtilityKit').hint, /subjects in rows and conditions in columns/);
  assert.match(pick({ goal: 'agree' }).note, /item-analysis-reliability/);
  assert.match(pick({ goal: 'relate', outcome: 'counts' }).note, /Event counts are ranked/);
});

test('statistical-test-selector: every combination of answers reaches a rule and every rule is reachable', () => {
  const reached = new Set();
  for (const goal of ['compare', 'one', 'relate', 'predict', 'agree']) {
    for (const outcome of ['continuous', 'ordinal', 'binary', 'categorical', 'counts']) {
      for (const other of ['continuous', 'ordinal', 'binary', 'categorical']) {
        for (const groups of ['2', '3']) {
          for (const design of ['independent', 'paired']) {
            for (const normal of [true, false]) {
              for (const predictors of ['one', 'several']) {
                const rule = chooseTest({ goal, outcome, other, groups, design, normal, predictors });
                assert.ok(rule, `no rule for ${ruleKey({ goal, outcome, other, groups, design, normal, predictors })}`);
                reached.add(rule.key);
              }
            }
          }
        }
      }
    }
  }
  assert.deepEqual([...reached].sort(), RULES.map((r) => r.key).sort());
});

test('statistical-test-selector: the decision map is complete, unique and marks the chosen row', () => {
  assert.equal(RULES.length, 42);
  assert.equal(new Set(RULES.map((r) => r.key)).size, RULES.length);
  for (const r of RULES) {
    for (const f of ['goal', 'data', 'design', 'test', 'why', 'fallback', 'assumptions', 'effect']) assert.ok(r[f] && r[f].trim(), `${r.key}: empty ${f}`);
    assert.ok(Object.values(GOALS).includes(r.goal), r.key);
    for (const id of r.tools) assert.ok(TOOLS[id], `${r.key}: unknown tool ${id}`);
  }
  const o = pick({ goal: 'predict', outcome: 'binary' });
  assert.equal(o.table.rows.length, RULES.length);
  const marked = o.table.rows.filter((r) => r[0].startsWith('★ '));
  assert.equal(marked.length, 1);
  assert.match(marked[0][3], /^Binary logistic regression/);
  for (const r of o.table.rows) assert.equal(r.length, o.table.head.length);
  const counts = RULES.reduce((m, r) => ({ ...m, [r.key.split(':')[0]]: (m[r.key.split(':')[0]] ?? 0) + 1 }), {});
  assert.deepEqual(counts, { compare: 16, one: 5, relate: 10, predict: 6, agree: 5 });
});

test('statistical-test-selector: every tool it links to exists in UtilityKit under that name', () => {
  const dir = new URL('../../site/src/tools/', import.meta.url);
  const source = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  for (const [id, name] of Object.entries(TOOLS)) {
    const at = source.indexOf(`id: '${id}'`);
    assert.ok(at >= 0, `tool ${id} is not in the registry`);
    assert.ok(source.slice(at, at + 400).includes(name), `tool ${id} is not named "${name}"`);
  }
});

// ---------- research-methods-reference ----------

test('research-methods-reference: a complete five-column table in topic order', () => {
  const t = tool('research-methods-reference');
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, METHODS_HEAD);
  assert.equal(t.rows, METHOD_ROWS);
  assert.deepEqual(TOPIC_NAMES, [
    'Measurement scales', 'Probability sampling', 'Non-probability sampling', 'Research designs', 'Variables', 'Hypotheses and errors',
    'Validity', 'Threats to internal validity', 'Reliability', 'Data-collection tools', 'Attitude scales', 'Basic terms',
  ]);
  const seen = [];
  for (const r of METHOD_ROWS) if (seen.at(-1) !== r[0]) seen.push(r[0]);
  assert.deepEqual(seen, TOPIC_NAMES, 'rows are grouped by topic, in the declared order');
  const counts = METHOD_ROWS.reduce((m, r) => ({ ...m, [r[0]]: (m[r[0]] ?? 0) + 1 }), {});
  assert.deepEqual(counts, {
    'Measurement scales': 4, 'Probability sampling': 6, 'Non-probability sampling': 5, 'Research designs': 16, Variables: 9,
    'Hypotheses and errors': 10, Validity: 8, 'Threats to internal validity': 8, Reliability: 7, 'Data-collection tools': 13,
    'Attitude scales': 5, 'Basic terms': 13,
  });
  assert.equal(METHOD_ROWS.length, 104);
  for (const r of METHOD_ROWS) {
    assert.equal(r.length, METHODS_HEAD.length, r[1]);
    for (const c of r) assert.ok(typeof c === 'string' && c.trim() === c && c.length > 2, `${r[1]}: empty or untrimmed cell`);
  }
  assert.equal(new Set(METHOD_ROWS.map((r) => r[1])).size, METHOD_ROWS.length, 'terms are unique');
});

test('research-methods-reference: spot values from the standard texts', () => {
  const find = (term) => METHOD_ROWS.find((r) => r[1] === term) ?? assert.fail(`no term ${term}`);
  assert.deepEqual(['Nominal', 'Ordinal', 'Interval', 'Ratio'], METHOD_ROWS.slice(0, 4).map((r) => r[1]));
  assert.match(find('Ratio')[2], /true \(absolute\) zero/);
  assert.match(find('Interval')[2], /no true zero/);
  assert.match(find('Systematic sampling')[2], /k = N ÷ n/);
  assert.match(find('Type I error')[2], /true null hypothesis/);
  assert.match(find('Type II error')[4], /power = 1 − β/);
  assert.match(find('Split-half reliability')[4], /Spearman–Brown/);
  assert.match(find('Likert scale')[4], /Likert \(1932\)/);
  assert.match(find('Grounded theory')[4], /Glaser and Strauss \(1967\)/);
  assert.equal(METHOD_ROWS.filter((r) => r[0] === 'Probability sampling').map((r) => r[1]).slice(0, 5).join(', '), 'Simple random sampling, Systematic sampling, Stratified sampling, Cluster sampling, Multistage sampling');
  assert.equal(METHOD_ROWS.filter((r) => r[0] === 'Non-probability sampling').map((r) => r[1]).join(', '), 'Convenience sampling, Purposive (judgemental) sampling, Quota sampling, Snowball sampling, Volunteer (self-selected) sampling');
  assert.equal(METHOD_ROWS.filter((r) => r[0] === 'Threats to internal validity').length, 8, 'the eight Campbell and Stanley threats');
  near(10 * Math.sqrt(1 - 0.91), 3, 1e-9);
  assert.match(find('Standard error of measurement')[3], /SEM = 10 × √0\.09 = 3/);
});

// ---------- sampling-plan-calculator ----------

const SAMPLING_ID = 'sampling-plan-calculator';
const STRATA = 'Urban, 6000, 10, 4\nSemi-urban, 3000, 15, 3\nRural, 1000, 12, 2';
const allocation = (alloc) => out(SAMPLING_ID, { mode: 'stratified', alloc }).table.rows.slice(0, -1).map((r) => r[2]);

test('sampling library: systematic units use exact integer arithmetic', () => {
  assert.equal(systematicUnit(1200, 100, 7, 1), 7);
  assert.equal(systematicUnit(1200, 100, 7, 2), 19);
  assert.equal(systematicUnit(1200, 100, 7, 100), 1195);
  assert.equal(systematicUnit(1000, 70, 15, 2), 29);
  assert.equal(systematicUnit(1000, 70, 15, 70), 1000);
  assert.equal(systematicUnit(1e12, 3, 1, 3), 666666666667);
});

test('sampling library: roundToTotal hands the extra units to the largest remainders', () => {
  assert.deepEqual(roundToTotal([400 / 3, 400 / 3, 400 / 3], 400), [134, 133, 133]);
  assert.deepEqual(roundToTotal([0.5, 0.5, 0.5, 0.5], 2), [1, 1, 0, 0]);
  assert.deepEqual(roundToTotal([2.9, 1.1, 0.0], 4), [3, 1, 0]);
  assert.deepEqual(roundToTotal([205.128, 153.846, 41.026], 400), [205, 154, 41]);
});

test('sampling library: parseStrata reads name, size, optional SD and cost', () => {
  assert.deepEqual(parseStrata('Urban, 6000, 10, 4\nRural, 1000'), [
    { name: 'Urban', size: 6000, sd: 10, cost: 4 },
    { name: 'Rural', size: 1000, sd: null, cost: null },
  ]);
  assert.equal(parseStrata(', 5\nB\t7\t0').at(0).name, 'Stratum 1');
  assert.equal(parseStrata(', 5\nB\t7\t0').at(1).sd, 0);
  assert.throws(() => parseStrata('Only one, 10'), /at least 2 strata/);
  assert.throws(() => parseStrata('A, 10\nB, x'), /B: the size must be a whole number/);
  assert.throws(() => parseStrata('A, 10\nB, 0'), /B: the size must be a whole number of at least 1/);
  assert.throws(() => parseStrata('A, 10, -1\nB, 5'), /A: the standard deviation must be a number of 0 or more/);
  assert.throws(() => parseStrata('A, 10, 2, 0\nB, 5'), /A: the cost must be a number above 0/);
});

test('sampling library: allocation methods follow Cochran and always add up to n', () => {
  const strata = parseStrata(STRATA);
  assert.deepEqual(allocate(strata, 400, 'proportional'), [240, 120, 40]);
  assert.deepEqual(allocate(strata, 400, 'equal'), [134, 133, 133]);
  assert.deepEqual(allocate(strata, 400, 'neyman'), [205, 154, 41]);
  assert.deepEqual(allocate(strata, 400, 'cost'), [186, 161, 53]);
  // Neyman: n·NₕSₕ/ΣNᵢSᵢ with ΣNᵢSᵢ = 117 000
  near(400 * 60000 / 117000, 205.128, 1e-3);
  // cost-optimal: weights NₕSₕ/√cₕ = 30 000, 25 980.76, 8 485.28
  near(400 * (45000 / Math.sqrt(3)) / (30000 + 45000 / Math.sqrt(3) + 12000 / Math.sqrt(2)), 161.2, 0.05);
});

test('sampling library: a stratum is never given more than its size and the surplus moves on', () => {
  const small = parseStrata('A, 10, 100\nB, 1000, 1');
  assert.deepEqual(allocate(small, 100, 'neyman'), [10, 90]);
  assert.deepEqual(allocate(parseStrata('A, 5, 1\nB, 3, 2'), 8, 'proportional'), [5, 3]);
  assert.deepEqual(allocate(parseStrata('A, 2, 1\nB, 3, 2\nC, 100, 1'), 20, 'equal'), [2, 3, 15]);
});

test('sampling library: allocation invariants hold for pseudo-random strata', () => {
  let seed = 12345;
  const next = (max) => { seed = (seed * 16807) % 2147483647; return 1 + (seed % max); };
  for (let trial = 0; trial < 200; trial++) {
    const strata = Array.from({ length: 2 + (trial % 6) }, () => ({ name: 'S', size: next(500), sd: next(20), cost: next(9) }));
    const pop = strata.reduce((a, s) => a + s.size, 0), n = next(pop);
    for (const method of ['proportional', 'equal', 'neyman', 'cost']) {
      const got = allocate(strata, n, method);
      assert.equal(got.reduce((a, b) => a + b, 0), n, `${method} trial ${trial}`);
      got.forEach((v, i) => assert.ok(Number.isInteger(v) && v >= 0 && v <= strata[i].size, `${method} trial ${trial} stratum ${i}`));
    }
  }
});

test('sampling library: allocation rejects impossible or incomplete requests', () => {
  assert.throws(() => allocate(parseStrata('A, 5\nB, 3'), 9, 'proportional'), /cannot be larger than the population/);
  assert.throws(() => allocate(parseStrata('A, 5\nB, 3, 2'), 4, 'neyman'), /needs the SD of every stratum/);
  assert.throws(() => allocate(parseStrata('A, 5, 1\nB, 3, 2'), 4, 'cost'), /needs the SD and cost per unit of every stratum/);
  assert.throws(() => allocate(parseStrata('A, 5, 0\nB, 3, 0'), 4, 'neyman'), /standard deviations are all zero/);
  assert.throws(() => allocate(parseStrata('A, 10, 5\nB, 100, 0'), 50, 'neyman'), /remaining 40 units cannot be allocated/);
});

test('sampling library: design effect is 1 + (m − 1)ρ and clusters are rounded up', () => {
  const d = clusterDesign(20, 0.05, 384);
  near(d.deff, 1.95, 1e-12);
  assert.equal(d.adjusted, 749);
  assert.equal(d.clusters, 38);
  assert.equal(d.whole, 760);
  assert.deepEqual(clusterDesign(1, 0.5, 300), { deff: 1, adjusted: 300, clusters: 300, whole: 300 });
  assert.equal(clusterDesign(30, 0, 300).adjusted, 300);
  assert.equal(clusterDesign(10, 1, 300).clusters, 300);
  const kish = clusterDesign(10, 0.1, 300);
  near(kish.deff, 1.9, 1e-12);
  assert.equal(kish.adjusted, 570);
  assert.equal(kish.clusters, 57);
  // 10 × 0.07 is 0.7000000000000001 in binary: the product 170.00000000000003 must not round up to 171
  assert.equal(clusterDesign(11, 0.07, 100).adjusted, 170);
  assert.equal(clusterDesign(11, 0.07, 100).clusters, 16);
});

test('sampling-plan-calculator: the default systematic sample has k = 12 and units 7, 19, 31, … 1195', () => {
  const o = out(SAMPLING_ID);
  assert.equal(row(o, 'Sampling interval'), 12);
  assert.equal(row(o, 'First selected'), '7, 19, 31, 43, 55, 67, 79, 91, 103, 115, …');
  assert.equal(row(o, 'Last selected'), 1195);
  near(row(o, 'Sampling fraction'), 8.33, 1e-9);
  assert.match(o.note, /random from 1 to 12/);
  assert.doesNotMatch(o.note, /not a whole number/);
});

test('sampling-plan-calculator: a fractional interval uses start + ⌊(i − 1)k⌋ and a start up to ⌈k⌉', () => {
  const o = out(SAMPLING_ID, { popN: '1000', n: '70', start: '15' });
  near(row(o, 'Sampling interval'), 14.2857, 1e-9);
  assert.equal(row(o, 'First selected'), '15, 29, 43, 57, 72, 86, 100, 115, 129, 143, …');
  assert.equal(row(o, 'Last selected'), 1000);
  assert.match(o.note, /not a whole number/);
  err(SAMPLING_ID, { popN: '1000', n: '70', start: '16' }, /between 1 and 15/);
});

test('sampling-plan-calculator: small samples list every unit and the boundaries are checked', () => {
  assert.equal(row(out(SAMPLING_ID, { popN: '30', n: '6', start: '2' }), 'First selected'), '2, 7, 12, 17, 22, 27');
  assert.equal(row(out(SAMPLING_ID, { popN: '33', n: '11', start: '3' }), 'First selected'), '3, 6, 9, 12, 15, 18, 21, 24, 27, 30, …');
  assert.equal(row(out(SAMPLING_ID, { popN: '33', n: '11', start: '3' }), 'Last selected'), 33);
  const census = out(SAMPLING_ID, { popN: '5', n: '5', start: '1' });
  assert.equal(row(census, 'Sampling interval'), 1);
  assert.equal(row(census, 'Last selected'), 5);
  assert.equal(row(census, 'Sampling fraction'), 100);
  err(SAMPLING_ID, { popN: '5', n: '5', start: '2' }, /between 1 and 1/);
  err(SAMPLING_ID, { popN: '5', n: '6', start: '1' }, /cannot be larger than the population/);
  assert.equal(row(out(SAMPLING_ID, { popN: '5', n: '1', start: '5' }), 'Last selected'), 5);
});

test('sampling-plan-calculator: stratified defaults give the Cochran allocations 240/120/40, 205/154/41, 186/161/53', () => {
  assert.deepEqual(allocation('proportional'), [240, 120, 40]);
  assert.deepEqual(allocation('equal'), [134, 133, 133]);
  assert.deepEqual(allocation('neyman'), [205, 154, 41]);
  assert.deepEqual(allocation('cost'), [186, 161, 53]);
  const o = out(SAMPLING_ID, { mode: 'stratified', alloc: 'neyman' });
  assert.equal(row(o, 'Neyman allocation'), '205 + 154 + 41 = 400');
  assert.equal(row(o, 'Population'), 10000);
  assert.equal(row(o, 'Overall sampling fraction'), 4);
  assert.deepEqual(o.table.head, ['Stratum', 'Size Nₕ', 'Sample nₕ', 'Sampling fraction', 'Weight Nₕ/nₕ']);
  assert.deepEqual(o.table.rows[0], ['Urban', 6000, 205, 3.42, 29.268]);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 10000, 400, 4, '—']);
});

test('sampling-plan-calculator: stratified edge cases explain themselves', () => {
  const stratified = (raw) => ({ mode: 'stratified', ...raw });
  err(SAMPLING_ID, stratified({ nTotal: '10001' }), /cannot be larger than the population/);
  err(SAMPLING_ID, stratified({ alloc: 'neyman', strata: 'A, 10\nB, 20, 3', nTotal: '10' }), /needs the SD of every stratum/);
  err(SAMPLING_ID, stratified({ alloc: 'cost', strata: 'A, 10, 2\nB, 20, 3', nTotal: '10' }), /SD and cost per unit/);
  err(SAMPLING_ID, stratified({ strata: '' }), /at least 2 strata/);
  err(SAMPLING_ID, stratified({ strata: 'A, 10, x\nB, 20', nTotal: '10' }), /standard deviation/);
  const sparse = out(SAMPLING_ID, stratified({ strata: 'A, 1000, 10\nB, 10, 1', alloc: 'neyman', nTotal: '20' }));
  assert.deepEqual(sparse.table.rows.slice(0, 2).map((r) => r[2]), [20, 0]);
  assert.equal(sparse.table.rows[1][4], '—');
  assert.match(sparse.note, /no sampled unit/);
  const single = out(SAMPLING_ID, stratified({ strata: 'A, 100\nB, 100', nTotal: '3', alloc: 'proportional' }));
  assert.match(single.note, /one unit/);
  const many = out(SAMPLING_ID, stratified({ strata: Array.from({ length: 12 }, (_, i) => `S${i}, 100`).join('\n'), nTotal: '120' }));
  assert.match(row(many, 'Proportional'), /^(10 \+ ){10}… = 120$/);
});

test('sampling-plan-calculator: cluster default gives deff 1.95, 749 units and 38 clusters', () => {
  const o = out(SAMPLING_ID, { mode: 'cluster' });
  assert.equal(row(o, 'Design effect'), 1.95);
  assert.equal(row(o, 'Sample size needed'), 749);
  assert.equal(row(o, 'Clusters needed'), 38);
  assert.equal(row(o, 'Units in those clusters'), 760);
  const single = out(SAMPLING_ID, { mode: 'cluster', m: '1', icc: '0.3', nSrs: '200' });
  assert.equal(row(single, 'Design effect'), 1);
  assert.equal(row(single, 'Clusters needed'), 200);
  err(SAMPLING_ID, { mode: 'cluster', m: '0.5' }, /at least 1/);
  err(SAMPLING_ID, { mode: 'cluster', icc: '1.5' }, /at most 1/);
});

// ---------- kaplan-meier ----------

// 6-MP arm of the Freireich leukaemia trial (Kleinbaum and Klein): 9 relapses, 12 censored
const SIX_MP = '6,1\n6,1\n6,1\n6,0\n7,1\n9,0\n10,1\n10,0\n11,0\n13,1\n16,1\n17,0\n19,0\n20,0\n22,1\n23,1\n25,0\n32,0\n32,0\n34,0\n35,0';
const Z95 = 1.959964;
const eventRows = (km) => km.rows.filter((r) => r.events);

test('survival library: parseSurvival reads time and event per line', () => {
  assert.deepEqual(parseSurvival('5, 1\n7 0\n 3;1 '), [{ time: 5, event: 1 }, { time: 7, event: 0 }, { time: 3, event: 1 }]);
  assert.deepEqual(parseSurvival('0.5,1\n1e1,0'), [{ time: 0.5, event: 1 }, { time: 10, event: 0 }]);
  assert.throws(() => parseSurvival('5, 1'), /at least 2 subjects/);
  assert.throws(() => parseSurvival('5, 1\n6, 2'), /Line 2 \("6, 2"\)/);
  assert.throws(() => parseSurvival('5, 1\n-6, 1'), /Line 2/);
  assert.throws(() => parseSurvival('5, 1\n6'), /Line 2/);
  assert.throws(() => parseSurvival('5, 1\n6, 1, 3'), /Line 2/);
  assert.throws(() => parseSurvival('x, 1\n6, 1'), /Line 1/);
  assert.equal(parseSurvival(Array.from({ length: MAX_SUBJECTS }, () => '1, 1').join('\n')).length, MAX_SUBJECTS);
  assert.throws(() => parseSurvival(Array.from({ length: MAX_SUBJECTS + 1 }, () => '1, 1').join('\n')), /At most 300 subjects/);
});

test('survival library: the 6-MP data reproduce the textbook survival curve, Greenwood SEs and median of 23', () => {
  const km = kaplanMeier(parseSurvival(SIX_MP), Z95);
  const ev = eventRows(km);
  assert.deepEqual(ev.map((r) => r.time), [6, 7, 10, 13, 16, 22, 23]);
  assert.deepEqual(ev.map((r) => r.atRisk), [21, 17, 15, 12, 11, 7, 6]);
  assert.deepEqual(ev.map((r) => r.events), [3, 1, 1, 1, 1, 1, 1]);
  [0.857, 0.807, 0.753, 0.690, 0.627, 0.538, 0.448].forEach((s, i) => near(ev[i].surv, s, 5e-4));
  [0.0764, 0.0869, 0.0963, 0.1068, 0.1141, 0.1282, 0.1346].forEach((se, i) => near(ev[i].se, se, 5e-5));
  assert.equal(km.median, 23);
  assert.equal(km.events, 9);
  assert.equal(km.censored, 12);
  assert.equal(km.rows.length, 16);
  assert.deepEqual(km.rows.map((r) => r.atRisk).slice(0, 4), [21, 17, 16, 15]);
});

test('survival library: log–log limits at t = 6 are 0.620 and 0.952 and sit symmetrically on the log(−log S) scale', () => {
  const km = kaplanMeier(parseSurvival(SIX_MP), Z95);
  // S = 18/21, Σ = 3/(21·18): ln S = −0.15415, se(ln(−ln S)) = √Σ/|ln S| = 0.5779, spread exp(1.96·0.5779) = 3.1046
  near(km.rows[0].lower, 0.6197, 5e-4);
  near(km.rows[0].upper, 0.9516, 5e-4);
  const ll = (p) => Math.log(-Math.log(p));
  for (const r of eventRows(km)) {
    const half = Z95 * (r.se / r.surv) / Math.abs(Math.log(r.surv));
    near(ll(r.lower), ll(r.surv) + half, 1e-9);
    near(ll(r.upper), ll(r.surv) - half, 1e-9);
    assert.ok(r.lower < r.surv && r.surv < r.upper && r.lower > 0 && r.upper < 1);
  }
});

test('survival library: ties, censoring at an event time and a curve that reaches zero', () => {
  const tied = kaplanMeier([{ time: 5, event: 1 }, { time: 5, event: 0 }, { time: 7, event: 1 }], Z95);
  assert.deepEqual(tied.rows.map((r) => [r.time, r.atRisk, r.events, r.censored]), [[5, 3, 1, 1], [7, 1, 1, 0]]);
  near(tied.rows[0].surv, 2 / 3, 1e-12);
  assert.equal(tied.rows[1].surv, 0);
  assert.deepEqual([tied.rows[1].se, tied.rows[1].lower, tied.rows[1].upper], [null, null, null]);
  const firstEvent = kaplanMeier([{ time: 1, event: 1 }, { time: 2, event: 1 }], Z95).rows[0];
  near(firstEvent.surv, 0.5, 1e-12);
  near(firstEvent.se, 0.5 * Math.sqrt(1 / (2 * 1)), 1e-12);
});

test('survival library: the median is the first time with S ≤ 0.5, or the midpoint when S is exactly 0.5', () => {
  const events = (times) => times.map((time) => ({ time, event: 1 }));
  assert.equal(kaplanMeier(events([1, 2, 3, 4]), Z95).median, 2.5);
  assert.equal(kaplanMeier(events([1, 2, 3, 4, 5]), Z95).median, 3);
  assert.equal(kaplanMeier([...events([1, 2]), { time: 3, event: 0 }, { time: 4, event: 0 }], Z95).median, 2);
  assert.equal(kaplanMeier([{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 3, event: 0 }, { time: 4, event: 1 }], Z95).median, 3);
  assert.equal(kaplanMeier([{ time: 1, event: 1 }, { time: 2, event: 0 }, { time: 3, event: 0 }, { time: 4, event: 0 }], Z95).median, null);
  assert.equal(kaplanMeier([{ time: 4, event: 0 }, { time: 9, event: 0 }], Z95).median, null);
});

test('kaplan-meier: the default example has median 14, 7 events and 5 censored among 12 subjects', () => {
  const o = out('kaplan-meier');
  assert.equal(row(o, 'Median survival'), 14);
  assert.equal(row(o, 'Subjects'), 12);
  assert.equal(row(o, 'Events'), 7);
  assert.equal(row(o, 'Censored'), 5);
  assert.deepEqual(o.table.head, ['Time', 'At risk', 'Events', 'Censored', 'S(t)', 'SE', 'Lower 95%', 'Upper 95%']);
  assert.equal(o.table.rows.length, 11, 'one row per distinct time');
  const at = (time) => o.table.rows.find((r) => r[0] === time);
  near(at(3)[4], 11 / 12, 1e-12);
  near(at(8)[4], (11 / 12) * (10 / 11) * (7 / 9), 1e-12);
  near(at(14)[4], 0.4321, 5e-5);
  near(at(14)[5], 0.1568, 5e-5);
  near(at(18)[4], 0.2881, 5e-5);
  assert.deepEqual(at(24).slice(1, 4), [1, 0, 1]);
  assert.match(o.note, /log-rank/);
});

test('kaplan-meier: the confidence level sets the width of the limits', () => {
  const width = (conf) => { const r = out('kaplan-meier', { conf }).table.rows.find((x) => x[0] === 8); return r[7] - r[6]; };
  assert.ok(width('90') < width('95') && width('95') < width('99'));
  assert.equal(out('kaplan-meier', { conf: '99' }).table.head[6], 'Lower 99%');
  const row8 = out('kaplan-meier', { conf: '90' }).table.rows.find((r) => r[0] === 8);
  const spread = Math.exp(1.644854 * (row8[5] / row8[4]) / Math.abs(Math.log(row8[4])));
  near(row8[6], row8[4] ** spread, 1e-6);
});

test('kaplan-meier: all-censored data, a plateau above one half and a curve that reaches zero', () => {
  const none = out('kaplan-meier', { data: '5, 0\n8, 0\n9, 0' });
  assert.equal(row(none, 'Median survival'), 'Not reached');
  assert.deepEqual(none.table.rows[2], [9, 1, 0, 1, 1, 0, 1, 1]);
  assert.equal(row(out('kaplan-meier', { data: '1, 1\n2, 0\n3, 0\n4, 0' }), 'Median survival'), 'Not reached');
  const dead = out('kaplan-meier', { data: '1, 1\n2, 1\n3, 1' });
  assert.equal(row(dead, 'Median survival'), 2);
  assert.deepEqual(dead.table.rows[2].slice(4), [0, '—', '—', '—']);
});

test('kaplan-meier: unsorted data and a time of 0 are handled, bad lines are reported', () => {
  const a = out('kaplan-meier', { data: '12, 1\n3, 1\n8, 0\n0, 1\n5, 0' });
  assert.deepEqual(a.table.rows.map((r) => r[0]), [0, 3, 5, 8, 12]);
  near(a.table.rows[0][4], 0.8, 1e-12);
  err('kaplan-meier', { data: '5, 1\n6, 3' }, /Line 2/);
  err('kaplan-meier', { data: '5, 1' }, /at least 2 subjects/);
  err('kaplan-meier', { data: 'abc' }, /at least 2 subjects/);
});

// ---------- yoy-growth-table ----------

const GROWTH = 'yoy-growth-table';
const DI_VALUES = [120, 138, 151.8, 143, 172];

test('growth library: parseSeries reads period and value lines', () => {
  assert.deepEqual(parseSeries('2021, 120\n2022 138\nFY23: 1,51,800'), [
    { label: '2021', value: 120 }, { label: '2022', value: 138 }, { label: 'FY23', value: 151800 },
  ]);
  assert.deepEqual(parseSeries('10\n12.5'), [{ label: 'Period 1', value: 10 }, { label: 'Period 2', value: 12.5 }]);
  assert.equal(parseSeries('Q1 2024, 5\nQ2 2024, 7').at(0).label, 'Q1 2024');
  assert.throws(() => parseSeries('2021, 120'), /at least 2 periods/);
  assert.throws(() => parseSeries('Year, Sales\n2021, 120'), /Line 1 \("Year, Sales"\)/);
  assert.throws(() => parseSeries('2021, 120\n2022, abc'), /Line 2/);
  assert.equal(parseSeries(Array.from({ length: MAX_PERIODS }, (_, i) => `${i}, 5`).join('\n')).length, MAX_PERIODS);
  assert.throws(() => parseSeries(Array.from({ length: MAX_PERIODS + 1 }, (_, i) => `${i}, 5`).join('\n')), /At most 60 periods/);
});

test('growth library: period changes use the previous value as the base', () => {
  const { change, pct } = periodChanges(DI_VALUES);
  assert.equal(change[0], null);
  [18, 13.8, -8.8, 29].forEach((c, i) => near(change[i + 1], c, 1e-9));
  [15, 10, (143 / 151.8 - 1) * 100, (172 / 143 - 1) * 100].forEach((p, i) => near(pct[i + 1], p, 1e-9));
  near(pct[3], -5.7971, 5e-5);
  assert.deepEqual(periodChanges([0, 5, 10]).pct, [null, null, 100]);
  assert.deepEqual(periodChanges([-2, 1]).pct, [null, null]);
});

test('growth library: index, cumulative change and CAGR compound correctly', () => {
  const c = compound(DI_VALUES);
  [100, 115, 126.5, 119.16667, 143.33333].forEach((x, i) => near(c.index[i], x, 5e-5));
  near(c.total, 43.3333, 5e-5);
  near(c.cumulative[3], 19.1667, 5e-5);
  near(c.cagr, 100 * ((172 / 120) ** 0.25 - 1), 1e-9);
  near(c.cagr, 9.4175, 5e-5);
  near(compound([100, 121]).cagr, 21, 1e-9);
  near(compound([100, 110, 121]).cagr, 10, 1e-9);
  near(compound([100, 200]).cagr, 100, 1e-9);
  near(compound([50, 50, 50]).cagr, 0, 1e-12);
  near(compound([100, 50]).cagr, -50, 1e-9);
});

test('yoy-growth-table: the default series gives +43.33% in total, CAGR 9.42% and growth of +15%, +10%, −5.80%, +20.28%', () => {
  const o = out(GROWTH);
  near(row(o, 'Total change'), 43.3333, 5e-5);
  near(row(o, 'CAGR'), 9.4175, 5e-5);
  near(row(o, 'Average of the period'), (15 + 10 + (143 / 151.8 - 1) * 100 + (172 / 143 - 1) * 100) / 4, 1e-9);
  near(row(o, 'Highest growth'), 20.2797, 5e-5);
  near(row(o, 'Lowest growth'), -5.7971, 5e-5);
  assert.equal(o.rows.find((r) => r.label === 'Highest growth').hint, 'In 2025');
  assert.equal(o.rows.find((r) => r.label === 'Lowest growth').hint, 'In 2024');
  assert.equal(o.rows[0].hint, '2021 to 2025');
  assert.equal(o.rows[0].unit, '%');
  assert.ok(row(o, 'Average of the period') > row(o, 'CAGR'), 'the arithmetic mean of growth rates is at least the CAGR');
  assert.deepEqual(o.table.head, ['Period', 'Value', 'Change', '% change', 'Index (first = 100)', 'Cumulative %']);
  assert.deepEqual(o.table.rows[0], ['2021', 120, '—', '—', 100, 0]);
  assert.equal(o.table.rows.length, 5);
  near(o.table.rows[2][2], 13.8, 1e-9);
  near(o.table.rows[2][4], 126.5, 1e-9);
  assert.deepEqual(o.table.fmt, ['raw', 'num', 'num', 2, 2, 2]);
});

test('yoy-growth-table: decimal places control the displayed precision', () => {
  const o = out(GROWTH, { dp: '0' });
  assert.equal(o.rows[0].fmt, 0);
  assert.deepEqual(o.table.fmt, ['raw', 'num', 'num', 0, 0, 0]);
  assert.equal(out(GROWTH, { dp: '6' }).rows[1].fmt, 6);
  err(GROWTH, { dp: '7' }, /at most 6/);
  err(GROWTH, { dp: '-1' }, /at least 0/);
});

test('yoy-growth-table: two periods make the CAGR equal the single change, and ties pick the first period', () => {
  const two = out(GROWTH, { data: '2023, 80\n2024, 100' });
  near(row(two, 'Total change'), 25, 1e-9);
  near(row(two, 'CAGR'), 25, 1e-9);
  assert.match(two.rows[1].hint, /over 1 period$/);
  const tie = out(GROWTH, { data: 'A, 100\nB, 110\nC, 121\nD, 100' });
  assert.equal(tie.rows.find((r) => r.label === 'Highest growth').hint, 'In B');
  assert.equal(out(GROWTH, { data: '10\n15' }).table.rows[1][0], 'Period 2');
});

test('yoy-growth-table: percentage-point basis shows differences of rates and the relative change of each rate', () => {
  const o = out(GROWTH, { basis: 'pp', data: '2019, 4.5\n2020, 5.1\n2021, 6.2\n2022, 5.9' });
  assert.equal(o.rows.some((r) => r.label === 'CAGR'), false);
  near(row(o, 'Total change'), 1.4, 1e-9);
  assert.equal(o.rows[0].unit, 'percentage points');
  near(row(o, 'Average change per period'), 1.4 / 3, 1e-9);
  near(row(o, 'Highest change'), 1.1, 1e-9);
  near(row(o, 'Lowest change'), -0.3, 1e-9);
  assert.equal(o.rows.find((r) => r.label === 'Highest change').hint, 'In 2021');
  assert.deepEqual(o.table.head, ['Period', 'Value (%)', 'Change (percentage points)', '% change of the rate']);
  near(o.table.rows[1][2], 0.6, 1e-9);
  near(o.table.rows[1][3], (5.1 / 4.5 - 1) * 100, 1e-9);
  const classic = out(GROWTH, { basis: 'pp', data: '2023, 4\n2024, 5' });
  near(classic.table.rows[1][2], 1, 1e-9);
  near(classic.table.rows[1][3], 25, 1e-9);
  assert.match(classic.note, /\+1 percentage point but \+25%/);
});

test('yoy-growth-table: zero or negative values need the percentage-point basis', () => {
  err(GROWTH, { data: '2019, 0\n2020, 5' }, /above 0/);
  err(GROWTH, { data: '2019, 10\n2020, -5' }, /percentage-point basis/);
  const o = out(GROWTH, { basis: 'pp', data: '2019, -1.2\n2020, 0.5\n2021, 0\n2022, 2' });
  assert.deepEqual(o.table.rows.map((r) => r[3]), ['—', '—', -100, '—']);
  near(o.table.rows[1][2], 1.7, 1e-9);
  err(GROWTH, { data: '2019, 120' }, /at least 2 periods/);
});
