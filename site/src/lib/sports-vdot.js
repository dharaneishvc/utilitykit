// Daniels–Gilbert VDOT model: race result → fitness score, equivalent race times and training paces. Pure: no DOM.

import { fail } from '../core/kit.js';
import { asciiDigits } from '../core/expr.js';

export const MILE_KM = 1.609344;
export const VDOT_RANGE = [15, 100];

// Oxygen cost of running (mL/kg/min) = A·v² + B·v − C, with the speed v in metres per minute.
const A = 0.000104;
const B = 0.182258;
const C = 4.6;

export const oxygenCost = (v) => A * v * v + B * v - C;

/** Fraction of VO₂max a runner can hold for a race of `t` minutes. */
export const sustainedFraction = (t) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);

/** VDOT from a race result: distance in metres, time in seconds. */
export function vdot(meters, seconds) {
  const t = seconds / 60;
  return oxygenCost(meters / t) / sustainedFraction(t);
}

/** Seconds a runner of this VDOT needs for `meters`: bisection, because the model's VDOT only falls as the time rises. */
export function equivalentSeconds(score, meters) {
  let lo = (meters / 600) * 60;
  let hi = (meters / 30) * 60;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (vdot(meters, mid) > score) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Seconds per km when running at `fraction` of VDOT: solve A·v² + B·v − C = fraction × VDOT for the speed. */
export function paceSecondsPerKm(score, fraction) {
  const v = (-B + Math.sqrt(B * B + 4 * A * (C + fraction * score))) / (2 * A);
  return 60000 / v;
}

/** "25:00", "1:45:30" or "24:59.4" → seconds. Errors start with `label` so the form can mark the field. */
export function parseClock(text, label = 'Time') {
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/.exec(asciiDigits(text).trim());
  if (!m) fail(`${label}: write the time as 25:00 or 1:45:30 (hours:minutes:seconds)`);
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
  if (s >= 60 || (m[1] !== undefined && min >= 60)) fail(`${label}: minutes and seconds must be below 60`);
  const total = h * 3600 + min * 60 + s;
  if (!(total > 0)) fail(`${label}: the time must be more than zero`);
  if (total > 86400) fail(`${label}: the time must be at most 24 hours`);
  return total;
}

/** Seconds → "m:ss" or "h:mm:ss", rounded to the nearest second. */
export function formatClock(seconds) {
  const total = Math.round(seconds);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
