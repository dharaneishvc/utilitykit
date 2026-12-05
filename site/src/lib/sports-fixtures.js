// Tournament fixtures: knockout byes and pairings, round-robin schedules (circle method), league-cum-knockout counts. Pure: no DOM.

import { fail, sum } from '../core/kit.js';

export const MAX_TEAMS = 64;

/** Team names from a box with one per line, or "Team 1" … "Team n" when the box is empty. */
export function teamList(text, n) {
  const names = String(text ?? '').split(/\r?\n/).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (!names.length) return Array.from({ length: n }, (_, i) => `Team ${i + 1}`);
  if (names.length < 2 || names.length > MAX_TEAMS) fail(`Team names: list between 2 and ${MAX_TEAMS} teams, one per line`);
  const seen = new Set();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) fail(`Team names: "${name}" is listed twice`);
    seen.add(key);
  }
  return names;
}

/** Fisher–Yates shuffle of a copy; `rng` returns a number in [0, 1). */
export function shuffled(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const leagueMatches = (n, double = false) => ((n * (n - 1)) / 2) * (double ? 2 : 1);

/** Single-elimination counts for n ≥ 2 teams; the odd bye goes to the lower half. */
export function knockoutPlan(n) {
  let size = 2;
  let rounds = 1;
  while (size < n) {
    size *= 2;
    rounds++;
  }
  const byes = size - n;
  const upperByes = Math.floor(byes / 2);
  return {
    rounds, size, byes, matches: n - 1,
    upper: { teams: Math.ceil(n / 2), byes: upperByes },
    lower: { teams: Math.floor(n / 2), byes: byes - upperByes },
    perRound: Array.from({ length: rounds }, (_, r) => (r === 0 ? n - size / 2 : size / 2 ** (r + 1))),
  };
}

/** Round-1 ties in bracket order as [team, opponent]; opponent null is a bye. Byes sit at the foot of the upper half and the head of the lower half. */
export function knockoutPairs(teams) {
  const { size, upper, lower } = knockoutPlan(teams.length);
  const half = size / 4;
  const kinds = size === 2 ? ['match'] : [
    ...Array(half - upper.byes).fill('match'), ...Array(upper.byes).fill('bye'),
    ...Array(lower.byes).fill('bye'), ...Array(half - lower.byes).fill('match'),
  ];
  let next = 0;
  return kinds.map((kind) => [teams[next++], kind === 'match' ? teams[next++] : null]);
}

/**
 * Round-robin rounds by the circle (Berger) method: team 1 stays, the others rotate one place a round.
 * An odd field gets a dummy team, and the team paired with it rests that round. A double league repeats the rounds with home and away swapped.
 */
export function roundRobin(teams, double = false) {
  const ring = teams.length % 2 ? [...teams, null] : [...teams];
  const rounds = [];
  for (let r = 0; r < ring.length - 1; r++) {
    const pairs = [];
    let rest = null;
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i];
      const b = ring[ring.length - 1 - i];
      if (a === null || b === null) rest = a ?? b;
      else pairs.push([a, b]);
    }
    rounds.push({ pairs, rest });
    ring.splice(1, 0, ring.pop());
  }
  if (double) rounds.push(...rounds.map(({ pairs, rest }) => ({ pairs: pairs.map(([a, b]) => [b, a]), rest })));
  return rounds;
}

/** Deal teams to `g` groups in turn: the 1st listed to group A, the 2nd to group B, and so on. */
export function dealGroups(teams, g) {
  const groups = Array.from({ length: g }, () => []);
  teams.forEach((team, i) => groups[i % g].push(team));
  return groups;
}

/** Counts for a league-cum-knockout event: leagues in `g` groups, `q` qualifiers from each, then a knockout. */
export function combinationPlan(n, g, q, double) {
  if (n < 2 * g) fail(`Groups: ${g} groups need at least ${2 * g} teams (two per group)`);
  const smallest = Math.floor(n / g);
  if (q >= smallest) fail(`Qualifying teams: the smallest group has ${smallest} teams, so fewer than ${smallest} can qualify from each`);
  const sizes = Array.from({ length: g }, (_, i) => smallest + (i < n % g ? 1 : 0));
  const perGroup = sizes.map((s) => leagueMatches(s, double));
  const groupMatches = sum(perGroup);
  const qualifiers = g * q;
  const knockout = knockoutPlan(qualifiers);
  return { sizes, perGroup, groupMatches, qualifiers, knockout, total: groupMatches + knockout.matches };
}
