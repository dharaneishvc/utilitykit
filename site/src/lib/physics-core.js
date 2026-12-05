// Shared physical constants and the "solve for any one variable" tool factory.
// Used by the physics and chemistry tool modules. Pure: no DOM access.

import { fail } from '../core/kit.js';

// CODATA 2018 / SI 2019 exact defining constants unless noted.
export const C = 299792458; // speed of light, m/s (exact)
export const H = 6.62607015e-34; // Planck constant, J·s (exact)
export const E_CHARGE = 1.602176634e-19; // elementary charge, C (exact)
export const K_B = 1.380649e-23; // Boltzmann constant, J/K (exact)
export const N_A = 6.02214076e23; // Avogadro constant, 1/mol (exact)
export const R = N_A * K_B; // molar gas constant ≈ 8.314462618 J/(mol·K)
export const FARADAY = N_A * E_CHARGE; // ≈ 96485.33212 C/mol
export const G = 6.6743e-11; // Newtonian gravitation, m³/(kg·s²) (CODATA 2018)
export const G0 = 9.80665; // standard gravity, m/s² (exact by definition)
export const ATM = 101325; // standard atmosphere, Pa (exact)
export const TNT_TON = 4.184e9; // 1 tonne of TNT, J (conventional)

export const gravityInput = { id: 'g', label: 'Gravity g', type: 'number', unit: 'm/s²', value: G0, gt: 0, max: 1000, help: 'Earth standard 9.80665' };

const inRange = (x, v) =>
  (v.min == null || x >= v.min) && (v.max == null || x <= v.max) &&
  (v.gt == null || x > v.gt) && (v.lt == null || x < v.lt);

/**
 * Build a calc tool that solves one equation for any of its variables.
 * vars: number inputs (all optional; the one being solved is ignored). The first is the default unknown.
 * solve: { varId: (values) => number } for every var. params: extra always-required inputs.
 * extra(all): optional extra rows computed from the full set of values.
 */
export function solver({ vars, solve, params = [], extra, ...tool }) {
  return {
    type: 'calc',
    ...tool,
    inputs: [
      { id: 'find', label: 'Solve for', type: 'select', value: vars[0].id, options: vars.map((v) => [v.id, v.label]) },
      ...vars.map(({ fmt: _fmt, ...v }) => ({ type: 'number', optional: true, help: 'Ignored when solving for this', ...v })),
      ...params,
    ],
    compute(values) {
      const spec = vars.find((v) => v.id === values.find);
      for (const v of vars) if (v !== spec && values[v.id] == null) fail(`Enter ${v.label.toLowerCase()}`);
      const x = solve[spec.id](values);
      if (!Number.isFinite(x)) fail('No finite solution for these values');
      if (!inRange(x, spec)) fail(`These values give an impossible ${spec.label.toLowerCase()} (${+x.toPrecision(6)})`);
      const all = { ...values, [spec.id]: x };
      return [{ label: spec.label, value: x, unit: spec.unit, fmt: spec.fmt }, ...(extra ? extra(all) : [])];
    },
  };
}

/** Seconds → "3 h 25 min 10 s" style string (three most significant parts). */
export function humanDuration(s) {
  if (!Number.isFinite(s)) return '—';
  if (Math.abs(s) < 60) return `${+s.toPrecision(4)} s`;
  const units = [['years', 31557600], ['days', 86400], ['h', 3600], ['min', 60], ['s', 1]];
  let r = Math.round(Math.abs(s));
  const parts = [];
  for (const [u, n] of units) {
    const q = Math.floor(r / n);
    r -= q * n;
    if (q || parts.length) parts.push(`${q.toLocaleString('en-IN')} ${u}`);
  }
  return (s < 0 ? '−' : '') + parts.slice(0, 3).join(' ');
}
