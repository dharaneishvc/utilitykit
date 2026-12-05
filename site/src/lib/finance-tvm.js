// Time-value-of-money arithmetic: interest factors, gradient series, growing, increasing and deferred annuities,
// and the life-cover calculation built on them. Pure: no DOM access.
// Rates are fractions per period (0.1 = 10%). Logs and expm1 keep tiny rates accurate and a zero rate is handled as the limit.

const TINY = 1e-10;

/** (1 + i)ⁿ, also for negative or fractional n. */
export const growth = (i, n) => Math.exp(n * Math.log1p(i));

/** Σ qʲ for j = 0…n−1 where q = e^L; n when q = 1. */
export const geomSum = (L, n) => (L === 0 ? n : Math.expm1(n * L) / Math.expm1(L));

// (1 + i)ⁿ − 1 − n·i written as the sum of its positive binomial terms, so a tiny rate does not cancel to noise.
function excess(i, n) {
  let term = (n * (n - 1) * i * i) / 2;
  let sum = 0;
  for (let k = 2; k <= n; k++) {
    sum += term;
    term *= ((n - k) * i) / (k + 1);
  }
  return sum;
}

/** Table order: key, textbook name, notation. */
export const FACTORS = [
  ['fp', 'FVIF', 'F/P'], ['pf', 'PVIF', 'P/F'], ['fa', 'FVIFA', 'F/A'], ['pa', 'PVIFA', 'P/A'],
  ['af', 'SFF', 'A/F'], ['ap', 'CRF', 'A/P'], ['ag', 'A/G', 'A/G'], ['pg', 'P/G', 'P/G'],
];

/**
 * The eight standard interest factors for rate `i` per period and `n` periods.
 * `due` moves the annuity factors (F/A, P/A, A/F, A/P) to payments at the start of each period; the gradient factors always
 * assume end-of-period flows.
 */
export function factors(i, n, due = false) {
  const g = growth(i, n);
  const zero = i < TINY;
  const e = Math.expm1(n * Math.log1p(i));
  const shift = due ? 1 + i : 1;
  const fa = (zero ? n : e / i) * shift;
  const pa = (zero ? n : e / g / i) * shift;
  const x = excess(i, n);
  return {
    fp: g, pf: 1 / g, fa, pa, af: 1 / fa, ap: 1 / pa,
    ag: zero ? (n - 1) / 2 : x / (i * e),
    pg: zero ? (n * (n - 1)) / 2 : x / (i * i * g),
  };
}

/** Present value of c·(1+g)^(k−1) paid at the end of periods k = 1…n, discounted at r. */
export function growingPV(c, r, g, n) {
  return (c / (1 + r)) * geomSum(Math.log1p(g) - Math.log1p(r), n);
}

/**
 * Arithmetic gradient (A1 + (k−1)·G) and geometric (A1·(1+g)^(k−1)) series paid at the end of periods 1…n:
 * present worth, future worth and equivalent uniform amount, plus a payment table.
 */
export function gradientSeries({ i, n, a1, grad, g }) {
  const f = factors(i, n);
  const arithPw = a1 * f.pa + grad * f.pg;
  const geoPw = growingPV(a1, i, g, n);
  const rows = [];
  for (let k = 1; k <= n; k++) {
    const df = growth(i, -k);
    const arith = a1 + (k - 1) * grad;
    const geo = a1 * growth(g, k - 1);
    rows.push([k, arith, geo, arith * df, geo * df]);
  }
  const wrap = (pw, total, last) => ({ pw, fw: pw * f.fp, eua: pw * f.ap, total, last });
  return {
    arith: wrap(arithPw, n * a1 + (grad * n * (n - 1)) / 2, a1 + (n - 1) * grad),
    geo: wrap(geoPw, a1 * geomSum(Math.log1p(g), n), a1 * growth(g, n - 1)),
    factors: f,
    rows,
  };
}

export const MAX_TABLE_ROWS = 200;

/**
 * Value of a level, growing or increasing annuity of `n` payments (first payment `pmt`), optionally deferred by `defer`
 * periods, with payments at the end of each period (or at the start when `start`).
 * `r` and `g` are fractions per period (g only for growing) and `step` is an amount per period (only for increasing).
 * The future value is taken at the end of the last payment period.
 */
export function annuity({ kind, pmt, r, g, step, n, defer, start }) {
  let pv;
  if (kind === 'increasing') {
    const a = r ? -Math.expm1(-n * Math.log1p(r)) / r : n;
    pv = pmt * a + step * (r ? (a - n * growth(r, -n)) / r : (n * (n - 1)) / 2);
  } else {
    pv = growingPV(pmt, r, kind === 'growing' ? g : 0, n);
  }
  pv *= growth(r, (start ? 1 : 0) - defer);
  const pay = (k) => (kind === 'growing' ? pmt * growth(g, k - 1) : kind === 'increasing' ? pmt + (k - 1) * step : pmt);
  const total = kind === 'growing' ? pmt * geomSum(Math.log1p(g), n) : n * pmt + (kind === 'increasing' ? (step * n * (n - 1)) / 2 : 0);
  const rows = [];
  for (let k = 1; k <= Math.min(n, MAX_TABLE_ROWS); k++) {
    const t = defer + k - (start ? 1 : 0);
    const df = growth(r, -t);
    rows.push([t, pay(k), df, pay(k) * df]);
  }
  return { pv, fv: pv * growth(r, n + defer), total, last: pay(n), rows };
}

/**
 * Life cover by two methods. Human life value: the income the family depends on, growing at `incomeGrowth` for
 * `yearsToRetire` years, discounted at `returnRate`. Needs analysis: household expenses (inflating for `supportYears`),
 * loans, goals (today's cost inflated to the goal year, then discounted) and final expenses, less assets and existing cover.
 * Every rate is a fraction; `goals` is [{ name, cost, years }].
 */
export function lifeCover({ income, yearsToRetire, replace, incomeGrowth, expense, supportYears, inflation, returnRate, loans, goals, finalExp, assets, existingCover }) {
  const hlv = growingPV(income * replace, returnRate, incomeGrowth, yearsToRetire);
  const expensesPv = growingPV(expense, returnRate, inflation, supportYears);
  const goalsPv = goals.map((goal) => ({ ...goal, pv: goal.cost * growth(inflation, goal.years) / growth(returnRate, goal.years) }));
  const need = expensesPv + loans + goalsPv.reduce((a, goal) => a + goal.pv, 0) + finalExp;
  return {
    hlv, expensesPv, goalsPv, need, netNeed: Math.max(0, need - assets - existingCover),
    hlvGap: Math.max(0, hlv - existingCover),
  };
}
