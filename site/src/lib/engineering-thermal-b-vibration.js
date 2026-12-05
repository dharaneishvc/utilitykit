// Single-degree-of-freedom vibration: free decay, harmonic forcing, base excitation and Dunkerley's critical speed
// (Rao, Mechanical Vibrations; Rattan, Theory of Machines). Pure: no DOM.

import { fail, parseList } from '../core/kit.js';

export const G = 9.81; // m/s², the value used in Indian textbooks
export const MAX_LOADS = 50;
const TWO_PI = 2 * Math.PI;
const RESONANCE = 1e-9; // below this |denominator| an undamped system is at resonance

/** Natural frequency, critical damping and damping ratio of mass `m` (kg) on stiffness `k` (N/m) with damping `c` (N·s/m). */
export function system(m, k, c) {
  const wn = Math.sqrt(k / m);
  const cc = 2 * Math.sqrt(k * m);
  return { wn, fn: wn / TWO_PI, period: TWO_PI / wn, deflection: (m * G) / k, cc, zeta: c / cc };
}

export function dampingClass(zeta) {
  if (zeta === 0) return 'Undamped';
  if (zeta < 1 - 1e-9) return 'Underdamped';
  return zeta <= 1 + 1e-9 ? 'Critically damped' : 'Overdamped';
}

/** Logarithmic decrement per cycle of an underdamped system (ζ < 1). */
export const decrement = (zeta) => (TWO_PI * zeta) / Math.sqrt(1 - zeta * zeta);

/** Damping ratio implied by a logarithmic decrement. */
export const zetaFromDecrement = (d) => d / Math.hypot(TWO_PI, d);

/**
 * Steady-state response at frequency ratio r = ω/ωn: magnification M, transmissibility TR and the phase lag of the
 * displacement behind the force or base motion (degrees, 0 to 180). Null for an undamped system at resonance.
 */
export function response(r, zeta) {
  const re = 1 - r * r;
  const im = 2 * zeta * r;
  const den = Math.hypot(re, im);
  if (!(den > RESONANCE)) return null;
  return { magnification: 1 / den, transmissibility: Math.hypot(1, im) / den, phase: (Math.atan2(im, re) * 180) / Math.PI };
}

/** Parse the lines "mass in kg, static deflection in mm" into [{ mass (kg), deflection (m) }]. */
export function parseLoads(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Shaft masses: enter one line per mass, as "mass in kg, static deflection in mm"');
  if (lines.length > MAX_LOADS) fail(`Shaft masses: enter at most ${MAX_LOADS} masses`);
  return lines.map((line, i) => {
    const label = `Shaft masses, line ${i + 1}`;
    const [mass, deflection, ...extra] = parseList(line, { min: 2, label });
    if (extra.length) fail(`${label}: enter only the mass (kg) and the static deflection (mm)`);
    if (!(mass > 0 && deflection > 0)) fail(`${label}: the mass and the deflection must both be above zero`);
    return { mass, deflection: deflection / 1000 };
  });
}

/** Revolutions per minute for an angular speed in rad/s. */
export const rpm = (w) => (w * 60) / TWO_PI;

/** Dunkerley's estimate of the first critical speed: 1/ωc² = Σ 1/ωi², where ωi² = g/δi for mass i acting alone. */
export function dunkerley(loads) {
  const parts = loads.map(({ mass, deflection }) => ({ mass, deflection, stiffness: (mass * G) / deflection, w: Math.sqrt(G / deflection) }));
  return { parts, wc: 1 / Math.sqrt(parts.reduce((s, p) => s + 1 / (p.w * p.w), 0)) };
}
