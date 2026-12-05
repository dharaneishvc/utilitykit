// Reasoning and aptitude helpers: direction sense, clock hands, painted cubes, word rank and counting puzzles.
// Pure: no DOM access.

import { fail, round } from '../core/kit.js';

export const factorial = (n) => {
  let r = 1n;
  for (let i = 2n; i <= BigInt(n); i++) r *= i;
  return r;
};

// ---------- direction sense ----------

const COMPASS = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
export const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const DIAG = Math.SQRT1_2;
const STEP = [[0, 1], [DIAG, DIAG], [1, 0], [DIAG, -DIAG], [0, -1], [-DIAG, -DIAG], [-1, 0], [-DIAG, DIAG]];
const TURNS = new Map([['F', 0], ['FORWARD', 0], ['STRAIGHT', 0], ['R', 2], ['RIGHT', 2], ['B', 4], ['BACK', 4], ['L', 6], ['LEFT', 6]]); // in 45° steps, clockwise
const MOVE = /^([A-Za-z]+)[\s,:=]*(\d+(?:\.\d+)?)$/;
const MAX_MOVES = 50;

/** Moves from lines (or ; separated parts) like "R 5" (a turn then a distance) or, in compass mode, "NE 5". */
export function parseMoves(text, compass) {
  const parts = String(text ?? '').split(/[\r\n;]+/).map((l) => l.trim()).filter(Boolean);
  if (!parts.length) fail('Enter at least one move');
  if (parts.length > MAX_MOVES) fail(`Enter at most ${MAX_MOVES} moves`);
  return parts.map((part, i) => {
    const m = MOVE.exec(part);
    const word = m?.[1].toUpperCase();
    const code = compass ? POINTS.indexOf(word) : TURNS.get(word) ?? -1;
    if (!m || code < 0) {
      fail(`Move ${i + 1}: write ${compass ? 'a compass point (N, NE, E, SE, S, SW, W, NW)' : 'a turn (F, L, R or B)'} and a distance, like "${compass ? 'NE 5' : 'R 5'}"`);
    }
    if (Number(m[2]) > 1e9) fail(`Move ${i + 1}: the distance is too large`);
    return { text: `${word} ${m[2]}`, code, dist: Number(m[2]) };
  });
}

/** Walk the moves on a grid (x east, y north). `start` is the heading (an index into COMPASS), or null when every move names its own direction. */
export function walk(moves, start) {
  let facing = start ?? 0;
  let x = 0;
  let y = 0;
  let total = 0;
  const path = [[0, 'Start', 0, 0, start === null ? '—' : COMPASS[start]]];
  moves.forEach((mv, i) => {
    facing = start === null ? mv.code : (facing + mv.code) % 8;
    x += STEP[facing][0] * mv.dist;
    y += STEP[facing][1] * mv.dist;
    total += mv.dist;
    path.push([i + 1, mv.text, round(x, 4) + 0, round(y, 4) + 0, COMPASS[facing]]);
  });
  return { x: round(x, 9) + 0, y: round(y, 9) + 0, total, facing: COMPASS[facing], path };
}

/** Textbook direction of a point from the start: North-East when it is both east and north of it, '' at the start. */
export function endDirection(x, y) {
  const ns = y > 0 ? 'North' : y < 0 ? 'South' : '';
  const ew = x > 0 ? 'East' : x < 0 ? 'West' : '';
  return ns && ew ? `${ns}-${ew}` : ns || ew;
}

/** Compass bearing in degrees clockwise from North (0 ≤ bearing < 360). */
export const bearing = (x, y) => ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;

// ---------- clock hands ----------

/**
 * Times in a 12-hour cycle (in elevenths of a minute after 12:00) when the hands make `deg` degrees.
 * The minute hand gains 5.5° a minute, so 11 × minutes = 2·deg + 720k or 720k − 2·deg.
 */
export function handTimes(deg) {
  const found = new Map();
  for (let k = 0; k <= 11; k++) {
    for (const n of [2 * deg + 720 * k, 720 * k - 2 * deg]) {
      if (n >= -1e-9 && n < 7920 - 1e-9) found.set(Math.round(n * 1e6), Math.max(0, n));
    }
  }
  return [...found.values()].sort((a, b) => a - b);
}

const pad = (n) => String(n).padStart(2, '0');
const mixed = (e) => (e % 11 ? `${Math.floor(e / 11)} ${e % 11}/11` : String(e / 11));

/** Reading for `n` elevenths of a minute after 12:00; minutes are a mixed fraction when n is a whole number. */
export function clockReading(n) {
  const hour = Math.floor(n / 660);
  const rest = n - hour * 660;
  const cs = Math.min(359999, Math.round((rest * 6000) / 11));
  const whole = Math.abs(n - Math.round(n)) < 1e-9;
  return {
    hour,
    time: `${pad(hour || 12)}:${pad(Math.floor(cs / 6000))}:${((cs % 6000) / 100).toFixed(2).padStart(5, '0')}`,
    minutes: whole ? mixed(Math.round(n) - hour * 660) : String(round(rest / 11, 4)),
  };
}

// ---------- painted cubes ----------

const FACES = [['left', 0, false], ['right', 0, true], ['front', 1, false], ['back', 1, true], ['bottom', 2, false], ['top', 2, true]];

/** counts[k] = unit cubes with exactly k painted faces after cutting an l × b × h block whose faces named in `painted` were painted. */
export function paintedCubes(l, b, h, painted) {
  const dims = [l, b, h];
  const active = FACES.filter(([name]) => painted.includes(name));
  const counts = Array(7).fill(0);
  for (let i = 0; i < l; i++) {
    for (let j = 0; j < b; j++) {
      for (let k = 0; k < h; k++) {
        const at = [i, j, k];
        counts[active.filter(([, axis, far]) => at[axis] === (far ? dims[axis] - 1 : 0)).length]++;
      }
    }
  }
  return counts;
}

// ---------- word rank ----------

const A = 65;
const tally = (word) => {
  const counts = Array(26).fill(0);
  for (const ch of word) counts[ch.charCodeAt(0) - A]++;
  return counts;
};
const letterAt = (i) => String.fromCharCode(A + i);

/** Distinct arrangements of the letters tallied in `counts`: n! ÷ (c₁! c₂! …). */
export function arrangements(counts) {
  let n = 0;
  let divisor = 1n;
  for (const c of counts) {
    n += c;
    divisor *= factorial(c);
  }
  return factorial(n) / divisor;
}

/** Text like "5! ÷ (2! × 2!)" for the arrangements of a word. */
export function arrangementsText(word) {
  const repeats = tally(word).filter((c) => c > 1).map((c) => `${c}!`);
  return `${word.length}!${repeats.length ? ` ÷ (${repeats.join(' × ')})` : ''}`;
}

/** Rank (1 is the first word) of `word` among the dictionary-ordered arrangements of its letters, with the working. */
export function wordRank(word) {
  const counts = tally(word);
  const total = arrangements(counts);
  let before = 0n;
  const steps = [...word].map((ch, i) => {
    const idx = ch.charCodeAt(0) - A;
    const smaller = [];
    let count = 0n;
    for (let s = 0; s < idx; s++) {
      if (!counts[s]) continue;
      counts[s]--;
      count += arrangements(counts);
      counts[s]++;
      smaller.push(letterAt(s));
    }
    counts[idx]--;
    before += count;
    return { position: i + 1, letter: ch, smaller, count };
  });
  return { rank: before + 1n, total, steps };
}

/** The n-th (1-based) dictionary-ordered arrangement of the letters of `word`, with the working. */
export function nthWord(word, n) {
  const counts = tally(word);
  const total = arrangements(counts);
  if (n < 1n || n > total) fail(`The letters make only ${total} different arrangements`);
  let left = n - 1n;
  let out = '';
  const steps = [];
  for (let position = 1; position <= word.length; position++) {
    let skipped = 0n;
    for (let s = 0; s < 26; s++) {
      if (!counts[s]) continue;
      counts[s]--;
      const block = arrangements(counts);
      if (left < block) {
        out += letterAt(s);
        steps.push({ position, letter: letterAt(s), skipped, within: left + 1n });
        break;
      }
      counts[s]++;
      left -= block;
      skipped += block;
    }
  }
  return { word: out, total, steps };
}

// ---------- counting puzzles ----------

export const SEAT_MAX = 100;
/** Pairs among n: n(n − 1) ÷ 2, the handshakes among n people or the matches of n teams who all meet once. */
export const pairs = (n) => (n * (n - 1)) / 2;

/** Knockout tournament of n teams: matches, rounds, draw size (next power of 2), first-round byes and matches. */
export function knockout(n) {
  let rounds = 0;
  while (2 ** rounds < n) rounds++;
  const draw = 2 ** rounds;
  return { matches: n - 1, rounds, draw, byes: draw - n, firstRound: n > 1 ? n - draw / 2 : 0 };
}

/** Rectangles (squares included) and squares in a grid of m rows × n columns of unit squares. */
export function gridCounts(m, n) {
  let squares = 0;
  for (let i = 0; i < Math.min(m, n); i++) squares += (m - i) * (n - i);
  return { rectangles: pairs(m + 1) * pairs(n + 1), squares };
}

/** Seating arrangements as { ways (BigInt), working }; 0 ways when boys and girls cannot alternate. */
export function seatingWays({ circle, cond, n, k, boys: b, girls: g }) {
  const f = factorial;
  if ((cond === 'alternate' ? Math.max(b, g) : n) > SEAT_MAX) fail(`Seating counts grow very fast: use at most ${SEAT_MAX} people`);
  if (cond === 'alternate') {
    if (b + g < 1) fail('Enter at least one boy or girl');
    if (circle) {
      return b === g
        ? { ways: f(b - 1) * f(g), working: `(${b} − 1)! × ${g}!` }
        : { ways: 0n, working: 'Around a table, boys and girls can alternate only when their numbers are equal' };
    }
    if (Math.abs(b - g) > 1) return { ways: 0n, working: 'In a row, boys and girls can alternate only when their numbers differ by at most 1' };
    return b === g ? { ways: 2n * f(b) * f(g), working: `2 × ${b}! × ${g}!` } : { ways: f(b) * f(g), working: `${b}! × ${g}!` };
  }
  const all = circle ? { ways: f(n - 1), working: `(${n} − 1)!` } : { ways: f(n), working: `${n}!` };
  if (cond === 'none') return all;
  if (k > n) fail('The people who sit together cannot be more than the people seated');
  let together = { ways: f(k) * f(n - k + 1), working: `${k}! × ${n - k + 1}!` };
  if (circle) together = k === n ? all : { ways: f(k) * f(n - k), working: `${k}! × ${n - k}!` };
  return cond === 'together' ? together : { ways: all.ways - together.ways, working: `${all.working} − ${together.working}` };
}
