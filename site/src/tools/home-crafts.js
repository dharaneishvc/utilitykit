import { fail, round, sum } from '../core/kit.js';
import { N, I, TA, C, S } from '../lib/inputs.js';
import { METRES, landAreas, triangle, quadrilateral, parseTriangles, parseOffsets, offsetAreas } from '../lib/home-crafts-plot.js';
import { parseCuts, minStock, planCuts, groupPlan, rangeText, cutsText } from '../lib/home-crafts-cutting.js';
import { freeGas, usableGas, duration, EC_UNITS, tdsFromEc, ecFromTds, taste, irrigationHazard, limitCheck } from '../lib/home-crafts-utilities.js';
import { castOn, rowsFor, spreadChanges, changeText, changeRows, yarnFor, convertPattern } from '../lib/home-crafts-yarn.js';
import { parsePieces, layout, groupRows } from '../lib/home-crafts-fabric.js';
import { nitrateAfter, changesNeeded, salinityPpt, heaterWatts, heaterPlan, petFeeding } from '../lib/home-crafts-pets.js';

// Land units for the area rows: key in landAreas(), label, short unit, decimals. The unit you measured in comes first.
const LAND = [
  ['m2', 'Square metres', 'm²', 2], ['sqft', 'Square feet', 'sq ft', 2], ['gaj', 'Gaj (square yards)', 'gaj', 2],
  ['guntha', 'Gunthas', 'guntha', 4], ['cent', 'Cents', 'cent', 4], ['acre', 'Acres', 'acre', 4], ['hectare', 'Hectares', 'ha', 6],
];
const OWN_AREA = { metre: 'm2', foot: 'sqft', yard: 'gaj' };
const SHORT = { metre: 'm', foot: 'ft', yard: 'yd' };

function areaRows(area, unit, label = 'Area') {
  const all = landAreas(area * METRES[unit] ** 2);
  const row = ([key, name, short, dp], text) => ({ label: text ?? name, value: round(all[key], dp), unit: short });
  const own = LAND.find(([key]) => key === OWN_AREA[unit]);
  return [row(own, label), ...LAND.filter((u) => u !== own).map((u) => row(u))];
}

const sidesText = (t) => t.sides.join(', ');

function plot({ mode, unit, a, b, c, d, e, tris, offs }) {
  const short = SHORT[unit];
  const length = (v) => ({ value: round(v, 2), unit: short, hint: unit === 'metre' ? undefined : `${round(v * METRES[unit], 2)} m` });
  if (mode === 'tri') {
    const t = triangle([a, b, c], 'Sides a, b and c');
    const [first, ...rest] = areaRows(t.area, unit);
    return [first, { label: 'Perimeter', ...length(a + b + c) }, { label: 'Semi-perimeter s', ...length(t.s) }, ...rest];
  }
  if (mode === 'quad') {
    const q = quadrilateral(a, b, c, d, e);
    const [first, ...rest] = areaRows(q.area, unit);
    return {
      rows: [first, { label: 'Perimeter', ...length(q.perimeter) }, ...rest],
      table: {
        caption: 'The diagonal AC splits the plot into two triangles',
        head: ['Triangle', 'Sides', 's', `Area (${short}²)`],
        rows: q.triangles.map((t, i) => [i ? 'ACD' : 'ABC', i ? `c, d, e = ${sidesText(t)}` : `a, b, e = ${sidesText(t)}`, round(t.s, 2), round(t.area, 2)]),
      },
    };
  }
  if (mode === 'tris') {
    const list = parseTriangles(tris);
    const [first, ...rest] = areaRows(sum(list.map((t) => t.area)), unit, 'Total area');
    return {
      rows: [first, { label: 'Triangles counted', value: list.length, fmt: 'int' }, ...rest],
      table: { head: ['Triangle', 'Sides', 's', `Area (${short}²)`], rows: list.map((t, i) => [i + 1, sidesText(t), round(t.s, 2), round(t.area, 2)]) },
    };
  }
  const o = offsetAreas(parseOffsets(offs));
  const [first, ...rest] = areaRows(o.trapezoid, unit, 'Area (trapezoidal rule)');
  return {
    rows: [
      first,
      o.simpson !== null && { label: 'Area (Simpson\'s rule)', value: round(o.simpson, 2), unit: first.unit, hint: `${o.strips.length + 1} offsets, ${round(o.spacing, 4)} ${short} apart` },
      { label: 'Baseline length', ...length(o.length) },
      ...rest,
    ],
    table: {
      head: ['Strip', 'From → to', 'Offsets', `Width (${short})`, `Area (${short}²)`],
      rows: o.strips.map((s, i) => [i + 1, `${s.from} → ${s.to}`, `${s.y0} and ${s.y1}`, round(s.width, 4), round(s.area, 2)]),
    },
    note: o.simpson === null ? 'Simpson\'s rule needs equally spaced offsets and an odd number of them, so only the trapezoidal rule is shown.' : undefined,
  };
}

const METRES_PER_UNIT = { mm: 0.001, cm: 0.01, in: 0.0254, ft: 0.3048 };

function cutPlan({ stock, unit, kerf, cuts }) {
  const pieces = parseCuts(cuts);
  const bins = planCuts(pieces, stock, kerf);
  const bought = bins.length * stock;
  const offcuts = sum(bins.map((b) => b.offcut));
  const waste = bought - sum(pieces);
  const r = (v) => round(v, 2);
  return {
    rows: [
      { label: 'Stock pieces needed', value: bins.length, fmt: 'int', hint: `${bins.length} × ${stock} ${unit} = ${r(bought * METRES_PER_UNIT[unit])} m of stock` },
      { label: 'Theoretical minimum', value: minStock(pieces, stock, kerf), fmt: 'int', hint: 'No plan can use fewer stock pieces' },
      { label: 'Waste', value: round((100 * waste) / bought, 1), fmt: 'pct', hint: `${r(offcuts)} ${unit} in offcuts and ${r(waste - offcuts)} ${unit} lost to the saw kerf` },
      { label: 'Longest offcut', value: r(Math.max(...bins.map((b) => b.offcut))), unit },
      { label: 'Pieces to cut', value: pieces.length, fmt: 'int', hint: `${r(sum(pieces))} ${unit} in total` },
    ],
    table: {
      caption: 'Cutting plan: the longest piece is cut first from each stock piece',
      head: ['Stock piece', 'Qty', 'Cuts', `Pieces total (${unit})`, `Offcut (${unit})`],
      rows: groupPlan(bins).map(({ numbers, bin }) => [rangeText(numbers), numbers.length, cutsText(bin.cuts), r(bin.pieceTotal), r(bin.offcut)]),
    },
  };
}

const sig = (x, digits = 6) => Number(x.toPrecision(digits));

// Gas name for the labels and a typical-flow tip.
const GASES = {
  oxygen: ['oxygen', 'Home oxygen is usually prescribed at 1–5 L/min.'],
  argon: ['argon', 'TIG welding commonly uses about 7–15 L/min of argon.'],
  nitrogen: ['nitrogen'],
  air: ['air'],
  other: ['gas'],
};

function gasCylinder({ gas, cap, fill, now, res, flow, z }) {
  if (res >= fill) fail(`The reserve pressure (${res} bar) must be below the full pressure (${fill} bar)`);
  if (now > fill) fail(`The gauge reads ${now} bar, above the full pressure of ${fill} bar: set the full pressure to the pressure your cylinder is filled to`);
  if (now <= res) fail(`The gauge reads ${now} bar, at or below the ${res} bar reserve: no gas is usable above the reserve`);
  const [name, tip] = GASES[gas];
  const usable = usableGas(cap, now, res, z);
  const fullUsable = usableGas(cap, fill, res, z);
  const fullGas = freeGas(cap, fill, z);
  const m3 = (litres) => `${round(litres / 1000, 2)} m³`;
  return [
    { label: 'Time left', value: duration(usable / flow), hint: `${round(usable / flow)} minutes at ${flow} L/min, stopping at the ${res} bar reserve` },
    { label: `Usable ${name}`, value: round(usable), unit: 'L', fmt: 'int', hint: `${m3(usable)} of free gas above the reserve` },
    { label: 'Time on a full cylinder', value: duration(fullUsable / flow), hint: `${m3(fullUsable)} usable between ${fill} and ${res} bar` },
    { label: 'Free gas in a full cylinder', value: round(fullGas), unit: 'L', fmt: 'int', hint: `${m3(fullGas)} at atmospheric pressure` },
    { label: 'Share of usable gas left', value: round((100 * (now - res)) / (fill - res), 1), fmt: 'pct', hint: `Gauge ${now} bar of ${fill} bar, reserve ${res} bar` },
    { label: 'Flow', value: round(flow * 0.06, 4), unit: 'm³/h', hint: tip },
  ];
}

const EC_NAME = { us: 'µS/cm', ms: 'mS/cm', ds: 'dS/m' };

function tdsEc({ dir, val, unit, k, kc, lim, limMax }) {
  if (k === 'custom' && kc == null) fail('Enter your custom factor (between 0.3 and 1.0)');
  if (lim > limMax) fail(`The acceptable limit (${lim} mg/L) cannot be above the permissible limit (${limMax} mg/L)`);
  const factor = k === 'custom' ? kc : Number(k);
  const ecUs = dir === 'ec' ? val * EC_UNITS[unit] : ecFromTds(val, factor);
  const tds = dir === 'ec' ? tdsFromEc(ecUs, factor) : val;
  const ecRows = [['us', 'µS/cm'], ['ms', 'mS/cm = dS/m']]
    .filter(([u]) => dir === 'ec' || u !== (unit === 'us' ? 'us' : 'ms'))
    .map(([u, name]) => ({ label: 'EC', value: sig(ecUs / EC_UNITS[u]), unit: name }));
  const first = dir === 'ec'
    ? { label: 'TDS', value: sig(tds), unit: 'mg/L (ppm)', hint: `EC × ${factor}` }
    : { label: 'EC', value: sig(ecUs / EC_UNITS[unit]), unit: EC_NAME[unit], hint: `TDS ÷ ${factor}` };
  return [
    first,
    ...ecRows,
    { label: 'Drinking-water taste (WHO)', value: taste(tds), hint: `${sig(tds, 4)} mg/L: below 300 excellent, 300–600 good, 600–900 fair, 900–1,200 poor, above 1,200 unacceptable` },
    { label: 'Against your TDS limits', value: limitCheck(tds, lim, limMax), hint: `${lim} mg/L acceptable, ${limMax} mg/L permissible where no better source exists` },
    { label: 'Irrigation salinity hazard', value: irrigationHazard(ecUs / 1000), hint: `${sig(ecUs / 1000, 4)} dS/m: below 0.7 no restriction, 0.7–3.0 slight to moderate, above 3.0 severe` },
  ];
}

const KNIT_CHANGE = {
  inc: 'inc = two stitches worked into one, such as knit into the front and back. In crochet, k means a plain stitch and inc two stitches in one',
  dec: 'k2tog = knit two stitches together. In crochet, k means a plain stitch and k2tog works two stitches together',
};

function knitSize({ sts, rows, width, height, rep, edge }) {
  const c = castOn(width, sts, rep, edge);
  const rowCount = rowsFor(height, rows);
  const exact = `${round(c.exact, 1)} for exactly ${width} cm${rep > 1 ? `, rounded to ${c.body / rep} repeats of ${rep}` : ''}`;
  return [
    { label: 'Cast on', value: c.total, unit: 'stitches', fmt: 'int', hint: `${c.body} stitches${edge ? ` + ${edge} edge stitches` : ''} (${exact})` },
    { label: 'Width at that count', value: round(c.width, 1), unit: 'cm', hint: edge ? 'Without the edge stitches, which go into the seams' : undefined },
    { label: 'Rows to work', value: rowCount, fmt: 'int', hint: `${height} cm at ${rows} rows per 10 cm` },
    { label: 'Length at that count', value: round((rowCount * 10) / rows, 1), unit: 'cm' },
  ];
}

function knitChanges({ have, want }) {
  if (want === have) fail('The stitch count does not change: enter a different number in "Stitches wanted"');
  const kind = want > have ? 'inc' : 'dec';
  const count = Math.abs(want - have);
  const spread = spreadChanges(have, count, kind);
  return {
    rows: [
      { label: kind === 'inc' ? 'Increases' : 'Decreases', value: count, fmt: 'int', hint: `${have} → ${want} stitches in one row` },
      { label: 'Work across the row', value: changeText(spread, kind), hint: KNIT_CHANGE[kind] },
      { label: 'Stitches per change', value: round(have / count, 2), hint: 'On average across the row' },
    ],
    table: spread.unit.length > 6 && count <= 200 ? { caption: 'The changes in order', head: ['Change', 'Work', 'Stitches used so far'], rows: changeRows(spread, kind) } : undefined,
  };
}

function knitYarn(v) {
  const y = yarnFor(v);
  return [
    { label: 'Yarn needed', value: round(y.total, 1), unit: 'g', hint: `${round(y.base, 1)} g for the fabric plus ${v.extra}% spare` },
    { label: 'Balls to buy', value: y.balls, fmt: 'int', hint: `${y.balls} × ${v.skein} g = ${round(y.balls * v.skein, 1)} g, so ${round(y.left, 1)} g is left over` },
    { label: 'Spare yarn included', value: round(y.total - y.base, 1), unit: 'g' },
    { label: 'Swatch density', value: round(y.perCm2 * 100, 2), unit: 'g per 100 cm²' },
  ];
}

function knitConvert({ psts, sts, pcast, rep }) {
  const c = convertPattern(pcast, psts, sts, rep);
  const size = round(Math.abs(c.asWritten), 1);
  return [
    { label: 'Cast on for your gauge', value: c.stitches, unit: 'stitches', fmt: 'int', hint: `${pcast} × ${sts} ÷ ${psts} = ${round(c.exact, 2)}${rep > 1 ? `, rounded to a multiple of ${rep}` : ''}` },
    { label: 'Change in stitch count', value: round(c.change, 1), fmt: 'pct', hint: sts === psts ? 'Your gauge matches the pattern' : `${sts > psts ? 'More' : 'Fewer'} stitches, because your gauge has ${sts > psts ? 'more' : 'fewer'} stitches per 10 cm` },
    { label: 'Pattern count cast on as written', value: size ? `${size}% ${c.asWritten < 0 ? 'smaller' : 'larger'}` : 'About the same size', hint: `${round((pcast * 10) / sts, 1)} cm wide instead of ${round((pcast * 10) / psts, 1)} cm` },
  ];
}

const knit = (v) => ({ size: knitSize, change: knitChanges, yarn: knitYarn, convert: knitConvert })[v.mode](v);

const METRES_PER = { cm: 0.01, in: 0.0254 };
const YARD = 0.9144;

function fabric({ pieces, unit, fw, seam, hem, rot, nap, waste, price }) {
  const plan = layout(parsePieces(pieces), { width: fw, seam, hem, turn: rot && !nap, unit });
  const length = plan.height * (1 + waste / 100);
  const metres = Math.ceil(length * METRES_PER[unit] * 100 - 1e-9) / 100;
  return {
    rows: [
      { label: 'Fabric to buy', value: metres, unit: 'm', hint: `${round(plan.height, 1)} ${unit} of layout plus ${waste}% extra` },
      { label: 'In yards', value: round(metres / YARD, 2), unit: 'yd' },
      { label: 'Fabric used', value: round((100 * plan.area) / (fw * length), 1), fmt: 'pct', hint: 'Area of the pieces with allowances over the area you buy' },
      { label: 'Layout rows', value: plan.rows.length, fmt: 'int', hint: `${plan.count} piece${plan.count > 1 ? 's' : ''} across ${fw} ${unit} of fabric` },
      price != null && { label: 'Cost', value: round(metres * price, 2), fmt: 'money', hint: `${metres} m at ₹${price} per metre` },
    ],
    table: {
      caption: 'Layout: the longest pieces go down first, side by side across the fabric',
      head: ['Row', 'Qty', 'Pieces across the fabric', `Width used (${unit})`, `Row length (${unit})`],
      rows: groupRows(plan.rows).map((g) => [g.range, g.numbers.length, g.text, round(g.used, 2), round(g.height, 2)]),
    },
  };
}

function waterChange({ vol, pct, no3, tap, goal }) {
  const f = pct / 100;
  const litres = vol * f;
  const n = changesNeeded(no3, tap, goal, f);
  return {
    rows: [
      { label: 'Water to change', value: round(litres, 1), unit: 'L', hint: `${pct}% of ${vol} L` },
      { label: 'Nitrate after one change', value: round(nitrateAfter(no3, tap, f, 1), 1), unit: 'mg/L', hint: `${no3} × ${round(1 - f, 4)} + ${tap} × ${f}` },
      { label: 'Changes to reach the goal', value: n, fmt: 'int', hint: n ? `${n} × ${round(litres, 1)} L = ${round(n * litres, 1)} L of new water in all` : `Nitrate is already at or below ${goal} mg/L` },
    ],
    table: n ? {
      caption: n > 30 ? 'Nitrate after each change (first 30 shown)' : 'Nitrate after each change',
      head: ['Change', 'Nitrate (mg/L)', 'New water used (L)'],
      rows: Array.from({ length: Math.min(n, 30) }, (_, i) => [i + 1, round(nitrateAfter(no3, tap, f, i + 1), 1), round((i + 1) * litres, 1)]),
    } : undefined,
  };
}

function dosing({ vol, pct, dose }) {
  return [
    { label: 'Dose for the whole tank', value: round((dose * vol) / 100, 3), unit: 'mL', hint: `${dose} mL per 100 L × ${vol} L` },
    { label: 'Dose for the water changed', value: round((dose * vol * pct) / 1e4, 3), unit: 'mL', hint: `${round((vol * pct) / 100, 1)} L of new water` },
  ];
}

function saltMix({ vol, pct, sg }) {
  if (sg <= 1) fail('A specific gravity of 1.000 is fresh water: enter the gravity of your salt mix, for example 1.025');
  const ppt = salinityPpt(sg);
  return [
    { label: 'Salt for the whole tank', value: round(ppt * vol), unit: 'g', fmt: 'int', hint: `${round((ppt * vol) / 1000, 2)} kg for ${vol} L` },
    { label: 'Target salinity', value: round(ppt, 2), unit: 'ppt', hint: 'Natural seawater is 35 ppt (SG 1.026 at 25 °C)' },
    { label: 'Salt for the water changed', value: round((ppt * vol * pct) / 100), unit: 'g', fmt: 'int', hint: `${round((vol * pct) / 100, 1)} L of new saltwater` },
  ];
}

function heaterAndFilter({ vol, room, want, lid, turn }) {
  const rise = want - room;
  const hooded = lid === 'hooded';
  const flow = turn * vol;
  const watts = rise > 0 ? heaterWatts(vol, rise, hooded) : 0;
  const plan = heaterPlan(watts);
  const heater = rise <= 0
    ? { label: 'Heater to buy', value: 'None needed', hint: `The room (${room} °C) is already as warm as the tank (${want} °C)` }
    : {
      label: 'Heater to buy',
      value: plan.count > 1 ? `${plan.count} × ${plan.size} W` : `${plan.size} W`,
      hint: plan.count > 1 ? 'Use several heaters spread along the tank' : plan.size >= 100 ? `Or two ${plan.pair} W heaters: if one fails the tank keeps some heat, and the warmth spreads better` : undefined,
    };
  return [
    heater,
    rise > 0 && { label: 'Heater power needed', value: round(watts), unit: 'W', hint: `${hooded ? 0.1 : 0.15} W per litre per °C × ${vol} L × ${round(rise, 1)} °C` },
    { label: 'Filter flow needed', value: round(flow), unit: 'L/h', fmt: 'int', hint: `${turn} turnovers per hour × ${vol} L` },
    { label: 'Filter rating to buy', value: Math.ceil((1.5 * flow) / 10) * 10, unit: 'L/h', fmt: 'int', hint: '1.5 × the flow needed: media, tubing and clogging cut the real flow' },
  ];
}

const aquarium = (v) => ({ change: waterChange, dose: dosing, salt: saltMix, heat: heaterAndFilter })[v.mode](v);

function petFood(v) {
  const r = petFeeding(v);
  return [
    { label: 'Food per day', value: round(r.grams), unit: 'g', fmt: 'int', hint: `${round(r.main)} kcal ÷ ${v.food} kcal per 100 g` },
    { label: 'Food per meal', value: round(r.perMeal, 1), unit: 'g', hint: `${v.meals} ${v.meals > 1 ? 'meals' : 'meal'} a day` },
    { label: 'Daily energy requirement', value: round(r.mer), unit: 'kcal', fmt: 'int', hint: `${round(r.rer)} kcal × ${r.factor}` },
    { label: 'Resting energy requirement', value: round(r.rer), unit: 'kcal', fmt: 'int', hint: `70 × ${v.wt} kg ^ 0.75` },
    { label: 'Treat allowance', value: round(r.treats), unit: 'kcal', fmt: 'int', hint: `${v.treat}% of the day's energy` },
    { label: 'Calories left for the main food', value: round(r.main), unit: 'kcal', fmt: 'int' },
  ];
}

export default [
  {
    id: 'cut-list-optimizer', name: 'Cut list optimizer', type: 'calc', group: 'DIY and workshop',
    desc: 'Plan cuts from standard lengths of timber, pipe, angle or aluminium section: stock pieces needed, cutting plan, offcuts and waste.',
    keywords: ['cut list optimizer', 'cutting stock calculator', 'how many boards needed', 'pipe cutting plan', 'angle iron cutting list', 'timber cutting calculator', 'offcut waste calculator', 'aluminium section cut list', 'carpenter cut list', 'minimise cutting waste', 'kitni lakdi chahiye', 'rod cutting plan'],
    inputs: [
      N('stock', 'Stock piece length', 2400, { gt: 0, max: 1e7, help: 'Length of one standard piece you buy' }),
      S('unit', 'Unit', [['mm', 'Millimetre'], ['cm', 'Centimetre'], ['in', 'Inch'], ['ft', 'Foot']]),
      N('kerf', 'Saw kerf', 3, { min: 0, max: 50, help: 'Material lost to every saw cut, in the same unit' }),
      TA('cuts', 'Pieces to cut', '800 x 4\n650 x 6\n1200 x 2\n450 x 8\n300 x 5', { maxLength: 3000, help: 'One "length x quantity" per line, up to 60 lines and 400 pieces' }),
    ],
    compute: cutPlan,
    formula: 'Expand the list, sort the pieces from longest to shortest and put each on the first stock piece with room for it plus one saw kerf; open a new stock piece when none has room.\nA stock piece holds pieces while Σ(piece + kerf) ≤ stock + kerf, because the last cut needs no kerf.\nTheoretical minimum = ⌈Σ(piece + kerf) ÷ (stock + kerf)⌉\nWaste = (stock pieces × stock − Σ pieces) ÷ (stock pieces × stock)\nFirst-fit decreasing never needs more than 11/9 × the best possible number + 6/9 stock pieces (Johnson 1973; Dósa 2007).',
    note: 'First-fit gives a good plan, not always the best. Check grain direction, defects and tolerances before cutting.',
  },
  {
    id: 'plot-area-calculator', name: 'Plot and field area calculator', type: 'calc', group: 'Property and renting',
    desc: 'Area of an irregular plot or field from sides and diagonals or chain-survey offsets, in sq ft, gaj, guntha, cent and acre.',
    keywords: ['plot area calculator', 'land area calculator', 'irregular plot area', 'area of field from sides', 'quadrilateral area with diagonal', 'chain survey offsets', 'trapezoidal rule land area', 'khet ka kshetrafal', 'plot ka area kaise nikale', 'zameen naapna', 'guntha cent acre', 'sq ft to gaj'],
    inputs: [
      S('mode', 'Plot measured as', [['tri', 'Triangle from 3 sides'], ['quad', 'Four-sided plot from 4 sides and 1 diagonal'], ['tris', 'Several triangles (a plot split into triangles)'], ['off', 'Offsets from a baseline (chain survey)']], 'quad'),
      S('unit', 'Length unit', [['metre', 'Metre'], ['foot', 'Foot'], ['yard', 'Yard (gaj)']]),
      N('a', 'Side a', 30, { gt: 0, max: 1e6, help: 'Triangle: first side. Four-sided plot: side AB' }),
      N('b', 'Side b', 40, { gt: 0, max: 1e6, help: 'Triangle: second side. Four-sided plot: side BC' }),
      N('c', 'Side c', 35, { gt: 0, max: 1e6, help: 'Triangle: third side. Four-sided plot: side CD' }),
      N('d', 'Side d', 28, { gt: 0, max: 1e6, help: 'Four-sided plot only: side DA' }),
      N('e', 'Diagonal e', 45, { gt: 0, max: 1e6, help: 'Four-sided plot only: diagonal from the corner between sides a and d to the corner between b and c' }),
      TA('tris', 'Triangles, one per line', '30, 40, 50\n30, 35, 40', { maxLength: 4000, help: 'Several triangles: the 3 sides of each, up to 40 lines' }),
      TA('offs', 'Offsets, one per line', '0, 0\n10, 6\n20, 9\n30, 8\n40, 5\n50, 3\n60, 0', { maxLength: 4000, help: 'Offsets: distance along the baseline, then the offset at right angles, up to 60 lines, distances increasing' }),
    ],
    compute: plot,
    formula: 'Heron: s = (a + b + c) / 2, area = √(s(s − a)(s − b)(s − c))\nFour-sided plot ABCD (AB = a, BC = b, CD = c, DA = d, diagonal AC = e): area = Heron(a, b, e) + Heron(c, d, e)\nTrapezoidal rule: area = Σ (xᵢ₊₁ − xᵢ)(yᵢ + yᵢ₊₁) / 2\nSimpson\'s rule (equal spacing h, odd number of offsets): area = h/3 · [y₀ + 4(y₁ + y₃ + …) + 2(y₂ + y₄ + …) + yₙ]\n1 gaj = 1 sq yd = 0.83612736 m², 1 guntha = 1089 sq ft, 1 cent = 435.6 sq ft, 1 acre = 43,560 sq ft = 4046.8564224 m²',
    note: 'A measurement estimate, not a legal survey: the registered area in the land records decides. Four sides alone do not fix a four-sided plot, so measure a diagonal that lies inside it.',
  },
  {
    id: 'gas-cylinder-duration-calculator', name: 'Gas cylinder duration calculator', type: 'calc', group: 'Appliances and utilities',
    desc: 'How long a compressed-gas cylinder lasts at a given flow: oxygen, argon, nitrogen or air, from gauge pressure and water capacity.',
    keywords: ['gas cylinder duration calculator', 'oxygen cylinder duration', 'how long will an oxygen cylinder last', 'argon cylinder calculator', 'welding gas consumption', 'cylinder pressure to litres', 'cylinder capacity calculator', 'o2 cylinder time', 'oxygen flow rate duration', 'cylinder kitni der chalega', 'nitrogen cylinder volume', 'd type cylinder oxygen'],
    inputs: [
      S('gas', 'Gas', [['oxygen', 'Oxygen'], ['argon', 'Argon'], ['nitrogen', 'Nitrogen'], ['air', 'Air'], ['other', 'Other gas']]),
      N('cap', 'Cylinder water capacity', 47, { unit: 'L', min: 1, max: 200, help: 'Stamped on the cylinder shoulder, for example 47 L for a standard industrial cylinder' }),
      N('fill', 'Full pressure', 150, { unit: 'bar', min: 1, max: 400, help: 'Gauge pressure of a full cylinder. 1 kg/cm² = 0.98 bar and 1 psi = 0.069 bar' }),
      N('now', 'Gauge reading now', 120, { unit: 'bar', min: 0, max: 400 }),
      N('res', 'Reserve to keep', 20, { unit: 'bar', min: 0, max: 100, help: 'The pressure at which you stop using the cylinder' }),
      N('flow', 'Flow', 5, { unit: 'L/min', min: 0.1, max: 500 }),
      N('z', 'Compressibility factor Z', 1, { min: 0.8, max: 1.3, help: '1 = ideal gas. Real gases at 150–200 bar differ by a few per cent: below 1 the cylinder holds more gas than the ideal-gas figure' }),
    ],
    compute: gasCylinder,
    formula: 'Free gas (L) = water capacity × (gauge + 1.01325) ÷ 1.01325 ÷ Z, with the gauge in bar\nUsable gas (L) = water capacity × (gauge now − reserve) ÷ 1.01325 ÷ Z\nTime = usable gas ÷ flow\nIdeal-gas (Boyle\'s law) approximation: at 150–200 bar a real gas departs from it by a few per cent, which Z corrects.',
    note: 'An estimate, not a life-support calculation. Home oxygen users must follow the prescriber and the supplier and keep a reserve. Liquid CO₂, LPG and dissolved acetylene are not covered: their pressure stays flat until nearly empty, so weigh the cylinder instead (see the LPG cylinder days calculator).',
  },
  {
    id: 'tds-ec-converter', name: 'TDS and EC water converter', type: 'calc', group: 'Appliances and utilities',
    desc: 'Convert water conductivity (EC) to TDS in ppm and back using a 0.5, 0.64 or 0.7 factor, with drinking-water and irrigation guidance.',
    keywords: ['tds to ec converter', 'ec to tds', 'ppm to us/cm', 'tds meter reading', 'water tds calculator', 'ro water tds', 'hydroponic ec ppm 500 scale 700 scale', 'ds/m to ppm', 'borewell water salinity', 'irrigation water ec', 'is my water tds safe', 'paani ka tds'],
    inputs: [
      S('dir', 'Convert', [['ec', 'EC → TDS'], ['tds', 'TDS → EC']]),
      N('val', 'Reading', 600, { gt: 0, max: 1e7, help: 'The EC reading in the unit below, or the TDS reading in ppm (mg/L)' }),
      S('unit', 'EC unit', [['us', 'µS/cm'], ['ms', 'mS/cm'], ['ds', 'dS/m']]),
      S('k', 'Meter scale (TDS ÷ EC)', [['0.5', '0.5: NaCl scale, most TDS meters'], ['0.64', '0.64: natural-water scale'], ['0.7', '0.7: the 700 scale of many hydroponic meters'], ['custom', 'Custom factor']]),
      N('kc', 'Custom factor', '', { optional: true, min: 0.3, max: 1, help: 'Used only when the scale is "Custom factor"' }),
      N('lim', 'Acceptable TDS limit', 500, { unit: 'mg/L', gt: 0, max: 1e5, help: 'BIS IS 10500 acceptable limit; check the current standard' }),
      N('limMax', 'Permissible TDS limit', 2000, { unit: 'mg/L', gt: 0, max: 1e5, help: 'BIS IS 10500 limit where no better source exists; check the current standard' }),
    ],
    compute: tdsEc,
    formula: 'TDS (mg/L = ppm) = EC (µS/cm) × k, so EC = TDS ÷ k\n1 dS/m = 1 mS/cm = 1000 µS/cm\nk = 0.5 on the NaCl scale of most TDS meters; 0.64 suits natural waters (about 640 mg/L per dS/m, the figure used with the FAO irrigation bands); 0.7 is the 700 scale of many hydroponic meters; natural waters lie between about 0.55 and 0.8, so check which scale your meter uses\nTaste (WHO): below 300 mg/L excellent, 300–600 good, 600–900 fair, 900–1,200 poor, above 1,200 unacceptable\nIrrigation (FAO Irrigation and Drainage Paper 29): EC below 0.7 dS/m no restriction, 0.7–3.0 slight to moderate, above 3.0 severe',
    note: 'TDS from EC is an estimate because the right factor depends on the dissolved salts. Not a drinking-water safety test and not advice: use a lab report for health decisions. Limits are revised, so check the current BIS IS 10500 values and edit the two limits above.',
  },
  {
    id: 'knitting-crochet-calculator', name: 'Knitting and crochet calculator', type: 'calc', group: 'Sewing and crafts',
    desc: 'Cast-on stitches and rows from gauge, evenly spaced increases and decreases, yarn needed from a swatch, and pattern gauge conversion.',
    keywords: ['knitting calculator', 'knitting gauge calculator', 'cast on calculator', 'how many stitches to cast on', 'evenly spaced increases', 'knitting decrease calculator', 'yarn calculator', 'how much yarn for a sweater', 'crochet gauge calculator', 'convert pattern gauge', 'sweater bunai kitne phande', 'oon kitni lagegi'],
    inputs: [
      S('mode', 'What to work out', [['size', 'Size from gauge (cast-on and rows)'], ['change', 'Evenly spaced increases or decreases'], ['yarn', 'Yarn needed from a swatch'], ['convert', 'Convert a pattern to my gauge']]),
      N('sts', 'Your gauge: stitches per 10 cm', 22, { min: 5, max: 60, help: 'Measured on a washed and blocked swatch. Used for size from gauge and for converting a pattern' }),
      N('rows', 'Your gauge: rows per 10 cm', 30, { min: 5, max: 80, help: 'Size from gauge' }),
      N('width', 'Target width', 50, { unit: 'cm', min: 1, max: 500, help: 'Size from gauge' }),
      N('height', 'Target length', 60, { unit: 'cm', min: 1, max: 500, help: 'Size from gauge' }),
      I('rep', 'Stitch multiple of the pattern', 1, { min: 1, max: 40, help: 'For example 4 for a 2 × 2 rib, 1 for plain stockinette. Used for size from gauge and for converting a pattern' }),
      I('edge', 'Edge stitches to add', 2, { min: 0, max: 10, help: 'Size from gauge: selvedge stitches for the seams, added after the multiple' }),
      I('have', 'Stitches now', 100, { min: 1, max: 2000, help: 'Increases or decreases: the stitches on the needle' }),
      I('want', 'Stitches wanted', 120, { min: 1, max: 2000, help: 'Increases or decreases' }),
      N('sw', 'Swatch weight', 4, { unit: 'g', gt: 0, max: 1000, help: 'Yarn needed' }),
      N('sa', 'Swatch area', 100, { unit: 'cm²', gt: 0, max: 1e5, help: 'Yarn needed: 10 × 10 cm = 100 cm²' }),
      N('area', 'Fabric area to make', 3000, { unit: 'cm²', gt: 0, max: 1e7, help: 'Yarn needed: width × length × number of pieces' }),
      N('skein', 'Ball or skein weight', 50, { unit: 'g', gt: 0, max: 5000, help: 'Yarn needed' }),
      N('extra', 'Spare yarn', 10, { unit: '%', min: 0, max: 100, help: 'Yarn needed' }),
      N('psts', 'Pattern gauge: stitches per 10 cm', 20, { min: 5, max: 60, help: 'Convert a pattern' }),
      I('pcast', 'Stitches the pattern casts on', 100, { min: 1, max: 2000, help: 'Convert a pattern' }),
    ],
    compute: knit,
    formula: 'Stitches = width × stitches per 10 cm ÷ 10, rounded to the nearest multiple of the pattern repeat, plus edge stitches\nRows = length × rows per 10 cm ÷ 10\nEvenly spread changes: an increase is worked in one stitch and a decrease (k2tog) uses two, which leaves P plain stitches. The gap before change i is ⌊(i + 1)·P/m⌋ − ⌊i·P/m⌋ plain stitches for m changes, so only two gap sizes occur and the row ends exactly after the last change.\nYarn = swatch weight ÷ swatch area × fabric area × (1 + spare)\nPattern conversion: your stitches = pattern stitches × your gauge ÷ pattern gauge',
    note: 'Gauge changes after washing and blocking, so knit and wash a swatch before calculating. If you increase with a make-one (M1) between stitches instead of in a stitch, work one more plain stitch before each increase.',
  },
  {
    id: 'fabric-requirement-calculator', name: 'Fabric requirement calculator', type: 'calc', group: 'Sewing and crafts',
    desc: 'Metres of fabric to buy for a list of pieces (garment panels, cushion covers, bags) with seam allowance, fabric width and wastage.',
    keywords: ['fabric calculator', 'how much fabric do i need', 'cloth required calculator', 'fabric yardage calculator', 'cushion cover fabric', 'kurta fabric calculator', 'blouse cloth kitna lagega', 'how many metres of cloth', 'garment fabric requirement', 'tailor calculator', 'cutting layout fabric', 'kapda kitna chahiye'],
    inputs: [
      TA('pieces', 'Pieces, one per line', 'Back, 52, 70, 1\nFront, 52, 70, 2\nSleeve, 30, 55, 2\nCollar, 40, 10, 1', { maxLength: 3000, help: 'Name, width, length, quantity (before allowances), up to 40 lines and 400 pieces' }),
      S('unit', 'Unit', [['cm', 'Centimetre'], ['in', 'Inch']]),
      N('fw', 'Usable fabric width', 112, { gt: 0, max: 1000, help: 'Between the selvedges, in the unit above: 44 in ≈ 112 cm, 58 in ≈ 147 cm' }),
      N('seam', 'Seam allowance', 1.5, { min: 0, max: 10, help: 'Added on every edge of every piece' }),
      N('hem', 'Extra hem allowance', 3, { min: 0, max: 20, help: 'Added once to the length of every piece' }),
      C('rot', 'Allow turning a piece through 90°', true, { help: 'Turning can save cloth, but the grain then runs across the piece' }),
      C('nap', 'One-way print or nap (no turning)', false),
      N('waste', 'Extra for wastage', 5, { unit: '%', min: 0, max: 100 }),
      N('price', 'Fabric price (optional)', '', { unit: '₹ per metre', optional: true, gt: 0, max: 1e6 }),
    ],
    compute: fabric,
    formula: 'Piece with allowances: width + 2 × seam, length + 2 × seam + hem\nPieces are laid in rows across the fabric width, longest first: each piece goes in the first row with enough width left, otherwise it starts a new row (first-fit decreasing shelf packing). A row is as long as its longest piece.\nWith turning allowed, the layout with the pieces as given and the layout with the shorter side of every piece along the fabric are both tried, and the shorter one is used.\nFabric length = Σ row lengths × (1 + wastage)',
    note: 'An estimate for rectangular pieces. Curved pattern pieces, stripes, matched prints and shrinkage need extra cloth, so confirm the final length with your pattern or tailor.',
  },
  {
    id: 'aquarium-water-care-calculator', name: 'Aquarium water change and dosing calculator', type: 'calc', group: 'Pool and pet care',
    desc: 'Water change volume, nitrate after changes, additive doses, marine salt mix, heater wattage and filter flow for a tank of any size.',
    keywords: ['aquarium water change calculator', 'fish tank water change percentage', 'nitrate reduction water change', 'aquarium dosing calculator', 'salt mix calculator marine tank', 'specific gravity to salinity', 'aquarium heater size calculator', 'filter flow rate calculator', 'tank turnover rate', 'how much salt for saltwater tank', 'fish tank ka pani badalna', 'dechlorinator dose'],
    inputs: [
      S('mode', 'What to work out', [['change', 'Water change and nitrate'], ['dose', 'Additive dosing'], ['salt', 'Marine salt mix'], ['heat', 'Heater and filter']]),
      N('vol', 'Tank water volume', 100, { unit: 'L', min: 1, max: 5000, help: 'The water itself, after decor and substrate' }),
      N('pct', 'Water changed', 25, { unit: '%', min: 1, max: 100, help: 'Water change, dosing and salt mix' }),
      N('no3', 'Nitrate now', 40, { unit: 'mg/L', min: 0, max: 1e5, help: 'Water change' }),
      N('tap', 'Nitrate in tap water', 5, { unit: 'mg/L', min: 0, max: 1e5, help: 'Water change' }),
      N('goal', 'Nitrate goal', 20, { unit: 'mg/L', min: 0, max: 1e5, help: 'Water change' }),
      N('dose', 'Label dose', 5, { unit: 'mL per 100 L', gt: 0, max: 1000, help: 'Dosing: as printed on the bottle' }),
      N('sg', 'Target specific gravity', 1.025, { min: 1, max: 1.04, help: 'Salt mix: as read at about 25 °C' }),
      N('room', 'Room temperature', 18, { unit: '°C', min: -20, max: 50, help: 'Heater: the coldest room temperature you expect' }),
      N('want', 'Tank temperature wanted', 26, { unit: '°C', min: 5, max: 40, help: 'Heater' }),
      S('lid', 'Tank lid', [['hooded', 'Hooded or covered'], ['open', 'Open top']]),
      N('turn', 'Filter turnovers', 5, { unit: 'per hour', min: 1, max: 15, help: 'Filter: times per hour the whole tank passes through the filter' }),
    ],
    compute: aquarium,
    formula: 'With a fraction f of the water changed, nitrate after one change = C₀ × (1 − f) + C_tap × f\nChanges needed n = ln((goal − C_tap) ÷ (C₀ − C_tap)) ÷ ln(1 − f), rounded up; nitrate only falls towards the tap-water level\nDose = label dose per 100 L × volume ÷ 100\nSalinity (ppt) ≈ 1326 × (SG − 1) at 25 °C; salt (g) ≈ salinity in ppt × litres\nHeater (W) ≈ k × litres × (tank − room temperature), k = 0.10 for a hooded tank or 0.15 for an open top, rounded up to a standard size\nFilter flow (L/h) = turnovers per hour × litres; buy a filter rated at 1.5 times that',
    note: 'Rules of thumb for hobby tanks; nitrate that the fish keep producing between changes is ignored. Follow product labels, test the water often, and get species-specific advice for sensitive or medicated tanks. Salt makers\' packs give exact mixes.',
  },
  {
    id: 'pet-calorie-calculator', name: 'Pet daily calorie and food calculator', type: 'calc', group: 'Pool and pet care',
    desc: 'Daily calories and food amount for a dog or cat from weight, life stage and the energy content of your pet food.',
    keywords: ['dog calorie calculator', 'cat calorie calculator', 'how much should i feed my dog', 'pet food amount calculator', 'dog food grams per day', 'puppy feeding calculator', 'rer mer calculator', 'kitten feeding amount', 'dog ko kitna khana dena chahiye', 'pet weight loss calories', 'pet food quantity', 'calories per day dog'],
    inputs: [
      S('sp', 'Pet', [['dog', 'Dog'], ['cat', 'Cat']]),
      N('wt', 'Body weight', 12, { unit: 'kg', min: 0.2, max: 100, help: 'For weight loss, use the target weight' }),
      S('stage', 'Life stage', [['neutered', 'Adult, neutered or spayed'], ['intact', 'Adult, not neutered'], ['puppy4', 'Puppy under 4 months (dog)'], ['puppy12', 'Puppy 4–12 months (dog)'], ['kitten', 'Kitten (cat)'], ['inactive', 'Inactive or obesity-prone (dog)'], ['loss', 'Weight loss'], ['senior', 'Senior']]),
      N('food', 'Energy in the food', 380, { unit: 'kcal per 100 g', min: 10, max: 900, help: 'Metabolisable energy on the pack: kcal per 100 g, which is kcal per kg ÷ 10' }),
      I('meals', 'Meals per day', 2, { min: 1, max: 6 }),
      N('treat', 'Treats', 10, { unit: '% of calories', min: 0, max: 30 }),
    ],
    compute: petFood,
    formula: 'Resting energy requirement RER = 70 × weight (kg)^0.75 kcal a day\nDaily energy requirement = RER × factor\nDog factors: puppy under 4 months 3.0, puppy 4–12 months 2.0, neutered adult 1.6, intact adult 1.8, inactive or obesity-prone 1.3, weight loss 1.0 (target weight), senior 1.4\nCat factors: kitten 2.5, neutered adult 1.2, intact adult 1.4, weight loss 0.8, senior 1.1\nFood (g) = daily energy × (1 − treat share) ÷ kcal per 100 g × 100',
    note: 'A starting estimate, not veterinary advice. Sick, pregnant, nursing or very active pets need a vet\'s plan, senior pets vary a lot, and the feeding guide on your food\'s pack comes first. Weigh your pet every few weeks and adjust.',
  },
];
