// Translation, reflection, rotation (multiples of 90°) and enlargement of points on the coordinate plane, as x′ = M·(x, y) + t. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { fnum } from './math-num.js';

export const OPS = [
  ['translate', 'Translate by (a, b)'],
  ['x-axis', 'Reflect in the x-axis'],
  ['y-axis', 'Reflect in the y-axis'],
  ['origin', 'Reflect in the origin'],
  ['y=x', 'Reflect in the line y = x'],
  ['y=-x', 'Reflect in the line y = −x'],
  ['x=c', 'Reflect in the line x = c'],
  ['y=c', 'Reflect in the line y = c'],
  ['rotate', 'Rotate about a centre'],
  ['enlarge', 'Enlarge about a centre'],
];

export const ANGLES = [['ccw90', '90° anticlockwise'], ['half', '180°'], ['ccw270', '270° anticlockwise'], ['cw90', '90° clockwise']];

// Rotation matrices (anticlockwise positive): 270° anticlockwise is the same turn as 90° clockwise.
const ROTATIONS = { ccw90: [[0, -1], [1, 0]], half: [[-1, 0], [0, -1]], ccw270: [[0, 1], [-1, 0]], cw90: [[0, 1], [-1, 0]] };
const ANGLE_NAME = Object.fromEntries(ANGLES);
const FIXED = {
  'x-axis': [[[1, 0], [0, -1]], 'Reflection in the x-axis'],
  'y-axis': [[[-1, 0], [0, 1]], 'Reflection in the y-axis'],
  origin: [[[-1, 0], [0, -1]], 'Reflection in the origin'],
  'y=x': [[[0, 1], [1, 0]], 'Reflection in the line y = x'],
  'y=-x': [[[0, -1], [-1, 0]], 'Reflection in the line y = −x'],
};

const num = (v) => fnum(v, 10).replace('-', '−');

/** The transformation `op` as { name, m, t }: (x, y) ↦ m·(x, y) + t. p1 and p2 are a and b, c, or the centre; ang and k apply to rotation and enlargement. */
export function buildTransform(op, { p1 = 0, p2 = 0, ang = 'ccw90', k = 2 } = {}) {
  const centre = `(${num(p1)}, ${num(p2)})`;
  const shift = (m) => [p1 - (m[0][0] * p1 + m[0][1] * p2), p2 - (m[1][0] * p1 + m[1][1] * p2)];
  if (op === 'translate') return { name: `Translation by (${num(p1)}, ${num(p2)})`, m: [[1, 0], [0, 1]], t: [p1, p2] };
  if (FIXED[op]) return { name: FIXED[op][1], m: FIXED[op][0], t: [0, 0] };
  if (op === 'x=c') return { name: `Reflection in the line x = ${num(p1)}`, m: [[-1, 0], [0, 1]], t: [2 * p1, 0] };
  if (op === 'y=c') return { name: `Reflection in the line y = ${num(p1)}`, m: [[1, 0], [0, -1]], t: [0, 2 * p1] };
  if (op === 'rotate') {
    const m = ROTATIONS[ang] ?? fail('Choose a rotation angle');
    return { name: `Rotation through ${ANGLE_NAME[ang]} about ${centre}`, m, t: shift(m) };
  }
  if (op === 'enlarge') {
    if (k === 0) fail('The scale factor cannot be 0: every point would collapse onto the centre');
    const m = [[k, 0], [0, k]];
    return { name: `Enlargement with scale factor ${num(k)} about ${centre}`, m, t: shift(m) };
  }
  return fail('Choose one of the listed transformations');
}

/** Image of the point (x, y); negative zero is returned as 0. */
export function apply({ m, t }, x, y) {
  return [m[0][0] * x + m[0][1] * y + t[0], m[1][0] * x + m[1][1] * y + t[1]].map((v) => (v === 0 ? 0 : v));
}

// c·v + t written the textbook way: "x", "−y", "2x − 1", "6 − x".
function side(c, v, t) {
  const mag = Math.abs(c) === 1 ? v : `${num(Math.abs(c))}${v}`;
  if (c > 0) return t === 0 ? mag : `${mag} ${t > 0 ? '+' : '−'} ${num(Math.abs(t))}`;
  if (c < 0) return t === 0 ? `−${mag}` : t > 0 ? `${num(t)} − ${mag}` : `−${mag} − ${num(Math.abs(t))}`;
  return num(t);
}

/** The rule "(x, y) → (…, …)" with the numbers filled in. */
export function ruleText({ m, t }) {
  const part = (row, shift) => (row[0] ? side(row[0], 'x', shift) : side(row[1], 'y', shift));
  return `(x, y) → (${part(m[0], t[0])}, ${part(m[1], t[1])})`;
}

/** Whether the point maps to itself (up to float noise). */
export function isInvariant(tr, x, y) {
  const [u, v] = apply(tr, x, y);
  const scale = Math.max(1, Math.abs(x), Math.abs(y));
  return Math.abs(u - x) <= 1e-12 * scale && Math.abs(v - y) <= 1e-12 * scale;
}
