// Shaft design by the ASME code equation: equivalent moments, diameter, shear stress and twist. Pure: no DOM.

/** Preferred shaft diameters (mm). */
export const STANDARD_DIAMETERS = [15, 16, 18, 20, 22, 25, 28, 30, 32, 35, 38, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120];
/** Twist limit of a line shaft in degrees per metre. */
export const TWIST_GUIDE = 0.25;
export const KEYWAY_REDUCTION = 0.75;

/** Torque in N·m from power in kW and speed in rpm (9550 = 60 000 / 2π). */
export const shaftTorque = (power, speed) => (9550 * power) / speed;

/** Equivalent twisting moment Te and equivalent bending moment Me (N·m) from the bending moment M, torque T and the factors Km, Kt. */
export function equivalentMoments(M, T, km, kt) {
  const te = Math.hypot(km * M, kt * T);
  return { te, me: (km * M + te) / 2 };
}

/**
 * Outer diameter (mm) of a solid (k = 0) or hollow shaft (k = di/do) with allowable shear stress `tau` (MPa), moments in N·m and axial load F (N):
 * do³(1 − k⁴) = 16/(πτ) · √((Km·M + F·do(1 + k²)/8)² + (Kt·T)²), iterated because do is on both sides.
 */
export function designDiameter({ M, T, F, km, kt, tau, k }) {
  const c = 16 / (Math.PI * tau * (1 - k ** 4));
  const [bending, twisting] = [km * M * 1000, kt * T * 1000];
  let d = Math.cbrt(c * Math.hypot(bending, twisting));
  for (let i = 0; i < 200; i++) {
    const next = Math.cbrt(c * Math.hypot(bending + (F * d * (1 + k * k)) / 8, twisting));
    const done = Math.abs(next - d) <= 1e-12 * next;
    d = next;
    if (done) break;
  }
  return d;
}

/** Maximum shear stress (MPa) in a shaft of outer diameter `d` mm by the same equation. */
export function maxShear({ d, M, T, F, km, kt, k }) {
  const bending = km * M * 1000 + (F * d * (1 + k * k)) / 8;
  return (16 * Math.hypot(bending, kt * T * 1000)) / (Math.PI * d ** 3 * (1 - k ** 4));
}

/** Smallest preferred diameter that is at least `d` mm; above the list the next 10 mm. */
export function standardDiameter(d) {
  const size = STANDARD_DIAMETERS.find((s) => s >= d - 1e-9);
  return size ? { size, listed: true } : { size: Math.ceil(d / 10) * 10, listed: false };
}

/** Angle of twist in degrees over `len` m under torque T (N·m), G in GPa and outer diameter `d` mm. */
export function twistAngle({ T, len, g, d, k }) {
  const J = (Math.PI * (d / 1000) ** 4 * (1 - k ** 4)) / 32;
  return ((T * len) / (g * 1e9 * J)) * (180 / Math.PI);
}

/** Outer diameter (mm) that keeps the twist within `guide` degrees per metre. */
export function stiffDiameter({ T, g, k, guide = TWIST_GUIDE }) {
  return 1000 * ((32 * T) / (Math.PI * g * 1e9 * ((guide * Math.PI) / 180) * (1 - k ** 4))) ** 0.25;
}
