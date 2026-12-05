// Surveying helpers: angle parsing (decimal, D-M-S, quadrantal), bearing conversions and traverse adjustment.
import { fail } from '../core/kit.js';

const norm360 = (x) => ((x % 360) + 360) % 360;

function parseDms(s, label) {
  const parts = s.trim().split(/[°'"′″:dDmMsS\s]+/).filter(Boolean);
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$|^\.\d+$/.test(p))) fail(`${label}: enter degrees like 45.5, 45 30 15 or 45°30'15"`);
  const [d, m = 0, sec = 0] = parts.map(Number);
  if (parts.length > 1 && !Number.isInteger(d)) fail(`${label}: degrees must be whole when minutes are given`);
  if (m >= 60 || sec >= 60) fail(`${label}: minutes and seconds must be below 60`);
  return d + m / 60 + sec / 3600;
}

/** Whole-circle bearing in degrees from "123.5", "123 30 00", "123°30'" or quadrantal "S 56 30 E". */
export function parseBearing(text, label = 'Bearing') {
  const s = String(text).trim().toUpperCase();
  if (!s) fail(`${label} is required`);
  if (s.length > 40) fail(`${label} is too long`);
  const q = /^([NS])\s*(.*?)\s*([EW])$/.exec(s);
  if (q) {
    const a = parseDms(q[2], label);
    if (a > 90) fail(`${label}: a quadrantal bearing must be between 0° and 90°`);
    if (q[1] === 'N') return q[3] === 'E' ? a : norm360(360 - a);
    return q[3] === 'E' ? 180 - a : 180 + a;
  }
  const a = parseDms(s, label);
  if (a >= 360) fail(`${label}: a whole-circle bearing must be below 360°`);
  return a;
}

/** Degrees → 45° 30′ 15″ (seconds rounded to `dp` decimals). */
export function fmtDms(deg, dp = 0) {
  const f = 10 ** dp;
  let total = Math.round(Math.abs(deg) * 3600 * f) / f;
  const d = Math.floor(total / 3600);
  total -= d * 3600;
  const m = Math.floor(total / 60 + 1e-9);
  const s = Math.max(0, total - m * 60);
  return `${deg < 0 ? '−' : ''}${d}° ${String(m).padStart(2, '0')}′ ${s.toFixed(dp).padStart(dp ? 3 + dp : 2, '0')}″`;
}

/** Quadrantal (reduced) bearing text for a whole-circle bearing. */
export function toQuadrantal(wcb) {
  const b = norm360(wcb);
  if (b <= 90) return `N ${fmtDms(b)} E`;
  if (b <= 180) return `S ${fmtDms(180 - b)} E`;
  if (b <= 270) return `S ${fmtDms(b - 180)} W`;
  return `N ${fmtDms(360 - b)} W`;
}

export const backBearing = (wcb) => norm360(wcb + 180);
export { norm360 };

/**
 * Closed traverse by latitudes/departures with Bowditch (compass) or transit rule adjustment.
 * legs: [{ len, brg }] with brg = whole-circle bearing in degrees.
 */
export function traverse(legs, method = 'bowditch') {
  const r = Math.PI / 180;
  const raw = legs.map(({ len, brg }) => ({ len, brg, lat: len * Math.cos(brg * r), dep: len * Math.sin(brg * r) }));
  const sumL = raw.reduce((a, x) => a + x.lat, 0);
  const sumD = raw.reduce((a, x) => a + x.dep, 0);
  const per = raw.reduce((a, x) => a + x.len, 0);
  const absL = raw.reduce((a, x) => a + Math.abs(x.lat), 0);
  const absD = raw.reduce((a, x) => a + Math.abs(x.dep), 0);
  const out = raw.map((x) => {
    const cl = method === 'transit' ? (absL ? (-sumL * Math.abs(x.lat)) / absL : 0) : (-sumL * x.len) / per;
    const cd = method === 'transit' ? (absD ? (-sumD * Math.abs(x.dep)) / absD : 0) : (-sumD * x.len) / per;
    return { ...x, cl, cd, latC: x.lat + cl, depC: x.dep + cd };
  });
  const error = Math.hypot(sumL, sumD);
  return { legs: out, sumL, sumD, perimeter: per, error, errorBearing: error ? norm360((Math.atan2(sumD, sumL) * 180) / Math.PI) : 0 };
}
