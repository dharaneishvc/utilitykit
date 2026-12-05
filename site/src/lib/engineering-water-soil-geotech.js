// Soil mechanics helpers: sieve analysis, Rankine earth pressure, gravity-wall stability and consolidation. Pure: no DOM.

import { fail } from '../core/kit.js';
import { DEG, bisect } from './engineering-water-soil-numeric.js';

const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);

// ---------- Sieve analysis ----------

/** Parse lines of "sieve size mm, mass retained g"; a "pan" line gives the mass in the pan. Sieves come back largest first. */
export function parseSieves(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 60) fail('Enter at most 60 sieves');
  const sieves = [];
  let pan = 0;
  lines.forEach((line, i) => {
    const [a, b, ...extra] = line.split(/[\s,;]+/);
    const mass = Number(b);
    const isPan = /^pan$/i.test(a);
    const size = Number(a);
    if (b === undefined || extra.length || !(mass >= 0) || !Number.isFinite(mass) || (!isPan && !(size > 0 && Number.isFinite(size)))) {
      fail(`Line ${i + 1}: write the sieve size in mm and the mass retained in g, for example "4.75, 20" (or "pan, 5")`);
    }
    if (isPan) pan += mass;
    else sieves.push({ size, mass });
  });
  if (sieves.length < 2) fail('Enter at least two sieves');
  sieves.sort((x, y) => y.size - x.size);
  sieves.forEach((s, i) => {
    if (i && same(s.size, sieves[i - 1].size)) fail(`The ${s.size} mm sieve is listed twice`);
  });
  return { sieves, pan };
}

/**
 * Percent retained, cumulative retained and finer for each sieve. The base is the entered total mass, or the sum of the retained masses
 * (when that is larger). `loss` is the percentage of the total mass that is missing (negative for a gain).
 */
export function gradation({ sieves, pan, total, tol }) {
  const sum = pan + sieves.reduce((a, s) => a + s.mass, 0);
  if (!(sum > 0)) fail('All the retained masses are zero: enter the mass left on each sieve');
  const base = Math.max(total ?? sum, sum);
  let cum = 0;
  const rows = sieves.map(({ size, mass }) => {
    const pct = (100 * mass) / base;
    cum += pct;
    return { size, mass, pct, cum, finer: Math.max(0, 100 - cum) };
  });
  const panPct = (100 * pan) / base;
  const loss = total == null ? 0 : (100 * (total - sum)) / total;
  return {
    rows, sum, loss, flagged: Math.abs(loss) > tol,
    pan: { mass: pan, pct: panPct, cum: cum + panPct, finer: Math.max(0, 100 - cum - panPct) },
    pts: rows.map(({ size, finer }) => ({ size, finer })),
  };
}

/** Particle size D_p (mm) at which p percent is finer: linear in log10(size) between the two sieves around p; null outside the data. */
export function sizeAt(pts, p) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (a.finer >= p && p >= b.finer && a.finer > b.finer) return b.size * (a.size / b.size) ** ((p - b.finer) / (a.finer - b.finer));
  }
  return null;
}

/** Percent finer than `size` mm: 100 above the top sieve, interpolated in log10(size) between sieves, null below the smallest one. */
export function finerAt(pts, size) {
  if (size > pts[0].size && !same(size, pts[0].size)) return 100;
  const hit = pts.find((p) => same(p.size, size));
  if (hit) return hit.finer;
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (size < a.size && size > b.size) return b.finer + ((a.finer - b.finer) * Math.log(size / b.size)) / Math.log(a.size / b.size);
  }
  return null;
}

export const FM_SIEVES = { sand: [4.75, 2.36, 1.18, 0.6, 0.3, 0.15], coarse: [80, 40, 20, 10, 4.75, 2.36, 1.18, 0.6, 0.3, 0.15] };

/** Fineness modulus: Σ cumulative % retained on the series sieves / 100 (0 above the top sieve, 100 below the lowest one). */
export function finenessModulus(pts, series) {
  const retained = (s) => {
    const f = finerAt(pts, s);
    return f == null ? 100 : 100 - f;
  };
  return {
    fm: series.reduce((a, s) => a + retained(s), 0) / 100,
    missing: series.filter((s) => !pts.some((p) => same(p.size, s))),
  };
}

/** IS 383 grading zone of a sand from the percentage passing 600 µm (Table 4). */
export const sandZone = (pass600) => (pass600 >= 80 ? 'IV' : pass600 >= 60 ? 'III' : pass600 >= 35 ? 'II' : pass600 >= 15 ? 'I' : null);

/** Well or poorly graded by Cu and Cc (IS 1498 / USCS): Cu ≥ 4 for gravels, ≥ 6 for sands, and 1 ≤ Cc ≤ 3. */
export function gradingVerdict(kind, cu, cc) {
  const limit = kind === 'gravel' ? 4 : 6;
  const faults = [];
  if (cu < limit) faults.push(`Cu ${+cu.toPrecision(3)} is below ${limit} (${kind} criterion)`);
  if (cc < 1 || cc > 3) faults.push(`Cc ${+cc.toPrecision(3)} is outside 1 to 3`);
  return faults.length ? `Poorly graded: ${faults.join(' and ')}` : `Well graded: Cu is at least ${limit} (${kind} criterion) and Cc is between 1 and 3`;
}

// ---------- Rankine earth pressure and gravity retaining wall ----------

/** Rankine coefficients for a vertical wall back. Ka allows a backfill sloping at `beta` degrees (0 ≤ beta ≤ phi); Kp and K0 are for level ground. */
export function earthPressureCoefficients(phi, beta = 0) {
  const [p, b] = [phi * DEG, beta * DEG];
  const root = Math.sqrt(Math.max(0, Math.cos(b) ** 2 - Math.cos(p) ** 2));
  return {
    ka: (Math.cos(b) * (Math.cos(b) - root)) / (Math.cos(b) + root),
    kp: Math.tan(Math.PI / 4 + p / 2) ** 2,
    k0: 1 - Math.sin(p),
  };
}

/** Lateral pressure (kPa) at depth z for the active, at-rest and passive states; a negative active value is tension. */
export function pressureAt(z, { phi, c, gamma, beta, q }) {
  const { ka, kp, k0 } = earthPressureCoefficients(phi, beta);
  const vertical = gamma * z + q;
  return { active: ka * vertical - 2 * c * Math.sqrt(ka), atRest: k0 * vertical, passive: kp * vertical + 2 * c * Math.sqrt(kp) };
}

/**
 * Active thrust P (kN/m) of soil of height h on a vertical wall back, and `arm`, the height of its line of action above the base.
 * The pressure Ka(γz + q) − 2c√Ka is linear in z, so the tension zone of a cohesive soil (depth `crack`) carries none and is left out.
 */
export function activeThrust({ h, phi, c, gamma, beta, q }) {
  const { ka } = earthPressureCoefficients(phi, beta);
  const surface = ka * q - 2 * c * Math.sqrt(ka);
  const base = ka * gamma * h + surface;
  const crack = surface < 0 ? -surface / (ka * gamma) : 0;
  if (!(base > 0)) return { ka, crack, p: 0, arm: 0 };
  const top = Math.max(surface, 0);
  const depth = h - crack;
  return { ka, crack, p: ((top + base) / 2) * depth, arm: (depth * (base + 2 * top)) / (3 * (top + base)) };
}

/** Thrust (kN/m) over the height h when the wall is pushed into the soil (passive) or does not move (at rest), for level ground. */
export function passiveThrust({ h, phi, c, gamma, q }) {
  const { kp } = earthPressureCoefficients(phi);
  return 0.5 * kp * gamma * h * h + (kp * q + 2 * c * Math.sqrt(kp)) * h;
}

export function atRestThrust({ h, phi, gamma, q }) {
  return earthPressureCoefficients(phi).k0 * (0.5 * gamma * h * h + q * h);
}

/**
 * Stability of a gravity wall of height h: a rectangle (top width t, at the back) plus a triangle (the rest of the base width bw, at the front).
 * The active `thrust` (kN/m) acts `arm` metres above the base, inclined `beta` degrees to the horizontal. Moments are about the toe and
 * passive resistance in front of the toe is ignored. `qmax` and `qmin` are null when the resultant falls outside the base.
 */
export function gravityWall({ h, t, bw, gw, mu, thrust, arm, beta }) {
  const ph = thrust * Math.cos(beta * DEG);
  const pv = thrust * Math.sin(beta * DEG);
  const parts = [
    { name: 'Rectangle (top width × height)', force: gw * t * h, arm: bw - t / 2 },
    { name: 'Triangle (front batter)', force: 0.5 * gw * (bw - t) * h, arm: (2 / 3) * (bw - t) },
    ...(pv > 0 ? [{ name: 'Vertical component of the thrust', force: pv, arm: bw }] : []),
  ];
  const weight = parts[0].force + parts[1].force;
  const v = weight + pv;
  const resisting = parts.reduce((a, p) => a + p.force * p.arm, 0);
  const overturning = ph * arm;
  const x = (resisting - overturning) / v;
  const e = bw / 2 - x;
  const inside = Math.abs(e) <= bw / 6;
  const contact = inside ? bw : 3 * Math.min(x, bw - x);
  const edge = !inside && x > 0 && x < bw;
  return {
    parts, weight, weightArm: (parts[0].force * parts[0].arm + parts[1].force * parts[1].arm) / weight, ph, pv, v, resisting, overturning,
    fosOverturning: overturning > 0 ? resisting / overturning : Infinity,
    fosSliding: ph > 0 ? (mu * v) / ph : Infinity,
    x, e, inside,
    qmax: inside ? (v / bw) * (1 + (6 * Math.abs(e)) / bw) : edge ? (2 * v) / contact : null,
    qmin: inside ? (v / bw) * (1 - (6 * Math.abs(e)) / bw) : edge ? 0 : null,
    contact,
  };
}

// ---------- Consolidation ----------

/**
 * Primary consolidation settlement s (m) of a clay layer of thickness h from the present effective stress `sig0`, its increase `dsig` and the
 * preconsolidation pressure `sigc` (null: normally consolidated). `branch` is the part of the e–log σ′ curve that was followed.
 */
export function consolidationSettlement({ h, e0, cc, cs, sig0, dsig, sigc }) {
  const pc = sigc ?? sig0;
  if (pc < sig0) fail('The preconsolidation pressure cannot be below the present effective stress σ0′ (leave it blank, or equal to σ0′, for a normally consolidated clay)');
  const k = h / (1 + e0);
  const final = sig0 + dsig;
  if (pc === sig0) return { s: cc * k * Math.log10(final / sig0), branch: 'nc', ocr: 1 };
  if (final <= pc) return { s: cs * k * Math.log10(final / sig0), branch: 'oc', ocr: pc / sig0 };
  return { s: k * (cs * Math.log10(pc / sig0) + cc * Math.log10(final / pc)), branch: 'cross', ocr: pc / sig0 };
}

/** Average degree of consolidation U (0 to 1) at time factor Tv, Terzaghi's one-dimensional solution with the early-time form below Tv = 0.05. */
export function degreeOfConsolidation(tv) {
  if (tv < 0.05) return 2 * Math.sqrt(tv / Math.PI);
  let rest = 0;
  for (let m = 0; m < 50; m++) {
    const M = ((2 * m + 1) * Math.PI) / 2;
    rest += (2 / (M * M)) * Math.exp(-M * M * tv);
  }
  return 1 - rest;
}

/** Time factor Tv at which the average degree of consolidation reaches u (0 < u < 1). */
export function timeFactor(u) {
  let hi = 1;
  while (degreeOfConsolidation(hi) < u && hi < 1e3) hi *= 2;
  return bisect((tv) => degreeOfConsolidation(tv) - u, 0, hi);
}

/** Coefficient of consolidation (mm²/min) of an oedometer specimen of height hLab (mm) drained on both faces, from t90 or t50 (min); null when absent. */
export function cvFromLab({ hLab, t90, t50 }) {
  const hdr2 = (hLab / 2) ** 2;
  return { t90: t90 == null ? null : (0.848 * hdr2) / t90, t50: t50 == null ? null : (0.197 * hdr2) / t50 };
}

/** Compression index from the liquid limit (%): Terzaghi and Peck for undisturbed clay, Skempton for remoulded clay. */
export const compressionIndexFromLL = (ll) => ({ undisturbed: 0.009 * (ll - 10), remoulded: 0.007 * (ll - 10) });
