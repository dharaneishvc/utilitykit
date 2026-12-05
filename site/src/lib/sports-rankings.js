// League standings from match results, and Elo ratings. Pure: no DOM.

import { fail } from '../core/kit.js';
import { asciiDigits } from '../core/expr.js';

export const MAX_RESULTS = 400;
export const MAX_TABLE_TEAMS = 40;
export const MAX_GAMES = 60;

const SCORE_LINE = /^(.+?)\s+(\p{Nd}{1,5})\s*[-–—:]\s*(\p{Nd}{1,5})\s+(.+)$/u;
const SCORE_CELL = /^\p{Nd}{1,5}$/u;

const tidy = (name) => name.normalize('NFC').replace(/\s+/g, ' ').trim();
const same = (name) => tidy(name).toLowerCase();

/** Lines "Home 2-1 Away" or "Home, 2, 1, Away" (also "–" and ":" between the scores) → [{ home, away, hg, ag }]. */
export function parseResults(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Results: enter one match per line, like Lions 2-1 Tigers');
  if (lines.length > MAX_RESULTS) fail(`Results: enter at most ${MAX_RESULTS} matches`);
  return lines.map((line, i) => {
    const where = `Results: line ${i + 1}`;
    const cells = line.split(',').map((c) => c.trim());
    const found = cells.length === 4 && SCORE_CELL.test(cells[1]) && SCORE_CELL.test(cells[2]) ? cells : SCORE_LINE.exec(line)?.slice(1);
    if (!found) fail(`${where}: write "Home 2-1 Away" or "Home, 2, 1, Away" (got "${line.slice(0, 40)}")`);
    const [home, hg, ag, away] = [tidy(found[0]), Number(asciiDigits(found[1])), Number(asciiDigits(found[2])), tidy(found[3])];
    if (!home || !away) fail(`${where}: both team names are needed`);
    if (same(home) === same(away)) fail(`${where}: ${home} cannot play itself`);
    return { home, away, hg, ag };
  });
}

// What a tie-break choice compares after points, in order.
const AFTER_POINTS = { gd: ['gd', 'gf'], gf: ['gf', 'gd'], wins: ['w', 'gd'] };

/** Standings sorted by points, then the chosen criteria, then name; also the groups of teams still level on every criterion. */
export function standings(matches, { win, draw, loss, tie }) {
  const teams = new Map();
  const team = (name) => {
    const key = same(name);
    if (!teams.has(key)) {
      if (teams.size >= MAX_TABLE_TEAMS) fail(`Results: at most ${MAX_TABLE_TEAMS} teams`);
      teams.set(key, { name: tidy(name), p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
    }
    return teams.get(key);
  };
  for (const { home, away, hg, ag } of matches) {
    const [a, b] = [team(home), team(away)];
    a.p++; b.p++;
    a.gf += hg; a.ga += ag; b.gf += ag; b.ga += hg;
    if (hg === ag) { a.d++; b.d++; } else if (hg > ag) { a.w++; b.l++; } else { b.w++; a.l++; }
  }
  const order = ['pts', ...AFTER_POINTS[tie]];
  const keyOf = (r) => order.map((f) => r[f]).join('|');
  const rows = [...teams.values()].map((t) => ({ ...t, gd: t.gf - t.ga, pts: t.w * win + t.d * draw + t.l * loss }));
  rows.sort((x, y) => order.reduce((c, f) => c || y[f] - x[f], 0) || x.name.localeCompare(y.name));
  const level = new Map();
  for (const r of rows) level.set(keyOf(r), [...(level.get(keyOf(r)) ?? []), r.name]);
  return { rows, level: [...level.values()].filter((g) => g.length > 1), leaders: level.get(keyOf(rows[0])) };
}

/** Elo expected score of a player rated `ra` against `rb` (the logistic curve, 400 points = about 10 to 1). */
export const expectedScore = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));

const SCORES = new Map([['½', 0.5], ['1/2', 0.5], ['w', 1], ['win', 1], ['d', 0.5], ['draw', 0.5], ['l', 0], ['loss', 0]]);

/** Lines "opponent rating, score" (score 1, 0.5 or 0; W, D, L also work) → [{ rating, score }]. */
export function parseGames(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Games: enter one game per line, like 1650, 1');
  if (lines.length > MAX_GAMES) fail(`Games: enter at most ${MAX_GAMES} games`);
  return lines.map((line, i) => {
    const where = `Games: line ${i + 1}`;
    const cells = asciiDigits(line).toLowerCase().split(/[\s,;]+/).filter(Boolean);
    if (cells.length !== 2) fail(`${where} needs 2 values: opponent rating, score`);
    const rating = /^\d{1,4}$/.test(cells[0]) ? Number(cells[0]) : NaN;
    if (!(rating >= 100 && rating <= 3500)) fail(`${where}: the rating must be a whole number from 100 to 3500`);
    const score = SCORES.get(cells[1]) ?? (/^\d*\.?\d+$/.test(cells[1]) ? Number(cells[1]) : NaN);
    if (![0, 0.5, 1].includes(score)) fail(`${where}: the score must be 1, 0.5 or 0 (or W, D, L)`);
    return { rating, score };
  });
}

/** Rating performance: average opponent rating plus 400 × log10(p ÷ (1 − p)), with the score share p kept between 0.01 and 0.99. */
export function performanceRating(averageOpponent, score, games) {
  const p = Math.min(0.99, Math.max(0.01, score / games));
  return averageOpponent + 400 * Math.log10(p / (1 - p));
}
