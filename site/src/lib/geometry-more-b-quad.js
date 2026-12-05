// Name a quadrilateral from its four vertices with the school tests: distances, slopes and diagonal midpoints. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { fnum } from './math-num.js';
import { lengthText, pointText, signedArea, slopeText } from './geometry-more-b-points.js';

const EPS = 1e-9;
const vec = (p, q) => ({ x: q.x - p.x, y: q.y - p.y });
const cross = (u, v) => u.x * v.y - u.y * v.x;
const dot = (u, v) => u.x * v.x + u.y * v.y;
const size2 = (u) => u.x * u.x + u.y * u.y;
const scale = (u, v) => Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
const parallel = (u, v) => Math.abs(cross(u, v)) <= EPS * scale(u, v);
const perpendicular = (u, v) => Math.abs(dot(u, v)) <= EPS * scale(u, v);
const equal = (a, b) => Math.abs(a - b) <= EPS * Math.max(Math.abs(a), Math.abs(b));
const orient = (a, b, c) => Math.sign(cross(vec(a, b), vec(a, c)));
const crosses = (a, b, c, d) => orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
const yes = (b) => (b ? 'Yes' : 'No');

/** Best (most special) name first; "Try every ordering" keeps the ordering whose name comes first. */
export const TYPES = ['Square', 'Rectangle', 'Rhombus', 'Parallelogram', 'Isosceles trapezium', 'Trapezium', 'Kite', 'Irregular quadrilateral'];

function checkShape(P) {
  const span = Math.max(...P.flatMap((p) => P.map((q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)))));
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      if (Math.abs(P[i].x - P[j].x) <= EPS * span && Math.abs(P[i].y - P[j].y) <= EPS * span) fail(`Points ${P[i].label} and ${P[j].label} are the same point`);
    }
  }
  for (const [i, j, k] of [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]) {
    if (parallel(vec(P[i], P[j]), vec(P[i], P[k]))) fail(`Points ${P[i].label}, ${P[j].label} and ${P[k].label} lie on one straight line, so they cannot be vertices of a quadrilateral`);
  }
}

function describe(Q) {
  const L = Q.map((p) => p.label);
  const side = Q.map((p, i) => {
    const v = vec(p, Q[(i + 1) % 4]);
    return { name: L[i] + L[(i + 1) % 4], v, d2: size2(v) };
  });
  const diag = [[0, 2], [1, 3]].map(([i, j]) => {
    const v = vec(Q[i], Q[j]);
    return { name: L[i] + L[j], v, d2: size2(v), mid: { x: (Q[i].x + Q[j].x) / 2, y: (Q[i].y + Q[j].y) / 2 } };
  });
  const span = Math.sqrt(Math.max(...diag.map((d) => d.d2)));
  const par = [parallel(side[0].v, side[2].v), parallel(side[1].v, side[3].v)];
  const t = {
    oppEqual: equal(side[0].d2, side[2].d2) && equal(side[1].d2, side[3].d2),
    allEqual: side.every((s) => equal(s.d2, side[0].d2)),
    diagEqual: equal(diag[0].d2, diag[1].d2),
    diagPerp: perpendicular(diag[0].v, diag[1].v),
    bisect: Math.abs(diag[0].mid.x - diag[1].mid.x) <= EPS * span && Math.abs(diag[0].mid.y - diag[1].mid.y) <= EPS * span,
    right: side.every((s, i) => perpendicular(s.v, side[(i + 1) % 4].v)),
    kiteA: equal(side[0].d2, side[1].d2) && equal(side[2].d2, side[3].d2),
    kiteB: equal(side[1].d2, side[2].d2) && equal(side[3].d2, side[0].d2),
  };
  const pairs = par.filter(Boolean).length;
  const [base, leg] = par[0] ? [[0, 2], [1, 3]] : [[1, 3], [0, 2]];
  let type = 'Irregular quadrilateral';
  if (t.allEqual && t.diagEqual) type = 'Square';
  else if (t.bisect && t.diagEqual) type = 'Rectangle';
  else if (t.allEqual) type = 'Rhombus';
  else if (t.bisect) type = 'Parallelogram';
  else if (pairs === 1) type = equal(side[leg[0]].d2, side[leg[1]].d2) ? 'Isosceles trapezium' : 'Trapezium';
  else if (t.kiteA || t.kiteB) type = 'Kite';
  const len = (s) => lengthText(s.d2);
  const kitePair = t.kiteA ? [0, 1, 2, 3] : [1, 2, 3, 0];
  const reason = {
    Square: `All four sides are equal (${len(side[0])}) and the diagonals are equal (${len(diag[0])})`,
    Rectangle: `The diagonals bisect each other (a parallelogram) and are equal (${len(diag[0])})`,
    Rhombus: `All four sides are equal (${len(side[0])}) but the diagonals ${diag[0].name} = ${len(diag[0])} and ${diag[1].name} = ${len(diag[1])} are unequal`,
    Parallelogram: `The diagonals bisect each other at ${pointText(diag[0].mid.x, diag[0].mid.y)}, but the sides are not all equal and the diagonals are unequal`,
    'Isosceles trapezium': `${side[base[0]].name} ∥ ${side[base[1]].name} (one pair of parallel sides) and the other two sides are equal (${len(side[leg[0]])})`,
    Trapezium: `${side[base[0]].name} ∥ ${side[base[1]].name}: exactly one pair of parallel sides`,
    Kite: `${side[kitePair[0]].name} = ${side[kitePair[1]].name} and ${side[kitePair[2]].name} = ${side[kitePair[3]].name}: two pairs of equal adjacent sides`,
    'Irregular quadrilateral': 'No pair of parallel sides and no two pairs of equal adjacent sides',
  }[type];
  const turns = Q.map((p, i) => Math.sign(cross(side[i].v, side[(i + 1) % 4].v)));
  const pair = (i, j) => `${side[i].name} = ${len(side[i])}, ${side[j].name} = ${len(side[j])}`;
  const tests = [
    ['Opposite sides equal', t.oppEqual, `${pair(0, 2)}; ${pair(1, 3)}`],
    ['Opposite sides parallel', par[0] && par[1], `${side[0].name} ∥ ${side[2].name}: ${yes(par[0])}; ${side[1].name} ∥ ${side[3].name}: ${yes(par[1])}`],
    ['All four sides equal', t.allEqual, side.map(len).join(', ')],
    ['Diagonals equal', t.diagEqual, `${diag[0].name} = ${len(diag[0])}, ${diag[1].name} = ${len(diag[1])}`],
    ['Diagonals perpendicular', t.diagPerp, `${diag[0].name} · ${diag[1].name} = ${fnum(dot(diag[0].v, diag[1].v), 10)} (a dot product of 0 means perpendicular)`],
    ['Diagonals bisect each other', t.bisect, `Midpoint of ${diag[0].name} = ${pointText(diag[0].mid.x, diag[0].mid.y)}; midpoint of ${diag[1].name} = ${pointText(diag[1].mid.x, diag[1].mid.y)}`],
    ['Adjacent sides perpendicular', t.right, side.map((s, i) => `${s.name} ⊥ ${side[(i + 1) % 4].name}: ${yes(perpendicular(s.v, side[(i + 1) % 4].v))}`).join('; ')],
    ['Exactly one pair of parallel sides', pairs === 1, `${side[0].name} ∥ ${side[2].name}: ${yes(par[0])}; ${side[1].name} ∥ ${side[3].name}: ${yes(par[1])}`],
    ['Two pairs of equal adjacent sides', t.kiteA || t.kiteB, `${side[0].name} = ${side[1].name} and ${side[2].name} = ${side[3].name}: ${yes(t.kiteA)}; ${side[1].name} = ${side[2].name} and ${side[3].name} = ${side[0].name}: ${yes(t.kiteB)}`],
  ].map(([name, ok, working]) => [name, yes(ok), working]);
  return {
    type,
    concave: !turns.every((s) => s === turns[0]),
    reason,
    labels: L,
    sides: side.map((s) => ({ name: s.name, text: len(s), slope: slopeText(s.v.x, s.v.y) })),
    diagonals: diag.map((d) => ({ name: d.name, text: len(d), mid: pointText(d.mid.x, d.mid.y) })),
    perimeter: side.reduce((sum, s) => sum + Math.sqrt(s.d2), 0),
    area: Math.abs(signedArea(Q)),
    tests,
  };
}

const ORDERINGS = [[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3]];

/**
 * Classify four points given as [{ label, x, y }]. With order 'ordered' the points must run around the shape;
 * with 'any' the three cyclic orderings are tried and the best-named simple (non-crossing) one is kept.
 */
export function classifyQuadrilateral(points, order = 'ordered') {
  checkShape(points);
  const simple = (order === 'any' ? ORDERINGS : ORDERINGS.slice(0, 1)).filter(([a, b, c, d]) => {
    const [p, q, r, s] = [points[a], points[b], points[c], points[d]];
    return !crosses(p, q, r, s) && !crosses(q, r, s, p);
  });
  if (!simple.length) {
    const [a, b, c, d] = points.map((p) => p.label);
    const [p, q, r, s] = points;
    const pair = crosses(p, q, r, s) ? `${a}${b} and ${c}${d}` : `${b}${c} and ${d}${a}`;
    fail(`The sides ${pair} cross, so the points are not in order around the shape. Reorder them or choose "Try every ordering"`);
  }
  const found = simple.map((o) => ({ ...describe(o.map((i) => points[i])), order: o }));
  return found.reduce((best, f) => (TYPES.indexOf(f.type) < TYPES.indexOf(best.type) ? f : best));
}
