// Ray optics for Class 12 practicals: focal-length methods and refraction at spherical surfaces. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { sig, sind, cosd, deg } from './physics-more-core.js';

const need = (ok, msg) => ok || fail(msg);

// ---------- Focal length from lab readings ----------

/** Each reading is a pair [a, b] in cm; `solve` returns the focal length of the lens (negative for a concave lens). */
export const LENS_METHODS = {
  uv: {
    label: 'u–v observations', head: ['u (cm)', 'v (cm)'], result: 'f (cm)',
    extraHead: ['1/u (cm⁻¹)', '1/v (cm⁻¹)'], extra: (u, v) => [1 / u, 1 / v],
    rule: 'New Cartesian: 1/f = 1/v − 1/u with u negative; u and v are typed as magnitudes of a real image, so f = uv/(u + v)',
    solve: (u, v, at) => {
      need(u > 0 && v > 0, `${at}: u and v must be positive (magnitudes of a real image)`);
      return (u * v) / (u + v);
    },
  },
  displacement: {
    label: 'Displacement method (conjugate positions)', head: ['D (cm)', 'd (cm)'], result: 'f (cm)',
    rule: 'Two sharp images for lens positions d apart with object to screen distance D > 4f: f = (D² − d²)/(4D)',
    solve: (D, d, at) => {
      need(D > 0 && d >= 0 && d < D, `${at}: D must be positive and the shift d between the two lens positions must be smaller than D`);
      return (D * D - d * d) / (4 * D);
    },
  },
  contact: {
    label: 'Concave lens with a convex lens in contact', head: ['F (cm)', 'f₁ (cm)'], result: 'f₂ (cm)',
    rule: 'Lenses in contact: 1/F = 1/f₁ + 1/f₂, so f₂ = F·f₁/(f₁ − F), negative for a concave lens',
    solve: (F, f1, at) => {
      need(F > 0 && f1 > 0, `${at}: F and f₁ must be positive (the pair and the convex lens are both converging)`);
      need(F > f1, `${at}: F must be larger than f₁, because a concave lens makes the pair weaker than the convex lens alone`);
      return (F * f1) / (f1 - F);
    },
  },
};

/** Focal length of every reading, with the reading itself and the method's extra columns. */
export function lensReadings(method, rows) {
  const m = LENS_METHODS[method];
  return rows.map(([a, b], i) => ({ cells: [a, b, ...(m.extra?.(a, b) ?? [])], f: m.solve(a, b, `Readings, line ${i + 1}`) }));
}

// ---------- Refraction at spherical surfaces ----------

/** Surface strength (n₂ − n₁)/R, which is 0 for a plane surface (R = 0). */
const strength = (n1, n2, R) => (R === 0 ? 0 : (n2 - n1) / R);

/** Power in dioptres of a surface with R in cm. */
export const surfacePower = (n1, n2, R) => strength(n1, n2, R) * 100;

/**
 * Paraxial refraction n₂/v − n₁/u = (n₂ − n₁)/R with New Cartesian signs measured from the pole.
 * v and m are Infinity when the rays leave parallel; an object at the pole is imaged on the pole with m = 1.
 */
export function surface(n1, n2, u, R) {
  if (u === 0) return { v: 0, m: 1 };
  const a = n1 / u;
  const b = strength(n1, n2, R);
  const k = a + b;
  if (Math.abs(k) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b))) return { v: Infinity, m: Infinity };
  return { v: n2 / k, m: a / k };
}

/** Glass sphere of radius r in a medium n₁: the image of the first surface is the object for the second (R₂ = −r). */
export function sphere(n1, n2, u, r) {
  const first = surface(n1, n2, u, r);
  const u2 = first.v - 2 * r;
  const second = surface(n2, n1, u2, -r);
  // With parallel rays inside (v₁ = ∞) the product of magnifications is 0 × ∞, whose limit is v₂/u.
  return { v1: first.v, u2, v2: second.v, m: Number.isFinite(first.v) ? first.m * second.m : second.v / u };
}

/** Parallel-sided slab of index n₂ in a medium n₁: refraction angle, lateral shift and normal shift. */
export function slab(n1, n2, angle, t) {
  const s = (n1 / n2) * sind(angle);
  need(s < 1, `Total internal reflection: the angle of incidence is at or beyond the critical angle of ${sig(deg(Math.asin(Math.min(1, n2 / n1))))}° for light going from n₁ to n₂`);
  const r = deg(Math.asin(s));
  return { r, lateral: (t * sind(angle - r)) / cosd(r), normal: t * (1 - n1 / n2) };
}

/** "real, inverted, magnified" for an image at v with magnification m. */
export function imageNature(v, m) {
  if (!Number.isFinite(v)) return 'at infinity: the emergent rays are parallel';
  if (v === 0) return 'on the surface itself';
  const size = Math.abs(m) > 1 + 1e-9 ? 'magnified' : Math.abs(m) < 1 - 1e-9 ? 'diminished' : 'same size';
  return `${v > 0 ? 'real' : 'virtual'}, ${m > 0 ? 'erect' : 'inverted'}, ${size}`;
}
