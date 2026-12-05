// Pipe-friction and open-channel helpers.

/** Darcy friction factor by Colebrook–White (fixed-point on 1/√f, seeded with Swamee–Jain). rel = ε/D. */
export function colebrook(re, rel) {
  if (re < 2000) return { f: 64 / re, iter: 0, laminar: true };
  let x = 1 / Math.sqrt(swameeJain(re, rel));
  let iter = 0;
  for (; iter < 100; iter++) {
    const nx = -2 * Math.log10(rel / 3.7 + (2.51 * x) / re);
    if (Math.abs(nx - x) < 1e-12) { x = nx; break; }
    x = nx;
  }
  return { f: 1 / (x * x), iter: iter + 1, laminar: false };
}

export const haaland = (re, rel) => 1 / (-1.8 * Math.log10((rel / 3.7) ** 1.11 + 6.9 / re)) ** 2;
export const swameeJain = (re, rel) => 0.25 / Math.log10(rel / 3.7 + 5.74 / re ** 0.9) ** 2;

/** Normal-flow solver: find y with f(y) = target for a monotonic increasing f via bisection. */
export function bisect(fn, target, lo, hi, iter = 200) {
  let a = lo;
  let b = hi;
  for (let i = 0; i < iter; i++) {
    const m = (a + b) / 2;
    if (fn(m) < target) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
