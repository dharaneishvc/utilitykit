// Common ions, valency and the criss-cross method for ionic formulae (NCERT Class 9 ch 3, ICSE Class 9-10). Pure: no DOM.

import { parseFormula } from './chemistry-formula.js';

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const sub = (s) => String(s).replace(/\d/g, (d) => SUB[d]);
export const sup = (s) => String(s).replace(/\d/g, (d) => SUP[d]);
/** "Al2(SO4)3" → "Al₂(SO₄)₃" */
export const pretty = (formula) => formula.replace(/\d+/g, sub);
/** Charge as a superscript: 3 → "³⁺", −2 → "²⁻", 1 → "⁺". */
export const chargeText = (z) => (Math.abs(z) > 1 ? sup(Math.abs(z)) : '') + (z > 0 ? '⁺' : '⁻');

// Whole-number textbook atomic masses (u), with Cl = 35.5 and Cu = 63.5 as in NCERT and ICSE books.
export const WHOLE_MASS = {
  H: 1, Li: 7, C: 12, N: 14, O: 16, F: 19, Na: 23, Mg: 24, Al: 27, P: 31, S: 32, Cl: 35.5, K: 39, Ca: 40,
  Cr: 52, Mn: 55, Fe: 56, Ni: 59, Cu: 63.5, Zn: 65, Br: 80, Ag: 108, Sn: 119, I: 127, Ba: 137, Hg: 201, Pb: 207, Au: 197,
};

/** Formula mass in u from whole-number atomic masses, for a plain formula such as "Al2(SO4)3". */
export function formulaMass(formula) {
  let total = 0;
  for (const [el, n] of parseFormula(formula).counts) total += n * WHOLE_MASS[el];
  return total;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** An ion from its plain formula, name and signed charge; `poly` marks a group of atoms that gets brackets. */
export function makeIon(id, f, name, charge, extra = {}) {
  const atoms = [...parseFormula(f).counts.values()].reduce((a, n) => a + n, 0);
  return { id, f, name, charge, z: Math.abs(charge), poly: atoms > 1, sym: pretty(f), ...extra };
}

// [id, formula, name, charge, old name, partner in the example compound]
const CATION_DATA = [
  ['H', 'H', 'hydrogen', 1, '', 'Cl'], ['Li', 'Li', 'lithium', 1, '', 'Cl'], ['Na', 'Na', 'sodium', 1, '', 'Cl'],
  ['K', 'K', 'potassium', 1, '', 'NO3'], ['Ag', 'Ag', 'silver', 1, '', 'NO3'], ['NH4', 'NH4', 'ammonium', 1, '', 'SO4'],
  ['Cu1', 'Cu', 'copper(I)', 1, 'cuprous', 'O'], ['Mg', 'Mg', 'magnesium', 2, '', 'OH'], ['Ca', 'Ca', 'calcium', 2, '', 'CO3'],
  ['Ba', 'Ba', 'barium', 2, '', 'SO4'], ['Zn', 'Zn', 'zinc', 2, '', 'O'], ['Fe2', 'Fe', 'iron(II)', 2, 'ferrous', 'SO4'],
  ['Cu2', 'Cu', 'copper(II)', 2, 'cupric', 'SO4'], ['Pb', 'Pb', 'lead(II)', 2, '', 'NO3'], ['Hg', 'Hg', 'mercury(II)', 2, 'mercuric', 'Cl'],
  ['Ni', 'Ni', 'nickel(II)', 2, '', 'Cl'], ['Sn', 'Sn', 'tin(II)', 2, 'stannous', 'Cl'], ['Al', 'Al', 'aluminium', 3, '', 'O'],
  ['Fe3', 'Fe', 'iron(III)', 3, 'ferric', 'Cl'], ['Cr', 'Cr', 'chromium(III)', 3, '', 'SO4'],
];
const ANION_DATA = [
  ['F', 'F', 'fluoride', -1, '', 'Na'], ['Cl', 'Cl', 'chloride', -1, '', 'Na'], ['Br', 'Br', 'bromide', -1, '', 'K'],
  ['I', 'I', 'iodide', -1, '', 'K'], ['OH', 'OH', 'hydroxide', -1, '', 'Na'], ['NO3', 'NO3', 'nitrate', -1, '', 'Ca'],
  ['NO2', 'NO2', 'nitrite', -1, '', 'Na'], ['HCO3', 'HCO3', 'hydrogencarbonate', -1, 'bicarbonate', 'Na'],
  ['HSO4', 'HSO4', 'hydrogensulphate', -1, 'bisulphate', 'Na'], ['CH3COO', 'CH3COO', 'acetate', -1, 'ethanoate', 'Na'],
  ['MnO4', 'MnO4', 'permanganate', -1, '', 'K'], ['CN', 'CN', 'cyanide', -1, '', 'K'], ['O', 'O', 'oxide', -2, '', 'Mg'],
  ['S', 'S', 'sulphide', -2, '', 'Zn'], ['SO4', 'SO4', 'sulphate', -2, '', 'Na'], ['SO3', 'SO3', 'sulphite', -2, '', 'Na'],
  ['CO3', 'CO3', 'carbonate', -2, '', 'Na'], ['CrO4', 'CrO4', 'chromate', -2, '', 'K'], ['Cr2O7', 'Cr2O7', 'dichromate', -2, '', 'K'],
  ['N', 'N', 'nitride', -3, '', 'Mg'], ['PO4', 'PO4', 'phosphate', -3, '', 'Ca'],
];

// Acetate is written first, as in CH₃COONa and (CH₃COO)₂Ca.
const build = (rows) => rows.map(([id, f, name, charge, alias, partner]) => makeIon(id, f, name, charge, { alias, partner, first: id === 'CH3COO' }));
export const CATIONS = build(CATION_DATA);
export const ANIONS = build(ANION_DATA);
export const CATION_BY_ID = Object.fromEntries(CATIONS.map((i) => [i.id, i]));
export const ANION_BY_ID = Object.fromEntries(ANIONS.map((i) => [i.id, i]));

// Hydrogen compounds that the plain criss-cross rule would write awkwardly (H(OH), HHCO₃, H₃N), and the names of all of them.
const H_FORMULA = { OH: 'H2O', HCO3: 'H2CO3', HSO4: 'H2SO4', N: 'NH3' };
const H_NAME = {
  F: 'hydrogen fluoride (hydrofluoric acid)', Cl: 'hydrogen chloride (hydrochloric acid)', Br: 'hydrogen bromide (hydrobromic acid)',
  I: 'hydrogen iodide (hydroiodic acid)', OH: 'water (hydrogen oxide)', NO3: 'nitric acid', NO2: 'nitrous acid', HCO3: 'carbonic acid',
  HSO4: 'sulphuric acid', CH3COO: 'acetic acid (ethanoic acid)', MnO4: 'permanganic acid', CN: 'hydrogen cyanide (hydrocyanic acid)',
  O: 'water (hydrogen oxide)', S: 'hydrogen sulphide', SO4: 'sulphuric acid', SO3: 'sulphurous acid', CO3: 'carbonic acid',
  CrO4: 'chromic acid', Cr2O7: 'dichromic acid', N: 'ammonia (hydrogen nitride)', PO4: 'phosphoric acid',
};

/** Count of an ion in a formula, with brackets round a group of atoms that appears more than once. */
const piece = (ion, n) => (ion.poly && n > 1 ? `(${ion.f})${n}` : `${ion.f}${n > 1 ? n : ''}`);

/**
 * Criss-cross: the cation takes |anion charge| and the anion takes |cation charge| as subscripts, both divided by their GCD.
 * Returns the plain formula, its display text, name, counts, working and formula mass.
 */
export function crissCross(cation, anion) {
  const g = gcd(cation.z, anion.z);
  const nc = anion.z / g;
  const na = cation.z / g;
  const hydrogen = cation.id === 'H';
  const formula = hydrogen && H_FORMULA[anion.id] ? H_FORMULA[anion.id] : anion.first ? piece(anion, na) + piece(cation, nc) : piece(cation, nc) + piece(anion, na);
  const swapped = `${pretty(piece(cation, anion.z))} and ${pretty(piece(anion, cation.z))}`;
  const rewritten = hydrogen && H_FORMULA[anion.id] ? `; written as ${pretty(formula)}` : '';
  return {
    formula, text: pretty(formula), nc, na, g,
    name: hydrogen ? H_NAME[anion.id] : `${cation.name} ${anion.name}`,
    working: `${cation.sym}${chargeText(cation.charge)} and ${anion.sym}${chargeText(anion.charge)} become ${swapped}${g > 1 ? `; divide by ${g} to get ${pretty(piece(cation, nc))} and ${pretty(piece(anion, na))}` : ''}${rewritten}`,
    check: `${nc} × (+${cation.z}) + ${na} × (−${anion.z}) = 0`,
    mass: formulaMass(formula),
  };
}

/** Rows of the reference table: ion, name, charge, valency and an example compound. */
export function ionRows() {
  const row = (ion, partner, flip) => {
    const c = flip ? partner : ion;
    const a = flip ? ion : partner;
    const x = crissCross(c, a);
    return [ion.sym + chargeText(ion.charge), ion.alias ? `${ion.name} (${ion.alias})` : ion.name, (ion.charge > 0 ? '+' : '−') + ion.z, ion.z, `${x.text} (${x.name.replace(/ \(.*\)$/, '')})`];
  };
  return [...CATIONS.map((c) => row(c, ANION_BY_ID[c.partner], false)), ...ANIONS.map((a) => row(a, CATION_BY_ID[a.partner], true))];
}
