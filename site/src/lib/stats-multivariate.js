// Principal component analysis: data-table parser, Jacobi eigenvalue solver and PCA. Pure: no DOM access.
import { fail, sum, mean } from '../core/kit.js';
import { ss, lines, clip } from './stats-summary.js';

const MAX_ROWS = 200;
const MAX_VARS = 8;

const num = (t) => (t === '' ? NaN : Number(t.replace(/[−–]/g, '-')));

/** Parse one observation per line (separated by commas, semicolons, tabs or spaces) with an optional header row of names. */
export function parseTable(text) {
  const split = (line) => (/[,;\t]/.test(line) ? line.split(/[,;\t]/) : line.split(/\s+/)).map((t) => t.trim());
  const rows = lines(text).map(split);
  const header = rows.length && rows[0].some((t) => !Number.isFinite(num(t))) ? rows.shift() : null;
  if (rows.length < 3) fail('Enter at least 3 rows of numbers, one observation per line');
  if (rows.length > MAX_ROWS) fail(`At most ${MAX_ROWS} rows`);
  const width = rows[0].length;
  if (width < 2) fail('Enter at least 2 variables (columns) separated by commas, tabs or spaces');
  if (width > MAX_VARS) fail(`At most ${MAX_VARS} variables`);
  if (header && header.length !== width) fail(`The header has ${header.length} names but the rows have ${width} values`);
  const data = rows.map((row, i) => {
    if (row.length !== width) fail(`Row ${i + 1} has ${row.length} values; expected ${width}`);
    return row.map((t) => {
      const v = num(t);
      if (!Number.isFinite(v)) fail(`Row ${i + 1}: "${clip(t)}" is not a number`);
      return v;
    });
  });
  return { names: (header ?? data[0].map((_, j) => `X${j + 1}`)).map((s) => clip(s, 20)), data };
}

/**
 * Eigenvalues and eigenvectors of a symmetric matrix by cyclic Jacobi rotations.
 * Returns { values, vectors } sorted by decreasing eigenvalue; vectors[m] is the unit eigenvector of values[m],
 * signed so that its largest component is positive.
 */
export function jacobiEigen(A) {
  const n = A.length, a = A.map((r) => [...r]), v = A.map((_, i) => A.map((__, j) => +(i === j)));
  const total = sum(a.flat().map((x) => x * x));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += 2 * a[i][j] ** 2;
    if (off <= 1e-30 * total) break;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        if (a[p][q] === 0) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          [a[k][p], a[k][q]] = [c * a[k][p] - s * a[k][q], s * a[k][p] + c * a[k][q]];
          [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
        }
        for (let k = 0; k < n; k++) [a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]];
      }
    }
  }
  const order = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  const vectors = order.map((j) => {
    const vec = v.map((row) => row[j]), big = vec.reduce((b, x, i) => (Math.abs(x) > Math.abs(vec[b]) ? i : b), 0);
    return vec[big] < 0 ? vec.map((x) => -x) : vec;
  });
  return { values: order.map((j) => a[j][j]), vectors };
}

/**
 * PCA of data (rows = observations). `scale` standardises the columns, so the eigenproblem is on the correlation
 * matrix; otherwise on the covariance matrix. Scores are the centred (and scaled) data projected on the eigenvectors.
 */
export function pca(data, names, scale) {
  const n = data.length, p = data[0].length;
  const cols = names.map((_, j) => data.map((r) => r[j])), means = cols.map(mean);
  const sds = cols.map((c) => Math.sqrt(ss(c) / (n - 1)));
  const flat = sds.findIndex((s) => !(s > 0));
  if (scale && flat >= 0) fail(`"${names[flat]}" is constant, so it cannot be standardised: remove it or switch to the covariance matrix`);
  const Z = data.map((r) => r.map((x, j) => (x - means[j]) / (scale ? sds[j] : 1)));
  const S = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (__, j) => sum(Z.map((z) => z[i] * z[j])) / (n - 1)));
  const { values, vectors } = jacobiEigen(S);
  const eigen = values.map((x) => Math.max(0, x)), total = sum(eigen);
  if (!(total > 0)) fail('The columns have no variation, so there is nothing to analyse');
  return {
    n, p, names, means, sds, values: eigen, total, vectors, explained: eigen.map((x) => x / total),
    scores: Z.map((z) => vectors.map((vec) => sum(vec.map((x, j) => x * z[j])))),
  };
}
