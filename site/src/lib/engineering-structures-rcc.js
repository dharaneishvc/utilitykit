// IS 456:2000 helpers: limit-state flexure and shear of beams, bar choice, development and lap length. Pure: no DOM.

import { fail, round } from '../core/kit.js';

const ES = 200000;
const FCC = 0.446; // design stress block of concrete, 0.67 fck / 1.5

export const GRADES = [20, 25, 30, 35, 40];
export const STEELS = [250, 415, 500];

/** Limiting depth of the neutral axis, xu,max/d (Cl. 38.1; the code rounds it to 0.53, 0.48 and 0.46). */
export const xuMaxRatio = (fy) => 0.0035 / (0.0055 + (0.87 * fy) / ES);

// Fig. 23A: stress as a fraction of fy/1.15 and the inelastic strain at that stress.
const CURVE = [[0.8, 0], [0.85, 0.0001], [0.9, 0.0003], [0.95, 0.0007], [0.975, 0.001], [1, 0.002]];

/** Design stress of steel (N/mm²) at strain eps; Fe250 yields at a definite stress, the other grades follow Fig. 23A. */
export function steelStress(fy, eps) {
  const fyd = fy / 1.15;
  if (!(eps > 0)) return 0;
  if (fy <= 250) return Math.min(ES * eps, fyd);
  const pts = CURVE.map(([k, inelastic]) => [(k * fyd) / ES + inelastic, k * fyd]);
  if (eps <= pts[0][0]) return ES * eps;
  const i = pts.findIndex(([e]) => eps <= e);
  if (i < 0) return fyd;
  const [e0, s0] = pts[i - 1];
  const [e1, s1] = pts[i];
  return s0 + ((eps - e0) / (e1 - e0)) * (s1 - s0);
}

function bisect(f, lo, hi) {
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// G-1.1(b) writes Mu = 0.87 fy Ast d (1 − Ast fy / (b d fck)), which is a lever arm of d − 0.36xu/0.87; at the limit (c), and with compression steel, the lever arm is d − 0.42xu.
const LEVER = 0.36 / 0.87;

/**
 * Compression in the concrete (force N, moment N·mm about the tension steel) for a neutral axis at depth xu.
 * Section s: web width b, optional flange bf × df, effective depth d, fck, xuMax (Annex G-1 and G-2).
 */
function block(s, xu, exact = false) {
  const { b, bf, df, d, fck } = s;
  if (!bf || xu <= df) {
    const c = 0.36 * fck * (bf || b) * xu;
    return { c, m: c * (d - (xu < s.xuMax && !exact ? LEVER : 0.42) * xu) };
  }
  const whole = xu >= s.xuMax ? df <= 0.2 * d : df <= 0.43 * xu;
  const yf = whole ? df : 0.15 * xu + 0.65 * df;
  const web = 0.36 * fck * b * xu;
  const flange = 0.45 * fck * (bf - b) * yf;
  return { c: web + flange, m: web * (d - 0.42 * xu) + flange * (d - yf / 2) };
}

// Compression steel at depth xu: its stress and net force (the concrete it displaces is deducted, as in SP 16).
function compressionSteel(s, asc, xu) {
  if (!asc) return { fsc: 0, f: 0 };
  const fsc = steelStress(s.fy, 0.0035 * (1 - s.dc / xu));
  return { fsc, f: asc * Math.max(0, fsc - FCC * s.fck) };
}

/** Steel for a factored moment mu (N·mm): singly reinforced up to Mu,lim, doubly reinforced above it. */
export function designFlexure(s, mu) {
  const lim = block(s, s.xuMax);
  if (mu <= lim.m) {
    const xu = bisect((x) => block(s, x).m - mu, 0, s.xuMax);
    return { doubly: false, xu, ast: block(s, xu).c / (0.87 * s.fy), asc: 0, fsc: 0, muLim: lim.m };
  }
  const fsc = steelStress(s.fy, 0.0035 * (1 - s.dc / s.xuMax));
  const net = fsc - FCC * s.fck;
  if (!(net > 0)) fail(`d′ = ${s.dc} mm is not smaller than xu,max = ${round(s.xuMax, 1)} mm, so the compression steel would not be in compression: reduce d′ or use a deeper section`);
  const asc = (mu - lim.m) / (net * (s.d - s.dc));
  return { doubly: true, xu: s.xuMax, ast: (lim.c + asc * net) / (0.87 * s.fy), asc, fsc, muLim: lim.m };
}

/** Moment capacity (N·mm) of the given tension steel ast and compression steel asc (mm²). */
export function checkFlexure(s, ast, asc) {
  const t = 0.87 * s.fy * ast;
  const at = (xu) => {
    const { c, m } = block(s, xu, asc > 0);
    const { fsc, f } = compressionSteel(s, asc, xu);
    return { c: c + f, m: m + f * (s.d - s.dc), fsc };
  };
  const over = at(s.xuMax).c < t;
  const xu = over ? s.xuMax : bisect((x) => at(x).c - t, 0, s.xuMax);
  const muLim = block(s, s.xuMax).m;
  const { m, fsc } = at(xu);
  return { xu, mu: asc ? m : Math.min(m, muLim), fsc, over, muLim };
}

const TAU_MAX = { 20: 2.8, 25: 3.1, 30: 3.5, 35: 3.7, 40: 4.0 }; // Table 20

/** Maximum shear stress τc,max (N/mm²), Table 20. */
export const tauCMax = (fck) => TAU_MAX[fck];

/** Design shear strength of concrete τc (N/mm²): the closed form that reproduces Table 19, with pt limited to 0.15–3 %. */
export function tauC(fck, pt) {
  const p = Math.min(3, Math.max(0.15, pt));
  const beta = Math.max(1, (0.8 * fck) / (6.89 * p));
  return (0.85 * Math.sqrt(0.8 * fck) * (Math.sqrt(1 + 5 * beta) - 1)) / (6 * beta);
}

/**
 * Vertical stirrups (Cl. 40.4, 26.5.1.5, 26.5.1.6) for a shear force vu (N) in a web b × d.
 * `asv` is the area of the stirrup legs (mm²); fy of the stirrups is limited to 415 N/mm².
 */
export function stirrups({ vu, b, d, fck, pt, fy, asv }) {
  const fys = Math.min(fy, 415);
  const tv = vu / (b * d);
  const tc = tauC(fck, pt);
  const tmax = tauCMax(fck);
  if (tv > tmax) return { tv, tc, tmax, over: true };
  const vus = Math.max(0, vu - tc * b * d);
  const needed = vus > 0 ? (0.87 * fys * asv * d) / vus : Infinity;
  const max = Math.min(0.75 * d, 300, (0.87 * fys * asv) / (0.4 * b));
  return { tv, tc, tmax, over: false, vus, needed: Number.isFinite(needed) ? needed : null, max, adopted: Math.floor(Math.min(needed, max) / 5) * 5 };
}

export const barArea = (dia) => (Math.PI / 4) * dia * dia;

/** For each common bar size, the number of bars (2 to 10) that supply at least `area` mm². */
export function barOptions(area) {
  return [10, 12, 16, 20, 25, 32]
    .map((dia) => {
      const n = Math.max(2, Math.ceil(area / barArea(dia) - 1e-9));
      return { dia, n, area: n * barArea(dia) };
    })
    .filter((o) => o.n <= 10);
}

/** The option with the least excess steel (larger bars win a tie). */
export const bestBars = (options) => options.reduce((best, o) => (!best || o.area < best.area - 1e-6 || (Math.abs(o.area - best.area) < 1e-6 && o.dia > best.dia) ? o : best), null);

const BOND = { 20: 1.2, 25: 1.4, 30: 1.5, 35: 1.7, 40: 1.9 }; // plain bars in tension, Cl. 26.2.1.1

/** Development length, lap lengths and design bond stresses for a bar of diameter phi (mm), Cl. 26.2.1 and 26.2.5.1. */
export function development({ phi, fck, fy, deformed, ratio }) {
  const tension = BOND[fck] * (deformed ? 1.6 : 1);
  const compression = tension * 1.25;
  const stress = 0.87 * fy * ratio;
  const ld = (phi * stress) / (4 * tension);
  const ldc = (phi * stress) / (4 * compression);
  return {
    tension, compression, stress, ld, ldc,
    lapFlexure: Math.max(ld, 30 * phi),
    lapDirect: Math.max(2 * ld, 30 * phi),
    lapCompression: Math.max(ldc, 24 * phi),
    straightLap: Math.max(15 * phi, 200),
  };
}

/** Anchorage value of a bend (Cl. 26.2.2.1): 4φ for each 45° turn, at most 16φ. */
export const bendAnchorage = (degrees, phi) => Math.min(16, (4 * degrees) / 45) * phi;

const COVER = 50; // overall depth D = d + 50 mm, for the 0.04bD limit

/**
 * Flexure and shear of a beam section. `v`: mode ('design' or 'check'), b, d, dc, fck, fy (mm, N/mm²),
 * bf and df (null for a rectangular section), mu and vu (kN·m, kN), ast and asc (mm², check mode), dia, legs, fyStir.
 */
export function analyseBeam(v) {
  const { b, d, dc, fck, fy, bf, df } = v;
  const flanged = bf != null || df != null;
  if (flanged && (bf == null || df == null)) fail('Enter both the flange width bf and the flange thickness Df, or leave both blank for a rectangular beam');
  if (flanged && bf < b) fail('The flange width bf must be at least the web width b');
  if (flanged && df >= d) fail('The flange thickness Df must be less than the effective depth d');
  if (dc >= d) fail('d′ must be smaller than the effective depth d');
  const s = { b, bf: flanged ? bf : 0, df: flanged ? df : 0, d, dc, fck, fy, xuMax: xuMaxRatio(fy) * d };
  const astMin = (0.85 * b * d) / fy;
  let flex;
  if (v.mode === 'check') {
    if (v.ast == null) fail('Enter the tension steel provided (Ast) to check the section');
    const c = checkFlexure(s, v.ast, v.asc || 0);
    flex = { check: true, xu: c.xu, ast: v.ast, asc: v.asc || 0, fsc: c.fsc, capacity: c.mu / 1e6, muLim: c.muLim / 1e6, over: c.over };
  } else {
    const r = designFlexure(s, v.mu * 1e6);
    flex = { xu: r.xu, ast: Math.max(r.ast, astMin), astCalc: r.ast, asc: r.asc, fsc: r.fsc, muLim: r.muLim / 1e6, doubly: r.doubly };
  }
  const pt = (100 * flex.ast) / (b * d);
  const asv = v.legs * barArea(v.dia);
  const shear = stirrups({ vu: v.vu * 1000, b, d, fck, pt, fy: v.fyStir, asv });
  return { ...flex, astMin, astMax: 0.04 * b * (d + COVER), pt, asv, xuMax: s.xuMax, shear };
}
