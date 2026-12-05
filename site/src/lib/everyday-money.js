// Pure money helpers for everyday tools. Amounts are handled in paise (integers) to avoid float drift.
import { fail } from '../core/kit.js';

const AMOUNT = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?(?:\s*\+\s*\d[\d,]*(?:\.\d+)?)*)\s*(?:₹|rs\.?|inr|\/-)?\s*$/i;
const MAX_PAISE = 1e14; // ₹1 lakh crore per line

export const toPaiseNum = (x) => Math.round(x * 100);

/**
 * Parse "name amount" lines ("Asha 1200", "Ravi: ₹450.50", "Meera 200 + 350", "Kiran" = paid nothing).
 * Repeated names are added up (case-insensitive). Returns [{ name, paid }] with paid in paise.
 */
export function parseExpenses(text) {
  const people = new Map();
  const ls = String(text).split(/\r?\n/);
  ls.forEach((raw, i) => {
    const line = raw.trim();
    if (line.length > 300) fail(`Line ${i + 1} is too long (up to 300 characters per line)`);
    if (!line) return;
    const m = AMOUNT.exec(line);
    let name = (m ? line.slice(0, m.index) : line).replace(/[\s:=–—-]+$/, '').trim();
    if (!name) fail(`Line ${i + 1}: put a name before the amount, e.g. "Asha 1200"`);
    if (name.length > 60) name = name.slice(0, 60);
    let paid = 0;
    if (m) for (const part of m[1].split('+')) paid += toPaiseNum(Number(part.replace(/[,\s]/g, '')));
    if (!Number.isFinite(paid) || paid > MAX_PAISE) fail(`Line ${i + 1}: amount is too large`);
    const key = name.toLowerCase();
    const p = people.get(key) ?? { name, paid: 0 };
    p.paid += paid;
    people.set(key, p);
  });
  if (people.size > 200) fail('Up to 200 people');
  return [...people.values()];
}

/**
 * Equal split + settlement. Each person's share is total/n in paise; leftover paise go to the first people listed.
 * Transfers: exact matches first, then largest debtor pays largest creditor (at most n − 1 payments).
 */
export function settle(people) {
  const n = people.length;
  if (n < 2) fail('Add at least two people, one per line');
  const total = people.reduce((a, p) => a + p.paid, 0);
  if (total <= 0) fail('Enter what each person paid');
  const base = Math.floor(total / n);
  const extra = total - base * n;
  const rows = people.map((p, i) => {
    const share = base + (i < extra ? 1 : 0);
    return { name: p.name, paid: p.paid, share, balance: p.paid - share };
  });
  const debt = rows.filter((r) => r.balance < 0).map((r) => ({ name: r.name, amt: -r.balance }));
  const cred = rows.filter((r) => r.balance > 0).map((r) => ({ name: r.name, amt: r.balance }));
  const transfers = [];
  for (const d of debt) {
    const c = cred.find((x) => x.amt === d.amt);
    if (c) { transfers.push({ from: d.name, to: c.name, amount: d.amt }); c.amt = 0; d.amt = 0; }
  }
  for (;;) {
    const d = debt.filter((x) => x.amt > 0).sort((a, b) => b.amt - a.amt)[0];
    const c = cred.filter((x) => x.amt > 0).sort((a, b) => b.amt - a.amt)[0];
    if (!d || !c) break;
    const amt = Math.min(d.amt, c.amt);
    transfers.push({ from: d.name, to: c.name, amount: amt });
    d.amt -= amt;
    c.amt -= amt;
  }
  return { total, share: total / n, rows, transfers };
}

// ---- Indian currency denominations ----------------------------------------------------------
// Notes/coins currently issued by RBI; ₹2000 notes were withdrawn from circulation in 2023 but remain legal tender.
export const INR_NOTES = [2000, 500, 200, 100, 50, 20, 10];
export const INR_COINS = [20, 10, 5, 2, 1];

/** Greedy breakdown (optimal for the Indian denomination system). `denoms` = [[value, label]] sorted descending. */
export function breakdown(amount, denoms) {
  let left = Math.round(amount);
  const out = [];
  for (const [value, label] of denoms) {
    const count = Math.floor(left / value);
    if (count > 0) out.push({ value, label, count, total: count * value });
    left -= count * value;
  }
  return { parts: out, left, pieces: out.reduce((a, p) => a + p.count, 0) };
}

export function inrDenoms({ notes2000 = false, coins = true } = {}) {
  const list = INR_NOTES.filter((v) => notes2000 || v !== 2000).map((v) => [v, `₹${v} note`]);
  if (coins) for (const v of INR_COINS) list.push([v, `₹${v} coin`]);
  // When both a note and a coin exist (₹20, ₹10), prefer the note; the coin then never gets used, so drop it.
  const seen = new Set();
  return list.filter(([v]) => (seen.has(v) ? false : seen.add(v))).sort((a, b) => b[0] - a[0]);
}

// ---- interest between friends ---------------------------------------------------------------
/** Monthly rate (fraction) from a user rate. 'pm' and 'rs100' (₹ per ₹100 per month) are the same thing. */
export function monthlyRate(rate, unit) {
  if (unit === 'pa') return rate / 100 / 12;
  return rate / 100;
}

/** Interest on `p` for `months` + `days` (30-day months). type: 'simple' or 'compound' (monthly rests). */
export function friendLoan(p, rate, unit, months, days, type) {
  const r = monthlyRate(rate, unit);
  const t = months + days / 30;
  const total = type === 'compound' ? p * (1 + r) ** months * (1 + r * (days / 30)) : p * (1 + r * t);
  return { r, t, interest: total - p, total };
}

// ---- shagun ---------------------------------------------------------------------------------
/** Round `amount` up to a multiple of `step` (0 = no rounding) and add ₹1 if requested. */
export function shagun(amount, step, addOne) {
  const base = step > 0 ? Math.ceil(amount / step) * step : Math.round(amount);
  return base + (addOne ? 1 : 0);
}
