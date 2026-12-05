// Factor of safety by the classical theories of failure (Shigley, Mechanical Engineering Design, Ch. 5). Pure: no DOM.

/** Principal stresses in descending order; a plane stress state has a zero out-of-plane principal stress. */
export function principalStresses({ state, sx, sy, txy, p1, p2, p3 }) {
  if (state === 'principal') return [p1, p2, p3].sort((a, b) => b - a);
  const centre = (sx + sy) / 2;
  const radius = Math.hypot((sx - sy) / 2, txy);
  return [centre + radius, centre - radius, 0].sort((a, b) => b - a);
}

const vonMises = (a, b, c) => Math.sqrt(((a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2) / 2);

/**
 * Equivalent stress, the strength it is compared with and the factor of safety (Infinity when the equivalent stress is zero)
 * of each theory for principal stresses s = [σ1, σ2, σ3]. `m`: material ('ductile' or 'brittle'), sy, sut, suc, nu.
 */
export function theories([s1, s2, s3], m) {
  const rows = [];
  const add = (name, eq, limit) => rows.push({ name, eq, limit, n: eq > 0 ? limit / eq : Infinity });
  if (m.material === 'ductile') {
    const strain = Math.max(...[[s1, s2, s3], [s2, s1, s3], [s3, s1, s2]].map(([a, b, c]) => Math.abs(a - m.nu * (b + c))));
    add('Maximum principal stress (Rankine)', Math.max(Math.abs(s1), Math.abs(s3)), m.sy);
    add('Maximum shear stress (Tresca)', s1 - s3, m.sy);
    add('Distortion energy (von Mises)', vonMises(s1, s2, s3), m.sy);
    add('Maximum principal strain (St Venant)', strain, m.sy);
    add('Total strain energy (Haigh)', Math.sqrt(Math.max(0, s1 ** 2 + s2 ** 2 + s3 ** 2 - 2 * m.nu * (s1 * s2 + s2 * s3 + s3 * s1))), m.sy);
  } else {
    const tension = s1 > 0 ? m.sut / s1 : Infinity;
    const compression = s3 < 0 ? m.suc / -s3 : Infinity;
    if (tension <= compression) add('Maximum normal stress (Rankine)', s1, m.sut);
    else add('Maximum normal stress (Rankine)', -s3, m.suc);
    if (s1 >= 0 && s3 <= 0) add('Coulomb-Mohr', s1 - (m.sut / m.suc) * s3, m.sut);
    else if (s3 > 0) add('Coulomb-Mohr', s1, m.sut);
    else add('Coulomb-Mohr', -s3, m.suc);
  }
  return rows;
}
