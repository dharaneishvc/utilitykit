// Continuous beams: the exact answer by slope-deflection and the Hardy Cross moment-distribution working. Pure: no DOM.

import { fail } from '../core/kit.js';

export const MAX_SPANS = 6;
export const TOLERANCE = 0.01; // kN·m: balancing stops when no joint is more out of balance than this
export const JOINTS = 'ABCDEFG';
const MAX_ROUNDS = 60;

const numbers = (line) => line.split(/[\s,;]+/).filter(Boolean).map((t) => Number(t.replace(/[−–]/g, '-')));
const clean = (x) => (Math.abs(x) < 1e-9 ? 0 : x);

/** Parse lines "L, EI, w, P, a" into spans; P and a are optional and a defaults to midspan. Loads act downwards. */
export function parseSpans(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 1 || lines.length > MAX_SPANS) fail(`Enter 1 to ${MAX_SPANS} spans, one per line`);
  const spans = lines.map((line, i) => {
    const name = `Span ${i + 1}`;
    const v = numbers(line);
    if (v.length < 3 || v.length > 5 || v.some((x) => !Number.isFinite(x))) fail(`${name}: write the length, EI, w and optionally P and a, for example "6, 1, 20, 50, 2"`);
    const [L, EI, w, P = 0, a = L / 2] = v;
    if (!(L >= 0.1 && L <= 500)) fail(`${name}: the length must be from 0.1 to 500 m`);
    if (!(EI >= 0.001 && EI <= 1000)) fail(`${name}: EI is relative to the other spans, so use a value from 0.001 to 1000`);
    if (!(w >= 0 && w <= 1e5)) fail(`${name}: w must be from 0 to 100000 kN/m (loads act downwards)`);
    if (!(P >= 0 && P <= 1e6)) fail(`${name}: P must be from 0 to 1000000 kN (loads act downwards)`);
    if (P > 0 && !(a > 0 && a < L)) fail(`${name}: the point load must lie between the supports, so a must be above 0 and below ${L} m`);
    return { L, EI, w, P, a: P > 0 ? a : 0 };
  });
  if (!spans.some((s) => s.w > 0 || s.P > 0)) fail('Enter a load: w or P must be above zero on at least one span');
  return spans;
}

/** Hogging fixed-end moments (kN·m) of a span fixed at both ends: wL²/12 and Pab²/L², Pa²b/L². */
export function fixedEnd({ L, w, P, a }) {
  const b = L - a;
  return { left: (w * L * L) / 12 + (P * a * b * b) / (L * L), right: (w * L * L) / 12 + (P * a * a * b) / (L * L) };
}

/** Solution of a small linear system by Gaussian elimination with partial pivoting. */
function solve(A, rhs) {
  const n = rhs.length;
  const M = A.map((row, i) => [...row, rhs[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Bending moment (kN·m, sagging positive) and shear (kN, upwards on the left part) at x m from the left end of an analysed span. */
export const momentAt = (s, x) => s.vl * x - (s.w * x * x) / 2 - (s.P > 0 && x > s.a ? s.P * (x - s.a) : 0) - s.hl;
export const shearAt = (s, x) => s.vl - s.w * x - (s.P > 0 && x >= s.a ? s.P : 0);

/** Largest sagging moment of an analysed span and its position; 0 at x = 0 when the span is hogging all along. */
export function maxSagging(s) {
  const xs = [0, s.L];
  if (s.P > 0) xs.push(s.a);
  if (s.w > 0) {
    for (const x of [s.vl / s.w, (s.vl - s.P) / s.w]) if (x > 0 && x < s.L) xs.push(x);
  }
  let best = { x: 0, m: -Infinity };
  for (const x of xs) {
    const m = momentAt(s, x);
    if (m > best.m) best = { x, m };
  }
  return best.m > 1e-9 ? best : { x: 0, m: 0 };
}

/**
 * Exact analysis without sway or settlement. `left` and `right` are 'ss' (simply supported) or 'fixed'. The slope-deflection
 * equations M = FEM + (2EI/L)(2θ + θ') with moment equilibrium at each free joint give the joint rotations θ (clockwise, in
 * units of 1/EI); then every span is a free-body with the hogging end moments hl and hr.
 */
export function analyse(spans, left, right) {
  const n = spans.length;
  const fem = spans.map(fixedEnd);
  const k = spans.map((s) => s.EI / s.L);
  const A = Array.from({ length: n + 1 }, () => new Array(n + 1).fill(0));
  const rhs = new Array(n + 1).fill(0);
  for (let j = 0; j <= n; j++) {
    if ((j === 0 && left === 'fixed') || (j === n && right === 'fixed')) {
      A[j][j] = 1;
      continue;
    }
    if (j > 0) {
      A[j][j] += 4 * k[j - 1];
      A[j][j - 1] += 2 * k[j - 1];
      rhs[j] -= fem[j - 1].right;
    }
    if (j < n) {
      A[j][j] += 4 * k[j];
      A[j][j + 1] += 2 * k[j];
      rhs[j] += fem[j].left;
    }
  }
  const theta = solve(A, rhs);
  const out = spans.map((s, i) => {
    const hl = i === 0 && left === 'ss' ? 0 : clean(fem[i].left - 2 * k[i] * (2 * theta[i] + theta[i + 1]));
    const hr = i === n - 1 && right === 'ss' ? 0 : clean(fem[i].right + 2 * k[i] * (2 * theta[i + 1] + theta[i]));
    const vl = (s.w * s.L) / 2 + (s.P * (s.L - s.a)) / s.L + (hl - hr) / s.L;
    return { ...s, hl, hr, vl, vr: s.w * s.L + s.P - vl };
  });
  const supports = Array.from({ length: n + 1 }, (_, j) => ({
    moment: j === 0 ? out[0].hl : out[j - 1].hr,
    reaction: (j > 0 ? out[j - 1].vr : 0) + (j < n ? out[j].vl : 0),
    left: j > 0 ? -out[j - 1].vr : null,
    right: j < n ? out[j].vl : null,
    theta: clean(theta[j]),
  }));
  return { spans: out, supports, ends: out.flatMap((s) => [-s.hl, s.hr]) };
}

/**
 * The Hardy Cross working for the same beam: end moments (clockwise on the member ends, in the order AB, BA, BC, CB, ...) from the
 * fixed-end moments, the release of simply supported ends (the far member then has stiffness 3EI/L and no carry-over to the
 * support), and balancing rounds of all joints with carry-over of one half until no joint is out of balance by TOLERANCE.
 */
export function distribution(spans, left, right) {
  const n = spans.length;
  const e = 2 * n;
  const pinL = left === 'ss';
  const pinR = right === 'ss';
  const m = spans.flatMap((s) => {
    const f = fixedEnd(s);
    return [-f.left, f.right];
  });
  const names = spans.flatMap((_, i) => [`${JOINTS[i]}${JOINTS[i + 1]}`, `${JOINTS[i + 1]}${JOINTS[i]}`]);
  const df = new Array(e).fill(0);
  if (pinL) df[0] = null;
  if (pinR) df[e - 1] = null;
  for (let j = 1; j < n; j++) {
    const kl = (pinL && j === 1 ? 3 : 4) * (spans[j - 1].EI / spans[j - 1].L);
    const kr = (pinR && j === n - 1 ? 3 : 4) * (spans[j].EI / spans[j].L);
    df[2 * j - 1] = kl / (kl + kr);
    df[2 * j] = kr / (kl + kr);
  }
  const steps = [{ label: 'Fixed-end moments', values: [...m] }];
  if (pinL || pinR) {
    const rel = new Array(e).fill(0);
    const both = n === 1 && pinL && pinR;
    if (pinL) {
      rel[0] = -m[0];
      if (!both) rel[1] -= m[0] / 2;
    }
    if (pinR) {
      rel[e - 1] = -m[e - 1];
      if (!both) rel[e - 2] -= m[e - 1] / 2;
    }
    rel.forEach((x, i) => { m[i] += x; });
    steps.push({ label: 'Release of the simply supported end', values: rel });
  }
  const pinned = (i) => (i === 0 && pinL) || (i === e - 1 && pinR);
  let rounds = 0;
  let worst = 0;
  for (; rounds <= MAX_ROUNDS; rounds++) {
    const out = [];
    worst = 0;
    for (let j = 1; j < n; j++) {
      out[j] = m[2 * j - 1] + m[2 * j];
      worst = Math.max(worst, Math.abs(out[j]));
    }
    if (worst < TOLERANCE || rounds === MAX_ROUNDS) break;
    const bal = new Array(e).fill(0);
    const co = new Array(e).fill(0);
    for (let j = 1; j < n; j++) {
      bal[2 * j - 1] = -out[j] * df[2 * j - 1];
      bal[2 * j] = -out[j] * df[2 * j];
    }
    bal.forEach((x, i) => {
      if (x && !pinned(i ^ 1)) co[i ^ 1] += x / 2;
    });
    for (let i = 0; i < e; i++) m[i] += bal[i] + co[i];
    steps.push({ label: `Balance ${rounds + 1}`, values: bal }, { label: `Carry-over ${rounds + 1}`, values: co });
  }
  return { names, df, steps, final: m, rounds, unbalanced: worst, converged: worst < TOLERANCE };
}
