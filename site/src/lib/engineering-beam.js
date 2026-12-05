// Shear force and bending moment for statically determinate beams (point load P at a + full-span UDL w).
import { fail } from '../core/kit.js';

/**
 * type 'ss' = simply supported (supports at x = 0 and x = L); 'cant' = cantilever fixed at x = 0, free at x = L.
 * Downward loads positive. Sagging moment positive. side = −1 just left of x, +1 just right.
 */
export function beam(type, L, P, a, w) {
  if (a > L) fail('Point load position must be within the span');
  if (type === 'ss') {
    const RA = (P * (L - a)) / L + (w * L) / 2;
    const RB = (P * a) / L + (w * L) / 2;
    const V = (x, side = 1) => RA - w * x - (x > a || (x === a && side > 0) ? P : 0);
    const M = (x) => RA * x - (w * x * x) / 2 - P * Math.max(0, x - a);
    const cand = [0, L, a];
    if (w > 0) cand.push(RA / w, (RA - P) / w);
    const xs = cand.filter((x) => x >= 0 && x <= L);
    const xMax = xs.reduce((b, x) => (Math.abs(M(x)) > Math.abs(M(b)) ? x : b), 0);
    return { RA, RB, MA: 0, V, M, xMax, Mmax: M(xMax), Vmax: Math.max(Math.abs(RA), Math.abs(RB)) };
  }
  const R = P + w * L;
  const V = (x, side = 1) => w * (L - x) + (x < a || (x === a && side < 0) ? P : 0);
  const M = (x) => -(P * Math.max(0, a - x) + (w * (L - x) ** 2) / 2);
  return { RA: R, RB: 0, MA: M(0), V, M, xMax: 0, Mmax: M(0), Vmax: R };
}

/** Stations for a SF/BM table: n equal divisions plus the load point (shown just left and right). */
export function beamTable(b, L, a, P, n = 10) {
  const xs = [...new Set([...Array.from({ length: n + 1 }, (_, i) => (L * i) / n), a, b.xMax])].sort((p, q) => p - q);
  const rows = [];
  for (const x of xs) {
    if (P && x === a && x > 0 && x < L) {
      rows.push([x, 'just left', b.V(x, -1), b.M(x)], [x, 'just right', b.V(x, 1), b.M(x)]);
    } else rows.push([x, '', b.V(x, x === L ? -1 : 1), b.M(x)]);
  }
  return rows;
}
