// Class 11-12 biology practicals: microscope size, stomatal index, osmosis in potato and potometer uptake. Pure: no DOM access.
import { fail, parseList } from '../core/kit.js';

export const MAX_POINTS = 60;

/** Total magnification and the actual size of a specimen whose image or drawing measures `image` mm. */
export function microscope(eyepiece, objective, image) {
  const total = eyepiece * objective;
  return { total, mm: image / total, um: (image * 1000) / total };
}

/** Stomatal index (stomata as a share of all epidermal cells counted, stomata included) and, from the field area in mm², the densities per mm². */
export function stomatalIndex(stomata, epidermal, area) {
  const cells = stomata + epidermal;
  if (!cells) fail('Count at least one stoma or epidermal cell');
  return { cells, index: (stomata / cells) * 100, frequency: area == null ? null : stomata / area, epidermalDensity: area == null ? null : epidermal / area };
}

/** Percentage change in mass of the tissue between the start and the end of an osmosis experiment. */
export const percentChange = (initial, final) => ((final - initial) / initial) * 100;

/** Lines of "concentration, % change" as [concentration, mean % change, readings] sorted by concentration; readings at one concentration are averaged. */
export function parsePoints(text) {
  const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length > MAX_POINTS) fail(`Enter at most ${MAX_POINTS} lines`);
  const sums = new Map();
  lines.forEach((line, i) => {
    const xs = parseList(line, { label: `Line ${i + 1}` });
    if (xs.length !== 2) fail(`Line ${i + 1}: enter a concentration and a % change, separated by a comma`);
    const [conc, change] = xs;
    const [total, n] = sums.get(conc) ?? [0, 0];
    sums.set(conc, [total + change, n + 1]);
  });
  return [...sums].map(([conc, [total, n]]) => [conc, total / n, n]).sort((a, b) => a[0] - b[0]);
}

/** Concentration where the % change in mass crosses zero (the isotonic point), by linear interpolation between the first two neighbouring points that bracket zero; null if none do. */
export function isotonic(points) {
  for (let i = 0; i < points.length; i++) {
    const [conc, change] = points[i];
    if (change === 0) return { conc, from: conc, to: conc };
    const next = points[i + 1];
    if (next && change * next[1] < 0) return { conc: conc + ((next[0] - conc) * change) / (change - next[1]), from: conc, to: next[0] };
  }
  return null;
}

/** Water taken up (mm³) as the bubble moves `bubble` mm in a capillary of radius `radius` mm, the rate per minute and, with a leaf area in cm², per cm² of leaf. */
export function potometer(radius, bubble, minutes, leafArea) {
  const volume = Math.PI * radius ** 2 * bubble;
  return { volume, rate: volume / minutes, speed: bubble / minutes, perLeaf: leafArea == null ? null : volume / minutes / leafArea };
}
