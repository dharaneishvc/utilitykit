import { N, S } from '../lib/inputs.js';
import { evaluate } from '../lib/engmath-special.js';

const sig10 = (v) => Number(v.toPrecision(10)) + 0;

export default [
  {
    id: 'special-functions', name: 'Gamma, beta and error function calculator', type: 'calc', group: 'Numerical calculus',
    desc: 'Gamma, log-gamma, digamma, beta, incomplete gamma, error function and inverse error function.',
    keywords: ['gamma function', 'beta function', 'beta gamma function', 'error function', 'erf', 'factorial of a fraction', 'gamma of 0.5', 'incomplete gamma', 'digamma', 'special functions', 'b.sc maths', 'btech engineering mathematics'],
    inputs: [
      S('fn', 'Function', [
        ['gamma', 'Γ(x) gamma'], ['lngamma', 'ln Γ(x) log-gamma'], ['digamma', 'ψ(x) digamma'], ['beta', 'B(a, b) beta'],
        ['erf', 'erf(x) error function'], ['erfc', 'erfc(x) complementary error function'], ['erfinv', 'erf⁻¹(p) inverse error function'],
        ['gammap', 'P(a, x) lower incomplete gamma'], ['gammaq', 'Q(a, x) upper incomplete gamma'],
      ]),
      N('x', 'x', 5.5, { min: -1e9, max: 1e9, help: 'Used by Γ, ln Γ, ψ, erf, erfc, P and Q. For erf⁻¹ enter p here (between −1 and 1).' }),
      N('a', 'a', 2.5, { gt: 0, max: 1e6, help: 'Used by B(a, b), P(a, x) and Q(a, x).' }),
      N('b', 'b', 1.5, { gt: 0, max: 1e6, help: 'Used by B(a, b) only.' }),
    ],
    compute(values) {
      const r = evaluate(values.fn, values);
      return {
        rows: [
          { label: r.label, value: sig10(r.value) },
          { label: 'Identity used', value: r.identity },
          ...r.rows.map((row) => ({ ...row, value: sig10(row.value) })),
        ],
        note: r.note || undefined,
      };
    },
    formula: 'Γ(x) = ∫₀^∞ t^(x−1) e^(−t) dt;  Γ(n + 1) = n!;  Γ(½) = √π;  Γ(x)Γ(1 − x) = π / sin(πx)\nB(a, b) = Γ(a)Γ(b) / Γ(a + b);  ψ(x) = Γ′(x) / Γ(x)\nerf(x) = (2/√π) ∫₀ˣ e^(−t²) dt = P(½, x²);  erfc = 1 − erf\nP(a, x) = γ(a, x) / Γ(a) = (1/Γ(a)) ∫₀ˣ t^(a−1) e^(−t) dt;  Q = 1 − P',
    note: 'Values are rounded to 10 significant figures. Γ(x) overflows above x ≈ 171.6; use ln Γ(x) for larger x.',
  },
];
