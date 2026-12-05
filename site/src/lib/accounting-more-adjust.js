// Final-accounts adjustments: bad debts with provisions, and cash to accrual (bad-debts-provision, cash-to-accrual-adjustment). Pure: no DOM access.

import { fail, round } from '../core/kit.js';

const r2 = (x) => round(x, 2);

/**
 * Bad debts and the two provisions. The provision for doubtful debts is a percentage of debtors after further bad debts;
 * the provision for discount is a percentage of the good debtors left after that provision.
 */
export function badDebtsProvision({ debtors, badTb, badNew, badRecovered, oldPdd, pddPct, oldRdd, rddPct }) {
  if (badNew > debtors) fail('Further bad debts cannot be more than the debtors');
  const afterBad = r2(debtors - badNew);
  const pdd = r2((afterBad * pddPct) / 100);
  const rdd = r2(((afterBad - pdd) * rddPct) / 100);
  const bad = r2(badTb + badNew);
  return {
    afterBad,
    pdd,
    rdd,
    bad,
    pddChange: r2(pdd - oldPdd),
    rddChange: r2(rdd - oldRdd),
    charge: r2(bad + pdd - oldPdd - badRecovered + rdd - oldRdd),
    netDebtors: r2(afterBad - pdd - rdd),
  };
}

// An expense account is debited with its natural items; an income account is credited with them.
const TERMS = {
  expense: { title: 'Expense', cash: 'Cash paid during the year', out: 'Outstanding expense', pre: 'Prepaid expense', transfer: 'Profit and loss account', natural: 'To', contra: 'By', income: false },
  income: { title: 'Income', cash: 'Cash received during the year', out: 'Accrued income', pre: 'Income received in advance', transfer: 'Profit and loss account', natural: 'By', contra: 'To', income: true },
  subs: { title: 'Subscription income', cash: 'Subscriptions received during the year', out: 'Subscriptions in arrears', pre: 'Subscriptions received in advance', transfer: 'Income and expenditure account', natural: 'By', contra: 'To', income: true },
};

/**
 * Amount for the year and the working ledger account. out = outstanding expense / accrued income / arrears;
 * pre = prepaid expense / income received in advance / advance subscriptions.
 * Each side of the account is a list of [particulars, amount]; zero lines are left out, except the cash line and the balancing figure.
 */
export function accrualLedger({ kind, cash, openOut, closeOut, openPre, closePre }) {
  const t = TERMS[kind];
  const amount = r2(cash + closeOut - openOut - closePre + openPre);
  const live = (side, keep) => side.filter(([, x], i) => x !== 0 || i === keep);
  const natural = live([[`${t.natural} ${t.pre} (opening balance b/d)`, openPre], [`${t.natural} ${t.cash}`, cash], [`${t.natural} ${t.out} (closing balance c/d)`, closeOut]], 1);
  const contra = live([[`${t.contra} ${t.out} (opening balance b/d)`, openOut], [`${t.contra} ${t.pre} (closing balance c/d)`, closePre], [`${t.contra} ${t.transfer} (balancing figure)`, amount]], 2);
  return {
    title: t.title,
    amount,
    debit: kind === 'expense' ? natural : contra,
    credit: kind === 'expense' ? contra : natural,
    carried: [
      { label: `${t.out} at the end (${t.income ? 'current asset' : 'current liability'})`, value: closeOut },
      { label: `${t.pre} at the end (${t.income ? 'current liability' : 'current asset'})`, value: closePre },
    ],
  };
}
