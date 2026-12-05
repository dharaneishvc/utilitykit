import { fail, parseList } from '../core/kit.js';
import { solver, N_A, R, FARADAY } from '../lib/physics-core.js';
import { findElement, elementBySymbol } from '../lib/chemistry-elements.js';
import { parseFormula, massOf, composition, hillFormula, balance } from '../lib/chemistry-formula.js';
import { configStrings, oxidationStates, formatOx } from '../lib/chemistry-structure.js';
import { checkQuantum, unsaturation, valenceElectrons, vsepr, parseDiatomic, moConfig, slater, SUBSHELL_LETTERS } from '../lib/chemistry-bonding.js';
import { solveEquilibrium, molarSolubility, cubicRoots, parseTerms } from '../lib/chemistry-equilibrium.js';
import { HALF_CELLS, ION_CONDUCTIVITY, SOLVENTS, VDW_GASES, BOND_ENTHALPY, bondKey } from '../lib/chemistry-data.js';

const pos = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, gt: 0, ...extra });
const num = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, ...extra });
const formulaIn = (value, label = 'Chemical formula') => ({ id: 'formula', label, type: 'text', value, required: true, maxLength: 200, placeholder: 'e.g. H2SO4, Ca(OH)2, CuSO4·5H2O' });
const r4 = (x) => +x.toPrecision(6);

function formulaMass(text) {
  const { counts } = parseFormula(text);
  return { counts, mm: massOf(counts) };
}

/** Parse "label value" / "label: value" / "label = value" lines (newline, comma or semicolon separated). */
function parsePairs(text, what) {
  const out = String(text).split(/[\n;,]+/).map((s) => s.trim()).filter(Boolean).map((line) => {
    const m = /^(.+?)\s*(?:[:=]\s*|\s+)([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(?:g|%|mol)?$/i.exec(line);
    if (!m) fail(`Could not read "${line.slice(0, 30)}" — write it as "${what}"`);
    return { name: m[1].trim(), value: +m[2] };
  });
  if (!out.length) fail(`Enter at least one line like "${what}"`);
  return out;
}

function empirical(pairs) {
  const moles = pairs.map(({ name, value }) => {
    const e = findElement(name);
    if (!e) fail(`Unknown element "${name.slice(0, 20)}"`);
    if (!(value > 0)) fail(`Amount of ${e.symbol} must be greater than 0`);
    return { el: e.symbol, mol: value / e.mass };
  });
  const min = Math.min(...moles.map((m) => m.mol));
  const ratios = moles.map((m) => m.mol / min);
  let best = { k: 1, err: Infinity };
  for (let k = 1; k <= 12; k++) {
    const err = Math.max(...ratios.map((r) => Math.abs(r * k - Math.round(r * k))));
    if (err < 0.1) { best = { k, err }; break; }
    if (err < best.err) best = { k, err };
  }
  const counts = new Map();
  moles.forEach((m, i) => counts.set(m.el, (counts.get(m.el) || 0) + Math.round(ratios[i] * best.k)));
  return { counts, ratios, moles, err: best.err };
}

// ---------- Helpers for the Class 11/12 tools below ----------
const R_LATM = R / 101.325; // L·atm/(mol·K) ≈ 0.082057
const R_LBAR = R / 100; // L·bar/(mol·K) ≈ 0.083145
const int = (id, label, value, extra = {}) => ({ id, label, type: 'int', value, ...extra });
const sel = (id, label, options, value = options[0][0]) => ({ id, label, type: 'select', value, options });
const area = (id, label, value, extra = {}) => ({ id, label, type: 'textarea', value, required: true, maxLength: 3000, ...extra });
const signed = (x) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : '0');
/** e^ln as a number, or "10^x" text when it would overflow. */
const expOrText = (ln) => (Math.abs(ln) < 700 ? Math.exp(ln) : `10^${(ln / Math.LN10).toFixed(2)}`);

const eqCoefs = [int('ca', 'Coefficient of A', 1, { min: 1, max: 6 }), int('cb', 'Coefficient of B (0 if absent)', 1, { min: 0, max: 6 }), int('cc', 'Coefficient of C', 2, { min: 1, max: 6 }), int('cd', 'Coefficient of D (0 if absent)', 0, { min: 0, max: 6 })];
const eqConcs = (a, b, c, d) => [num('a0', '[A]', 'mol/L', a, { min: 0 }), num('b0', '[B]', 'mol/L', b, { min: 0 }), num('c0', '[C]', 'mol/L', c, { min: 0 }), num('d0', '[D]', 'mol/L', d, { min: 0 })];
const eqSpecies = (v) => [['A', -v.ca, v.a0], ['B', -v.cb, v.b0], ['C', v.cc, v.c0], ['D', v.cd, v.d0]].filter(([, nu]) => nu).map(([name, nu, c0]) => ({ name, nu, c0 }));
const eqText = (v) => {
  const side = (list) => list.filter(([n]) => n).map(([n, s]) => `${n === 1 ? '' : n}${s}`).join(' + ');
  return `${side([[v.ca, 'A'], [v.cb, 'B']])} ⇌ ${side([[v.cc, 'C'], [v.cd, 'D']])}`;
};

function colligativeTool(kind) {
  const bp = kind === 'bp';
  const [K, T, sym] = bp ? ['Kb', 'boiling', 'ΔTb'] : ['Kf', 'freezing', 'ΔTf'];
  return {
    id: bp ? 'boiling-point-elevation' : 'freezing-point-depression',
    name: bp ? 'Boiling point elevation calculator' : 'Freezing point depression calculator', type: 'calc', group: 'Properties of solutions',
    desc: `${sym} = i·${K}·m: new ${T} point of a solution from solute mass, molar mass and solvent (water, benzene, etc.).`,
    keywords: [bp ? 'elevation of boiling point' : 'depression in freezing point', sym, K, bp ? 'ebullioscopic constant' : 'cryoscopic constant', 'colligative property', 'molality', 'class 12 solutions', 'ncert', 'neet', 'jee', bp ? 'kwathanank unnayan' : 'himank avnaman', bp ? 'boiling point raise' : 'antifreeze'],
    inputs: [
      sel('solvent', 'Solvent', [...SOLVENTS.map((s) => [s[0], `${s[1]} (${K} = ${s[bp ? 2 : 3]})`]), ['custom', 'Custom']]),
      pos('k', `Custom ${K}`, 'K·kg/mol', bp ? 0.52 : 1.86, { help: 'Used only for a custom solvent' }),
      num('t0', `Custom normal ${T} point`, '°C', bp ? 100 : 0, { help: 'Used only for a custom solvent' }),
      pos('w2', 'Mass of solute', 'g', bp ? 18 : 45),
      pos('m2', 'Molar mass of solute', 'g/mol', bp ? 180.16 : 62.07),
      pos('w1', 'Mass of solvent', 'g', bp ? 1000 : 600),
      pos('i', 'van’t Hoff factor i', '', 1, { max: 10, help: '1 for non-electrolytes, ~2 for NaCl, ~3 for CaCl₂' }),
    ],
    compute({ solvent, k, t0, w2, m2, w1, i }) {
      const s = SOLVENTS.find((x) => x[0] === solvent);
      const kk = s ? s[bp ? 2 : 3] : k;
      const base = s ? s[bp ? 4 : 5] - 273.15 : t0;
      const molality = (w2 / m2) / (w1 / 1000);
      const dt = i * kk * molality;
      const tNew = bp ? base + dt : base - dt;
      return [
        { label: sym, value: dt, unit: 'K' },
        { label: `New ${T} point`, value: tNew, unit: '°C', fmt: 3 },
        { label: `New ${T} point (K)`, value: tNew + 273.15, unit: 'K', fmt: 3 },
        { label: 'Molality m', value: molality, unit: 'mol/kg' },
        { label: `${K} used`, value: kk, unit: 'K·kg/mol' },
      ];
    },
    formula: `${sym} = i × ${K} × m,  m = (w₂ / M₂) / (w₁ / 1000)`,
    note: 'Valid for dilute solutions of non-volatile solutes. Constants from NCERT Class 12 Table 2.3.',
  };
}

export default [
  // ---------- Mass and amount ----------
  {
    id: 'molar-mass', name: 'Molar mass calculator', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Molar mass (molecular weight) of any chemical formula, with brackets and hydrates, plus element breakdown.',
    keywords: ['molar mass', 'molecular weight', 'formula mass', 'g/mol', 'mol wt', 'anubhar', 'molecular mass', 'gram molecular mass'],
    inputs: [formulaIn('CuSO4·5H2O')],
    compute({ formula }) {
      const { counts, mm } = formulaMass(formula);
      const comp = composition(counts);
      return {
        rows: [
          { label: 'Molar mass', value: mm, unit: 'g/mol', fmt: 3 },
          { label: 'Hill formula', value: hillFormula(counts) },
          { label: 'Atoms per formula unit', value: [...counts.values()].reduce((a, b) => a + b, 0) },
        ],
        table: { head: ['Element', 'Symbol', 'Atoms', 'Mass (g/mol)', 'Mass %'], rows: comp.map((c) => [c.name, c.symbol, c.count, r4(c.mass), +c.pct.toFixed(3)]) },
      };
    },
    formula: 'M = Σ (atoms of element × standard atomic weight)\nHydrates: CuSO4·5H2O or CuSO4.5H2O; brackets ( ) [ ] { } can be nested.',
    note: 'IUPAC abridged standard atomic weights. Charges (e.g. SO4^2-) are ignored for mass.',
  },
  {
    id: 'mole-mass-particles', name: 'Moles, mass and particles converter', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Convert between grams, moles and number of particles (molecules/atoms) for any formula using Avogadro’s number.',
    keywords: ['mole', 'moles to grams', 'grams to moles', 'avogadro', 'number of molecules', 'mol', 'n = m/M'],
    inputs: [
      formulaIn('H2O'),
      { id: 'given', label: 'I know the', type: 'select', value: 'mass', options: [['mass', 'Mass (g)'], ['mol', 'Amount (mol)'], ['n', 'Number of particles']] },
      pos('x', 'Value', '', 18),
    ],
    compute({ formula, given, x }) {
      const { mm } = formulaMass(formula);
      const mol = given === 'mass' ? x / mm : given === 'mol' ? x : x / N_A;
      return [
        { label: 'Amount', value: mol, unit: 'mol' },
        { label: 'Mass', value: mol * mm, unit: 'g' },
        { label: 'Particles', value: mol * N_A, fmt: 'sci' },
        { label: 'Molar mass', value: mm, unit: 'g/mol', fmt: 3 },
      ];
    },
    formula: 'n = m / M,  N = n × Nₐ,  Nₐ = 6.02214076 × 10²³ mol⁻¹ (exact)',
  },
  {
    id: 'percent-composition', name: 'Percent composition calculator', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Mass percentage of each element in a compound from its chemical formula.',
    keywords: ['percent composition', 'mass percent', 'percentage by mass', 'elemental analysis', 'pratishat sanghatan'],
    inputs: [formulaIn('C6H12O6')],
    compute({ formula }) {
      const { counts, mm } = formulaMass(formula);
      const comp = composition(counts);
      return {
        rows: comp.map((c) => ({ label: `${c.name} (${c.symbol})`, value: c.pct, fmt: 'pct' })),
        table: { head: ['Element', 'Atoms', 'Mass in 1 mol (g)', 'Mass %'], rows: [...comp.map((c) => [c.symbol, c.count, r4(c.mass), +c.pct.toFixed(4)]), ['Total', '', r4(mm), 100]] },
      };
    },
    formula: '% element = (atoms × atomic weight) / molar mass × 100',
  },
  {
    id: 'empirical-formula', name: 'Empirical formula calculator', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Empirical (and molecular) formula from element percentages or masses, e.g. C 40%, H 6.7%, O 53.3%.',
    keywords: ['empirical formula', 'molecular formula', 'simplest formula', 'percent to formula', 'combustion analysis', 'mulanupati sutra'],
    inputs: [
      { id: 'data', label: 'Element amounts (% or grams)', type: 'textarea', value: 'C 40.0\nH 6.71\nO 53.29', required: true, maxLength: 2000, placeholder: 'C 40.0\nH 6.71\nO 53.29' },
      num('mm', 'Molar mass (optional, for molecular formula)', 'g/mol', 180.16, { optional: true, gt: 0 }),
    ],
    compute({ data, mm }) {
      const pairs = parsePairs(data, 'C 40.0');
      if (pairs.length > 20) fail('Enter at most 20 elements');
      const { counts, ratios, moles, err } = empirical(pairs);
      const em = massOf(counts);
      const rows = [
        { label: 'Empirical formula', value: hillFormula(counts) },
        { label: 'Empirical formula mass', value: em, unit: 'g/mol', fmt: 3 },
      ];
      if (mm != null) {
        const k = Math.round(mm / em);
        if (k < 1) fail('Molar mass is smaller than the empirical formula mass');
        const mol = new Map([...counts].map(([e, n]) => [e, n * k]));
        rows.splice(1, 0, { label: 'Molecular formula', value: hillFormula(mol) }, { label: 'Multiplier n', value: k, fmt: 'int' });
      }
      return {
        rows,
        table: { head: ['Element', 'Moles', 'Ratio to smallest', 'Whole number'], rows: moles.map((m, i) => [m.el, r4(m.mol), r4(ratios[i]), counts.get(m.el)]) },
        note: err > 0.1 ? 'Ratios are not close to whole numbers — check the data (rounded to the best fit).' : undefined,
      };
    },
    formula: 'moles = amount / atomic weight → divide by the smallest → multiply by 1–12 until all are near whole numbers.\nMolecular formula = empirical × round(M / empirical mass).',
  },

  // ---------- Reactions ----------
  {
    id: 'equation-balancer', name: 'Chemical equation balancer', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Balance any chemical equation, including ionic ones, with the smallest whole-number coefficients.',
    keywords: ['balance equation', 'chemical equation balancer', 'stoichiometry', 'coefficients', 'redox', 'samikaran santulan', 'balancing'],
    inputs: [{ id: 'eq', label: 'Equation', type: 'text', value: 'C3H8 + O2 = CO2 + H2O', required: true, maxLength: 500, placeholder: 'KMnO4 + HCl = KCl + MnCl2 + H2O + Cl2' }],
    compute({ eq }) {
      const { lhs, rhs, coefs, text } = balance(eq);
      const all = [...lhs.map((s) => [s, 'Reactant']), ...rhs.map((s) => [s, 'Product'])];
      return {
        rows: [{ label: 'Balanced equation', value: text }],
        table: {
          head: ['Species', 'Role', 'Coefficient', 'Molar mass (g/mol)', 'Mass in reaction (g)'],
          rows: all.map(([s, role], i) => [s.name, role, coefs[i], r4(massOf(s.counts)), r4(coefs[i] * massOf(s.counts))]),
        },
      };
    },
    formula: 'Each element (and total charge) must balance: build the element × species matrix and find its integer null space (exact rational elimination).',
    note: 'Use = or → between sides and + between species. Write ion charges with ^ (e.g. Fe^3+, SO4^2-).',
  },
  {
    id: 'limiting-reagent', name: 'Limiting reagent calculator', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Find the limiting reactant, theoretical yield of each product and leftover excess from an equation and masses.',
    keywords: ['limiting reagent', 'limiting reactant', 'excess reagent', 'theoretical yield', 'stoichiometry', 'seemant abhikarmak'],
    inputs: [
      { id: 'eq', label: 'Equation (balanced automatically)', type: 'text', value: 'H2 + O2 = H2O', required: true, maxLength: 500 },
      { id: 'masses', label: 'Reactant masses in grams', type: 'textarea', value: 'H2 = 10\nO2 = 64', required: true, maxLength: 2000, placeholder: 'H2 = 10\nO2 = 64' },
    ],
    compute({ eq, masses }) {
      const { lhs, rhs, coefs, text } = balance(eq);
      const given = parsePairs(masses, 'H2 = 10');
      const key = (name) => hillFormula(parseFormula(name).counts);
      const reac = lhs.map((s, i) => {
        const hit = given.find((g) => g.name === s.name) || given.find((g) => { try { return key(g.name) === key(s.name); } catch { return false; } });
        if (!hit) fail(`Enter the mass of ${s.name}`);
        if (!(hit.value > 0)) fail(`Mass of ${s.name} must be greater than 0`);
        const mm = massOf(s.counts);
        return { s, mm, mass: hit.value, mol: hit.value / mm, coef: coefs[i] };
      });
      const ext = Math.min(...reac.map((r) => r.mol / r.coef));
      const lim = reac.find((r) => r.mol / r.coef === ext);
      const prods = rhs.map((s, i) => ({ s, mm: massOf(s.counts), coef: coefs[lhs.length + i] }));
      return {
        rows: [
          { label: 'Limiting reagent', value: lim.s.name },
          { label: 'Balanced equation', value: text },
          ...prods.map((p) => ({ label: `Theoretical yield of ${p.s.name}`, value: ext * p.coef * p.mm, unit: 'g' })),
        ],
        table: {
          head: ['Species', 'Given (g)', 'Moles', 'Used / formed (g)', 'Left over (g)'],
          rows: [
            ...reac.map((r) => [r.s.name, r.mass, r4(r.mol), r4(ext * r.coef * r.mm), r4(Math.max(0, r.mass - ext * r.coef * r.mm))]),
            ...prods.map((p) => [p.s.name, 0, r4(ext * p.coef), r4(ext * p.coef * p.mm), 0]),
          ],
        },
      };
    },
    formula: 'For each reactant: moles ÷ coefficient. The smallest value is the reaction extent ξ; limiting reagent = that reactant.\nProduct mass = ξ × coefficient × molar mass.',
  },
  solver({
    id: 'percent-yield', name: 'Theoretical and percent yield calculator', group: 'Mole concept and stoichiometry',
    desc: 'Percent yield = actual ÷ theoretical × 100; solve for percent, actual or theoretical yield.',
    keywords: ['percent yield', 'percentage yield', 'theoretical yield', 'actual yield', 'reaction efficiency', 'utpad'],
    vars: [{ ...pos('pct', 'Percent yield', '%', 85), fmt: 'pct' }, pos('actual', 'Actual yield', 'g', 17), pos('theory', 'Theoretical yield', 'g', 20)],
    solve: { pct: (x) => (x.actual / x.theory) * 100, actual: (x) => (x.pct * x.theory) / 100, theory: (x) => (x.actual * 100) / x.pct },
    extra: (x) => [{ label: 'Loss', value: x.theory - x.actual, unit: 'g' }],
    formula: '% yield = actual / theoretical × 100',
    note: 'Use the limiting reagent calculator to find the theoretical yield. Yields over 100% usually mean impure or wet product.',
  }),

  // ---------- Solutions ----------
  solver({
    id: 'molarity-calculator', name: 'Molarity calculator', group: 'Concentration and dilution',
    desc: 'Molarity M = moles of solute ÷ litres of solution; solve for molarity, mass, molar mass or volume.',
    keywords: ['molarity', 'molar concentration', 'mol/l', 'concentration', 'mass to molarity', 'molar'],
    vars: [pos('m', 'Molarity', 'mol/L', 0.5), pos('mass', 'Mass of solute', 'g', 29.22), pos('mm', 'Molar mass', 'g/mol', 58.44), pos('v', 'Solution volume', 'L', 1)],
    solve: { m: (x) => x.mass / (x.mm * x.v), mass: (x) => x.m * x.mm * x.v, mm: (x) => x.mass / (x.m * x.v), v: (x) => x.mass / (x.mm * x.m) },
    extra: (x) => [{ label: 'Moles of solute', value: x.mass / x.mm, unit: 'mol' }, { label: 'Mass concentration', value: x.mass / x.v, unit: 'g/L' }],
    formula: 'M = n / V = mass / (molar mass × V)',
    note: 'Default: NaCl (58.44 g/mol). Use the molar mass calculator for other formulas.',
  }),
  solver({
    id: 'molality-calculator', name: 'Molality calculator', group: 'Concentration and dilution',
    desc: 'Molality b = moles of solute ÷ kg of solvent; solve for molality, solute mass, molar mass or solvent mass.',
    keywords: ['molality', 'mol/kg', 'molal', 'colligative', 'concentration'],
    vars: [pos('b', 'Molality', 'mol/kg', 1), pos('mass', 'Mass of solute', 'g', 58.44), pos('mm', 'Molar mass', 'g/mol', 58.44), pos('kg', 'Mass of solvent', 'kg', 1)],
    solve: { b: (x) => x.mass / (x.mm * x.kg), mass: (x) => x.b * x.mm * x.kg, mm: (x) => x.mass / (x.b * x.kg), kg: (x) => x.mass / (x.mm * x.b) },
    extra: (x) => [{ label: 'Moles of solute', value: x.mass / x.mm, unit: 'mol' }],
    formula: 'b = n_solute / m_solvent (kg)',
    note: 'Molality uses solvent mass (not solution volume), so it does not change with temperature.',
  }),
  solver({
    id: 'normality-calculator', name: 'Normality calculator', group: 'Concentration and dilution',
    desc: 'Normality N = equivalents ÷ litres = molarity × n-factor; solve for normality, mass, molar mass, n-factor or volume.',
    keywords: ['normality', 'equivalent weight', 'n factor', 'gram equivalent', 'eq/l', 'normal solution', 'titration'],
    vars: [pos('n', 'Normality', 'eq/L', 1), pos('mass', 'Mass of solute', 'g', 49.04), pos('mm', 'Molar mass', 'g/mol', 98.079), pos('f', 'n-factor', '', 2), pos('v', 'Solution volume', 'L', 1)],
    solve: {
      n: (x) => (x.mass * x.f) / (x.mm * x.v), mass: (x) => (x.n * x.mm * x.v) / x.f, mm: (x) => (x.mass * x.f) / (x.n * x.v),
      f: (x) => (x.n * x.mm * x.v) / x.mass, v: (x) => (x.mass * x.f) / (x.mm * x.n),
    },
    extra: (x) => [{ label: 'Equivalent weight', value: x.mm / x.f, unit: 'g/eq' }, { label: 'Molarity', value: x.n / x.f, unit: 'mol/L' }],
    formula: 'N = (mass / equivalent weight) / V,  equivalent weight = M / n-factor,  N = M × n-factor',
    note: 'n-factor: H⁺ ions per acid molecule, OH⁻ per base, or electrons transferred in redox. Default: H2SO4.',
  }),
  solver({
    id: 'dilution-calculator', name: 'Dilution calculator (C₁V₁ = C₂V₂)', group: 'Concentration and dilution',
    desc: 'Solve C₁V₁ = C₂V₂ for any one value and get the volume of solvent to add.',
    keywords: ['dilution', 'c1v1=c2v2', 'm1v1=m2v2', 'stock solution', 'dilute', 'tanukaran'],
    vars: [pos('v1', 'Stock volume V₁', 'mL', 50), pos('c1', 'Stock concentration C₁', 'any unit', 2), pos('c2', 'Final concentration C₂', 'same unit', 0.1), pos('v2', 'Final volume V₂', 'mL', 1000)],
    solve: { c1: (x) => (x.c2 * x.v2) / x.v1, v1: (x) => (x.c2 * x.v2) / x.c1, c2: (x) => (x.c1 * x.v1) / x.v2, v2: (x) => (x.c1 * x.v1) / x.c2 },
    extra: (x) => (x.v2 < x.v1 ? [{ label: 'Note', value: 'Final volume is smaller — this is a concentration, not a dilution' }] : [
      { label: 'Solvent to add', value: x.v2 - x.v1, unit: 'mL' },
      { label: 'Dilution factor', value: x.v2 / x.v1 },
    ]),
    formula: 'C₁·V₁ = C₂·V₂,  solvent = V₂ − V₁',
  }),
  {
    id: 'ppm-converter', name: 'ppm, ppb and percent converter', type: 'units', group: 'Concentration and dilution',
    desc: 'Convert parts per million, billion and trillion, percent, per mille and mg/kg concentration ratios.',
    keywords: ['ppm', 'ppb', 'ppt', 'parts per million', 'percent', 'mg/kg', 'per mille', 'concentration'],
    from: 'ppm', to: 'pct', value: 500,
    units: [
      ['frac', 'Fraction', 1, ['ratio', 'decimal']],
      ['pct', 'Percent (%)', 1e-2, ['percent', '%']],
      ['permille', 'Per mille (‰)', 1e-3, ['‰', 'per mil', 'ppth']],
      ['ppm', 'Parts per million (ppm)', 1e-6, ['parts per million', 'mg/kg', 'mg per kg']],
      ['ppb', 'Parts per billion (ppb)', 1e-9, ['parts per billion', 'µg/kg', 'ug/kg']],
      ['ppt', 'Parts per trillion (ppt)', 1e-12, ['parts per trillion', 'ng/kg']],
    ],
    note: 'For dilute water solutions 1 ppm ≈ 1 mg/L (since 1 L of water ≈ 1 kg).',
  },
  {
    id: 'solution-preparation', name: 'Solution preparation calculator', type: 'calc', group: 'Concentration and dilution',
    desc: 'Grams of solid to weigh out to make a solution of given molarity and volume, adjusted for purity.',
    keywords: ['solution preparation', 'how much to weigh', 'make solution', 'grams needed', 'buffer prep', 'lab', 'molar solution'],
    inputs: [
      formulaIn('NaCl', 'Solute formula'),
      pos('m', 'Target molarity', 'mol/L', 0.1),
      pos('v', 'Final volume', 'mL', 250),
      num('purity', 'Purity', '%', 100, { gt: 0, max: 100 }),
    ],
    compute({ formula, m, v, purity }) {
      const { mm } = formulaMass(formula);
      const mol = m * (v / 1000);
      const g = (mol * mm * 100) / purity;
      return [
        { label: 'Mass to weigh', value: g, unit: 'g' },
        { label: 'Moles needed', value: mol, unit: 'mol' },
        { label: 'Molar mass', value: mm, unit: 'g/mol', fmt: 3 },
        { label: 'Mass concentration', value: (g * purity) / 100 / (v / 1000), unit: 'g/L' },
      ];
    },
    formula: 'mass = M × V × molar mass ÷ (purity / 100)',
    note: 'Dissolve in less solvent first, then make up to the final volume in a volumetric flask.',
  },
  {
    id: 'serial-dilution', name: 'Serial dilution calculator', type: 'calc', group: 'Concentration and dilution',
    desc: 'Concentration in each tube of a serial dilution, with transfer and diluent volumes per step.',
    keywords: ['serial dilution', 'dilution series', '10 fold dilution', 'log dilution', 'microbiology', 'standard curve'],
    inputs: [
      pos('c0', 'Starting concentration', 'any unit', 1000),
      num('df', 'Dilution factor per step', '×', 10, { gt: 1, max: 1e6 }),
      { id: 'steps', label: 'Number of steps', type: 'int', value: 6, min: 1, max: 30 },
      pos('v', 'Final volume per tube', 'mL', 10),
    ],
    compute({ c0, df, steps, v }) {
      const t = v / df;
      const rows = [];
      for (let i = 1; i <= steps; i++) rows.push([i, r4(c0 / df ** i), `1:${r4(df ** i)}`, r4(t), r4(v - t)]);
      return {
        rows: [
          { label: 'Final concentration', value: c0 / df ** steps },
          { label: 'Total dilution', value: df ** steps, unit: '×' },
          { label: 'Transfer volume per step', value: t, unit: 'mL' },
          { label: 'Diluent per tube', value: v - t, unit: 'mL' },
        ],
        table: { head: ['Tube', 'Concentration', 'Dilution', 'Transfer (mL)', 'Diluent (mL)'], rows },
      };
    },
    formula: 'Cₙ = C₀ / DFⁿ,  transfer = V / DF,  diluent = V − transfer',
  },

  // ---------- Acids and bases ----------
  {
    id: 'ph-calculator', name: 'pH, pOH and [H⁺] calculator', type: 'calc', group: 'Acids and bases',
    desc: 'Convert between pH, pOH, hydrogen-ion and hydroxide-ion concentration at 25 °C.',
    keywords: ['ph', 'poh', 'hydrogen ion concentration', 'h+', 'oh-', 'acidity', 'alkaline', 'amliya', 'ksharak'],
    inputs: [
      { id: 'given', label: 'I know the', type: 'select', value: 'h', options: [['ph', 'pH'], ['poh', 'pOH'], ['h', '[H⁺] (mol/L)'], ['oh', '[OH⁻] (mol/L)']] },
      num('x', 'Value', '', 0.001),
    ],
    compute({ given, x }) {
      if ((given === 'h' || given === 'oh') && !(x > 0)) fail('Concentration must be greater than 0');
      const ph = given === 'ph' ? x : given === 'poh' ? 14 - x : given === 'h' ? -Math.log10(x) : 14 + Math.log10(x);
      return [
        { label: 'pH', value: ph, fmt: 4 },
        { label: 'pOH', value: 14 - ph, fmt: 4 },
        { label: '[H⁺]', value: 10 ** -ph, unit: 'mol/L', fmt: 'sci' },
        { label: '[OH⁻]', value: 10 ** (ph - 14), unit: 'mol/L', fmt: 'sci' },
        { label: 'Nature', value: ph < 7 ? 'Acidic' : ph > 7 ? 'Basic (alkaline)' : 'Neutral' },
      ];
    },
    formula: 'pH = −log₁₀[H⁺],  pOH = −log₁₀[OH⁻],  pH + pOH = pKw = 14 (25 °C)',
    note: 'Uses concentrations in place of activities; pKw = 14 holds only at 25 °C.',
  },
  solver({
    id: 'buffer-ph', name: 'Buffer pH calculator (Henderson–Hasselbalch)', group: 'Acids and bases',
    desc: 'Henderson–Hasselbalch pH = pKa + log([A⁻]/[HA]); solve for pH, pKa or either concentration.',
    keywords: ['buffer', 'henderson hasselbalch', 'pka', 'acetate buffer', 'conjugate base', 'buffer ph'],
    vars: [num('ph', 'pH', '', 4.76), num('pka', 'pKa', '', 4.76), pos('base', 'Conjugate base [A⁻]', 'mol/L', 0.1), pos('acid', 'Weak acid [HA]', 'mol/L', 0.1)],
    solve: {
      ph: (x) => x.pka + Math.log10(x.base / x.acid),
      pka: (x) => x.ph - Math.log10(x.base / x.acid),
      base: (x) => x.acid * 10 ** (x.ph - x.pka),
      acid: (x) => x.base / 10 ** (x.ph - x.pka),
    },
    extra: (x) => [{ label: 'Ratio [A⁻]/[HA]', value: x.base / x.acid }],
    formula: 'pH = pKa + log₁₀([A⁻] / [HA])\nAcetic acid pKa 4.76, H₂PO₄⁻ 7.21, NH₄⁺ 9.25',
    note: 'Most reliable when the ratio is between 0.1 and 10 (pH within ±1 of pKa).',
  }),

  // ---------- Thermo and kinetics ----------
  solver({
    id: 'gibbs-free-energy', name: 'Gibbs free energy calculator', group: 'Chemical thermodynamics',
    desc: 'ΔG = ΔH − TΔS: solve for ΔG, ΔH, ΔS or temperature, with spontaneity and equilibrium constant.',
    keywords: ['gibbs free energy', 'delta g', 'enthalpy', 'entropy', 'spontaneous', 'equilibrium constant', 'thermodynamics'],
    vars: [num('dg', 'ΔG', 'kJ/mol', -32.96), num('dh', 'ΔH', 'kJ/mol', -92.2), pos('t', 'Temperature', 'K', 298.15), num('ds', 'ΔS', 'J/(mol·K)', -198.7)],
    solve: {
      dg: (x) => x.dh - (x.t * x.ds) / 1000,
      dh: (x) => x.dg + (x.t * x.ds) / 1000,
      ds: (x) => ((x.dh - x.dg) * 1000) / x.t,
      t: (x) => ((x.dh - x.dg) * 1000) / x.ds,
    },
    extra: (x) => {
      const lnK = (-x.dg * 1000) / (R * x.t);
      return [
        { label: 'Spontaneous?', value: x.dg < 0 ? 'Yes (ΔG < 0)' : x.dg > 0 ? 'No (ΔG > 0)' : 'At equilibrium (ΔG = 0)' },
        { label: 'Equilibrium constant K', value: Math.abs(lnK) < 700 ? Math.exp(lnK) : `e^${+lnK.toPrecision(5)}`, fmt: 'sci' },
        x.ds && x.dh * x.ds > 0 ? { label: 'Crossover temperature ΔH/ΔS', value: (x.dh * 1000) / x.ds, unit: 'K' } : null,
      ];
    },
    formula: 'ΔG = ΔH − T·ΔS,  K = e^(−ΔG / RT)',
    note: 'Default: Haber process N₂ + 3H₂ → 2NH₃ at 298 K. Assumes ΔH and ΔS do not vary with temperature.',
  }),
  {
    id: 'rate-law', name: 'Rate law calculator', type: 'calc', group: 'Chemical kinetics',
    desc: 'Reaction rate from rate = k[A]^m[B]^n, with overall order and the units of k.',
    keywords: ['rate law', 'rate equation', 'reaction order', 'rate constant', 'kinetics', 'abhikriya dar'],
    inputs: [
      pos('k', 'Rate constant k', '', 0.05),
      num('a', 'Concentration [A]', 'mol/L', 0.2, { min: 0 }),
      num('m', 'Order in A (m)', '', 1, { min: 0, max: 10 }),
      num('b', 'Concentration [B]', 'mol/L', 0.1, { min: 0 }),
      num('n', 'Order in B (n)', '', 2, { min: 0, max: 10 }),
    ],
    compute({ k, a, m, b, n }) {
      const order = m + n;
      const unitsK = order === 1 ? 's⁻¹' : order === 0 ? 'mol L⁻¹ s⁻¹' : `L^${+(order - 1).toFixed(3)} mol^−${+(order - 1).toFixed(3)} s⁻¹`;
      return [
        { label: 'Rate', value: k * a ** m * b ** n, unit: 'mol L⁻¹ s⁻¹' },
        { label: 'Overall order', value: order },
        { label: 'Units of k', value: unitsK },
        { label: 'Effect of doubling [A]', value: 2 ** m, unit: '× rate' },
        { label: 'Effect of doubling [B]', value: 2 ** n, unit: '× rate' },
      ];
    },
    formula: 'rate = k·[A]^m·[B]^n,  overall order = m + n',
    note: 'Orders are found by experiment, not from the balanced equation (unless it is an elementary step).',
  },
  {
    id: 'reaction-half-life', name: 'Reaction half-life calculator (order 0, 1, 2)', type: 'calc', group: 'Chemical kinetics',
    desc: 'Half-life and remaining concentration for zero-, first- and second-order reactions.',
    keywords: ['half life', 'first order', 'second order', 'zero order', 'integrated rate law', 'kinetics', 't1/2'],
    inputs: [
      { id: 'order', label: 'Reaction order', type: 'select', value: '1', options: [['0', 'Zero order'], ['1', 'First order'], ['2', 'Second order']] },
      pos('k', 'Rate constant k', 'per time unit', 0.0231),
      pos('a0', 'Initial concentration [A]₀', 'mol/L', 1),
      num('t', 'Time elapsed', 'same time unit', 30, { min: 0 }),
    ],
    compute({ order, k, a0, t }) {
      const [half, a] = order === '0' ? [a0 / (2 * k), Math.max(0, a0 - k * t)] : order === '1' ? [Math.LN2 / k, a0 * Math.exp(-k * t)] : [1 / (k * a0), 1 / (1 / a0 + k * t)];
      return [
        { label: 'Half-life t½', value: half },
        { label: '[A] at time t', value: a, unit: 'mol/L' },
        { label: 'Fraction remaining', value: (a / a0) * 100, fmt: 'pct' },
        { label: 'Units of k', value: order === '0' ? 'mol L⁻¹ time⁻¹' : order === '1' ? 'time⁻¹' : 'L mol⁻¹ time⁻¹' },
      ];
    },
    formula: 'Zero: [A] = [A]₀ − kt,  t½ = [A]₀ / 2k\nFirst: [A] = [A]₀e^(−kt),  t½ = ln2 / k\nSecond: 1/[A] = 1/[A]₀ + kt,  t½ = 1 / (k[A]₀)',
  },
  solver({
    id: 'arrhenius-equation', name: 'Arrhenius equation calculator', group: 'Chemical kinetics',
    desc: 'Two-point Arrhenius equation: solve for a rate constant, temperature or activation energy.',
    keywords: ['arrhenius', 'activation energy', 'ea', 'rate constant temperature', 'kinetics', 'temperature dependence'],
    vars: [pos('k2', 'Rate constant k₂', '', 0.0526), pos('k1', 'Rate constant k₁', '', 0.0265), pos('t1', 'Temperature T₁', 'K', 298.15), pos('t2', 'Temperature T₂', 'K', 308.15), pos('ea', 'Activation energy Eₐ', 'kJ/mol', 52.3)],
    solve: {
      k2: (x) => x.k1 * Math.exp((-x.ea * 1000 / R) * (1 / x.t2 - 1 / x.t1)),
      k1: (x) => x.k2 / Math.exp((-x.ea * 1000 / R) * (1 / x.t2 - 1 / x.t1)),
      ea: (x) => (-R * Math.log(x.k2 / x.k1)) / (1 / x.t2 - 1 / x.t1) / 1000,
      t2: (x) => 1 / (1 / x.t1 - (R * Math.log(x.k2 / x.k1)) / (x.ea * 1000)),
      t1: (x) => 1 / (1 / x.t2 + (R * Math.log(x.k2 / x.k1)) / (x.ea * 1000)),
    },
    extra: (x) => [{ label: 'Rate ratio k₂/k₁', value: x.k2 / x.k1 }],
    formula: 'ln(k₂/k₁) = −(Eₐ/R)·(1/T₂ − 1/T₁),  k = A·e^(−Eₐ/RT)',
    note: 'Default shows the rule of thumb: a 10 K rise roughly doubles the rate for Eₐ ≈ 52 kJ/mol.',
  }),
  {
    id: 'nernst-equation', name: 'Nernst equation calculator', type: 'calc', group: 'Redox and electrochemistry',
    desc: 'Cell or electrode potential at non-standard conditions from E°, electrons transferred, temperature and Q.',
    keywords: ['nernst', 'electrode potential', 'cell potential', 'electrochemistry', 'emf', 'reaction quotient'],
    inputs: [
      num('e0', 'Standard potential E°', 'V', 1.10),
      { id: 'n', label: 'Electrons transferred n', type: 'int', value: 2, min: 1, max: 100 },
      pos('t', 'Temperature', 'K', 298.15),
      pos('q', 'Reaction quotient Q', '', 0.01),
    ],
    compute({ e0, n, t, q }) {
      const e = e0 - ((R * t) / (n * FARADAY)) * Math.log(q);
      return [
        { label: 'Cell potential E', value: e, unit: 'V', fmt: 4 },
        { label: 'Correction term', value: e - e0, unit: 'V', fmt: 4 },
        { label: 'ΔG', value: (-n * FARADAY * e) / 1000, unit: 'kJ/mol' },
        { label: 'Spontaneous?', value: e > 0 ? 'Yes (E > 0)' : e < 0 ? 'No (E < 0)' : 'At equilibrium' },
      ];
    },
    formula: 'E = E° − (RT / nF)·ln Q   (at 25 °C: E = E° − (0.05916 / n)·log₁₀ Q)\nF = 96 485.33 C/mol',
    note: 'Default: Daniell cell (Zn/Cu) with [Zn²⁺]/[Cu²⁺] = 0.01.',
  },

  // ---------- Gases and structure ----------
  {
    id: 'gas-density', name: 'Gas density calculator', type: 'calc', group: 'States of matter',
    desc: 'Density of an ideal gas from its formula, pressure and temperature (ρ = PM/RT).',
    keywords: ['gas density', 'density of gas', 'pm=drt', 'ideal gas density', 'vapour density', 'air density'],
    inputs: [formulaIn('CO2', 'Gas formula'), pos('p', 'Pressure', 'kPa', 101.325), num('t', 'Temperature', '°C', 25, { gt: -273.15 })],
    compute({ formula, p, t }) {
      const { mm } = formulaMass(formula);
      const rho = (p * mm) / (R * (t + 273.15));
      return [
        { label: 'Density', value: rho, unit: 'g/L (= kg/m³)' },
        { label: 'Molar mass', value: mm, unit: 'g/mol', fmt: 3 },
        { label: 'Relative to dry air (28.96 g/mol)', value: mm / 28.96, unit: '×' },
        { label: 'Vapour density (vs H₂)', value: mm / 2.016 },
        { label: 'Molar volume', value: (R * (t + 273.15)) / p, unit: 'L/mol' },
      ];
    },
    formula: 'ρ = P·M / (R·T),  R = 8.314462618 J/(mol·K)',
  },
  {
    id: 'partial-pressure', name: 'Partial pressure calculator (Dalton’s law)', type: 'calc', group: 'States of matter',
    desc: 'Partial pressure and mole fraction of each gas in a mixture from moles or percentages and the total pressure.',
    keywords: ['partial pressure', 'dalton law', 'mole fraction', 'gas mixture', 'scuba', 'oxygen partial pressure'],
    inputs: [
      pos('p', 'Total pressure', 'kPa', 101.325),
      { id: 'gases', label: 'Gases (name and moles or %)', type: 'textarea', value: 'N2 78.08\nO2 20.95\nAr 0.93\nCO2 0.04', required: true, maxLength: 2000, placeholder: 'N2 78\nO2 21' },
    ],
    compute({ p, gases }) {
      const list = parsePairs(gases, 'O2 21');
      if (list.length > 50) fail('Enter at most 50 gases');
      if (list.some((g) => g.value < 0)) fail('Amounts cannot be negative');
      const total = list.reduce((a, g) => a + g.value, 0);
      if (!(total > 0)) fail('Total amount must be greater than 0');
      return {
        rows: list.map((g) => ({ label: `Partial pressure of ${g.name}`, value: (p * g.value) / total, unit: 'kPa' })),
        table: { head: ['Gas', 'Mole fraction', 'Partial pressure (kPa)', 'Partial pressure (atm)'], rows: list.map((g) => [g.name, r4(g.value / total), r4((p * g.value) / total), r4((p * g.value) / total / 101.325)]) },
      };
    },
    formula: 'pᵢ = xᵢ·P_total,  xᵢ = nᵢ / Σn',
  },
  {
    id: 'electron-configuration', name: 'Electron configuration calculator', type: 'calc', group: 'Atomic structure',
    desc: 'Full and noble-gas electron configuration of any element, with shell totals, valence and unpaired electrons.',
    keywords: ['electron configuration', 'electronic configuration', 'aufbau', 'orbital', 'spdf', 'noble gas notation', 'valence electrons', 'electron vinyas'],
    inputs: [{ id: 'el', label: 'Element (symbol, name or atomic number)', type: 'text', value: 'Fe', required: true, maxLength: 30 }],
    compute({ el }) {
      const e = findElement(el);
      if (!e) fail('Unknown element — enter a symbol (Fe), name (iron) or atomic number (26)');
      const { subs, full, short } = configStrings(e.z);
      const maxN = Math.max(...subs.map((s) => s.n));
      const shells = [];
      for (let n = 1; n <= maxN; n++) shells.push(subs.filter((s) => s.n === n).reduce((a, s) => a + s.e, 0));
      const unpaired = subs.reduce((a, s) => a + (s.e <= s.cap / 2 ? s.e : s.cap - s.e), 0);
      return {
        rows: [
          { label: `${e.name} (Z = ${e.z})`, value: short },
          { label: 'Full configuration', value: full },
          { label: 'Electrons per shell', value: shells.join(', ') },
          { label: 'Outer-shell electrons', value: shells[maxN - 1], fmt: 'int' },
          { label: 'Unpaired electrons (ground state)', value: unpaired, fmt: 'int' },
          { label: 'Block / period / group', value: `${e.block}-block, period ${e.period}, ${e.group ? `group ${e.group}` : 'f-block series'}` },
        ],
        table: { head: ['Subshell', 'Electrons', 'Capacity'], rows: subs.map((s) => [s.name, s.e, s.cap]) },
        note: e.z > 103 ? 'Configurations beyond Z = 103 are theoretical predictions.' : undefined,
      };
    },
    formula: 'Aufbau (Madelung n + l) filling order: 1s 2s 2p 3s 3p 4s 3d 4p 5s 4d 5p 6s 4f 5d 6p 7s 5f 6d 7p\nKnown exceptions (Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au, Ac, Th, Pa, U, Np, Cm, Lr) use measured ground states.',
  },
  {
    id: 'oxidation-number', name: 'Oxidation number calculator', type: 'calc', group: 'Redox and electrochemistry',
    desc: 'Oxidation state of each element in a compound or ion, e.g. KMnO4, Cr2O7^2-, NH4+, H2O2.',
    keywords: ['oxidation number', 'oxidation state', 'valency', 'redox', 'oxidation sankhya', 'charge'],
    inputs: [formulaIn('Cr2O7^2-', 'Formula (with charge for ions)')],
    compute({ formula }) {
      const list = oxidationStates(formula);
      return {
        rows: list.map((x) => ({ label: `${elementBySymbol(x.symbol).name} (${x.symbol})`, value: formatOx(x.ox) })),
        table: { head: ['Element', 'Atoms', 'Oxidation number', 'Rule used'], rows: list.map((x) => [x.symbol, x.count, formatOx(x.ox), x.rule]) },
        note: list.some((x) => !Number.isInteger(x.ox)) ? 'A fractional value is the average over atoms in different states (e.g. Fe₃O₄).' : undefined,
      };
    },
    formula: 'Rules in priority order: free element 0; F −1; group 1 +1; group 2 +2; H +1 (−1 in metal hydrides); then the most electronegative element takes its usual negative state (O −2, N −3, Cl −1…); the last element balances the total charge.',
    note: 'Rule-based: peroxides and ions with a single unknown work; complex ions with several unknowns (e.g. cyanides) may need manual treatment.',
  },
  {
    id: 'bond-polarity', name: 'Bond polarity calculator', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'Electronegativity difference between two elements and whether their bond is non-polar, polar covalent or ionic.',
    keywords: ['bond polarity', 'electronegativity difference', 'ionic or covalent', 'polar bond', 'pauling', 'dipole'],
    inputs: [
      { id: 'a', label: 'Element A', type: 'text', value: 'H', required: true, maxLength: 30 },
      { id: 'b', label: 'Element B', type: 'text', value: 'Cl', required: true, maxLength: 30 },
    ],
    compute({ a, b }) {
      const [x, y] = [a, b].map((s) => {
        const e = findElement(s);
        if (!e) fail(`Unknown element "${s.slice(0, 20)}"`);
        if (e.en == null) fail(`${e.name} has no Pauling electronegativity value`);
        return e;
      });
      const d = Math.abs(x.en - y.en);
      const type = d < 0.4 ? 'Non-polar covalent' : d <= 1.7 ? 'Polar covalent' : 'Ionic';
      return [
        { label: 'Bond type', value: type },
        { label: 'Electronegativity difference ΔEN', value: d, fmt: 2 },
        { label: `${x.symbol} electronegativity`, value: x.en },
        { label: `${y.symbol} electronegativity`, value: y.en },
        { label: 'Ionic character (Pauling)', value: (1 - Math.exp(-(d * d) / 4)) * 100, fmt: 'pct' },
        d >= 0.4 ? { label: 'Partial negative end (δ−)', value: x.en > y.en ? x.name : y.name } : null,
      ];
    },
    formula: 'ΔEN = |χA − χB|: < 0.4 non-polar, 0.4–1.7 polar covalent, > 1.7 ionic\n% ionic character = (1 − e^(−ΔEN²/4)) × 100',
    note: 'Cut-offs are conventional guides, not sharp boundaries.',
  },

  // ---------- Concentration terms ----------
  solver({
    id: 'mass-percent-concentration', name: 'Mass percent, w/v and v/v concentration calculator', group: 'Concentration and dilution',
    desc: 'Percentage concentration by mass (w/w), mass by volume (w/v) or volume (v/v); solve for the percent, solute or solution amount.',
    keywords: ['mass percent', 'mass percentage', 'w/w', 'w/v', 'v/v', 'percent by mass', 'percent by volume', 'percentage concentration', 'class 12 solutions', 'class 11 some basic concepts', 'ncert', 'cbse'],
    vars: [{ ...pos('pct', 'Concentration', '%', 10), fmt: 'pct' }, pos('solute', 'Solute amount', 'g or mL', 2), pos('solution', 'Solution amount (solute + solvent)', 'g or mL', 20)],
    params: [sel('kind', 'Type', [['ww', 'w/w — g solute per 100 g solution'], ['wv', 'w/v — g solute per 100 mL solution'], ['vv', 'v/v — mL solute per 100 mL solution']])],
    solve: { pct: (x) => (x.solute / x.solution) * 100, solute: (x) => (x.pct * x.solution) / 100, solution: (x) => (x.solute * 100) / x.pct },
    extra: (x) => {
      if (x.kind !== 'wv' && x.solute > x.solution) fail('Solute cannot exceed the total solution amount for w/w or v/v');
      return [
        x.kind === 'wv' ? { label: 'Mass concentration', value: (x.solute / x.solution) * 1000, unit: 'g/L' } : { label: 'Solvent amount', value: x.solution - x.solute, unit: x.kind === 'ww' ? 'g' : 'mL' },
        { label: 'Parts per million', value: x.pct * 1e4, unit: 'ppm' },
      ];
    },
    formula: 'w/w % = mass of solute / mass of solution × 100\nw/v % = mass of solute (g) / volume of solution (mL) × 100\nv/v % = volume of solute / volume of solution × 100',
    note: 'Default: NCERT example — 2 g of solute in 18 g of water gives 10% w/w. For v/v, volumes are assumed additive.',
  }),
  {
    id: 'mole-fraction-calculator', name: 'Mole fraction calculator', type: 'calc', group: 'Concentration and dilution',
    desc: 'Mole fraction and mole percent of each component in a mixture from masses (with formulas) or moles.',
    keywords: ['mole fraction', 'mol fraction', 'x', 'mole percent', 'mixture composition', 'class 12 solutions', 'ncert', 'jee', 'neet', 'mol bhinn'],
    inputs: [
      sel('unit', 'Amounts are in', [['g', 'grams (name each component by formula)'], ['mol', 'moles (any names)']]),
      area('data', 'Components, one per line', 'C2H5OH 46\nH2O 36', { placeholder: 'C2H5OH 46\nH2O 36' }),
    ],
    compute({ unit, data }) {
      const pairs = parsePairs(data, 'H2O 36');
      if (pairs.length > 20) fail('Enter at most 20 components');
      const comps = pairs.map(({ name, value }) => {
        if (!(value > 0)) fail(`Amount of ${name.slice(0, 20)} must be greater than 0`);
        const mm = unit === 'g' ? formulaMass(name).mm : null;
        return { name, value, mm, mol: mm ? value / mm : value };
      });
      const total = comps.reduce((a, c) => a + c.mol, 0);
      return {
        rows: [...comps.map((c) => ({ label: `x(${c.name})`, value: c.mol / total, fmt: 4 })), { label: 'Total moles', value: total, unit: 'mol' }],
        table: { head: ['Component', unit === 'g' ? 'Mass (g)' : 'Moles', 'Molar mass (g/mol)', 'Moles', 'Mole fraction', 'Mole %'], rows: comps.map((c) => [c.name, c.value, c.mm ? r4(c.mm) : '—', r4(c.mol), r4(c.mol / total), r4((c.mol * 100) / total)]) },
      };
    },
    formula: 'xᵢ = nᵢ / Σn,  nᵢ = mass / molar mass;  Σxᵢ = 1',
  },
  {
    id: 'concentration-interconversion', name: 'Molarity ↔ molality ↔ mole fraction converter', type: 'calc', group: 'Concentration and dilution',
    desc: 'Convert between molarity, molality, mole fraction and mass percent of a solution using its density.',
    keywords: ['molarity to molality', 'molality to molarity', 'mole fraction to molality', 'mass percent to molarity', 'density', 'concentration conversion', 'class 12 solutions', 'jee', 'neet', 'ncert'],
    inputs: [
      sel('given', 'I know the', [['w', 'Mass percent (w/w)'], ['M', 'Molarity (mol/L)'], ['m', 'Molality (mol/kg)'], ['x', 'Mole fraction of solute']]),
      pos('value', 'Value', '', 98),
      pos('m2', 'Solute molar mass', 'g/mol', 98.079),
      pos('m1', 'Solvent molar mass', 'g/mol', 18.015, { help: 'Water 18.015' }),
      pos('d', 'Solution density', 'g/mL', 1.84, { max: 25 }),
    ],
    compute({ given, value, m2, m1, d }) {
      let n2, g2, g1;
      if (given === 'M') {
        [n2, g2] = [value, value * m2];
        g1 = 1000 * d - g2;
        if (g1 <= 0) fail('This molarity is impossible at this density (solute mass exceeds the solution mass)');
      } else if (given === 'm') {
        [n2, g2, g1] = [value, value * m2, 1000];
      } else if (given === 'x') {
        if (value >= 1) fail('Mole fraction must be less than 1');
        [n2, g2, g1] = [value, value * m2, (1 - value) * m1];
      } else {
        if (value >= 100) fail('Mass percent must be less than 100');
        [n2, g2, g1] = [value / m2, value, 100 - value];
      }
      const n1 = g1 / m1;
      const vol = (g1 + g2) / d;
      return [
        { label: 'Molarity M', value: (n2 * 1000) / vol, unit: 'mol/L' },
        { label: 'Molality m', value: (n2 * 1000) / g1, unit: 'mol/kg' },
        { label: 'Mole fraction of solute', value: n2 / (n1 + n2), fmt: 5 },
        { label: 'Mole fraction of solvent', value: n1 / (n1 + n2), fmt: 5 },
        { label: 'Mass percent (w/w)', value: (g2 * 100) / (g1 + g2), fmt: 'pct' },
        { label: 'Mass concentration', value: (g2 * 1000) / vol, unit: 'g/L' },
      ];
    },
    formula: 'Basis: 1 L (molarity), 1 kg solvent (molality), 1 mol total (mole fraction) or 100 g (mass %).\nM = n₂ / V,  m = n₂ / kg solvent,  V = (mass of solute + solvent) / density',
    note: 'Default: 98% H₂SO₄ of density 1.84 g/mL ≈ 18.4 M. Molarity changes with temperature; molality and mole fraction do not.',
  },
  {
    id: 'equivalent-weight', name: 'Equivalent weight and n-factor calculator', type: 'calc', group: 'Concentration and dilution',
    desc: 'Equivalent weight = molar mass ÷ n-factor, plus gram equivalents and normality of a solution.',
    keywords: ['equivalent weight', 'equivalent mass', 'n factor', 'valency factor', 'gram equivalent', 'basicity', 'acidity', 'normality', 'tulyanki bhar', 'jee', 'neet', 'class 11'],
    inputs: [
      formulaIn('H2SO4'),
      pos('n', 'n-factor', '', 2, { max: 50, help: 'Acid: replaceable H⁺; base: OH⁻; salt: total cation charge; redox: electrons per formula unit' }),
      pos('mass', 'Mass taken', 'g', 4.9),
      num('v', 'Solution volume (optional)', 'L', 0.5, { optional: true, gt: 0 }),
    ],
    compute({ formula, n, mass, v }) {
      const { mm } = formulaMass(formula);
      const eq = mass / (mm / n);
      return [
        { label: 'Equivalent weight', value: mm / n, unit: 'g/eq', fmt: 3 },
        { label: 'Gram equivalents', value: eq, unit: 'eq' },
        { label: 'Moles', value: mass / mm, unit: 'mol' },
        { label: 'Molar mass', value: mm, unit: 'g/mol', fmt: 3 },
        v != null ? { label: 'Normality N', value: eq / v, unit: 'eq/L' } : null,
        v != null ? { label: 'Molarity M', value: mass / mm / v, unit: 'mol/L' } : null,
      ];
    },
    formula: 'E = M / n-factor,  gram equivalents = mass / E,  N = equivalents / V(L) = M × n-factor',
    note: 'n-factor examples: HCl 1, H₂SO₄ 2, H₃PO₄ 3, Ca(OH)₂ 2, Al₂(SO₄)₃ 6, KMnO₄ 5 (acidic) / 3 (neutral) / 1 (basic), K₂Cr₂O₇ 6.',
  },
  {
    id: 'titration-calculator', name: 'Titration calculator (unknown concentration)', type: 'calc', group: 'Analytical chemistry',
    desc: 'Unknown concentration from titration volumes using N₁V₁ = N₂V₂ or M₁V₁/n₁ = M₂V₂/n₂ with the balanced equation.',
    keywords: ['titration', 'n1v1 n2v2', 'm1v1 m2v2', 'acid base titration', 'volumetric analysis', 'burette', 'pipette', 'end point', 'unknown concentration', 'class 11 practical', 'class 12 practical', 'anumapan'],
    inputs: [
      sel('mode', 'Relation', [['M', 'Molarity with mole ratio (M₁V₁/n₁ = M₂V₂/n₂)'], ['N', 'Normality (N₁V₁ = N₂V₂)']]),
      pos('c1', 'Titrant concentration (M or N)', '', 0.1),
      pos('v1', 'Titrant volume used (burette)', 'mL', 25),
      pos('v2', 'Analyte volume (pipette)', 'mL', 20),
      int('n1', 'Titrant coefficient n₁ in balanced equation', 2, { min: 1, max: 20, help: 'H₂SO₄ + 2NaOH: NaOH = 2' }),
      int('n2', 'Analyte coefficient n₂ in balanced equation', 1, { min: 1, max: 20, help: 'H₂SO₄ + 2NaOH: H₂SO₄ = 1' }),
      num('mm', 'Analyte molar mass (optional, for g/L)', 'g/mol', 98.079, { optional: true, gt: 0 }),
    ],
    compute({ mode, c1, v1, v2, n1, n2, mm }) {
      const molar = mode === 'M';
      const c2 = molar ? (c1 * v1 * n2) / (n1 * v2) : (c1 * v1) / v2;
      return [
        { label: molar ? 'Analyte molarity M₂' : 'Analyte normality N₂', value: c2, unit: molar ? 'mol/L' : 'eq/L' },
        { label: molar ? 'Moles of titrant' : 'Equivalents of titrant', value: (c1 * v1) / 1000, unit: molar ? 'mol' : 'eq' },
        molar ? { label: 'Moles of analyte', value: (c2 * v2) / 1000, unit: 'mol' } : null,
        molar && mm != null ? { label: 'Strength of analyte', value: c2 * mm, unit: 'g/L' } : null,
      ];
    },
    formula: 'Molarity: M₁V₁ / n₁ = M₂V₂ / n₂ (n = coefficients in the balanced equation)\nNormality: N₁V₁ = N₂V₂\nStrength (g/L) = molarity × molar mass',
    note: 'Default: 25 mL of 0.1 M NaOH neutralises 20 mL of H₂SO₄ → 0.0625 M. In normality mode n₁, n₂ and molar mass are ignored.',
  },
  {
    id: 'back-titration', name: 'Back titration calculator', type: 'calc', group: 'Analytical chemistry',
    desc: 'Amount and percent purity of a sample from a back titration: excess reagent added, then the leftover titrated.',
    keywords: ['back titration', 'indirect titration', 'excess reagent', 'percent purity', 'caco3 hcl naoh', 'volumetric analysis', 'class 11', 'jee'],
    inputs: [
      pos('ca', 'Excess reagent concentration', 'mol/L', 0.2),
      pos('va', 'Excess reagent volume added', 'mL', 50),
      pos('cb', 'Back-titrant concentration', 'mol/L', 0.1),
      pos('vb', 'Back-titrant volume used', 'mL', 30),
      pos('r1', 'Moles of reagent per mole of back-titrant', '', 1, { help: 'HCl + NaOH → 1' }),
      pos('r2', 'Moles of analyte per mole of reagent', '', 0.5, { help: 'CaCO₃ + 2HCl → 0.5' }),
      pos('mm', 'Analyte molar mass', 'g/mol', 100.09),
      num('sample', 'Sample mass (optional, for purity)', 'g', 0.5, { optional: true, gt: 0 }),
    ],
    compute({ ca, va, cb, vb, r1, r2, mm, sample }) {
      const total = (ca * va) / 1000;
      const excess = ((cb * vb) / 1000) * r1;
      if (excess > total) fail('The back-titration used more reagent than was added — check the values');
      const mol = (total - excess) * r2;
      const purity = sample != null ? (mol * mm * 100) / sample : null;
      if (purity != null && purity > 100.5) fail('Calculated analyte mass exceeds the sample mass — check the values');
      return [
        { label: 'Analyte mass', value: mol * mm, unit: 'g' },
        { label: 'Analyte moles', value: mol, unit: 'mol' },
        { label: 'Reagent added', value: total, unit: 'mol' },
        { label: 'Reagent left over (excess)', value: excess, unit: 'mol' },
        { label: 'Reagent that reacted with sample', value: total - excess, unit: 'mol' },
        purity != null ? { label: 'Percent purity', value: purity, fmt: 'pct' } : null,
      ];
    },
    formula: 'Reagent reacted = C₁V₁ − (C₂V₂ × r₁)\nAnalyte moles = reagent reacted × r₂,  purity = analyte mass / sample mass × 100',
    note: 'Default: 0.5 g limestone + 50 mL 0.2 M HCl; excess needs 30 mL 0.1 M NaOH → 70.06% CaCO₃.',
  },
  {
    id: 'h2o2-volume-strength', name: 'Volume strength of H₂O₂ calculator', type: 'calc', group: 'Concentration and dilution',
    desc: 'Convert volume strength of hydrogen peroxide (e.g. 10 V, 20 V) to molarity, normality and % w/v, and back.',
    keywords: ['volume strength', 'h2o2', 'hydrogen peroxide', '10 volume', '20 volume', 'molarity', 'normality', 'percent strength', 'class 11 hydrogen', 'jee', 'neet'],
    inputs: [
      sel('given', 'I know the', [['vol', 'Volume strength (V)'], ['M', 'Molarity'], ['N', 'Normality'], ['pct', 'Strength % w/v']]),
      pos('x', 'Value', '', 10),
    ],
    compute({ given, x }) {
      const M = given === 'vol' ? x / 11.2 : given === 'M' ? x : given === 'N' ? x / 2 : (x * 10) / 34.0147;
      return [
        { label: 'Volume strength', value: M * 11.2, unit: 'V' },
        { label: 'Molarity', value: M, unit: 'mol/L' },
        { label: 'Normality', value: M * 2, unit: 'eq/L' },
        { label: 'Strength (w/v)', value: (M * 34.0147) / 10, fmt: 'pct' },
        { label: 'Strength', value: M * 34.0147, unit: 'g/L' },
      ];
    },
    formula: '2H₂O₂ → 2H₂O + O₂.  x V means 1 L of solution gives x L of O₂ at STP (22.4 L/mol).\nVolume strength = 11.2 × M = 5.6 × N,  % w/v = M × 34.01 / 10',
    note: 'Uses the textbook STP molar volume of 22.4 L (0 °C, 1 atm).',
  },
  {
    id: 'average-atomic-mass', name: 'Average atomic mass from isotopes', type: 'calc', group: 'Atomic structure',
    desc: 'Average atomic mass from isotope masses and abundances, or the abundances of two isotopes from the average.',
    keywords: ['average atomic mass', 'relative atomic mass', 'isotopes', 'isotopic abundance', 'weighted average', 'chlorine 35.5', 'class 9', 'class 11', 'ncert', 'samasthanik'],
    inputs: [
      sel('mode', 'Find', [['avg', 'Average atomic mass'], ['abund', 'Abundances of two isotopes from the average']]),
      area('data', 'Isotopes: mass (u) and abundance (%) per line', '34.969 75.78\n36.966 24.22', { placeholder: '34.969 75.78\n36.966 24.22' }),
      pos('avg', 'Known average atomic mass (abundance mode)', 'u', 35.45),
    ],
    compute({ mode, data, avg }) {
      const iso = String(data).split(/\n+/).map((s) => s.trim()).filter(Boolean).map((line) => parseList(line, { label: 'Isotope line' }));
      if (iso.length > 20) fail('Enter at most 20 isotopes');
      if (iso.some((v) => !(v[0] > 0))) fail('Isotope masses must be greater than 0');
      if (mode === 'abund') {
        if (iso.length !== 2) fail('Enter exactly two isotope masses (one per line)');
        const [a, b] = [iso[0][0], iso[1][0]];
        if (a === b) fail('The two isotope masses must differ');
        const f = (avg - b) / (a - b);
        if (f < 0 || f > 1) fail('The average must lie between the two isotope masses');
        return [{ label: `Abundance of ${a} u`, value: f * 100, fmt: 'pct' }, { label: `Abundance of ${b} u`, value: (1 - f) * 100, fmt: 'pct' }];
      }
      if (iso.some((v) => v.length < 2 || v[1] < 0)) fail('Each line needs a mass and a non-negative abundance');
      const tot = iso.reduce((s, v) => s + v[1], 0);
      if (!(tot > 0)) fail('Abundances must add up to more than 0');
      const mean = iso.reduce((s, v) => s + v[0] * v[1], 0) / tot;
      return {
        rows: [{ label: 'Average atomic mass', value: mean, unit: 'u', fmt: 4 }, { label: 'Total abundance entered', value: tot, fmt: 'pct' }],
        table: { head: ['Mass (u)', 'Abundance %', 'Contribution (u)'], rows: iso.map((v) => [v[0], v[1], r4((v[0] * v[1]) / tot)]) },
        note: Math.abs(tot - 100) > 0.01 ? 'Abundances did not add up to 100% — they were normalised.' : undefined,
      };
    },
    formula: 'Average = Σ(mass × abundance) / Σ abundance\nTwo isotopes: fraction of isotope 1 = (average − m₂) / (m₁ − m₂)',
  },

  // ---------- Atomic structure ----------
  {
    id: 'quantum-numbers', name: 'Quantum numbers checker and orbital name', type: 'calc', group: 'Atomic structure',
    desc: 'Check whether a set of quantum numbers (n, l, mₗ, mₛ) is allowed and get the orbital name, nodes and electron capacity.',
    keywords: ['quantum numbers', 'principal quantum number', 'azimuthal', 'magnetic quantum number', 'spin', 'orbital name', 'nodes', 'class 11 structure of atom', 'ncert', 'jee', 'neet', 'kwantum sankhya'],
    inputs: [
      int('n', 'Principal n', 3, { min: 1, max: 7 }),
      int('l', 'Azimuthal l', 2, { min: 0, max: 6 }),
      int('ml', 'Magnetic mₗ', 1, { min: -6, max: 6 }),
      sel('ms', 'Spin mₛ', [['+1/2', '+½'], ['-1/2', '−½']]),
    ],
    compute({ n, l, ml, ms }) {
      const q = checkQuantum(n, l, ml);
      const shapes = ['Spherical', 'Dumb-bell', 'Double dumb-bell (cloverleaf)', 'Complex (f)'];
      const sub = l <= n - 1;
      return {
        rows: [
          { label: 'Allowed set?', value: q.valid ? `Yes — ${q.name} orbital, spin ${ms === '+1/2' ? '+½' : '−½'}` : `No — ${q.reason}` },
          sub ? { label: 'Subshell', value: q.name } : null,
          sub ? { label: 'Orbital shape', value: shapes[l] || 'Complex' } : null,
          sub ? { label: 'Orbitals in subshell (2l + 1)', value: 2 * l + 1, fmt: 'int' } : null,
          sub ? { label: 'Max electrons in subshell', value: 2 * (2 * l + 1), fmt: 'int' } : null,
          { label: 'Orbitals in shell (n²)', value: n * n, fmt: 'int' },
          { label: 'Max electrons in shell (2n²)', value: 2 * n * n, fmt: 'int' },
          sub ? { label: 'Radial nodes (n − l − 1)', value: n - l - 1, fmt: 'int' } : null,
          sub ? { label: 'Angular nodes (l)', value: l, fmt: 'int' } : null,
        ],
        table: { head: ['l', 'Subshell', 'Allowed mₗ', 'Orbitals'], rows: [...Array(n).keys()].map((k) => [k, `${n}${SUBSHELL_LETTERS[k]}`, k ? `−${k} … +${k}` : '0', 2 * k + 1]) },
      };
    },
    formula: 'n = 1, 2, 3…;  l = 0 … n − 1 (s, p, d, f);  mₗ = −l … +l;  mₛ = ±½\nRadial nodes = n − l − 1, angular nodes = l, total nodes = n − 1',
  },
  {
    id: 'degree-of-unsaturation', name: 'Degree of unsaturation (DBE) calculator', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'Double bond equivalents (rings + π bonds) from a molecular formula such as C6H6 or C8H10N4O2.',
    keywords: ['degree of unsaturation', 'dbe', 'double bond equivalent', 'index of hydrogen deficiency', 'ihd', 'rings plus pi bonds', 'organic chemistry', 'class 11', 'jee', 'neet'],
    inputs: [formulaIn('C6H6', 'Molecular formula')],
    compute({ formula }) {
      const { counts, charge } = parseFormula(formula);
      if (charge) fail('Enter a neutral molecular formula');
      const { dbe, c, n, h } = unsaturation(counts);
      if (dbe < 0) fail('Negative DBE — the formula has too many hydrogens/halogens to be a real molecule');
      const whole = Number.isInteger(dbe);
      return {
        rows: [
          { label: 'Degree of unsaturation', value: dbe },
          { label: 'Meaning', value: !whole ? 'Fractional — odd electron count; check the formula (radical?)' : dbe === 0 ? 'Saturated, open chain' : dbe >= 4 ? 'Could contain a benzene ring (4 DBE)' : `${dbe} ring(s) and/or π bond(s)` },
          { label: 'C + Si atoms', value: c, fmt: 'int' },
          { label: 'N + P atoms', value: n, fmt: 'int' },
          { label: 'H + halogen atoms', value: h, fmt: 'int' },
        ],
      };
    },
    formula: 'DBE = C + 1 + N/2 − (H + X)/2  (O and S do not count)\nEach ring or double bond = 1, triple bond = 2, benzene ring = 4',
  },
  {
    id: 'formal-charge', name: 'Formal charge calculator', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'Formal charge on an atom in a Lewis structure from its valence electrons, bonds and lone pairs.',
    keywords: ['formal charge', 'lewis structure', 'lone pairs', 'bonding electrons', 'ozone formal charge', 'class 11 chemical bonding', 'ncert', 'jee'],
    inputs: [
      { id: 'atom', label: 'Atom', type: 'text', value: 'O', required: true, maxLength: 30 },
      int('bonds', 'Bonds to this atom (double = 2, triple = 3)', 3, { min: 0, max: 8 }),
      int('lp', 'Lone pairs on this atom', 1, { min: 0, max: 4 }),
      num('v', 'Valence electrons (optional override)', '', null, { optional: true, min: 1, max: 8 }),
    ],
    compute({ atom, bonds, lp, v }) {
      const e = findElement(atom);
      if (!e) fail(`Unknown element "${atom.slice(0, 20)}"`);
      const val = v ?? valenceElectrons(e);
      if (val == null) fail(`${e.name} is a transition metal — enter its valence electrons manually`);
      const fc = val - 2 * lp - bonds;
      const around = 2 * (bonds + lp);
      return [
        { label: 'Formal charge', value: signed(fc) },
        { label: 'Valence electrons', value: val, fmt: 'int' },
        { label: 'Non-bonding electrons', value: 2 * lp, fmt: 'int' },
        { label: 'Bonding electrons (shared)', value: 2 * bonds, fmt: 'int' },
        { label: 'Electrons around the atom', value: `${around}${around === 8 ? ' (octet)' : around < 8 ? ' (incomplete octet)' : ' (expanded octet)'}` },
      ];
    },
    formula: 'Formal charge = V − L − B/2  (V valence e⁻, L non-bonding e⁻, B bonding e⁻)',
    note: 'Default: the central O of ozone (one double + one single bond, one lone pair) → +1.',
  },
  {
    id: 'vsepr-shape', name: 'VSEPR shape and hybridisation finder', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'Molecular shape, electron geometry, hybridisation and bond angle from bond pairs and lone pairs (or from the formula count).',
    keywords: ['vsepr', 'shape of molecule', 'geometry', 'hybridisation', 'hybridization', 'sp3', 'sp3d', 'sp3d2', 'lone pairs', 'bond angle', 'see-saw', 'square planar', 'class 11 chemical bonding', 'jee', 'neet', 'sankaran'],
    inputs: [
      sel('mode', 'Input', [['pairs', 'Bonded atoms and lone pairs'], ['count', 'Count from formula ½(V + M − C + A)']]),
      int('bp', 'Atoms bonded to the central atom', 4, { min: 1, max: 7 }),
      int('lp', 'Lone pairs on the central atom (pairs mode)', 1, { min: 0, max: 4 }),
      int('v', 'Valence electrons of central atom (count mode)', 6, { min: 1, max: 8 }),
      int('mono', 'Monovalent atoms attached (H, F, Cl…) (count mode)', 4, { min: 0, max: 8 }),
      int('charge', 'Ionic charge (count mode, e.g. −1 for anions)', 0, { min: -4, max: 4 }),
    ],
    compute({ mode, bp, lp, v, mono, charge }) {
      let lone = lp;
      if (mode === 'count') {
        const H = (v + mono - charge) / 2;
        if (!Number.isInteger(H)) fail('½(V + M − C + A) is not a whole number — check the counts (odd-electron species)');
        lone = H - bp;
        if (lone < 0) fail('Fewer electron pairs than bonded atoms — check the counts');
      }
      const s = vsepr(bp, lone);
      const symmetric = lone === 0 || (s.sn === 5 && lone === 3) || (s.sn === 6 && (lone === 2 || lone === 4)) || (s.sn === 7 && lone === 2);
      const ex = { '2,0': 'CO₂, BeCl₂', '3,0': 'BF₃, SO₃', '3,1': 'SO₂, O₃', '4,0': 'CH₄, NH₄⁺', '4,1': 'NH₃, PCl₃', '4,2': 'H₂O, OF₂', '5,0': 'PCl₅', '5,1': 'SF₄', '5,2': 'ClF₃', '5,3': 'XeF₂, I₃⁻', '6,0': 'SF₆', '6,1': 'BrF₅, IF₅', '6,2': 'XeF₄, ICl₄⁻', '7,0': 'IF₇', '7,1': 'XeF₆ (distorted)' }[`${s.sn},${lone}`];
      return [
        { label: 'Molecular shape', value: s.shape },
        { label: 'Electron geometry', value: s.geometry },
        { label: 'Hybridisation', value: s.hybrid },
        { label: 'Ideal bond angle', value: lone ? `${s.angle} (reduced by lone pairs)` : s.angle },
        { label: 'Steric number', value: s.sn, fmt: 'int' },
        { label: 'Lone pairs', value: lone, fmt: 'int' },
        { label: 'Polarity (identical outer atoms)', value: symmetric ? 'Non-polar (dipoles cancel)' : 'Polar' },
        ex ? { label: 'Examples', value: ex } : null,
      ];
    },
    formula: 'Steric number = bonded atoms + lone pairs → sp (2), sp² (3), sp³ (4), sp³d (5), sp³d² (6), sp³d³ (7)\nCount mode: H = ½(V + M − C + A), lone pairs = H − bonded atoms',
    note: 'Count mode: V = valence electrons of the central atom, M = monovalent atoms, C/A = cation/anion charge (enter −1 for an anion).',
  },
  {
    id: 'mo-bond-order', name: 'Bond order and magnetism (MO theory)', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'Molecular orbital configuration, bond order and para/diamagnetism of diatomic species such as O₂, O₂⁻, N₂⁺, CO and NO.',
    keywords: ['bond order', 'molecular orbital theory', 'mot', 'paramagnetic', 'diamagnetic', 'o2 bond order', 'unpaired electrons', 'n2', 'class 11 chemical bonding', 'jee', 'neet'],
    inputs: [{ id: 'species', label: 'Diatomic species', type: 'text', value: 'O2', required: true, maxLength: 20, placeholder: 'O2, O2^2-, N2+, CO, NO, CN-' }],
    compute({ species }) {
      const { a, b, charge, electrons } = parseDiatomic(species);
      const mo = moConfig(electrons);
      return [
        { label: 'Bond order', value: mo.bondOrder },
        { label: 'Magnetic behaviour', value: mo.unpaired ? `Paramagnetic (${mo.unpaired} unpaired)` : 'Diamagnetic' },
        { label: 'Stability', value: mo.bondOrder > 0 ? 'Exists (bond order > 0)' : 'Does not exist (bond order 0)' },
        { label: 'Total electrons', value: electrons, fmt: 'int' },
        { label: 'Bonding electrons Nb', value: mo.nb, fmt: 'int' },
        { label: 'Antibonding electrons Na', value: mo.na, fmt: 'int' },
        { label: 'MO configuration', value: mo.config },
        { label: 'Species', value: `${a.symbol}${b === a ? '₂' : b.symbol}${charge ? ` (charge ${signed(charge)})` : ''}` },
      ];
    },
    formula: 'Bond order = (Nb − Na) / 2\n≤ 14 e⁻: σ1s σ*1s σ2s σ*2s π2p σ2p π*2p σ*2p;  > 14 e⁻: σ2p fills before π2p',
    note: 'Higher bond order → shorter, stronger bond. Covers H to Ne.',
  },
  {
    id: 'slater-effective-nuclear-charge', name: 'Effective nuclear charge (Slater’s rules)', type: 'calc', group: 'Atomic structure',
    desc: 'Shielding constant and effective nuclear charge Zeff for an electron in any element using Slater’s rules.',
    keywords: ['effective nuclear charge', 'zeff', 'slater rules', 'shielding constant', 'screening constant', 'class 11 periodic properties', 'jee'],
    inputs: [
      { id: 'el', label: 'Element (symbol, name or Z)', type: 'text', value: 'Zn', required: true, maxLength: 30 },
      { id: 'orb', label: 'Electron in subshell (optional)', type: 'text', value: '', maxLength: 6, placeholder: 'e.g. 3d (default: outermost)' },
    ],
    compute({ el, orb }) {
      const e = findElement(el);
      if (!e) fail(`Unknown element "${el.slice(0, 20)}"`);
      const s = slater(e.z, orb.trim() || null);
      const p = s.parts;
      const isDF = /[df]$/.test(s.subshell);
      return {
        rows: [
          { label: `Zeff for a ${s.subshell} electron`, value: s.zeff, fmt: 2 },
          { label: 'Shielding constant σ', value: s.shield, fmt: 2 },
          { label: 'Atomic number Z', value: e.z, fmt: 'int' },
        ],
        table: {
          head: ['Electrons', 'Count', 'Factor', 'Contribution'],
          rows: [
            ['Same group', p.same, s.sameF, r4(p.same * s.sameF)],
            ...(isDF ? [] : [['Shell n − 1', p.n1, 0.85, r4(p.n1 * 0.85)]]),
            [isDF ? 'All groups to the left' : 'Shells n − 2 and lower', p.inner, 1, p.inner],
          ],
        },
      };
    },
    formula: 'Zeff = Z − σ.  Groups: (1s)(2s,2p)(3s,3p)(3d)(4s,4p)(4d)(4f)(5s,5p)…\ns/p electron: same group 0.35 (1s: 0.30), n − 1 shell 0.85, lower shells 1.00\nd/f electron: same group 0.35, everything to the left 1.00',
  },

  // ---------- Gases ----------
  solver({
    id: 'grahams-law', name: 'Graham’s law of diffusion calculator', group: 'States of matter',
    desc: 'Rates of diffusion/effusion of two gases are inversely proportional to the square root of their molar masses.',
    keywords: ['graham law', 'grahams law', 'diffusion', 'effusion', 'rate of diffusion', 'molar mass', 'class 11 states of matter', 'jee', 'neet'],
    vars: [pos('ratio', 'Rate ratio r₁/r₂', '', 3.984), pos('m1', 'Molar mass of gas 1', 'g/mol', 2.016), pos('m2', 'Molar mass of gas 2', 'g/mol', 31.998)],
    solve: { ratio: (x) => Math.sqrt(x.m2 / x.m1), m1: (x) => x.m2 / x.ratio ** 2, m2: (x) => x.m1 * x.ratio ** 2 },
    extra: (x) => [
      { label: 'Time ratio t₁/t₂ (same volume)', value: 1 / x.ratio },
      { label: 'Faster gas', value: x.ratio > 1 ? 'Gas 1' : x.ratio < 1 ? 'Gas 2' : 'Equal rates' },
    ],
    formula: 'r₁ / r₂ = √(M₂ / M₁) = t₂ / t₁ (for equal volumes) = √(d₂ / d₁)',
    note: 'Default: H₂ vs O₂ — hydrogen diffuses about 4 times faster.',
  }),
  {
    id: 'van-der-waals-equation', name: 'Van der Waals equation calculator', type: 'calc', group: 'States of matter',
    desc: 'Real-gas pressure, volume or temperature from the van der Waals equation, with ideal-gas comparison and Z.',
    keywords: ['van der waals', 'real gas', 'vdw equation', 'a and b constants', 'non ideal gas', 'compressibility', 'class 11 states of matter', 'jee', 'gate'],
    inputs: [
      sel('find', 'Solve for', [['p', 'Pressure P'], ['v', 'Volume V'], ['t', 'Temperature T']]),
      num('p', 'Pressure P', 'bar', 22.4, { optional: true, gt: 0, help: 'Ignored when solving for this' }),
      num('v', 'Volume V', 'L', 1, { optional: true, gt: 0, help: 'Ignored when solving for this' }),
      num('t', 'Temperature T', 'K', 300, { optional: true, gt: 0, help: 'Ignored when solving for this' }),
      pos('n', 'Amount n', 'mol', 1),
      sel('gas', 'Gas', [...VDW_GASES.map((g) => [g[0], `${g[1]} (a = ${g[2]}, b = ${g[3]})`]), ['custom', 'Custom a, b']], 'CO2'),
      num('a', 'Custom a', 'L²·bar/mol²', 3.64, { min: 0 }),
      num('b', 'Custom b', 'L/mol', 0.04267, { min: 0 }),
    ],
    compute({ find, p, v, t, n, gas, a, b }) {
      const g = VDW_GASES.find((x) => x[0] === gas);
      const [A, B] = g ? [g[2], g[3]] : [a, b];
      for (const [k, val, lab] of [['p', p, 'pressure'], ['v', v, 'volume'], ['t', t, 'temperature']]) if (k !== find && val == null) fail(`Enter the ${lab}`);
      let P = p, V = v, T = t, note;
      if (find === 'p' || find === 't') {
        if (V <= n * B) fail('Volume must be larger than the excluded volume n·b');
        if (find === 'p') P = (n * R_LBAR * T) / (V - n * B) - (A * n * n) / (V * V);
        else T = ((P + (A * n * n) / (V * V)) * (V - n * B)) / (n * R_LBAR);
        if (!(P > 0)) fail('The van der Waals equation gives no positive pressure here (attraction term dominates)');
      } else {
        const roots = cubicRoots(P, -(P * n * B + n * R_LBAR * T), A * n * n, -A * B * n ** 3).filter((r) => r > n * B);
        if (!roots.length) fail('No physical volume solves the equation for these values');
        V = roots[roots.length - 1];
        if (roots.length > 1) note = `Below the critical point: a liquid-like root V = ${r4(roots[0])} L also satisfies the equation; the largest (gas) root is shown.`;
      }
      const res = { p: [P, 'bar'], v: [V, 'L'], t: [T, 'K'] }[find];
      const ideal = { p: (n * R_LBAR * T) / V, v: (n * R_LBAR * T) / P, t: (P * V) / (n * R_LBAR) }[find];
      return {
        rows: [
          { label: { p: 'Pressure P', v: 'Volume V', t: 'Temperature T' }[find], value: res[0], unit: res[1] },
          { label: 'Ideal-gas value', value: ideal, unit: res[1] },
          { label: 'Compressibility factor Z = PV/nRT', value: (P * V) / (n * R_LBAR * T), fmt: 4 },
          { label: 'Pressure correction an²/V²', value: (A * n * n) / (V * V), unit: 'bar' },
          { label: 'Excluded volume nb', value: n * B, unit: 'L' },
          find === 'p' ? { label: 'Pressure in atm', value: P / 1.01325, unit: 'atm' } : null,
        ],
        note,
      };
    },
    formula: '(P + a·n²/V²)(V − n·b) = n·R·T,  R = 0.083145 L·bar/(mol·K)\nV is the largest real root of P·V³ − (P·n·b + nRT)·V² + a·n²·V − a·b·n³ = 0',
    note: 'Constants a, b from the CRC Handbook (bar units). Multiply a in L²·atm/mol² by 1.01325 to get bar.',
  },
  {
    id: 'gas-volume-stp', name: 'Gas volume at STP / SATP calculator', type: 'calc', group: 'States of matter',
    desc: 'Convert moles, mass or volume of a gas at STP (22.4 L), IUPAC STP (22.7 L), SATP (24.8 L) or NTP.',
    keywords: ['stp', 'molar volume', '22.4 litre', '22.4 l', 'satp', 'ntp', 'volume of gas', 'moles to litres', 'class 11 mole concept', 'ncert', 'cbse', 'mole concept'],
    inputs: [
      sel('given', 'I know the', [['mol', 'Amount (mol)'], ['vol', 'Volume (L) at the chosen condition'], ['mass', 'Mass (g)']]),
      pos('x', 'Value', '', 2),
      formulaIn('CO2', 'Gas formula (for mass)'),
      sel('cond', 'Condition', [['stp', 'STP — 0 °C, 1 atm (22.414 L/mol)'], ['stp1', 'STP (IUPAC) — 0 °C, 1 bar (22.711 L/mol)'], ['satp', 'SATP — 25 °C, 1 bar (24.790 L/mol)'], ['ntp', 'NTP — 20 °C, 1 atm (24.055 L/mol)']]),
    ],
    compute({ given, x, formula, cond }) {
      const VM = { stp: (R * 273.15) / 101.325, stp1: (R * 273.15) / 100, satp: (R * 298.15) / 100, ntp: (R * 293.15) / 101.325 };
      const labels = { stp: 'STP 0 °C, 1 atm', stp1: 'IUPAC STP 0 °C, 1 bar', satp: 'SATP 25 °C, 1 bar', ntp: 'NTP 20 °C, 1 atm' };
      let mm = null;
      try { mm = formulaMass(formula).mm; } catch (e) { if (given === 'mass') throw e; }
      const mol = given === 'mol' ? x : given === 'vol' ? x / VM[cond] : x / mm;
      return {
        rows: [
          { label: `Volume at ${labels[cond]}`, value: mol * VM[cond], unit: 'L' },
          { label: 'Amount', value: mol, unit: 'mol' },
          mm ? { label: 'Mass', value: mol * mm, unit: 'g' } : null,
          { label: 'Molecules', value: mol * N_A, fmt: 'sci' },
        ],
        table: { head: ['Condition', 'Molar volume (L/mol)', 'Volume (L)'], rows: Object.keys(VM).map((k) => [labels[k], r4(VM[k]), r4(mol * VM[k])]) },
      };
    },
    formula: 'V = n × Vm,  Vm = RT / P;  n = mass / molar mass,  molecules = n × Nₐ',
    note: 'NCERT and most Indian exams use 22.4 L/mol (0 °C, 1 atm). IUPAC STP since 1982 is 1 bar → 22.7 L/mol.',
  },
  {
    id: 'compressibility-factor', name: 'Compressibility factor (Z) calculator', type: 'calc', group: 'States of matter',
    desc: 'Compressibility factor Z = PV/nRT of a real gas and whether attractive or repulsive forces dominate.',
    keywords: ['compressibility factor', 'z factor', 'real gas', 'deviation from ideal behaviour', 'pv nrt', 'class 11 states of matter', 'jee'],
    inputs: [pos('p', 'Pressure', 'atm', 1), pos('v', 'Measured volume', 'L', 22.26), pos('n', 'Amount', 'mol', 1), pos('t', 'Temperature', 'K', 273.15)],
    compute({ p, v, n, t }) {
      const z = (p * v) / (n * R_LATM * t);
      const ideal = (n * R_LATM * t) / p;
      return [
        { label: 'Compressibility factor Z', value: z, fmt: 4 },
        { label: 'Behaviour', value: Math.abs(z - 1) < 0.001 ? 'Ideal (Z ≈ 1)' : z < 1 ? 'Z < 1 — attractive forces dominate (more compressible)' : 'Z > 1 — repulsive forces dominate (less compressible)' },
        { label: 'Ideal-gas volume', value: ideal, unit: 'L' },
        { label: 'Deviation from ideal volume', value: ((v - ideal) / ideal) * 100, fmt: 'pct' },
        { label: 'Molar volume', value: v / n, unit: 'L/mol' },
      ];
    },
    formula: 'Z = PV / nRT = V_real / V_ideal,  R = 0.082057 L·atm/(mol·K)',
    note: 'Default: CO₂ at 0 °C and 1 atm occupies about 22.26 L/mol (Z ≈ 0.993).',
  },

  // ---------- Solutions & colligative properties ----------
  {
    id: 'raoults-law', name: 'Raoult’s law calculator (ideal binary mixture)', type: 'calc', group: 'Properties of solutions',
    desc: 'Total and partial vapour pressures of an ideal mixture of two volatile liquids, and the vapour-phase composition.',
    keywords: ['raoult law', 'raoults law', 'vapour pressure', 'vapor pressure', 'ideal solution', 'partial pressure', 'mole fraction in vapour', 'class 12 solutions', 'ncert', 'jee', 'neet'],
    inputs: [
      pos('p1', 'Vapour pressure of pure component 1 (p₁°)', 'mm Hg', 415),
      pos('p2', 'Vapour pressure of pure component 2 (p₂°)', 'mm Hg', 200),
      num('x1', 'Mole fraction of component 1 in liquid x₁', '', 0.675, { min: 0, max: 1 }),
    ],
    compute({ p1, p2, x1 }) {
      const P = (x) => x * p1 + (1 - x) * p2;
      const total = P(x1);
      return {
        rows: [
          { label: 'Total vapour pressure', value: total, unit: 'mm Hg' },
          { label: 'Partial pressure p₁', value: x1 * p1, unit: 'mm Hg' },
          { label: 'Partial pressure p₂', value: (1 - x1) * p2, unit: 'mm Hg' },
          { label: 'Mole fraction in vapour y₁', value: (x1 * p1) / total, fmt: 4 },
          { label: 'Mole fraction in vapour y₂', value: ((1 - x1) * p2) / total, fmt: 4 },
        ],
        table: { head: ['x₁ (liquid)', 'P total', 'y₁ (vapour)'], rows: [...Array(11).keys()].map((k) => [k / 10, r4(P(k / 10)), r4(((k / 10) * p1) / P(k / 10))]) },
      };
    },
    formula: 'p₁ = x₁·p₁°,  p₂ = x₂·p₂°,  P = p₁ + p₂ = p₂° + (p₁° − p₂°)·x₁,  y₁ = p₁ / P',
    note: 'Default: NCERT example — CH₂Cl₂ (415 mm Hg) and CHCl₃ (200 mm Hg) with x(CH₂Cl₂) = 0.675 → 345 mm Hg. Pressure unit is arbitrary (use the same for both).',
  },
  {
    id: 'vapour-pressure-lowering', name: 'Relative lowering of vapour pressure calculator', type: 'calc', group: 'Properties of solutions',
    desc: 'Vapour pressure of a solution of a non-volatile solute and the relative lowering (p° − p)/p° = x(solute).',
    keywords: ['relative lowering of vapour pressure', 'rlvp', 'vapour pressure lowering', 'non volatile solute', 'raoult', 'colligative property', 'class 12 solutions', 'ncert', 'neet', 'jee', 'vashp dab'],
    inputs: [
      pos('p0', 'Vapour pressure of pure solvent p°', 'mm Hg', 23.76),
      pos('w2', 'Mass of solute', 'g', 18),
      pos('m2', 'Molar mass of solute', 'g/mol', 180.16),
      pos('w1', 'Mass of solvent', 'g', 90),
      pos('m1', 'Molar mass of solvent', 'g/mol', 18.015),
      pos('i', 'van’t Hoff factor i', '', 1, { max: 10 }),
    ],
    compute({ p0, w2, m2, w1, m1, i }) {
      const n2 = (w2 / m2) * i;
      const n1 = w1 / m1;
      const x2 = n2 / (n1 + n2);
      return [
        { label: 'Vapour pressure of solution p', value: p0 * (1 - x2), unit: 'mm Hg' },
        { label: 'Lowering Δp', value: p0 * x2, unit: 'mm Hg' },
        { label: 'Relative lowering (p° − p)/p°', value: x2, fmt: 5 },
        { label: 'Dilute approximation n₂/n₁', value: n2 / n1, fmt: 5 },
      ];
    },
    formula: '(p° − p) / p° = x₂ = i·n₂ / (n₁ + i·n₂) ≈ i·n₂ / n₁ for dilute solutions',
    note: 'Default: 18 g glucose in 90 g water at 25 °C (p° = 23.76 mm Hg).',
  },
  colligativeTool('bp'),
  colligativeTool('fp'),
  {
    id: 'osmotic-pressure', name: 'Osmotic pressure calculator (π = iCRT)', type: 'calc', group: 'Properties of solutions',
    desc: 'Osmotic pressure of a solution from solute mass, molar mass, volume and temperature (van’t Hoff equation).',
    keywords: ['osmotic pressure', 'pi = crt', 'van t hoff equation', 'osmosis', 'isotonic', 'colligative property', 'class 12 solutions', 'ncert', 'neet', 'jee', 'paraasaran dab'],
    inputs: [
      pos('w2', 'Mass of solute', 'g', 1.26),
      pos('m2', 'Molar mass of solute', 'g/mol', 61022),
      pos('v', 'Solution volume', 'L', 0.2),
      pos('t', 'Temperature', 'K', 300),
      pos('i', 'van’t Hoff factor i', '', 1, { max: 10 }),
    ],
    compute({ w2, m2, v, t, i }) {
      const c = w2 / m2 / v;
      const pi = i * c * R_LBAR * t;
      return [
        { label: 'Osmotic pressure π', value: pi, unit: 'bar' },
        { label: 'π in atm', value: pi / 1.01325, unit: 'atm' },
        { label: 'π in kPa', value: pi * 100, unit: 'kPa' },
        { label: 'π in mm Hg', value: (pi * 760) / 1.01325, unit: 'mm Hg' },
        { label: 'Molar concentration', value: c, unit: 'mol/L' },
      ];
    },
    formula: 'π = i·C·R·T,  C = (w₂ / M₂) / V,  R = 0.083145 L·bar/(mol·K)',
    note: 'Default: NCERT example — 1.26 g of protein in 200 mL at 300 K.',
  },
  {
    id: 'colligative-molar-mass', name: 'Molar mass from colligative properties', type: 'calc', group: 'Properties of solutions',
    desc: 'Molar mass of a solute from freezing point depression, boiling point elevation, osmotic pressure or vapour pressure lowering.',
    keywords: ['molar mass from freezing point', 'molar mass from boiling point', 'molar mass from osmotic pressure', 'abnormal molar mass', 'cryoscopy', 'ebullioscopy', 'colligative property', 'class 12 solutions', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('prop', 'Measured property', [['fp', 'Freezing point depression ΔTf (K)'], ['bp', 'Boiling point elevation ΔTb (K)'], ['op', 'Osmotic pressure π (bar)'], ['rlvp', 'Relative lowering of vapour pressure (p° − p)/p°']]),
      pos('obs', 'Measured value', '', 0.4),
      pos('k', 'Kf or Kb of solvent (ΔT modes)', 'K·kg/mol', 5.12),
      pos('w2', 'Mass of solute', 'g', 1),
      pos('w1', 'Mass of solvent (ΔT and vapour pressure modes)', 'g', 50),
      pos('v', 'Solution volume (osmotic mode)', 'L', 0.2),
      pos('t', 'Temperature (osmotic mode)', 'K', 300),
      pos('m1', 'Solvent molar mass (vapour pressure mode)', 'g/mol', 78.11),
      pos('i', 'van’t Hoff factor i', '', 1, { max: 10 }),
    ],
    compute({ prop, obs, k, w2, w1, v, t, m1, i }) {
      let n2;
      if (prop === 'op') n2 = (obs * v) / (i * R_LBAR * t);
      else if (prop === 'rlvp') {
        if (obs >= 1) fail('Relative lowering must be less than 1');
        n2 = (obs * (w1 / m1)) / (i * (1 - obs));
      } else n2 = (obs * w1) / (1000 * i * k);
      return [
        { label: 'Molar mass of solute', value: w2 / n2, unit: 'g/mol' },
        { label: 'Moles of solute', value: n2, unit: 'mol' },
        prop === 'fp' || prop === 'bp' ? { label: 'Molality', value: n2 / (w1 / 1000), unit: 'mol/kg' } : null,
      ];
    },
    formula: 'ΔT: M₂ = i·K·w₂·1000 / (ΔT·w₁)\nπ: M₂ = i·w₂·R·T / (π·V)\nRLVP (exact): n₂ = rel·n₁ / (i·(1 − rel))',
    note: 'Default: NCERT example — 1.00 g in 50 g benzene lowers the freezing point by 0.40 K (Kf = 5.12) → 256 g/mol. Compare with the formula mass to find i.',
  },
  {
    id: 'vant-hoff-factor', name: 'Van’t Hoff factor and degree of dissociation', type: 'calc', group: 'Properties of solutions',
    desc: 'Van’t Hoff factor i from the degree of dissociation or association α, or α from i (e.g. from abnormal molar mass).',
    keywords: ['van t hoff factor', 'vant hoff factor', 'degree of dissociation', 'degree of association', 'abnormal molar mass', 'dimerisation', 'i factor', 'class 12 solutions', 'jee', 'neet'],
    inputs: [
      sel('process', 'Process', [['dis', 'Dissociation (e.g. KCl → K⁺ + Cl⁻)'], ['ass', 'Association (e.g. 2 C₆H₅COOH ⇌ dimer)']]),
      sel('find', 'Find', [['i', 'i from α'], ['alpha', 'α from i']]),
      int('n', 'Ions formed (dissociation) or molecules associating', 2, { min: 2, max: 10 }),
      num('alpha', 'Degree α (0 to 1)', '', 0.9, { min: 0, max: 1 }),
      pos('i', 'van’t Hoff factor i', '', 1.9, { max: 10, help: 'i = normal molar mass / observed molar mass' }),
    ],
    compute({ process, find, n, alpha, i }) {
      const dis = process === 'dis';
      let a = alpha, f = i;
      if (find === 'i') f = dis ? 1 + (n - 1) * alpha : 1 - alpha * (1 - 1 / n);
      else {
        a = dis ? (i - 1) / (n - 1) : (1 - i) / (1 - 1 / n);
        if (a < 0 || a > 1) fail(dis ? `For dissociation into ${n} ions, i must be between 1 and ${n}` : `For association of ${n} molecules, i must be between ${r4(1 / n)} and 1`);
      }
      return [
        { label: 'van’t Hoff factor i', value: f, fmt: 4 },
        { label: `Degree of ${dis ? 'dissociation' : 'association'} α`, value: a * 100, fmt: 'pct' },
        { label: 'Observed / normal colligative property', value: f, fmt: 4 },
        { label: 'Normal / observed molar mass', value: f, fmt: 4 },
      ];
    },
    formula: 'Dissociation: i = 1 + (n − 1)α\nAssociation: i = 1 − α(1 − 1/n)\ni = observed colligative property / calculated = normal molar mass / abnormal molar mass',
  },
  {
    id: 'henrys-law', name: 'Henry’s law calculator (gas solubility)', type: 'calc', group: 'Properties of solutions',
    desc: 'Solubility of a gas in a liquid from its partial pressure: p = K_H·x (NCERT form) or C = k_H·p.',
    keywords: ['henry law', 'henrys law', 'gas solubility', 'kh', 'henry constant', 'partial pressure', 'carbonated drinks', 'scuba bends', 'class 12 solutions', 'ncert', 'neet'],
    inputs: [
      sel('form', 'Form of the law', [['x', 'p = K_H · x (K_H in bar)'], ['c', 'C = k_H · p (k_H in mol/(L·bar))']]),
      pos('p', 'Partial pressure of the gas', 'bar', 0.987),
      pos('kh', 'K_H (p = K_H·x form)', 'bar', 76480, { help: 'N₂ at 293 K: 76.48 kbar' }),
      pos('khc', 'k_H (C = k_H·p form)', 'mol/(L·bar)', 0.034, { help: 'CO₂ in water at 25 °C ≈ 0.034' }),
      pos('w', 'Amount of water', 'L (≈ kg)', 1),
    ],
    compute({ form, p, kh, khc, w }) {
      if (form === 'c') {
        const c = khc * p;
        return [{ label: 'Solubility', value: c, unit: 'mol/L' }, { label: 'Gas dissolved', value: c * w, unit: 'mol' }, { label: 'Gas dissolved', value: c * w * 1000, unit: 'mmol' }];
      }
      const x = p / kh;
      if (x >= 1) fail('Partial pressure is larger than K_H — mole fraction would exceed 1');
      const nw = (w * 1000) / 18.015;
      const ng = (x * nw) / (1 - x);
      return [
        { label: 'Mole fraction of gas x', value: x, fmt: 'sci' },
        { label: 'Gas dissolved', value: ng, unit: 'mol' },
        { label: 'Gas dissolved', value: ng * 1000, unit: 'mmol' },
        { label: 'Moles of water', value: nw, unit: 'mol' },
      ];
    },
    formula: 'p = K_H·x  →  x = p / K_H;  n(gas) = x·n(water) / (1 − x)\nC = k_H·p (solubility form; note k_H here is the inverse type)',
    note: 'Default: NCERT example — N₂ at 0.987 bar, K_H = 76.48 kbar → 0.716 mmol in 1 L of water.',
  },

  // ---------- Equilibrium ----------
  {
    id: 'kp-kc-conversion', name: 'Kp ↔ Kc converter', type: 'calc', group: 'Chemical equilibrium',
    desc: 'Convert between Kp and Kc using Kp = Kc(RT)^Δn for gas-phase equilibria.',
    keywords: ['kp kc', 'kp to kc', 'kc to kp', 'delta n', 'equilibrium constant', 'gaseous equilibrium', 'class 11 equilibrium', 'ncert', 'jee', 'neet', 'samyavastha'],
    inputs: [
      sel('given', 'I know', [['kc', 'Kc'], ['kp', 'Kp']]),
      pos('k', 'Equilibrium constant', '', 3.75e-6),
      num('dn', 'Δn = gas moles of products − reactants', '', 1, { min: -20, max: 20 }),
      pos('t', 'Temperature', 'K', 1069),
      sel('unit', 'Pressure unit for Kp', [['bar', 'bar (R = 0.08314 L·bar/mol·K)'], ['atm', 'atm (R = 0.08206 L·atm/mol·K)']]),
    ],
    compute({ given, k, dn, t, unit }) {
      const rt = (unit === 'bar' ? R_LBAR : R_LATM) * t;
      const f = rt ** dn;
      const [kc, kp] = given === 'kc' ? [k, k * f] : [k / f, k];
      return [
        { label: given === 'kc' ? 'Kp' : 'Kc', value: given === 'kc' ? kp : kc, fmt: 'sci' },
        { label: 'Kc', value: kc, fmt: 'sci' },
        { label: 'Kp', value: kp, fmt: 'sci' },
        { label: '(RT)^Δn', value: f, fmt: 'sci' },
        { label: 'Kp vs Kc', value: dn === 0 ? 'Equal (Δn = 0)' : 'Different (Δn ≠ 0)' },
      ];
    },
    formula: 'Kp = Kc·(RT)^Δn,  Δn = Σ gaseous product moles − Σ gaseous reactant moles',
    note: 'Default: NCERT example 2NOCl ⇌ 2NO + Cl₂, Kc = 3.75×10⁻⁶ at 1069 K → Kp ≈ 0.033 (Δn = 1).',
  },
  {
    id: 'ice-table-solver', name: 'ICE table equilibrium solver', type: 'calc', group: 'Chemical equilibrium',
    desc: 'Equilibrium concentrations for aA + bB ⇌ cC + dD from initial concentrations and K, solved exactly with an ICE table.',
    keywords: ['ice table', 'rice table', 'equilibrium concentration', 'initial change equilibrium', 'kc', 'quadratic equilibrium', 'class 11 equilibrium', 'jee', 'neet'],
    inputs: [...eqCoefs, ...eqConcs(1, 1, 0, 0), pos('k', 'Equilibrium constant Kc', '', 64)],
    compute(v) {
      const sp = eqSpecies(v);
      const { x, conc } = solveEquilibrium(sp, v.k);
      const a = sp[0];
      return {
        rows: [
          ...sp.map((s, i) => ({ label: `[${s.name}] at equilibrium`, value: conc[i], unit: 'mol/L' })),
          { label: 'Extent of reaction x', value: x, unit: 'mol/L' },
          a.c0 > 0 ? { label: 'Conversion of A', value: ((a.c0 - conc[0]) / a.c0) * 100, fmt: 'pct' } : null,
          { label: 'Reaction', value: eqText(v) },
        ],
        table: { head: ['Species', 'Initial', 'Change', 'Equilibrium'], rows: sp.map((s, i) => [s.name, s.c0, `${s.nu > 0 ? '+' : '−'}${Math.abs(s.nu) === 1 ? '' : Math.abs(s.nu)}x = ${r4(s.nu * x)}`, r4(conc[i])]) },
      };
    },
    formula: 'Equilibrium: [species] = initial + ν·x;  K = Π[products]^ν / Π[reactants]^ν\nx is found exactly by bisection on ln Q(x) = ln K.',
    note: 'Default: H₂ + I₂ ⇌ 2HI with 1 M each and K = 64 → x = 0.8 M. Set a coefficient to 0 to drop B or D.',
  },
  {
    id: 'reaction-quotient', name: 'Reaction quotient Q vs K (direction of reaction)', type: 'calc', group: 'Chemical equilibrium',
    desc: 'Compute the reaction quotient Q from current concentrations and predict whether the reaction moves forward or backward.',
    keywords: ['reaction quotient', 'q vs k', 'qc', 'direction of reaction', 'le chatelier', 'predict shift', 'class 11 equilibrium', 'ncert', 'jee'],
    inputs: [...eqCoefs, ...eqConcs(0.5, 0.5, 2, 0), pos('k', 'Equilibrium constant K', '', 64)],
    compute(v) {
      const sp = eqSpecies(v);
      const num_ = sp.filter((s) => s.nu > 0).reduce((a, s) => a * s.c0 ** s.nu, 1);
      const den = sp.filter((s) => s.nu < 0).reduce((a, s) => a * s.c0 ** -s.nu, 1);
      if (num_ === 0 && den === 0) fail('Enter some non-zero concentrations');
      const Q = den === 0 ? Infinity : num_ / den;
      const dir = Q === Infinity || Q > v.k * (1 + 1e-9) ? 'Backward — Q > K, products convert to reactants' : Q < v.k * (1 - 1e-9) ? 'Forward — Q < K, more products form' : 'At equilibrium — Q = K';
      return [
        { label: 'Direction', value: dir },
        { label: 'Reaction quotient Q', value: Q === Infinity ? '∞ (a reactant is absent)' : Q, fmt: 'sci' },
        { label: 'K', value: v.k, fmt: 'sci' },
        { label: 'Reaction', value: eqText(v) },
      ];
    },
    formula: 'Q = [C]^c·[D]^d / ([A]^a·[B]^b) using current (not equilibrium) concentrations\nQ < K → forward,  Q > K → backward,  Q = K → equilibrium',
  },
  {
    id: 'pka-pkb-converter', name: 'Ka, pKa, Kb and pKb converter', type: 'calc', group: 'Acids and bases',
    desc: 'Convert between Ka, pKa and the Kb, pKb of the conjugate base using Ka·Kb = Kw.',
    keywords: ['pka', 'ka', 'pkb', 'kb', 'conjugate base', 'ka kb kw', 'acid dissociation constant', 'base dissociation constant', 'class 11 ionic equilibrium', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('given', 'I know the', [['ka', 'Ka (acid)'], ['pka', 'pKa (acid)'], ['kb', 'Kb (conjugate base)'], ['pkb', 'pKb (conjugate base)']]),
      num('x', 'Value', '', 1.8e-5),
      num('pkw', 'pKw', '', 14, { min: 10, max: 16, help: '14.00 at 25 °C' }),
    ],
    compute({ given, x, pkw }) {
      if ((given === 'ka' || given === 'kb') && !(x > 0)) fail('K must be greater than 0');
      const pka = given === 'ka' ? -Math.log10(x) : given === 'pka' ? x : given === 'kb' ? pkw + Math.log10(x) : pkw - x;
      if (Math.abs(pka) > 300) fail('Value is out of the representable range');
      return [
        { label: 'pKa', value: pka, fmt: 3 },
        { label: 'Ka', value: 10 ** -pka, fmt: 'sci' },
        { label: 'pKb (conjugate base)', value: pkw - pka, fmt: 3 },
        { label: 'Kb (conjugate base)', value: 10 ** (pka - pkw), fmt: 'sci' },
        { label: 'Acid strength', value: pka < 0 ? 'Strong acid' : pka < 4 ? 'Moderately weak acid' : pka < 10 ? 'Weak acid' : 'Very weak acid' },
      ];
    },
    formula: 'pKa = −log Ka,  Ka·Kb = Kw,  pKa + pKb = pKw (14.00 at 25 °C)',
    note: 'Default: acetic acid Ka = 1.8×10⁻⁵ → pKa 4.74, acetate pKb 9.26. For pH ↔ [H⁺] use the pH calculator.',
  },
  {
    id: 'weak-acid-base-ph', name: 'Weak acid / weak base pH calculator (Ostwald dilution)', type: 'calc', group: 'Acids and bases',
    desc: 'pH and degree of dissociation of a weak acid or base from Ka/Kb and concentration, exact and via Ostwald’s dilution law.',
    keywords: ['weak acid ph', 'weak base ph', 'ostwald dilution law', 'degree of dissociation', 'alpha', 'ka', 'kb', 'acetic acid ph', 'ammonia ph', 'class 11 ionic equilibrium', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('type', 'Type', [['acid', 'Weak acid (Ka)'], ['base', 'Weak base (Kb)']]),
      pos('k', 'Ka or Kb', '', 1.8e-5),
      pos('c', 'Concentration C', 'mol/L', 0.1),
    ],
    compute({ type, k, c }) {
      const x = (2 * k * c) / (k + Math.sqrt(k * k + 4 * k * c));
      const p = -Math.log10(x);
      const pH = type === 'acid' ? p : 14 - p;
      return {
        rows: [
          { label: 'pH', value: pH, fmt: 3 },
          { label: type === 'acid' ? '[H⁺]' : '[OH⁻]', value: x, unit: 'mol/L', fmt: 'sci' },
          { label: 'Degree of dissociation α (exact)', value: (x / c) * 100, fmt: 'pct' },
          { label: 'α by Ostwald √(K/C)', value: Math.min(1, Math.sqrt(k / c)) * 100, fmt: 'pct' },
          { label: 'pH (approximation)', value: type === 'acid' ? -Math.log10(Math.sqrt(k * c)) : 14 + Math.log10(Math.sqrt(k * c)), fmt: 3 },
          { label: 'pOH', value: 14 - pH, fmt: 3 },
        ],
        note: x < 1e-6 ? 'Very dilute: water’s own ionisation (10⁻⁷ M) is no longer negligible, so pH is approximate.' : undefined,
      };
    },
    formula: 'Exact: x = (−K + √(K² + 4KC)) / 2,  α = x / C\nOstwald dilution law: K = Cα² / (1 − α) ≈ Cα²  →  α ≈ √(K/C),  [H⁺] ≈ √(K·C)',
    note: 'Assumes 25 °C (pKw = 14).',
  },
  {
    id: 'salt-hydrolysis-ph', name: 'Salt hydrolysis pH calculator', type: 'calc', group: 'Acids and bases',
    desc: 'pH, hydrolysis constant and degree of hydrolysis of salts of weak acids and/or weak bases (CH₃COONa, NH₄Cl, CH₃COONH₄).',
    keywords: ['salt hydrolysis', 'ph of salt solution', 'hydrolysis constant', 'kh', 'degree of hydrolysis', 'sodium acetate ph', 'ammonium chloride ph', 'ammonium acetate', 'class 11 ionic equilibrium', 'jee', 'neet'],
    inputs: [
      sel('type', 'Salt of', [['wa-sb', 'Weak acid + strong base (e.g. CH₃COONa)'], ['sa-wb', 'Strong acid + weak base (e.g. NH₄Cl)'], ['wa-wb', 'Weak acid + weak base (e.g. CH₃COONH₄)']]),
      num('pka', 'pKa of the weak acid', '', 4.76, { min: -2, max: 20 }),
      num('pkb', 'pKb of the weak base', '', 4.75, { min: -2, max: 20 }),
      pos('c', 'Salt concentration C', 'mol/L', 0.1),
      num('pkw', 'pKw', '', 14, { min: 10, max: 16 }),
    ],
    compute({ type, pka, pkb, c, pkw }) {
      const lc = Math.log10(c);
      const [pH, pkh] = type === 'wa-sb' ? [(pkw + pka + lc) / 2, pkw - pka] : type === 'sa-wb' ? [(pkw - pkb - lc) / 2, pkw - pkb] : [(pkw + pka - pkb) / 2, pkw - pka - pkb];
      const kh = 10 ** -pkh;
      const h = type === 'wa-wb' ? Math.sqrt(kh) / (1 + Math.sqrt(kh)) : Math.min(1, Math.sqrt(kh / c));
      return [
        { label: 'pH', value: pH, fmt: 3 },
        { label: 'Nature', value: pH > 7.0005 ? 'Basic' : pH < 6.9995 ? 'Acidic' : 'Neutral' },
        { label: 'Hydrolysis constant Kh', value: kh, fmt: 'sci' },
        { label: 'Degree of hydrolysis h', value: h * 100, fmt: 'pct' },
      ];
    },
    formula: 'Weak acid + strong base: pH = ½(pKw + pKa + log C), Kh = Kw/Ka\nStrong acid + weak base: pH = ½(pKw − pKb − log C), Kh = Kw/Kb\nWeak acid + weak base: pH = ½(pKw + pKa − pKb), Kh = Kw/(Ka·Kb)\nh = √(Kh/C) (or √Kh/(1 + √Kh) for weak–weak)',
    note: 'Default: ammonium acetate (pKa 4.76, pKb 4.75) → pH 7.005, as in NCERT. Unused pK values are ignored.',
  },
  {
    id: 'ksp-solubility', name: 'Solubility product (Ksp) ↔ solubility calculator', type: 'calc', group: 'Chemical equilibrium',
    desc: 'Convert Ksp to molar solubility for any salt AₓBᵧ (and back), including the common-ion effect.',
    keywords: ['ksp', 'solubility product', 'molar solubility', 'common ion effect', 'agcl ksp', 'sparingly soluble salt', 'class 11 ionic equilibrium', 'ncert', 'jee', 'neet', 'vilayata gunanfal'],
    inputs: [
      int('x', 'Cations per formula unit (x in AₓBᵧ)', 1, { min: 1, max: 5 }),
      int('y', 'Anions per formula unit (y in AₓBᵧ)', 1, { min: 1, max: 5 }),
      sel('given', 'I know', [['ksp', 'Ksp → solubility'], ['s', 'Solubility → Ksp']]),
      pos('ksp', 'Ksp', '', 1.8e-10),
      pos('s', 'Molar solubility s', 'mol/L', 1.34e-5),
      num('ca', 'Common cation already present (optional)', 'mol/L', 0, { min: 0 }),
      num('cb', 'Common anion already present (optional)', 'mol/L', 0, { min: 0 }),
      num('mm', 'Molar mass of salt (optional, for g/L)', 'g/mol', 143.32, { optional: true, gt: 0 }),
    ],
    compute({ x, y, given, ksp, s, ca, cb, mm }) {
      let K = ksp, S = s;
      if (given === 'ksp') S = molarSolubility(x, y, ksp, ca, cb);
      else K = (x * s + ca) ** x * (y * s + cb) ** y;
      if (!(K > 0)) fail('Ksp is too small to represent');
      return [
        given === 'ksp' ? { label: 'Molar solubility s', value: S, unit: 'mol/L', fmt: 'sci' } : { label: 'Ksp', value: K, fmt: 'sci' },
        { label: `[Cation] = ${x === 1 ? '' : x}s${ca ? ' + common' : ''}`, value: x * S + ca, unit: 'mol/L', fmt: 'sci' },
        { label: `[Anion] = ${y === 1 ? '' : y}s${cb ? ' + common' : ''}`, value: y * S + cb, unit: 'mol/L', fmt: 'sci' },
        mm != null ? { label: 'Solubility', value: S * mm, unit: 'g/L', fmt: 'sci' } : null,
        ca || cb ? { label: 'Solubility in pure water', value: molarSolubility(x, y, K), unit: 'mol/L', fmt: 'sci' } : null,
        { label: 'Ksp expression', value: `Ksp = ${x ** x * y ** y === 1 ? '' : x ** x * y ** y}s${x + y === 1 ? '' : `^${x + y}`} (pure water)` },
      ];
    },
    formula: 'AₓBᵧ ⇌ xAʸ⁺ + yBˣ⁻,  Ksp = (xs)ˣ(ys)ʸ = xˣyʸ·s^(x+y)\nWith common ions: Ksp = (xs + c_A)ˣ(ys + c_B)ʸ, solved exactly.',
    note: 'Default: AgCl, Ksp = 1.8×10⁻¹⁰ → s = 1.34×10⁻⁵ mol/L. Add 0.1 M Cl⁻ to see the common-ion effect.',
  },
  {
    id: 'precipitation-check', name: 'Precipitation check (ionic product vs Ksp)', type: 'calc', group: 'Chemical equilibrium',
    desc: 'Will a precipitate form when two solutions are mixed? Compares the ionic product Q with Ksp after dilution.',
    keywords: ['precipitation', 'ionic product', 'will precipitate form', 'q vs ksp', 'mixing solutions', 'class 11 ionic equilibrium', 'jee', 'neet'],
    inputs: [
      int('x', 'Cations per formula unit (x in AₓBᵧ)', 1, { min: 1, max: 5 }),
      int('y', 'Anions per formula unit (y in AₓBᵧ)', 1, { min: 1, max: 5 }),
      pos('ca', 'Cation concentration in its solution', 'mol/L', 0.01),
      pos('va', 'Cation solution volume', 'mL', 50),
      pos('cb', 'Anion concentration in its solution', 'mol/L', 0.01),
      pos('vb', 'Anion solution volume', 'mL', 50),
      pos('ksp', 'Ksp of the salt', '', 1.8e-10),
    ],
    compute({ x, y, ca, va, cb, vb, ksp }) {
      const [A, B] = [(ca * va) / (va + vb), (cb * vb) / (va + vb)];
      const Q = A ** x * B ** y;
      return [
        { label: 'Precipitate forms?', value: Q > ksp ? 'Yes — Q > Ksp' : Q === ksp ? 'Just saturated — Q = Ksp' : 'No — Q < Ksp' },
        { label: 'Ionic product Q', value: Q, fmt: 'sci' },
        { label: 'Ksp', value: ksp, fmt: 'sci' },
        { label: '[Cation] after mixing', value: A, unit: 'mol/L', fmt: 'sci' },
        { label: '[Anion] after mixing', value: B, unit: 'mol/L', fmt: 'sci' },
      ];
    },
    formula: 'After mixing: [ion] = C × V / (V₁ + V₂).  Q = [A]ˣ[B]ʸ;  precipitate if Q > Ksp',
    note: 'Default: 50 mL 0.01 M AgNO₃ + 50 mL 0.01 M NaCl → AgCl precipitates.',
  },

  // ---------- Electrochemistry ----------
  {
    id: 'cell-emf', name: 'Standard cell EMF calculator (E°cell)', type: 'calc', group: 'Redox and electrochemistry',
    desc: 'Standard EMF of a galvanic cell from cathode and anode reduction potentials, with ΔG° and K.',
    keywords: ['cell emf', 'e cell', 'standard electrode potential', 'electrochemical series', 'galvanic cell', 'daniell cell', 'cathode anode', 'class 12 electrochemistry', 'ncert', 'jee', 'neet', 'vidyut vahak bal'],
    inputs: [
      sel('cathode', 'Cathode (reduction, right)', [...HALF_CELLS.map(([id, label, e]) => [id, `${label}  (${e.toFixed(2)} V)`]), ['custom', 'Custom']], 'Cu'),
      sel('anode', 'Anode (oxidation, left)', [...HALF_CELLS.map(([id, label, e]) => [id, `${label}  (${e.toFixed(2)} V)`]), ['custom', 'Custom']], 'Zn'),
      num('ec', 'Custom cathode E°', 'V', 0.8, { min: -5, max: 5 }),
      num('ea', 'Custom anode E°', 'V', -0.76, { min: -5, max: 5 }),
      int('n', 'Electrons transferred n (for ΔG° and K)', 2, { min: 1, max: 30 }),
    ],
    compute({ cathode, anode, ec, ea, n }) {
      const find = (id, custom) => HALF_CELLS.find((h) => h[0] === id) || ['custom', 'Custom electrode', custom];
      const [c, a] = [find(cathode, ec), find(anode, ea)];
      const e = c[2] - a[2];
      const lnK = (n * FARADAY * e) / (R * 298.15);
      return [
        { label: 'E°cell', value: e, unit: 'V', fmt: 3 },
        { label: 'Spontaneous as written?', value: e > 0 ? 'Yes (E° > 0)' : e < 0 ? 'No (E° < 0) — swap electrodes' : 'At equilibrium (E° = 0)' },
        { label: 'ΔG° = −nFE°', value: (-n * FARADAY * e) / 1000, unit: 'kJ/mol' },
        { label: 'Equilibrium constant K (298 K)', value: expOrText(lnK), fmt: 'sci' },
        { label: 'Cathode', value: `${c[1]}  E° = ${c[2]} V` },
        { label: 'Anode', value: `${a[1]}  E° = ${a[2]} V` },
      ];
    },
    formula: 'E°cell = E°cathode − E°anode = E°right − E°left (reduction potentials)\nΔG° = −nFE°,  ln K = nFE° / RT',
    note: 'Default: Daniell cell Zn | Zn²⁺ || Cu²⁺ | Cu → 1.10 V. Potentials from NCERT Class 12 Table 3.1.',
  },
  {
    id: 'gibbs-emf-equilibrium', name: 'ΔG°, E°cell and K converter', type: 'calc', group: 'Redox and electrochemistry',
    desc: 'Interconvert standard cell potential, standard Gibbs energy change and equilibrium constant: ΔG° = −nFE° = −RT ln K.',
    keywords: ['delta g nfe', 'gibbs energy emf', 'equilibrium constant from emf', 'log k', 'e cell to k', 'class 12 electrochemistry', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('given', 'I know', [['e', 'E°cell (V)'], ['dg', 'ΔG° (kJ/mol)'], ['k', 'K'], ['logk', 'log₁₀ K']]),
      num('x', 'Value', '', 1.1),
      int('n', 'Electrons transferred n', 2, { min: 1, max: 30 }),
      pos('t', 'Temperature', 'K', 298.15),
    ],
    compute({ given, x, n, t }) {
      if (given === 'k' && !(x > 0)) fail('K must be greater than 0');
      const nf = n * FARADAY;
      const e = given === 'e' ? x : given === 'dg' ? (-x * 1000) / nf : given === 'k' ? (R * t * Math.log(x)) / nf : (R * t * x * Math.LN10) / nf;
      const lnK = (nf * e) / (R * t);
      return [
        { label: 'E°cell', value: e, unit: 'V', fmt: 4 },
        { label: 'ΔG°', value: (-nf * e) / 1000, unit: 'kJ/mol' },
        { label: 'log₁₀ K', value: lnK / Math.LN10, fmt: 3 },
        { label: 'K', value: expOrText(lnK), fmt: 'sci' },
        { label: 'Feasible?', value: e > 0 ? 'Yes (ΔG° < 0, K > 1)' : e < 0 ? 'No (ΔG° > 0, K < 1)' : 'Equilibrium (K = 1)' },
      ];
    },
    formula: 'ΔG° = −nFE°cell = −RT ln K,  F = 96485.33 C/mol\nAt 298 K: log K = nE° / 0.05916',
    note: 'Default: Daniell cell E° = 1.1 V, n = 2 → ΔG° ≈ −212 kJ/mol.',
  },
  solver({
    id: 'faraday-electrolysis', name: 'Faraday’s laws of electrolysis calculator', group: 'Redox and electrochemistry',
    desc: 'Mass deposited or liberated in electrolysis from current and time, or the current/time needed for a given mass.',
    keywords: ['faraday law', 'electrolysis', 'mass deposited', 'electroplating', 'electrochemical equivalent', 'w = zit', 'charge', 'coulomb', 'class 12 electrochemistry', 'ncert', 'neet', 'jee', 'vidyut apghatan'],
    vars: [pos('mass', 'Mass deposited', 'g', 0.2964), pos('i', 'Current', 'A', 1.5), pos('t', 'Time', 's', 600)],
    params: [pos('mm', 'Molar mass of substance', 'g/mol', 63.546), int('n', 'Electrons per ion n', 2, { min: 1, max: 10, help: 'Cu²⁺ → 2, Ag⁺ → 1, Al³⁺ → 3' })],
    solve: {
      mass: (x) => (x.mm * x.i * x.t) / (x.n * FARADAY),
      i: (x) => (x.mass * x.n * FARADAY) / (x.mm * x.t),
      t: (x) => (x.mass * x.n * FARADAY) / (x.mm * x.i),
    },
    extra: (x) => [
      { label: 'Charge passed Q = It', value: x.i * x.t, unit: 'C' },
      { label: 'Moles of electrons', value: (x.i * x.t) / FARADAY, unit: 'mol' },
      { label: 'Moles deposited', value: (x.i * x.t) / (x.n * FARADAY), unit: 'mol' },
      { label: 'Time', value: x.t / 60, unit: 'min' },
      { label: 'Electrochemical equivalent Z', value: x.mm / (x.n * FARADAY), unit: 'g/C', fmt: 'sci' },
    ],
    formula: 'm = Z·I·t = (M / nF)·I·t,  F = 96485.33 C/mol\nSecond law: masses deposited by the same charge are proportional to equivalent weights M/n.',
    note: 'Default: NCERT example — CuSO₄ electrolysed at 1.5 A for 10 min deposits ≈ 0.296 g Cu.',
  }),
  {
    id: 'molar-conductivity', name: 'Molar conductivity calculator', type: 'calc', group: 'Redox and electrochemistry',
    desc: 'Conductivity κ and molar conductivity Λm from resistance and cell constant, plus degree of dissociation and Ka.',
    keywords: ['molar conductivity', 'conductivity', 'kappa', 'cell constant', 'specific conductance', 'lambda m', 'degree of dissociation', 'class 12 electrochemistry', 'ncert', 'jee', 'neet', 'chalakta'],
    inputs: [
      sel('given', 'I know', [['res', 'Resistance and cell constant'], ['kappa', 'Conductivity κ']]),
      pos('r', 'Measured resistance R', 'Ω', 520),
      pos('gstar', 'Cell constant G* = l/A', 'cm⁻¹', 1.29),
      pos('kappa', 'Conductivity κ', 'S/cm', 0.00248),
      pos('c', 'Concentration', 'mol/L', 0.02),
      num('l0', 'Limiting molar conductivity Λ°m (optional)', 'S cm² mol⁻¹', null, { optional: true, gt: 0 }),
    ],
    compute({ given, r, gstar, kappa, c, l0 }) {
      const k = given === 'res' ? gstar / r : kappa;
      const lm = (k * 1000) / c;
      const a = l0 != null ? lm / l0 : null;
      return [
        { label: 'Molar conductivity Λm', value: lm, unit: 'S cm² mol⁻¹' },
        { label: 'Λm (SI)', value: lm * 1e-4, unit: 'S m² mol⁻¹', fmt: 'sci' },
        { label: 'Conductivity κ', value: k, unit: 'S/cm', fmt: 'sci' },
        { label: 'Conductivity κ (SI)', value: k * 100, unit: 'S/m' },
        { label: 'Resistivity ρ', value: 1 / k, unit: 'Ω cm' },
        a != null ? { label: 'Degree of dissociation α = Λm/Λ°m', value: a * 100, fmt: 'pct' } : null,
        a != null && a < 1 ? { label: 'Dissociation constant Ka = Cα²/(1 − α)', value: (c * a * a) / (1 - a), fmt: 'sci' } : null,
      ];
    },
    formula: 'κ = G* / R,  Λm = κ × 1000 / C  (κ in S/cm, C in mol/L → S cm² mol⁻¹)\nα = Λm / Λ°m,  Ka = Cα² / (1 − α)',
    note: 'Default: NCERT example — 0.02 M KCl, R = 520 Ω, G* = 1.29 cm⁻¹ → Λm ≈ 124 S cm² mol⁻¹.',
  },
  {
    id: 'kohlrausch-law', name: 'Kohlrausch’s law (limiting molar conductivity)', type: 'calc', group: 'Redox and electrochemistry',
    desc: 'Limiting molar conductivity Λ°m from ionic conductivities or other electrolytes, with degree of dissociation and Ka.',
    keywords: ['kohlrausch law', 'limiting molar conductivity', 'lambda zero', 'independent migration of ions', 'weak electrolyte', 'acetic acid', 'class 12 electrochemistry', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('mode', 'Method', [['ions', 'Sum of ionic conductivities λ°'], ['combine', 'Combine strong electrolytes Λ°(1) + Λ°(2) − Λ°(3)']]),
      sel('cation', 'Cation', ION_CONDUCTIVITY.cations.map(([id, l, v]) => [id, `${l} (${v})`]), 'H'),
      sel('anion', 'Anion', ION_CONDUCTIVITY.anions.map(([id, l, v]) => [id, `${l} (${v})`]), 'CH3COO'),
      int('nc', 'Cations per formula ν₊', 1, { min: 1, max: 4 }),
      int('na', 'Anions per formula ν₋', 1, { min: 1, max: 4 }),
      pos('l1', 'Λ°(1), e.g. HCl', 'S cm² mol⁻¹', 425.9),
      pos('l2', 'Λ°(2), e.g. CH₃COONa', 'S cm² mol⁻¹', 91.0),
      pos('l3', 'Λ°(3), e.g. NaCl', 'S cm² mol⁻¹', 126.4),
      num('lm', 'Measured Λm (optional)', 'S cm² mol⁻¹', 48.15, { optional: true, gt: 0 }),
      num('c', 'Concentration (optional, for Ka)', 'mol/L', 0.001028, { optional: true, gt: 0 }),
    ],
    compute({ mode, cation, anion, nc, na, l1, l2, l3, lm, c }) {
      const cat = ION_CONDUCTIVITY.cations.find((x) => x[0] === cation);
      const an = ION_CONDUCTIVITY.anions.find((x) => x[0] === anion);
      const l0 = mode === 'ions' ? nc * cat[2] + na * an[2] : l1 + l2 - l3;
      if (!(l0 > 0)) fail('Λ°m must come out positive — check the values');
      const a = lm != null ? lm / l0 : null;
      if (a != null && a > 1) fail('Measured Λm cannot exceed Λ°m');
      return [
        { label: 'Limiting molar conductivity Λ°m', value: l0, unit: 'S cm² mol⁻¹' },
        mode === 'ions' ? { label: 'Electrolyte', value: `${nc > 1 ? nc : ''}${cat[1]} + ${na > 1 ? na : ''}${an[1]}` } : null,
        a != null ? { label: 'Degree of dissociation α', value: a * 100, fmt: 'pct' } : null,
        a != null && c != null && a < 1 ? { label: 'Dissociation constant Ka', value: (c * a * a) / (1 - a), fmt: 'sci' } : null,
      ];
    },
    formula: 'Λ°m = ν₊λ°₊ + ν₋λ°₋\nΛ°(CH₃COOH) = Λ°(HCl) + Λ°(CH₃COONa) − Λ°(NaCl)\nα = Λm / Λ°m,  Ka = Cα² / (1 − α)',
    note: 'Default: NCERT example — acetic acid, Λ°m = 390.5, Λm = 48.15 at 0.001028 M → α ≈ 0.123, Ka ≈ 1.78×10⁻⁵. λ° values at 298 K (NCERT Table 3.4).',
  },

  // ---------- Thermochemistry ----------
  {
    id: 'calorimetry-enthalpy', name: 'Calorimetry and enthalpy of reaction (q = mcΔT)', type: 'calc', group: 'Chemical thermodynamics',
    desc: 'Heat absorbed by a calorimeter (q = mcΔT + CΔT) and the enthalpy change per mole of reaction, e.g. neutralisation.',
    keywords: ['calorimetry', 'q = mc delta t', 'enthalpy of neutralisation', 'coffee cup calorimeter', 'heat of reaction', 'enthalpy per mole', 'class 11 thermodynamics', 'ncert', 'practical'],
    inputs: [
      pos('m', 'Mass of solution or water', 'g', 100),
      pos('c', 'Specific heat capacity', 'J/(g·K)', 4.184),
      num('dt', 'Temperature change ΔT (final − initial)', 'K', 6.8, { min: -1000, max: 1000 }),
      num('cc', 'Calorimeter heat capacity (optional)', 'J/K', 0, { min: 0 }),
      pos('n', 'Moles of limiting reactant', 'mol', 0.05),
    ],
    compute({ m, c, dt, cc, n }) {
      const q = (m * c + cc) * dt;
      const dh = -q / n / 1000;
      return [
        { label: 'Enthalpy change ΔH', value: dh, unit: 'kJ/mol' },
        { label: 'Heat absorbed by solution + calorimeter q', value: q, unit: 'J' },
        { label: 'Type', value: dt > 0 ? 'Exothermic (temperature rose)' : dt < 0 ? 'Endothermic (temperature fell)' : 'No heat change' },
      ];
    },
    formula: 'q(surroundings) = (m·c + C_cal)·ΔT,  q(reaction) = −q,  ΔH = −q / n',
    note: 'Default: 50 mL 1 M HCl + 50 mL 1 M NaOH, ΔT = 6.8 K → ΔH ≈ −56.9 kJ/mol (enthalpy of neutralisation).',
  },
  {
    id: 'hess-law', name: 'Hess’s law calculator', type: 'calc', group: 'Chemical thermodynamics',
    desc: 'Combine reaction enthalpies with multipliers (reverse = −1, halve = 0.5) to get the enthalpy of a target reaction.',
    keywords: ['hess law', 'hess law of constant heat summation', 'enthalpy of reaction', 'combine equations', 'thermochemical equations', 'class 11 thermodynamics', 'ncert', 'jee', 'neet'],
    inputs: [area('data', 'Steps: multiplier, ΔH (kJ/mol), optional label', '1 -393.5 C + O2 → CO2\n-1 -283.0 CO + ½O2 → CO2', { placeholder: '1 -393.5 C + O2 → CO2\n-1 -283.0 CO + ½O2 → CO2\n0.5 ...' })],
    compute({ data }) {
      const steps = String(data).split(/\n+/).map((s) => s.trim()).filter(Boolean).map((line) => {
        const m = /^([+\-−]?(?:\d+\.?\d*|\.\d+)(?:\/\d+)?)\s*[×x*]?\s+([+\-−]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(.*)$/i.exec(line);
        if (!m) fail(`Could not read "${line.slice(0, 30)}" — write "multiplier ΔH label", e.g. -1 -283.0`);
        const f = m[1].replace('−', '-').split('/').map(Number).reduce((a, b) => a / b);
        if (!Number.isFinite(f)) fail('Invalid multiplier');
        return { f, dh: +m[2].replace('−', '-'), label: m[3] };
      });
      if (steps.length > 30) fail('Enter at most 30 steps');
      const total = steps.reduce((a, s) => a + s.f * s.dh, 0);
      return {
        rows: [{ label: 'ΔH of target reaction', value: total, unit: 'kJ/mol' }, { label: 'Type', value: total < 0 ? 'Exothermic' : total > 0 ? 'Endothermic' : 'Thermoneutral' }],
        table: { head: ['Step', 'Multiplier', 'ΔH (kJ/mol)', 'Contribution'], rows: steps.map((s, i) => [s.label || `Step ${i + 1}`, r4(s.f), s.dh, r4(s.f * s.dh)]) },
      };
    },
    formula: 'ΔH(target) = Σ multiplierᵢ × ΔHᵢ  (reverse a reaction → −1, halve it → 0.5)',
    note: 'Default: C + ½O₂ → CO from combustion of C and CO → −110.5 kJ/mol.',
  },
  {
    id: 'bond-enthalpy-reaction', name: 'Enthalpy of reaction from bond energies', type: 'calc', group: 'Chemical thermodynamics',
    desc: 'Estimate ΔH of a reaction as bond energies broken minus bond energies formed, using average bond enthalpies.',
    keywords: ['bond enthalpy', 'bond energy', 'bond dissociation energy', 'enthalpy from bond energies', 'bonds broken bonds formed', 'class 11 thermodynamics', 'ncert', 'jee', 'neet'],
    inputs: [
      area('broken', 'Bonds broken (reactants): bond count [energy]', 'C-H 4\nO=O 2', { placeholder: 'C-H 4\nO=O 2\nX-Y 1 250 (custom energy)' }),
      area('formed', 'Bonds formed (products): bond count [energy]', 'C=O 2\nO-H 4'),
    ],
    compute({ broken, formed }) {
      const parse = (text, label) => String(text).split(/[\n;,]+/).map((s) => s.trim()).filter(Boolean).map((line) => {
        const m = /^(\S+)\s+(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?$/.exec(line);
        if (!m) fail(`${label}: could not read "${line.slice(0, 30)}" — write e.g. "C-H 4"`);
        const key = bondKey(m[1]);
        const e = m[3] != null ? +m[3] : BOND_ENTHALPY[key];
        if (e == null) fail(`${label}: no table value for ${m[1].slice(0, 10)} — add the energy, e.g. "${m[1].slice(0, 10)} ${m[2]} 300"`);
        return { bond: key || m[1], n: +m[2], e };
      });
      const b = parse(broken, 'Bonds broken');
      const f = parse(formed, 'Bonds formed');
      if (b.length + f.length > 40) fail('Enter at most 40 bond lines');
      const sb = b.reduce((a, x) => a + x.n * x.e, 0);
      const sf = f.reduce((a, x) => a + x.n * x.e, 0);
      return {
        rows: [
          { label: 'ΔH (estimated)', value: sb - sf, unit: 'kJ/mol' },
          { label: 'Energy to break bonds', value: sb, unit: 'kJ/mol' },
          { label: 'Energy released forming bonds', value: sf, unit: 'kJ/mol' },
          { label: 'Type', value: sb - sf < 0 ? 'Exothermic' : sb - sf > 0 ? 'Endothermic' : 'Thermoneutral' },
        ],
        table: { head: ['Bond', 'Count', 'Energy (kJ/mol)', 'Total', 'Side'], rows: [...b.map((x) => [x.bond, x.n, x.e, r4(x.n * x.e), 'Broken']), ...f.map((x) => [x.bond, x.n, x.e, r4(x.n * x.e), 'Formed'])] },
      };
    },
    formula: 'ΔH ≈ Σ bond enthalpies broken (reactants) − Σ bond enthalpies formed (products)',
    note: 'Average gas-phase bond enthalpies; results are estimates. Default: CH₄ + 2O₂ → CO₂ + 2H₂O ≈ −802 kJ/mol. Use = for double and ≡ or # for triple bonds.',
  },
  {
    id: 'enthalpy-of-formation', name: 'Enthalpy of reaction from enthalpies of formation', type: 'calc', group: 'Chemical thermodynamics',
    desc: 'Standard enthalpy of reaction ΔH°r = Σ n·ΔfH°(products) − Σ n·ΔfH°(reactants) from your own data.',
    keywords: ['enthalpy of formation', 'standard enthalpy of formation', 'delta hf', 'heat of formation', 'enthalpy of combustion', 'products minus reactants', 'class 11 thermodynamics', 'ncert', 'jee', 'neet'],
    inputs: [
      area('products', 'Products: coefficient, name, ΔfH° (kJ/mol)', 'CO2(g) -393.5\n2 H2O(l) -285.8'),
      area('reactants', 'Reactants: coefficient, name, ΔfH° (kJ/mol)', 'CH4(g) -74.8\n2 O2(g) 0'),
    ],
    compute({ products, reactants }) {
      const p = parseTerms(products, 'Products');
      const r = parseTerms(reactants, 'Reactants');
      if (!p.length || !r.length) fail('Enter at least one product and one reactant');
      const sp = p.reduce((a, t) => a + t.coef * t.value, 0);
      const sr = r.reduce((a, t) => a + t.coef * t.value, 0);
      return {
        rows: [{ label: 'ΔH°reaction', value: sp - sr, unit: 'kJ/mol' }, { label: 'Σ products', value: sp, unit: 'kJ' }, { label: 'Σ reactants', value: sr, unit: 'kJ' }, { label: 'Type', value: sp - sr < 0 ? 'Exothermic' : sp - sr > 0 ? 'Endothermic' : 'Thermoneutral' }],
        table: { head: ['Side', 'Species', 'Coefficient', 'ΔfH°', 'n × ΔfH°'], rows: [...p.map((t) => ['Product', t.name || '—', t.coef, t.value, r4(t.coef * t.value)]), ...r.map((t) => ['Reactant', t.name || '—', t.coef, t.value, r4(t.coef * t.value)])] },
      };
    },
    formula: 'ΔH°r = Σ nᵢ·ΔfH°(products) − Σ nⱼ·ΔfH°(reactants);  ΔfH° of elements in standard state = 0',
    note: 'Default: combustion of methane → −890.3 kJ/mol.',
  },
  {
    id: 'entropy-change', name: 'Entropy change and spontaneity temperature', type: 'calc', group: 'Chemical thermodynamics',
    desc: 'ΔS of a phase change (ΔH/T) or of a reaction from standard entropies, with the temperature where ΔG = 0.',
    keywords: ['entropy change', 'delta s', 'standard entropy', 'phase transition entropy', 'spontaneity', 'temperature at which reaction becomes spontaneous', 'delta g = 0', 'class 11 thermodynamics', 'jee', 'neet'],
    inputs: [
      sel('mode', 'Calculate', [['phase', 'Phase change ΔS = ΔH/T'], ['rxn', 'Reaction ΔS° = ΣS°(products) − ΣS°(reactants)']]),
      num('dh', 'ΔH (transition, or reaction ΔH° for spontaneity)', 'kJ/mol', 40.79, { optional: true }),
      pos('t', 'Temperature', 'K', 373.15),
      area('products', 'Products: coefficient, name, S° (J/(mol·K)) — reaction mode', '2 NH3(g) 192.5'),
      area('reactants', 'Reactants: coefficient, name, S° — reaction mode', 'N2(g) 191.6\n3 H2(g) 130.7'),
    ],
    compute({ mode, dh, t, products, reactants }) {
      let ds;
      if (mode === 'phase') {
        if (dh == null) fail('Enter the enthalpy of transition');
        ds = (dh * 1000) / t;
      } else {
        const sum = (list) => list.reduce((a, x) => a + x.coef * x.value, 0);
        ds = sum(parseTerms(products, 'Products')) - sum(parseTerms(reactants, 'Reactants'));
      }
      const rows = [{ label: mode === 'phase' ? 'ΔS of transition' : 'ΔS° of reaction', value: ds, unit: 'J/(mol·K)' }];
      if (mode === 'rxn' && dh != null) {
        const dg = dh - (t * ds) / 1000;
        const tc = ds ? (dh * 1000) / ds : null;
        const verdict = dh < 0 && ds > 0 ? 'Spontaneous at all temperatures' : dh > 0 && ds < 0 ? 'Non-spontaneous at all temperatures'
          : dh < 0 ? `Spontaneous below ${r4(tc)} K` : dh > 0 ? `Spontaneous above ${r4(tc)} K` : ds > 0 ? 'Spontaneous at all temperatures' : 'Never spontaneous (ΔH = 0, ΔS ≤ 0)';
        rows.push(
          { label: `ΔG° at ${r4(t)} K`, value: dg, unit: 'kJ/mol' },
          { label: 'Spontaneity', value: verdict },
          tc != null && tc > 0 ? { label: 'Temperature where ΔG = 0 (ΔH/ΔS)', value: tc, unit: 'K' } : null,
        );
      }
      return rows;
    },
    formula: 'Phase change: ΔS = ΔH_trans / T_trans\nReaction: ΔS° = Σ n·S°(products) − Σ n·S°(reactants)\nΔG = ΔH − TΔS = 0  →  T = ΔH / ΔS',
    note: 'Default: vaporisation of water (40.79 kJ/mol at 373.15 K) → 109.3 J/(mol·K). Assumes ΔH and ΔS do not vary with temperature.',
  },

  // ---------- Kinetics extras ----------
  {
    id: 'integrated-rate-law', name: 'Integrated rate law calculator (time or k)', type: 'calc', group: 'Chemical kinetics',
    desc: 'Time to reach a concentration, or the rate constant from concentration data, for zero-, first- and second-order reactions.',
    keywords: ['integrated rate law', 'first order reaction', 'time required', 'rate constant from data', 't = 2.303/k log', 'zero order', 'second order', 'class 12 chemical kinetics', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('order', 'Reaction order', [['1', 'First order'], ['0', 'Zero order'], ['2', 'Second order']]),
      sel('find', 'Find', [['t', 'Time to reach [A]'], ['k', 'Rate constant k from data'], ['a', '[A] after time t']]),
      pos('k', 'Rate constant k', 'per time unit', 1.15e-3),
      pos('a0', 'Initial concentration or amount [A]₀', 'mol/L', 5),
      pos('a', 'Final concentration or amount [A]', 'mol/L', 3),
      pos('t', 'Time', 'time unit', 444),
    ],
    compute({ order, find, k, a0, a, t }) {
      const o = +order;
      if (find !== 'a' && a >= a0) fail('Final concentration must be less than the initial one');
      const f = { 0: (c) => a0 - c, 1: (c) => Math.log(a0 / c), 2: (c) => 1 / c - 1 / a0 }[o];
      let K = k, T = t, A = a;
      if (find === 't') T = f(a) / k;
      else if (find === 'k') K = f(a) / t;
      else A = o === 0 ? Math.max(0, a0 - k * t) : o === 1 ? a0 * Math.exp(-k * t) : 1 / (1 / a0 + k * t);
      const half = o === 0 ? a0 / (2 * K) : o === 1 ? Math.LN2 / K : 1 / (K * a0);
      const conc = (time) => (o === 0 ? Math.max(0, a0 - K * time) : o === 1 ? a0 * Math.exp(-K * time) : 1 / (1 / a0 + K * time));
      return {
        rows: [
          find === 't' ? { label: 'Time required', value: T, unit: 'time unit' } : find === 'k' ? { label: 'Rate constant k', value: K, unit: o === 1 ? 'time⁻¹' : o === 0 ? 'mol L⁻¹ time⁻¹' : 'L mol⁻¹ time⁻¹' } : { label: '[A] after time t', value: A, unit: 'mol/L' },
          { label: 'Half-life t½', value: half, unit: 'time unit' },
          { label: 'Fraction remaining', value: (A / a0) * 100, fmt: 'pct' },
        ],
        table: { head: ['Time', '[A]', '% remaining'], rows: [0, 0.5, 1, 1.5, 2, 3, 4, 5].map((h) => [r4(h * half), r4(conc(h * half)), r4((conc(h * half) / a0) * 100)]) },
      };
    },
    formula: 'Zero: kt = [A]₀ − [A]\nFirst: kt = ln([A]₀/[A]) = 2.303 log([A]₀/[A])\nSecond: kt = 1/[A] − 1/[A]₀',
    note: 'Default: NCERT example — first order, k = 1.15×10⁻³ s⁻¹; time for 5 g to become 3 g ≈ 444 s. Unused inputs are ignored.',
  },

  // ---------- Solid state and analysis ----------
  {
    id: 'unit-cell-density', name: 'Unit cell density and packing efficiency', type: 'calc', group: 'States of matter',
    desc: 'Density, edge length, molar mass or Z of a cubic unit cell (SC, BCC, FCC), with atomic radius and packing efficiency.',
    keywords: ['unit cell', 'density of unit cell', 'edge length', 'packing efficiency', 'fcc bcc sc', 'ccp', 'atomic radius', 'z number of atoms', 'solid state', 'class 12', 'ncert', 'jee', 'neet'],
    inputs: [
      sel('lattice', 'Lattice', [['fcc', 'Face-centred cubic / ccp (Z = 4)'], ['bcc', 'Body-centred cubic (Z = 2)'], ['sc', 'Simple cubic (Z = 1)']]),
      sel('find', 'Find', [['m', 'Molar mass'], ['rho', 'Density'], ['a', 'Edge length'], ['z', 'Atoms per cell Z (identify lattice)']]),
      pos('rho', 'Density ρ', 'g/cm³', 2.7),
      pos('a', 'Edge length a', 'pm', 405),
      pos('mm', 'Molar mass M', 'g/mol', 26.98),
    ],
    compute({ lattice, find, rho, a, mm }) {
      const L = { sc: [1, 6, 0.5, 52.36], bcc: [2, 8, Math.sqrt(3) / 4, 68.02], fcc: [4, 12, 1 / (2 * Math.SQRT2), 74.05] };
      const k = N_A * 1e-30; // a in pm → cm³ is ×1e-30
      if (find === 'z') {
        const z = (rho * a ** 3 * k) / mm;
        const best = Object.entries(L).reduce((b, e) => (Math.abs(e[1][0] - z) < Math.abs(b[1][0] - z) ? e : b));
        return [
          { label: 'Atoms per unit cell Z', value: z, fmt: 3 },
          { label: 'Likely lattice', value: Math.abs(best[1][0] - z) < 0.25 ? { sc: 'Simple cubic', bcc: 'Body-centred cubic', fcc: 'Face-centred cubic' }[best[0]] : 'No cubic lattice matches — check data' },
        ];
      }
      const [Z, cn, rf, pe] = L[lattice];
      let R_ = rho, A = a, M = mm;
      if (find === 'rho') R_ = (Z * mm) / (a ** 3 * k);
      else if (find === 'a') A = Math.cbrt((Z * mm) / (rho * k));
      else M = (rho * a ** 3 * k) / Z;
      return [
        find === 'rho' ? { label: 'Density ρ', value: R_, unit: 'g/cm³', fmt: 4 } : find === 'a' ? { label: 'Edge length a', value: A, unit: 'pm', fmt: 2 } : { label: 'Molar mass M', value: M, unit: 'g/mol', fmt: 3 },
        { label: 'Atomic radius r', value: A * rf, unit: 'pm', fmt: 2 },
        { label: 'Packing efficiency', value: pe, fmt: 'pct' },
        { label: 'Atoms per unit cell Z', value: Z, fmt: 'int' },
        { label: 'Coordination number', value: cn, fmt: 'int' },
        { label: 'Volume of unit cell', value: A ** 3 * 1e-30, unit: 'cm³', fmt: 'sci' },
        lattice === 'fcc' ? { label: 'Octahedral / tetrahedral voids per cell', value: '4 / 8' } : null,
      ];
    },
    formula: 'ρ = Z·M / (a³·Nₐ)  (a in cm; 1 pm = 10⁻¹⁰ cm)\nr = a/2 (SC), √3a/4 (BCC), a/(2√2) (FCC)\nPacking: SC 52.4%, BCC 68.0%, FCC 74.0%',
    note: 'Default: NCERT example — aluminium, FCC, a = 405 pm, ρ = 2.7 g/cm³ → M ≈ 27 g/mol.',
  },
  solver({
    id: 'beer-lambert-law', name: 'Beer–Lambert law calculator', group: 'Analytical chemistry',
    desc: 'A = εlc: solve for absorbance, molar absorptivity, path length or concentration, with % transmittance.',
    keywords: ['beer lambert law', 'beers law', 'absorbance', 'transmittance', 'molar absorptivity', 'extinction coefficient', 'spectrophotometry', 'colorimetry', 'a = elc', 'concentration from absorbance', 'bsc', 'practical'],
    vars: [num('abs', 'Absorbance A', '', 0.5, { min: 0, max: 10 }), pos('eps', 'Molar absorptivity ε', 'L mol⁻¹ cm⁻¹', 6220), pos('l', 'Path length l', 'cm', 1), pos('c', 'Concentration c', 'mol/L', 8.039e-5)],
    solve: { abs: (x) => x.eps * x.l * x.c, eps: (x) => x.abs / (x.l * x.c), l: (x) => x.abs / (x.eps * x.c), c: (x) => x.abs / (x.eps * x.l) },
    extra: (x) => [
      { label: 'Transmittance %T', value: 10 ** -x.abs * 100, fmt: 'pct' },
      { label: 'Light absorbed', value: (1 - 10 ** -x.abs) * 100, fmt: 'pct' },
    ],
    formula: 'A = ε·l·c = −log₁₀ T = 2 − log₁₀(%T)',
    note: 'Default: NADH at 340 nm (ε = 6220). Linear only for dilute solutions (A ≲ 1).',
  }),
  {
    id: 'specific-rotation', name: 'Specific rotation and enantiomeric excess', type: 'calc', group: 'Analytical chemistry',
    desc: 'Specific rotation [α] from observed rotation, path length and concentration, and enantiomeric excess / optical purity.',
    keywords: ['specific rotation', 'optical rotation', 'polarimeter', 'enantiomeric excess', 'ee', 'optical purity', 'chirality', 'racemic mixture', 'class 12 haloalkanes', 'organic chemistry'],
    inputs: [
      num('obs', 'Observed rotation α', '°', 0.4, { min: -360, max: 360 }),
      pos('l', 'Path length', 'dm', 1, { help: '1 dm = 10 cm' }),
      pos('c', 'Concentration', 'g/mL', 0.05),
      num('pure', 'Specific rotation of pure enantiomer (optional)', '°', 12, { optional: true }),
    ],
    compute({ obs, l, c, pure }) {
      const sr = obs / (l * c);
      const rows = [{ label: 'Specific rotation [α]', value: sr, unit: '°·mL·g⁻¹·dm⁻¹', fmt: 3 }];
      if (pure != null) {
        if (pure === 0) fail('Specific rotation of the pure enantiomer cannot be 0');
        const ee = (sr / pure) * 100;
        if (Math.abs(ee) > 100.5) fail('Observed rotation is larger than that of the pure enantiomer — check the values');
        const e = Math.min(100, Math.abs(ee));
        rows.push(
          { label: 'Enantiomeric excess (optical purity)', value: e, fmt: 'pct' },
          { label: 'Major enantiomer', value: (100 + e) / 2, fmt: 'pct' },
          { label: 'Minor enantiomer', value: (100 - e) / 2, fmt: 'pct' },
          { label: 'Major form', value: e === 0 ? 'Racemic (no excess)' : ee > 0 ? 'Same sign as the reference enantiomer' : 'Opposite enantiomer' },
        );
      }
      return rows;
    },
    formula: '[α] = α_obs / (l·c)  (l in dm, c in g/mL)\nee % = [α]observed / [α]pure × 100;  major = (100 + ee)/2',
  },
  {
    id: 'percent-purity', name: 'Percent purity calculator', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Percent purity of an impure sample, or the mass of impure sample needed to supply a given mass of pure substance.',
    keywords: ['percent purity', 'percentage purity', 'impurity', 'impure sample', 'purity of sample', 'class 11 some basic concepts', 'stoichiometry', 'ncert', 'practical'],
    inputs: [
      sel('mode', 'Calculate', [['purity', 'Percent purity from masses'], ['sample', 'Sample mass needed']]),
      pos('pure', 'Mass of pure substance', 'g', 4.5),
      pos('sample', 'Mass of impure sample', 'g', 5),
      num('pct', 'Purity (sample-needed mode)', '%', 90, { gt: 0, max: 100 }),
    ],
    compute({ mode, pure, sample, pct }) {
      if (mode === 'sample') {
        const need = (pure * 100) / pct;
        return [{ label: 'Impure sample needed', value: need, unit: 'g' }, { label: 'Impurity in it', value: need - pure, unit: 'g' }];
      }
      if (pure > sample) fail('Pure mass cannot exceed the sample mass');
      return [{ label: 'Percent purity', value: (pure / sample) * 100, fmt: 'pct' }, { label: 'Impurity', value: sample - pure, unit: 'g' }, { label: 'Impurity %', value: ((sample - pure) / sample) * 100, fmt: 'pct' }];
    },
    formula: '% purity = mass of pure substance / mass of sample × 100\nSample needed = pure mass × 100 / % purity',
    note: 'For percent error use the physics “Absolute, relative and percentage error” tool.',
  },
  {
    id: 'atom-economy', name: 'Atom economy calculator', type: 'calc', group: 'Mole concept and stoichiometry',
    desc: 'Atom economy of a reaction: molar mass of the desired product ÷ total molar mass of reactants × 100 (auto-balanced).',
    keywords: ['atom economy', 'green chemistry', 'percentage atom economy', 'waste', 'desired product', 'sustainable chemistry'],
    inputs: [
      { id: 'eq', label: 'Equation (balanced automatically)', type: 'text', value: 'CaCO3 = CaO + CO2', required: true, maxLength: 500 },
      { id: 'product', label: 'Desired product', type: 'text', value: 'CaO', required: true, maxLength: 100 },
    ],
    compute({ eq, product }) {
      const { lhs, rhs, coefs, text } = balance(eq);
      const target = product.trim();
      const idx = rhs.findIndex((s) => s.name === target || hillFormula(s.counts) === hillFormula(parseFormula(target).counts));
      if (idx < 0) fail(`"${target.slice(0, 30)}" is not a product in this equation`);
      const mass = (s, c) => c * massOf(s.counts);
      const react = lhs.reduce((a, s, i) => a + mass(s, coefs[i]), 0);
      const want = mass(rhs[idx], coefs[lhs.length + idx]);
      return {
        rows: [
          { label: 'Atom economy', value: (want / react) * 100, fmt: 'pct' },
          { label: 'Balanced equation', value: text },
          { label: 'Mass of desired product', value: want, unit: 'g per reaction', fmt: 3 },
          { label: 'Total mass of reactants', value: react, unit: 'g per reaction', fmt: 3 },
        ],
        table: { head: ['Species', 'Role', 'Coefficient', 'Mass (g)'], rows: [...lhs.map((s, i) => [s.name, 'Reactant', coefs[i], r4(mass(s, coefs[i]))]), ...rhs.map((s, i) => [s.name, i === idx ? 'Desired product' : 'By-product', coefs[lhs.length + i], r4(mass(s, coefs[lhs.length + i]))])] },
      };
    },
    formula: 'Atom economy = (coefficient × M of desired product) / Σ(coefficient × M of reactants) × 100',
    note: 'Addition reactions have 100% atom economy; substitutions and eliminations produce waste by-products.',
  },
  {
    id: 'gas-collected-over-water', name: 'Gas collected over water calculator', type: 'calc', group: 'States of matter',
    desc: 'Correct total pressure for water vapour and calculate dry gas moles from volume and temperature.',
    keywords: ['gas collected over water', 'aqueous vapour pressure correction', 'dry gas pressure', 'dalton law', 'ideal gas equation', 'laboratory gas collection', 'class 11 gases'],
    inputs: [
      pos('ptotal', 'Total pressure', 'kPa', 101.325, { max: 1e6 }),
      num('pwater', 'Water-vapour pressure', 'kPa', 3.169, { min: 0, max: 1e6 }),
      pos('v', 'Collected gas volume', 'L', 0.5, { max: 1e6 }),
      pos('t', 'Temperature', 'K', 298.15, { max: 1e5 }),
      num('mm', 'Molar mass of dry gas (optional)', 'g/mol', null, { optional: true, gt: 0, max: 1e6 }),
    ],
    compute({ ptotal, pwater, v, t, mm }) {
      const pdry = ptotal - pwater;
      if (!(pdry > 0)) fail('Water-vapour pressure must be less than the total pressure');
      const mol = (pdry * v) / (R * t);
      return [
        { label: 'Dry gas pressure', value: pdry, unit: 'kPa' },
        { label: 'Amount of dry gas', value: mol, unit: 'mol', fmt: 'sci' },
        { label: 'Dry gas volume at STP', value: mol * 22.41396954, unit: 'L' },
        mm != null ? { label: 'Mass of dry gas', value: mol * mm, unit: 'g' } : null,
      ];
    },
    formula: 'Pdry = Ptotal − PH₂O; n = PdryV / RT, with R = 8.314462618 kPa·L·mol⁻¹·K⁻¹.',
    note: 'Enter the water-vapour pressure for the experiment temperature; the dry gas is treated as ideal.',
  },
];
