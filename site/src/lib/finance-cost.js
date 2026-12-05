// Everyday cost maths: lifetime cost of appliances or plans, and the price of gold jewellery. Pure: no DOM access.
// Tariffs, prices, making charges and tax rates are always arguments.

import { fail, sum } from '../core/kit.js';
import { parseRows } from './finance-core.js';

/** "name, price, watts, hours per day, other yearly cost, life in years" lines (2 to 4 options). */
export function parseOptions(text) {
  const rows = parseRows(text, { label: 'Option', cols: 5, max: 4, min: 2 });
  return rows.map(({ name, nums: [price, watts, hours, other, life] }, k) => {
    const where = `Option ${k + 1}`;
    if (!(price >= 0)) fail(`${where}: the price must be 0 or more`);
    if (!(watts >= 0)) fail(`${where}: watts must be 0 or more (use 0 when there is no electricity use)`);
    if (!(hours >= 0 && hours <= 24)) fail(`${where}: hours per day must be from 0 to 24`);
    if (!(other >= 0)) fail(`${where}: the other yearly cost must be 0 or more`);
    if (!(life > 0)) fail(`${where}: the life in years must be above 0`);
    return { name, price, watts, hours, other, life };
  });
}

/**
 * Lifetime cost of each option over `years`. Running cost in year y is (kWh × tariff + other cost) × (1 + esc)^(y−1);
 * the purchase price is spread over the option's life, so a shorter life means pro-rata replacements.
 * Break-even compares the option that costs least overall with the one that costs least to buy: the first year in which
 * price plus running costs so far is no higher for the dearer-to-buy option.
 */
export function lifetimeCosts(options, { days, tariff, years, esc }) {
  const growth = esc / 100;
  const flows = (o) => {
    const kwh = (o.watts / 1000) * o.hours * days;
    const first = kwh * tariff + o.other;
    return { kwh, first, yearly: Array.from({ length: years }, (_, y) => first * (1 + growth) ** y) };
  };
  const rows = options.map((o) => {
    const f = flows(o);
    const running = sum(f.yearly);
    return { ...o, ...f, running, total: (o.price * years) / o.life + running };
  });
  rows.forEach((r) => { r.rank = 1 + rows.filter((x) => x.total < r.total).length; });
  const best = rows.reduce((a, r) => (r.total < a.total ? r : a));
  const cheapestToBuy = rows.reduce((a, r) => (r.price < a.price || (r.price === a.price && r.total < a.total) ? r : a));
  let breakEven = null;
  if (best !== cheapestToBuy) {
    let a = best.price;
    let b = cheapestToBuy.price;
    for (let y = 0; y < years && breakEven == null; y++) {
      a += best.yearly[y];
      b += cheapestToBuy.yearly[y];
      if (a <= b) breakEven = y + 1;
    }
  }
  return { rows, best, cheapestToBuy, breakEven };
}
