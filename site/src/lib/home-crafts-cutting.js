// Cutting-stock planning for timber, pipe, angle and aluminium sections: first-fit decreasing with a saw kerf. Pure: no DOM.

import { fail } from '../core/kit.js';
import { dataLines, lineNumber } from './home-crafts-lines.js';

export const MAX_PIECES = 400;
const EPS = 1e-9;

/** One "length x quantity" per line (x, ×, *, a comma or a space may separate them); a bare length means one piece. */
export function parseCuts(text) {
  const pieces = [];
  dataLines(text, 60, 'Cuts').forEach((line, i) => {
    const tokens = line.split(/\s*[x×*,;]\s*|\s+/).filter(Boolean);
    if (tokens.length > 2) fail(`Cuts, line ${i + 1}: write the length and the quantity like 800 x 4`);
    const length = lineNumber(tokens[0], i + 1, 'Cuts');
    const qty = tokens.length > 1 ? lineNumber(tokens[1], i + 1, 'Cuts') : 1;
    if (!(length > 0)) fail(`Cuts, line ${i + 1}: the length must be greater than 0`);
    if (!Number.isInteger(qty) || qty < 1) fail(`Cuts, line ${i + 1}: the quantity must be a whole number, 1 or more`);
    if (pieces.length + qty > MAX_PIECES) fail(`Cuts: at most ${MAX_PIECES} pieces in one plan`);
    for (let k = 0; k < qty; k++) pieces.push(length);
  });
  return pieces;
}

/** Lower bound on stock pieces: a piece plus its kerf must fit a stock piece plus one kerf (the last cut needs no kerf). */
export const minStock = (pieces, stock, kerf) => Math.ceil(pieces.reduce((s, p) => s + p + kerf, 0) / (stock + kerf) - EPS);

/**
 * First-fit decreasing: every piece goes on the first stock piece that still has room for it and one kerf.
 * Each stock piece reports its cuts (longest first), the leftover and the usable offcut after the final cut.
 */
export function planCuts(pieces, stock, kerf) {
  const longest = Math.max(...pieces);
  if (longest > stock * (1 + EPS)) fail(`A piece of ${longest} is longer than the stock length ${stock}, so it cannot be cut from one piece`);
  const bins = [];
  for (const p of [...pieces].sort((a, b) => b - a)) {
    let bin = bins.find((b) => b.load + p + kerf <= (stock + kerf) * (1 + EPS));
    if (!bin) bins.push((bin = { cuts: [], load: 0 }));
    bin.cuts.push(p);
    bin.load += p + kerf;
  }
  return bins.map((b) => {
    const pieceTotal = b.cuts.reduce((s, p) => s + p, 0);
    const free = Math.max(0, stock + kerf - b.load);
    return { cuts: b.cuts, pieceTotal, free, offcut: Math.max(0, free - kerf) };
  });
}

/** Identical stock pieces grouped: [{ numbers: [1, 2, 5], bin }] in order of first appearance. */
export function groupPlan(bins) {
  const groups = new Map();
  bins.forEach((bin, i) => {
    const key = bin.cuts.join('+');
    if (!groups.has(key)) groups.set(key, { numbers: [], bin });
    groups.get(key).numbers.push(i + 1);
  });
  return [...groups.values()];
}

/** [1, 2, 3, 5] → "1–3, 5". */
export function rangeText(numbers) {
  const parts = [];
  for (let i = 0; i < numbers.length; i++) {
    let j = i;
    while (numbers[j + 1] === numbers[j] + 1) j++;
    parts.push(j > i ? `${numbers[i]}${j > i + 1 ? '–' : ', '}${numbers[j]}` : String(numbers[i]));
    i = j;
  }
  return parts.join(', ');
}

/** [1200, 800, 800, 300] → "1200 + 800 × 2 + 300". */
export function cutsText(cuts) {
  const parts = [];
  for (let i = 0; i < cuts.length; i++) {
    let j = i;
    while (cuts[j + 1] === cuts[i]) j++;
    parts.push(j > i ? `${cuts[i]} × ${j - i + 1}` : String(cuts[i]));
    i = j;
  }
  return parts.join(' + ');
}
