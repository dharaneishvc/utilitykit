// Trade credit and working capital estimation (cash discounts, operating-cycle method). Pure: no DOM access.

import { fail, sum } from '../core/kit.js';

/**
 * Cost of giving up a cash discount: terms disc/discDays, with the invoice paid on `payDay` instead.
 * `period` is the discount lost per rupee actually paid; nominal scales it linearly to a year, effective compounds it.
 * All three are percentages.
 */
export function tradeCredit({ disc, discDays, payDay, year }) {
  const span = payDay - discDays;
  const period = disc / (100 - disc);
  const effective = ((1 + period) ** (year / span) - 1) * 100;
  if (!Number.isFinite(effective)) fail('The cost is too large to calculate: check the discount and the number of days');
  return { span, period: period * 100, nominal: ((period * year) / span) * 100, effective };
}

/** Borrowing at bankRate % p.a. to pay the discounted amount on the discount day, instead of paying in full `span` days later. */
export function borrowToDiscount({ invoice, disc, span, year, bankRate }) {
  const discount = (invoice * disc) / 100;
  const paid = invoice - discount;
  const interest = (paid * bankRate * span) / (100 * year);
  return { discount, paid, interest, saving: discount - interest };
}

/**
 * Operating-cycle estimate of working capital: every item is its annual cost × days ÷ days in the year.
 * Work in progress holds all the material but only part of the labour and overhead; creditors are on material purchases.
 * Debtors are taken at cost of sales or at selling price (onSales). The safety margin is added only to a positive requirement.
 */
export function workingCapital({ units, price, rm, labour, overhead, rmDays, wipDays, wipMat, wipConv, fgDays, debtorDays, onSales, creditorDays, wageLag, ohLag, cash, year, safety }) {
  const material = units * rm;
  const wages = units * labour;
  const cashOverheads = units * overhead;
  const cost = material + wages + cashOverheads;
  const sales = units * price;
  const item = (name, basis, base, days) => ({ name, basis, base, days, amount: (base * days) / year });
  const assets = [
    item('Raw material stock', 'Annual raw material cost', material, rmDays),
    item('Work in progress', 'Material × completion + labour and overhead × completion', (material * wipMat + (wages + cashOverheads) * wipConv) / 100, wipDays),
    item('Finished goods', 'Annual cost of production', cost, fgDays),
    item('Debtors', onSales ? 'Annual sales' : 'Annual cost of sales', onSales ? sales : cost, debtorDays),
    { name: 'Cash balance', basis: 'Minimum cash to keep', base: null, days: null, amount: cash },
  ];
  const liabilities = [
    item('Creditors', 'Annual raw material purchases', material, creditorDays),
    item('Outstanding wages', 'Annual wages', wages, wageLag),
    item('Outstanding overheads', 'Annual cash overheads', cashOverheads, ohLag),
  ];
  const totalAssets = sum(assets.map((a) => a.amount));
  const totalLiabilities = sum(liabilities.map((l) => l.amount));
  const nwc = totalAssets - totalLiabilities;
  const grossCycle = rmDays + wipDays + fgDays + debtorDays;
  return {
    assets,
    liabilities,
    totalAssets,
    totalLiabilities,
    nwc,
    required: nwc > 0 ? nwc * (1 + safety / 100) : nwc,
    sales,
    cost,
    pctOfSales: (nwc / sales) * 100,
    grossCycle,
    netCycle: grossCycle - creditorDays,
  };
}
