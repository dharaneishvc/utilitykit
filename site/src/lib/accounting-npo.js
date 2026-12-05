// Pure helpers for not-for-profit accounts: receipts and payments to income and expenditure.
import { fail, sum } from '../core/kit.js';
import { cellNumber, parseLines } from './accounting-lines.js';

export const KINDS = { I: 'Income', E: 'Expenditure', S: 'Stock consumed', K: 'Capital receipt', P: 'Capital payment' };

/** Lines "item, kind, amount, opening, closing"; opening and closing default to 0. */
export function parseItems(text) {
  const lines = parseLines(text, { noun: 'item', shape: 'item, kind, amount, opening, closing', cols: 5, minCols: 3, max: 60 });
  return lines.map((cells, k) => {
    const label = `Item ${k + 1}`;
    const kind = cells[1].toUpperCase();
    if (!KINDS[kind]) fail(`${label}: kind must be I (income), E (expense), S (stock consumed), K (capital receipt) or P (capital payment)`);
    const [amount, opening, closing] = [cells[2], cells[3] ?? '0', cells[4] ?? '0'].map((c, i) => cellNumber(c, `${label} ${['amount', 'opening balance', 'closing balance'][i]}`));
    if (amount < 0) fail(`${label}: enter the amount from the receipts and payments account without a sign`);
    if (kind === 'S' && (opening < 0 || closing < 0)) fail(`${label}: opening and closing stock cannot be negative`);
    return { name: cells[0].slice(0, 40) || label, kind, amount, opening, closing };
  });
}

/**
 * Income and expenditure account from the receipts and payments. Income = received − opening + closing receivable;
 * expense = paid + closing − opening payable (advances and prepayments carried as negatives); stock consumed =
 * opening stock + purchases − closing stock. Capital receipts and payments stay out of the account.
 */
export function npoAccount({ items, assets, liabilities, capitalise }) {
  if (assets == null && liabilities != null) fail('Enter the total assets as well, or clear the liabilities');
  const rows = items.map((it) => {
    const capital = it.kind === 'K' || it.kind === 'P';
    const adjustment = capital ? 0 : it.kind === 'S' ? it.opening - it.closing : it.closing - it.opening;
    return { ...it, adjustment, account: capital ? null : it.amount + adjustment };
  });
  const total = (...kinds) => sum(rows.filter((r) => kinds.includes(r.kind)).map((r) => r.account));
  const income = total('I');
  const expenditure = total('E', 'S');
  const capitalReceipts = sum(rows.filter((r) => r.kind === 'K').map((r) => r.amount));
  const capitalPayments = sum(rows.filter((r) => r.kind === 'P').map((r) => r.amount));
  const surplus = income - expenditure;
  const opening = assets == null ? null : assets - (liabilities ?? 0);
  return {
    rows, income, expenditure, surplus, capitalReceipts, capitalPayments,
    openingFund: opening, closingFund: opening == null ? null : opening + surplus + (capitalise ? capitalReceipts : 0),
  };
}
