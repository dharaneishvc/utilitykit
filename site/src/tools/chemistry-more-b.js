import { fail } from '../core/kit.js';
import { N, S } from '../lib/inputs.js';
import { liebig, oxygenByDifference, dumas, kjeldahl, carius, empirical, ratioSteps, ratioText } from '../lib/chemistry-organic-analysis.js';
import { ACIDS, proximate, netTitre, backTitre, acidityPercent, dornic, acidValue, ffaAsOleic, saponificationValue, iodineValue, peroxideValue } from '../lib/chemistry-food-analysis.js';
import { COMMON_CHEMICALS } from '../lib/chemistry-common-chemicals.js';
import { ACID_BASE_ROWS } from '../lib/chemistry-indicators.js';

const sig = (x, digits = 4) => +x.toPrecision(digits);
const WORKING = ['Step', 'Working', 'Result'];

// ---------- organic-elemental-analysis ----------

const overHundred = (percent, name) => {
  if (percent > 100) fail(`The ${name} found is more than 100% of the sample: check the masses and the sample weight`);
};

function liebigResult({ mass, co2, h2o, others }) {
  const x = liebig(mass, co2, h2o);
  if (x.c + x.h === 0) fail('No carbon or hydrogen was found: enter the masses of CO₂ and H₂O collected');
  const o = oxygenByDifference(x.c, x.h, others ?? 0);
  const percents = { C: x.c, H: x.h, O: o };
  const e = empirical(percents);
  return {
    rows: [
      { label: 'Carbon (C)', value: sig(x.c), fmt: 'pct' },
      { label: 'Hydrogen (H)', value: sig(x.h), fmt: 'pct' },
      { label: 'Oxygen by difference', value: sig(o), fmt: 'pct', hint: `100 − %C − %H${others ? ' − other elements' : ''}` },
      { label: `Simplest mole ratio ${e.elements.join(' : ')}`, value: ratioText(e.counts ?? e.ratio), hint: e.formula ? 'moles per 100 g, divided by the smallest' : 'not close to whole numbers: check the data' },
      e.formula && { label: 'Empirical formula', value: e.formula },
      e.formula && { label: 'Empirical formula mass', value: e.mass, unit: 'u' },
    ],
    table: {
      head: WORKING,
      rows: [...x.steps, ['Oxygen by difference', `100 − ${sig(x.c)} − ${sig(x.h)} − ${sig(others ?? 0)}`, `${sig(o)}%`], ...ratioSteps(percents, e)],
      caption: 'Working',
    },
    note: others ? 'The ratio covers C, H and O only; the other elements you entered are left out of it.' : 'Oxygen by difference is reliable only when no other element is present, or when the others are entered above.',
  };
}

function dumasResult({ mass, n2vol, tk, pmm, aq }) {
  if ((tk == null) !== (pmm == null)) fail('Enter both the temperature and the pressure of the nitrogen, or leave both blank when the volume is already at STP');
  const gas = tk == null ? null : { t: tk, p: pmm, aq: aq ?? 0 };
  if (gas && gas.p <= gas.aq) fail('The pressure must be greater than the aqueous tension');
  const x = dumas(mass, n2vol, gas);
  overHundred(x.n, 'nitrogen');
  return {
    rows: [
      { label: 'Nitrogen (N)', value: sig(x.n), fmt: 'pct' },
      { label: 'Volume of N₂ at STP', value: sig(x.stp), unit: 'mL' },
      { label: 'Nitrogen in the sample', value: sig(x.nMass), unit: 'g' },
    ],
    table: { head: WORKING, rows: x.steps, caption: 'Working' },
  };
}

function kjeldahlResult({ mass, acidN, acidV }) {
  const x = kjeldahl(mass, acidN, acidV);
  overHundred(x.n, 'nitrogen');
  return {
    rows: [
      { label: 'Nitrogen (N)', value: sig(x.n), fmt: 'pct' },
      { label: 'Acid neutralised by the ammonia', value: sig(x.meq), unit: 'milli-equivalents', hint: 'normality × volume' },
      { label: 'Nitrogen in the sample', value: sig(x.nMass), unit: 'g' },
    ],
    table: { head: WORKING, rows: x.steps, caption: 'Working' },
  };
}

const PRECIPITATE_OF = {
  halogen: ({ halide, agx }) => [halide, agx],
  sulphur: ({ baso4 }) => ['S', baso4],
  phosphorus: ({ mg2p2o7 }) => ['P', mg2p2o7],
};

function cariusResult(v) {
  const [element, precipitate] = PRECIPITATE_OF[v.method](v);
  const x = carius(v.mass, element, precipitate);
  overHundred(x.percent, x.name.toLowerCase());
  return {
    rows: [
      { label: `${x.name} (${element})`, value: sig(x.percent), fmt: 'pct' },
      { label: `${x.name} in the sample`, value: sig(x.part), unit: 'g' },
    ],
    table: { head: WORKING, rows: x.steps, caption: 'Working' },
  };
}

const ELEMENT_RESULT = { liebig: liebigResult, dumas: dumasResult, kjeldahl: kjeldahlResult, halogen: cariusResult, sulphur: cariusResult, phosphorus: cariusResult };

const GRAMS = { unit: 'g', min: 0, max: 1000 };

// ---------- proximate-analysis-calculator ----------

const BASIS_ROWS = [['Ash', 'ash'], ['Crude fat', 'fat'], ['Crude fibre', 'fibre'], ['Crude protein', 'protein'], ['Nitrogen-free extract (NFE)', 'nfe']];

function proximateResult(v) {
  const p = proximate(v);
  const round = (x) => sig(x, 5);
  return {
    rows: [
      { label: 'Moisture (wet basis)', value: round(p.moisture), fmt: 'pct', hint: '(wet − dried) ÷ wet × 100' },
      { label: 'Dry matter', value: round(p.dryMatter), fmt: 'pct' },
      { label: 'Moisture on a dry basis', value: round(p.moistureDry), fmt: 'pct', hint: 'moisture ÷ dry matter × 100' },
      { label: 'Nitrogen-free extract (carbohydrate by difference)', value: round(p.db.nfe), fmt: 'pct', hint: `dry basis; as-is ${round(p.wet.nfe)}%` },
      { label: 'Energy', value: round(p.kcal), unit: 'kcal per 100 g', hint: '4 × protein + 9 × fat + 4 × NFE, as-is' },
      { label: 'Energy', value: round(p.kj), unit: 'kJ per 100 g' },
    ],
    table: {
      head: ['Component', 'As-is basis (%)', 'Dry basis (%)'],
      rows: [
        ['Moisture', round(p.moisture), '—'],
        ...BASIS_ROWS.map(([label, key]) => [label, round(p.wet[key]), round(p.db[key])]),
        ['Total', 100, 100],
      ],
      caption: 'Composition',
    },
  };
}

// ---------- food-titration-analysis ----------

const ACID_BY_KEY = Object.fromEntries(ACIDS.map(([key, name, eq]) => [key, { name: name.toLowerCase(), eq }]));
const acidChoice = (acid, eq) => (acid === 'custom' ? { name: 'the custom acid', eq } : ACID_BY_KEY[acid]);

const TITRATIONS = {
  acidity({ w, v, b, n, acid, eq }) {
    const net = netTitre(v, b);
    const a = acidChoice(acid, eq);
    return [
      { label: `Titratable acidity as ${a.name}`, value: sig(acidityPercent(net, n, a.eq, w)), fmt: 'pct', hint: 'V × N × equivalent weight ÷ (10 × sample)' },
      { label: 'Acid in the sample', value: sig(net * n * a.eq), unit: 'mg', hint: `${sig(net * n)} milli-equivalents` },
      acid === 'lactic' ? { label: 'Dornic degrees (°D)', value: sig(dornic(net, n, w)), hint: '10 × g lactic acid per litre; the sample must have been measured in mL' } : null,
    ];
  },
  acid({ w, v, b, n }) {
    const net = netTitre(v, b);
    return [
      { label: 'Acid value', value: sig(acidValue(net, n, w)), unit: 'mg KOH/g', hint: '56.1 × V × N ÷ W' },
      { label: 'Free fatty acids (as oleic acid)', value: sig(ffaAsOleic(net, n, w)), fmt: 'pct', hint: '28.2 × V × N ÷ W' },
    ];
  },
  sap({ w, v, b, n, av }) {
    const sv = saponificationValue(backTitre(v, b), n, w);
    if (av != null && av > sv) fail('The acid value cannot be larger than the saponification value, which includes it');
    return [
      { label: 'Saponification value', value: sig(sv), unit: 'mg KOH/g', hint: '56.1 × N × (B − S) ÷ W' },
      av == null ? null : { label: 'Ester value', value: sig(sv - av), unit: 'mg KOH/g', hint: 'saponification value − acid value' },
    ];
  },
  iodine: ({ w, v, b, n }) => [{ label: 'Iodine value (Wijs)', value: sig(iodineValue(backTitre(v, b), n, w)), unit: 'g I₂/100 g', hint: '12.69 × N × (B − S) ÷ W' }],
  peroxide: ({ w, v, b, n }) => [{ label: 'Peroxide value', value: sig(peroxideValue(netTitre(v, b), n, w)), unit: 'meq O₂/kg', hint: '(S − B) × N × 1000 ÷ W' }],
};

export default [
  // ---------- Organic chemistry ----------
  {
    id: 'organic-elemental-analysis', name: 'Elemental analysis of organic compounds', type: 'calc', group: 'Organic chemistry',
    desc: 'Percentage of C, H, N, halogens, S and P from Liebig, Dumas, Kjeldahl and Carius data, with oxygen by difference.',
    keywords: ['dumas method', 'kjeldahl method', 'carius method', 'liebig method', 'percentage of carbon and hydrogen', 'percentage of nitrogen', 'estimation of halogens', 'quantitative analysis of organic compounds', 'class 11 organic numericals', 'elemental analysis', 'goc numericals', 'empirical formula from percentage'],
    inputs: [
      S('method', 'Method', [['liebig', 'Carbon and hydrogen (Liebig)'], ['dumas', 'Nitrogen (Dumas)'], ['kjeldahl', 'Nitrogen (Kjeldahl)'], ['halogen', 'Halogen (Carius, silver halide)'], ['sulphur', 'Sulphur (Carius, BaSO₄)'], ['phosphorus', 'Phosphorus (Carius, Mg₂P₂O₇)']]),
      N('mass', 'Organic compound taken', 0.3, { unit: 'g', gt: 0, max: 1000 }),
      N('co2', 'CO₂ formed (Liebig)', 0.88, GRAMS),
      N('h2o', 'H₂O formed (Liebig)', 0.18, GRAMS),
      N('others', 'Other elements in the compound (Liebig, optional)', null, { unit: '%', optional: true, min: 0, max: 100, help: 'Total percentage of elements other than C, H and O (for example N from a Dumas run); used for oxygen by difference' }),
      N('n2vol', 'N₂ collected (Dumas)', 28, { unit: 'mL', min: 0, max: 1e5, help: 'At STP, or at the temperature and pressure below' }),
      N('tk', 'Temperature of the N₂ (Dumas, optional)', null, { unit: 'K', optional: true, gt: 0, max: 1000, help: 'Leave the temperature, pressure and aqueous tension blank when the volume is already at STP' }),
      N('pmm', 'Atmospheric pressure (Dumas, optional)', null, { unit: 'mm Hg', optional: true, gt: 0, max: 1e4 }),
      N('aq', 'Aqueous tension at that temperature (Dumas, optional)', null, { unit: 'mm Hg', optional: true, min: 0, max: 1000 }),
      N('acidN', 'Normality of the acid (Kjeldahl)', 0.5, { unit: 'N', gt: 0, max: 36 }),
      N('acidV', 'Acid neutralised by the ammonia (Kjeldahl)', 12, { unit: 'mL', min: 0, max: 1e4, help: 'After a back titration: volume of acid taken minus the equivalent volume of alkali used' }),
      S('halide', 'Halogen (Carius)', [['Cl', 'Chlorine (as AgCl)'], ['Br', 'Bromine (as AgBr)'], ['I', 'Iodine (as AgI)']]),
      N('agx', 'Silver halide formed (Carius)', 0.287, GRAMS),
      N('baso4', 'BaSO₄ formed (Carius, sulphur)', 0.466, GRAMS),
      N('mg2p2o7', 'Mg₂P₂O₇ formed (Carius, phosphorus)', 0.222, GRAMS),
    ],
    compute: (v) => ELEMENT_RESULT[v.method](v),
    formula: 'Liebig: %C = 12/44 × (mass of CO₂ ÷ mass of compound) × 100; %H = 2/18 × (mass of H₂O ÷ mass of compound) × 100; %O = 100 − %C − %H − other elements.\nDumas: %N = 28 × V ÷ (22400 × m) × 100, V in mL at STP; V(STP) = V₁ × (p − aqueous tension) × 273 ÷ (760 × T).\nKjeldahl: %N = 1.4 × N × V ÷ m, V = mL of acid of normality N neutralised by the ammonia.\nCarius: %X = (atomic mass of X ÷ molar mass of AgX) × (mass of AgX ÷ m) × 100, with 35.5/143.5, 80/188 and 127/235; %S = 32/233 × (BaSO₄ ÷ m) × 100; %P = 62/222 × (Mg₂P₂O₇ ÷ m) × 100.\nEmpirical formula: divide each % by its atomic mass, divide by the smallest, and multiply by 1 to 4 until every term is within 0.1 of a whole number (1% for large numbers), or by 5 or 6 if every term is within 0.05.',
    note: 'Rounded atomic masses as in NCERT (H 1, C 12, N 14, O 16, P 31, S 32, Cl 35.5, Br 80, I 127). Kjeldahl\'s method fails for nitro, azo and ring-nitrogen compounds such as pyridine, while Dumas\' method suits all nitrogen compounds. Oxygen is found by difference, so it carries every error in the other results.',
  },

  // ---------- Inorganic chemistry ----------
  {
    id: 'common-chemicals-alloys-table', name: 'Common chemicals, salts and alloys', type: 'table', group: 'Inorganic chemistry',
    desc: 'Common names, chemical names, formulas and uses of everyday chemicals, salts, gases and alloys such as baking soda and brass.',
    keywords: ['chemical names and formulas', 'common names of chemicals', 'baking soda formula', 'bleaching powder formula', 'plaster of paris formula', 'washing soda formula', 'alloys and their composition', 'brass bronze steel composition', 'uses of common salts', 'class 10 common salts', 'rasayan ke naam'],
    head: ['Common name', 'Chemical name', 'Formula or composition', 'Kind', 'Main uses'],
    rows: COMMON_CHEMICALS,
    note: 'Alloy compositions are typical textbook values and vary with grade and standard. Kind is acid, base, salt, gas, mineral, oxide, organic, alloy or other: type a kind such as "alloy" or "salt" in the filter box to list only those. Many of these chemicals are hazardous (strong acids and bases, chlorine, hydrogen sulphide, silver nitrate, potassium permanganate), and household products such as bleach and acids must never be mixed.',
  },

  // ---------- Acids and bases ----------
  {
    id: 'acid-base-indicators-ph-table', name: 'Indicator colours and pH of common substances', type: 'table', group: 'Acids and bases',
    desc: 'pH of common substances and the colours of litmus, phenolphthalein, methyl orange, turmeric, universal and natural indicators.',
    keywords: ['ph scale chart', 'ph of common substances', 'acid base indicators', 'litmus colours', 'phenolphthalein colour in base', 'methyl orange colour in acid', 'universal indicator colour chart', 'ph of lemon juice', 'natural indicators turmeric', 'class 10 acids bases and salts', 'acid base suchak'],
    head: ['Item', 'Type', 'pH or range', 'Colour or result in acid', 'Colour or result in base', 'Notes'],
    rows: ACID_BASE_ROWS,
    note: 'Typical values at 25 °C: real samples vary with brand, concentration and temperature, and indicator colours depend on the make. For an indicator the pH column is the range over which its colour changes, and the colour columns are those below and above that range. For a common substance they tell what it does to litmus and universal indicator. Filter by a colour (pink, green) or a name (lemon, litmus).',
  },

  // ---------- Analytical chemistry ----------
  {
    id: 'proximate-analysis-calculator', name: 'Proximate analysis of food and feed', type: 'calc', group: 'Analytical chemistry',
    desc: 'Moisture, ash, fat, crude fibre and protein from lab weights, with carbohydrate by difference, energy and dry-matter basis.',
    keywords: ['proximate analysis calculator', 'moisture content calculation', 'ash content percent', 'crude fat soxhlet calculation', 'crude fibre percent', 'nitrogen free extract', 'carbohydrate by difference', 'dry matter percentage', 'feed analysis calculator', 'weende analysis', 'food analysis practical', 'wet basis dry basis'],
    inputs: [
      N('wet', 'Fresh (wet) sample', 5, { unit: 'g', gt: 0, max: 1e4 }),
      N('dried', 'Weight after drying at 105 °C', 4.52, { unit: 'g', gt: 0, max: 1e4 }),
      N('sdry', 'Dry sample taken for ash', 2, { unit: 'g', gt: 0, max: 1e4 }),
      N('ash', 'Ash left after ignition', 0.085, { unit: 'g', min: 0, max: 1e4 }),
      N('sfat', 'Dry sample taken for fat', 2, { unit: 'g', gt: 0, max: 1e4 }),
      N('fatw', 'Fat extracted (Soxhlet)', 0.14, { unit: 'g', min: 0, max: 1e4 }),
      N('sfib', 'Dry sample taken for crude fibre', 2, { unit: 'g', gt: 0, max: 1e4 }),
      N('fibw', 'Loss on ignition of the fibre residue', 0.11, { unit: 'g', min: 0, max: 1e4, help: 'Weight of the dried fibre residue minus its ash' }),
      N('prot', 'Crude protein of the dry sample', 12.5, { unit: '%', min: 0, max: 100, help: 'From Kjeldahl: % N × 6.25 (or the food-specific factor); see the Kjeldahl nitrogen and crude protein calculator' }),
    ],
    compute: proximateResult,
    formula: 'Moisture % = (wet − dried) ÷ wet × 100; dry matter = 100 − moisture.\nAsh, fat and fibre % (dry basis) = weight ÷ dry sample × 100; protein % (dry basis) as entered.\nNFE % (dry basis) = 100 − (ash + fat + fibre + protein).\nAs-is % = dry-basis % × dry matter ÷ 100; moisture (dry basis) = moisture ÷ dry matter × 100.\nEnergy (kcal per 100 g, as-is) = 4 × protein + 9 × fat + 4 × NFE; 1 kcal = 4.184 kJ.',
    note: 'Educational lab arithmetic after the AOAC methods (moisture 934.01, ash 942.05, fat 920.39, fibre 962.09, protein 981.10); ash, fat, fibre and protein are entered on the dried sample. NFE is found by difference, so it carries the errors of every other result. Energy uses the Atwater general factors and leaves out crude fibre; labels may follow other conventions.',
  },
  {
    id: 'food-titration-analysis', name: 'Titratable acidity and oil values from titration', type: 'calc', group: 'Analytical chemistry',
    desc: 'Titratable acidity and the acid, saponification, iodine and peroxide values of fats and oils from titration volumes.',
    keywords: ['titratable acidity calculator', 'acid value of oil', 'free fatty acid calculation', 'saponification value formula', 'iodine value wijs', 'peroxide value calculation', 'oil analysis practical', 'lactic acid in milk', 'citric acid percent juice', 'food chemistry practical', 'dornic degrees', 'ffa as oleic'],
    inputs: [
      S('mode', 'Determination', [['acidity', 'Titratable acidity'], ['acid', 'Acid value and free fatty acids'], ['sap', 'Saponification value'], ['iodine', 'Iodine value (Wijs)'], ['peroxide', 'Peroxide value']]),
      N('w', 'Sample', 10, { unit: 'g or mL', gt: 0, max: 1e4, help: 'Weight of oil or fat in g; for acidity, grams or millilitres of food' }),
      N('v', 'Titre for the sample', 7.5, { unit: 'mL', min: 0, max: 1000 }),
      N('b', 'Titre for the blank', 0, { unit: 'mL', min: 0, max: 1000, help: 'Leave 0 for acidity and acid value unless a solvent blank was run; for saponification and iodine value the blank titre is the larger one' }),
      N('n', 'Normality of the titrant', 0.1, { unit: 'N', gt: 0, max: 10, help: 'NaOH or KOH for acidity and acid value, HCl for saponification, thiosulphate for iodine and peroxide values' }),
      S('acid', 'Acid for the acidity result', [...ACIDS.map(([key, name, eq]) => [key, `${name} (${eq} g/eq)`]), ['custom', 'Another acid (enter its equivalent weight)']]),
      N('eq', 'Equivalent weight of the other acid', 64.04, { unit: 'g/eq', gt: 0, max: 1000 }),
      N('av', 'Acid value of the same oil (optional)', null, { unit: 'mg KOH/g', optional: true, min: 0, max: 1000, help: 'Gives the ester value in the saponification result' }),
    ],
    compute: (v) => TITRATIONS[v.mode](v),
    formula: 'Titratable acidity % = V × N × equivalent weight ÷ (10 × sample); °Dornic = 10 × V × N × 90.08 ÷ sample (mL).\nAcid value = 56.1 × V × N ÷ W (mg KOH/g); free fatty acids as oleic acid % = 28.2 × V × N ÷ W.\nSaponification value = 56.1 × N × (B − S) ÷ W; ester value = saponification value − acid value.\nIodine value (Wijs) = 12.69 × N × (B − S) ÷ W (g I₂ per 100 g).\nPeroxide value = (S − B) × N × 1000 ÷ W (meq O₂ per kg).\nV or S = sample titre, B = blank titre, N = normality, W = sample.',
    note: 'Educational lab arithmetic only, after AOAC 940.28 and 920.160, IS 548 and ISO 660; follow the standard for the procedure and handle the reagents (alcoholic KOH, Wijs solution, chloroform, glacial acetic acid) as its safety notes require. Acidity is quoted as the acid you choose, and 1 °Dornic is 0.1 g of lactic acid per litre of milk. No limits are shown because they change with the standard.',
  },
];
