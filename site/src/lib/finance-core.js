// Pure time-value-of-money, cash-flow and depreciation math shared by finance and business tools.
// Spreadsheet-compatible sign convention for pmt/pv/fv/nper/rate: money paid out is negative.

import { fail, round, parseDate } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

const growth = (r, n) => (1 + r) ** n;

/** Spreadsheet PMT: payment per period. type 1 = payments at period start. */
export function pmt(r, n, pv, fv = 0, type = 0) {
  if (!r) return -(pv + fv) / n;
  const g = growth(r, n);
  return -(r * (pv * g + fv)) / ((1 + r * type) * (g - 1));
}

/** Spreadsheet FV. */
export function fv(r, n, payment, pv = 0, type = 0) {
  if (!r) return -(pv + payment * n);
  const g = growth(r, n);
  return -(pv * g + (payment * (1 + r * type) * (g - 1)) / r);
}

/** Spreadsheet PV. */
export function pv(r, n, payment, fvalue = 0, type = 0) {
  if (!r) return -(fvalue + payment * n);
  const g = growth(r, n);
  return -(fvalue + (payment * (1 + r * type) * (g - 1)) / r) / g;
}

/** Spreadsheet NPER; NaN when the payment can never reach the target. */
export function nper(r, payment, pvalue, fvalue = 0, type = 0) {
  if (!r) return -(pvalue + fvalue) / payment;
  const a = payment * (1 + r * type);
  return Math.log((a - fvalue * r) / (a + pvalue * r)) / Math.log(1 + r);
}

/**
 * Root of f between lo and hi: Newton from `guess` first, then a grid scan for a sign
 * change followed by bisection. Returns NaN when no root is found.
 */
export function findRoot(f, { guess = 0.1, lo = -0.9999, hi = 100, tol = 1e-10 } = {}) {
  let x = guess;
  for (let k = 0; k < 60; k++) {
    const y = f(x);
    if (!Number.isFinite(y)) break;
    if (Math.abs(y) < tol) return x;
    const h = Math.max(1e-7, Math.abs(x) * 1e-7);
    const d = (f(x + h) - f(x - h)) / (2 * h);
    if (!d || !Number.isFinite(d)) break;
    const nx = x - y / d;
    if (!(nx > lo && nx < hi)) break;
    if (Math.abs(nx - x) < tol * Math.max(1, Math.abs(x))) return nx;
    x = nx;
  }
  // Grid scan: dense near zero, sparser for large rates.
  const pts = [];
  for (let k = 0; k <= 400; k++) pts.push(lo + (Math.min(hi, 1) - lo) * (k / 400));
  for (let v = 1.05; v < hi; v *= 1.05) pts.push(v);
  pts.push(hi);
  let a = pts[0];
  let fa = f(a);
  for (let k = 1; k < pts.length; k++) {
    const b = pts[k];
    const fb = f(b);
    if (Number.isFinite(fa) && Number.isFinite(fb) && (fa === 0 || fa * fb < 0)) return bisect(f, a, b, fa, tol);
    a = b;
    fa = fb;
  }
  return NaN;
}

function bisect(f, a, b, fa, tol) {
  if (fa === 0) return a;
  for (let k = 0; k < 200 && b - a > tol * Math.max(1, Math.abs(a)); k++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if (fa * fm < 0) b = m;
    else { a = m; fa = fm; }
  }
  return (a + b) / 2;
}

/** Spreadsheet RATE per period. */
export function rate(n, payment, pvalue, fvalue = 0, type = 0, guess = 0.01) {
  const f = (r) => (Math.abs(r) < 1e-12
    ? pvalue + payment * n + fvalue
    : pvalue * growth(r, n) + (payment * (1 + r * type) * (growth(r, n) - 1)) / r + fvalue);
  return findRoot(f, { guess, lo: -0.99, hi: 10 });
}

/** Monthly instalment (positive) for principal p, monthly rate i, n months. */
export const emi = (p, i, n) => -pmt(i, n, p);

/** NPV of flows[0..n]; t0=true discounts flows[0] at time 0 (else at period 1, like spreadsheets). */
export function npv(r, flows, t0 = true) {
  const s = t0 ? 0 : 1;
  return flows.reduce((a, cf, k) => a + cf / (1 + r) ** (k + s), 0);
}

function needSignChange(amounts) {
  if (!amounts.some((x) => x > 0) || !amounts.some((x) => x < 0)) {
    fail('Cash flows need at least one negative (investment) and one positive (return) value');
  }
}

/** Internal rate of return per period. Fails when no rate exists. */
export function irr(flows, guess = 0.1) {
  needSignChange(flows);
  const r = findRoot((x) => npv(x, flows), { guess, lo: -0.9999, hi: 1e4 });
  if (!Number.isFinite(r)) fail('No IRR exists for these cash flows');
  return r;
}

/** Annualised XIRR for [{ t: ms timestamp, amt }] using actual/365 day count. */
export function xirr(flows, guess = 0.1) {
  needSignChange(flows.map((f) => f.amt));
  const t0 = Math.min(...flows.map((f) => f.t));
  const yrs = flows.map((f) => ({ y: (f.t - t0) / 864e5 / 365, amt: f.amt }));
  const r = findRoot((x) => yrs.reduce((a, f) => a + f.amt / (1 + x) ** f.y, 0), { guess, lo: -0.9999, hi: 1e4 });
  if (!Number.isFinite(r)) fail('No XIRR exists for these cash flows');
  return r;
}

/** Effective annual rate from nominal annual rate (fraction) compounded m times a year (m=Infinity → continuous). */
export const effRate = (nominal, m) => (m === Infinity ? Math.expm1(nominal) : (1 + nominal / m) ** m - 1);
/** Nominal annual rate compounded m times a year that gives effective rate `eff`. */
export const nominalRate = (eff, m) => (m === Infinity ? Math.log1p(eff) : m * ((1 + eff) ** (1 / m) - 1));

/**
 * Month-by-month loan schedule.
 * opts: emi (default: computed), extra (every month), lumps ({ [month]: amount }),
 * reduce: 'tenure' keeps EMI after prepayments, 'emi' re-computes EMI over remaining original tenure.
 * Returns rows { m, payment, interest, principal, prepay, balance }.
 */
export function amortize(p, annualPct, n, { emi: e, extra = 0, lumps = {}, reduce = 'tenure', maxMonths = 1200 } = {}) {
  const i = annualPct / 1200;
  let pay = e ?? emi(p, i, n);
  let bal = p;
  const eps = Math.max(1e-12, p * 1e-9);
  const rows = [];
  for (let m = 1; bal > eps && m <= maxMonths; m++) {
    const interest = bal * i;
    const due = Math.min(pay, bal + interest);
    const principal = due - interest;
    if (principal <= 0 && !extra && !lumps[m]) fail('The payment does not cover the monthly interest, so the loan never ends');
    bal -= principal;
    const prepay = Math.min(Math.max(0, bal), extra + (lumps[m] || 0));
    bal -= prepay;
    if (bal < eps) bal = 0;
    rows.push({ m, payment: due, interest, principal, prepay, balance: bal });
    if (prepay && reduce === 'emi' && bal > 0 && n - m > 0) pay = emi(bal, i, n - m);
  }
  if (bal > eps) fail(`The loan is not repaid within ${maxMonths} months`);
  return rows;
}

/** Group monthly rows into periods of `size` months, summing flows and keeping the closing balance. */
export function groupRows(rows, size = 12) {
  const out = [];
  for (const r of rows) {
    const k = Math.ceil(r.m / size) - 1;
    const g = (out[k] ||= { period: k + 1, payment: 0, interest: 0, principal: 0, prepay: 0, balance: 0 });
    g.payment += r.payment;
    g.interest += r.interest;
    g.principal += r.principal;
    g.prepay += r.prepay;
    g.balance = r.balance;
  }
  return out.filter(Boolean);
}

/** Depreciation schedules → [{ year, dep, accum, book }]. */
export function depreciation(method, { cost, salvage = 0, life, rate: ratePct, factor = 2, toSL = false }) {
  if (salvage > cost) fail('Salvage value cannot exceed the cost');
  const out = [];
  let book = cost;
  const sydTotal = (life * (life + 1)) / 2;
  for (let y = 1; y <= life; y++) {
    let dep;
    if (method === 'sl') dep = (cost - salvage) / life;
    else if (method === 'syd') dep = ((cost - salvage) * (life - y + 1)) / sydTotal;
    else if (method === 'wdv') dep = (book * ratePct) / 100;
    else {
      dep = (book * factor) / life;
      if (toSL) dep = Math.max(dep, (book - salvage) / (life - y + 1));
    }
    dep = Math.max(0, Math.min(dep, book - salvage));
    book -= dep;
    out.push({ year: y, dep, accum: cost - book, book });
  }
  return out;
}

/**
 * Parse "label, n1, n2…" lines (separators: comma, tab, semicolon or |).
 * Numbers accept the site's number syntax (5L, 10k, 2cr) but not thousands commas.
 * `cols` = how many numbers each line needs; `minCols` allows trailing optional numbers.
 * `named: false` means lines contain only numbers.
 */
export function parseRows(text, { label = 'Line', cols = 1, minCols = cols, named = true, max = 500, min = 1 } = {}) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  if (lines.length > max) fail(`Enter at most ${max} lines`);
  const out = lines.map((line, k) => {
    const parts = line.split(/\s*[,\t;|]\s*/);
    const name = named ? parts.shift() || `${label} ${k + 1}` : '';
    if (parts.length < minCols || parts.length > cols) {
      fail(`${label} ${k + 1}: expected ${named ? 'a name and ' : ''}${minCols === cols ? cols : `${minCols}–${cols}`} number${cols > 1 ? 's' : ''} ("${line.slice(0, 40)}")`);
    }
    const nums = parts.map((p) => {
      const v = parseNumber(p.replace(/[₹$€£%]/g, ''));
      if (Number.isNaN(v)) fail(`${label} ${k + 1}: "${p.slice(0, 20)}" is not a number`);
      return v;
    });
    return { name: name.slice(0, 60), nums };
  });
  if (out.length < min) fail(`Enter at least ${min} line${min > 1 ? 's' : ''}`);
  return out;
}

/** Parse "YYYY-MM-DD, amount" lines for XIRR. */
export function parseDatedFlows(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length < 2) fail('Enter at least two "date, amount" lines');
  if (lines.length > 1000) fail('Enter at most 1000 lines');
  return lines.map((line, k) => {
    const [d, a, extra] = line.split(/\s*[,\t;|]\s*/);
    if (extra !== undefined || a === undefined) fail(`Line ${k + 1}: expected "YYYY-MM-DD, amount"`);
    const amt = parseNumber(a);
    if (Number.isNaN(amt)) fail(`Line ${k + 1}: "${a.slice(0, 20)}" is not a number`);
    return { t: parseDate(d, `Line ${k + 1}`).getTime(), amt };
  });
}

const BAD = /\b(NaN|undefined|null|-?Infinity)\b/;

/** Throws a user error when compute() output contains non-finite numbers or broken strings. */
export function checkOutput(out) {
  const rows = Array.isArray(out) ? out : out?.rows || [];
  for (const r of rows) {
    if (!r) continue;
    if (typeof r.value === 'number' ? !Number.isFinite(r.value) : BAD.test(String(r.value))) {
      fail('No valid result for these inputs (undefined or too large)');
    }
  }
  for (const row of out?.table?.rows || []) {
    if (row.some((c) => typeof c === 'number' && !Number.isFinite(c))) fail('No valid result for these inputs (undefined or too large)');
  }
  return out;
}

/** Wrap every calc tool's compute() with checkOutput. */
export const guarded = (tools) => tools.map((t) => (t.compute ? { ...t, compute: (v) => checkOutput(t.compute(v)) } : t));

/** Round money for table cells. */
export const r2 = (x) => round(x, 2);
