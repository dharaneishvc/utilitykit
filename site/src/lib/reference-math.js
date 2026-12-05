// Fraction ↔ decimal ↔ percentage equivalents (exact) and the calculus lookup table. Pure data, no DOM.

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** n/d as a decimal with the repeating digits in brackets: 1/8 → "0.125", 1/6 → "0.1(6)", 1/7 → "0.(142857)". */
export function recurring(n, d) {
  let r = n % d;
  const digits = [];
  const seen = new Map();
  while (r && !seen.has(r)) {
    seen.set(r, digits.length);
    r *= 10;
    digits.push(Math.floor(r / d));
    r %= d;
  }
  const at = r ? seen.get(r) : digits.length;
  return `${Math.floor(n / d)}.${digits.slice(0, at).join('')}${r ? `(${digits.slice(at).join('')})` : ''}`;
}

/** n/d as an exact percentage: 1/7 → "14 2/7 % ≈ 14.29%", 1/8 → "12 1/2 % = 12.5%", 1/2 → "50 %". */
export function percent(n, d) {
  const num = 100 * n;
  const whole = Math.floor(num / d);
  const rem = num % d;
  if (!rem) return `${whole} %`;
  const g = gcd(rem, d);
  const exact = recurring(num, d);
  const tail = exact.includes('(') ? `≈ ${(num / d).toFixed(2)}` : `= ${exact}`;
  return `${whole} ${rem / g}/${d / g} % ${tail}%`;
}

// Denominators listed with every proper fraction in lowest terms; the others (13 to 30) as 1/d only.
const FULL = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16]);

/** Rows [fraction, decimal, percentage] for 1/2 … 1/30 and the common multiples, ordered by denominator. */
export function fractionRows() {
  const rows = [];
  for (let d = 2; d <= 30; d++) {
    for (let n = 1; n < (FULL.has(d) ? d : 2); n++) {
      if (gcd(n, d) === 1) rows.push([`${n}/${d}`, recurring(n, d), percent(n, d)]);
    }
  }
  return rows;
}

/** Type | f(x) | result | conditions. Angles in radians; C is the constant of integration; R is the radius of convergence. */
export const CALCULUS = [
  ['Derivative', 'c (constant)', '0', ''],
  ['Derivative', 'xⁿ', 'n xⁿ⁻¹', 'x > 0 (any x if n is a non-negative integer)'],
  ['Derivative', '√x', '1/(2√x)', 'x > 0'],
  ['Derivative', '1/x', '−1/x²', 'x ≠ 0'],
  ['Derivative', 'eˣ', 'eˣ', ''],
  ['Derivative', 'aˣ', 'aˣ ln a', 'a > 0'],
  ['Derivative', 'xˣ', 'xˣ (1 + ln x)', 'x > 0'],
  ['Derivative', 'ln x', '1/x', 'x > 0'],
  ['Derivative', 'ln|x|', '1/x', 'x ≠ 0'],
  ['Derivative', 'logₐx', '1/(x ln a)', 'x > 0, a > 0, a ≠ 1'],
  ['Derivative', 'sin x', 'cos x', ''],
  ['Derivative', 'cos x', '−sin x', ''],
  ['Derivative', 'tan x', 'sec²x', 'x ≠ (2k + 1)π/2'],
  ['Derivative', 'cot x', '−cosec²x', 'x ≠ kπ'],
  ['Derivative', 'sec x', 'sec x tan x', 'x ≠ (2k + 1)π/2'],
  ['Derivative', 'cosec x (csc x)', '−cosec x cot x', 'x ≠ kπ'],
  ['Derivative', 'sin⁻¹x (arcsin x)', '1/√(1 − x²)', '|x| < 1'],
  ['Derivative', 'cos⁻¹x (arccos x)', '−1/√(1 − x²)', '|x| < 1'],
  ['Derivative', 'tan⁻¹x (arctan x)', '1/(1 + x²)', ''],
  ['Derivative', 'cot⁻¹x (arccot x)', '−1/(1 + x²)', ''],
  ['Derivative', 'sec⁻¹x (arcsec x)', '1/(|x|√(x² − 1))', '|x| > 1'],
  ['Derivative', 'cosec⁻¹x (arccsc x)', '−1/(|x|√(x² − 1))', '|x| > 1'],
  ['Derivative', 'sinh x', 'cosh x', ''],
  ['Derivative', 'cosh x', 'sinh x', ''],
  ['Derivative', 'tanh x', 'sech²x', ''],
  ['Derivative', 'sinh⁻¹x (arsinh x)', '1/√(x² + 1)', ''],
  ['Derivative', 'cosh⁻¹x (arcosh x)', '1/√(x² − 1)', 'x > 1'],
  ['Derivative', 'tanh⁻¹x (artanh x)', '1/(1 − x²)', '|x| < 1'],
  ['Derivative rule', 'u ± v', 'u′ ± v′', ''],
  ['Derivative rule', 'c·u', 'c·u′', 'c is a constant'],
  ['Derivative rule', 'u·v', 'u′v + uv′', 'Product rule'],
  ['Derivative rule', 'u/v', '(u′v − uv′)/v²', 'Quotient rule; v ≠ 0'],
  ['Derivative rule', 'f(g(x))', 'f′(g(x))·g′(x)', 'Chain rule'],
  ['Derivative rule', 'x = x(t), y = y(t)', 'dy/dx = (dy/dt)/(dx/dt)', 'Parametric form; dx/dt ≠ 0'],
  ['Integral', 'xⁿ', 'xⁿ⁺¹/(n + 1) + C', 'n ≠ −1'],
  ['Integral', '1/x', 'ln|x| + C', 'x ≠ 0'],
  ['Integral', 'eˣ', 'eˣ + C', ''],
  ['Integral', 'aˣ', 'aˣ/ln a + C', 'a > 0, a ≠ 1'],
  ['Integral', 'ln x', 'x ln x − x + C', 'x > 0'],
  ['Integral', 'sin x', '−cos x + C', ''],
  ['Integral', 'cos x', 'sin x + C', ''],
  ['Integral', 'tan x', '−ln|cos x| + C = ln|sec x| + C', 'x ≠ (2k + 1)π/2'],
  ['Integral', 'cot x', 'ln|sin x| + C', 'x ≠ kπ'],
  ['Integral', 'sec x', 'ln|sec x + tan x| + C', ''],
  ['Integral', 'cosec x', 'ln|cosec x − cot x| + C = −ln|cosec x + cot x| + C', 'x ≠ kπ'],
  ['Integral', 'sec²x', 'tan x + C', ''],
  ['Integral', 'cosec²x', '−cot x + C', ''],
  ['Integral', 'sec x tan x', 'sec x + C', ''],
  ['Integral', 'cosec x cot x', '−cosec x + C', ''],
  ['Integral', 'sin²x', 'x/2 − sin 2x/4 + C', ''],
  ['Integral', 'cos²x', 'x/2 + sin 2x/4 + C', ''],
  ['Integral', 'tan²x', 'tan x − x + C', ''],
  ['Integral', 'sec³x', '½ sec x tan x + ½ ln|sec x + tan x| + C', ''],
  ['Integral', 'sinh x', 'cosh x + C', ''],
  ['Integral', 'cosh x', 'sinh x + C', ''],
  ['Integral', 'sech²x', 'tanh x + C', ''],
  ['Integral', '1/(ax + b)', '(1/a) ln|ax + b| + C', 'a ≠ 0'],
  ['Integral', '(ax + b)ⁿ', '(ax + b)ⁿ⁺¹/[a(n + 1)] + C', 'a ≠ 0, n ≠ −1'],
  ['Integral', '1/(x² + a²)', '(1/a) tan⁻¹(x/a) + C', 'a ≠ 0'],
  ['Integral', '1/(x² − a²)', '(1/2a) ln|(x − a)/(x + a)| + C', 'x ≠ ±a'],
  ['Integral', '1/(a² − x²)', '(1/2a) ln|(a + x)/(a − x)| + C', 'x ≠ ±a'],
  ['Integral', '1/√(a² − x²)', 'sin⁻¹(x/a) + C', '|x| < a, a > 0'],
  ['Integral', '1/√(x² + a²)', 'ln|x + √(x² + a²)| + C', ''],
  ['Integral', '1/√(x² − a²)', 'ln|x + √(x² − a²)| + C', '|x| > a'],
  ['Integral', '1/(x√(x² − a²))', '(1/a) sec⁻¹(|x|/a) + C', '|x| > a > 0'],
  ['Integral', '√(a² − x²)', '(x/2)√(a² − x²) + (a²/2) sin⁻¹(x/a) + C', '|x| ≤ a, a > 0'],
  ['Integral', '√(x² + a²)', '(x/2)√(x² + a²) + (a²/2) ln|x + √(x² + a²)| + C', ''],
  ['Integral', '√(x² − a²)', '(x/2)√(x² − a²) − (a²/2) ln|x + √(x² − a²)| + C', '|x| ≥ a'],
  ['Integral', 'eᵃˣ sin bx', 'eᵃˣ (a sin bx − b cos bx)/(a² + b²) + C', 'a² + b² ≠ 0'],
  ['Integral', 'eᵃˣ cos bx', 'eᵃˣ (a cos bx + b sin bx)/(a² + b²) + C', 'a² + b² ≠ 0'],
  ['Integral', 'x eˣ', '(x − 1) eˣ + C', ''],
  ['Integral', 'x sin x', 'sin x − x cos x + C', ''],
  ['Integral', 'x cos x', 'cos x + x sin x + C', ''],
  ['Integral', 'sin⁻¹x', 'x sin⁻¹x + √(1 − x²) + C', '|x| ≤ 1'],
  ['Integral', 'tan⁻¹x', 'x tan⁻¹x − ½ ln(1 + x²) + C', ''],
  ['Integral', 'f′(x)/f(x)', 'ln|f(x)| + C', 'f(x) ≠ 0'],
  ['Integral', 'eˣ [f(x) + f′(x)]', 'eˣ f(x) + C', ''],
  ['Integral rule', 'u·v′', 'uv − ∫u′v dx', 'Integration by parts'],
  ['Integral rule', 'f(g(x))·g′(x)', '∫f(u) du with u = g(x)', 'Substitution'],
  ['Integral rule', '∫ₐᵇ f(x) dx', 'F(b) − F(a)', 'F′ = f (fundamental theorem)'],
  ['Integral rule', '∫₋ₐᵃ f(x) dx', '2∫₀ᵃ f(x) dx, or 0', '2∫₀ᵃ if f is even; 0 if f is odd'],
  ['Integral rule', '∫₀ᵃ f(x) dx', '∫₀ᵃ f(a − x) dx', 'Reflection property'],
  ['Series', 'eˣ', '1 + x + x²/2! + x³/3! + … = Σ xⁿ/n!', 'All x (R = ∞)'],
  ['Series', 'sin x', 'x − x³/3! + x⁵/5! − … = Σ (−1)ⁿ x²ⁿ⁺¹/(2n + 1)!', 'All x (R = ∞)'],
  ['Series', 'cos x', '1 − x²/2! + x⁴/4! − … = Σ (−1)ⁿ x²ⁿ/(2n)!', 'All x (R = ∞)'],
  ['Series', 'sinh x', 'x + x³/3! + x⁵/5! + …', 'All x (R = ∞)'],
  ['Series', 'cosh x', '1 + x²/2! + x⁴/4! + …', 'All x (R = ∞)'],
  ['Series', 'tan x', 'x + x³/3 + 2x⁵/15 + 17x⁷/315 + …', '|x| < π/2'],
  ['Series', 'ln(1 + x)', 'x − x²/2 + x³/3 − … = Σ (−1)ⁿ⁺¹ xⁿ/n', '−1 < x ≤ 1 (R = 1)'],
  ['Series', 'ln(1 − x)', '−x − x²/2 − x³/3 − …', '−1 ≤ x < 1 (R = 1)'],
  ['Series', 'ln[(1 + x)/(1 − x)]', '2(x + x³/3 + x⁵/5 + …)', '|x| < 1 (R = 1)'],
  ['Series', 'tan⁻¹x (arctan x)', 'x − x³/3 + x⁵/5 − … = Σ (−1)ⁿ x²ⁿ⁺¹/(2n + 1)', '|x| ≤ 1 (R = 1)'],
  ['Series', 'sin⁻¹x (arcsin x)', 'x + x³/6 + 3x⁵/40 + 5x⁷/112 + …', '|x| ≤ 1 (R = 1)'],
  ['Series', '(1 + x)ⁿ', '1 + nx + n(n − 1)x²/2! + n(n − 1)(n − 2)x³/3! + …', '|x| < 1 (R = 1); ends if n is a whole number'],
  ['Series', '√(1 + x)', '1 + x/2 − x²/8 + x³/16 − 5x⁴/128 + …', '|x| ≤ 1'],
  ['Series', '1/√(1 − x)', '1 + x/2 + 3x²/8 + 5x³/16 + …', '|x| < 1'],
  ['Series', '1/(1 − x)', '1 + x + x² + x³ + …', '|x| < 1 (R = 1)'],
  ['Series', '1/(1 + x)', '1 − x + x² − x³ + …', '|x| < 1 (R = 1)'],
  ['Series', '1/(1 − x)²', '1 + 2x + 3x² + 4x³ + …', '|x| < 1 (R = 1)'],
  ['Limit', 'lim (x→0) sin x / x', '1', 'x in radians'],
  ['Limit', 'lim (x→0) tan x / x', '1', 'x in radians'],
  ['Limit', 'lim (x→0) (1 − cos x) / x²', '1/2', ''],
  ['Limit', 'lim (x→0) sin⁻¹x / x', '1', ''],
  ['Limit', 'lim (x→0) tan⁻¹x / x', '1', ''],
  ['Limit', 'lim (x→0) (eˣ − 1) / x', '1', ''],
  ['Limit', 'lim (x→0) (aˣ − 1) / x', 'ln a', 'a > 0'],
  ['Limit', 'lim (x→0) ln(1 + x) / x', '1', ''],
  ['Limit', 'lim (x→0) (1 + x)^(1/x)', 'e', 'e ≈ 2.71828'],
  ['Limit', 'lim (n→∞) (1 + 1/n)ⁿ', 'e', 'e ≈ 2.71828'],
  ['Limit', 'lim (x→∞) (1 + a/x)ˣ', 'eᵃ', ''],
  ['Limit', 'lim (x→a) (xⁿ − aⁿ) / (x − a)', 'n aⁿ⁻¹', 'a > 0 (any a if n is a whole number)'],
  ['Limit', 'lim (x→0) [(1 + x)ⁿ − 1] / x', 'n', ''],
  ['Limit', 'lim (x→0) (eˣ − 1 − x) / x²', '1/2', ''],
  ['Limit', 'lim (x→0) (sin x − x) / x³', '−1/6', ''],
  ['Limit', 'lim (x→0) (tan x − x) / x³', '1/3', ''],
  ['Limit', 'lim (x→∞) xⁿ / eˣ', '0', 'any n'],
  ['Limit', 'lim (x→∞) (ln x) / xᵖ', '0', 'p > 0'],
  ['Limit', 'lim (x→0⁺) xᵖ ln x', '0', 'p > 0'],
  ['Limit', 'lim (x→∞) x^(1/x)', '1', ''],
];
