import { fail, round, mean, parseList } from '../core/kit.js';
import { N, I, TA, C, S } from '../lib/inputs.js';
import { distribution } from '../lib/stats-continuous.js';
import { parseGroups, postHoc, parseCells, twoWayReplicated } from '../lib/stats-anova.js';
import { parseTable, pca } from '../lib/stats-multivariate.js';
import { controlChart, capability, sigmaFromDpmo, dpmoFromSigma, SIGMA_SHIFT } from '../lib/stats-quality.js';
import { dixon, grubbs } from '../lib/stats-outlier.js';
import { sampleSd } from '../lib/stats-summary.js';

// ---------- shared helpers ----------

/** Round to `digits` significant digits for display; other values pass through. */
const sg = (v, digits = 6) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(digits)) : v);
/** Compact text for a number inside a sentence. */
const ns = (v, digits = 6) => String(sg(v, digits));
const pRow = (label, p) => ({ label, value: sg(p), fmt: p > 0 && p < 1e-4 ? 'sci' : 'num' });
const pCell = (p) => (p < 1e-4 ? '<0.0001' : sg(p, 4));
const pText = (p) => (p < 1e-4 ? 'p < 0.0001' : `p = ${sg(p, 3)}`);
const joined = (xs, digits = 4) => xs.map((x) => ns(x, digits)).join(', ');
const BOUND = 1e12;

const alphaIn = S('alpha', 'Significance level α', [['0.1', '0.10'], ['0.05', '0.05'], ['0.01', '0.01']], '0.05');

// ---------- continuous distributions ----------

const DIST_OPTIONS = [
  ['gamma', 'Gamma (shape k, scale θ)'], ['beta', 'Beta (α, β)'], ['weibull', 'Weibull (shape k, scale λ)'],
  ['lognormal', 'Lognormal (μ, σ of ln X)'], ['pareto', 'Pareto (xₘ, α)'],
];

function distributionRows({ dist, p1, p2, mode, x, x2, prob }) {
  const d = distribution(dist, p1, p2);
  let at = x, main;
  if (mode === 'quantile') {
    if (!(prob > 0 && prob < 1)) fail('For a quantile, the probability must be strictly between 0 and 1');
    at = d.quantile(prob);
    main = { label: `x with P(X ≤ x) = ${ns(prob)}`, value: sg(at) };
  } else if (mode === 'between') {
    if (x2 == null) fail('Enter x₂ to find P(x₁ < X < x₂)');
    const [lo, hi] = x <= x2 ? [x, x2] : [x2, x];
    main = { label: `P(${ns(lo)} < X < ${ns(hi)})`, value: sg(Math.max(0, lo > d.median ? d.sf(lo) - d.sf(hi) : d.cdf(hi) - d.cdf(lo))) };
  } else if (mode === 'above') {
    main = { label: `P(X > ${ns(x)})`, value: sg(d.sf(x)) };
  } else {
    main = { label: `P(X ≤ ${ns(x)})`, value: sg(d.cdf(x)) };
  }
  // Infinity is a true infinite moment only for the Pareto; elsewhere it means the value overflowed.
  const big = dist === 'pareto' ? 'Infinite' : 'Too large to show';
  const show = (v) => (Number.isFinite(v) ? sg(v) : Number.isNaN(v) ? 'Undefined' : big);
  const weibull = dist === 'weibull';
  const hazard = weibull && at >= 0 ? d.hazard(at) : 0;
  return [
    main,
    mode === 'below' && { label: `P(X > ${ns(x)})`, value: sg(d.sf(x)) },
    mode === 'above' && { label: `P(X ≤ ${ns(x)})`, value: sg(d.cdf(x)) },
    { label: `Density f(${ns(at)})`, value: Number.isFinite(d.pdf(at)) ? sg(d.pdf(at)) : 'Unbounded at this point' },
    { label: 'Mean', value: show(d.mean) },
    { label: 'Median', value: show(d.median) },
    { label: 'Variance', value: show(d.variance) },
    { label: 'Standard deviation', value: show(d.sd) },
    { label: 'Mode', value: typeof d.mode === 'string' ? d.mode : show(d.mode) },
    weibull && { label: `Hazard rate h(${ns(at)})`, value: Number.isFinite(hazard) ? sg(hazard) : 'Unbounded at this point' },
    weibull && { label: `Reliability R(${ns(at)}) = P(X > x)`, value: sg(d.sf(at)) },
    weibull && { label: 'B10 life (time by which 10% have failed)', value: show(d.quantile(0.1)) },
  ];
}

// ---------- ANOVA ----------

const POST_HOC = { tukey: 'Tukey HSD', lsd: 'Fisher LSD', bonferroni: 'Bonferroni' };
const NOTES = {
  tukey: 'Tukey–Kramer HSD controls the family-wise error rate for all pairs and also handles unequal group sizes.',
  lsd: 'Fisher LSD does not adjust for the number of comparisons; use it after a significant overall F test.',
  bonferroni: 'Bonferroni multiplies every p-value by the number of pairs, which is conservative when there are many groups.',
};

function postHocOutput({ data, method, alpha }) {
  const groups = parseGroups(data), a = Number(alpha), r = postHoc(groups, method, a), name = POST_HOC[method];
  const crits = r.pairs.map((p) => p.crit), lo = Math.min(...crits), hi = Math.max(...crits);
  const equal = hi - lo <= 1e-9 * hi;
  const sig = r.pairs.filter((p) => p.significant).length;
  return {
    rows: [
      { label: `Critical difference (${name})`, value: equal ? sg(lo) : `${ns(lo)} to ${ns(hi)}`, hint: equal ? 'Two means differ significantly when they are further apart than this' : 'Varies with the group sizes: see the critical difference of each pair below' },
      { label: 'Letter groups, highest mean first', value: r.order.map((i) => `${groups[i].name} (${ns(r.means[i], 5)}) ${r.letters[i]}`).join(' · '), hint: 'Groups sharing a letter do not differ significantly' },
      { label: 'Significant pairs', value: `${sig} of ${r.pairs.length}` },
      { label: 'ANOVA F statistic', value: sg(r.F) },
      pRow('p-value (ANOVA)', r.p),
      { label: 'Error mean square (MSE)', value: sg(r.mse) },
      { label: 'Degrees of freedom (groups, error)', value: `${r.k - 1}, ${r.dfE}` },
      { label: 'Grand mean', value: sg(r.grand) },
      r.cv != null && { label: 'Coefficient of variation (CV)', value: sg(r.cv, 4), fmt: 'pct', hint: '√MSE ÷ grand mean × 100' },
    ],
    table: {
      caption: `${name} comparisons at α = ${a}`,
      head: ['Comparison', 'Mean difference', 'Critical difference', `${r.stat} statistic`, 'Adjusted p', 'Significant?'],
      rows: r.pairs.map((p) => [`${groups[p.i].name} − ${groups[p.j].name}`, sg(p.diff), sg(p.crit), sg(p.stat), pCell(p.p), p.significant ? 'Yes' : 'No']),
    },
    note: `${NOTES[method]} Assumes normal errors with equal variances in all groups.`,
  };
}

function twoWayOutput({ data, alpha }) {
  const { levelsA, levelsB, grid } = parseCells(data), a = Number(alpha), r = twoWayReplicated(grid);
  if (!(r.mse > 0)) fail('The replicates inside each cell are identical, so there is no error variance and F is undefined');
  const [A, B, AB] = r.effects;
  const line = (e) => `F(${e.df}, ${r.dfE}) = ${ns(e.F, 4)}, ${pText(e.p)}: ${e.p < a ? 'significant' : 'not significant'}`;
  const dash = '—';
  return {
    rows: [
      { label: 'Interaction A × B', value: line(AB) },
      { label: 'Factor A (first name on each line)', value: line(A) },
      { label: 'Factor B (second name on each line)', value: line(B) },
      {
        label: 'Interpretation',
        value: AB.p < a
          ? 'The interaction is significant: the effect of one factor depends on the level of the other, so judge the main effects with care and compare the cell means.'
          : 'There is no significant interaction, so the main effects of A and B can be interpreted separately.',
      },
      { label: 'Error mean square (MSE)', value: sg(r.mse), hint: `${r.dfE} degrees of freedom` },
      { label: 'Grand mean', value: sg(r.grand) },
      ...levelsA.map((name, i) => ({ label: `Cell means, A = ${name}`, value: `${levelsB.map((b, j) => `${b}: ${ns(r.cellMeans[i][j], 5)}`).join(' · ')} · row mean ${ns(r.rowMeans[i], 5)}` })),
      { label: 'Column means (B levels)', value: levelsB.map((b, j) => `${b}: ${ns(r.colMeans[j], 5)}`).join(' · ') },
    ],
    table: {
      caption: `Two-way ANOVA, ${r.a} × ${r.b} design with ${r.n} replicates per cell`,
      head: ['Source', 'SS', 'df', 'MS', 'F', 'p-value', 'Partial η²'],
      rows: [
        ...r.effects.map((e) => [e.source, sg(e.ss), e.df, sg(e.ms), sg(e.F), pCell(e.p), sg(e.eta2, 4)]),
        ['Error', sg(r.sse), r.dfE, sg(r.mse), dash, dash, dash],
        ['Total', sg(r.sst), r.a * r.b * r.n - 1, dash, dash, dash, dash],
      ],
    },
    note: 'Balanced design only (every combination of A and B with the same number of replicates). The one-observation-per-cell version is the two-way ANOVA without replication.',
  };
}

// ---------- PCA ----------

function pcaOutput({ data, scale, comps }) {
  const t = parseTable(data), r = pca(t.data, t.names, scale), m = Math.min(comps, r.p);
  const pcs = Array.from({ length: m }, (_, i) => `PC${i + 1}`), blank = pcs.map(() => '');
  const cumulative = r.explained.map((_, i) => 100 * r.explained.slice(0, i + 1).reduce((a, b) => a + b, 0));
  const cut = scale ? 1 : r.total / r.p, kaiser = r.values.filter((v) => v > cut).length;
  return {
    rows: [
      { label: `Variance explained by ${m === 1 ? 'PC1' : `PC1–PC${m}`}`, value: sg(cumulative[m - 1], 5), fmt: 'pct' },
      { label: 'All eigenvalues', value: joined(r.values) },
      { label: scale ? 'Kaiser rule: components with eigenvalue > 1' : `Components with eigenvalue above the average (${ns(cut, 4)})`, value: kaiser, fmt: 'int' },
      { label: 'Observations × variables', value: `${r.n} × ${r.p}` },
      { label: 'Total variance', value: sg(r.total), hint: scale ? 'Equals the number of variables for standardised data' : 'Sum of the variable variances' },
    ],
    table: {
      caption: scale ? 'Principal components of the correlation matrix' : 'Principal components of the covariance matrix',
      head: ['Item', ...pcs],
      rows: [
        ['Eigenvalue', ...r.values.slice(0, m).map((v) => sg(v))],
        ['% of variance', ...r.explained.slice(0, m).map((v) => sg(100 * v, 4))],
        ['Cumulative %', ...cumulative.slice(0, m).map((v) => sg(v, 4))],
        ['Loadings (eigenvectors)', ...blank],
        ...r.names.map((name, j) => [name, ...r.vectors.slice(0, m).map((v) => sg(v[j], 4))]),
        ['Scores (first 20 observations)', ...blank],
        ...r.scores.slice(0, 20).map((s, i) => [`Obs ${i + 1}`, ...s.slice(0, m).map((v) => sg(v, 4))]),
      ],
    },
    note: 'The sign of a component is arbitrary; here the largest loading of each component is positive. Standardise when the variables have different units or scales.',
  };
}

// ---------- quality control ----------

const CHARTS = [
  ['xbar-r', 'X̄–R chart (subgroup means and ranges)'], ['xbar-s', 'X̄–S chart (subgroup means and SDs)'], ['imr', 'I–MR chart (individual values)'],
  ['p', 'p chart (fraction defective)'], ['np', 'np chart (number defective)'], ['c', 'c chart (defects per unit)'], ['u', 'u chart (defects per varying unit)'],
];
const CENTRE = { 'X̄': 'X̿', R: 'R̄', S: 'S̄', X: 'X̄', MR: 'MR̄', p: 'p̄', np: 'np̄', c: 'c̄', u: 'ū' };
const limitText = (xs) => (Math.min(...xs) === Math.max(...xs) ? sg(xs[0]) : `${ns(Math.min(...xs))} to ${ns(Math.max(...xs))} (varies with sample size)`);

function chartOutput({ chart, data, n, k }) {
  const r = controlChart(chart, data, k, n);
  const flagged = r.panels.flatMap((p) => {
    const hits = p.status.flatMap((s, i) => (s.startsWith('In') || s === '—' ? [] : [`${i + 1} (${s[0].toLowerCase()}${s.slice(1)})`]));
    return hits.length ? [`${p.name} chart: ${hits.slice(0, 12).join(', ')}${hits.length > 12 ? ', …' : ''}`] : [];
  });
  const varying = (p) => new Set(p.ucl).size > 1 || new Set(p.lcl).size > 1;
  return {
    rows: [
      ...r.panels.flatMap((p) => [
        { label: `${p.name} chart: upper control limit (UCL)`, value: limitText(p.ucl) },
        { label: `${p.name} chart: centre line (${CENTRE[p.name]})`, value: sg(p.cl) },
        { label: `${p.name} chart: lower control limit (LCL)`, value: limitText(p.lcl) },
      ]),
      { label: 'Points outside the limits', value: flagged.length ? flagged.join('; ') : 'None', hint: 'Check runs and trends as well' },
      r.constants && { label: 'Constants used', value: r.constants.map(([name, v]) => `${name} = ${round(v, 4)}`).join(', ') },
      r.sigma != null && { label: 'Estimated process σ', value: sg(r.sigma) },
    ],
    table: {
      caption: `${CHARTS.find(([id]) => id === chart)[1]}, limits at ±${k}σ`,
      head: [chart === 'imr' ? 'Observation' : 'Subgroup', ...r.info.map(([h]) => h), ...r.panels.flatMap((p) => [p.name, ...(varying(p) ? ['UCL', 'LCL'] : []), `${p.name} status`])],
      rows: r.panels[0].values.map((_, i) => [
        i + 1, ...r.info.map(([, v]) => v[i]),
        ...r.panels.flatMap((p) => [p.values[i] == null ? '—' : sg(p.values[i]), ...(varying(p) ? [sg(p.ucl[i]), sg(p.lcl[i])] : []), p.status[i]]),
      ]),
    },
    note: 'Limits assume a stable process (phase I): drop points with a known special cause and recalculate. A negative lower limit is shown as 0. Constants follow the published table for subgroup sizes 2–25.',
  };
}

const VERDICTS = [[1.67, 'Excellent (Cpk ≥ 1.67)'], [1.33, 'Capable (Cpk ≥ 1.33)'], [1, 'Marginal (1.00 ≤ Cpk < 1.33): tighten the process'], [-Infinity, 'Not capable (Cpk < 1.00)']];
const sigmaText = (z) => (Number.isFinite(z) ? sg(z) : z > 0 ? 'Beyond 38σ' : 'Below −38σ');

function capabilityOutput({ usl, lsl, source, data, mean: mu, sd, sdw, defects, units, opps, sigma }) {
  if (!(usl > lsl)) fail('The upper specification limit must be greater than the lower limit');
  if ((defects == null) !== (units == null)) fail('For DPMO, enter both the number of defects and the number of units');
  let m = mu, s = sd, count = null;
  if (source === 'data') {
    const xs = parseList(data, { min: 2, label: 'Data' });
    [m, s, count] = [mean(xs), sampleSd(xs), xs.length];
    if (!Number.isFinite(m) || !Number.isFinite(s)) fail('These values are too large to analyse');
    if (!(s > 0)) fail('All values are identical, so the standard deviation is zero');
  }
  const c = capability({ lsl, usl, mean: m, sd: s, sdw }), z = c.zBench;
  const dpmo = defects == null ? null : (defects / (units * (opps ?? 1))) * 1e6;
  if (dpmo > 1e6) fail('Defects cannot exceed units × opportunities per unit');
  const idx = (label, v, hint) => ({ label, value: sg(v, 5), hint });
  const within = sdw == null ? '' : ' (within-subgroup σ)', same = sdw == null ? ' because no within-subgroup SD was entered' : undefined;
  return [
    idx(`Cpk${within}`, c.cpk, 'The smaller of Cpu and Cpl: capability of the process as centred'),
    idx(`Cp${within}`, c.cp, 'Specification width ÷ 6σ: capability if the process were centred'),
    idx('Cpu', c.cpu), idx('Cpl', c.cpl),
    idx('Pp (overall σ)', c.pp, same && `Equals Cp${same}`),
    idx('Ppk (overall σ)', c.ppk, same && `Equals Cpk${same}`),
    { label: 'Capability verdict', value: VERDICTS.find(([min]) => c.cpk >= min)[1] },
    { label: 'Expected ppm below LSL', value: sg(c.ppmBelow) },
    { label: 'Expected ppm above USL', value: sg(c.ppmAbove) },
    { label: 'Expected ppm outside specification', value: sg(c.ppm) },
    { label: 'Expected yield', value: sg(c.yieldPct, 8), fmt: 'pct' },
    { label: 'Z bench (sigma level without a shift)', value: sigmaText(z) },
    { label: `Sigma level with the +${SIGMA_SHIFT}σ shift`, value: sigmaText(z + SIGMA_SHIFT), hint: 'A convention for long-term drift, not a law' },
    count != null && { label: 'Mean and SD of the data', value: `${ns(m)}, ${ns(s)} (n = ${count})` },
    dpmo != null && { label: 'DPMO from the defect counts', value: sg(dpmo) },
    dpmo != null && { label: `Sigma level from DPMO (+${SIGMA_SHIFT}σ shift)`, value: sigmaText(sigmaFromDpmo(dpmo)) },
    sigma != null && { label: `DPMO at ${ns(sigma)} sigma (+${SIGMA_SHIFT}σ shift)`, value: sg(dpmoFromSigma(sigma)) },
  ];
}

// ---------- outliers ----------

function outlierOutput({ data, test, conf }) {
  const xs = parseList(data, { min: 3, label: 'Data' }), level = Number(conf);
  if (xs.length > 200) fail('At most 200 values');
  if (xs.every((x) => x === xs[0])) fail('All values are identical, so there is no suspect value');
  if (test === 'dixon' && xs.length > 10) fail(`Dixon's Q is tabulated for 3 to 10 values (you entered ${xs.length}); use Grubbs for larger samples`);
  const r = test === 'dixon' ? dixon(xs, level) : grubbs(xs, level);
  const rest = xs.filter((_, i) => i !== xs.indexOf(r.value));
  const q = test === 'dixon';
  return [
    { label: 'Verdict', value: r.outlier ? `Outlier: ${ns(r.value)} can be rejected at ${level}% confidence` : `Not an outlier: ${ns(r.value)} is retained at ${level}% confidence` },
    { label: `Suspect value (${r.side === 'high' ? 'highest' : 'lowest'})`, value: r.value },
    { label: q ? 'Q statistic (gap ÷ range)' : 'G statistic (|x − mean| ÷ s)', value: sg(r.stat) },
    { label: `Critical value (${level}%, n = ${r.n})`, value: sg(r.crit, 5) },
    q && { label: 'Gap to the nearest value', value: sg(Math.abs(r.value - r.neighbour)) },
    q && { label: 'Range', value: sg(r.range) },
    !q && pRow('Approximate p-value', r.p),
    { label: 'Mean (all values)', value: sg(mean(xs)) },
    { label: 'SD (all values)', value: sg(sampleSd(xs)) },
    { label: 'Mean (without the suspect)', value: sg(mean(rest)) },
    { label: 'SD (without the suspect)', value: sg(sampleSd(rest)) },
  ];
}

export default [
  {
    id: 'continuous-distributions-extra', name: 'Gamma, beta, Weibull, lognormal and Pareto distributions', type: 'calc', group: 'Distributions',
    desc: 'Probabilities, quantiles, mean and variance of the gamma, beta, Weibull, lognormal and Pareto distributions.',
    keywords: ['gamma distribution', 'beta distribution', 'weibull distribution', 'lognormal distribution', 'pareto distribution', 'reliability engineering', 'survival time', 'hazard rate', 'gate statistics', 'msc statistics', 'weibul distribtion', 'vitaran'],
    inputs: [
      S('dist', 'Distribution', DIST_OPTIONS, 'weibull'),
      N('p1', 'Parameter 1', 1.5, { min: -1e6, max: 1e6, help: 'Gamma k · beta α · Weibull k · lognormal μ (any real number) · Pareto xₘ' }),
      N('p2', 'Parameter 2', 1000, { gt: 0, max: 1e6, help: 'Gamma θ · beta β · Weibull λ · lognormal σ · Pareto α' }),
      S('mode', 'Find', [['below', 'P(X ≤ x)'], ['above', 'P(X > x)'], ['between', 'P(x₁ < X < x₂)'], ['quantile', 'Quantile: x for a given probability']]),
      N('x', 'x (or x₁)', 800, { min: -BOUND, max: BOUND }),
      N('x2', 'x₂ (for P(x₁ < X < x₂))', 1200, { min: -BOUND, max: BOUND, optional: true }),
      N('prob', 'Probability (for the quantile)', 0.5, { min: 0, max: 1 }),
    ],
    compute: distributionRows,
    formula: 'Gamma: F(x) = P(k, x/θ) (regularised incomplete gamma), mean kθ, variance kθ²\nBeta: F(x) = Iₓ(α, β), mean α/(α + β), variance αβ/((α + β)²(α + β + 1))\nWeibull: F(x) = 1 − e^−(x/λ)ᵏ, h(x) = (k/λ)(x/λ)ᵏ⁻¹, B10 = λ(−ln 0.9)^(1/k), mean λΓ(1 + 1/k)\nLognormal: F(x) = Φ((ln x − μ)/σ), mean e^(μ + σ²/2), median e^μ\nPareto: F(x) = 1 − (xₘ/x)^α for x ≥ xₘ, mean αxₘ/(α − 1) for α > 1',
    note: 'For the lognormal, μ and σ are the mean and SD of ln X, not of X. Quantiles of the gamma and beta come from bisection on the CDF.',
  },
  {
    id: 'anova-post-hoc', name: 'ANOVA post-hoc tests (Tukey HSD, LSD/CD, Bonferroni)', type: 'calc', group: 'Hypothesis tests',
    desc: 'Pairwise comparisons after one-way ANOVA with Tukey HSD, Fisher LSD (critical difference) or Bonferroni.',
    keywords: ['tukey hsd', 'post hoc test', 'critical difference', 'cd lsd', 'bonferroni', 'multiple comparison', 'pairwise comparison anova', 'tukey kramer', 'studentized range', 'fisher lsd', 'anova agriculture', 'icar jrf'],
    inputs: [
      TA('data', 'Groups (one per line)', 'Control: 21.6, 20.5, 22.0, 20.9, 21.0\nOrganic manure: 22.8, 21.5, 22.9, 21.6, 21.7\nChemical fertiliser: 23.8, 22.4, 23.9, 22.7, 22.2', { maxLength: 5000, help: 'Write "Name: value, value, …" on each line (2 to 20 groups); the name is optional' }),
      S('method', 'Method', [['tukey', 'Tukey HSD'], ['lsd', 'Fisher LSD (critical difference)'], ['bonferroni', 'Bonferroni']]),
      alphaIn,
    ],
    compute: postHocOutput,
    formula: 'MSE = SSE/(N − k);  F = MSB/MSE;  CV % = √MSE / grand mean × 100\nTukey–Kramer: q = |ȳᵢ − ȳⱼ| / √((MSE/2)(1/nᵢ + 1/nⱼ)), compared with the studentized range q(α; k, N − k)\nFisher LSD (CD) = t(α/2, N − k)·√(MSE(1/nᵢ + 1/nⱼ)); for equal n: t·√(2·MSE/n)\nBonferroni: each p-value × k(k − 1)/2',
  },
  {
    id: 'two-way-anova-replication', name: 'Two-way ANOVA with replication (factorial)', type: 'calc', group: 'Hypothesis tests',
    desc: 'Two-factor ANOVA with equal replicates per cell: both main effects, the interaction and the full ANOVA table.',
    keywords: ['two way anova with replication', 'factorial anova', 'interaction effect', 'two factor anova', 'a x b factorial design', 'anova with interaction', 'main effects', 'bsc statistics', 'factorial experiment', 'msc agriculture', 'anova table', 'prasaran vishleshan'],
    inputs: [
      TA('data', 'Cells (one per line)', 'V1 | N0: 4.1 4.3 4.0\nV1 | N1: 5.2 5.0 5.4\nV1 | N2: 5.9 6.1 5.8\nV2 | N0: 4.7 4.9 4.6\nV2 | N1: 5.2 5.4 5.1\nV2 | N2: 5.5 5.4 5.6', { maxLength: 6000, rows: 8, help: 'Write "A level | B level: replicate values" for every combination, with the same number of replicates in each cell' }),
      alphaIn,
    ],
    compute: twoWayOutput,
    formula: 'SSA = bn·Σ(ȳᵢ.. − ȳ...)²;  SSB = an·Σ(ȳ.ⱼ. − ȳ...)²;  SSAB = n·ΣΣ(ȳᵢⱼ. − ȳᵢ.. − ȳ.ⱼ. + ȳ...)²\nSSE = ΣΣΣ(yᵢⱼₖ − ȳᵢⱼ.)²;  df = a − 1, b − 1, (a − 1)(b − 1), ab(n − 1)\nF = MS/MSE for each effect;  partial η² = SS/(SS + SSE)',
  },
  {
    id: 'pca', name: 'Principal component analysis (PCA)', type: 'calc', group: 'Multivariate statistics',
    desc: 'Principal component analysis of a small data table: eigenvalues, explained variance, loadings and scores.',
    keywords: ['pca', 'principal component analysis', 'eigenvalues and eigenvectors', 'loadings', 'scores', 'explained variance', 'scree plot', 'dimensionality reduction', 'multivariate analysis', 'chemometrics', 'msc statistics', 'principle component analysis'],
    inputs: [
      TA('data', 'Data table (one observation per line)', 'Maths Physics Chemistry English Hindi\n78 72 75 68 70\n85 80 82 74 71\n62 58 65 80 83\n90 88 85 66 62\n55 50 58 85 88\n70 68 72 60 64\n95 91 89 75 78\n48 52 50 72 70\n66 61 64 90 86\n82 79 77 58 55\n74 70 73 82 85\n58 55 60 70 66', { maxLength: 20000, rows: 8, help: 'Up to 200 rows and 8 numeric columns, separated by commas, tabs or spaces; an optional first row names the variables' }),
      C('scale', 'Standardise the variables (use the correlation matrix)', true),
      I('comps', 'Components to show', 2, { min: 1, max: 8 }),
    ],
    compute: pcaOutput,
    formula: 'Centre (and, if standardised, scale) every column to get Z.  S = ZᵀZ/(n − 1) is the covariance or correlation matrix.\nEigen-decompose S = VΛVᵀ by Jacobi rotations; the columns of V are the loadings.\n% variance of PCᵢ = λᵢ/Σλ;  scores = Z·V',
  },
  {
    id: 'control-chart-limits', name: 'Control chart limits (X̄–R, X̄–S, I–MR, p, np, c, u)', type: 'calc', group: 'Quality control',
    desc: 'Centre line and 3σ limits for X̄–R, X̄–S, I–MR, p, np, c and u charts, with out-of-control points flagged.',
    keywords: ['control chart', 'x bar r chart', 'p chart', 'c chart', 'u chart', 'ucl lcl', 'spc', 'statistical process control', 'shewhart chart', 'quality control', 'btech production engineering', 'gunvatta niyantran'],
    inputs: [
      S('chart', 'Chart', CHARTS),
      TA('data', 'Data', '25.02 24.98 25.01 25.00 24.99\n25.03 25.01 24.97 25.02 25.00\n24.99 25.00 25.04 24.98 25.01\n25.01 25.02 25.00 24.96 25.03\n24.98 25.00 25.03 25.01 24.99\n25.00 24.99 25.02 25.01 24.97\n25.02 25.00 24.98 25.01 25.03\n25.06 25.07 25.05 25.08 25.04\n24.97 25.01 25.00 24.99 25.02\n25.01 24.98 25.02 25.00 25.01', { maxLength: 10000, rows: 8, help: 'X̄ charts: one subgroup per line (2 to 25 values). I–MR: the values in time order. p, np, u: "count, sample size" per line. c: one count per line.' }),
      I('n', 'Sample size n (p, np and u charts)', '', { optional: true, min: 1, max: 10000, help: 'Used only for lines that give a count without a sample size' }),
      N('k', 'Limit width k (σ multiplier)', 3, { min: 1, max: 6 }),
    ],
    compute: chartOutput,
    formula: 'X̄ chart: X̿ ± A₂R̄;  R chart: D₃R̄ to D₄R̄;  X̄–S: X̿ ± A₃S̄ and B₃S̄ to B₄S̄\nI–MR: X̄ ± (k/d₂)·MR̄ with d₂ = 1.128 (2.66 for k = 3); MR chart UCL = D₄·MR̄ (3.267·MR̄)\np: p̄ ± k√(p̄(1 − p̄)/n);  np: np̄ ± k√(np̄(1 − p̄));  c: c̄ ± k√c̄;  u: ū ± k√(ū/n)\nA₂ = k/(d₂√n), D₄ = 1 + k·d₃/d₂, A₃ = k/(c₄√n), B₄ = 1 + k√(1 − c₄²)/c₄',
  },
  {
    id: 'process-capability', name: 'Process capability (Cp, Cpk, Pp, Ppk) and sigma level', type: 'calc', group: 'Quality control',
    desc: 'Cp, Cpk, Pp, Ppk, expected ppm out of specification and sigma level from data or a mean and SD.',
    keywords: ['cpk', 'cp', 'process capability', 'six sigma', 'dpmo', 'sigma level', 'ppm defective', 'pp ppk', 'capability index', 'process yield', 'green belt', 'btech industrial engineering'],
    inputs: [
      N('usl', 'Upper specification limit (USL)', 10.5, { min: -BOUND, max: BOUND }),
      N('lsl', 'Lower specification limit (LSL)', 9.5, { min: -BOUND, max: BOUND }),
      S('source', 'Process data', [['summary', 'Mean and standard deviation'], ['data', 'Raw data']]),
      TA('data', 'Raw data (used when "Raw data" is chosen)', '', { required: false, maxLength: 10000, help: 'Numbers separated by commas, spaces or new lines' }),
      N('mean', 'Process mean', 10.02, { min: -BOUND, max: BOUND }),
      N('sd', 'Overall standard deviation', 0.12, { gt: 0, max: BOUND }),
      N('sdw', 'Within-subgroup SD (optional, for Cp and Cpk)', '', { optional: true, gt: 0, max: BOUND, help: 'Leave blank to use the overall SD for all four indices' }),
      I('defects', 'Defects found (optional, for DPMO)', '', { optional: true, min: 0, max: 1e12 }),
      I('units', 'Units inspected (optional, for DPMO)', '', { optional: true, min: 1, max: 1e12 }),
      I('opps', 'Opportunities per unit (optional, default 1)', '', { optional: true, min: 1, max: 1e9 }),
      N('sigma', 'Sigma level to convert to DPMO (optional)', '', { optional: true, min: -10, max: 12 }),
    ],
    compute: capabilityOutput,
    formula: 'Cp = (USL − LSL)/6σ;  Cpu = (USL − μ)/3σ;  Cpl = (μ − LSL)/3σ;  Cpk = min(Cpu, Cpl)\nCp and Cpk use the within-subgroup σ, Pp and Ppk the overall SD\nppm = 10⁶·[Φ((LSL − μ)/σ) + 1 − Φ((USL − μ)/σ)];  Z bench = Φ⁻¹(1 − ppm/10⁶)\nDPMO = defects/(units × opportunities) × 10⁶;  sigma level = Φ⁻¹(1 − DPMO/10⁶) + 1.5',
    note: 'Assumes a stable, roughly normal process. The 1.5σ shift is a Six Sigma convention, not a law. A Cpk of 1.33 or more is a common target; follow your customer’s requirement.',
  },
  {
    id: 'outlier-tests', name: 'Outlier tests (Dixon Q and Grubbs)', type: 'calc', group: 'Descriptive statistics',
    desc: 'Test whether the most extreme value in a small data set is an outlier using Dixon Q or Grubbs G.',
    keywords: ['dixon q test', 'grubbs test', 'outlier test', 'q test', 'rejection of data', 'outlier detection', 'replicate measurements', 'extreme value', 'analytical chemistry', 'iso 5725', 'b.sc chemistry', 'asamanya maan'],
    inputs: [
      TA('data', 'Data', '10.2 10.4 10.3 10.5 11.4', { maxLength: 4000, help: '3 to 200 numbers separated by commas, spaces or new lines (Dixon: 3 to 10)' }),
      S('test', 'Test', [['dixon', 'Dixon Q'], ['grubbs', 'Grubbs G']]),
      S('conf', 'Confidence level', [['90', '90%'], ['95', '95%'], ['99', '99%']], '95'),
    ],
    compute: outlierOutput,
    formula: 'Dixon: Q = gap/range, (xₙ − xₙ₋₁)/(xₙ − x₁) or (x₂ − x₁)/(xₙ − x₁); an outlier when Q exceeds the critical value (Rorabacher 1991, n = 3–10)\nGrubbs: G = max|xᵢ − x̄|/s;  G_crit = ((n − 1)/√n)·√(t²/(n − 2 + t²)) with t = t(α/(2n), n − 2)',
    note: 'Tests one suspect value at a time and assumes the other values are roughly normal. Never discard a result without a documented cause; repeat the measurement if you can.',
  },
];
