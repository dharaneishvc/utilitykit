// Pairwise sequence alignment: Needleman–Wunsch (global) and Smith–Waterman (local) with a linear gap penalty. Pure: no DOM access.

export const MAX_RESIDUES = 200;

const AMINO = 'ARNDCQEGHILKMFPSTWYV';

// BLOSUM62 (Henikoff & Henikoff 1992, PNAS 89:10915) in half-bit units; rows and columns follow AMINO.
const BLOSUM62 = [
  [4, -1, -2, -2, 0, -1, -1, 0, -2, -1, -1, -1, -1, -2, -1, 1, 0, -3, -2, 0], // A
  [-1, 5, 0, -2, -3, 1, 0, -2, 0, -3, -2, 2, -1, -3, -2, -1, -1, -3, -2, -3], // R
  [-2, 0, 6, 1, -3, 0, 0, 0, 1, -3, -3, 0, -2, -3, -2, 1, 0, -4, -2, -3], // N
  [-2, -2, 1, 6, -3, 0, 2, -1, -1, -3, -4, -1, -3, -3, -1, 0, -1, -4, -3, -3], // D
  [0, -3, -3, -3, 9, -3, -4, -3, -3, -1, -1, -3, -1, -2, -3, -1, -1, -2, -2, -1], // C
  [-1, 1, 0, 0, -3, 5, 2, -2, 0, -3, -2, 1, 0, -3, -1, 0, -1, -2, -1, -2], // Q
  [-1, 0, 0, 2, -4, 2, 5, -2, 0, -3, -3, 1, -2, -3, -1, 0, -1, -3, -2, -2], // E
  [0, -2, 0, -1, -3, -2, -2, 6, -2, -4, -4, -2, -3, -3, -2, 0, -2, -2, -3, -3], // G
  [-2, 0, 1, -1, -3, 0, 0, -2, 8, -3, -3, -1, -2, -1, -2, -1, -2, -2, 2, -3], // H
  [-1, -3, -3, -3, -1, -3, -3, -4, -3, 4, 2, -3, 1, 0, -3, -2, -1, -3, -1, 3], // I
  [-1, -2, -3, -4, -1, -2, -3, -4, -3, 2, 4, -2, 2, 0, -3, -2, -1, -2, -1, 1], // L
  [-1, 2, 0, -1, -3, 1, 1, -2, -1, -3, -2, 5, -1, -3, -1, 0, -1, -3, -2, -2], // K
  [-1, -1, -2, -3, -1, 0, -2, -3, -2, 1, 2, -1, 5, 0, -2, -1, -1, -1, -1, 1], // M
  [-2, -3, -3, -3, -2, -3, -3, -3, -1, 0, 0, -3, 0, 6, -4, -2, -2, 1, 3, -1], // F
  [-1, -2, -2, -1, -3, -1, -1, -2, -2, -3, -3, -1, -2, -4, 7, -1, -1, -4, -3, -2], // P
  [1, -1, 1, 0, -1, 0, 0, 0, -1, -2, -2, 0, -1, -2, -1, 4, 1, -3, -2, -2], // S
  [0, -1, 0, -1, -1, -1, -1, -2, -2, -1, -1, -1, -1, -2, -1, 1, 5, -2, -2, 0], // T
  [-3, -3, -4, -4, -2, -2, -3, -2, -2, -3, -2, -3, -1, 1, -4, -3, -2, 11, 2, -3], // W
  [-2, -2, -2, -3, -2, -1, -2, -3, 2, -1, -1, -2, -1, 3, -3, -2, -2, 2, 7, -1], // Y
  [0, -3, -3, -3, -1, -2, -2, -3, -3, 3, 1, -2, 1, -1, -2, -2, 0, -3, -1, 4], // V
];

/** BLOSUM62 score of two of the 20 standard amino acids (one-letter codes). */
export const blosum62 = (a, b) => BLOSUM62[AMINO.indexOf(a)][AMINO.indexOf(b)];

/** Match/mismatch scoring for any alphabet. */
export const simpleScore = (match, mismatch) => (a, b) => (a === b ? match : mismatch);

/**
 * Align s1 with s2. Global (Needleman–Wunsch) by default; `local` gives Smith–Waterman.
 * `score(a, b)` scores a residue pair and `gap` (usually negative) is added for every gap position.
 * Ties in the traceback prefer a diagonal move, then a gap in s2, then a gap in s1; local mode reports the first best cell.
 * Returns the score, the DP matrix, the columns [residue of s1 or '-', residue of s2 or '-', column score]
 * and the 1-based residue ranges covered by the alignment.
 */
export function align(s1, s2, { score, gap, local = false }) {
  const n = s1.length;
  const m = s2.length;
  const H = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  if (!local) {
    for (let i = 1; i <= n; i++) H[i][0] = H[i - 1][0] + gap;
    for (let j = 1; j <= m; j++) H[0][j] = H[0][j - 1] + gap;
  }
  let [bi, bj, best] = [n, m, 0];
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const h = Math.max(H[i - 1][j - 1] + score(s1[i - 1], s2[j - 1]), H[i - 1][j] + gap, H[i][j - 1] + gap);
      H[i][j] = local ? Math.max(0, h) : h;
      if (local && H[i][j] > best) [bi, bj, best] = [i, j, H[i][j]];
    }
  }
  const columns = [];
  let i = bi;
  let j = bj;
  while ((i > 0 || j > 0) && !(local && H[i][j] === 0)) {
    const pair = i > 0 && j > 0 ? score(s1[i - 1], s2[j - 1]) : null;
    if (pair !== null && H[i][j] === H[i - 1][j - 1] + pair) columns.push([s1[--i], s2[--j], pair]);
    else if (i > 0 && (j === 0 || H[i][j] === H[i - 1][j] + gap)) columns.push([s1[--i], '-', gap]);
    else columns.push(['-', s2[--j], gap]);
  }
  columns.reverse();
  return {
    score: local ? best : H[n][m],
    matrix: H,
    columns,
    range1: [i + 1, bi],
    range2: [j + 1, bj],
  };
}

/** The aligned sequences as strings with '-' for gaps. */
export const alignedStrings = (columns) => [0, 1].map((k) => columns.map((c) => c[k]).join(''));

/** Column count, identical pairs, positive-scoring pairs ("similar", identical included) and gap columns. */
export function alignmentStats(columns) {
  const pairs = columns.filter(([x, y]) => x !== '-' && y !== '-');
  return {
    length: columns.length,
    identical: pairs.filter(([x, y]) => x === y).length,
    similar: pairs.filter((c) => c[2] > 0).length,
    gaps: columns.length - pairs.length,
  };
}

/** Match-line symbol for a column: | identical, : similar (positive score), . anything else. */
export const matchSymbol = ([x, y, s]) => (x === y ? '|' : x !== '-' && y !== '-' && s > 0 ? ':' : '.');

/** The DP matrix as table data: the residues of s1 label the rows and those of s2 head the columns. */
export const matrixTable = (s1, s2, matrix) => ({
  head: ['', '—', ...s2],
  rows: matrix.map((row, i) => [i ? s1[i - 1] : '—', ...row]),
});

const columnKind = ([x, y, s]) => (x === y ? 'match' : x === '-' ? 'gap in sequence 1' : y === '-' ? 'gap in sequence 2' : s > 0 ? 'similar' : 'mismatch');

/** The alignment as table data, one row per column with its score and the running total. */
export function columnTable(columns) {
  let total = 0;
  return {
    head: ['Column', 'Sequence 1', 'Sequence 2', 'Type', 'Score', 'Running total'],
    rows: columns.map((c, k) => [k + 1, c[0], c[1], columnKind(c), c[2], (total += c[2])]),
  };
}
