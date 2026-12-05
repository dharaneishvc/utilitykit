// Expiry payoff of multi-leg option strategies (spreads, straddles, condors, covered calls). Pure: no DOM access.

import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

export const MAX_LEGS = 8;
const MAX_PRICE = 1e7;
const MAX_LOTS = 1e4;
const SIDES = new Map(Object.entries({ buy: 1, long: 1, b: 1, sell: -1, short: -1, s: -1 }));
const KINDS = new Map(Object.entries({ call: 'call', ce: 'call', c: 'call', put: 'put', pe: 'put', p: 'put', stock: 'stock', share: 'stock', future: 'stock', fut: 'stock' }));

/** Parse "buy|sell, call|put|stock, strike (stock: entry price), premium (stock: 0), lots" lines. Lots defaults to 1 and a stock leg may leave out the premium. */
export function parseLegs(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) fail('Enter at least one leg, for example "buy, call, 22000, 200, 1"');
  if (lines.length > MAX_LEGS) fail(`Enter at most ${MAX_LEGS} legs`);
  return lines.map((line, i) => {
    const where = `Leg ${i + 1}`;
    const [side, kind = '', ...nums] = line.split(/[\s,;|]+/);
    const sign = SIDES.get(side.toLowerCase());
    const type = KINDS.get(kind.toLowerCase());
    if (!sign || !type) fail(`${where}: start with buy or sell, then call, put or stock ("${line.slice(0, 40)}")`);
    const stock = type === 'stock';
    if (nums.length < 1 || nums.length > 3) fail(`${where}: write ${sign > 0 ? 'buy' : 'sell'}, ${type}, ${stock ? 'entry price, 0' : 'strike, premium'}, lots`);
    const [strike, premium = stock ? 0 : NaN, lots = 1] = nums.map(parseNumber);
    if (!(strike > 0 && strike <= MAX_PRICE)) fail(`${where}: the ${stock ? 'entry price' : 'strike'} must be a number above 0 and at most ${MAX_PRICE}`);
    if (!(premium >= 0 && premium <= MAX_PRICE)) fail(`${where}: the premium must be a number from 0 to ${MAX_PRICE}`);
    if (stock && premium) fail(`${where}: a stock leg has no premium, so write 0 there ("buy, stock, ${strike}, 0, 1")`);
    if (!Number.isInteger(lots) || lots < 1 || lots > MAX_LOTS) fail(`${where}: lots must be a whole number from 1 to ${MAX_LOTS}`);
    return {
      sign, type, strike, lots, premium,
      name: `${sign > 0 ? 'Buy' : 'Sell'} ${stock ? `stock at ${strike}` : `${strike} ${type}`}${lots > 1 ? ` × ${lots}` : ''}`,
    };
  });
}

/** Profit or loss of one leg at expiry price `s`; `lot` is the units per lot. */
export function legPayoff(leg, s, lot) {
  const q = leg.sign * leg.lots * lot;
  if (leg.type === 'stock') return q * (s - leg.strike);
  return q * (Math.max(leg.type === 'call' ? s - leg.strike : leg.strike - s, 0) - leg.premium);
}

/**
 * Whole-strategy figures. The total is piecewise linear in the expiry price with kinks only at the option strikes, so the extremes
 * come from the price 0 and the strikes, and the slope above the top strike (calls and stock) says whether profit or loss is unlimited.
 */
export function strategy(legs, lot) {
  const pl = (s) => legs.reduce((a, leg) => a + legPayoff(leg, s, lot), 0);
  const points = [...new Set([0, ...legs.filter((l) => l.type !== 'stock').map((l) => l.strike)])].sort((a, b) => a - b);
  const raw = points.map(pl);
  const scale = Math.max(...raw.map(Math.abs));
  const values = raw.map((v) => (Math.abs(v) <= 1e-9 * scale ? 0 : v)); // rounding noise around zero is not a sign change
  const tail = legs.reduce((a, l) => a + (l.type === 'put' ? 0 : l.sign * l.lots * lot), 0);
  const breakEvens = [];
  const add = (x) => {
    if (!breakEvens.some((b) => Math.abs(b - x) <= 1e-9 * Math.max(1, x))) breakEvens.push(x);
  };
  if (scale > 0) {
    points.forEach((x, k) => {
      if (values[k] === 0) add(x);
      const next = points[k + 1];
      if (next !== undefined && values[k] * values[k + 1] < 0) add(x + (values[k] / (values[k] - values[k + 1])) * (next - x));
    });
    const last = points.length - 1;
    if (tail && values[last] * tail < 0) add(points[last] - values[last] / tail);
  }
  const netPremium = legs.reduce((a, l) => a + l.sign * l.lots * lot * l.premium, 0);
  return {
    pl, netPremium, breakEvens: breakEvens.sort((a, b) => a - b),
    maxProfit: tail > 0 ? Infinity : Math.max(...values),
    maxLoss: tail < 0 ? Infinity : Math.max(0, -Math.min(...values)),
  };
}
