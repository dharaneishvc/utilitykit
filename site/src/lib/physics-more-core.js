// Helpers shared by the physics-more libraries. Pure: no DOM access.

import { fail } from '../core/kit.js';

/** Round to `p` significant digits for display; other values pass through. */
export const sig = (x, p = 6) => (Number.isFinite(x) ? +x.toPrecision(p) : x);
export const rad = (d) => (d * Math.PI) / 180;
export const deg = (r) => (r * 180) / Math.PI;

// Snapped so that sin 180° and cos 90° are exactly 0 instead of 1e-16.
const snap = (x) => (Math.abs(x) < 1e-15 ? 0 : x);
export const sind = (d) => snap(Math.sin(rad(d)));
export const cosd = (d) => snap(Math.cos(rad(d)));

/**
 * Numbers on each line, separated by commas, spaces, tabs or semicolons. Blank lines are skipped.
 * `columns` lists the allowed numbers of values per line; every line must have the same count.
 */
export function parseRows(text, { label, columns, min = 1, max = 50 }) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < min) fail(`${label}: enter at least ${min} line${min > 1 ? 's' : ''}`);
  if (lines.length > max) fail(`${label}: enter at most ${max} lines`);
  const rows = lines.map((line, i) => line.split(/[\s,;]+/).filter(Boolean).map((tok) => {
    const x = Number(tok.replace(/[−–]/g, '-'));
    if (!Number.isFinite(x)) fail(`${label}, line ${i + 1}: "${tok.slice(0, 20)}" is not a number`);
    return x;
  }));
  const bad = rows.findIndex((r) => !columns.includes(r.length));
  if (bad >= 0) fail(`${label}, line ${bad + 1}: found ${rows[bad].length} value${rows[bad].length === 1 ? '' : 's'}, expected ${columns.length > 1 ? `${columns.slice(0, -1).join(', ')} or ${columns.at(-1)}` : columns[0]}`);
  if (rows.some((r) => r.length !== rows[0].length)) fail(`${label}: every line needs the same number of values`);
  return rows;
}
