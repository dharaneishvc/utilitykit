// Fundamental subspaces of a matrix, in exact fractions, from its reduced row echelon form. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { Frac, F0, F1, rref } from './math-num.js';

/** Vector of exactly `length` fractions from text such as "1 -2 3/4". */
export function parseVector(text, length, label = 'Vector') {
  const parts = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (parts.length !== length) fail(`${label}: enter ${length} number${length > 1 ? 's' : ''}, one per row of the matrix (you gave ${parts.length})`);
  return parts.map((p) => Frac.parse(p, label));
}

export const vectorText = (v) => `(${v.map(String).join(', ')})`;

/**
 * Bases of the column, row and null spaces of A (an array of rows of Frac) and, when b is given, whether Ax = b is
 * consistent with a particular solution. Null-space vectors are the special solutions: one free variable set to 1 each.
 */
export function subspaces(A, b = null) {
  const n = A[0].length;
  const { R, pivots, rank } = rref(A);
  const free = Array.from({ length: n }, (_, j) => j).filter((j) => !pivots.includes(j));
  const out = {
    rank, pivots, free, rref: R,
    column: pivots.map((j) => A.map((row) => row[j])),
    row: R.slice(0, rank),
    null: free.map((f) => Array.from({ length: n }, (_, j) => (j === f ? F1 : pivots.includes(j) ? R[pivots.indexOf(j)][f].neg() : F0))),
  };
  if (b) {
    const aug = rref(A.map((row, i) => [...row, b[i]]));
    out.augmented = aug.R;
    out.consistent = !aug.pivots.includes(n);
    if (out.consistent) out.particular = Array.from({ length: n }, (_, j) => (pivots.includes(j) ? aug.R[pivots.indexOf(j)][n] : F0));
  }
  return out;
}
