import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/business-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { parseIngredients, recipeCost, roundPrice, stockCost, pourCost } from '../../site/src/lib/business-food.js';
import { hotelKpis } from '../../site/src/lib/business-hotel.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, values, label) => {
  const row = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(row, `${id}: no row starting "${label}"`);
  return row.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);

test('every tool sits in a declared Business management topic', () => {
  const groups = {
    'menu-price-food-cost-calculator': 'Food and hospitality',
    'hotel-room-kpi-calculator': 'Food and hospitality',
  };
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(CATEGORY_BY_ID.business.topics.includes(group), `${group} is not a business topic`);
  }
  for (const t of tools) assert.ok(CATEGORY_BY_ID.business.topics.includes(t.group), `${t.id}: ${t.group}`);
});

// ---------- Menu price, food cost and pour cost ----------

const FOOD = 'menu-price-food-cost-calculator';
const DAL = { items: 'Dal, 1000, 30, 100', portions: '1', extra: '0', target: '30', round: 'r1' };

test('menu price: the defaults cost ₹69.84 a portion and price at ₹235 (₹246.75 with GST) for a 29.7% food cost', () => {
  const ingredients = 144 / 0.95 + 10 / 0.85 + 20 / 0.9 + 28 + 27.5 + 17.6;
  const batch = ingredients * 1.08;
  near(val(FOOD, {}, 'Recipe cost'), batch, 1e-9);
  near(val(FOOD, {}, 'Cost per portion'), batch / 4, 1e-9);
  assert.equal(val(FOOD, {}, 'Menu price (before GST)'), 235);
  near(val(FOOD, {}, 'Suggested price before rounding'), batch / 4 / 0.3, 1e-9);
  near(val(FOOD, {}, 'Menu price including GST'), 246.75, 1e-9);
  near(val(FOOD, {}, 'Food cost % at'), (batch / 4 / 235) * 100, 0.005);
  near(val(FOOD, {}, 'Margin per portion'), 235 - batch / 4, 1e-9);
  near(val(FOOD, {}, 'Margin on the menu price'), 70.28, 0.005);
  near(val(FOOD, {}, 'Markup on cost'), 236.48, 0.005);
});

test('menu price: yield loss raises the cost (₹200/kg bought at 70% yield costs ₹285.71 per edible kg)', () => {
  const r = recipeCost(parseIngredients('Chicken, 1000, 200, 70'), { portions: 1, extra: 0 });
  near(r.total, 200 / 0.7, 1e-9);
  near(r.lines[0].buy, 1000 / 0.7, 1e-9);
  const half = recipeCost(parseIngredients('Chicken, 500, 200, 70'), { portions: 2, extra: 0 });
  near(half.perPortion, (0.5 * 200) / 0.7 / 2, 1e-9);
  assert.equal(parseIngredients('Salt, 10, 20')[0].yieldPct, 100);
});

test('menu price: ₹30 of ingredients at a 30% target prices at ₹100 (factor 3.33), with the sensitivity prices around it', () => {
  assert.equal(val(FOOD, DAL, 'Menu price (before GST)'), 100);
  near(val(FOOD, DAL, 'Food cost % at'), 30, 1e-9);
  near(val(FOOD, DAL, 'Margin per portion'), 70, 1e-9);
  near(val(FOOD, DAL, 'Margin on the menu price'), 70, 1e-9);
  near(val(FOOD, DAL, 'Markup on cost'), 233.33, 0.005);
  assert.equal(val(FOOD, DAL, 'Price for a 25%'), 120);
  assert.equal(val(FOOD, DAL, 'Price for a 30%'), 100);
  assert.equal(val(FOOD, DAL, 'Price for a 35%'), 86);
  assert.equal(val(FOOD, DAL, 'Price for a 40%'), 75);
});

test('menu price: price rounding to ₹1, ₹5, ₹10 and up to a price ending in 9', () => {
  assert.deepEqual(['r1', 'r5', 'r10', 'nine'].map((m) => roundPrice(232.8, m)), [233, 235, 230, 239]);
  assert.equal(roundPrice(239, 'nine'), 239);
  assert.equal(roundPrice(240, 'nine'), 249);
  assert.equal(roundPrice(79.00000000000001, 'nine'), 79);
  assert.equal(roundPrice(7.5, 'r5'), 10);
  assert.equal(roundPrice(2, 'r5'), 5);
  assert.equal(roundPrice(0.4, 'nine'), 9);
  assert.equal(val(FOOD, { ...DAL, items: 'Dal, 1000, 31.4, 100', round: 'nine' }, 'Menu price (before GST)'), 109);
});

test('menu price: extras add to the recipe cost, GST is optional and the table adds up', () => {
  const v = { ...DAL, extra: '10', gst: '18' };
  near(val(FOOD, v, 'Recipe cost'), 33, 1e-9);
  near(val(FOOD, v, 'Menu price including GST'), 129.8, 1e-9);
  assert.equal(calc(FOOD, { ...DAL, gst: '0' }).rows.some((r) => r.label.startsWith('Menu price including')), false);
  const rows = calc(FOOD, v).table.rows;
  assert.equal(rows.at(-1)[0], 'Recipe cost');
  near(rows.slice(0, -1).reduce((s, r) => s + r[4], 0), rows.at(-1)[4], 0.011);
  near(rows.slice(0, -1).reduce((s, r) => s + r[5], 0), 100, 0.011);
  assert.match(rows.at(-2)[0], /Gas, packaging and wastage \(10%\)/);
  assert.equal(calc(FOOD, DAL).table.rows.length, 2);
});

test('menu price: bad ingredient lines are explained', () => {
  fails(FOOD, { items: 'Dal, 0, 30, 100' }, /Ingredient 1 \(Dal\): the quantity must be more than zero/);
  fails(FOOD, { items: 'Dal, 100, -5, 100' }, /price must be zero or more/);
  fails(FOOD, { items: 'Dal, 100, 30, 0' }, /edible yield must be above 0/);
  fails(FOOD, { items: 'Dal, 100, 30, 101' }, /edible yield must be above 0 and at most 100%/);
  fails(FOOD, { items: 'Dal' }, /expected a name and 2–3 numbers/);
  fails(FOOD, { items: 'Dal, abc, 30' }, /is not a number/);
  fails(FOOD, { items: 'Water, 1000, 0, 100' }, /costs nothing/);
  fails(FOOD, { items: '' }, /at least 1 line/);
  fails(FOOD, { items: Array.from({ length: 41 }, () => 'Dal, 10, 30').join('\n') }, /at most 40/);
  fails(FOOD, { items: 'Dal, 1e8, 30' }, /too large/);
});

test('food cost from stock: 10,000 + 50,000 − 12,000 on sales of 150,000 is a 32% food cost', () => {
  const s = stockCost({ open: 10000, purch: 50000, close: 12000, xfer: 0, sales: 150000, labour: null });
  assert.equal(s.cost, 48000);
  near(s.foodPct, 32, 1e-12);
  near(s.grossPct, 68, 1e-12);
  assert.equal(s.primePct, null);
});

test('food cost from stock: the defaults give 34.62% food cost, 65.38% gross profit and a 57.69% prime cost', () => {
  const v = { mode: 'stock' };
  assert.equal(val(FOOD, v, 'Cost of food sold'), 180000);
  near(val(FOOD, v, 'Food cost %'), 34.62, 0.005);
  assert.equal(val(FOOD, v, 'Gross profit on food'), 340000);
  near(val(FOOD, v, 'Gross profit %'), 65.38, 0.005);
  near(val(FOOD, v, 'Prime cost %'), 57.69, 0.005);
  assert.equal(calc(FOOD, { ...v, labour: '' }).rows.some((r) => r.label === 'Prime cost %'), false);
  const rows = calc(FOOD, v).table.rows;
  assert.deepEqual(rows.map((r) => r[1]), [40000, 180000, -35000, 185000, -5000, 180000, 520000, 340000]);
  near(rows[5][2], 34.62, 0.005);
});

test('food cost from stock: closing stock or transfers that exceed what was available are rejected', () => {
  fails(FOOD, { mode: 'stock', close: '300000' }, /Closing stock cannot be more than opening stock plus purchases/);
  fails(FOOD, { mode: 'stock', xfer: '200000' }, /Staff meals and transfers cannot be more than the food consumed/);
  fails(FOOD, { mode: 'stock', sales: '0' }, /greater than 0/);
});

test('pour cost: a 750 mL bottle at ₹1,800 with 3% spillage gives 24.25 pegs of 30 mL, ₹74.23 a peg and a 24.7% pour cost', () => {
  const v = { mode: 'bar' };
  near(val(FOOD, v, 'Pegs per bottle'), 24.25, 1e-9);
  near(val(FOOD, v, 'Cost per peg'), 1800 / 24.25, 1e-9);
  near(val(FOOD, v, 'Pour cost %'), 24.74, 0.005);
  near(val(FOOD, v, 'Sales per bottle'), 7275, 1e-9);
  near(val(FOOD, v, 'Profit per bottle'), 5475, 1e-9);
  near(val(FOOD, v, 'Profit per peg'), 300 - 1800 / 24.25, 1e-9);
  assert.match(calc(FOOD, v).rows.find((r) => r.label.startsWith('Pegs')).hint, /24 whole pegs/);
});

test('pour cost: without spillage 25 pegs of ₹72 each sold at ₹240 is a 30% pour cost, and an oversized peg is rejected', () => {
  const p = pourCost({ bottle: 750, peg: 30, bcost: 1800, bsell: 240, spill: 0 });
  assert.equal(p.pegs, 25);
  assert.equal(p.whole, 25);
  near(p.perPeg, 72, 1e-12);
  near(p.pourPct, 30, 1e-12);
  fails(FOOD, { mode: 'bar', peg: '800' }, /peg is larger than the usable volume/);
  fails(FOOD, { mode: 'bar', spill: '60' }, /at most 50/);
});

// ---------- Hotel room KPIs ----------

const HOTEL = 'hotel-room-kpi-calculator';
const hint = (v, label) => calc(HOTEL, v).rows.find((r) => r.label.startsWith(label)).hint;

test('hotel KPIs: 150 of 200 rooms sold at ₹100 a night give 75% occupancy, ADR 100 and RevPAR 75', () => {
  const v = { rooms: '200', days: '1', sold: '150', revenue: '15000' };
  near(val(HOTEL, v, 'Occupancy'), 75, 1e-9);
  near(val(HOTEL, v, 'ADR'), 100, 1e-9);
  near(val(HOTEL, v, 'RevPAR'), 75, 1e-9);
});

test('hotel KPIs: the defaults give 60% occupancy, ADR ₹5,500, RevPAR ₹3,300, TRevPAR ₹4,500 and GOPPAR ₹1,388.89', () => {
  near(val(HOTEL, {}, 'Occupancy'), 60, 1e-9);
  near(val(HOTEL, {}, 'ADR'), 5500, 1e-9);
  near(val(HOTEL, {}, 'RevPAR'), 3300, 1e-9);
  near(val(HOTEL, {}, 'TRevPAR'), 4500, 1e-9);
  near(val(HOTEL, {}, 'GOPPAR'), 2500000 / 1800, 1e-9);
  near(val(HOTEL, {}, 'Guests per occupied room'), 1.57, 0.005);
  near(val(HOTEL, {}, 'Double occupancy'), 57.41, 0.005);
  near(val(HOTEL, {}, 'Break-even occupancy'), 36.23, 0.005);
  near(val(HOTEL, {}, 'Yield'), 41.25, 0.005);
  assert.match(hint({}, 'RevPAR'), /60% × ₹5,500\.00/);
});

test('hotel KPIs: MPI, ARI and RGI compare with the competitor set and RGI = MPI × ARI ÷ 100', () => {
  near(val(HOTEL, {}, 'MPI'), (60 / 66) * 100, 0.005);
  near(val(HOTEL, {}, 'ARI'), (5500 / 5200) * 100, 0.005);
  near(val(HOTEL, {}, 'RGI'), (3300 / (0.66 * 5200)) * 100, 0.005);
  near(val(HOTEL, {}, 'RGI'), (val(HOTEL, {}, 'MPI') * val(HOTEL, {}, 'ARI')) / 100, 0.02);
  assert.match(hint({}, 'MPI'), /^Below 100: behind the competitor set on occupancy/);
  assert.match(hint({}, 'ARI'), /^Above 100: ahead of the competitor set on rate/);
  near(val(HOTEL, { crevpar: '3000' }, 'RGI'), 110, 1e-9);
  near(val(HOTEL, { cocc: '60', cadr: '5500' }, 'RGI'), 100, 1e-9);
  assert.match(hint({ cocc: '60' }, 'MPI'), /^Exactly 100: a fair share/);
});

test('hotel KPIs: RevPAR = occupancy × ADR and RGI = MPI × ARI ÷ 100 on pseudo-random hotels', () => {
  let seed = 7;
  const next = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let k = 0; k < 200; k++) {
    const rooms = 1 + Math.floor(next() * 400);
    const days = 1 + Math.floor(next() * 365);
    const sold = 1 + Math.floor(next() * rooms * days);
    const x = hotelKpis({ rooms, days, sold, revenue: Math.round(next() * 1e8), cocc: 1 + next() * 99, cadr: 500 + next() * 9000 });
    near(x.revpar, (x.occupancy / 100) * x.adr, x.revpar * 1e-12 + 1e-9);
    near(x.rgi, (x.mpi * x.ari) / 100, 1e-9 * Math.max(1, x.rgi));
    assert.ok(x.occupancy > 0 && x.occupancy <= 100);
  }
});

test('hotel KPIs: break-even occupancy = fixed ÷ ((ADR − variable cost) × rooms available)', () => {
  const v = { rooms: '10', days: '10', sold: '60', revenue: '60000', fixed: '40000', varc: '200', rack: '', total: '', gop: '', guests: '', cocc: '', cadr: '' };
  near(val(HOTEL, v, 'Break-even occupancy'), 50, 1e-9);
  assert.equal(hint(v, 'Break-even occupancy'), 'Your occupancy is 10 percentage points above it');
  near(val(HOTEL, { ...v, varc: '' }, 'Break-even occupancy'), 40, 1e-9);
  assert.equal(hint({ ...v, fixed: '64000' }, 'Break-even occupancy'), 'Your occupancy is 20 percentage points below it');
  assert.match(hint({ ...v, fixed: '9000000' }, 'Break-even occupancy'), /^Above 100%/);
  assert.match(val(HOTEL, { ...v, varc: '1000' }, 'Break-even occupancy'), /^Not reachable/);
});

test('hotel KPIs: double occupancy is 0% for single guests, 100% for two in every room and undefined beyond', () => {
  assert.equal(val(HOTEL, { guests: '1080' }, 'Double occupancy'), 0);
  assert.equal(val(HOTEL, { guests: '2160' }, 'Double occupancy'), 100);
  assert.match(val(HOTEL, { guests: '2161' }, 'Double occupancy'), /^Not defined/);
  near(val(HOTEL, { guests: '2161' }, 'Guests per occupied room'), 2, 0.005);
});

test('hotel KPIs: figures left blank leave their measures out', () => {
  const first = (v) => calc(HOTEL, v).rows.map((r) => r.label.split(' ')[0]);
  const blank = { total: '', gop: '', guests: '', cocc: '', cadr: '', crevpar: '', fixed: '', rack: '' };
  assert.deepEqual(first(blank), ['Occupancy', 'ADR', 'RevPAR']);
  assert.deepEqual(first({ ...blank, cocc: '66' }), ['Occupancy', 'ADR', 'RevPAR', 'MPI']);
  assert.deepEqual(first({ ...blank, cocc: '66', cadr: '5200' }), ['Occupancy', 'ADR', 'RevPAR', 'MPI', 'ARI', 'RGI']);
  assert.deepEqual(first({ ...blank, cadr: '5200' }), ['Occupancy', 'ADR', 'RevPAR', 'ARI']);
  near(val(HOTEL, { gop: '-100000' }, 'GOPPAR'), -100000 / 1800, 1e-9);
});

test('hotel KPIs: impossible combinations are rejected', () => {
  fails(HOTEL, { sold: '1801' }, /cannot be more than the room nights available \(60 rooms × 30 days = 1800\)/);
  fails(HOTEL, { guests: '1000' }, /Guest nights cannot be fewer than the room nights sold/);
  fails(HOTEL, { total: '5000000' }, /Total revenue cannot be less than the room revenue/);
  fails(HOTEL, { gop: '9000000' }, /Gross operating profit cannot be more than the total revenue/);
  fails(HOTEL, { sold: '0' }, /at least 1/);
  fails(HOTEL, { rooms: '0' }, /at least 1/);
  fails(HOTEL, { days: '400' }, /at most 366/);
  fails(HOTEL, { cocc: '0' }, /greater than 0/);
  fails(HOTEL, { cocc: '101' }, /at most 100/);
});
