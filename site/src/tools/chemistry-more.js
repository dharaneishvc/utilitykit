import { fail } from '../core/kit.js';
import { N, I, S, TA } from '../lib/inputs.js';
import { CATIONS, ANIONS, CATION_BY_ID, ANION_BY_ID, crissCross, ionRows, chargeText } from '../lib/chemistry-ions.js';
import { SHELL_NAMES, atomInfo } from '../lib/chemistry-shells.js';
import { SERIES, SERIES_BY_ID, MAX_CARBONS, ALKANE_ISOMERS, member } from '../lib/chemistry-organic.js';
import { METALS, displacement, seriesRows } from '../lib/chemistry-reactivity.js';
import { mixStrong } from '../lib/chemistry-mixing.js';
import { parseRows, initialRates, concentrationTime, halfLives, kUnit, rateLaw } from '../lib/chemistry-order.js';
import { NAMED_REACTIONS } from '../lib/chemistry-named-reactions.js';
import { SALT_ANALYSIS } from '../lib/chemistry-salt-analysis.js';

const ionOption = (i) => [i.id, `${i.sym}${chargeText(i.charge)} (${i.name})`];
const metalOption = (m) => [m.symbol, `${m.name} (${m.symbol})`];
const kindSelect = (id, label, value) => S(id, label, [['acid', 'Strong acid'], ['base', 'Strong base']], value);
const fittedText = (m) => `fitted ${Number(m.toFixed(3))}`;

// One result per data method of reaction-order-from-data.
const ratesResult = (data, time) => {
  const rows = parseRows(data, [2, 3, 4], 'the concentration of each reactant, then the rate (2 to 4 numbers, such as "0.1, 0.2, 0.004")');
  const x = initialRates(rows);
  return {
    rows: [
      { label: 'Rate law', value: rateLaw(x.names, x.orders) },
      ...x.names.map((n, j) => ({ label: `Order in [${n}]`, value: x.orders[j], hint: fittedText(x.fitted[j]) })),
      { label: 'Overall order', value: x.overall },
      { label: 'Rate constant k', value: x.k, unit: kUnit(x.overall, time) },
      { label: 'Largest deviation from the data', value: x.deviation, fmt: 'pct', hint: 'worst gap between the rate law and a measured rate' },
    ],
    table: {
      head: ['Expt', ...x.names.map((n) => `[${n}]`), 'Rate', 'Rate from the law', 'k from this experiment'],
      rows: rows.map((r, i) => [i + 1, ...r, x.predicted[i], x.ks[i]]),
      caption: 'Working: k = rate ÷ ([A]ᵐ[B]ⁿ[C]ᵖ) for each experiment',
    },
    note: x.fitted.some((m, j) => Math.abs(m - x.orders[j]) > 0.15) ? 'A fitted order is not close to a multiple of 0.5: the data may carry experimental error or follow a more complex rate law.' : undefined,
  };
};

const timeResult = (data, time) => {
  const rows = parseRows(data, [2], 'two numbers: the time and the concentration, such as "20, 0.45"');
  const { fits, best, a0, halfLife } = concentrationTime(rows);
  return {
    rows: [
      { label: 'Order of reaction (best fit)', value: best.order, hint: `the straightest line is ${best.label}` },
      { label: 'Rate law', value: rateLaw(['A'], [best.order]) },
      { label: 'Rate constant k', value: best.rate, unit: kUnit(best.order, time) },
      ...fits.map((f) => ({ label: `r² of ${f.label}`, value: f.r2, fmt: 5, hint: `${['zero', 'first', 'second'][f.order]} order` })),
      { label: 'Half-life at the first [A]', value: halfLife, unit: time, hint: `[A] = ${a0} mol/L` },
    ],
    table: { head: ['t', '[A]', 'ln [A]', '1/[A]'], rows: rows.map(([t, a]) => [t, a, Math.log(a), 1 / a]), caption: 'Values used for the three straight-line tests' },
  };
};

const halfResult = (data, time) => {
  const rows = parseRows(data, [2], 'two numbers: the starting concentration and its half-life, such as "0.5, 25"');
  const x = halfLives(rows);
  return {
    rows: [
      { label: 'Order of reaction', value: x.order, hint: `${fittedText(x.fitted)}, rounded to the nearest 0.5` },
      { label: 'Rate law', value: rateLaw(['A'], [x.order]) },
      { label: 'Rate constant k', value: x.k, unit: kUnit(x.order, time) },
      { label: 'Largest deviation from the data', value: x.deviation, fmt: 'pct', hint: 'worst gap between the predicted and measured half-life' },
    ],
    table: { head: ['[A]₀', 't½', 'k from this row'], rows: rows.map(([a, t], i) => [a, t, x.ks[i]]), caption: 'Working: k from t½ = (2ⁿ⁻¹ − 1) ÷ ((n − 1) k [A]₀ⁿ⁻¹)' },
  };
};

export default [
  // ---------- Bonding and molecular structure ----------
  {
    id: 'ionic-formula-builder', name: 'Ionic formula writer (criss-cross method)', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'Pick a positive and a negative ion to get the compound formula and name by the criss-cross method, with a valency table.',
    keywords: ['valency table', 'valancy chart', 'criss cross method', 'write chemical formula', 'formula of aluminium sulphate', 'polyatomic ions list', 'radicals table', 'cation and anion list', 'chemical formula writer', 'class 9 chemistry formulae', 'ionic compound formula', 'sanyojakta'],
    inputs: [
      S('cation', 'Positive ion (cation)', CATIONS.map(ionOption), 'Al'),
      S('anion', 'Negative ion (anion)', ANIONS.map(ionOption), 'SO4'),
    ],
    compute({ cation, anion }) {
      const c = CATION_BY_ID[cation];
      const a = ANION_BY_ID[anion];
      const x = crissCross(c, a);
      return {
        rows: [
          { label: 'Formula', value: x.text },
          { label: 'Name', value: x.name },
          { label: 'Criss-cross working', value: x.working },
          { label: 'Charge check', value: x.check },
          { label: 'Ion ratio', value: `${x.nc} : ${x.na}`, hint: `${c.sym}${chargeText(c.charge)} : ${a.sym}${chargeText(a.charge)}` },
          { label: 'Formula unit mass', value: x.mass, unit: 'u' },
        ],
        table: { head: ['Ion', 'Name', 'Charge', 'Valency', 'Example compound'], rows: ionRows(), caption: 'Valency table of 41 common ions' },
      };
    },
    formula: 'Criss-cross: the cation gets the numerical charge of the anion as its subscript, and the anion gets the charge of the cation.\nDivide both subscripts by their common factor; put a group of atoms (polyatomic ion) in brackets when its count is above 1.\nCharge check: (cation count × charge) + (anion count × charge) = 0.',
    note: 'The rule gives the formula of the neutral combination; it does not say whether the compound is stable or soluble (CuI₂, for example, does not exist). Formula mass uses whole-number textbook masses (Cl = 35.5, Cu = 63.5).',
  },

  // ---------- Atomic structure ----------
  {
    id: 'atomic-structure-shells-valency', name: 'Atomic structure: protons, neutrons, shells and valency', type: 'calc', group: 'Atomic structure',
    desc: 'Protons, neutrons, electrons, K-L-M shell distribution, valency and ion charge from the atomic number and mass number.',
    keywords: ['structure of atom class 9', 'number of protons neutrons electrons', 'bohr bury scheme', 'electronic configuration 2 8 8', 'valency of element', 'atomic number and mass number', 'isotopes and isobars', 'shell distribution', 'valence electrons', 'k l m n shells', 'parmanu sanrachna'],
    inputs: [
      I('z', 'Atomic number Z', 17, { min: 1, max: 36 }),
      I('a', 'Mass number A (optional)', null, { optional: true, min: 1, max: 300, help: 'Blank uses the atomic mass rounded to a whole number' }),
      I('q', 'Ion charge', 0, { min: -4, max: 4, help: '0 for the atom, −1 for Cl⁻, +1 for Na⁺' }),
    ],
    compute({ z, a, q }) {
      if (a != null && a < z) fail(`The mass number cannot be less than the atomic number (${z})`);
      const x = atomInfo(z, a, q);
      if (x.electrons < 0) fail(`A charge of +${q} removes ${q} electrons, but ${x.name} has only ${z}`);
      const signed = q > 0 ? `+${q}` : `−${-q}`;
      const columns = Math.max(x.shells.length, 1);
      return {
        rows: [
          { label: 'Element', value: `${x.name} (${x.symbol})`, hint: `Z = ${z}` },
          { label: 'Protons', value: z },
          { label: 'Neutrons', value: x.neutrons, hint: `A − Z = ${x.mass} − ${z}` },
          { label: 'Electrons', value: x.electrons, hint: q ? `Z − charge = ${z} − (${signed})` : 'equal to the protons in an atom' },
          { label: q ? 'Electron distribution of the ion' : 'Electron distribution', value: x.shells.length ? x.shells.join(', ') : 'no electrons', hint: 'K, L, M, N shells' },
          { label: 'Valence electrons', value: x.valence, hint: 'outermost shell of the atom' },
          { label: 'Valency', value: x.valency },
          { label: 'Group and period', value: `Group ${x.group}, period ${x.period}` },
          { label: 'Type', value: x.kind },
          { label: 'Ion formed', value: x.ion },
          { label: 'Outer shell', value: x.status },
          { label: 'Isotope notation', value: x.notation, hint: a == null ? `A = ${x.mass}, the atomic mass rounded` : `A = ${x.mass}` },
        ],
        table: {
          head: ['Shell', 'Maximum 2n²', 'Electrons present'],
          caption: q ? `Shells of the ion (${signed})` : 'Shells of the atom',
          rows: Array.from({ length: columns }, (_, k) => [`${SHELL_NAMES[k]} (n = ${k + 1})`, 2 * (k + 1) ** 2, x.shells[k] ?? 0]),
        },
      };
    },
    formula: 'Bohr–Bury scheme: shells fill in the order K, L, M, N; a shell holds at most 2n² electrons, the outermost at most 8 and the one inside it at most 18.\nNeutrons = A − Z;  electrons = Z − charge.\nValency = valence electrons if 4 or fewer, otherwise 8 − valence electrons; 0 for noble gases.',
    note: 'Z = 1 to 20 follow the NCERT table (calcium is 2, 8, 8, 2). Z = 21 to 36 come from subshell filling and are beyond Class 9; their valency is variable. A blank mass number is the atomic mass rounded to a whole number, which may differ from the commonest isotope.',
  },

  // ---------- Organic chemistry ----------
  {
    id: 'homologous-series-builder', name: 'Homologous series builder', type: 'calc', group: 'Organic chemistry',
    desc: 'Names, molecular and condensed formulas, molar mass and isomer count for alkanes, alkenes, alkynes, alcohols and acids.',
    keywords: ['homologous series', 'alkane alkene alkyne formula', 'general formula of alkane', 'organic chemistry class 10', 'names of alkanes', 'carbon compounds class 10', 'iupac names carbon chain', 'structural isomers of butane', 'carbon and its compounds', 'sama jaat shreni'],
    inputs: [
      S('series', 'Series', SERIES.map((s) => [s.id, s.label])),
      I('n', 'Carbon atoms n', 4, { min: 1, max: MAX_CARBONS, help: 'At least 2 for alkenes and alkynes, 3 for ketones' }),
    ],
    compute({ series, n }) {
      const s = SERIES_BY_ID[series];
      if (n < s.min) fail(`${s.label} needs at least ${s.min} carbon atoms`);
      const m = member(s, n);
      const last = Math.max(s.min + 9, n);
      return {
        rows: [
          { label: 'Name', value: m.name },
          { label: 'General formula', value: s.general },
          { label: 'Molecular formula', value: m.formula },
          { label: 'Condensed formula', value: m.condensed, hint: m.full ? `straight chain, as ${m.full}` : 'straight chain' },
          { label: 'Molar mass', value: m.mass, unit: 'g/mol' },
          { label: 'State at room temperature', value: m.state },
          s.id === 'alkane' ? { label: 'Structural isomers', value: ALKANE_ISOMERS[n - 1], fmt: 'int', hint: 'chain isomers of this alkane' } : null,
          { label: 'Difference between members', value: 'CH₂ = 14 u' },
        ],
        table: {
          head: ['n', 'Name', 'Molecular formula', 'Condensed formula', 'Molar mass (g/mol)'],
          caption: `${s.label} series`,
          rows: Array.from({ length: last - s.min + 1 }, (_, i) => {
            const x = member(s, s.min + i);
            return [s.min + i, x.name, x.formula, x.condensed, x.mass];
          }),
        },
      };
    },
    formula: 'Alkane CₙH₂ₙ₊₂, alkene CₙH₂ₙ, alkyne CₙH₂ₙ₋₂, alcohol CₙH₂ₙ₊₁OH, aldehyde and ketone CₙH₂ₙO, acid CₙH₂ₙO₂, chloroalkane CₙH₂ₙ₊₁Cl, alkyl CₙH₂ₙ₊₁.\nStems: meth, eth, prop, but, pent, hex, hept, oct, non, dec, undec, dodec …\nSuccessive members differ by CH₂ (14 u). Masses: C = 12, H = 1, O = 16, Cl = 35.5.',
    note: 'Straight-chain members only, with the group at carbon 1 (carbon 2 for ketones). States are the usual textbook trend near room temperature and are approximate close to a boundary. Isomer counts are structural isomers of the alkane, without stereoisomers.',
  },

  // ---------- Chemical kinetics ----------
  {
    id: 'reaction-order-from-data', name: 'Order of reaction from experimental data', type: 'calc', group: 'Chemical kinetics',
    desc: 'Orders and rate constant from initial-rate experiments, or the order from concentration–time data by comparing linear plots.',
    keywords: ['order of reaction', 'method of initial rates', 'rate law from data', 'determine rate constant', 'reaction order from experiments', 'graphical method kinetics', 'zero first second order plot', 'chemical kinetics numericals', 'half life method order', 'JEE kinetics', 'abhikriya ki koti'],
    inputs: [
      S('method', 'Data given as', [['rates', 'Initial rates (up to 3 reactants)'], ['time', 'Concentration vs time (one reactant)'], ['half', 'Half-lives at different initial concentrations']]),
      TA('data', 'Data, one experiment per line', '0.1, 0.1, 0.002\n0.2, 0.1, 0.008\n0.1, 0.2, 0.004', {
        maxLength: 3000, placeholder: '[A], [B], rate   or   t, [A]   or   [A]₀, t½',
        help: 'Initial rates: [A], [B], [C], rate (leave out unused reactants). Concentration vs time: t, [A]. Half-lives: [A]₀, t½. Concentrations in mol/L.',
      }),
      S('tunit', 'Time unit in the data', [['s', 'seconds (s)'], ['min', 'minutes (min)'], ['h', 'hours (h)'], ['day', 'days'], ['year', 'years']]),
    ],
    compute: ({ method, data, tunit }) => ({ rates: ratesResult, time: timeResult, half: halfResult })[method](data, tunit),
    formula: 'Initial rates: ln r = ln k + m ln[A] + n ln[B] + p ln[C] by least squares; orders are rounded to the nearest 0.5 and k is the mean of r ÷ ([A]ᵐ[B]ⁿ[C]ᵖ). Unit of k: (mol L⁻¹)^(1 − order) time⁻¹.\nConcentration vs time: zero order [A] = [A]₀ − kt, first order ln[A] = ln[A]₀ − kt, second order 1/[A] = 1/[A]₀ + kt; the straightest line (highest r²) gives the order.\nHalf-lives: t½ ∝ [A]₀^(1 − n), so n = 1 + ln(t₁/t₂) ÷ ln(a₂/a₁).',
    note: 'Initial rates need at least one more experiment than reactants, with every concentration changed (ideally one at a time). Experimental orders can be fractional, so the rounding to half-integers is only a suggestion; check the largest deviation. For forward calculations use the rate law and integrated rate law calculators.',
  },

  // ---------- Acids and bases ----------
  {
    id: 'ph-strong-acid-base-mixing', name: 'Strong acid and base pH after mixing or dilution', type: 'calc', group: 'Acids and bases',
    desc: 'pH after diluting or mixing strong acids and bases, including neutralisation, H₂SO₄, Ba(OH)₂ and very dilute solutions such as 10⁻⁸ M HCl.',
    keywords: ['pH of mixture', 'mixing acid and base', 'neutralisation pH', 'pH after dilution', 'pH of 10^-8 M HCl', 'H2SO4 pH', 'Ba(OH)2 pH', 'strong acid strong base', 'ionic equilibrium numericals', 'pH of two acids mixed', 'amlata ksharta'],
    inputs: [
      kindSelect('kind1', 'Solution 1', 'acid'),
      N('c1', 'Concentration of solution 1', 0.1, { unit: 'mol/L', gt: 0, max: 20 }),
      I('n1', 'H⁺ or OH⁻ per formula unit (solution 1)', 1, { min: 1, max: 3, help: 'HCl and NaOH 1; H₂SO₄ and Ba(OH)₂ 2' }),
      N('v1', 'Volume of solution 1', 100, { unit: 'mL', gt: 0, max: 1e6 }),
      kindSelect('kind2', 'Solution 2', 'base'),
      N('c2', 'Concentration of solution 2', 0.1, { unit: 'mol/L', min: 0, max: 20, help: 'A concentration of 0 makes solution 2 plain water' }),
      I('n2', 'H⁺ or OH⁻ per formula unit (solution 2)', 1, { min: 1, max: 3 }),
      N('v2', 'Volume of solution 2', 50, { unit: 'mL', min: 0, max: 1e6, help: 'Set 0 to leave solution 2 out (plain dilution with the water below)' }),
      N('water', 'Water added', 0, { unit: 'mL', min: 0, max: 1e6 }),
      N('pkw', 'pKw of water', 14, { min: 12, max: 15, help: '14 at 25 °C, 13.6 at 37 °C' }),
    ],
    compute({ kind1, c1, n1, v1, kind2, c2, n2, v2, water, pkw }) {
      const m = mixStrong([{ acid: kind1 === 'acid', n: n1, c: c1, v: v1 }, { acid: kind2 === 'acid', n: n2, c: c2, v: v2 }], water, pkw);
      const mid = pkw / 2;
      const nature = Math.abs(m.ph - mid) < 0.005 ? 'Neutral' : m.ph < mid ? 'Acidic' : 'Basic (alkaline)';
      const tiny = Math.abs(m.conc) < 1e-6;
      return {
        rows: [
          { label: 'pH', value: m.ph, fmt: 2 },
          { label: 'pOH', value: m.poh, fmt: 2 },
          { label: '[H⁺]', value: m.h, unit: 'mol/L', fmt: 'sci' },
          { label: '[OH⁻]', value: m.oh, unit: 'mol/L', fmt: 'sci' },
          { label: 'H⁺ supplied', value: m.acid, unit: 'mmol', hint: 'Σ n × c × V over the acids' },
          { label: 'OH⁻ supplied', value: m.base, unit: 'mmol', hint: 'Σ n × c × V over the bases' },
          m.exact ? { label: 'Excess', value: 'None: exactly neutralised' } : { label: m.net > 0 ? 'Excess H⁺' : 'Excess OH⁻', value: Math.abs(m.net), unit: 'mmol' },
          m.exact ? null : { label: 'Concentration of the excess', value: Math.abs(m.conc), unit: 'mol/L', fmt: 'sci', hint: 'excess ÷ total volume' },
          { label: 'Total volume', value: m.volume, unit: 'mL' },
          { label: 'Nature', value: nature },
        ],
        note: m.exact ? `An exactly neutralised strong acid and base give pH = pKw ÷ 2 = ${mid}.`
          : tiny ? 'The net concentration is below 10⁻⁶ M, so the ionisation of water cannot be ignored: the exact quadratic is used (10⁻⁸ M HCl gives pH 6.98, not 8).' : undefined,
      };
    },
    formula: 'mmol H⁺ = Σ n·c·V over the acids; mmol OH⁻ = Σ n·c·V over the bases.\nNet C = (mmol H⁺ − mmol OH⁻) ÷ (V₁ + V₂ + water), volumes additive.\nExact: [H⁺] = (C + √(C² + 4Kw)) ÷ 2 with Kw = 10^(−pKw); pH = −log₁₀[H⁺], pOH = pKw − pH.',
    note: 'Ideal solutions (activities ignored). Every acid and base is taken as fully dissociated, including the second step of H₂SO₄, which is only approximate in dilute solution. For weak acids and buffers use the weak acid or base pH and buffer pH calculators.',
  },

  // ---------- Inorganic chemistry ----------
  {
    id: 'reactivity-series-displacement', name: 'Reactivity series and displacement reactions', type: 'calc', group: 'Inorganic chemistry',
    desc: 'Check whether a metal displaces another from its salt solution, with the reactivity series, water and acid behaviour and extraction method.',
    keywords: ['reactivity series of metals', 'displacement reaction', 'which metal displaces copper', 'activity series', 'class 10 metals and non-metals', 'reaction of metals with water', 'reaction of metals with dilute acid', 'extraction of metals', 'zinc and copper sulphate', 'kriyasheelta shreni'],
    inputs: [
      S('metal', 'Metal added', METALS.map(metalOption), 'Zn'),
      S('salt', 'Metal in the salt solution', METALS.map(metalOption), 'Cu'),
      S('anion', 'Salt of the solution', [['SO4', 'Sulphate'], ['Cl', 'Chloride'], ['NO3', 'Nitrate']]),
    ],
    compute({ metal, salt, anion }) {
      const d = displacement(metal, salt, anion);
      return {
        rows: [
          { label: 'Reaction occurs?', value: d.verdict, hint: d.reason },
          { label: 'Symbol equation', value: d.equation },
          { label: 'Word equation', value: d.word },
          { label: 'Observation', value: d.observation },
          d.water ? { label: 'Reaction with water', value: d.water } : null,
          { label: 'Position in the series', value: d.order },
          ...d.cautions.map((c) => ({ label: 'Caution', value: c })),
        ],
        table: {
          head: ['Rank', 'Metal', 'Symbol', 'Cold water', 'Steam', 'Dilute acid (HCl, H₂SO₄)', 'Usual extraction'],
          rows: seriesRows(),
          caption: 'Reactivity series, most reactive first',
        },
      };
    },
    formula: 'A more reactive metal displaces a less reactive one from the solution of its salt: A + BX → AX + B.\nSeries: K > Na > Ca > Mg > Al > Zn > Fe > Pb > (H) > Cu > Hg > Ag > Au.\nA metal above hydrogen releases H₂ from dilute acids. K, Na and Ca react with the water of the solution first.',
    note: 'Textbook reactivity order at room temperature; real behaviour also depends on concentration and surface coatings such as the oxide layer on aluminium. Do not try K, Na or Ca in a school lab, and handle lead, mercury and silver salts only as a teacher directs (toxic or staining); NCERT activities use copper, zinc, iron and aluminium sulphates.',
  },

  // ---------- Reference tables ----------
  {
    id: 'organic-named-reactions-table', name: 'Named organic reactions', type: 'table', group: 'Organic chemistry',
    desc: 'Named organic reactions and tests with reactant, reagent, conditions, product and type: Wurtz, Sandmeyer, Cannizzaro, aldol and more.',
    keywords: ['named reactions', 'organic name reactions', 'wurtz reaction', 'sandmeyer reaction', 'cannizzaro reaction', 'aldol condensation', 'clemmensen reduction', 'wolff kishner', 'reimer tiemann', 'gabriel phthalimide', 'class 12 organic chemistry', 'jee organic'],
    head: ['Reaction', 'Reactant', 'Reagent and conditions', 'Product', 'Type or note'],
    rows: NAMED_REACTIONS,
    note: 'General textbook forms; real conditions, solvents and yields vary. R is an alkyl group, Ar an aryl group and X a halogen; 1°, 2° and 3° mean primary, secondary and tertiary. Some entries are tests (Lucas, Baeyer, Tollens, Fehling, Hinsberg, carbylamine, iodoform) rather than preparations. Filter by a name, a reagent or a functional group.',
  },
  {
    id: 'salt-analysis-chart', name: 'Qualitative analysis chart: anions, cations and functional groups', type: 'table', group: 'Analytical chemistry',
    desc: 'Dry and wet tests for common anions and cations, group reagents, flame tests and organic functional-group tests with observations.',
    keywords: ['salt analysis', 'qualitative analysis chart', 'cation tests', 'anion tests', 'group reagent', 'flame test colours', 'brown ring test', 'confirmatory test', 'functional group tests', 'tollens fehling test', 'chemistry practical viva', 'lavan vishleshan'],
    head: ['Species or group', 'Category', 'Test or reagent', 'Observation', 'Inference or reaction'],
    rows: SALT_ANALYSIS,
    note: 'Educational summary of classical wet tests, following the NCERT scheme with cation groups 0 to VI. Follow the lab manual and your teacher for safety: H₂S, concentrated acids, and lead, barium, chromium and mercury compounds are hazardous. Boards differ on which ions are included, and real observations depend on concentration and on other ions present. Filter by an ion, a reagent or a colour.',
  },
];
