// Bar bending schedule: cutting length and weight of reinforcement bars by shape (SP 34, IS 2502). Pure: no DOM access.

import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

export const SHAPES = {
  S: 'Straight bar',
  H: 'Straight bar with two hooks',
  L: 'L-bar, one 90° bend',
  U: 'U-bar, two 90° bends',
  C: 'Cranked bar, two cranks',
  ST: 'Rectangular stirrup',
  R: 'Circular ring',
};
const NEEDS_B = new Set(['L', 'U', 'C', 'ST']);
export const MAX_BARS = 60;
const MAX_MM = 1e6;

/** Weight of a bar in kg per metre: d² / 162.2 with d in mm (steel at 7850 kg/m³). */
export const unitWeight = (d) => (d * d) / 162.2;

/** One bar mark per line: `mark, shape, diameter mm, nos per member, members, A mm, B mm` (B only for L, U, C and ST bars). */
export function parseBars(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one bar, one per line');
  if (lines.length > MAX_BARS) fail(`Enter at most ${MAX_BARS} bars`);
  return lines.map((line, i) => {
    const at = `Line ${i + 1}`;
    const cells = line.split(/[,;\t]/).map((c) => c.trim());
    if (cells.length < 6 || cells.length > 7) fail(`${at}: write mark, shape, diameter, nos per member, members, A and B (B only for L, U, C and ST bars)`);
    const [mark, code, ...rest] = cells;
    const shape = code.toUpperCase();
    if (!mark || mark.length > 12) fail(`${at}: the bar mark must be 1 to 12 characters`);
    if (!Object.hasOwn(SHAPES, shape)) fail(`${at}: the shape "${code}" is not one of ${Object.keys(SHAPES).join(', ')}`);
    const [d, nos, members, a, b] = rest.map(parseNumber);
    if (!(d > 0 && d <= 50)) fail(`${at}: the bar diameter must be above 0 and at most 50 mm`);
    for (const [what, n] of [['nos per member', nos], ['members', members]]) {
      if (!Number.isInteger(n) || n < 1 || n > 100000) fail(`${at}: ${what} must be a whole number from 1 to 100000`);
    }
    if (!(a > 0 && a <= MAX_MM)) fail(`${at}: A must be above 0 and at most ${MAX_MM} mm`);
    if (NEEDS_B.has(shape) && !(b > 0 && b <= MAX_MM)) fail(`${at}: a ${SHAPES[shape].toLowerCase()} needs B above 0 and at most ${MAX_MM} mm`);
    return { line: i + 1, mark, shape, d, nos, members, a, b: NEEDS_B.has(shape) ? b : null };
  });
}

/**
 * Cutting length in mm. k: hookAllow (× d per 180° hook), stirHook (× d extension of each 135° stirrup hook), bend90 (× d deducted at a 90° bend)
 * and crankK (× crank depth added by one crank; 0.42 for 45°).
 */
export function cutLength({ shape, d, a, b }, k) {
  switch (shape) {
    case 'S': return a;
    case 'H': return a + 2 * k.hookAllow * d;
    case 'L': return a + b - k.bend90 * d;
    case 'U': return a + 2 * b - 2 * k.bend90 * d;
    case 'C': return a + 2 * k.crankK * b;
    case 'ST': return 2 * (a + b) + 2 * k.stirHook * d - 4 * k.bend90 * d;
    default: return Math.PI * (a - d) + 2 * k.stirHook * d; // R: ring of outer diameter A, measured on its centre line
  }
}

/** Every bar with its cutting length, count, length and weight, the totals by diameter, and the net weight in kg. */
export function barSchedule(bars, k) {
  const rows = bars.map((bar) => {
    const at = `Line ${bar.line}`;
    if (bar.shape === 'R' && !(bar.a > bar.d)) fail(`${at}: the ring diameter A must be larger than the bar diameter`);
    const len = cutLength(bar, k);
    if (!(len > 0)) fail(`${at}: the bend and hook allowances are longer than the bar itself`);
    const count = bar.nos * bar.members;
    const metres = (len * count) / 1000;
    const uw = unitWeight(bar.d);
    return { ...bar, len, count, metres, uw, kg: metres * uw };
  });
  const byDia = new Map();
  for (const r of rows) {
    const t = byDia.get(r.d) ?? { metres: 0, kg: 0 };
    t.metres += r.metres;
    t.kg += r.kg;
    byDia.set(r.d, t);
  }
  return { rows, byDia: [...byDia].sort(([x], [y]) => x - y), net: rows.reduce((s, r) => s + r.kg, 0) };
}
