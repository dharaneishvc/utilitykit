// MCB rating and wire size selection for the wiring tools. Pure: no DOM access.
import { fail, round } from '../core/kit.js';

const SQRT3 = Math.sqrt(3);

// ---- MCB rating and wire size ----

export const MCB_RATINGS = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100];
export const CABLE_SIZES = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70];

// Current capacity (A) of PVC-insulated copper cable with two loaded conductors at 30 °C, as tabulated in IEC 60364-5-52
// for installation methods A1 (conduit in an insulated wall), B1 (conduit on or in a wall) and C (clipped direct).
export const CAPACITY = {
  a1: [14.5, 19.5, 26, 34, 46, 61, 80, 99, 119, 151],
  b1: [17.5, 24, 32, 41, 57, 76, 101, 125, 151, 192],
  c: [19.5, 27, 36, 46, 63, 85, 112, 138, 168, 213],
};

const RHO = { cu: 0.0206, al: 0.0339 }; // Ω·mm²/m at the 70 °C conductor limit
const MIN_ALUMINIUM = 16; // mm²: smaller aluminium conductors are not normally used in fixed wiring

export const CURVES = {
  res: { curve: 'B', why: 'Trips at 3–5 × In: suits resistive loads such as lights, heaters and geysers' },
  mot: { curve: 'C', why: 'Trips at 5–10 × In: rides through the starting surge of motors, pumps, ACs and fridges' },
  inr: { curve: 'D', why: 'Trips at 10–20 × In: for high inrush such as welders and large motors' },
};

/**
 * Smallest standard MCB at or above the design current times the safety factor, and the smallest copper or
 * aluminium cable whose derated capacity covers that MCB and whose voltage drop stays within `dropLimit` (%).
 */
export function selectCircuit({ load, three, v, pf, fac, len, dropLimit, meth, mat, der }) {
  const ib = load / ((three ? SQRT3 : 1) * v * pf);
  const rating = MCB_RATINGS.find((a) => a >= ib * fac - 1e-9);
  if (!rating) fail(`The design current is ${round(ib, 1)} A (${round(ib * fac, 1)} A with the safety factor), above the 100 A MCB range: use an MCCB chosen by an engineer`);
  const k = three ? SQRT3 : 2;
  const derate = (mat === 'al' ? 0.78 : 1) * (three ? 0.88 : 1) * der;
  const sizes = CABLE_SIZES
    .map((size, i) => ({ size, iz: CAPACITY[meth][i] * derate, drop: (100 * k * RHO[mat] * len * ib) / (size * v) }))
    .filter((c) => mat === 'cu' || c.size >= MIN_ALUMINIUM);
  const largest = sizes.at(-1);
  const byCurrent = sizes.find((c) => c.iz >= rating);
  if (!byCurrent) fail(`Even ${largest.size} mm² carries only ${round(largest.iz, 1)} A with these factors, below the ${rating} A MCB: split the load over more circuits or use parallel cables`);
  const chosen = sizes.find((c) => c.iz >= rating && c.drop <= dropLimit);
  if (!chosen) fail(`Even ${largest.size} mm² drops ${round(largest.drop, 1)}% over ${len} m, above the ${dropLimit}% limit: shorten the run, raise the supply voltage or use a larger cable`);
  const verdict = (c) => (c.iz < rating ? 'Capacity below MCB' : c.drop > dropLimit ? 'Voltage drop too high' : c === chosen ? 'Recommended' : 'OK');
  return { ib, rating, byCurrent, chosen, table: sizes.map((c) => ({ ...c, verdict: verdict(c) })) };
}
