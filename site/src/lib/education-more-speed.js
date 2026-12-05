// Question generators, answer checking and scoring for the speed maths drill. No DOM.
import { round } from '../core/kit.js';
import { rng, drillScore } from './education-practice.js';

export const TOPICS = [
  ['squares', 'Squares 1–50'], ['cubes', 'Cubes 1–20'], ['roots', 'Square roots of perfect squares'], ['cuberoots', 'Cube roots of perfect cubes'],
  ['frac2pct', 'Fraction → percent'], ['pct2frac', 'Percent → fraction'], ['tables', 'Tables 11–30'], ['mixed', 'Mixed'],
];
export const COUNTS = [10, 20, 50];

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// Every unit fraction up to 1/16 (plus 1/20 and 1/25) and the reduced multiples of the denominators that exams use most.
const FRACTIONS = [
  ...[...range(2, 16), 20, 25].map((d) => [1, d]),
  ...[3, 4, 5, 6, 7, 8, 9, 10, 12, 16].flatMap((d) => range(2, d - 1).filter((n) => gcd(n, d) === 1).map((n) => [n, d])),
];

// The percentage of n/d is a recurring decimal unless d has no prime factor other than 2 and 5.
const recurring = (d) => {
  let rest = d;
  for (const p of [2, 5]) while (rest % p === 0) rest /= p;
  return rest > 1;
};

// 100n/d as a percentage: "12.5%" when it ends, otherwise a mixed number such as "33 1/3%".
function percentText(n, d) {
  if (!recurring(d)) return `${(100 * n) / d}%`;
  const g = gcd(100 * n, d);
  const [top, bottom] = [(100 * n) / g, d / g];
  const whole = Math.floor(top / bottom);
  return `${whole ? `${whole} ` : ''}${top % bottom}/${bottom}%`;
}

const numeric = (ask, answer) => ({ text: `${ask} = ?`, solved: `${ask} = ${answer}`, show: String(answer), kind: 'number', answer, tol: 0 });

function fractionToPercent([n, d]) {
  const answer = (100 * n) / d;
  const show = recurring(d) ? `${percentText(n, d)} ≈ ${round(answer, 2)}%` : percentText(n, d);
  return { text: `${n}/${d} = ?%`, solved: `${n}/${d} = ${show}`, show, kind: 'number', answer, tol: recurring(d) ? 0.1 : 0 };
}

const percentToFraction = ([n, d]) => ({ text: `${percentText(n, d)} = ?/?`, solved: `${percentText(n, d)} = ${n}/${d}`, show: `${n}/${d}`, kind: 'fraction', num: n, den: d });

const POOLS = {
  squares: () => range(1, 50).map((n) => numeric(`${n}²`, n * n)),
  cubes: () => range(1, 20).map((n) => numeric(`${n}³`, n ** 3)),
  roots: () => range(2, 50).map((n) => numeric(`√${n * n}`, n)),
  cuberoots: () => range(2, 20).map((n) => numeric(`∛${n ** 3}`, n)),
  frac2pct: () => FRACTIONS.map(fractionToPercent),
  pct2frac: () => FRACTIONS.map(percentToFraction),
  tables: () => range(11, 30).flatMap((a) => range(2, 10).map((b) => numeric(`${a} × ${b}`, a * b))),
};

function shuffle(list, r) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** `count` questions on a topic ('mixed' draws from all). A question repeats only after its whole pool has been asked. */
export function makeDrill(topic, count, r = rng()) {
  const names = topic === 'mixed' ? Object.keys(POOLS) : [topic];
  const bags = new Map(names.map((t) => [t, []]));
  const out = [];
  while (out.length < count) {
    const t = names[Math.floor(r() * names.length)];
    if (!bags.get(t).length) {
      const bag = shuffle(POOLS[t](), r);
      if (bag.length > 1 && bag.at(-1).text === out.at(-1)?.text) bag.unshift(bag.pop());
      bags.set(t, bag);
    }
    out.push(bags.get(t).pop());
  }
  return out;
}

/** Reads "12.5", "3/8", "33 1/3" (Devanagari digits too) or a trailing "%"; null for anything else. */
export function parseTyped(text) {
  const t = String(text).trim().replace(/[०-९]/g, (c) => c.charCodeAt(0) - 0x966).replace(/\s*%$/, '').replace(/,/g, '');
  let m = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (m) return +m[2] ? { value: +m[1] / +m[2], num: +m[1], den: +m[2] } : null;
  m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (m) return +m[3] ? { value: +m[1] + +m[2] / +m[3], num: +m[1] * +m[3] + +m[2], den: +m[3] } : null;
  return /^\d+(?:\.\d+)?$/.test(t) ? { value: +t } : null;
}

export function isCorrect(q, typed) {
  const t = parseTyped(typed);
  if (!t) return false;
  if (q.kind === 'fraction') return t.den > 0 && t.num * q.den === q.num * t.den;
  return Math.abs(t.value - q.answer) <= q.tol + 1e-9;
}

/** One round: the questions are fixed up front and each answer is logged in order. */
export function startRun(topic, count, r) {
  const questions = makeDrill(topic, count, r);
  const log = [];
  return {
    questions,
    log,
    current: () => questions[log.length] ?? null,
    submit(typed) {
      const q = questions[log.length];
      if (!q) return null;
      const entry = { q, typed: String(typed).trim(), ok: isCorrect(q, typed) };
      log.push(entry);
      return entry;
    },
  };
}

export function summarise(log, seconds) {
  const score = drillScore(log.map((x) => x.ok), seconds);
  return { ...score, seconds, perQuestion: score.total ? seconds / score.total : 0, missed: log.filter((x) => !x.ok) };
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
