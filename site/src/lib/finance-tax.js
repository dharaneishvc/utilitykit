// Tax arithmetic: slab-wise income tax with rebate, surcharge and cess; capital gains; GST credit set-off. Pure: no DOM access.
// Every rate, limit and threshold is an argument. No statutory figure is fixed here, because they change by year and rule.

import { fail, parseDate, round } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { addMonths, daysBetween, wholeMonths } from './finance-dates.js';

const OPEN = /^(?:above|over|rest|balance|remaining|onwards|inf|infinity|max|\*|∞)$/i;

// "amount, rate" lines. The amount may use the site's number syntax (7L, 1cr, 3,00,000) and the rate may end in %.
function parseLines(text, label, max, allowOpen) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (lines.length > max) fail(`${label}: enter at most ${max} lines`);
  let prev = 0;
  return lines.map((line, i) => {
    const where = `${label}, line ${i + 1}`;
    const m = /^(.*?)[\s,;:@=|]+([^\s,;:@=|]+)$/.exec(line);
    if (!m) fail(`${where}: use "amount, rate" (for example "700000, 5")`);
    const open = allowOpen && OPEN.test(m[1]);
    const limit = open ? Infinity : parseNumber(m[1]);
    const rate = parseNumber(m[2].replace(/%$/, ''));
    if (Number.isNaN(limit)) fail(`${where}: "${m[1].slice(0, 20)}" is not an amount`);
    if (!(rate >= 0 && rate <= 100)) fail(`${where}: the rate must be a number from 0 to 100`);
    if (!(limit > prev)) fail(`${where}: amounts must be above 0 and rise from one line to the next`);
    if (open && i < lines.length - 1) fail(`${label}: "above" can only be on the last line`);
    prev = limit;
    return { limit, rate };
  });
}

/** Slabs "up to amount, rate %"; the last line may be "above, rate". */
export const parseSlabs = (text, label = 'Slabs') => {
  const slabs = parseLines(text, label, 20, true);
  if (!slabs.length) fail(`${label}: enter at least one line such as "300000, 5"`);
  return slabs;
};

/** Surcharge tiers "income above amount, rate %"; blank means no surcharge. */
export const parseTiers = (text) => parseLines(text, 'Surcharge', 6, false);

/** Telescopic tax: each slab taxes only the part of `taxable` that falls inside it. */
export function slabTax(taxable, slabs) {
  let from = 0;
  const rows = slabs.map(({ limit, rate }) => {
    const amount = Math.max(0, Math.min(taxable, limit) - from);
    const row = { from, to: limit, amount, rate, tax: (amount * rate) / 100 };
    from = limit;
    return row;
  });
  return { rows, tax: rows.reduce((a, r) => a + r.tax, 0) };
}

// cfg: { slabs, rebateLimit, rebateMax, relief, tiers, cess } with null for "not used".
function calc(x, { slabs, rebateLimit = null, rebateMax = null, relief = true, tiers = [], cess = 0 }) {
  const gross = (y) => slabTax(y, slabs).tax;
  // Rebate up to the limit; just above it, marginal relief keeps the tax from rising faster than the income.
  const net = (y) => {
    const t = gross(y);
    if (rebateLimit == null) return { tax: t, rebate: 0, relief: 0 };
    if (y <= rebateLimit) {
      const rebate = Math.min(t, rebateMax ?? t);
      return { tax: t - rebate, rebate, relief: 0 };
    }
    if (!relief) return { tax: t, rebate: 0, relief: 0 };
    const tl = gross(rebateLimit);
    const capped = Math.min(t, tl - Math.min(tl, rebateMax ?? tl) + (y - rebateLimit));
    return { tax: capped, rebate: 0, relief: t - capped };
  };
  // Surcharge of the highest tier crossed; marginal relief keeps tax plus surcharge within what the tier threshold paid plus the extra income.
  const surcharge = (y) => {
    const tier = tiers.filter((t) => y > t.limit).at(-1);
    if (!tier) return { raw: 0, charged: 0 };
    const base = net(y).tax;
    const raw = (base * tier.rate) / 100;
    if (!relief) return { raw, charged: raw };
    const atLimit = net(tier.limit).tax + surcharge(tier.limit).charged;
    return { raw, charged: Math.max(0, Math.min(raw, atLimit + (y - tier.limit) - base)) };
  };
  const slab = slabTax(x, slabs);
  const after = net(x);
  const sur = surcharge(x);
  const base = after.tax + sur.charged;
  const cessAmount = (base * cess) / 100;
  return {
    rows: slab.rows, slabTax: slab.tax, rebate: after.rebate, rebateRelief: after.relief, surcharge: sur.charged,
    surchargeRelief: sur.raw - sur.charged, cess: cessAmount, total: base + cessAmount,
  };
}

/** Full tax on `taxable` income; fails when the slabs stop below the income. `set` names the slab set in messages. */
export function incomeTax(taxable, cfg, set = '') {
  const of = set && ` of ${set}`;
  if (cfg.rebateMax != null && cfg.rebateLimit == null) fail(`Enter the income limit for the rebate${of}, or clear the maximum rebate`);
  if (taxable > cfg.slabs.at(-1).limit) fail(`The income is above the last slab${of}: end the slabs with a line such as "above, 30"`);
  return calc(taxable, cfg);
}

/** Percentage of the next rupee of income that goes in tax, with relief, surcharge and cess; null when the slabs end before that rupee. */
export function marginalRate(taxable, cfg) {
  const step = Math.max(1, taxable * 1e-7); // a relative step keeps the difference clear of float noise on very large incomes
  if (taxable + step > cfg.slabs.at(-1).limit) return null;
  return ((calc(taxable + step, cfg).total - calc(taxable, cfg).total) * 100) / step;
}

/** Capital gain on a sale. Long-term when held for more than `ltMonths` months; indexation only applies to a long-term gain. */
export function capitalGain(v) {
  const a = parseDate(v.buyDate, 'Purchase date');
  const b = parseDate(v.saleDate, 'Sale date');
  if (b < a) fail('The sale date is before the purchase date');
  const months = wholeMonths(a, b);
  const long = b > addMonths(a, v.ltMonths);
  const indexed = long && v.index;
  const cost = indexed ? (v.buyPrice * v.ciiSale) / v.ciiBuy : v.buyPrice;
  const improvement = indexed && v.ciiImprove != null ? (v.improve * v.ciiSale) / v.ciiImprove : v.improve;
  const gain = v.salePrice - v.expenses - cost - improvement;
  const taxable = Math.max(0, gain - v.exemption);
  const rate = long ? v.ltRate : v.stRate;
  const tax = (taxable * rate) / 100;
  const cess = (tax * v.cess) / 100;
  return {
    months, days: daysBetween(addMonths(a, months), b), long, indexed, cost, improvement, gain, taxable, rate, tax, cess,
    total: tax + cess, net: v.salePrice - v.expenses - tax - cess,
  };
}

/**
 * Set input credit against output tax by head; both arguments are { cgst, sgst, igst }.
 * IGST credit clears IGST first, then CGST and SGST in any order and proportion, and is used up before CGST or SGST credit is touched.
 * CGST and SGST credit clear their own head, then IGST, and never each other.
 * `split` shares the IGST credit between CGST and SGST: 'cgst' (CGST first), 'sgst' (SGST first) or 'least' (cover what each head's own
 * credit cannot, then the rest), which leaves the least cash to pay.
 * Returns the steps that used some credit, the cash left to pay by head and the credit carried forward by head.
 */
export function gstSetOff(output, credit, split = 'cgst') {
  const paise = (heads) => Object.fromEntries(Object.entries(heads).map(([head, x]) => [head, round(x, 2)]));
  const due = paise(output);
  const left = paise(credit);
  const steps = [];
  const use = (from, to, cap = Infinity) => {
    const used = round(Math.max(0, Math.min(left[from], due[to], cap)), 2);
    left[from] = round(left[from] - used, 2);
    due[to] = round(due[to] - used, 2);
    if (used > 0) steps.push({ credit: from, against: to, used, dueLeft: due[to], creditLeft: left[from] });
  };
  const heads = split === 'sgst' ? ['sgst', 'cgst'] : ['cgst', 'sgst'];
  use('igst', 'igst');
  if (split === 'least') heads.forEach((head) => use('igst', head, due[head] - left[head]));
  heads.forEach((head) => use('igst', head));
  for (const [from, to] of [['cgst', 'cgst'], ['cgst', 'igst'], ['sgst', 'sgst'], ['sgst', 'igst']]) use(from, to);
  return { steps, cash: due, carried: left };
}
