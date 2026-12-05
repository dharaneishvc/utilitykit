// DNA, PCR and restriction numericals for school and first-year biology, with idealised B-DNA geometry. Pure: no DOM access.
import { round } from '../core/kit.js';

export const NM_PER_BP = 0.34;
export const BP_PER_TURN = 10;
export const NM_PER_TURN = round(NM_PER_BP * BP_PER_TURN, 2);
export const DA_PER_BP = 650;
const GRAMS_PER_DALTON = 1.66053906660e-24; // atomic mass constant (CODATA 2018)

/** Size of a double helix of `bp` base pairs: length in four units, helical turns, nucleotides and approximate mass. */
export function helix(bp) {
  const nm = bp * NM_PER_BP;
  const daltons = bp * DA_PER_BP;
  return { nm, um: nm / 1e3, mm: nm / 1e6, m: nm / 1e9, turns: bp / BP_PER_TURN, nucleotides: 2 * bp, daltons, grams: daltons * GRAMS_PER_DALTON };
}

/** Chargaff's rules for double-stranded DNA: A = T and G = C, so %A fixes the other three. */
export const chargaff = (pA) => ({ a: pA, t: pA, g: round(50 - pA, 9), c: round(50 - pA, 9) });

/** Hydrogen bonds in a stretch of DNA: two per A–T pair and three per G–C pair. */
export const hydrogenBonds = (at, gc) => ({ at: 2 * at, gc: 3 * gc, total: 2 * at + 3 * gc, pairs: at + gc, gcShare: gc / (at + gc) });

/** PCR copies after `cycles` cycles; `efficiency` is the fraction of molecules copied per cycle (1 = doubling). */
export const pcrCopies = (copies0, cycles, efficiency) => copies0 * (1 + efficiency) ** cycles;

/** Fragments from `sites` cuts: one more than the cuts in a linear molecule, as many as the cuts in a circle (one whole circle with no cut). */
export const fragments = (sites, circular) => (circular ? Math.max(sites, 1) : sites + 1);
