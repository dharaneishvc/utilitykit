// Agronomy, farm economics and livestock tools. Logic lives in lib/agriculture-*.js.

import { fail, round, parseDate, today, longDate, MONTH_NAMES } from '../core/kit.js';
import { N, I, S, C, TA } from '../lib/inputs.js';
import { MID_MONTH_DAY, extraterrestrial, toMm, hargreaves, irrigationNeed, volumeM3, rootZoneWater, depletionMm } from '../lib/agriculture-water.js';
import { costConcepts, incomes, breakEven } from '../lib/agriculture-economics.js';
import { growthAnalysis, harvestIndex, MAX_DAYS, parseWeather, accumulate, reachTarget } from '../lib/agriculture-crop.js';
import { SPECIES, DRY_PERIOD, STOP_TURNING_BEFORE_HATCH, schedule } from '../lib/agriculture-livestock.js';
import { textureClass, textureGroup, BEHAVIOUR } from '../lib/agriculture-soil.js';
import { addDays, daysBetween, shortDate } from '../lib/agriculture-dates.js';

// Topics declared for the agriculture subject in categories.js.
const SOIL = 'Soil fertility and fertilizers';
const WATER = 'Irrigation and water management';
const GROWTH = 'Crop growth and agronomy';
const LIVESTOCK = 'Animal husbandry and fisheries';
const ECONOMICS = 'Farm economics';

// Mid-season crop coefficients Kc (FAO-56 Table 12).
const CROPS = {
  wheat: ['Wheat', 1.15], rice: ['Rice', 1.2], maize: ['Maize', 1.2], cotton: ['Cotton', 1.15], sugarcane: ['Sugarcane', 1.25],
  tomato: ['Tomato', 1.15], potato: ['Potato', 1.15], groundnut: ['Groundnut', 1.15], soybean: ['Soybean', 1.15],
};
const CROP_OPTIONS = [...Object.entries(CROPS).map(([id, [name, kc]]) => [id, `${name} (Kc ${kc.toFixed(2)})`]), ['custom', 'Custom Kc (set below)']];

// Per-hectare cost items of Cost A1: [input id, label, default ₹/ha, help].
const COST_ITEMS = [
  ['hlab', 'Hired human labour', 12000, 'Wages paid in cash or kind'],
  ['blab', 'Bullock labour', 3000, 'Hired or owned, at the local hire rate'],
  ['mach', 'Machine labour', 6000, 'Hired or owned machinery: hire charge or running cost'],
  ['seed', 'Seed', 2500, 'Purchased or farm-produced, at market value'],
  ['fert', 'Fertilizers', 6500],
  ['manure', 'Manure', 1500, 'Purchased or farm-produced, at market value'],
  ['pp', 'Plant protection', 2500, 'Insecticides, fungicides and herbicides'],
  ['irri', 'Irrigation', 2500, 'Water charges, power or diesel for pumping'],
  ['dep', 'Depreciation', 1200, 'On implements and farm buildings'],
  ['tax', 'Land revenue and cesses', 150],
  ['misc', 'Miscellaneous', 500, 'Artisans and other small items'],
];
const ALL_COSTS = 'All concepts';

const rupees = (id, label, value, o = {}) => N(id, label, value, { unit: '₹/ha', min: 0, max: 1e8, ...o });
const perHa = (label, value, hint) => ({ label, value, unit: '₹/ha', fmt: 'money', hint });

const soil = [
  {
    id: 'soil-texture-class-finder', name: 'Soil texture class (USDA triangle)', type: 'calc', group: SOIL,
    desc: 'USDA soil texture class from sand, silt and clay %, with textural group and drainage and water-holding hints.',
    keywords: ['soil texture triangle', 'soil texture calculator', 'sand silt clay percentage', 'usda soil classification', 'loam clay loam', 'soil type finder', 'mitti ka prakar', 'soil texture class', 'soil science practical', 'textural class', 'soil triangle online', 'soil testing'],
    inputs: [
      N('sand', 'Sand', 40, { unit: '%', min: 0, max: 100 }),
      N('silt', 'Silt', 40, { unit: '%', min: 0, max: 100 }),
      N('clay', 'Clay', 20, { unit: '%', min: 0, max: 100 }),
      C('normalise', 'Scale to 100% when the total is off by 5 or less', true),
    ],
    compute({ sand, silt, clay, normalise }) {
      const total = sand + silt + clay;
      if (Math.abs(total - 100) > (normalise ? 5 : 0.01)) fail(`Sand, silt and clay add up to ${round(total, 2)}%: they must add up to 100%${normalise ? ' (or come within 5% of it, to be scaled)' : ''}`);
      const [s, z, c] = [sand, silt, clay].map((x) => (x * 100) / total);
      const name = textureClass(s, z, c);
      const [drainage, holding] = BEHAVIOUR[name];
      const [group, members] = textureGroup(name);
      return [
        { label: 'Soil texture class', value: name, hint: 'USDA texture triangle' },
        { label: 'Textural group', value: group, hint: members.join(', ').toLowerCase() },
        { label: 'Sand, silt and clay used', value: `${round(s, 1)} / ${round(z, 1)} / ${round(c, 1)} %` },
        { label: 'Total entered', value: total, fmt: 'pct', hint: Math.abs(total - 100) > 0.01 ? 'Scaled to 100%' : 'Adds up to 100%' },
        { label: 'Drainage', value: drainage },
        { label: 'Water holding', value: holding },
      ];
    },
    formula: 'Rules of the USDA triangle, tried in this order (a point on a boundary takes the first class that fits):\nSand: silt + 1.5 × clay < 15;  loamy sand: silt + 2 × clay < 30\nSandy loam: clay 7 to under 20 with sand over 52, or clay under 7 with silt under 50\nLoam: clay 7 to under 27, silt 28 to under 50, sand up to 52\nSilt loam: silt 50 or more with clay 12 to under 27, or silt 50 to under 80 with clay under 12;  silt: silt 80 or more, clay under 12\nSandy clay loam: clay 20 to under 35, silt under 28, sand over 45;  clay loam: clay 27 to under 40, sand over 20 up to 45;  silty clay loam: clay 27 to under 40, sand up to 20\nSandy clay: clay 35 or more, sand over 45;  silty clay: clay 40 or more, silt 40 or more;  clay: the rest of clay 40 or more',
    note: 'Educational guide. The triangle uses the USDA size limits (sand 0.05–2 mm, silt 0.002–0.05 mm, clay below 0.002 mm), so fractions from the International system, with its sand–silt limit at 0.02 mm, only approximate the class. Drainage and water holding are typical for the class: structure, organic matter and salts change them. Measure the fractions by the hydrometer or pipette method in a soil-testing lab.',
  },
];

const water = [
  {
    id: 'crop-water-requirement-et', name: 'Crop water requirement (Hargreaves ET₀ and Kc)', type: 'calc', group: WATER,
    desc: 'Reference ET₀ by Hargreaves from temperature and latitude, crop ETc with Kc, and net and gross irrigation need in mm and m³.',
    keywords: ['evapotranspiration calculator', 'et0 hargreaves', 'crop water requirement', 'kc crop coefficient', 'irrigation requirement', 'fao 56', 'net irrigation requirement', 'crop evapotranspiration', 'water requirement of crops', 'sinchai jarurat', 'agrometeorology', 'etc calculator'],
    inputs: [
      N('lat', 'Latitude', 20, { unit: '°N', min: -60, max: 60, help: 'Negative for the southern hemisphere' }),
      S('month', 'Month (the 15th is used)', MONTH_NAMES.map((name, i) => [String(i + 1), name]), '5'),
      N('tmax', 'Maximum temperature', 38, { unit: '°C', min: 5, max: 55, help: 'Mean daily maximum of the period' }),
      N('tmin', 'Minimum temperature', 24, { unit: '°C', min: -10, max: 40, help: 'Mean daily minimum of the period; must be below the maximum' }),
      S('crop', 'Crop (mid-season Kc)', CROP_OPTIONS, 'maize'),
      N('kc', 'Custom Kc', 1.2, { min: 0.1, max: 1.5, help: 'Used only when the crop is "Custom Kc"' }),
      N('rain', 'Effective rainfall in the period', 0, { unit: 'mm', min: 0, max: 5000 }),
      I('days', 'Period', 7, { unit: 'days', min: 1, max: 120 }),
      N('eff', 'Application efficiency', 70, { unit: '%', min: 20, max: 100, help: 'Flood about 60%, furrow 70%, sprinkler 75%, drip 90%' }),
      N('area', 'Field area', 1, { unit: 'ha', gt: 0, max: 1e6 }),
    ],
    compute({ lat, month, tmax, tmin, crop, kc, rain, days, eff, area }) {
      if (tmin >= tmax) fail('The minimum temperature must be below the maximum temperature');
      const j = MID_MONTH_DAY[Number(month) - 1];
      const sun = extraterrestrial(lat, j);
      const et0 = hargreaves(tmax, tmin, sun.ra);
      const kcUsed = crop === 'custom' ? kc : CROPS[crop][1];
      const etc = kcUsed * et0;
      const need = irrigationNeed({ etc, days, rain, eff });
      const m3 = volumeM3(need.gross, area);
      return {
        rows: [
          { label: 'Crop water requirement ETc', value: etc, unit: 'mm/day', fmt: 2, hint: `Kc ${kcUsed} × ET₀` },
          { label: 'Reference evapotranspiration ET₀', value: et0, unit: 'mm/day', fmt: 2, hint: 'Hargreaves' },
          { label: 'Extraterrestrial radiation Ra', value: sun.ra, unit: 'MJ m⁻² day⁻¹', fmt: 2 },
          { label: `Crop water use over ${days} day${days === 1 ? '' : 's'}`, value: need.crop, unit: 'mm', fmt: 1 },
          { label: 'Net irrigation requirement', value: need.net, unit: 'mm', fmt: 1, hint: need.net > 0 ? 'Crop water use less effective rainfall' : 'Rainfall covers the whole crop need' },
          { label: 'Gross irrigation requirement', value: need.gross, unit: 'mm', fmt: 1, hint: `Net ÷ ${eff}% efficiency` },
          { label: `Water for ${area} ha`, value: m3, unit: 'm³', fmt: 1 },
          { label: 'Same volume', value: m3 * 1000, unit: 'litres', fmt: 'int' },
        ],
        table: {
          head: ['Step', 'Value', 'Unit'],
          rows: [
            ['Day of the year J (15th of the month)', j, 'day'],
            ['Solar declination δ', round(sun.delta, 4), 'rad'],
            ['Inverse relative Earth–Sun distance dr', round(sun.dr, 4), ''],
            ['Sunset hour angle ωs', round(sun.ws, 4), 'rad'],
            ['Extraterrestrial radiation Ra', round(sun.ra, 2), 'MJ m⁻² day⁻¹'],
            ['Ra as evaporation (Ra ÷ 2.45)', round(toMm(sun.ra), 2), 'mm/day'],
            ['Mean temperature', (tmax + tmin) / 2, '°C'],
            ['Temperature range Tmax − Tmin', tmax - tmin, '°C'],
            ['ET₀ = 0.0023 (Tmean + 17.8) √(Tmax − Tmin) Ra', round(et0, 2), 'mm/day'],
          ],
          caption: 'Working',
        },
      };
    },
    formula: 'Ra from latitude and the day of the year J of the 15th (FAO-56 eq. 21–25), as evaporation in mm/day = MJ m⁻² day⁻¹ ÷ 2.45\nET₀ = 0.0023 × (T_mean + 17.8) × √(T_max − T_min) × Ra\nETc = Kc × ET₀;  net = ETc × days − effective rain;  gross = net ÷ efficiency\nVolume (m³) = gross depth (mm) × area (ha) × 10',
    note: 'Educational estimate. Hargreaves needs only temperature and is often within 10–20% of Penman–Monteith. The Kc is the mid-season value, which is the peak demand: use stage-wise Kc from local advice for a whole season. For pumping time, use the irrigation depth and volume calculator.',
  },

  {
    id: 'irrigation-scheduling-soil-water', name: 'Irrigation scheduling from soil water', type: 'calc', group: WATER,
    desc: 'Available water, readily available water, irrigation interval and depth to refill from field capacity, wilting point and bulk density.',
    keywords: ['irrigation scheduling', 'available water capacity', 'field capacity wilting point', 'management allowed depletion', 'readily available water', 'irrigation interval', 'soil moisture depletion', 'depth of irrigation formula', 'root zone water', 'soil water practical', 'sinchai antaral', 'taw raw'],
    inputs: [
      N('fc', 'Field capacity', 28, { unit: '% by weight', gt: 0, max: 100, help: 'Moisture the soil holds two or three days after a heavy irrigation, as % of oven-dry soil weight' }),
      N('pwp', 'Permanent wilting point', 14, { unit: '% by weight', min: 0, max: 100, help: 'Moisture below which the crop cannot recover' }),
      N('bd', 'Bulk density', 1.4, { unit: 'g/cm³', min: 0.8, max: 1.9 }),
      N('root', 'Effective root depth', 60, { unit: 'cm', min: 10, max: 300 }),
      N('mad', 'Management allowed depletion', 50, { unit: '%', gt: 0, max: 100, help: 'Share of the available water the crop may use before the next irrigation, about 50% for most field crops' }),
      N('etc', 'Crop water use ETc', 5, { unit: 'mm/day', gt: 0, max: 30, help: 'Peak-season value from the crop water requirement calculator' }),
      N('cur', 'Current soil moisture (optional)', 20, { unit: '% by weight', optional: true, min: 0, max: 100, help: 'Leave blank to plan the depth at the allowed depletion' }),
      N('eff', 'Application efficiency', 70, { unit: '%', min: 20, max: 100, help: 'Flood about 60%, furrow 70%, sprinkler 75%, drip 90%' }),
      N('area', 'Field area', 1, { unit: 'ha', gt: 0, max: 1e6 }),
    ],
    compute({ fc, pwp, bd, root, mad, etc, cur, eff, area }) {
      if (pwp >= fc) fail('Field capacity must be above the permanent wilting point');
      const w = rootZoneWater({ fc, pwp, bd, root, mad });
      const used = cur == null ? null : depletionMm({ fc, bd, root }, cur);
      const net = used == null ? w.raw : Math.max(0, used);
      const gross = net / (eff / 100);
      const m3 = volumeM3(gross, area);
      const interval = w.raw / etc;
      const whole = Math.floor(interval);
      const status = used == null ? null
        : used <= 0 ? 'No irrigation needed: the soil is at or above field capacity'
          : used >= w.raw ? 'Irrigate now: the allowed depletion is used up'
            : `Irrigate in about ${round((w.raw - used) / etc, 1)} days`;
      return {
        rows: [
          { label: 'Irrigation interval', value: interval, unit: 'days', fmt: 1, hint: whole < 1 ? 'Under a day: light, frequent irrigation such as drip suits better' : `RAW ÷ ETc: irrigate every ${whole} day${whole === 1 ? '' : 's'} or sooner` },
          { label: 'Readily available water RAW', value: w.raw, unit: 'mm', fmt: 1, hint: `${mad}% of TAW: the most the crop should use between irrigations` },
          { label: 'Total available water TAW', value: w.taw, unit: 'mm', fmt: 1, hint: `Held in ${root} cm of root zone` },
          { label: 'Available water capacity', value: w.awc, unit: 'mm per m', fmt: 1, hint: `${round(fc - pwp, 2)}% by weight × ${bd} g/cm³` },
          used == null ? null : { label: 'Depletion of the available water', value: round((used / w.taw) * 100, 1), fmt: 'pct', hint: `${round(used, 1)} mm used since field capacity${used > w.taw ? ': more than TAW, so the soil is below the wilting point' : ''}` },
          used == null ? null : { label: 'When to irrigate', value: status, hint: `Allowed depletion ${mad}% of TAW` },
          { label: used == null ? 'Net depth per irrigation' : 'Net depth to refill the root zone', value: net, unit: 'mm', fmt: 1, hint: used == null ? 'At the allowed depletion (RAW)' : `From ${cur}% back to ${fc}%` },
          { label: 'Gross depth to apply', value: gross, unit: 'mm', fmt: 1, hint: `Net ÷ ${eff}% efficiency` },
          { label: `Water for ${area} ha`, value: m3, unit: 'm³', fmt: 1 },
        ],
        table: {
          head: ['Step', 'Working', 'Result'],
          rows: [
            ['Available water capacity', `(${fc} − ${pwp}) ÷ 100 × ${bd} × 1000`, `${round(w.awc, 1)} mm per m`],
            ['Total available water TAW', `${round(w.awc, 1)} × ${round(root / 100, 3)} m`, `${round(w.taw, 1)} mm`],
            ['Readily available water RAW', `${mad} ÷ 100 × ${round(w.taw, 1)}`, `${round(w.raw, 1)} mm`],
            ['Irrigation interval', `${round(w.raw, 1)} ÷ ${etc}`, `${round(interval, 1)} days`],
            used == null ? null : ['Depletion since field capacity', `(${fc} − ${cur}) ÷ 100 × ${bd} × ${root} × 10`, `${round(used, 1)} mm`],
            ['Gross depth', `${round(net, 1)} ÷ ${eff / 100}`, `${round(gross, 1)} mm`],
            ['Volume', `${round(gross, 1)} × ${area} × 10`, `${round(m3, 1)} m³`],
          ].filter(Boolean),
          caption: 'Working',
        },
      };
    },
    formula: 'Available water capacity (mm per m) = (FC − PWP) ÷ 100 × bulk density × 1000\nTAW = capacity × root depth (m);  RAW = MAD ÷ 100 × TAW;  interval = RAW ÷ ETc\nDepletion (mm) = (FC − current moisture) ÷ 100 × bulk density × root depth (cm) × 10\nGross depth = net depth ÷ efficiency;  volume (m³) = gross depth (mm) × area (ha) × 10',
    note: 'Educational planning estimate. Moisture is by weight on an oven-dry basis, and field capacity, wilting point and bulk density come from a soil test or soil-survey data. ETc changes through the season, so check the interval at peak demand. Take ETc from the crop water requirement calculator and pumping time from the irrigation depth and volume calculator.',
  },
];

const economics = [
  {
    id: 'farm-cost-concepts-bc-ratio', name: 'Cost of cultivation (A1 to C3) and B:C ratio', type: 'calc', group: ECONOMICS,
    desc: 'Cost A1 to C3 from your inputs, with gross and net returns, farm business income, cost per quintal, break-even and B:C ratio.',
    keywords: ['cost of cultivation calculator', 'cost a2 fl', 'cost c2', 'b c ratio crop', 'benefit cost ratio agriculture', 'farm business income', 'break even yield', 'cost of production per quintal', 'farm management numericals', 'lagat', 'net return per hectare', 'agricultural economics'],
    inputs: [
      ...COST_ITEMS.map(([id, label, value, help]) => rupees(id, label, value, { help })),
      N('wcr', 'Interest rate on working capital', 7, { unit: '% p.a.', min: 0, max: 100 }),
      N('months', 'Crop duration', 5, { unit: 'months', gt: 0, max: 36, help: 'Interest is charged for this period (working capital for half of it)' }),
      rupees('rentp', 'Rent paid for leased-in land', 0),
      rupees('fixcap', 'Owned fixed capital (excluding land)', 40000),
      N('fcr', 'Interest rate on fixed capital', 10, { unit: '% p.a.', min: 0, max: 100 }),
      rupees('rentv', 'Rental value of owned land', 12000, { help: 'Net of land revenue, which is already in Cost A1' }),
      rupees('famlab', 'Imputed family labour', 8000, { help: 'Family work valued at the local wage' }),
      N('mgr', 'Managerial cost on Cost C2', 10, { unit: '%', min: 0, max: 100 }),
      N('yield', 'Main product yield', 40, { unit: 'q/ha', gt: 0, max: 1e5 }),
      N('price', 'Price of the main product', 2200, { unit: '₹/q', gt: 0, max: 1e7, help: 'Type your own price: none is built in' }),
      rupees('byprod', 'By-product value', 4000, { help: 'Straw, stalks and the like' }),
    ],
    compute(v) {
      const k = costConcepts(v);
      if (!(k.a2 > 0)) fail('Enter some costs: Cost A2 is zero, so the B:C ratio cannot be worked out');
      const inc = incomes(v, k);
      const be = breakEven(v, k.c2);
      const buildUp = [
        ...COST_ITEMS.map(([id, label]) => [label, v[id], ALL_COSTS]),
        ['Interest on working capital', k.wcInterest, ALL_COSTS],
        ['Cost A1', k.a1, 'Sum of the items above'],
        ['Rent paid for leased-in land', v.rentp, 'A2, B2, C2, C3'],
        ['Cost A2', k.a2, 'A1 + rent paid'],
        ['Interest on owned fixed capital', k.fcInterest, 'B1, B2, C1, C2, C3'],
        ['Cost B1', k.b1, 'A1 + interest on fixed capital'],
        ['Rental value of owned land', v.rentv, 'B2, C2, C3'],
        ['Cost B2', k.b2, 'B1 + rental value + rent paid'],
        ['Imputed family labour', v.famlab, 'C1, C2, C3'],
        ['Cost C1', k.c1, 'B1 + family labour'],
        ['Cost C2', k.c2, 'B2 + family labour'],
        ['Managerial cost', k.c3 - k.c2, 'C3'],
        ['Cost C3', k.c3, 'C2 + managerial cost'],
      ];
      return {
        rows: [
          { label: 'B:C ratio over Cost C2', value: inc.gross / k.c2, fmt: 2, hint: 'Gross returns ÷ Cost C2' },
          perHa('Gross returns', inc.gross, 'Yield × price + by-product'),
          ...[['a1', 'Cost A1'], ['a2', 'Cost A2'], ['b1', 'Cost B1'], ['b2', 'Cost B2'], ['c1', 'Cost C1'], ['c2', 'Cost C2'], ['c3', 'Cost C3']].map(([key, label]) => perHa(label, k[key])),
          perHa('Net returns over Cost A2', inc.gross - k.a2),
          perHa('Net returns over Cost C2', inc.gross - k.c2),
          perHa('Net returns over Cost C3', inc.gross - k.c3),
          perHa('Farm business income', inc.fbi, 'Gross returns − Cost A2'),
          perHa('Family labour income', inc.fli, 'Gross returns − Cost B2'),
          perHa('Farm investment income', inc.fii, 'Farm business income − family labour'),
          { label: 'B:C ratio over Cost A2', value: inc.gross / k.a2, fmt: 2, hint: 'Gross returns ÷ Cost A2' },
          { label: 'Cost of production per quintal', value: be.perQuintal, unit: '₹/q', fmt: 'money', hint: '(Cost C2 − by-product) ÷ yield; also the break-even price' },
          { label: 'Break-even yield', value: be.yield, unit: 'q/ha', fmt: 2, hint: 'Yield at which gross returns equal Cost C2, at your price' },
        ],
        table: { head: ['Cost item', '₹ per hectare', 'Counted in'], rows: buildUp.map(([item, amount, where]) => [item, round(amount, 2), where]), fmt: ['num', 'money', 'num'], caption: 'Cost build-up' },
      };
    },
    formula: 'Cost A1 = hired labour + bullock + machine + seed + fertilizer + manure + plant protection + irrigation + depreciation + land revenue + miscellaneous + interest on working capital\nInterest on working capital = rate × variable costs × (months ÷ 12) × ½;  interest on fixed capital = rate × capital × (months ÷ 12)\nA2 = A1 + rent paid;  B1 = A1 + interest on fixed capital;  B2 = B1 + rental value of owned land + rent paid\nC1 = B1 + family labour;  C2 = B2 + family labour;  C3 = C2 × (1 + managerial %)\nGross returns = yield × price + by-product;  farm business income = gross − A2;  family labour income = gross − B2;  farm investment income = farm business income − family labour\nB:C = gross returns ÷ cost;  cost per quintal = (C2 − by-product) ÷ yield;  break-even yield = (C2 − by-product) ÷ price',
    note: 'Planning estimate from the figures you type: no price, MSP or rate is built in, and agencies differ slightly in what each cost includes. Check the current rates and your scheme\'s definitions before quoting official figures.',
  },
];

// Two weeks of "Tmax, Tmin, bright sunshine hours" for the default example.
const SAMPLE_WEATHER = ['32, 16, 9.8', '33, 17, 10.1', '34, 18, 9.6', '35, 19, 10.2', '36, 20, 10.4', '37, 21, 9.9', '38, 22, 10.5', '36, 23, 8.2', '34, 22, 6.5', '33, 20, 7.9', '35, 19, 9.7', '36, 20, 10.3', '37, 21, 10.1', '38, 23, 10.6'].join('\n');
const TABLE_ROWS = 200;

const growth = [
  {
    id: 'crop-growth-analysis', name: 'Crop growth analysis (CGR, RGR, NAR, LAI, HI)', type: 'calc', group: GROWTH,
    desc: 'Crop growth analysis from two samplings: CGR, RGR, NAR, LAI, leaf area duration, LAR and harvest index.',
    keywords: ['crop growth rate formula', 'rgr nar lai calculator', 'growth analysis agronomy', 'leaf area index calculator', 'leaf area duration', 'harvest index calculator', 'net assimilation rate', 'relative growth rate plants', 'plant physiology practical', 'cgr g per m2 per day', 'agronomy numericals', 'icar jrf agronomy'],
    inputs: [
      N('w1', 'Dry weight at the first sampling', 12, { unit: 'g per plant', gt: 0, max: 1e6 }),
      N('w2', 'Dry weight at the second sampling', 48, { unit: 'g per plant', gt: 0, max: 1e6 }),
      N('t1', 'First sampling', 30, { unit: 'days after sowing', min: 0, max: 1000 }),
      N('t2', 'Second sampling', 45, { unit: 'days after sowing', min: 0, max: 1000, help: 'Must be later than the first sampling' }),
      N('la1', 'Leaf area at the first sampling', 600, { unit: 'cm² per plant', gt: 0, max: 1e7 }),
      N('la2', 'Leaf area at the second sampling', 1800, { unit: 'cm² per plant', gt: 0, max: 1e7 }),
      N('sp', 'Ground area per plant', 900, { unit: 'cm²', gt: 0, max: 1e7, help: 'Row spacing × plant spacing, for example 30 cm × 30 cm' }),
      N('eyield', 'Economic yield (optional)', 3.2, { unit: 't/ha', optional: true, min: 0, max: 1e4, help: 'Grain, tuber or other harvested part, for the harvest index' }),
      N('byield', 'Biological yield (optional)', 8.5, { unit: 't/ha', optional: true, gt: 0, max: 1e4, help: 'Total dry matter above ground, including the economic yield' }),
    ],
    compute({ w1, w2, t1, t2, la1, la2, sp, eyield, byield }) {
      if (t2 <= t1) fail('The second sampling must come after the first');
      if ((eyield == null) !== (byield == null)) fail('Enter both yields for the harvest index, or leave both blank');
      if (eyield > byield) fail('The economic yield cannot be more than the biological yield');
      const g = growthAnalysis({ w1, w2, t1, t2, la1, la2, sp });
      const dt = t2 - t1;
      const agr = round(g.agr, 4);
      return {
        rows: [
          { label: 'Crop growth rate CGR', value: g.cgr, unit: 'g m⁻² day⁻¹', fmt: 2, hint: 'Dry matter gained per m² of ground per day' },
          { label: 'Relative growth rate RGR', value: g.rgr, unit: 'g g⁻¹ day⁻¹', fmt: 4, hint: 'Dry matter gained per gram already present, per day' },
          { label: 'Net assimilation rate NAR', value: g.nar, unit: 'g cm⁻² day⁻¹', fmt: 6, hint: 'Dry matter gained per cm² of leaf per day' },
          { label: 'NAR per m² of leaf', value: g.narM2, unit: 'g m⁻² day⁻¹', fmt: 2 },
          { label: 'Absolute growth rate', value: g.agr, unit: 'g per plant per day', fmt: 3 },
          { label: `Leaf area index at day ${t1}`, value: g.lai1, fmt: 2, hint: 'Leaf area ÷ ground area per plant' },
          { label: `Leaf area index at day ${t2}`, value: g.lai2, fmt: 2 },
          { label: 'Leaf area duration', value: g.lad, unit: 'days', fmt: 1, hint: 'Mean LAI × interval' },
          { label: `Leaf area ratio at day ${t1}`, value: g.lar1, unit: 'cm² g⁻¹', fmt: 1, hint: 'Leaf area per gram of dry weight' },
          { label: `Leaf area ratio at day ${t2}`, value: g.lar2, unit: 'cm² g⁻¹', fmt: 1 },
          eyield == null ? null : { label: 'Harvest index HI', value: harvestIndex(eyield, byield), unit: '%', fmt: 2, hint: 'Economic yield ÷ biological yield' },
        ],
        table: {
          head: ['Quantity', 'Working', 'Result'],
          rows: [
            ['Interval', `${t2} − ${t1}`, `${dt} days`],
            ['Absolute growth rate', `(${w2} − ${w1}) ÷ ${dt}`, `${agr} g per plant per day`],
            ['CGR', `${agr} ÷ ${round(sp / 1e4, 6)} m²`, `${round(g.cgr, 2)} g m⁻² day⁻¹`],
            ['RGR', `(ln ${w2} − ln ${w1}) ÷ ${dt}`, `${round(g.rgr, 5)} g g⁻¹ day⁻¹`],
            ['NAR', la1 === la2 ? `${agr} ÷ ${la1}` : `${agr} × (ln ${la2} − ln ${la1}) ÷ (${la2} − ${la1})`, `${round(g.nar, 7)} g cm⁻² day⁻¹`],
            ['LAI', `leaf area ÷ ${sp} cm²`, `${round(g.lai1, 3)} and ${round(g.lai2, 3)}`],
            ['Leaf area duration', `(${round(g.lai1, 3)} + ${round(g.lai2, 3)}) ÷ 2 × ${dt}`, `${round(g.lad, 2)} days`],
          ],
          caption: 'Working',
        },
      };
    },
    formula: 'Absolute growth rate = (W₂ − W₁) ÷ (t₂ − t₁);  CGR = that ÷ ground area per plant (m²)\nRGR = (ln W₂ − ln W₁) ÷ (t₂ − t₁)\nNAR (Radford 1967) = (W₂ − W₁) ÷ (t₂ − t₁) × (ln LA₂ − ln LA₁) ÷ (LA₂ − LA₁), or ÷ LA when the leaf area is unchanged\nLAI = leaf area ÷ ground area per plant;  LAD = (LAI₁ + LAI₂) ÷ 2 × (t₂ − t₁);  LAR = LA ÷ W\nHI = economic yield ÷ biological yield × 100',
    note: 'W is the mean dry weight and LA the mean leaf area of a sample of plants. The NAR formula assumes dry weight and leaf area rise together, so take samplings one to three weeks apart. Educational calculation for practicals and field trials.',
  },

  {
    id: 'growing-degree-days', name: 'Growing degree days and heat units', type: 'calc', group: GROWTH,
    desc: 'Growing degree days from daily Tmax and Tmin with base and upper cut-off, cumulative heat units and days to a thermal target.',
    keywords: ['growing degree days calculator', 'gdd calculator', 'heat units crop', 'accumulated degree days', 'thermal time', 'base temperature crop', 'phenology prediction', 'heliothermal units', 'agrometeorology practical', 'days to maturity from gdd', 'degree day pest forecast', 'tapman ikai'],
    inputs: [
      TA('data', 'Daily temperatures', SAMPLE_WEATHER, { maxLength: 9000, help: `One day per line: Tmax, Tmin and optionally the bright sunshine hours, like 34, 22, 9.5 (up to ${MAX_DAYS} days)` }),
      N('base', 'Base temperature', 10, { unit: '°C', min: -10, max: 40, help: 'Growth stops at or below it; take it from the literature for your crop' }),
      N('upper', 'Upper cut-off (optional)', 35, { unit: '°C', optional: true, min: 0, max: 60, help: 'Growth does not increase above it; used by the cut-off method' }),
      S('method', 'Method', [['cut', 'Average with cut-offs'], ['simple', 'Simple average']]),
      N('target', 'Thermal target (optional)', 1500, { unit: '°C day', optional: true, gt: 0, max: 1e5, help: 'Heat units the crop needs to reach a stage' }),
      { id: 'start', label: 'Date of the first day (optional)', type: 'date', value: '', optional: true, help: 'Adds dates to the table and to the day the target is reached' },
    ],
    compute({ data, base, upper, method, target, start }) {
      const cutoffs = method === 'cut';
      if (cutoffs && upper != null && upper <= base) fail('The upper cut-off must be above the base temperature');
      const days = accumulate(parseWeather(data), base, upper, cutoffs);
      const n = days.length;
      const last = days[n - 1];
      const mean = last.cum / n;
      const first = start ? parseDate(start, 'Date') : null;
      const sunny = last.sun != null;
      const hit = target == null ? null : reachTarget(days, target);
      const on = (day) => `${hit.estimated ? 'About day' : 'Day'} ${day}${first ? ` (${longDate(addDays(first, day - 1))})` : ''}`;
      return {
        rows: [
          { label: 'Total growing degree days', value: last.cum, unit: '°C day', fmt: 1, hint: `Over ${n} day${n === 1 ? '' : 's'} from a base of ${base} °C` },
          { label: 'Mean per day', value: mean, unit: '°C day', fmt: 2 },
          sunny ? { label: 'Total heliothermal units', value: last.cumHtu, unit: '°C day hours', fmt: 1, hint: 'GDD × bright sunshine hours, added day by day' } : null,
          target == null ? null : {
            label: `Day the target of ${target} °C day is reached`,
            value: hit ? on(hit.day) : 'Not reached',
            hint: !hit ? 'At the mean rate of your data it would take over ten years'
              : hit.estimated ? `Not reached in your ${n} days: estimated at the mean of ${round(mean, 2)} °C day per day`
                : `Cumulative GDD ${round(days[hit.day - 1].cum, 1)} on that day`,
          },
        ],
        table: {
          head: ['Day', ...(first ? ['Date'] : []), 'Tmax (°C)', 'Tmin (°C)', 'GDD', 'Cumulative GDD', ...(sunny ? ['Sunshine (h)', 'HTU', 'Cumulative HTU'] : [])],
          rows: days.slice(0, TABLE_ROWS).map((d, i) => [i + 1, ...(first ? [shortDate(addDays(first, i))] : []), d.tmax, d.tmin, round(d.gdd, 2), round(d.cum, 2), ...(sunny ? [d.sun, round(d.htu, 1), round(d.cumHtu, 1)] : [])]),
          caption: n > TABLE_ROWS ? `First ${TABLE_ROWS} of ${n} days` : 'Day by day',
        },
      };
    },
    formula: 'With cut-offs: Tmax′ = min(Tmax, upper) and Tmin′ = max(Tmin, base), both kept between base and upper;  GDD = (Tmax′ + Tmin′) ÷ 2 − base\nSimple average: GDD = max(0, (Tmax + Tmin) ÷ 2 − base)\nHeliothermal units HTU = GDD × bright sunshine hours;  the cumulative columns add the days in turn\nTarget day = first day on which cumulative GDD reaches it; if not reached, days of data + remaining GDD ÷ mean GDD per day',
    note: 'Base and upper temperatures depend on the crop and variety, and growth also depends on day length and water. The estimate beyond your data assumes the mean rate continues, which real seasons rarely do.',
  },
];

const livestock = [
  {
    id: 'animal-gestation-due-date', name: 'Animal gestation and hatching date calculator', type: 'calc', group: LIVESTOCK,
    desc: 'Expected calving, kidding, farrowing or hatching date and follow-up dates from the service or egg-setting date.',
    keywords: ['buffalo calving date calculator', 'cow due date', 'gestation period of cow', 'goat kidding date', 'sheep lambing date', 'dog pregnancy due date', 'cat gestation', 'pig farrowing date', 'egg hatch date calculator', 'incubation period chicken', 'gaay kab biyayegi', 'pashu garbhavastha'],
    inputs: [
      S('species', 'Animal or egg', Object.entries(SPECIES).map(([id, [label]]) => [id, label]), 'buffalo'),
      { id: 'start', label: 'Service, mating or egg-setting date', type: 'date', value: 'today' },
      I('days', 'Your own length (optional)', null, { unit: 'days', optional: true, min: 1, max: 700, help: 'Replaces the typical length, for your breed or incubator' }),
    ],
    compute({ species, start, days }) {
      const begin = parseDate(start, 'Date');
      const s = schedule(species, begin, days);
      const left = daysBetween(parseDate(today()), s.due);
      const span = (from, to) => `${shortDate(from)} to ${shortDate(to)}`;
      return {
        rows: [
          { label: `Expected ${s.event} date`, value: longDate(s.due), hint: `${s.length} days after ${shortDate(begin)}${days == null ? '' : ' (your length)'}` },
          { label: left >= 0 ? 'Days to go' : 'Days since the expected date', value: Math.abs(left), fmt: 'int' },
          s.range ? { label: 'Usual range', value: span(s.range.from, s.range.to), hint: `${s.range.low}–${s.range.high} days` } : null,
          s.check ? { label: 'Pregnancy check', value: shortDate(s.check.date), hint: `Day ${s.check.day} by ${s.check.method}${s.check.confirm ? `; confirm on day ${s.check.confirm.day} (${shortDate(s.check.confirm.date)})` : ''}` } : null,
          s.heat ? { label: 'Back in heat if not pregnant', value: span(s.heat.from, s.heat.to), hint: `Day ${s.heat.low}–${s.heat.high} after service` } : null,
          s.dryOff ? { label: 'Dry off', value: shortDate(s.dryOff), hint: `${DRY_PERIOD} days before calving` } : null,
          s.steamUp ? { label: 'Steam-up feeding', value: span(s.steamUp.from, s.steamUp.to), hint: 'Extra concentrate in the last 2–3 weeks' } : null,
          s.candling?.length ? { label: 'Candling', value: s.candling.map((c) => shortDate(c.date)).join(' and '), hint: `Days ${s.candling.map((c) => c.day).join(' and ')}: remove clear eggs and dead embryos` } : null,
          s.stopTurning ? { label: 'Stop turning the eggs', value: shortDate(s.stopTurning), hint: `Day ${s.length - STOP_TURNING_BEFORE_HATCH}, ${STOP_TURNING_BEFORE_HATCH} days before hatching` } : null,
        ],
        table: {
          head: ['Animal or egg', 'Event', 'Typical length (days)', 'Usual range (days)'],
          rows: Object.values(SPECIES).map(([label, event, typical, low, high]) => [label, event, typical, low == null ? '—' : `${low}–${high}`]),
          caption: 'Typical lengths',
        },
      };
    },
    formula: 'Expected date = service, mating or egg-setting date + length in days\nPregnancy check, return to heat, dry-off and the egg dates are counted in days from the same start date\nDry-off (cow, buffalo) = expected calving − 60 days;  stop turning eggs = hatching day − 3',
    note: 'Lengths vary with breed, parity, litter size and season, and for dogs with whether you count from ovulation or mating: treat the date as a window. A veterinarian should confirm pregnancy and supervise the birth. Educational estimate.',
  },
];

export default [...soil, ...water, ...economics, ...growth, ...livestock];
