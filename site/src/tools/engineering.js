import { fail, round, sum } from '../core/kit.js';

const num = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
const int = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const len = (id, label, value, o = {}) => num(id, label, value, { unit: 'm', gt: 0, max: 1e5, ...o });
const mm = (id, label, value, o = {}) => num(id, label, value, { unit: 'mm', gt: 0, max: 1e5, ...o });
const pct = (id, label, value, o = {}) => num(id, label, value, { unit: '%', min: 0, max: 100, ...o });
const price = (id, label, unit) => num(id, label, '', { unit, min: 0, optional: true });

const G = 9.80665; // standard gravity, m/s²
const STEEL = 7850; // kg/m³
const CEMENT_DENSITY = 1440; // kg/m³ loose bulk density used in IS mix calculations
const BAG = 50; // kg per cement bag
const CFT = 35.3146667; // ft³ per m³ (0.3048³ exact)
const BRASS = 100 / CFT; // 1 brass = 100 ft³ (Indian sand/aggregate trade unit)
const DEG = 180 / Math.PI;
const ceil = (x) => Math.ceil(x - 1e-9);
const costRow = (label, v) => (v == null ? null : { label, value: v, fmt: 'money' });

/** Cement (bags), sand and aggregate for a dry volume split in ratio c:s:a. */
function materials(dry, [c, s, a = 0]) {
  const parts = c + s + a;
  const cementM3 = (dry * c) / parts;
  return { cementM3, bags: (cementM3 * CEMENT_DENSITY) / BAG, sand: (dry * s) / parts, agg: (dry * a) / parts };
}
const materialRows = (m) => [
  { label: 'Cement', value: m.bags, unit: 'bags (50 kg)', fmt: 2 },
  { label: 'Cement weight', value: m.bags * BAG, unit: 'kg' },
  { label: 'Sand', value: m.sand, unit: 'm³', hint: `${round(m.sand * CFT, 1)} cft · ${round(m.sand / BRASS, 2)} brass` },
  m.agg ? { label: 'Coarse aggregate', value: m.agg, unit: 'm³', hint: `${round(m.agg * CFT, 1)} cft · ${round(m.agg / BRASS, 2)} brass` } : null,
];

const MIXES = { M10: [1, 3, 6], M15: [1, 2, 4], M20: [1, 1.5, 3], M25: [1, 1, 2] };
const MORTAR_RATIOS = [['3', '1:3'], ['4', '1:4'], ['5', '1:5'], ['6', '1:6'], ['8', '1:8']];

function parseRatio(text) {
  const parts = String(text).split(/[:/]/).map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) fail('Enter a ratio like 1:1.5:3 (cement:sand:aggregate) or 1:6 for mortar');
  const r = parts.map(Number);
  if (r[0] <= 0 || r.slice(1).some((x) => x <= 0)) fail('Ratio parts must be greater than zero');
  return r;
}

// ---------- sections ----------
/** Section properties in mm units. b = width/diameter/flange width, h = depth, t = wall/flange thickness, tw = web. */
export function section(shape, b, h, t, tw) {
  switch (shape) {
    case 'rect':
      return { A: b * h, Ix: (b * h ** 3) / 12, Iy: (h * b ** 3) / 12, Zpx: (b * h * h) / 4, Zpy: (h * b * b) / 4, ymax: h / 2, xmax: b / 2 };
    case 'hrect': {
      const bi = b - 2 * t;
      const hi = h - 2 * t;
      if (bi <= 0 || hi <= 0) fail('Wall thickness is too large for the outer size');
      return {
        A: b * h - bi * hi, Ix: (b * h ** 3 - bi * hi ** 3) / 12, Iy: (h * b ** 3 - hi * bi ** 3) / 12,
        Zpx: (b * h * h - bi * hi * hi) / 4, Zpy: (h * b * b - hi * bi * bi) / 4, ymax: h / 2, xmax: b / 2,
      };
    }
    case 'circle': {
      const I = (Math.PI * b ** 4) / 64;
      return { A: (Math.PI * b * b) / 4, Ix: I, Iy: I, Zpx: b ** 3 / 6, Zpy: b ** 3 / 6, ymax: b / 2, xmax: b / 2 };
    }
    case 'tube': {
      const d = b - 2 * t;
      if (d < 0) fail('Wall thickness cannot exceed half the outer diameter');
      const I = (Math.PI * (b ** 4 - d ** 4)) / 64;
      return { A: (Math.PI * (b * b - d * d)) / 4, Ix: I, Iy: I, Zpx: (b ** 3 - d ** 3) / 6, Zpy: (b ** 3 - d ** 3) / 6, ymax: b / 2, xmax: b / 2 };
    }
    default: {
      const hw = h - 2 * t;
      if (hw <= 0) fail('Flange thickness must be less than half the depth');
      if (tw > b) fail('Web thickness cannot exceed the flange width');
      return {
        A: 2 * b * t + hw * tw, Ix: (b * h ** 3 - (b - tw) * hw ** 3) / 12, Iy: (2 * t * b ** 3 + hw * tw ** 3) / 12,
        Zpx: b * t * (h - t) + (tw * hw * hw) / 4, Zpy: (t * b * b) / 2 + (hw * tw * tw) / 4, ymax: h / 2, xmax: b / 2,
      };
    }
  }
}
const SHAPES = [['rect', 'Rectangle (b × h)'], ['hrect', 'Hollow rectangle / box (b × h, wall t)'], ['circle', 'Solid circle (diameter b)'], ['tube', 'Tube / pipe (outer diameter b, wall t)'], ['ibeam', 'I-section (flange b, depth h, flange t, web tw)']];
const sectionInputs = [
  sel('shape', 'Shape', SHAPES, 'rect'),
  mm('b', 'Width b / diameter / flange width', 100),
  mm('h', 'Depth h', 200),
  mm('t', 'Wall / flange thickness t', 10),
  mm('tw', 'Web thickness tw', 6),
];

// ---------- pipes ----------
const hazenHeadLoss = (q, d, l, c) => (10.67 * l * q ** 1.852) / (c ** 1.852 * d ** 4.8704);
const frictionFactor = (re, rel) => (re < 2000 ? 64 / re : 0.25 / Math.log10(rel / 3.7 + 5.74 / re ** 0.9) ** 2);

export default [
  // ---------------- Construction materials ----------------
  {
    id: 'concrete-volume', name: 'Concrete volume calculator', type: 'calc', group: 'Building materials',
    desc: 'Concrete volume for slabs, beams, footings or round columns, in m³, cubic feet and cubic yards.',
    keywords: ['concrete volume', 'rcc', 'slab', 'footing', 'column', 'cubic metre', 'cft', 'ready mix', 'rmc', 'cubic yards'],
    inputs: [
      sel('shape', 'Shape', [['rect', 'Slab / beam / footing (L × W × D)'], ['cyl', 'Round column / pier']], 'rect'),
      len('l', 'Length', 4),
      len('w', 'Width', 3),
      len('d', 'Thickness / depth', 0.15),
      len('dia', 'Diameter (round)', 0.3),
      len('h', 'Height (round)', 3),
      int('n', 'Quantity', 1, { min: 1, max: 10000 }),
      pct('waste', 'Wastage', 5),
    ],
    compute({ shape, l, w, d, dia, h, n, waste }) {
      const one = shape === 'rect' ? l * w * d : (Math.PI / 4) * dia * dia * h;
      const v = one * n * (1 + waste / 100);
      return [
        { label: 'Concrete volume', value: v, unit: 'm³' },
        { label: 'Cubic feet', value: v * CFT, unit: 'ft³' },
        { label: 'Cubic yards', value: v / 0.764554857984, unit: 'yd³' },
        { label: 'Litres', value: v * 1000, fmt: 'int' },
        { label: 'Without wastage', value: one * n, unit: 'm³' },
      ];
    },
    formula: 'Rectangular: V = L × W × D; round: V = π/4 × d² × h; × quantity × (1 + wastage)',
  },
  {
    id: 'nominal-concrete-mix', name: 'Nominal concrete mix (M10–M25)', type: 'calc', group: 'Building materials',
    desc: 'Cement bags, sand, aggregate and water for M10, M15, M20 or M25 nominal mix concrete by volume.',
    keywords: ['m20', 'm15', 'm25', 'm10', 'concrete mix', 'nominal mix', '1:1.5:3', '1:2:4', 'cement bags', 'gitti', 'ret', 'bori', 'rcc material'],
    inputs: [
      sel('grade', 'Grade', [['M10', 'M10 (1:3:6)'], ['M15', 'M15 (1:2:4)'], ['M20', 'M20 (1:1.5:3)'], ['M25', 'M25 (1:1:2)']], 'M20'),
      num('v', 'Wet concrete volume', 1, { unit: 'm³', gt: 0, max: 1e6 }),
      num('dry', 'Dry volume factor', 1.54, { min: 1, max: 2 }),
      num('wc', 'Water–cement ratio', 0.5, { gt: 0, max: 1 }),
    ],
    compute({ grade, v, dry, wc }) {
      const m = materials(v * dry, MIXES[grade]);
      return {
        rows: [
          ...materialRows(m),
          { label: 'Water', value: m.bags * BAG * wc, unit: 'litres' },
          { label: 'Dry volume', value: v * dry, unit: 'm³' },
        ],
        table: {
          head: ['Grade', 'Ratio', 'Cement bags', 'Sand m³', 'Aggregate m³'],
          rows: Object.entries(MIXES).map(([g, r]) => {
            const x = materials(v * dry, r);
            return [g, r.join(':'), round(x.bags, 2), round(x.sand, 3), round(x.agg, 3)];
          }),
        },
      };
    },
    formula: 'Dry volume = wet × 1.54; cement m³ = dry × c/(c+s+a); bags = m³ × 1440 / 50; sand and aggregate likewise.',
    note: 'Nominal mixes per IS 456 practice; M25 and above should ideally be design mixes. Add wastage separately.',
  },
  {
    id: 'cement-sand-aggregate', name: 'Cement, sand and aggregate quantity', type: 'calc', group: 'Building materials',
    desc: 'Material quantities and cost for any custom concrete or mortar ratio, with your own prices.',
    keywords: ['cement calculator', 'sand calculator', 'aggregate', 'material estimate', 'concrete ratio', 'cement bags', 'brass', 'cft', 'construction cost'],
    inputs: [
      { id: 'ratio', label: 'Mix ratio (cement:sand:aggregate)', type: 'text', value: '1:2:4', maxLength: 30 },
      num('v', 'Wet volume', 2, { unit: 'm³', gt: 0, max: 1e6 }),
      num('dry', 'Dry volume factor', 1.54, { min: 1, max: 2, help: '1.54 for concrete, 1.27–1.33 for mortar' }),
      pct('waste', 'Wastage', 3),
      price('pc', 'Cement price', '₹/bag'),
      price('ps', 'Sand price', '₹/m³'),
      price('pa', 'Aggregate price', '₹/m³'),
    ],
    compute({ ratio, v, dry, waste, pc, ps, pa }) {
      const r = parseRatio(ratio);
      const m = materials(v * dry * (1 + waste / 100), r);
      const costs = [pc == null ? null : m.bags * pc, ps == null ? null : m.sand * ps, pa == null || !m.agg ? null : m.agg * pa].filter((x) => x != null);
      return [
        ...materialRows(m),
        costs.length ? { label: 'Material cost', value: sum(costs), fmt: 'money' } : null,
      ];
    },
    formula: 'Dry volume = wet × factor × (1 + wastage); each material = dry × part / sum of parts; cement bags = m³ × 1440 / 50.',
  },
  {
    id: 'brick-calculator', name: 'Brick calculator', type: 'calc', group: 'Building materials',
    desc: 'Number of bricks plus mortar cement and sand for a wall, from brick size, mortar joint and openings.',
    keywords: ['brick calculator', 'number of bricks', 'eent', 'brickwork', 'bricks per cubic metre', '9 inch wall', '4.5 inch wall', 'mortar'],
    inputs: [
      len('l', 'Wall length', 10),
      len('h', 'Wall height', 3),
      len('t', 'Wall thickness', 0.23),
      num('open', 'Openings (doors/windows)', 2, { unit: 'm²', min: 0 }),
      mm('bl', 'Brick length', 190),
      mm('bw', 'Brick width', 90),
      mm('bh', 'Brick height', 90),
      mm('j', 'Mortar joint', 10, { min: 0, gt: undefined, max: 50 }),
      sel('ratio', 'Mortar ratio', MORTAR_RATIOS, '6'),
      pct('waste', 'Brick wastage', 5),
      price('pb', 'Price per brick', '₹'),
    ],
    compute({ l, h, t, open, bl, bw, bh, j, ratio, waste, pb }) {
      const wall = l * h * t - open * t;
      if (wall <= 0) fail('Openings are larger than the wall');
      const withJoint = ((bl + j) * (bw + j) * (bh + j)) / 1e9;
      const exact = wall / withJoint;
      const bricks = ceil(exact * (1 + waste / 100));
      const wet = Math.max(0, wall - (exact * bl * bw * bh) / 1e9);
      const m = materials(wet * 1.33, [1, Number(ratio)]);
      return [
        { label: 'Bricks needed', value: bricks, fmt: 'int' },
        { label: 'Brickwork volume', value: wall, unit: 'm³' },
        { label: 'Bricks per m³', value: 1 / withJoint, fmt: 0 },
        { label: 'Wet mortar', value: wet, unit: 'm³' },
        ...materialRows(m),
        costRow('Brick cost', pb == null ? null : bricks * pb),
      ];
    },
    formula: 'Bricks = wall volume / ((l + j)(w + j)(h + j)); mortar = wall − bricks × brick volume; dry mortar = wet × 1.33.',
  },
  {
    id: 'block-calculator', name: 'Concrete / AAC block calculator', type: 'calc', group: 'Building materials',
    desc: 'Number of concrete or AAC blocks for a wall from block face size, joint thickness and openings.',
    keywords: ['block calculator', 'aac block', 'concrete block', 'cmu', 'hollow block', 'solid block', 'siporex', 'blocks needed'],
    inputs: [
      len('l', 'Wall length', 10),
      len('h', 'Wall height', 3),
      num('open', 'Openings', 2, { unit: 'm²', min: 0 }),
      mm('bl', 'Block length', 600),
      mm('bh', 'Block height', 200),
      mm('j', 'Joint thickness', 3, { min: 0, gt: undefined, max: 50 }),
      pct('waste', 'Wastage', 5),
      price('pb', 'Price per block', '₹'),
    ],
    compute({ l, h, open, bl, bh, j, waste, pb }) {
      const area = l * h - open;
      if (area <= 0) fail('Openings are larger than the wall');
      const per = 1e6 / ((bl + j) * (bh + j));
      const n = ceil(area * per * (1 + waste / 100));
      return [
        { label: 'Blocks needed', value: n, fmt: 'int' },
        { label: 'Net wall area', value: area, unit: 'm²' },
        { label: 'Blocks per m²', value: per, fmt: 2 },
        costRow('Block cost', pb == null ? null : n * pb),
      ];
    },
    formula: 'Blocks = net area / ((block length + joint) × (block height + joint)) × (1 + wastage)',
    note: 'AAC blocks use thin-bed adhesive (≈3 mm); concrete blocks use ≈10 mm mortar joints.',
  },
  {
    id: 'mortar-calculator', name: 'Mortar calculator', type: 'calc', group: 'Building materials',
    desc: 'Cement bags and sand for a given volume of cement mortar in ratios 1:3 to 1:8.',
    keywords: ['mortar', 'cement mortar', 'masala', '1:6', '1:4', 'cement sand ratio', 'masonry mortar'],
    inputs: [
      num('v', 'Wet mortar volume', 1, { unit: 'm³', gt: 0, max: 1e6 }),
      sel('ratio', 'Ratio (cement:sand)', MORTAR_RATIOS, '6'),
      num('dry', 'Dry volume factor', 1.33, { min: 1, max: 2 }),
    ],
    compute({ v, ratio, dry }) {
      return [...materialRows(materials(v * dry, [1, Number(ratio)])), { label: 'Dry volume', value: v * dry, unit: 'm³' }];
    },
    formula: 'Dry volume = wet × 1.33; cement = dry / (1 + n) m³ × 1440 / 50 bags; sand = dry × n / (1 + n).',
  },
  {
    id: 'plaster-calculator', name: 'Plaster calculator', type: 'calc', group: 'Building materials',
    desc: 'Cement and sand needed to plaster a wall or ceiling area at a given thickness and ratio.',
    keywords: ['plaster', 'plastering', 'cement plaster', '12mm plaster', '1:4', '1:6', 'wall plaster', 'ceiling plaster'],
    inputs: [
      num('a', 'Area', 100, { unit: 'm²', gt: 0, max: 1e6 }),
      mm('t', 'Thickness', 12, { max: 100 }),
      sel('ratio', 'Ratio (cement:sand)', MORTAR_RATIOS, '4'),
      num('dry', 'Dry volume factor', 1.27, { min: 1, max: 2 }),
      pct('extra', 'Extra for joints and uneven surface', 20),
    ],
    compute({ a, t, ratio, dry, extra }) {
      const wet = (a * t) / 1000;
      const d = wet * dry * (1 + extra / 100);
      return [...materialRows(materials(d, [1, Number(ratio)])), { label: 'Wet plaster volume', value: wet, unit: 'm³' }];
    },
    formula: 'Wet volume = area × thickness; dry = wet × 1.27 × (1 + extra); split in the cement:sand ratio.',
  },
  {
    id: 'paint-coverage', name: 'Paint calculator', type: 'calc', group: 'Building construction',
    desc: 'Litres of paint (and cost) for walls from area, number of coats and spreading rate.',
    keywords: ['paint calculator', 'paint required', 'litres of paint', 'wall paint', 'emulsion', 'primer', 'coverage', 'putty'],
    inputs: [
      num('a', 'Wall area', 120, { unit: 'm²', gt: 0, max: 1e6 }),
      num('open', 'Doors / windows', 10, { unit: 'm²', min: 0 }),
      int('coats', 'Coats', 2, { min: 1, max: 10 }),
      num('cov', 'Spreading rate per coat', 10, { unit: 'm²/L', gt: 0, max: 100 }),
      price('p', 'Paint price', '₹/L'),
    ],
    compute({ a, open, coats, cov, p }) {
      const net = a - open;
      if (net <= 0) fail('Openings are larger than the wall area');
      const l = (net * coats) / cov;
      return [
        { label: 'Paint needed', value: l, unit: 'litres', fmt: 2 },
        { label: 'Net paintable area', value: net, unit: 'm²' },
        { label: 'Area × coats', value: net * coats, unit: 'm²' },
        costRow('Paint cost', p == null ? null : l * p),
      ];
    },
    formula: 'Litres = (area − openings) × coats / spreading rate',
    note: 'Check the spreading rate on the paint can; rough or new plaster absorbs more.',
  },
  {
    id: 'tile-calculator', name: 'Tile calculator', type: 'calc', group: 'Building construction',
    desc: 'Number of floor or wall tiles and boxes from room size, tile size, grout gap and wastage.',
    keywords: ['tile calculator', 'tiles needed', 'floor tiles', 'wall tiles', 'vitrified', '2x2 tiles', '600x600', 'tile boxes', 'grout'],
    inputs: [
      len('l', 'Area length', 4),
      len('w', 'Area width', 3),
      mm('tl', 'Tile length', 600),
      mm('tw', 'Tile width', 600),
      mm('g', 'Grout gap', 2, { min: 0, gt: undefined, max: 50 }),
      pct('waste', 'Wastage', 10),
      int('box', 'Tiles per box', 4, { min: 1, max: 1000 }),
    ],
    compute({ l, w, tl, tw, g, waste, box }) {
      const area = l * w;
      const per = ((tl + g) * (tw + g)) / 1e6;
      const n = ceil((area / per) * (1 + waste / 100));
      return [
        { label: 'Tiles needed', value: n, fmt: 'int' },
        { label: 'Boxes', value: ceil(n / box), fmt: 'int' },
        { label: 'Area', value: area, unit: 'm²', hint: `${round(area * 10.7639104, 1)} sq ft` },
        { label: 'Tiles without wastage', value: ceil(area / per), fmt: 'int' },
      ];
    },
    formula: 'Tiles = area / ((tile L + gap) × (tile W + gap)) × (1 + wastage)',
  },
  
  {
    id: 'wallpaper-calculator', name: 'Wallpaper calculator', type: 'calc', group: 'Building construction',
    desc: 'Rolls of wallpaper from wall width, height, roll size and pattern repeat.',
    keywords: ['wallpaper', 'rolls', 'wall covering', 'pattern repeat', 'drops'],
    inputs: [
      len('wid', 'Total wall width', 12),
      len('h', 'Wall height', 2.7),
      len('rw', 'Roll width', 0.53),
      len('rl', 'Roll length', 10.05),
      num('rep', 'Pattern repeat', 0, { unit: 'cm', min: 0, max: 200 }),
    ],
    compute({ wid, h, rw, rl, rep }) {
      const drop = rep > 0 ? Math.ceil(h / (rep / 100) - 1e-9) * (rep / 100) : h;
      const perRoll = Math.floor(rl / drop + 1e-9);
      if (perRoll < 1) fail('Wall is taller than one roll length');
      const drops = ceil(wid / rw);
      return [
        { label: 'Rolls needed', value: ceil(drops / perRoll), fmt: 'int' },
        { label: 'Drops (strips)', value: drops, fmt: 'int' },
        { label: 'Drops per roll', value: perRoll, fmt: 'int' },
        { label: 'Cut length per drop', value: drop, unit: 'm' },
      ];
    },
    formula: 'Drops = wall width / roll width; drops per roll = ⌊roll length / drop length⌋; rolls = drops / drops per roll',
    note: 'Deduct only large openings by reducing wall width; buy an extra roll from the same batch.',
  },
  {
    id: 'roof-pitch-area', name: 'Roof pitch and area', type: 'calc', group: 'Building construction',
    desc: 'Roof pitch (angle, x:12, %) and sloped roof area of a gable or hip roof from plan size, rise and overhang.',
    keywords: ['roof pitch', 'roof area', 'roof slope', 'gable roof', 'hip roof', 'sheeting area', 'roofing', 'pitch angle'],
    inputs: [
      len('l', 'Building length (along ridge)', 10),
      len('w', 'Building width (span)', 8),
      len('rise', 'Rise (ridge above wall plate)', 2),
      len('o', 'Overhang (each side)', 0.5, { gt: undefined, min: 0 }),
    ],
    compute({ l, w, rise, o }) {
      const run = w / 2;
      const ang = Math.atan(rise / run);
      const factor = 1 / Math.cos(ang);
      const plan = (l + 2 * o) * (w + 2 * o);
      return [
        { label: 'Roof area (sloped)', value: plan * factor, unit: 'm²', hint: `${round(plan * factor * 10.7639104, 1)} sq ft` },
        { label: 'Pitch angle', value: ang * DEG, unit: '°' },
        { label: 'Pitch', value: `${round((12 * rise) / run, 2)} : 12` },
        { label: 'Slope', value: (100 * rise) / run, fmt: 'pct' },
        { label: 'Slope factor', value: factor, fmt: 4 },
        { label: 'Plan area incl. overhang', value: plan, unit: 'm²' },
      ];
    },
    formula: 'Pitch angle = atan(rise / (span/2)); sloped area = plan area × 1/cos(angle) (same for gable and equal-pitch hip roofs)',
  },
  {
    id: 'rafter-length', name: 'Rafter length calculator', type: 'calc', group: 'Building construction',
    desc: 'Common rafter length from run and rise or pitch, including overhang.',
    keywords: ['rafter length', 'rafter', 'roof framing', 'common rafter', 'birdsmouth', 'truss'],
    inputs: [
      len('run', 'Run (half span)', 4),
      len('rise', 'Rise', 2),
      len('o', 'Overhang (horizontal)', 0.5, { gt: undefined, min: 0 }),
    ],
    compute({ run, rise, o }) {
      const slope = Math.hypot(run, rise);
      const k = slope / run;
      return [
        { label: 'Rafter length', value: slope + o * k, unit: 'm' },
        { label: 'Without overhang', value: slope, unit: 'm' },
        { label: 'Overhang (sloped)', value: o * k, unit: 'm' },
        { label: 'Pitch angle', value: Math.atan(rise / run) * DEG, unit: '°' },
        { label: 'Plumb cut angle', value: Math.atan(rise / run) * DEG, unit: '°', hint: 'seat cut = 90° − pitch' },
      ];
    },
    formula: 'Rafter = √(run² + rise²) + overhang × √(run² + rise²)/run',
  },
  {
    id: 'stair-calculator', name: 'Stair calculator', type: 'calc', group: 'Building construction',
    desc: 'Number of risers and treads, riser height, going, angle and stringer length with comfort and code checks.',
    keywords: ['stair calculator', 'staircase', 'riser', 'tread', 'going', 'steps', 'sidi', 'stringer', 'stair design'],
    inputs: [
      mm('rise', 'Floor-to-floor height', 3000, { max: 20000 }),
      mm('maxr', 'Maximum riser', 175, { max: 300 }),
      mm('tread', 'Tread (going)', 275, { max: 1000 }),
    ],
    compute({ rise, maxr, tread }) {
      const n = ceil(rise / maxr);
      if (n > 200) fail('Too many risers; check the units (mm)');
      const r = rise / n;
      const treads = n - 1;
      const run = treads * tread;
      const blondel = 2 * r + tread;
      const ang = Math.atan(r / tread) * DEG;
      const check = (ok, msg) => (ok ? 'OK' : msg);
      return [
        { label: 'Risers', value: n, fmt: 'int' },
        { label: 'Riser height', value: r, unit: 'mm', fmt: 1 },
        { label: 'Treads', value: treads, fmt: 'int' },
        { label: 'Total going (run)', value: run, unit: 'mm' },
        { label: 'Stair angle', value: ang, unit: '°', fmt: 1 },
        { label: 'Stringer length', value: Math.hypot(rise, run + tread) / 1000, unit: 'm' },
        { label: '2R + T', value: blondel, unit: 'mm', fmt: 0 },
        { label: 'Comfort check (2R + T = 550–700 mm)', value: check(blondel >= 550 && blondel <= 700, blondel < 550 ? 'Too shallow' : 'Too steep') },
        { label: 'Angle check (≤ 42°)', value: check(ang <= 42, 'Too steep') },
        { label: 'NBC residential (R ≤ 200, T ≥ 250 mm)', value: check(r <= 200 && tread >= 250, 'Not met') },
      ];
    },
    formula: 'Risers = ⌈height / max riser⌉; riser = height / risers; treads = risers − 1; angle = atan(R/T); comfort rule 2R + T ≈ 600–640 mm',
    note: 'NBC 2016 (India): residential riser ≤ 200 mm, tread ≥ 250 mm; other buildings riser ≤ 150 mm, tread ≥ 300 mm. Check local bylaws.',
  },
  {
    id: 'steel-weight', name: 'Steel weight calculator', type: 'calc', group: 'Building materials',
    desc: 'Weight of steel round/square bars, flat plates, pipes, angles and I-beams from dimensions × 7850 kg/m³.',
    keywords: ['steel weight', 'ms weight', 'plate weight', 'pipe weight', 'angle weight', 'beam weight', 'kg per metre', 'iron weight', 'loha'],
    inputs: [
      sel('shape', 'Shape', [['round', 'Round bar (a = diameter)'], ['square', 'Square bar (a = side)'], ['plate', 'Flat / plate (a = width, b = thickness)'], ['pipe', 'Pipe / tube (a = outer dia, b = wall)'], ['angle', 'Angle (a, b = legs, c = thickness)'], ['ibeam', 'I-beam (a = depth, b = flange width, c = web, d = flange thk)']], 'plate'),
      mm('a', 'Dimension a', 1250),
      mm('b', 'Dimension b', 6),
      mm('c', 'Dimension c', 6),
      mm('d', 'Dimension d', 8),
      len('l', 'Length', 2.5),
      int('n', 'Quantity', 1, { min: 1, max: 100000 }),
      num('rho', 'Density', STEEL, { unit: 'kg/m³', gt: 0, max: 30000, help: 'Steel 7850, stainless 8000, aluminium 2700' }),
      price('p', 'Price', '₹/kg'),
    ],
    compute({ shape, a, b, c, d, l, n, rho, p }) {
      let area;
      if (shape === 'round') area = (Math.PI / 4) * a * a;
      else if (shape === 'square') area = a * a;
      else if (shape === 'plate') area = a * b;
      else if (shape === 'pipe') {
        if (2 * b > a) fail('Wall thickness cannot exceed half the outer diameter');
        area = (Math.PI / 4) * (a * a - (a - 2 * b) ** 2);
      } else if (shape === 'angle') {
        if (c >= Math.min(a, b)) fail('Thickness must be less than both legs');
        area = (a + b - c) * c;
      } else {
        if (2 * d >= a) fail('Flange thickness must be less than half the depth');
        if (c > b) fail('Web thickness cannot exceed the flange width');
        area = 2 * b * d + (a - 2 * d) * c;
      }
      const perM = (area / 1e6) * rho;
      const kg = perM * l * n;
      return [
        { label: 'Total weight', value: kg, unit: 'kg' },
        { label: 'Weight per metre', value: perM, unit: 'kg/m' },
        { label: 'Weight per piece', value: perM * l, unit: 'kg' },
        { label: 'Cross-section area', value: area, unit: 'mm²' },
        costRow('Cost', p == null ? null : kg * p),
      ];
    },
    formula: 'Weight = cross-section area × length × density (7850 kg/m³ for steel)',
    note: 'Geometric weight; rolled sections have root radii, so catalogue weights differ by a few percent.',
  },
  {
    id: 'rebar-weight', name: 'Rebar (TMT bar) weight calculator', type: 'calc', group: 'Building materials',
    desc: 'Weight of TMT/rebar bars by diameter, length and count using the D²/162 rule, with a standard-size table.',
    keywords: ['rebar weight', 'tmt weight', 'saria', 'sariya', 'steel bar weight', 'd2/162', '12mm bar weight', 'kg per metre', 'reinforcement'],
    inputs: [
      mm('dia', 'Bar diameter', 12, { max: 100 }),
      len('l', 'Length per bar', 12),
      int('n', 'Number of bars', 10, { min: 1, max: 1e6 }),
      price('p', 'Price', '₹/kg'),
    ],
    compute({ dia, l, n, p }) {
      const perM = (dia * dia) / 162;
      const kg = perM * l * n;
      return {
        rows: [
          { label: 'Total weight', value: kg, unit: 'kg' },
          { label: 'Weight per metre', value: perM, unit: 'kg/m', fmt: 3 },
          { label: 'Weight per bar', value: perM * l, unit: 'kg' },
          { label: 'Exact (π/4·D²·7850)', value: (Math.PI / 4) * dia * dia * 1e-6 * STEEL, unit: 'kg/m', fmt: 4 },
          costRow('Cost', p == null ? null : kg * p),
        ],
        table: {
          head: ['Diameter (mm)', 'kg/m', 'kg per 12 m bar', 'Bars per tonne (12 m)'],
          rows: [6, 8, 10, 12, 16, 20, 25, 28, 32, 36, 40].map((d) => [d, round((d * d) / 162, 3), round((d * d * 12) / 162, 2), round(1000 / ((d * d * 12) / 162), 1)]),
        },
      };
    },
    formula: 'Weight (kg/m) = D² / 162 (D in mm), from π/4 × D² × 7850 kg/m³ ≈ D²/162.2',
  },
  {
    id: 'excavation-volume', name: 'Excavation volume calculator', type: 'calc', group: 'Earthwork and road materials',
    desc: 'Volume of a pit or trench with optional side slopes, bulked (swell) volume and truck loads.',
    keywords: ['excavation', 'digging', 'earthwork', 'trench', 'pit', 'khudai', 'swell factor', 'cut volume', 'truck loads'],
    inputs: [
      len('l', 'Bottom length', 10),
      len('w', 'Bottom width', 2),
      len('d', 'Depth', 1.5),
      num('s', 'Side slope (horizontal per 1 vertical)', 0, { min: 0, max: 10 }),
      pct('swell', 'Swell (bulking)', 25, { max: 200 }),
      num('truck', 'Truck capacity', 6, { unit: 'm³', gt: 0 }),
    ],
    compute({ l, w, d, s, swell, truck }) {
      const A1 = l * w;
      const A2 = (l + 2 * s * d) * (w + 2 * s * d);
      const Am = (l + s * d) * (w + s * d);
      const v = (d / 6) * (A1 + A2 + 4 * Am);
      const loose = v * (1 + swell / 100);
      return [
        { label: 'Excavation (bank) volume', value: v, unit: 'm³' },
        { label: 'Loose volume to haul', value: loose, unit: 'm³' },
        { label: 'Truck loads', value: ceil(loose / truck), fmt: 'int' },
        { label: 'Top opening', value: `${round(l + 2 * s * d, 3)} m × ${round(w + 2 * s * d, 3)} m` },
        { label: 'Cubic feet', value: v * CFT, unit: 'ft³' },
      ];
    },
    formula: 'Prismoidal formula: V = D/6 × (A_bottom + A_top + 4·A_mid); loose = V × (1 + swell)',
  },
  {
    id: 'gravel-soil-volume', name: 'Gravel, sand and soil calculator', type: 'calc', group: 'Earthwork and road materials',
    desc: 'Volume and tonnage of gravel, sand, soil or murrum for an area and depth, with compaction allowance.',
    keywords: ['gravel calculator', 'soil volume', 'sand tonnes', 'murrum', 'filling', 'topsoil', 'crushed stone', 'gitti', 'brass'],
    inputs: [
      len('l', 'Length', 10),
      len('w', 'Width', 5),
      mm('d', 'Depth', 100),
      num('rho', 'Bulk density', 1600, { unit: 'kg/m³', gt: 0, max: 5000, help: 'Gravel ≈ 1500–1700, dry sand ≈ 1600, topsoil ≈ 1200–1400' }),
      pct('comp', 'Compaction allowance', 10, { max: 100 }),
      price('p', 'Price', '₹/tonne'),
    ],
    compute({ l, w, d, rho, comp, p }) {
      const v = l * w * (d / 1000) * (1 + comp / 100);
      const t = (v * rho) / 1000;
      return [
        { label: 'Volume', value: v, unit: 'm³' },
        { label: 'Weight', value: t, unit: 'tonnes' },
        { label: 'Cubic feet', value: v * CFT, unit: 'ft³' },
        { label: 'Brass (100 cft)', value: v / BRASS, fmt: 2 },
        costRow('Cost', p == null ? null : t * p),
      ];
    },
    formula: 'Volume = L × W × depth × (1 + compaction); tonnes = volume × density / 1000',
  },
  {
    id: 'asphalt-tonnage', name: 'Asphalt tonnage calculator', type: 'calc', group: 'Earthwork and road materials',
    desc: 'Tonnes of hot-mix asphalt (bitumen concrete) for a road or driveway from area, thickness and density.',
    keywords: ['asphalt', 'bitumen', 'tarmac', 'blacktop', 'road', 'driveway', 'bc', 'dbm', 'tonnage', 'hot mix'],
    inputs: [
      len('l', 'Length', 100),
      len('w', 'Width', 3.75),
      mm('t', 'Compacted thickness', 40, { max: 1000 }),
      num('rho', 'Compacted density', 2350, { unit: 'kg/m³', gt: 0, max: 5000 }),
      price('p', 'Price', '₹/tonne'),
    ],
    compute({ l, w, t, rho, p }) {
      const v = l * w * (t / 1000);
      const tons = (v * rho) / 1000;
      return [
        { label: 'Asphalt needed', value: tons, unit: 'tonnes' },
        { label: 'Volume', value: v, unit: 'm³' },
        { label: 'Area', value: l * w, unit: 'm²' },
        costRow('Cost', p == null ? null : tons * p),
      ];
    },
    formula: 'Tonnes = L × W × thickness × density / 1000',
  },
  {
    id: 'fence-calculator', name: 'Fence calculator', type: 'calc', group: 'Building construction',
    desc: 'Posts, rails and pickets (boards) for a fence of given length, post spacing and board gap.',
    keywords: ['fence', 'fencing', 'posts', 'pickets', 'rails', 'boundary', 'compound wall', 'chain link'],
    inputs: [
      len('l', 'Fence length', 30),
      len('sp', 'Post spacing', 2.4),
      int('rails', 'Rails per bay', 2, { min: 0, max: 10 }),
      mm('bw', 'Picket width', 90),
      mm('gap', 'Gap between pickets', 30, { min: 0, gt: undefined }),
    ],
    compute({ l, sp, rails, bw, gap }) {
      const bays = ceil(l / sp);
      return [
        { label: 'Posts', value: bays + 1, fmt: 'int' },
        { label: 'Bays', value: bays, fmt: 'int' },
        { label: 'Rails', value: bays * rails, fmt: 'int' },
        { label: 'Pickets', value: ceil((l * 1000) / (bw + gap)), fmt: 'int' },
      ];
    },
    formula: 'Bays = ⌈length / spacing⌉; posts = bays + 1; pickets = length / (width + gap)',
    note: 'Add one post per gate side and per corner beyond a straight run.',
  },
  {
    id: 'deck-boards', name: 'Deck board calculator', type: 'calc', group: 'Building construction',
    desc: 'Deck boards, joists and screws for a rectangular deck from board size, gap and joist spacing.',
    keywords: ['deck', 'decking', 'deck boards', 'joists', 'wpc deck', 'terrace deck', 'screws'],
    inputs: [
      len('l', 'Deck length (board direction)', 5),
      len('w', 'Deck width', 4),
      mm('bw', 'Board width', 140),
      mm('gap', 'Gap', 5, { min: 0, gt: undefined }),
      len('bl', 'Board length', 3.6),
      mm('js', 'Joist spacing', 400),
      pct('waste', 'Wastage', 10),
    ],
    compute({ l, w, bw, gap, bl, js, waste }) {
      const rows = ceil((w * 1000) / (bw + gap));
      const per = ceil(l / bl);
      const joists = Math.floor((l * 1000) / js + 1e-9) + 1;
      return [
        { label: 'Boards needed', value: ceil(rows * per * (1 + waste / 100)), fmt: 'int' },
        { label: 'Board rows', value: rows, fmt: 'int' },
        { label: 'Joists', value: joists, fmt: 'int', hint: `each ${w} m long` },
        { label: 'Screws (2 per joist crossing)', value: 2 * rows * joists, fmt: 'int' },
        { label: 'Deck area', value: l * w, unit: 'm²' },
      ];
    },
    formula: 'Rows = width / (board + gap); boards per row = ⌈length / board length⌉; joists = length / spacing + 1',
  },
  // ---------------- Building design ----------------
  
  {
    id: 'septic-tank-size', name: 'Septic tank size calculator', type: 'calc', group: 'Environmental engineering',
    desc: 'Septic tank volume and dimensions from users, water use, retention time and sludge storage you enter.',
    keywords: ['septic tank', 'soak pit', 'sewage', 'septic size', 'toilet tank', 'household septic'],
    inputs: [
      int('users', 'Number of users', 10, { min: 1, max: 10000 }),
      num('lpcd', 'Waste water per person', 90, { unit: 'L/day', gt: 0, max: 1000 }),
      num('ret', 'Retention time', 24, { unit: 'hours', gt: 0, max: 240 }),
      num('sludge', 'Sludge accumulation per person', 30, { unit: 'L/year', min: 0, max: 1000 }),
      num('years', 'Desludging interval', 2, { unit: 'years', gt: 0, max: 20 }),
      len('depth', 'Liquid depth', 1.5),
      num('ratio', 'Length : width', 2, { min: 1, max: 5 }),
    ],
    compute({ users, lpcd, ret, sludge, years, depth, ratio }) {
      const liquid = (users * lpcd * ret) / 24 / 1000;
      const sl = (users * sludge * years) / 1000;
      const v = liquid + sl;
      const area = v / depth;
      const w = Math.sqrt(area / ratio);
      return [
        { label: 'Liquid volume', value: v, unit: 'm³', hint: `${round(v * 1000)} litres` },
        { label: 'Width', value: w, unit: 'm' },
        { label: 'Length', value: w * ratio, unit: 'm' },
        { label: 'Total depth (incl. 0.3 m freeboard)', value: depth + 0.3, unit: 'm' },
        { label: 'Settling volume', value: liquid, unit: 'm³' },
        { label: 'Sludge storage', value: sl, unit: 'm³' },
      ];
    },
    formula: 'Volume = users × water/person × retention/24 + users × sludge rate × interval; area = volume / depth',
    note: 'Indicative sizing following the IS 2470 method; local codes and soil conditions govern the design.',
  },
  {
    id: 'rainwater-harvesting-tank', name: 'Rainwater harvesting and tank size', type: 'calc', group: 'Environmental engineering',
    desc: 'Rainwater you can harvest from a roof each year, plus storage tank size for dry-day demand.',
    keywords: ['rainwater harvesting', 'rwh', 'roof catchment', 'rain water tank', 'runoff', 'harvest potential', 'recharge' , 'Rainwater harvesting calculator', 'rain water collection', 'tank size', 'jal sanchay', 'barish ka pani'],
    inputs: [
      num('a', 'Roof / catchment area', 100, { unit: 'm²', gt: 0, max: 1e7 }),
      num('rain', 'Annual rainfall', 800, { unit: 'mm', min: 0, max: 20000 }),
      num('c', 'Runoff coefficient', 0.85, { gt: 0, max: 1, help: 'RCC/metal roof 0.8–0.95, tiles 0.75, paved 0.6, lawn 0.1–0.2' }),
      num('demand', 'Daily water demand', 200, { unit: 'L/day', min: 0, max: 1e7 }),
      int('dry', 'Dry days to cover', 30, { min: 0, max: 365 }),
    ],
    compute({ a, rain, c, demand, dry }) {
      const year = a * (rain / 1000) * c * 1000;
      return [
        { label: 'Harvestable water per year', value: year, unit: 'litres', fmt: 0 },
        { label: 'Per year (m³)', value: year / 1000, unit: 'm³' },
        { label: 'Daily average', value: year / 365, unit: 'L/day', fmt: 0 },
        { label: 'Tank for dry days', value: demand * dry, unit: 'litres', fmt: 0 },
        { label: 'Per mm of rain', value: a * c, unit: 'litres' },
        { label: 'Days of demand met', value: demand > 0 ? year / demand : 'n/a', fmt: 0 },
      ];
    },
    formula: 'Harvest (L) = area (m²) × rainfall (mm) × runoff coefficient; tank = daily demand × dry days',
  },
  {
    id: 'ac-tonnage', name: 'AC tonnage calculator', type: 'calc', group: 'Building services',
    desc: 'Air-conditioner size in tons (TR), kW and BTU/h from room size, occupants, sun exposure and appliances.',
    keywords: ['ac tonnage', 'ac size', '1.5 ton ac', 'air conditioner size', 'cooling load', 'tr', 'btu', 'split ac', 'room ac' , 'Room BTU calculator', 'room btu', 'btu calculator', 'room ac btu', 'energy star', 'window ac', 'cooling capacity', 'sq ft'],
    inputs: [
      len('l', 'Room length', 4),
      len('w', 'Room width', 3.5),
      len('h', 'Ceiling height', 3),
      sel('sun', 'Sun exposure', [['0.8', 'Shaded / north'], ['1', 'Normal'], ['1.2', 'Sunny / west facing'], ['1.4', 'Top floor, sunny']], '1'),
      int('people', 'Occupants', 2, { min: 0, max: 1000 }),
      num('equip', 'Appliances / lighting', 300, { unit: 'W', min: 0, max: 1e6 }),
      sel('climate', 'Climate', [['0.9', 'Mild'], ['1', 'Warm'], ['1.15', 'Hot (e.g. North India summer)']], '1'),
    ],
    compute({ l, w, h, sun, people, equip, climate }) {
      const area = l * w;
      const envelope = area * 200 * (h / 3) * Number(sun) * Number(climate);
      const w_ = envelope + people * 100 + equip;
      const tr = w_ / 3516.85;
      return [
        { label: 'Recommended AC', value: tr, unit: 'ton', fmt: 2, hint: `nearest standard: ${Math.max(0.75, Math.ceil(tr * 2 - 1e-9) / 2)} ton` },
        { label: 'Cooling load', value: w_ / 1000, unit: 'kW' },
        { label: 'BTU/h', value: w_ * 3.412142, fmt: 0 },
        { label: 'Room area', value: area, unit: 'm²', hint: `${round(area * 10.7639104)} sq ft` },
      ];
    },
    formula: 'Load = area × 200 W/m² × (height/3 m) × sun × climate + 100 W/person + appliances; 1 TR = 3516.85 W = 12 000 BTU/h',
    note: 'Rule-of-thumb estimate; a heat-load calculation is needed for large or glass-heavy rooms.',
  },
  
  {
    id: 'ventilation-ach', name: 'Ventilation (air changes per hour)', type: 'calc', group: 'Building services',
    desc: 'Convert between air changes per hour and fan airflow (CFM, m³/h) for a room.',
    keywords: ['ach', 'air changes per hour', 'cfm', 'ventilation', 'exhaust fan size', 'fresh air', 'm3/h'],
    inputs: [
      len('l', 'Length', 4),
      len('w', 'Width', 3),
      len('h', 'Height', 3),
      sel('mode', 'Calculate', [['flow', 'Fan airflow from ACH'], ['ach', 'ACH from fan airflow']], 'flow'),
      num('ach', 'Air changes per hour', 6, { gt: 0, max: 1000, help: 'Bedroom 2–4, kitchen 15–20, bathroom 8–10' }),
      num('cfm', 'Fan airflow', 100, { unit: 'CFM', gt: 0, max: 1e7 }),
    ],
    compute({ l, w, h, mode, ach, cfm }) {
      const v = l * w * h;
      const m3h = mode === 'flow' ? v * ach : cfm * 1.69901082;
      return [
        mode === 'flow' ? { label: 'Required airflow', value: m3h / 1.69901082, unit: 'CFM', fmt: 0 } : { label: 'Air changes per hour', value: m3h / v, fmt: 2 },
        { label: 'Airflow', value: m3h, unit: 'm³/h', fmt: 0 },
        { label: 'Airflow', value: m3h / 3.6, unit: 'L/s', fmt: 1 },
        { label: 'Room volume', value: v, unit: 'm³' },
      ];
    },
    formula: 'Airflow (m³/h) = room volume × ACH; 1 CFM = 1.69901 m³/h',
  },
  {
    id: 'lighting-lumens', name: 'Lighting (lumens and fixtures)', type: 'calc', group: 'Building services',
    desc: 'Total lumens and number of lights for a room from target lux, utilisation and maintenance factors (lumen method).',
    keywords: ['lumens', 'lux', 'lighting design', 'number of lights', 'led panel', 'illuminance', 'lumen method'],
    inputs: [
      len('l', 'Room length', 5),
      len('w', 'Room width', 4),
      num('lux', 'Target illuminance', 300, { unit: 'lux', gt: 0, max: 1e5, help: 'Living 150–300, office 300–500, kitchen 300–500, workshop 500–750' }),
      num('lm', 'Lumens per fixture', 1800, { unit: 'lm', gt: 0, max: 1e6 }),
      num('uf', 'Utilisation factor', 0.6, { gt: 0, max: 1 }),
      num('mf', 'Maintenance factor', 0.8, { gt: 0, max: 1 }),
    ],
    compute({ l, w, lux, lm, uf, mf }) {
      const total = (lux * l * w) / (uf * mf);
      const n = ceil(total / lm);
      return [
        { label: 'Fixtures needed', value: n, fmt: 'int' },
        { label: 'Total lumens', value: total, unit: 'lm', fmt: 0 },
        { label: 'Achieved illuminance', value: (n * lm * uf * mf) / (l * w), unit: 'lux', fmt: 0 },
        { label: 'Room area', value: l * w, unit: 'm²' },
      ];
    },
    formula: 'Lumens = E × A / (UF × MF); fixtures = lumens / lumens per fixture',
  },
  // ---------------- Structures and pipes ----------------
  {
    id: 'beam-deflection', name: 'Beam deflection calculator', type: 'calc', group: 'Structural analysis',
    desc: 'Maximum deflection, bending moment and shear for cantilever and simply supported beams under point or uniform load.',
    keywords: ['beam deflection', 'deflection', 'cantilever', 'simply supported', 'udl', 'point load', 'bending moment', 'span/250'],
    inputs: [
      sel('kind', 'Case', [['ss-udl', 'Simply supported, uniform load'], ['ss-point', 'Simply supported, centre point load'], ['cant-udl', 'Cantilever, uniform load'], ['cant-point', 'Cantilever, end point load']], 'ss-udl'),
      len('L', 'Span', 5),
      num('P', 'Point load P', 10, { unit: 'kN', min: 0, max: 1e6 }),
      num('w', 'Uniform load w', 10, { unit: 'kN/m', min: 0, max: 1e6 }),
      num('E', "Young's modulus E", 200, { unit: 'GPa', gt: 0, max: 1e4, help: 'Steel 200, aluminium 69, concrete ≈ 25–30, timber ≈ 10' }),
      num('I', 'Moment of inertia I', 2235.4, { unit: 'cm⁴', gt: 0, max: 1e9 }),
    ],
    compute({ kind, L, P, w, E, I }) {
      const EI = E * 1e9 * I * 1e-8;
      const p = P * 1000;
      const q = w * 1000;
      let d, M, V;
      if (kind === 'ss-udl') [d, M, V] = [(5 * q * L ** 4) / (384 * EI), (q * L * L) / 8, (q * L) / 2];
      else if (kind === 'ss-point') [d, M, V] = [(p * L ** 3) / (48 * EI), (p * L) / 4, p / 2];
      else if (kind === 'cant-udl') [d, M, V] = [(q * L ** 4) / (8 * EI), (q * L * L) / 2, q * L];
      else [d, M, V] = [(p * L ** 3) / (3 * EI), p * L, p];
      const lim = kind.startsWith('ss') ? 250 : 125;
      return [
        { label: 'Maximum deflection', value: d * 1000, unit: 'mm' },
        { label: 'Span / deflection', value: d > 0 ? `L/${round(L / d)}` : '—' },
        { label: `Limit L/${kind.startsWith('ss') ? 250 : '125 (cantilever)'}`, value: (L * 1000) / lim, unit: 'mm', hint: d * 1000 <= (L * 1000) / lim ? 'OK' : 'Exceeded' },
        { label: 'Maximum bending moment', value: M / 1000, unit: 'kN·m' },
        { label: 'Maximum shear', value: V / 1000, unit: 'kN' },
      ];
    },
    formula: 'SS UDL 5wL⁴/384EI; SS centre load PL³/48EI; cantilever UDL wL⁴/8EI; cantilever end load PL³/3EI',
    note: 'Linear elastic, small deflection, self-weight not included unless added to w.',
  },
  {
    id: 'section-properties', name: 'Moment of inertia and section modulus', type: 'calc', group: 'Strength of materials',
    desc: 'Area, second moment of area, elastic and plastic section modulus and radius of gyration of common sections.',
    keywords: ['moment of inertia', 'second moment of area', 'section modulus', 'radius of gyration', 'plastic modulus', 'i section', 'hollow section'],
    inputs: sectionInputs,
    compute({ shape, b, h, t, tw }) {
      const s = section(shape, b, h, t, tw);
      return [
        { label: 'Ixx', value: s.Ix / 1e4, unit: 'cm⁴' },
        { label: 'Iyy', value: s.Iy / 1e4, unit: 'cm⁴' },
        { label: 'Area', value: s.A, unit: 'mm²' },
        { label: 'Zxx (elastic)', value: s.Ix / s.ymax / 1e3, unit: 'cm³' },
        { label: 'Zyy (elastic)', value: s.Iy / s.xmax / 1e3, unit: 'cm³' },
        { label: 'Zp,xx (plastic)', value: s.Zpx / 1e3, unit: 'cm³' },
        { label: 'Zp,yy (plastic)', value: s.Zpy / 1e3, unit: 'cm³' },
        { label: 'rxx', value: Math.sqrt(s.Ix / s.A), unit: 'mm' },
        { label: 'ryy', value: Math.sqrt(s.Iy / s.A), unit: 'mm' },
        { label: 'Mass (steel)', value: (s.A / 1e6) * STEEL, unit: 'kg/m' },
      ];
    },
    formula: 'Rectangle I = bh³/12; circle πd⁴/64; hollow = outer − inner; Z = I / y_max; r = √(I/A)',
  },
  {
    id: 'section-modulus', name: 'Section modulus and bending stress', type: 'calc', group: 'Strength of materials',
    desc: 'Elastic and plastic section modulus of a section, and the bending stress for a given bending moment.',
    keywords: ['section modulus', 'bending stress', 'z', 'zp', 'plastic modulus', 'flexure', 'm/z', 'shape factor'],
    inputs: [...sectionInputs, num('M', 'Bending moment', 10, { unit: 'kN·m', min: 0, max: 1e7 }), num('fy', 'Yield strength', 250, { unit: 'MPa', gt: 0, max: 1e5 })],
    compute({ shape, b, h, t, tw, M, fy }) {
      const s = section(shape, b, h, t, tw);
      const Z = s.Ix / s.ymax;
      const sigma = (M * 1e6) / Z;
      return [
        { label: 'Bending stress σ = M/Z', value: sigma, unit: 'MPa' },
        { label: 'Elastic modulus Zxx', value: Z / 1e3, unit: 'cm³' },
        { label: 'Plastic modulus Zp,xx', value: s.Zpx / 1e3, unit: 'cm³' },
        { label: 'Shape factor Zp/Z', value: s.Zpx / Z, fmt: 3 },
        { label: 'Yield moment fy·Z', value: (fy * Z) / 1e6, unit: 'kN·m' },
        { label: 'Plastic moment fy·Zp', value: (fy * s.Zpx) / 1e6, unit: 'kN·m' },
        { label: 'Utilisation σ/fy', value: (100 * sigma) / fy, fmt: 'pct' },
      ];
    },
    formula: 'Z = I / y_max; σ = M / Z; Mp = fy·Zp (Zp for a rectangle = bh²/4)',
  },
  {
    id: 'stress-strain', name: 'Stress, strain and modulus', type: 'calc', group: 'Strength of materials',
    desc: "Axial stress, strain, elongation and Young's modulus for a bar under tension or compression.",
    keywords: ['stress', 'strain', 'youngs modulus', 'elongation', 'hookes law', 'axial stress', 'mpa'],
    inputs: [
      num('F', 'Axial force', 50, { unit: 'kN', min: -1e7, max: 1e7 }),
      num('A', 'Cross-section area', 500, { unit: 'mm²', gt: 0, max: 1e9 }),
      len('L', 'Original length', 2),
      num('E', "Young's modulus", 200, { unit: 'GPa', gt: 0, max: 1e4 }),
    ],
    compute({ F, A, L, E }) {
      const sigma = (F * 1000) / A;
      const eps = sigma / (E * 1000);
      return [
        { label: 'Stress σ', value: sigma, unit: 'MPa' },
        { label: 'Strain ε', value: eps, fmt: 'sci' },
        { label: 'Elongation ΔL', value: eps * L * 1000, unit: 'mm' },
        { label: 'Microstrain', value: eps * 1e6, unit: 'µε', fmt: 1 },
      ];
    },
    formula: 'σ = F/A; ε = σ/E; ΔL = ε·L = FL/(AE)',
  },
  {
    id: 'factor-of-safety', name: 'Factor of safety', type: 'calc', group: 'Strength of materials',
    desc: 'Factor of safety and margin of safety from material strength and working stress, or allowable stress from a target FoS.',
    keywords: ['factor of safety', 'fos', 'margin of safety', 'allowable stress', 'design stress', 'safety factor'],
    inputs: [
      num('strength', 'Material strength (yield or ultimate)', 250, { unit: 'MPa', gt: 0, max: 1e5 }),
      num('stress', 'Working stress', 100, { unit: 'MPa', gt: 0, max: 1e5 }),
      num('target', 'Target factor of safety', 1.5, { gt: 0, max: 100 }),
    ],
    compute({ strength, stress, target }) {
      const fos = strength / stress;
      return [
        { label: 'Factor of safety', value: fos, fmt: 2 },
        { label: 'Margin of safety', value: fos - 1, fmt: 2 },
        { label: 'Allowable stress at target FoS', value: strength / target, unit: 'MPa' },
        { label: 'Check against target', value: fos >= target ? 'OK' : 'Below target' },
      ];
    },
    formula: 'FoS = strength / working stress; MoS = FoS − 1; allowable = strength / target FoS',
  },
  {
    id: 'pipe-flow-capacity', name: 'Pipe flow capacity', type: 'calc', group: 'Fluid mechanics',
    desc: 'Flow rate a full pipe carries for a given head-loss gradient by Hazen–Williams or Darcy–Weisbach (Swamee–Jain).',
    keywords: ['pipe flow', 'pipe capacity', 'hazen williams', 'darcy weisbach', 'flow rate', 'pipe sizing', 'lps', 'water main'],
    inputs: [
      sel('method', 'Method', [['hw', 'Hazen–Williams (water)'], ['dw', 'Darcy–Weisbach (Swamee–Jain)']], 'hw'),
      mm('D', 'Internal diameter', 100, { max: 10000 }),
      num('S', 'Head-loss gradient', 1, { unit: 'm per 100 m', gt: 0, max: 1000 }),
      int('C', 'Hazen–Williams C', 130, { min: 1, max: 200, help: 'PVC/HDPE 140–150, new steel 120–130, old cast iron 80–100' }),
      num('eps', 'Roughness ε', 0.045, { unit: 'mm', min: 0, max: 50, help: 'PVC 0.0015, commercial steel 0.045, cast iron 0.26, concrete 0.3–3' }),
      num('nu', 'Kinematic viscosity', 1.004, { unit: 'mm²/s', gt: 0, max: 1e5, help: 'Water at 20 °C ≈ 1.004' }),
    ],
    compute({ method, D, S, C, eps, nu }) {
      const d = D / 1000;
      const s = S / 100;
      let q;
      if (method === 'hw') q = 0.27855 * C * d ** 2.63 * s ** 0.54;
      else {
        const k = Math.sqrt(G * d * s);
        q = -0.965 * d * d * k * Math.log(eps / 1000 / (3.7 * d) + (1.784 * nu * 1e-6) / (d * k));
      }
      const v = q / ((Math.PI / 4) * d * d);
      return [
        { label: 'Flow rate', value: q * 1000, unit: 'L/s' },
        { label: 'Flow rate', value: q * 3600, unit: 'm³/h' },
        { label: 'Velocity', value: v, unit: 'm/s' },
        { label: 'Reynolds number', value: (v * d) / (nu * 1e-6), fmt: 0 },
        { label: 'US gpm', value: (q * 1000 * 60) / 3.785411784, fmt: 1 },
      ];
    },
    formula: 'Hazen–Williams: Q = 0.27855·C·D^2.63·S^0.54; Swamee–Jain: Q = −0.965·D²·√(gDS)·ln(ε/3.7D + 1.784ν/(D√(gDS)))',
    note: 'Hazen–Williams applies to water at ordinary temperatures in turbulent flow.',
  },
  {
    id: 'pipe-head-loss', name: 'Pipe friction head loss', type: 'calc', group: 'Fluid mechanics',
    desc: 'Friction and minor head loss in a pipe by Darcy–Weisbach (Swamee–Jain friction factor) or Hazen–Williams.',
    keywords: ['head loss', 'friction loss', 'pressure drop', 'darcy weisbach', 'hazen williams', 'friction factor', 'moody', 'swamee jain', 'reynolds'],
    inputs: [
      num('Q', 'Flow rate', 10, { unit: 'L/s', gt: 0, max: 1e6 }),
      mm('D', 'Internal diameter', 100, { max: 10000 }),
      len('L', 'Pipe length', 100),
      num('eps', 'Roughness ε', 0.045, { unit: 'mm', min: 0, max: 50 }),
      num('nu', 'Kinematic viscosity', 1.004, { unit: 'mm²/s', gt: 0, max: 1e5 }),
      int('C', 'Hazen–Williams C', 130, { min: 1, max: 200 }),
      num('K', 'Sum of minor loss coefficients ΣK', 0, { min: 0, max: 1000, help: 'Elbow 90° ≈ 0.3–0.9, gate valve open ≈ 0.2, entrance 0.5, exit 1' }),
    ],
    compute({ Q, D, L, eps, nu, C, K }) {
      const q = Q / 1000;
      const d = D / 1000;
      const v = q / ((Math.PI / 4) * d * d);
      const re = (v * d) / (nu * 1e-6);
      const f = frictionFactor(re, eps / 1000 / d);
      const vh = (v * v) / (2 * G);
      const hf = f * (L / d) * vh;
      const hm = K * vh;
      return [
        { label: 'Total head loss (Darcy)', value: hf + hm, unit: 'm' },
        { label: 'Friction loss', value: hf, unit: 'm' },
        K ? { label: 'Minor losses', value: hm, unit: 'm' } : null,
        { label: 'Pressure drop', value: ((hf + hm) * 1000 * G) / 1000, unit: 'kPa', hint: `${round(((hf + hm) * 1000 * G) / 1e5, 3)} bar` },
        { label: 'Hazen–Williams friction loss', value: hazenHeadLoss(q, d, L, C), unit: 'm' },
        { label: 'Velocity', value: v, unit: 'm/s' },
        { label: 'Reynolds number', value: re, fmt: 0, hint: re < 2000 ? 'laminar' : re < 4000 ? 'transitional' : 'turbulent' },
        { label: 'Friction factor f', value: f, fmt: 5 },
      ];
    },
    formula: 'hf = f·(L/D)·v²/2g with Swamee–Jain f = 0.25/[log₁₀(ε/3.7D + 5.74/Re^0.9)]² (64/Re if laminar); HW hf = 10.67·L·Q^1.852/(C^1.852·D^4.8704)',
    note: 'Assumes water density 1000 kg/m³ for pressure.',
  },
  {
    id: 'pipe-volume', name: 'Pipe volume calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Volume of liquid held in a pipe from internal diameter and length, and weight of water.',
    keywords: ['pipe volume', 'pipe capacity', 'water in pipe', 'litres in pipe', 'line fill'],
    inputs: [
      mm('D', 'Internal diameter', 50, { max: 100000 }),
      len('L', 'Length', 100),
    ],
    compute({ D, L }) {
      const v = (Math.PI / 4) * (D / 1000) ** 2 * L;
      return [
        { label: 'Volume', value: v * 1000, unit: 'litres' },
        { label: 'Volume', value: v, unit: 'm³' },
        { label: 'Per metre', value: (v / L) * 1000, unit: 'L/m' },
        { label: 'US gallons', value: (v * 1000) / 3.785411784 },
        { label: 'Water weight', value: v * 1000, unit: 'kg' },
      ];
    },
    formula: 'V = π/4 × D² × L',
  },
  {
    id: 'pump-power', name: 'Pump power calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Hydraulic, shaft and motor power of a pump from flow, head, fluid density and efficiencies.',
    keywords: ['pump power', 'pump hp', 'motor size', 'hydraulic power', 'pump kw', 'head', 'water pump', 'submersible'],
    inputs: [
      num('Q', 'Flow rate', 36, { unit: 'm³/h', gt: 0, max: 1e7 }),
      num('H', 'Total head', 30, { unit: 'm', gt: 0, max: 1e5 }),
      num('rho', 'Fluid density', 1000, { unit: 'kg/m³', gt: 0, max: 30000 }),
      pct('eta', 'Pump efficiency', 70, { gt: 0, min: undefined }),
      pct('etam', 'Motor efficiency', 90, { gt: 0, min: undefined }),
    ],
    compute({ Q, H, rho, eta, etam }) {
      const ph = (rho * G * (Q / 3600) * H) / 1000;
      const shaft = ph / (eta / 100);
      const motor = shaft / (etam / 100);
      return [
        { label: 'Shaft power', value: shaft, unit: 'kW', hint: `${round(shaft / 0.745699872, 2)} HP` },
        { label: 'Hydraulic power', value: ph, unit: 'kW' },
        { label: 'Electrical input', value: motor, unit: 'kW' },
        { label: 'Suggested motor (+15%)', value: (shaft * 1.15) / 0.745699872, unit: 'HP', fmt: 2 },
        { label: 'Flow', value: (Q / 3.6), unit: 'L/s' },
      ];
    },
    formula: 'Hydraulic P = ρ·g·Q·H; shaft = hydraulic / η_pump; input = shaft / η_motor',
  },
  // ---------------- Machines ----------------
  {
    id: 'gear-ratio', name: 'Gear ratio calculator', type: 'calc', group: 'Machine design',
    desc: 'Gear ratio, output speed and output torque for a simple or compound gear train from tooth counts.',
    keywords: ['gear ratio', 'gear train', 'teeth', 'output rpm', 'reduction', 'compound gear', 'torque multiplication'],
    inputs: [
      { id: 'teeth', label: 'Tooth counts (driver:driven pairs, one per line)', type: 'textarea', value: '20:60\n15:45', maxLength: 2000 },
      num('rpm', 'Input speed', 1440, { unit: 'rpm', min: 0, max: 1e7 }),
      num('T', 'Input torque', 10, { unit: 'N·m', min: 0, max: 1e9 }),
      pct('eta', 'Efficiency per stage', 98, { gt: 0, min: undefined }),
    ],
    compute({ teeth, rpm, T, eta }) {
      const pairs = teeth.split(/\n/).map((s) => s.trim()).filter(Boolean);
      if (!pairs.length) fail('Enter at least one pair like 20:60');
      if (pairs.length > 50) fail('At most 50 stages');
      let ratio = 1;
      for (const p of pairs) {
        const m = p.match(/^(\d+)\s*[:/x×,\s]\s*(\d+)$/i);
        if (!m || +m[1] === 0 || +m[2] === 0) fail(`Could not read "${p.slice(0, 30)}"; use driver:driven like 20:60`);
        ratio *= m[2] / m[1];
      }
      const eff = (eta / 100) ** pairs.length;
      return [
        { label: 'Gear ratio', value: `${round(ratio, 4)} : 1` },
        { label: 'Output speed', value: rpm / ratio, unit: 'rpm' },
        { label: 'Output torque', value: T * ratio * eff, unit: 'N·m' },
        { label: 'Overall efficiency', value: eff * 100, fmt: 'pct' },
        { label: 'Stages', value: pairs.length, fmt: 'int' },
      ];
    },
    formula: 'Ratio = Π(driven teeth / driver teeth); output rpm = input / ratio; torque = input × ratio × η^stages',
  },
  {
    id: 'pulley-belt', name: 'Pulley speed and belt length', type: 'calc', group: 'Machine design',
    desc: 'Driven pulley RPM, speed ratio, belt speed, belt length and wrap angle for open or crossed belt drives.',
    keywords: ['pulley', 'belt length', 'pulley rpm', 'v belt', 'belt drive', 'pulley ratio', 'wrap angle', 'crossed belt'],
    inputs: [
      mm('d1', 'Driver pulley diameter', 100),
      mm('d2', 'Driven pulley diameter', 250),
      mm('C', 'Centre distance', 500),
      num('rpm', 'Driver speed', 1440, { unit: 'rpm', min: 0, max: 1e6 }),
      sel('type', 'Belt arrangement', [['open', 'Open'], ['crossed', 'Crossed']], 'open'),
    ],
    compute({ d1, d2, C, rpm, type }) {
      const open = type === 'open';
      const Lb = open ? 2 * C + (Math.PI * (d1 + d2)) / 2 + (d2 - d1) ** 2 / (4 * C) : 2 * C + (Math.PI * (d1 + d2)) / 2 + (d1 + d2) ** 2 / (4 * C);
      const x = (open ? Math.abs(d2 - d1) : d1 + d2) / (2 * C);
      if (x >= 1) fail('Centre distance is too small for these pulleys');
      const wrap = open ? 180 - 2 * Math.asin(x) * DEG : 180 + 2 * Math.asin(x) * DEG;
      return [
        { label: 'Driven speed', value: (rpm * d1) / d2, unit: 'rpm' },
        { label: 'Belt length', value: Lb, unit: 'mm' },
        { label: 'Speed ratio', value: `${round(d2 / d1, 4)} : 1` },
        { label: 'Belt speed', value: (Math.PI * d1 * rpm) / 60000, unit: 'm/s' },
        { label: 'Wrap on small pulley', value: wrap, unit: '°', fmt: 1 },
      ];
    },
    formula: 'Open: L = 2C + π(D₁+D₂)/2 + (D₂−D₁)²/4C; crossed uses (D₁+D₂)²; N₂ = N₁·D₁/D₂',
  },
  {
    id: 'sprocket-ratio', name: 'Sprocket and chain calculator', type: 'calc', group: 'Machine design',
    desc: 'Sprocket ratio, output speed, chain speed and chain length in links from tooth counts, pitch and centre distance.',
    keywords: ['sprocket', 'chain length', 'chain links', 'bicycle gearing', 'motorcycle sprocket', 'roller chain', 'final drive'],
    inputs: [
      int('z1', 'Driver sprocket teeth', 15, { min: 5, max: 500 }),
      int('z2', 'Driven sprocket teeth', 45, { min: 5, max: 500 }),
      mm('p', 'Chain pitch', 12.7, { max: 200, help: '#40 / 08B ≈ 12.7 mm (½″), #50 = 15.875, #60 = 19.05, 428 = 12.7' }),
      mm('C', 'Centre distance', 400),
      num('rpm', 'Driver speed', 1000, { unit: 'rpm', min: 0, max: 1e6 }),
    ],
    compute({ z1, z2, p, C, rpm }) {
      const cp = C / p;
      const links = 2 * cp + (z1 + z2) / 2 + ((z2 - z1) / (2 * Math.PI)) ** 2 / cp;
      let n = Math.ceil(links - 1e-9);
      if (n % 2) n += 1;
      return [
        { label: 'Ratio', value: `${round(z2 / z1, 4)} : 1` },
        { label: 'Output speed', value: (rpm * z1) / z2, unit: 'rpm' },
        { label: 'Chain length', value: n, unit: 'links', fmt: 'int', hint: `${round(n * p)} mm; exact ${round(links, 2)} links` },
        { label: 'Chain speed', value: (z1 * p * rpm) / 60000, unit: 'm/s' },
      ];
    },
    formula: 'Links = 2C/p + (z₁+z₂)/2 + ((z₂−z₁)/2π)²·p/C, rounded up to an even number',
  },
  {
    id: 'torque-power-rpm', name: 'Torque, power and RPM', type: 'calc', group: 'Machine design',
    desc: 'Convert between torque, power and speed: kW, HP, PS, N·m, lb·ft and rpm. Enter any two.',
    keywords: ['torque', 'horsepower', 'hp to torque', 'kw to nm', 'rpm', 'power', 'lb ft', 'ps', 'bhp', 'motor torque'],
    inputs: [
      sel('mode', 'Find', [['P', 'Power from torque and rpm'], ['T', 'Torque from power and rpm'], ['N', 'RPM from power and torque']], 'P'),
      num('T', 'Torque', 100, { unit: 'N·m', gt: 0, max: 1e9 }),
      num('P', 'Power', 15, { unit: 'kW', gt: 0, max: 1e9 }),
      num('N', 'Speed', 1440, { unit: 'rpm', gt: 0, max: 1e7 }),
    ],
    compute({ mode, T, P, N }) {
      const w = (2 * Math.PI) / 60;
      let t = T, p = P * 1000, n = N;
      if (mode === 'P') p = t * n * w;
      else if (mode === 'T') t = p / (n * w);
      else n = p / (t * w);
      return [
        mode === 'P' ? { label: 'Power', value: p / 1000, unit: 'kW' } : mode === 'T' ? { label: 'Torque', value: t, unit: 'N·m' } : { label: 'Speed', value: n, unit: 'rpm' },
        { label: 'Power (HP)', value: p / 745.699872, unit: 'hp' },
        { label: 'Power (PS / metric hp)', value: p / 735.49875, unit: 'PS' },
        { label: 'Torque (lb·ft)', value: t / 1.3558179483, unit: 'lb·ft' },
        { label: 'Torque (kgf·m)', value: t / G, unit: 'kgf·m' },
      ];
    },
    formula: 'P = T × ω = T × 2πN/60; 1 hp = 745.7 W; 1 PS = 735.5 W; 1 lb·ft = 1.35582 N·m',
  },
  {
    id: 'bolt-torque', name: 'Bolt tightening torque', type: 'calc', group: 'Machine design',
    desc: 'Tightening torque and clamp load for metric bolts from size, property class, nut factor and target preload.',
    keywords: ['bolt torque', 'tightening torque', 'preload', 'clamp load', 'nut factor', '8.8 bolt', 'torque spec', 'tensile stress area'],
    inputs: [
      mm('d', 'Nominal diameter', 12, { max: 200 }),
      mm('p', 'Thread pitch', 1.75, { max: 10 }),
      sel('cls', 'Property class', ['4.6', '4.8', '5.6', '5.8', '8.8', '9.8', '10.9', '12.9'].map((c) => [c, c]), '8.8'),
      num('K', 'Nut factor K', 0.2, { gt: 0, max: 1, help: 'Dry steel ≈ 0.2, zinc plated ≈ 0.2, lubricated ≈ 0.15, anti-seize ≈ 0.12' }),
      pct('pre', 'Preload (% of proof load)', 75, { gt: 0, min: undefined }),
    ],
    compute({ d, p, cls, K, pre }) {
      if (0.9382 * p >= d) fail('Pitch is too large for this diameter');
      const As = (Math.PI / 4) * (d - 0.9382 * p) ** 2;
      const proofs = { 4.6: 225, 4.8: 310, 5.6: 280, 5.8: 380, 8.8: d > 16 ? 600 : 580, 9.8: 650, 10.9: 830, 12.9: 970 };
      const sp = proofs[cls];
      const F = As * sp * (pre / 100);
      const T = (K * F * d) / 1000;
      return [
        { label: 'Tightening torque', value: T, unit: 'N·m', hint: `${round(T / 1.3558179483, 1)} lb·ft` },
        { label: 'Clamp load (preload)', value: F / 1000, unit: 'kN' },
        { label: 'Proof load', value: (As * sp) / 1000, unit: 'kN' },
        { label: 'Tensile stress area', value: As, unit: 'mm²' },
        { label: 'Proof stress', value: sp, unit: 'MPa' },
      ];
    },
    formula: 'As = π/4·(d − 0.9382p)²; F = %·proof stress·As; T = K·F·d',
    note: 'Proof stresses per ISO 898-1. Use the fastener or equipment maker’s torque spec where available.',
  },
  {
    id: 'spring-rate', name: 'Spring rate calculator', type: 'calc', group: 'Machine design',
    desc: 'Spring rate, deflection under load and shear stress (Wahl factor) of a helical compression spring.',
    keywords: ['spring rate', 'spring constant', 'helical spring', 'compression spring', 'wahl factor', 'spring index', 'stiffness'],
    inputs: [
      mm('d', 'Wire diameter', 2, { max: 200 }),
      mm('D', 'Mean coil diameter', 20, { max: 5000 }),
      num('n', 'Active coils', 10, { gt: 0, max: 1000 }),
      num('Gm', 'Shear modulus G', 79.3, { unit: 'GPa', gt: 0, max: 1000, help: 'Music wire/steel 79.3, stainless 69, phosphor bronze 41' }),
      num('F', 'Load', 10, { unit: 'N', min: 0, max: 1e9 }),
    ],
    compute({ d, D, n, Gm, F }) {
      if (D <= d) fail('Mean coil diameter must be larger than the wire diameter');
      const k = (Gm * 1000 * d ** 4) / (8 * D ** 3 * n);
      const C = D / d;
      const Kw = (4 * C - 1) / (4 * C - 4) + 0.615 / C;
      return [
        { label: 'Spring rate', value: k, unit: 'N/mm' },
        { label: 'Deflection at load', value: F / k, unit: 'mm' },
        { label: 'Shear stress (Wahl)', value: (Kw * 8 * F * D) / (Math.PI * d ** 3), unit: 'MPa' },
        { label: 'Spring index C', value: C, fmt: 2, hint: C < 4 || C > 12 ? 'outside the usual 4–12' : 'OK' },
        { label: 'Wahl factor', value: Kw, fmt: 4 },
        { label: 'Spring rate', value: k * 5.71014715, unit: 'lbf/in' },
      ];
    },
    formula: 'k = G·d⁴ / (8·D³·n); τ = K_w·8FD/(πd³); K_w = (4C−1)/(4C−4) + 0.615/C',
  },
  {
    id: 'thread-pitch', name: 'Thread pitch and TPI converter', type: 'calc', group: 'Machine design',
    desc: 'Convert threads per inch to pitch in mm and get basic ISO metric thread diameters and tap drill size.',
    keywords: ['thread pitch', 'tpi', 'threads per inch', 'metric thread', 'tap drill', 'minor diameter', 'pitch diameter'],
    inputs: [
      sel('mode', 'Enter', [['mm', 'Pitch in mm'], ['tpi', 'Threads per inch']], 'mm'),
      num('v', 'Pitch / TPI', 1.75, { gt: 0, max: 1000 }),
      mm('d', 'Major diameter', 12, { max: 1000 }),
    ],
    compute({ mode, v, d }) {
      const p = mode === 'mm' ? v : 25.4 / v;
      if (1.226869 * p >= d) fail('Pitch is too large for this diameter');
      return [
        { label: mode === 'mm' ? 'Threads per inch' : 'Pitch', value: mode === 'mm' ? 25.4 / p : p, unit: mode === 'mm' ? 'TPI' : 'mm', fmt: 4 },
        { label: 'Pitch diameter d₂', value: d - 0.649519 * p, unit: 'mm', fmt: 3 },
        { label: 'Minor diameter (external) d₃', value: d - 1.226869 * p, unit: 'mm', fmt: 3 },
        { label: 'Minor diameter (internal) D₁', value: d - 1.082532 * p, unit: 'mm', fmt: 3 },
        { label: 'Tap drill (≈ d − p)', value: d - p, unit: 'mm', fmt: 2 },
        { label: 'Thread depth (external)', value: 0.613435 * p, unit: 'mm', fmt: 3 },
      ];
    },
    formula: 'p = 25.4 / TPI; d₂ = d − 0.649519p; d₃ = d − 1.226869p; D₁ = d − 1.082532p (ISO 68-1)',
  },
  {
    id: 'cutting-speed-feed', name: 'Cutting speed and feed', type: 'calc', group: 'Manufacturing',
    desc: 'Spindle RPM, table feed and metal removal rate for milling, drilling or turning from cutting speed and feed per tooth.',
    keywords: ['cutting speed', 'feed rate', 'spindle speed', 'rpm', 'milling', 'lathe', 'drilling', 'feeds and speeds', 'surface speed', 'mrr'],
    inputs: [
      num('vc', 'Cutting speed Vc', 100, { unit: 'm/min', gt: 0, max: 1e5, help: 'HSS on mild steel ≈ 25–30, carbide on steel ≈ 100–250, aluminium 200–600' }),
      mm('D', 'Tool / work diameter', 10, { max: 1e5 }),
      num('fz', 'Feed per tooth / per rev', 0.05, { unit: 'mm', gt: 0, max: 100 }),
      int('z', 'Number of teeth (1 for turning)', 4, { min: 1, max: 1000 }),
      num('ap', 'Depth of cut', 1, { unit: 'mm', min: 0, max: 1000 }),
      num('ae', 'Width of cut (milling)', 5, { unit: 'mm', min: 0, max: 1e5 }),
    ],
    compute({ vc, D, fz, z, ap, ae }) {
      const n = (1000 * vc) / (Math.PI * D);
      const vf = fz * z * n;
      return [
        { label: 'Spindle speed', value: n, unit: 'rpm', fmt: 0 },
        { label: 'Feed rate', value: vf, unit: 'mm/min', fmt: 1 },
        { label: 'Metal removal rate (milling)', value: (ap * ae * vf) / 1000, unit: 'cm³/min' },
        { label: 'Cutting speed', value: vc * 3.280839895, unit: 'SFM', fmt: 0 },
      ];
    },
    formula: 'n = 1000·Vc / (π·D); feed = fz × z × n; MRR = ap × ae × feed',
  },
  // ---------------- Surveying ----------------
  
  {
    id: 'levelling-reduction', name: 'Levelling (height of instrument method)', type: 'calc', group: 'Surveying',
    desc: 'Reduced levels from staff readings (BS, IS, FS) using the height of instrument method, with the arithmetic check.',
    keywords: ['levelling', 'leveling', 'reduced level', 'rl', 'height of instrument', 'back sight', 'fore sight', 'dumpy level', 'auto level', 'level book'],
    inputs: [
      num('rl0', 'Reduced level of first point (benchmark)', 100, { unit: 'm', min: -1e5, max: 1e5 }),
      { id: 'obs', label: 'Readings: BS, IS, FS, or "FS x BS y" at a change point', type: 'textarea', value: 'BS 1.525\nIS 1.840\nIS 2.105\nFS 2.360 BS 1.210\nIS 1.675\nFS 0.985', maxLength: 20000 },
    ],
    compute({ rl0, obs }) {
      const lines = obs.split(/\n/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) fail('Enter at least one reading');
      if (lines.length > 1000) fail('At most 1000 readings');
      const rows = [];
      let hi = null;
      let rl = rl0;
      let sb = 0, sf = 0;
      lines.forEach((line, i) => {
        const m = line.toUpperCase().match(/^(BS|IS|FS)\s+(-?\d+(?:\.\d+)?)(?:\s+(BS)\s+(-?\d+(?:\.\d+)?))?$/);
        if (!m) fail(`Line ${i + 1}: use "BS 1.525", "IS 1.84", "FS 2.36" or "FS 2.36 BS 1.21"`);
        const [, k, v, k2, v2] = m;
        const x = Number(v);
        let bs = '', is = '', fs = '';
        if (k === 'BS') {
          if (i > 0 && hi != null) fail(`Line ${i + 1}: a new BS needs a FS on the same line ("FS x BS y")`);
          hi = rl + x; bs = x; sb += x;
        } else {
          if (hi == null) fail('The first reading must be a BS on the benchmark');
          rl = hi - x;
          if (k === 'IS') is = x;
          else { fs = x; sf += x; hi = null; }
          if (k === 'IS' && k2) fail(`Line ${i + 1}: only a FS can be followed by a BS`);
          if (k2) { const b = Number(v2); bs = b; sb += b; hi = rl + b; }
        }
        rows.push([i + 1, bs, is, fs, hi == null ? '' : round(hi, 3), round(rl, 3)]);
      });
      const fall = round(sb - sf, 3);
      const diff = round(rl - rl0, 3);
      return {
        rows: [
          { label: 'Last reduced level', value: rl, unit: 'm', fmt: 3 },
          { label: 'ΣBS − ΣFS', value: fall, unit: 'm', fmt: 3 },
          { label: 'Last RL − first RL', value: diff, unit: 'm', fmt: 3 },
          { label: 'Arithmetic check', value: Math.abs(fall - diff) < 1e-6 ? 'OK' : 'Mismatch (missing final FS?)' },
        ],
        table: { head: ['Station', 'BS', 'IS', 'FS', 'HI', 'RL'], rows },
      };
    },
    formula: 'HI = RL + BS; RL = HI − IS or FS; check ΣBS − ΣFS = last RL − first RL',
  },
  
  {
    id: 'chainage-table', name: 'Chainage table', type: 'calc', group: 'Surveying',
    desc: 'Chainage stations at a fixed interval between start and end chainage, formatted as km+metres.',
    keywords: ['chainage', 'stationing', 'station', 'km+m', 'road chainage', 'alignment', 'interval', 'ch'],
    inputs: [
      num('start', 'Start chainage', 0, { unit: 'm', min: 0, max: 1e7 }),
      num('end', 'End chainage', 1000, { unit: 'm', min: 0, max: 1e7 }),
      num('step', 'Interval', 100, { unit: 'm', gt: 0, max: 1e6 }),
    ],
    compute({ start, end, step }) {
      if (end <= start) fail('End chainage must be greater than start');
      const fmtCh = (m) => {
        const km = Math.floor(m / 1000 + 1e-9);
        const r = round(m - km * 1000, 3);
        const [i, f] = String(r).split('.');
        return `${km}+${i.padStart(3, '0')}${f ? '.' + f : ''}`;
      };
      const list = [start];
      let next = (Math.floor(start / step + 1e-9) + 1) * step;
      while (next < end - 1e-9) {
        if (list.length >= 1000) fail('More than 1000 stations; increase the interval');
        list.push(next);
        next += step;
      }
      list.push(end);
      return {
        rows: [
          { label: 'Stations', value: list.length, fmt: 'int' },
          { label: 'Length', value: end - start, unit: 'm' },
          { label: 'From', value: fmtCh(start) },
          { label: 'To', value: fmtCh(end) },
        ],
        table: { head: ['#', 'Chainage', 'Metres', 'Distance from previous (m)'], rows: list.map((c, i) => [i + 1, fmtCh(c), round(c, 3), i ? round(c - list[i - 1], 3) : 0]) },
      };
    },
    formula: 'Chainage in km+m: 1250 m → 1+250; stations at whole multiples of the interval plus start and end',
  },
  ...engineeringV2Tools,
];

import { engineeringV2Tools } from '../lib/engineering-v2.js';
