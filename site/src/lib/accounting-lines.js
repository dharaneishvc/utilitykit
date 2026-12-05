// Line-based input parsing shared by the accounting statement tools. Pure: no DOM access.
import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

const LIMIT = 1e12;

export const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Number from a table cell. Cells are split on commas, so Indian digit grouping cannot be typed inside one. */
export function cellNumber(cell, label) {
  const v = parseNumber(String(cell ?? '').replace(/[₹$€£]/g, ''));
  if (!Number.isFinite(v) || Math.abs(v) > LIMIT) fail(`${label}: "${String(cell ?? '').slice(0, 20)}" is not a usable number`);
  return v;
}

/** Non-empty lines split into cells (comma, semicolon, tab or bar); `shape` is quoted in the error message. */
export function parseLines(text, { noun, shape, cols, minCols = cols, min = 1, max = 20 }) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  if (lines.length < min) fail(`Enter at least ${min} ${noun}${min > 1 ? 's' : ''}, one per line`);
  if (lines.length > max) fail(`Enter at most ${max} ${noun}s`);
  return lines.map((line, k) => {
    const cells = line.split(/\s*[,\t;|]\s*/);
    if (cells.length < minCols || cells.length > cols) fail(`${cap(noun)} ${k + 1}: expected "${shape}" separated by commas; write amounts without digit-grouping commas, like 300000`);
    return cells;
  });
}

/** Index of the item whose name matches (case-insensitive), or -1. */
export const byName = (list, name) => list.findIndex((x) => x.name.toLowerCase() === String(name ?? '').trim().toLowerCase());
