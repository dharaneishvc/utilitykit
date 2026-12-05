import { fail, round, parseDate, longDate } from '../core/kit.js';
import { petHumanAge } from '../lib/home-pets.js';

const num = (id, label, value, unit, o = {}) => ({ id, label, type: 'number', value, unit, ...o });
const int = (id, label, value, unit, o = {}) => ({ id, label, type: 'int', value, unit, ...o });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const isNum = (s) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s);
const DAY = 864e5;
const FT = 0.3048;
const lenU = (value = 'ft') => sel('u', 'Unit', [['ft', 'feet'], ['m', 'metres']], value);
const toM = (x, u) => (u === 'ft' ? x * FT : x);
const SQFT = FT * FT;

/** Monthly EMI for principal p at annual rate r % over n months. */
function emi(p, r, n) {
  const i = r / 1200;
  return i ? (p * i * (1 + i) ** n) / ((1 + i) ** n - 1) : p / n;
}
/** Principal that an EMI e can service. */
function loanFor(e, r, n) {
  const i = r / 1200;
  return i ? (e * ((1 + i) ** n - 1)) / (i * (1 + i) ** n) : e * n;
}

const AREA_U = { sqft: ['sq ft', SQFT], sqm: ['sq m', 1], sqyd: ['sq yd (gaj)', 0.83612736] };

const property = [
  { id: 'rent-vs-buy', name: 'Rent vs buy calculator', type: 'calc', group: 'Property and renting',
    desc: 'Compare buying a home with a loan against renting and investing the difference, using your own prices, rates and growth assumptions.',
    keywords: ['rent vs buy', 'buy or rent house', 'home loan vs rent', 'flat purchase decision', 'kiraya ya ghar'],
    inputs: [num('price', 'Property price', 8000000, '₹', { gt: 0, max: 1e11 }), num('down', 'Down payment', 20, '% of price', { min: 0, max: 100 }),
      num('rate', 'Home loan rate', 8.5, '% p.a.', { min: 0, max: 30 }), int('tenure', 'Loan tenure', 20, 'years', { min: 1, max: 40 }),
      num('rent', 'Current monthly rent', 25000, '₹', { min: 0, max: 1e9 }), num('rentUp', 'Rent increase', 5, '% per year', { min: 0, max: 50 }),
      num('appr', 'Property price growth', 5, '% per year', { min: -20, max: 50 }), num('ret', 'Investment return', 10, '% per year', { min: -20, max: 50 }),
      num('own', 'Maintenance and property tax', 0.5, '% of price per year', { min: 0, max: 20 }), num('fees', 'Stamp duty, registration and fees', 7, '% of price', { min: 0, max: 30 }),
      int('yrs', 'Compare over', 20, 'years', { min: 1, max: 40 })],
    compute({ price, down, rate, tenure, rent, rentUp, appr, ret, own, fees, yrs }) {
      const loan = price * (1 - down / 100); const n = tenure * 12;
      const e = loan > 0 ? emi(loan, rate, n) : 0;
      const mr = (1 + ret / 100) ** (1 / 12) - 1;
      let bal = loan; let renter = price * (down + fees) / 100; let buyer = 0; let r = rent; let value = price;
      const rows = [];
      for (let m = 1; m <= yrs * 12; m++) {
        const pay = m <= n ? e : 0;
        if (m <= n) bal = bal * (1 + rate / 1200) - pay;
        const buyCost = pay + (value * own / 100) / 12;
        renter = renter * (1 + mr) + Math.max(0, buyCost - r);
        buyer = buyer * (1 + mr) + Math.max(0, r - buyCost);
        value *= (1 + appr / 100) ** (1 / 12);
        if (m % 12 === 0) {
          rows.push([m / 12, Math.round(r), Math.round(value), Math.round(Math.max(0, bal)), Math.round(value - Math.max(0, bal) + buyer), Math.round(renter)]);
          r *= 1 + rentUp / 100;
        }
      }
      const last = rows[rows.length - 1];
      const diff = last[4] - last[5];
      return { rows: [{ label: 'Home loan EMI', value: Math.round(e), fmt: 'money' }, { label: 'Net worth if you buy', value: last[4], fmt: 'money' },
        { label: 'Net worth if you rent and invest', value: last[5], fmt: 'money' },
        { label: 'Verdict', value: diff >= 0 ? `Buying is ahead by ₹${Math.round(diff).toLocaleString('en-IN')}` : `Renting is ahead by ₹${Math.round(-diff).toLocaleString('en-IN')}` }],
      table: { head: ['Year', 'Rent/month', 'Home value', 'Loan balance', 'Buyer net worth', 'Renter net worth'], rows } };
    },
    note: 'The renter invests the down payment and fees plus any month the ownership cost exceeds rent; the buyer invests any month rent exceeds ownership cost. Taxes and selling costs are ignored.' },

  { id: 'home-affordability', name: 'Home affordability calculator', type: 'calc', group: 'Property and renting',
    desc: 'How much home loan and property price you can afford from your income, existing EMIs and the bank\'s FOIR limit.',
    keywords: ['home affordability', 'how much house can i afford', 'home loan eligibility', 'foir', 'loan eligibility'],
    inputs: [num('inc', 'Net monthly income', 120000, '₹', { gt: 0, max: 1e9 }), num('emis', 'Existing EMIs', 10000, '₹/month', { min: 0, max: 1e9 }),
      num('foir', 'FOIR limit', 50, '% of income', { gt: 0, max: 100, help: 'Fixed obligations to income ratio your lender allows' }),
      num('rate', 'Loan rate', 8.5, '% p.a.', { min: 0, max: 30 }), int('tenure', 'Tenure', 20, 'years', { min: 1, max: 40 }),
      num('dp', 'Down payment available', 1500000, '₹', { min: 0, max: 1e11 }), num('ltv', 'Max loan-to-value', 80, '%', { gt: 0, max: 100 })],
    compute({ inc, emis, foir, rate, tenure, dp, ltv }) {
      const e = inc * foir / 100 - emis;
      if (e <= 0) fail('Existing EMIs already use up the FOIR limit');
      const byIncome = loanFor(e, rate, tenure * 12);
      const byLtv = ltv < 100 ? dp * ltv / (100 - ltv) : Infinity;
      const loan = Math.min(byIncome, byLtv);
      return [{ label: 'Affordable property price', value: Math.round(loan + dp), fmt: 'money' }, { label: 'Maximum loan', value: Math.round(loan), fmt: 'money' },
        { label: 'EMI', value: Math.round(emi(loan, rate, tenure * 12)), fmt: 'money' }, { label: 'Max EMI by FOIR', value: Math.round(e), fmt: 'money' },
        { label: 'Limited by', value: byIncome <= byLtv ? 'Income (FOIR)' : 'Down payment (LTV)' }];
    },
    formula: 'Max EMI = income × FOIR − existing EMIs; loan = EMI × [(1+i)ⁿ − 1] ÷ [i(1+i)ⁿ]; loan ≤ down payment × LTV ÷ (1 − LTV)' },

  { id: 'carpet-builtup-area', name: 'Carpet, built-up and super built-up area', type: 'calc', group: 'Property and renting',
    desc: 'Convert between carpet, built-up and super built-up area using the wall and loading percentages from your builder.',
    keywords: ['carpet area', 'built up area', 'super built up area', 'loading factor', 'rera carpet area', 'saleable area'],
    inputs: [sel('from', 'I know the', [['c', 'Carpet area'], ['b', 'Built-up area'], ['s', 'Super built-up area']], 's'), num('a', 'Area', 1200, 'sq ft', { gt: 0, max: 1e8 }),
      num('wall', 'Walls and balconies (built-up over carpet)', 15, '%', { min: 0, max: 100 }), num('load', 'Loading (super over built-up)', 25, '%', { min: 0, max: 200 }),
      num('rate', 'Rate (optional)', '', '₹ per sq ft of super built-up', { optional: true, gt: 0, max: 1e7 })],
    compute({ from, a, wall, load, rate }) {
      const c = from === 'c' ? a : from === 'b' ? a / (1 + wall / 100) : a / (1 + wall / 100) / (1 + load / 100);
      const b = c * (1 + wall / 100); const s = b * (1 + load / 100);
      return [{ label: 'Carpet area', value: round(c), unit: 'sq ft', fmt: 'int' }, { label: 'Built-up area', value: round(b), unit: 'sq ft', fmt: 'int' },
        { label: 'Super built-up area', value: round(s), unit: 'sq ft', fmt: 'int' }, { label: 'Carpet as % of super', value: round(c / s * 100, 1), fmt: 'pct' },
        rate != null ? { label: 'Total price', value: Math.round(s * rate), fmt: 'money' } : null,
        rate != null ? { label: 'Effective rate per carpet sq ft', value: Math.round(s * rate / c), fmt: 'money' } : null];
    },
    note: 'Under RERA, prices must be quoted on carpet area. Ask your builder for the actual loading.' },

  { id: 'price-per-sqft', name: 'Price per square foot', type: 'calc', group: 'Property and renting',
    desc: 'Rate per sq ft, sq m and sq yd (gaj) for a property, including extra charges.',
    keywords: ['price per sq ft', 'rate per square foot', 'per gaj rate', 'property rate', 'sq yard rate'],
    inputs: [num('price', 'Total price', 7500000, '₹', { gt: 0, max: 1e12 }), num('extra', 'Extra charges (parking, PLC, etc.)', 0, '₹', { min: 0, max: 1e12 }),
      num('a', 'Area', 1250, null, { gt: 0, max: 1e9 }), sel('au', 'Area unit', Object.entries(AREA_U).map(([k, [n]]) => [k, n]), 'sqft')],
    compute({ price, extra, a, au }) {
      const m2 = a * AREA_U[au][1]; const p = price + extra;
      return [{ label: 'Per sq ft', value: round(p / (m2 / SQFT)), fmt: 'money' }, { label: 'Per sq m', value: round(p / m2), fmt: 'money' },
        { label: 'Per sq yd (gaj)', value: round(p / (m2 / AREA_U.sqyd[1])), fmt: 'money' }, { label: 'Area', value: round(m2 / SQFT, 1), unit: 'sq ft' },
        extra > 0 ? { label: 'Base rate per sq ft (without extras)', value: round(price / (m2 / SQFT)), fmt: 'money' } : null];
    },
    formula: '1 sq ft = 0.09290304 m²; 1 sq yd = 9 sq ft' },

  { id: 'rent-split', name: 'Rent split by room size', type: 'calc', group: 'Property and renting',
    desc: 'Split rent fairly between flatmates by bedroom area, with a share of common space divided equally.',
    keywords: ['rent split', 'split rent by room size', 'flatmate rent', 'roommate rent calculator', 'pg rent share'],
    inputs: [num('rent', 'Total rent', 36000, '₹/month', { gt: 0, max: 1e9 }), num('common', 'Share split equally', 40, '%', { min: 0, max: 100, help: 'Part of rent for shared spaces (kitchen, hall)' }),
      { id: 'list', label: 'Rooms (name, area, people)', type: 'textarea', value: 'Master bedroom, 180, 1\nBedroom 2, 140, 1\nBedroom 3, 120, 1', help: 'People defaults to 1', maxLength: 5000 }],
    compute({ rent, common, list }) {
      const rooms = String(list).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
        const p = l.split(/\s*[,;\t]\s*/);
        const nums = p.filter(isNum).map(Number);
        if (!nums.length || nums.length > 2) fail(`Line ${i + 1}: enter area and optional number of people`);
        const [area, ppl = 1] = nums;
        if (area <= 0 || ppl < 1 || ppl > 20 || !Number.isInteger(ppl)) fail(`Line ${i + 1}: area must be positive and people a whole number 1–20`);
        return [p.filter((x) => !isNum(x)).join(' ').slice(0, 40) || `Room ${i + 1}`, area, ppl];
      });
      if (!rooms.length) fail('Enter at least one room');
      if (rooms.length > 30) fail('At most 30 rooms');
      const A = rooms.reduce((s, r) => s + r[1], 0); const P = rooms.reduce((s, r) => s + r[2], 0);
      const pool = rent * common / 100; const byArea = rent - pool;
      const rows = rooms.map(([n, a, p]) => { const t = byArea * a / A + pool * p / P; return [n, a, p, Math.round(t), Math.round(t / p)]; });
      return { rows: rows.map((r) => ({ label: r[0], value: r[3], fmt: 'money' })), table: { head: ['Room', 'Area', 'People', 'Room total', 'Per person'], rows } };
    },
    formula: 'Room share = (rent × (1 − common%)) × room area ÷ total area + rent × common% × people ÷ total people' },

  { id: 'rent-increase', name: 'Rent increase calculator', type: 'calc', group: 'Property and renting',
    desc: 'Rent after yearly increases (or the % increase between two rents), with a year-by-year schedule.',
    keywords: ['rent increase', 'rent hike', 'rent escalation', 'yearly rent increase', '5 percent increase', 'lease renewal'],
    inputs: [num('rent', 'Current rent', 20000, '₹/month', { gt: 0, max: 1e9 }), num('pct', 'Increase', 5, '% per year', { min: -50, max: 100 }),
      int('yrs', 'Years', 5, null, { min: 1, max: 30 }), num('newRent', 'Or new rent offered (optional)', '', '₹/month', { optional: true, gt: 0, max: 1e9 })],
    compute({ rent, pct, yrs, newRent }) {
      let r = rent; let total = 0; const rows = [];
      for (let y = 1; y <= yrs; y++) { rows.push([y, Math.round(r), Math.round(r * 12)]); total += r * 12; r *= 1 + pct / 100; }
      return { rows: [newRent != null ? { label: 'Increase offered', value: round((newRent / rent - 1) * 100, 2), fmt: 'pct' } : null,
        newRent != null ? { label: 'Extra per year', value: Math.round((newRent - rent) * 12), fmt: 'money' } : null,
        { label: `Rent in year ${yrs}`, value: rows[yrs - 1][1], fmt: 'money' }, { label: `Total rent over ${yrs} years`, value: Math.round(total), fmt: 'money' }],
      table: { head: ['Year', 'Monthly rent', 'Yearly rent'], rows } };
    } },
];

const TILE_SIZES = [['60x60', '60 × 60 cm (2 × 2 ft)'], ['80x80', '80 × 80 cm'], ['60x120', '60 × 120 cm'], ['30x30', '30 × 30 cm (1 × 1 ft)'], ['30x60', '30 × 60 cm'], ['20x120', '20 × 120 cm (plank)'], ['120x240', '120 × 240 cm (slab)']];
const HEATER_SIZES = [6, 10, 15, 25, 35, 50, 70, 100, 150, 200];

const interiors = [
  { id: 'curtain-fabric', name: 'Curtain fabric calculator', type: 'calc', group: 'Interiors and furnishing',
    desc: 'How many metres of fabric you need for curtains, with fullness, hems and pattern repeat.',
    keywords: ['curtain fabric', 'curtain cloth', 'how much fabric for curtains', 'parda kapda', 'drapes fabric'],
    inputs: [num('w', 'Rod / window width', 150, 'cm', { gt: 0, max: 5000 }), num('drop', 'Curtain drop (length)', 220, 'cm', { gt: 0, max: 1000 }),
      sel('full', 'Fullness', [['1.5', '1.5× (flat, eyelet light)'], ['2', '2× (standard)'], ['2.5', '2.5× (pinch pleat)'], ['3', '3× (very full)']], '2'),
      sel('fw', 'Fabric width', [['110', '110 cm (44")'], ['137', '137 cm (54")'], ['140', '140 cm'], ['150', '150 cm (60")'], ['280', '280 cm (wide width)']], '137'),
      int('panels', 'Number of panels', 2, null, { min: 1, max: 20 }), num('hem', 'Header + hem allowance', 30, 'cm', { min: 0, max: 100 }),
      num('side', 'Side hems per panel', 10, 'cm', { min: 0, max: 50 }), num('rep', 'Pattern repeat', 0, 'cm', { min: 0, max: 200 }),
      num('price', 'Fabric price (optional)', '', '₹ per metre', { optional: true, gt: 0, max: 1e6 })],
    compute({ w, drop, full, fw, panels, hem, side, rep, price }) {
      const need = w * +full + side * panels;
      const widths = Math.max(panels, Math.ceil(need / +fw - 1e-9));
      let cut = drop + hem;
      if (rep > 0) cut = Math.ceil(cut / rep - 1e-9) * rep;
      const m = widths * cut / 100;
      return [{ label: 'Fabric needed', value: round(m, 2), unit: 'm' }, { label: 'Fabric widths (drops)', value: widths, fmt: 'int' },
        { label: 'Cut length per drop', value: round(cut), unit: 'cm', fmt: 'int' }, { label: 'Widths per panel', value: round(widths / panels, 2) },
        price != null ? { label: 'Fabric cost', value: Math.round(m * price), fmt: 'money' } : null];
    },
    formula: 'Drops = ⌈(width × fullness + side hems) ÷ fabric width⌉; cut length = drop + allowance, rounded up to the pattern repeat' },

  { id: 'carpet-flooring', name: 'Flooring and carpet area calculator', type: 'calc', group: 'Interiors and furnishing',
    desc: 'Floor area with wastage, number of tiles and boxes, and carpet roll length for a room.',
    keywords: ['flooring calculator', 'tiles calculator', 'how many tiles', 'carpet area', 'vitrified tiles', 'wooden flooring', 'tile boxes' , 'flooring', 'laminate', 'vinyl', 'spc', 'boxes', 'sq ft', 'floor area'],
    inputs: [num('l', 'Room length', 12, null, { gt: 0, max: 1000 }), num('w', 'Room width', 10, null, { gt: 0, max: 1000 }), lenU('ft'),
      sel('tile', 'Tile size', TILE_SIZES, '60x60'), int('box', 'Tiles per box', 4, null, { min: 1, max: 100 }), num('waste', 'Wastage', 10, '%', { min: 0, max: 50 }),
      num('roll', 'Carpet roll width', 3.66, 'm', { gt: 0, max: 10 }), num('price', 'Price (optional)', '', '₹ per sq ft', { optional: true, gt: 0, max: 1e6 })],
    compute({ l, w, u, tile, box, waste, roll, price }) {
      const L = toM(l, u); const W = toM(w, u); const a = L * W;
      const [tl, tw] = tile.split('x').map((x) => +x / 100);
      const tiles = Math.ceil(a * (1 + waste / 100) / (tl * tw) - 1e-9);
      const strips = Math.ceil(Math.min(L, W) / roll - 1e-9);
      const boxes = Math.ceil(tiles / box);
      const coveragePerBox = (tl * tw * box) / SQFT;
      return [{ label: 'Floor area', value: round(a / SQFT, 1), unit: 'sq ft' }, { label: 'Floor area', value: round(a, 2), unit: 'm²' },
        { label: 'Area with wastage', value: round(a * (1 + waste / 100) / SQFT, 1), unit: 'sq ft' }, { label: 'Tiles needed', value: tiles, fmt: 'int' },
        { label: 'Boxes', value: boxes, fmt: 'int' }, { label: 'Coverage per box', value: round(coveragePerBox, 2), unit: 'sq ft' },
        { label: 'Coverage purchased', value: round(boxes * coveragePerBox, 2), unit: 'sq ft' },
        { label: 'Carpet roll length', value: round(strips * Math.max(L, W), 2), unit: `m (${strips} strip${strips > 1 ? 's' : ''})` },
        price != null ? { label: 'Material cost', value: Math.round(a * (1 + waste / 100) / SQFT * price), fmt: 'money' } : null,
        price != null ? { label: 'Cost per box', value: Math.round(coveragePerBox * price), fmt: 'money' } : null];
    },
    note: 'Add more wastage (12–15%) for diagonal laying or many cuts.' },

  { id: 'room-area-volume', name: 'Room area and volume calculator', type: 'calc', group: 'Interiors and furnishing',
    desc: 'Floor, ceiling and wall area (minus doors and windows) and air volume of a room.',
    keywords: ['room area', 'room volume', 'wall area', 'square feet of room', 'cubic feet', 'paintable area'],
    inputs: [num('l', 'Length', 12, null, { gt: 0, max: 1000 }), num('w', 'Width', 10, null, { gt: 0, max: 1000 }), num('h', 'Height', 10, null, { gt: 0, max: 200 }), lenU('ft'),
      int('doors', 'Doors', 1, null, { min: 0, max: 50, help: 'Each counted as 7 × 3 ft' }), int('wins', 'Windows', 1, null, { min: 0, max: 50, help: 'Each counted as 4 × 4 ft' })],
    compute({ l, w, h, u, doors, wins }) {
      const L = toM(l, u); const W = toM(w, u); const H = toM(h, u);
      const walls = 2 * (L + W) * H; const open = (doors * 21 + wins * 16) * SQFT;
      const f = (m2) => (u === 'ft' ? round(m2 / SQFT, 1) : round(m2, 2));
      const au = u === 'ft' ? 'sq ft' : 'm²';
      return [{ label: 'Floor area', value: f(L * W), unit: au }, { label: 'Wall area (gross)', value: f(walls), unit: au },
        { label: 'Wall area minus openings', value: f(Math.max(0, walls - open)), unit: au }, { label: 'Walls + ceiling (paintable)', value: f(Math.max(0, walls - open) + L * W), unit: au },
        { label: 'Volume', value: u === 'ft' ? round(L * W * H / FT ** 3) : round(L * W * H, 2), unit: u === 'ft' ? 'cu ft' : 'm³' }, { label: 'Volume', value: round(L * W * H * 1000), unit: 'litres', fmt: 'int' },
        { label: 'Perimeter', value: u === 'ft' ? round(2 * (l + w), 2) : round(2 * (L + W), 2), unit: u }];
    } },

  { id: 'tv-viewing-distance', name: 'TV size and viewing distance', type: 'calc', group: 'Appliances and utilities',
    desc: 'Ideal TV size for your sofa distance, or the best viewing distance for a TV, using SMPTE and THX viewing angles.',
    keywords: ['tv size calculator', 'tv viewing distance', 'which tv size', '55 inch tv distance', 'thx', 'smpte'],
    inputs: [sel('dir', 'I know the', [['size', 'TV size'], ['dist', 'Viewing distance']], 'size'), num('v', 'Value', 55, null, { gt: 0, max: 1000, help: 'Inches for TV size; metres or feet for distance' }),
      sel('du', 'Distance unit', [['m', 'metres'], ['ft', 'feet']], 'm')],
    compute({ dir, v, du }) {
      const wOf = (d) => d * 16 / Math.sqrt(337) * 0.0254; // 16:9 width (m) from diagonal (in)
      const show = (m) => (du === 'ft' ? `${round(m / FT, 1)} ft` : `${round(m, 2)} m`);
      const k = (deg) => 1 / (2 * Math.tan(deg / 2 * Math.PI / 180));
      const fourK = 1 / (3840 * Math.tan(Math.PI / 180 / 60)); // 1 arc-minute per pixel
      if (dir === 'size') {
        const w = wOf(v);
        return [{ label: 'SMPTE (30° field)', value: show(w * k(30)) }, { label: 'THX (40° field, cinematic)', value: show(w * k(40)) },
          { label: '4K full detail (closer than)', value: show(w * fourK) }, { label: 'Screen width × height', value: `${round(w * 100)} × ${round(w * 900 / 16)} cm` }];
      }
      const d = du === 'ft' ? v * FT : v;
      const diag = (m) => Math.round(m / 0.0254 * Math.sqrt(337) / 16);
      return [{ label: 'SMPTE size (30°)', value: diag(d / k(30)), unit: 'inch', fmt: 'int' }, { label: 'THX size (40°)', value: diag(d / k(40)), unit: 'inch', fmt: 'int' },
        { label: 'Largest useful 1080p size', value: diag(d / fourK / 2), unit: 'inch', fmt: 'int' }];
    },
    formula: 'Distance = screen width ÷ (2 tan(angle ÷ 2)); 16:9 width = diagonal × 16 ÷ √337' },

  { id: 'refrigerator-capacity', name: 'Refrigerator size guide', type: 'calc', group: 'Appliances and utilities',
    desc: 'Suggested fridge capacity in litres for your household size and shopping habits.',
    keywords: ['fridge size', 'refrigerator capacity', 'how many litres fridge', 'double door fridge', 'fridge for family'],
    inputs: [int('n', 'People in the house', 4, null, { min: 1, max: 30 }), sel('shop', 'Grocery shopping', [['d', 'Daily / fresh'], ['w', 'Weekly'], ['m', 'Monthly / bulk']], 'w'),
      sel('cook', 'Cooking at home', [['l', 'Light'], ['n', 'Regular'], ['h', 'Heavy (batch cooking, leftovers)']], 'n'), { id: 'guests', label: 'Frequent guests or entertaining', type: 'checkbox', value: false }],
    compute({ n, shop, cook, guests }) {
      // Heuristic: ~80 L base + ~60 L per person, scaled by shopping and cooking habits.
      const base = (80 + 60 * n) * { d: 0.85, w: 1, m: 1.25 }[shop] * { l: 0.9, n: 1, h: 1.15 }[cook] * (guests ? 1.1 : 1);
      const lo = Math.round(base * 0.9 / 10) * 10; const hi = Math.round(base * 1.1 / 10) * 10;
      return [{ label: 'Suggested capacity', value: `${lo}–${hi} litres` },
        { label: 'Typical type', value: base < 250 ? 'Single door (direct cool)' : base < 450 ? 'Double door (frost free)' : base < 600 ? 'Large double door / bottom freezer' : 'Side-by-side or French door' }];
    },
    note: 'A rule-of-thumb guide (about 80 L plus 60 L per person), not a manufacturer specification.' },

  { id: 'water-heater-size', name: 'Water heater (geyser) size calculator', type: 'calc', group: 'Appliances and utilities',
    desc: 'Geyser tank size from baths per day and temperatures, plus heat-up time for the heater power.',
    keywords: ['geyser size', 'water heater size', 'how many litre geyser', 'geyser heating time', 'storage water heater'],
    inputs: [int('n', 'Baths in a row (peak)', 2, null, { min: 1, max: 30 }), num('use', 'Warm water per bath', 40, 'L', { gt: 0, max: 500, help: 'Bucket bath ~30–40 L; shower ~60–80 L' }),
      num('tc', 'Cold water temperature', 15, '°C', { min: 0, max: 40 }), num('tu', 'Bathing temperature', 40, '°C', { min: 20, max: 60 }),
      num('th', 'Geyser set temperature', 60, '°C', { min: 30, max: 85 }), num('kw', 'Heater power', 2, 'kW', { gt: 0, max: 20 })],
    compute({ n, use, tc, tu, th, kw }) {
      if (tu <= tc) fail('Bathing temperature must be above cold water temperature');
      if (th <= tu) fail('Geyser temperature must be above bathing temperature');
      const frac = (tu - tc) / (th - tc);
      const hot = n * use * frac;
      const size = HEATER_SIZES.find((s) => s >= hot);
      const t = (size ?? hot) * 4.186 * (th - tc) / (kw * 0.95) / 60; // minutes; 95% element efficiency
      return [{ label: 'Hot water needed', value: round(hot, 1), unit: 'L' }, { label: 'Suggested tank size', value: size ? `${size} L` : `${Math.ceil(hot)} L or more (several heaters)` },
        { label: 'Hot water share of mix', value: round(frac * 100, 1), fmt: 'pct' }, { label: 'Heat-up time (full tank)', value: round(t), unit: 'min', fmt: 'int' },
        { label: 'Energy per full heat-up', value: round((size ?? hot) * 4.186 * (th - tc) / 3600 / 0.95, 2), unit: 'kWh' }];
    },
    formula: 'Hot fraction = (T_bath − T_cold) ÷ (T_geyser − T_cold); time = litres × 4.186 kJ/(kg·K) × ΔT ÷ power' },
];

const LPG = [['14.2', '14.2 kg domestic'], ['5', '5 kg (FTL / chhotu)'], ['19', '19 kg commercial'], ['47.5', '47.5 kg commercial']];

const utilities = [
  { id: 'lpg-cylinder-days', name: 'LPG cylinder days calculator', type: 'calc', group: 'Appliances and utilities',
    desc: 'How many days an LPG cylinder will last from your daily burner use, and when to book the next refill.',
    keywords: ['lpg cylinder', 'gas cylinder days', 'how long will gas cylinder last', 'cylinder booking', 'lpg consumption', 'gas khatam'],
    inputs: [sel('kg', 'Cylinder size', LPG, '14.2'), num('hrs', 'Burner hours per day', 2, 'h', { gt: 0, max: 24, help: 'Total of all burners' }),
      num('rate', 'Gas used per burner-hour', 0.16, 'kg/h', { gt: 0, max: 2, help: 'Small burner ~0.1, large ~0.2 kg/h; adjust to your stove' }),
      { id: 'start', label: 'Cylinder connected on', type: 'date', value: 'today' }, num('price', 'Refill price (optional)', '', '₹', { optional: true, gt: 0, max: 1e6 })],
    compute({ kg, hrs, rate, start, price }) {
      const days = +kg / (hrs * rate);
      if (days > 3650) fail('Daily use is too low: the cylinder would last over 10 years');
      const end = new Date(parseDate(start).getTime() + Math.floor(days) * DAY);
      return [{ label: 'Cylinder lasts', value: round(days), unit: 'days', fmt: 'int' }, { label: 'Expected to run out around', value: longDate(end) },
        { label: 'Refills per year', value: round(365 / days, 1) }, { label: 'Gas per day', value: round(hrs * rate, 3), unit: 'kg' },
        price != null ? { label: 'Cooking gas cost per year', value: Math.round(365 / days * price), fmt: 'money' } : null,
        price != null ? { label: 'Cost per day', value: round(price / days, 2), fmt: 'money' } : null];
    },
    formula: 'Days = cylinder kg ÷ (burner hours × kg per hour)' },

  { id: 'household-water-usage', name: 'Household water usage calculator', type: 'calc', group: 'Appliances and utilities',
    desc: 'Estimate daily and monthly water use by activity and compare with the 135 L per person per day benchmark.',
    keywords: ['water usage', 'water consumption', 'litres per day', 'water tank size', 'water bill', 'paani kharch'],
    inputs: [int('n', 'People', 4, null, { min: 1, max: 100 }), num('bath', 'Bathing per person', 40, 'L/day', { min: 0, max: 500 }),
      num('flush', 'Toilet flushes per person', 4, 'per day', { min: 0, max: 30 }), sel('fl', 'Flush tank', [['6', '6 L (dual flush full)'], ['9', '9 L'], ['12', '12 L (old cistern)'], ['4.5', '4.5 L (efficient)']], '9'),
      num('cook', 'Drinking and cooking per person', 10, 'L/day', { min: 0, max: 100 }), num('dish', 'Utensil washing', 40, 'L/day', { min: 0, max: 1000 }),
      num('wash', 'Washing-machine loads', 4, 'per week', { min: 0, max: 50 }), num('load', 'Water per load', 70, 'L', { min: 0, max: 500 }),
      num('other', 'Mopping, garden, car etc.', 30, 'L/day', { min: 0, max: 10000 }), num('tariff', 'Water tariff (optional)', '', '₹ per kL', { optional: true, min: 0, max: 10000 })],
    compute({ n, bath, flush, fl, cook, dish, wash, load, other, tariff }) {
      const parts = [['Bathing', n * bath], ['Toilet', n * flush * +fl], ['Drinking and cooking', n * cook], ['Utensils', dish], ['Laundry', wash * load / 7], ['Other', other]];
      const day = parts.reduce((s, p) => s + p[1], 0);
      return { rows: [{ label: 'Daily use', value: Math.round(day), unit: 'L', fmt: 'int' }, { label: 'Per person', value: Math.round(day / n), unit: 'L/day', fmt: 'int' },
        { label: 'Vs 135 L/person benchmark', value: day / n > 135 ? `${Math.round(day / n - 135)} L above` : `${Math.round(135 - day / n)} L below` },
        { label: 'Monthly (30 days)', value: round(day * 30 / 1000, 2), unit: 'kL' },
        tariff != null ? { label: 'Monthly cost', value: round(day * 30 / 1000 * tariff), fmt: 'money' } : null,
        { label: 'Overhead tank for 1 day + 50%', value: Math.ceil(day * 1.5 / 500) * 500, unit: 'L', fmt: 'int' }],
      table: { head: ['Use', 'Litres/day', 'Share %'], rows: parts.map(([k, v]) => [k, Math.round(v), day ? round(v / day * 100, 1) : 0]) } };
    },
    note: 'Benchmark: 135 L per capita per day for towns with sewerage (BIS IS 1172 / CPHEEO).' },
];

const GARDEN_AREA = { sqm: ['m²', 1], sqft: ['sq ft', SQFT], acre: ['acre', 4046.8564224], cent: ['cent', 40.468564224], ha: ['hectare', 1e4] };
const areaIn = (value = 10, u = 'sqm') => [num('a', 'Area', value, null, { gt: 0, max: 1e9 }), sel('au', 'Area unit', Object.entries(GARDEN_AREA).map(([k, [n]]) => [k, n]), u)];
const m2 = (a, au) => a * GARDEN_AREA[au][1];
// Chlorine products: available chlorine fraction (liquid: g per mL at the stated % w/v).
const CHLORINE = { cal: ['Calcium hypochlorite granules (65%)', 0.65, 'g'], liq: ['Sodium hypochlorite liquid (12.5%)', 0.125, 'mL'], bleach: ['Household bleach (5%)', 0.05, 'mL'],
  dichlor: ['Sodium dichlor granules (56%)', 0.56, 'g'], trichlor: ['Trichlor tablets/granules (90%)', 0.9, 'g'], bp: ['Bleaching powder (30%)', 0.3, 'g'] };
const garden = [
  { id: 'plant-spacing', name: 'Plant spacing calculator', type: 'calc', group: 'Garden and lawn',
    desc: 'How many plants fit in a bed for a given spacing, in square, rectangular or triangular (staggered) patterns.',
    keywords: ['plant spacing', 'how many plants', 'plants per bed', 'triangular spacing', 'hedge plants', 'garden layout'],
    inputs: [num('l', 'Bed length', 5, 'm', { gt: 0, max: 10000 }), num('w', 'Bed width', 1.2, 'm', { gt: 0, max: 10000 }),
      num('rs', 'Row spacing', 45, 'cm', { gt: 0, max: 2000 }), num('ps', 'Plant spacing in row', 30, 'cm', { gt: 0, max: 2000 }),
      sel('pat', 'Pattern', [['rect', 'Rectangular / square grid'], ['tri', 'Triangular (staggered, uses plant spacing)']], 'rect')],
    compute({ l, w, rs, ps, pat }) {
      const a = l * w; const r = rs / 100; const p = ps / 100;
      const byArea = pat === 'rect' ? a / (r * p) : a / (p * p * Math.sqrt(3) / 2);
      const rows = pat === 'rect' ? Math.floor(w / r + 1e-9) + 1 : Math.floor(w / (p * Math.sqrt(3) / 2) + 1e-9) + 1;
      const perRow = Math.floor(l / p + 1e-9) + 1;
      if (rows * perRow > 1e8) fail('Too many plants; check the spacing units (cm)');
      return [{ label: 'Plants (by area)', value: Math.round(byArea), fmt: 'int' }, { label: 'Plants (grid incl. edges)', value: pat === 'rect' ? rows * perRow : rows * perRow - Math.floor(rows / 2), fmt: 'int' },
        { label: 'Rows', value: rows, fmt: 'int' }, { label: 'Plants per row', value: perRow, fmt: 'int' }, { label: 'Area', value: round(a, 2), unit: 'm²' }];
    },
    formula: 'Rectangular: area ÷ (row × plant spacing); triangular: area ÷ (0.866 × spacing²)' },

  { id: 'seeds-per-area', name: 'Seeds per area calculator', type: 'calc', group: 'Garden and lawn',
    desc: 'Number of seeds and packets to sow an area, from spacing, seeds per spot and germination rate.',
    keywords: ['seeds needed', 'how many seeds', 'seed packets', 'sowing calculator', 'kitchen garden seeds', 'beej'],
    inputs: [...areaIn(10), num('rs', 'Row spacing', 30, 'cm', { gt: 0, max: 1000 }), num('ps', 'Spacing in row', 10, 'cm', { gt: 0, max: 1000 }),
      int('per', 'Seeds per spot', 2, null, { min: 1, max: 20 }), num('germ', 'Germination rate', 80, '%', { gt: 0, max: 100 }),
      num('spg', 'Seeds per gram (optional)', '', null, { optional: true, gt: 0, max: 1e6 }), num('pkt', 'Seeds per packet (optional)', '', null, { optional: true, gt: 0, max: 1e7 })],
    compute({ a, au, rs, ps, per, germ, spg, pkt }) {
      const spots = m2(a, au) / (rs / 100 * ps / 100);
      const seeds = Math.ceil(spots * per / (germ / 100));
      return [{ label: 'Planting spots', value: Math.round(spots), fmt: 'int' }, { label: 'Seeds needed', value: seeds, fmt: 'int' },
        spg != null ? { label: 'Seed weight', value: round(seeds / spg, 2), unit: 'g' } : null,
        pkt != null ? { label: 'Packets', value: Math.ceil(seeds / pkt), fmt: 'int' } : null];
    },
    formula: 'Seeds = area ÷ (row × plant spacing) × seeds per spot ÷ germination rate' },

  { id: 'soil-compost-volume', name: 'Soil and compost volume calculator', type: 'calc', group: 'Garden and lawn',
    desc: 'Potting mix, soil or compost needed for raised beds, round beds or pots, split by your mix ratio and bag size.',
    keywords: ['soil calculator', 'compost volume', 'potting mix', 'raised bed soil', 'grow bag', 'cocopeat', 'mitti'],
    inputs: [sel('shape', 'Shape', [['rect', 'Rectangular bed'], ['round', 'Round bed / pot']], 'rect'), num('l', 'Length or diameter', 120, 'cm', { gt: 0, max: 1e5 }),
      num('w', 'Width (rectangular)', 60, 'cm', { gt: 0, max: 1e5 }), num('d', 'Depth', 30, 'cm', { gt: 0, max: 1000 }), int('n', 'Number of beds/pots', 1, null, { min: 1, max: 10000 }),
      { id: 'mix', label: 'Mix ratio (soil : compost : cocopeat)', type: 'text', value: '2:1:1', maxLength: 50 }, num('bag', 'Bag size', 40, 'L', { gt: 0, max: 5000 })],
    compute({ shape, l, w, d, n, mix, bag }) {
      const L = (shape === 'rect' ? l * w * d : Math.PI * (l / 2) ** 2 * d) / 1000 * n;
      const parts = String(mix).split(/[:\s,/]+/).filter(Boolean);
      if (!parts.length || parts.length > 6 || !parts.every(isNum) || parts.some((x) => +x < 0)) fail('Mix ratio must look like 2:1:1');
      const tot = parts.reduce((s, x) => s + +x, 0);
      if (tot <= 0) fail('Mix ratio must have a positive part');
      const names = ['Soil', 'Compost', 'Cocopeat', 'Part 4', 'Part 5', 'Part 6'];
      return [{ label: 'Total volume', value: round(L, 1), unit: 'L' }, { label: 'Volume', value: round(L / 1000, 3), unit: 'm³' }, { label: 'Volume', value: round(L / 28.316846592, 2), unit: 'cu ft' },
        { label: 'Bags', value: Math.ceil(L / bag - 1e-9), fmt: 'int' }, ...parts.map((x, i) => ({ label: names[i], value: round(L * +x / tot, 1), unit: 'L' }))];
    },
    note: 'Fresh mix settles 10–20%; buy a little extra.' },

  { id: 'lawn-seed-fertilizer', name: 'Lawn seed and fertilizer calculator', type: 'calc', group: 'Garden and lawn',
    desc: 'Grass seed and fertilizer quantities for a lawn from your seeding rate and nitrogen target.',
    keywords: ['lawn seed', 'grass seed calculator', 'lawn fertilizer', 'overseeding', 'nitrogen per sq m', 'garden lawn'],
    inputs: [...areaIn(100), num('seed', 'Seeding rate', 30, 'g/m²', { min: 0, max: 200, help: 'See seed pack; overseeding is usually half' }),
      num('n', 'Nitrogen per application', 4, 'g N/m²', { min: 0, max: 50 }), num('pctN', 'Fertilizer N content', 46, '%', { gt: 0, max: 100, help: 'Urea 46%, 10-26-26 is 10%' }),
      num('bagKg', 'Fertilizer bag size', 5, 'kg', { gt: 0, max: 1000 })],
    compute({ a, au, seed, n, pctN, bagKg }) {
      const A = m2(a, au); const fert = A * n / (pctN / 100) / 1000;
      return [{ label: 'Lawn area', value: round(A, 1), unit: 'm²' }, { label: 'Grass seed', value: round(A * seed / 1000, 2), unit: 'kg' },
        { label: 'Fertilizer product', value: round(fert, 2), unit: 'kg' }, { label: 'Product per m²', value: round(n / (pctN / 100), 1), unit: 'g/m²' },
        { label: 'Bags', value: Math.ceil(fert / bagKg - 1e-9), fmt: 'int' }];
    },
    formula: 'Product = area × N rate ÷ N fraction' },

  { id: 'pool-volume-chlorine', name: 'Pool volume and chlorine dose', type: 'calc', group: 'Pool and pet care',
    desc: 'Swimming pool or tank volume and the amount of chlorine product needed to raise free chlorine by a target ppm.',
    keywords: ['pool volume', 'chlorine dose', 'swimming pool chlorine', 'ppm chlorine', 'tank chlorination', 'bleaching powder dose'],
    inputs: [sel('shape', 'Shape', [['rect', 'Rectangular'], ['round', 'Round'], ['oval', 'Oval']], 'rect'), num('l', 'Length or diameter', 10, 'm', { gt: 0, max: 1000 }),
      num('w', 'Width', 5, 'm', { gt: 0, max: 1000 }), num('d1', 'Shallow-end depth', 1, 'm', { gt: 0, max: 50 }), num('d2', 'Deep-end depth', 2, 'm', { gt: 0, max: 50 }),
      num('ppm', 'Raise free chlorine by', 2, 'ppm (mg/L)', { gt: 0, max: 100 }), sel('prod', 'Chlorine product', Object.entries(CHLORINE).map(([k, [n]]) => [k, n]), 'cal')],
    compute({ shape, l, w, d1, d2, ppm, prod }) {
      const d = (d1 + d2) / 2;
      const V = (shape === 'rect' ? l * w : shape === 'round' ? Math.PI * (l / 2) ** 2 : Math.PI / 4 * l * w) * d * 1000;
      const pure = V * ppm / 1000;
      const [, f, u] = CHLORINE[prod];
      return [{ label: 'Volume', value: Math.round(V), unit: 'L', fmt: 'int' }, { label: 'Volume', value: round(V / 1000, 2), unit: 'm³' },
        { label: 'Volume', value: Math.round(V / 3.785411784), unit: 'US gal', fmt: 'int' }, { label: 'Available chlorine needed', value: round(pure, 1), unit: 'g' },
        { label: 'Product dose', value: round(pure / f, 1), unit: u }];
    },
    note: 'Pre-dissolve granules, add with the pump running and test after a few hours. Wear gloves and never mix chlorine products.',
    formula: 'Available chlorine (g) = litres × ppm ÷ 1000; product = that ÷ available fraction' },

  { id: 'aquarium-volume', name: 'Aquarium volume and stocking', type: 'calc', group: 'Pool and pet care',
    desc: 'Aquarium water volume, weight and a rough fish stocking guide (1 inch of fish per US gallon).',
    keywords: ['aquarium volume', 'fish tank litres', 'how many fish', 'tank capacity', 'stocking calculator', 'machli ghar'],
    inputs: [sel('shape', 'Shape', [['rect', 'Rectangular'], ['cyl', 'Cylinder'], ['bow', 'Bow front (approx.)']], 'rect'), num('l', 'Length or diameter', 60, 'cm', { gt: 0, max: 10000 }),
      num('w', 'Width (depth front to back)', 30, 'cm', { gt: 0, max: 10000 }), num('h', 'Height', 36, 'cm', { gt: 0, max: 10000 }),
      num('gap', 'Gap from water to top', 3, 'cm', { min: 0, max: 1000 }), num('sub', 'Substrate and decor', 10, '% of volume', { min: 0, max: 90 })],
    compute({ shape, l, w, h, gap, sub }) {
      if (gap >= h) fail('Water gap must be less than the height');
      const hw = h - gap;
      const base = shape === 'rect' ? l * w : shape === 'cyl' ? Math.PI * (l / 2) ** 2 : l * w * 1.1;
      const gross = base * h / 1000; const water = base * hw / 1000 * (1 - sub / 100);
      const gal = water / 3.785411784;
      return [{ label: 'Gross volume', value: round(gross, 1), unit: 'L' }, { label: 'Actual water', value: round(water, 1), unit: 'L' }, { label: 'Actual water', value: round(gal, 1), unit: 'US gal' },
        { label: 'Water weight', value: round(water, 1), unit: 'kg' }, { label: 'Stocking (1 inch per gallon)', value: `${round(gal, 1)} inches (${round(gal * 2.54, 1)} cm) of adult fish` }];
    },
    note: 'The inch-per-gallon rule is only for small community fish; large, messy or territorial fish need far more space and filtration.' },

  { id: 'pet-age', name: 'Dog and cat age in human years', type: 'calc', group: 'Pool and pet care',
    desc: 'Convert your dog\'s or cat\'s age to human years using the AVMA size-based dog chart and the standard cat scale.',
    keywords: ['dog age', 'cat age', 'dog years', 'pet age calculator', 'human years', 'kutte ki umar'],
    inputs: [sel('sp', 'Pet', [['dog', 'Dog'], ['cat', 'Cat']], 'dog'), sel('size', 'Dog size (adult weight)', [['s', 'Small (up to 9 kg)'], ['m', 'Medium (10–23 kg)'], ['l', 'Large (24–40 kg)'], ['g', 'Giant (over 40 kg)']], 'm'),
      num('y', 'Age', 5, 'years', { min: 0, max: 40 })],
    compute({ sp, size, y }) {
      const hy = petHumanAge(sp, size, y);
      const stage = sp === 'cat' ? (y < 0.5 ? 'Kitten' : y < 2 ? 'Junior' : y < 7 ? 'Prime adult' : y < 11 ? 'Mature adult' : y < 15 ? 'Senior' : 'Geriatric')
        : (y < 1 ? 'Puppy' : hy < 50 ? 'Adult' : 'Senior');
      return [{ label: 'Human-equivalent age', value: round(hy), unit: 'years', fmt: 'int' }, { label: 'Life stage', value: stage },
        sp === 'dog' && y >= 1 ? { label: 'Epigenetic-clock estimate (Wang 2020)', value: round(16 * Math.log(y) + 31), unit: 'years', fmt: 'int' } : null];
    },
    note: 'Dog figures follow the AVMA chart by size; cats count 15 years for year one, 24 at two, then 4 per year.' },
];

export default [...property, ...interiors, ...utilities, ...garden];
