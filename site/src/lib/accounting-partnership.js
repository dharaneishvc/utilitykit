// Pure helpers for partnership accounts: admission of a partner, retirement or death, dissolution.
import { fail, round, sum } from '../core/kit.js';
import { admission, fadd, fmul, fsub, fsum, fval, parseFrac, parseRatio, shares } from './accounting-core.js';
import { byName, cap, cellNumber, parseLines } from './accounting-lines.js';

const FIELD_LABEL = { ratio: 'ratio part', current: 'current account' };

/** Partner lines "name, <fields…>" (2–6 lines). The `ratio` field is an exact fraction, the other fields are numbers. */
export function parsePartners(text, fields) {
  const shape = ['name', ...fields.map((f) => FIELD_LABEL[f] || f)].join(', ');
  const people = parseLines(text, { noun: 'partner', shape, cols: fields.length + 1, min: 2, max: 6 }).map((cells, k) => {
    const label = `Partner ${k + 1}`;
    const p = { name: cells[0].slice(0, 30) || label };
    fields.forEach((f, i) => {
      const what = `${label} ${FIELD_LABEL[f] || f}`;
      p[f] = f === 'ratio' ? parseFrac(cells[i + 1], what) : cellNumber(cells[i + 1], what);
    });
    return p;
  });
  if (new Set(people.map((p) => p.name.toLowerCase())).size < people.length) fail('Give each partner a different name');
  if (!(fval(fsum(people.map((p) => p.ratio))) > 0)) fail('The ratio parts cannot all be zero');
  return people;
}

const partnerShares = (partners) => shares(partners.map((p) => p.ratio));

/** A typed ratio with exactly `count` parts. */
function ratioFor(text, label, count, who) {
  const parts = parseRatio(text, { label });
  if (parts.length !== count) fail(`${label} needs ${count} part${count > 1 ? 's' : ''}, one for each ${who}`);
  return parts;
}

// ---------- admission of a partner ----------

/** Journal lines [Dr|Cr, account, amount] that record the admission. */
function admissionJournal({ names, premium, newCapital, bookGoodwill, reserves, revaluation, shortfall, credit, diff }) {
  const lines = [];
  const dr = (account, amount) => amount > 0.005 && lines.push(['Dr', account, round(amount, 2)]);
  const cr = (account, amount) => amount > 0.005 && lines.push(['Cr', account, round(amount, 2)]);
  const OLD = "Old partners' capital A/cs (old ratio)";
  // A gain is credited to the old partners and a loss debited to them, in the old ratio.
  const shared = (amount, account) => {
    dr(amount > 0 ? account : OLD, Math.abs(amount));
    cr(amount > 0 ? OLD : account, Math.abs(amount));
  };
  dr('Bank A/c', newCapital + premium);
  cr("New partner's capital A/c", newCapital);
  cr('Premium for goodwill A/c', premium);
  shared(-bookGoodwill, 'Goodwill A/c');
  shared(reserves, reserves >= 0 ? 'General reserve and accumulated profits A/c' : 'Accumulated losses A/c');
  shared(revaluation, 'Revaluation A/c');
  dr('Premium for goodwill A/c', premium);
  dr("New partner's current A/c", shortfall);
  names.forEach((name, i) => cr(`${name}'s capital A/c`, credit[i]));
  diff?.forEach((d, i) => {
    dr(d > 0 ? 'Bank A/c' : `${names[i]}'s capital A/c`, Math.abs(d));
    cr(d > 0 ? `${names[i]}'s capital A/c` : 'Bank A/c', Math.abs(d));
  });
  return lines;
}

/**
 * Admission of a partner. Goodwill comes from (in this order) the hidden-goodwill test, the firm's goodwill, or the premium.
 * Reserves, revaluation and the write-off of book goodwill are shared in the old ratio; the new partner's share of goodwill
 * is credited to the old partners in the sacrificing ratio. With `adjust`, capitals are reset to the new profit ratio
 * on the basis of the new partner's capital.
 */
export function admit({ partners, newShare, sacrifice, premium, firmGoodwill, bookGoodwill, newCapital, reserves, revaluation, hidden, adjust }) {
  const n = partners.length;
  const parts = partners.map((p) => p.ratio);
  const g = parseFrac(newShare, "New partner's share");
  const weights = sacrifice.trim() ? ratioFor(sacrifice, 'Sacrificing ratio', n, 'old partner') : parts;
  const { old, sacrifice: sac, newShares } = admission(parts, g, weights);
  const before = partners.map((p, i) => p.capital + (reserves + revaluation - bookGoodwill) * fval(old[i]));
  const firmCapital = (newCapital * g[1]) / g[0];
  let brought = premium;
  let goodwill = firmGoodwill || (premium * g[1]) / g[0];
  if (hidden) {
    if (!(newCapital > 0)) fail("Hidden goodwill is worked out from the new partner's capital: enter it above zero");
    goodwill = Math.max(0, firmCapital - sum(before) - newCapital);
    brought = 0;
  }
  const share = (goodwill * g[0]) / g[1];
  if (brought > share + 0.005) fail(`The premium (₹${round(brought, 2)}) is more than the new partner's share of goodwill (₹${round(share, 2)}). Check the premium and the firm's goodwill.`);
  const credit = sac.map((x) => goodwill * fval(x));
  const after = before.map((b, i) => b + credit[i]);
  const out = { names: partners.map((p) => p.name), old, sacrifice: sac, newShares, goodwill, hiddenGoodwill: goodwill - bookGoodwill, share, brought, shortfall: share - brought, before, credit, after };
  if (adjust) {
    if (!(newCapital > 0)) fail("Adjusting capitals needs the new partner's capital above zero, because it fixes the capital of the firm");
    out.firmCapital = firmCapital;
    out.required = newShares.slice(0, n).map((x) => firmCapital * fval(x));
    out.diff = out.required.map((r, i) => r - after[i]);
  }
  out.journal = admissionJournal({ ...out, premium: brought, newCapital, bookGoodwill, reserves, revaluation });
  return out;
}

// ---------- retirement or death of a partner ----------

/**
 * Amount due to a retiring or deceased partner. The continuing partners gain the leaving partner's share in the ratio `gain`
 * (default: their old ratio), or `gain` is their new ratio when `gainIs` is 'new'. They bear his share of the firm's goodwill
 * in the gaining ratio; book goodwill is written off, and reserves, revaluation and the policy money are shared, in the old ratio.
 */
export function settleExit({ partners, leaving, event, gain, gainIs, firmGoodwill, bookGoodwill, reserves, revaluation, profitBasis, lastProfit, months, salesSoFar, salesLastYear, interestRate, jlp }) {
  const i = byName(partners, leaving);
  if (i < 0) fail(`"${String(leaving).trim().slice(0, 30)}" is not one of the partners (${partners.map((x) => x.name).join(', ')})`);
  if (event === 'retirement' && jlp > 0) fail('A joint life policy pays out on death: choose the death event or clear the policy amount');
  const old = partnerShares(partners);
  const restOld = old.filter((_, k) => k !== i);
  const asNew = gainIs === 'new' && gain.trim();
  const given = gain.trim() ? ratioFor(gain, asNew ? 'New ratio' : 'Gaining ratio', restOld.length, 'continuing partner') : restOld;
  if (!(fval(fsum(given)) > 0)) fail("Enter the ratio in which the continuing partners take over the leaving partner's share");
  const split = shares(given);
  const newShares = asNew ? split : restOld.map((x, k) => fadd(x, fmul(old[i], split[k])));
  const gains = newShares.map((x, k) => fsub(x, restOld[k]));
  const out = partners[i];
  const L = fval(old[i]);

  let profit = 0;
  if (profitBasis === 'time') profit = lastProfit * (months / 12) * L;
  if (profitBasis === 'sales') {
    if (salesSoFar == null || !(salesLastYear > 0)) fail("The sales basis needs the sales up to the date and last year's sales (above zero)");
    profit = lastProfit * (salesSoFar / salesLastYear) * L;
  }
  const account = [
    ['Capital', out.capital],
    ['Current account', out.current],
    ["Share of the firm's goodwill", firmGoodwill * L],
    ['Book goodwill written off', -bookGoodwill * L],
    ['Share of reserves and accumulated profits', reserves * L],
    ['Share of revaluation profit (loss)', revaluation * L],
    [`Share of profit to the date of ${event === 'death' ? 'death' : 'retirement'}`, profit],
    ['Interest on capital', (out.capital * interestRate * months) / 1200],
    ['Share of joint life policy', jlp * L],
    ['Less: drawings', -out.drawings],
  ].map(([label, amount]) => [label, round(amount, 2)]);
  const due = round(sum(account.map(([, amount]) => amount)), 2);
  return {
    name: out.name, share: old[i], restNames: partners.filter((_, k) => k !== i).map((p) => p.name),
    gains, newShares, account, due,
    goodwillShare: firmGoodwill * L, burden: gains.map((x) => firmGoodwill * fval(x)),
  };
}

// ---------- dissolution of a firm ----------

function nonNegative(label, ...xs) {
  if (xs.some((x) => x < 0)) fail(`${label}: amounts cannot be negative`);
}

/** "name, book value, realised value" (assets) or "name, book value, amount paid" (liabilities) lines, 0–20 of them. */
export function parseBook(text, noun, last) {
  return parseLines(text, { noun, shape: `name, book value, ${last}`, cols: 3, min: 0 }).map((cells, k) => {
    const label = `${cap(noun)} ${k + 1}`;
    const item = { name: cells[0].slice(0, 30) || label, book: cellNumber(cells[1], `${label} book value`), value: cellNumber(cells[2], `${label} ${last}`) };
    nonNegative(label, item.book, item.value);
    return item;
  });
}

/** "asset name, value, partner" lines for assets that partners take over. */
export function parseTakeOver(text) {
  return parseLines(text, { noun: 'take-over', shape: 'asset name, value, partner', cols: 3, min: 0 }).map((cells, k) => {
    const value = cellNumber(cells[1], `Take-over ${k + 1} value`);
    nonNegative(`Take-over ${k + 1}`, value);
    return { name: cells[0], value, partner: cells[2] };
  });
}

/**
 * Realisation account and final settlement. Assets and liabilities are transferred at book value; liabilities are paid at
 * the amount given; assets are sold for the value given unless a partner takes them over. A partner's loan is repaid
 * before his capital, and a partner whose capital is overdrawn brings in the shortfall.
 */
export function dissolve({ partners, assets, liabilities, takeOver, cash, expenses, expensesBy, reserves }) {
  const sh = partnerShares(partners).map(fval);
  const who = expensesBy.trim();
  const firmPays = !who || who.toLowerCase() === 'firm';
  const payer = firmPays ? -1 : byName(partners, who);
  if (!firmPays && payer < 0) fail(`Expenses paid by "${who.slice(0, 30)}": enter "firm" or the name of a partner`);
  const taken = new Map();
  for (const t of takeOver) {
    const a = byName(assets, t.name);
    const p = byName(partners, t.partner);
    if (a < 0) fail(`Assets taken over: "${t.name.slice(0, 30)}" is not in the assets list`);
    if (p < 0) fail(`Assets taken over: "${t.partner.slice(0, 30)}" is not one of the partners`);
    if (taken.has(a)) fail(`"${assets[a].name}" is taken over twice`);
    taken.set(a, { p, value: t.value });
  }
  const bookAssets = sum(assets.map((a) => a.book));
  const bookLiabilities = sum(liabilities.map((l) => l.book));
  const sold = sum(assets.map((a, k) => (taken.has(k) ? 0 : a.value)));
  const takenTotal = sum([...taken.values()].map((t) => t.value));
  const paid = sum(liabilities.map((l) => l.value));
  const debit = bookAssets + paid + expenses;
  const credit = bookLiabilities + sold + takenTotal;
  const profit = credit - debit;
  const lack = bookAssets + cash - (sum(partners.map((p) => p.capital + p.current + p.loan)) + reserves + bookLiabilities);
  if (Math.abs(lack) > 0.01) {
    const [more, less] = lack > 0 ? ['assets and cash', 'capital, loans, reserves and liabilities'] : ['capital, loans, reserves and liabilities', 'assets and cash'];
    fail(`The balance sheet does not balance: ${more} exceed ${less} by ₹${round(Math.abs(lack), 2)}. Check the figures, or put the difference in a current account or the reserves.`);
  }
  const settle = partners.map((p, k) => {
    const capital = p.capital + p.current + reserves * sh[k] + profit * sh[k] - sum([...taken.values()].filter((t) => t.p === k).map((t) => t.value)) + (payer === k ? expenses : 0);
    return { name: p.name, share: profit * sh[k], loan: p.loan, capital, cash: p.loan + capital };
  });
  const items = [
    ...assets.map((a, k) => {
      const got = taken.has(k) ? taken.get(k).value : a.value;
      return { name: a.name, kind: 'Asset', book: a.book, got, gain: got - a.book, by: taken.has(k) ? partners[taken.get(k).p].name : '' };
    }),
    ...liabilities.map((l) => ({ name: l.name, kind: 'Liability', book: l.book, got: l.value, gain: l.book - l.value, by: '' })),
  ];
  return { debit, credit, profit, items, settle, expenses, cashAvailable: cash + sold - paid - (payer < 0 ? expenses : 0), payer: payer < 0 ? 'firm' : partners[payer].name };
}
