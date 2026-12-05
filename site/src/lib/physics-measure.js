// Pure helpers for Class 11–12 physics tools: errors, collisions, mixing, circuits, vectors.

import { fail } from '../core/kit.js';

/** Mean, absolute errors, mean absolute error, relative and percentage error of repeated readings. */
export function errorAnalysis(xs) {
  const n = xs.length;
  const mean = xs.reduce((a, x) => a + x, 0) / n;
  const abs = xs.map((x) => Math.abs(x - mean));
  const mae = abs.reduce((a, x) => a + x, 0) / n;
  const rel = mean ? mae / Math.abs(mean) : NaN;
  return { mean, abs, mae, rel, pct: rel * 100 };
}

/**
 * Propagate errors for Z = A ± B ± … (mode 'sum') or Z = Π Aᵢ^pᵢ (mode 'power').
 * terms: [{ x, dx, p }] (p is the sign for sums, the exponent for products).
 */
export function propagate(mode, terms) {
  if (mode === 'sum') {
    const z = terms.reduce((a, t) => a + t.p * t.x, 0);
    const dz = terms.reduce((a, t) => a + Math.abs(t.dx), 0);
    return { z, dz, rel: z ? dz / Math.abs(z) : NaN, parts: terms.map((t) => Math.abs(t.dx)) };
  }
  if (terms.some((t) => t.x === 0 && t.p !== 0)) fail('Values in a product or quotient must be non-zero');
  if (terms.some((t) => t.x < 0 && !Number.isInteger(t.p))) fail('A negative value cannot be raised to a fractional power');
  const z = terms.reduce((a, t) => a * t.x ** t.p, 1);
  const parts = terms.map((t) => (t.p === 0 ? 0 : Math.abs(t.p) * Math.abs(t.dx / t.x)));
  const rel = parts.reduce((a, x) => a + x, 0);
  return { z, dz: Math.abs(z) * rel, rel, parts };
}

/** 1-D collision with coefficient of restitution e (1 = elastic, 0 = perfectly inelastic). */
export function collide(m1, u1, m2, u2, e) {
  const M = m1 + m2;
  const p = m1 * u1 + m2 * u2;
  const v1 = (p - m2 * e * (u1 - u2)) / M;
  const v2 = (p + m1 * e * (u1 - u2)) / M;
  const ke0 = 0.5 * m1 * u1 ** 2 + 0.5 * m2 * u2 ** 2;
  const ke1 = 0.5 * m1 * v1 ** 2 + 0.5 * m2 * v2 ** 2;
  return { v1, v2, p, ke0, ke1, loss: ke0 - ke1 };
}

/**
 * Ice (mi kg at Ti ≤ 0 °C) mixed with water (mw kg at Tw ≥ 0 °C), no heat lost.
 * c in J/(kg·K), L in J/kg. Returns final temperature and the final ice/water masses.
 */
export function iceWater({ mi, Ti, mw, Tw, cIce = 2100, cWater = 4186, L = 334000 }) {
  const qWater = mw * cWater * Tw; // released cooling the water to 0 °C
  const qIce = mi * cIce * -Ti; // needed to warm the ice to 0 °C
  if (qWater >= qIce + mi * L) {
    return { T: (qWater - qIce - mi * L) / ((mi + mw) * cWater), ice: 0, water: mi + mw, case: 'All ice melts' };
  }
  if (qWater >= qIce) {
    const melt = (qWater - qIce) / L;
    return { T: 0, ice: mi - melt, water: mw + melt, case: 'Ice partly melts; mixture stays at 0 °C' };
  }
  if (qIce - qWater <= mw * L) {
    const freeze = (qIce - qWater) / L;
    return { T: 0, ice: mi + freeze, water: mw - freeze, case: 'Some water freezes; mixture stays at 0 °C' };
  }
  return { T: (qWater + mw * L - qIce) / ((mi + mw) * cIce), ice: mi + mw, water: 0, case: 'All water freezes' };
}

/** Parallel branches between two nodes, each an EMF E (pushing current toward the top node) in series with R. */
export function nodeBranches(branches) {
  const g = branches.reduce((a, b) => a + 1 / b.R, 0);
  const V = branches.reduce((a, b) => a + b.E / b.R, 0) / g;
  return { V, I: branches.map((b) => (b.E - V) / b.R) };
}

/** Resultant of coplanar forces given as { F, angle° from +x axis }. */
export function resultant(forces) {
  const comps = forces.map(({ F, angle }) => {
    const a = (angle * Math.PI) / 180;
    return { F, angle, x: F * Math.cos(a), y: F * Math.sin(a) };
  });
  const x = comps.reduce((a, c) => a + c.x, 0);
  const y = comps.reduce((a, c) => a + c.y, 0);
  const clean = (v) => (Math.abs(v) < 1e-12 * Math.max(1, ...forces.map((f) => Math.abs(f.F))) ? 0 : v);
  const R = Math.hypot(clean(x), clean(y));
  let dir = (Math.atan2(clean(y), clean(x)) * 180) / Math.PI;
  if (dir < 0) dir += 360;
  return { comps, x: clean(x), y: clean(y), R, dir };
}
