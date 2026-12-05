// Equilibrium, solubility and real-gas solvers. Pure: no DOM.

import { fail } from '../core/kit.js';

/** Bisection for an increasing function f on [lo, hi]; returns the root. */
export function bisect(f, lo, hi, iters = 200) {
  for (let i = 0; i < iters; i++) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break;
    if (f(mid) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Solve an equilibrium (ICE table). species: [{ nu, c0 }] with nu < 0 for reactants, > 0 for products.
 * Finds the extent x with Π (c0 + nu·x)^nu = K. Returns { x, conc: [...] }.
 * Bisects on log-distance from the nearer bound so that near-complete reactions keep relative precision.
 */
export function solveEquilibrium(species, K) {
  if (!(K > 0)) fail('K must be greater than 0');
  const react = species.filter((s) => s.nu < 0);
  const prod = species.filter((s) => s.nu > 0);
  if (!react.length || !prod.length) fail('Enter at least one reactant and one product coefficient');
  const hiSp = react.reduce((a, s) => (s.c0 / -s.nu < a.c0 / -a.nu ? s : a));
  const loSp = prod.reduce((a, s) => (-s.c0 / s.nu > -a.c0 / a.nu ? s : a));
  const hi = hiSp.c0 / -hiSp.nu;
  const lo = -loSp.c0 / loSp.nu;
  if (!(hi > lo)) fail('Enter non-zero initial concentrations so the reaction can proceed');
  const lnK = Math.log(K);
  // Concentrations as a function of distance y from a bound (the bounding species is exactly 0 there).
  const at = (bound, sp, dir) => (y) => species.map((s) => (s === sp ? 0 : s.c0 + s.nu * bound) + dir * s.nu * y);
  const g = (conc) => species.reduce((a, s, i) => a + (s.nu ? s.nu * Math.log(conc[i]) : 0), 0) - lnK;
  const width = hi - lo;
  const fromHi = at(hi, hiSp, -1);
  const fromLo = at(lo, loSp, 1);
  const nearHi = g(fromHi(width / 2)) < 0;
  const conc = nearHi ? fromHi : fromLo;
  const top = Math.log(width);
  // g increases with x: from the upper bound, g decreases with y; from the lower bound it increases.
  const t = bisect((lt) => (nearHi ? -1 : 1) * g(conc(Math.exp(lt))), top - 700, top, 300);
  const y = Math.exp(t);
  const c = conc(y).map((v) => Math.max(0, v));
  return { x: nearHi ? hi - y : lo + y, conc: c };
}

/** Molar solubility s of AxBy with optional common-ion concentrations (mol/L). */
export function molarSolubility(x, y, ksp, cA = 0, cB = 0) {
  const f = (s) => x * Math.log(x * s + cA) + y * Math.log(y * s + cB) - Math.log(ksp);
  if (cA > 0 && cB > 0 && f(0) >= 0) return 0;
  const s0 = (ksp / (x ** x * y ** y)) ** (1 / (x + y));
  const top = Math.log(s0);
  return Math.exp(bisect((t) => f(Math.exp(t)), top - 700, top, 300));
}

/** Real roots of a·x³ + b·x² + c·x + d = 0 (a ≠ 0), ascending. */
export function cubicRoots(a, b, c, d) {
  const [p, q, r] = [b / a, c / a, d / a];
  const Q = (p * p - 3 * q) / 9;
  const R = (2 * p ** 3 - 9 * p * q + 27 * r) / 54;
  if (R * R < Q ** 3) {
    const th = Math.acos(R / Math.sqrt(Q ** 3));
    const m = -2 * Math.sqrt(Q);
    return [0, 2, -2].map((k) => m * Math.cos((th + k * Math.PI) / 3) - p / 3).sort((u, v) => u - v);
  }
  const A = (R >= 0 ? -1 : 1) * Math.cbrt(Math.abs(R) + Math.sqrt(R * R - Q ** 3));
  const B = A ? Q / A : 0;
  return [A + B - p / 3];
}

/**
 * Parse lines like "2 H2O(l) -285.8", "CO2 -393.5", "-74.8" → [{ coef, name, value }].
 * Used for Σ products − Σ reactants style sums (enthalpy of formation, entropy).
 */
export function parseTerms(text, label) {
  const lines = String(text ?? '').split(/[\n;]+/).map((s) => s.trim()).filter(Boolean);
  if (lines.length > 50) fail(`${label}: at most 50 lines`);
  return lines.map((line) => {
    const m = /^(?:(\d+(?:\.\d+)?|\d+\/\d+)\s+)?(?:([^\d\s+\-−.][^\s]*(?:\s+[^\d\s+\-−.][^\s]*)*)\s+)?([+\-−]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.exec(line);
    if (!m) fail(`${label}: could not read "${line.slice(0, 30)}" — write "coefficient name value", e.g. 2 H2O -285.8`);
    const coef = m[1] ? (m[1].includes('/') ? m[1].split('/').reduce((u, v) => u / v) : +m[1]) : 1;
    if (!(coef > 0) || !Number.isFinite(coef)) fail(`${label}: coefficient must be positive`);
    return { coef, name: m[2] || '', value: +m[3].replace('−', '-') };
  });
}
