import { round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, TA, S } from '../lib/inputs.js';
import { parseIngredients, recipeCost, roundPrice, stockCost, pourCost } from '../lib/business-food.js';
import { hotelKpis } from '../lib/business-hotel.js';

// Topic declared for the business category in categories.js.
const FOOD = 'Food and hospitality';

const money = (x) => `₹${fmt(x, 'money')}`;
const pct = (x) => round(x, 2);

// ---------- Menu price, food cost and pour cost ----------

const ROUNDING = [['r1', 'to the nearest ₹1'], ['r5', 'to the nearest ₹5'], ['r10', 'to the nearest ₹10'], ['nine', 'up to a price ending in 9']];
const TARGETS = [25, 30, 35, 40];
const RECIPE = 'Paneer, 400, 360, 95\nOnion, 250, 40, 85\nTomato, 400, 50, 90\nCream, 100, 280, 100\nButter, 50, 550, 100\nSpices and oil, 80, 220, 100';

function recipeOutput(v) {
  const r = recipeCost(parseIngredients(v.items), v);
  const exact = (target) => r.perPortion / (target / 100);
  const priced = (target) => roundPrice(exact(target), v.round);
  const menu = priced(v.target);
  const margin = menu - r.perPortion;
  const rounding = ROUNDING.find(([k]) => k === v.round)[1];
  return {
    rows: [
      { label: 'Menu price (before GST)', value: menu, fmt: 'money', hint: `Rounded ${rounding}` },
      v.gst > 0 && { label: 'Menu price including GST', value: round(menu * (1 + v.gst / 100), 2), fmt: 'money', hint: `With ${v.gst}% GST added` },
      { label: 'Suggested price before rounding', value: exact(v.target), fmt: 'money', hint: `Cost per portion ÷ the ${v.target}% target food cost` },
      { label: 'Cost per portion', value: r.perPortion, fmt: 'money', hint: `${money(r.total)} for ${fmt(v.portions, 'int')} portion${v.portions === 1 ? '' : 's'}` },
      { label: 'Recipe cost', value: r.total, fmt: 'money', hint: `Ingredients ${money(r.ingredients)} + extras ${money(r.extras)}` },
      { label: 'Food cost % at the menu price', value: pct((r.perPortion / menu) * 100), fmt: 'pct', hint: 'Cost per portion ÷ menu price before GST' },
      { label: 'Margin per portion', value: margin, fmt: 'money', hint: 'Menu price − cost per portion, before GST' },
      { label: 'Margin on the menu price', value: pct((margin / menu) * 100), fmt: 'pct' },
      { label: 'Markup on cost', value: pct((margin / r.perPortion) * 100), fmt: 'pct', hint: 'Margin ÷ cost per portion' },
      ...TARGETS.map((t) => ({ label: `Price for a ${t}% food cost`, value: priced(t), fmt: 'money', hint: `Margin ${money(priced(t) - r.perPortion)} per portion, rounded ${rounding}` })),
    ],
    table: {
      caption: 'Cost of each ingredient',
      head: ['Ingredient', 'Used (g or mL)', 'To buy (g or mL)', 'Price per kg or L (₹)', 'Cost (₹)', 'Share of recipe cost'],
      fmt: ['raw', 'num', 'num', 'money', 'money', 'pct'],
      rows: [
        ...r.lines.map((l) => [l.name, l.qty, round(l.buy, 2), l.price, round(l.cost, 2), pct((l.cost / r.total) * 100)]),
        ...(r.extras > 0 ? [[`Gas, packaging and wastage (${v.extra}%)`, '', '', '', round(r.extras, 2), pct((r.extras / r.total) * 100)]] : []),
        ['Recipe cost', '', '', '', round(r.total, 2), 100],
      ],
    },
  };
}

function stockOutput(v) {
  const s = stockCost(v);
  return {
    rows: [
      { label: 'Food cost %', value: pct(s.foodPct), fmt: 'pct', hint: 'Cost of food sold ÷ food sales' },
      { label: 'Cost of food sold', value: s.cost, fmt: 'money', hint: 'Opening stock + purchases − closing stock − staff meals and transfers' },
      { label: 'Gross profit on food', value: s.gross, fmt: 'money', hint: 'Food sales − cost of food sold' },
      { label: 'Gross profit %', value: pct(s.grossPct), fmt: 'pct' },
      s.primePct != null && { label: 'Prime cost %', value: pct(s.primePct), fmt: 'pct', hint: '(Cost of food sold + labour) ÷ food sales' },
    ],
    table: {
      caption: 'Cost of food sold',
      head: ['Step', '₹', '% of sales'],
      fmt: ['raw', 'money', 'pct'],
      rows: [
        ['Opening stock', v.open], ['Add: purchases', v.purch], ['Less: closing stock', -v.close], ['Cost of food consumed', s.consumed],
        ['Less: staff meals and transfers out', -v.xfer], ['Cost of food sold', s.cost], ['Food sales', v.sales], ['Gross profit', s.gross],
      ].map(([label, x]) => [label, x, pct((x / v.sales) * 100)]),
    },
  };
}

function barOutput(v) {
  const b = pourCost(v);
  return [
    { label: 'Pour cost %', value: pct(b.pourPct), fmt: 'pct', hint: 'Cost per peg ÷ selling price per peg' },
    { label: 'Cost per peg', value: b.perPeg, fmt: 'money', hint: 'Bottle cost ÷ pegs per bottle' },
    { label: 'Pegs per bottle after spillage', value: round(b.pegs, 2), hint: `An average over many bottles; one bottle gives ${b.whole} whole pegs` },
    { label: 'Sales per bottle', value: b.sales, fmt: 'money' },
    { label: 'Profit per bottle', value: b.profit, fmt: 'money', hint: 'Sales per bottle − cost of the bottle' },
    { label: 'Profit per peg', value: b.profitPerPeg, fmt: 'money' },
  ];
}

const MODES = { recipe: recipeOutput, stock: stockOutput, bar: barOutput };

// ---------- Hotel room KPIs ----------

const FAIR = 1e-9;

function indexReadout(x, what) {
  if (Math.abs(x - 100) <= FAIR) return `Exactly 100: a fair share of the competitor set on ${what}`;
  return `${x > 100 ? 'Above' : 'Below'} 100: ${x > 100 ? 'ahead of' : 'behind'} the competitor set on ${what}`;
}

function hotelOutput(v) {
  const k = hotelKpis(v);
  const double = k.doubleOccupancy;
  return [
    { label: 'Occupancy', value: pct(k.occupancy), fmt: 'pct', hint: `${fmt(v.sold, 'int')} of ${fmt(k.available, 'int')} room nights available were sold` },
    { label: 'ADR (average daily rate)', value: k.adr, fmt: 'money', hint: 'Room revenue ÷ room nights sold' },
    { label: 'RevPAR', value: k.revpar, fmt: 'money', hint: `Room revenue ÷ room nights available, which equals occupancy × ADR (${pct(k.occupancy)}% × ${money(k.adr)})` },
    k.trevpar != null && { label: 'TRevPAR', value: k.trevpar, fmt: 'money', hint: 'Total revenue ÷ room nights available' },
    k.goppar != null && { label: 'GOPPAR', value: k.goppar, fmt: 'money', hint: 'Gross operating profit ÷ room nights available' },
    k.perRoom != null && { label: 'Guests per occupied room', value: round(k.perRoom, 2), hint: 'Guest nights ÷ room nights sold' },
    k.perRoom != null && {
      label: 'Double occupancy',
      value: double <= 100 ? pct(double) : 'Not defined: some rooms hold more than two guests',
      fmt: 'pct',
      hint: '(Guest nights − room nights sold) ÷ room nights sold, taking no room to hold more than two guests',
    },
    k.mpi != null && { label: 'MPI (market penetration index)', value: pct(k.mpi), hint: indexReadout(k.mpi, 'occupancy') },
    k.ari != null && { label: 'ARI (average rate index)', value: pct(k.ari), hint: indexReadout(k.ari, 'rate') },
    k.rgi != null && { label: 'RGI (revenue generation index)', value: pct(k.rgi), hint: indexReadout(k.rgi, 'RevPAR') },
    v.fixed != null && (k.breakEven == null
      ? { label: 'Break-even occupancy', value: 'Not reachable: the ADR is not above the variable cost per room' }
      : {
        label: 'Break-even occupancy', value: pct(k.breakEven), fmt: 'pct',
        hint: k.breakEven > 100 ? 'Above 100%: even a full house would not cover the fixed costs' : `Your occupancy is ${pct(Math.abs(k.occupancy - k.breakEven))} percentage points ${k.occupancy >= k.breakEven ? 'above' : 'below'} it`,
      }),
    k.yieldPct != null && { label: 'Yield against the rack rate', value: pct(k.yieldPct), fmt: 'pct', hint: 'Room revenue ÷ the revenue of a full house at the rack rate' },
  ];
}

export default [
  {
    id: 'menu-price-food-cost-calculator', name: 'Menu price and food cost calculator', type: 'calc', group: FOOD,
    desc: 'Menu price from recipe cost per portion and a target food-cost %, plus food cost % from stock and sales and bar pour cost.',
    keywords: ['menu price calculator', 'food cost percentage calculator', 'recipe costing calculator', 'cost per portion', 'restaurant pricing calculator', 'cloud kitchen costing', 'plate cost calculator', 'how to price a dish', 'pour cost calculator', 'prime cost', 'dish ka cost kaise nikale', 'thali price calculator'],
    inputs: [
      S('mode', 'Calculate', [['recipe', 'Recipe cost and menu price'], ['stock', 'Food cost % from stock and sales'], ['bar', 'Bar pour cost']]),
      TA('items', 'Recipe: ingredient, quantity used (g or mL), price per kg or L (₹), edible yield %', RECIPE, { required: false, maxLength: 4000, placeholder: 'Paneer, 400, 360, 95', help: 'One ingredient per line, up to 40. Yield is the share left after peeling and trimming; leave it out for 100%' }),
      I('portions', 'Recipe: portions made', 4, { min: 1, max: 1000 }),
      N('extra', 'Recipe: extras on top of ingredients', 8, { unit: '%', min: 0, max: 100, help: 'Gas, packaging and wastage, as a percentage of the ingredient cost' }),
      N('target', 'Recipe: target food cost', 30, { unit: '% of the menu price', min: 5, max: 90 }),
      N('gst', 'Recipe: GST on the menu price', 5, { unit: '%', min: 0, max: 28, help: 'Your own rate: check the current rule for your kind of restaurant' }),
      S('round', 'Recipe: round the menu price', ROUNDING.map(([k, t]) => [k, t[0].toUpperCase() + t.slice(1)]), 'r5'),
      N('open', 'Stock: opening stock', 40000, { unit: '₹', min: 0, max: 1e12 }),
      N('purch', 'Stock: purchases in the period', 180000, { unit: '₹', min: 0, max: 1e12 }),
      N('close', 'Stock: closing stock', 35000, { unit: '₹', min: 0, max: 1e12 }),
      N('xfer', 'Stock: staff meals and transfers out', 5000, { unit: '₹', min: 0, max: 1e12, help: 'Food used for staff meals or moved to another outlet or the bar, at cost' }),
      N('sales', 'Stock: food sales, before GST', 520000, { unit: '₹', gt: 0, max: 1e12 }),
      N('labour', 'Stock: labour cost (optional)', 120000, { unit: '₹', optional: true, min: 0, max: 1e12, help: 'Adds the prime cost % (food plus labour)' }),
      N('bottle', 'Bar: bottle size', 750, { unit: 'mL', gt: 0, max: 1e5 }),
      N('peg', 'Bar: peg size', 30, { unit: 'mL', gt: 0, max: 1e5, help: 'Varies from bar to bar: use your own measure' }),
      N('bcost', 'Bar: cost of one bottle', 1800, { unit: '₹', min: 0, max: 1e9 }),
      N('bsell', 'Bar: selling price per peg', 300, { unit: '₹', gt: 0, max: 1e9 }),
      N('spill', 'Bar: spillage and wastage', 3, { unit: '%', min: 0, max: 50 }),
    ],
    compute: (v) => MODES[v.mode](v),
    formula: 'Recipe: line cost = quantity used ÷ 1000 × price per kg or L ÷ edible yield (the AP/EP yield method: you pay for what you buy, but only the edible part is used). Recipe cost = Σ line costs × (1 + extras %). Cost per portion = recipe cost ÷ portions. Menu price = cost per portion ÷ target food-cost %, then rounded. Food-cost % = cost per portion ÷ menu price before GST.\nStock: cost of food sold = opening stock + purchases − closing stock − staff meals and transfers; food cost % = cost ÷ food sales; prime cost % = (cost + labour) ÷ food sales.\nBar: pegs per bottle = bottle size × (1 − spillage %) ÷ peg size; cost per peg = bottle cost ÷ pegs; pour cost % = cost per peg ÷ selling price per peg.',
    note: 'Prices, yields and rates are your own figures. Food cost leaves out rent, labour and overheads, so also check the price against your break-even sales. An educational estimate, not financial advice.',
  },
  {
    id: 'hotel-room-kpi-calculator', name: 'Hotel room KPIs: occupancy, ADR, RevPAR', type: 'calc', group: FOOD,
    desc: 'Occupancy, ADR, RevPAR, TRevPAR, GOPPAR, double occupancy, MPI, ARI, RGI and break-even occupancy for a hotel.',
    keywords: ['revpar calculator', 'adr calculator', 'hotel occupancy rate', 'average daily rate', 'goppar', 'hotel kpi', 'mpi ari rgi', 'break even occupancy hotel', 'rooms revenue per available room', 'hotel management front office', 'revenue management formulas', 'double occupancy'],
    inputs: [
      I('rooms', 'Rooms in the hotel', 60, { min: 1, max: 1e5 }),
      I('days', 'Days in the period', 30, { min: 1, max: 366 }),
      I('sold', 'Room nights sold', 1080, { min: 1, max: 1e9, help: 'Occupied rooms added up over every night of the period' }),
      N('revenue', 'Room revenue', 5940000, { unit: '₹', min: 0, max: 1e13, help: 'Revenue from rooms only, before taxes' }),
      N('total', 'Total revenue (optional)', 8100000, { unit: '₹', optional: true, min: 0, max: 1e13, help: 'Rooms plus food, beverage and other departments, for TRevPAR' }),
      N('gop', 'Gross operating profit (optional)', 2500000, { unit: '₹', optional: true, min: -1e13, max: 1e13, help: 'For GOPPAR' }),
      I('guests', 'Guest nights (optional)', 1700, { optional: true, min: 1, max: 1e9, help: 'Guests in house each night, added up over the period' }),
      N('cocc', 'Competitor set occupancy (optional)', 66, { unit: '%', optional: true, gt: 0, max: 100, help: 'For MPI' }),
      N('cadr', 'Competitor set ADR (optional)', 5200, { unit: '₹', optional: true, gt: 0, max: 1e9, help: 'For ARI' }),
      N('crevpar', 'Competitor set RevPAR (optional)', null, { unit: '₹', optional: true, gt: 0, max: 1e9, help: 'For RGI. Leave blank to use competitor occupancy × competitor ADR' }),
      N('fixed', 'Fixed costs for the period (optional)', 3000000, { unit: '₹', optional: true, min: 0, max: 1e13, help: 'For the break-even occupancy' }),
      N('varc', 'Variable cost per occupied room (optional)', 900, { unit: '₹', optional: true, min: 0, max: 1e9, help: 'Housekeeping, laundry, amenities and utilities per room night sold' }),
      N('rack', 'Rack rate (optional)', 8000, { unit: '₹', optional: true, gt: 0, max: 1e9, help: 'The published full rate, for the yield' }),
    ],
    compute: hotelOutput,
    formula: 'Room nights available = rooms × days. Occupancy = rooms sold ÷ available × 100. ADR = room revenue ÷ rooms sold. RevPAR = room revenue ÷ available = occupancy × ADR. TRevPAR = total revenue ÷ available; GOPPAR = gross operating profit ÷ available.\nGuests per occupied room = guest nights ÷ rooms sold; double occupancy = (guest nights − rooms sold) ÷ rooms sold × 100, taking no room to hold more than two guests.\nMPI = occupancy ÷ competitor occupancy × 100; ARI = ADR ÷ competitor ADR × 100; RGI = RevPAR ÷ competitor RevPAR × 100 = MPI × ARI ÷ 100. Above 100 is ahead of the competitor set.\nBreak-even occupancy = fixed costs ÷ ((ADR − variable cost per occupied room) × available) × 100. Yield = room revenue ÷ (available × rack rate) × 100.',
    note: 'The competitor set, costs and rack rate are your own figures. Definitions follow common hotel-industry usage and can differ a little between chains and reporting services. Educational formulas and rough planning, not financial advice.',
  },
];
