// Quantum and thermal-radiation helpers: the infinite square well (particle in a box) and Planck's law. Pure: no DOM access.

import { C, H, K_B } from './physics-core.js';
import { M_E } from './physics-codata.js';

/** Electromagnetic region for a wavelength in nm. */
export const spectralRegion = (nm) =>
  (nm < 0.01 ? 'Gamma ray' : nm < 10 ? 'X-ray' : nm < 380 ? 'Ultraviolet' : nm <= 750 ? 'Visible' : nm < 1e6 ? 'Infrared' : nm < 1e9 ? 'Microwave' : 'Radio');

// ---- Particle in a box ----

/** Energy unit h²/(8mL²) in joules for mass m (kg) and box side L (m). */
export const boxUnit = (m, L) => (H * H) / (8 * m * L * L);

/** Energy (J) of state n = [n₁, n₂, …] for per-axis units a = [h²/(8mLᵢ²)]. */
export const boxEnergy = (a, n) => n.reduce((s, v, i) => s + v * v * a[i], 0);

/** Probability of finding the particle between u₁ and u₂ (fractions of the box side) in state n of one axis. */
export const boxProbability = (n, u1, u2) => u2 - u1 - (Math.sin(2 * n * Math.PI * u2) - Math.sin(2 * n * Math.PI * u1)) / (2 * n * Math.PI);

const grid = (dims, max) => {
  let out = [[]];
  for (let i = 0; i < dims; i++) out = out.flatMap((p) => Array.from({ length: max }, (_, k) => [...p, k + 1]));
  return out;
};

/** The `count` lowest distinct levels as [{ E, states }] (equal energies grouped). Every nᵢ ≤ count is enough to find them. */
export function lowestLevels(a, count = 10) {
  const all = grid(a.length, count).map((n) => ({ n, E: boxEnergy(a, n) })).sort((p, q) => p.E - q.E);
  const levels = [];
  for (const { n, E } of all) {
    const last = levels[levels.length - 1];
    if (last && E - last.E <= 1e-12 * last.E) last.states.push(n);
    else if (levels.length < count) levels.push({ E, states: [n] });
    else break;
  }
  const byState = (p, q) => p.reduce((d, v, i) => d || v - q[i], 0);
  for (const lv of levels) lv.states.sort(byState);
  return levels;
}

/** Number of states with the same energy as state n (searching up to 500 along each axis). */
export function degeneracy(a, n) {
  const E = boxEnergy(a, n);
  const c = [...a].sort((x, y) => y - x);
  const last = c.pop(); // solved for exactly; the other axes are searched
  let count = 0;
  const visit = (i, rest) => {
    if (i === c.length) {
      const k = Math.round(Math.sqrt(rest / last));
      if (k >= 1 && Math.abs(rest - k * k * last) <= 1e-12 * E) count++;
      return;
    }
    for (let m = 1; m <= 500 && c[i] * m * m < rest; m++) visit(i + 1, rest - c[i] * m * m);
  };
  visit(0, E);
  return count;
}

/** Free-electron model of a conjugated chain: N π electrons fill N/2 levels of a box of N − 1 bonds (bond in metres). */
export function polyene(N, bond) {
  const L = (N - 1) * bond;
  const homo = N / 2;
  const dE = boxUnit(M_E, L) * ((homo + 1) ** 2 - homo ** 2);
  return { L, homo, dE, lambda: (H * C) / dE };
}

// ---- Planck's law ----

const FIFTEEN_OVER_PI4 = 15 / Math.PI ** 4;
const BERNOULLI = [1, -1 / 2, 1 / 6, 0, -1 / 30, 0, 1 / 42, 0, -1 / 30, 0, 5 / 66, 0, -691 / 2730, 0, 7 / 6, 0, -3617 / 510];

/** x = hc/(λkT) for wavelength λ (m) and temperature T (K). */
export const planckX = (lambda, T) => (H * C) / (lambda * K_B * T);

/** Blackbody spectral radiance B_λ in W·sr⁻¹·m⁻³ for wavelength λ (m) and temperature T (K). */
export function planckRadiance(lambda, T) {
  const x = planckX(lambda, T);
  return x > 700 ? 0 : (2 * H * C * C) / (lambda ** 5 * Math.expm1(x));
}

/** Fraction of the total blackbody power emitted at wavelengths below λ, where x = hc/(λkT): (15/π⁴)·∫ₓ^∞ u³/(eᵘ − 1) du. */
export function powerFractionBelow(x) {
  if (x > 700) return 0;
  if (x < 1) {
    // ∫₀ˣ u³/(eᵘ − 1) du from the Bernoulli series, subtracted from the full integral π⁴/15
    let integral = 0;
    let fact = 1;
    BERNOULLI.forEach((b, k) => {
      if (k) fact *= k;
      integral += (b * x ** (k + 3)) / (fact * (k + 3));
    });
    return 1 - integral * FIFTEEN_OVER_PI4;
  }
  let tail = 0;
  for (let n = 1; n <= 40 / x + 1; n++) tail += Math.exp(-n * x) * (x ** 3 / n + (3 * x * x) / n ** 2 + (6 * x) / n ** 3 + 6 / n ** 4);
  return tail * FIFTEEN_OVER_PI4;
}
