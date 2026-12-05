// Heat-transfer arithmetic: fins of constant section, lumped-capacitance cooling and the critical radius of insulation. Pure: no DOM.

import { fail } from '../core/kit.js';

/** mL above which a fin behaves as infinitely long: tanh(mL) is within 1 % of 1. */
export const LONG_FIN = 2.65;

/** Perimeter (m) and cross-section (m²) of a rectangular fin (thickness `t`, width `w`) or a round pin fin (diameter `t`). */
const finSection = (shape, t, w) => (shape === 'pin' ? { P: Math.PI * t, Ac: (Math.PI * t * t) / 4 } : { P: 2 * (w + t), Ac: w * t });

/**
 * Fin of length `len` with base temperature `tb` in a fluid at `tinf`. Tip: 'insulated', 'convective' or 'long' (infinitely long).
 * Exponentials only ever have negative arguments, so very long fins do not overflow.
 * `profile(s)` is the excess temperature ratio θ/θb at the fraction s of the length from the base.
 */
export function fin({ shape, tip, k, h, len, t, w, tb, tinf }) {
  const { P, Ac } = finSection(shape, t, w);
  const m = Math.sqrt((h * P) / (k * Ac));
  const x = m * len;
  const a = tip === 'convective' ? h / (m * k) : 0; // h/(mk): the tip loses heat by convection
  const theta = tb - tinf;
  const M = Math.sqrt(h * P * k * Ac);
  const th = Math.tanh(x);
  const ratio = tip === 'long' ? 1 : (th + a) / (1 + a * th);
  const profile = (s) => (tip === 'long'
    ? Math.exp(-x * s)
    : ((1 + a) * Math.exp(-x * s) + (1 - a) * Math.exp(-x * (2 - s))) / (1 + a + (1 - a) * Math.exp(-2 * x)));
  const area = P * len + (tip === 'convective' ? Ac : 0);
  return {
    P, Ac, m, x, M, theta, profile,
    q: M * theta * ratio,
    tipT: tinf + theta * profile(1),
    efficiency: (M * ratio) / (h * area),
    effectiveness: (M * ratio) / (h * Ac),
    biot: (h * t) / (2 * k),
  };
}

/** Characteristic length V/As (m) of a sphere, long cylinder or slab (`dia` is the diameter, or the full thickness), or the user's own `va`. */
export const lumpedLength = (body, dia, va) => ({ sphere: dia / 6, cylinder: dia / 4, slab: dia / 2 })[body] ?? va;

/** Lumped-capacitance cooling or heating: Bi, time constant, temperature `at(t)` after t seconds and the time to reach `target` (°C, optional). */
export function lumped({ body, dia, va, k, h, rho, c, ti, tinf, target }) {
  const lc = lumpedLength(body, dia, va);
  if (!(lc > 0)) fail('Enter V/A for the custom body');
  const excess = ti - tinf;
  if (excess === 0) fail('The initial temperature equals the ambient temperature: nothing changes');
  const tau = (rho * c * lc) / h;
  let reach = null;
  if (target != null) {
    const r = (target - tinf) / excess;
    if (!(r > 0 && r < 1)) fail('The target temperature must lie between the ambient and the initial temperature');
    reach = -tau * Math.log(r);
  }
  return { lc, biot: (h * lc) / k, tau, reach, at: (t) => tinf + excess * Math.exp(-t / tau) };
}

/** Critical radius of insulation (m): k/h round a cylinder, 2k/h round a sphere. */
export const criticalRadii = (k, h) => ({ cylinder: k / h, sphere: (2 * k) / h });

/** Heat flow per metre per kelvin (W/m·K) of a pipe of radius `ro` insulated out to radius `r`. */
export const pipeLoss = (r, ro, k, h) => (2 * Math.PI) / (Math.log(r / ro) / k + 1 / (h * r));

/**
 * Outer radius (m) beyond which insulation on a pipe of radius `ro` loses less heat than the bare pipe; null when it helps at once.
 * With u = ln(r/ro) and β = k/(h·ro) the equal-loss condition is u = β(1 − e^−u), which has its root between ln β and β.
 */
export function breakEvenRadius(ro, k, h) {
  const beta = k / (h * ro);
  if (!(beta > 1)) return null;
  let [lo, hi] = [Math.log(beta), beta];
  for (let i = 0; i < 80; i++) {
    const u = (lo + hi) / 2;
    if (u - beta * (1 - Math.exp(-u)) < 0) lo = u;
    else hi = u;
  }
  return ro * Math.exp((lo + hi) / 2);
}
