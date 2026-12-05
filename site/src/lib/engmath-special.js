// Special functions for the engineering-maths tools: Γ, ln Γ, ψ, B, the error functions and the incomplete gamma functions.
// Built on the Lanczos and incomplete-gamma code in stats-dist.js. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { factorial, gamma } from './math-expr.js';
import { fnum } from './math-num.js';
import { lgamma, gammaP, gammaQ, normInv } from './stats-dist.js';

const SQRT_PI = Math.sqrt(Math.PI);
const GAMMA_MAX = 171.62; // Γ(x) overflows a double just above this
const isPole = (x) => Number.isInteger(x) && x <= 0;
const isHalfInt = (x) => Number.isInteger(2 * x) && !Number.isInteger(x);

/** Γ(x): exact factorials for whole numbers, Lanczos otherwise, reflection for x < ½. NaN at the poles 0, −1, −2, … */
export function gammaFn(x) {
  if (isPole(x)) return NaN;
  if (Number.isInteger(x)) return x > 171 ? Infinity : factorial(x - 1);
  if (x < 0.5) {
    const f = x - Math.floor(x); // sin(πx) = (−1)^⌊x⌋·sin(πf), exact for large |x|
    return Math.PI / (Math.sin(Math.PI * f) * (Math.floor(x) % 2 ? -1 : 1) * gammaFn(1 - x));
  }
  return x < 140 ? gamma(x) : Math.exp(lgamma(x));
}

/** ln|Γ(x)|. NaN at the poles. */
export const lnGamma = (x) => (isPole(x) ? NaN : Number.isInteger(x) && x <= 171 ? Math.log(factorial(x - 1)) : lgamma(x));

/** B(a, b) and ln B(a, b) for a, b > 0. */
export const betaFn = (a, b) => (a + b < 140 ? (gammaFn(a) * gammaFn(b)) / gammaFn(a + b) : Math.exp(lgamma(a) + lgamma(b) - lgamma(a + b)));
export const lnBeta = (a, b) => lnGamma(a) + lnGamma(b) - lnGamma(a + b);

/** Digamma ψ(x): reflection for x < 0, recurrence up to x ≥ 10, then the asymptotic series. NaN at the poles. */
export function digamma(x) {
  if (isPole(x)) return NaN;
  if (x < 0) return digamma(1 - x) - Math.PI / Math.tan(Math.PI * (x - Math.floor(x)));
  let r = 0;
  while (x < 10) { r -= 1 / x; x += 1; }
  const f = 1 / (x * x);
  return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f * (5 / 660 - f * (691 / 32760 - f / 12))))));
}

export const erf = (x) => (Math.abs(x) < 1e-150 ? (2 / SQRT_PI) * x : (x < 0 ? -1 : 1) * gammaP(0.5, x * x));
export const erfc = (x) => (x < 0 ? 1 + gammaP(0.5, x * x) : gammaQ(0.5, x * x));

/** Inverse error function for −1 < p < 1: a normal-quantile start, then Newton steps on erf (small p) or erfc (p near 1). */
export function erfInv(p) {
  if (p === 0) return 0;
  const a = Math.abs(p);
  const q = 1 - a;
  let x = -normInv((a < 0.5 ? 1 - a : q) / 2) / Math.SQRT2;
  for (let i = 0; i < 3; i++) {
    const slope = (2 / SQRT_PI) * Math.exp(-x * x);
    x += a < 0.5 ? (a - erf(x)) / slope : (erfc(x) - q) / slope;
  }
  return p < 0 ? -x : x;
}

const result = (label, value, rows = [], identity = '', note = '') => ({ label, value, rows, identity, note });
const scaled = (label, part, a) => (a <= GAMMA_MAX ? [{ label, value: part * gammaFn(a) }] : []);

function gammaIdentity(x) {
  if (Number.isInteger(x)) return `Γ(n + 1) = n!, so Γ(${x}) = ${x - 1}!`;
  if (!isHalfInt(x)) return 'Γ(x + 1) = x·Γ(x)';
  if (x < 0) return `Γ(½ − m) = (−4)ᵐ·m!·√π / (2m)! with m = ${0.5 - x}`;
  return x === 0.5 ? 'Γ(½) = √π' : `Γ(n + ½) = (2n)!·√π / (4ⁿ·n!) with n = ${x - 0.5}`;
}

/** Each entry takes the shared (x, a, b) values and returns { label, value, rows, identity, note }, or fails outside the domain. */
const FUNCTIONS = {
  gamma(x) {
    if (isPole(x)) fail('Γ(x) has poles at 0, −1, −2, … and no finite value there');
    if (x > GAMMA_MAX) fail(`Γ(x) overflows a double for x above ${GAMMA_MAX}; use ln Γ(x) instead`);
    const v = gammaFn(x);
    if (!(Math.abs(v) > 0)) fail('|Γ(x)| is below 10⁻³⁰⁸ here; use ln Γ(x) instead');
    const reflected = x < 0 && !Number.isInteger(x);
    return result(`Γ(${fnum(x)})`, v, [{ label: 'ln|Γ(x)|', value: lnGamma(x) }], gammaIdentity(x),
      reflected ? 'Negative x: the reflection formula Γ(x)·Γ(1 − x) = π / sin(πx) was applied.' : '');
  },
  lngamma(x) {
    if (isPole(x)) fail('ln Γ(x) is undefined at 0, −1, −2, …');
    const g = x > GAMMA_MAX || x < -170 ? [] : [{ label: 'Γ(x)', value: gammaFn(x) }];
    return result(x < 0 ? `ln|Γ(${fnum(x)})|` : `ln Γ(${fnum(x)})`, lnGamma(x), g, 'ln Γ(x) = ln((x − 1)!) for whole x',
      x < 0 ? `Negative x: the reflection formula was applied and ln|Γ(x)| is shown (Γ(x) is ${Math.floor(x) % 2 ? 'negative' : 'positive'} here).` : '');
  },
  digamma(x) {
    if (isPole(x)) fail('ψ(x) has poles at 0, −1, −2, …');
    const id = Number.isInteger(x) ? `ψ(n) = −γ + (1 + ½ + … + 1/(n − 1)) with γ = 0.5772156649 and n = ${x}` : 'ψ(x) = Γ′(x)/Γ(x);  ψ(x + 1) = ψ(x) + 1/x';
    return result(`ψ(${fnum(x)})`, digamma(x), [], id, x < 0 ? 'Negative x: the reflection formula ψ(1 − x) − ψ(x) = π·cot(πx) was applied.' : '');
  },
  beta(_x, a, b) {
    const v = betaFn(a, b);
    if (!(v > 0)) fail(`B(a, b) is below 10⁻³⁰⁸ (ln B = ${fnum(lnBeta(a, b))})`);
    const whole = Number.isInteger(a) && Number.isInteger(b) && a + b <= 171;
    const rows = [{ label: 'ln B(a, b)', value: lnBeta(a, b) }];
    if (a + b <= GAMMA_MAX) rows.push({ label: `Γ(${fnum(a)})`, value: gammaFn(a) }, { label: `Γ(${fnum(b)})`, value: gammaFn(b) }, { label: `Γ(${fnum(a + b)})`, value: gammaFn(a + b) });
    return result(`B(${fnum(a)}, ${fnum(b)})`, v, rows,
      whole ? `B(m, n) = (m − 1)!·(n − 1)! / (m + n − 1)! = ${a - 1}!·${b - 1}! / ${a + b - 1}!` : 'B(a, b) = Γ(a)·Γ(b) / Γ(a + b)');
  },
  erf: (x) => result(`erf(${fnum(x)})`, erf(x), [{ label: 'erfc(x) = 1 − erf(x)', value: erfc(x) }], 'erf(x) = (2/√π)·∫₀ˣ e^(−t²) dt = P(½, x²) for x ≥ 0; erf is an odd function'),
  erfc: (x) => result(`erfc(${fnum(x)})`, erfc(x), [{ label: 'erf(x)', value: erf(x) }], 'erfc(x) = 1 − erf(x) = Q(½, x²) for x ≥ 0',
    x > 26.5 ? 'erfc(x) is below 10⁻³⁰⁷ here and may underflow to 0.' : ''),
  erfinv(p) {
    if (!(Math.abs(p) < 1)) fail('erf⁻¹(p) is defined for −1 < p < 1 (it tends to ±∞ at ±1)');
    const y = erfInv(p);
    return result(`erf⁻¹(${fnum(p)})`, y, [{ label: 'Check: erf of the result', value: erf(y) }, { label: 'Normal quantile z = √2·erf⁻¹(p)', value: Math.SQRT2 * y }],
      'erf⁻¹ solves erf(y) = p; z = √2·erf⁻¹(p) is the normal quantile with Φ(z) = (1 + p)/2');
  },
  gammap(x, a) {
    if (x < 0) fail('x must be 0 or more for the incomplete gamma functions');
    const p = gammaP(a, x);
    return result(`P(${fnum(a)}, ${fnum(x)})`, p, [{ label: 'Q(a, x) = 1 − P(a, x)', value: 1 - p }, ...scaled('γ(a, x) = P·Γ(a)', p, a)],
      'P(a, x) = γ(a, x) / Γ(a) = (1/Γ(a))·∫₀ˣ t^(a−1) e^(−t) dt');
  },
  gammaq(x, a) {
    if (x < 0) fail('x must be 0 or more for the incomplete gamma functions');
    const q = gammaQ(a, x);
    return result(`Q(${fnum(a)}, ${fnum(x)})`, q, [{ label: 'P(a, x) = 1 − Q(a, x)', value: 1 - q }, ...scaled('Γ(a, x) = Q·Γ(a)', q, a)],
      'Q(a, x) = Γ(a, x) / Γ(a) = 1 − P(a, x)');
  },
};

/** Evaluate one function (a key of FUNCTIONS: gamma, lngamma, digamma, beta, erf, erfc, erfinv, gammap, gammaq). */
export const evaluate = (fn, { x, a, b }) => FUNCTIONS[fn](x, a, b);
