import { fail, round, sum, mean } from '../core/kit.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import { sampleSd } from '../lib/stats-summary.js';
import { parseCounts, parseRaw, parseItemNumbers, scaleLabels, analyseLikert, systematicUnit, parseStrata, allocate, clusterDesign } from '../lib/stats-research.js';
import { parseSurvival, kaplanMeier } from '../lib/stats-survival.js';
import { parseSeries, periodChanges, compound } from '../lib/stats-growth.js';
import { normInv } from '../lib/stats-dist.js';
import { RULES, chooseTest, toolList } from '../lib/stats-guide.js';
import { HEAD, ROWS } from '../lib/stats-methods.js';

const range2 = (b) => `${b.lo.toFixed(2)}–${b.hi.toFixed(2)}`;

// ---------- Likert scale scorer ----------

const LIKERT_DEFAULT = 'Teachers explain concepts clearly, 4, 8, 18, 40, 30\nClassrooms are well equipped, 12, 24, 22, 28, 14\nExams cause too much stress, 10, 20, 25, 30, 15';

function likertOutput({ points, layout, data, reverse, labels }) {
  const k = Number(points), raw = layout === 'raw';
  const parsed = raw ? parseRaw(data, k) : { items: parseCounts(data, k) };
  const reversed = parseItemNumbers(reverse, parsed.items.length);
  const r = analyseLikert(parsed.items, k, reversed, parsed.answers);
  const { labels: names, replaced, given } = scaleLabels(labels, k);
  const ns = r.items.map((s) => s.n), lo = Math.min(...ns), hi = Math.max(...ns);
  const rows = [
    { label: 'Grand mean', value: round(r.grand, 2), fmt: 2, hint: `Average of the ${r.items.length} item means after reverse coding` },
    { label: 'Interpretation of the grand mean', value: names[r.grandBand] },
    { label: 'Items', value: r.items.length, fmt: 'int' },
    { label: 'Respondents', value: raw ? parsed.answers.length : lo === hi ? lo : `${lo}–${hi}`, fmt: 'int', hint: !raw && lo !== hi ? 'The items have different numbers of responses' : undefined },
    reversed.size > 0 && { label: 'Reverse-coded items', value: [...reversed].sort((a, b) => a - b).join(', ') },
    { label: 'Class limits used', value: r.bands.map((b, j) => `${range2(b)} ${names[j]}`).join(' · '), hint: `Class width (k − 1)/k = ${round((k - 1) / k, 3)}` },
  ];
  if (raw && r.complete.length) {
    const t = r.complete, shown = r.totals.slice(0, 30).map((v, i) => `${i + 1}: ${v ?? '—'}`).join(' · ');
    rows.push(
      { label: 'Mean total score', value: round(mean(t), 2), fmt: 2, hint: `${t.length} respondent${t.length === 1 ? '' : 's'} answered every item; the possible range is ${r.items.length} to ${r.items.length * k}` },
      { label: 'Range of total scores', value: `${Math.min(...t)}–${Math.max(...t)}` },
      t.length > 1 && { label: 'SD of total scores', value: round(sampleSd(t), 2), fmt: 2 },
      { label: 'Total score of each respondent', value: r.totals.length > 30 ? `${shown} · …` : shown, hint: 'Respondent number: total; — means a missing answer' },
    );
  }
  const topText = r.top === 1 ? 'top point' : 'top two points';
  return {
    rows,
    table: {
      caption: `${k}-point scale, equal-range interpretation`,
      head: ['Item', 'N', 'Mean (after reversing)', 'SD', 'Verbal interpretation', `% agree (${topText})`, 'Rank'],
      rows: r.items.map((s) => [`${s.label}${s.reversed ? ' (reversed)' : ''}`, s.n, round(s.mean, 2), s.sd == null ? '—' : round(s.sd, 2), names[s.band], round(s.agree, 1), s.rank]),
    },
    note: `Likert items are ordinal, so the means and SDs are descriptive summaries. A reversed item is scored k + 1 − w before averaging, and % agree counts its top points after reversing.${replaced ? ` The labels box had ${given} label${given === 1 ? '' : 's'}, so the standard ${k}-point labels were used.` : ''}`,
  };
}

// ---------- statistical test selector ----------

const OUTCOMES = [['continuous', 'Continuous (interval or ratio)'], ['ordinal', 'Ordinal or ranks'], ['binary', 'Binary (yes/no)'], ['categorical', 'Categorical with 3 or more groups'], ['counts', 'Counts of events (0, 1, 2, …)']];

function selectorOutput(answers) {
  const r = chooseTest(answers);
  const none = 'Not available here';
  const notes = [
    'Guidance only: confirm the design, assumptions and sample size with a supervisor or statistician. "Roughly normal" means no strong skew or outliers in a histogram or Q–Q plot, or at least 30 observations per group.',
    answers.goal === 'agree' && 'For the internal consistency of a multi-item scale use Cronbach’s α (KR-20 for yes/no items): Test item analysis and reliability (item-analysis-reliability).',
    answers.goal === 'relate' && answers.outcome === 'counts' && 'Event counts are ranked here. To model counts from predictors, choose "Predict an outcome".',
  ];
  return {
    rows: [
      { label: 'Recommended test', value: r.test },
      { label: 'Your situation', value: `${r.goal} · ${r.data} · ${r.design}` },
      { label: 'Why it fits', value: r.why },
      { label: 'Fallback when assumptions fail', value: r.fallback },
      { label: 'Assumptions to check', value: r.assumptions },
      { label: 'Effect size to report', value: r.effect },
      { label: 'In UtilityKit', value: r.tools.length ? toolList(r) : none, hint: r.toolNote || undefined },
    ],
    table: {
      caption: 'Decision map (★ marks your case)',
      head: ['Goal', 'Data', 'Groups and design', 'Test', 'Fallback', 'UtilityKit tool id'],
      rows: RULES.map((x) => [`${x === r ? '★ ' : ''}${x.goal}`, x.data, x.design, x.test, x.fallback, x.tools.join(', ') || none]),
    },
    note: notes.filter(Boolean).join(' '),
  };
}

// ---------- sampling plan ----------

const ALLOCATION_NAMES = { proportional: 'Proportional', equal: 'Equal', neyman: 'Neyman', cost: 'Cost-optimal' };
const percentOf = (part, whole) => round((100 * part) / whole, 2);

function systematicOutput({ popN, n, start }) {
  if (n > popN) fail('The sample size cannot be larger than the population');
  const step = Math.ceil(popN / n);
  if (start > step) fail(`The first unit must be between 1 and ${step}, the sampling interval rounded up`);
  const unit = (i) => systematicUnit(popN, n, start, i);
  const first = Array.from({ length: Math.min(n, 10) }, (_, i) => unit(i + 1)).join(', ');
  return {
    rows: [
      { label: 'Sampling interval k', value: round(popN / n, 4), hint: 'N ÷ n: take every kth unit after the random start' },
      { label: 'First selected units', value: n > 10 ? `${first}, …` : first },
      { label: 'Last selected unit', value: unit(n), fmt: 'int' },
      { label: 'Sampling fraction', value: percentOf(n, popN), fmt: 'pct', hint: 'n ÷ N' },
    ],
    note: [
      `Draw the start at random from 1 to ${step}, for example with Random number generator (random-number-generator).`,
      popN % n && 'The interval is not a whole number, so unit i is start + ⌊(i − 1)k⌋ and the selection chances are only roughly equal.',
      'A repeating pattern in the list that matches k can bias a systematic sample, so check how the list is ordered.',
    ].filter(Boolean).join(' '),
  };
}

function stratifiedOutput({ strata, nTotal, alloc }) {
  const s = parseStrata(strata), total = sum(s.map((x) => x.size)), got = allocate(s, nTotal, alloc), name = ALLOCATION_NAMES[alloc];
  return {
    rows: [
      { label: `${name} allocation nₕ`, value: `${got.slice(0, 10).join(' + ')}${got.length > 10 ? ' + …' : ''} = ${nTotal}`, hint: 'In the order of the strata below' },
      { label: 'Population', value: total, fmt: 'int' },
      { label: 'Overall sampling fraction', value: percentOf(nTotal, total), fmt: 'pct' },
    ],
    table: {
      caption: `${name} allocation of ${nTotal} units`,
      head: ['Stratum', 'Size Nₕ', 'Sample nₕ', 'Sampling fraction', 'Weight Nₕ/nₕ'],
      fmt: ['raw', 'int', 'int', 'pct', 'num'],
      rows: [...s.map((x, i) => [x.name, x.size, got[i], percentOf(got[i], x.size), got[i] ? round(x.size / got[i], 3) : '—']), ['Total', total, nTotal, percentOf(nTotal, total), '—']],
    },
    note: [
      'Nₕ/nₕ is the design weight: the number of population units each sampled unit stands for. Neyman allocation minimises the variance of the stratified mean for a fixed total sample, and cost-optimal allocation also uses the cost per unit (Cochran, Sampling Techniques, ch. 5).',
      got.includes(0) && 'A stratum with no sampled unit cannot be estimated and has no weight.',
      got.includes(1) && 'A stratum with one unit cannot give its own variance estimate; aim for at least 2 units per stratum.',
    ].filter(Boolean).join(' '),
  };
}

function clusterOutput({ m, icc, nSrs }) {
  const d = clusterDesign(m, icc, nSrs);
  return {
    rows: [
      { label: 'Design effect (deff)', value: round(d.deff, 4), hint: '1 + (m − 1)ρ' },
      { label: 'Sample size needed', value: d.adjusted, fmt: 'int', hint: `${nSrs} under simple random sampling × deff, rounded up` },
      { label: 'Clusters needed', value: d.clusters, fmt: 'int', hint: `⌈${nSrs} × deff ÷ ${m}⌉` },
      { label: 'Units in those clusters', value: round(d.whole, 4), fmt: 'int', hint: 'Clusters needed × average cluster size' },
    ],
    note: 'The design effect assumes clusters of about equal size m. With ρ = 0, or one unit per cluster (m = 1), clustering costs nothing and deff = 1.',
  };
}

const SAMPLING = { systematic: systematicOutput, stratified: stratifiedOutput, cluster: clusterOutput };

// ---------- Kaplan–Meier ----------

const SURVIVAL_DEFAULT = '3, 1\n5, 1\n6, 0\n8, 1\n8, 1\n10, 0\n12, 1\n14, 1\n15, 0\n18, 1\n20, 0\n24, 0';

function survivalOutput({ data, conf }) {
  const obs = parseSurvival(data), level = Number(conf);
  const km = kaplanMeier(obs, normInv(1 - (1 - level / 100) / 2));
  const cell = (v) => v ?? '—';
  return {
    rows: [
      { label: 'Median survival time', value: km.median ?? 'Not reached', hint: km.median == null ? 'S(t) stays above 0.5 up to the last time' : 'Smallest time with S(t) ≤ 0.5' },
      { label: 'Subjects', value: obs.length, fmt: 'int' },
      { label: 'Events', value: km.events, fmt: 'int' },
      { label: 'Censored', value: km.censored, fmt: 'int' },
    ],
    table: {
      caption: `Kaplan–Meier estimate with ${level}% log–log limits`,
      head: ['Time', 'At risk', 'Events', 'Censored', 'S(t)', 'SE', `Lower ${level}%`, `Upper ${level}%`],
      fmt: ['num', 'int', 'int', 'int', 4, 4, 4, 4],
      rows: km.rows.map((r) => [r.time, r.atRisk, r.events, r.censored, r.surv, cell(r.se), cell(r.lower), cell(r.upper)]),
    },
    note: 'Educational estimate: clinical conclusions need a proper survival analysis (log-rank test, covariates, Cox model). Censoring is assumed unrelated to the outcome, and the limits are unreliable with few subjects or late in follow-up. SE and limits show — where S(t) reaches 0.',
  };
}

// ---------- year-on-year growth ----------

const GROWTH_DEFAULT = '2021, 120\n2022, 138\n2023, 151.8\n2024, 143\n2025, 172';

function growthOutput({ data, basis, dp }) {
  const pts = parseSeries(data), values = pts.map((p) => p.value), pp = basis === 'pp';
  if (!pp && values.some((v) => !(v > 0))) fail('Percentage change needs every value to be above 0. For a series that is already in %, choose the percentage-point basis.');
  const { change, pct } = periodChanges(values), c = pp ? null : compound(values);
  const steps = pts.slice(1).map((p, k) => ({ label: p.label, g: (pp ? change : pct)[k + 1] }));
  const hi = steps.reduce((a, b) => (b.g > a.g ? b : a)), lo = steps.reduce((a, b) => (b.g < a.g ? b : a));
  const unit = pp ? 'percentage points' : '%', what = pp ? 'change' : 'growth';
  const rows = [
    { label: 'Total change', value: pp ? values.at(-1) - values[0] : c.total, fmt: dp, unit, hint: `${pts[0].label} to ${pts.at(-1).label}` },
    !pp && { label: 'CAGR', value: c.cagr, fmt: dp, unit, hint: `Compound growth per period over ${steps.length} period${steps.length === 1 ? '' : 's'}` },
    { label: pp ? 'Average change per period' : 'Average of the period % changes', value: mean(steps.map((s) => s.g)), fmt: dp, unit },
    { label: `Highest ${what}`, value: hi.g, fmt: dp, unit, hint: `In ${hi.label}` },
    { label: `Lowest ${what}`, value: lo.g, fmt: dp, unit, hint: `In ${lo.label}` },
  ];
  return pp ? {
    rows,
    table: { head: ['Period', 'Value (%)', 'Change (percentage points)', '% change of the rate'], fmt: ['raw', 'num', dp, dp], rows: pts.map((p, i) => [p.label, p.value, change[i] ?? '—', pct[i] ?? '—']) },
    note: 'A change between two percentages is measured in percentage points, while the % change of the rate compares the two percentages: 4% to 5% is +1 percentage point but +25%.',
  } : {
    rows,
    table: { head: ['Period', 'Value', 'Change', '% change', 'Index (first = 100)', 'Cumulative %'], fmt: ['raw', 'num', 'num', dp, dp, dp], rows: pts.map((p, i) => [p.label, p.value, change[i] ?? '—', pct[i] ?? '—', c.index[i], c.cumulative[i]]) },
    note: 'CAGR assumes equally spaced periods and compounds the growth, so the simple average of the period % changes is never lower than the CAGR.',
  };
}

export default [
  {
    id: 'likert-scale-scorer', name: 'Likert scale scorer (weighted mean and verbal interpretation)', type: 'calc', group: 'Research methods',
    desc: 'Score Likert items from response counts or raw answers: weighted mean, SD, reverse coding and equal-range verbal interpretation.',
    keywords: ['likert scale', 'weighted mean', 'likert interpretation', '5 point scale mean range', 'reverse coding', 'questionnaire analysis', 'thesis chapter 4', 'rating scale', 'top two box', 'research methodology', 'attitude scale', 'liker scale mean'],
    inputs: [
      S('points', 'Points on the scale', [['3', '3-point'], ['4', '4-point'], ['5', '5-point'], ['6', '6-point'], ['7', '7-point']], '5'),
      S('layout', 'Data layout', [['counts', 'Counts per item'], ['raw', 'Raw responses (one respondent per line)']]),
      TA('data', 'Data', LIKERT_DEFAULT, { maxLength: 30000, rows: 6, help: 'Counts: one item per line as "label, n1, n2, … nk" (counts from the lowest to the highest point). Raw: one respondent per line with one answer per item, separated by commas or spaces; - marks a missing answer.' }),
      T('reverse', 'Reverse-coded items', '3', { required: false, maxLength: 300, help: 'Item numbers of negatively worded statements, e.g. 3, 7. Leave blank for none.' }),
      T('labels', 'Scale labels, lowest to highest', 'Strongly disagree, Disagree, Neutral, Agree, Strongly agree', { required: false, maxLength: 400, help: 'One label per point, separated by commas. Blank, or a different count, uses the standard labels for the scale.' }),
    ],
    compute: likertOutput,
    formula: 'Weighted mean = Σ(w·f)/N with w = 1…k; a reversed item uses w′ = k + 1 − w\nSD = √(Σf(w − mean)²/(N − 1))\nClass width = (k − 1)/k, so the 5-point bands are 1.00–1.80, 1.81–2.60, 2.61–3.40, 3.41–4.20, 4.21–5.00 (Best and Kahn)\n% agree = share of the top two points (the top point on a 3-point scale), after reversing\nGrand mean = average of the item means; rank 1 = highest mean',
  },
  {
    id: 'statistical-test-selector', name: 'Statistical test selector (which test to use)', type: 'calc', group: 'Research methods',
    desc: 'Pick the right test from your aim, data type, groups and pairing, with assumptions, effect size and the UtilityKit tool to use.',
    keywords: ['which statistical test', 'choose statistical test', 't test or anova', 'parametric or nonparametric', 'test selection flowchart', 'hypothesis testing guide', 'chi square or fisher', 'spss test selection', 'assumptions of tests', 'research methodology', 'statistics for thesis', 'statistical test chooser'],
    inputs: [
      S('goal', 'What do you want to do?', [['compare', 'Compare groups'], ['relate', 'Find the relationship between two variables'], ['predict', 'Predict an outcome'], ['one', 'Compare one group with a known value'], ['agree', 'Check agreement or reliability']]),
      S('outcome', 'Type of outcome (or of the first variable)', OUTCOMES, 'continuous'),
      S('other', 'Type of the second variable (relationship only)', OUTCOMES.slice(0, 4), 'continuous'),
      S('groups', 'Number of groups (or raters)', [['2', '2'], ['3', '3 or more']]),
      S('design', 'Design (comparing groups)', [['independent', 'Independent groups'], ['paired', 'Paired or repeated measures']]),
      C('normal', 'Roughly normal data, or n of 30 or more per group', true, { help: 'Looks at skew and outliers, not a formal test. Ignored for ordinal, binary and categorical data.' }),
      S('predictors', 'Number of predictors (prediction only)', [['one', 'One'], ['several', 'Several']]),
    ],
    compute: selectorOutput,
    formula: 'A decision tree from standard texts (Field; Gravetter and Wallnau; Siegel and Castellan):\ngoal → type of data → number of groups → independent or paired → normality\nA parametric test is the first choice when the data are roughly normal (or n ≥ 30 per group); a rank-based test is the fallback for ordinal data, skew or outliers.\nCounts in categories go to chi-square (Fisher\'s exact test when expected counts are small).',
  },
  {
    id: 'research-methods-reference', name: 'Research methods quick reference', type: 'table', group: 'Research methods',
    desc: 'Measurement scales, sampling methods, research designs, validity and reliability types and data-collection tools in one table.',
    keywords: ['research methodology', 'scales of measurement', 'nominal ordinal interval ratio', 'sampling methods', 'probability sampling', 'purposive sampling', 'snowball sampling', 'types of validity', 'ugc net research aptitude', 'research design types', 'kothari', 'shodh pravidhi'],
    head: HEAD,
    rows: ROWS,
    note: 'Sources: Kothari, Research Methodology (2004); Kerlinger and Lee, Foundations of Behavioral Research; Cohen, Manion and Morrison, Research Methods in Education; Creswell, Research Design. Textbooks differ a little in wording and in how they group these terms.',
  },
  {
    id: 'sampling-plan-calculator', name: 'Sampling plan calculator (systematic, stratified, cluster)', type: 'calc', group: 'Research methods',
    desc: 'Sampling interval and selected units for systematic samples, stratum allocation (proportional, Neyman) and cluster design effect.',
    keywords: ['systematic sampling interval', 'stratified sampling allocation', 'proportional allocation', 'neyman allocation', 'cluster sampling design effect', 'sampling fraction', 'sampling weights', 'random start', 'sampling plan', 'research methodology', 'sample selection', 'probability sampling'],
    inputs: [
      S('mode', 'Sampling design', [['systematic', 'Systematic sample'], ['stratified', 'Stratified allocation'], ['cluster', 'Cluster sample (design effect)']]),
      I('popN', 'Systematic: population size N', 1200, { min: 1, max: 1e12 }),
      I('n', 'Systematic: sample size n', 100, { min: 1, max: 1e12 }),
      I('start', 'Systematic: first unit (random start)', 7, { min: 1, max: 1e12, help: 'Between 1 and the interval k rounded up. Draw it at random.' }),
      TA('strata', 'Stratified: strata', 'Urban, 6000, 10, 4\nSemi-urban, 3000, 15, 3\nRural, 1000, 12, 2', { required: false, maxLength: 5000, rows: 4, help: 'One stratum per line: name, size, SD (optional), cost per unit (optional). Neyman needs the SD; cost-optimal needs the SD and the cost.' }),
      I('nTotal', 'Stratified: total sample size', 400, { min: 1, max: 1e12 }),
      S('alloc', 'Stratified: allocation', [['proportional', 'Proportional'], ['equal', 'Equal'], ['neyman', 'Neyman (needs SD)'], ['cost', 'Cost-optimal (needs SD and cost)']]),
      N('m', 'Cluster: average cluster size m', 20, { min: 1, max: 1e9 }),
      N('icc', 'Cluster: intra-class correlation ρ', 0.05, { min: 0, max: 1 }),
      I('nSrs', 'Cluster: sample size under simple random sampling', 384, { min: 1, max: 1e12 }),
    ],
    compute: (v) => SAMPLING[v.mode](v),
    formula: 'Systematic: k = N/n; unit i = start + ⌊(i − 1)k⌋ for i = 1…n, with 1 ≤ start ≤ ⌈k⌉ (Cochran, Sampling Techniques, ch. 8)\nStratified: proportional nₕ = n·Nₕ/N; equal nₕ = n/H; Neyman nₕ = n·NₕSₕ/ΣNᵢSᵢ; cost-optimal nₕ ∝ NₕSₕ/√cₕ (Cochran, ch. 5)\nThe nₕ are rounded by largest remainders so they add up to n, and no stratum gets more than its size; weight = Nₕ/nₕ\nCluster: deff = 1 + (m − 1)ρ (Kish 1965); adjusted sample = n·deff; clusters = ⌈n·deff/m⌉',
  },
  {
    id: 'kaplan-meier', name: 'Kaplan–Meier survival estimator', type: 'calc', group: 'Survival and reliability',
    desc: 'Kaplan–Meier survival table from times and event flags, with Greenwood confidence limits and median survival.',
    keywords: ['kaplan meier', 'survival analysis', 'survival curve', 'censored data', 'median survival', 'greenwood', 'product limit estimator', 'time to event', 'biostatistics', 'reliability', 'km estimator', 'survival probability'],
    inputs: [
      TA('data', 'Time and event, one subject per line', SURVIVAL_DEFAULT, { maxLength: 5000, rows: 8, help: '"time, event" with event 1 = the event happened and 0 = censored (lost to follow-up or still event-free). Up to 300 subjects.' }),
      S('conf', 'Confidence level', [['90', '90%'], ['95', '95%'], ['99', '99%']], '95'),
    ],
    compute: survivalOutput,
    formula: 'S(t) = Π (1 − dᵢ/nᵢ) over the event times tᵢ ≤ t, with dᵢ events among the nᵢ at risk (Kaplan and Meier 1958)\nGreenwood: Var S(t) = S(t)²·Σ dᵢ/(nᵢ(nᵢ − dᵢ)); SE = √Var\nLog–log limits: S(t)^exp(±z·√Σ dᵢ/(nᵢ(nᵢ − dᵢ)) / |ln S(t)|) with z = 1.645, 1.960, 2.576 (Collett, Modelling Survival Data in Medical Research)\nMedian = smallest time with S(t) ≤ 0.5; if S(t) is exactly 0.5 up to the next event, the midpoint of that stretch\nA subject censored at an event time stays in that risk set',
  },
  {
    id: 'yoy-growth-table', name: 'Year-on-year growth table', type: 'calc', group: 'Time series',
    desc: 'Period-to-period change, growth %, index and CAGR for a series, as used in data interpretation sets.',
    keywords: ['year on year growth', 'yoy', 'percentage change table', 'growth rate', 'data interpretation', 'di', 'line graph', 'bar graph', 'cagr', 'average growth', 'index number', 'percentage point'],
    inputs: [
      TA('data', 'Period and value, one per line', GROWTH_DEFAULT, { maxLength: 5000, rows: 6, help: '"period, value" in time order, for example "2024, 143". From 2 to 60 periods.' }),
      S('basis', 'Change measured as', [['pct', '% change'], ['pp', 'Percentage-point change (series already in %)']]),
      I('dp', 'Decimal places', 2, { min: 0, max: 6 }),
    ],
    compute: growthOutput,
    formula: 'Growth gₜ = (Vₜ − Vₜ₋₁)/Vₜ₋₁ × 100\nIndex = Vₜ/V₁ × 100; cumulative % = (Vₜ/V₁ − 1) × 100\nCAGR = (Vₙ/V₁)^(1/(n − 1)) − 1, where n is the number of values listed, so n − 1 intervals\nPercentage-point change = Vₜ − Vₜ₋₁ for a series already in % (R.S. Aggarwal, Data Interpretation)',
  },
];
