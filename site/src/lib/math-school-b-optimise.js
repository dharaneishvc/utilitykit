// Textbook optimisation problems with closed-form answers (NCERT Class 12 ch. 6, Applications of Derivatives). Pure: no DOM access.

import { fnum } from './math-num.js';

const { PI } = Math;
const SQRT3 = Math.sqrt(3);
const g = (x) => fnum(x, 6).replace(/-/g, '−');

/*
 * One entry per problem. x is the variable, s the given size, and the problem lives on 0 < x < hi(s).
 * f, df and d2f are f(x), f′(x) and f″(x); best(s) is the closed-form optimum x* and value(s) the closed-form optimal value.
 * dims lists the optimal dimensions as [label, value, hint]; steps gives the working with s substituted.
 */
export const PROBLEMS = {
  'open-box': {
    option: 'Open box from a square sheet (maximum volume)',
    kind: 'max', title: 'Maximum volume', fn: 'V', v: 'x', size: 'a', rule: '2a³ ÷ 27',
    hi: (a) => a / 2,
    f: (x, a) => x * (a - 2 * x) ** 2,
    df: (x, a) => (a - 2 * x) * (a - 6 * x),
    d2f: (x, a) => 24 * x - 8 * a,
    best: (a) => a / 6,
    value: (a) => (2 * a ** 3) / 27,
    dims: (a, x) => [
      ['Side of each cut-out square (height of the box)', x, 'x = a ÷ 6'],
      ['Side of the square base', a - 2 * x, 'a − 2x = 2a ÷ 3'],
    ],
    steps: (a, x, d2) => [
      `V(x) = x(${g(a)} − 2x)², 0 < x < ${g(a / 2)}`,
      `V′(x) = (${g(a)} − 2x)(${g(a)} − 6x) = 0, so x = ${g(x)} (x = ${g(a / 2)} gives V = 0)`,
      `V″(x) = 24x − ${g(8 * a)}, so V″(${g(x)}) = ${g(d2)} < 0: a maximum`,
    ],
  },
  'cylinder-in-sphere': {
    option: 'Cylinder of maximum volume in a sphere',
    kind: 'max', title: 'Maximum volume', fn: 'V', v: 'h', size: 'R', rule: '4πR³ ÷ (3√3)',
    hi: (R) => 2 * R,
    f: (h, R) => PI * (R * R - (h * h) / 4) * h,
    df: (h, R) => PI * (R * R - (3 * h * h) / 4),
    d2f: (h) => (-3 * PI * h) / 2,
    best: (R) => (2 * R) / SQRT3,
    value: (R) => (4 * PI * R ** 3) / (3 * SQRT3),
    dims: (R, h) => [
      ['Height of the cylinder', h, 'h = 2R ÷ √3'],
      ['Radius of the cylinder', Math.sqrt(R * R - (h * h) / 4), 'r² = R² − h²/4, so r = R√(2/3)'],
    ],
    steps: (R, h, d2) => [
      `V(h) = πr²h with r² = ${g(R * R)} − h²/4, so V(h) = π(${g(R * R)}h − h³/4), 0 < h < ${g(2 * R)}`,
      `V′(h) = π(${g(R * R)} − 3h²/4) = 0, so h = 2R/√3 = ${g(h)}`,
      `V″(h) = −3πh/2, so V″(${g(h)}) = ${g(d2)} < 0: a maximum`,
    ],
  },
  'cone-in-sphere': {
    option: 'Cone of maximum volume in a sphere',
    kind: 'max', title: 'Maximum volume', fn: 'V', v: 'h', size: 'R', rule: '32πR³ ÷ 81',
    hi: (R) => 2 * R,
    f: (h, R) => (PI / 3) * (2 * R * h * h - h ** 3),
    df: (h, R) => (PI / 3) * (4 * R * h - 3 * h * h),
    d2f: (h, R) => (PI / 3) * (4 * R - 6 * h),
    best: (R) => (4 * R) / 3,
    value: (R) => (32 * PI * R ** 3) / 81,
    dims: (R, h) => [
      ['Height of the cone', h, 'h = 4R ÷ 3'],
      ['Base radius of the cone', Math.sqrt(2 * R * h - h * h), 'r² = 2Rh − h², so r = 2√2R ÷ 3'],
      ['Share of the sphere’s volume', '8/27 (29.63%)', 'V ÷ (4πR³/3)'],
    ],
    steps: (R, h, d2) => [
      `V(h) = (π/3)r²h with r² = 2Rh − h², so V(h) = (π/3)(${g(2 * R)}h² − h³), 0 < h < ${g(2 * R)}`,
      `V′(h) = (π/3)h(${g(4 * R)} − 3h) = 0, so h = 4R/3 = ${g(h)}`,
      `V″(h) = (π/3)(${g(4 * R)} − 6h), so V″(${g(h)}) = ${g(d2)} < 0: a maximum`,
    ],
  },
  'closed-can': {
    option: 'Closed cylinder of minimum surface area for a given volume',
    kind: 'min', title: 'Minimum surface area', fn: 'S', v: 'r', size: 'V', rule: '6π(V ÷ 2π)^(2/3)',
    hi: () => Infinity,
    f: (r, V) => 2 * PI * r * r + (2 * V) / r,
    df: (r, V) => 4 * PI * r - (2 * V) / (r * r),
    d2f: (r, V) => 4 * PI + (4 * V) / r ** 3,
    best: (V) => Math.cbrt(V / (2 * PI)),
    value: (V) => 6 * PI * Math.cbrt(V / (2 * PI)) ** 2,
    dims: (V, r) => [
      ['Radius of the base', r, 'r = (V ÷ 2π)^(1/3)'],
      ['Height', 2 * r, 'h = V ÷ πr² = 2r: the height equals the diameter'],
    ],
    steps: (V, r, d2) => [
      `S(r) = 2πr² + 2V/r = 2πr² + ${g(2 * V)}/r, r > 0`,
      `S′(r) = 4πr − ${g(2 * V)}/r² = 0, so r³ = V/2π and r = ${g(r)}`,
      `S″(r) = 4π + ${g(4 * V)}/r³, so S″(${g(r)}) = ${g(d2)} > 0: a minimum`,
    ],
  },
  'rectangle-in-circle': {
    option: 'Rectangle of maximum area in a circle',
    kind: 'max', title: 'Maximum area', fn: 'A', v: 'x', size: 'R', rule: '2R²',
    hi: (R) => 2 * R,
    f: (x, R) => x * Math.sqrt(4 * R * R - x * x),
    df: (x, R) => (4 * R * R - 2 * x * x) / Math.sqrt(4 * R * R - x * x),
    d2f: (x, R) => (x * (2 * x * x - 12 * R * R)) / (4 * R * R - x * x) ** 1.5,
    best: (R) => R * Math.SQRT2,
    value: (R) => 2 * R * R,
    dims: (R, x) => [
      ['Length', x, 'R√2'],
      ['Breadth', Math.sqrt(4 * R * R - x * x), 'R√2: the rectangle is a square'],
    ],
    steps: (R, x, d2) => [
      `A(x) = x√(${g(4 * R * R)} − x²) (the diagonal is the diameter ${g(2 * R)}), 0 < x < ${g(2 * R)}`,
      `A′(x) = (${g(4 * R * R)} − 2x²)/√(${g(4 * R * R)} − x²) = 0, so x² = 2R² and x = ${g(x)}`,
      `A″(x) = x(2x² − ${g(12 * R * R)})/(${g(4 * R * R)} − x²)^(3/2), so A″(${g(x)}) = ${g(d2)} < 0: a maximum`,
    ],
  },
  'wire-cut': {
    option: 'Wire cut into a circle and a square (minimum total area)',
    kind: 'min', title: 'Minimum total area', fn: 'A', v: 'x', size: 'L', rule: 'L² ÷ (4(π + 4))',
    hi: (L) => L,
    f: (x, L) => (x * x) / (4 * PI) + (L - x) ** 2 / 16,
    df: (x, L) => x / (2 * PI) - (L - x) / 8,
    d2f: () => 1 / (2 * PI) + 1 / 8,
    best: (L) => (PI * L) / (PI + 4),
    value: (L) => (L * L) / (4 * (PI + 4)),
    dims: (L, x) => [
      ['Wire used for the circle', x, 'πL ÷ (π + 4)'],
      ['Radius of the circle', x / (2 * PI), 'L ÷ (2(π + 4))'],
      ['Wire used for the square', L - x, '4L ÷ (π + 4)'],
      ['Side of the square', (L - x) / 4, 'L ÷ (π + 4): equal to the circle’s diameter'],
    ],
    steps: (L, x, d2) => [
      `A(x) = x²/(4π) + (${g(L)} − x)²/16 (circle of circumference x, square of perimeter ${g(L)} − x), 0 ≤ x ≤ ${g(L)}`,
      `A′(x) = x/(2π) − (${g(L)} − x)/8 = 0, so x = πL/(π + 4) = ${g(x)}`,
      `A″(x) = 1/(2π) + 1/8 = ${g(d2)} > 0: a minimum`,
    ],
  },
  'rectangle-perimeter': {
    option: 'Rectangle of maximum area for a given perimeter',
    kind: 'max', title: 'Maximum area', fn: 'A', v: 'x', size: 'P', rule: 'P² ÷ 16',
    hi: (P) => P / 2,
    f: (x, P) => x * (P / 2 - x),
    df: (x, P) => P / 2 - 2 * x,
    d2f: () => -2,
    best: (P) => P / 4,
    value: (P) => (P * P) / 16,
    dims: (P, x) => [
      ['Length', x, 'P ÷ 4'],
      ['Breadth', P / 2 - x, 'P ÷ 4: the rectangle is a square'],
    ],
    steps: (P, x, d2) => [
      `A(x) = x(${g(P / 2)} − x), 0 < x < ${g(P / 2)}`,
      `A′(x) = ${g(P / 2)} − 2x = 0, so x = P/4 = ${g(x)}`,
      `A″(x) = −2, so A″(${g(x)}) = ${g(d2)} < 0: a maximum`,
    ],
  },
};

export const PROBLEM_OPTIONS = Object.entries(PROBLEMS).map(([id, p]) => [id, p.option]);

const MULTIPLES = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5];

/** f and f′ at multiples of the optimum that stay inside the domain, so the sign change of f′ shows the extreme value. */
function scan(p, s, best) {
  const hi = p.hi(s) * (1 - 1e-9);
  const rows = MULTIPLES.map((m) => [m, best * m]).filter(([, x]) => x < hi).map(([m, x]) => {
    const slope = p.df(x, s);
    const what = m === 1 ? (p.kind === 'max' ? 'Maximum' : 'Minimum') : slope > 0 ? 'Increasing' : 'Decreasing';
    return [x, p.f(x, s), m === 1 ? 0 : slope, what];
  });
  return { head: [p.v, `${p.fn}(${p.v})`, `${p.fn}′(${p.v})`, 'Behaviour'], rows, caption: `Scan of ${p.fn}(${p.v}) around ${p.v} = ${g(best)}` };
}

/** The optimum of problem `id` for size `s` with its working: { title, value, hint, dims, steps, table }. */
export function solveProblem(id, s) {
  const p = PROBLEMS[id];
  const x = p.best(s);
  return {
    title: p.title,
    value: p.value(s),
    hint: `${p.rule} with ${p.size} = ${g(s)}`,
    dims: p.dims(s, x),
    steps: p.steps(s, x, p.d2f(x, s)),
    table: scan(p, s, x),
  };
}
