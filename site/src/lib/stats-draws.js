// Classical probability for a bag of balls, a deck of 52 cards and coins. Pure: no DOM access.
import { fail, sum } from '../core/kit.js';
import { clip } from './stats-summary.js';

export const MAX_COLOURS = 12;
export const MAX_BALLS = 1e6;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Odds "for : against" in lowest terms. */
export function oddsText(favourable, total) {
  const against = total - favourable, g = gcd(favourable, against);
  return `${favourable / g} : ${against / g}`;
}

// ---------- bag of balls ----------

/** "red 5, blue 3, green 2" as [{ name, key, count }]; a colour may use several words and the number may follow ":" or "=". */
export function parseBag(text) {
  const items = String(text).split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) fail('Enter the balls in the bag, for example "red 5, blue 3, green 2"');
  if (items.length > MAX_COLOURS) fail(`At most ${MAX_COLOURS} colours`);
  const bag = [];
  for (const item of items) {
    const m = /^(.+?)\s*[:=]?\s*(\d+)$/.exec(item), name = m && m[1].replace(/\s+/g, ' ');
    if (!m || !/\p{L}/u.test(name)) fail(`"${clip(item)}" is not a colour with a number of balls, for example "red 5"`);
    const count = Number(m[2]), key = name.toLowerCase();
    if (count > MAX_BALLS) fail(`At most ${MAX_BALLS} balls of one colour`);
    if (bag.some((b) => b.key === key)) fail(`"${clip(name)}" appears twice in the bag; give each colour one number`);
    bag.push({ name, key, count });
  }
  if (!sum(bag.map((b) => b.count))) fail('The bag is empty: at least one colour needs more than 0 balls');
  return bag;
}

/** The set of colour keys wanted at each draw: "red or blue", "not green", or for two draws "red then blue". */
export function parseBagEvent(text, bag, draws) {
  const t = String(text).trim().toLowerCase();
  if (!t) fail('Type the event, for example "red or blue" (for two draws "red then blue")');
  const parts = t.split(/\s+then\s+/);
  if (parts.length !== draws) fail(draws === 1 ? 'One draw takes a single event; set the number of draws to 2 to use "then"' : 'For two draws write two events joined by "then", for example "red then blue"');
  const keys = bag.map((b) => b.key);
  return parts.map((part) => {
    const colours = part.replace(/^not\s+/, '').split(/\s+or\s+/).map((c) => c.replace(/\s+/g, ' ').trim());
    for (const c of colours) {
      if (!keys.includes(c)) fail(`"${clip(c)}" is not in the bag (colours: ${bag.map((b) => b.name).join(', ')}). Join colours with "or", put "not" first to invert, and add a colour with 0 balls to ask about an impossible event.`);
    }
    return new Set(/^not\s+/.test(part) ? keys.filter((k) => !colours.includes(k)) : colours);
  });
}

/** Ordered outcomes (balls told apart) that satisfy the event, out of all outcomes of one or two draws. */
export function bagOutcomes(bag, sets, withReplacement) {
  const size = (keep) => sum(bag.filter((b) => keep(b.key)).map((b) => b.count)), all = size(() => true);
  if (sets.length === 1) return { favourable: size((k) => sets[0].has(k)), total: all };
  const [a, b] = sets, first = size((k) => a.has(k)), second = size((k) => b.has(k));
  if (withReplacement) return { favourable: first * second, total: all * all };
  if (all < 2) fail('Without replacement the bag needs at least 2 balls');
  return { favourable: first * second - size((k) => a.has(k) && b.has(k)), total: all * (all - 1) };
}

/** Every colour (one draw) or ordered pair of colours (two draws) with its number of outcomes and whether it is in the event. */
export function bagBreakdown(bag, sets, withReplacement) {
  if (sets.length === 1) return bag.map((x) => ({ label: x.name, ways: x.count, hit: sets[0].has(x.key) }));
  return bag.flatMap((x) => bag.map((y) => ({
    label: `${x.name} then ${y.name}`,
    ways: x.count * (withReplacement || x !== y ? y.count : Math.max(0, y.count - 1)),
    hit: sets[0].has(x.key) && sets[1].has(y.key),
  })));
}

// ---------- deck of cards ----------

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];
export const DECK_SIZE = RANKS.length * SUITS.length;

// Tests take the rank index (0 = ace … 12 = king) and the suit index (0 and 1 red, 2 and 3 black).
export const CARD_EVENTS = [
  ['face', 'Face card (J, Q, K)', (r) => r >= 10],
  ['king', 'King', (r) => r === 12],
  ['queen', 'Queen', (r) => r === 11],
  ['jack', 'Jack', (r) => r === 10],
  ['ace', 'Ace', (r) => r === 0],
  ['red', 'Red card', (r, s) => s < 2],
  ['black', 'Black card', (r, s) => s > 1],
  ['heart', 'Heart', (r, s) => s === 0],
  ['diamond', 'Diamond', (r, s) => s === 1],
  ['club', 'Club', (r, s) => s === 2],
  ['spade', 'Spade', (r, s) => s === 3],
  ['redking', 'Red king', (r, s) => r === 12 && s < 2],
  ['blackking', 'Black king', (r, s) => r === 12 && s > 1],
  ['redface', 'Red face card', (r, s) => r >= 10 && s < 2],
  ['jackhearts', 'Jack of hearts', (r, s) => r === 10 && s === 0],
  ['queendiamonds', 'Queen of diamonds', (r, s) => r === 11 && s === 1],
  ['number', 'Number card (2 to 10)', (r) => r >= 1 && r <= 9],
  ['prime', 'Prime-number card (2, 3, 5, 7)', (r) => [1, 2, 4, 6].includes(r)],
  ['seven', 'Card with the number 7', (r) => r === 6],
];

/** 1 where the card (rank row, suit column) is in the event, else 0. */
export const cardGrid = (test) => RANKS.map((_, r) => SUITS.map((__, s) => (test(r, s) ? 1 : 0)));

/** Ordered outcomes for one card, or for two cards that must both be in the event. */
export function deckOutcomes(hits, draws, withReplacement) {
  if (draws === 1) return { favourable: hits, total: DECK_SIZE };
  return withReplacement
    ? { favourable: hits * hits, total: DECK_SIZE ** 2 }
    : { favourable: hits * Math.max(0, hits - 1), total: DECK_SIZE * (DECK_SIZE - 1) };
}

// ---------- coins ----------

const choose = (n, k) => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};

const HEADS_RULES = { exactly: (j, k) => j === k, atleast: (j, k) => j >= k, atmost: (j, k) => j <= k };

/** For n coins, each number of heads j with C(n, j) ways and whether it satisfies "exactly / at least / at most k heads". */
export const coinBreakdown = (n, k, rule) => Array.from({ length: n + 1 }, (_, j) => ({ heads: j, ways: choose(n, j), hit: HEADS_RULES[rule](j, k) }));
