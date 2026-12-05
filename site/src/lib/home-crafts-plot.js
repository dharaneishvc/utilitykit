// Plot and field area from tape measurements: Heron's formula, four-sided plots, triangle lists and chain-survey offsets. Pure: no DOM.

import { fail } from '../core/kit.js';
import { dataLines, lineNumbers } from './home-crafts-lines.js';

// Legal definitions: 1 ft = 0.3048 m, 1 yd = 0.9144 m, so 1 sq ft = 0.09290304 m² and 1 gaj (sq yd) = 0.83612736 m².
export const METRES = { metre: 1, foot: 0.3048, yard: 0.9144 };
const M2_PER_SQFT = 0.09290304;
const M2_PER_GAJ = 0.83612736;

/** Land area in every unit people use: 1 guntha = 1089 sq ft, 1 cent = 435.6 sq ft, 1 acre = 43,560 sq ft. */
export function landAreas(m2) {
  const sqft = m2 / M2_PER_SQFT;
  return { m2, sqft, gaj: m2 / M2_PER_GAJ, guntha: sqft / 1089, cent: sqft / 435.6, acre: sqft / 43560, hectare: m2 / 1e4 };
}

/** Area of a triangle from its three sides (Kahan's form keeps needle-like triangles accurate); null when no such triangle exists. */
export function heron(a, b, c) {
  const [x, y, z] = [a, b, c].sort((p, q) => q - p);
  return x < y + z ? Math.sqrt((x + (y + z)) * (z - (x - y)) * (z + (x - y)) * (x + (y - z))) / 4 : null;
}

/** Triangle with its semi-perimeter and area; `what` names the sides in the error message. */
export function triangle(sides, what) {
  const area = heron(...sides);
  if (area === null) fail(`${what} (${sides.join(', ')}) do not form a triangle: the longest side must be shorter than the other two added together`);
  return { sides, s: (sides[0] + sides[1] + sides[2]) / 2, area };
}

/** Four-sided plot ABCD with AB = a, BC = b, CD = c, DA = d and diagonal AC = e: two triangles that share the diagonal. */
export function quadrilateral(a, b, c, d, e) {
  const abc = triangle([a, b, e], 'Sides a, b and diagonal e');
  const acd = triangle([c, d, e], 'Sides c, d and diagonal e');
  return { triangles: [abc, acd], area: abc.area + acd.area, perimeter: a + b + c + d };
}

/** One triangle per line, "a, b, c". */
export function parseTriangles(text) {
  return dataLines(text, 40, 'Triangles').map((line, i) => {
    const sides = lineNumbers(line, i + 1, 3, 'Triangles', 'the 3 sides separated by commas, e.g. 30, 40, 50');
    if (sides.some((x) => x <= 0)) fail(`Triangles, line ${i + 1}: sides must be greater than 0`);
    return triangle(sides, `Triangle ${i + 1}`);
  });
}

/** One offset per line, "distance along the baseline, offset at right angles". */
export function parseOffsets(text) {
  const points = dataLines(text, 60, 'Offsets').map((line, i) => {
    const [x, y] = lineNumbers(line, i + 1, 2, 'Offsets', 'the distance along the baseline and the offset, e.g. 10, 6');
    if (y < 0) fail(`Offsets, line ${i + 1}: offsets cannot be negative (measure every offset on the same side of the baseline)`);
    return { x, y };
  });
  if (points.length < 2) fail('Offsets: enter at least 2 lines (distance and offset)');
  points.forEach((p, i) => {
    if (i && p.x <= points[i - 1].x) fail(`Offsets, line ${i + 1}: the distance must be larger than on the line above (${points[i - 1].x})`);
  });
  return points;
}

/** Trapezoidal-rule area of the strips between offsets, and Simpson's rule when the spacing is equal with an odd number of offsets. */
export function offsetAreas(points) {
  const strips = points.slice(1).map((p, i) => {
    const q = points[i];
    return { from: q.x, to: p.x, y0: q.y, y1: p.y, width: p.x - q.x, area: ((p.x - q.x) * (q.y + p.y)) / 2 };
  });
  const n = points.length;
  const length = points[n - 1].x - points[0].x;
  const h = length / (n - 1);
  const equal = points.every((p, i) => Math.abs(p.x - points[0].x - i * h) <= 1e-9 * h);
  const ends = points[0].y + points[n - 1].y;
  const inner = points.slice(1, -1).reduce((acc, p, i) => acc + p.y * (i % 2 === 0 ? 4 : 2), 0);
  return {
    strips,
    length,
    trapezoid: strips.reduce((acc, s) => acc + s.area, 0),
    simpson: equal && n >= 3 && n % 2 === 1 ? (h / 3) * (ends + inner) : null,
    spacing: equal ? h : null,
  };
}
