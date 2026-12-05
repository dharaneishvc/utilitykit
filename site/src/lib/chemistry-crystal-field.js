// Crystal-field theory: electron filling, CFSE and spin-only moment of d-electron complexes. Pure: no DOM.

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = (n) => [...String(n)].map((c) => SUP[c]).join('');

// Levels from lowest to highest energy: [name, number of orbitals, energy in tenths of Δ].
const LEVELS = {
  octahedral: [['t₂g', 3, -4], ['eg', 2, 6]],
  tetrahedral: [['e', 2, -6], ['t₂', 3, 4]],
};

/**
 * Place `d` electrons in the orbitals of an octahedral or tetrahedral complex: Hund's rule (high spin) or filling the lower
 * level completely first (low spin).
 * cfse is in units of Δ (Δo or Δt); extraPairs counts the electron pairs beyond those of the free ion, each costing the pairing energy P.
 */
export function crystalField(d, geometry, lowSpin) {
  const levels = LEVELS[geometry];
  const orbitals = levels.map(([, count]) => new Array(count).fill(0));
  let left = d;
  const fill = (level, pass) => {
    for (let i = 0; i < orbitals[level].length && left; i++) {
      if (orbitals[level][i] < pass) { orbitals[level][i]++; left--; }
    }
  };
  if (lowSpin) levels.forEach((_, level) => [1, 2].forEach((pass) => fill(level, pass)));
  else [1, 2].forEach((pass) => levels.forEach((_, level) => fill(level, pass)));
  const electrons = orbitals.map((o) => o.reduce((a, b) => a + b, 0));
  const all = orbitals.flat();
  const unpaired = all.filter((x) => x === 1).length;
  const pairs = all.filter((x) => x === 2).length;
  return {
    levels: levels.map(([name, , tenths], i) => ({ name, energy: tenths / 10, orbitals: orbitals[i], electrons: electrons[i] })),
    config: levels.map(([name], i) => `${name}${sup(electrons[i])}`).join(' '),
    unpaired,
    extraPairs: pairs - Math.max(0, d - 5),
    cfse: electrons.reduce((a, n, i) => a + n * levels[i][2], 0) / 10,
    moment: Math.sqrt(unpaired * (unpaired + 2)),
  };
}
