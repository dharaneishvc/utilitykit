import { fail, round, sum, mean, clamp, parseList } from '../core/kit.js';
import {
  lchoose, normCdf, normPdf, normInv, tCdf, tTwoTail, chi2Sf, fSf, critical,
  binomPmf, binomCdf, binomSf, poissonPmf, poissonCdf, poissonSf, hyperPmf,
} from '../lib/stats-dist.js';
import { randInt, shuffle, sampleDistinct } from '../lib/stats-random.js';
import { lgamma, tInv, chi2Inv, chi2Cdf, fCdf } from '../lib/stats-dist.js';
import { parseFreqTable, cumulative, groupedMoments, groupedQuantile, groupedMode, buildClasses } from '../lib/stats-grouped.js';
import { rankTies, mannWhitney, wilcoxonSigned, kruskalWallis, fisherExact } from '../lib/stats-nonparam.js';
import { multipleRegression, twoWayAnova } from '../lib/stats-linear.js';
import { movingAverage, centredMA, expSmooth, seasonalIndex } from '../lib/stats-series.js';
import { tPdf, chi2Pdf, fPdf, fInv, negBinPmf, negBinCdf } from '../lib/stats-density.js';

// ---------- shared helpers ----------

const dataIn = (value, id = 'data', label = 'Data') => ({
  id, label, type: 'textarea', value, placeholder: 'e.g. 12, 15, 18, 21', help: 'Numbers separated by commas, spaces or new lines',
});
const nums = (s, min = 1, label = 'Data') => parseList(s, { min, label });
const sorted = (xs) => [...xs].sort((a, b) => a - b);
/** Compact display string for a number inside text output. */
const ns = (v) => String(Number(v.toPrecision(12)));
const pct = (p) => p * 100;
const ord = (p) => {
  const n = ns(p), i = Math.round(p);
  if (p !== i || (i % 100 >= 11 && i % 100 <= 13)) return `${n}th`;
  return n + (['th', 'st', 'nd', 'rd'][i % 10] || 'th');
};

function describe(xs) {
  const n = xs.length, m = mean(xs);
  const ss = sum(xs.map((x) => (x - m) ** 2));
  return { n, mean: m, ss, varP: ss / n, varS: n > 1 ? ss / (n - 1) : NaN, sdP: Math.sqrt(ss / n), sdS: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN };
}

/** Linear-interpolation quantile of sorted data. 'inc' = R type 7 / Excel .INC, 'exc' = R type 6 / Excel .EXC. */
function quantile(s, p, method = 'inc') {
  const n = s.length;
  const h = clamp(method === 'exc' ? (n + 1) * p - 1 : (n - 1) * p, 0, n - 1);
  const lo = Math.floor(h), hi = Math.min(n - 1, lo + 1);
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}
const median = (s) => quantile(s, 0.5);

function quartiles(s, method) {
  if (method !== 'tukey') return [0.25, 0.5, 0.75].map((p) => quantile(s, p, method));
  const n = s.length, half = Math.floor(n / 2);
  if (n < 2) return [s[0], s[0], s[0]];
  return [median(s.slice(0, half)), median(s), median(s.slice(n - half))];
}

const methodIn = {
  id: 'method', label: 'Quartile method', type: 'select',
  options: [['tukey', 'Median of halves (textbook, TI-84)'], ['inc', 'Inclusive (Excel QUARTILE.INC)'], ['exc', 'Exclusive (Excel QUARTILE.EXC, Minitab)']],
};
const levelIn = { id: 'level', label: 'Confidence level', type: 'number', unit: '%', value: 95, gt: 0, lt: 100 };
const alphaIn = { id: 'alpha', label: 'Significance level α', type: 'number', value: 0.05, gt: 0, lt: 1 };
const tailsIn = {
  id: 'tails', label: 'Alternative hypothesis', type: 'select',
  options: [['two', 'Two-tailed (≠)'], ['left', 'Left-tailed (<)'], ['right', 'Right-tailed (>)']],
};
const popIn = { id: 'pop', label: 'Population size (optional)', type: 'int', value: '', optional: true, min: 2, help: 'Leave blank for a large/unknown population' };

const pFromT = (t, df, tails) => (tails === 'two' ? tTwoTail(t, df) : tails === 'left' ? tCdf(t, df) : tCdf(-t, df));
const pFromZ = (z, tails) => (tails === 'two' ? 2 * normCdf(-Math.abs(z)) : tails === 'left' ? normCdf(z) : normCdf(-z));
const pRow = (p) => ({ label: 'p-value', value: p, fmt: p > 0 && p < 1e-4 ? 'sci' : 'num' });
const decision = (p, alpha) => ({
  label: 'Decision', value: p < alpha ? `Reject H₀ (p < ${alpha}) — significant` : `Fail to reject H₀ (p ≥ ${alpha}) — not significant`,
});

/** Parse one numeric list per line (groups / table rows). */
function lines(text, label) {
  return String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .map((l, i) => parseList(l, { label: `${label} ${i + 1}` }));
}

/** Items one per line, or comma-separated when entered on a single line. */
function items(text, min, label = 'List') {
  let xs = String(text).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (xs.length === 1) xs = xs[0].split(',').map((s) => s.trim()).filter(Boolean);
  if (xs.length < min) fail(`${label}: enter at least ${min} item${min > 1 ? 's' : ''} (one per line)`);
  if (xs.length > 10000) fail(`${label}: at most 10,000 items`);
  return xs;
}

/** Exact BigInt result as a number when it fits, else scientific text. */
function bigOut(b) {
  const s = b.toString();
  if (s.length <= 15) return Number(b);
  let m = round(Number(`${s[0]}.${s.slice(1, 17)}`), 6), e = s.length - 1;
  if (m >= 10) { m /= 10; e++; }
  return `${m} × 10^${e}`;
}
function bigPerm(n, r) {
  let p = 1n;
  for (let i = 0; i < r; i++) p *= BigInt(n - i);
  return p;
}
function bigComb(n, r) {
  r = Math.min(r, n - r);
  let c = 1n;
  for (let i = 0; i < r; i++) c = (c * BigInt(n - i)) / BigInt(i + 1);
  return c;
}
const bigRows = (label, b) => {
  const v = bigOut(b), digits = b.toString().length;
  return [{ label, value: v, fmt: typeof v === 'number' ? 'int' : undefined }, digits > 15 && { label: 'Number of digits', value: digits, fmt: 'int' }];
};

const random = { live: false, action: 'Generate' };

// ---------- helpers for grouped data, tests and time series ----------

const FREQ_HELP = 'One row per line: "class frequency" such as "10-20 5", or "value frequency" such as "12 5"';
const freqIn = (value, discrete = true) => ({
  id: 'table', label: 'Frequency table', type: 'textarea', value,
  help: discrete ? FREQ_HELP : 'One class per line: "lower-upper frequency", e.g. "10-20 5"',
});
const adjNote = (t) => (t.adjusted ? 'Inclusive classes were converted to true class boundaries (e.g. 10–19 → 9.5–19.5).' : undefined);
const clsName = (r) => (r.lo == null ? ns(r.x) : `${ns(r.lo)}–${ns(r.hi)}`);
const int = (id, label, value, max = 1e9, min = 0) => ({ id, label, type: 'int', value, min, max });
const sdIn = (id, label, value) => ({ id, label, type: 'number', value, gt: 0 });
const propIn = (id, label, value) => ({ id, label, type: 'number', value, gt: 0, lt: 1 });
const srcIn = { id: 'src', label: 'Input', type: 'select', options: [['data', 'Raw data'], ['summary', 'Summary statistics']] };
const rankTails = { two: 'two', left: 'less', right: 'greater' };
/** Number or a short text when a ratio is infinite/undefined. */
const finOr = (v, text = 'Undefined') => (Number.isFinite(v) ? v : text);
const cell = (v) => (Number.isFinite(v) ? v : '—');
const signed = (v) => `${v < 0 ? '−' : '+'} ${ns(Math.abs(v))}`;
const tailWord = { two: 'two-tailed', left: 'left-tailed', right: 'right-tailed' };

/** Two-sided-aware p-value for a statistic with CDF value c (F, χ²). */
const pFromCdf = (c, tails) => (tails === 'two' ? Math.min(1, 2 * Math.min(c, 1 - c)) : tails === 'left' ? c : 1 - c);

/** Fail when a row of a 2 × 2 table is empty. */
function twoByTwo(a, b, c, d) {
  if (a + b === 0 || c + d === 0) fail('Each row of the 2 × 2 table needs at least one count');
}

/** Rows of a matrix entered one row per line, all of the same length. */
function matrix(text, label, minRows = 2, minCols = 2) {
  const M = lines(text, label);
  if (M.length < minRows) fail(`Enter at least ${minRows} rows, one per line`);
  if (M.length > 200) fail('At most 200 rows');
  if (M.some((r) => r.length !== M[0].length)) fail('Every row must have the same number of values');
  if (M[0].length < minCols) fail(`Each row needs at least ${minCols} values`);
  return M;
}

/** Tally marks: groups of five as "||||/" (only for small counts). */
const tally = (f) => (f > 50 ? '—' : `${'||||/ '.repeat(Math.floor(f / 5))}${'|'.repeat(f % 5)}`.trim());

/** A "nice" class width (1, 2, 2.5 or 5 × 10ⁿ) at least as large as w. */
function niceWidth(w) {
  const e = 10 ** Math.floor(Math.log10(w));
  return [1, 2, 2.5, 5, 10].map((m) => m * e).find((v) => v >= w * (1 - 1e-12));
}

/** Median of a discrete frequency table: smallest x whose cumulative frequency reaches N/2. */
function discreteMedian(rows) {
  const cf = cumulative(rows), N = cf[cf.length - 1];
  return rows[cf.findIndex((c) => c >= N / 2)].x;
}

const groupedMedian = (t) => (t.discrete ? discreteMedian(t.rows) : groupedQuantile(t.rows, 0.5).value);

/** Text like "z = 2.19" with the interpretation of a hypothesis test. */
const testRows = (stat, label, p, alpha) => [{ label, value: stat }, pRow(p), decision(p, alpha)];

/** Critical z as text for the chosen alternative. */
function zCrit(alpha, tails) {
  if (tails === 'two') return `±${ns(normInv(1 - alpha / 2))}`;
  return ns(normInv(tails === 'left' ? alpha : 1 - alpha));
}

/** CDF / inverse for the t, χ² and F distributions selected by `dist`. */
const DISTS = {
  z: { cdf: (x) => normCdf(x), inv: (p) => normInv(p), pdf: (x) => normPdf(x), name: 'z (standard normal)' },
  t: { cdf: (x, a) => tCdf(x, a), inv: (p, a) => tInv(p, a), pdf: (x, a) => tPdf(x, a), name: 't' },
  chi2: { cdf: (x, a) => chi2Cdf(x, a), inv: (p, a) => chi2Inv(p, a), pdf: (x, a) => chi2Pdf(x, a), name: 'χ²' },
  f: { cdf: (x, a, b) => fCdf(x, a, b), inv: (p, a, b) => fInv(p, a, b), pdf: (x, a, b) => fPdf(x, a, b), name: 'F' },
};
const distIn = (withZ = true) => ({
  id: 'dist', label: 'Distribution', type: 'select',
  options: [...(withZ ? [['z', 'z (standard normal)']] : []), ['t', 't (Student)'], ['chi2', 'χ² (chi-square)'], ['f', 'F (Fisher–Snedecor)']],
});
const df1In = { id: 'df1', label: 'Degrees of freedom (t, χ², F numerator)', type: 'number', value: 10, gt: 0, max: 1e6 };
const df2In = { id: 'df2', label: 'Denominator df (F only)', type: 'number', value: 20, gt: 0, max: 1e6 };

/** Fixed-decimal text for printed statistical tables. */
const fmtTable = (v, dp) => v.toFixed(dp);

// ---------- tools ----------

export default [
  // ===== Descriptive =====
  {
    id: 'mean-median-mode', name: 'Mean, median and mode calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Find the mean (average), median, mode, sum and count of a list of numbers, plus geometric and harmonic means.',
    keywords: ['average', 'mean', 'median', 'mode', 'central tendency', 'arithmetic mean', 'geometric mean', 'harmonic mean', 'ausat', 'madhyika', 'bahulak' , 'Average calculator', 'madhya'],
    inputs: [dataIn('4, 8, 15, 16, 23, 42, 8')],
    compute({ data }) {
      const xs = nums(data), s = sorted(xs);
      const counts = new Map();
      for (const x of xs) counts.set(x, (counts.get(x) || 0) + 1);
      let top = 0;
      for (const c of counts.values()) top = Math.max(top, c);
      const modes = [...counts].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b);
      const noMode = xs.length > 1 && modes.length === counts.size;
      const positive = xs.every((x) => x > 0);
      return [
        { label: 'Mean (average)', value: mean(xs) },
        { label: 'Median', value: median(s) },
        {
          label: 'Mode', value: noMode ? 'No mode (every value occurs equally often)'
            : `${modes.slice(0, 20).map(ns).join(', ')}${modes.length > 20 ? ' …' : ''} (occurs ${top}×)`,
        },
        { label: 'Count', value: xs.length, fmt: 'int' },
        { label: 'Sum', value: sum(xs) },
        { label: 'Minimum', value: s[0] },
        { label: 'Maximum', value: s[s.length - 1] },
        positive && { label: 'Geometric mean', value: Math.exp(mean(xs.map(Math.log))) },
        positive && { label: 'Harmonic mean', value: xs.length / sum(xs.map((x) => 1 / x)) },
      ];
    },
    formula: 'Mean = Σx / n\nMedian = middle value of the sorted data (average of the two middle values when n is even)\nMode = most frequent value(s)',
  },
  
  {
    id: 'quartile-iqr-calculator', name: 'Quartile and IQR calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'First, second and third quartiles, interquartile range, Tukey fences and outliers using your choice of method.',
    keywords: ['quartile', 'iqr', 'interquartile range', 'q1', 'q3', 'outlier', 'tukey fence', 'box plot' , 'Range calculator', 'data range calculator', 'range', 'statistical range', 'max min', 'spread', 'midrange', 'paras', 'Five-number summary calculator', 'five number summary', '5 number summary', 'box and whisker', 'quartiles', 'min max median'],
    inputs: [dataIn('6, 7, 15, 36, 39, 40, 41, 42, 43, 47, 49'), methodIn],
    compute({ data, method }) {
      const s = sorted(nums(data, 2));
      if (method === 'exc' && s.length < 3) fail('The exclusive method needs at least 3 values');
      const [q1, q2, q3] = quartiles(s, method), iqr = q3 - q1;
      const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
      const out = s.filter((x) => x < lo || x > hi);
      return [
        { label: 'Interquartile range (IQR)', value: iqr },
        { label: 'Q1 (25th percentile)', value: q1 },
        { label: 'Q2 (median)', value: q2 },
        { label: 'Q3 (75th percentile)', value: q3 },
        { label: 'Mid-range', value: (s[0] + s[s.length - 1]) / 2 },
        { label: 'Five-number summary (min, Q1, median, Q3, max)', value: `${ns(s[0])}, ${ns(q1)}, ${ns(q2)}, ${ns(q3)}, ${ns(s[s.length - 1])}` },
        { label: 'Lower fence (Q1 − 1.5·IQR)', value: lo },
        { label: 'Upper fence (Q3 + 1.5·IQR)', value: hi },
        { label: 'Outliers', value: out.length ? out.slice(0, 50).map(ns).join(', ') : 'None' },
      ];
    },
    formula: 'IQR = Q3 − Q1\nOutliers lie below Q1 − 1.5·IQR or above Q3 + 1.5·IQR\nMedian of halves: Q1/Q3 are medians of the lower/upper half (middle value excluded when n is odd)\nInclusive: position (n−1)p; Exclusive: position (n+1)p, with linear interpolation',
    note: 'Different textbooks and software use different quartile methods, so results can differ slightly.',
  },
  
  {
    id: 'standard-deviation-calculator', name: 'Standard deviation and variance calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Sample and population standard deviation, variance, mean and coefficient of variation with a step-by-step table.',
    keywords: ['standard deviation', 'sd', 'std dev', 'sigma', 'variance', 'sample variance', 'population variance', 'coefficient of variation', 'cv', 'manak vichalan'],
    inputs: [
      dataIn('2, 4, 4, 4, 5, 5, 7, 9'),
      { id: 'kind', label: 'Data is a', type: 'select', options: [['sample', 'Sample (divide by n − 1)'], ['pop', 'Population (divide by n)']] },
    ],
    compute({ data, kind }) {
      const xs = nums(data);
      const d = describe(xs);
      if (kind === 'sample' && d.n < 2) fail('Sample standard deviation needs at least 2 values');
      const sample = kind === 'sample';
      const sd = sample ? d.sdS : d.sdP;
      return {
        rows: [
          { label: sample ? 'Sample standard deviation (s)' : 'Population standard deviation (σ)', value: sd },
          { label: sample ? 'Sample variance (s²)' : 'Population variance (σ²)', value: sample ? d.varS : d.varP },
          { label: 'Mean', value: d.mean },
          { label: 'Count (n)', value: d.n, fmt: 'int' },
          { label: 'Sum of squared deviations', value: d.ss },
          d.n > 1 && { label: sample ? 'Population SD (σ, for comparison)' : 'Sample SD (s, for comparison)', value: sample ? d.sdP : d.sdS },
          d.mean !== 0 && { label: 'Coefficient of variation', value: (sd / Math.abs(d.mean)) * 100, fmt: 'pct' },
        ],
        table: xs.length <= 500 ? { head: ['x', 'x − mean', '(x − mean)²'], rows: xs.map((x) => [x, x - d.mean, (x - d.mean) ** 2]) } : undefined,
      };
    },
    formula: 'Population: σ = √(Σ(x − μ)² / n)\nSample: s = √(Σ(x − x̄)² / (n − 1))  (Bessel’s correction)\nCV = SD / |mean| × 100',
  },
  {
    id: 'z-score-calculator', name: 'Z-score calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Standard score of a value from the mean and standard deviation, with its percentile and tail areas under the normal curve.',
    keywords: ['z score', 'z-score', 'standard score', 'z value', 'percentile from z', 'normal curve area', 'standardize'],
    inputs: [
      { id: 'x', label: 'Value (x)', type: 'number', value: 85 },
      { id: 'mu', label: 'Mean (μ)', type: 'number', value: 70 },
      { id: 'sd', label: 'Standard deviation (σ)', type: 'number', value: 10, gt: 0 },
    ],
    compute({ x, mu, sd }) {
      const z = (x - mu) / sd;
      return [
        { label: 'Z-score', value: z },
        { label: 'Percentile (area to the left)', value: pct(normCdf(z)), fmt: 'pct' },
        { label: 'Area to the right', value: pct(normCdf(-z)), fmt: 'pct' },
        { label: 'Area between −|z| and +|z|', value: pct(1 - 2 * normCdf(-Math.abs(z))), fmt: 'pct' },
      ];
    },
    formula: 'z = (x − μ) / σ\nPercentile = Φ(z), the standard normal CDF',
    note: 'Percentiles assume the data are normally distributed.',
  },
  {
    id: 'percentile-calculator', name: 'Percentile calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Value at any percentile of a data set, and the percentile rank of a given value.',
    keywords: ['percentile', 'percentile rank', 'kth percentile', '90th percentile', 'decile', 'quantile', 'pratishatak'],
    inputs: [
      dataIn('45, 52, 58, 61, 64, 67, 70, 72, 75, 78, 81, 85, 88, 91, 96'),
      { id: 'p', label: 'Percentile', type: 'number', value: 90, min: 0, max: 100 },
      { id: 'method', label: 'Method', type: 'select', options: [['inc', 'Inclusive (Excel PERCENTILE.INC)'], ['exc', 'Exclusive (Excel PERCENTILE.EXC)']] },
      { id: 'x', label: 'Value to rank (optional)', type: 'number', value: '', optional: true },
    ],
    compute({ data, p, method, x }) {
      const s = sorted(nums(data)), n = s.length;
      if (method === 'exc' && (p / 100 < 1 / (n + 1) || p / 100 > n / (n + 1))) {
        fail(`The exclusive method needs a percentile between ${ns(100 / (n + 1))} and ${ns((100 * n) / (n + 1))} for ${n} values`);
      }
      const rows = [{ label: `${ord(p)} percentile`, value: quantile(s, p / 100, method) }];
      if (x != null) {
        const below = s.filter((v) => v < x).length, equal = s.filter((v) => v === x).length;
        rows.push({ label: `Percentile rank of ${ns(x)}`, value: ((below + 0.5 * equal) / n) * 100, fmt: 'pct' });
      }
      rows.push({ label: 'Count', value: n, fmt: 'int' });
      return {
        rows,
        table: { head: ['Percentile', 'Value'], rows: [10, 25, 50, 75, 90].filter((q) => method === 'inc' || (q / 100 >= 1 / (n + 1) && q / 100 <= n / (n + 1))).map((q) => [`P${q}`, quantile(s, q / 100, method)]) },
      };
    },
    formula: 'Inclusive: position h = (n − 1)·p; Exclusive: h = (n + 1)·p − 1 (0-based), interpolating linearly between neighbours\nPercentile rank = (values below + ½ × values equal) / n × 100',
  },
  {
    id: 'standard-error-calculator', name: 'Standard error calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Standard error of the mean from raw data or from a standard deviation and sample size, with a 95% confidence interval.',
    keywords: ['standard error', 'sem', 'se', 'standard error of mean', 'sampling error'],
    inputs: [
      { id: 'src', label: 'Input', type: 'select', options: [['data', 'Raw data'], ['summary', 'Standard deviation and n']] },
      dataIn('12, 15, 11, 18, 14, 16, 13, 17'),
      { id: 's', label: 'Sample standard deviation (s)', type: 'number', value: 2.45, min: 0 },
      { id: 'n', label: 'Sample size (n)', type: 'int', value: 8, min: 1 },
    ],
    compute({ src, data, s, n }) {
      let m = null;
      if (src === 'data') {
        const d = describe(nums(data, 2));
        ({ n } = d);
        s = d.sdS;
        m = d.mean;
      }
      const se = s / Math.sqrt(n);
      const t = n > 1 ? critical(95, n - 1) : null;
      return [
        { label: 'Standard error of the mean', value: se },
        { label: 'Standard deviation (s)', value: s },
        { label: 'Sample size (n)', value: n, fmt: 'int' },
        m != null && { label: 'Mean', value: m },
        m != null && t != null && { label: '95% confidence interval', value: `${ns(m - t * se)} to ${ns(m + t * se)}` },
        t != null && { label: '95% margin of error (t × SE)', value: t * se },
      ];
    },
    formula: 'SE = s / √n\n95% CI = mean ± t(0.975, n − 1) × SE',
  },

  // ===== Distributions =====
  {
    id: 'normal-distribution-calculator', name: 'Normal distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probabilities below, above, between or outside values of a normal distribution, and inverse normal (find x for a probability).',
    keywords: ['normal distribution', 'gaussian', 'bell curve', 'normal cdf', 'normalcdf', 'invnorm', 'inverse normal', 'z table', 'probability'],
    inputs: [
      { id: 'mode', label: 'Find', type: 'select', options: [['below', 'P(X < x)'], ['above', 'P(X > x)'], ['between', 'P(x₁ < X < x₂)'], ['outside', 'P(X < x₁ or X > x₂)'], ['inverse', 'x for a given probability']] },
      { id: 'mu', label: 'Mean (μ)', type: 'number', value: 0 },
      { id: 'sd', label: 'Standard deviation (σ)', type: 'number', value: 1, gt: 0 },
      { id: 'x', label: 'x (or x₁)', type: 'number', value: 1.96 },
      { id: 'x2', label: 'x₂ (for between/outside)', type: 'number', value: '', optional: true },
      { id: 'p', label: 'Probability (for inverse)', type: 'number', value: 0.95, gt: 0, lt: 1 },
    ],
    compute({ mode, mu, sd, x, x2, p }) {
      const z = (v) => (v - mu) / sd;
      if (mode === 'inverse') {
        const zl = normInv(p), zc = normInv(0.5 + p / 2);
        return [
          { label: `x with P(X < x) = ${ns(p)}`, value: mu + sd * zl },
          { label: `x with P(X > x) = ${ns(p)}`, value: mu - sd * zl },
          { label: `Central ${ns(p * 100)}% interval`, value: `${ns(mu - sd * zc)} to ${ns(mu + sd * zc)}` },
          { label: 'z (left tail)', value: zl },
        ];
      }
      if (mode === 'between' || mode === 'outside') {
        if (x2 == null) fail('Enter x₂');
        const [a, b] = x <= x2 ? [x, x2] : [x2, x];
        const inside = normCdf(z(b)) - normCdf(z(a));
        return [
          { label: mode === 'between' ? `P(${ns(a)} < X < ${ns(b)})` : `P(X < ${ns(a)} or X > ${ns(b)})`, value: mode === 'between' ? inside : 1 - inside },
          { label: 'z₁', value: z(a) },
          { label: 'z₂', value: z(b) },
        ];
      }
      const below = normCdf(z(x));
      return [
        { label: mode === 'below' ? `P(X < ${ns(x)})` : `P(X > ${ns(x)})`, value: mode === 'below' ? below : normCdf(-z(x)) },
        { label: 'z-score', value: z(x) },
        { label: 'Probability density f(x)', value: normPdf(z(x)) / sd },
      ];
    },
    formula: 'z = (x − μ) / σ;  P(X < x) = Φ(z) = ½·erfc(−z/√2)\nInverse uses Acklam’s rational approximation refined by Halley’s method',
  },
  {
    id: 'binomial-distribution-calculator', name: 'Binomial distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probability of exactly, at most or at least k successes in n independent trials, with mean, SD and a probability table.',
    keywords: ['binomial', 'binomial probability', 'binompdf', 'binomcdf', 'bernoulli trials', 'successes', 'n trials'],
    inputs: [
      { id: 'n', label: 'Number of trials (n)', type: 'int', value: 10, min: 1, max: 1e6 },
      { id: 'p', label: 'Probability of success (p)', type: 'number', value: 0.5, min: 0, max: 1 },
      { id: 'k', label: 'Number of successes (k)', type: 'int', value: 5, min: 0, max: 1e6 },
    ],
    compute({ n, p, k }) {
      if (k > n) fail('Successes (k) cannot exceed trials (n)');
      return {
        rows: [
          { label: `P(X = ${k})`, value: binomPmf(k, n, p) },
          { label: `P(X ≤ ${k})`, value: binomCdf(k, n, p) },
          { label: `P(X < ${k})`, value: binomCdf(k - 1, n, p) },
          { label: `P(X ≥ ${k})`, value: binomSf(k, n, p) },
          { label: `P(X > ${k})`, value: binomSf(k + 1, n, p) },
          { label: 'Mean (np)', value: n * p },
          { label: 'Standard deviation √(np(1−p))', value: Math.sqrt(n * p * (1 - p)) },
        ],
        table: n <= 100 ? { head: ['k', 'P(X = k)', 'P(X ≤ k)'], rows: Array.from({ length: n + 1 }, (_, i) => [i, binomPmf(i, n, p), binomCdf(i, n, p)]) } : undefined,
      };
    },
    formula: 'P(X = k) = C(n, k)·pᵏ·(1 − p)ⁿ⁻ᵏ\nCumulative probabilities use the regularized incomplete beta function',
  },
  {
    id: 'poisson-distribution-calculator', name: 'Poisson distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probability of k events in an interval when events occur at an average rate λ, with cumulative probabilities.',
    keywords: ['poisson', 'poisson probability', 'poissonpdf', 'poissoncdf', 'rate lambda', 'events per interval', 'arrivals'],
    inputs: [
      { id: 'l', label: 'Average rate (λ)', type: 'number', value: 3, gt: 0, max: 1e6 },
      { id: 'k', label: 'Number of events (k)', type: 'int', value: 2, min: 0, max: 1e7 },
    ],
    compute({ l, k }) {
      const kmax = Math.min(60, Math.max(k, Math.ceil(l + 4 * Math.sqrt(l))));
      return {
        rows: [
          { label: `P(X = ${k})`, value: poissonPmf(k, l) },
          { label: `P(X ≤ ${k})`, value: poissonCdf(k, l) },
          { label: `P(X < ${k})`, value: poissonCdf(k - 1, l) },
          { label: `P(X ≥ ${k})`, value: poissonSf(k, l) },
          { label: `P(X > ${k})`, value: poissonSf(k + 1, l) },
          { label: 'Mean = variance (λ)', value: l },
          { label: 'Standard deviation (√λ)', value: Math.sqrt(l) },
        ],
        table: l <= 40 ? { head: ['k', 'P(X = k)', 'P(X ≤ k)'], rows: Array.from({ length: kmax + 1 }, (_, i) => [i, poissonPmf(i, l), poissonCdf(i, l)]) } : undefined,
      };
    },
    formula: 'P(X = k) = λᵏ·e^(−λ) / k!\nP(X ≤ k) = Q(k + 1, λ), the regularized upper incomplete gamma function',
  },
  {
    id: 'geometric-distribution-calculator', name: 'Geometric distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probability that the first success happens on trial k (or after k failures), with cumulative probability and mean.',
    keywords: ['geometric distribution', 'first success', 'geometpdf', 'geometcdf', 'trials until success', 'waiting time'],
    inputs: [
      { id: 'p', label: 'Probability of success (p)', type: 'number', value: 0.2, gt: 0, max: 1 },
      { id: 'k', label: 'k', type: 'int', value: 3, min: 0, max: 1e9 },
      { id: 'def', label: 'X counts', type: 'select', options: [['trials', 'Trials up to and including the first success (k ≥ 1)'], ['failures', 'Failures before the first success (k ≥ 0)']] },
    ],
    compute({ p, k, def }) {
      const f = def === 'trials' ? k - 1 : k;
      const pmf = f < 0 ? 0 : (1 - p) ** f * p;
      const cdf = f < 0 ? 0 : 1 - (1 - p) ** (f + 1);
      return [
        { label: `P(X = ${k})`, value: pmf },
        { label: `P(X ≤ ${k})`, value: cdf },
        { label: `P(X > ${k})`, value: 1 - cdf },
        { label: 'Mean', value: def === 'trials' ? 1 / p : (1 - p) / p },
        { label: 'Variance', value: (1 - p) / p ** 2 },
      ];
    },
    formula: 'Trials: P(X = k) = (1 − p)ᵏ⁻¹·p, mean 1/p\nFailures: P(X = k) = (1 − p)ᵏ·p, mean (1 − p)/p\nVariance = (1 − p)/p²',
  },
  {
    id: 'hypergeometric-distribution-calculator', name: 'Hypergeometric distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probability of k successes when drawing n items without replacement from a population with K successes (cards, lotteries, quality checks).',
    keywords: ['hypergeometric', 'without replacement', 'card probability', 'sampling without replacement', 'quality control', 'defective items'],
    inputs: [
      { id: 'N', label: 'Population size (N)', type: 'int', value: 52, min: 1, max: 1e6 },
      { id: 'K', label: 'Successes in population (K)', type: 'int', value: 4, min: 0, max: 1e6 },
      { id: 'n', label: 'Draws (n)', type: 'int', value: 5, min: 1, max: 1e6 },
      { id: 'k', label: 'Successes in draws (k)', type: 'int', value: 1, min: 0, max: 1e6 },
    ],
    compute({ N, K, n, k }) {
      if (K > N) fail('Successes in population (K) cannot exceed population size (N)');
      if (n > N) fail('Draws (n) cannot exceed population size (N)');
      if (k > n) fail('Successes in draws (k) cannot exceed draws (n)');
      const lo = Math.max(0, n + K - N), hi = Math.min(n, K);
      let cdf = 0;
      for (let i = lo; i <= Math.min(k, hi); i++) cdf += hyperPmf(i, N, K, n);
      cdf = Math.min(1, cdf);
      const pk = hyperPmf(k, N, K, n);
      return [
        { label: `P(X = ${k})`, value: pk },
        { label: `P(X ≤ ${k})`, value: cdf },
        { label: `P(X ≥ ${k})`, value: Math.max(0, 1 - cdf + pk) },
        { label: 'Mean (nK/N)', value: (n * K) / N },
        N > 1 && { label: 'Variance', value: (n * K * (N - K) * (N - n)) / (N * N * (N - 1)) },
      ];
    },
    formula: 'P(X = k) = C(K, k)·C(N − K, n − k) / C(N, n)',
  },
  {
    id: 'exponential-distribution-calculator', name: 'Exponential distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probability that the waiting time until the next event is below or above x for a constant event rate λ.',
    keywords: ['exponential distribution', 'waiting time', 'time between events', 'memoryless', 'failure rate', 'mtbf'],
    inputs: [
      { id: 'l', label: 'Rate (λ, events per unit time)', type: 'number', value: 0.5, gt: 0 },
      { id: 'x', label: 'Time (x)', type: 'number', value: 2, min: 0 },
    ],
    compute({ l, x }) {
      const cdf = -Math.expm1(-l * x);
      return [
        { label: `P(X ≤ ${ns(x)})`, value: cdf },
        { label: `P(X > ${ns(x)})`, value: Math.exp(-l * x) },
        { label: 'Density f(x)', value: l * Math.exp(-l * x) },
        { label: 'Mean (1/λ)', value: 1 / l },
        { label: 'Median (ln 2 / λ)', value: Math.LN2 / l },
      ];
    },
    formula: 'P(X ≤ x) = 1 − e^(−λx);  f(x) = λ·e^(−λx);  mean = SD = 1/λ',
  },
  {
    id: 'uniform-distribution-calculator', name: 'Uniform distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probabilities, density, mean and variance of a continuous uniform distribution between a and b.',
    keywords: ['uniform distribution', 'rectangular distribution', 'continuous uniform', 'random between'],
    inputs: [
      { id: 'a', label: 'Lower bound (a)', type: 'number', value: 0 },
      { id: 'b', label: 'Upper bound (b)', type: 'number', value: 10 },
      { id: 'x', label: 'x (or x₁)', type: 'number', value: 3 },
      { id: 'x2', label: 'x₂ (optional, for P(x₁ < X < x₂))', type: 'number', value: 7, optional: true },
    ],
    compute({ a, b, x, x2 }) {
      if (!(b > a)) fail('Upper bound must be greater than lower bound');
      const F = (v) => clamp((v - a) / (b - a), 0, 1);
      return [
        { label: `P(X ≤ ${ns(x)})`, value: F(x) },
        { label: `P(X > ${ns(x)})`, value: 1 - F(x) },
        x2 != null && { label: `P(${ns(Math.min(x, x2))} < X < ${ns(Math.max(x, x2))})`, value: Math.abs(F(x2) - F(x)) },
        { label: 'Density f(x)', value: x >= a && x <= b ? 1 / (b - a) : 0 },
        { label: 'Mean', value: (a + b) / 2 },
        { label: 'Variance', value: (b - a) ** 2 / 12 },
      ];
    },
    formula: 'f(x) = 1/(b − a) for a ≤ x ≤ b;  P(X ≤ x) = (x − a)/(b − a)\nMean = (a + b)/2;  Variance = (b − a)²/12',
  },

  // ===== Inference =====
  {
    id: 'confidence-interval-calculator', name: 'Confidence interval calculator', type: 'calc', group: 'Sampling and estimation',
    desc: 'Confidence interval for a mean (t or z) or a proportion (Wald and Wilson) at any confidence level.',
    keywords: ['confidence interval', 'ci', '95% confidence', 'interval estimate', 't interval', 'z interval', 'proportion interval', 'wilson'],
    inputs: [
      { id: 'type', label: 'Estimate', type: 'select', options: [['t', 'Mean — sample SD (t)'], ['z', 'Mean — known population σ (z)'], ['prop', 'Proportion']] },
      { id: 'm', label: 'Sample mean', type: 'number', value: 50 },
      { id: 'sd', label: 'Standard deviation', type: 'number', value: 10, gt: 0 },
      { id: 'n', label: 'Sample size (n)', type: 'int', value: 30, min: 2, max: 1e9 },
      { id: 'ph', label: 'Sample proportion', type: 'number', unit: '%', value: 40, min: 0, max: 100 },
      levelIn,
    ],
    compute({ type, m, sd, n, ph, level }) {
      if (type === 'prop') {
        const p = ph / 100, z = critical(level), se = Math.sqrt((p * (1 - p)) / n);
        const c = 1 + (z * z) / n, mid = (p + (z * z) / (2 * n)) / c;
        const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / c;
        return [
          { label: `${ns(level)}% CI (Wilson)`, value: `${ns(pct(mid - half))}% to ${ns(pct(mid + half))}%` },
          { label: `${ns(level)}% CI (Wald, p̂ ± z·SE)`, value: `${ns(pct(Math.max(0, p - z * se)))}% to ${ns(pct(Math.min(1, p + z * se)))}%` },
          { label: 'Margin of error (Wald)', value: pct(z * se), fmt: 'pct' },
          { label: 'Critical z', value: z },
        ];
      }
      const crit = critical(level, type === 't' ? n - 1 : null), se = sd / Math.sqrt(n), e = crit * se;
      return [
        { label: `${ns(level)}% confidence interval`, value: `${ns(m - e)} to ${ns(m + e)}` },
        { label: 'Lower bound', value: m - e },
        { label: 'Upper bound', value: m + e },
        { label: 'Margin of error', value: e },
        { label: type === 't' ? `Critical t (df = ${n - 1})` : 'Critical z', value: crit },
        { label: 'Standard error', value: se },
      ];
    },
    formula: 'Mean: x̄ ± t(α/2, n−1)·s/√n  (or z·σ/√n when σ is known)\nProportion (Wald): p̂ ± z·√(p̂(1−p̂)/n)\nWilson: (p̂ + z²/2n ± z·√(p̂(1−p̂)/n + z²/4n²)) / (1 + z²/n)',
    note: 'Wilson is more reliable than Wald for small samples or proportions near 0% or 100%.',
  },
  {
    id: 'sample-size-calculator', name: 'Sample size calculator', type: 'calc', group: 'Sampling and estimation',
    desc: 'Survey or study sample size needed for a target margin of error and confidence level, with finite population correction.',
    keywords: ['sample size', 'survey sample size', 'how many respondents', 'cochran', 'finite population correction', 'research sample'],
    inputs: [
      { id: 'type', label: 'Estimating a', type: 'select', options: [['prop', 'Proportion (survey %)'], ['mean', 'Mean']] },
      levelIn,
      { id: 'moe', label: 'Margin of error (proportion)', type: 'number', unit: '%', value: 5, gt: 0, max: 100 },
      { id: 'p', label: 'Expected proportion', type: 'number', unit: '%', value: 50, min: 0, max: 100, help: 'Use 50% if unknown (most conservative)' },
      { id: 'sigma', label: 'Expected SD (mean)', type: 'number', value: 15, gt: 0 },
      { id: 'e', label: 'Margin of error (mean, same units)', type: 'number', value: 2, gt: 0 },
      popIn,
    ],
    compute({ type, level, moe, p, sigma, e, pop }) {
      const z = critical(level);
      const n0 = type === 'prop' ? (z * z * (p / 100) * (1 - p / 100)) / (moe / 100) ** 2 : (z * sigma / e) ** 2;
      if (n0 === 0) fail('Expected proportion must be between 0% and 100% (exclusive)');
      const n = pop != null ? n0 / (1 + (n0 - 1) / pop) : n0;
      return [
        { label: 'Required sample size', value: Math.ceil(n - 1e-9), fmt: 'int' },
        pop != null && { label: 'Before finite population correction', value: Math.ceil(n0 - 1e-9), fmt: 'int' },
        { label: 'Exact value (before rounding up)', value: n },
        { label: 'Critical z', value: z },
      ];
    },
    formula: 'Proportion: n₀ = z²·p(1 − p) / E²\nMean: n₀ = (z·σ / E)²\nFinite population: n = n₀ / (1 + (n₀ − 1)/N)',
  },
  {
    id: 'margin-of-error-calculator', name: 'Margin of error calculator', type: 'calc', group: 'Sampling and estimation',
    desc: 'Margin of error of a survey percentage for a sample size and confidence level, with optional finite population correction.',
    keywords: ['margin of error', 'moe', 'survey error', 'poll accuracy', 'plus minus', 'sampling error'],
    inputs: [
      { id: 'n', label: 'Sample size (n)', type: 'int', value: 1000, min: 1, max: 1e12 },
      { id: 'p', label: 'Sample proportion', type: 'number', unit: '%', value: 50, min: 0, max: 100 },
      levelIn,
      popIn,
    ],
    compute({ n, p, level, pop }) {
      if (pop != null && n > pop) fail('Sample size cannot exceed population size');
      const z = critical(level), q = p / 100;
      const fpc = pop != null ? Math.sqrt((pop - n) / (pop - 1)) : 1;
      const e = z * Math.sqrt((q * (1 - q)) / n) * fpc;
      return [
        { label: 'Margin of error', value: pct(e), fmt: 'pct' },
        { label: 'Interval', value: `${ns(Math.max(0, p - pct(e)))}% to ${ns(Math.min(100, p + pct(e)))}%` },
        { label: 'Critical z', value: z },
        pop != null && { label: 'Finite population correction', value: fpc },
      ];
    },
    formula: 'MOE = z·√(p(1 − p)/n) × √((N − n)/(N − 1))',
  },
  {
    id: 't-test-calculator', name: 'T-test calculator', type: 'calc', group: 'Hypothesis tests',
    desc: "One-sample, paired, Welch's or pooled two-sample t-test from raw data, with t statistic, degrees of freedom and p-value.",
    keywords: ['t test', 't-test', 'student t test', 'welch t test', 'paired t test', 'two sample t test', 'one sample t test', 'hypothesis test', 'p value'],
    inputs: [
      { id: 'test', label: 'Test', type: 'select', options: [['welch', "Two-sample (Welch's, unequal variances)"], ['pooled', 'Two-sample (pooled, equal variances)'], ['paired', 'Paired samples'], ['one', 'One-sample']] },
      dataIn('1, 2, 3, 4, 5', 'a', 'Sample 1'),
      dataIn('2, 3, 4, 5, 6', 'b', 'Sample 2 (not used for one-sample)'),
      { id: 'mu0', label: 'Hypothesised mean / difference (μ₀)', type: 'number', value: 0 },
      tailsIn,
      alphaIn,
    ],
    compute({ test, a, b, mu0, tails, alpha }) {
      const x = nums(a, 2, 'Sample 1');
      let t, df, se, rows;
      if (test === 'one' || test === 'paired') {
        let d = x;
        if (test === 'paired') {
          const y = nums(b, 2, 'Sample 2');
          if (y.length !== x.length) fail('Paired samples must have the same number of values');
          d = x.map((v, i) => v - y[i]);
        }
        const s = describe(d);
        se = s.sdS / Math.sqrt(s.n);
        df = s.n - 1;
        t = (s.mean - mu0) / se;
        rows = [{ label: test === 'paired' ? 'Mean difference' : 'Sample mean', value: s.mean }, { label: 'Standard deviation', value: s.sdS }];
      } else {
        const s1 = describe(x), s2 = describe(nums(b, 2, 'Sample 2'));
        const v1 = s1.varS / s1.n, v2 = s2.varS / s2.n;
        if (test === 'welch') {
          se = Math.sqrt(v1 + v2);
          df = (v1 + v2) ** 2 / (v1 ** 2 / (s1.n - 1) + v2 ** 2 / (s2.n - 1));
        } else {
          df = s1.n + s2.n - 2;
          se = Math.sqrt((((s1.n - 1) * s1.varS + (s2.n - 1) * s2.varS) / df) * (1 / s1.n + 1 / s2.n));
        }
        t = (s1.mean - s2.mean - mu0) / se;
        rows = [
          { label: 'Mean 1', value: s1.mean }, { label: 'Mean 2', value: s2.mean },
          { label: 'Difference (1 − 2)', value: s1.mean - s2.mean },
          { label: 'SD 1', value: s1.sdS }, { label: 'SD 2', value: s2.sdS },
        ];
      }
      if (!(se > 0)) fail('The data have no variation, so the t statistic is undefined');
      const p = pFromT(t, df, tails);
      return [
        { label: 't statistic', value: t },
        pRow(p),
        { label: 'Degrees of freedom', value: df },
        decision(p, alpha),
        { label: 'Standard error', value: se },
        ...rows,
      ];
    },
    formula: "One-sample/paired: t = (x̄ − μ₀)/(s/√n), df = n − 1\nWelch: t = (x̄₁ − x̄₂ − μ₀)/√(s₁²/n₁ + s₂²/n₂), Welch–Satterthwaite df\nPooled: sₚ² = ((n₁−1)s₁² + (n₂−1)s₂²)/(n₁+n₂−2), df = n₁ + n₂ − 2",
  },
  {
    id: 'chi-square-test-calculator', name: 'Chi-square test calculator', type: 'calc', group: 'Hypothesis tests',
    desc: 'Chi-square goodness-of-fit test or test of independence for a contingency table, with expected counts and p-value.',
    keywords: ['chi square', 'chi-square test', 'χ2', 'goodness of fit', 'test of independence', 'contingency table', 'crosstab', 'pearson chi square'],
    inputs: [
      { id: 'mode', label: 'Test', type: 'select', options: [['gof', 'Goodness of fit'], ['ind', 'Independence (contingency table)']] },
      { id: 'obs', label: 'Observed counts', type: 'textarea', value: '16, 18, 16, 14, 12, 12', help: 'Goodness of fit: one list. Independence: one table row per line, e.g. "10 20" then "30 40".' },
      { id: 'exp', label: 'Expected counts or proportions (goodness of fit, optional)', type: 'textarea', value: '', help: 'Blank = all categories equally likely' },
      alphaIn,
    ],
    compute({ mode, obs, exp, alpha }) {
      let o, e, df, table;
      if (mode === 'gof') {
        o = nums(obs, 2, 'Observed');
        if (o.some((v) => v < 0)) fail('Observed counts cannot be negative');
        const total = sum(o);
        if (!(total > 0)) fail('Observed counts must add up to more than 0');
        const w = exp.trim() ? nums(exp, 2, 'Expected') : o.map(() => 1);
        if (w.length !== o.length) fail('Enter the same number of expected values as observed counts');
        if (w.some((v) => !(v > 0))) fail('Expected values must be greater than 0');
        const wt = sum(w);
        e = w.map((v) => (v / wt) * total);
        df = o.length - 1;
        table = { head: ['Category', 'Observed', 'Expected', '(O − E)²/E'], rows: o.map((v, i) => [i + 1, v, e[i], (v - e[i]) ** 2 / e[i]]) };
      } else {
        const rows = lines(obs, 'Row');
        if (rows.length < 2 || rows[0].length < 2) fail('Enter at least a 2 × 2 table (one row per line)');
        if (rows.some((r) => r.length !== rows[0].length)) fail('Every row must have the same number of values');
        if (rows.flat().some((v) => v < 0)) fail('Observed counts cannot be negative');
        const rt = rows.map(sum), ct = rows[0].map((_, j) => sum(rows.map((r) => r[j]))), N = sum(rt);
        if (rt.some((v) => v === 0) || ct.some((v) => v === 0)) fail('Every row and column must have a non-zero total');
        o = rows.flat();
        e = rows.flatMap((r, i) => r.map((_, j) => (rt[i] * ct[j]) / N));
        df = (rows.length - 1) * (rows[0].length - 1);
        const c = rows[0].length;
        table = { head: ['Row', 'Column', 'Observed', 'Expected'], rows: o.map((v, k) => [Math.floor(k / c) + 1, (k % c) + 1, v, e[k]]) };
      }
      const chi = sum(o.map((v, i) => (v - e[i]) ** 2 / e[i]));
      const p = chi2Sf(chi, df);
      const small = e.filter((v) => v < 5).length;
      return {
        rows: [{ label: 'χ² statistic', value: chi }, pRow(p), { label: 'Degrees of freedom', value: df, fmt: 'int' }, decision(p, alpha)],
        table,
        note: small ? `${small} expected count(s) are below 5, so the chi-square approximation may be unreliable.` : undefined,
      };
    },
    formula: 'χ² = Σ (O − E)² / E\nGoodness of fit: df = k − 1\nIndependence: E = row total × column total / N, df = (r − 1)(c − 1)',
  },
  {
    id: 'one-way-anova-calculator', name: 'One-way ANOVA calculator', type: 'calc', group: 'Hypothesis tests',
    desc: 'One-way analysis of variance comparing the means of two or more groups: F statistic, p-value and ANOVA table.',
    keywords: ['anova', 'one way anova', 'analysis of variance', 'f test', 'compare means', 'f statistic'],
    inputs: [
      { id: 'groups', label: 'Groups (one per line)', type: 'textarea', value: '85, 86, 88, 75, 78, 94, 98\n91, 92, 93, 85, 87, 84, 82\n79, 78, 88, 94, 92, 85, 83', help: 'Enter each group’s values on its own line' },
      alphaIn,
    ],
    compute({ groups, alpha }) {
      const gs = lines(groups, 'Group');
      if (gs.length < 2) fail('Enter at least 2 groups, one per line');
      const all = gs.flat(), N = all.length, k = gs.length, gm = mean(all);
      if (N <= k) fail('Need more values than groups');
      const ds = gs.map(describe);
      const ssb = sum(ds.map((d) => d.n * (d.mean - gm) ** 2)), ssw = sum(ds.map((d) => d.ss));
      if (!(ssw > 0)) fail('There is no variation within groups, so F is undefined');
      const dfb = k - 1, dfw = N - k, msb = ssb / dfb, msw = ssw / dfw, F = msb / msw, p = fSf(F, dfb, dfw);
      return {
        rows: [
          { label: 'F statistic', value: F }, pRow(p), decision(p, alpha),
          { label: 'Degrees of freedom', value: `${dfb}, ${dfw}` },
          { label: 'Grand mean', value: gm },
        ],
        table: {
          head: ['Source', 'SS', 'df', 'MS', 'F'],
          rows: [['Between groups', ssb, dfb, msb, F], ['Within groups', ssw, dfw, msw, '—'], ['Total', ssb + ssw, N - 1, '—', '—'],
            ...ds.map((d, i) => [`Group ${i + 1}: n = ${d.n}`, `mean ${ns(d.mean)}`, '—', d.n > 1 ? `SD ${ns(d.sdS)}` : '—', '—'])],
        },
      };
    },
    formula: 'SSB = Σ nᵢ(x̄ᵢ − x̄)²;  SSW = Σ Σ (x − x̄ᵢ)²\nF = (SSB/(k − 1)) / (SSW/(N − k))',
  },
  {
    id: 'correlation-coefficient-calculator', name: 'Correlation coefficient calculator', type: 'calc', group: 'Correlation and regression',
    desc: "Pearson's r, Spearman's rank correlation, r² and significance test for paired x and y data.",
    keywords: ['correlation', 'pearson r', 'correlation coefficient', 'spearman', 'rank correlation', 'r squared', 'coefficient of determination', 'sahsambandh'],
    inputs: [dataIn('1, 2, 3, 4, 5', 'x', 'X values'), dataIn('2, 4, 5, 4, 5', 'y', 'Y values')],
    compute({ x, y }) {
      const xs = nums(x, 3, 'X values'), ys = nums(y, 3, 'Y values');
      if (xs.length !== ys.length) fail('X and Y must have the same number of values');
      const r = pearson(xs, ys);
      const rs = pearson(ranks(xs), ranks(ys));
      const n = xs.length, r2 = r * r;
      const t = r2 < 1 ? r * Math.sqrt((n - 2) / (1 - r2)) : null;
      return [
        { label: "Pearson's r", value: r },
        { label: 'r² (coefficient of determination)', value: r2 },
        { label: "Spearman's ρ", value: rs },
        { label: 'Strength', value: [Math.abs(r) >= 0.7 ? 'Strong' : Math.abs(r) >= 0.4 ? 'Moderate' : Math.abs(r) >= 0.1 ? 'Weak' : 'No', Math.abs(r) >= 0.1 && (r > 0 ? 'positive' : 'negative'), 'linear relationship'].filter(Boolean).join(' ') },
        t != null && { label: 't statistic', value: t },
        pRow(t != null ? tTwoTail(t, n - 2) : 0),
        { label: 'n (pairs)', value: n, fmt: 'int' },
      ];
    },
    formula: 'r = Σ(x − x̄)(y − ȳ) / √(Σ(x − x̄)²·Σ(y − ȳ)²)\nSpearman ρ = Pearson r of the ranks (ties get average ranks)\nt = r·√((n − 2)/(1 − r²)), df = n − 2 (two-tailed p)',
  },
  {
    id: 'linear-regression-calculator', name: 'Linear regression calculator', type: 'calc', group: 'Correlation and regression',
    desc: 'Least-squares line of best fit y = a + bx with slope, intercept, r², standard error and predictions.',
    keywords: ['linear regression', 'least squares', 'line of best fit', 'trend line', 'slope intercept', 'regression equation', 'predict'],
    inputs: [
      dataIn('1, 2, 3, 4, 5', 'x', 'X values'),
      dataIn('2, 4, 5, 4, 5', 'y', 'Y values'),
      { id: 'x0', label: 'Predict y at x (optional)', type: 'number', value: 6, optional: true },
    ],
    compute({ x, y, x0 }) {
      const xs = nums(x, 2, 'X values'), ys = nums(y, 2, 'Y values');
      if (xs.length !== ys.length) fail('X and Y must have the same number of values');
      const n = xs.length, mx = mean(xs), my = mean(ys);
      const sxx = sum(xs.map((v) => (v - mx) ** 2));
      if (!(sxx > 0)) fail('X values must not all be the same');
      const sxy = sum(xs.map((v, i) => (v - mx) * (ys[i] - my)));
      const b = sxy / sxx, a = my - b * mx;
      const fit = xs.map((v) => a + b * v), sse = sum(ys.map((v, i) => (v - fit[i]) ** 2));
      const syy = sum(ys.map((v) => (v - my) ** 2));
      const r2 = syy > 0 ? 1 - sse / syy : 1;
      return {
        rows: [
          { label: 'Regression equation', value: `y = ${ns(a)} ${b < 0 ? '−' : '+'} ${ns(Math.abs(b))}x` },
          { label: 'Slope (b)', value: b },
          { label: 'Intercept (a)', value: a },
          { label: 'r²', value: r2 },
          n > 2 && { label: 'Standard error of estimate', value: Math.sqrt(sse / (n - 2)) },
          n > 2 && { label: 'Standard error of slope', value: Math.sqrt(sse / (n - 2) / sxx) },
          x0 != null && { label: `Predicted y at x = ${ns(x0)}`, value: a + b * x0 },
        ],
        table: n <= 500 ? { head: ['x', 'y', 'Fitted ŷ', 'Residual'], rows: xs.map((v, i) => [v, ys[i], fit[i], ys[i] - fit[i]]) } : undefined,
      };
    },
    formula: 'b = Σ(x − x̄)(y − ȳ) / Σ(x − x̄)²;  a = ȳ − b·x̄\nr² = 1 − SSE/SST;  SE = √(SSE/(n − 2))',
  },
  {
    id: 'p-value-calculator', name: 'P-value calculator', type: 'calc', group: 'Hypothesis tests',
    desc: 'P-value from a z, t, chi-square or F test statistic, one- or two-tailed.',
    keywords: ['p value', 'p-value', 'significance', 'z to p', 't to p', 'chi square p value', 'f distribution', 'critical value', 'hypothesis test'],
    inputs: [
      { id: 'dist', label: 'Distribution', type: 'select', options: [['z', 'z (standard normal)'], ['t', 't (Student)'], ['chi2', 'χ² (chi-square)'], ['f', 'F']] },
      { id: 'stat', label: 'Test statistic', type: 'number', value: 1.96 },
      { id: 'df1', label: 'Degrees of freedom (t, χ², F numerator)', type: 'number', value: 10, gt: 0, max: 1e9 },
      { id: 'df2', label: 'Denominator df (F only)', type: 'number', value: 20, gt: 0, max: 1e9 },
      tailsIn,
      alphaIn,
    ],
    compute({ dist, stat, df1, df2, tails, alpha }) {
      let p;
      if (dist === 'z') p = pFromZ(stat, tails);
      else if (dist === 't') p = pFromT(stat, df1, tails);
      else {
        if (stat < 0) fail(`${dist === 'f' ? 'F' : 'χ²'} statistics cannot be negative`);
        p = dist === 'f' ? fSf(stat, df1, df2) : chi2Sf(stat, df1);
      }
      return {
        rows: [pRow(p), decision(p, alpha)],
        note: dist === 'chi2' || dist === 'f' ? 'χ² and F tests use the right tail (the usual test), regardless of the tails setting.' : undefined,
      };
    },
    formula: 'z: p = 2·(1 − Φ(|z|)) two-tailed\nt: via the regularized incomplete beta function\nχ²: p = Q(k/2, x/2);  F: p = I(d₂/(d₂ + d₁x); d₂/2, d₁/2)',
  },

  // ===== Probability and counting =====
  {
    id: 'permutation-calculator', name: 'Permutation calculator (nPr)', type: 'calc', group: 'Probability and counting',
    desc: 'Number of ordered arrangements of r items chosen from n, with or without repetition, computed exactly.',
    keywords: ['permutation', 'npr', 'arrangements', 'ordered selection', 'factorial', 'kramchay'],
    inputs: [
      { id: 'n', label: 'Total items (n)', type: 'int', value: 10, min: 0, max: 1000 },
      { id: 'r', label: 'Items chosen (r)', type: 'int', value: 3, min: 0, max: 1000 },
      { id: 'rep', label: 'Repetition allowed', type: 'checkbox', value: false },
    ],
    compute({ n, r, rep }) {
      if (!rep && r > n) fail('r cannot exceed n without repetition');
      return bigRows(rep ? `nʳ = ${n}^${r}` : `${n}P${r}`, rep ? BigInt(n) ** BigInt(r) : bigPerm(n, r));
    },
    formula: 'nPr = n! / (n − r)!\nWith repetition: nʳ',
  },
  {
    id: 'combination-calculator', name: 'Combination calculator (nCr)', type: 'calc', group: 'Probability and counting',
    desc: 'Number of ways to choose r items from n when order does not matter, with or without repetition, computed exactly.',
    keywords: ['combination', 'ncr', 'binomial coefficient', 'choose', 'n choose r', 'selections', 'sanchay'],
    inputs: [
      { id: 'n', label: 'Total items (n)', type: 'int', value: 10, min: 0, max: 1000 },
      { id: 'r', label: 'Items chosen (r)', type: 'int', value: 3, min: 0, max: 1000 },
      { id: 'rep', label: 'Repetition allowed', type: 'checkbox', value: false },
    ],
    compute({ n, r, rep }) {
      if (!rep && r > n) fail('r cannot exceed n without repetition');
      if (rep && n === 0 && r > 0) fail('Choose from at least 1 item');
      return bigRows(rep ? `C(n + r − 1, r)` : `${n}C${r}`, rep ? bigComb(n + r - 1, r) : bigComb(n, r));
    },
    formula: 'nCr = n! / (r!·(n − r)!)\nWith repetition: C(n + r − 1, r)',
  },
  {
    id: 'event-probability-calculator', name: 'Probability of events calculator (and, or, not)', type: 'calc', group: 'Probability and counting',
    desc: 'P(A and B), P(A or B), P(not A), exclusive or and conditional probability for two events.',
    keywords: ['probability', 'and or not', 'union', 'intersection', 'complement', 'independent events', 'mutually exclusive', 'conditional probability', 'sambhavna'],
    inputs: [
      { id: 'pa', label: 'P(A)', type: 'number', unit: '%', value: 50, min: 0, max: 100 },
      { id: 'pb', label: 'P(B)', type: 'number', unit: '%', value: 30, min: 0, max: 100 },
      { id: 'rel', label: 'Events are', type: 'select', options: [['ind', 'Independent'], ['excl', 'Mutually exclusive'], ['given', 'Related — I know P(A and B)']] },
      { id: 'pab', label: 'P(A and B) (if known)', type: 'number', unit: '%', value: '', optional: true, min: 0, max: 100 },
    ],
    compute({ pa, pb, rel, pab }) {
      const a = pa / 100, b = pb / 100;
      let ab;
      if (rel === 'ind') ab = a * b;
      else if (rel === 'excl') {
        if (a + b > 1 + 1e-12) fail('Mutually exclusive events need P(A) + P(B) ≤ 100%');
        ab = 0;
      } else {
        if (pab == null) fail('Enter P(A and B)');
        ab = pab / 100;
        if (ab > Math.min(a, b) + 1e-12 || a + b - ab > 1 + 1e-12) fail('P(A and B) is not consistent with P(A) and P(B)');
      }
      const or = a + b - ab;
      return [
        { label: 'P(A and B)', value: pct(ab), fmt: 'pct' },
        { label: 'P(A or B)', value: pct(or), fmt: 'pct' },
        { label: 'P(not A)', value: pct(1 - a), fmt: 'pct' },
        { label: 'P(not B)', value: pct(1 - b), fmt: 'pct' },
        { label: 'P(exactly one)', value: pct(or - ab), fmt: 'pct' },
        { label: 'P(neither)', value: pct(Math.max(0, 1 - or)), fmt: 'pct' },
        b > 0 && { label: 'P(A given B)', value: pct(ab / b), fmt: 'pct' },
        a > 0 && { label: 'P(B given A)', value: pct(ab / a), fmt: 'pct' },
      ];
    },
    formula: 'Independent: P(A∩B) = P(A)·P(B);  Mutually exclusive: P(A∩B) = 0\nP(A∪B) = P(A) + P(B) − P(A∩B);  P(Aᶜ) = 1 − P(A);  P(A|B) = P(A∩B)/P(B)',
  },
  {
    id: 'expected-value-calculator', name: 'Expected value calculator', type: 'calc', group: 'Probability and counting',
    desc: 'Expected value (mean), variance and standard deviation of a discrete random variable from outcomes and probabilities.',
    keywords: ['expected value', 'expectation', 'ev', 'mean of random variable', 'probability distribution', 'expected return', 'apekshit maan'],
    inputs: [
      dataIn('0, 100, 1000', 'x', 'Outcomes (values)'),
      dataIn('0.89, 0.10, 0.01', 'p', 'Probabilities (decimals or %)'),
    ],
    compute({ x, p }) {
      const xs = nums(x, 1, 'Outcomes'), ps0 = nums(p, 1, 'Probabilities');
      if (xs.length !== ps0.length) fail('Enter one probability for each outcome');
      if (ps0.some((v) => v < 0)) fail('Probabilities cannot be negative');
      const t = sum(ps0);
      const scale = Math.abs(t - 1) < 1e-6 ? 1 : Math.abs(t - 100) < 1e-4 ? 100 : fail(`Probabilities must add up to 1 (or 100%); they add up to ${ns(t)}`);
      const ps = ps0.map((v) => v / scale);
      const ev = sum(xs.map((v, i) => v * ps[i]));
      const vr = sum(xs.map((v, i) => ps[i] * (v - ev) ** 2));
      return {
        rows: [
          { label: 'Expected value E[X]', value: ev },
          { label: 'Variance', value: vr },
          { label: 'Standard deviation', value: Math.sqrt(vr) },
        ],
        table: xs.length <= 500 ? { head: ['Outcome x', 'P(x)', 'x·P(x)'], rows: xs.map((v, i) => [v, ps[i], v * ps[i]]) } : undefined,
      };
    },
    formula: 'E[X] = Σ x·P(x);  Var(X) = Σ P(x)·(x − E[X])²',
  },
  {
    id: 'odds-probability-converter', name: 'Odds to probability converter', type: 'calc', group: 'Probability and counting',
    desc: 'Convert between odds (for or against), probability percentage and decimal (betting) odds.',
    keywords: ['odds', 'odds to probability', 'probability to odds', 'decimal odds', 'fractional odds', 'odds against', 'odds ratio', 'betting odds'],
    inputs: [
      { id: 'from', label: 'Convert from', type: 'select', options: [['odds', 'Odds in favour (a : b)'], ['prob', 'Probability (%)'], ['dec', 'Decimal odds']] },
      { id: 'a', label: 'Odds a (in favour)', type: 'number', value: 1, min: 0 },
      { id: 'b', label: 'Odds b (against)', type: 'number', value: 4, min: 0 },
      { id: 'prob', label: 'Probability', type: 'number', unit: '%', value: 20, gt: 0, lt: 100 },
      { id: 'dec', label: 'Decimal odds', type: 'number', value: 5, gt: 1 },
    ],
    compute({ from, a, b, prob, dec }) {
      let p;
      if (from === 'odds') {
        if (!(a + b > 0)) fail('Odds a and b cannot both be 0');
        p = a / (a + b);
      } else p = from === 'prob' ? prob / 100 : 1 / dec;
      const ratio = (x, y) => (x === 0 ? '0 : 1' : y === 0 ? '1 : 0' : x <= y ? `1 : ${ns(y / x)}` : `${ns(x / y)} : 1`);
      return [
        { label: 'Probability', value: pct(p), fmt: 'pct' },
        { label: 'Odds in favour', value: ratio(p, 1 - p) },
        { label: 'Odds against', value: ratio(1 - p, p) },
        p > 0 && { label: 'Decimal odds (1/p)', value: 1 / p },
        p > 0 && { label: 'Fractional odds (profit per 1 staked)', value: (1 - p) / p },
      ];
    },
    formula: 'Odds a : b in favour → p = a / (a + b)\nOdds in favour = p : (1 − p);  Decimal odds = 1 / p',
  },
  {
    id: 'bayes-theorem-calculator', name: "Bayes' theorem calculator", type: 'calc', group: 'Probability and counting',
    desc: 'Posterior probability P(A|B) from a prior, true-positive rate and false-positive rate (e.g. chance of disease after a positive test).',
    keywords: ['bayes', 'bayes theorem', 'posterior probability', 'conditional probability', 'false positive', 'medical test', 'sensitivity specificity', 'prior'],
    inputs: [
      { id: 'prior', label: 'Prior P(A)', type: 'number', unit: '%', value: 1, min: 0, max: 100, help: 'e.g. how common the condition is' },
      { id: 'tpr', label: 'P(B | A) — true-positive rate', type: 'number', unit: '%', value: 99, min: 0, max: 100 },
      { id: 'fpr', label: 'P(B | not A) — false-positive rate', type: 'number', unit: '%', value: 5, min: 0, max: 100 },
    ],
    compute({ prior, tpr, fpr }) {
      const a = prior / 100, s = tpr / 100, f = fpr / 100;
      const pb = a * s + (1 - a) * f;
      if (!(pb > 0)) fail('P(B) is 0 with these numbers, so P(A | B) is undefined');
      return [
        { label: 'Posterior P(A | B)', value: pct((a * s) / pb), fmt: 'pct' },
        { label: 'P(B) overall', value: pct(pb), fmt: 'pct' },
        pb < 1 && { label: 'P(A | not B)', value: pct((a * (1 - s)) / (1 - pb)), fmt: 'pct' },
        f > 0 && { label: 'Likelihood ratio P(B|A)/P(B|¬A)', value: s / f },
      ];
    },
    formula: 'P(A|B) = P(B|A)·P(A) / [P(B|A)·P(A) + P(B|¬A)·(1 − P(A))]',
  },
  {
    id: 'birthday-paradox-calculator', name: 'Birthday paradox calculator', type: 'calc', group: 'Probability and counting',
    desc: 'Probability that at least two people in a group share a birthday, and the group size needed for a 50% chance.',
    keywords: ['birthday paradox', 'birthday problem', 'shared birthday', 'same birthday probability', 'collision probability'],
    inputs: [
      { id: 'n', label: 'People in the group', type: 'int', value: 23, min: 1, max: 100000 },
      { id: 'd', label: 'Possible days', type: 'int', value: 365, min: 1, max: 1e6 },
    ],
    compute({ n, d }) {
      const pShared = (k) => {
        if (k > d) return 1;
        let q = 1;
        for (let i = 1; i < k; i++) q *= 1 - i / d;
        return 1 - q;
      };
      let half = 1, q = 1;
      while (1 - q < 0.5 && half <= d) { q *= 1 - half / d; half++; }
      return {
        rows: [
          { label: 'Probability of a shared birthday', value: pct(pShared(n)), fmt: 'pct' },
          { label: 'Probability all different', value: pct(1 - pShared(n)), fmt: 'pct' },
          { label: 'Group size for ≥ 50% chance', value: half, fmt: 'int' },
        ],
        table: { head: ['Group size', 'P(shared)'], rows: [5, 10, 20, 23, 30, 40, 50, 60, 70, 100].map((k) => [k, `${ns(pct(pShared(k)))}%`]) },
      };
    },
    formula: 'P(shared) = 1 − ∏ᵢ₌₁ⁿ⁻¹ (1 − i/d)',
    note: 'Assumes birthdays are equally likely and independent (ignores 29 February and twins).',
  },
  {
    id: 'dice-probability-calculator', name: 'Dice probability calculator', type: 'calc', group: 'Probability and counting',
    desc: 'Probability of rolling exactly, at least or at most a total with any number of dice of any size, with the full distribution.',
    keywords: ['dice probability', 'dice odds', 'roll probability', '2d6', 'sum of dice', 'board game', 'd20', 'pasa', 'ludo'],
    inputs: [
      { id: 'dice', label: 'Number of dice', type: 'int', value: 2, min: 1, max: 100 },
      { id: 'sides', label: 'Sides per die', type: 'int', value: 6, min: 2, max: 100 },
      { id: 'target', label: 'Target total', type: 'int', value: 7, min: 0, max: 10000 },
    ],
    compute({ dice, sides, target }) {
      let dist = [1];
      for (let d = 0; d < dice; d++) {
        const next = new Array(dist.length + sides - 1).fill(0);
        let run = 0;
        for (let s = 0; s < next.length; s++) {
          if (s < dist.length) run += dist[s];
          if (s - sides >= 0) run -= dist[s - sides];
          next[s] = Math.max(0, run / sides);
        }
        dist = next;
      }
      const at = (t) => dist[t - dice] || 0;
      const le = (t) => sum(dist.slice(0, Math.max(0, Math.min(dist.length, t - dice + 1))));
      const eq = at(target), lt = le(target - 1);
      return {
        rows: [
          { label: `P(total = ${target})`, value: pct(eq), fmt: 'pct' },
          { label: `P(total ≥ ${target})`, value: pct(Math.max(0, 1 - lt)), fmt: 'pct' },
          { label: `P(total ≤ ${target})`, value: pct(Math.min(1, lt + eq)), fmt: 'pct' },
          eq > 0 && { label: 'Odds (exact total)', value: `1 in ${ns(1 / eq)}` },
          { label: 'Possible totals', value: `${dice} to ${dice * sides}` },
          { label: 'Average total', value: (dice * (sides + 1)) / 2 },
        ],
        table: dist.length <= 200 ? { head: ['Total', 'P(= total)', 'P(≥ total)'], rows: dist.map((p, i) => [i + dice, `${ns(pct(p))}%`, `${ns(pct(Math.max(0, 1 - le(i + dice - 1))))}%`]) } : undefined,
      };
    },
    formula: 'Exact distribution of the sum by repeated convolution of one die’s uniform distribution',
  },
  {
    id: 'lottery-odds-calculator', name: 'Lottery odds calculator', type: 'calc', group: 'Probability and counting',
    desc: 'Odds of winning a pick-k-from-n lottery jackpot, with or without a bonus ball, and odds of matching fewer numbers.',
    keywords: ['lottery odds', 'lotto', 'jackpot odds', 'powerball', '6/49', 'chance of winning', 'lottery probability'],
    inputs: [
      { id: 'n', label: 'Numbers in the pool (n)', type: 'int', value: 49, min: 1, max: 1000 },
      { id: 'k', label: 'Numbers picked (k)', type: 'int', value: 6, min: 1, max: 100 },
      { id: 'bonus', label: 'Separate bonus-ball pool (optional)', type: 'int', value: '', optional: true, min: 1, max: 1000, help: 'e.g. 26 for Powerball (pick 1 from a second pool)' },
    ],
    compute({ n, k, bonus }) {
      if (k > n) fail('Numbers picked cannot exceed the pool size');
      const total = bigComb(n, k) * BigInt(bonus ?? 1);
      const lc = lchoose(n, k);
      const pm = (m) => Math.exp(lchoose(k, m) + lchoose(n - k, k - m) - lc);
      const rows = [];
      for (let m = k; m >= Math.max(0, 2 * k - n); m--) {
        const p = pm(m);
        if (bonus) rows.push([`${m} + bonus`, p / bonus, `1 in ${ns(bonus / p)}`], [`${m}`, (p * (bonus - 1)) / bonus, bonus > 1 ? `1 in ${ns(bonus / (p * (bonus - 1)))}` : '—']);
        else rows.push([`${m}`, p, `1 in ${ns(1 / p)}`]);
      }
      const v = bigOut(total);
      return {
        rows: [
          { label: 'Jackpot odds: 1 in', value: v, fmt: typeof v === 'number' ? 'int' : undefined },
          { label: 'Jackpot probability', value: Math.exp(-lc) / (bonus ?? 1), fmt: 'sci' },
        ],
        table: { head: ['Numbers matched', 'Probability', 'Odds'], rows: rows.slice(0, 200) },
      };
    },
    formula: 'Jackpot combinations = C(n, k) × bonus pool\nP(match m) = C(k, m)·C(n − k, k − m) / C(n, k)',
  },

  // ===== Random =====
  {
    id: 'random-number-generator', name: 'Random number generator', type: 'calc', group: 'Random generators', ...random,
    desc: 'Secure random integers or decimals in any range, optionally unique and sorted.',
    keywords: ['random number', 'rng', 'random integer', 'number picker', 'lucky number', 'random digit', 'raffle'],
    inputs: [
      { id: 'min', label: 'Minimum', type: 'number', value: 1, min: -1e15, max: 1e15 },
      { id: 'max', label: 'Maximum', type: 'number', value: 100, min: -1e15, max: 1e15 },
      { id: 'count', label: 'How many', type: 'int', value: 1, min: 1, max: 1000 },
      { id: 'dp', label: 'Decimal places', type: 'int', value: 0, min: 0, max: 10 },
      { id: 'unique', label: 'No repeats', type: 'checkbox', value: false },
      { id: 'sort', label: 'Sort results', type: 'checkbox', value: false },
    ],
    compute({ min, max, count, dp, unique, sort }) {
      if (max < min) fail('Maximum must be at least the minimum');
      const scale = 10 ** dp, lo = Math.ceil(min * scale - 1e-9), hi = Math.floor(max * scale + 1e-9);
      const N = hi - lo + 1;
      if (N < 1) fail(`No ${dp ? `${dp}-decimal ` : 'whole '}numbers lie in this range`);
      if (N > 2 ** 53) fail('Range is too large for this many decimal places');
      if (unique && count > N) fail(`Only ${N} different values are possible in this range`);
      let xs = (unique ? sampleDistinct(N, count) : Array.from({ length: count }, () => randInt(N))).map((i) => (lo + i) / scale);
      if (sort) xs = sorted(xs);
      const show = (v) => (dp ? v.toFixed(dp) : String(v));
      return count === 1
        ? [{ label: 'Random number', value: xs[0], fmt: dp ? dp : 'raw' }]
        : [{ label: 'Random numbers', value: xs.map(show).join(', ') }, { label: 'Sum', value: sum(xs) }, { label: 'Mean', value: mean(xs) }];
    },
    formula: 'Uniform choice using crypto.getRandomValues with rejection sampling (no modulo bias)',
  },
  {
    id: 'list-shuffler', name: 'Random list shuffler', type: 'calc', group: 'Random generators', ...random,
    desc: 'Shuffle a list of names or items into a random order using a fair Fisher–Yates shuffle.',
    keywords: ['shuffle list', 'randomize list', 'random order', 'shuffle names', 'randomise', 'list randomizer'],
    inputs: [{ id: 'list', label: 'Items (one per line)', type: 'textarea', value: 'Aarav\nDiya\nKabir\nMeera\nRohan\nSara' }],
    compute({ list }) {
      const xs = shuffle(items(list, 2, 'Items'));
      return {
        rows: [{ label: 'Shuffled', value: xs.slice(0, 100).join(', ') + (xs.length > 100 ? ' …' : '') }, { label: 'Items', value: xs.length, fmt: 'int' }],
        table: { head: ['#', 'Item'], rows: xs.slice(0, 1000).map((x, i) => [i + 1, x]) },
      };
    },
    formula: 'Fisher–Yates shuffle with crypto.getRandomValues: every order is equally likely',
  },
  {
    id: 'coin-flip', name: 'Coin flip', type: 'calc', group: 'Random generators', ...random,
    desc: 'Flip a fair coin once or many times and see heads/tails counts, percentages and the longest streak.',
    keywords: ['coin flip', 'coin toss', 'heads or tails', 'toss', 'flip a coin', 'sikka uchhalna', 'chit pat' , 'Yes or no picker', 'yes no picker', 'yes or no', 'yes no generator', 'decision maker', 'random answer', 'haan ya na', 'magic 8 ball'],
    inputs: [{ id: 'n', label: 'Number of flips', type: 'int', value: 1, min: 1, max: 10000 }],
    compute({ n }) {
      const flips = Array.from({ length: n }, () => randInt(2));
      const heads = sum(flips);
      let best = 1, run = 1;
      for (let i = 1; i < n; i++) { run = flips[i] === flips[i - 1] ? run + 1 : 1; best = Math.max(best, run); }
      if (n === 1) return [{ label: 'Result', value: flips[0] ? 'Heads' : 'Tails' }];
      return [
        { label: 'Heads', value: heads, fmt: 'int' },
        { label: 'Tails', value: n - heads, fmt: 'int' },
        { label: 'Heads %', value: (heads / n) * 100, fmt: 'pct' },
        { label: 'Longest streak', value: best, fmt: 'int' },
        n <= 200 && { label: 'Sequence', value: flips.map((f) => (f ? 'H' : 'T')).join(' ') },
      ];
    },
  },
  {
    id: 'dice-roller', name: 'Dice roller', type: 'calc', group: 'Random generators', ...random,
    desc: 'Roll any number of dice with any number of sides (d4, d6, d20, d100) plus a modifier.',
    keywords: ['dice roller', 'roll dice', 'd20', 'd6', 'virtual dice', 'rpg dice', 'ludo dice', 'pasa'],
    inputs: [
      { id: 'dice', label: 'Number of dice', type: 'int', value: 2, min: 1, max: 100 },
      { id: 'sides', label: 'Sides per die', type: 'int', value: 6, min: 2, max: 1000 },
      { id: 'mod', label: 'Modifier (+/−)', type: 'int', value: 0, min: -1e6, max: 1e6 },
    ],
    compute({ dice, sides, mod }) {
      const rolls = Array.from({ length: dice }, () => randInt(sides) + 1);
      return [
        { label: 'Total', value: sum(rolls) + mod, fmt: 'int' },
        { label: 'Rolls', value: rolls.join(' + ') + (mod ? ` ${mod < 0 ? '−' : '+'} ${Math.abs(mod)}` : '') },
        { label: 'Possible range', value: `${dice + mod} to ${dice * sides + mod}` },
      ];
    },
  },
  {
    id: 'card-draw', name: 'Random card draw', type: 'calc', group: 'Random generators', ...random,
    desc: 'Draw random playing cards without replacement from one or more shuffled 52-card decks.',
    keywords: ['card draw', 'random card', 'deck of cards', 'pick a card', 'playing cards', 'taash', 'patta'],
    inputs: [
      { id: 'n', label: 'Cards to draw', type: 'int', value: 5, min: 1, max: 500 },
      { id: 'decks', label: 'Decks', type: 'int', value: 1, min: 1, max: 8 },
      { id: 'jokers', label: 'Include 2 jokers per deck', type: 'checkbox', value: false },
    ],
    compute({ n, decks, jokers }) {
      const suits = [['♠', 'Spades'], ['♥', 'Hearts'], ['♦', 'Diamonds'], ['♣', 'Clubs']];
      const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
      const deck = [];
      for (let d = 0; d < decks; d++) {
        for (const [sym, name] of suits) for (const r of ranks) deck.push([`${r}${sym}`, name]);
        if (jokers) deck.push(['Joker', '—'], ['Joker', '—']);
      }
      if (n > deck.length) fail(`Only ${deck.length} cards are available`);
      const hand = sampleDistinct(deck.length, n).map((i) => deck[i]);
      return {
        rows: [{ label: 'Cards', value: hand.map((c) => c[0]).join('  ') }, { label: 'Cards left in deck', value: deck.length - n, fmt: 'int' }],
        table: { head: ['#', 'Card', 'Suit'], rows: hand.map((c, i) => [i + 1, c[0], c[1]]) },
      };
    },
  },
  
  {
    id: 'team-splitter', name: 'Random team generator', type: 'calc', group: 'Random generators', ...random,
    desc: 'Split a list of names into random, evenly sized teams or groups.',
    keywords: ['team generator', 'team splitter', 'random groups', 'group maker', 'split into teams', 'random teams', 'pick teams'],
    inputs: [
      { id: 'names', label: 'Names (one per line)', type: 'textarea', value: 'Aarav\nDiya\nKabir\nMeera\nRohan\nSara\nVikram\nAnaya\nIshaan\nZoya' },
      { id: 'teams', label: 'Number of teams', type: 'int', value: 2, min: 2, max: 100 },
    ],
    compute({ names, teams }) {
      const xs = shuffle(items(names, 2, 'Names'));
      if (teams > xs.length) fail('There are more teams than names');
      const groups = Array.from({ length: teams }, () => []);
      xs.forEach((x, i) => groups[i % teams].push(x));
      const lo = Math.floor(xs.length / teams), hi = Math.ceil(xs.length / teams);
      return {
        rows: [{ label: 'Teams', value: `${teams} teams of ${lo === hi ? lo : `${lo}–${hi}`}` }],
        table: { head: ['Team', 'Members', 'Size'], rows: groups.map((g, i) => [`Team ${i + 1}`, g.join(', '), g.length]) },
      };
    },
  },
  {
    id: 'random-name-picker', name: 'Random name picker', type: 'calc', group: 'Random generators', ...random,
    desc: 'Pick one or more random winners from a list of names, with no one picked twice.',
    keywords: ['random name picker', 'name picker', 'pick a winner', 'raffle', 'lucky draw', 'giveaway winner', 'draw names'],
    inputs: [
      { id: 'names', label: 'Names (one per line)', type: 'textarea', value: 'Aarav\nDiya\nKabir\nMeera\nRohan\nSara' },
      { id: 'n', label: 'Winners to pick', type: 'int', value: 1, min: 1, max: 1000 },
    ],
    compute({ names, n }) {
      const xs = items(names, 1, 'Names');
      if (n > xs.length) fail(`Only ${xs.length} name${xs.length > 1 ? 's' : ''} entered`);
      const win = sampleDistinct(xs.length, n).map((i) => xs[i]);
      return {
        rows: [{ label: n > 1 ? 'Winners' : 'Winner', value: win.join(', ') }, { label: 'Chance for each name', value: (n / xs.length) * 100, fmt: 'pct' }],
        table: n > 1 ? { head: ['Order', 'Name'], rows: win.map((w, i) => [i + 1, w]) } : undefined,
      };
    },
  },
  

  // ===== Grouped data =====
  {
    id: 'frequency-distribution-table', name: 'Frequency distribution table maker', type: 'calc', group: 'Frequency distributions',
    desc: 'Turn raw data into a grouped frequency table with class intervals, tally, midpoints, cumulative and relative frequencies.',
    keywords: ['frequency distribution', 'frequency table', 'grouped frequency', 'class interval', 'class width', 'tally marks', 'cumulative frequency', 'relative frequency', 'sturges', 'class 9', 'class 11', 'ncert statistics', 'barambarta saarni'],
    inputs: [
      dataIn('34, 41, 23, 47, 52, 38, 29, 45, 56, 61, 33, 48, 39, 27, 44, 50, 36, 42, 58, 31'),
      { id: 'width', label: 'Class width (optional)', type: 'number', value: 10, gt: 0, optional: true, help: 'Blank = choose a width using Sturges’ rule' },
      { id: 'start', label: 'First class starts at (optional)', type: 'number', value: 20, optional: true, help: 'Blank = a round number at or below the minimum' },
    ],
    compute({ data, width, start }) {
      const xs = nums(data, 2), n = xs.length, lo = Math.min(...xs), hi = Math.max(...xs);
      const k0 = Math.ceil(1 + Math.log2(n));
      const w = width ?? niceWidth((hi - lo) / k0 || Math.abs(hi) / 10 || 1);
      const s = start ?? Math.min(lo, Math.floor(lo / w) * w);
      if (s > lo) fail(`The first class must start at or below the minimum value (${ns(lo)})`);
      const cls = buildClasses(xs, w, s), cf = cumulative(cls);
      return {
        rows: [
          { label: 'Number of classes', value: cls.length, fmt: 'int' },
          { label: 'Class width', value: w },
          { label: 'Total frequency (n)', value: n, fmt: 'int' },
          { label: 'Range (max − min)', value: hi - lo },
          { label: 'Sturges’ suggested classes (1 + log₂ n)', value: k0, fmt: 'int' },
        ],
        table: {
          head: ['Class', 'Tally', 'Frequency', 'Midpoint', 'Cumulative frequency', 'Relative frequency (%)'],
          rows: cls.map((r, i) => [`${ns(r.lo)}–${ns(r.hi)}`, tally(r.f), r.f, ns((r.lo + r.hi) / 2), cf[i], round((r.f / n) * 100, 2)]),
        },
        note: 'Classes are exclusive: a value equal to an upper limit is counted in the next class (e.g. 30 goes into 30–40).',
      };
    },
    formula: 'Number of classes ≈ 1 + log₂ n (Sturges)\nClass width ≈ range / number of classes, rounded up to a convenient value\nRelative frequency = f / n × 100',
  },
  {
    id: 'grouped-data-mean', name: 'Mean of grouped data calculator', type: 'calc', group: 'Frequency distributions',
    desc: 'Mean of a frequency distribution by the direct, assumed mean or step-deviation method, with the full working table.',
    keywords: ['mean of grouped data', 'assumed mean method', 'step deviation method', 'direct method', 'frequency distribution mean', 'class 10 statistics', 'ncert class 10 chapter 14', 'cbse', 'class mark', 'ausat'],
    inputs: [
      freqIn('10-25 2\n25-40 3\n40-55 7\n55-70 6\n70-85 6\n85-100 6'),
      { id: 'method', label: 'Method', type: 'select', options: [['direct', 'Direct method (Σfx / Σf)'], ['assumed', 'Assumed mean method'], ['step', 'Step-deviation method']] },
      { id: 'a', label: 'Assumed mean a (optional)', type: 'number', value: '', optional: true, help: 'Blank = class mark of the middle class' },
      { id: 'h', label: 'Class size h for step deviation (optional)', type: 'number', value: '', optional: true, gt: 0, help: 'Blank = width of the first class' },
    ],
    compute({ table, method, a, h }) {
      const t = parseFreqTable(table), { rows } = t, N = sum(rows.map((r) => r.f));
      const A = a ?? rows[Math.floor((rows.length - 1) / 2)].x;
      const H = h ?? (t.discrete ? Math.abs(rows[1].x - rows[0].x) || 1 : rows[0].bu - rows[0].bl);
      const dev = (x) => (method === 'direct' ? x : method === 'assumed' ? x - A : (x - A) / H);
      const S = sum(rows.map((r) => r.f * dev(r.x)));
      const m = method === 'direct' ? S / N : method === 'assumed' ? A + S / N : A + (H * S) / N;
      const col = { direct: 'fᵢxᵢ', assumed: 'fᵢdᵢ', step: 'fᵢuᵢ' }[method];
      const work = method === 'direct' ? `x̄ = Σfx / Σf = ${ns(S)} / ${ns(N)}`
        : method === 'assumed' ? `x̄ = a + Σfd / Σf = ${ns(A)} ${signed(S / N)}`
          : `x̄ = a + h × Σfu / Σf = ${ns(A)} + ${ns(H)} × ${ns(S)} / ${ns(N)}`;
      return {
        rows: [
          { label: 'Mean (x̄)', value: m },
          { label: 'Working', value: `${work} = ${ns(round(m, 6))}` },
          { label: 'Σf (N)', value: N },
          { label: `Σ${col}`, value: S },
          method !== 'direct' && { label: 'Assumed mean (a)', value: A },
          method === 'step' && { label: 'Class size (h)', value: H },
        ],
        table: {
          head: [t.discrete ? 'Value' : 'Class', 'Class mark xᵢ', 'fᵢ', ...(method === 'direct' ? [] : [method === 'assumed' ? 'dᵢ = xᵢ − a' : 'uᵢ = (xᵢ − a)/h']), col],
          rows: [
            ...rows.map((r) => [clsName(r), r.x, r.f, ...(method === 'direct' ? [] : [dev(r.x)]), r.f * dev(r.x)]),
            ['Total', '', N, ...(method === 'direct' ? [] : ['']), S],
          ],
        },
        note: adjNote(t),
      };
    },
    formula: 'Direct: x̄ = Σfᵢxᵢ / Σfᵢ\nAssumed mean: x̄ = a + Σfᵢdᵢ / Σfᵢ, dᵢ = xᵢ − a\nStep deviation: x̄ = a + h·Σfᵢuᵢ / Σfᵢ, uᵢ = (xᵢ − a)/h\nxᵢ is the class mark (midpoint) of each class',
  },
  {
    id: 'grouped-data-median', name: 'Median of grouped data calculator', type: 'calc', group: 'Frequency distributions',
    desc: 'Median of a grouped frequency distribution using l + ((n/2 − cf)/f) × h, showing the median class and cumulative frequencies.',
    keywords: ['median of grouped data', 'median class', 'grouped median formula', 'cumulative frequency', 'class 10 median', 'ncert', 'cbse', 'continuous series median', 'madhyika'],
    inputs: [freqIn('135-140 4\n140-145 7\n145-150 18\n150-155 11\n155-160 6\n160-165 5', false)],
    compute({ table }) {
      const t = parseFreqTable(table, { discrete: false }), q = groupedQuantile(t.rows, 0.5), cf = cumulative(t.rows);
      return {
        rows: [
          { label: 'Median', value: q.value },
          { label: 'Median class', value: clsName(t.rows[q.i]) },
          { label: 'Working', value: `${ns(q.L)} + ((${ns(q.target)} − ${ns(q.cf)}) / ${ns(q.f)}) × ${ns(q.h)} = ${ns(round(q.value, 6))}` },
          { label: 'n/2', value: q.target },
          { label: 'Lower boundary l', value: q.L },
          { label: 'cf of preceding class', value: q.cf },
          { label: 'Frequency of median class f', value: q.f },
          { label: 'Class size h', value: q.h },
        ],
        table: { head: ['Class', 'Frequency', 'Cumulative frequency'], rows: t.rows.map((r, i) => [clsName(r), r.f, cf[i]]) },
        note: adjNote(t),
      };
    },
    formula: 'Median = l + ((n/2 − cf) / f) × h\nl = lower boundary of the median class (first class with cumulative frequency ≥ n/2), cf = cumulative frequency before it, f = its frequency, h = class size',
  },
  {
    id: 'grouped-data-mode', name: 'Mode of grouped data calculator', type: 'calc', group: 'Frequency distributions',
    desc: 'Mode of a grouped frequency distribution using l + ((f₁ − f₀)/(2f₁ − f₀ − f₂)) × h, with the modal class and empirical check.',
    keywords: ['mode of grouped data', 'modal class', 'grouped mode formula', 'class 10 mode', 'ncert', 'cbse', 'empirical relationship', 'mode = 3 median − 2 mean', 'bahulak'],
    inputs: [freqIn('1-3 7\n3-5 8\n5-7 2\n7-9 2\n9-11 1', false)],
    compute({ table }) {
      const t = parseFreqTable(table, { discrete: false }), md = groupedMode(t.rows);
      const mean = groupedMoments(t.rows).mean, med = groupedQuantile(t.rows, 0.5).value;
      return {
        rows: [
          { label: 'Mode', value: md.value },
          { label: 'Modal class', value: clsName(t.rows[md.i]) },
          { label: 'Working', value: `${ns(md.L)} + ((${ns(md.f1)} − ${ns(md.f0)}) / (2×${ns(md.f1)} − ${ns(md.f0)} − ${ns(md.f2)})) × ${ns(md.h)} = ${ns(round(md.value, 6))}` },
          { label: 'Mean (for comparison)', value: mean },
          { label: 'Median (for comparison)', value: med },
          { label: 'Empirical mode ≈ 3·median − 2·mean', value: 3 * med - 2 * mean },
        ],
        table: { head: ['Class', 'Frequency'], rows: t.rows.map((r) => [clsName(r), r.f]) },
        note: [md.modalCount > 1 ? 'More than one class has the highest frequency; the first is used (the data may be bimodal).' : '', adjNote(t) ?? ''].filter(Boolean).join(' ') || undefined,
      };
    },
    formula: 'Mode = l + ((f₁ − f₀) / (2f₁ − f₀ − f₂)) × h\nl = lower boundary of the modal class, f₁ = its frequency, f₀ / f₂ = frequencies of the classes before / after, h = class size',
  },
  {
    id: 'grouped-quartiles-percentiles', name: 'Quartiles and percentiles of grouped data', type: 'calc', group: 'Frequency distributions',
    desc: 'Quartiles, any decile or percentile, quartile deviation and its coefficient for a grouped frequency distribution.',
    keywords: ['quartiles grouped data', 'percentile grouped data', 'decile', 'quartile deviation', 'semi interquartile range', 'coefficient of quartile deviation', 'partition values', 'class 11 economics', 'bcom statistics'],
    inputs: [
      freqIn('135-140 4\n140-145 7\n145-150 18\n150-155 11\n155-160 6\n160-165 5', false),
      { id: 'p', label: 'Percentile to find', type: 'number', value: 90, min: 0, max: 100 },
    ],
    compute({ table, p }) {
      const t = parseFreqTable(table, { discrete: false });
      const list = [['Q1 (25th percentile)', 0.25], ['Q2 (median)', 0.5], ['Q3 (75th percentile)', 0.75], [`P${ns(p)} (${ord(p)} percentile)`, p / 100]];
      const qs = list.map(([, f]) => groupedQuantile(t.rows, f));
      const [q1, , q3] = qs.map((q) => q.value);
      return {
        rows: [
          ...list.map(([label], i) => ({ label, value: qs[i].value })),
          { label: 'Quartile deviation (Q3 − Q1)/2', value: (q3 - q1) / 2 },
          { label: 'Interquartile range', value: q3 - q1 },
          q1 + q3 !== 0 && { label: 'Coefficient of quartile deviation', value: (q3 - q1) / (q3 + q1) },
        ],
        table: {
          head: ['Measure', 'Position (p × N)', 'Class', 'Value'],
          rows: list.map(([label], i) => [label, qs[i].target, clsName(t.rows[qs[i].i]), qs[i].value]),
        },
        note: adjNote(t),
      };
    },
    formula: 'Pₚ = l + ((pN/100 − cf) / f) × h, using the first class whose cumulative frequency ≥ pN/100\nQ1 = P25, Q2 = P50, Q3 = P75\nQD = (Q3 − Q1)/2;  coefficient of QD = (Q3 − Q1)/(Q3 + Q1)',
  },
  {
    id: 'ogive-table', name: 'Ogive (cumulative frequency) table', type: 'calc', group: 'Frequency distributions',
    desc: 'Less-than and more-than cumulative frequency tables for drawing ogives, with the median from their intersection.',
    keywords: ['ogive', 'less than ogive', 'more than ogive', 'cumulative frequency curve', 'cumulative frequency table', 'class 10 ogive', 'ncert', 'median from ogive'],
    inputs: [freqIn('0-10 5\n10-20 3\n20-30 4\n30-40 3\n40-50 3\n50-60 4\n60-70 7\n70-80 9\n80-90 7\n90-100 8', false)],
    compute({ table }) {
      const t = parseFreqTable(table, { discrete: false }), cf = cumulative(t.rows), N = cf[cf.length - 1];
      return {
        rows: [
          { label: 'Median (where the two ogives intersect)', value: groupedQuantile(t.rows, 0.5).value },
          { label: 'Total frequency (N)', value: N },
        ],
        table: {
          head: ['Class', 'f', 'Less than', 'Less-than cf', 'More than or equal to', 'More-than cf'],
          rows: t.rows.map((r, i) => [clsName(r), r.f, ns(r.bu), cf[i], ns(r.bl), N - (i ? cf[i - 1] : 0)]),
        },
        note: 'Plot (upper boundary, less-than cf) for the less-than ogive and (lower boundary, more-than cf) for the more-than ogive.',
      };
    },
    formula: 'Less-than cf at an upper boundary = sum of frequencies up to that class\nMore-than cf at a lower boundary = N − frequencies of earlier classes\nThe ogives cross at the median',
  },
  {
    id: 'mean-deviation-calculator', name: 'Mean deviation calculator', type: 'calc', group: 'Frequency distributions',
    desc: 'Mean (absolute) deviation about the mean or median for raw data or a frequency distribution, with its coefficient and steps.',
    keywords: ['mean deviation', 'mean absolute deviation', 'mad', 'average deviation', 'mean deviation about median', 'mean deviation about mean', 'coefficient of mean deviation', 'class 11 statistics', 'ncert chapter 15'],
    inputs: [
      { id: 'kind', label: 'Data type', type: 'select', options: [['raw', 'Raw (ungrouped) data'], ['grouped', 'Frequency table (grouped)']] },
      dataIn('6, 7, 10, 12, 13, 4, 8, 12'),
      freqIn('2 2\n5 8\n6 10\n8 7\n10 8\n12 5'),
      { id: 'about', label: 'About', type: 'select', options: [['mean', 'Mean'], ['median', 'Median']] },
    ],
    compute({ kind, data, table, about }) {
      let rows, t, discrete = true;
      if (kind === 'raw') {
        const xs = nums(data);
        rows = xs.map((x) => ({ x, f: 1 }));
      } else {
        t = parseFreqTable(table);
        ({ rows, discrete } = t);
      }
      const N = sum(rows.map((r) => r.f));
      const c = about === 'mean' ? groupedMoments(rows).mean
        : kind === 'raw' ? median(sorted(rows.map((r) => r.x))) : groupedMedian(t);
      const S = sum(rows.map((r) => r.f * Math.abs(r.x - c)));
      const md = S / N, grouped = kind === 'grouped';
      return {
        rows: [
          { label: `Mean deviation about the ${about}`, value: md },
          { label: about === 'mean' ? 'Mean' : 'Median', value: c },
          { label: grouped ? 'Σf|x − centre|' : 'Σ|x − centre|', value: S },
          { label: grouped ? 'N (Σf)' : 'n', value: N },
          c !== 0 && { label: 'Coefficient of mean deviation', value: md / Math.abs(c) },
        ],
        table: rows.length <= 500 ? {
          head: grouped ? [discrete ? 'xᵢ' : 'Class', 'Class mark xᵢ', 'fᵢ', '|xᵢ − centre|', 'fᵢ|xᵢ − centre|'] : ['x', '|x − centre|'],
          rows: rows.map((r) => (grouped ? [clsName(r), r.x, r.f, Math.abs(r.x - c), r.f * Math.abs(r.x - c)] : [r.x, Math.abs(r.x - c)])),
        } : undefined,
        note: t ? adjNote(t) : undefined,
      };
    },
    formula: 'Raw data: MD = Σ|xᵢ − a| / n\nFrequency table: MD = Σfᵢ|xᵢ − a| / N (xᵢ = class marks for classes)\na = mean or median;  coefficient of MD = MD / a',
  },
  {
    id: 'grouped-variance-sd', name: 'Variance and SD of grouped data', type: 'calc', group: 'Frequency distributions',
    desc: 'Variance, standard deviation and coefficient of variation of a frequency distribution, with a step-by-step working table.',
    keywords: ['variance of grouped data', 'standard deviation grouped data', 'frequency distribution sd', 'continuous series standard deviation', 'class 11 statistics', 'ncert chapter 15', 'bcom', 'shortcut method', 'manak vichalan'],
    inputs: [freqIn('30-40 3\n40-50 7\n50-60 12\n60-70 15\n70-80 8\n80-90 3\n90-100 2')],
    compute({ table }) {
      const t = parseFreqTable(table), g = groupedMoments(t.rows);
      const sd = Math.sqrt(g.varP);
      return {
        rows: [
          { label: 'Standard deviation (σ)', value: sd },
          { label: 'Variance (σ²)', value: g.varP },
          { label: 'Mean (x̄)', value: g.mean },
          { label: 'N (Σf)', value: g.N },
          { label: 'Σf(x − x̄)²', value: g.ss },
          g.N > 1 && { label: 'Sample variance (s², divide by N − 1)', value: g.varS },
          g.N > 1 && { label: 'Sample standard deviation (s)', value: Math.sqrt(g.varS) },
          g.mean !== 0 && { label: 'Coefficient of variation', value: (sd / Math.abs(g.mean)) * 100, fmt: 'pct' },
        ],
        table: {
          head: [t.discrete ? 'xᵢ' : 'Class', 'xᵢ', 'fᵢ', 'fᵢxᵢ', 'xᵢ − x̄', 'fᵢ(xᵢ − x̄)²'],
          rows: [...t.rows.map((r) => [clsName(r), r.x, r.f, r.f * r.x, r.x - g.mean, r.f * (r.x - g.mean) ** 2]), ['Total', '', g.N, g.mean * g.N, '', g.ss]],
        },
        note: adjNote(t),
      };
    },
    formula: 'x̄ = Σfᵢxᵢ / N\nσ² = Σfᵢ(xᵢ − x̄)² / N  (equivalently Σfᵢxᵢ²/N − x̄²)\nσ = √σ²;  CV = σ / x̄ × 100',
    note: 'Textbooks (NCERT) use the population formula (divide by N); the sample version is shown for comparison.',
  },
  {
    id: 'coefficient-of-variation-comparison', name: 'Coefficient of variation: compare two series', type: 'calc', group: 'Frequency distributions',
    desc: 'Compare the consistency (variability) of two data series by their coefficients of variation, from raw data or mean and SD.',
    keywords: ['coefficient of variation', 'cv', 'compare consistency', 'which is more consistent', 'more variable', 'two series comparison', 'relative dispersion', 'class 11', 'ncert', 'cricket batsman consistency'],
    inputs: [
      srcIn,
      dataIn('58, 59, 60, 54, 65, 66, 52, 75, 69, 52', 'a', 'Series A'),
      dataIn('84, 56, 92, 65, 86, 78, 44, 54, 78, 68', 'b', 'Series B'),
      { id: 'kind', label: 'SD type (raw data)', type: 'select', options: [['pop', 'Population (÷ n, textbook)'], ['sample', 'Sample (÷ n − 1)']] },
      { id: 'm1', label: 'Mean of A', type: 'number', value: 50 },
      { id: 's1', label: 'SD of A', type: 'number', value: 10, min: 0 },
      { id: 'm2', label: 'Mean of B', type: 'number', value: 60 },
      { id: 's2', label: 'SD of B', type: 'number', value: 15, min: 0 },
    ],
    compute({ src, a, b, kind, m1, s1, m2, s2 }) {
      if (src === 'data') {
        const da = describe(nums(a, 2, 'Series A')), db = describe(nums(b, 2, 'Series B'));
        [m1, s1, m2, s2] = [da.mean, kind === 'pop' ? da.sdP : da.sdS, db.mean, kind === 'pop' ? db.sdP : db.sdS];
      }
      if (m1 === 0 || m2 === 0) fail('The coefficient of variation is undefined when a mean is 0');
      const c1 = (s1 / Math.abs(m1)) * 100, c2 = (s2 / Math.abs(m2)) * 100;
      return [
        { label: 'More consistent (lower CV)', value: c1 === c2 ? 'Equally consistent' : c1 < c2 ? 'Series A' : 'Series B' },
        { label: 'CV of A', value: c1, fmt: 'pct' },
        { label: 'CV of B', value: c2, fmt: 'pct' },
        { label: 'Mean of A', value: m1 }, { label: 'SD of A', value: s1 },
        { label: 'Mean of B', value: m2 }, { label: 'SD of B', value: s2 },
      ];
    },
    formula: 'CV = σ / x̄ × 100\nThe series with the smaller CV is more consistent (less variable)',
  },

  // ===== More descriptive =====
  {
    id: 'skewness-kurtosis-calculator', name: 'Skewness and kurtosis calculator', type: 'calc', group: 'Descriptive statistics',
    desc: "Karl Pearson's and Bowley's coefficients of skewness, moment skewness and kurtosis (β₁, β₂, excess) of a data set.",
    keywords: ['skewness', 'kurtosis', 'karl pearson coefficient of skewness', 'bowley skewness', 'quartile skewness', 'moment coefficient', 'beta 1 beta 2', 'excess kurtosis', 'leptokurtic', 'platykurtic', 'bcom statistics', 'asymmetry'],
    inputs: [dataIn('2, 4, 4, 4, 5, 5, 7, 9'), methodIn],
    compute({ data, method }) {
      const xs = nums(data, 3), s = sorted(xs), d = describe(xs), n = d.n;
      if (!(d.sdP > 0)) fail('The data have no variation, so skewness is undefined');
      if (method === 'exc' && n < 3) fail('The exclusive method needs at least 3 values');
      const m = (k) => sum(xs.map((x) => (x - d.mean) ** k)) / n;
      const m2 = m(2), m3 = m(3), m4 = m(4), g1 = m3 / m2 ** 1.5, b2 = m4 / m2 ** 2;
      const [q1, q2, q3] = quartiles(s, method);
      const counts = new Map();
      for (const x of xs) counts.set(x, (counts.get(x) || 0) + 1);
      const top = Math.max(...counts.values()), modes = [...counts].filter(([, c]) => c === top);
      const mode = top > 1 && modes.length === 1 ? modes[0][0] : null;
      const G1 = (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
      const G2 = n > 3 ? ((n - 1) / ((n - 2) * (n - 3))) * ((n + 1) * (b2 - 3) + 6) : null;
      const shape = Math.abs(g1) < 0.1 ? 'Approximately symmetric' : g1 > 0 ? 'Positively (right) skewed' : 'Negatively (left) skewed';
      const tail = Math.abs(b2 - 3) < 0.1 ? 'mesokurtic (normal-like tails)' : b2 > 3 ? 'leptokurtic (heavy tails)' : 'platykurtic (light tails)';
      return [
        { label: 'Moment coefficient of skewness (γ₁ = √β₁ with sign)', value: g1 },
        { label: 'Shape', value: `${shape}; ${tail}` },
        { label: "Karl Pearson's skewness 3(mean − median)/σ", value: (3 * (d.mean - q2)) / d.sdP },
        mode != null && { label: "Karl Pearson's skewness (mean − mode)/σ", value: (d.mean - mode) / d.sdP },
        q3 > q1 && { label: "Bowley's skewness (Q3 + Q1 − 2Q2)/(Q3 − Q1)", value: (q3 + q1 - 2 * q2) / (q3 - q1) },
        { label: 'β₁ = μ₃² / μ₂³', value: g1 * g1 },
        { label: 'Kurtosis β₂ = μ₄ / μ₂²', value: b2 },
        { label: 'Excess kurtosis (β₂ − 3)', value: b2 - 3 },
        { label: 'Sample skewness G₁ (Excel SKEW)', value: G1 },
        G2 != null && { label: 'Sample excess kurtosis G₂ (Excel KURT)', value: G2 },
        { label: 'Central moments μ₂, μ₃, μ₄', value: `${ns(m2)}, ${ns(m3)}, ${ns(m4)}` },
      ];
    },
    formula: "μₖ = Σ(x − x̄)ᵏ / n;  γ₁ = μ₃ / μ₂^1.5;  β₂ = μ₄ / μ₂²\nKarl Pearson: Sk = (mean − mode)/σ ≈ 3(mean − median)/σ\nBowley: Sk = (Q3 + Q1 − 2·median)/(Q3 − Q1)\nG₁ = γ₁·√(n(n − 1))/(n − 2)",
    note: 'σ is the population standard deviation (÷ n). Kurtosis of a normal distribution is β₂ = 3 (excess 0).',
  },
  {
    id: 'covariance-calculator', name: 'Covariance calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Sample and population covariance of paired x and y data, with means, the correlation coefficient and a working table.',
    keywords: ['covariance', 'cov', 'sample covariance', 'population covariance', 'cov(x,y)', 'joint variability', 'class 11 economics', 'bcom'],
    inputs: [dataIn('1, 2, 3, 4, 5', 'x', 'X values'), dataIn('2, 4, 5, 4, 5', 'y', 'Y values')],
    compute({ x, y }) {
      const xs = nums(x, 2, 'X values'), ys = nums(y, 2, 'Y values');
      if (xs.length !== ys.length) fail('X and Y must have the same number of values');
      const n = xs.length, mx = mean(xs), my = mean(ys);
      const prods = xs.map((v, i) => (v - mx) * (ys[i] - my)), sxy = sum(prods);
      const sxx = sum(xs.map((v) => (v - mx) ** 2)), syy = sum(ys.map((v) => (v - my) ** 2));
      return {
        rows: [
          { label: 'Sample covariance (÷ n − 1)', value: sxy / (n - 1) },
          { label: 'Population covariance (÷ n)', value: sxy / n },
          { label: 'Mean of X', value: mx },
          { label: 'Mean of Y', value: my },
          { label: 'Σ(x − x̄)(y − ȳ)', value: sxy },
          sxx > 0 && syy > 0 && { label: "Pearson's r", value: clamp(sxy / Math.sqrt(sxx * syy), -1, 1) },
        ],
        table: n <= 500 ? { head: ['x', 'y', 'x − x̄', 'y − ȳ', '(x − x̄)(y − ȳ)'], rows: xs.map((v, i) => [v, ys[i], v - mx, ys[i] - my, prods[i]]) } : undefined,
      };
    },
    formula: 'Sample: cov = Σ(x − x̄)(y − ȳ) / (n − 1)\nPopulation: cov = Σ(x − x̄)(y − ȳ) / n\nr = cov / (σₓ·σᵧ)',
  },
  {
    id: 'stem-and-leaf-plot', name: 'Stem-and-leaf plot maker', type: 'calc', group: 'Descriptive statistics',
    desc: 'Build a stem-and-leaf display from a list of numbers, with automatic or chosen leaf unit and a key.',
    keywords: ['stem and leaf', 'stem-and-leaf plot', 'stem leaf display', 'stemplot', 'leaf unit', 'data display', 'class 9 statistics'],
    inputs: [
      dataIn('12, 15, 21, 24, 24, 28, 33, 35, 37, 41, 46, 48, 52, 55, 59, 63'),
      { id: 'unit', label: 'Leaf unit', type: 'select', options: [['auto', 'Automatic'], ['0.01', '0.01'], ['0.1', '0.1'], ['1', '1'], ['10', '10'], ['100', '100'], ['1000', '1000']] },
    ],
    compute({ data, unit }) {
      const xs = nums(data), s = sorted(xs);
      const span = s[s.length - 1] - s[0] || Math.max(...xs.map(Math.abs)) || 1;
      const u = unit === 'auto' ? 10 ** (Math.floor(Math.log10(span)) - 1) : Number(unit);
      const items = s.map((x) => {
        const v = Math.round(Math.abs(x) / u);
        return { neg: x < 0, stem: Math.floor(v / 10), leaf: v % 10 };
      });
      // Signed stem key: stems 0, 1, 2… map to 0, 1, 2…; negative stems −0, −1… map to −1, −2…
      const key = (it) => (it.neg ? -it.stem - 1 : it.stem);
      const lo = key(items[0]), hi = key(items[items.length - 1]);
      if (hi - lo >= 200) fail('Too many stems (over 200); choose a larger leaf unit');
      const groups = new Map();
      for (const it of items) {
        const k = key(it);
        if (groups.has(k)) groups.get(k).push(it.leaf);
        else groups.set(k, [it.leaf]);
      }
      const rows = [];
      for (let k = lo; k <= hi; k++) {
        const leaves = groups.get(k) || [];
        if (k < 0) leaves.reverse();
        rows.push([k < 0 ? `−${-k - 1}` : String(k), leaves.join(' '), leaves.length]);
      }
      const ex = items[items.length - 1];
      return {
        rows: [
          { label: 'Key', value: `${ex.neg ? '−' : ''}${ex.stem} | ${ex.leaf} = ${ns((ex.neg ? -1 : 1) * (ex.stem * 10 + ex.leaf) * u)}` },
          { label: 'Leaf unit', value: u },
          { label: 'Count', value: xs.length, fmt: 'int' },
          { label: 'Median', value: median(s) },
        ],
        table: { head: ['Stem', 'Leaves', 'Count'], rows },
        note: xs.some((x) => Math.abs(Math.round(x / u) * u - x) > 1e-9 * Math.max(1, Math.abs(x))) ? 'Some values were rounded to the leaf unit.' : undefined,
      };
    },
    formula: 'Each value = stem × 10 × unit + leaf × unit; leaves are the last digit at the leaf unit',
  },

  // ===== Correlation and regression =====
  {
    id: 'spearman-rank-correlation', name: 'Spearman rank correlation calculator', type: 'calc', group: 'Correlation and regression',
    desc: "Spearman's rank correlation coefficient with tied-rank correction, showing ranks, d and d² for every pair.",
    keywords: ['spearman rank correlation', 'rank correlation coefficient', 'spearman rho', 'tied ranks', 'repeated ranks correction', '1 − 6Σd²/n(n²−1)', 'class 11 economics', 'ncert', 'bcom', 'kram sahsambandh'],
    inputs: [dataIn('48, 33, 40, 9, 16, 16, 65, 24, 16, 57', 'x', 'X values'), dataIn('13, 13, 24, 6, 15, 4, 20, 9, 6, 19', 'y', 'Y values')],
    compute({ x, y }) {
      const xs = nums(x, 3, 'X values'), ys = nums(y, 3, 'Y values');
      if (xs.length !== ys.length) fail('X and Y must have the same number of values');
      if (xs.length > 5000) fail('At most 5,000 pairs');
      const rx = rankTies(xs), ry = rankTies(ys), n = xs.length;
      const d = rx.r.map((v, i) => v - ry.r[i]), d2 = sum(d.map((v) => v * v));
      const cf = sum([...rx.ties, ...ry.ties].map((m) => (m * (m * m - 1)) / 12));
      const rho = 1 - (6 * (d2 + cf)) / (n * (n * n - 1));
      const rp = pearson(rx.r, ry.r);
      const t = Math.abs(rp) < 1 ? rp * Math.sqrt((n - 2) / (1 - rp * rp)) : null;
      return {
        rows: [
          { label: "Spearman's ρ (formula with tie correction)", value: rho },
          { label: 'Working', value: `1 − 6(${ns(d2)}${cf ? ` + ${ns(cf)}` : ''}) / (${n}(${n}² − 1))` },
          { label: 'Σd²', value: d2 },
          cf > 0 && { label: 'Tie correction Σm(m² − 1)/12', value: cf },
          cf > 0 && { label: 'ρ as Pearson r of the ranks', value: rp },
          t != null && pRow(tTwoTail(t, n - 2)),
          { label: 'n (pairs)', value: n, fmt: 'int' },
        ],
        table: n <= 500 ? { head: ['x', 'Rank x', 'y', 'Rank y', 'd', 'd²'], rows: xs.map((v, i) => [v, rx.r[i], ys[i], ry.r[i], d[i], d[i] ** 2]) } : undefined,
        note: 'Ranks run from 1 = smallest; ranking from the largest instead gives the same ρ. Tied values share the average rank.',
      };
    },
    formula: 'ρ = 1 − 6(Σd² + Σ m(m² − 1)/12) / (n(n² − 1))\nd = difference between the ranks of each pair; m = number of values sharing a rank\np-value: t = ρ√((n − 2)/(1 − ρ²)), df = n − 2 (approximate)',
  },
  {
    id: 'regression-lines-calculator', name: 'Regression lines (y on x and x on y)', type: 'calc', group: 'Correlation and regression',
    desc: 'Both regression lines, regression coefficients byx and bxy, correlation r and predictions, from raw data or means, SDs and r.',
    keywords: ['regression line y on x', 'regression line x on y', 'regression coefficient', 'byx', 'bxy', 'two regression lines', 'r = √(byx·bxy)', 'class 12', 'bcom statistics', 'ca foundation', 'pratigaman'],
    inputs: [
      srcIn,
      dataIn('1, 2, 3, 4, 5', 'x', 'X values'),
      dataIn('2, 4, 5, 4, 5', 'y', 'Y values'),
      { id: 'mx', label: 'Mean of X', type: 'number', value: 3 },
      { id: 'my', label: 'Mean of Y', type: 'number', value: 4 },
      sdIn('sx', 'SD of X (σx)', 1.414214),
      sdIn('sy', 'SD of Y (σy)', 1.095445),
      { id: 'r', label: 'Correlation r', type: 'number', value: 0.774597, min: -1, max: 1 },
      { id: 'x0', label: 'Estimate y at x (optional)', type: 'number', value: 6, optional: true },
      { id: 'y0', label: 'Estimate x at y (optional)', type: 'number', value: '', optional: true },
    ],
    compute({ src, x, y, mx, my, sx, sy, r, x0, y0 }) {
      let byx, bxy;
      if (src === 'data') {
        const xs = nums(x, 2, 'X values'), ys = nums(y, 2, 'Y values');
        if (xs.length !== ys.length) fail('X and Y must have the same number of values');
        mx = mean(xs); my = mean(ys);
        const sxy = sum(xs.map((v, i) => (v - mx) * (ys[i] - my)));
        const sxx = sum(xs.map((v) => (v - mx) ** 2)), syy = sum(ys.map((v) => (v - my) ** 2));
        if (!(sxx > 0 && syy > 0)) fail('X and Y must each have some variation');
        byx = sxy / sxx; bxy = sxy / syy;
        r = clamp(sxy / Math.sqrt(sxx * syy), -1, 1);
      } else {
        byx = (r * sy) / sx; bxy = (r * sx) / sy;
      }
      const a = my - byx * mx, c = mx - bxy * my;
      return [
        { label: 'Regression line of y on x', value: `y = ${ns(a)} ${signed(byx)}x` },
        { label: 'Regression line of x on y', value: `x = ${ns(c)} ${signed(bxy)}y` },
        { label: 'byx (regression coefficient of y on x)', value: byx },
        { label: 'bxy (regression coefficient of x on y)', value: bxy },
        { label: 'r = ±√(byx · bxy)', value: r },
        { label: 'Lines intersect at (x̄, ȳ)', value: `(${ns(mx)}, ${ns(my)})` },
        x0 != null && { label: `Estimated y at x = ${ns(x0)}`, value: a + byx * x0 },
        y0 != null && { label: `Estimated x at y = ${ns(y0)}`, value: c + bxy * y0 },
      ];
    },
    formula: 'y on x: y − ȳ = byx(x − x̄), byx = r·σy/σx = Σ(x − x̄)(y − ȳ)/Σ(x − x̄)²\nx on y: x − x̄ = bxy(y − ȳ), bxy = r·σx/σy\nr = ±√(byx·bxy) (same sign as the coefficients)',
    note: 'Use the y-on-x line to estimate y from x, and the x-on-y line to estimate x from y.',
  },
  {
    id: 'multiple-linear-regression', name: 'Multiple linear regression calculator', type: 'calc', group: 'Correlation and regression',
    desc: 'Least-squares fit of y on 1–4 predictors via the normal equations: coefficients, standard errors, t, p, R², adjusted R² and F.',
    keywords: ['multiple regression', 'multiple linear regression', 'mlr', 'normal equations', 'ols', 'least squares two variables', 'r squared', 'adjusted r squared', 'regression coefficients', 'econometrics', 'mba', 'bcom'],
    inputs: [
      { id: 'data', label: 'Data rows: y, x₁, x₂, … (one observation per line)', type: 'textarea', value: '10, 1, 2\n14, 2, 3\n17, 3, 3\n20, 4, 5\n26, 5, 6\n27, 6, 6\n33, 7, 8', help: 'First column is y; then 1 to 4 predictor columns' },
      { id: 'at', label: 'Predict y at x₁, x₂, … (optional)', type: 'text', value: '8, 9' },
    ],
    compute({ data, at }) {
      const M = matrix(data, 'Row', 3, 2);
      if (M.length > 1000) fail('At most 1,000 rows');
      const k = M[0].length - 1;
      if (k > 4) fail('Use at most 4 predictor columns');
      if (M.length <= k + 1) fail(`Need more than ${k + 1} rows for ${k} predictor${k > 1 ? 's' : ''}`);
      const fit = multipleRegression(M.map((r) => r[0]), M.map((r) => r.slice(1)));
      if (!fit) fail('The predictors are collinear (or constant), so the coefficients are not unique');
      const names = ['Intercept', ...Array.from({ length: k }, (_, i) => `x${i + 1}`)];
      const eq = `ŷ = ${ns(fit.b[0])}${fit.b.slice(1).map((v, i) => ` ${signed(v)}·x${i + 1}`).join('')}`;
      let pred = null;
      if (at.trim()) {
        const xs = parseList(at, { label: 'Predict at' });
        if (xs.length !== k) fail(`Enter ${k} predictor value${k > 1 ? 's' : ''} to predict`);
        pred = fit.b[0] + sum(xs.map((v, i) => v * fit.b[i + 1]));
      }
      return {
        rows: [
          { label: 'Regression equation', value: eq },
          { label: 'R²', value: fit.r2 },
          { label: 'Adjusted R²', value: fit.adjR2 },
          { label: 'Standard error of regression', value: Math.sqrt(fit.mse) },
          Number.isFinite(fit.F) && { label: `F statistic (${k}, ${fit.dfE})`, value: fit.F },
          Number.isFinite(fit.pF) && pRow(fit.pF),
          { label: 'Observations (n)', value: fit.n, fmt: 'int' },
          pred != null && { label: 'Predicted y', value: pred },
        ],
        table: { head: ['Term', 'Coefficient', 'Std. error', 't', 'p-value'], rows: names.map((nm, i) => [nm, fit.b[i], cell(fit.se[i]), cell(fit.t[i]), cell(fit.p[i])]) },
      };
    },
    formula: 'Solve (XᵀX)b = Xᵀy\nR² = 1 − SSE/SST;  adjusted R² = 1 − (1 − R²)(n − 1)/(n − k − 1)\nSE(bⱼ) = √(MSE·[(XᵀX)⁻¹]ⱼⱼ);  F = (SSR/k)/(SSE/(n − k − 1))',
  },

  // ===== Hypothesis tests =====
  {
    id: 'one-proportion-z-test', name: 'One-proportion z-test', type: 'calc', group: 'Hypothesis tests',
    desc: 'Test whether a sample proportion differs from a hypothesised proportion p₀ using the z statistic and p-value.',
    keywords: ['one proportion z test', 'single proportion test', 'test of proportion', 'z test proportion', 'hypothesis test proportion', 'p hat', 'large sample test', 'gate statistics'],
    inputs: [
      int('x', 'Successes (x)', 520, 1e9),
      int('n', 'Sample size (n)', 1000, 1e9, 1),
      propIn('p0', 'Hypothesised proportion p₀', 0.5),
      tailsIn, alphaIn,
    ],
    compute({ x, n, p0, tails, alpha }) {
      if (x > n) fail('Successes cannot exceed the sample size');
      const ph = x / n, se = Math.sqrt((p0 * (1 - p0)) / n), z = (ph - p0) / se, p = pFromZ(z, tails);
      return {
        rows: [
          ...testRows(z, 'z statistic', p, alpha),
          { label: 'Sample proportion p̂', value: ph },
          { label: 'Standard error √(p₀(1 − p₀)/n)', value: se },
          { label: `Critical z (${tailWord[tails]})`, value: zCrit(alpha, tails) },
        ],
        note: n * p0 < 10 || n * (1 - p0) < 10 ? 'n·p₀ or n·(1 − p₀) is below 10, so the normal approximation may be poor; consider an exact binomial test.' : undefined,
      };
    },
    formula: 'p̂ = x/n;  z = (p̂ − p₀) / √(p₀(1 − p₀)/n)',
  },
  {
    id: 'two-proportion-z-test', name: 'Two-proportion z-test', type: 'calc', group: 'Hypothesis tests',
    desc: 'Compare two independent proportions (A/B test, survey groups) with a pooled z-test, p-value and confidence interval.',
    keywords: ['two proportion z test', 'difference of proportions', 'compare two proportions', 'ab test significance', 'a/b test', 'conversion rate test', 'pooled proportion', 'gate', 'mba'],
    inputs: [
      int('x1', 'Successes in group 1', 45), int('n1', 'Size of group 1', 100, 1e9, 1),
      int('x2', 'Successes in group 2', 30), int('n2', 'Size of group 2', 100, 1e9, 1),
      tailsIn, alphaIn,
    ],
    compute({ x1, n1, x2, n2, tails, alpha }) {
      if (x1 > n1 || x2 > n2) fail('Successes cannot exceed the group size');
      const p1 = x1 / n1, p2 = x2 / n2, pp = (x1 + x2) / (n1 + n2);
      const se = Math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2));
      if (!(se > 0)) fail('Both groups are all successes or all failures, so the test is undefined');
      const z = (p1 - p2) / se, p = pFromZ(z, tails);
      const seU = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2), zc = normInv(1 - alpha / 2);
      return [
        ...testRows(z, 'z statistic', p, alpha),
        { label: 'Proportion 1 / proportion 2', value: `${ns(p1)} / ${ns(p2)}` },
        { label: 'Difference p₁ − p₂', value: p1 - p2 },
        { label: 'Pooled proportion', value: pp },
        { label: `${ns((1 - alpha) * 100)}% CI for p₁ − p₂`, value: `${ns(p1 - p2 - zc * seU)} to ${ns(p1 - p2 + zc * seU)}` },
      ];
    },
    formula: 'p̄ = (x₁ + x₂)/(n₁ + n₂);  z = (p̂₁ − p̂₂) / √(p̄(1 − p̄)(1/n₁ + 1/n₂))\nCI: (p̂₁ − p̂₂) ± z·√(p̂₁q̂₁/n₁ + p̂₂q̂₂/n₂)',
  },
  {
    id: 'z-test-means', name: 'Z-test for means (one and two sample)', type: 'calc', group: 'Hypothesis tests',
    desc: 'One-sample or two-sample z-test for means when population standard deviations are known (or samples are large).',
    keywords: ['z test', 'one sample z test', 'two sample z test', 'z test for mean', 'difference of means', 'known sigma', 'large sample test', 'hypothesis testing', 'gate', 'bcom', 'mba'],
    inputs: [
      { id: 'test', label: 'Test', type: 'select', options: [['one', 'One-sample'], ['two', 'Two-sample']] },
      { id: 'm1', label: 'Sample mean x̄₁', type: 'number', value: 105 },
      sdIn('s1', 'Population SD σ₁', 15),
      int('n1', 'Sample size n₁', 36, 1e9, 1),
      { id: 'm2', label: 'Sample mean x̄₂ (two-sample)', type: 'number', value: 100 },
      sdIn('s2', 'Population SD σ₂ (two-sample)', 15),
      int('n2', 'Sample size n₂ (two-sample)', 36, 1e9, 1),
      { id: 'mu0', label: 'Hypothesised mean μ₀ (or difference)', type: 'number', value: 100 },
      tailsIn, alphaIn,
    ],
    compute({ test, m1, s1, n1, m2, s2, n2, mu0, tails, alpha }) {
      const one = test === 'one';
      const se = one ? s1 / Math.sqrt(n1) : Math.sqrt(s1 ** 2 / n1 + s2 ** 2 / n2);
      const diff = one ? m1 : m1 - m2, z = (diff - mu0) / se, p = pFromZ(z, tails);
      return [
        ...testRows(z, 'z statistic', p, alpha),
        { label: 'Standard error', value: se },
        { label: one ? 'x̄ − μ₀' : 'x̄₁ − x̄₂', value: one ? m1 - mu0 : diff },
        { label: `Critical z (${tailWord[tails]})`, value: zCrit(alpha, tails) },
      ];
    },
    formula: 'One-sample: z = (x̄ − μ₀) / (σ/√n)\nTwo-sample: z = (x̄₁ − x̄₂ − Δ₀) / √(σ₁²/n₁ + σ₂²/n₂)',
    note: 'For a two-sample test, μ₀ is the hypothesised difference (usually 0).',
  },
  {
    id: 'f-test-variances', name: 'F-test for equality of variances', type: 'calc', group: 'Hypothesis tests',
    desc: 'Test whether two populations have equal variances using F = s₁²/s₂², from raw data or sample SDs.',
    keywords: ['f test', 'f-test two variances', 'equality of variances', 'variance ratio test', 'homogeneity of variance', 'snedecor f', 'bcom', 'gate'],
    inputs: [
      srcIn,
      dataIn('21, 24, 19, 28, 30, 17, 25, 22', 'a', 'Sample 1'),
      dataIn('23, 24, 22, 25, 21, 24, 23', 'b', 'Sample 2'),
      sdIn('s1', 'Sample SD s₁', 4.5), int('n1', 'n₁', 11, 1e7, 2),
      sdIn('s2', 'Sample SD s₂', 3), int('n2', 'n₂', 9, 1e7, 2),
      tailsIn, alphaIn,
    ],
    compute({ src, a, b, s1, n1, s2, n2, tails, alpha }) {
      if (src === 'data') {
        const d1 = describe(nums(a, 2, 'Sample 1')), d2 = describe(nums(b, 2, 'Sample 2'));
        [s1, n1, s2, n2] = [d1.sdS, d1.n, d2.sdS, d2.n];
        if (!(s1 > 0 && s2 > 0)) fail('Each sample needs some variation');
      }
      const F = s1 ** 2 / s2 ** 2, d1 = n1 - 1, d2 = n2 - 1, c = fCdf(F, d1, d2), p = pFromCdf(c, tails);
      const crit = tails === 'two' ? `${ns(fInv(alpha / 2, d1, d2))} and ${ns(fInv(1 - alpha / 2, d1, d2))}` : ns(fInv(tails === 'left' ? alpha : 1 - alpha, d1, d2));
      return [
        ...testRows(F, 'F statistic (s₁²/s₂²)', p, alpha),
        { label: 'Degrees of freedom', value: `${d1}, ${d2}` },
        { label: 'Variances s₁², s₂²', value: `${ns(s1 ** 2)}, ${ns(s2 ** 2)}` },
        { label: `Critical F (${tailWord[tails]})`, value: crit },
      ];
    },
    formula: 'F = s₁² / s₂², df = (n₁ − 1, n₂ − 1)\nTwo-tailed p = 2·min(P(F ≤ f), P(F ≥ f))',
    note: 'Textbooks usually put the larger variance in the numerator and use a right-tailed table; the p-value here is valid either way. The F-test assumes normal data.',
  },
  {
    id: 'fisher-exact-test', name: "Fisher's exact test (2×2)", type: 'calc', group: 'Hypothesis tests',
    desc: "Exact p-value for a 2×2 contingency table using the hypergeometric distribution, for small samples where chi-square fails.",
    keywords: ['fisher exact test', "fisher's exact", '2x2 table test', 'small sample contingency', 'hypergeometric test', 'lady tasting tea', 'odds ratio'],
    inputs: [
      int('a', 'a (row 1, column 1)', 3, 1e5), int('b', 'b (row 1, column 2)', 1, 1e5),
      int('c', 'c (row 2, column 1)', 1, 1e5), int('d', 'd (row 2, column 2)', 3, 1e5),
      { id: 'tails', label: 'Alternative', type: 'select', options: [['two', 'Two-sided'], ['less', 'One-sided: odds ratio < 1'], ['greater', 'One-sided: odds ratio > 1']] },
      alphaIn,
    ],
    compute({ a, b, c, d, tails, alpha }) {
      if (a + b + c + d === 0) fail('Enter at least one count');
      const r = fisherExact(a, b, c, d, tails);
      return {
        rows: [
          pRow(r.p), decision(r.p, alpha),
          { label: 'Probability of this exact table', value: r.pa },
          { label: 'Sample odds ratio (ad/bc)', value: b * c ? (a * d) / (b * c) : a * d ? 'Infinite' : 'Undefined' },
          { label: 'One-sided p (less / greater)', value: `${ns(r.left)} / ${ns(r.right)}` },
        ],
        table: { head: ['', 'Column 1', 'Column 2', 'Total'], rows: [['Row 1', a, b, a + b], ['Row 2', c, d, c + d], ['Total', a + c, b + d, a + b + c + d]] },
      };
    },
    formula: 'P(table) = C(a+b, a)·C(c+d, c) / C(n, a+c) with all margins fixed\nTwo-sided p = sum of P over tables no more likely than the observed one',
  },
  {
    id: 'mann-whitney-u-test', name: 'Mann–Whitney U test', type: 'calc', group: 'Hypothesis tests',
    desc: 'Non-parametric Wilcoxon rank-sum test comparing two independent samples, with exact or normal-approximation p-value.',
    keywords: ['mann whitney u test', 'mann-whitney', 'wilcoxon rank sum test', 'u test', 'non parametric test', 'two independent samples', 'rank sum', 'nonparametric'],
    inputs: [dataIn('19, 22, 16, 29, 24', 'a', 'Sample 1'), dataIn('20, 11, 17, 12', 'b', 'Sample 2'), tailsIn, alphaIn],
    compute({ a, b, tails, alpha }) {
      const x = nums(a, 1, 'Sample 1'), y = nums(b, 1, 'Sample 2');
      if (x.length + y.length < 3) fail('Enter at least 3 values in total');
      if (x.length + y.length > 10000) fail('At most 10,000 values in total');
      const r = mannWhitney(x, y, rankTails[tails]);
      const all = [...x.map((v) => [v, 1]), ...y.map((v) => [v, 2])], rk = rankTies(all.map(([v]) => v)).r;
      return {
        rows: [
          { label: 'U (smaller of U₁, U₂)', value: r.U },
          pRow(r.p), decision(r.p, alpha),
          { label: 'U₁ / U₂', value: `${ns(r.U1)} / ${ns(r.U2)}` },
          { label: 'Rank sums R₁ / R₂', value: `${ns(r.R1)} / ${ns(r.R2)}` },
          { label: 'z (normal approximation)', value: r.z },
          { label: 'Method', value: r.exact ? 'Exact distribution' : 'Normal approximation with tie and continuity correction' },
        ],
        table: all.length <= 500 ? { head: ['Value', 'Sample', 'Rank'], rows: all.map(([v, g], i) => [v, g, rk[i]]).sort((p, q) => p[2] - q[2]) } : undefined,
      };
    },
    formula: 'U₁ = R₁ − n₁(n₁ + 1)/2;  U₂ = n₁n₂ − U₁\nz = (U₁ − n₁n₂/2) / √(n₁n₂/12·((N + 1) − Σ(t³ − t)/(N(N − 1))))\nExact p when there are no ties and both samples have ≤ 30 values',
    note: 'One-sided "left" tests whether sample 1 tends to have smaller values.',
  },
  {
    id: 'wilcoxon-signed-rank-test', name: 'Wilcoxon signed-rank test', type: 'calc', group: 'Hypothesis tests',
    desc: 'Non-parametric test for paired samples or a one-sample median, with W⁺, W⁻, T and exact or approximate p-value.',
    keywords: ['wilcoxon signed rank test', 'signed rank', 'paired non parametric test', 'wilcoxon t', 'median test', 'nonparametric paired', 'before after test'],
    inputs: [
      { id: 'test', label: 'Test', type: 'select', options: [['paired', 'Paired samples (1 − 2)'], ['one', 'One sample vs median m₀']] },
      dataIn('125, 115, 130, 140, 140, 115, 140, 125, 140, 135', 'a', 'Sample 1'),
      dataIn('110, 122, 125, 120, 140, 124, 123, 137, 135, 145', 'b', 'Sample 2 (paired)'),
      { id: 'm0', label: 'Hypothesised median m₀ (one sample)', type: 'number', value: 0 },
      tailsIn, alphaIn,
    ],
    compute({ test, a, b, m0, tails, alpha }) {
      const x = nums(a, 1, 'Sample 1');
      if (x.length > 10000) fail('At most 10,000 values');
      let d;
      if (test === 'paired') {
        const y = nums(b, 1, 'Sample 2');
        if (y.length !== x.length) fail('Paired samples must have the same number of values');
        d = x.map((v, i) => v - y[i]);
      } else d = x.map((v) => v - m0);
      const r = wilcoxonSigned(d, rankTails[tails]);
      if (!r.n) fail('All differences are zero, so the test cannot be done');
      return {
        rows: [
          { label: 'T = min(W⁺, W⁻)', value: r.T },
          pRow(r.p), decision(r.p, alpha),
          { label: 'W⁺ / W⁻', value: `${ns(r.Wp)} / ${ns(r.Wm)}` },
          { label: 'Non-zero differences (n)', value: r.n, fmt: 'int' },
          r.dropped > 0 && { label: 'Zero differences dropped', value: r.dropped, fmt: 'int' },
          { label: 'z (normal approximation)', value: r.z },
          { label: 'Method', value: r.exact ? 'Exact distribution' : 'Normal approximation with tie and continuity correction' },
        ],
        table: r.n <= 500 ? { head: ['Difference', '|d|', 'Rank', 'Signed rank'], rows: r.values.map((v, i) => [v, Math.abs(v), r.ranks[i], v > 0 ? r.ranks[i] : -r.ranks[i]]) } : undefined,
      };
    },
    formula: 'Rank |d| (zeros dropped, ties averaged); W⁺ = sum of ranks of positive d, W⁻ = n(n + 1)/2 − W⁺\nz = (W⁺ − n(n + 1)/4) / √(n(n + 1)(2n + 1)/24 − Σ(t³ − t)/48)\nExact p when there are no ties and n ≤ 50',
  },
  {
    id: 'kruskal-wallis-test', name: 'Kruskal–Wallis H test', type: 'calc', group: 'Hypothesis tests',
    desc: 'Non-parametric one-way ANOVA on ranks comparing three or more independent groups, with tie-corrected H and p-value.',
    keywords: ['kruskal wallis', 'h test', 'kruskal-wallis h', 'non parametric anova', 'rank anova', 'compare medians', 'nonparametric'],
    inputs: [
      { id: 'groups', label: 'Groups (one per line)', type: 'textarea', value: '27, 2, 4, 18, 7, 9\n20, 8, 14, 36, 21, 22\n34, 31, 3, 23, 30, 6', help: 'Enter each group’s values on its own line' },
      alphaIn,
    ],
    compute({ groups, alpha }) {
      const gs = lines(groups, 'Group');
      if (gs.length < 2) fail('Enter at least 2 groups, one per line');
      if (gs.flat().length > 10000) fail('At most 10,000 values');
      if (gs.flat().length <= gs.length) fail('Need more values than groups');
      const r = kruskalWallis(gs);
      return {
        rows: [
          { label: 'H statistic (tie-corrected)', value: r.H }, pRow(r.p), decision(r.p, alpha),
          { label: 'Degrees of freedom', value: r.df, fmt: 'int' },
          r.C < 1 && { label: 'H before tie correction', value: r.H0 },
        ],
        table: { head: ['Group', 'n', 'Rank sum', 'Mean rank'], rows: gs.map((g, i) => [i + 1, g.length, r.R[i], r.R[i] / g.length]) },
        note: gs.some((g) => g.length < 5) ? 'Some groups have fewer than 5 values; the chi-square approximation is rough for small groups.' : undefined,
      };
    },
    formula: 'H = 12/(N(N + 1))·Σ Rᵢ²/nᵢ − 3(N + 1)\nTie correction: H / (1 − Σ(t³ − t)/(N³ − N));  p from χ² with k − 1 df',
  },
  {
    id: 'two-way-anova-calculator', name: 'Two-way ANOVA (without replication)', type: 'calc', group: 'Hypothesis tests',
    desc: 'Two-factor analysis of variance with one observation per cell: F tests for rows and columns with the full ANOVA table.',
    keywords: ['two way anova', 'two-way anova without replication', 'randomized block design', 'rbd', 'two factor anova', 'anova table', 'f test rows columns', 'bcom', 'mba', 'agriculture statistics'],
    inputs: [
      { id: 'table', label: 'Data table (one row per line)', type: 'textarea', value: '53, 61, 51\n47, 55, 51\n46, 52, 49\n50, 58, 54', help: 'Rows = levels of factor A (e.g. blocks), columns = levels of factor B (e.g. treatments)' },
      alphaIn,
    ],
    compute({ table, alpha }) {
      const M = matrix(table, 'Row');
      if (M[0].length > 200) fail('At most 200 columns');
      const r = twoWayAnova(M);
      if (!(r.mse > 1e-12 * (r.sst || 1))) fail('There is no residual variation, so F is undefined');
      return {
        rows: [
          { label: 'F (rows)', value: r.Fr }, { label: 'p-value (rows)', value: r.pr }, { ...decision(r.pr, alpha), label: 'Decision (rows)' },
          { label: 'F (columns)', value: r.Fc }, { label: 'p-value (columns)', value: r.pc }, { ...decision(r.pc, alpha), label: 'Decision (columns)' },
          { label: 'Grand mean', value: r.g },
        ],
        table: {
          head: ['Source', 'SS', 'df', 'MS', 'F', 'p-value'],
          rows: [
            ['Rows', r.ssr, r.dfr, r.msr, r.Fr, r.pr],
            ['Columns', r.ssc, r.dfc, r.msc, r.Fc, r.pc],
            ['Error', r.sse, r.dfe, r.mse, '—', '—'],
            ['Total', r.sst, r.r * r.c - 1, '—', '—', '—'],
          ],
        },
      };
    },
    formula: 'SSR = c·Σ(row mean − x̄)²;  SSC = r·Σ(column mean − x̄)²;  SSE = SST − SSR − SSC\nF(rows) = MSR/MSE with (r − 1, (r − 1)(c − 1)) df;  F(columns) = MSC/MSE with (c − 1, (r − 1)(c − 1)) df',
  },
  {
    id: 'mcnemar-test', name: "McNemar's test", type: 'calc', group: 'Hypothesis tests',
    desc: "McNemar's chi-square and exact binomial test for paired yes/no outcomes (before/after) from a 2×2 table.",
    keywords: ['mcnemar test', "mcnemar's test", 'paired proportions', 'before after yes no', 'matched pairs', 'discordant pairs', 'paired nominal'],
    inputs: [
      int('a', 'a: yes → yes', 101, 1e7), int('b', 'b: yes → no', 121, 1e7),
      int('c', 'c: no → yes', 59, 1e7), int('d', 'd: no → no', 33, 1e7),
      { id: 'cc', label: 'Continuity (Yates/Edwards) correction', type: 'checkbox', value: false },
      alphaIn,
    ],
    compute({ a, b, c, d, cc, alpha }) {
      const n = b + c;
      if (!n) fail('There are no discordant pairs (b + c = 0), so the test is undefined');
      const chi = (Math.max(0, Math.abs(b - c) - (cc ? 1 : 0)) ** 2) / n, p = chi2Sf(chi, 1);
      const exact = Math.min(1, 2 * binomCdf(Math.min(b, c), n, 0.5));
      return [
        ...testRows(chi, 'χ² statistic (1 df)', p, alpha),
        { label: 'Exact binomial p-value', value: exact, fmt: exact > 0 && exact < 1e-4 ? 'sci' : 'num' },
        { label: 'Discordant pairs b + c', value: n, fmt: 'int' },
        { label: 'Proportion "yes" before / after', value: `${ns((a + b) / (a + b + c + d))} / ${ns((a + c) / (a + b + c + d))}` },
      ];
    },
    formula: 'χ² = (b − c)² / (b + c), or (|b − c| − 1)² / (b + c) with correction, 1 df\nExact: p = 2·P(X ≤ min(b, c)), X ~ Binomial(b + c, ½)',
    note: 'Use the exact p-value when b + c is small (under about 25).',
  },

  // ===== Distributions and tables =====
  {
    id: 'critical-value-calculator', name: 'Critical value calculator (z, t, χ², F)', type: 'calc', group: 'Distributions',
    desc: 'Critical values of the z, t, chi-square and F distributions for any significance level and one- or two-tailed tests.',
    keywords: ['critical value', 'z critical', 't critical value', 'chi square critical value', 'f critical value', 'table value', 'z alpha', 'tabulated value', 'invt', 'invnorm', 'gate', 'bcom'],
    inputs: [distIn(), alphaIn, tailsIn, df1In, df2In],
    compute({ dist, alpha, tails, df1, df2 }) {
      const D = DISTS[dist], q = (p) => D.inv(p, df1, df2);
      const sym = dist === 'z' || dist === 't';
      let main, extra;
      if (tails === 'two') {
        const lo = q(alpha / 2), hi = q(1 - alpha / 2);
        main = sym ? { label: `Critical value ±${dist}`, value: hi } : { label: 'Upper critical value', value: hi };
        extra = sym ? { label: 'Rejection region', value: `${dist} < ${ns(lo)} or ${dist} > ${ns(hi)}` } : { label: 'Lower critical value', value: lo };
      } else {
        const v = q(tails === 'left' ? alpha : 1 - alpha);
        main = { label: `Critical value (${tailWord[tails]})`, value: v };
        extra = { label: 'Rejection region', value: `${dist === 'chi2' ? 'χ²' : dist} ${tails === 'left' ? '<' : '>'} ${ns(v)}` };
      }
      return [
        main, extra,
        { label: 'Distribution', value: `${D.name}${dist === 't' || dist === 'chi2' ? `, df = ${ns(df1)}` : dist === 'f' ? `, df = (${ns(df1)}, ${ns(df2)})` : ''}` },
        { label: 'Confidence level', value: (1 - alpha) * 100, fmt: 'pct' },
      ];
    },
    formula: 'Right tail: value with P(X > c) = α;  left tail: P(X < c) = α\nTwo-tailed: α/2 in each tail\nComputed by inverting the CDF numerically',
  },
  {
    id: 't-chi-square-f-distribution', name: 't, chi-square and F distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Cumulative probability, tail area, density, mean and variance of the Student t, chi-square or F distribution at any value.',
    keywords: ['t distribution', 'chi square distribution', 'f distribution', 'tcdf', 'chi2cdf', 'fcdf', 'pdf', 'cdf', 'tail probability', 'student t probability', 'degrees of freedom'],
    inputs: [
      distIn(false),
      { id: 'x', label: 'Value x', type: 'number', value: 2.228 },
      df1In, df2In,
      { id: 'x2', label: 'Upper value x₂ (optional, for P(x < X < x₂))', type: 'number', value: '', optional: true },
    ],
    compute({ dist, x, df1, df2, x2 }) {
      const D = DISTS[dist], c = D.cdf(x, df1, df2), dens = D.pdf(x, df1, df2);
      const a = df1, b = df2;
      const moments = {
        t: [a > 1 ? 0 : null, a > 2 ? a / (a - 2) : a > 1 ? Infinity : null],
        chi2: [a, 2 * a],
        f: [b > 2 ? b / (b - 2) : null, b > 4 ? (2 * b * b * (a + b - 2)) / (a * (b - 2) ** 2 * (b - 4)) : b > 2 ? Infinity : null],
      }[dist];
      const show = (v) => (v == null ? 'Undefined' : v === Infinity ? 'Infinite' : v);
      return [
        { label: `P(X ≤ ${ns(x)})`, value: c },
        { label: `P(X > ${ns(x)})`, value: 1 - c },
        dist === 't' && { label: `P(|T| > ${ns(Math.abs(x))})`, value: tTwoTail(x, a) },
        x2 != null && { label: `P(${ns(Math.min(x, x2))} < X < ${ns(Math.max(x, x2))})`, value: Math.abs(D.cdf(x2, a, b) - c) },
        Number.isFinite(dens) && { label: 'Density f(x)', value: dens },
        { label: 'Mean', value: show(moments[0]) },
        { label: 'Variance', value: show(moments[1]) },
      ];
    },
    formula: 't: F(x) from the regularized incomplete beta function\nχ²: F(x) = P(k/2, x/2) (regularized gamma)\nF: F(x) = I(d₁x/(d₁x + d₂); d₁/2, d₂/2)',
  },
  {
    id: 'negative-binomial-distribution-calculator', name: 'Negative binomial distribution calculator', type: 'calc', group: 'Distributions',
    desc: 'Probability that the r-th success occurs on trial k (or after k failures), with cumulative probabilities, mean and variance.',
    keywords: ['negative binomial', 'pascal distribution', 'rth success', 'number of trials until r successes', 'nbinom', 'waiting time distribution'],
    inputs: [
      int('r', 'Required successes (r)', 3, 1e6, 1),
      { id: 'p', label: 'Probability of success (p)', type: 'number', value: 0.5, gt: 0, max: 1 },
      int('k', 'k', 5, 1e7),
      { id: 'def', label: 'X counts', type: 'select', options: [['trials', 'Trials until the r-th success (k ≥ r)'], ['failures', 'Failures before the r-th success (k ≥ 0)']] },
    ],
    compute({ r, p, k, def }) {
      const trials = def === 'trials', f = trials ? k - r : k;
      if (f < 0) fail(`With ${r} required successes, the number of trials must be at least ${r}`);
      const off = trials ? r : 0, kmax = Math.min(f + 20, 200);
      return {
        rows: [
          { label: `P(X = ${k})`, value: negBinPmf(f, r, p) },
          { label: `P(X ≤ ${k})`, value: negBinCdf(f, r, p) },
          { label: `P(X < ${k})`, value: negBinCdf(f - 1, r, p) },
          { label: `P(X ≥ ${k})`, value: 1 - negBinCdf(f - 1, r, p) },
          { label: 'Mean', value: trials ? r / p : (r * (1 - p)) / p },
          { label: 'Variance', value: (r * (1 - p)) / p ** 2 },
        ],
        table: r <= 1000 ? { head: ['k', 'P(X = k)', 'P(X ≤ k)'], rows: Array.from({ length: kmax + 1 }, (_, i) => [i + off, negBinPmf(i, r, p), negBinCdf(i, r, p)]) } : undefined,
      };
    },
    formula: 'Failures: P(X = k) = C(k + r − 1, k)·pʳ·(1 − p)ᵏ, mean r(1 − p)/p\nTrials: P(X = k) = C(k − 1, r − 1)·pʳ·(1 − p)ᵏ⁻ʳ, mean r/p\nVariance = r(1 − p)/p²',
  },
  {
    id: 'normal-approximation-binomial', name: 'Normal approximation to binomial', type: 'calc', group: 'Distributions',
    desc: 'Approximate binomial probabilities with the normal curve using a continuity correction, compared with the exact answer.',
    keywords: ['normal approximation to binomial', 'continuity correction', 'binomial normal approximation', 'np ≥ 5', 'de moivre laplace', 'approximate binomial probability'],
    inputs: [
      int('n', 'Number of trials (n)', 100, 1e7, 1),
      propIn('p', 'Probability of success (p)', 0.5),
      { id: 'mode', label: 'Find', type: 'select', options: [['le', 'P(X ≤ k)'], ['lt', 'P(X < k)'], ['ge', 'P(X ≥ k)'], ['gt', 'P(X > k)'], ['eq', 'P(X = k)'], ['between', 'P(k ≤ X ≤ k₂)']] },
      int('k', 'k', 45, 1e7),
      { id: 'k2', label: 'k₂ (for between)', type: 'int', value: 55, min: 0, max: 1e7 },
    ],
    compute({ n, p, mode, k, k2 }) {
      if (k > n || (mode === 'between' && k2 > n)) fail('k cannot exceed n');
      if (mode === 'between' && k2 < k) fail('k₂ must be at least k');
      const mu = n * p, sd = Math.sqrt(n * p * (1 - p)), Z = (x) => (x - mu) / sd;
      const [lo, hi] = { le: [-Infinity, k + 0.5], lt: [-Infinity, k - 0.5], ge: [k - 0.5, Infinity], gt: [k + 0.5, Infinity], eq: [k - 0.5, k + 0.5], between: [k - 0.5, k2 + 0.5] }[mode];
      const Phi = (v) => (v === Infinity ? 1 : v === -Infinity ? 0 : normCdf(Z(v)));
      const approx = Phi(hi) - Phi(lo);
      const [a, b] = [Math.max(0, Math.ceil(lo)), Math.min(n, Math.floor(hi))];
      const exact = b < a ? 0 : binomCdf(b, n, p) - binomCdf(a - 1, n, p);
      const label = { le: `P(X ≤ ${k})`, lt: `P(X < ${k})`, ge: `P(X ≥ ${k})`, gt: `P(X > ${k})`, eq: `P(X = ${k})`, between: `P(${k} ≤ X ≤ ${k2})` }[mode];
      const zs = [lo, hi].filter(Number.isFinite).map((v) => `z(${ns(v)}) = ${ns(Z(v))}`).join(', ');
      return {
        rows: [
          { label: `${label} ≈ (normal, continuity corrected)`, value: approx },
          { label: 'Exact binomial probability', value: Math.max(0, exact) },
          { label: 'Approximation error', value: approx - Math.max(0, exact) },
          { label: 'Mean np / SD √(npq)', value: `${ns(mu)} / ${ns(sd)}` },
          { label: 'Corrected z-values', value: zs },
        ],
        note: mu < 5 || n * (1 - p) < 5 ? 'np or n(1 − p) is below 5, so the normal approximation is not reliable here.' : undefined,
      };
    },
    formula: 'μ = np, σ = √(np(1 − p))\nContinuity correction: P(X ≤ k) ≈ Φ((k + 0.5 − μ)/σ), P(X ≥ k) ≈ 1 − Φ((k − 0.5 − μ)/σ), P(X = k) ≈ Φ((k + 0.5 − μ)/σ) − Φ((k − 0.5 − μ)/σ)\nRule of thumb: np ≥ 5 and n(1 − p) ≥ 5',
  },
  {
    id: 'sampling-distribution-mean', name: 'Sampling distribution of the mean (CLT)', type: 'calc', group: 'Distributions',
    desc: 'Probability that a sample mean falls below, above or between values using the central limit theorem and standard error.',
    keywords: ['central limit theorem', 'clt', 'sampling distribution', 'sampling distribution of sample mean', 'standard error of mean', 'probability sample mean', 'x bar probability', 'finite population correction'],
    inputs: [
      { id: 'mu', label: 'Population mean (μ)', type: 'number', value: 100 },
      sdIn('sigma', 'Population SD (σ)', 15),
      int('n', 'Sample size (n)', 25, 1e9, 1),
      { id: 'mode', label: 'Find', type: 'select', options: [['below', 'P(x̄ < a)'], ['above', 'P(x̄ > a)'], ['between', 'P(a < x̄ < b)']] },
      { id: 'a', label: 'a', type: 'number', value: 103 },
      { id: 'b', label: 'b (for between)', type: 'number', value: 106 },
      { id: 'N', label: 'Population size N (optional)', type: 'int', value: '', optional: true, min: 2, help: 'Applies the finite population correction' },
    ],
    compute({ mu, sigma, n, mode, a, b, N }) {
      if (N != null && n > N) fail('Sample size cannot exceed population size');
      const fpc = N != null ? Math.sqrt((N - n) / (N - 1)) : 1, se = (sigma / Math.sqrt(n)) * fpc;
      if (!(se > 0)) fail('The standard error is 0 (the sample is the whole population)');
      const z = (v) => (v - mu) / se;
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const prob = mode === 'below' ? normCdf(z(a)) : mode === 'above' ? normCdf(-z(a)) : normCdf(z(hi)) - normCdf(z(lo));
      return [
        { label: mode === 'below' ? `P(x̄ < ${ns(a)})` : mode === 'above' ? `P(x̄ > ${ns(a)})` : `P(${ns(lo)} < x̄ < ${ns(hi)})`, value: prob },
        { label: 'Standard error σ/√n', value: se },
        { label: mode === 'between' ? 'z-values' : 'z-value', value: mode === 'between' ? `${ns(z(lo))}, ${ns(z(hi))}` : z(a) },
        { label: 'Mean of x̄', value: mu },
        N != null && { label: 'Finite population correction', value: fpc },
      ];
    },
    formula: 'x̄ ~ Normal(μ, σ/√n) for large n (central limit theorem)\nz = (x̄ − μ)/(σ/√n);  with finite N: SE × √((N − n)/(N − 1))',
    note: 'Exact for normal populations; for other shapes it is an approximation that improves as n grows (n ≥ 30 is a common rule).',
  },
  {
    id: 'z-table', name: 'Z-table (standard normal table)', type: 'table', group: 'Distributions',
    desc: 'Cumulative standard normal probabilities Φ(z) for z from −3.4 to 3.4: row gives z to one decimal, column the second decimal.',
    keywords: ['z table', 'standard normal table', 'normal distribution table', 'z score table', 'phi table', 'area under normal curve table', 'cumulative normal table'],
    head: ['z', ...Array.from({ length: 10 }, (_, j) => `0.0${j}`)],
    rows: () => Array.from({ length: 69 }, (_, i) => {
      const z = round(-3.4 + i * 0.1, 1), sign = i < 34 ? -1 : 1;
      return [i < 34 ? `−${Math.abs(z).toFixed(1)}` : z.toFixed(1), ...Array.from({ length: 10 }, (_, j) => fmtTable(normCdf(sign * (Math.abs(z) + j / 100)), 4))];
    }),
  },
  {
    id: 't-table', name: 't-table (Student t critical values)', type: 'table', group: 'Distributions',
    desc: 'Critical values of Student’s t distribution for one-tailed and two-tailed significance levels and degrees of freedom 1 to ∞.',
    keywords: ['t table', 't distribution table', 'student t table', 't critical values table', 'degrees of freedom table', 't value table'],
    head: ['df', 'α₁ = 0.10 (α₂ = 0.20)', 'α₁ = 0.05 (α₂ = 0.10)', 'α₁ = 0.025 (α₂ = 0.05)', 'α₁ = 0.01 (α₂ = 0.02)', 'α₁ = 0.005 (α₂ = 0.01)', 'α₁ = 0.001 (α₂ = 0.002)', 'α₁ = 0.0005 (α₂ = 0.001)'],
    rows: () => [...Array.from({ length: 30 }, (_, i) => i + 1), 40, 50, 60, 80, 100, 120, Infinity].map((df) => [
      df === Infinity ? '∞' : String(df),
      ...[0.1, 0.05, 0.025, 0.01, 0.005, 0.001, 0.0005].map((a) => fmtTable(df === Infinity ? normInv(1 - a) : tInv(1 - a, df), 3)),
    ]),
  },
  {
    id: 'chi-square-table', name: 'Chi-square (χ²) table', type: 'table', group: 'Distributions',
    desc: 'Critical values of the chi-square distribution for right-tail areas from 0.995 to 0.001 and 1 to 100 degrees of freedom.',
    keywords: ['chi square table', 'χ2 table', 'chi-square distribution table', 'chi square critical values', 'chi table'],
    head: ['df', ...[0.995, 0.99, 0.975, 0.95, 0.9, 0.1, 0.05, 0.025, 0.01, 0.005, 0.001].map((a) => `α = ${a}`)],
    rows: () => [...Array.from({ length: 30 }, (_, i) => i + 1), 40, 50, 60, 70, 80, 90, 100].map((df) => [
      String(df), ...[0.995, 0.99, 0.975, 0.95, 0.9, 0.1, 0.05, 0.025, 0.01, 0.005, 0.001].map((a) => fmtTable(chi2Inv(1 - a, df), 3)),
    ]),
  },

  // ===== Effect size and planning =====
  {
    id: 'cohens-d-calculator', name: "Cohen's d and Hedges' g calculator", type: 'calc', group: 'Effect size and power',
    desc: "Standardised mean difference between two groups: Cohen's d, Hedges' g, Glass's Δ, confidence interval and interpretation.",
    keywords: ["cohen's d", 'cohens d', "hedges' g", 'hedges g', "glass's delta", 'effect size', 'standardized mean difference', 'smd', 'meta analysis', 'psychology statistics'],
    inputs: [
      srcIn,
      dataIn('8, 9, 10, 11, 12', 'a', 'Group 1'),
      dataIn('6, 7, 8, 9, 10', 'b', 'Group 2'),
      { id: 'm1', label: 'Mean 1', type: 'number', value: 10 }, sdIn('s1', 'SD 1', 2), int('n1', 'n₁', 20, 1e9, 1),
      { id: 'm2', label: 'Mean 2', type: 'number', value: 8 }, sdIn('s2', 'SD 2', 2), int('n2', 'n₂', 20, 1e9, 1),
    ],
    compute({ src, a, b, m1, s1, n1, m2, s2, n2 }) {
      if (src === 'data') {
        const d1 = describe(nums(a, 2, 'Group 1')), d2 = describe(nums(b, 2, 'Group 2'));
        [m1, s1, n1, m2, s2, n2] = [d1.mean, d1.sdS, d1.n, d2.mean, d2.sdS, d2.n];
      }
      const df = n1 + n2 - 2;
      if (df < 2) fail('Need at least 4 observations in total');
      const sp = Math.sqrt(((n1 - 1) * s1 ** 2 + (n2 - 1) * s2 ** 2) / df);
      if (!(sp > 0)) fail('The pooled standard deviation is 0, so the effect size is undefined');
      const d = (m1 - m2) / sp;
      const J = Math.exp(lgamma(df / 2) - 0.5 * Math.log(df / 2) - lgamma((df - 1) / 2));
      const se = Math.sqrt((n1 + n2) / (n1 * n2) + (d * d) / (2 * (n1 + n2))), z = normInv(0.975);
      const ad = Math.abs(d), size = ad < 0.2 ? 'Negligible' : ad < 0.5 ? 'Small' : ad < 0.8 ? 'Medium' : 'Large';
      return [
        { label: "Cohen's d", value: d },
        { label: 'Magnitude (Cohen 1988)', value: size },
        { label: "Hedges' g (bias-corrected)", value: d * J },
        s2 > 0 && { label: "Glass's Δ (SD of group 2)", value: (m1 - m2) / s2 },
        { label: 'Pooled SD', value: sp },
        { label: "95% CI for d", value: `${ns(d - z * se)} to ${ns(d + z * se)}` },
        { label: 'Equivalent r', value: d / Math.sqrt(d * d + ((n1 + n2) ** 2) / (n1 * n2)) },
      ];
    },
    formula: "sₚ = √(((n₁ − 1)s₁² + (n₂ − 1)s₂²)/(n₁ + n₂ − 2));  d = (x̄₁ − x̄₂)/sₚ\nHedges' g = J·d, J = Γ(df/2) / (√(df/2)·Γ((df − 1)/2)) ≈ 1 − 3/(4df − 1)\nSE(d) ≈ √((n₁ + n₂)/(n₁n₂) + d²/(2(n₁ + n₂)))",
    note: 'Benchmarks: 0.2 small, 0.5 medium, 0.8 large (rules of thumb, not strict cut-offs).',
  },
  {
    id: 'statistical-power-calculator', name: 'Statistical power and sample size calculator', type: 'calc', group: 'Effect size and power',
    desc: 'Power of a two-sample comparison of means or proportions, or the sample size per group needed for a target power.',
    keywords: ['statistical power', 'power analysis', 'sample size for power', 'sample size two groups', 'type ii error', 'beta', '80% power', 'clinical trial sample size', 'ab test sample size'],
    inputs: [
      { id: 'test', label: 'Comparing', type: 'select', options: [['means', 'Two means'], ['props', 'Two proportions']] },
      { id: 'solve', label: 'Find', type: 'select', options: [['n', 'Sample size per group'], ['power', 'Power for a given n']] },
      { id: 'tails', label: 'Test', type: 'select', options: [['two', 'Two-sided'], ['one', 'One-sided']] },
      alphaIn,
      { id: 'power', label: 'Target power', type: 'number', unit: '%', value: 80, gt: 0, lt: 100 },
      int('n', 'Sample size per group', 64, 1e9, 2),
      { id: 'delta', label: 'Difference in means (Δ)', type: 'number', value: 5, gt: 0 },
      sdIn('sd', 'Standard deviation (σ)', 10),
      propIn('p1', 'Proportion 1', 0.6),
      propIn('p2', 'Proportion 2', 0.4),
    ],
    compute({ test, solve, tails, alpha, power, n, delta, sd, p1, p2 }) {
      const za = normInv(1 - (tails === 'two' ? alpha / 2 : alpha));
      let req, pw, eff;
      if (test === 'means') {
        eff = delta / sd;
        req = 2 * ((za + normInv(power / 100)) / eff) ** 2;
        const lam = eff * Math.sqrt(n / 2);
        pw = normCdf(lam - za) + (tails === 'two' ? normCdf(-lam - za) : 0);
      } else {
        if (p1 === p2) fail('The two proportions must differ');
        const pb = (p1 + p2) / 2, a = za * Math.sqrt(2 * pb * (1 - pb)), s = Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), dp = Math.abs(p1 - p2);
        eff = 2 * Math.asin(Math.sqrt(p1)) - 2 * Math.asin(Math.sqrt(p2));
        req = ((a + normInv(power / 100) * s) / dp) ** 2;
        pw = normCdf((dp * Math.sqrt(n) - a) / s);
      }
      const effRow = { label: test === 'means' ? "Effect size (Cohen's d = Δ/σ)" : "Effect size (Cohen's h)", value: eff };
      if (solve === 'n') {
        const per = Math.ceil(req - 1e-9);
        return [
          { label: 'Required sample size per group', value: per, fmt: 'int' },
          { label: 'Total sample size', value: 2 * per, fmt: 'int' },
          { label: 'Exact value (before rounding up)', value: req },
          effRow,
        ];
      }
      return [
        { label: 'Power', value: Math.min(1, pw) * 100, fmt: 'pct' },
        { label: 'Type II error β', value: Math.max(0, 1 - pw) * 100, fmt: 'pct' },
        effRow,
      ];
    },
    formula: 'Means: n per group = 2((z₁₋α/₂ + z₁₋β)·σ/Δ)²;  power = Φ(Δ/(σ√(2/n)) − z₁₋α/₂)\nProportions: n = (z₁₋α/₂√(2p̄q̄) + z₁₋β√(p₁q₁ + p₂q₂))² / (p₁ − p₂)²',
    note: 'Normal-approximation formulas for equal group sizes; t-based software gives slightly larger n for small samples.',
  },
  {
    id: 'relative-risk-odds-ratio', name: 'Relative risk and odds ratio calculator', type: 'calc', group: 'Effect size and power',
    desc: 'Relative risk, odds ratio, risk difference and number needed to treat from a 2×2 table, with confidence intervals.',
    keywords: ['relative risk', 'risk ratio', 'odds ratio', 'rr', 'or', '2x2 table', 'confidence interval odds ratio', 'number needed to treat', 'nnt', 'absolute risk reduction', 'epidemiology', 'cohort study', 'case control', 'neet', 'mbbs community medicine'],
    inputs: [
      { id: 'a', label: 'a: exposed with outcome', type: 'number', value: 20, min: 0 },
      { id: 'b', label: 'b: exposed without outcome', type: 'number', value: 80, min: 0 },
      { id: 'c', label: 'c: unexposed with outcome', type: 'number', value: 10, min: 0 },
      { id: 'd', label: 'd: unexposed without outcome', type: 'number', value: 90, min: 0 },
      levelIn,
    ],
    compute({ a, b, c, d, level }) {
      twoByTwo(a, b, c, d);
      const zero = [a, b, c, d].some((v) => v === 0);
      if (zero) [a, b, c, d] = [a, b, c, d].map((v) => v + 0.5);
      const z = critical(level), r1 = a / (a + b), r0 = c / (c + d);
      const ci = (est, se) => `${ns(est * Math.exp(-z * se))} to ${ns(est * Math.exp(z * se))}`;
      const rr = r1 / r0, seRR = Math.sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d));
      const or = (a * d) / (b * c), seOR = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
      const rd = r1 - r0, seRD = Math.sqrt((r1 * (1 - r1)) / (a + b) + (r0 * (1 - r0)) / (c + d));
      return {
        rows: [
          { label: 'Relative risk (RR)', value: rr },
          { label: `${ns(level)}% CI for RR`, value: ci(rr, seRR) },
          { label: 'Odds ratio (OR)', value: or },
          { label: `${ns(level)}% CI for OR`, value: ci(or, seOR) },
          { label: 'Risk in exposed / unexposed', value: `${ns(r1 * 100)}% / ${ns(r0 * 100)}%` },
          { label: 'Risk difference (attributable risk)', value: rd * 100, fmt: 'pct' },
          { label: `${ns(level)}% CI for risk difference`, value: `${ns((rd - z * seRD) * 100)}% to ${ns((rd + z * seRD) * 100)}%` },
          rd !== 0 && { label: rd > 0 ? 'Number needed to harm (NNH)' : 'Number needed to treat (NNT)', value: 1 / Math.abs(rd) },
        ],
        note: zero ? 'A cell was 0, so 0.5 was added to every cell (Haldane–Anscombe correction).' : undefined,
      };
    },
    formula: 'RR = [a/(a + b)] / [c/(c + d)];  SE(ln RR) = √(1/a − 1/(a + b) + 1/c − 1/(c + d))\nOR = ad/bc;  SE(ln OR) = √(1/a + 1/b + 1/c + 1/d)\nCI = exp(ln estimate ± z·SE);  NNT = 1/|risk difference|',
  },
  {
    id: 'diagnostic-test-calculator', name: 'Sensitivity, specificity, PPV and NPV calculator', type: 'calc', group: 'Effect size and power',
    desc: 'Diagnostic test accuracy from a 2×2 table: sensitivity, specificity, predictive values, likelihood ratios and accuracy.',
    keywords: ['sensitivity', 'specificity', 'ppv', 'npv', 'positive predictive value', 'negative predictive value', 'likelihood ratio', 'diagnostic accuracy', 'true positive', 'false positive', 'screening test', 'confusion matrix', 'neet', 'mbbs psm'],
    inputs: [
      { id: 'tp', label: 'True positives (test +, disease +)', type: 'number', value: 90, min: 0 },
      { id: 'fp', label: 'False positives (test +, disease −)', type: 'number', value: 20, min: 0 },
      { id: 'fn', label: 'False negatives (test −, disease +)', type: 'number', value: 10, min: 0 },
      { id: 'tn', label: 'True negatives (test −, disease −)', type: 'number', value: 180, min: 0 },
      { id: 'prev', label: 'Prevalence for predictive values (optional)', type: 'number', unit: '%', value: '', optional: true, min: 0, max: 100, help: 'Blank = use the prevalence in this table' },
    ],
    compute({ tp, fp, fn, tn, prev }) {
      if (tp + fn === 0 || fp + tn === 0) fail('The table needs at least one person with and one without the disease');
      const sens = tp / (tp + fn), spec = tn / (tn + fp), N = tp + fp + fn + tn;
      const pr = prev != null ? prev / 100 : (tp + fn) / N;
      const ppvD = sens * pr + (1 - spec) * (1 - pr), npvD = (1 - sens) * pr + spec * (1 - pr);
      const pc = (v) => (Number.isFinite(v) ? { value: v * 100, fmt: 'pct' } : { value: 'Undefined' });
      return [
        { label: 'Sensitivity (true positive rate)', ...pc(sens) },
        { label: 'Specificity (true negative rate)', ...pc(spec) },
        { label: 'Positive predictive value (PPV)', ...pc(ppvD > 0 ? (sens * pr) / ppvD : NaN) },
        { label: 'Negative predictive value (NPV)', ...pc(npvD > 0 ? (spec * (1 - pr)) / npvD : NaN) },
        { label: 'Accuracy', ...pc((tp + tn) / N) },
        { label: 'Prevalence used', ...pc(pr) },
        { label: 'Positive likelihood ratio (LR+)', value: spec < 1 ? sens / (1 - spec) : 'Infinite' },
        { label: 'Negative likelihood ratio (LR−)', value: finOr(spec > 0 ? (1 - sens) / spec : NaN) },
        { label: "Youden's index (J)", value: sens + spec - 1 },
        tp + fp + fn > 0 && { label: 'F1 score', value: (2 * tp) / (2 * tp + fp + fn) },
      ];
    },
    formula: 'Sensitivity = TP/(TP + FN);  specificity = TN/(TN + FP)\nPPV = sens·prev / (sens·prev + (1 − spec)(1 − prev));  NPV = spec(1 − prev) / ((1 − sens)prev + spec(1 − prev))\nLR+ = sens/(1 − spec);  LR− = (1 − sens)/spec',
  },

  // ===== Time series =====
  {
    id: 'moving-average-calculator', name: 'Moving average calculator', type: 'calc', group: 'Time series',
    desc: 'Simple, weighted or centred moving averages of a time series, with a full table and the next-period forecast.',
    keywords: ['moving average', 'simple moving average', 'sma', 'weighted moving average', 'wma', 'centred moving average', 'rolling average', '3 year moving average', '4 yearly moving average', 'trend', 'time series', 'class 12', 'bcom', 'forecasting'],
    inputs: [
      dataIn('42, 45, 47, 44, 48, 52, 55, 53, 58, 61, 60, 64', 'data', 'Values (in time order)'),
      int('k', 'Period (k)', 3, 100, 2),
      { id: 'type', label: 'Type', type: 'select', options: [['simple', 'Simple (trailing)'], ['weighted', 'Weighted (trailing)'], ['centred', 'Centred (trend, 2×k for even k)']] },
      { id: 'w', label: 'Weights, oldest first (weighted)', type: 'text', value: '', placeholder: 'e.g. 1, 2, 3', help: 'Blank = 1, 2, …, k (latest gets the most weight)' },
    ],
    compute({ data, k, type, w }) {
      const y = nums(data, 2, 'Values');
      if (y.length > 5000) fail('At most 5,000 values');
      if (k > y.length) fail('The period cannot exceed the number of values');
      let wts = new Array(k).fill(1);
      if (type === 'weighted') {
        wts = w.trim() ? parseList(w, { label: 'Weights' }) : Array.from({ length: k }, (_, i) => i + 1);
        if (wts.length !== k) fail(`Enter exactly ${k} weights`);
        if (wts.some((v) => v < 0) || !(sum(wts) > 0)) fail('Weights must be non-negative with a positive total');
      }
      const ma = type === 'centred' ? centredMA(y, k) : movingAverage(y, wts);
      const last = ma.filter((v) => v != null).pop();
      if (last == null) fail('Not enough values for a centred average of this period');
      return {
        rows: [
          type === 'centred' ? { label: 'Latest centred moving average', value: last } : { label: 'Forecast for next period', value: last },
          { label: 'Number of averages', value: ma.filter((v) => v != null).length, fmt: 'int' },
          type === 'weighted' && { label: 'Weights', value: wts.map(ns).join(', ') },
        ],
        table: { head: ['Period', 'Value', `${k}-period ${type === 'centred' ? 'centred ' : ''}MA`], rows: y.map((v, i) => [i + 1, v, ma[i] == null ? '—' : ma[i]]) },
      };
    },
    formula: 'Simple: MAₜ = (yₜ + yₜ₋₁ + … + yₜ₋ₖ₊₁)/k\nWeighted: Σwᵢyᵢ / Σwᵢ\nCentred (even k): average of two successive k-period averages, placed at the middle period',
  },
  {
    id: 'exponential-smoothing-calculator', name: 'Exponential smoothing calculator', type: 'calc', group: 'Time series',
    desc: "Single exponential smoothing or Holt's linear trend method with forecasts, error measures (MAE, MSE, MAPE) and a step table.",
    keywords: ['exponential smoothing', 'single exponential smoothing', 'ses', "holt's method", 'double exponential smoothing', 'holt linear trend', 'alpha smoothing constant', 'forecasting', 'demand forecasting', 'mba operations', 'time series'],
    inputs: [
      dataIn('3, 5, 9, 20, 12, 17, 22, 23, 51, 41, 56, 75', 'data', 'Values (in time order)'),
      { id: 'method', label: 'Method', type: 'select', options: [['single', 'Single (level only)'], ['holt', "Holt's (level + trend)"]] },
      { id: 'alpha', label: 'Smoothing constant α (level)', type: 'number', value: 0.5, gt: 0, max: 1 },
      { id: 'beta', label: 'Smoothing constant β (trend, Holt)', type: 'number', value: 0.3, gt: 0, max: 1 },
      int('h', 'Periods to forecast ahead', 3, 24, 1),
    ],
    compute({ data, method, alpha, beta, h }) {
      const holt = method === 'holt', y = nums(data, holt ? 3 : 2, 'Values');
      if (y.length > 5000) fail('At most 5,000 values');
      const s = expSmooth(y, alpha, holt ? beta : null);
      const e = y.slice(1).map((v, i) => v - s.forecast[i + 1]);
      const mape = y.slice(1).every((v) => v !== 0) ? mean(e.map((v, i) => Math.abs(v / y[i + 1]))) * 100 : null;
      return {
        rows: [
          { label: 'Forecast for next period', value: s.next(1) },
          h > 1 && { label: `Forecasts for the next ${h} periods`, value: Array.from({ length: h }, (_, i) => ns(round(s.next(i + 1), 4))).join(', ') },
          { label: 'MAE (mean absolute error)', value: mean(e.map(Math.abs)) },
          { label: 'MSE (mean squared error)', value: mean(e.map((v) => v * v)) },
          mape != null && { label: 'MAPE', value: mape, fmt: 'pct' },
        ],
        table: {
          head: ['Period', 'Actual', 'Forecast', 'Error', 'Level', ...(holt ? ['Trend'] : [])],
          rows: y.map((v, i) => [i + 1, v, s.forecast[i] ?? '—', i ? v - s.forecast[i] : '—', s.level[i], ...(holt ? [s.trend[i]] : [])]),
        },
        note: holt ? 'Initial level = first value; initial trend = second value − first value.' : 'Initial level (first forecast) = first value.',
      };
    },
    formula: 'Single: Fₜ₊₁ = αyₜ + (1 − α)Fₜ\nHolt: Lₜ = αyₜ + (1 − α)(Lₜ₋₁ + Tₜ₋₁);  Tₜ = β(Lₜ − Lₜ₋₁) + (1 − β)Tₜ₋₁;  Fₜ₊ₕ = Lₜ + h·Tₜ',
  },
  {
    id: 'seasonal-index-calculator', name: 'Seasonal index calculator', type: 'calc', group: 'Time series',
    desc: 'Seasonal indices for quarterly, monthly or any period by the simple average or ratio-to-moving-average method.',
    keywords: ['seasonal index', 'seasonal indices', 'seasonal variation', 'ratio to moving average', 'method of simple averages', 'quarterly index', 'monthly seasonal index', 'deseasonalize', 'time series', 'bcom', 'mba'],
    inputs: [
      dataIn('30, 40, 36, 34, 34, 52, 50, 44, 40, 58, 54, 48', 'data', 'Values (in time order, starting at season 1)'),
      int('m', 'Seasons per cycle (4 = quarterly, 12 = monthly)', 4, 52, 2),
      { id: 'method', label: 'Method', type: 'select', options: [['simple', 'Simple averages'], ['ratio', 'Ratio to moving average']] },
    ],
    compute({ data, m, method }) {
      const y = nums(data, 2, 'Values');
      if (y.length > 5000) fail('At most 5,000 values');
      if (y.length < 2 * m) fail(`Enter at least two full cycles (${2 * m} values)`);
      if (method === 'ratio' && y.some((v) => v <= 0)) fail('The ratio method needs positive values');
      const r = seasonalIndex(y, m, method);
      if (r.avg.some((v) => !Number.isFinite(v)) || !(mean(r.avg) > 0)) fail('Not enough data to compute every seasonal index; add another cycle');
      return {
        rows: [
          { label: 'Seasonal indices', value: r.index.map((v) => ns(round(v, 2))).join(', ') },
          { label: 'Highest season', value: r.index.indexOf(Math.max(...r.index)) + 1, fmt: 'int' },
          { label: 'Lowest season', value: r.index.indexOf(Math.min(...r.index)) + 1, fmt: 'int' },
          { label: 'Sum of indices', value: sum(r.index) },
        ],
        table: {
          head: ['Season', method === 'simple' ? 'Average value' : 'Average ratio (%)', 'Seasonal index (%)'],
          rows: r.index.map((v, i) => [i + 1, r.avg[i], v]),
        },
        note: 'Indices are adjusted to average 100. Divide each value by its season’s index/100 to deseasonalise.',
      };
    },
    formula: 'Simple averages: index = season average / average of season averages × 100\nRatio to moving average: ratio = y / centred moving average × 100; average the ratios per season and scale so the indices average 100',
  },
];

function pearson(xs, ys) {
  const mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  if (!(sxx > 0 && syy > 0)) fail('X and Y must each have some variation');
  return clamp(sxy / Math.sqrt(sxx * syy), -1, 1);
}

/** Ranks (1-based) with ties sharing their average rank. */
function ranks(xs) {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
