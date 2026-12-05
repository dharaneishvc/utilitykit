import { fail, round } from '../core/kit.js';
import { N, I, T, TA, S } from '../lib/inputs.js';
import { molarMass } from '../lib/chemistry-formula.js';
import { elementBySymbol } from '../lib/chemistry-elements.js';
import { calibrate, parseStandards, parseResponses, equationText } from '../lib/chemistry-analytical.js';
import { BUFFERS, bufferRecipe, subscripts, indicatorFor, titrationCurve, STRONG_ACID, STRONG_BASE } from '../lib/chemistry-acidbase.js';
import { crystalField } from '../lib/chemistry-crystal-field.js';
import { ANTOINE, ATM_KPA, MMHG_PER_KPA, antoinePressure, antoineTemperature, clausiusPressure, clausiusTemperature, clausiusEnthalpy } from '../lib/chemistry-vapour.js';

const sig = (x, digits = 5) => +x.toPrecision(digits);

// ---------- Calibration curve ----------
const readingStatus = (x, c) => {
  if (!Number.isFinite(x)) return 'Cannot be read off this fit';
  if (x > c.max) return 'Above the top standard (extrapolated)';
  if (x < c.min) return 'Below the lowest standard (extrapolated)';
  return c.loq != null && x < c.loq ? 'Below the LOQ (imprecise)' : 'Within the standards';
};

// ---------- Buffer recipe ----------
const BUFFER_OPTIONS = [...BUFFERS.map((b) => [b.id, `${b.name} (pKa ${b.pkas.map((p) => p.toFixed(2)).join(', ')})`]), ['custom', 'Custom (enter the pKa)']];

// ---------- Titration curve ----------
const TITRATIONS = [
  ['sa-sb', 'Strong acid + strong base', () => ({ base: false, strong: true, pkas: [STRONG_ACID] })],
  ['wa-sb', 'Weak acid + strong base', (pka) => ({ base: false, pkas: [pka] })],
  ['wb-sa', 'Weak base + strong acid', (pka) => ({ base: true, pkas: [pka] })],
  ['da-sb', 'Diprotic acid + strong base', (pka, pka2) => ({ base: false, pkas: [pka, pka2] })],
  ['sb-sa', 'Strong base + strong acid', () => ({ base: true, strong: true, pkas: [STRONG_BASE] })],
];

const indicatorText = (ph) => {
  const hit = indicatorFor(ph);
  return hit ? `${hit[0]} (pH ${hit[1].toFixed(1)}–${hit[2].toFixed(1)})` : 'None of the four standard indicators fits: use a pH meter';
};

// ---------- Crystal field ----------
const cfseText = (cfse, extraPairs, delta) => {
  const part = cfse === 0 ? '0' : `${cfse < 0 ? '−' : '+'}${Math.abs(cfse)} ${delta}`;
  return extraPairs ? `${part} + ${extraPairs > 1 ? extraPairs : ''}P` : part;
};
const arrows = (orbitals) => orbitals.map((e) => (e === 2 ? '↑↓' : e === 1 ? '↑' : '–')).join('  ');

// ---------- Concentrated reagents ----------
// Typical commercial grade from supplier specifications (assay % w/w, density g/mL at about 20 °C) and equivalents per mole.
const REAGENTS = [
  ['hcl', 'Hydrochloric acid, HCl', 'HCl', 37, 1.18, 1],
  ['hno3', 'Nitric acid, HNO₃', 'HNO3', 70, 1.41, 1],
  ['h2so4', 'Sulfuric acid, H₂SO₄', 'H2SO4', 98, 1.84, 2],
  ['h3po4', 'Phosphoric acid, H₃PO₄', 'H3PO4', 85, 1.685, 3],
  ['acetic', 'Glacial acetic acid, CH₃COOH', 'CH3COOH', 99.7, 1.049, 1],
  ['nh3', 'Ammonia solution, NH₃', 'NH3', 25, 0.91, 1],
  ['hclo4', 'Perchloric acid, HClO₄', 'HClO4', 70, 1.67, 1],
  ['naoh', 'Sodium hydroxide solution, NaOH', 'NaOH', 50, 1.52, 1],
];

// ---------- Vapour pressure ----------
const VAPOUR_MODES = [
  ['antoine-p', 'Antoine: vapour pressure at a temperature'],
  ['antoine-t', 'Antoine: boiling point at a pressure'],
  ['cc-p', 'Clausius–Clapeyron: pressure at a temperature (ΔHvap known)'],
  ['cc-t', 'Clausius–Clapeyron: boiling point at a pressure (ΔHvap known)'],
  ['cc-h', 'Clausius–Clapeyron: ΔHvap from two (T, P) points'],
];
const pressureRows = (kpa, label) => [
  { label, value: sig(kpa), unit: 'kPa' },
  { label: `${label} in mmHg (torr)`, value: sig(kpa * MMHG_PER_KPA), unit: 'mmHg' },
  { label: `${label} in atm`, value: sig(kpa / ATM_KPA), unit: 'atm' },
];
const temperatureRows = (t, label) => [
  { label, value: sig(t, 4), unit: '°C' },
  { label: `${label} in kelvin`, value: sig(t + 273.15, 5), unit: 'K' },
];

// ---------- Kjeldahl ----------
// Jones conversion factors, FAO Food and Nutrition Paper 77 (2003), Table 2.1.
const PROTEIN_FACTORS = [
  ['6.25', '6.25: general (meat, eggs, maize, sorghum, pulses, mixed foods)'],
  ['6.38', '6.38: milk and dairy products'],
  ['5.7', '5.70: wheat flour (endosperm)'],
  ['5.83', '5.83: whole wheat, barley, oats, rye, millets'],
  ['5.95', '5.95: rice'],
  ['5.71', '5.71: soybean'],
  ['5.46', '5.46: groundnut (peanut)'],
  ['custom', 'Custom factor'],
];

export default [
  // ---------- Analytical chemistry ----------
  {
    id: 'calibration-curve', name: 'Calibration curve and unknown concentration', type: 'calc', group: 'Analytical chemistry',
    desc: 'Fit a standard curve, read unknown samples off it and get R², LOD and LOQ for colorimetric and protein assays.',
    keywords: ['standard curve', 'calibration curve', 'bradford assay', 'bca assay', 'protein estimation', 'colorimetry', 'absorbance vs concentration', 'lod loq', 'unknown concentration', 'standard graph', 'bsc practical', 'calibaration curve'],
    inputs: [
      TA('std', 'Standards: concentration, response (one pair per line)', '0, 0.012\n2, 0.118\n4, 0.231\n6, 0.335\n8, 0.452\n10, 0.553', { maxLength: 3000, rows: 7 }),
      S('fit', 'Fit', [['linear', 'Linear: y = m·x + b'], ['origin', 'Linear through the origin: y = m·x'], ['semilog', 'Semi-log: y = m·log₁₀(x) + b'], ['loglog', 'Log–log: log₁₀(y) = m·log₁₀(x) + b']]),
      { id: 'unknown', label: 'Unknown sample responses (optional, one per line)', type: 'textarea', value: '0.287\n0.412\n0.64', maxLength: 2000, rows: 4 },
      N('dilution', 'Dilution factor of the unknowns', 1, { gt: 0, max: 1e6, help: 'Concentrations read from the curve are multiplied by this' }),
      T('unit', 'Concentration unit (label only)', 'µg/mL', { required: false, maxLength: 20 }),
    ],
    compute({ std, fit, unknown, dilution, unit }) {
      const c = calibrate(parseStandards(std), fit);
      const responses = parseResponses(unknown);
      if (responses.length > 100) fail('Enter at most 100 unknown responses');
      const u = unit.trim();
      return {
        rows: [
          { label: 'Calibration equation', value: equationText(fit, c.slope, c.intercept) },
          { label: 'Slope m', value: sig(c.slope) },
          fit === 'origin' ? null : { label: 'Intercept b', value: sig(c.intercept) },
          { label: 'R²', value: sig(c.r2), hint: fit === 'origin' ? 'measured against the mean of y' : undefined },
          { label: 'Residual SD σ', value: sig(c.sd), hint: `from ${c.n} standards` },
          c.lod == null ? null : { label: 'LOD = 3.3σ/m', value: sig(c.lod), unit: u },
          c.loq == null ? null : { label: 'LOQ = 10σ/m', value: sig(c.loq), unit: u },
        ],
        table: responses.length ? {
          head: ['Response', `Concentration${u ? ` (${u})` : ''}`, '× dilution', 'Check'],
          caption: 'Unknown samples',
          rows: responses.map((y) => {
            const x = c.inverse(y);
            const total = x * dilution;
            return [y, Number.isFinite(x) ? sig(x) : '—', Number.isFinite(total) ? sig(total) : '—', readingStatus(x, c)];
          }),
        } : undefined,
      };
    },
    formula: 'Least-squares line y = m·x + b (other fits: x → log₁₀x and/or y → log₁₀y).\nUnknown: x = (y − b) / m, then × dilution factor.\nσ = √(Σ(yᵢ − ŷᵢ)² / (n − 2));  LOD = 3.3σ/m,  LOQ = 10σ/m (ICH Q2(R1)).',
    note: 'Valid only inside the linear range of the assay; LOD and LOQ are estimates and are not given for log fits. For a line through the origin, R² is measured against the mean of y, so it is not inflated. Unknowns outside the standards are extrapolated.',
  },
  {
    id: 'chromatography-metrics', name: 'Chromatography calculator (Rf, k′, α, N, Rs)', type: 'calc', group: 'Analytical chemistry',
    desc: 'Retention factor, selectivity, plate count, HETP, resolution and tailing from retention times, or Rf from distances.',
    keywords: ['hplc resolution', 'plate number', 'retention factor', 'selectivity factor', 'hetp', 'rf value tlc', 'capacity factor', 'theoretical plates', 'chromatography calculator', 'tailing factor', 'column efficiency', 'csir net chemistry'],
    inputs: [
      S('mode', 'Technique', [['hplc', 'HPLC / GC peaks (retention times)'], ['tlc', 'TLC (spot distances)']]),
      N('t0', 'Dead time t₀ (unretained peak)', 1.2, { unit: 'min', gt: 0, max: 1e5 }),
      N('tr1', 'Retention time of peak 1, tR₁', 4.5, { unit: 'min', gt: 0, max: 1e5 }),
      N('tr2', 'Retention time of peak 2, tR₂', 5.4, { unit: 'min', gt: 0, max: 1e5 }),
      N('w1', 'Baseline width of peak 1, W₁', 0.3, { unit: 'min', gt: 0, max: 1e5, help: 'Width between the tangents at the base, in the same unit as the times' }),
      N('w2', 'Baseline width of peak 2, W₂', 0.34, { unit: 'min', gt: 0, max: 1e5 }),
      N('len', 'Column length', 150, { unit: 'mm', gt: 0, max: 1e5 }),
      N('w005', 'Peak width at 5 % height, W₀.₀₅ (optional)', 0.52, { unit: 'min', optional: true, gt: 0, max: 1e5, help: 'For the tailing factor; give it together with f' }),
      N('f', 'Front half-width at 5 % height, f (optional)', 0.2, { unit: 'min', optional: true, gt: 0, max: 1e5, help: 'Distance from the leading edge to the peak maximum, at 5 % height' }),
      N('dspot', 'TLC: distance moved by the spot', 3.2, { unit: 'cm', min: 0, max: 1e5 }),
      N('dfront', 'TLC: distance moved by the solvent front', 8, { unit: 'cm', gt: 0, max: 1e5 }),
    ],
    compute({ mode, t0, tr1, tr2, w1, w2, len, w005, f, dspot, dfront }) {
      if (mode === 'tlc') {
        if (dspot > dfront) fail('The spot cannot move farther than the solvent front');
        const rf = dspot / dfront;
        return [
          { label: 'Rf', value: sig(rf, 4), hint: 'distance of spot ÷ distance of solvent front' },
          { label: 'Assessment', value: rf < 0.2 ? 'Low Rf: on silica gel use a more polar solvent' : rf > 0.8 ? 'High Rf: on silica gel use a less polar solvent' : 'Good range for a separation (0.2–0.8)' },
        ];
      }
      if (!(tr1 > t0 && tr2 > t0)) fail('Both retention times must be longer than the dead time t₀');
      if (!(tr2 > tr1)) fail('Peak 2 must elute after peak 1: swap the two peaks');
      if ((w005 == null) !== (f == null)) fail('Enter both W₀.₀₅ and f to get the tailing factor, or leave both blank');
      const [k1, k2] = [(tr1 - t0) / t0, (tr2 - t0) / t0];
      const [n1, n2] = [16 * (tr1 / w1) ** 2, 16 * (tr2 / w2) ** 2];
      const rs = (2 * (tr2 - tr1)) / (w1 + w2);
      const tailing = w005 == null ? null : w005 / (2 * f);
      return [
        { label: 'Resolution Rs', value: sig(rs, 4), hint: '2(tR₂ − tR₁) / (W₁ + W₂)' },
        { label: 'Separation', value: rs >= 1.5 ? 'Baseline resolved (Rs ≥ 1.5)' : rs >= 1 ? 'Partly resolved (1.0 ≤ Rs < 1.5)' : 'Poorly resolved (Rs < 1.0)' },
        { label: 'Retention factor k′₁', value: sig(k1, 4) },
        { label: 'Retention factor k′₂', value: sig(k2, 4) },
        { label: 'Selectivity α = k′₂/k′₁', value: sig(k2 / k1, 4) },
        { label: 'Plates N₁', value: n1, fmt: 'int', hint: '16 (tR₁ / W₁)²' },
        { label: 'Plates N₂', value: n2, fmt: 'int', hint: '16 (tR₂ / W₂)²' },
        { label: 'HETP of peak 1 (L / N₁)', value: sig((len * 1000) / n1, 4), unit: 'µm' },
        { label: 'HETP of peak 2 (L / N₂)', value: sig((len * 1000) / n2, 4), unit: 'µm' },
        tailing == null ? null : { label: 'Tailing factor T = W₀.₀₅ / 2f', value: sig(tailing, 3), hint: tailing < 0.9 ? 'fronting peak' : tailing <= 1.2 ? 'nearly symmetric' : tailing <= 2 ? 'tailing, within the usual USP limit of 2' : 'excessive tailing (the USP limit is usually 2)' },
      ];
    },
    formula: 'k′ = (tR − t₀) / t₀;  α = k′₂ / k′₁\nN = 16 (tR / W)², with W the baseline width;  HETP = L / N\nRs = 2(tR₂ − tR₁) / (W₁ + W₂);  Rs ≥ 1.5 means baseline separation\nTailing T = W₀.₀₅ / 2f;  TLC: Rf = spot distance / solvent-front distance',
    note: 'Use baseline (tangent) widths and the same time unit for t₀, tR and W. The HPLC/GC fields and the TLC fields are used only in their own mode.',
  },
  {
    id: 'kjeldahl-protein', name: 'Kjeldahl nitrogen and crude protein', type: 'calc', group: 'Analytical chemistry',
    desc: 'Nitrogen and crude protein percentage from Kjeldahl titration volumes, with a food-specific conversion factor.',
    keywords: ['kjeldahl', 'crude protein', 'nitrogen content', 'protein estimation', 'nitrogen to protein factor', '6.25 factor', 'food analysis', 'aoac 981.10', 'feed analysis', 'fssai methods', 'kjeldhal method', 'bsc food technology'],
    inputs: [
      N('w', 'Sample mass', 1, { unit: 'g', gt: 0, max: 1000 }),
      S('receiver', 'Ammonia collected in', [['boric', 'Boric acid (titrate with standard acid)'], ['acid', 'Standard acid (back-titrate with NaOH)']]),
      N('vs', 'Titre for the sample', 12.5, { unit: 'mL', min: 0, max: 1000 }),
      N('vb', 'Titre for the blank', 0.3, { unit: 'mL', min: 0, max: 1000 }),
      N('n', 'Normality of the titrant', 0.1, { unit: 'N', gt: 0, max: 10 }),
      S('factor', 'Nitrogen-to-protein factor', PROTEIN_FACTORS),
      N('custom', 'Custom factor', null, { optional: true, gt: 0, max: 100, help: 'Used only with "Custom factor"' }),
      N('moisture', 'Moisture in the sample (optional)', 10, { unit: '%', optional: true, min: 0, max: 99, help: 'For protein on a dry-matter basis' }),
    ],
    compute({ w, receiver, vs, vb, n, factor, custom, moisture }) {
      const net = receiver === 'boric' ? vs - vb : vb - vs;
      if (net < 0) fail(receiver === 'boric' ? 'The sample titre cannot be smaller than the blank titre' : 'The blank titre cannot be smaller than the sample titre (the sample neutralises acid, so it uses less NaOH)');
      const k = factor === 'custom' ? custom : Number(factor);
      if (k == null) fail('Enter your own conversion factor');
      const mgN = net * n * elementBySymbol('N').mass;
      const pctN = mgN / (10 * w);
      return [
        { label: 'Crude protein', value: sig(pctN * k, 4), fmt: 'pct', hint: `% N × ${k}` },
        { label: 'Nitrogen', value: sig(pctN, 4), fmt: 'pct' },
        moisture == null ? null : { label: 'Crude protein, dry-matter basis', value: sig((pctN * k * 100) / (100 - moisture), 4), fmt: 'pct' },
        { label: 'Nitrogen in the sample', value: sig(mgN, 4), unit: 'mg' },
        { label: 'Net titre', value: sig(net, 4), unit: 'mL', hint: receiver === 'boric' ? 'sample − blank' : 'blank − sample' },
      ];
    },
    formula: '% N = net titre (mL) × N × 14.007 / (10 × sample mass in g), where net titre = sample − blank (boric acid receiver) or blank − sample (back titration)\nCrude protein % = % N × factor;  dry-matter basis = protein × 100 / (100 − moisture %)',
    note: 'Conversion factors are conventions (Jones factors, FAO Food and Nutrition Paper 77, 2003): crude protein includes non-protein nitrogen, so it is only an estimate of true protein. Use the same titrant normality for the sample and the blank.',
  },

  // ---------- Acids and bases ----------
  {
    id: 'buffer-recipe', name: 'Buffer recipe calculator', type: 'calc', group: 'Acids and bases',
    desc: 'Amounts of acid and conjugate-base forms to make a buffer of a chosen pH, strength and volume.',
    keywords: ['buffer preparation', 'phosphate buffer recipe', 'tris buffer', 'hepes buffer', 'acetate buffer', 'citrate buffer', 'henderson hasselbalch', 'buffer capacity', 'pbs buffer', '0.1 m buffer', 'bsc biochemistry practical', 'bufer recipe'],
    inputs: [
      S('system', 'Buffer system', BUFFER_OPTIONS, 'phosphate'),
      N('pka', 'pKa for a custom buffer', null, { optional: true, min: 0, max: 14, help: 'Used only with "Custom"; no masses are given then' }),
      N('ph', 'Target pH', 7.4, { min: 0, max: 14 }),
      N('conc', 'Total buffer concentration', 50, { unit: 'mM', gt: 0, max: 5000, help: 'Acid form + base form' }),
      N('vol', 'Final volume', 1000, { unit: 'mL', gt: 0, max: 100000 }),
    ],
    compute({ system, pka, ph, conc, vol }) {
      const sys = BUFFERS.find((b) => b.id === system);
      if (!sys && pka == null) fail('Enter the pKa for a custom buffer');
      const r = bufferRecipe(sys ?? { pkas: [pka], from: 0, to: 1 }, ph, conc, vol);
      const gap = Math.abs(ph - r.nearest);
      const parts = sys ? [['Acid form', sys.acid, r.acidMmol, 1 - r.base], ['Base form', sys.base, r.baseMmol, r.base]].map(([role, [name, formula], mmol, share]) => {
        const mw = molarMass(formula);
        return { role, name, formula: subscripts(formula), mw, mmol, grams: (mmol * mw) / 1000, share: conc * share };
      }) : [];
      return {
        rows: [
          ...(parts.length
            ? parts.map((x) => ({ label: `${x.role}: ${x.name}`, value: sig(x.grams, 4), unit: 'g', hint: `${x.formula}, ${sig(x.mw, 5)} g/mol, ${sig(x.mmol, 4)} mmol` }))
            : [{ label: 'Acid form', value: sig(r.acidMmol, 4), unit: 'mmol' }, { label: 'Base form', value: sig(r.baseMmol, 4), unit: 'mmol' }]),
          { label: 'Ratio base form : acid form', value: sig(r.ratio, 4) },
          { label: 'Buffer capacity β', value: sig(r.capacity, 3), unit: 'mol L⁻¹ pH⁻¹' },
          { label: 'Buffering range', value: gap <= 1 ? `Good: pH is ${sig(gap, 2)} from the nearest pKa (${r.nearest})` : `Poor: pH is ${sig(gap, 2)} from the nearest pKa (${r.nearest}), outside pKa ± 1` },
        ],
        table: parts.length ? {
          head: ['Form', 'Formula', 'M (g/mol)', 'Amount (mmol)', 'Mass (g)', 'In the buffer (mM)'],
          caption: 'Recipe',
          rows: parts.map((x) => [x.role, x.formula, sig(x.mw, 5), sig(x.mmol, 4), sig(x.grams, 4), sig(x.share, 4)]),
        } : undefined,
      };
    },
    formula: 'pH = pKa + log₁₀([base form] / [acid form]),  base fraction = r / (1 + r),  r = 10^(pH − pKa)\nCitrate, phosphate, carbonate and PIPES use every pKa: the base fraction follows from the mean number of protons lost at the target pH.\nβ = 2.303·C·Ka[H⁺] / (Ka + [H⁺])²  (largest, 0.576·C, at pH = pKa)',
    note: 'Ideal-solution estimate with pKa at 25 °C (sources differ by about 0.1). The real pH shifts with ionic strength, concentration and temperature (Tris falls about 0.03 per °C; phosphate, citrate and carbonate at 50–100 mM read about 0.3 lower). Dissolve both forms in about 80 % of the final volume, check the pH with a calibrated meter, adjust with HCl or NaOH, then make up to volume. Masses are for the forms named: use the mmol for hydrates.',
  },
  {
    id: 'titration-curve', name: 'Titration curve (pH vs volume)', type: 'calc', group: 'Acids and bases',
    desc: 'pH at every titrant volume for strong or weak acid–base titrations, with equivalence pH and a suitable indicator.',
    keywords: ['titration curve', 'ph curve', 'acid base titration', 'equivalence point', 'half equivalence point', 'indicator selection', 'phenolphthalein', 'methyl orange', 'weak acid strong base', 'class 11 practical', 'anumapan', 'titration curev'],
    inputs: [
      S('kind', 'Titration', TITRATIONS.map(([id, label]) => [id, label]), 'wa-sb'),
      N('c0', 'Analyte concentration (in the flask)', 0.1, { unit: 'M', gt: 0, max: 10 }),
      N('v0', 'Analyte volume', 25, { unit: 'mL', gt: 0, max: 1000 }),
      N('ct', 'Titrant concentration (in the burette)', 0.1, { unit: 'M', gt: 0, max: 10 }),
      N('pka', 'pKa of the weak acid', 4.76, { min: 0, max: 14, help: 'For a weak base, the pKa of its conjugate acid BH⁺ (NH₄⁺ 9.25); for a diprotic acid, pKa₁' }),
      N('pka2', 'Second pKa (diprotic acid only)', 9.2, { min: 0, max: 14 }),
      N('step', 'Table step', 2.5, { unit: 'mL', min: 0.1, max: 5, help: 'Widened automatically to keep the table at 50 steps or fewer' }),
    ],
    compute({ kind, c0, v0, ct, pka, pka2, step }) {
      if (kind === 'da-sb' && !(pka2 > pka)) fail('The second pKa must be larger than the first');
      const system = TITRATIONS.find(([id]) => id === kind)[2](pka, pka2);
      const curve = titrationCurve(system, { c0, v0, ct, step });
      const many = curve.points.length > 1;
      const at = (label, i) => (many ? `${label} ${i + 1}` : label);
      return {
        rows: [
          ...curve.points.map((p, i) => ({ label: at('Equivalence volume', i), value: sig(p.volume), unit: 'mL' })),
          { label: 'Starting pH', value: curve.start, fmt: 2 },
          ...curve.points.flatMap((p, i) => [
            system.strong ? null : { label: at('pH at half-equivalence', i), value: p.half, fmt: 2, hint: `about pKa${many ? '₁₂'[i] : ''} for a weak acid that is not too dilute` },
            { label: at('pH at equivalence', i), value: p.ph, fmt: 2, hint: `jumps from ${p.jump[0].toFixed(2)} to ${p.jump[1].toFixed(2)} within ±0.1 % of the end point` },
            { label: at('Suggested indicator', i), value: indicatorText(p.ph) },
          ]),
        ],
        table: { head: ['Titrant added (mL)', 'pH', 'Stage'], caption: 'Titration curve', rows: curve.rows.map(([v, p, stage]) => [round(v, 3), round(p, 2), stage]) },
        note: many && pka2 - pka < 3 ? 'The two pKa values are close, so the first equivalence point is not sharp and the two stages blur together.' : undefined,
      };
    },
    formula: 'Charge balance at every point: [Na⁺] + [H⁺] = [OH⁻] + Σ(charge × species), with α-fractions of the acid, solved for pH by bisection.\nEquivalence volume = c₀V₀ / cₜ (× 2 for the second step of a diprotic acid); half-equivalence: pH ≈ pKa.\nIndicator: the one whose colour-change range contains the equivalence pH.',
    note: 'Ideal-dilute treatment with pKw = 14 (25 °C): real curves shift slightly with ionic strength and dissolved CO₂. Indicators considered: methyl orange 3.1–4.4, methyl red 4.4–6.2, bromothymol blue 6.0–7.6, phenolphthalein 8.2–10.0. For a diprotic acid, pKa₂ must exceed pKa₁.',
  },

  // ---------- Bonding and molecular structure ----------
  {
    id: 'crystal-field-cfse', name: 'Crystal field splitting, CFSE and spin-only moment', type: 'calc', group: 'Bonding and molecular structure',
    desc: 'High- or low-spin filling, unpaired electrons, CFSE and spin-only moment for octahedral and tetrahedral complexes.',
    keywords: ['cfse', 'crystal field stabilisation energy', 'crystal field theory', 'spin only magnetic moment', 'high spin low spin', 't2g eg', 'octahedral tetrahedral complex', 'unpaired electrons', 'coordination compounds', 'bohr magneton', 'ncert class 12', 'jee neet'],
    inputs: [
      I('d', 'd-electrons of the metal ion', 6, { min: 0, max: 10, help: 'Co³⁺ is d⁶, Fe³⁺ d⁵, Ni²⁺ d⁸, Cu²⁺ d⁹' }),
      S('geometry', 'Geometry', [['octahedral', 'Octahedral'], ['tetrahedral', 'Tetrahedral']]),
      S('field', 'Ligand field (octahedral)', [['weak', 'Weak field (high spin)'], ['strong', 'Strong field (low spin)']], 'strong'),
      N('delta', 'Splitting Δ (optional)', 395, { unit: 'kJ/mol', optional: true, gt: 0, max: 5000, help: 'Δo or Δt, e.g. [Fe(CN)₆]⁴⁻ Δo ≈ 395 kJ/mol (33 000 cm⁻¹), [Fe(H₂O)₆]²⁺ ≈ 124 kJ/mol (10 400 cm⁻¹)' }),
      N('pairing', 'Pairing energy P (optional)', 229, { unit: 'kJ/mol', optional: true, gt: 0, max: 5000, help: 'Free-ion value, e.g. Fe²⁺ ≈ 229 kJ/mol (19 150 cm⁻¹), Co³⁺ ≈ 283 kJ/mol (23 625 cm⁻¹)' }),
    ],
    compute({ d, geometry, field, delta, pairing }) {
      const oct = geometry === 'octahedral';
      const lowSpin = oct && field === 'strong';
      const r = crystalField(d, geometry, lowSpin);
      const D = oct ? 'Δo' : 'Δt';
      const energy = (e) => `${e < 0 ? '−' : '+'}${Math.abs(e)} ${D}`;
      const choice = d >= 4 && d <= 7;
      return {
        rows: [
          { label: 'CFSE', value: cfseText(r.cfse, r.extraPairs, D), hint: `in units of ${D}; P is the pairing energy` },
          { label: 'Electron configuration', value: r.config },
          { label: 'Spin state', value: !oct ? 'High spin (Δt ≈ 4/9 Δo is too small to force pairing)' : choice ? (lowSpin ? 'Low spin (strong field: pair up before filling eg)' : 'High spin (weak field: fill eg before pairing)') : 'High and low spin are the same for this d count' },
          { label: 'Unpaired electrons', value: r.unpaired, fmt: 'int' },
          { label: 'Spin-only magnetic moment', value: r.moment, unit: 'BM', fmt: 2 },
          { label: 'Magnetic behaviour', value: r.unpaired ? 'Paramagnetic' : 'Diamagnetic' },
          { label: 'Extra electron pairs formed', value: r.extraPairs, fmt: 'int', hint: 'pairs beyond those of the free ion; each costs P' },
          delta == null ? null : { label: 'CFSE without pairing energy', value: sig(r.cfse * delta, 4), unit: 'kJ/mol' },
          delta == null || pairing == null ? null : { label: 'CFSE including pairing energy', value: sig(r.cfse * delta + r.extraPairs * pairing, 4), unit: 'kJ/mol' },
          oct && choice && delta != null && pairing != null ? { label: 'Spin state expected from Δo and P', value: delta > pairing ? 'Low spin (Δo > P)' : delta < pairing ? 'High spin (Δo < P)' : 'Borderline (Δo = P)' } : null,
        ],
        table: { head: ['Level', 'Energy', 'Electrons'], caption: 'Orbital diagram', rows: [...r.levels].reverse().map((l) => [`${l.name} (${l.orbitals.length} orbitals)`, energy(l.energy), arrows(l.orbitals)]) },
      };
    },
    formula: 'Octahedral: t₂g at −0.4Δo, eg at +0.6Δo;  CFSE = (−0.4·n(t₂g) + 0.6·n(eg))Δo + (extra pairs)·P\nTetrahedral: e at −0.6Δt, t₂ at +0.4Δt, Δt ≈ 4/9 Δo, always high spin\nμ(spin-only) = √(n(n + 2)) BM, n = unpaired electrons',
    note: 'Simple crystal-field model: no covalency (ligand-field), Jahn–Teller or square-planar effects. Octahedral d⁴–d⁷ complexes are low spin when Δo > P and high spin when Δo < P. Tetrahedral complexes ignore the field-strength choice.',
  },

  // ---------- Concentration and dilution ----------
  {
    id: 'concentrated-reagent-dilution', name: 'Concentrated acid or base dilution', type: 'calc', group: 'Concentration and dilution',
    desc: 'Molarity of a stock acid or base from % w/w and density, and the volume to dilute to a target molarity.',
    keywords: ['concentrated hcl dilution', 'how to make 1 m hcl', '37% hcl molarity', '98% sulphuric acid molarity', 'stock solution', 'percent to molarity', 'specific gravity', 'acid dilution', 'normality of acid', 'bsc practical', 'tanukaran', 'conc acid'],
    inputs: [
      S('reagent', 'Reagent', [...REAGENTS.map(([id, name, , pct, dens]) => [id, `${name} (typically ${pct} %, ${dens} g/mL)`]), ['custom', 'Custom reagent']]),
      N('pct', 'Assay from the bottle label', 37, { unit: '% w/w', gt: 0, max: 100, help: 'Type the value printed on your bottle; the list above shows the typical grade of each reagent' }),
      N('dens', 'Density (specific gravity) from the label', 1.18, { unit: 'g/mL', min: 0.5, max: 2.5 }),
      N('mw', 'Molar mass (custom reagent only)', null, { unit: 'g/mol', optional: true, gt: 0, max: 10000 }),
      I('nfac', 'n-factor (custom reagent only)', 1, { min: 1, max: 10, help: 'H⁺ or OH⁻ per formula unit: equivalents per mole, for normality' }),
      N('target', 'Target molarity', 1, { unit: 'M', gt: 0, max: 100 }),
      N('vol', 'Volume to prepare', 1000, { unit: 'mL', gt: 0, max: 100000 }),
    ],
    compute({ reagent, pct, dens, mw, nfac, target, vol }) {
      const known = REAGENTS.find(([id]) => id === reagent);
      if (!known && mw == null) fail('Enter the molar mass of your reagent');
      const [name, formula, typPct, typDens, n] = known ? known.slice(1) : ['', '', 0, 0, nfac];
      const stock = (10 * pct * dens) / (known ? molarMass(formula) : mw);
      if (target > stock) fail(`The stock is only ${sig(stock, 4)} M, so it cannot give a stronger ${target} M solution`);
      const v1 = (target * vol) / stock;
      const unusual = known && (Math.abs(pct / typPct - 1) > 0.2 || Math.abs(dens / typDens - 1) > 0.1);
      return [
        { label: 'Volume of stock to take', value: sig(v1, 4), unit: 'mL' },
        { label: 'Stock molarity', value: sig(stock, 4), unit: 'mol/L' },
        { label: 'Stock normality', value: sig(stock * n, 4), unit: 'eq/L', hint: `n-factor ${n}` },
        { label: 'Mass of stock to take', value: sig(v1 * dens, 4), unit: 'g' },
        { label: 'Water to add (approx.)', value: sig(vol - v1, 4), unit: 'mL', hint: 'then make up to the mark: volumes are not exactly additive' },
        { label: 'Dilution factor', value: sig(stock / target, 4) },
        unusual ? { label: 'Check the label values', value: `${pct} % and ${dens} g/mL are far from the usual grade of ${name} (${typPct} %, ${typDens} g/mL): check your bottle label` } : null,
      ];
    },
    formula: 'Stock molarity M₁ = 10 × (% w/w) × ρ / M_r,  normality = M × n-factor\nVolume of stock V₁ = M₂V₂ / M₁;  mass of stock = V₁ × ρ',
    note: 'Assay and density vary with grade, supplier and batch: use the numbers printed on your bottle label (the defaults are typical supplier values for 37 % HCl). Always add the concentrated reagent slowly to part of the water while stirring, in a fume hood with gloves and goggles, then make up to the mark.',
  },

  // ---------- States of matter ----------
  {
    id: 'vapour-pressure-temperature', name: 'Vapour pressure vs temperature (Antoine and Clausius–Clapeyron)', type: 'calc', group: 'States of matter',
    desc: 'Vapour pressure or boiling point of common solvents from Antoine constants, or from ΔHvap by Clausius–Clapeyron.',
    keywords: ['antoine equation', 'clausius clapeyron', 'vapour pressure', 'vapor pressure calculator', 'boiling point at pressure', 'enthalpy of vaporisation', 'vacuum distillation', 'physical chemistry', 'vapour pressure of water', 'boiling point of ethanol', 'bsc chemistry', 'vashp dab'],
    inputs: [
      S('mode', 'Calculate', VAPOUR_MODES),
      S('substance', 'Substance (Antoine modes)', [...ANTOINE.map((s) => [s.id, s.name]), ['custom', 'Custom (enter A, B, C)']], 'water'),
      N('a', 'Custom Antoine A', null, { optional: true, min: -50, max: 50, help: 'For log₁₀ P in mmHg and T in °C (not kelvin)' }),
      N('b', 'Custom Antoine B', null, { optional: true, gt: 0, max: 1e5 }),
      N('c', 'Custom Antoine C', null, { optional: true, min: 0, max: 1000 }),
      N('t', 'Temperature T', 100, { unit: '°C', gt: -273.15, max: 2000, help: 'The temperature to evaluate, or the second point for ΔHvap' }),
      N('p', 'Pressure P', 101.325, { unit: 'kPa', gt: 0, max: 1e7, help: 'The pressure to evaluate, or the second point for ΔHvap' }),
      N('dh', 'ΔHvap (Clausius–Clapeyron)', 40.7, { unit: 'kJ/mol', gt: 0, max: 1000 }),
      N('t1', 'Known point: temperature T₁', 80, { unit: '°C', gt: -273.15, max: 2000 }),
      N('p1', 'Known point: pressure P₁', 47.4, { unit: 'kPa', gt: 0, max: 1e7 }),
    ],
    compute({ mode, substance, a, b, c, t, p, dh, t1, p1 }) {
      if (mode === 'cc-h') {
        const h = clausiusEnthalpy(t1, p1, t, p);
        return [{ label: 'ΔHvap', value: sig(h, 4), unit: 'kJ/mol' }, { label: 'ΔHvap in kcal/mol', value: sig(h / 4.184, 4), unit: 'kcal/mol' }];
      }
      if (mode === 'cc-p') {
        const kpa = clausiusPressure(dh, t1, p1, t);
        if (!(kpa > 0 && Number.isFinite(kpa))) fail('The pressure is out of range for these values');
        return [...pressureRows(kpa, 'Vapour pressure'), { label: 'ΔHvap used', value: dh, unit: 'kJ/mol' }];
      }
      if (mode === 'cc-t') return [...temperatureRows(clausiusTemperature(dh, t1, p1, p), 'Boiling point'), { label: 'ΔHvap used', value: dh, unit: 'kJ/mol' }];
      const preset = ANTOINE.find((s) => s.id === substance);
      if (!preset && (a == null || b == null || c == null)) fail('Enter A, B and C for custom Antoine constants');
      const k = preset ?? { a, b, c };
      const at = mode === 'antoine-p' ? t : antoineTemperature(k, p * MMHG_PER_KPA);
      const rows = mode === 'antoine-p' ? pressureRows(antoinePressure(k, t) / MMHG_PER_KPA, 'Vapour pressure') : temperatureRows(at, 'Boiling point');
      if (preset) {
        const inside = at >= preset.tmin && at <= preset.tmax;
        rows.push({ label: `${preset.name} constants valid for`, value: `${preset.tmin} to ${preset.tmax} °C: ${inside ? 'inside this range' : 'OUTSIDE this range, so the result is an extrapolation'}` });
        if (mode === 'antoine-p') rows.push({ label: 'Normal boiling point (101.325 kPa)', value: sig(antoineTemperature(k, 760), 4), unit: '°C' });
      }
      return {
        rows,
        table: preset ? {
          head: ['T (°C)', 'P (kPa)', 'P (mmHg)'],
          caption: `${preset.name}: vapour pressure curve`,
          rows: Array.from({ length: 8 }, (_, i) => {
            const ti = Math.round(preset.tmin + ((preset.tmax - preset.tmin) * i) / 7);
            const mm = antoinePressure(preset, ti);
            return [ti, sig(mm / MMHG_PER_KPA, 4), sig(mm, 4)];
          }),
        } : undefined,
      };
    },
    formula: 'Antoine: log₁₀P(mmHg) = A − B / (C + T(°C)),  so  T = B / (A − log₁₀P) − C\nClausius–Clapeyron: ln(P₂/P₁) = −(ΔHvap/R)(1/T₂ − 1/T₁),  R = 8.314 J/(mol·K), T in kelvin',
    note: 'Antoine constants hold only inside the temperature range shown with each substance. Clausius–Clapeyron assumes a constant ΔHvap and an ideal vapour, but ΔHvap falls as temperature rises (water 44.0 kJ/mol at 25 °C, 40.7 at 100 °C): keep the points close together or use the average ΔHvap. To get ΔHvap, enter the known point (T₁, P₁) and the second point (T, P).',
  },
];
