// Solids of revolution by numerical integration: volume, lateral surface area and arc length of y = f(x). Pure: no DOM access.

import { fail, UserError, sum } from '../core/kit.js';
import { fnOf, parseExpr, taylor } from './math-expr.js';

// Gauss–Kronrod 7/15 rule (QUADPACK): 15 Kronrod nodes (positive half) with weights, and the embedded 7-point Gauss weights.
const XGK = [0.9914553711208126, 0.9491079123427585, 0.8648644233597691, 0.7415311855993945, 0.5860872354676911, 0.4058451513773972, 0.20778495500789848, 0];
const WGK = [0.022935322010529224, 0.06309209262997856, 0.10479001032225019, 0.14065325971552592, 0.1690047266392679, 0.19035057806478542, 0.20443294007529889, 0.20948214108472782];
const WG = [0.1294849661688697, 0.27970539148927664, 0.3818300505051189, 0.4179591836734694];

const MAX_SPLITS = 200;

/**
 * One adaptive Gauss–Kronrod run in t ∈ (0, π) with x = a + (b − a)·σ(sin²(t/2)): σ(u) = u (a cosine substitution that smooths end
 * singularities like 1/√(1 − x²)) or σ(u) = u²(3 − 2u) (smoother still). The end points are never evaluated.
 */
function adaptive(f, a, b, smooth) {
  const width = b - a;
  const sigma = (u) => (smooth ? u * u * (3 - 2 * u) : u);
  const x = (t) => (t < Math.PI / 2 ? a + width * sigma(Math.sin(t / 2) ** 2) : b - width * sigma(Math.cos(t / 2) ** 2));
  const g = (t) => f(x(t)) * width * (smooth ? 0.75 * Math.sin(t) ** 3 : 0.5 * Math.sin(t));
  const rule = (lo, hi) => {
    const c = (lo + hi) / 2;
    const h = (hi - lo) / 2;
    const fc = g(c);
    let kronrod = WGK[7] * fc;
    let gauss = WG[3] * fc;
    for (let i = 0; i < 7; i++) {
      const s = g(c - h * XGK[i]) + g(c + h * XGK[i]);
      kronrod += WGK[i] * s;
      if (i % 2) gauss += WG[(i - 1) / 2] * s;
    }
    if (!Number.isFinite(kronrod)) fail('f(x) is undefined or infinite somewhere in the interval');
    return { lo, hi, v: kronrod * h, e: Math.abs((kronrod - gauss) * h) };
  };
  const parts = [rule(0, Math.PI)];
  const done = () => sum(parts.map((p) => p.e)) <= Math.max(1e-13, 1e-11 * Math.abs(sum(parts.map((p) => p.v))));
  for (let n = 0; n < MAX_SPLITS && !done(); n++) {
    const w = parts.reduce((best, p, i) => (p.e > parts[best].e ? i : best), 0);
    const { lo, hi } = parts[w];
    parts.splice(w, 1, rule(lo, (lo + hi) / 2), rule((lo + hi) / 2, hi));
  }
  return { value: sum(parts.map((p) => p.v)), err: sum(parts.map((p) => p.e)), converged: done() };
}

/**
 * ∫ f over [a, b] → { value, err }. When the first run does not reach the tolerance, a second run with a different substitution must
 * agree with it; a pole or an infinitely long curve gives different answers each time, so it is reported instead of returned.
 */
export function integrate(f, a, b) {
  const first = adaptive(f, a, b, false);
  if (first.converged) return first;
  const second = adaptive(f, a, b, true);
  if (!(Math.abs(first.value - second.value) <= 1e-3 * Math.max(Math.abs(first.value), Math.abs(second.value)))) {
    fail('The integral does not converge, or the curve oscillates too fast: check f(x) for a vertical asymptote between a and b');
  }
  return first.err <= second.err ? first : second;
}

/** f′ for an expression in x: exact automatic differentiation, or central differences when a function cannot be differentiated. */
export function derivativeOf(src) {
  const ast = parseExpr(src, ['x']);
  try {
    taylor(ast, 'x', 1, 2);
    return (x) => taylor(ast, 'x', x, 2)[1];
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    const f = fnOf(src);
    return (x) => {
      const h = 1e-6 * Math.max(1, Math.abs(x));
      return (f(x + h) - f(x - h)) / (2 * h);
    };
  }
}

/**
 * Volume of the region between y = f(x) and y = g(x) (x-axis when g is omitted) for a ≤ x ≤ b revolved about a line, plus the lateral
 * surface area and arc length of the curve y = f(x). `horizontal` means the axis is y = k (disc/washer method); otherwise it is
 * x = k (cylindrical shells), which must not cut through the region. `err` is the largest relative integration error estimate.
 */
export function solidOfRevolution({ f, df, g = () => 0, a, b, horizontal, k }) {
  if (!horizontal && k > a && k < b) fail(`The axis x = ${k} cuts through the region (a < k < b): choose k ≤ a or k ≥ b, or revolve each side separately`);
  const arc = (x) => Math.sqrt(1 + df(x) ** 2);
  const radius = horizontal ? (x) => Math.abs(f(x) - k) : (x) => Math.abs(x - k);
  const washer = (x) => {
    const u = f(x) - k;
    const w = g(x) - k;
    const inner = u * w > 0 ? Math.min(Math.abs(u), Math.abs(w)) : 0; // a region that straddles the axis has no hole
    return Math.max(Math.abs(u), Math.abs(w)) ** 2 - inner * inner;
  };
  const shell = (x) => Math.abs(x - k) * Math.abs(f(x) - g(x));
  const V = integrate(horizontal ? washer : shell, a, b);
  const S = integrate((x) => radius(x) * arc(x), a, b);
  const L = integrate(arc, a, b);
  return {
    volume: (horizontal ? Math.PI : 2 * Math.PI) * V.value,
    surface: 2 * Math.PI * S.value,
    length: L.value,
    err: Math.max(V.err / (Math.abs(V.value) || 1), S.err / (Math.abs(S.value) || 1), L.err / (Math.abs(L.value) || 1)),
  };
}
