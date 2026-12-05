// Item analysis and reliability of a score matrix (right-wrong or rating-scale items). Pure: no DOM access.

import { fail, clamp, sum, mean } from '../core/kit.js';

export const MAX_RESPONDENTS = 500;
export const MAX_ITEMS = 60;

/** One respondent per line, items separated by commas, spaces, tabs or semicolons. */
export function parseMatrix(text, { binary }) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (lines.length < 2) fail('Enter at least 2 respondents, one per line');
  if (lines.length > MAX_RESPONDENTS) fail(`At most ${MAX_RESPONDENTS} respondents (lines)`);
  const rows = lines.map((line, i) => {
    const cells = line.split(/[\s,;]+/).filter(Boolean);
    if (cells.length > MAX_ITEMS) fail(`Line ${i + 1}: at most ${MAX_ITEMS} items per respondent`);
    return cells.map((c, j) => {
      const x = Number(c.replace('−', '-'));
      if (!Number.isFinite(x)) fail(`Line ${i + 1}, item ${j + 1}: "${c.slice(0, 12)}" is not a number`);
      if (binary && x !== 0 && x !== 1) fail(`Line ${i + 1}, item ${j + 1}: right-wrong data must be 1 (right) or 0 (wrong)`);
      return x;
    });
  });
  rows.forEach((r, i) => { if (r.length !== rows[0].length) fail(`Line ${i + 1} has ${r.length} items but line 1 has ${rows[0].length}`); });
  if (rows[0].length < 2) fail('Enter at least 2 items per respondent');
  return rows;
}

/** Deviations from the mean, their sum of squares, and whether the variable is constant. */
const centred = (xs) => {
  const m = mean(xs);
  const d = xs.map((x) => x - m);
  return { d, ss: sum(d.map((v) => v * v)), flat: xs.every((x) => Math.abs(x - m) <= 1e-12 * Math.max(1, Math.abs(m))) };
};
/** Pearson r, or null when either variable is constant. */
const corr = (a, b) => (a.flat || b.flat ? null : sum(a.d.map((v, i) => v * b.d[i])) / Math.sqrt(a.ss * b.ss));
const orNull = (v, ok) => (ok ? v : null);

/** Weights (summing to g) for the g highest totals (dir = 1) or g lowest (dir = −1); respondents tied at the edge share its last places equally. */
function groupWeights(totals, g, dir) {
  const edge = [...totals].sort((a, b) => dir * (b - a))[g - 1];
  const inside = totals.filter((t) => dir * (t - edge) > 0).length;
  const share = (g - inside) / totals.filter((t) => t === edge).length;
  return totals.map((t) => (dir * (t - edge) > 0 ? 1 : t === edge ? share : 0));
}

/** Weighted mean score of one item over a group. */
const groupMean = (col, weights) => sum(col.map((x, i) => x * weights[i])) / sum(weights);

/**
 * Item statistics and test reliability.
 * Alpha = k/(k−1) · (1 − Σ item variances / variance of totals); for 0/1 items it is KR-20 (Σ pq).
 * An item's discrimination D compares the top and bottom `groupPct` of respondents by total score.
 */
export function analyse(rows, { groupPct }) {
  const n = rows.length;
  const k = rows[0].length;
  const cols = Array.from({ length: k }, (_, j) => rows.map((r) => r[j]));
  const totals = rows.map(sum);
  const T = centred(totals);
  if (T.flat) fail('Every respondent has the same total score, so reliability cannot be calculated');
  const varT = T.ss / n;
  const C = cols.map(centred);
  const itemVar = C.map((c) => c.ss / n);
  const alpha = (k / (k - 1)) * (1 - sum(itemVar) / varT);

  const rests = cols.map((col) => centred(totals.map((t, i) => t - col[i])));
  const rIt = C.map((c, j) => corr(c, rests[j]));
  const alphaDeleted = C.map((_, j) => orNull(((k - 1) / (k - 2)) * (1 - (sum(itemVar) - itemVar[j]) / (rests[j].ss / n)), k > 2 && !rests[j].flat));

  const varying = C.map((c, j) => j).filter((j) => !C[j].flat);
  const pairs = [];
  for (let a = 0; a < varying.length; a++) for (let b = a + 1; b < varying.length; b++) pairs.push(corr(C[varying[a]], C[varying[b]]));
  const meanR = orNull(mean(pairs), pairs.length > 0);
  const kv = varying.length;
  const alphaStd = orNull((kv * meanR) / (1 + (kv - 1) * meanR), meanR != null && 1 + (kv - 1) * meanR > 0);

  const half = (parity) => centred(rows.map((r) => sum(r.filter((_, j) => j % 2 === parity))));
  const rHalf = corr(half(0), half(1));
  const spearmanBrown = orNull((2 * rHalf) / (1 + rHalf), rHalf != null && rHalf > -1 + 1e-9);

  const sd = Math.sqrt(T.ss / (n - 1));
  const sem = sd * Math.sqrt(Math.max(0, 1 - alpha));

  const g = clamp(Math.round((n * groupPct) / 100), 1, Math.floor(n / 2));
  const upper = groupWeights(totals, g, 1);
  const lower = groupWeights(totals, g, -1);

  const items = cols.map((col, j) => ({
    mean: mean(col),
    sd: Math.sqrt(C[j].ss / (n - 1)),
    D: groupMean(col, upper) - groupMean(col, lower),
    rIt: rIt[j],
    alphaDeleted: alphaDeleted[j],
  }));
  return { n, k, groupSize: g, meanTotal: mean(totals), sd, alpha, alphaStd, meanR, rHalf, spearmanBrown, sem, items };
}

const rounded = (v) => Math.round(v * 1e6) / 1e6;

/** Rule-of-thumb remark for a right-wrong item: difficulty p, then discrimination D (Ebel and Frisbie). */
export function rightWrongRemark(p, D) {
  const d = rounded(D);
  const hard = p > 0.8 ? 'Too easy' : p < 0.2 ? 'Too hard' : 'Fair difficulty';
  const disc = d >= 0.4 ? 'very good' : d >= 0.3 ? 'good' : d >= 0.2 ? 'marginal' : d < 0 ? 'negative, check the key' : 'poor';
  return `${hard}; discrimination ${disc}`;
}

/** Remark for a rating-scale item from its corrected item–total correlation. */
export function ratingRemark(r) {
  if (r == null) return 'No variation: everyone gave the same rating';
  const v = rounded(r);
  return `Item–total r ${v >= 0.4 ? 'strong' : v >= 0.3 ? 'good' : v >= 0.2 ? 'fair' : v < 0 ? 'negative: reverse-score or drop' : 'weak'}`;
}
