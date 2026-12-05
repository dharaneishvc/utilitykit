// Mathematics reference tables: times tables, squares and roots, logarithms, trigonometric values, fractions and calculus.

import { round } from '../core/kit.js';
import { fractionRows, CALCULUS } from '../lib/reference-math.js';

const fixed = (x, dp) => x.toFixed(dp);

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });

export default [
  {
    id: 'multiplication-chart', name: 'Multiplication chart (1–30 × 1–10)', type: 'table', group: 'Arithmetic',
    desc: 'Times tables from 1 to 30, each multiplied by 1 to 10, in one printable chart (pahade).',
    keywords: ['multiplication chart', 'times table', 'pahade', 'tables 1 to 30', 'multiplication grid', 'maths tables'],
    head: ['n', '× 1', '× 2', '× 3', '× 4', '× 5', '× 6', '× 7', '× 8', '× 9', '× 10'],
    rows: () => Array.from({ length: 30 }, (_, i) => [i + 1, ...Array.from({ length: 10 }, (_, j) => (i + 1) * (j + 1))]),
  },

  {
    id: 'squares-cubes-roots', name: 'Squares, cubes and roots (1–100)', type: 'table', group: 'Exponents, roots and logarithms',
    desc: 'Squares, cubes, square roots and cube roots of the numbers 1 to 100.',
    keywords: ['squares', 'cubes', 'square root table', 'cube root table', 'varg', 'ghan', 'vargmool', 'perfect squares'],
    head: ['n', 'n²', 'n³', '√n', '∛n'],
    rows: () => Array.from({ length: 100 }, (_, i) => {
      const n = i + 1;
      return [n, n * n, n ** 3, round(Math.sqrt(n), 6), round(Math.cbrt(n), 6)];
    }),
  },

  {
    id: 'log-table', name: 'Logarithm table (4-figure)', type: 'table', group: 'Exponents, roots and logarithms',
    desc: 'Classic four-figure common logarithm (log₁₀) mantissa table for numbers 1.00 to 9.99.',
    keywords: ['log table', 'logarithm table', 'log10', 'mantissa', 'common log', 'four figure tables', 'clark tables'],
    head: ['N', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
    rows: () => Array.from({ length: 90 }, (_, i) => {
      const n = i + 10;
      return [String(n), ...Array.from({ length: 10 }, (_, c) => String(Math.round((Math.log10((n * 10 + c) / 100)) * 10000)).padStart(4, '0'))];
    }),
    note: 'Row N and column d give the mantissa of log₁₀(N.d / 10) × 10⁴; e.g. log 2.35 = 0.3711. Add the characteristic for the power of ten.',
  },

  {
    id: 'trig-table', name: 'Trigonometric table (0°–90°)', type: 'table', group: 'Trigonometry',
    desc: 'Sine, cosine, tangent, cotangent, secant and cosecant of every whole degree from 0° to 90°.',
    keywords: ['trig table', 'sin cos tan table', 'trigonometry table', 'sine table', 'degrees', 'radians'],
    head: ['Degrees', 'Radians', 'sin', 'cos', 'tan', 'cot', 'sec', 'cosec'],
    rows: () => Array.from({ length: 91 }, (_, d) => {
      const r = (d * Math.PI) / 180;
      const s = d === 180 ? 0 : Math.sin(r);
      const c = d === 90 ? 0 : Math.cos(r);
      const f = (x) => (x === Infinity ? '∞' : fixed(x, 4));
      const div = (a, b) => (b === 0 ? Infinity : a / b);
      return [d, fixed(r, 4), f(s), f(c), f(div(s, c)), f(div(c, s)), f(div(1, c)), f(div(1, s))];
    }),
  },

  table('fraction-percentage-equivalents-table', 'Fraction–percentage equivalents table', 'Fractions and percentages',
    'Fractions 1/2 to 1/30 and common multiples as exact decimals and percentages with recurring digits marked.',
    ['fraction to percentage', 'percent equivalents', 'fraction percentage chart', '1/7 as percent', 'speed maths fractions', 'ssc cgl approximation', 'bank exam percentage table', 'recurring decimals', 'class 6 fractions', 'pratishat', 'bhinn'],
    ['Fraction', 'Decimal', 'Percentage'], fractionRows,
    { formula: 'Percentage = fraction × 100\nDigits in brackets repeat for ever: 0.(3) = 0.333…, 0.1(6) = 0.1666…',
      note: 'Percentages are exact mixed numbers; = marks an exact decimal and ≈ a decimal rounded to 2 places.' }),

  table('calculus-reference-table', 'Derivatives, integrals and series table', 'Calculus',
    'Standard derivatives, indefinite integrals, Maclaurin series and limits for quick lookup.',
    ['table of integrals', 'standard integrals', 'derivative table', 'differentiation formulas', 'maclaurin series list', 'integration formulas', 'taylor series common functions', 'standard limits', 'calculus cheat sheet', 'ncert class 12 maths', 'avakalan samakalan', 'jee calculus formulas'],
    ['Type', 'f(x)', 'Result', 'Conditions'], CALCULUS,
    { note: 'Angles are in radians. C is the constant of integration and R the radius of convergence; series are Maclaurin series (about x = 0). Sources: Stewart, Calculus; NCERT Mathematics, Class 11 and 12.' }),
];
