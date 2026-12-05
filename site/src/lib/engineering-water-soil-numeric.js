// Constants and numeric helpers shared by the soil, water and gas-dynamics tools. Pure: no DOM.

export const G = 9.80665; // standard gravity, m/s²
export const DEG = Math.PI / 180;

/** Round to `digits` significant figures, the display precision of the engineering results. */
export const sig = (x, digits = 5) => +x.toPrecision(digits);

/** Root of f on [lo, hi] when f changes sign once (increasing or decreasing). */
export function bisect(f, lo, hi, iters = 200) {
  const side = Math.sign(f(lo));
  if (side === 0) return lo;
  for (let i = 0; i < iters; i++) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break;
    const s = Math.sign(f(mid));
    if (s === 0) return mid;
    if (s === side) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
