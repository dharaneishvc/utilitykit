// Pure helpers for the economics tools (elasticity, linear markets, inequality, index numbers).

import { fail, sum } from '../core/kit.js';

/** Proportionate change: (b − a) / a for 'pct', (b − a) / mean(a, b) for 'mid' (arc / midpoint). */
export function change(a, b, method = 'pct', label = 'Value') {
  const base = method === 'mid' ? (a + b) / 2 : a;
  if (!base) fail(`${label}: the ${method === 'mid' ? 'average' : 'initial'} value must not be zero`);
  return (b - a) / base;
}

/** Elasticity of y with respect to x between two points (percentage or midpoint method). */
export function elasticity(x1, x2, y1, y2, method = 'pct', [xl, yl] = ['Price', 'Quantity']) {
  const dx = change(x1, x2, method, xl);
  if (!dx) fail(`${xl} must change between the two points`);
  return change(y1, y2, method, yl) / dx;
}

/** Text verdict for a price-elasticity magnitude. */
export function elasticityClass(e, tol = 1e-9) {
  const m = Math.abs(e);
  if (m < tol) return 'Perfectly inelastic (e = 0)';
  if (Math.abs(m - 1) < tol) return 'Unitary elastic (|e| = 1)';
  return m > 1 ? 'Elastic (|e| > 1)' : 'Inelastic (|e| < 1)';
}

/**
 * Linear market: demand Qd = a − b·P, supply Qs = c + d·P (b, d > 0).
 * A per-unit tax t on sellers (negative t = subsidy) shifts supply to c + d·(P − t).
 */
export function linearMarket({ a, b, c, d, t = 0 }) {
  if (!(b > 0) || !(d > 0)) fail('Slopes b and d must be positive (demand falls, supply rises with price)');
  const qd = (p) => a - b * p;
  const qs = (p) => c + d * p;
  const p = (a - c) / (b + d);
  const q = qd(p);
  if (!(p > 0) || !(q > 0)) fail('These curves do not cross at a positive price and quantity');
  const pb = (a - c + d * t) / (b + d);
  const ps = pb - t;
  const qt = qd(pb);
  if (t && (!(qt > 0) || !(ps >= 0) || !(pb >= 0))) fail('The tax/subsidy is so large that the market disappears; reduce it');
  const choke = a / b;
  const pMin = Math.max(0, -c / d);
  const cs = (qty) => (qty * qty) / (2 * b);
  const psur = (price) => (price <= pMin ? 0 : (d / 2) * (price * price - pMin * pMin) + c * (price - pMin));
  return { qd, qs, p, q, pb, ps, qt, choke, pMin, cs: cs(q), ps0: psur(p), csT: cs(qt), psT: psur(ps) };
}

/** Gini coefficient and Lorenz points from individual incomes. */
export function giniFromList(xs) {
  if (xs.some((x) => x < 0)) fail('Incomes must not be negative');
  const s = [...xs].sort((x, y) => x - y);
  const total = sum(s);
  if (!(total > 0)) fail('Total income must be more than zero');
  const n = s.length;
  const g = (2 * s.reduce((acc, x, i) => acc + (i + 1) * x, 0)) / (n * total) - (n + 1) / n;
  let cum = 0;
  const lorenz = s.map((x, i) => { cum += x; return [(i + 1) / n, cum / total]; });
  return { gini: g, lorenz };
}

/** Gini (trapezoid rule) from income shares of equal-sized population groups (e.g. quintiles). */
export function giniFromShares(shares) {
  if (shares.some((x) => x < 0)) fail('Shares must not be negative');
  const s = [...shares];
  if (s.some((x, i) => i > 0 && x < s[i - 1])) fail('Income shares must not decrease from the poorest to richest group');
  const total = sum(s);
  if (!(total > 0)) fail('Shares must add up to more than zero');
  const n = s.length;
  let cum = 0;
  let area = 0;
  const lorenz = s.map((x, i) => {
    const prev = cum;
    cum += x / total;
    area += (1 / n) * (prev + cum);
    return [(i + 1) / n, cum];
  });
  return { gini: 1 - area, lorenz };
}

/** Index numbers from rows of [p0, q0, p1, q1]. */
export function priceIndices(rows) {
  if (rows.some(([p0, q0, p1, q1]) => p0 <= 0 || p1 < 0 || q0 < 0 || q1 < 0)) {
    fail('Prices must be positive and quantities cannot be negative');
  }
  const S = (f) => sum(rows.map(f));
  const p0q0 = S(([p0, q0]) => p0 * q0);
  const p1q0 = S(([, q0, p1]) => p1 * q0);
  const p0q1 = S(([p0, , , q1]) => p0 * q1);
  const p1q1 = S(([, , p1, q1]) => p1 * q1);
  if (!(p0q0 > 0) || !(p0q1 > 0)) fail('Base-year values Σp₀q₀ and Σp₀q₁ must be positive');
  if (rows.some(([p0]) => !(p0 > 0))) fail('Every base price must be positive');
  const las = (100 * p1q0) / p0q0;
  const paa = (100 * p1q1) / p0q1;
  return {
    sums: { p0q0, p1q0, p0q1, p1q1 },
    laspeyres: las,
    paasche: paa,
    fisher: Math.sqrt(las * paa),
    bowley: (las + paa) / 2,
    marshall: (100 * (p1q0 + p1q1)) / (p0q0 + p0q1),
    simpleAggregate: (100 * S(([, , p1]) => p1)) / S(([p0]) => p0),
    relatives: (100 * S(([p0, , p1]) => p1 / p0)) / rows.length,
  };
}
