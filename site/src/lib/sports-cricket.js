// Cricket arithmetic: overs notation, run rates, chase verdicts, batting and bowling figures. Pure: no DOM.

import { fail } from '../core/kit.js';
import { asciiDigits } from '../core/expr.js';

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Overs in cricket notation (9.2 = 9 overs and 2 balls) → balls. Errors start with `label` so the form can mark the field. */
export function parseOvers(text, label = 'Overs') {
  const m = /^(\d{1,5})(?:\.(\d))?$/.exec(asciiDigits(text).trim());
  if (!m) fail(`${label}: write overs as 9.2 (9 overs and 2 balls)`);
  const extra = Number(m[2] ?? 0);
  if (extra > 5) fail(`${label}: the digit after the point counts balls, so it must be 0 to 5 (an over has 6 balls)`);
  return Number(m[1]) * 6 + extra;
}

/** Balls → overs notation: 56 → "9.2". */
export const oversText = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;

export const runRate = (runs, balls) => (runs * 6) / balls;

/** Whole runs scored in `balls` balls at a steady `rate` runs per over. */
export const runsAtRate = (rate, balls) => Math.floor((rate * balls) / 6);

/** Outcome of a final total against a chase target (the first-innings total plus one). */
export function verdict(total, target) {
  if (total >= target) return 'Win';
  return total === target - 1 ? 'Tie' : `Lose by ${plural(target - 1 - total, 'run')}`;
}

/** Batting figures. `balls`, `fours` and `sixes` are null when unknown. */
export function batting({ inns, notouts, runs, balls, fours, sixes }) {
  const outs = inns - notouts;
  if (outs < 0) fail('Not outs cannot be more than the innings');
  const boundaries = (fours ?? 0) + (sixes ?? 0);
  const boundaryRuns = 4 * (fours ?? 0) + 6 * (sixes ?? 0);
  if (boundaryRuns > runs) fail('Fours and sixes add up to more runs than the total scored');
  if (balls != null && boundaries > balls) fail('Fours and sixes cannot be more than the balls faced');
  return {
    outs,
    average: outs ? runs / outs : null,
    strikeRate: balls ? (runs / balls) * 100 : null,
    perInnings: runs / inns,
    boundaryRuns,
    boundaryShare: runs ? boundaryRuns / runs : null,
    ballsPerBoundary: balls && boundaries ? balls / boundaries : null,
  };
}

/** Runs needed in the next innings for the average to reach `goal`: [if dismissed, if not out]; null when no average exists. */
export function runsForAverage({ runs, outs }, goal) {
  const need = (dismissals) => Math.max(0, Math.ceil(goal * dismissals - runs - 1e-9));
  return [need(outs + 1), outs ? need(outs) : null];
}

/** Bowling figures from balls bowled; `mdns` and `wkts` are counts. */
export function bowling({ balls, conc, wkts, mdns }) {
  if (mdns != null && mdns > Math.floor(balls / 6)) fail('Maidens cannot be more than the completed overs bowled');
  return {
    economy: runRate(conc, balls),
    average: wkts ? conc / wkts : null,
    strikeRate: wkts ? balls / wkts : null,
    maidenShare: mdns == null ? null : mdns / (balls / 6),
  };
}
