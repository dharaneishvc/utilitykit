// Pure helpers for the accounting / corporate finance tools.

import { fail } from '../core/kit.js';
import { normCdf, normPdf } from './stats-dist.js';

// ---------- exact fractions for profit-sharing ratios ----------

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const lcm = (a, b) => (a / gcd(a, b)) * b;

/** Fraction [n, d] in lowest terms (d > 0); fails when numbers outgrow exact integer range. */
export function frac(n, d = 1) {
  if (!d) fail('Division by zero in ratio');
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) fail('Ratio is too complex; use smaller whole numbers');
  const g = gcd(n, d) * Math.sign(d);
  return [n / g, d / g];
}
export const fadd = ([a, b], [c, d]) => frac(a * d + c * b, b * d);
export const fsub = (x, [c, d]) => fadd(x, [-c, d]);
export const fmul = ([a, b], [c, d]) => frac(a * c, b * d);
export const fdiv = ([a, b], [c, d]) => frac(a * d, b * c);
export const fsum = (xs) => xs.reduce(fadd, [0, 1]);
export const fval = ([n, d]) => n / d;
export const fstr = ([n, d]) => (d === 1 ? String(n) : `${n}/${d}`);

/** Parse "1/5", "0.2", "20%" or "3" into a fraction. */
export function parseFrac(s, label = 'Share') {
  const t = String(s ?? '').trim().replace(/\s+/g, '');
  let m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) {
    if (+m[2] === 0) fail(`${label}: denominator cannot be zero`);
    return frac(+m[1], +m[2]);
  }
  m = /^(\d+)(?:\.(\d{1,6}))?(%?)$/.exec(t);
  if (!m) fail(`${label}: enter a fraction like 1/5, a decimal like 0.2 or a percentage like 20%`);
  const dec = m[2] || '';
  return frac(+(m[1] + dec), 10 ** dec.length * (m[3] ? 100 : 1));
}

/** Parse a ratio "3:2:1" (also "3, 2, 1" or "1/2 : 1/3") into fractions. */
export function parseRatio(s, { label = 'Ratio', min = 1, max = 20 } = {}) {
  const parts = String(s ?? '').split(/\s*[:,;]\s*|\s+/).filter(Boolean);
  if (parts.length < min) fail(`${label}: enter at least ${min} part${min > 1 ? 's' : ''}, like 3:2`);
  if (parts.length > max) fail(`${label}: at most ${max} parts`);
  const xs = parts.map((p) => parseFrac(p, label));
  if (!(fval(fsum(xs)) > 0)) fail(`${label}: parts cannot all be zero`);
  return xs;
}

/** Shares (fractions summing to 1) from ratio parts. */
export const shares = (parts) => { const t = fsum(parts); return parts.map((p) => fdiv(p, t)); };

/** Smallest whole-number ratio "a : b : c" from fractions. */
export function ratioText(fs) {
  const L = fs.reduce((acc, [, d]) => lcm(acc, d), 1);
  if (!Number.isSafeInteger(L)) fail('Ratio is too complex; use smaller whole numbers');
  const ints = fs.map(([n, d]) => n * (L / d));
  const g = ints.reduce((a, b) => gcd(a, b), 0) || 1;
  return ints.map((x) => x / g).join(' : ');
}

/**
 * Admission of a partner: new partner gets `share`; old partners give it up in `sac` weights.
 * Returns { sacrifice[], newShares[] (old partners…, new partner) }.
 */
export function admission(oldParts, share, sacParts) {
  const old = shares(oldParts);
  if (!(fval(share) > 0 && fval(share) < 1)) fail('New partner\'s share must be between 0 and 1');
  const w = shares(sacParts);
  const sacrifice = w.map((x) => fmul(share, x));
  const next = old.map((o, i) => fsub(o, sacrifice[i]));
  if (next.some((x) => fval(x) < 0)) fail('A partner would sacrifice more than their whole share');
  return { old, sacrifice, newShares: [...next, share] };
}

/** Sacrifice (+) or gain (−) from old and new shares. */
export const sacrifices = (oldS, newS) => oldS.map((o, i) => fsub(o, newS[i]));

// ---------- inventory valuation (perpetual stores ledger) ----------

/**
 * Perpetual inventory: txns = [{ type: 'in', qty, rate } | { type: 'out', qty }].
 * method 'fifo' | 'lifo' | 'avg' (moving weighted average). Returns ledger rows and totals.
 */
export function valueInventory(txns, method) {
  let layers = [];
  let cogs = 0;
  const rows = [];
  const bal = () => layers.reduce((a, l) => a + l.qty * l.rate, 0);
  const qtyNow = () => layers.reduce((a, l) => a + l.qty, 0);
  txns.forEach((t, k) => {
    if (t.type === 'in') {
      if (method === 'avg') {
        const q = qtyNow() + t.qty;
        layers = q > 0 ? [{ qty: q, rate: (bal() + t.qty * t.rate) / q }] : [];
      } else layers.push({ qty: t.qty, rate: t.rate });
      rows.push({ k: k + 1, label: t.label, inQty: t.qty, inRate: t.rate, inAmt: t.qty * t.rate, outQty: 0, outAmt: 0, qty: qtyNow(), value: bal() });
      return;
    }
    if (t.qty > qtyNow() + 1e-9) fail(`Line ${k + 1}: issue of ${t.qty} exceeds stock of ${qtyNow()}`);
    let need = t.qty;
    let cost = 0;
    while (need > 1e-12 && layers.length) {
      const l = method === 'lifo' ? layers[layers.length - 1] : layers[0];
      const take = Math.min(need, l.qty);
      cost += take * l.rate;
      l.qty -= take;
      need -= take;
      if (l.qty <= 1e-12) layers = method === 'lifo' ? layers.slice(0, -1) : layers.slice(1);
    }
    cogs += cost;
    rows.push({ k: k + 1, label: t.label, inQty: 0, inRate: 0, inAmt: 0, outQty: t.qty, outAmt: cost, qty: qtyNow(), value: bal() });
  });
  return { rows, cogs, closingQty: qtyNow(), closingValue: bal(), layers };
}

// ---------- Black–Scholes–Merton ----------

/** European option price and Greeks. T in years, r, sigma, q as decimals (continuous). */
export function blackScholes({ S, K, T, r, sigma, q = 0 }) {
  const sq = sigma * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + (sigma * sigma) / 2) * T) / sq;
  const d2 = d1 - sq;
  const dq = Math.exp(-q * T);
  const dr = Math.exp(-r * T);
  const N = normCdf;
  const pdf = normPdf(d1);
  const call = S * dq * N(d1) - K * dr * N(d2);
  const put = K * dr * N(-d2) - S * dq * N(-d1);
  const common = (-S * dq * pdf * sigma) / (2 * Math.sqrt(T));
  return {
    d1, d2, call, put,
    delta: { call: dq * N(d1), put: dq * (N(d1) - 1) },
    gamma: (dq * pdf) / (S * sq),
    vega: S * dq * pdf * Math.sqrt(T),
    theta: { call: common - r * K * dr * N(d2) + q * S * dq * N(d1), put: common + r * K * dr * N(-d2) - q * S * dq * N(-d1) },
    rho: { call: K * T * dr * N(d2), put: -K * T * dr * N(-d2) },
  };
}

// ---------- process costing ----------

/**
 * Equivalent units for one cost element.
 * opening/closing = { units, pct } (degree of completion for this element, 0–100).
 */
export function equivalentUnits({ opening, introduced, closing, method }) {
  const completed = opening.units + introduced - closing.units;
  if (completed < 0) fail('Closing work-in-progress cannot exceed units available');
  const close = (closing.units * closing.pct) / 100;
  if (method === 'avg') return { completed, eu: completed + close, parts: [['Units completed', completed], ['Closing WIP', close]] };
  const openRest = (opening.units * (100 - opening.pct)) / 100;
  const started = completed - opening.units;
  if (started < 0) fail('FIFO: fewer units completed than opening work-in-progress');
  return { completed, eu: openRest + started + close, parts: [['Opening WIP completed', openRest], ['Started and finished', started], ['Closing WIP', close]] };
}
