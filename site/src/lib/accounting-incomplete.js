// Pure helpers for accounts from incomplete records: total debtors and creditors accounts, and the net worth method.
import { fail, round } from '../core/kit.js';

const total = (lines) => lines.reduce((a, [, x]) => a + x, 0);

/**
 * Total debtors account (mode 'sales') or total creditors account (mode 'purchases'), with the credit sale or purchase
 * as the balancing figure. Returns the debit and credit sides as [label, amount] lists, the balancing figure and the total.
 */
export function controlAccount({ mode, opening, closing, cash, discount, returns, badDebts, bills, dishonoured }) {
  const debtors = mode === 'sales';
  const name = debtors ? 'Credit sales' : 'Credit purchases';
  // `own` is the side that holds the balancing figure, `opp` the opposite side.
  const own = debtors ? [['Balance b/d', opening], ['Bills receivable dishonoured', dishonoured]] : [['Balance b/d', opening]];
  const opp = debtors
    ? [['Cash received', cash], ['Discount allowed', discount], ['Sales returns', returns], ['Bad debts', badDebts], ['Bills receivable received', bills], ['Balance c/d', closing]]
    : [['Cash paid', cash], ['Discount received', discount], ['Purchase returns', returns], ['Bills payable accepted', bills], ['Balance c/d', closing]];
  const balancing = total(opp) - total(own);
  if (balancing < 0) fail(`${name} come out negative (−₹${round(-balancing, 2)}). Check the opening and closing balances and the other figures.`);
  const keep = (lines) => lines.filter(([label, x]) => x || label.startsWith('Balance'));
  const ownSide = [...keep(own), [`${name} (balancing figure)`, balancing]];
  const [left, right] = debtors ? [ownSide, keep(opp)] : [keep(opp), ownSide];
  return { name, balancing, left, right, total: total(left) };
}

/** Profit by the net worth method: increase in capital + drawings − capital introduced. */
export function netWorthProfit({ openCap, closeCap, drawings, introduced }) {
  const change = closeCap - openCap;
  return { change, profit: change + drawings - introduced };
}

/** The two sides of an account as table rows [debit item, amount, credit item, amount], ending with the totals. */
export function sideBySide({ left, right, total: sum }) {
  const cells = (side, i) => (side[i] ? [side[i][0], round(side[i][1], 2)] : ['', '']);
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [...cells(left, i), ...cells(right, i)]);
  return [...rows, ['Total', round(sum, 2), 'Total', round(sum, 2)]];
}
