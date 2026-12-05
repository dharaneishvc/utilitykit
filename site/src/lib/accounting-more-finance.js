// Corporate finance helpers: cash budget, working capital, trade credit, DuPont and project risk. Pure: no DOM access.

import { round } from '../core/kit.js';

const r2 = (x) => round(x, 2);

/**
 * Month-by-month cash budget with collection and payment lags and a borrowing step.
 * months: [{ label, sales, purchases, wages, overheads, otherIn, otherOut }];
 * collect = [c0, c1, c2] and pay = [p0, p1, p2] are fractions received or paid in the month, one month later and two months later;
 * prev holds the two months before the first ([earlier, later]) and the overheads of the month before it.
 */
export function cashBudget({ opening, minCash, months, cashShare, collect, pay, overheadLag, prev, rate, step }) {
  const sales = [...prev.sales, ...months.map((m) => m.sales)];
  const purchases = [...prev.purchases, ...months.map((m) => m.purchases)];
  const overheads = [prev.overheads, ...months.map((m) => m.overheads)];
  let cash = opening;
  let loan = 0;
  return months.map((m, t) => {
    const i = t + 2;
    const collections = r2(cashShare * sales[i] + (1 - cashShare) * collect.reduce((a, c, k) => a + c * sales[i - k], 0));
    const purchasesPaid = r2(pay.reduce((a, p, k) => a + p * purchases[i - k], 0));
    const overheadsPaid = overheadLag ? overheads[t] : m.overheads;
    const receipts = r2(collections + m.otherIn);
    const payments = r2(purchasesPaid + m.wages + overheadsPaid + m.otherOut);
    const interest = r2((loan * rate) / 1200);
    const before = r2(cash + receipts - payments - interest);
    const short = before < minCash - 1e-9;
    let change = 0;
    if (short) change = Math.ceil((minCash - before) / step - 1e-9) * step;
    else if (loan > 0) change = -Math.min(loan, Math.floor((before - minCash) / step + 1e-9) * step);
    const row = { label: m.label, opening: cash, collections, otherIn: m.otherIn, receipts, purchasesPaid, wages: m.wages, overheadsPaid, otherOut: m.otherOut, payments, interest, before, short, change };
    cash = r2(before + change);
    loan = r2(loan + change);
    return { ...row, cash, loan };
  });
}
