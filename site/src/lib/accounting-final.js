// Pure helpers for the final accounts of a sole trader from a trial balance and year-end adjustments.
import { fail, round, sum } from '../core/kit.js';
import { cellNumber, parseLines } from './accounting-lines.js';

/** Trial-balance account types, each with the side on which its balance normally stands. */
export const TB_TYPES = {
  sales: 'Cr', 'sales-return': 'Dr', purchases: 'Dr', 'purchase-return': 'Cr', 'opening-stock': 'Dr',
  'direct-expense': 'Dr', 'indirect-expense': 'Dr', 'indirect-income': 'Cr',
  'fixed-asset': 'Dr', debtors: 'Dr', 'current-asset': 'Dr', provision: 'Cr',
  'current-liability': 'Cr', 'long-term-liability': 'Cr', capital: 'Cr', drawings: 'Dr',
};
const SIDES = { dr: 'Dr', debit: 'Dr', d: 'Dr', cr: 'Cr', credit: 'Cr', c: 'Cr' };

/** Lines "account, Dr or Cr, amount, type"; fails unless the types match their sides and debits equal credits. */
export function parseTrialBalance(text) {
  const rows = parseLines(text, { noun: 'account', shape: 'account, Dr or Cr, amount, type', cols: 4, min: 3, max: 80 }).map((cells, k) => {
    const label = `Account ${k + 1}`;
    const side = SIDES[cells[1].toLowerCase()];
    if (!side) fail(`${label}: the second column must be Dr or Cr`);
    const type = cells[3].toLowerCase().replace(/[\s_]+/g, '-');
    if (!(type in TB_TYPES)) fail(`${label}: type "${cells[3].slice(0, 30)}" is not one of ${Object.keys(TB_TYPES).join(', ')}`);
    if (TB_TYPES[type] !== side) fail(`${label}: "${cells[0].slice(0, 30)}" has type ${type}, which is a ${TB_TYPES[type] === 'Dr' ? 'debit' : 'credit'} item, but it is marked ${side}`);
    const amount = cellNumber(cells[2], `${label} amount`);
    if (amount < 0) fail(`${label}: enter the amount without a sign and use Dr or Cr for the side`);
    return { name: cells[0].slice(0, 40) || label, side, type, amount };
  });
  const dr = sum(rows.filter((r) => r.side === 'Dr').map((r) => r.amount));
  const cr = sum(rows.filter((r) => r.side === 'Cr').map((r) => r.amount));
  if (Math.abs(dr - cr) > 0.005) fail(`The trial balance does not agree: debits ₹${round(dr, 2)}, credits ₹${round(cr, 2)}; the ${dr > cr ? 'debit' : 'credit'} side is higher by ₹${round(Math.abs(dr - cr), 2)}`);
  return rows;
}

const TRADING = 'Trading A/c';
const PROFIT = 'Profit and loss A/c';
const LIABILITIES = 'Balance sheet: liabilities';
const ASSETS = 'Balance sheet: assets';

/**
 * Trading account, profit and loss account and balance sheet. Outstanding and prepaid expenses are treated as indirect
 * expenses; depreciation is a percentage of the fixed assets; the provision is a percentage of the debtors left after the
 * further bad debts, and any provision already in the trial balance is replaced by it.
 */
export function finalAccounts(rows, { closingStock, outstanding, prepaid, accrued, advance, deprPct, badDebts, pddPct, interestCapPct }) {
  const of = (...types) => rows.filter((r) => types.includes(r.type));
  const total = (...types) => sum(of(...types).map((r) => r.amount));
  const items = (type, sign = 1) => of(type).map((r) => [sign < 0 ? `Less: ${r.name}` : r.name, sign * r.amount]);
  const sumOf = (list) => sum(list.map(([, x]) => x));
  const debtors = total('debtors');
  if (badDebts > debtors) fail(`Further bad debts (₹${round(badDebts, 2)}) are more than the debtors (₹${round(debtors, 2)}); mark the debtors line with the type "debtors"`);

  const netSales = total('sales') - total('sales-return');
  const cogs = total('opening-stock') + total('purchases') - total('purchase-return') + total('direct-expense') - closingStock;
  const gross = netSales - cogs;
  const provision = ((debtors - badDebts) * pddPct) / 100;
  const interest = (total('capital') * interestCapPct) / 100;

  const income = [['Gross profit b/d', Math.max(gross, 0)], ...items('indirect-income'), ['Accrued income', accrued], ['Less: income received in advance', -advance]];
  const expenses = [
    ['Gross loss b/d', Math.max(-gross, 0)], ...items('indirect-expense'), ['Outstanding expenses', outstanding], ['Less: prepaid expenses', -prepaid],
    ['Depreciation', (total('fixed-asset') * deprPct) / 100], ['Further bad debts', badDebts],
    [total('provision') ? 'Provision for doubtful debts (new − old)' : 'Provision for doubtful debts', provision - total('provision')], ['Interest on capital', interest],
  ];
  const net = sumOf(income) - sumOf(expenses);

  const capitalLines = [['Capital at the start', total('capital')], [net >= 0 ? 'Add: net profit' : 'Less: net loss', net], ['Less: drawings', -total('drawings')], ['Add: interest on capital', interest]];
  const capital = sumOf(capitalLines);
  const liabilities = [...items('long-term-liability'), ...items('current-liability'), ['Outstanding expenses', outstanding], ['Income received in advance', advance]];
  const assets = [
    ...of('fixed-asset').map((r) => [deprPct ? `${r.name} (after depreciation)` : r.name, (r.amount * (100 - deprPct)) / 100]),
    ...items('debtors'), ['Less: further bad debts', -badDebts], ['Less: provision for doubtful debts', -provision],
    ...items('current-asset'), ['Closing stock', closingStock], ['Prepaid expenses', prepaid], ['Accrued income', accrued],
  ];

  const section = (statement, list) => list.filter(([, x]) => Math.abs(x) >= 0.005).map(([label, x]) => [statement, label, round(x, 2)]);
  const lines = [
    ...section(TRADING, [['Sales', total('sales')], ...items('sales-return', -1)]),
    [TRADING, 'Net sales', round(netSales, 2)],
    ...section(TRADING, [...items('opening-stock'), ...items('purchases'), ...items('purchase-return', -1), ...items('direct-expense'), ['Less: closing stock', -closingStock]]),
    [TRADING, 'Cost of goods sold', round(cogs, 2)],
    [TRADING, gross >= 0 ? 'Gross profit' : 'Gross loss', round(Math.abs(gross), 2)],
    ...section(PROFIT, income),
    [PROFIT, 'Total income', round(sumOf(income), 2)],
    ...section(PROFIT, expenses),
    [PROFIT, 'Total expenses', round(sumOf(expenses), 2)],
    [PROFIT, net >= 0 ? 'Net profit' : 'Net loss', round(Math.abs(net), 2)],
    ...section(LIABILITIES, capitalLines),
    [LIABILITIES, 'Capital at the end', round(capital, 2)],
    ...section(LIABILITIES, liabilities),
    [LIABILITIES, 'Total liabilities and capital', round(capital + sumOf(liabilities), 2)],
    ...section(ASSETS, assets),
    [ASSETS, 'Total assets', round(sumOf(assets), 2)],
  ];
  return { netSales, cogs, gross, net, capital, total: sumOf(assets), difference: capital + sumOf(liabilities) - sumOf(assets), provision, lines };
}
