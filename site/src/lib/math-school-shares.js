// Shares and dividends (ICSE Class 10): premium or discount, whole shares bought, investment with brokerage,
// annual dividend and rate of return, with an optional second share to compare. Pure: no DOM access.

import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { Frac } from './math-num.js';

const MAX_SHARES = 1e12;
// Whole rupees, paise when they are enough, otherwise up to four decimals so that the working multiplies out exactly.
const inr = (x) => `₹${Number.isInteger(x) ? fmt(x, 'int') : Math.abs(x * 100 - Math.round(x * 100)) < 1e-6 ? fmt(x, 'money') : fmt(round(x, 4))}`;
const pct = (x) => `${fmt(round(x, 2))}%`;
const exact = (x) => Frac.from(x);

/** Cost of one share with brokerage added on the market value, as an exact fraction. */
export const costOf = (mv, brk) => exact(mv).mul(exact(100).add(exact(brk))).div(exact(100));

/** Whole shares that `amount` buys at `cost` each, and the cash left over. */
export function buy(amount, cost) {
  const q = exact(amount).div(cost);
  const shares = q.n / q.d;
  if (shares > BigInt(MAX_SHARES)) fail('The amount is far more than the price of one share, which is too many shares for this tool');
  return { shares: Number(shares), left: exact(amount).sub(cost.mul(new Frac(shares))).toNumber() };
}

/**
 * find: 'invest' (shares held and rate known), 'shares' (amount invested known) or 'rate' (dividend received known).
 * second: { fv2, mv2, rate2 } for a share to compare, or null.
 */
export function shareCalc({ find, fv, mv, n, inv, rate, div, brk, second }) {
  const costF = costOf(mv, brk);
  const cost = costF.toNumber();
  const gap = exact(mv).sub(exact(fv)).toNumber();
  const steps = [];
  steps.push([
    'Premium or discount',
    gap > 0 ? `${inr(mv)} − ${inr(fv)} = ${inr(gap)} premium per share` : gap < 0 ? `${inr(fv)} − ${inr(mv)} = ${inr(-gap)} discount per share` : `Market value = face value = ${inr(fv)}, so the share is at par`,
  ]);
  if (brk > 0) steps.push(['Cost of one share', `${inr(mv)} + ${fmt(brk)}% brokerage (${inr(costF.sub(exact(mv)).toNumber())}) = ${inr(cost)}`]);

  let shares = n;
  let left = 0;
  if (find === 'shares' || (find === 'rate' && n == null && inv != null)) {
    if (inv == null) fail('Enter the amount invested');
    ({ shares, left } = buy(inv, costF));
    if (!shares) fail(`${inr(inv)} is less than the cost of one share (${inr(cost)})`);
    steps.push(['Shares bought', `${inr(inv)} ÷ ${inr(cost)} = ${fmt(round(inv / cost, 4))}, so ${fmt(shares)} whole shares${left > 0 ? ` and ${inr(left)} is left over` : ''}`]);
  } else if (shares == null) {
    fail(find === 'rate' ? 'Enter the number of shares held, or the amount invested' : 'Enter the number of shares held, or choose “Shares bought from the amount invested”');
  }
  const spent = costF.mul(exact(shares)).toNumber();
  steps.push(['Investment', `${fmt(shares)} × ${inr(cost)} = ${inr(spent)}`]);

  let annual = null;
  let dps = null;
  let rateOut = rate;
  if (find === 'rate') {
    if (div == null) fail('Enter the annual dividend received');
    annual = div;
    dps = div / shares;
    rateOut = (div / (shares * fv)) * 100;
    steps.push(['Dividend per share', `${inr(div)} ÷ ${fmt(shares)} = ${inr(dps)}`], ['Dividend rate', `${inr(dps)} ÷ ${inr(fv)} × 100 = ${pct(rateOut)}`]);
  } else if (rate != null) {
    dps = (fv * rate) / 100;
    annual = shares * dps;
    steps.push(['Dividend per share', `${fmt(rate)}% of ${inr(fv)} = ${inr(dps)}`], ['Annual dividend', `${fmt(shares)} × ${inr(dps)} = ${inr(annual)}`]);
  } else if (find === 'invest') {
    fail('Enter the dividend rate');
  }
  const ret = annual == null ? null : (annual / spent) * 100;
  if (ret != null) steps.push(['Rate of return', `${inr(annual)} ÷ ${inr(spent)} × 100 = ${pct(ret)}`]);

  const rows = [];
  if (find === 'invest') rows.push({ label: 'Annual dividend', value: annual, fmt: 'money', hint: `${fmt(shares)} shares × ${inr(dps)} per share` });
  if (find === 'shares') rows.push({ label: 'Shares bought', value: shares, fmt: 'int', hint: left > 0 ? `${inr(left)} is left over` : 'No money is left over' });
  if (find === 'rate') rows.push({ label: 'Dividend rate', value: round(rateOut, 4), fmt: 'pct', hint: `${inr(dps)} per share on a face value of ${inr(fv)}` });
  rows.push(gap === 0
    ? { label: 'Market value against face value', value: 'At par', hint: 'The two values are equal' }
    : { label: gap > 0 ? 'Premium per share' : 'Discount per share', value: Math.abs(gap), fmt: 'money', hint: gap > 0 ? 'Market value is above the face value' : 'Market value is below the face value' });
  if (brk > 0) rows.push({ label: 'Cost of one share with brokerage', value: cost, fmt: 'money', hint: `${fmt(brk)}% of the market value is added` });
  if (find !== 'shares') rows.push({ label: 'Shares held', value: shares, fmt: 'int' });
  rows.push({ label: 'Investment including brokerage', value: spent, fmt: 'money' });
  if (dps != null) rows.push({ label: 'Dividend per share', value: dps, fmt: 'money', hint: 'Dividend is paid on the face value, not the market value' });
  if (annual != null && find !== 'invest') rows.push({ label: 'Annual dividend', value: annual, fmt: 'money' });
  if (ret != null) rows.push({ label: 'Rate of return on the investment', value: round(ret, 4), fmt: 'pct', hint: 'Annual dividend ÷ investment × 100' });

  if (second) {
    const cost2F = costOf(second.mv2, brk);
    const money = find === 'shares' ? inv : spent;
    const b = buy(money, cost2F);
    if (!b.shares) fail(`${inr(money)} is less than the cost of one share of the second kind (${inr(cost2F.toNumber())})`);
    const income2 = (b.shares * second.fv2 * second.rate2) / 100;
    const ret2 = (second.fv2 * second.rate2) / cost2F.toNumber();
    steps.push(
      ['Second share: shares', `${inr(money)} ÷ ${inr(cost2F.toNumber())} = ${fmt(round(money / cost2F.toNumber(), 4))}, so ${fmt(b.shares)} whole shares${b.left > 0 ? ` and ${inr(b.left)} is left over` : ''}`],
      ['Second share: dividend', `${fmt(b.shares)} × ${fmt(second.rate2)}% of ${inr(second.fv2)} = ${inr(income2)}`],
    );
    rows.push({ label: 'Second share: shares bought with the same money', value: b.shares, fmt: 'int' }, { label: 'Second share: annual dividend', value: income2, fmt: 'money' }, { label: 'Second share: rate of return', value: round(ret2, 4), fmt: 'pct' });
    if (annual != null) {
      const change = income2 - annual;
      steps.push(['Change in income', `${inr(income2)} − ${inr(annual)} = ${inr(change)}`]);
      rows.push({ label: 'Change in annual income', value: change, fmt: 'money', hint: change > 0 ? 'The second share gives more income' : change < 0 ? 'The second share gives less income' : 'The income is the same' });
    }
    if (ret != null) rows.push({ label: 'Better rate of return', value: Math.abs(ret2 - ret) < 1e-9 ? 'Both are equal' : ret2 > ret ? 'The second share' : 'The first share', hint: `${pct(ret)} against ${pct(ret2)}` });
  }
  return { rows, table: { head: ['Step', 'Working'], rows: steps, caption: 'Working' } };
}
