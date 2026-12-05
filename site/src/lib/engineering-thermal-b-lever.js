// Lever rule for a two-phase field and the phase and microconstituent fractions of slow-cooled Fe–Fe₃C steels
// (Callister, Materials Science and Engineering; Raghavan, Materials Science and Engineering). Pure: no DOM.

import { fail } from '../core/kit.js';

export const STEEL_LIMIT = 2.14; // wt% C: maximum solubility of carbon in austenite, the upper limit of steels

/** Weight fractions of phases α and β for overall composition `co` and phase compositions `ca` and `cb` (same unit, any order). */
export function lever(co, ca, cb) {
  if (ca === cb) fail('The two phase compositions must be different');
  if ((co - ca) * (co - cb) > 0) {
    fail(`The overall composition must lie between the two phase compositions (${Math.min(ca, cb)} to ${Math.max(ca, cb)}); outside that range the alloy is a single phase`);
  }
  const wa = (cb - co) / (cb - ca);
  return { wa, wb: 1 - wa };
}

/** Volume fractions and mean density (in the unit of the phase densities) from the weight fractions of two phases. */
export function byVolume(wa, wb, rhoA, rhoB) {
  const [va, vb] = [wa / rhoA, wb / rhoB];
  return { va: va / (va + vb), vb: vb / (va + vb), density: 1 / (va + vb) };
}

/** Validated { cAlpha, cEut, cFe3C } (wt% C) of the Fe–Fe₃C diagram: ferrite solubility, eutectoid and cementite compositions. */
export function steelData({ cAlpha, cEut, cFe3C }) {
  if (!(cAlpha < cEut)) fail('The eutectoid composition must be above the carbon solubility of ferrite');
  return { cAlpha, cEut, cFe3C };
}

/**
 * Mass fractions (0 to 1) in a steel of `c0` wt% C cooled slowly to just below the eutectoid temperature:
 * the class, the proeutectoid phase (ferrite below the eutectoid, cementite above it), pearlite and the two phases.
 */
export function steel(c0, { cAlpha, cEut, cFe3C }) {
  if (c0 <= cAlpha) return { kind: 'ferrite', pro: 1, pearlite: 0, ferrite: 1, cementite: 0, inPearlite: { ferrite: 0, cementite: 0 } };
  const ferrite = (cFe3C - c0) / (cFe3C - cAlpha);
  const pearliteFerrite = (cFe3C - cEut) / (cFe3C - cAlpha); // ferrite share of pearlite, by mass
  const make = (kind, pro, pearlite) => ({
    kind, pro, pearlite, ferrite, cementite: 1 - ferrite,
    inPearlite: { ferrite: pearlite * pearliteFerrite, cementite: pearlite * (1 - pearliteFerrite) },
  });
  if (Math.abs(c0 - cEut) < 1e-9) return make('eutectoid', 0, 1);
  if (c0 < cEut) return make('hypoeutectoid', (cEut - c0) / (cEut - cAlpha), (c0 - cAlpha) / (cEut - cAlpha));
  return make('hypereutectoid', (c0 - cEut) / (cFe3C - cEut), (cFe3C - c0) / (cFe3C - cEut));
}

/**
 * Carbon content (wt% C) from an observed pearlite fraction `p` (0 to 1). Pearlite alone fits a hypoeutectoid steel and,
 * when the result stays within the steel range, a hypereutectoid one (`hyper` is null otherwise).
 */
export function carbonFromPearlite(p, { cAlpha, cEut, cFe3C }) {
  const hyper = cFe3C - p * (cFe3C - cEut);
  return { hypo: cAlpha + p * (cEut - cAlpha), hyper: hyper <= STEEL_LIMIT ? hyper : null };
}
