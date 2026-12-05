// Classic dynamic-programming problems with their tables: matrix chain, coin change, LIS, rod cutting, subset sum. Pure: no DOM access.

import { fail, parseList } from '../core/kit.js';
import { parseInts } from './cs-parse.js';

/** Dimensions p0…pn of the n matrices Ai (pi−1 × pi). */
export const parseDims = (text) => parseInts(text, { label: 'Dimensions', min: 1, max: 10000, minCount: 2, maxCount: 16 });

/** Distinct coin values, smallest first. */
export function parseCoins(text) {
  const coins = parseInts(text, { label: 'Coins', min: 1, max: 1e6, maxCount: 10 }).sort((a, b) => a - b);
  if (coins.some((c, i) => c === coins[i - 1])) fail('Coins: every coin value must be different');
  return coins;
}

function numbers(text, { label, maxCount, min = -1e9, max = 1e9 }) {
  const xs = parseList(text, { label });
  if (xs.length > maxCount) fail(`${label}: enter at most ${maxCount} numbers`);
  if (xs.some((x) => x < min || x > max)) fail(`${label}: values must be between ${min} and ${max}`);
  return xs;
}
export const parseSequence = (text) => numbers(text, { label: 'Sequence', maxCount: 60 });
export const parsePrices = (text) => numbers(text, { label: 'Prices', maxCount: 40, min: 0 });
export const parseNumbers = (text) => parseInts(text, { label: 'Numbers', min: 1, max: 1e6, maxCount: 30 });

/** m[i][j] = fewest scalar multiplications for Ai…Aj, s[i][j] = the split k that achieves it (ties take the smallest k). */
export function matrixChain(p) {
  const n = p.length - 1;
  const grid = () => Array.from({ length: n + 1 }, () => Array(n + 1).fill(0));
  const [m, s] = [grid(), grid()];
  for (let len = 2; len <= n; len++) {
    for (let i = 1; i + len - 1 <= n; i++) {
      const j = i + len - 1;
      m[i][j] = Infinity;
      for (let k = i; k < j; k++) {
        const cost = m[i][k] + m[k + 1][j] + p[i - 1] * p[k] * p[j];
        if (cost < m[i][j]) [m[i][j], s[i][j]] = [cost, k];
      }
    }
  }
  const paren = (i, j) => (i === j ? `A${i}` : `(${paren(i, s[i][j])}${paren(s[i][j] + 1, j)})`);
  let leftToRight = 0;
  for (let k = 2; k <= n; k++) leftToRight += p[0] * p[k - 1] * p[k];
  let catalan = 1;
  for (let k = 1; k < n; k++) catalan = (catalan * 2 * (2 * k - 1)) / (k + 1);
  return { n, m, s, cost: m[1][n], order: paren(1, n), leftToRight, orders: catalan };
}

/** Fewest coins for every amount 0…amount (Infinity when impossible) and the last coin of one best way. */
export function coinsMin(coins, amount) {
  const min = Array(amount + 1).fill(Infinity);
  const last = Array(amount + 1).fill(0);
  min[0] = 0;
  for (let a = 1; a <= amount; a++) {
    for (const c of coins) {
      if (c <= a && min[a - c] + 1 < min[a]) [min[a], last[a]] = [min[a - c] + 1, c];
    }
  }
  const used = [];
  if (min[amount] < Infinity) for (let a = amount; a > 0; a -= last[a]) used.push(last[a]);
  return { min, last, used: used.sort((a, b) => b - a) };
}

/** Largest coin first; null when it gets stuck. */
export function greedyCoins(coins, amount) {
  const used = [];
  let left = amount;
  for (const c of [...coins].reverse()) {
    while (left >= c) {
      used.push(c);
      left -= c;
    }
  }
  return left === 0 ? used : null;
}

/** Number of combinations (order ignored) for every amount, after each coin in turn: stages[k][a] uses the first k + 1 coins. */
export function coinsWays(coins, amount) {
  const ways = Array(amount + 1).fill(0n);
  ways[0] = 1n;
  const stages = coins.map((c) => {
    for (let a = c; a <= amount; a++) ways[a] += ways[a - c];
    return [...ways];
  });
  return { ways, stages };
}

/** Strictly increasing subsequences: length ending at each index, predecessor, number of longest ones and one longest chain. */
export function lis(a) {
  const n = a.length;
  const len = Array(n).fill(1);
  const prev = Array(n).fill(-1);
  const count = Array(n).fill(1);
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (!(a[j] < a[i])) continue;
      if (len[j] + 1 > len[i]) [len[i], prev[i], count[i]] = [len[j] + 1, j, count[j]];
      else if (len[j] + 1 === len[i]) count[i] += count[j];
    }
  }
  const best = Math.max(...len);
  const chain = [];
  for (let i = len.indexOf(best); i >= 0; i = prev[i]) chain.unshift(i);
  return { len, prev, best, chain, total: len.reduce((t, l, i) => t + (l === best ? count[i] : 0), 0) };
}

/** r[i] = best revenue for a rod of length i, first[i] = length of the first piece (ties take the shortest piece). */
export function rodCutting(prices) {
  const n = prices.length;
  const r = Array(n + 1).fill(0);
  const first = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    r[i] = -Infinity;
    for (let k = 1; k <= i; k++) {
      if (prices[k - 1] + r[i - k] > r[i]) [r[i], first[i]] = [prices[k - 1] + r[i - k], k];
    }
  }
  const cuts = (i) => {
    const pieces = [];
    for (let rest = i; rest > 0; rest -= first[rest]) pieces.push(first[rest]);
    return pieces;
  };
  return { r, first, cuts };
}

/** Subset sum for every sum 0…target: number of subsets (by position) and the number whose turn first reached it. */
export function subsetSum(nums, target) {
  const count = Array(target + 1).fill(0);
  const first = Array(target + 1).fill(-1);
  count[0] = 1;
  nums.forEach((x, k) => {
    for (let s = target; s >= x; s--) {
      if (!count[s - x]) continue;
      if (!count[s]) first[s] = k;
      count[s] += count[s - x];
    }
  });
  const subset = [];
  if (count[target]) for (let s = target; s > 0; s -= nums[first[s]]) subset.unshift(nums[first[s]]);
  return { count, first, subset };
}
