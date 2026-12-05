// Gamma, beta, Weibull, lognormal and Pareto distributions. Pure: no DOM access.
import { fail } from '../core/kit.js';
import { lgamma, gammaP, gammaQ, betaI, normCdf, normInv, invertCdf } from './stats-dist.js';

const need = (ok, message) => {
  if (!ok) fail(message);
};
const gamma = (x) => Math.exp(lgamma(x));
/** c·ln(x) with 0·ln(0) = 0. */
const xlogx = (c, x) => (c === 0 ? 0 : c * Math.log(x));
const SQRT_2PI = Math.sqrt(2 * Math.PI);

function betaMode(a, b) {
  if (a > 1 && b > 1) return (a - 1) / (a + b - 2);
  if (a < 1 && b < 1) return 'Bimodal at 0 and 1';
  if (a === 1 && b === 1) return 'Uniform: no single mode';
  return a < 1 || (a === 1 && b > 1) ? 0 : 1;
}

// Each family returns cdf, sf, pdf and quantile functions plus mean, variance and mode (Infinity when infinite).
const FAMILIES = {
  gamma(k, theta) {
    need(k > 0 && theta > 0, 'Gamma: shape k and scale θ must be positive');
    return {
      cdf: (x) => (x <= 0 ? 0 : gammaP(k, x / theta)),
      sf: (x) => (x <= 0 ? 1 : gammaQ(k, x / theta)),
      pdf: (x) => (x < 0 ? 0 : x === 0 ? (k < 1 ? Infinity : k === 1 ? 1 / theta : 0) : Math.exp((k - 1) * Math.log(x / theta) - x / theta - lgamma(k)) / theta),
      quantile: (p) => theta * invertCdf((y) => gammaP(k, y), p, 0, k),
      mean: k * theta, variance: k * theta * theta, mode: k >= 1 ? (k - 1) * theta : 0,
    };
  },
  beta(a, b) {
    need(a > 0 && b > 0, 'Beta: α and β must be positive');
    const lBeta = lgamma(a) + lgamma(b) - lgamma(a + b), cdf = (x) => betaI(x, a, b);
    return {
      cdf,
      // The smaller tail is computed directly, so neither 1 − x nor 1 − cdf loses precision.
      sf: (x) => {
        const c = cdf(x);
        return c < 0.5 ? 1 - c : betaI(1 - x, b, a);
      },
      pdf: (x) => (x < 0 || x > 1 ? 0 : Math.exp(xlogx(a - 1, x) + xlogx(b - 1, 1 - x) - lBeta)),
      quantile: (p) => invertCdf((y) => betaI(y, a, b), p, 0, 1),
      mean: a / (a + b), variance: (a * b) / ((a + b) ** 2 * (a + b + 1)), mode: betaMode(a, b),
    };
  },
  weibull(k, lambda) {
    need(k > 0 && lambda > 0, 'Weibull: shape k and scale λ must be positive');
    const g1 = gamma(1 + 1 / k), z = (x) => (x / lambda) ** k;
    return {
      cdf: (x) => (x <= 0 ? 0 : -Math.expm1(-z(x))),
      sf: (x) => (x <= 0 ? 1 : Math.exp(-z(x))),
      pdf: (x) => (x < 0 ? 0 : (k / lambda) * (x / lambda) ** (k - 1) * Math.exp(-z(x))),
      hazard: (x) => (k / lambda) * (x / lambda) ** (k - 1),
      quantile: (p) => lambda * (-Math.log1p(-p)) ** (1 / k),
      mean: lambda * g1, variance: lambda * lambda * Math.max(0, gamma(1 + 2 / k) - g1 * g1), mode: k > 1 ? lambda * ((k - 1) / k) ** (1 / k) : 0,
    };
  },
  lognormal(mu, sigma) {
    need(sigma > 0, 'Lognormal: σ must be positive');
    const z = (x) => (Math.log(x) - mu) / sigma;
    return {
      cdf: (x) => (x <= 0 ? 0 : normCdf(z(x))),
      sf: (x) => (x <= 0 ? 1 : normCdf(-z(x))),
      pdf: (x) => (x <= 0 ? 0 : Math.exp((-z(x) * z(x)) / 2) / (x * sigma * SQRT_2PI)),
      quantile: (p) => Math.exp(mu + sigma * normInv(p)),
      mean: Math.exp(mu + (sigma * sigma) / 2), variance: Math.expm1(sigma * sigma) * Math.exp(2 * mu + sigma * sigma), mode: Math.exp(mu - sigma * sigma),
    };
  },
  pareto(xm, alpha) {
    need(xm > 0 && alpha > 0, 'Pareto: xₘ and α must be positive');
    return {
      cdf: (x) => (x <= xm ? 0 : -Math.expm1(alpha * Math.log(xm / x))),
      sf: (x) => (x <= xm ? 1 : Math.exp(alpha * Math.log(xm / x))),
      pdf: (x) => (x < xm ? 0 : (alpha / x) * Math.exp(alpha * Math.log(xm / x))),
      quantile: (p) => xm * Math.exp(-Math.log1p(-p) / alpha),
      mean: alpha > 1 ? (alpha * xm) / (alpha - 1) : Infinity,
      variance: alpha > 2 ? (xm * xm * alpha) / ((alpha - 1) ** 2 * (alpha - 2)) : Infinity,
      mode: xm,
    };
  },
};

/** Distribution `kind` (gamma | beta | weibull | lognormal | pareto) with its two parameters; adds median and sd. */
export function distribution(kind, p1, p2) {
  const d = FAMILIES[kind](p1, p2);
  return { ...d, median: d.quantile(0.5), sd: Math.sqrt(d.variance) };
}
