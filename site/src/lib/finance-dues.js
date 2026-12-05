// Interest on overdue dues with part payments: simple or periodically compounded, on three day counts. Pure: no DOM access.
// Rate, rests, day count and appropriation all come from the caller; none is fixed here.

import { fail, parseDate, isoDate } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { fmt } from '../core/format.js';
import { addMonths, daysBetween } from './finance-dates.js';

export const MAX_PAYMENTS = 60;
export const MAX_EVENTS = 200;
const REST_MONTHS = { monthly: 1, quarterly: 3, yearly: 12 };

// 30E/360: every month has 30 days, so a 31st counts as the 30th.
const days360 = (a, b) => 360 * (b.getUTCFullYear() - a.getUTCFullYear()) + 30 * (b.getUTCMonth() - a.getUTCMonth())
  + Math.min(b.getUTCDate(), 30) - Math.min(a.getUTCDate(), 30);
const COUNTS = { 365: [daysBetween, 365], 360: [daysBetween, 360], 30360: [days360, 360] };

/** Parse "YYYY-MM-DD, amount" lines into payments sorted by date. A blank text means no payments. */
export function parsePayments(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (lines.length > MAX_PAYMENTS) fail(`Enter at most ${MAX_PAYMENTS} part payments`);
  return lines.map((line, k) => {
    const m = /^(\d{4}-\d{2}-\d{2})[\s,;|]+(.+)$/.exec(line);
    if (!m) fail(`Payment ${k + 1}: use "YYYY-MM-DD, amount" (for example "2025-09-30, 20000")`);
    const amount = parseNumber(m[2]);
    if (!(amount > 0)) fail(`Payment ${k + 1}: the amount must be a number above 0`);
    return { date: parseDate(m[1], `Payment ${k + 1}`), amount, line: k + 1 };
  }).sort((a, b) => a.date - b.date);
}

// Unpaid interest is split into K (already added to the interest-bearing base) and A (accrued since the last rest).
// Interest first clears the oldest interest, K then A, before touching principal; principal first reverses that.
function apply({ amount, line, date }, st, appropriation) {
  const due = st.P + st.K + st.A;
  if (amount > due + 0.005) fail(`Payment ${line} (${fmt(amount, 'money')} on ${isoDate(date)}) is more than the ${fmt(due, 'money')} due that day`);
  let left = amount;
  let toInterest = 0;
  let toPrincipal = 0;
  for (const key of appropriation === 'principal' ? ['P', 'K', 'A'] : ['K', 'A', 'P']) {
    const take = Math.min(left, st[key]);
    st[key] -= take;
    left -= take;
    if (key === 'P') toPrincipal += take;
    else toInterest += take;
  }
  return { toInterest, toPrincipal };
}

/**
 * Walk from the due date to the end date, splitting at every part payment and every rest (compounding date).
 * Returns the step-by-step rows [date, event, days, interest accrued, payment, to interest, to principal, principal, interest due]
 * and the totals at the end date.
 */
export function duesSchedule({ principal, rate, from, to, basis, daycount, payments, appropriation }) {
  if (to < from) fail('The end date is before the due date');
  const [count, yearDays] = COUNTS[daycount];
  const events = [{ date: from, kind: 'Start', rank: 0 }];
  const step = REST_MONTHS[basis];
  if (step) {
    for (let k = 1; ; k++) {
      const date = addMonths(from, k * step);
      if (date >= to) break;
      if (events.length > MAX_EVENTS) fail(`The period has more than ${MAX_EVENTS} compounding dates: choose quarterly or yearly rests or a shorter period`);
      events.push({ date, kind: 'Compounding', rank: 1 });
    }
  }
  for (const p of payments) {
    if (p.date < from) fail(`Payment ${p.line} (${isoDate(p.date)}) is before the due date`);
    if (p.date > to) fail(`Payment ${p.line} (${isoDate(p.date)}) is after the end date: remove it or move the end date`);
    events.push({ ...p, kind: 'Payment', rank: 2 });
  }
  events.push({ date: to, kind: 'End', rank: 3 });
  events.sort((a, b) => a.date - b.date || a.rank - b.rank);

  const st = { P: principal, K: 0, A: 0 };
  let last = from;
  let interest = 0;
  let paid = 0;
  const rows = events.map((e) => {
    const days = count(last, e.date);
    const accrued = ((st.P + st.K) * rate * days) / (100 * yearDays);
    st.A += accrued;
    interest += accrued;
    let split = { toInterest: 0, toPrincipal: 0 };
    if (e.kind === 'Compounding') {
      st.K += st.A;
      st.A = 0;
    } else if (e.kind === 'Payment') {
      split = apply(e, st, appropriation);
      paid += e.amount;
    }
    last = e.date;
    return [isoDate(e.date), e.kind, days, accrued, e.amount ?? 0, split.toInterest, split.toPrincipal, st.P, st.K + st.A];
  });
  const unpaid = st.K + st.A;
  return { rows, interest, paid, principal: st.P, unpaid, total: st.P + unpaid, days: daysBetween(from, to) };
}
