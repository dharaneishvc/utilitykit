// Points typed one per line ("A 0 0", "B: 4, 0", "(4, 3)") and the small measurements shared by the coordinate tools. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { Frac, fnum } from './math-num.js';
import { radText, sqrtInt } from './geometry-more-b-trig.js';

const MAX_COORD = 1e9;
const LABEL = /^\s*([A-Za-z][A-Za-z0-9′'’]{0,2})(?=[\s:=(,]|$)/;

/** Parse 1 to `max` points: [{ label, x, y }]. A line may start with a label of up to three characters; missing or repeated labels become A, B, C, … */
export function parsePoints(text, { min = 1, max = 12 } = {}) {
  const lines = String(text ?? '').split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < min || lines.length > max) fail(`Enter ${min === max ? min : `${min} to ${max}`} point${max > 1 ? 's' : ''}, one per line`);
  const points = lines.map((line, i) => {
    const label = LABEL.exec(line)?.[1] ?? '';
    const tokens = line.slice(label.length).replace(/[()[\]:=]/g, ' ').split(/[\s,]+/).filter(Boolean);
    if (tokens.length !== 2) fail(`Line ${i + 1}: enter an x and a y value, like 3, 4 or A 3 4`);
    const [x, y] = tokens.map((t) => {
      const v = parseNumber(t);
      if (Number.isNaN(v)) fail(`Line ${i + 1}: "${t.slice(0, 20)}" is not a number`);
      if (Math.abs(v) > MAX_COORD) fail(`Line ${i + 1}: coordinates must be between −1,000,000,000 and 1,000,000,000`);
      return v;
    });
    return { label, x, y };
  });
  const own = points.map((p) => p.label);
  const keep = own.every(Boolean) && new Set(own).size === own.length;
  return points.map((p, i) => ({ ...p, label: keep ? p.label : String.fromCharCode(65 + i) }));
}

/** Half the signed shoelace sum: positive when the points run anticlockwise. */
export function signedArea(points) {
  return points.reduce((s, p, i) => {
    const q = points[(i + 1) % points.length];
    return s + p.x * q.y - q.x * p.y;
  }, 0) / 2;
}

/** A length from its square: 5, 2√5 ≈ 4.4721360 (exact when the square is a whole number) or a plain decimal. */
export function lengthText(d2) {
  const d = Math.sqrt(d2);
  if (Number.isInteger(d)) return String(d);
  return Number.isSafeInteger(d2) ? `${radText(sqrtInt(d2))} ≈ ${fnum(d, 8)}` : fnum(d, 8);
}

/** Slope of the direction (dx, dy) as a fraction or decimal; "not defined (vertical)" for a vertical line. */
export function slopeText(dx, dy) {
  if (Math.abs(dx) <= 1e-12 * Math.abs(dy)) return 'not defined (vertical)';
  return Number.isInteger(dx) && Number.isInteger(dy) ? String(new Frac(dy, dx)) : fnum(dy / dx, 8);
}

export const pointText = (x, y) => `(${fnum(x, 10)}, ${fnum(y, 10)})`;
