// Minors, cofactors, adjoint, matrix types and AX = B by the inverse, all in exact fractions. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { F0, F1, Frac, identity, matMul, matSize, parseMatrix, rref, transpose } from './math-num.js';

const MAX_SIZE = 5;
const MINUS_ONE = new Frac(-1n);
const HALF = new Frac(1n, 2n);

/** A square matrix of fractions, 2×2 to 5×5. */
export function parseSquare(text) {
  const A = parseMatrix(text, 'Matrix A', MAX_SIZE);
  if (A.length !== A[0].length) fail(`Matrix A must be square but it is ${matSize(A)}: write as many entries on each line as there are lines`);
  if (A.length < 2) fail('Matrix A must be at least 2×2');
  return A;
}

/** The right-hand side of AX = B: n entries, one per line or all on one line. */
export function parseColumn(text, n) {
  if (!String(text).trim()) fail(`Enter column B with ${n} entries (one per line) to solve AX = B`);
  const B = parseMatrix(text, 'Column B', MAX_SIZE);
  const entries = B.length === n && B[0].length === 1 ? B.map((row) => row[0]) : B.length === 1 && B[0].length === n ? B[0] : null;
  if (!entries) fail(`Column B needs ${n} entries, one for each row of A`);
  return entries;
}

const scaled = (A, k) => A.map((row) => row.map((x) => x.mul(k)));
const power = (x, e) => Array.from({ length: e }).reduce((r) => r.mul(x), F1);
const zeroMatrix = (A) => A.every((row) => row.every((x) => x.isZero()));
const minorOf = (A, i, j) => A.filter((_, r) => r !== i).map((row) => row.filter((_, c) => c !== j));

export const det = (A) => rref(A).det;
export const sameMatrix = (A, B) => A.every((row, i) => row.every((x, j) => x.cmp(B[i][j]) === 0));

/** Minors Mij (the determinant left when row i and column j are deleted), cofactors Cij = (−1)^(i+j) Mij and adj A = Cᵀ. */
export function cofactorSet(A) {
  const minors = A.map((row, i) => row.map((_, j) => det(minorOf(A, i, j))));
  const cof = minors.map((row, i) => row.map((m, j) => ((i + j) % 2 ? m.neg() : m)));
  return { minors, cof, adj: transpose(cof) };
}

/** The adjoint method for A with the identities A·adj A = |A|·I, |adj A| = |A|ⁿ⁻¹ and adj(adj A) = |A|ⁿ⁻²·A checked exactly. */
export function adjointReport(A) {
  const n = A.length;
  const d = det(A);
  const sets = cofactorSet(A);
  const product = matMul(A, sets.adj);
  const adjAdj = cofactorSet(sets.adj).adj;
  return {
    n,
    det: d,
    ...sets,
    inverse: d.isZero() ? null : scaled(sets.adj, F1.div(d)),
    product,
    productOk: sameMatrix(product, scaled(identity(n), d)),
    detAdj: det(sets.adj),
    detAdjExpected: power(d, n - 1),
    adjAdj,
    adjAdjExpected: scaled(A, power(d, n - 2)),
  };
}

const upper = (A) => A.every((row, i) => row.every((x, j) => j >= i || x.isZero()));

/** Smallest k with Aᵏ = O, or 0 when A is not nilpotent (a nilpotent n × n matrix has Aⁿ = O). */
export function nilpotentIndex(A) {
  let P = A;
  for (let k = 1; k <= A.length; k++) {
    if (zeroMatrix(P)) return k;
    P = matMul(P, A);
  }
  return 0;
}

/** Special-matrix tests with the products behind them. */
export function typeReport(A) {
  const n = A.length;
  const At = transpose(A);
  const A2 = matMul(A, A);
  const AAt = matMul(A, At);
  const diagonal = upper(A) && upper(At);
  const { rank, det: d } = rref(A);
  return {
    n,
    At,
    A2,
    AAt,
    det: d,
    rank,
    trace: A.reduce((s, row, i) => s.add(row[i]), F0),
    symmetric: sameMatrix(A, At),
    skew: sameMatrix(At, scaled(A, MINUS_ONE)),
    orthogonal: sameMatrix(AAt, identity(n)),
    idempotent: sameMatrix(A2, A),
    involutory: sameMatrix(A2, identity(n)),
    nilpotent: nilpotentIndex(A),
    diagonal,
    scalar: diagonal && A.every((row, i) => row[i].cmp(A[0][0]) === 0),
    upper: upper(A),
    lower: upper(At),
    identity: sameMatrix(A, identity(n)),
    zero: zeroMatrix(A),
  };
}

/** A = P + Q with P = ½(A + Aᵀ) symmetric and Q = ½(A − Aᵀ) skew-symmetric. */
export function symmetricParts(A) {
  const At = transpose(A);
  const half = (f) => A.map((row, i) => row.map((x, j) => f(x, At[i][j]).mul(HALF)));
  return { At, P: half((x, y) => x.add(y)), Q: half((x, y) => x.sub(y)) };
}

/** AX = B: X = A⁻¹B = (adj A)B ÷ |A| when |A| ≠ 0, otherwise the rank test for consistency. */
export function solveByInverse(A, B) {
  const d = det(A);
  if (!d.isZero()) {
    const adjB = cofactorSet(A).adj.map((row) => row.reduce((s, x, k) => s.add(x.mul(B[k])), F0));
    const X = adjB.map((x) => x.div(d));
    const check = A.every((row, i) => row.reduce((s, x, k) => s.add(x.mul(X[k])), F0).cmp(B[i]) === 0);
    return { unique: true, det: d, adjB, X, check };
  }
  const rankA = rref(A).rank;
  const rankAB = rref(A.map((row, i) => [...row, B[i]])).rank;
  return { unique: false, det: d, rankA, rankAB, consistent: rankA === rankAB };
}

/** Matrices stacked into one table: a title on the first row of each, then the row number and the entries. */
export function stackedTable(blocks, caption) {
  const n = blocks[0][1][0].length;
  return {
    head: ['Matrix', 'Row', ...Array.from({ length: n }, (_, j) => `Col ${j + 1}`)],
    rows: blocks.flatMap(([title, M]) => M.map((row, i) => [i ? '' : title, i + 1, ...row.map(String)])),
    caption,
  };
}
