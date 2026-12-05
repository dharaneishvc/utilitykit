// Rank-based and exact tests. Pure: no DOM access.
import { sum } from '../core/kit.js';
import { normCdf, chi2Sf, hyperPmf } from './stats-dist.js';

/** Average ranks (1-based) and the sizes of tied groups (> 1). */
export function rankTies(xs) {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length), ties = [];
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    if (j > i) ties.push(j - i + 1);
    i = j + 1;
  }
  return { r, ties };
}

const tieSum = (ties) => sum(ties.map((t) => t ** 3 - t));

/** p-value from lower/upper tail probabilities of a discrete statistic. */
const tailP = (lo, hi, tails) => Math.min(1, tails === 'two' ? 2 * Math.min(lo, hi) : tails === 'less' ? lo : hi);

/** Normal-approximation p with continuity correction for statistic s with mean mu and SD sd. */
function normalP(s, mu, sd, tails) {
  const zl = (s - mu + 0.5) / sd, zh = (s - mu - 0.5) / sd;
  return { z: (s - mu) / sd, p: tailP(normCdf(zl), normCdf(-zh), tails) };
}

/** Exact null distribution counts of the Mann–Whitney U for sizes m, n (no ties). */
function uCounts(m, n) {
  // f[i][j] = counts array for sizes i, j; f(i, j, u) = f(i − 1, j, u − j) + f(i, j − 1, u)
  let prev = Array.from({ length: n + 1 }, () => [1]);
  for (let i = 1; i <= m; i++) {
    const cur = [[1]];
    for (let j = 1; j <= n; j++) {
      const a = prev[j], b = cur[j - 1], c = new Array(i * j + 1).fill(0);
      for (let u = 0; u < a.length; u++) c[u + j] += a[u];
      for (let u = 0; u < b.length; u++) c[u] += b[u];
      cur.push(c);
    }
    prev = cur;
  }
  return prev[n];
}

/** Mann–Whitney U test. tails: 'two' | 'less' (x tends smaller) | 'greater'. */
export function mannWhitney(x, y, tails = 'two') {
  const n1 = x.length, n2 = y.length, N = n1 + n2;
  const { r, ties } = rankTies([...x, ...y]);
  const R1 = sum(r.slice(0, n1)), U1 = R1 - (n1 * (n1 + 1)) / 2, U2 = n1 * n2 - U1;
  const mu = (n1 * n2) / 2;
  const sd = Math.sqrt(((n1 * n2) / 12) * (N + 1 - tieSum(ties) / (N * (N - 1))));
  const exact = !ties.length && n1 <= 30 && n2 <= 30;
  let p, z = sd > 0 ? (U1 - mu) / sd : 0;
  if (exact) {
    const c = uCounts(n1, n2), tot = sum(c), u = Math.round(U1);
    p = tailP(sum(c.slice(0, u + 1)) / tot, sum(c.slice(u)) / tot, tails);
  } else if (sd > 0) ({ z, p } = normalP(U1, mu, sd, tails));
  else p = 1;
  return { n1, n2, R1, R2: (N * (N + 1)) / 2 - R1, U1, U2, U: Math.min(U1, U2), z, p, exact };
}

/** Wilcoxon signed-rank test on differences d (zeros dropped). tails as for mannWhitney on W+. */
export function wilcoxonSigned(d, tails = 'two') {
  const nz = d.filter((v) => v !== 0), n = nz.length;
  const { r, ties } = rankTies(nz.map(Math.abs));
  const Wp = sum(r.filter((_, i) => nz[i] > 0)), Wm = (n * (n + 1)) / 2 - Wp;
  const mu = (n * (n + 1)) / 4, sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieSum(ties) / 48);
  const exact = !ties.length && n > 0 && n <= 50;
  let p = 1, z = sd > 0 ? (Wp - mu) / sd : 0;
  if (exact) {
    const max = (n * (n + 1)) / 2, c = new Array(max + 1).fill(0);
    c[0] = 1;
    for (let k = 1; k <= n; k++) for (let s = max; s >= k; s--) c[s] += c[s - k];
    const tot = 2 ** n, w = Math.round(Wp);
    p = tailP(sum(c.slice(0, w + 1)) / tot, sum(c.slice(w)) / tot, tails);
  } else if (sd > 0) ({ z, p } = normalP(Wp, mu, sd, tails));
  return { n, dropped: d.length - n, Wp, Wm, T: Math.min(Wp, Wm), z, p, exact, ranks: r, values: nz };
}

/** Kruskal–Wallis H test (tie-corrected), chi-square approximation with k − 1 df. */
export function kruskalWallis(groups) {
  const all = groups.flat(), N = all.length;
  const { r, ties } = rankTies(all);
  let o = 0;
  const R = groups.map((g) => { const s = sum(r.slice(o, o + g.length)); o += g.length; return s; });
  const H0 = (12 / (N * (N + 1))) * sum(R.map((s, i) => s ** 2 / groups[i].length)) - 3 * (N + 1);
  const C = 1 - tieSum(ties) / (N ** 3 - N);
  const H = C > 0 ? H0 / C : 0, df = groups.length - 1;
  return { N, R, H0, C, H, df, p: C > 0 ? chi2Sf(H, df) : 1 };
}

/** Fisher's exact test for [[a, b], [c, d]]. tails: 'two' | 'less' (odds ratio < 1) | 'greater'. */
export function fisherExact(a, b, c, d, tails = 'two') {
  const N = a + b + c + d, K = a + c, n = a + b;
  const lo = Math.max(0, n + K - N), hi = Math.min(n, K);
  const pk = (k) => hyperPmf(k, N, K, n), pa = pk(a);
  let left = 0, right = 0, two = 0;
  for (let k = lo; k <= hi; k++) {
    const q = pk(k);
    if (k <= a) left += q;
    if (k >= a) right += q;
    if (q <= pa * (1 + 1e-7)) two += q;
  }
  return { p: Math.min(1, tails === 'two' ? two : tails === 'less' ? left : right), pa, left: Math.min(1, left), right: Math.min(1, right) };
}
