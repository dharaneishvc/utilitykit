import { fail } from '../core/kit.js';
import { N, T, TA, S } from '../lib/inputs.js';
import { fnOf } from '../lib/math-expr.js';
import { fnum, parseMatrix } from '../lib/math-num.js';
import { derivativeOf, solidOfRevolution } from '../lib/math-revolution.js';
import { parseVector, vectorText, subspaces } from '../lib/math-subspace.js';

const SUB = ['₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈'];
const basisText = (vectors) => (vectors.length ? vectors.map(vectorText).join(', ') : '{0}: only the zero vector');
const columnList = (cols) => (cols.length ? cols.map((j) => j + 1).join(', ') : 'none');

export default [
  {
    id: 'solid-of-revolution', name: 'Volume, surface area and arc length of a curve (numeric)', type: 'calc', group: 'Calculus',
    desc: 'Volume and surface area of a solid of revolution and the arc length of y = f(x), by numerical integration.',
    keywords: ['volume of revolution', 'solid of revolution', 'surface area of revolution', 'arc length of a curve', 'disc method', 'shell method', 'washer method', 'length of a curve', 'application of integrals', 'class 12 maths', 'b.sc calculus', 'btech maths'],
    inputs: [
      T('f', 'f(x)', 'sqrt(x)', { maxLength: 200, help: 'An expression in x, such as sqrt(x), x^2 + 1, sin(x) or exp(-x)' }),
      N('a', 'Lower limit a', 0, { min: -1e6, max: 1e6 }),
      N('b', 'Upper limit b', 4, { min: -1e6, max: 1e6 }),
      S('axis', 'Axis of revolution', [['x', 'x-axis (y = 0)'], ['y', 'y-axis (x = 0)'], ['hline', 'Line y = k'], ['vline', 'Line x = k']]),
      N('k', 'k for the lines y = k and x = k', 0, { min: -1e6, max: 1e6 }),
      T('g', 'Inner curve g(x), optional', '', { required: false, maxLength: 200, help: 'The region lies between f and g; leave blank for the x-axis (y = 0). A washer needs g.' }),
    ],
    compute({ f, a, b, axis, k, g }) {
      if (!(a < b)) fail('Lower limit a must be less than upper limit b');
      const horizontal = axis === 'x' || axis === 'hline';
      const line = axis === 'x' || axis === 'y' ? 0 : k;
      const r = solidOfRevolution({ f: fnOf(f), df: derivativeOf(f), g: g.trim() ? fnOf(g) : undefined, a, b, horizontal, k: line });
      const range = `from ${fnum(a)} to ${fnum(b)}`;
      return [
        {
          label: 'Volume of the solid of revolution', value: r.volume, unit: 'cubic units',
          hint: horizontal ? `Disc/washer method: V = π ∫ (R² − r²) dx ${range}, R and r measured from the axis` : `Cylindrical shells: V = 2π ∫ |x − k|·|f(x) − g(x)| dx ${range}`,
        },
        {
          label: 'Lateral surface area of the curve y = f(x)', value: r.surface, unit: 'square units',
          hint: `S = 2π ∫ ${horizontal ? '|f(x) − k|' : '|x − k|'}·√(1 + f′(x)²) dx ${range}`,
        },
        { label: 'Arc length of f on [a, b]', value: r.length, unit: 'units', hint: `L = ∫ √(1 + f′(x)²) dx ${range}` },
        { label: 'Axis of revolution', value: `${horizontal ? 'y' : 'x'} = ${fnum(line)}` },
        r.err > 1e-6 && { label: 'Warning', value: 'Accuracy is limited: the curve may be singular or oscillate strongly' },
      ];
    },
    formula: 'Disc/washer about y = k: V = π ∫ (R² − r²) dx, R = |f − k|, r = |g − k| (g = 0 when blank)\nShells about x = k: V = 2π ∫ |x − k|·|f − g| dx\nSurface of the curve: S = 2π ∫ (distance to the axis)·√(1 + f′²) dx;  arc length: L = ∫ √(1 + f′²) dx\nIntegrals use adaptive Gauss–Kronrod quadrature with an exact derivative f′.',
    note: 'Trig functions use radians. A vertical axis x = k must not cut through the region (choose k ≤ a or k ≥ b). Surface area is for the curve y = f(x) only, not the ends or the inner curve.',
  },
  {
    id: 'null-column-space', name: 'Null space, column space and rank–nullity', type: 'calc', group: 'Linear algebra',
    desc: 'Bases for the column, row and null spaces of a matrix, with the rank–nullity check and the solution of Ax = b.',
    keywords: ['null space', 'kernel of a matrix', 'column space', 'row space', 'basis', 'rank nullity theorem', 'homogeneous system', 'linearly independent', 'aavyuh', 'dimension of subspace', 'linear algebra', 'm.sc mathematics'],
    inputs: [
      TA('matrix', 'Matrix A (one row per line)', '1 2 1 0\n2 4 3 1\n3 6 4 1', { maxLength: 2000, help: 'Up to 8 × 8. Entries can be integers, decimals or fractions such as 3/4.' }),
      T('b', 'Right-hand side b (optional)', '1 3 4', { required: false, maxLength: 200, help: 'One entry per row of A, to solve Ax = b' }),
    ],
    compute({ matrix, b }) {
      const A = parseMatrix(matrix, 'Matrix', 8);
      const [m, n] = [A.length, A[0].length];
      const s = subspaces(A, b.trim() ? parseVector(b, m, 'b') : null);
      const nullity = n - s.rank;
      const solved = s.augmented && s.consistent;
      return {
        rows: [
          { label: 'Rank', value: s.rank, fmt: 'int' },
          { label: 'Nullity (dimension of the null space)', value: nullity, fmt: 'int' },
          { label: 'Rank + nullity = number of columns', value: `${s.rank} + ${nullity} = ${n} ✓` },
          { label: 'Pivot columns', value: columnList(s.pivots) },
          { label: 'Free columns', value: columnList(s.free) },
          { label: 'Column space basis (pivot columns of A)', value: basisText(s.column) },
          { label: 'Row space basis (non-zero rows of the RREF)', value: basisText(s.row) },
          { label: 'Null space basis (special solutions)', value: basisText(s.null) },
          { label: 'Left null space dimension (m − rank)', value: m - s.rank, fmt: 'int' },
          s.augmented && { label: 'Ax = b', value: s.consistent ? (nullity ? 'Consistent: infinitely many solutions' : 'Consistent: a unique solution') : 'Inconsistent: b is not in the column space, so there is no solution' },
          solved && { label: 'General solution', value: `x = ${vectorText(s.particular)}${s.null.map((v, i) => ` + t${SUB[i]}·${vectorText(v)}`).join('')}` },
        ],
        table: {
          head: [...A[0].map((_, j) => `C${j + 1}`), ...(s.augmented ? ['b'] : [])],
          rows: (s.augmented ?? s.rref).map((row) => row.map(String)),
          caption: s.augmented ? 'Reduced row echelon form of [A | b]' : 'Reduced row echelon form of A',
        },
      };
    },
    formula: 'Row-reduce A to its RREF. Pivot columns of A form a basis of the column space; non-zero RREF rows form a basis of the row space.\nEach free column gives a null-space vector (set that free variable to 1, the other free variables to 0).\nRank–nullity theorem: rank + nullity = number of columns.\nAx = b is solvable when b has no pivot in the augmented column; x = particular solution + any null-space combination.',
    note: 'All arithmetic uses exact fractions.',
  },
];
