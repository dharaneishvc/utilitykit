import { fail, round } from '../core/kit.js';

const num = (id, label, value, unit, o = {}) => ({ id, label, type: 'number', value, unit, ...o });
const int = (id, label, value, unit, o = {}) => ({ id, label, type: 'int', value, unit, ...o });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const isNum = (s) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s);
// Square metres per unit. 1 acre = 4046.8564224 m² (international acre); 1 bigha varies by state, so it is not offered.
const AREA = { acre: ['acre', 4046.8564224], ha: ['hectare', 1e4], sqm: ['m²', 1], guntha: ['guntha (1/40 acre)', 101.17141056], cent: ['cent (1/100 acre)', 40.468564224] };
const areaIn = (value = 1, u = 'acre') => [num('a', 'Area', value, null, { gt: 0, max: 1e9 }), sel('au', 'Area unit', Object.entries(AREA).map(([k, [n]]) => [k, n]), u)];
const ha = (a, au) => a * AREA[au][1] / 1e4;
const ACRE_HA = 4046.8564224 / 1e4;

/** Parse "name, a, b, …" lines. Returns [name, nums[]]. */
function rows(text, label, count, max = 30) {
  const L = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!L.length) fail(`Enter at least one line in ${label}`);
  if (L.length > max) fail(`${label}: at most ${max} lines`);
  return L.map((l, i) => {
    const p = l.split(/\s*[,;\t]\s*/);
    const nums = p.filter(isNum).map(Number);
    if (nums.length < count[0] || nums.length > count[1]) fail(`Line ${i + 1}: expected ${count[0] === count[1] ? count[0] : `${count[0]}–${count[1]}`} numbers`);
    return [p.filter((x) => !isNum(x)).join(' ').slice(0, 40) || `Item ${i + 1}`, nums];
  });
}

// Guaranteed nutrient content (%) under the Fertiliser (Control) Order: [name, N, P2O5, K2O, S].
const FERT = {
  urea: ['Urea', 46, 0, 0, 0], dap: ['DAP (18-46-0)', 18, 46, 0, 0], mop: ['MOP / potash (0-0-60)', 0, 0, 60, 0],
  ssp: ['SSP (0-16-0, 11% S)', 0, 16, 0, 11], as: ['Ammonium sulphate (20.6-0-0, 23% S)', 20.6, 0, 0, 23], can: ['CAN (25-0-0)', 25, 0, 0, 0],
  c102626: ['NPK 10-26-26', 10, 26, 26, 0], c123216: ['NPK 12-32-16', 12, 32, 16, 0], c2020: ['NP 20-20-0-13', 20, 20, 0, 13],
  c191919: ['NPK 19-19-19 (water soluble)', 19, 19, 19, 0], sop: ['SOP (0-0-50, 17.5% S)', 0, 0, 50, 17.5],
};
const P_TO_ELEM = 0.4364; // P2O5 → P (2 × 30.974 / 141.94)
const K_TO_ELEM = 0.8301; // K2O → K (2 × 39.098 / 94.196)

const soil = [
  { id: 'fertilizer-npk', name: 'Fertilizer calculator from NPK requirement', type: 'calc', group: 'Soil fertility and fertilizers',
    desc: 'Convert a recommended N:P₂O₅:K₂O dose into kg and bags of urea, DAP or SSP and MOP for your field.',
    keywords: ['fertilizer calculator', 'npk calculator', 'urea dap mop', 'khad calculator', 'fertilizer dose per acre', 'soil test recommendation'],
    inputs: [num('n', 'Nitrogen (N)', 120, 'kg/ha', { min: 0, max: 2000 }), num('p', 'Phosphorus (P₂O₅)', 60, 'kg/ha', { min: 0, max: 2000 }),
      num('k', 'Potassium (K₂O)', 40, 'kg/ha', { min: 0, max: 2000 }), sel('src', 'Phosphorus source', [['dap', 'DAP (18-46-0)'], ['ssp', 'SSP (0-16-0)']], 'dap'), ...areaIn(1, 'acre'),
      num('bu', 'Urea bag size', 45, 'kg', { gt: 0, max: 1000, help: 'Weight printed on your bag: check it, as bag sizes change' }), num('bp', 'DAP / SSP bag size', 50, 'kg', { gt: 0, max: 1000 }), num('bm', 'MOP bag size', 50, 'kg', { gt: 0, max: 1000 }),
      num('pu', 'Urea price (optional)', '', '₹ per bag', { optional: true, min: 0, max: 1e5 }), num('pd', 'DAP/SSP price (optional)', '', '₹ per bag', { optional: true, min: 0, max: 1e5 }),
      num('pm', 'MOP price (optional)', '', '₹ per bag', { optional: true, min: 0, max: 1e5 })],
    compute({ n, p, k, src, a, au, bu, bp, bm, pu, pd, pm }) {
      const A = ha(a, au);
      const pf = src === 'dap' ? 0.46 : 0.16;
      const pk = p / pf; const nFromP = src === 'dap' ? pk * 0.18 : 0;
      const urea = Math.max(0, n - nFromP) / 0.46; const mop = k / 0.6;
      const tab = [['Urea', round(urea, 1), round(urea * A, 1), round(urea * A / bu, 2)], [src === 'dap' ? 'DAP' : 'SSP', round(pk, 1), round(pk * A, 1), round(pk * A / bp, 2)], ['MOP', round(mop, 1), round(mop * A, 1), round(mop * A / bm, 2)]];
      const cost = [pu, pd, pm].every((x) => x == null) ? null : (pu ?? 0) * urea * A / bu + (pd ?? 0) * pk * A / bp + (pm ?? 0) * mop * A / bm;
      return { rows: [{ label: 'Urea', value: round(urea * A, 1), unit: 'kg' }, { label: src === 'dap' ? 'DAP' : 'SSP', value: round(pk * A, 1), unit: 'kg' }, { label: 'MOP', value: round(mop * A, 1), unit: 'kg' },
        nFromP > n ? { label: 'Note', value: `DAP already supplies ${round(nFromP, 1)} kg N/ha, more than the N needed` } : null,
        src === 'ssp' ? { label: 'Sulphur supplied by SSP', value: round(pk * 0.11 * A, 1), unit: 'kg' } : null,
        cost != null ? { label: 'Fertilizer cost', value: Math.round(cost), fmt: 'money' } : null, { label: 'Area', value: round(A, 4), unit: 'ha' }],
      table: { head: ['Fertilizer', 'kg/ha', 'kg for your area', 'Bags'], rows: tab } };
    },
    note: 'Bag sizes and prices are typed in: the defaults (45 kg urea, 50 kg DAP, SSP and MOP) are the usual ones, so use the weight printed on your bags. Split nitrogen doses as advised by your KVK or soil health card.',
    formula: 'DAP = P₂O₅ ÷ 0.46; urea = (N − 0.18 × DAP) ÷ 0.46; MOP = K₂O ÷ 0.60; SSP = P₂O₅ ÷ 0.16' },

  { id: 'nutrient-content', name: 'Fertilizer nutrient content calculator', type: 'calc', group: 'Soil fertility and fertilizers',
    desc: 'Kg of N, P₂O₅, K₂O and sulphur supplied by a quantity of urea, DAP, MOP, SSP or common NPK complexes.',
    keywords: ['nutrient content', 'how much nitrogen in urea', 'dap nutrient', 'npk content', 'fertilizer grade'],
    inputs: [sel('f', 'Fertilizer', [...Object.entries(FERT).map(([k, [n]]) => [k, n]), ['custom', 'Custom grade']], 'urea'), num('kg', 'Quantity', 50, 'kg', { gt: 0, max: 1e7 }),
      { id: 'grade', label: 'Custom grade N-P-K(-S)', type: 'text', value: '15-15-15', maxLength: 30, help: 'Used only with Custom grade' }],
    compute({ f, kg, grade }) {
      let g;
      if (f === 'custom') {
        const parts = String(grade).trim().split(/\s*[-:,/ ]\s*/).filter(Boolean);
        if (parts.length < 3 || parts.length > 4 || !parts.every(isNum)) fail('Grade must look like 15-15-15 or 20-20-0-13');
        g = parts.map(Number);
        if (g.some((x) => x < 0) || g.reduce((s, x) => s + x, 0) > 100) fail('Grade percentages must be 0–100 and add up to 100 or less');
      } else g = FERT[f].slice(1, 5);
      const [N, P, K, S = 0] = g.map((x) => kg * x / 100);
      return [{ label: 'Nitrogen (N)', value: round(N, 2), unit: 'kg' }, { label: 'Phosphate (P₂O₅)', value: round(P, 2), unit: 'kg' }, { label: 'Potash (K₂O)', value: round(K, 2), unit: 'kg' },
        S > 0 ? { label: 'Sulphur (S)', value: round(S, 2), unit: 'kg' } : null, { label: 'Elemental P', value: round(P * P_TO_ELEM, 2), unit: 'kg' },
        { label: 'Elemental K', value: round(K * K_TO_ELEM, 2), unit: 'kg' }, { label: 'Total N + P₂O₅ + K₂O', value: round(N + P + K, 2), unit: 'kg' }];
    },
    formula: 'Nutrient = quantity × grade %; P = P₂O₅ × 0.4364; K = K₂O × 0.8301' },

  { id: 'spray-dilution', name: 'Pesticide spray dilution calculator', type: 'calc', group: 'Crop production and protection',
    desc: 'How much pesticide, fungicide or herbicide to add per tank and in total, from a per-litre or per-acre dose.',
    keywords: ['spray dilution', 'pesticide per litre', 'ml per tank', 'knapsack sprayer', 'dawai ka ghol', 'herbicide dose'],
    inputs: [sel('mode', 'Label dose given as', [['L', 'per litre of water'], ['area', 'per acre']], 'L'), num('dose', 'Dose', 2, 'mL or g', { gt: 0, max: 1e5 }),
      num('tank', 'Tank size', 16, 'L', { gt: 0, max: 1e5 }), num('vol', 'Spray volume', 200, 'L per acre', { gt: 0, max: 1e5 }), ...areaIn(1, 'acre')],
    compute({ mode, dose, tank, vol, a, au }) {
      const acres = ha(a, au) / ACRE_HA;
      const perL = mode === 'L' ? dose : dose / vol;
      const water = vol * acres;
      return [{ label: 'Product per tank', value: round(perL * tank, 2), unit: 'mL or g' }, { label: 'Tanks needed', value: Math.ceil(water / tank - 1e-9), fmt: 'int' },
        { label: 'Total water', value: round(water, 1), unit: 'L' }, { label: 'Total product', value: round(perL * water, 1), unit: 'mL or g' },
        { label: 'Concentration', value: round(perL, 3), unit: 'mL or g per L' }];
    },
    note: 'Always follow the label and CIB&RC-approved dose. Wear gloves and a mask; never mix products unless the label allows it.' },

  { id: 'seed-rate', name: 'Seed rate calculator', type: 'calc', group: 'Crop production and protection',
    desc: 'Seed required per hectare or acre from target plant population or spacing, test weight, germination and field emergence.',
    keywords: ['seed rate', 'seed rate per acre', 'beej dar', 'test weight', 'tgw', 'seed requirement', 'germination'],
    inputs: [sel('mode', 'Plant density from', [['pop', 'Plants per m²'], ['sp', 'Row × plant spacing']], 'pop'), num('pop', 'Target plants', 250, 'per m²', { gt: 0, max: 1e5 }),
      num('rs', 'Row spacing', 22.5, 'cm', { gt: 0, max: 1000 }), num('ps', 'Plant spacing', 5, 'cm', { gt: 0, max: 1000 }), int('hill', 'Seeds per hill', 1, null, { min: 1, max: 20 }),
      num('tgw', 'Test weight (1000-seed weight)', 40, 'g', { gt: 0, max: 5000 }), num('germ', 'Germination', 90, '%', { gt: 0, max: 100 }),
      num('em', 'Field emergence / survival', 90, '%', { gt: 0, max: 100 }), ...areaIn(1, 'acre')],
    compute({ mode, pop, rs, ps, hill, tgw, germ, em, a, au }) {
      const plants = mode === 'pop' ? pop : 1e4 / (rs * ps) * hill;
      const kgHa = plants * tgw * 100 / (germ * em);
      return [{ label: 'Seed rate', value: round(kgHa, 1), unit: 'kg/ha' }, { label: 'Seed rate', value: round(kgHa * ACRE_HA, 1), unit: 'kg/acre' },
        { label: 'Seed for your area', value: round(kgHa * ha(a, au), 2), unit: 'kg' }, { label: 'Plants per m²', value: round(plants, 1) }];
    },
    formula: 'Seed rate (kg/ha) = plants/m² × test weight (g) × 100 ÷ (germination % × emergence %)' },

  { id: 'plant-population', name: 'Plant population calculator', type: 'calc', group: 'Crop production and protection',
    desc: 'Number of plants per hectare and acre from row and plant spacing, for square, rectangular or triangular planting.',
    keywords: ['plant population', 'plants per acre', 'plants per hectare', 'spacing calculator', 'tree spacing', 'orchard planting'],
    inputs: [num('rs', 'Row spacing', 60, 'cm', { gt: 0, max: 10000 }), num('ps', 'Plant spacing', 20, 'cm', { gt: 0, max: 10000 }),
      sel('pat', 'System', [['rect', 'Square / rectangular'], ['tri', 'Triangular (equilateral, plant spacing)'], ['pair', 'Paired rows (row spacing = gap between pairs)']], 'rect'),
      num('pairGap', 'Spacing within a pair', 30, 'cm', { gt: 0, max: 10000 }), num('gap', 'Gaps / mortality', 0, '%', { min: 0, max: 99 }), ...areaIn(1, 'acre')],
    compute({ rs, ps, pat, pairGap, gap, a, au }) {
      const r = rs / 100; const p = ps / 100;
      const perHa = (pat === 'rect' ? 1e4 / (r * p) : pat === 'tri' ? 1e4 / (p * p * Math.sqrt(3) / 2) : 2e4 / ((r + pairGap / 100) * p)) * (1 - gap / 100);
      return [{ label: 'Plants per hectare', value: Math.round(perHa), fmt: 'int' }, { label: 'Plants per acre', value: Math.round(perHa * ACRE_HA), fmt: 'int' },
        { label: 'Plants for your area', value: Math.round(perHa * ha(a, au)), fmt: 'int' }, { label: 'Area per plant', value: round(1e4 / perHa * (1 - gap / 100), 4), unit: 'm²' }];
    },
    formula: 'Rectangular: 10,000 ÷ (row m × plant m); triangular: 10,000 ÷ (0.866 × spacing²)' },
];

const water = [
  { id: 'irrigation-depth-volume', name: 'Irrigation depth and volume calculator', type: 'calc', group: 'Irrigation and water management',
    desc: 'Water volume for an irrigation depth over a field, and pumping time for your pump or canal flow.',
    keywords: ['irrigation calculator', 'irrigation depth', 'water requirement', 'pump running time', 'cubic metre per acre', 'sinchai'],
    inputs: [...areaIn(1, 'acre'), num('mm', 'Net depth to apply', 50, 'mm', { gt: 0, max: 2000 }), num('eff', 'Application efficiency', 70, '%', { gt: 0, max: 100, help: 'Flood ~60%, furrow ~70%, sprinkler ~75%, drip ~90%' }),
      num('q', 'Pump / supply flow', 10, 'L/s', { gt: 0, max: 1e5 })],
    compute({ a, au, mm, eff, q }) {
      const m3 = ha(a, au) * mm * 10 / (eff / 100);
      const h = m3 * 1000 / q / 3600;
      return [{ label: 'Gross water needed', value: round(m3, 1), unit: 'm³' }, { label: 'In litres', value: Math.round(m3 * 1000), unit: 'L', fmt: 'int' },
        { label: 'Gross depth', value: round(mm / (eff / 100), 1), unit: 'mm' }, { label: 'Pumping time', value: `${Math.floor(h)} h ${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')} min` },
        { label: 'Hectare-cm', value: round(m3 / 100, 2) }];
    },
    formula: '1 mm over 1 ha = 10 m³; gross = net ÷ efficiency; time = volume ÷ flow' },

  { id: 'drip-irrigation', name: 'Drip irrigation discharge and timing', type: 'calc', group: 'Irrigation and water management',
    desc: 'Drip application rate, daily run time, emitters and system flow from dripper discharge and spacing.',
    keywords: ['drip irrigation', 'dripper discharge', 'drip timing', 'lph', 'emitter spacing', 'drip system design'],
    inputs: [num('q', 'Dripper discharge', 4, 'L/h', { gt: 0, max: 1000 }), num('se', 'Dripper spacing', 0.6, 'm', { gt: 0, max: 50 }),
      num('sl', 'Lateral spacing', 1.5, 'm', { gt: 0, max: 50 }), num('et', 'Crop water need', 5, 'mm/day', { gt: 0, max: 50, help: 'ETc = ETo × crop coefficient' }),
      num('wet', 'Wetted area', 100, '% of field', { gt: 0, max: 100, help: 'Use less than 100% for widely spaced orchards' }), num('eff', 'System efficiency', 90, '%', { gt: 0, max: 100 }), ...areaIn(1, 'acre')],
    compute({ q, se, sl, et, wet, eff, a, au }) {
      const rate = q / (se * sl);
      const need = et * wet / 100 / (eff / 100);
      const h = need / rate;
      const emit = ha(a, au) * 1e4 / (se * sl);
      return [{ label: 'Application rate', value: round(rate, 2), unit: 'mm/h' }, { label: 'Run time per day', value: Math.round(h * 60), unit: 'min', fmt: 'int' },
        { label: 'Water per dripper per day', value: round(q * h, 2), unit: 'L' }, { label: 'Drippers for your area', value: Math.round(emit), fmt: 'int' },
        { label: 'System flow (all at once)', value: round(emit * q / 1000, 2), unit: 'm³/h' }, { label: 'Daily water', value: round(emit * q * h / 1000, 1), unit: 'm³' }];
    },
    formula: 'Rate (mm/h) = discharge (L/h) ÷ (dripper × lateral spacing m²); time = need ÷ (rate × efficiency)' },

  { id: 'sprinkler-coverage', name: 'Sprinkler coverage and precipitation rate', type: 'calc', group: 'Irrigation and water management',
    desc: 'Sprinkler precipitation rate, run time for a target depth, sprinklers per area and a spacing check.',
    keywords: ['sprinkler irrigation', 'sprinkler spacing', 'precipitation rate', 'rain gun', 'sprinkler design'],
    inputs: [num('q', 'Sprinkler discharge', 1500, 'L/h', { gt: 0, max: 1e6 }), num('s', 'Spacing along lateral', 12, 'm', { gt: 0, max: 200 }),
      num('l', 'Spacing between laterals', 12, 'm', { gt: 0, max: 200 }), num('r', 'Wetted radius', 12, 'm', { gt: 0, max: 200 }),
      num('mm', 'Depth to apply', 25, 'mm', { gt: 0, max: 500 }), num('eff', 'Efficiency', 75, '%', { gt: 0, max: 100 }), ...areaIn(1, 'acre')],
    compute({ q, s, l, r, mm, eff, a, au }) {
      const pr = q / (s * l);
      const h = mm / (pr * eff / 100);
      const ratio = Math.max(s, l) / (2 * r) * 100;
      return [{ label: 'Precipitation rate', value: round(pr, 2), unit: 'mm/h' }, { label: 'Run time per set', value: `${Math.floor(h)} h ${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')} min` },
        { label: 'Sprinklers for your area', value: Math.ceil(ha(a, au) * 1e4 / (s * l) - 1e-9), fmt: 'int' }, { label: 'Spacing as % of wetted diameter', value: round(ratio, 1), fmt: 'pct' },
        { label: 'Spacing check', value: ratio <= 50 ? 'Head-to-head (good uniformity)' : ratio <= 65 ? 'Acceptable in low wind' : 'Too wide: expect dry patches' }];
    },
    formula: 'Precipitation (mm/h) = discharge (L/h) ÷ (S × L m²)' },
];

const production = [
  { id: 'crop-yield-estimate', name: 'Crop yield estimator', type: 'calc', group: 'Crop production and protection',
    desc: 'Pre-harvest grain yield estimate from heads or panicles per m², grains per head and 1000-grain weight.',
    keywords: ['crop yield', 'yield estimate', 'wheat yield', 'paddy yield', 'quintal per acre', 'crop cutting', 'paidavar'],
    inputs: [num('heads', 'Heads / panicles / cobs', 400, 'per m²', { gt: 0, max: 5000 }), num('grains', 'Grains per head', 40, null, { gt: 0, max: 2000 }),
      num('tgw', '1000-grain weight', 40, 'g', { gt: 0, max: 2000 }), num('loss', 'Harvest and handling loss', 10, '%', { min: 0, max: 90 }), ...areaIn(1, 'acre'),
      num('msp', 'Price (optional)', '', '₹ per quintal', { optional: true, gt: 0, max: 1e6 })],
    compute({ heads, grains, tgw, loss, a, au, msp }) {
      const kgHa = heads * grains * tgw / 100 * (1 - loss / 100);
      const tot = kgHa * ha(a, au);
      return [{ label: 'Yield', value: round(kgHa), unit: 'kg/ha', fmt: 'int' }, { label: 'Yield', value: round(kgHa * ACRE_HA / 100, 2), unit: 'quintal/acre' },
        { label: 'Yield', value: round(kgHa / 1000, 2), unit: 't/ha' }, { label: 'Production for your area', value: round(tot / 100, 2), unit: 'quintal' },
        msp != null ? { label: 'Gross value', value: Math.round(tot / 100 * msp), fmt: 'money' } : null];
    },
    formula: 'Yield (kg/ha) = heads/m² × grains/head × 1000-grain weight (g) ÷ 100' },

  { id: 'livestock-feed-ratio', name: 'Livestock feed mix (Pearson square)', type: 'calc', group: 'Animal husbandry and fisheries',
    desc: 'Mix two feeds to hit a target crude protein (or any nutrient) using the Pearson square method.',
    keywords: ['pearson square', 'feed formulation', 'cattle feed mix', 'crude protein', 'poultry feed mix', 'chara mishran'],
    inputs: [{ id: 'na', label: 'Feed A name', type: 'text', value: 'Groundnut cake', maxLength: 40 }, num('pa', 'Feed A nutrient', 45, '% CP', { min: 0, max: 100 }),
      { id: 'nb', label: 'Feed B name', type: 'text', value: 'Maize', maxLength: 40 }, num('pb', 'Feed B nutrient', 9, '% CP', { min: 0, max: 100 }),
      num('t', 'Target', 18, '% CP', { min: 0, max: 100 }), num('batch', 'Batch size', 100, 'kg', { gt: 0, max: 1e7 })],
    compute({ na, pa, nb, pb, t, batch }) {
      if (!((t > Math.min(pa, pb) && t < Math.max(pa, pb)))) fail('Target must lie strictly between the two feeds');
      const A = Math.abs(t - pb); const B = Math.abs(pa - t); const sum = A + B;
      const nA = String(na).trim().slice(0, 40) || 'Feed A'; const nB = String(nb).trim().slice(0, 40) || 'Feed B';
      return { rows: [{ label: `${nA}`, value: round(batch * A / sum, 2), unit: 'kg' }, { label: `${nB}`, value: round(batch * B / sum, 2), unit: 'kg' },
        { label: 'Parts', value: `${round(A, 2)} : ${round(B, 2)}` }],
      table: { head: ['Feed', 'Nutrient %', 'Parts', 'Share %'], rows: [[nA, pa, round(A, 2), round(A / sum * 100, 2)], [nB, pb, round(B, 2), round(B / sum * 100, 2)]] } };
    },
    formula: 'Parts of A = |target − B%|; parts of B = |A% − target|' },

  { id: 'milk-fat-snf', name: 'Milk SNF, fat and price calculator', type: 'calc', group: 'Animal husbandry and fisheries',
    desc: 'SNF and total solids from fat % and lactometer reading (CLR), with milk value from your dairy\'s fat and SNF rates.',
    keywords: ['milk snf', 'fat snf calculator', 'clr', 'lactometer reading', 'milk price', 'dairy rate chart', 'doodh ka rate'],
    inputs: [num('fat', 'Fat', 4.5, '%', { min: 0, max: 20 }), num('clr', 'Corrected lactometer reading (CLR)', 28, null, { min: 0, max: 45 }),
      sel('f', 'SNF formula', [['bis', 'BIS / ISI: CLR/4 + 0.21 F + 0.36'], ['rich', 'Richmond: CLR/4 + 0.2 F + 0.14']], 'bis'), num('L', 'Milk quantity', 10, 'L', { gt: 0, max: 1e7 }),
      num('rf', 'Rate per kg fat (optional)', '', '₹', { optional: true, min: 0, max: 1e5 }), num('rs', 'Rate per kg SNF (optional)', '', '₹', { optional: true, min: 0, max: 1e5 })],
    compute({ fat, clr, f, L, rf, rs }) {
      const snf = f === 'bis' ? clr / 4 + 0.21 * fat + 0.36 : clr / 4 + 0.2 * fat + 0.14;
      const kg = L * (1 + clr / 1000);
      const fk = kg * fat / 100; const sk = kg * snf / 100;
      const value = rf != null || rs != null ? fk * (rf ?? 0) + sk * (rs ?? 0) : null;
      return [{ label: 'SNF', value: round(snf, 2), fmt: 'pct' }, { label: 'Total solids', value: round(snf + fat, 2), fmt: 'pct' },
        { label: 'Milk weight', value: round(kg, 2), unit: 'kg' }, { label: 'Fat', value: round(fk, 3), unit: 'kg' }, { label: 'SNF', value: round(sk, 3), unit: 'kg' },
        value != null ? { label: 'Milk value', value: round(value, 2), fmt: 'money' } : null, value != null ? { label: 'Per litre', value: round(value / L, 2), fmt: 'money' } : null];
    },
    note: 'Use CLR at 27 °C (or corrected per your lactometer). Dairy rate charts differ; enter your society\'s rates.',
    formula: 'Milk density ≈ 1 + CLR/1000 kg/L; fat kg = kg × fat %; SNF kg = kg × SNF %' },

  { id: 'poultry-fcr', name: 'Poultry FCR and EPEF calculator', type: 'calc', group: 'Animal husbandry and fisheries',
    desc: 'Broiler feed conversion ratio, liveability, average weight and the European Production Efficiency Factor.',
    keywords: ['fcr', 'feed conversion ratio', 'broiler fcr', 'epef', 'poultry performance', 'murgi palan'],
    inputs: [int('placed', 'Chicks placed', 5000, null, { gt: 0, max: 1e7 }), int('sold', 'Birds harvested (alive)', 4750, null, { min: 0, max: 1e7 }),
      num('wt', 'Total live weight', 10450, 'kg', { gt: 0, max: 1e8 }), num('feed', 'Total feed used', 16700, 'kg', { gt: 0, max: 1e8 }), int('age', 'Age at harvest', 38, 'days', { gt: 0, max: 400 }),
      num('chickWt', 'Chick weight (optional)', '', 'kg total', { optional: true, min: 0, max: 1e6 })],
    compute({ placed, sold, wt, feed, age, chickWt }) {
      if (sold > placed) fail('Birds harvested cannot exceed chicks placed');
      if (sold === 0) fail('Birds harvested must be more than 0');
      const fcr = feed / wt; const live = sold / placed * 100; const avg = wt / sold;
      return [{ label: 'FCR', value: round(fcr, 3) }, chickWt != null && wt > chickWt ? { label: 'FCR (weight gain basis)', value: round(feed / (wt - chickWt), 3) } : null,
        { label: 'Liveability', value: round(live, 2), fmt: 'pct' }, { label: 'Average weight', value: round(avg, 3), unit: 'kg' },
        { label: 'EPEF', value: Math.round(live * avg / (age * fcr) * 100), fmt: 'int' }, { label: 'Feed per bird', value: round(feed / sold, 3), unit: 'kg' }];
    },
    formula: 'FCR = feed ÷ live weight; EPEF = liveability % × avg weight (kg) ÷ (age × FCR) × 100' },

  { id: 'fish-pond-stocking', name: 'Fish pond stocking calculator', type: 'calc', group: 'Animal husbandry and fisheries',
    desc: 'Fingerlings needed for a pond by species ratio, with expected harvest from survival and harvest weight.',
    keywords: ['fish stocking', 'fingerlings per acre', 'composite fish culture', 'catla rohu mrigal', 'pond stocking density', 'machli palan'],
    inputs: [...areaIn(1, 'acre'), num('dens', 'Stocking density', 8000, 'fingerlings per ha', { gt: 0, max: 1e7 }),
      { id: 'mix', label: 'Species mix (name, %)', type: 'textarea', value: 'Catla, 30\nRohu, 30\nMrigal, 40', maxLength: 2000 },
      num('surv', 'Expected survival', 80, '%', { gt: 0, max: 100 }), num('hw', 'Average harvest weight', 0.8, 'kg', { gt: 0, max: 100 })],
    compute({ a, au, dens, mix, surv, hw }) {
      const n = ha(a, au) * dens;
      const sp = rows(mix, 'Species mix', [1, 1], 15);
      const tot = sp.reduce((s, [, [p]]) => s + p, 0);
      if (tot <= 0 || sp.some(([, [p]]) => p < 0)) fail('Species percentages must be positive');
      return { rows: [{ label: 'Fingerlings to stock', value: Math.round(n), fmt: 'int' }, { label: 'Fish at harvest', value: Math.round(n * surv / 100), fmt: 'int' },
        { label: 'Expected harvest', value: round(n * surv / 100 * hw, 1), unit: 'kg' }, { label: 'Expected yield', value: round(dens * surv / 100 * hw, 0), unit: 'kg/ha', fmt: 'int' }],
      table: { head: ['Species', 'Share %', 'Fingerlings'], rows: sp.map(([nm, [p]]) => [nm, round(p / tot * 100, 1), Math.round(n * p / tot)]) } };
    },
    note: 'Densities depend on management (5,000–10,000 per ha is common for carp polyculture); follow your fisheries department advice.' },

  { id: 'compost-cn-ratio', name: 'Compost C:N ratio calculator', type: 'calc', group: 'Soil fertility and fertilizers',
    desc: 'Carbon-to-nitrogen ratio of a compost mix from the weight, nitrogen % and C:N of each material.',
    keywords: ['compost c:n ratio', 'carbon nitrogen ratio', 'compost mix', 'greens and browns', 'vermicompost', 'khad banana'],
    inputs: [{ id: 'list', label: 'Materials (name, kg, %N, C:N, moisture %)', type: 'textarea', maxLength: 5000,
      value: 'Cow dung, 100, 1.5, 20, 80\nDry leaves, 40, 0.8, 60, 15\nKitchen waste, 30, 2, 15, 80',
      help: 'Moisture % is optional; if left out the weight is treated as dry weight' }],
    compute({ list }) {
      let C = 0; let N = 0; let dry = 0;
      const tab = rows(list, 'Materials', [3, 4]).map(([nm, [kg, n, cn, moist = 0]], i) => {
        if (kg < 0 || n <= 0 || n > 20 || cn <= 0 || cn > 1000 || moist < 0 || moist >= 100) fail(`Line ${i + 1}: check kg, %N (0–20), C:N and moisture (0–99)`);
        const d = kg * (1 - moist / 100); const nk = d * n / 100;
        C += nk * cn; N += nk; dry += d;
        return [nm, kg, round(d, 2), round(nk, 3), round(nk * cn, 2)];
      });
      if (N <= 0) fail('Enter some material weight');
      const r = C / N;
      return { rows: [{ label: 'Mix C:N ratio', value: `${round(r, 1)} : 1` }, { label: 'Assessment', value: r < 20 ? 'Too much nitrogen (add browns: leaves, straw)' : r <= 35 ? 'Good (ideal 25–30)' : 'Too much carbon (add greens: dung, kitchen waste)' },
        { label: 'Dry matter', value: round(dry, 1), unit: 'kg' }, { label: 'Nitrogen', value: round(N, 2), unit: 'kg' }],
      table: { head: ['Material', 'kg', 'Dry kg', 'N kg', 'C kg'], rows: tab } };
    },
    formula: 'C:N = Σ(dry kg × %N × C:N) ÷ Σ(dry kg × %N)' },
];

export default [...soil, ...water, ...production];
