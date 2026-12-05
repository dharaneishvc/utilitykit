// Food and beverage costing for business tools: recipe cost and menu price, food cost from stock and sales, and bar pour cost. Pure.

import { fail, round, sum } from '../core/kit.js';
import { parseRows } from './finance-core.js';

const MAX_AMOUNT = 1e7;

/** Ingredient lines "name, quantity used (g or mL), price per kg or L, edible yield %"; the yield is optional and defaults to 100%. */
export function parseIngredients(text) {
  return parseRows(text, { label: 'Ingredient', cols: 3, minCols: 2, max: 40 }).map(({ name, nums: [qty, price, yieldPct = 100] }, k) => {
    const at = `Ingredient ${k + 1} (${name})`;
    if (!(qty > 0)) fail(`${at}: the quantity must be more than zero`);
    if (!(price >= 0)) fail(`${at}: the price must be zero or more`);
    if (!(yieldPct > 0 && yieldPct <= 100)) fail(`${at}: the edible yield must be above 0 and at most 100%`);
    if (qty > MAX_AMOUNT || price > MAX_AMOUNT) fail(`${at}: the quantity or price is too large`);
    return { name, qty, price, yieldPct };
  });
}

/**
 * Recipe cost by the AP/EP yield method: only the edible share of what is bought can be used, so the cost of the quantity used is
 * quantity ÷ 1000 × price per kg ÷ yield. Extras (gas, packaging, wastage) are a percentage on top of the ingredients.
 */
export function recipeCost(lines, { portions, extra }) {
  const costed = lines.map((l) => ({ ...l, buy: l.qty / (l.yieldPct / 100), cost: ((l.qty / 1000) * l.price) / (l.yieldPct / 100) }));
  const ingredients = sum(costed.map((l) => l.cost));
  if (!(ingredients > 0)) fail('The recipe costs nothing: enter a price for at least one ingredient');
  const extras = (ingredients * extra) / 100;
  const total = ingredients + extras;
  return { lines: costed, ingredients, extras, total, perPortion: total / portions };
}

const STEPS = { r1: 1, r5: 5, r10: 10 };

/** Menu price rounded to the nearest ₹1, ₹5 or ₹10 (never below one step), or up to the next price ending in 9. */
export function roundPrice(price, mode) {
  if (mode === 'nine') return Math.ceil(round((price - 9) / 10, 9)) * 10 + 9;
  const step = STEPS[mode];
  return Math.max(step, Math.round(round(price / step, 9)) * step);
}

/** Food cost from stock and sales: cost of food sold = opening + purchases − closing − staff meals and transfers out. */
export function stockCost({ open, purch, close, xfer, sales, labour }) {
  const consumed = open + purch - close;
  if (consumed < 0) fail('Closing stock cannot be more than opening stock plus purchases');
  const cost = consumed - xfer;
  if (cost < 0) fail('Staff meals and transfers cannot be more than the food consumed');
  return {
    consumed, cost, gross: sales - cost,
    foodPct: (cost / sales) * 100,
    grossPct: ((sales - cost) / sales) * 100,
    primePct: labour == null ? null : ((cost + labour) / sales) * 100,
  };
}

/** Bar pour cost: pegs from a bottle after spillage, cost per peg and pour cost % of the selling price. */
export function pourCost({ bottle, peg, bcost, bsell, spill }) {
  const usable = bottle * (1 - spill / 100);
  if (usable < peg) fail('A peg is larger than the usable volume of the bottle: check the peg size, bottle size and spillage');
  const pegs = usable / peg;
  const perPeg = bcost / pegs;
  return { pegs, whole: Math.floor(round(pegs, 9)), perPeg, pourPct: (perPeg / bsell) * 100, sales: pegs * bsell, profit: pegs * bsell - bcost, profitPerPeg: bsell - perPeg };
}
