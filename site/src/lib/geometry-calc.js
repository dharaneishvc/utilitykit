// Pure geometry / trigonometry helpers for the geometry tools.
import { fail } from '../core/kit.js';

const PI = Math.PI;
const D2R = PI / 180;
const clamp1 = (x) => Math.max(-1, Math.min(1, x));

/** Area of a circular segment with radius r and central angle th (radians). */
export const segmentArea = (r, th) => (r * r * (th - Math.sin(th))) / 2;

/**
 * Solve a triangle from three known values (sides a, b, c; angles A, B, C in degrees,
 * A opposite a). Missing values are null. Returns { case, solutions: [{a,b,c,A,B,C}] }.
 */
export function solveTriangle(known) {
  const sides = ['a', 'b', 'c'];
  const angs = ['A', 'B', 'C'];
  const has = (k) => known[k] != null;
  const nS = sides.filter(has).length;
  const nA = angs.filter(has).length;
  if (nS + nA !== 3) fail('Enter exactly three values (at least one of them a side)');
  if (nS === 0) fail('Three angles fix the shape but not the size: enter at least one side');
  for (const k of sides) if (has(k) && !(known[k] > 0)) fail(`Side ${k} must be greater than 0`);
  for (const k of angs) if (has(k) && !(known[k] > 0 && known[k] < 180)) fail(`Angle ${k} must be between 0° and 180°`);
  const sinA = (x) => Math.sin(x * D2R);
  const finish = (s) => {
    const out = { ...s };
    for (const k of ['a', 'b', 'c', 'A', 'B', 'C']) if (!(out[k] > 0)) fail('No triangle exists with these values');
    return out;
  };

  if (nS === 3) {
    const { a, b, c } = known;
    const [x, y, z] = [a, b, c].sort((p, q) => q - p);
    if (!(y + z > x)) fail('These sides cannot form a triangle (each side must be shorter than the other two combined)');
    const ang = (o, p, q) => Math.acos(clamp1((p * p + q * q - o * o) / (2 * p * q))) / D2R;
    const A = ang(a, b, c);
    const B = ang(b, a, c);
    return { case: 'SSS', solutions: [finish({ a, b, c, A, B, C: 180 - A - B })] };
  }

  if (nA === 2) {
    const s = { ...known };
    const miss = angs.find((k) => !has(k));
    s[miss] = 180 - angs.filter(has).reduce((t, k) => t + known[k], 0);
    if (!(s[miss] > 0)) fail('The two angles must add up to less than 180°');
    const side = sides.find(has);
    const ratio = s[side] / sinA(s[side.toUpperCase()]);
    for (const k of sides) if (!has(k)) s[k] = ratio * sinA(s[k.toUpperCase()]);
    const between = !has(side.toUpperCase());
    return { case: between ? 'ASA' : 'AAS', solutions: [finish(s)] };
  }

  // Two sides and one angle.
  const angK = angs.find(has);
  const opp = angK.toLowerCase();
  if (!has(opp)) {
    // SAS: the angle is between the two known sides.
    const [p, q] = sides.filter(has);
    const s = { ...known };
    const g = known[angK] * D2R;
    s[opp] = Math.sqrt(Math.max(0, known[p] ** 2 + known[q] ** 2 - 2 * known[p] * known[q] * Math.cos(g)));
    const ang = (o, x, y) => Math.acos(clamp1((x * x + y * y - o * o) / (2 * x * y))) / D2R;
    s[p.toUpperCase()] = ang(s[p], s[q], s[opp]);
    s[q.toUpperCase()] = 180 - s[angK] - s[p.toUpperCase()];
    return { case: 'SAS', solutions: [finish(s)] };
  }
  // SSA (ambiguous case): known angle X opposite side x, plus another side y.
  const y = sides.find((k) => has(k) && k !== opp);
  const Y = y.toUpperCase();
  const z = sides.find((k) => k !== opp && k !== y);
  const Z = z.toUpperCase();
  const X = known[angK];
  const sinY = (known[y] * sinA(X)) / known[opp];
  if (sinY > 1 + 1e-12) fail('No triangle exists: the side opposite the angle is too short');
  const y1 = Math.asin(clamp1(sinY)) / D2R;
  const cands = Math.abs(sinY - 1) < 1e-12 ? [90] : [y1, 180 - y1];
  const solutions = [];
  for (const yy of cands) {
    if (X + yy >= 180 - 1e-9) continue;
    const s = { ...known, [Y]: yy, [Z]: 180 - X - yy };
    s[z] = (known[opp] * sinA(s[Z])) / sinA(X);
    solutions.push(finish(s));
  }
  if (!solutions.length) fail('No triangle exists with these values');
  return { case: 'SSA', solutions };
}

/**
 * Liquid volume in a tank (all lengths in the same unit).
 * shape: 'vcyl' (d, h), 'hcyl' (d, length), 'rect' (length, width, height), 'sphere' (d).
 * fill: liquid depth (null = full). Returns { total, filled, maxFill }.
 */
export function tankVolume(shape, { d, len, w, h }, fill) {
  let total;
  let maxFill;
  let filledAt;
  if (shape === 'vcyl') {
    const r = d / 2;
    total = PI * r * r * h;
    maxFill = h;
    filledAt = (f) => PI * r * r * f;
  } else if (shape === 'hcyl') {
    const r = d / 2;
    total = PI * r * r * len;
    maxFill = d;
    filledAt = (f) => (r * r * Math.acos(clamp1((r - f) / r)) - (r - f) * Math.sqrt(Math.max(0, 2 * r * f - f * f))) * len;
  } else if (shape === 'rect') {
    total = len * w * h;
    maxFill = h;
    filledAt = (f) => len * w * f;
  } else if (shape === 'sphere') {
    const r = d / 2;
    total = (4 / 3) * PI * r ** 3;
    maxFill = d;
    filledAt = (f) => (PI * f * f * (3 * r - f)) / 3;
  } else fail('Unknown tank shape');
  if (fill == null) return { total, filled: total, maxFill };
  if (fill < 0) fail('Liquid depth cannot be negative');
  if (fill > maxFill * (1 + 1e-12)) fail('Liquid depth cannot exceed the tank height/diameter');
  return { total, filled: Math.min(total, filledAt(Math.min(fill, maxFill))), maxFill };
}

/** Parse an angle in DMS ("12° 30' 15\"", "12 30 15", "12:30:15", "-12d30m") → decimal degrees. */
export function parseAngle(s) {
  const t = String(s ?? '').trim().replace(/[−–]/g, '-');
  if (!t) fail('Enter an angle');
  const neg = t.startsWith('-');
  const body = t.replace(/^[-+]/, '');
  const nums = body.split(/[°º:'’′"”″dms\s]+/i).filter(Boolean);
  if (!nums.length || nums.length > 3 || /[^0-9.°º:'’′"”″dms\s,]/i.test(body)) fail('Enter degrees, minutes and seconds like 12° 30\' 15" or 12 30 15');
  const v = nums.map((x) => {
    const n = Number(x.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) fail(`"${x}" is not a valid number`);
    return n;
  });
  if (v.length > 1 && (v[1] >= 60 || (v[2] ?? 0) >= 60)) fail('Minutes and seconds must be less than 60');
  const deg = v[0] + (v[1] ?? 0) / 60 + (v[2] ?? 0) / 3600;
  return neg ? -deg : deg;
}

/** Decimal degrees → 'D° M′ S″' (seconds to `dp` decimals). */
export function toDMS(x, dp = 2) {
  const neg = x < 0;
  const a = Math.abs(x);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = Number(((a - d - m / 60) * 3600).toFixed(dp));
  if (s >= 60) { s -= 60; m += 1; }
  if (m >= 60) { m -= 60; d += 1; }
  return `${neg ? '−' : ''}${d}° ${m}′ ${s}″`;
}

// Exact values at multiples of 30° and 45°: [sin, cos] as strings.
const EXACT = {
  0: ['0', '1'], 30: ['1/2', '√3/2'], 45: ['√2/2', '√2/2'], 60: ['√3/2', '1/2'], 90: ['1', '0'],
};
const neg = (s) => (s === '0' ? '0' : s.startsWith('−') ? s.slice(1) : `−${s}`);
const RECIP = { 0: 'Not defined', 1: '1', '1/2': '2', '√2/2': '√2', '√3/2': '2√3/3', '√3/3': '√3', '√3': '√3/3', '2': '1/2', '√2': '√2/2', '2√3/3': '√3/2' };
const recip = (s) => (s.startsWith('−') ? neg(RECIP[s.slice(1)]) : RECIP[s]);
const DIV = (a, b) => {
  if (b === '0') return 'Not defined';
  if (a === '0') return '0';
  const sg = a.startsWith('−') !== b.startsWith('−');
  const x = a.replace('−', '');
  const y = b.replace('−', '');
  const key = `${x}|${y}`;
  const T = { '1/2|√3/2': '√3/3', '√3/2|1/2': '√3', '√2/2|√2/2': '1', '1|1': '1' };
  const r = x === y ? '1' : T[key];
  return sg ? neg(r) : r;
};

/** Exact sin/cos/tan/csc/sec/cot strings for degree angles that are multiples of 30° or 45°, else null. */
export function specialTrig(degAngle) {
  if (!Number.isFinite(degAngle) || !(Number.isInteger(degAngle / 30) || Number.isInteger(degAngle / 45))) return null;
  const a = ((degAngle % 360) + 360) % 360;
  const q = Math.floor(a / 90);
  const r = a - 90 * q;
  let [s, c] = EXACT[r];
  for (let i = 0; i < q; i++) [s, c] = [c, neg(s)];
  return { sin: s, cos: c, tan: DIV(s, c), csc: recip(s), sec: recip(c), cot: DIV(c, s) };
}

/** Circle through three points → { cx, cy, r }. Fails for collinear points. */
export function circleFrom3([x1, y1], [x2, y2], [x3, y3]) {
  const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  const scale = Math.max(1, ...[x1, y1, x2, y2, x3, y3].map(Math.abs)) ** 2;
  if (Math.abs(d) <= 1e-12 * scale) fail('The three points are collinear (or repeated), so no circle passes through them');
  const s1 = x1 * x1 + y1 * y1;
  const s2 = x2 * x2 + y2 * y2;
  const s3 = x3 * x3 + y3 * y3;
  const cx = (s1 * (y2 - y3) + s2 * (y3 - y1) + s3 * (y1 - y2)) / d;
  const cy = (s1 * (x3 - x2) + s2 * (x1 - x3) + s3 * (x2 - x1)) / d;
  return { cx, cy, r: Math.hypot(x1 - cx, y1 - cy) };
}

/**
 * Coordinate conversions. Angles in radians. Spherical uses the physics/ISO convention:
 * r, θ = polar angle from +z, φ = azimuth from +x.
 * from: 'cart2' [x,y] | 'polar' [r,θ] | 'cart3' [x,y,z] | 'cyl' [ρ,φ,z] | 'sph' [r,θ,φ]
 */
export function convertCoords(from, p) {
  const tidy = (v) => (Math.abs(v) < 1e-12 * Math.max(1, ...p.map(Math.abs)) ? 0 : v);
  if (from === 'cart2' || from === 'polar') {
    const [x, y] = from === 'cart2' ? p : [p[0] * Math.cos(p[1]), p[0] * Math.sin(p[1])];
    return { cart2: [tidy(x), tidy(y)], polar: [Math.hypot(x, y), Math.atan2(y, x)] };
  }
  let x;
  let y;
  let z;
  if (from === 'cart3') [x, y, z] = p;
  else if (from === 'cyl') [x, y, z] = [p[0] * Math.cos(p[1]), p[0] * Math.sin(p[1]), p[2]];
  else if (from === 'sph') [x, y, z] = [p[0] * Math.sin(p[1]) * Math.cos(p[2]), p[0] * Math.sin(p[1]) * Math.sin(p[2]), p[0] * Math.cos(p[1])];
  else fail('Unknown coordinate system');
  [x, y, z] = [x, y, z].map(tidy);
  const rho = Math.hypot(x, y);
  const r = Math.hypot(x, y, z);
  return { cart3: [x, y, z], cyl: [rho, Math.atan2(y, x), z], sph: [r, r === 0 ? 0 : Math.acos(Math.max(-1, Math.min(1, z / r))), Math.atan2(y, x)] };
}
