// Compressible-flow relations for a perfect gas: isentropic flow, normal and oblique shocks. Pure: no DOM.

import { DEG, bisect } from './engineering-water-soil-numeric.js';

const stagnation = (M, g) => 1 + ((g - 1) / 2) * M * M; // T0/T

export const temperatureRatio = (M, g) => 1 / stagnation(M, g);
export const pressureRatio = (M, g) => stagnation(M, g) ** (-g / (g - 1));
export const densityRatio = (M, g) => stagnation(M, g) ** (-1 / (g - 1));
export const areaRatio = (M, g) => ((2 / (g + 1)) * stagnation(M, g)) ** ((g + 1) / (2 * (g - 1))) / M;
export const machAngle = (M) => Math.asin(1 / M) / DEG;

/** Prandtl–Meyer angle ν(M) in degrees (M ≥ 1). */
export const prandtlMeyer = (M, g) =>
  (Math.sqrt((g + 1) / (g - 1)) * Math.atan(Math.sqrt(((g - 1) / (g + 1)) * (M * M - 1))) - Math.atan(Math.sqrt(M * M - 1))) / DEG;

export const machFromPressureRatio = (pr, g) => Math.sqrt((2 / (g - 1)) * (pr ** (-(g - 1) / g) - 1));

/** Mach number for a given A/A* (≥ 1) on the subsonic or supersonic branch. */
export function machFromAreaRatio(ar, g, supersonic) {
  const f = (M) => areaRatio(M, g) - ar;
  if (!supersonic) return bisect(f, 1e-12, 1);
  let hi = 2;
  while (f(hi) < 0 && hi < 1e6) hi *= 2;
  return bisect(f, 1, hi);
}

/** Mass flow of a choked nozzle (kg/s) from the stagnation pressure (Pa), temperature (K), throat area (m²) and gas constant. */
export const chokedFlow = (p0, t0, aStar, g, r) => ((p0 * aStar) / Math.sqrt(t0)) * Math.sqrt(g / r) * (2 / (g + 1)) ** ((g + 1) / (2 * (g - 1)));

/** Normal shock relations for upstream Mach number M1 ≥ 1. */
export function normalShock(M1, g) {
  const m2 = M1 * M1;
  const p = 1 + (2 * g * (m2 - 1)) / (g + 1);
  const rho = ((g + 1) * m2) / ((g - 1) * m2 + 2);
  return {
    M2: Math.sqrt((1 + ((g - 1) / 2) * m2) / (g * m2 - (g - 1) / 2)),
    p, rho, T: p / rho,
    // in logarithms: both factors overflow or underflow as γ approaches 1
    p0: Math.exp((g / (g - 1)) * Math.log(rho) + (1 / (g - 1)) * Math.log((g + 1) / (2 * g * m2 - (g - 1)))),
  };
}

const deflection = (beta, M, g) => Math.atan(((2 / Math.tan(beta)) * (M * M * Math.sin(beta) ** 2 - 1)) / (M * M * (g + Math.cos(2 * beta)) + 2));

/**
 * Oblique shock for M1 > 1 and a flow deflection `theta` (degrees): the weak and strong shock angles (degrees) and the largest
 * deflection a straight shock can turn. `detached` is true when theta exceeds that maximum.
 */
export function obliqueAngles(M1, theta, g) {
  const mu = Math.asin(1 / M1);
  let lo = mu;
  let hi = Math.PI / 2;
  for (let i = 0; i < 200; i++) { // θ(β) has one maximum between the Mach angle and 90°
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (deflection(a, M1, g) < deflection(b, M1, g)) lo = a;
    else hi = b;
  }
  const betaMax = (lo + hi) / 2;
  const thetaMax = deflection(betaMax, M1, g);
  const th = Math.max(theta * DEG, 1e-12);
  if (th > thetaMax) return { detached: true, thetaMax: thetaMax / DEG };
  const f = (beta) => deflection(beta, M1, g) - th;
  return { detached: false, thetaMax: thetaMax / DEG, weak: bisect(f, mu, betaMax) / DEG, strong: bisect(f, betaMax, Math.PI / 2) / DEG };
}

/** Flow behind an oblique shock of angle `beta` (degrees) that turns the flow by `theta` (degrees). */
export function obliqueShock(M1, beta, theta, g) {
  const M1n = M1 * Math.sin(beta * DEG);
  const n = normalShock(M1n, g);
  return { ...n, M1n, M2n: n.M2, M2: n.M2 / Math.sin((beta - theta) * DEG) };
}
