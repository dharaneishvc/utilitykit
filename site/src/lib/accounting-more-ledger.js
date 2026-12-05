// Journal entries, ledger accounts and the trial balance. Pure: no DOM access.

import { fail, round, sum } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { fmt } from '../core/format.js';

const SIDES = { dr: 'Dr', debit: 'Dr', cr: 'Cr', credit: 'Cr' };
const TOL = 0.005;
export const MAX_JOURNAL_LINES = 400;
export const MAX_OPENINGS = 100;
const MAX_NAME = 60;

const sideOf = (s) => SIDES[String(s).trim().toLowerCase().replace(/\.$/, '')];
const money = (x) => fmt(x, 'money');

/** Split on the first n − 1 separators (comma, tab, semicolon, bar); the last field keeps the rest. */
export function fields(line, n) {
  const parts = [];
  let rest = line;
  while (parts.length < n - 1) {
    const i = rest.search(/[,\t;|]/);
    if (i < 0) break;
    parts.push(rest.slice(0, i).trim());
    rest = rest.slice(i + 1);
  }
  parts.push(rest.trim());
  return parts;
}

/** Account name as shown; fails when it is too long. */
function accountName(text, where) {
  const name = text.replace(/\s+/g, ' ').trim();
  if (name.length > MAX_NAME) fail(`${where}: account names can have at most ${MAX_NAME} characters`);
  return name;
}

/** Case, spacing and a trailing "A/c" or "account" do not make a different account. */
export function accountKey(name) {
  const key = name.toLowerCase().replace(/\s+/g, ' ').replace(/\s*(?:a\/c\.?|account)$/, '').trim();
  return key || name.toLowerCase();
}

function amountOf(text, where) {
  const n = parseNumber(String(text).replace(/[₹$€£]/g, ''));
  if (Number.isNaN(n)) fail(`${where}: "${String(text).slice(0, 20)}" is not a number`);
  if (!(n > 0)) fail(`${where}: the amount must be more than zero`);
  if (n > 1e13) fail(`${where}: the amount is too large`);
  return round(n, 2);
}

/**
 * Parse journal text: lines "Dr|Cr, account, amount[, narration]"; a blank line ends an entry.
 * Fails (naming the entry) when an entry's debits and credits differ.
 */
export function parseJournal(text) {
  const entries = [];
  let current = [];
  let count = 0;
  String(text ?? '').split(/\r?\n/).forEach((raw, k) => {
    const line = raw.trim();
    if (!line) {
      if (current.length) entries.push(current);
      current = [];
      return;
    }
    if (++count > MAX_JOURNAL_LINES) fail(`Enter at most ${MAX_JOURNAL_LINES} journal lines`);
    const where = `Line ${k + 1}`;
    const [s, name, amount, narration = ''] = fields(line, 4);
    const side = sideOf(s);
    if (!side || !name || amount === undefined) fail(`${where}: write "Dr, account, amount" or "Cr, account, amount" ("${line.slice(0, 40)}")`);
    if (/^\d{1,3}$/.test(amount) && /^\d{2,3}(?:,\d{2,3})*$/.test(narration)) fail(`${where}: commas separate the columns, so type the amount without commas (for example 100000 or 1L), not ${amount},${narration}`);
    current.push({ side, account: accountName(name, where), amount: amountOf(amount, where), narration: narration.slice(0, 100) });
  });
  if (current.length) entries.push(current);
  if (!entries.length) fail('Enter at least one journal entry');
  entries.forEach((entry, i) => {
    const [dr, cr] = ['Dr', 'Cr'].map((side) => round(sum(entry.filter((x) => x.side === side).map((x) => x.amount)), 2));
    if (Math.abs(dr - cr) > TOL) fail(`Entry ${i + 1} does not balance: debits ${money(dr)}, credits ${money(cr)} (difference ${money(Math.abs(dr - cr))})`);
  });
  return entries;
}

/** Opening balances, one per line: "account, Dr|Cr, amount" (the side may also come first). */
export function parseOpenings(text) {
  const out = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, k) => {
    const line = raw.trim();
    if (!line) return;
    if (out.length >= MAX_OPENINGS) fail(`Enter at most ${MAX_OPENINGS} opening balances`);
    const where = `Opening balance ${k + 1}`;
    const [a, b, c] = fields(line, 3);
    const accountFirst = Boolean(sideOf(b));
    const side = sideOf(accountFirst ? b : a);
    const name = accountFirst ? a : b;
    if (!side || !name || c === undefined) fail(`${where}: write "account, Dr, amount" or "account, Cr, amount"`);
    out.push({ side, account: accountName(name, where), amount: amountOf(c, where) });
  });
  return out;
}

const listNames = (names) => (names.length > 3 ? 'Various accounts' : names.join(', '));

/** Post openings and entries to ledger accounts, in order of first use. */
export function post(entries, openings = []) {
  const accounts = new Map();
  const get = (name) => {
    const key = accountKey(name);
    if (!accounts.has(key)) accounts.set(key, { name, key, rows: [], dr: 0, cr: 0, balance: 0 });
    return accounts.get(key);
  };
  for (const o of openings) get(o.account).rows.push({ entry: 0, side: o.side, amount: o.amount, other: 'Balance b/d', narration: '' });
  entries.forEach((entry, i) => {
    for (const line of entry) {
      const account = get(line.account);
      const others = [...new Set(entry.filter((x) => x.side !== line.side && accountKey(x.account) !== account.key).map((x) => get(x.account).name))];
      account.rows.push({ entry: i + 1, side: line.side, amount: line.amount, other: listNames(others), narration: line.narration });
    }
  });
  for (const a of accounts.values()) {
    a.dr = round(sum(a.rows.filter((r) => r.side === 'Dr').map((r) => r.amount)), 2);
    a.cr = round(sum(a.rows.filter((r) => r.side === 'Cr').map((r) => r.amount)), 2);
    a.balance = round(a.dr - a.cr, 2);
  }
  return [...accounts.values()];
}

/** Every account with a non-zero balance, with the debit and credit totals and their difference. */
export function trialBalance(accounts) {
  const rows = accounts.filter((a) => Math.abs(a.balance) > TOL).map((a) => ({ name: a.name, dr: Math.max(a.balance, 0), cr: Math.max(-a.balance, 0) }));
  const dr = round(sum(rows.map((r) => r.dr)), 2);
  const cr = round(sum(rows.map((r) => r.cr)), 2);
  return { rows, dr, cr, diff: round(dr - cr, 2), agrees: Math.abs(dr - cr) <= TOL };
}

export const balanceSide = (balance) => (balance > TOL ? 'Dr' : balance < -TOL ? 'Cr' : 'Nil');

/** Ledger account as table rows: each posting with a running balance, then the totals and closing balance. */
export function ledgerRows(account) {
  let balance = 0;
  const rows = account.rows.map((r) => {
    balance = round(balance + (r.side === 'Dr' ? r.amount : -r.amount), 2);
    return [account.name, r.entry ? String(r.entry) : 'Opening', r.other, r.narration, r.side === 'Dr' ? r.amount : '', r.side === 'Cr' ? r.amount : '', Math.abs(balance), balanceSide(balance)];
  });
  rows.push([account.name, '', 'Closing balance', '', account.dr, account.cr, Math.abs(account.balance), balanceSide(account.balance)]);
  return rows;
}

/** The account the user means: an exact match first, then a single partial match. */
export function findAccount(accounts, query) {
  const q = accountKey(String(query ?? '').replace(/\s+/g, ' ').trim());
  const list = accounts.map((a) => a.name).join(', ');
  if (!q) fail(`Type an account name to see its ledger. Accounts used: ${list}`);
  const exact = accounts.find((a) => a.key === q);
  if (exact) return exact;
  const partial = accounts.filter((a) => a.key.includes(q));
  if (partial.length === 1) return partial[0];
  fail(`${partial.length ? 'More than one account matches' : 'No account is named'} "${String(query).trim().slice(0, 40)}". Accounts used: ${list}`);
}
