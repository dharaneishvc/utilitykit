// One-way ANOVA post-hoc comparisons (Tukey–Kramer, Fisher LSD, Bonferroni) and balanced two-way ANOVA with replication.
// Pure: no DOM access.
import { fail, sum, mean, parseList } from '../core/kit.js';
import { fSf, tInv, tTwoTail } from './stats-dist.js';
import { studentizedRange } from './stats-tukey.js';
import { ss, lines, clip } from './stats-summary.js';

const MAX_GROUPS = 20;
const MAX_LEVELS = 10;

/** Parse lines like "Control: 12.1, 11.8, 12.5" (the name is optional) into [{ name, values }]. */
export function parseGroups(text) {
  const groups = lines(text).map((line, i) => {
    const colon = line.indexOf(':');
    const name = (colon < 0 ? '' : line.slice(0, colon).trim()) || `Group ${i + 1}`;
    return { name, values: parseList(colon < 0 ? line : line.slice(colon + 1), { label: clip(name) }) };
  });
  if (groups.length < 2) fail('Enter at least 2 groups, one per line, such as "Control: 12.1, 11.8, 12.5"');
  if (groups.length > MAX_GROUPS) fail(`At most ${MAX_GROUPS} groups`);
  if (new Set(groups.map((g) => g.name)).size < groups.length) fail('Group names must all be different');
  return groups;
}

// A pairwise test: the SE factor applied to √(MSE(1/nᵢ + 1/nⱼ)), the critical statistic and the adjusted p-value of a statistic.
const TESTS = {
  tukey(k, dfE, alpha) {
    const range = studentizedRange(k, dfE);
    return { stat: 'q', factor: Math.SQRT1_2, crit: range.quantile(1 - alpha), p: range.sf };
  },
  lsd: (k, dfE, alpha) => ({ stat: 't', factor: 1, crit: -tInv(alpha / 2, dfE), p: (t) => tTwoTail(t, dfE) }),
  bonferroni(k, dfE, alpha) {
    const m = (k * (k - 1)) / 2;
    return { stat: 't', factor: 1, crit: -tInv(alpha / (2 * m), dfE), p: (t) => Math.min(1, m * tTwoTail(t, dfE)) };
  },
};

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const letter = (i) => LETTERS[i % 26].repeat(1 + Math.floor(i / 26));

/**
 * Compact letter display by insert-and-absorb. Items 0…n−1 are ordered best first and differ(a, b) marks a
 * significant pair; items sharing a letter are not significantly different. Returns one letter string per item.
 */
export function letterGroups(n, differ) {
  let cols = [new Set(Array.from({ length: n }, (_, i) => i))];
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      if (!differ(a, b)) continue;
      cols = cols.flatMap((c) => (c.has(a) && c.has(b) ? [new Set([...c].filter((x) => x !== a)), new Set([...c].filter((x) => x !== b))] : [c]));
      cols = cols.filter((c, i) => !cols.some((d, j) => j !== i && d.size >= c.size && [...c].every((x) => d.has(x)) && (d.size > c.size || j < i)));
    }
  }
  const sorted = cols.map((c) => [...c].sort((x, y) => x - y)).sort((p, q) => {
    const i = p.findIndex((x, at) => x !== q[at]);
    return i >= 0 && i < q.length ? p[i] - q[i] : p.length - q.length;
  });
  return Array.from({ length: n }, (_, item) => sorted.map((c, idx) => (c.includes(item) ? letter(idx) : '')).join(''));
}

/**
 * One-way ANOVA summary plus every pairwise comparison by `kind` (tukey | lsd | bonferroni) at level alpha.
 * Each pair has the mean difference, test statistic, adjusted p-value and the smallest significant difference.
 */
export function postHoc(groups, kind, alpha) {
  const k = groups.length, sizes = groups.map((g) => g.values.length), N = sum(sizes), dfE = N - k;
  if (dfE < 1) fail('The error variance needs more observations than groups (N − k ≥ 1)');
  const means = groups.map((g) => mean(g.values)), sse = sum(groups.map((g) => ss(g.values)));
  if (!(sse > 0)) fail('There is no variation within the groups, so the error variance is zero');
  const mse = sse / dfE, grand = sum(means.map((m, i) => sizes[i] * m)) / N;
  const ssb = sum(means.map((m, i) => sizes[i] * (m - grand) ** 2)), F = ssb / (k - 1) / mse;
  const test = TESTS[kind](k, dfE, alpha);
  const pairs = [], differ = Array.from({ length: k }, () => new Array(k).fill(false));
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const diff = means[i] - means[j], se = test.factor * Math.sqrt(mse * (1 / sizes[i] + 1 / sizes[j])), stat = Math.abs(diff) / se, p = test.p(stat);
      pairs.push({ i, j, diff, stat, p, crit: test.crit * se, significant: p < alpha });
      differ[i][j] = differ[j][i] = p < alpha;
    }
  }
  const order = means.map((_, i) => i).sort((a, b) => means[b] - means[a]);
  const byRank = letterGroups(k, (a, b) => differ[order[a]][order[b]]);
  const letters = new Array(k);
  order.forEach((item, rank) => { letters[item] = byRank[rank]; });
  return {
    k, N, dfE, sizes, means, sse, ssb, mse, grand, F, p: fSf(F, k - 1, dfE), stat: test.stat, crit: test.crit,
    cv: grand ? (100 * Math.sqrt(mse)) / Math.abs(grand) : null, pairs, letters, order,
  };
}

/** Parse lines like "V1 | N0: 4.1 4.3 4.0" into the level names and a balanced a × b grid of replicate lists. */
export function parseCells(text) {
  const levelsA = [], levelsB = [], cells = new Map();
  for (const line of lines(text)) {
    const m = /^([^|:]+)\|([^|:]+):(.*)$/.exec(line);
    if (!m || !m[1].trim() || !m[2].trim()) fail(`"${clip(line)}": write each cell as "A level | B level: v1 v2 v3"`);
    const a = m[1].trim(), b = m[2].trim(), key = `${a}\u0000${b}`;
    if (cells.has(key)) fail(`Cell "${clip(a)} | ${clip(b)}" appears twice`);
    if (!levelsA.includes(a)) levelsA.push(a);
    if (!levelsB.includes(b)) levelsB.push(b);
    cells.set(key, parseList(m[3], { label: `${clip(a)} | ${clip(b)}`, min: 2 }));
    if (levelsA.length > MAX_LEVELS || levelsB.length > MAX_LEVELS) fail(`At most ${MAX_LEVELS} levels per factor`);
  }
  if (levelsA.length < 2 || levelsB.length < 2) fail(`Each factor needs at least 2 levels (found ${levelsA.length} for A and ${levelsB.length} for B)`);
  const grid = levelsA.map((a) => levelsB.map((b) => cells.get(`${a}\u0000${b}`)));
  for (const [i, row] of grid.entries()) {
    const j = row.findIndex((c) => !c);
    if (j >= 0) fail(`Cell "${clip(levelsA[i])} | ${clip(levelsB[j])}" is missing: a balanced design needs every combination`);
  }
  const n = grid[0][0].length, odd = grid.flat().findIndex((c) => c.length !== n);
  if (odd >= 0) fail(`Every cell needs the same number of replicates (${n} in the first cell, ${grid.flat()[odd].length} elsewhere)`);
  return { levelsA, levelsB, grid };
}

/** Balanced two-way ANOVA with replication; cells[i][j] lists the n replicates of A level i and B level j. */
export function twoWayReplicated(cells) {
  const a = cells.length, b = cells[0].length, n = cells[0][0].length;
  const cellMeans = cells.map((row) => row.map(mean));
  const rowMeans = cellMeans.map(mean), colMeans = cellMeans[0].map((_, j) => mean(cellMeans.map((r) => r[j])));
  const grand = mean(rowMeans);
  const ssA = b * n * sum(rowMeans.map((m) => (m - grand) ** 2));
  const ssB = a * n * sum(colMeans.map((m) => (m - grand) ** 2));
  const ssAB = n * sum(cellMeans.flatMap((r, i) => r.map((m, j) => (m - rowMeans[i] - colMeans[j] + grand) ** 2)));
  const sse = sum(cells.flat().map(ss)), dfE = a * b * (n - 1), mse = sse / dfE;
  const effect = (source, sumSq, df) => {
    const F = sumSq / df / mse;
    return { source, ss: sumSq, df, ms: sumSq / df, F, p: fSf(F, df, dfE), eta2: sumSq / (sumSq + sse) };
  };
  return {
    a, b, n, grand, cellMeans, rowMeans, colMeans, sse, dfE, mse, sst: ss(cells.flat(2)),
    effects: [effect('A', ssA, a - 1), effect('B', ssB, b - 1), effect('A × B', ssAB, (a - 1) * (b - 1))],
  };
}
