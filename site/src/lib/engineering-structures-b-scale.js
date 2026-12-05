// Drawing scales: drawing and real lengths, area and volume factors, and fitting a drawing on an ISO 216 sheet. Pure: no DOM.

import { fail } from '../core/kit.js';

/** A scale 1 : n, where n = real length ÷ drawing length. Imperial n = (feet × 12) ÷ paper inches (1/4" = 1'-0" is 1:48). */
const METRIC = [['1:1', 1], ['1:2', 2], ['1:5', 5], ['1:10', 10], ['1:20', 20], ['1:25', 25], ['1:50', 50], ['1:100', 100], ['1:200', 200], ['1:500', 500], ['1:1000', 1000], ['2:1', 0.5], ['5:1', 0.2], ['10:1', 0.1]];
const IMPERIAL = [['1/8" = 1\'-0"', 96], ['1/4" = 1\'-0"', 48], ['1/2" = 1\'-0"', 24], ['3/4" = 1\'-0"', 16], ['1" = 1\'-0"', 12], ['1" = 10\'', 120], ['1" = 20\'', 240], ['1" = 50\'', 600]];
export const SCALE_LABELS = [...METRIC, ...IMPERIAL].map(([label]) => label);
const N_OF = new Map([...METRIC, ...IMPERIAL]);
const IMPERIAL_LABELS = new Set(IMPERIAL.map(([label]) => label));

/** Millimetres in each length unit. */
export const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
/** ISO 216 sheets as [short side, long side] in mm. */
const SHEETS = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297] };
export const SHEET_NAMES = Object.keys(SHEETS);

export const scaleN = (label, custom) => (label === 'custom' ? custom : N_OF.get(label));
/** 100 → "1 : 100", 0.5 → "2 : 1". */
export const ratioText = (n) => (n >= 1 ? `1 : ${+n.toPrecision(6)}` : `${+(1 / n).toPrecision(6)} : 1`);
/** "1:100" as typed; an imperial scale also shows its ratio, 1/4" = 1'-0" (1 : 48); a custom scale is "1 : 75". */
export const scaleName = (label, n) => (label === 'custom' ? ratioText(n) : IMPERIAL_LABELS.has(label) ? `${label} (${ratioText(n)})` : label);

/** 4000 mm → "13 ft 1.5 in" (nearest 0.1 in). */
export function feetInches(mm) {
  const inches = Math.round((mm / MM.in) * 10) / 10;
  const feet = Math.floor(inches / 12);
  return `${feet} ft ${+(inches - feet * 12).toFixed(1)} in`;
}

/** Printable [long, short] sides in mm after a margin on every edge. */
export function printable(sheet, margin) {
  const [short, long] = SHEETS[sheet];
  if (2 * margin >= short) fail(`A ${margin} mm margin on every edge leaves no drawing area on an ${sheet} sheet (${short} × ${long} mm)`);
  return [long - 2 * margin, short - 2 * margin];
}

const TOL = 1e-9;
const orientation = (w, h, [long, short]) => {
  if (w <= long + TOL && h <= short + TOL) return 'landscape';
  return w <= short + TOL && h <= long + TOL ? 'portrait' : null;
};

/** Every standard scale with the drawn size (mm) of an object (real mm) and whether it fits the printable area, largest scale first. */
export function fitScales(objW, objH, area) {
  return [...METRIC, ...IMPERIAL]
    .map(([label, n]) => ({ label, n, imperial: IMPERIAL_LABELS.has(label), w: objW / n, h: objH / n, fit: orientation(objW / n, objH / n, area) }))
    .sort((a, b) => a.n - b.n);
}

/** The smallest ratio 1 : n (3 significant digits, rounded up so the drawing fits) at which the object fits the printable area either way round. */
export function tightestN(objW, objH, [long, short]) {
  const n = Math.min(Math.max(objW / long, objH / short), Math.max(objW / short, objH / long));
  const step = 10 ** (Math.floor(Math.log10(n)) - 2);
  return Math.ceil(n / step - 1e-9) * step;
}
