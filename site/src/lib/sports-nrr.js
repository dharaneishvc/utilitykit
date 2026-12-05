// Net run rate: match parsing with the all-out rule, cumulative NRR, and the scenarios for the next match. Pure: no DOM.

import { fail, round } from '../core/kit.js';
import { asciiDigits } from '../core/expr.js';
import { parseOvers, runRate } from './sports-cricket.js';

export const MAX_MATCHES = 40;

const EPS = 1e-9;

/**
 * One match per line: "runs scored, overs faced, runs conceded, overs bowled" (a score may be written 176/6).
 * An overs value ending in "ao", or a score with ten wickets down (120/10), is an all-out innings and is credited
 * with the full quota of overs, as in the ICC playing conditions. Returns runs and balls for and against.
 */
export function parseMatches(text, quota) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Matches: enter one match per line');
  if (lines.length > MAX_MATCHES) fail(`Matches: enter at most ${MAX_MATCHES} matches`);
  return lines.map((line, i) => {
    const where = `Matches: line ${i + 1}`;
    const cells = asciiDigits(line).toLowerCase().replace(/all\s*out/g, 'ao').replace(/\s+ao\b/g, 'ao').split(/[\s,;]+/).filter(Boolean);
    if (cells.length !== 4) fail(`${where} needs 4 values: runs scored, overs faced, runs conceded, overs bowled`);
    const side = (scoreCell, oversCell) => {
      const score = /^(\d{1,5})(?:\/(\d{1,2}))?(ao)?$/.exec(scoreCell);
      if (!score) fail(`${where}: "${scoreCell}" is not a score (write 176 or 176/6)`);
      const allOut = Boolean(score[3]) || oversCell.endsWith('ao') || score[2] === '10';
      const typed = oversCell.replace(/ao$/, '');
      const balls = allOut && !typed ? 0 : parseOvers(typed, where);
      if (balls > quota * 6) fail(`${where}: ${typed} overs is more than the quota of ${quota}`);
      return [Number(score[1]), allOut ? quota * 6 : balls];
    };
    const [rf, bf] = side(cells[0], cells[1]);
    const [ra, bb] = side(cells[2], cells[3]);
    if (!bf || !bb) fail(`${where}: overs must be above 0 (leave out abandoned matches)`);
    return { rf, bf, ra, bb };
  });
}

const add = (a, b) => ({ rf: a.rf + b.rf, bf: a.bf + b.bf, ra: a.ra + b.ra, bb: a.bb + b.bb });

export const totals = (matches) => matches.reduce(add, { rf: 0, bf: 0, ra: 0, bb: 0 });

export const nrrOf = ({ rf, bf, ra, bb }) => runRate(rf, bf) - runRate(ra, bb);

/** Rows of [match, run rate for, run rate against, match NRR, cumulative NRR]. */
export function nrrRows(matches) {
  let sum = { rf: 0, bf: 0, ra: 0, bb: 0 };
  return matches.map((m, i) => {
    sum = add(sum, m);
    return [i + 1, runRate(m.rf, m.bf), runRate(m.ra, m.bb), nrrOf(m), nrrOf(sum)];
  });
}

/** A number with its sign and `dp` decimals: +0.733, −1.250, 0.000. */
export function signed(x, dp = 3) {
  const r = round(x, dp);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(dp)}`;
}

/** Batting first, scoring `s` in the full quota: the most runs the opposition may make for the NRR to stay at `goal` or better (may be negative). */
export function maxConceded(t, quota, s, goal) {
  return Math.floor((t.bb / 6 + quota) * ((t.rf + s) / (t.bf / 6 + quota) - goal) - t.ra + EPS);
}

/** Chasing `target` after the opposition made target − 1 in the full quota: the most balls the chase may take to keep the NRR at `goal` or better. */
export function maxChaseBalls(t, quota, target, goal) {
  const k = goal + (t.ra + target - 1) / (t.bb / 6 + quota);
  if (k <= 0) return Infinity;
  return Math.floor(((t.rf + target) / k - t.bf / 6) * 6 + EPS);
}
