import { fail, round } from '../core/kit.js';
import {
  IN_MM, awgDiameter, awgName, parseAwg, SWG, IEC_MM2, METRIC_THREADS, INCH_THREADS, NUMBER_DRILLS, LETTER_DRILLS,
  FRACTION_DRILLS, parseDrill, PIPES, SHEET_GAUGES, NAILS, GRIT, SPEED_RATING, decodeTyre,
} from '../lib/sizes-hardware.js';

const IN = IN_MM;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const halfRound = (x) => Math.round(x * 2) / 2;
const nearest = (list, x, key = (e) => e[1]) => list.reduce((best, e) => (Math.abs(key(e) - x) < Math.abs(key(best) - x) ? e : best));
const dims = (w, h, d = 1) => `${round(w, d)} × ${round(h, d)}`;

/** "16:9" for exact ratios (up to 6 decimals), else "1.7778:1". */
export function ratioText(w, h) {
  for (let k = 0; k <= 6; k++) {
    const a = w * 10 ** k;
    const b = h * 10 ** k;
    if (Math.abs(a - Math.round(a)) < 1e-9 && Math.abs(b - Math.round(b)) < 1e-9 && a < 1e15 && b < 1e15) {
      const g = gcd(Math.round(a), Math.round(b));
      return `${Math.round(a) / g}:${Math.round(b) / g}`;
    }
  }
  return `${round(w / h, 4)}:1`;
}

/** ISO 216 / 269 series: n-th size from the 0-size by halving the long side (floored to whole mm). */
export function isoSize(series, n) {
  let [w, h] = { A: [841, 1189], B: [1000, 1414], C: [917, 1297] }[series];
  for (let i = 0; i < n; i++) [w, h] = [Math.floor(h / 2), w];
  return [w, h];
}

const PAPER = [
  ...['A', 'B', 'C'].flatMap((s) => Array.from({ length: 11 }, (_, n) => [`${s}${n}`, `${s}${n}`, ...isoSize(s, n), s === 'C' ? 'ISO C (envelopes)' : `ISO ${s}`])),
  ...[
    ['letter', 'US Letter', 8.5, 11], ['legal', 'US Legal', 8.5, 14], ['tabloid', 'Tabloid / Ledger', 11, 17],
    ['executive', 'Executive', 7.25, 10.5], ['statement', 'Half letter / Statement', 5.5, 8.5], ['junior-legal', 'Junior legal', 5, 8],
    ['gov-letter', 'Government letter', 8, 10.5],
    ['ansi-c', 'ANSI C', 17, 22], ['ansi-d', 'ANSI D', 22, 34], ['ansi-e', 'ANSI E', 34, 44],
    ['arch-a', 'Arch A', 9, 12], ['arch-b', 'Arch B', 12, 18], ['arch-c', 'Arch C', 18, 24], ['arch-d', 'Arch D', 24, 36],
    ['arch-e', 'Arch E', 36, 48], ['arch-e1', 'Arch E1', 30, 42],
  ].map(([v, l, w, h]) => [v, l, w * IN, h * IN, 'North American']),
  ['f4', 'Foolscap / F4 (India)', 210, 330, 'Other'],
  ['dl', 'DL envelope', 110, 220, 'Envelopes'],
  ...[['env-10', '#10 envelope', 4.125, 9.5], ['env-9', '#9 envelope', 3.875, 8.875], ['env-634', '#6¾ envelope', 3.625, 6.5],
    ['monarch', 'Monarch envelope', 3.875, 7.5], ['a7-env', 'A7 invitation envelope', 5.25, 7.25]]
    .map(([v, l, w, h]) => [v, l, w * IN, h * IN, 'Envelopes']),
];

const PRINTS = [
  ['2x3', 'Wallet 2×3 in', 2, 3], ['3.5x5', '3.5×5 in (3R)', 3.5, 5], ['4x6', '4×6 in (4R, postcard)', 4, 6], ['5x7', '5×7 in (5R)', 5, 7],
  ['6x8', '6×8 in (6R)', 6, 8], ['8x10', '8×10 in (8R)', 8, 10], ['8x12', '8×12 in (8R+)', 8, 12], ['10x12', '10×12 in (10R)', 10, 12],
  ['11x14', '11×14 in', 11, 14], ['12x16', '12×16 in', 12, 16], ['12x18', '12×18 in (12R+)', 12, 18], ['16x20', '16×20 in', 16, 20],
  ['20x24', '20×24 in', 20, 24], ['20x30', '20×30 in', 20, 30], ['24x36', '24×36 in (poster)', 24, 36],
  ['passport-in', 'Passport photo India / ICAO (35×45 mm)', 35 / IN, 45 / IN], ['passport-us', 'Passport photo US (2×2 in)', 2, 2],
];

const COMMON_RATIOS = [['1:1', 1], ['5:4', 1.25], ['4:3', 4 / 3], ['3:2', 1.5], ['16:10', 1.6], ['16:9', 16 / 9], ['1.85:1', 1.85], ['2:1', 2], ['21:9 (64:27)', 64 / 27], ['2.39:1', 2.39]];

const paperScreens = [
  {
    id: 'paper-size', name: 'Paper size chart (A4, Letter, envelopes)', type: 'calc', group: 'Paper, print and screens',
    desc: 'Dimensions of ISO A, B and C paper, US Letter/Legal, ANSI, Arch and envelope sizes in mm, inches and pixels at any DPI.',
    keywords: ['a4 size', 'a3', 'a5', 'paper dimensions', 'letter size', 'legal size', 'envelope size', 'dl', 'c4', 'b5', 'iso 216', 'pixels', 'foolscap'],
    inputs: [
      { id: 'size', label: 'Paper size', type: 'select', value: 'A4', options: PAPER.map(([v, l, , , g]) => [v, `${l} — ${g}`]) },
      { id: 'orient', label: 'Orientation', type: 'select', value: 'portrait', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
      { id: 'dpi', label: 'Resolution', type: 'number', unit: 'DPI', value: 300, gt: 0, max: 10000 },
    ],
    compute({ size, orient, dpi }) {
      const [, label, a, b, family] = PAPER.find(([v]) => v === size);
      const [w, h] = orient === 'landscape' ? [b, a] : [a, b];
      const px = (mm) => Math.round((mm / IN) * dpi);
      return {
        rows: [
          { label: `${label} (mm)`, value: `${dims(w, h)} mm` },
          { label: 'Inches', value: `${dims(w / IN, h / IN, 2)} in` },
          { label: 'Centimetres', value: `${dims(w / 10, h / 10, 2)} cm` },
          { label: `Pixels at ${round(dpi, 2)} DPI`, value: `${px(w)} × ${px(h)} px` },
          { label: 'Area', value: (w * h) / 1e6, unit: 'm²', fmt: 4 },
          { label: 'Aspect ratio (long : short)', value: `${round(Math.max(w, h) / Math.min(w, h), 4)} : 1` },
          { label: 'Family', value: family },
        ],
        table: {
          caption: 'All sizes (portrait, mm and inches)',
          head: ['Size', 'Width (mm)', 'Height (mm)', 'Width (in)', 'Height (in)'],
          rows: PAPER.map(([, l, pw, ph]) => [l, round(pw, 1), round(ph, 1), round(pw / IN, 2), round(ph / IN, 2)]),
        },
      };
    },
    formula: 'ISO 216: A0 = 841 × 1189 mm (1 m², ratio √2); each next size halves the long side (rounded down).\nB0 = 1000 × 1414 mm, C0 = 917 × 1297 mm. Pixels = inches × DPI.',
  },

  {
    id: 'photo-print-size', name: 'Photo print size and resolution calculator', type: 'calc', group: 'Paper, print and screens',
    desc: 'Pixels and megapixels needed for 4×6, 5×7, 8×10, passport and poster photo prints, and the effective DPI of your image.',
    keywords: ['photo print size', '4x6', '5x7', '8x10', '4r', 'passport photo size', 'print resolution', 'megapixels', 'dpi', 'photo quality'],
    inputs: [
      { id: 'size', label: 'Print size', type: 'select', value: '4x6', options: PRINTS.map(([v, l]) => [v, l]) },
      { id: 'dpi', label: 'Target resolution', type: 'number', unit: 'DPI', value: 300, gt: 0, max: 5000 },
      { id: 'pw', label: 'Your image width (optional)', type: 'int', unit: 'px', value: 4000, min: 1, max: 1e6, optional: true },
      { id: 'ph', label: 'Your image height (optional)', type: 'int', unit: 'px', value: 3000, min: 1, max: 1e6, optional: true },
    ],
    compute({ size, dpi, pw, ph }) {
      const [, , a, b] = PRINTS.find(([v]) => v === size);
      const [w, h] = [Math.min(a, b), Math.max(a, b)];
      const rows = [
        { label: `Pixels needed at ${round(dpi, 2)} DPI`, value: `${Math.round(w * dpi)} × ${Math.round(h * dpi)} px` },
        { label: 'Megapixels needed', value: (w * dpi * h * dpi) / 1e6, unit: 'MP', fmt: 2 },
        { label: 'Print size', value: `${dims(w * IN, h * IN)} mm (${dims(w, h, 2)} in)` },
        { label: 'Aspect ratio', value: ratioText(w, h) },
      ];
      if (pw != null && ph != null) {
        const eff = Math.min(Math.max(pw, ph) / h, Math.min(pw, ph) / w);
        const q = eff >= 300 ? 'Excellent' : eff >= 200 ? 'Good' : eff >= 150 ? 'Acceptable' : 'Low (may look soft)';
        rows.push({ label: 'Effective DPI of your image', value: eff, fmt: 0 }, { label: 'Expected quality', value: q });
        if (Math.abs(Math.max(pw, ph) / Math.min(pw, ph) - h / w) > 0.02) rows.push({ label: 'Cropping', value: 'Image aspect ratio differs from the print; some cropping is needed' });
      }
      return {
        rows,
        table: {
          caption: `Pixels needed at ${round(dpi, 2)} DPI`,
          head: ['Print', 'Width (px)', 'Height (px)', 'Megapixels'],
          rows: PRINTS.map(([, l, x, y]) => [l, Math.round(Math.min(x, y) * dpi), Math.round(Math.max(x, y) * dpi), round((x * y * dpi * dpi) / 1e6, 2)]),
        },
      };
    },
    formula: 'Pixels = print size (in) × DPI; effective DPI = image pixels ÷ print inches (limited by the tighter side).\n300 DPI is photo quality; 150–200 DPI is fine for large prints viewed from a distance.',
  },

  {
    id: 'screen-size', name: 'Screen size and PPI calculator', type: 'calc', group: 'Paper, print and screens',
    desc: 'Convert a screen diagonal to width and height (or back) and find pixel density (PPI), dot pitch and retina viewing distance.',
    keywords: ['screen size', 'tv size', 'monitor size', 'diagonal', 'ppi', 'pixel density', 'dot pitch', 'inch to cm tv', 'laptop screen', 'retina'],
    inputs: [
      { id: 'mode', label: 'Calculate from', type: 'select', value: 'diag', options: [['diag', 'Diagonal'], ['wh', 'Width and height']] },
      { id: 'unit', label: 'Length unit', type: 'select', value: 'in', options: [['in', 'Inches'], ['cm', 'Centimetres']] },
      { id: 'd', label: 'Diagonal', type: 'number', value: 15.6, gt: 0, max: 10000, help: 'Used when calculating from the diagonal' },
      { id: 'w', label: 'Width', type: 'number', value: 13.6, gt: 0, max: 10000, help: 'Used when calculating from width and height' },
      { id: 'h', label: 'Height', type: 'number', value: 7.65, gt: 0, max: 10000 },
      { id: 'rx', label: 'Horizontal resolution', type: 'int', unit: 'px', value: 1920, min: 1, max: 100000 },
      { id: 'ry', label: 'Vertical resolution', type: 'int', unit: 'px', value: 1080, min: 1, max: 100000 },
    ],
    compute({ mode, unit, d, w, h, rx, ry }) {
      const k = unit === 'cm' ? 1 / 2.54 : 1;
      let W; let H; let D;
      if (mode === 'wh') {
        [W, H] = [w * k, h * k];
        D = Math.hypot(W, H);
      } else {
        D = d * k;
        const r = Math.hypot(rx, ry);
        [W, H] = [(D * rx) / r, (D * ry) / r];
      }
      const ppi = Math.hypot(rx, ry) / D;
      return [
        { label: 'Pixel density', value: ppi, unit: 'PPI', fmt: 1 },
        { label: 'Diagonal', value: `${round(D, 2)} in (${round(D * 2.54, 1)} cm)` },
        { label: 'Width × height', value: `${dims(W, H, 2)} in (${dims(W * 2.54, H * 2.54, 1)} cm)` },
        { label: 'Screen area', value: W * H, unit: 'in²', fmt: 1 },
        { label: 'Resolution aspect ratio', value: ratioText(rx, ry) },
        { label: 'Dot (pixel) pitch', value: IN / ppi, unit: 'mm', fmt: 4 },
        { label: 'Total pixels', value: (rx * ry) / 1e6, unit: 'MP', fmt: 2 },
        { label: '"Retina" distance (1 arc-minute per pixel)', value: `${round(3438 / ppi, 1)} in (${round((3438 / ppi) * 2.54, 0)} cm)` },
      ];
    },
    formula: 'Width = D·r/√(r²+1), height = D/√(r²+1), r = aspect ratio\nPPI = √(px_w² + px_h²) / diagonal (in)\nRetina distance ≈ 3438 / PPI inches',
    note: 'When calculating from the diagonal the aspect ratio is taken from the resolution (square pixels assumed). Advertised sizes are often rounded.',
  },

  {
    id: 'aspect-ratio-calculator', name: 'Aspect ratio calculator', type: 'calc', group: 'Paper, print and screens',
    desc: 'Simplify an aspect ratio (1920×1080 → 16:9) and find the missing width or height when resizing images or videos.',
    keywords: ['aspect ratio', '16:9', '4:3', 'resize', 'image size', 'video resolution', 'ratio calculator', 'width height'],
    inputs: [
      { id: 'w', label: 'Original width', type: 'number', value: 1920, gt: 0 },
      { id: 'h', label: 'Original height', type: 'number', value: 1080, gt: 0 },
      { id: 'nw', label: 'New width (optional)', type: 'number', value: 1280, gt: 0, optional: true },
      { id: 'nh', label: 'New height (optional)', type: 'number', value: null, gt: 0, optional: true },
    ],
    compute({ w, h, nw, nh }) {
      const r = w / h;
      const [name] = nearest(COMMON_RATIOS, r);
      const rows = [
        { label: 'Aspect ratio', value: ratioText(w, h) },
        { label: 'Decimal ratio', value: r, fmt: 4 },
        { label: 'Closest common ratio', value: name },
        { label: 'Orientation', value: r > 1 ? 'Landscape' : r < 1 ? 'Portrait' : 'Square' },
      ];
      if (nw != null) rows.splice(0, 0, { label: `Height for width ${round(nw, 4)}`, value: nw / r, fmt: 2 });
      if (nh != null) rows.splice(nw != null ? 1 : 0, 0, { label: `Width for height ${round(nh, 4)}`, value: nh * r, fmt: 2 });
      return {
        rows,
        table: { caption: 'Same ratio at common widths', head: ['Width', 'Height'], rows: [480, 640, 1280, 1920, 2560, 3840].map((x) => [x, round(x / r, 2)]) },
      };
    },
    formula: 'Ratio = width ÷ GCD : height ÷ GCD\nNew height = new width × height ÷ width',
  },
];

/** Shoe systems as [id, label, last length (in) → size, size → last length]. Last ≈ foot + ⅔ in. */
const SHOE = [
  ['uk', 'UK (adult)', (L) => 3 * L - 25],
  ['us-m', 'US men', (L) => 3 * L - 24],
  ['us-w', 'US women', (L) => 3 * L - 22.5],
  ['eu', 'EU (Paris points)', (L) => 1.5 * L * 2.54],
  ['india', 'India (same as UK)', (L) => 3 * L - 25],
  ['uk-kids', 'UK kids', (L) => 3 * L - 12],
  ['us-kids', 'US kids', (L) => 3 * L - 11.5],
  ['cm', 'Foot length (cm)', (L) => (L - 2 / 3) * 2.54],
];
const SHOE_INV = {
  uk: (s) => (s + 25) / 3, 'us-m': (s) => (s + 24) / 3, 'us-w': (s) => (s + 22.5) / 3, eu: (s) => s / 1.5 / 2.54,
  india: (s) => (s + 25) / 3, 'uk-kids': (s) => (s + 12) / 3, 'us-kids': (s) => (s + 11.5) / 3, cm: (s) => s / 2.54 + 2 / 3,
};

const bands = (x, list) => (list.find(([max]) => x < max) || list[list.length - 1])[1];
const evenRound = (x) => 2 * Math.round(x / 2);
const KIDS_AGE = { 50: 'Newborn', 56: '0–3 months', 62: '3–6 months', 68: '6–9 months', 74: '9–12 months', 80: '12–18 months', 86: '18–24 months' };
const CLOTHING = {
  'men-tops': {
    label: "Men's shirts, T-shirts and jackets (chest)", min: 70, max: 150,
    calc(cm) {
      return [
        ['International', bands(cm, [[86, 'XS'], [94, 'S'], [102, 'M'], [110, 'L'], [118, 'XL'], [126, 'XXL'], [134, '3XL'], [Infinity, '4XL']])],
        ['UK / US / India (chest in)', evenRound(cm / 2.54)],
        ['EU / IT / FR', evenRound(cm / 2)],
      ];
    },
  },
  'men-trousers': {
    label: "Men's trousers and jeans (waist)", min: 60, max: 135,
    calc(cm) {
      const w = Math.round(cm / 2.54);
      return [
        ['Waist size (W, inches)', w],
        ['International', bands(w, [[30, 'XS'], [32, 'S'], [34, 'M'], [36, 'L'], [39, 'XL'], [42, 'XXL'], [Infinity, '3XL']])],
        ['EU', evenRound(w) + 16],
      ];
    },
  },
  women: {
    label: "Women's dresses and tops (bust)", min: 70, max: 140,
    calc(cm) {
      const uk = evenRound(8 + (2 * (cm - 84)) / 5);
      if (uk < 4 || uk > 30) fail('Measurement is outside the chart range (about 74–139 cm bust)');
      return [
        ['UK / Australia', uk],
        ['International', bands(uk, [[8, 'XS'], [12, 'S'], [16, 'M'], [20, 'L'], [24, 'XL'], [28, 'XXL'], [Infinity, '3XL']])],
        ['US', uk - 4],
        ['EU / Germany', uk + 28],
        ['France / Spain', uk + 30],
        ['Italy', uk + 32],
      ];
    },
  },
  kids: {
    label: 'Kids (height)', min: 45, max: 176,
    calc(cm) {
      const eu = Math.max(50, 50 + 6 * Math.ceil((cm - 50) / 6));
      const age = (eu - 80) / 6;
      const us = eu < 92 ? `${eu < 68 ? '0–6' : eu < 80 ? '6–12' : '12–24'} months` : age <= 4 ? `${age}T` : String(age <= 8 ? age : 2 * Math.ceil(age / 2));
      return [
        ['EU size (height cm)', eu],
        ['Approximate age', KIDS_AGE[eu] || `${age}–${age + 1} years`],
        ['UK (age)', eu < 92 ? KIDS_AGE[eu] : `${age}–${age + 1} years`],
        ['US', us],
      ];
    },
  },
};
const CLOTHING_STEPS = { 'men-tops': [80, 150, 4], 'men-trousers': [66, 122, 5], women: [74, 139, 5], kids: [50, 176, 6] };

const EU_CUPS = ['AA', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
const UK_CUPS = ['AA', 'A', 'B', 'C', 'D', 'DD', 'E', 'F', 'FF', 'G', 'GG', 'H'];
const US_CUPS = ['AA', 'A', 'B', 'C', 'D', 'DD (E)', 'DDD (F)', 'G', 'H', 'I', 'J', 'K'];

const ringDiameter = (us) => 11.63 + 0.8128 * us; // US/Canada ring size → inner diameter (mm)
const RING = {
  us: ['US / Canada', (s) => ringDiameter(s)],
  uk: ['UK / Australia (letter)', null],
  eu: ['EU / ISO (circumference mm)', (s) => s / Math.PI],
  in: ['India / Japan / Swiss (≈ circumference − 40)', (s) => (s + 40) / Math.PI],
  d: ['Inner diameter (mm)', (s) => s],
  c: ['Inner circumference (mm)', (s) => s / Math.PI],
};
const ukLetter = (circ) => {
  const i = halfRound((circ - 37.8) / 1.25); // UK A ≈ 37.8 mm, 1.25 mm per letter
  if (i < 0) return 'Below A';
  if (i > 25) return `Z+${Math.ceil(i - 25)}`;
  return String.fromCharCode(65 + Math.floor(i)) + (i % 1 ? '½' : '');
};

/** Mixed fraction to the nearest 1/den: frac(7.125) → '7 1/8', frac(0.4375, 16) → '7/16'. */
const frac = (x, den = 8) => {
  const n = Math.round(x * den);
  const r = n % den;
  const g = gcd(r, den);
  const whole = Math.floor(n / den);
  return r ? `${whole ? `${whole} ` : ''}${r / g}/${den / g}` : String(whole);
};
const lenUnit = { id: 'unit', label: 'Unit', type: 'select', value: 'cm', options: [['cm', 'Centimetres'], ['in', 'Inches']] };
const toCm = (x, unit) => (unit === 'in' ? x * 2.54 : x);
const sizesNote = 'Sizes vary by brand and fit; use the brand\'s own chart when available.';

const clothing = [
  {
    id: 'shoe-size', name: 'Shoe size converter (UK, US, EU, India)', type: 'calc', group: 'Clothing and accessories',
    desc: 'Convert shoe sizes between UK, US men, US women, EU, India and kids sizes, with foot length in cm.',
    keywords: ['shoe size', 'uk to us shoe size', 'eu shoe size', 'india shoe size', 'foot length', 'kids shoe size', 'chappal size', 'jutta', 'sneaker size', 'mondopoint'],
    inputs: [
      { id: 'sys', label: 'Size system', type: 'select', value: 'uk', options: SHOE.map(([v, l]) => [v, l]) },
      { id: 'size', label: 'Size', type: 'number', value: 8, min: 0, max: 60 },
    ],
    compute({ sys, size }) {
      const L = SHOE_INV[sys](size);
      const foot = (L - 2 / 3) * 2.54;
      if (foot < 8 || foot > 35) fail('That size is outside the supported range (foot length 8–35 cm)');
      const show = (s, lo, hi) => (s >= lo && s <= hi ? halfRound(s) : '—');
      return {
        rows: SHOE.map(([id, label, f]) => {
          const s = f(L);
          if (id === 'cm') return { label: 'Foot length', value: s, unit: 'cm', fmt: 1 };
          if (id.endsWith('kids')) return { label, value: show(s, 0, 13.5) };
          return { label, value: show(s, id === 'eu' ? 15 : 1, 60) };
        }),
        table: {
          caption: 'Adult size chart',
          head: ['UK / India', 'US men', 'US women', 'EU', 'Foot (cm)'],
          rows: Array.from({ length: 23 }, (_, i) => {
            const uk = 2 + i / 2;
            const l = (uk + 25) / 3;
            return [uk, uk + 1, uk + 2.5, halfRound(1.5 * l * 2.54), round((l - 2 / 3) * 2.54, 1)];
          }),
        },
      };
    },
    formula: 'Last length L (in) ≈ foot + ⅔ in. UK = 3L − 25, US men = 3L − 24, US women = 3L − 22.5, UK kids = 3L − 12, EU = 1.5 × L (cm).',
    note: `${sizesNote} Results are rounded to the nearest half size.`,
  },

  {
    id: 'clothing-size', name: 'Clothing size converter (men, women, kids)', type: 'calc', group: 'Clothing and accessories',
    desc: 'Find S/M/L and UK, US, EU and India clothing sizes for men, women and kids from body measurements.',
    keywords: ['clothing size', 'shirt size', 'dress size', 'uk to us dress size', 'eu size', 'jeans waist size', 'kids clothes size', 'kapde ka size', 's m l xl'],
    inputs: [
      { id: 'cat', label: 'Category', type: 'select', value: 'men-tops', options: Object.entries(CLOTHING).map(([v, c]) => [v, c.label]) },
      { id: 'm', label: 'Measurement (chest, waist, bust or height)', type: 'number', value: 96, gt: 0, max: 1000 },
      lenUnit,
    ],
    compute({ cat, m, unit }) {
      const c = CLOTHING[cat];
      const cm = toCm(m, unit);
      if (cm < c.min || cm > c.max) fail(`Measurement must be between ${c.min} and ${c.max} cm for this chart`);
      const [lo, hi, step] = CLOTHING_STEPS[cat];
      const head = c.calc(lo).map(([l]) => l);
      return {
        rows: c.calc(cm).map(([label, value]) => ({ label, value })),
        table: {
          caption: c.label,
          head: ['Measurement (cm)', ...head],
          rows: Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step)
            .map((x) => [x, ...c.calc(x).map(([, v]) => v)]),
        },
      };
    },
    formula: "Men's tops: UK/US size = chest in inches, EU = chest cm ÷ 2. Trousers: W = waist in inches.\nWomen: UK 8 ≈ 84 cm bust, +5 cm per size; US = UK − 4, EU = UK + 28. Kids: EU size = height in cm.",
    note: sizesNote,
  },

  {
    id: 'bra-size', name: 'Bra size calculator and converter', type: 'calc', group: 'Clothing and accessories',
    desc: 'Calculate bra band and cup size from underbust and bust measurements, with EU, UK, US, French and Australian sizes.',
    keywords: ['bra size', 'bra size calculator', 'cup size', 'band size', 'underbust', '34b', '75b', 'lingerie size'],
    inputs: [
      { id: 'under', label: 'Underbust', type: 'number', value: 75, gt: 0, max: 400 },
      { id: 'bust', label: 'Bust (fullest part)', type: 'number', value: 89, gt: 0, max: 400 },
      lenUnit,
    ],
    compute({ under, bust, unit }) {
      const u = toCm(under, unit);
      const diff = toCm(bust, unit) - u;
      if (u < 55 || u > 130) fail('Underbust must be between 55 and 130 cm');
      if (diff < 10 || diff >= 34) fail('Bust must be 10–34 cm larger than the underbust for standard cup sizes');
      const band = 5 * Math.round(u / 5);
      const cup = Math.floor((diff - 10) / 2);
      const ukBand = 34 + ((band - 75) / 5) * 2;
      return [
        { label: 'EU / International', value: `${band}${EU_CUPS[cup]}` },
        { label: 'UK', value: `${ukBand}${UK_CUPS[cup]}` },
        { label: 'US', value: `${ukBand}${US_CUPS[cup]}` },
        { label: 'France / Spain', value: `${band + 15}${EU_CUPS[cup]}` },
        { label: 'Australia / NZ', value: `${ukBand - 22}${UK_CUPS[cup]}` },
        { label: 'Bust − underbust', value: diff, unit: 'cm', fmt: 1 },
      ];
    },
    formula: 'EU band = underbust rounded to 5 cm; cup from bust − underbust: 10–12 cm AA, 12–14 A, 14–16 B … (2 cm per cup, EN 13402).\nUK/US band = 34 for EU 75, ±2 per 5 cm; France = EU + 15; Australia = UK − 22.',
    note: `${sizesNote} Cup letters beyond D differ between UK and US brands.`,
  },

  {
    id: 'ring-size', name: 'Ring size converter', type: 'calc', group: 'Clothing and accessories',
    desc: 'Convert ring sizes between US, UK letter, EU/ISO, India/Japan sizes and inner diameter or circumference in mm.',
    keywords: ['ring size', 'ring size chart', 'finger size', 'us ring size', 'uk ring size', 'indian ring size', 'anguthi size', 'ring diameter', 'engagement ring'],
    inputs: [
      { id: 'sys', label: 'Size system', type: 'select', value: 'us', options: Object.entries(RING).map(([v, [l]]) => [v, l]) },
      { id: 'size', label: 'Size', type: 'text', value: '7', maxLength: 20, help: 'Number, or a letter such as N½ for UK sizes' },
    ],
    compute({ sys, size }) {
      const s = size.trim().replace(',', '.');
      let d;
      if (sys === 'uk') {
        const m = /^([a-z])\s*(½|1\/2|\.5|\+)?$/i.exec(s);
        if (!m) fail('Enter a UK letter size such as N or N½');
        d = (37.8 + 1.25 * (m[1].toUpperCase().charCodeAt(0) - 65 + (m[2] ? 0.5 : 0))) / Math.PI;
      } else {
        const n = Number(s);
        if (!s || !Number.isFinite(n)) fail('Enter a numeric size');
        d = RING[sys][1](n);
      }
      if (d < 11 || d > 26) fail('Ring size is outside the supported range (11–26 mm inner diameter)');
      const c = d * Math.PI;
      return {
        rows: [
          { label: 'Inner diameter', value: d, unit: 'mm', fmt: 2 },
          { label: 'Inner circumference', value: c, unit: 'mm', fmt: 1 },
          { label: 'US / Canada', value: Math.round(((d - 11.63) / 0.8128) * 4) / 4 },
          { label: 'UK / Australia', value: ukLetter(c) },
          { label: 'EU / ISO', value: halfRound(c) },
          { label: 'India / Japan / Swiss', value: Math.round(c - 40) },
        ],
        table: {
          caption: 'Ring size chart',
          head: ['US', 'Diameter (mm)', 'Circumference (mm)', 'UK', 'EU', 'India/Japan'],
          rows: Array.from({ length: 21 }, (_, i) => {
            const us = 3 + i / 2;
            const dd = ringDiameter(us);
            return [us, round(dd, 2), round(dd * Math.PI, 1), ukLetter(dd * Math.PI), halfRound(dd * Math.PI), Math.round(dd * Math.PI - 40)];
          }),
        },
      };
    },
    formula: 'US: diameter (mm) = 11.63 + 0.8128 × size. EU/ISO size = inner circumference in mm.\nUK letters: A ≈ 37.8 mm circumference, +1.25 mm per letter. India/Japan/Swiss ≈ circumference − 40.',
    note: 'Indian and Japanese sizes vary slightly between jewellers; measure an existing ring when unsure.',
  },

  {
    id: 'hat-size', name: 'Hat size calculator', type: 'calc', group: 'Clothing and accessories',
    desc: 'Find US, UK, European and S/M/L hat and cap sizes from head circumference.',
    keywords: ['hat size', 'cap size', 'head circumference', 'helmet size', 'fitted cap', 'topi size', 'turban size'],
    inputs: [
      { id: 'c', label: 'Head circumference', type: 'number', value: 57, gt: 0, max: 1000, help: 'Measure just above the ears and eyebrows' },
      lenUnit,
    ],
    compute({ c, unit }) {
      const cm = toCm(c, unit);
      if (cm < 40 || cm > 75) fail('Head circumference must be between 40 and 75 cm');
      const letter = (x) => bands(x, [[53, 'XXS'], [55, 'XS'], [57, 'S'], [59, 'M'], [61, 'L'], [63, 'XL'], [65, 'XXL'], [Infinity, '3XL']]);
      const us = cm / 2.54 / Math.PI;
      return {
        rows: [
          { label: 'US hat size', value: frac(us) },
          { label: 'UK hat size', value: frac(us - 1 / 8) },
          { label: 'European (cm)', value: Math.round(cm) },
          { label: 'Letter size', value: letter(cm) },
          { label: 'Circumference', value: `${round(cm, 1)} cm (${round(cm / 2.54, 2)} in)` },
        ],
        table: {
          caption: 'Hat size chart',
          head: ['Head (cm)', 'Head (in)', 'US', 'UK', 'Letter'],
          rows: Array.from({ length: 14 }, (_, i) => {
            const x = 52 + i;
            const u = x / 2.54 / Math.PI;
            return [x, round(x / 2.54, 2), frac(u), frac(u - 1 / 8), letter(x)];
          }),
        },
      };
    },
    formula: 'US hat size = head circumference (in) ÷ π, to the nearest ⅛. UK size = US − ⅛. European size = circumference in cm.',
    note: sizesNote,
  },

  {
    id: 'glove-size', name: 'Glove size calculator', type: 'calc', group: 'Clothing and accessories',
    desc: 'Find your glove size (6–11 and XS–XXL, EN 420) from hand circumference around the knuckles.',
    keywords: ['glove size', 'hand size', 'hand circumference', 'gloves', 'work gloves', 'en 420', 'cycling gloves'],
    inputs: [
      { id: 'c', label: 'Hand circumference (around knuckles, without thumb)', type: 'number', value: 20.5, gt: 0, max: 1000 },
      lenUnit,
    ],
    compute({ c, unit }) {
      const cm = toCm(c, unit);
      if (cm < 12 || cm > 35) fail('Hand circumference must be between 12 and 35 cm');
      const size = halfRound(cm / 2.54);
      const letter = ['XS', 'S', 'M', 'L', 'XL', 'XXL'][Math.min(5, Math.max(0, Math.round(size) - 6))];
      return {
        rows: [
          { label: 'Glove size', value: size },
          { label: 'Letter size (EN 420)', value: letter },
          { label: 'Circumference', value: `${round(cm, 1)} cm (${round(cm / 2.54, 2)} in)` },
        ],
        table: { caption: 'EN 420 glove sizes', head: ['Size', 'Letter', 'Hand (cm)'], rows: [6, 7, 8, 9, 10, 11].map((s, i) => [s, ['XS', 'S', 'M', 'L', 'XL', 'XXL'][i], round(s * 2.54, 1)]) },
      };
    },
    formula: 'Glove size = hand circumference in inches, rounded to the nearest half size.',
    note: sizesNote,
  },

  {
    id: 'watch-band-size', name: 'Watch band size calculator', type: 'calc', group: 'Clothing and accessories',
    desc: 'Work out the watch strap length you need from wrist size, preferred fit and case lug-to-lug length.',
    keywords: ['watch band size', 'watch strap length', 'wrist size', 'lug to lug', 'smartwatch band', 'bracelet size'],
    inputs: [
      { id: 'wrist', label: 'Wrist circumference', type: 'number', unit: 'cm', value: 17, gt: 0, max: 1000 },
      { id: 'fit', label: 'Fit', type: 'select', value: '1.5', options: [['1', 'Snug (+1 cm)'], ['1.5', 'Comfortable (+1.5 cm)'], ['2', 'Loose (+2 cm)']] },
      { id: 'lug', label: 'Case lug-to-lug length', type: 'number', unit: 'mm', value: 45, min: 20, max: 80 },
    ],
    compute({ wrist, fit, lug }) {
      if (wrist < 10 || wrist > 30) fail('Wrist circumference must be between 10 and 30 cm');
      const total = wrist * 10 + Number(fit) * 10;
      const STRAPS = [['Short (110/70 mm)', '< 15.5 cm', 15.5], ['Regular (120/75 mm)', '15.5–18.5 cm', 18.5], ['Long (130/80 mm)', '18.5–20.5 cm', 20.5], ['Extra long (140/85 mm)', '> 20.5 cm', Infinity]];
      return {
        rows: [
          { label: 'Suggested standard strap', value: STRAPS.find(([, , max]) => wrist < max)[0] },
          { label: 'Band circumference (with fit allowance)', value: total, unit: 'mm', fmt: 0 },
          { label: 'Strap length around the wrist (excluding case)', value: total - lug, unit: 'mm', fmt: 0 },
        ],
        table: { caption: 'Standard two-piece strap lengths', head: ['Strap (long/short piece)', 'Wrist size'], rows: STRAPS.map(([a, b]) => [a, b]) },
      };
    },
    formula: 'Band circumference = wrist + fit allowance; strap length around the wrist = band circumference − case lug-to-lug length.\nStandard strap pieces are longer because the tail passes through the buckle and keepers.',
    note: sizesNote,
  },
];

const BIKES = {
  road: ['Road bike', 0.7, 'cm', [[50, 'XS'], [53, 'S'], [55.5, 'M'], [58.5, 'L'], [61.5, 'XL'], [Infinity, 'XXL']]],
  hybrid: ['Hybrid / city bike', 0.685, 'cm', [[49, 'XS'], [52, 'S'], [55, 'M'], [58, 'L'], [61, 'XL'], [Infinity, 'XXL']]],
  mtb: ['Mountain bike', 0.226, 'in', [[14.5, 'XS'], [16.5, 'S'], [18.5, 'M'], [20.5, 'L'], [22.5, 'XL'], [Infinity, 'XXL']]],
};
const SKI = { beginner: ['Beginner', -20, -10], intermediate: ['Intermediate', -10, -5], advanced: ['Advanced / expert', -5, 5] };
const BOARD = { freestyle: ['Freestyle / park', -5, -1], all: ['All-mountain', -2, 2], freeride: ['Freeride / powder', 1, 5] };

const sports = [
  {
    id: 'bicycle-frame-size', name: 'Bicycle frame size calculator', type: 'calc', group: 'Sports equipment',
    desc: 'Estimate road, hybrid and mountain bike frame size (cm, inches and S/M/L) from your inseam length.',
    keywords: ['bike size', 'cycle size', 'frame size', 'inseam', 'road bike size', 'mtb size', 'cycle frame', 'saikil'],
    inputs: [
      { id: 'inseam', label: 'Inseam (floor to crotch)', type: 'number', unit: 'cm', value: 81, min: 40, max: 110 },
      { id: 'type', label: 'Bike type', type: 'select', value: 'road', options: Object.entries(BIKES).map(([v, [l]]) => [v, l]) },
    ],
    compute({ inseam, type }) {
      const frame = (k) => {
        const [, f, u, letters] = BIKES[k];
        const v = inseam * f;
        const cm = u === 'in' ? v * 2.54 : v;
        return [cm, cm / 2.54, bands(v, letters)];
      };
      const [cm, inch, letter] = frame(type);
      return {
        rows: [
          { label: 'Frame size', value: cm, unit: 'cm', fmt: 1 },
          { label: 'Frame size (inches)', value: inch, unit: 'in', fmt: 1 },
          { label: 'Typical letter size', value: letter },
        ],
        table: { caption: `For an inseam of ${round(inseam, 1)} cm`, head: ['Bike type', 'Frame (cm)', 'Frame (in)', 'Size'], rows: Object.entries(BIKES).map(([k, [l]]) => [l, ...frame(k).map((x) => (typeof x === 'number' ? round(x, 1) : x))]) },
      };
    },
    formula: 'Road frame ≈ inseam (cm) × 0.70; hybrid ≈ inseam × 0.685 (cm); MTB ≈ inseam (cm) × 0.226 (inches).',
    note: `${sizesNote} Frame geometry varies; test-ride or check the maker's chart (stack and reach).`,
  },

  {
    id: 'ski-length', name: 'Ski length calculator', type: 'calc', group: 'Sports equipment',
    desc: 'Recommended ski length range from your height and skiing ability.',
    keywords: ['ski length', 'ski size', 'skiing', 'ski sizing chart', 'gulmarg', 'auli'],
    inputs: [
      { id: 'h', label: 'Height', type: 'number', unit: 'cm', value: 170, min: 80, max: 230 },
      { id: 'level', label: 'Ability', type: 'select', value: 'intermediate', options: Object.entries(SKI).map(([v, [l]]) => [v, l]) },
    ],
    compute({ h, level }) {
      const [, lo, hi] = SKI[level];
      return {
        rows: [
          { label: 'Recommended ski length', value: `${Math.round(h + lo)}–${Math.round(h + hi)} cm` },
          { label: 'Middle of range', value: Math.round(h + (lo + hi) / 2), unit: 'cm' },
        ],
        table: { caption: `For a height of ${round(h, 1)} cm`, head: ['Ability', 'Length (cm)'], rows: Object.values(SKI).map(([l, a, b]) => [l, `${Math.round(h + a)}–${Math.round(h + b)}`]) },
      };
    },
    formula: 'Beginner: height − 20 to −10 cm; intermediate: −10 to −5 cm; advanced: −5 to +5 cm.',
    note: 'Go shorter for lighter weight or carving and longer for heavier weight, speed or powder. A general guide only.',
  },

  {
    id: 'snowboard-length', name: 'Snowboard length calculator', type: 'calc', group: 'Sports equipment',
    desc: 'Recommended snowboard length range from your height and riding style.',
    keywords: ['snowboard size', 'snowboard length', 'board size', 'snowboarding', 'freestyle', 'freeride'],
    inputs: [
      { id: 'h', label: 'Height', type: 'number', unit: 'cm', value: 170, min: 80, max: 230 },
      { id: 'style', label: 'Riding style', type: 'select', value: 'all', options: Object.entries(BOARD).map(([v, [l]]) => [v, l]) },
      { id: 'beginner', label: 'Beginner (go a little shorter)', type: 'checkbox', value: false },
    ],
    compute({ h, style, beginner }) {
      const base = h * 0.88 - (beginner ? 2 : 0);
      const [, lo, hi] = BOARD[style];
      return {
        rows: [
          { label: 'Recommended board length', value: `${Math.round(base + lo)}–${Math.round(base + hi)} cm` },
          { label: 'Middle of range', value: Math.round(base + (lo + hi) / 2), unit: 'cm' },
          { label: 'Rule of thumb', value: 'Board stands between your chin and nose' },
        ],
        table: { caption: `For a height of ${round(h, 1)} cm`, head: ['Style', 'Length (cm)'], rows: Object.values(BOARD).map(([l, a, b]) => [l, `${Math.round(base + a)}–${Math.round(base + b)}`]) },
      };
    },
    formula: 'Base length ≈ height × 0.88; freestyle −5 to −1 cm, all-mountain ±2 cm, freeride +1 to +5 cm; beginners −2 cm.',
    note: 'Rider weight matters more than height for board flex; check the maker\'s weight range.',
  },
];

const awgFromD = (d) => 36 - 39 * (Math.log(d / 0.127) / Math.log(92));
const fmtIn = (x) => `${round(x, 4)}"`;
const nearestName = (list, x, unit = (v) => v) => {
  const [n, v] = nearest(list, x);
  return `${n} (${unit(v)})`;
};

const hardware = [
  {
    id: 'wire-gauge', name: 'Wire gauge converter (AWG, SWG ↔ mm²)', type: 'calc', group: 'Electrical and automotive parts',
    desc: 'Convert AWG and SWG wire gauges to diameter and mm² cross-section, with nearest IEC cable size and copper resistance.',
    keywords: ['wire gauge', 'awg', 'swg', 'awg to mm2', 'sq mm wire', 'cable size', 'wire thickness', 'gauge chart', 'copper wire', 'kcmil', 'taar'],
    inputs: [
      { id: 'sys', label: 'Input as', type: 'select', value: 'awg', options: [['awg', 'AWG (American Wire Gauge)'], ['swg', 'SWG (Standard Wire Gauge)'], ['mm2', 'Cross-section (mm²)'], ['mm', 'Diameter (mm)']] },
      { id: 'v', label: 'Gauge or size', type: 'text', value: '10', maxLength: 20, help: 'e.g. 10, 4/0, 0000 for AWG; 7/0 for SWG' },
    ],
    compute({ sys, v }) {
      const s = v.trim();
      let d;
      if (sys === 'awg') {
        const n = parseAwg(s);
        if (n == null) fail('Enter an AWG gauge from 4/0 (0000) to 40');
        d = awgDiameter(n);
      } else if (sys === 'swg') {
        const e = SWG.find(([g]) => g === s.replace(/^0+(?=\d)/, ''));
        if (!e) fail('Enter an SWG gauge from 7/0 to 50');
        d = e[1] * IN_MM;
      } else {
        const x = Number(s);
        if (!s || !Number.isFinite(x) || x <= 0) fail('Enter a positive number');
        d = sys === 'mm2' ? Math.sqrt((4 * x) / Math.PI) : x;
      }
      if (d < 0.01 || d > 40) fail('Size is outside the supported range (0.01–40 mm diameter)');
      const area = (Math.PI * d * d) / 4;
      const iec = IEC_MM2.find((a) => a >= area * 0.999);
      const awg = Math.round(awgFromD(d));
      return {
        rows: [
          { label: 'Cross-section', value: area, unit: 'mm²', fmt: 3 },
          { label: 'Diameter', value: d, unit: 'mm', fmt: 3 },
          { label: 'Diameter (inches)', value: `${round(d / IN_MM, 4)} in (${round((d / IN_MM) * 1000, 1)} mil)` },
          { label: 'Area (kcmil)', value: (d / IN_MM) ** 2 * 1000, fmt: 3 },
          { label: 'Nearest AWG', value: awg >= -3 && awg <= 40 ? awgName(awg) : '—' },
          { label: 'Nearest SWG', value: nearestName(SWG, d / IN_MM, (x) => `${round(x * IN_MM, 3)} mm`) },
          { label: 'Next IEC cable size (≥ area)', value: iec ? `${iec} mm²` : 'Above 630 mm²' },
          { label: 'Copper resistance at 20 °C', value: 17.241 / area, unit: 'Ω/km', fmt: 3 },
          { label: 'Aluminium resistance at 20 °C', value: 28.264 / area, unit: 'Ω/km', fmt: 3 },
        ],
        table: {
          caption: 'AWG chart',
          head: ['AWG', 'Diameter (mm)', 'Area (mm²)', 'Copper Ω/km'],
          rows: Array.from({ length: 44 }, (_, i) => {
            const n = i - 3;
            const dd = awgDiameter(n);
            const a = (Math.PI * dd * dd) / 4;
            return [awgName(n), round(dd, 3), round(a, 3), round(17.241 / a, 3)];
          }),
        },
      };
    },
    formula: 'AWG: d = 0.127 mm × 92^((36 − n)/39); area = π·d²/4\nCopper ρ = 1/58 Ω·mm²/m (IEC 60028), aluminium ρ = 0.028264 Ω·mm²/m',
    note: 'Solid-conductor values. Stranded cables are slightly larger; always size cables for current using local wiring rules.',
  },

  {
    id: 'screw-bolt-size', name: 'Screw and bolt size chart (metric ↔ imperial)', type: 'calc', group: 'Hardware and metalwork',
    desc: 'Thread pitch, TPI, tap drill, clearance hole and spanner size for metric M-series and UNC/UNF screws, with nearest equivalents.',
    keywords: ['bolt size', 'screw size', 'thread pitch', 'tpi', 'm6', 'm8', 'unc', 'unf', 'tap drill', 'clearance hole', 'spanner size', 'wrench size', 'nut bolt'],
    inputs: [
      { id: 'size', label: 'Size', type: 'select', value: 'M8', options: [...METRIC_THREADS.map(([n]) => [n, `${n} (metric)`]), ...INCH_THREADS.map(([n]) => [n, `${n} (UNC/UNF)`])] },
    ],
    compute({ size }) {
      const m = METRIC_THREADS.find(([n]) => n === size);
      if (m) {
        const [n, d, p, pf, af, cl] = m;
        return {
          rows: [
            { label: `${n} major diameter`, value: `${d} mm (${round(d / IN_MM, 4)}")` },
            { label: 'Coarse pitch', value: `${p} mm (≈ ${round(IN_MM / p, 1)} TPI)` },
            { label: 'Fine pitch', value: `${pf} mm` },
            { label: 'Tap drill (coarse)', value: round(d - p, 2), unit: 'mm' },
            { label: 'Clearance hole (medium)', value: cl, unit: 'mm' },
            { label: 'Hex nut / bolt head (across flats)', value: af, unit: 'mm' },
            { label: 'Nearest inch size', value: nearestName(INCH_THREADS, d / IN_MM, fmtIn) },
          ],
          table: { caption: 'Metric ISO threads', head: ['Size', 'Pitch (mm)', 'Fine (mm)', 'Tap drill (mm)', 'Clearance (mm)', 'Hex AF (mm)'], rows: METRIC_THREADS.map(([a, b, c, f, g, h]) => [a, c, f, round(b - c, 2), h, g]) },
        };
      }
      const [n, d, unc, unf, af] = INCH_THREADS.find(([x]) => x === size);
      const tpi = unc || unf;
      return {
        rows: [
          { label: `${n} major diameter`, value: `${d}" (${round(d * IN_MM, 2)} mm)` },
          { label: 'UNC (coarse)', value: unc ? `${unc} TPI (${round(IN_MM / unc, 3)} mm pitch)` : 'None' },
          { label: 'UNF (fine)', value: `${unf} TPI (${round(IN_MM / unf, 3)} mm pitch)` },
          { label: `Tap drill (≈ 75% thread, ${unc ? 'UNC' : 'UNF'})`, value: `${round(d - 1 / tpi, 4)}" (${round((d - 1 / tpi) * IN_MM, 2)} mm)` },
          { label: 'Hex head (across flats)', value: af ? `${frac(af, 16)}" (${round(af * IN_MM, 1)} mm)` : 'Not standard (machine screw)' },
          { label: 'Nearest metric size', value: nearestName(METRIC_THREADS, d * IN_MM, (x) => `${x} mm`) },
        ],
        table: { caption: 'Unified inch threads', head: ['Size', 'Diameter (in)', 'UNC TPI', 'UNF TPI', 'Diameter (mm)'], rows: INCH_THREADS.map(([a, b, c, f]) => [a, b, c || '—', f, round(b * IN_MM, 2)]) },
      };
    },
    formula: 'Tap drill ≈ major diameter − pitch (metric) or − 1/TPI (inch); pitch (mm) = 25.4 / TPI.',
    note: 'Clearance holes per ISO 273 (medium fit); hex sizes per ISO 4032 (some DIN parts differ for M10–M14).',
  },

  {
    id: 'drill-bit-size', name: 'Drill bit size converter', type: 'calc', group: 'Hardware and metalwork',
    desc: 'Convert number (#1–#80), letter (A–Z), fractional and metric drill bit sizes to decimal inches and millimetres.',
    keywords: ['drill bit size', 'drill chart', 'number drill', 'letter drill', 'fractional drill', 'drill to mm', 'drill size conversion'],
    inputs: [
      { id: 'size', label: 'Drill size', type: 'text', value: '#29', maxLength: 20, help: 'e.g. #29, F, 3/8, 6.5mm, 0.25in' },
    ],
    compute({ size }) {
      const d = parseDrill(size);
      if (d == null) fail('Enter a drill size such as #29, F, 3/8, 6.5mm or 0.25in');
      if (d < 0.005 || d > 4) fail('Drill size must be between 0.005 and 4 inches');
      const mm = d * IN_MM;
      const near = (list, lo, hi) => (d >= lo * 0.97 && d <= hi * 1.03 ? nearestName(list, d, fmtIn) : '—');
      return {
        rows: [
          { label: 'Decimal inches', value: d, unit: 'in', fmt: 4 },
          { label: 'Millimetres', value: mm, unit: 'mm', fmt: 3 },
          { label: 'Nearest number drill', value: near(NUMBER_DRILLS, 0.0135, 0.228) },
          { label: 'Nearest letter drill', value: near(LETTER_DRILLS, 0.234, 0.413) },
          { label: 'Nearest fractional drill', value: near(FRACTION_DRILLS, 1 / 64, 1) },
          { label: 'Nearest metric drill', value: `${mm <= 13 ? round(mm, 1) : halfRound(mm)} mm` },
        ],
        table: {
          caption: 'Number and letter drills',
          head: ['Drill', 'Inches', 'mm'],
          rows: [...NUMBER_DRILLS, ...LETTER_DRILLS].map(([n, x]) => [n, x, round(x * IN_MM, 3)]),
        },
      };
    },
    formula: '1 in = 25.4 mm. Number and letter drill diameters per ANSI/ASME B94.11.',
  },

  {
    id: 'pipe-size', name: 'Pipe size chart (NPS ↔ DN, schedule 40/80)', type: 'calc', group: 'Hardware and metalwork',
    desc: 'Outside diameter, wall thickness, inside diameter and weight for steel pipe by NPS (inches) or DN (mm), schedule 40 and 80.',
    keywords: ['pipe size', 'nps', 'dn', 'nominal bore', 'schedule 40', 'schedule 80', 'pipe od', 'pipe id', 'gi pipe', 'ms pipe', 'nb'],
    inputs: [
      { id: 'nps', label: 'Nominal size', type: 'select', value: '1', options: PIPES.map(([n, dn]) => [n, `NPS ${n}" — DN ${dn}`]) },
      { id: 'sch', label: 'Schedule', type: 'select', value: '40', options: [['40', 'Schedule 40 (STD)'], ['80', 'Schedule 80 (XS)']] },
    ],
    compute({ nps, sch }) {
      const [, dn, od, w40, w80] = PIPES.find(([n]) => n === nps);
      const t = (sch === '80' ? w80 : w40) * IN_MM;
      const D = od * IN_MM;
      const id = D - 2 * t;
      return {
        rows: [
          { label: 'Outside diameter', value: `${round(D, 1)} mm (${od}")` },
          { label: 'Wall thickness', value: `${round(t, 2)} mm (${round(t / IN_MM, 3)}")` },
          { label: 'Inside diameter', value: `${round(id, 1)} mm (${round(id / IN_MM, 3)}")` },
          { label: 'DN (metric nominal)', value: `DN ${dn}` },
          { label: 'Flow area', value: (Math.PI * id * id) / 400, unit: 'cm²', fmt: 2 },
          { label: 'Steel weight', value: 0.0246615 * (D - t) * t, unit: 'kg/m', fmt: 2 },
        ],
        table: {
          caption: 'ASME B36.10 steel pipe (mm)',
          head: ['NPS', 'DN', 'OD', 'Sch 40 wall', 'Sch 40 ID', 'Sch 80 wall', 'Sch 80 ID'],
          rows: PIPES.map(([n, d, o, a, b]) => [n, d, round(o * IN_MM, 1), round(a * IN_MM, 2), round((o - 2 * a) * IN_MM, 1), round(b * IN_MM, 2), round((o - 2 * b) * IN_MM, 1)]),
        },
      };
    },
    formula: 'ID = OD − 2 × wall; steel weight (kg/m) = 0.0246615 × (OD − t) × t, with OD and t in mm.',
    note: 'Nominal size is not the actual bore. Plastic (PVC/CPVC) and copper tube use different OD tables.',
  },

  {
    id: 'sheet-metal-gauge', name: 'Sheet metal gauge chart', type: 'calc', group: 'Hardware and metalwork',
    desc: 'Convert sheet metal gauge to thickness in mm and inches for steel, galvanized, stainless, aluminium and SWG.',
    keywords: ['sheet metal gauge', 'gauge to mm', 'steel gauge', 'gi sheet gauge', 'aluminium gauge', 'stainless gauge', 'swg', 'chadar', 'sheet thickness'],
    inputs: [
      { id: 'mat', label: 'Material / standard', type: 'select', value: 'steel', options: Object.entries(SHEET_GAUGES).map(([v, [l]]) => [v, l]) },
      { id: 'g', label: 'Gauge', type: 'int', value: 16, min: 0, max: 50 },
    ],
    compute({ mat, g }) {
      const [label, rho, list] = SHEET_GAUGES[mat];
      const e = list.find(([x]) => x === g);
      if (!e) fail(`Gauge ${g} is not listed for ${label} (range ${list[0][0]}–${list[list.length - 1][0]})`);
      const mm = e[1] * IN_MM;
      return {
        rows: [
          { label: 'Thickness', value: mm, unit: 'mm', fmt: 3 },
          { label: 'Thickness (inches)', value: e[1], unit: 'in', fmt: 4 },
          { label: 'Weight', value: (mm * rho) / 1000, unit: 'kg/m²', fmt: 2 },
          { label: 'Weight (imperial)', value: ((mm * rho) / 1000) * 0.204816, unit: 'lb/ft²', fmt: 3 },
        ],
        table: { caption: label, head: ['Gauge', 'Inches', 'mm', 'kg/m²'], rows: list.map(([x, t]) => [x, round(t, 4), round(t * IN_MM, 3), round((t * IN_MM * rho) / 1000, 2)]) },
      };
    },
    formula: 'Thickness (mm) = gauge thickness (in) × 25.4; weight = thickness × density (steel 7850, stainless 7930, aluminium 2700 kg/m³).',
    note: 'Gauge numbers mean different thicknesses for different metals; mills supply within tolerance.',
  },

  {
    id: 'nail-size', name: 'Nail size chart (penny)', type: 'calc', group: 'Hardware and metalwork',
    desc: 'Convert penny (d) nail sizes to length, wire gauge and diameter in inches and millimetres.',
    keywords: ['nail size', 'penny nail', '16d', '8d', '10d', 'nail length', 'common nail', 'keel size'],
    inputs: [
      { id: 'd', label: 'Penny size', type: 'select', value: '16d', options: NAILS.map(([n, l]) => [n, `${n} — ${l}"`]) },
    ],
    compute({ d }) {
      const [, len, ga, dia] = NAILS.find(([n]) => n === d);
      return {
        rows: [
          { label: 'Length', value: `${len}" (${round(len * IN_MM, 1)} mm)` },
          { label: 'Wire gauge', value: ga },
          { label: 'Shank diameter', value: `${dia}" (${round(dia * IN_MM, 2)} mm)` },
        ],
        table: { caption: 'Common nails', head: ['Size', 'Length (in)', 'Length (mm)', 'Gauge', 'Diameter (mm)'], rows: NAILS.map(([n, l, g, x]) => [n, l, round(l * IN_MM, 1), g, round(x * IN_MM, 2)]) },
      };
    },
    formula: 'For 2d–10d nails, length (in) = penny ÷ 4 + ½.',
    note: 'Common (bright) nail dimensions; box, finishing and sinker nails are thinner.',
  },

  {
    id: 'sandpaper-grit', name: 'Sandpaper grit converter (FEPA P ↔ CAMI)', type: 'calc', group: 'Hardware and metalwork',
    desc: 'Convert sandpaper grit between FEPA P-grades and US CAMI grades with average particle size and typical use.',
    keywords: ['sandpaper grit', 'grit chart', 'p120', 'p400', 'emery paper', 'regmal', 'cami', 'fepa', 'sanding'],
    inputs: [
      { id: 'sys', label: 'Grading system', type: 'select', value: 'fepa', options: Object.entries(GRIT).map(([v, [l]]) => [v, l]) },
      { id: 'grit', label: 'Grit number', type: 'int', value: 120, min: 1, max: 5000 },
    ],
    compute({ sys, grit }) {
      const other = sys === 'fepa' ? 'cami' : 'fepa';
      const [, list] = GRIT[sys];
      const [g, um] = nearest(list, grit, (e) => e[0]);
      const [og] = nearest(GRIT[other][1], um);
      const use = bands(-um, [[-425, 'Extra coarse — heavy stock removal'], [-200, 'Coarse — shaping, paint removal'], [-100, 'Medium — general smoothing'], [-58, 'Fine — before finishing'], [-35, 'Very fine — between coats'], [Infinity, 'Extra fine — polishing, wet sanding']]);
      const p = (n, s) => (s === 'fepa' ? `P${n}` : String(n));
      const rows = [
        { label: 'Average particle size', value: um, unit: 'µm' },
        { label: sys === 'fepa' ? 'CAMI equivalent' : 'FEPA equivalent', value: p(og, other) },
        { label: 'Typical use', value: use },
      ];
      if (g !== grit) rows.unshift({ label: 'Nearest standard grade', value: p(g, sys) });
      return {
        rows,
        table: { caption: GRIT[sys][0], head: ['Grit', 'Particle (µm)', sys === 'fepa' ? 'CAMI ≈' : 'FEPA ≈'], rows: list.map(([x, u]) => [p(x, sys), u, p(nearest(GRIT[other][1], u)[0], other)]) },
      };
    },
    formula: 'Grades are matched by average particle diameter; higher grit = finer abrasive.',
    note: 'Particle sizes are approximate averages; equivalents differ slightly between manufacturers.',
  },

  {
    id: 'battery-size', name: 'Battery size chart (AA, AAA, 18650, coin cells)', type: 'table', group: 'Electrical and automotive parts',
    desc: 'Dimensions, voltage and typical capacity of AA, AAA, C, D, 9V, coin cells (CR2032) and lithium-ion cells (18650, 21700).',
    keywords: ['battery size', 'aa battery', 'aaa', 'cr2032', '18650', '21700', 'coin cell', 'button cell', 'lr44', '9v battery', 'cell size', 'pencil cell'],
    head: ['Name', 'IEC / other names', 'Size (mm)', 'Voltage', 'Typical capacity'],
    rows: [
      ['AAAA', 'LR61', '8.3 × 42.5', '1.5 V', '≈ 600 mAh (alkaline)'],
      ['AAA', 'LR03, R03, HR03 (micro)', '10.5 × 44.5', '1.5 V (1.2 V NiMH)', '1000–1200 mAh alkaline'],
      ['AA', 'LR6, R6, HR6 (pencil cell)', '14.5 × 50.5', '1.5 V (1.2 V NiMH)', '2000–3000 mAh alkaline'],
      ['C', 'LR14, R14', '26.2 × 50', '1.5 V', '6000–8000 mAh alkaline'],
      ['D', 'LR20, R20', '34.2 × 61.5', '1.5 V', '12000–18000 mAh alkaline'],
      ['9V', '6LR61, PP3', '48.5 × 26.5 × 17.5', '9 V', '400–600 mAh alkaline'],
      ['4.5V', '3LR12 (flat pack)', '67 × 62 × 22', '4.5 V', '≈ 6000 mAh'],
      ['A23', '8LR932, 23A', '10.3 × 28.5', '12 V', '≈ 55 mAh'],
      ['A27', '8LR732, 27A', '8 × 28.2', '12 V', '≈ 20 mAh'],
      ['CR2032', 'Lithium coin', '20 × 3.2', '3 V', '≈ 220 mAh'],
      ['CR2025', 'Lithium coin', '20 × 2.5', '3 V', '≈ 160 mAh'],
      ['CR2016', 'Lithium coin', '20 × 1.6', '3 V', '≈ 90 mAh'],
      ['CR2450', 'Lithium coin', '24.5 × 5.0', '3 V', '≈ 600 mAh'],
      ['CR1220', 'Lithium coin', '12.5 × 2.0', '3 V', '≈ 40 mAh'],
      ['CR123A', 'Lithium (camera)', '17 × 34.5', '3 V', '≈ 1500 mAh'],
      ['CR2', 'Lithium (camera)', '15.6 × 27', '3 V', '≈ 800 mAh'],
      ['LR44', 'AG13, 357 (SR44 silver oxide)', '11.6 × 5.4', '1.5 V (1.55 V SR)', '110–160 mAh'],
      ['LR41', 'AG3, 392', '7.9 × 3.6', '1.5 V', '≈ 40 mAh'],
      ['SR626SW', '377, AG4 (watch)', '6.8 × 2.6', '1.55 V', '≈ 25 mAh'],
      ['4LR44', '476A, PX28A', '13 × 25.2', '6 V', '≈ 150 mAh'],
      ['10440', 'Li-ion (AAA size)', '10 × 44', '3.6–3.7 V', '300–350 mAh'],
      ['14500', 'Li-ion (AA size)', '14 × 50', '3.6–3.7 V', '700–1000 mAh'],
      ['16340', 'Li-ion, RCR123A', '16 × 34', '3.6–3.7 V', '600–800 mAh'],
      ['18650', 'Li-ion', '18 × 65', '3.6–3.7 V', '2000–3500 mAh'],
      ['21700', 'Li-ion (20700)', '21 × 70', '3.6–3.7 V', '3000–5000 mAh'],
      ['26650', 'Li-ion / LiFePO₄', '26 × 65', '3.2–3.7 V', '3000–5500 mAh'],
    ],
    note: 'Size is diameter × height (or length × width × thickness). Capacities are typical and vary by brand, chemistry and load.',
  },

  {
    id: 'tyre-size-decoder', name: 'Tyre size decoder', type: 'calc', group: 'Electrical and automotive parts',
    desc: 'Decode a tyre size like 205/55 R16 91V into width, sidewall height, overall diameter, load capacity and speed rating.',
    keywords: ['tyre size', 'tire size', 'tyre code', '205/55 r16', 'load index', 'speed rating', 'tyre diameter', 'sidewall', 'wheel size', 'tyre calculator'],
    inputs: [
      { id: 'code', label: 'Tyre size (as printed on the sidewall)', type: 'text', value: '205/55 R16 91V', maxLength: 40 },
    ],
    compute({ code }) {
      const t = decodeTyre(code);
      if (!t) fail('Enter a metric tyre size like 205/55 R16 91V');
      const speed = t.speed === 'Z' ? 'Z — over 240 km/h' : t.speedKmh ? `${t.speed} — ${t.speedParen ? 'over ' : 'up to '}${t.speedKmh} km/h (${Math.round(t.speedKmh / 1.609344)} mph)` : t.speed ? `${t.speed} — unknown rating` : 'Not given';
      return {
        rows: [
          { label: 'Overall diameter', value: `${round(t.dia, 1)} mm (${round(t.dia / IN_MM, 2)} in)` },
          { label: 'Section width', value: t.width, unit: 'mm' },
          { label: 'Aspect ratio', value: t.aspect, unit: '%' },
          { label: 'Sidewall height', value: t.side, unit: 'mm', fmt: 1 },
          { label: 'Rim diameter', value: `${t.rimIn} in (${round(t.rimIn * IN_MM, 1)} mm)` },
          { label: 'Circumference', value: t.circ, unit: 'mm', fmt: 0 },
          { label: 'Revolutions per km', value: t.revsPerKm, fmt: 0 },
          { label: 'Construction', value: t.construction },
          { label: 'Tyre type', value: t.type },
          { label: 'Load index', value: t.load == null ? 'Not given' : t.loadKg ? `${t.load} — ${t.loadKg} kg per tyre` : `${t.load} — outside 50–126 table` },
          { label: 'Speed rating', value: speed },
        ],
        table: { caption: 'Speed ratings', head: ['Symbol', 'Max km/h', 'Max mph'], rows: Object.entries(SPEED_RATING).map(([k, v]) => [k, v, Math.round(v / 1.609344)]) },
      };
    },
    formula: 'Sidewall = width × aspect ratio / 100; overall diameter = 2 × sidewall + rim (in) × 25.4.',
    note: 'Check your vehicle manual or door placard before changing tyre size; keep overall diameter within about ±3%.',
  },
];

export default [...paperScreens, ...clothing, ...sports, ...hardware];
