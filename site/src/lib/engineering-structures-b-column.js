// Axially loaded rectangular RCC column to IS 456:2000 (Cl. 25.1.2, 25.4, 26.5.3, 39.3 and 39.7). Pure: no DOM.

import { fail } from '../core/kit.js';

export const SLENDER = 12; // le/D above this makes a column slender (Cl. 25.1.2)
export const MIN_PERCENT = 0.8; // Cl. 26.5.3.1(a)
export const MAX_PERCENT = 6;
export const TIE_SIZES = [6, 8, 10, 12, 16];

export const barArea = (d) => (Math.PI * d * d) / 4;

/** Minimum eccentricity (mm) for an unsupported length L and the lateral dimension `dim` in the plane of bending (Cl. 25.4). */
export const minEccentricity = (L, dim) => Math.max(L / 500 + dim / 30, 20);

/** Additional moment (kN·m) of a slender column: Pu in kN, `dim` in mm and the slenderness ratio le/dim (Cl. 39.7.1, k = 1). */
export const additionalMoment = (pu, dim, ratio) => (pu * dim * ratio ** 2) / 2e6;

/** Capacity (N) of a short column: 0.4·fck·Ac + 0.67·fy·Asc with Ac = Ag − Asc (Cl. 39.3). */
export const axialCapacity = (fck, fy, ag, asc) => 0.4 * fck * (ag - asc) + 0.67 * fy * asc;

/** Steel (mm²) that makes the capacity equal to the factored load `pu` (N); 0 when the concrete alone carries it. */
export const requiredSteel = (pu, fck, fy, ag) => Math.max(0, (pu - 0.4 * fck * ag) / (0.67 * fy - 0.4 * fck));

/** Lateral ties (Cl. 26.5.3.2): a quarter of the main bar and at least 6 mm; pitch within the least of the least dimension, 16 bars and 300 mm, rounded down to 25 mm. */
export function ties(bar, least) {
  const limit = Math.min(least, 16 * bar, 300);
  return { dia: TIE_SIZES.find((t) => t >= Math.max(bar / 4, 6)), limit, pitch: Math.floor(limit / 25) * 25 };
}

/**
 * Bars round the perimeter of the corner-bar centres (w × h mm) with no gap over 300 mm (Cl. 26.5.3.1(g)). Gives the number of
 * bars (`count` raised to the fewest that satisfy the gap, and to an even number for a symmetrical layout), the gaps along the
 * sides of length w and h, and the number of gaps `kw` and `kh` on each such side.
 */
export function layout(w, h, count) {
  let kw = Math.ceil(w / 300 - 1e-9);
  let kh = Math.ceil(h / 300 - 1e-9);
  const n = Math.max(2 * (kw + kh), count + (count % 2));
  for (let pairs = (n - 2 * (kw + kh)) / 2; pairs > 0; pairs--) {
    if (w / kw >= h / kh) kw++;
    else kh++;
  }
  return { n, kw, kh, gapW: w / kw, gapH: h / kh };
}

/**
 * Design of a b × D column (mm) for the factored load pu (kN) with unsupported length L, effective length factors kx (about the
 * direction of D) and ky (direction of b), concrete fck and steel fy (N/mm²), one main bar size and the clear cover to the ties.
 * When the equation of Cl. 39.3 applies (short, minimum eccentricity within 0.05 of the dimension) it gives the steel and bars;
 * otherwise it gives the moments and the SP 16 chart parameters for a design with moment.
 */
export function columnDesign({ pu, b, D, fck, fy, L, kx, ky, bar, cover }) {
  const ag = b * D;
  const rx = (kx * L) / D;
  const ry = (ky * L) / b;
  const ex = minEccentricity(L, D);
  const ey = minEccentricity(L, b);
  const tie = ties(bar, Math.min(b, D));
  const c = cover + tie.dia + bar / 2; // centre of the corner bars from the face
  if (Math.min(b, D) <= 2 * c) fail(`A ${b} × ${D} mm section is too small for ${cover} mm cover, ${tie.dia} mm ties and ${bar} mm bars: use a smaller bar or cover, or a bigger section`);
  const axial = rx <= SLENDER && ry <= SLENDER && ex <= D / 20 && ey <= b / 20;
  const addX = rx > SLENDER ? additionalMoment(pu, D, rx) : 0;
  const addY = ry > SLENDER ? additionalMoment(pu, b, ry) : 0;
  const mux = (pu * ex) / 1000 + addX;
  const muy = (pu * ey) / 1000 + addY;
  const d = {
    ag, rx, ry, ex, ey, axial, tie, mux, muy, addX, addY,
    chart: { p: (pu * 1000) / (fck * ag), mx: (mux * 1e6) / (fck * ag * D), my: (muy * 1e6) / (fck * ag * b), dx: c / D, dy: c / b },
  };
  if (!axial) return d;

  const min = (MIN_PERCENT / 100) * ag;
  const max = (MAX_PERCENT / 100) * ag;
  const asc = requiredSteel(pu * 1000, fck, fy, ag);
  if (asc > max) fail(`The load needs ${+((asc / ag) * 100).toFixed(1)}% steel, above the ${MAX_PERCENT}% limit: use a bigger section or a higher concrete grade`);
  const area = barArea(bar);
  const lay = layout(b - 2 * c, D - 2 * c, Math.ceil(Math.max(asc, min) / area - 1e-9));
  const provided = lay.n * area;
  if (provided > max) fail(`${lay.n} bars of ${bar} mm (${+((provided / ag) * 100).toFixed(1)}%) exceed the ${MAX_PERCENT}% limit: use smaller bars or a bigger section`);
  const clear = Math.min(lay.gapW, lay.gapH) - bar;
  const room = Math.max(bar, 25); // least clear distance between bars: the bar size, or 20 mm aggregate + 5 mm (Cl. 26.3.2)
  if (clear < room) fail(`${lay.n} bars of ${bar} mm are too crowded round a ${b} × ${D} mm section (clear spacing ${Math.floor(clear)} mm, at least ${room} mm needed): use bigger bars or a bigger section`);
  return { ...d, asc, min, max, area, provided, ...lay, clear, capacity: axialCapacity(fck, fy, ag, provided) / 1000 };
}
