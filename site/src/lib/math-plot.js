// Pure sampling and scaling logic for the function / parametric plotters.

/** Evenly sample y = f(x); non-finite values become NaN (gaps). */
export function sampleFn(f, x0, x1, n = 600) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    let y;
    try { y = f(x); } catch { y = NaN; }
    pts.push([x, Number.isFinite(y) ? y : NaN]);
  }
  return pts;
}

/** Sample a parametric curve (x(t), y(t)). */
export function sampleParam(fx, fy, t0, t1, n = 1000) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    let x;
    let y;
    try { x = fx(t); y = fy(t); } catch { x = NaN; y = NaN; }
    pts.push(Number.isFinite(x) && Number.isFinite(y) ? [x, y] : [NaN, NaN]);
  }
  return pts;
}

/** Polar r(θ) → Cartesian points. */
export const samplePolar = (fr, t0, t1, n = 1000) =>
  sampleParam((t) => fr(t) * Math.cos(t), (t) => fr(t) * Math.sin(t), t0, t1, n);

/**
 * Robust [min, max] for a set of values: ignores extreme outliers (asymptotes)
 * by falling back to the 2nd–98th percentile when the full range is far wider.
 */
export function autoRange(vals, pad = 0.08) {
  const v = vals.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return [-10, 10];
  let lo = v[0];
  let hi = v[v.length - 1];
  const q = (p) => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
  const [qlo, qhi] = [q(0.02), q(0.98)];
  if (qhi > qlo && hi - lo > 6 * (qhi - qlo)) { lo = qlo; hi = qhi; }
  if (hi - lo < 1e-12 * Math.max(1, Math.abs(hi))) { lo -= 1; hi += 1; }
  const d = (hi - lo) * pad;
  return [lo - d, hi + d];
}

/** "Nice" tick values (1, 2, 5 × 10ⁿ steps) covering [lo, hi]. */
export function ticks(lo, hi, target = 8) {
  const raw = (hi - lo) / target;
  if (!(raw > 0) || !Number.isFinite(raw)) return [];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-9; t += step) out.push(Math.abs(t) < step * 1e-9 ? 0 : Number(t.toPrecision(12)));
  return out;
}

/**
 * Split points into drawable polylines: break at gaps and at jumps larger than
 * twice the visible y-range (vertical asymptotes such as tan x).
 */
export function segments(pts, ylo, yhi) {
  const out = [];
  let cur = [];
  const span = yhi - ylo;
  for (const p of pts) {
    const prev = cur[cur.length - 1];
    if (Number.isNaN(p[1]) || Number.isNaN(p[0]) || (prev && Math.abs(p[1] - prev[1]) > 2 * span && (Math.max(p[1], prev[1]) > yhi || Math.min(p[1], prev[1]) < ylo))) {
      if (cur.length > 1) out.push(cur);
      cur = Number.isNaN(p[1]) || Number.isNaN(p[0]) ? [] : [p];
    } else cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
