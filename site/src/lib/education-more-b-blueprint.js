// Question paper blueprint: marks per unit and objective, a whole-mark matrix that keeps every total, and the question-type split. Pure: no DOM access.

import { fail, round, sum } from '../core/kit.js';

export const MAX_UNITS = 15;
export const MAX_OBJECTIVES = 8;
export const MAX_TYPES = 12;
const MAX_WEIGHT = 1e6;
const DECIMAL = /^(?:\d+\.?\d*|\.\d+)$/;

const toNumber = (token) => {
  const plain = String(token ?? '').replace(/%$/, '').trim();
  return DECIMAL.test(plain) ? Number(plain) : NaN;
};

/** Fields of every non-blank line, split on commas, semicolons, tabs or pipes. */
function fieldLines(text, label, max, hint) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) fail(`${label}: enter at least one line like "${hint}"`);
  if (lines.length > max) fail(`${label}: at most ${max} lines`);
  return lines.map((line) => line.split(/[,;\t|]/).map((s) => s.trim()));
}

/** Lines of "name, weightage": the last field is the number (a % sign is allowed). */
export function parseWeights(text, { label, max, hint }) {
  return fieldLines(text, label, max, hint).map((f, i) => {
    const weight = toNumber(f[f.length - 1]);
    const name = f.slice(0, -1).filter(Boolean).join(', ');
    if (!name || !(weight <= MAX_WEIGHT)) fail(`${label}, line ${i + 1}: write "${hint}": a name, then the weightage as a number`);
    return { name: name.slice(0, 40), weight };
  });
}

/** Lines of "type, marks each, number of questions". */
export function parseTypes(text) {
  const hint = 'MCQ, 1, 20';
  return fieldLines(text, 'Question types', MAX_TYPES, hint).map((f, i) => {
    const marks = toNumber(f[f.length - 2]);
    const count = toNumber(f[f.length - 1]);
    const name = f.slice(0, -2).filter(Boolean).join(', ');
    if (f.length < 3 || !name || !(marks > 0 && marks <= 1000) || !(count >= 1 && count <= 1000 && Number.isInteger(count))) {
      fail(`Question types, line ${i + 1}: write "type, marks each, number of questions" like "${hint}" (marks above 0, a whole number of questions)`);
    }
    return { name: name.slice(0, 40), marks, count };
  });
}

/** Whole numbers in proportion to `weights` that add up to `total` (largest-remainder method; ties go to the earlier item). */
export function apportion(total, weights) {
  const s = sum(weights);
  const exact = weights.map((w) => (total * w) / s);
  const parts = exact.map(Math.floor);
  const remainder = exact.map((x, i) => Math.round((x - parts[i]) * 1e9)); // rounded so float noise cannot break a tie
  const order = exact.map((_, i) => i).sort((a, b) => remainder[b] - remainder[a] || a - b);
  for (let left = total - sum(parts), k = 0; left > 0; left--, k++) parts[order[k]] += 1;
  return parts;
}

/**
 * Choose the cells that round up. Row i needs needRow[i] of them and column j needs needCol[j]; only a cell with a
 * positive `gain` (its fractional part) may round up. A minimum-cost flow places them where the gain is largest.
 */
function roundUps(needRow, needCol, gain) {
  const m = needRow.length;
  const n = needCol.length;
  const source = m + n;
  const sink = source + 1;
  const arcs = [];
  const link = (from, to, cap, cost) => arcs.push({ from, to, cap, cost }, { from: to, to: from, cap: 0, cost: -cost });
  needRow.forEach((cap, i) => link(source, i, cap, 0));
  needCol.forEach((cap, j) => link(m + j, sink, cap, 0));
  const cellArc = gain.map((row, i) => row.map((g, j) => {
    if (!(g > 0)) return -1;
    link(i, m + j, 1, -g);
    return arcs.length - 2;
  }));
  for (let units = sum(needRow); units > 0; units--) {
    const dist = new Array(sink + 1).fill(Infinity);
    const via = new Array(sink + 1).fill(-1);
    dist[source] = 0;
    for (let pass = 0, moved = true; moved && pass <= sink; pass++) {
      moved = false;
      for (let id = 0; id < arcs.length; id++) {
        const a = arcs[id];
        if (a.cap > 0 && dist[a.from] + a.cost < dist[a.to]) {
          dist[a.to] = dist[a.from] + a.cost;
          via[a.to] = id;
          moved = true;
        }
      }
    }
    if (via[sink] < 0) break; // cannot happen: the fractional parts themselves form a feasible flow
    for (let v = sink; v !== source; v = arcs[via[v]].from) {
      arcs[via[v]].cap -= 1;
      arcs[via[v] ^ 1].cap += 1;
    }
  }
  return cellArc.map((row) => row.map((id) => (id >= 0 && arcs[id].cap === 0 ? 1 : 0)));
}

/**
 * Whole-mark matrix with the given row and column totals (which must add up to the same grand total). Each cell is the
 * floor or the ceiling of its proportional share row × column ÷ total, so no cell is a whole mark away from fair.
 */
export function roundMatrix(rows, cols) {
  const total = sum(rows);
  const base = rows.map((r) => cols.map((c) => Math.floor((r * c) / total)));
  const remainder = rows.map((r) => cols.map((c) => (r * c) % total));
  const needRow = rows.map((r, i) => r - sum(base[i]));
  const needCol = cols.map((c, j) => c - sum(base.map((row) => row[j])));
  const up = roundUps(needRow, needCol, remainder);
  return base.map((row, i) => row.map((x, j) => x + up[i][j]));
}

/** Marks per unit and objective, the matrix and the question-type split. */
export function buildBlueprint({ total, units, objectives, types }) {
  const unitSum = sum(units.map((u) => u.weight));
  const objectiveSum = sum(objectives.map((o) => o.weight));
  if (!(unitSum > 0)) fail('Unit weightages must add up to more than 0');
  if (!(objectiveSum > 0)) fail('Objective weightages must add up to more than 0');
  const unitMarks = apportion(total, units.map((u) => u.weight));
  const objectiveMarks = apportion(total, objectives.map((o) => o.weight));
  const typeMarks = types.map((t) => round(t.marks * t.count, 6));
  return {
    unitSum,
    objectiveSum,
    unitMarks,
    objectiveMarks,
    cells: roundMatrix(unitMarks, objectiveMarks),
    typeMarks,
    typeTotal: round(sum(typeMarks), 6),
    questions: sum(types.map((t) => t.count)),
  };
}
