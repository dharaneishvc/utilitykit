// Ideal reactor sizing for an irreversible nth-order reaction (n = 0, 1, 2) in a constant-density isothermal liquid:
// plug-flow reactor (PFR), one CSTR and equal CSTRs in series (Levenspiel, Chemical Reaction Engineering; Fogler).
// Everything is written with the space time τ = V/v0, the feed concentration cA0 and the rate constant k. Pure: no DOM.

/** Space time of a PFR for conversion `x`: τ = cA0 ∫ dX/(−rA). */
export function pfrTau(order, k, ca0, x) {
  if (order === 0) return (ca0 * x) / k;
  if (order === 1) return -Math.log1p(-x) / k;
  return x / (k * ca0 * (1 - x));
}

/** Space time of one CSTR for conversion `x`: τ = cA0·X/(−rA). */
export function cstrTau(order, k, ca0, x) {
  if (order === 0) return (ca0 * x) / k;
  if (order === 1) return x / (k * (1 - x));
  return x / (k * ca0 * (1 - x) ** 2);
}

/** Conversion leaving a PFR of space time `tau` (a zero-order reaction stops at full conversion). */
export function pfrConversion(order, k, ca0, tau) {
  const a = k * tau;
  if (order === 0) return Math.min(1, a / ca0);
  if (order === 1) return -Math.expm1(-a);
  return (a * ca0) / (1 + a * ca0);
}

/** Conversion leaving one CSTR of space time `tau`. */
export function cstrConversion(order, k, ca0, tau) {
  const a = k * tau;
  if (order === 0) return Math.min(1, a / ca0);
  if (order === 1) return a / (1 + a);
  const s = Math.sqrt(1 + 4 * a * ca0);
  return (4 * a * ca0) / ((1 + s) * (1 + s)); // = [(2b + 1) − √(4b + 1)]/(2b) with b = kτcA0
}

/** Fraction of the feed concentration left leaving one CSTR of space time `tau` that is fed a fraction `u`. */
function stage(order, k, ca0, tau, u) {
  const a = k * tau;
  if (order === 0) return Math.max(0, u - a / ca0);
  if (order === 1) return u / (1 + a);
  return (2 * u) / (1 + Math.sqrt(1 + 4 * a * ca0 * u)); // the root of kτ·c² + c = c_in without cancellation
}

/** Fraction of the feed concentration left after each of `n` equal CSTRs in series, each of space time `tau`. */
export function seriesLeft(order, k, ca0, tau, n) {
  let u = 1;
  return Array.from({ length: n }, () => (u = stage(order, k, ca0, tau, u)));
}

/** Space time of each of `n` equal CSTRs in series that together reach conversion `x`. */
export function seriesTau(order, k, ca0, x, n) {
  if (n === 1) return cstrTau(order, k, ca0, x);
  if (order === 0) return pfrTau(0, k, ca0, x) / n;
  if (order === 1) return Math.expm1(-Math.log1p(-x) / n) / k;
  // Second order has no closed form: the left-over fraction falls steadily with τ, so bisect between zero and one CSTR's τ.
  let [lo, hi] = [0, cstrTau(2, k, ca0, x)];
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (seriesLeft(2, k, ca0, mid, n)[n - 1] > 1 - x) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
