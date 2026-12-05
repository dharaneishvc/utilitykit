// ABO and Rh blood groups: red-cell transfusion compatibility and the groups a child can inherit. Pure: no DOM access.
import { fail } from '../core/kit.js';

export const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const GENOTYPES = ['AA', 'AO', 'BB', 'BO', 'AB', 'OO'];

const GENOTYPE_GROUP = { AA: 'A', AO: 'A', BB: 'B', BO: 'B', AB: 'AB', OO: 'O' };
const ANTIGENS = { A: ['A'], B: ['B'], AB: ['A', 'B'], O: [] };
const ANTIBODIES = { A: ['anti-B'], B: ['anti-A'], AB: [], O: ['anti-A', 'anti-B'] };

export const pretty = (group) => group.replace('-', '−');
export const abo = (group) => group.slice(0, -1);
export const isRhPositive = (group) => group.endsWith('+');

/** Antigens on the red cells: A, B and Rh (D). */
export const antigens = (group) => [...ANTIGENS[abo(group)], ...(isRhPositive(group) ? ['Rh (D)'] : [])];

/** Natural ABO antibodies in the plasma. */
export const antibodies = (group) => ANTIBODIES[abo(group)];

/** A donor's red cells suit a patient when they carry no antigen the patient lacks. */
export const canDonate = (donor, patient) => antigens(donor).every((a) => antigens(patient).includes(a));

/** The ABO genotypes that give a group (A: AA or AO, AB: AB only). */
export const genotypesOf = (group) => GENOTYPES.filter((g) => GENOTYPE_GROUP[g] === abo(group));

/** A parent's genotypes as [genotype, chance]: the one given, or every genotype of the group taken as equally likely. */
function parent(group, genotype, who) {
  if (!genotype) {
    const all = genotypesOf(group);
    return all.map((g) => [g, 1 / all.length]);
  }
  if (GENOTYPE_GROUP[genotype] !== abo(group)) fail(`${who}: genotype ${genotype} gives blood group ${GENOTYPE_GROUP[genotype]}, not ${abo(group)}. Change the blood group or the genotype`);
  return [[genotype, 1]];
}

/**
 * Blood groups of a child of two parents, from a Punnett square over every parent genotype pair.
 * `genotype1` and `genotype2` are optional ABO genotypes; without them each genotype of the parent's group is equally likely,
 * and so is DD or Dd for an Rh-positive parent. Returns the chance (0–1) of each ABO group, of Rh-negative and of the eight groups.
 */
export function inherit(group1, group2, genotype1, genotype2) {
  const parents = [parent(group1, genotype1, 'First parent'), parent(group2, genotype2, 'Second parent')];
  const chance = Object.fromEntries(GENOTYPES.map((g) => [g, 0]));
  for (const [g1, w1] of parents[0]) {
    for (const [g2, w2] of parents[1]) {
      for (const a of g1) for (const b of g2) chance[[a, b].sort().join('')] += (w1 * w2) / 4;
    }
  }
  // An Rh-positive parent is DD (never passes d) or Dd (passes d half the time), so passes d with chance 1/4; an Rh-negative parent (dd) always does
  const rhNegative = [group1, group2].reduce((p, g) => p * (isRhPositive(g) ? 1 / 4 : 1), 1);
  const ofAbo = (x) => GENOTYPES.filter((g) => GENOTYPE_GROUP[g] === x).reduce((s, g) => s + chance[g], 0);
  return {
    parents,
    rhNegative,
    abo: Object.fromEntries(Object.keys(ANTIGENS).map((x) => [x, ofAbo(x)])),
    groups: GROUPS.map((group) => ({
      group,
      chance: ofAbo(abo(group)) * (isRhPositive(group) ? 1 - rhNegative : rhNegative),
      genotypes: GENOTYPES.filter((g) => GENOTYPE_GROUP[g] === abo(group) && chance[g] > 0),
    })),
  };
}
