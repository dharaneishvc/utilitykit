// Quantity helpers: earthwork from cross-sections and roof sheeting. Pure: no DOM.

import { fail, sum } from '../core/kit.js';

export const MAX_STATIONS = 200;
export const CAP_LAP = 0.15; // overlap between neighbouring ridge caps, m
const DEG = Math.PI / 180;
// A rounding-noise guard: an exact multiple must not tip into one piece too many.
const ceil = (x) => Math.ceil(x - 1e-9);

const numbers = (line) => line.split(/[\s,;]+/).filter(Boolean).map((t) => Number(t.replace(/[−–]/g, '-')));

/** Parse lines of "chainage, height at the centre line" into stations sorted by chainage. */
export function parseStations(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > MAX_STATIONS) fail(`Enter between 2 and ${MAX_STATIONS} stations, one per line`);
  const stations = lines.map((line, i) => {
    const [ch, h, ...extra] = numbers(line);
    if (!Number.isFinite(ch) || !Number.isFinite(h) || extra.length) fail(`Line ${i + 1}: write the chainage and the height at the centre line, for example "20, 1.2"`);
    if (h < 0 || h > 1000) fail(`Line ${i + 1}: the height must be between 0 and 1000 m (a run that changes from cut to fill needs separate zero-points)`);
    if (Math.abs(ch) > 1e7) fail(`Line ${i + 1}: the chainage must be within ±10,000,000 m`);
    return { ch, h };
  });
  stations.sort((a, b) => a.ch - b.ch);
  stations.forEach((s, i) => {
    if (i && s.ch === stations[i - 1].ch) fail(`Chainage ${s.ch} m is listed twice`);
  });
  return stations;
}

/**
 * Level-ground sections A = h(b + s·h) and the volume of every interval by the mean end-area rule and by the prismoidal rule.
 * For a uniform side slope and a height that changes linearly the prismoidal volume is exact: it is the end-area volume
 * minus the correction s·L·(h1 − h2)²/6.
 */
export function earthwork(stations, width, side) {
  const sections = stations.map(({ ch, h }) => ({ ch, h, area: h * (width + side * h) }));
  const intervals = sections.slice(1).map((q, i) => {
    const p = sections[i];
    const length = q.ch - p.ch;
    const endArea = (length * (p.area + q.area)) / 2;
    const correction = (side * length * (p.h - q.h) ** 2) / 6;
    return { length, endArea, correction, prismoidal: endArea - correction };
  });
  const total = (key) => sum(intervals.map((v) => v[key]));
  return { sections, intervals, length: sum(intervals.map((v) => v.length)), endArea: total('endArea'), correction: total('correction'), prismoidal: total('prismoidal') };
}

/** Pieces of length `size`, each overlapping the next by `lap`, needed to cover `span`. */
export const pieces = (span, size, lap) => (span <= size ? 1 : ceil((span - lap) / (size - lap)));

/** Sheets, rows, ridge caps and fasteners for a gable or mono-pitch roof. */
export function roofSheets({ gable, l, span, slope, eave, gab, sl, sw, side, end, waste, fix, cap }) {
  if (side >= sw - 0.1) fail('The side lap leaves less than 0.1 m of cover per sheet; it must be well below the sheet width');
  if (end >= sl - 0.1) fail('The end lap leaves less than 0.1 m of cover per sheet; it must be well below the sheet length');
  const sides = gable ? 2 : 1;
  const run = gable ? span / 2 + eave : span + 2 * eave;
  const slopeLength = run / Math.cos(slope * DEG);
  const ridge = l + 2 * gab;
  const across = pieces(ridge, sw, side);
  const rows = pieces(slopeLength, sl, end);
  const net = across * rows * sides;
  const sheets = ceil(net * (1 + waste / 100));
  return {
    sides, run, slopeLength, ridge, across, rows, net, sheets,
    area: slopeLength * ridge * sides,
    cover: sw - side,
    caps: gable ? pieces(ridge, cap, CAP_LAP) : 0,
    fasteners: sheets * fix,
  };
}
