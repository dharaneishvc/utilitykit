// Pure helpers for the education practice tools (typing, reading, drills, timetables). No DOM.

export const countWords = (text) => (String(text).trim().match(/\S+/g) || []).length;

/**
 * Typing test statistics. Errors are typed characters that differ from the target at the same position.
 * Gross WPM = (typed chars ÷ 5) ÷ minutes; net WPM = gross − errors ÷ minutes (never below 0).
 */
export function typingStats(target, typed, seconds) {
  const min = Math.max(seconds, 1) / 60;
  let errors = 0;
  for (let i = 0; i < typed.length; i++) if (typed[i] !== target[i]) errors++;
  const gross = typed.length / 5 / min;
  return {
    chars: typed.length,
    errors,
    correct: typed.length - errors,
    gross,
    net: Math.max(0, gross - errors / min),
    accuracy: typed.length ? ((typed.length - errors) / typed.length) * 100 : 100,
    done: typed.length >= target.length,
  };
}

/** Reading speed: words ÷ minutes; effective speed scales by comprehension. */
export function readingStats(words, seconds, correct = 0, total = 0) {
  const wpm = words / (Math.max(seconds, 1) / 60);
  const comp = total ? (correct / total) * 100 : null;
  const level = wpm < 150 ? 'Slow' : wpm < 250 ? 'Average' : wpm < 400 ? 'Fast' : 'Very fast (skimming)';
  return { wpm, comp, effective: comp == null ? wpm : wpm * comp / 100, level };
}

/** Small deterministic PRNG so drills are testable. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

/** Multiplication question using tables from..to and multipliers 1..upTo. */
export function mulQuestion(r, from = 2, to = 12, upTo = 10) {
  const a = int(r, Math.min(from, to), Math.max(from, to));
  const b = int(r, 1, upTo);
  return { text: `${a} × ${b}`, answer: a * b };
}

/** Mental maths question. level 1 (easy) … 3 (hard); ops subset of '+-×÷'. Division always exact. */
export function mathQuestion(r, level = 1, ops = '+-×÷') {
  const list = [...ops].filter((o) => '+-×÷'.includes(o));
  const op = list.length ? list[int(r, 0, list.length - 1)] : '+';
  const big = [20, 100, 1000][level - 1] || 20;
  const small = [10, 15, 25][level - 1] || 10;
  if (op === '+') { const a = int(r, 1, big); const b = int(r, 1, big); return { text: `${a} + ${b}`, answer: a + b }; }
  if (op === '-') { const a = int(r, 1, big); const b = int(r, 1, a); return { text: `${a} − ${b}`, answer: a - b }; }
  if (op === '×') { const a = int(r, 2, small); const b = int(r, 2, level === 3 ? 99 : small); return { text: `${a} × ${b}`, answer: a * b }; }
  const b = int(r, 2, small); const q = int(r, 1, small);
  return { text: `${b * q} ÷ ${b}`, answer: q };
}

/** Drill score keeping. */
export function drillScore(results, seconds) {
  const right = results.filter(Boolean).length;
  return { right, total: results.length, pct: results.length ? (right / results.length) * 100 : 0, perMin: right / (Math.max(seconds, 1) / 60) };
}

/**
 * Split `total` slots between subjects in proportion to weights (largest-remainder method),
 * giving every subject at least `minEach` slots when possible.
 */
export function allocate(weights, total, minEach = 0) {
  const n = weights.length;
  if (!n) return [];
  const base = Math.min(minEach, Math.floor(total / n));
  const left = total - base * n;
  const ws = weights.some((w) => w > 0) ? weights : weights.map(() => 1);
  const W = ws.reduce((a, b) => a + b, 0);
  const exact = ws.map((w) => (w / W) * left);
  const out = exact.map((x) => Math.floor(x));
  let rest = left - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; rest > 0; k = (k + 1) % n, rest--) out[order[k][1]]++;
  return out.map((x) => x + base);
}

/** Lay out allocated slot counts round-robin over `days` with `perDay` slots each. Returns days × perDay grid of subject indices (or -1). */
export function timetable(counts, days, perDay) {
  const queue = [];
  const left = [...counts];
  // Interleave subjects so the same subject is not stacked back-to-back where avoidable.
  while (left.some((x) => x > 0)) {
    const order = left.map((x, i) => [x, i]).filter(([x]) => x > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, i] of order) { queue.push(i); left[i]--; }
  }
  const grid = [];
  for (let d = 0; d < days; d++) grid.push(Array.from({ length: perDay }, (_, s) => (queue[d * perDay + s] ?? -1)));
  return grid;
}

export const PASSAGES = [
  {
    title: 'The monsoon',
    text: 'Every year, farmers across India watch the sky in early June. The south-west monsoon usually reaches the coast of Kerala around the first of June and then spreads north over the next six weeks. These winds are created because land heats up faster than the sea during summer. Warm air over the land rises, and moist air from the Indian Ocean flows in to take its place. As this moist air climbs over the Western Ghats and the Himalayas, it cools and releases heavy rain. Close to three quarters of the country\'s yearly rainfall arrives during these four months. Reservoirs fill, groundwater is recharged and the kharif crops such as rice, cotton and soybean are sown. A delayed or weak monsoon can reduce harvests and raise food prices, while an unusually strong one may cause floods. This is why weather scientists study ocean temperatures, wind patterns and even events in the distant Pacific Ocean to forecast how the season will behave.',
    questions: [
      ['Where does the monsoon usually arrive first?', ['Kerala', 'Punjab', 'Assam'], 0],
      ['Why does moist air flow towards the land?', ['The sea is warmer', 'Warm air over land rises', 'The Himalayas push it'], 1],
      ['Which crops are sown during the monsoon?', ['Rabi crops', 'Kharif crops', 'Only wheat'], 1],
    ],
  },
  {
    title: 'How bees choose a home',
    text: 'When a honeybee colony grows too large, the old queen leaves with about half of the workers to start a new nest. The swarm hangs from a branch while a few hundred older bees, called scouts, fly out to search for a suitable cavity. A good home is dry, well above the ground, has a small entrance and offers enough space to store honey for winter. Each scout that finds a promising site returns and performs a waggle dance on the surface of the swarm. The angle of the dance shows the direction of the site and its length shows the distance. The better the site, the longer and more energetic the dance, so more scouts are recruited to inspect it. Weaker options slowly lose supporters. When enough scouts gather at one site, they sense that a quorum has been reached and signal the swarm to warm up and fly. The whole colony then moves to its new home, often within a few hours.',
    questions: [
      ['Who leaves with the swarm?', ['The new queen', 'The old queen', 'Only drones'], 1],
      ['What does the angle of the waggle dance show?', ['Direction', 'Distance', 'Size of cavity'], 0],
      ['How does the swarm decide?', ['The queen chooses', 'A quorum of scouts forms', 'They pick the nearest site'], 1],
    ],
  },
  {
    title: 'Zero',
    text: 'Counting seems natural to us, yet the idea of zero as a number took a very long time to develop. Many ancient civilisations used a gap or a placeholder symbol to show that a position in a number was empty, but they did not treat that empty place as a quantity in its own right. In India, mathematicians went further. In the seventh century, Brahmagupta wrote rules for calculating with zero, explaining for example that a number minus itself gives zero and that zero added to a number leaves it unchanged. Combined with the place-value system using nine other digits, this made arithmetic with large numbers far simpler than with Roman numerals. These ideas travelled through the work of Persian and Arab scholars such as al-Khwarizmi and reached Europe several centuries later. Today, the same ten digits are used across the world, and zero sits at the heart of computing, where every piece of data is stored as patterns of zeros and ones.',
    questions: [
      ['Who wrote rules for calculating with zero?', ['Aryabhata', 'Brahmagupta', 'Euclid'], 1],
      ['According to the passage, a number minus itself gives…', ['One', 'The same number', 'Zero'], 2],
      ['Which scholar helped spread these ideas?', ['al-Khwarizmi', 'Pythagoras', 'Newton'], 0],
    ],
  },
];

export const TYPING_TEXTS = [
  'The quick brown fox jumps over the lazy dog while the busy farmer counts his sheep before the evening rain begins to fall.',
  'Practice every day for a few minutes and your typing speed will improve steadily. Keep your eyes on the screen and your fingers on the home row.',
  'India has twenty-eight states and eight union territories, each with its own languages, food, festivals and history worth learning about.',
  'Good habits are built slowly: sleep on time, drink enough water, read a little every evening and take short breaks from the screen.',
];
