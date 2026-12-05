// Crop growth analysis, heat units (growing degree days) and grain moisture. Pure: no DOM access.

import { fail } from '../core/kit.js';

/**
 * Growth analysis between two samplings (Radford 1967; Hunt 1990).
 * Dry weights in g and leaf areas in cm² per plant, sampling times in days, ground area per plant `sp` in cm².
 */
export function growthAnalysis({ w1, w2, t1, t2, la1, la2, sp }) {
  const dt = t2 - t1;
  const agr = (w2 - w1) / dt;
  const x = (la2 - la1) / la1;
  const nar = x === 0 ? agr / la1 : (agr * Math.log1p(x)) / (la2 - la1); // g cm⁻² day⁻¹
  const lai1 = la1 / sp;
  const lai2 = la2 / sp;
  return {
    agr, cgr: (agr * 1e4) / sp, rgr: (Math.log(w2) - Math.log(w1)) / dt, nar, narM2: nar * 1e4,
    lai1, lai2, lad: ((lai1 + lai2) / 2) * dt, lar1: la1 / w1, lar2: la2 / w2,
  };
}

export const harvestIndex = (economic, biological) => (economic / biological) * 100;

// ---------- heat units ----------

export const MAX_DAYS = 366;
const MAX_ESTIMATE_DAYS = 3650;

/** Daily records from lines "Tmax, Tmin" or "Tmax, Tmin, sunshine hours". */
export function parseWeather(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one day, like 34, 22');
  if (lines.length > MAX_DAYS) fail(`Enter at most ${MAX_DAYS} days`);
  const days = lines.map((line, i) => {
    const xs = line.split(/[\s,;]+/).filter(Boolean).map((t) => Number(t.replace(/[−–]/g, '-')));
    if (xs.length < 2 || xs.length > 3 || xs.some((x) => !Number.isFinite(x))) fail(`Line ${i + 1}: write Tmax, Tmin and optionally the sunshine hours, like 34, 22, 9.5`);
    const [tmax, tmin, sun = null] = xs;
    if (tmax < tmin) fail(`Line ${i + 1}: Tmax is below Tmin`);
    if (tmax > 70 || tmin < -60) fail(`Line ${i + 1}: temperatures must be in °C, between −60 and 70`);
    if (sun != null && (sun < 0 || sun > 24)) fail(`Line ${i + 1}: sunshine hours must be between 0 and 24`);
    return { tmax, tmin, sun };
  });
  if (days.some((d) => (d.sun == null) !== (days[0].sun == null))) fail('Give the sunshine hours on every line or on none');
  return days;
}

/** Growing degree days of one day. With cut-offs, both temperatures are held between the base and the upper limit. */
export function degreeDays({ tmax, tmin }, base, upper, cutoffs) {
  if (!cutoffs) return Math.max(0, (tmax + tmin) / 2 - base);
  const hold = (t) => Math.min(upper ?? Infinity, Math.max(base, t));
  return (hold(tmax) + hold(tmin)) / 2 - base;
}

/** Each day with its GDD, heliothermal units (GDD × sunshine hours, or null) and the running totals of both. */
export function accumulate(days, base, upper, cutoffs) {
  let cum = 0;
  let cumHtu = 0;
  return days.map((d) => {
    const gdd = degreeDays(d, base, upper, cutoffs);
    const htu = d.sun == null ? null : gdd * d.sun;
    cum += gdd;
    cumHtu += htu ?? 0;
    return { ...d, gdd, htu, cum, cumHtu };
  });
}

/** First day (1-based) on which the running GDD reaches `target`; else an estimate from the mean daily rate, or null when that is not within ten years. */
export function reachTarget(rows, target) {
  const hit = rows.findIndex((r) => r.cum >= target);
  if (hit >= 0) return { day: hit + 1, estimated: false };
  const total = rows[rows.length - 1].cum;
  const mean = total / rows.length;
  const day = rows.length + Math.ceil((target - total) / mean);
  return mean > 0 && day <= MAX_ESTIMATE_DAYS ? { day, estimated: true } : null;
}

// ---------- grain moisture ----------

/** Quintals (100 kg) in one unit of grain weight. */
export const QUINTAL_OF = { kg: 0.01, quintal: 1, tonne: 10 };

/** Weight `w2` of grain whose moisture (wet basis, %) goes from m1 to m2 with the dry matter unchanged; `water` is the weight lost (negative when wetted) and `shrink` its % of w1. */
export function grainMoisture(w1, m1, m2) {
  const dry = (w1 * (100 - m1)) / 100;
  const w2 = (dry * 100) / (100 - m2);
  return { w2, dry, water: w1 - w2, shrink: ((w1 - w2) / w1) * 100 };
}
