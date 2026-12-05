// Fabric requirement: rectangular pieces laid out in rows across the fabric width ("shelf" packing). Pure: no DOM.

import { fail, round } from '../core/kit.js';
import { dataLines, lineNumber, isNumeric } from './home-crafts-lines.js';
import { MAX_PIECES, rangeText } from './home-crafts-cutting.js';

const EPS = 1e-9;

/** One piece per line, "name, width, length, quantity": the quantity defaults to 1 and the name may be left out. */
export function parsePieces(text) {
  let total = 0;
  return dataLines(text, 40, 'Pieces').map((line, i) => {
    const tokens = line.split(/\s*[,;\t]\s*/);
    const named = !isNumeric(tokens[0]);
    const numbers = named ? tokens.slice(1) : tokens;
    if (!tokens[0] || numbers.length < 2 || numbers.length > 3) fail(`Pieces, line ${i + 1}: write the name, width, length and quantity like Back, 52, 70, 1`);
    const [w, l, qty = 1] = numbers.map((t) => lineNumber(t, i + 1, 'Pieces'));
    if (!(w > 0) || !(l > 0)) fail(`Pieces, line ${i + 1}: the width and length must be greater than 0`);
    if (!Number.isInteger(qty) || qty < 1) fail(`Pieces, line ${i + 1}: the quantity must be a whole number, 1 or more`);
    total += qty;
    if (total > MAX_PIECES) fail(`Pieces: at most ${MAX_PIECES} pieces in one layout`);
    return { name: named ? tokens[0].slice(0, 30) : `Piece ${i + 1}`, w, l, qty };
  });
}

/** The orientations of a piece that fit the fabric width, as [across, along, turned], the piece as given first. */
const fitting = (u, width, turn) => [[u.a, u.b, false], ...(turn ? [[u.b, u.a, true]] : [])].filter(([across]) => across <= width + EPS);

// How to orient pieces: as given (turned only when it does not fit), or with the shorter side along the fabric.
const POLICIES = [(options) => options[0], (options) => options.reduce((best, o) => (o[1] < best[1] ? o : best))];

/** First-fit decreasing by length along the fabric: each piece joins the first row with room across, else starts a row. */
function pack(units, width) {
  const rows = [];
  for (const u of [...units].sort((p, q) => q.along - p.along || q.across - p.across || p.index - q.index)) {
    let row = rows.find((r) => r.used + u.across <= width + EPS);
    if (!row) rows.push((row = { items: [], used: 0, height: u.along }));
    row.items.push(u);
    row.used += u.across;
  }
  return rows;
}

/**
 * Rows of pieces across a fabric `width`. Allowances: `seam` on every edge and `hem` extra on the length.
 * With `turn`, both orientation policies are tried and the shorter layout wins; the piece as given is kept on a tie.
 */
export function layout(pieces, { width, seam, hem, turn, unit }) {
  const units = pieces.flatMap(({ name, w, l, qty }) => Array.from({ length: qty }, () => ({ name, a: w + 2 * seam, b: l + 2 * seam + hem })));
  units.forEach((u, index) => {
    u.index = index;
    if (!fitting(u, width, turn).length) {
      fail(`${u.name} measures ${round(u.a, 2)} × ${round(u.b, 2)} ${unit} with allowances and does not fit across ${width} ${unit} of fabric${turn ? ', even turned' : ', and turning is off'}: use wider fabric or cut the piece in two`);
    }
  });
  const plans = (turn ? POLICIES : POLICIES.slice(0, 1)).map((pick) => pack(units.map((u) => {
    const [across, along, turned] = pick(fitting(u, width, turn));
    return { ...u, across, along, turned };
  }), width));
  const height = (rows) => rows.reduce((total, r) => total + r.height, 0);
  const rows = plans.reduce((best, plan) => (height(plan) < height(best) - EPS ? plan : best));
  return { rows, height: height(rows), area: units.reduce((total, u) => total + u.a * u.b, 0), count: units.length };
}

/** "Back, Front × 2, Sleeve (turned) × 2". */
export function rowText(row) {
  const groups = new Map();
  for (const { name, turned } of row.items) {
    const label = turned ? `${name} (turned)` : name;
    groups.set(label, (groups.get(label) ?? 0) + 1);
  }
  return [...groups].map(([label, n]) => (n > 1 ? `${label} × ${n}` : label)).join(', ');
}

/** Identical rows grouped: [{ numbers: [1, 2], text, used, height }] in order of first appearance. */
export function groupRows(rows) {
  const groups = new Map();
  rows.forEach((row, i) => {
    const text = rowText(row);
    const key = `${text}|${row.used}|${row.height}`;
    if (!groups.has(key)) groups.set(key, { numbers: [], text, used: row.used, height: row.height });
    groups.get(key).numbers.push(i + 1);
  });
  return [...groups.values()].map((g) => ({ ...g, range: rangeText(g.numbers) }));
}
