// Sales variances in turnover and margin terms (price, volume, mix, quantity). Pure: no DOM access.

import { fail, sum } from '../core/kit.js';
import { parseRows } from './finance-core.js';

export const VARIANCES = ['value', 'price', 'volume', 'mix', 'quantity'];

/** "product, budgeted quantity, budgeted price, standard cost per unit, actual quantity, actual price" lines. */
export function parseProducts(text) {
  return parseRows(text, { label: 'Product', cols: 5, max: 10 }).map(({ name, nums: [bq, bp, sc, aq, ap] }) => {
    if ([bq, bp, sc, aq, ap].some((x) => x < 0)) fail(`${name}: quantities, prices and costs cannot be negative`);
    return { name, bq, bp, sc, aq, ap };
  });
}

/**
 * Sales variances (positive = favourable) for each product and in total, on a turnover basis (budgeted price)
 * and on a margin basis (budgeted margin = budgeted price − standard cost; actual cost is taken as standard).
 * Revised budget quantity = total actual quantity shared in the budgeted mix; mix + quantity = volume.
 */
export function salesVariances(products) {
  const totalBq = sum(products.map((p) => p.bq));
  const totalAq = sum(products.map((p) => p.aq));
  if (!(totalBq > 0)) fail('The total budgeted quantity must be above zero');
  const rows = products.map(({ name, bq, bp, sc, aq, ap }) => {
    const rbq = (totalAq * bq) / totalBq;
    const bm = bp - sc;
    const price = (ap - bp) * aq;
    const on = (unit) => ({ volume: (aq - bq) * unit, mix: (aq - rbq) * unit, quantity: (rbq - bq) * unit });
    const turnover = { value: aq * ap - bq * bp, price, ...on(bp) };
    const margin = { price, ...on(bm) };
    margin.value = price + margin.volume;
    return { name, rbq, turnover, margin };
  });
  const total = (basis) => Object.fromEntries(VARIANCES.map((v) => [v, sum(rows.map((r) => r[basis][v]))]));
  return { rows, turnover: total('turnover'), margin: total('margin'), totalBq, totalAq };
}
