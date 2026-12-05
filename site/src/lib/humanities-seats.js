// Seat apportionment: highest-averages (divisor) and largest-remainder (quota) methods, with proportionality measures.

import { fail, round } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { plural } from './humanities-text.js';

export const MAX_PARTIES = 40;
const MAX_VOTES = 1e12;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
// Quotients are floats, so near-equal values count as a tie; ties go to the larger vote.
const same = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
const beats = (qa, va, qb, vb) => (same(qa, qb) ? va > vb : qa > qb);

// Priority of a party with `v` votes that already holds `s` seats.
const PRIORITY = {
  dhondt: (v, s) => v / (s + 1),
  'sainte-lague': (v, s) => v / (2 * s + 1),
  'modified-sl': (v, s) => v / (s === 0 ? 1.4 : 2 * s + 1),
  'huntington-hill': (v, s) => v / Math.sqrt(s * (s + 1)),
};
// Quota as a fraction [numerator, denominator]: Hare is V/S, Droop is ⌊V/(S+1)⌋ + 1.
const QUOTA = {
  hare: (votes, seats) => [votes, seats],
  droop: (votes, seats) => [Math.floor(votes / (seats + 1)) + 1, 1],
};

export const METHOD_NAMES = {
  dhondt: 'D’Hondt', 'sainte-lague': 'Sainte-Laguë', 'modified-sl': 'Modified Sainte-Laguë', hare: 'Hare (largest remainder)',
  droop: 'Droop (largest remainder)', 'huntington-hill': 'Huntington–Hill',
};

/** Parse lines "name, votes[, actual seats]" into [{ name, votes, actual }] (actual is null when not given). */
export function parseParties(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter one party per line as "name, votes".');
  if (lines.length > MAX_PARTIES) fail(`Enter at most ${MAX_PARTIES} parties, one per line.`);
  const parties = lines.map((line, i) => {
    const cells = line.split(/[,;\t]/).map((c) => c.trim());
    if (cells.length > 3) fail(`Line ${i + 1}: use "name, votes" or "name, votes, actual seats", and write numbers without commas.`);
    const [name, votes, actual] = cells.length === 1 ? [`Party ${i + 1}`, cells[0]] : cells;
    const v = parseNumber(votes);
    if (!(v >= 0 && v <= MAX_VOTES)) fail(`Line ${i + 1}: votes must be a number from 0 to ${MAX_VOTES}.`);
    const a = actual ? parseNumber(actual) : null;
    if (a != null && !(Number.isInteger(a) && a >= 0 && a <= 1e6)) fail(`Line ${i + 1}: actual seats must be a whole number.`);
    return { name: name || `Party ${i + 1}`, votes: v, actual: a };
  });
  if (parties.some((p) => p.actual != null) && parties.some((p) => p.actual == null)) fail('Give the actual seats for every party, or for none.');
  return parties;
}

/** Highest averages: each seat goes to the largest priority; `seeded` seats are given to every party first. */
function highestAverages(list, seats, priority, seeded) {
  const won = list.map(() => seeded);
  const lastQ = list.map(() => null);
  const next = (k) => priority(list[k].votes, won[k]);
  const best = () => list.reduce((b, p, k) => (b < 0 || beats(next(k), p.votes, next(b), list[b].votes) ? k : b), -1);
  const order = [];
  let final = null;
  for (let n = seeded * list.length; n < seats; n++) {
    const k = best();
    final = { k, q: next(k) };
    order.push(final);
    lastQ[k] = final.q;
    won[k]++;
  }
  const runner = best();
  const tied = final ? list.map((_, k) => k).filter((k) => k !== final.k && same(next(k), final.q)) : [];
  return { won, lastQ, order, final, tied, runner: { k: runner, q: next(runner) } };
}

/** Largest remainder: whole quotas first, then one extra seat each to the largest remainders. */
function largestRemainder(list, seats, quotaOf) {
  const [num, den] = quotaOf(sum(list.map((p) => p.votes)), seats);
  const exact = Number.isInteger(num) && list.every((p) => Number.isInteger(p.votes));
  const won = list.map((p) => Math.floor((p.votes * den) / num + (exact ? 0 : 1e-9)));
  const rem = list.map((p, k) => Math.max(0, p.votes * den - won[k] * num) / den);
  const left = seats - sum(won);
  if (left > list.length) fail('There are too few votes for this many seats under this quota. Use more votes or fewer seats.');
  const ranked = list.map((_, k) => k).sort((a, b) => (same(rem[a], rem[b]) ? list[b].votes - list[a].votes || a - b : rem[b] - rem[a]));
  const extra = ranked.slice(0, left);
  extra.forEach((k) => won[k]++);
  const contested = left > 0 && left < list.length && same(rem[ranked[left - 1]], rem[ranked[left]]);
  const tied = contested ? ranked.filter((k) => same(rem[k], rem[ranked[left - 1]])) : [];
  return { won, rem, quota: num / den, full: seats - left, extra, tied };
}

/**
 * Allocate `seats` among `parties` ([{ name, votes }]) by `method`, after removing parties below `threshold` % of all votes.
 * Returns the seats per party (in input order) and the working that explains them.
 */
export function apportion(parties, seats, method, threshold = 0) {
  const total = sum(parties.map((p) => p.votes));
  if (!(total > 0)) fail('The total number of votes must be greater than zero.');
  const qualifies = (p) => p.votes > 0 && (p.votes / total) * 100 >= threshold - 1e-9;
  const list = parties.map((p, i) => ({ ...p, i })).filter(qualifies);
  if (!list.length) fail(`No party reaches the ${threshold}% threshold.`);
  const out = {
    total, qualifying: sum(list.map((p) => p.votes)), below: parties.filter((p) => p.votes > 0 && !qualifies(p)).map((p) => p.name),
    seats: parties.map(() => 0), lastQ: parties.map(() => null), rem: parties.map(() => null),
  };
  const put = (key, values) => values.forEach((v, k) => { out[key][list[k].i] = v; });
  const names = (ks) => ks.map((k) => list[k].name);
  if (method in QUOTA) {
    if (method === 'droop' && list.some((p) => !Number.isInteger(p.votes))) fail('The Droop quota needs whole-number votes. Round the votes, or use Hare or a divisor method.');
    const r = largestRemainder(list, seats, QUOTA[method]);
    put('seats', r.won);
    put('rem', r.rem);
    return Object.assign(out, { quota: r.quota, full: r.full, byRemainder: names(r.extra), tied: names(r.tied) });
  }
  const seeded = method === 'huntington-hill' ? 1 : 0;
  if (seats < list.length * seeded) fail(`Huntington–Hill gives every qualifying party one seat, so it needs at least ${list.length} seats.`);
  const r = highestAverages(list, seats, PRIORITY[method], seeded);
  put('seats', r.won);
  put('lastQ', r.lastQ);
  return Object.assign(out, {
    order: names(r.order.map((o) => o.k)), lastWinning: r.final?.q ?? null, runnerUp: { name: list[r.runner.k].name, q: r.runner.q },
    tied: r.tied.length ? names([r.final.k, ...r.tied]) : [],
  });
}

/** Gallagher least-squares index from vote and seat shares in percent. */
export const gallagher = (voteShares, seatShares) => Math.sqrt(0.5 * sum(voteShares.map((v, i) => (v - seatShares[i]) ** 2)));

/** Laakso–Taagepera effective number of parties from shares that sum to 1. */
export const effectiveParties = (shares) => 1 / sum(shares.map((s) => s * s));

const ORDER_SHOWN = 30;
const orderText = (names) => names.slice(0, ORDER_SHOWN).map((n, i) => `${i + 1} ${n}`).join(', ') + (names.length > ORDER_SHOWN ? ` … (${names.length - ORDER_SHOWN} more)` : '');

/** Rows and table for the seat allocation tool. */
export function seatOutput({ parties, seats, method, threshold }) {
  const list = parseParties(parties);
  const r = apportion(list, seats, method, threshold);
  const quota = r.quota != null;
  const voteShare = list.map((p) => (p.votes / r.total) * 100);
  const seatShare = r.seats.map((s) => (s / seats) * 100);
  const actual = list[0].actual == null ? null : list.map((p) => p.actual);
  if (actual && !(sum(actual) > 0)) fail('The actual seats must add up to more than zero.');
  const actualShare = actual && actual.map((a) => (a / sum(actual)) * 100);
  const shares = (xs) => round(effectiveParties(xs.map((x) => x / 100)), 2);
  const tie = r.tied.length && `${r.tied.join(', ')} tie for the last seat${quota ? ' with equal remainders' : ` at quotient ${round(r.lastWinning, 2)}`}. The larger vote won it (then the order of your list); real laws may use a draw or another rule.`;
  const remainder = (i) => (quota ? r.rem[i] : r.lastQ[i]);
  return {
    rows: [
      { label: 'Seats won', value: list.map((p, i) => `${p.name} ${r.seats[i]}`).join(' · '), hint: METHOD_NAMES[method] },
      { label: 'Total valid votes', value: r.total },
      r.below.length > 0 && { label: 'Votes of qualifying parties', value: r.qualifying, hint: `Below the ${threshold}% threshold: ${r.below.join(', ')}` },
      ...(quota ? [
        { label: method === 'hare' ? 'Hare quota (votes ÷ seats)' : 'Droop quota (⌊votes ÷ (seats + 1)⌋ + 1)', value: round(r.quota, 2) },
        { label: 'Seats from whole quotas + from largest remainders', value: `${r.full} + ${seats - r.full}` },
        r.byRemainder.length > 0 && { label: 'Remainder seats went to', value: r.byRemainder.join(', ') },
      ] : [
        r.lastWinning != null && { label: 'Last winning quotient', value: round(r.lastWinning, 2) },
        { label: 'Runner-up quotient (the next seat)', value: round(r.runnerUp.q, 2), hint: r.runnerUp.name },
        r.order.length > 0 && { label: 'Order the seats were won', value: orderText(r.order), hint: method === 'huntington-hill' ? 'after one seat for each qualifying party' : undefined },
      ]),
      { label: 'Gallagher index (LSq)', value: round(gallagher(voteShare, seatShare), 2), fmt: 2, hint: 'Gap between vote % and seat %; 0 is perfectly proportional' },
      { label: 'Effective number of parties (votes)', value: shares(voteShare), fmt: 2 },
      { label: 'Effective number of parties (seats)', value: shares(seatShare), fmt: 2 },
      actual && { label: 'Gallagher index (actual seats)', value: round(gallagher(voteShare, actualShare), 2), fmt: 2 },
      actual && { label: 'Effective number of parties (actual seats)', value: shares(actualShare), fmt: 2 },
      tie && { label: 'Tie warning', value: tie },
    ],
    table: {
      caption: `${METHOD_NAMES[method]}, ${plural(seats, 'seat')}`,
      head: ['Party', 'Votes', 'Vote %', 'Seats', 'Seat %', 'Seat % − Vote %', 'Remainder or last quotient', ...(actual ? ['Actual seats'] : [])],
      rows: list.map((p, i) => [
        p.name, p.votes, round(voteShare[i], 2), r.seats[i], round(seatShare[i], 2), round(seatShare[i] - voteShare[i], 2),
        remainder(i) == null ? '—' : round(remainder(i), 2), ...(actual ? [actual[i]] : []),
      ]),
    },
  };
}
