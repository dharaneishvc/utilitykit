// One-compartment pharmacokinetics with first-order elimination. Pure: no DOM access.
import { fail } from '../core/kit.js';

/** k, t½, CL and Vd from the volume and either the half-life or the clearance (the clearance wins when both are given). */
export function kinetics({ vd, thalf, cl }) {
  if (cl == null && thalf == null) fail('Enter the half-life or the clearance');
  const k = cl != null ? cl / vd : Math.LN2 / thalf;
  return { k, thalf: Math.LN2 / k, cl: cl ?? k * vd, vd };
}

/** (1 − e^(−d·t)) / d: accurate for tiny d and equal to t when d is 0. */
const grow = (d, t) => (d === 0 ? t : -Math.expm1(-d * t) / d);

/** Single IV bolus: C = (dose ÷ Vd) e^(−kt) and AUC = dose ÷ CL. */
export const ivBolus = ({ dose, vd, k }) => ({ c0: dose / vd, conc: (t) => (dose / vd) * Math.exp(-k * t), auc: dose / (k * vd) });

/** Constant-rate IV infusion from time 0: C = Css (1 − e^(−kt)) with Css = rate ÷ CL; 90 % of Css takes ln 10 ÷ k (3.32 half-lives). */
export function ivInfusion({ rate, vd, k }) {
  const css = rate / (k * vd);
  return { css, conc: (t) => -css * Math.expm1(-k * t), t90: Math.LN10 / k };
}

/** Single oral dose with first-order absorption (ka) and fraction absorbed f; handles ka = k and ka < k (flip-flop). */
export function oralDose({ dose, f, vd, k, ka }) {
  const [hi, lo] = ka > k ? [ka, k] : [k, ka];
  const conc = (t) => ((f * dose * ka) / vd) * Math.exp(-lo * t) * grow(hi - lo, t);
  const x = (ka - k) / k;
  const tmax = (x === 0 ? 1 : Math.log1p(x) / x) / k;
  return { conc, tmax, cmax: conc(tmax), auc: (f * dose) / (k * vd) };
}

/** Steady state of equal doses every tau hours, each absorbed rapidly: accumulation factor, peak, trough and average. */
export function multipleDose({ dose, f, vd, k, tau }) {
  const r = 1 / -Math.expm1(-k * tau);
  const peak = ((f * dose) / vd) * r;
  return { r, peak, trough: peak * Math.exp(-k * tau), avg: (f * dose) / (k * vd * tau) };
}

export const STEADY_STATE_HALF_LIVES = Math.log2(20); // 1 − 2⁻ⁿ = 0.95

/** Concentration at time t for a first dose at time 0 and `dose` every tau hours from then on (rapid absorption). */
export function regimen({ vd, k, f, tau, first, dose }) {
  return (t) => {
    const m = Math.floor(t / tau + 1e-9);
    const later = m ? dose * Math.exp(-k * Math.max(0, t - m * tau)) * (Math.expm1(-m * k * tau) / Math.expm1(-k * tau)) : 0;
    return ((first * Math.exp(-k * t) + later) * f) / vd;
  };
}

/** Loading dose and maintenance rate that give a target average steady-state concentration. */
export function doseDesign({ css, vd, k, f, tau }) {
  const rate = (k * vd * css) / f;
  return { loading: (css * vd) / f, rate, perInterval: rate * tau, perDay: rate * 24 };
}

const NICE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** Smallest round step (1, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 × 10ⁿ) that is at least x. */
export function niceStep(x) {
  const p = 10 ** Math.floor(Math.log10(x));
  return p * NICE.find((m) => x / p <= m * (1 + 1e-9));
}

export const PROFILE_ROWS = 24;

/** [time, concentration] at equal steps from time 0. */
export const profile = (conc, step) => Array.from({ length: PROFILE_ROWS }, (_, i) => [i * step, conc(i * step)]);
