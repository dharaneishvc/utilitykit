// Reference data for chemistry tools (standard textbook values, 298 K unless noted). Pure data, no DOM.

// Standard reduction potentials E° (V) at 298 K (NCERT Class 12 Table 3.1 / CRC).
export const HALF_CELLS = [
  ['F2', 'F₂ + 2e⁻ → 2F⁻', 2.87], ['Co3', 'Co³⁺ + e⁻ → Co²⁺', 1.81], ['H2O2', 'H₂O₂ + 2H⁺ + 2e⁻ → 2H₂O', 1.78],
  ['MnO4', 'MnO₄⁻ + 8H⁺ + 5e⁻ → Mn²⁺ + 4H₂O', 1.51], ['Au', 'Au³⁺ + 3e⁻ → Au', 1.40], ['Cl2', 'Cl₂ + 2e⁻ → 2Cl⁻', 1.36],
  ['Cr2O7', 'Cr₂O₇²⁻ + 14H⁺ + 6e⁻ → 2Cr³⁺ + 7H₂O', 1.33], ['O2', 'O₂ + 4H⁺ + 4e⁻ → 2H₂O', 1.23],
  ['MnO2', 'MnO₂ + 4H⁺ + 2e⁻ → Mn²⁺ + 2H₂O', 1.23], ['Br2', 'Br₂ + 2e⁻ → 2Br⁻', 1.09], ['NO3', 'NO₃⁻ + 4H⁺ + 3e⁻ → NO + 2H₂O', 0.97],
  ['Hg', 'Hg²⁺ + 2e⁻ → Hg', 0.85], ['Ag', 'Ag⁺ + e⁻ → Ag', 0.80], ['Fe3', 'Fe³⁺ + e⁻ → Fe²⁺', 0.77],
  ['O2H2O2', 'O₂ + 2H⁺ + 2e⁻ → H₂O₂', 0.68], ['I2', 'I₂ + 2e⁻ → 2I⁻', 0.54], ['Cu1', 'Cu⁺ + e⁻ → Cu', 0.52],
  ['Cu', 'Cu²⁺ + 2e⁻ → Cu', 0.34], ['AgCl', 'AgCl + e⁻ → Ag + Cl⁻', 0.22], ['AgBr', 'AgBr + e⁻ → Ag + Br⁻', 0.10],
  ['H', '2H⁺ + 2e⁻ → H₂ (SHE)', 0], ['Pb', 'Pb²⁺ + 2e⁻ → Pb', -0.13], ['Sn', 'Sn²⁺ + 2e⁻ → Sn', -0.14],
  ['Ni', 'Ni²⁺ + 2e⁻ → Ni', -0.25], ['Fe2', 'Fe²⁺ + 2e⁻ → Fe', -0.44], ['Cd', 'Cd²⁺ + 2e⁻ → Cd', -0.40],
  ['Cr', 'Cr³⁺ + 3e⁻ → Cr', -0.74], ['Zn', 'Zn²⁺ + 2e⁻ → Zn', -0.76], ['H2O', '2H₂O + 2e⁻ → H₂ + 2OH⁻', -0.83],
  ['Al', 'Al³⁺ + 3e⁻ → Al', -1.66], ['Mg', 'Mg²⁺ + 2e⁻ → Mg', -2.36], ['Na', 'Na⁺ + e⁻ → Na', -2.71],
  ['Ca', 'Ca²⁺ + 2e⁻ → Ca', -2.87], ['K', 'K⁺ + e⁻ → K', -2.93], ['Li', 'Li⁺ + e⁻ → Li', -3.05],
];

// Limiting molar conductivities λ° (S cm² mol⁻¹) of ions in water at 298 K (NCERT Table 3.4 / CRC); per mole of ion.
export const ION_CONDUCTIVITY = {
  cations: [['H', 'H⁺', 349.6], ['Li', 'Li⁺', 38.7], ['Na', 'Na⁺', 50.1], ['K', 'K⁺', 73.5], ['NH4', 'NH₄⁺', 73.5], ['Ag', 'Ag⁺', 61.9], ['Mg', 'Mg²⁺', 106.0], ['Ca', 'Ca²⁺', 119.0], ['Ba', 'Ba²⁺', 127.2], ['Cu', 'Cu²⁺', 107.2], ['Zn', 'Zn²⁺', 105.6]],
  anions: [['OH', 'OH⁻', 199.1], ['Cl', 'Cl⁻', 76.3], ['Br', 'Br⁻', 78.1], ['I', 'I⁻', 76.8], ['NO3', 'NO₃⁻', 71.4], ['CH3COO', 'CH₃COO⁻', 40.9], ['HCO3', 'HCO₃⁻', 44.5], ['SO4', 'SO₄²⁻', 160.0], ['CO3', 'CO₃²⁻', 138.6]],
};

// Ebullioscopic (Kb) and cryoscopic (Kf) constants, K kg mol⁻¹, with normal b.p./f.p. in K (NCERT Class 12 Table 2.3).
export const SOLVENTS = [
  ['water', 'Water', 0.52, 1.86, 373.15, 273.15], ['ethanol', 'Ethanol', 1.20, 1.99, 351.5, 155.7],
  ['cyclohexane', 'Cyclohexane', 2.79, 20.00, 353.74, 279.55], ['benzene', 'Benzene', 2.53, 5.12, 353.3, 278.6],
  ['chloroform', 'Chloroform', 3.63, 4.79, 334.4, 209.6], ['ccl4', 'Carbon tetrachloride', 5.03, 31.8, 350.0, 250.5],
  ['cs2', 'Carbon disulphide', 2.34, 3.83, 319.4, 164.2], ['ether', 'Diethyl ether', 2.02, 1.79, 307.8, 156.9],
  ['acetic', 'Acetic acid', 3.07, 3.90, 391.1, 290.0],
];

// van der Waals constants: a (L² bar mol⁻²), b (L mol⁻¹) (CRC Handbook).
export const VDW_GASES = [
  ['He', 'Helium', 0.0346, 0.0238], ['H2', 'Hydrogen H₂', 0.2476, 0.02661], ['N2', 'Nitrogen N₂', 1.370, 0.0387],
  ['O2', 'Oxygen O₂', 1.382, 0.03186], ['Ar', 'Argon', 1.355, 0.03201], ['CO2', 'Carbon dioxide CO₂', 3.640, 0.04267],
  ['NH3', 'Ammonia NH₃', 4.225, 0.0371], ['CH4', 'Methane CH₄', 2.283, 0.04278], ['H2O', 'Water vapour H₂O', 5.536, 0.03049],
  ['Cl2', 'Chlorine Cl₂', 6.579, 0.05622],
];

// Average bond enthalpies (kJ/mol), common textbook values.
export const BOND_ENTHALPY = {
  'H-H': 436, 'C-H': 414, 'C-C': 347, 'C=C': 611, 'C≡C': 837, 'C-O': 360, 'C=O': 799, 'C≡O': 1072, 'O-H': 464, 'O-O': 146, 'O=O': 498,
  'N-H': 389, 'N-N': 163, 'N=N': 409, 'N≡N': 946, 'C-N': 305, 'C=N': 615, 'C≡N': 891, 'N-O': 201, 'N=O': 607,
  'C-F': 485, 'C-Cl': 330, 'C-Br': 276, 'C-I': 240, 'H-F': 565, 'H-Cl': 431, 'H-Br': 366, 'H-I': 299,
  'F-F': 158, 'Cl-Cl': 242, 'Br-Br': 192, 'I-I': 151, 'S-H': 339, 'C-S': 259, 'S-S': 266, 'P-H': 322, 'Si-H': 318,
};

/** Normalise a bond like "h-c", "C=O", "N#N", "C≡N" to the table key order (atoms sorted to match the table). */
export function bondKey(text) {
  const m = /^\s*([A-Za-z]{1,2})\s*([-=≡#~])\s*([A-Za-z]{1,2})\s*$/.exec(text);
  if (!m) return null;
  const cap = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();
  const sym = { '-': '-', '=': '=', '≡': '≡', '#': '≡', '~': '≡' }[m[2]];
  const [a, b] = [cap(m[1]), cap(m[3])];
  return [`${a}${sym}${b}`, `${b}${sym}${a}`].find((k) => k in BOND_ENTHALPY) || `${a}${sym}${b}`;
}
