// Crystal and grating diffraction: d-spacings, Bragg's law, lattice extinction rules and grating-equation helpers. Pure: no DOM access.

// 1/d² from Miller indices (h, k, l) and cell edges { a, b, c } (any one length unit).
const INV_D2 = {
  cubic: (h, k, l, { a }) => (h * h + k * k + l * l) / (a * a),
  tetragonal: (h, k, l, { a, c }) => (h * h + k * k) / (a * a) + (l * l) / (c * c),
  orthorhombic: (h, k, l, { a, b, c }) => (h * h) / (a * a) + (k * k) / (b * b) + (l * l) / (c * c),
  hexagonal: (h, k, l, { a, c }) => ((4 / 3) * (h * h + h * k + k * k)) / (a * a) + (l * l) / (c * c),
};

// Index ranges that hold every distinct reflection: symmetry-equivalent permutations are skipped.
const UNIQUE = {
  cubic: (h, k, l) => h >= k && k >= l,
  tetragonal: (h, k) => h >= k,
  orthorhombic: () => true,
  hexagonal: (h, k) => h >= k,
};

// Lattice centring rules on the reflection indices; a primitive cell allows everything.
const CENTRING = {
  P: () => true,
  I: (h, k, l) => ((h + k + l) & 1) === 0,
  F: (h, k, l) => ((h ^ k) & 1) === 0 && ((k ^ l) & 1) === 0,
};

/** Interplanar spacing d(hkl) in the unit of the cell edges. */
export const dSpacing = (system, h, k, l, cell) => 1 / Math.sqrt(INV_D2[system](h, k, l, cell));

/** Whether (h, k, l) is a permitted reflection: P, I (body-centred) or F (face-centred). Hexagonal cells are treated as primitive. */
export const isAllowed = (system, lattice, h, k, l) => system === 'hexagonal' || CENTRING[lattice](h, k, l);

/** sin θ for order n: nλ = 2d·sin θ. */
export const braggSin = (order, lambda, d) => (order * lambda) / (2 * d);

const MAX_INDEX = 20; // the first ten reflections never need an index above 20 (centred cells list only even indices)

/** The `count` reflections with the largest d (lowest angle) that the wavelength can reach, as [{ d, hkls: [[h, k, l], …] }]. */
export function firstReflections(system, cell, lattice, lambda, count = 10) {
  const found = [];
  for (let h = 0; h <= MAX_INDEX; h++) {
    for (let k = 0; k <= MAX_INDEX; k++) {
      for (let l = 0; l <= MAX_INDEX; l++) {
        if ((h || k || l) && UNIQUE[system](h, k, l) && isAllowed(system, lattice, h, k, l)) found.push({ d: dSpacing(system, h, k, l, cell), hkl: [h, k, l] });
      }
    }
  }
  found.sort((p, q) => q.d - p.d);
  const groups = [];
  for (const { d, hkl } of found) {
    if (braggSin(1, lambda, d) > 1) break;
    const last = groups[groups.length - 1];
    if (last && last.d - d <= 1e-9 * last.d) last.hkls.push(hkl);
    else if (groups.length < count) groups.push({ d, hkls: [hkl] });
    else break;
  }
  return groups;
}

// ---- Diffraction grating (nm) ----

/** Grating spacing d in nm from lines per mm. */
export const gratingSpacing = (linesPerMm) => 1e6 / linesPerMm;

/** Highest order m with m·λ < d (an order at exactly 90° cannot be observed). */
export const maxOrder = (d, lambda) => Math.ceil(d / lambda - 1e-12) - 1;

/** Angle (radians) of order m: d·sin θ = m·λ. */
export const gratingAngle = (d, lambda, m) => Math.asin((m * lambda) / d);

/** Angular dispersion dθ/dλ = m / (d·cos θ) in radians per nm. */
export const dispersion = (d, m, theta) => m / (d * Math.cos(theta));
