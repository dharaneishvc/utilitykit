import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';

const tools = await loadTools({ cats: ['education'], strict: true });
const sheet = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing ${id}`);
  return t;
};
const Q = 'quant-aptitude-formula-sheet';
const R = 'reasoning-formula-sheet';

// The row of `topic` whose rule contains `part` must mention every expected text.
const check = (id, topic, part, ...expected) => {
  const row = sheet(id).rows.find(([t, rule]) => t === topic && rule.includes(part));
  assert.ok(row, `${id}: no "${topic}" row containing "${part}"`);
  const text = row.join(' | ');
  for (const e of expected) assert.ok(text.includes(String(e)), `${topic}: expected "${e}" in: ${text}`);
};
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const sum = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const divisors = (n) => Array.from({ length: n }, (_, i) => i + 1).filter((d) => n % d === 0);
const fact = (n) => (n <= 1n ? 1n : n * fact(n - 1n));
const perms = (s) => (s.length < 2 ? [s] : [...s].flatMap((c, i) => perms(s.slice(0, i) + s.slice(i + 1)).map((p) => c + p)));
// Days from 1 Jan of year 1 to 1 Jan of year y in the Gregorian calendar.
const daysTo = (y) => {
  const t = new Date(Date.UTC(2000, 0, 1));
  t.setUTCFullYear(y);
  const o = new Date(Date.UTC(2000, 0, 1));
  o.setUTCFullYear(1);
  return Math.round((t - o) / 864e5);
};

for (const [id, min, max] of [[Q, 90, 110], [R, 55, 65]]) {
  test(`${id}: shape, wording and no duplicate rows`, () => {
    const t = sheet(id);
    assert.deepEqual([t.type, t.group], ['table', 'Formula references']);
    assert.ok(CATEGORY_BY_ID.education.topics.includes(t.group), `"${t.group}" is not a declared education topic`);
    assert.ok(t.desc.length <= 140, `desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12);
    assert.ok(t.rows.length >= min && t.rows.length <= max, `${t.rows.length} rows`);
    assert.ok(t.note.length > 20);
    const seen = new Set();
    for (const r of t.rows) {
      assert.equal(r.length, t.head.length);
      assert.ok(r.every((c) => typeof c === 'string' && c === c.trim()), `untrimmed cell in ${r}`);
      assert.ok(r[0] && r[1], `empty topic or rule in ${r}`);
      assert.ok(!seen.has(r.slice(0, 2).join('|')), `duplicate row ${r[0]}`);
      seen.add(r.slice(0, 2).join('|'));
    }
  });
}

test('quant sheet: number-theory and algebra examples recompute', () => {
  check(Q, 'Sums of series', 'Σn =', `${sum(10, (k) => k)}, ${sum(10, (k) => k * k)}, ${sum(10, (k) => k ** 3)}`);
  check(Q, 'Odd and even numbers', 'odd', `+ 19 = ${sum(10, (k) => 2 * k - 1)}`);
  assert.equal(918 % 9, 0);
  check(Q, 'Divisibility', 'By 3 or 9', `918: ${[...'918'].join(' + ')} = ${[...'918'].reduce((s, d) => s + Number(d), 0)}`);
  assert.equal(2728 % 11, 0);
  check(Q, 'Divisibility', 'By 11', '2728', `(2 + 2) − (7 + 8) = −${15 - 4}`);
  assert.equal(5136 % 8, 0);
  check(Q, 'Divisibility', 'By 4', '5136', `136 = 8 × ${136 / 8}`);
  check(Q, 'HCF and LCM', 'HCF × LCM', `${gcd(12, 18)} × ${(12 * 18) / gcd(12, 18)} = ${12 * 18}`);
  check(Q, 'Number of factors', '(a + 1)', `= ${divisors(360).length}`);
  check(Q, 'Sum of factors', '[(p', `7 × 4 = ${divisors(12).reduce((a, b) => a + b)}`);
  const zeros = String(fact(100n)).match(/0*$/)[0].length;
  check(Q, 'Trailing zeros', 'n!', `${zeros} zeros`);
  const cycle = (d) => {
    const s = Array.from({ length: 12 }, (_, k) => (d ** (k + 1)) % 10);
    return [1, 2, 4].find((p) => s.every((x, i) => i + p >= s.length || x === s[i + p]));
  };
  const byCycle = (len) => [...Array(10).keys()].filter((d) => cycle(d) === len).join(', ');
  check(Q, 'Unit digit', 'Powers of 2', `${byCycle(4)} repeat every 4`, `of ${byCycle(2).replace(', ', ' and ')} every 2`, `${byCycle(1)} never change`, `unit digit ${7n ** 53n % 10n}`);
  check(Q, 'Remainders', 'aⁿ − bⁿ', `${7 ** 3 + 5 ** 3} = 12 × ${(7 ** 3 + 5 ** 3) / 12}`);
  check(Q, 'Squares', '(n5)²', `35² → 3 × 4 = 12 → ${35 * 35}`);
  const x = (3 + Math.sqrt(5)) / 2;
  close(x + 1 / x, 3);
  close(x ** 2 + x ** -2, 7);
  close(x ** 3 + x ** -3, 18);
  check(Q, 'Algebra', 'x + 1/x', 'k = 3 → 7 and 18');
  close(Math.sqrt(7 + 2 * Math.sqrt(12)), 2 + Math.sqrt(3));
  check(Q, 'Surds', '√(a ± 2√b)', '= 2 + √3');
  const a = 1.7, b = 2.3, c = -4;
  close(a ** 3 + b ** 3 + c ** 3 - 3 * a * b * c, (a + b + c) * (a * a + b * b + c * c - a * b - b * c - c * a));
  close((a + b) ** 2 - (a - b) ** 2, 4 * a * b);
});

test('quant sheet: averages, percentages and ratios recompute', () => {
  check(Q, 'Average', 'First n natural', `1 to 50 → ${sum(50, (k) => k) / 50}`);
  check(Q, 'Average', 'arithmetic progression', `7, 10, …, 31 → ${(7 + 31) / 2}`);
  check(Q, 'Weighted average', '', `→ ${(20 * 60 + 30 * 40) / 50}`);
  check(Q, 'Replacing a member', '', `rises by ${(50 - 30) / 10}`);
  check(Q, 'Average speed', '2xy', `→ ${(2 * 40 * 60) / (40 + 60)} km/h`);
  check(Q, 'Percentage', 'x% of y', `= 50% of 8 = ${(8 * 50) / 100}`);
  close(1.2 * 0.9, 1 + (20 - 10 - (20 * 10) / 100) / 100);
  check(Q, 'Successive change', '', `= +${20 - 10 - 2}%`);
  check(Q, 'More and less', 'r% more', `25% more → ${100 - 100 / 1.25}% less`);
  check(Q, 'More and less', 'r% less', `20% less → ${Math.round(100 / 0.8 - 100)}% more`);
  check(Q, 'Price and consumption', 'price up', `Price +25% → cut use by ${100 - 100 / 1.25}%`);
  check(Q, 'Price and consumption', 'price down', `Price −20% → raise use by ${Math.round(100 / 0.8 - 100)}%`);
  check(Q, 'Growth and decay', '', `→ ${(10000 * 1.1 ** 2).toLocaleString('en-US')}`);
  assert.equal(4 * 9, 6 * 6);
  check(Q, 'Proportion', 'mean proportional', `4 : ${Math.sqrt(4 * 9)} = ${Math.sqrt(4 * 9)} : 9`);
  check(Q, 'Proportion', 'Third proportional', `Third of 4, 6 → ${6 ** 2 / 4}; fourth of 2, 3, 4 → ${(3 * 4) / 2}`);
  const shares = [4000 * 12, 6000 * 6];
  check(Q, 'Partnership', '', `→ ${shares.map((x) => x / gcd(...shares)).join(' : ')}`);
  const [cheap, dear, mean] = [30, 40, 36];
  const mix = [dear - mean, mean - cheap];
  assert.equal(mix[0] * cheap + mix[1] * dear, (mix[0] + mix[1]) * mean);
  check(Q, 'Alligation', '', `${mix.join(' : ')} = ${mix.map((x) => x / gcd(...mix)).join(' : ')}`);
  check(Q, 'Replacement', '', `= ${(40 * 0.9 ** 2).toFixed(1)} L`);
});

test('quant sheet: profit, interest and discount examples recompute', () => {
  check(Q, 'Profit and loss', 'Profit % =', `→ ${Math.round(((300 - 250) / 250) * 100)}% profit`);
  check(Q, 'Profit and loss', 'SP = CP', `→ SP ${Math.round(300 * 1.1)}`);
  check(Q, 'Profit and loss', 'CP = SP', `→ CP ${Math.round(330 / 1.1)}`);
  const total = 1 / 1.1 + 1 / 0.9;
  close((total - 2) / total, 0.01);
  check(Q, 'Equal selling price', '', '→ 1% loss');
  check(Q, 'False weight', '', `= ${(((1000 - 900) / 900) * 100).toFixed(2)}%`);
  check(Q, 'Discount', 'SP = MP', `→ ₹${Math.round(800 * 0.85)}`);
  check(Q, 'Successive discounts', '', `→ ${Math.round((1 - 0.8 * 0.9) * 100)}%`);
  check(Q, 'Mark-up and discount', '', `→ ${Math.round((1.4 * 0.75 - 1) * 100)}% profit`);
  check(Q, 'Simple interest', 'SI = PRT', `→ ₹${((5000 * 8 * 3) / 100).toLocaleString('en-US')}`);
  check(Q, 'Simple interest', 'n times', `→ ${(100 * (2 - 1)) / 8}%`);
  check(Q, 'Compound interest', 'A = P(1 + R/100)ⁿ', `A = ${Math.round(10000 * 1.1 ** 2).toLocaleString('en-US')}, CI = ${Math.round(10000 * (1.1 ** 2 - 1)).toLocaleString('en-US')}`);
  check(Q, 'CI − SI', '', `→ ₹${Math.round(10000 * 0.1 ** 2)}`);
  close(10000 * (1.1 ** 2 - 1) - 10000 * 0.1 * 2, 100, 1e-6);
  const [P, r] = [10000, 0.1];
  close(P * (1 + r) ** 3 - P - P * r * 3, P * r * r * (3 + r), 1e-6);
  assert.ok(Math.abs(72 / 8 - Math.log(2) / Math.log(1.08)) < 0.1);
  check(Q, 'Doubling time', '', 'about 9 years');
  const [A, Rr, T] = [1000, 10, 2];
  const PW = (A * 100) / (100 + Rr * T);
  const TD = A - PW;
  close(TD, (PW * Rr * T) / 100);
  close((A * Rr * T) / 100 - TD, TD ** 2 / PW);
});

test('quant sheet: work, motion and geometry examples recompute', () => {
  check(Q, 'Time and work', 'xy/(x + y)', `→ ${(10 * 15) / (10 + 15)} days`);
  check(Q, 'Time and work', 'xyz', `→ ${(10 * 12 * 15) / (10 * 12 + 12 * 15 + 15 * 10)} days`);
  assert.equal(10 * 12, 15 * 8);
  check(Q, 'Men, days, hours', '', '10 men, 12 days → 15 men, 8 days');
  check(Q, 'Pipes and cisterns', '', `→ ${(6 * 12) / (12 - 6)} h`);
  check(Q, 'Speed', 'km/h → m/s', `72 km/h = ${(72 * 5) / 18} m/s`);
  check(Q, 'Trains', 'pole', `${(54 * 5) / 18} m/s) → ${150 / ((54 * 5) / 18)} s`);
  const [u, v, d] = [12, 3, 96];
  check(Q, 'Boats and streams', 'u = (D + U)/2', `D = ${u + v}, U = ${u - v} → u = ${u}, v = ${v}`);
  const avg = (2 * d) / (d / (10 + 2) + d / (10 - 2));
  close(avg, (10 ** 2 - 2 ** 2) / 10);
  check(Q, 'Boats and streams', 'Round trip', `→ ${avg} km/h`);
  check(Q, 'Stoppages', '', `→ ${Math.round(((54 - 45) / 54) * 60)} min`);
  check(Q, 'Races', '', '100 : 90');
  check(Q, 'Triangle', 'equilateral', `9√3 ≈ ${((Math.sqrt(3) / 4) * 6 * 6).toFixed(2)}`);
  const area = 6;
  check(Q, 'Triangle', 'Inradius', `r = ${area / ((3 + 4 + 5) / 2)}, R = ${(3 * 4 * 5) / (4 * area)}`);
  check(Q, 'Polygons', '', `${(6 - 2) * 180}°, ${((6 - 2) * 180) / 6}°, ${(6 * (6 - 3)) / 2} diagonals`);
  const triples = sheet(Q).rows.find(([t]) => t === 'Pythagorean triples')[1].match(/\d+-\d+-\d+/g).map((x) => x.split('-').map(Number));
  assert.equal(triples.length, 6);
  for (const [p, q, h] of triples) assert.equal(p * p + q * q, h * h, `${p}-${q}-${h}`);
});

test('quant sheet: counting, calendar, clock and handy values recompute', () => {
  const mississippi = Number(fact(11n) / (fact(4n) * fact(4n) * fact(2n)));
  check(Q, 'Permutations', '', `= ${mississippi.toLocaleString('en-US')}`);
  check(Q, 'Combinations', '', `⁸C₃ = ${Number(fact(8n) / (fact(3n) * fact(5n)))}`);
  check(Q, 'Circular arrangement', '', `5 people → ${Number(fact(4n))}`);
  check(Q, 'Probability', '', 'Two dice, sum 7 → 6/36 = 1/6');
  assert.equal(Array.from({ length: 36 }, (_, i) => [1 + (i % 6), 1 + Math.floor(i / 6)]).filter(([p, q]) => p + q === 7).length, 6);
  check(Q, 'Odds', '', 'Odds 2 : 3 → 2/5');
  check(Q, 'Odd days', '', ...[100, 200, 300, 400].map((n) => `${n} years = ${daysTo(1 + n) % 7}`));
  const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  assert.deepEqual([leap(1900), leap(2000)], [false, true]);
  check(Q, 'Leap year', '', '1900 is not a leap year; 2000 is');
  const monthDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  assert.deepEqual([...new Set(monthDays.map((n) => n % 7))].sort(), [0, 2, 3]);
  check(Q, 'Odd days in months', '', '31-day month 3; 30-day month 2; February 0');
  check(Q, 'Clock angle', '', `${Math.abs(30 * 4 - 5.5 * 20)}°`);
  check(Q, 'Clock', 'Minute hand', `every ${Math.floor(720 / 11)} ${720 % 11}/11 min`, `${Math.floor(180 / 11)} ${180 % 11}/11 min past 3`);
  check(Q, 'Growth rate', '', `→ ${((2 ** (1 / 5) - 1) * 100).toFixed(2)}% a year`);
  const handy = sheet(Q).rows.filter(([t]) => t.startsWith('Handy')).map((r) => r[1]).join(', ');
  const roots = [...handy.matchAll(/√(\d+) = ([\d.]+)/g)];
  const logs = [...handy.matchAll(/log (\d+) = ([\d.]+)/g)];
  assert.equal(roots.length + logs.length, 11);
  for (const [, n, val] of roots) assert.equal(Math.round(Math.sqrt(+n) * 1e3) / 1e3, +val, `√${n}`);
  for (const [, n, val] of logs) assert.equal(Math.round(Math.log10(+n) * 1e4) / 1e4, +val, `log ${n}`);
  assert.ok(handy.includes(`π = ${Math.PI.toFixed(4)} ≈ 22/7`));
  const text = sheet(Q).rows.filter(([t]) => t === 'Fractions as percentages').map((r) => r[1]).join(', ');
  const parts = [...text.matchAll(/(\d+)\/(\d+) = (\d+)(?: (\d+)\/(\d+))?%/g)].map((m) => m.slice(1).map((x) => (x === undefined ? undefined : Number(x))));
  assert.equal(parts.length, 11);
  for (const [n, dd, whole, p = 0, q = 1] of parts) assert.equal(100 * n * q, (whole * q + p) * dd, `${n}/${dd}`);
  const ap = Array.from({ length: 10 }, (_, k) => 2 + 3 * k);
  check(Q, 'Arithmetic progression', '', `a₁₀ = ${ap[9]}, S₁₀ = ${ap.reduce((s, x) => s + x)}`);
  assert.equal(ap.reduce((s, x) => s + x), (10 / 2) * (2 * 2 + 9 * 3));
  close(Array.from({ length: 60 }, (_, k) => 0.5 ** k).reduce((s, x) => s + x), 1 / (1 - 0.5), 1e-12);
  check(Q, 'Geometric progression', '', `S∞ = ${1 / (1 - 0.5)}`);
});

const letter = (p) => String.fromCharCode(64 + p);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (y, m, d) => {
  const t = new Date(Date.UTC(2000, m, d));
  t.setUTCFullYear(y);
  return DAYS[t.getUTCDay()];
};

test('reasoning sheet: ranking, direction and counting examples recompute', () => {
  check(R, 'Ranking', 'Total =', `→ ${7 + 15 - 1} in the row`);
  check(R, 'Ranking', 'other end', `→ ${30 - 5 + 1}th from right`);
  check(R, 'People between', 'same end', `→ ${12 - 4 - 1} between`);
  const posB = 30 - 11 + 1;
  check(R, 'People between', 'no overlap', `and 11th from right → ${posB - 8 - 1}`);
  const [m, n, k] = [6, 9, 3];
  check(R, 'Total from a gap', '', `${k} between → ${m + n + k}`);
  assert.equal(m + n + k - (m + k + 1) + 1, n);
  const lines = [...Array(9).keys()];
  const boxes = lines.flatMap((x1) => lines.filter((x2) => x2 > x1).flatMap((x2) => lines.flatMap((y1) => lines.filter((y2) => y2 > y1).map((y2) => [x2 - x1, y2 - y1]))));
  check(R, 'Counting squares', '', `${boxes.filter(([w, h]) => w === h).length} squares, ${boxes.length} rectangles`);
  const pairs = (t) => Array.from({ length: t }, (_, i) => i).flatMap((i) => Array.from({ length: t - i - 1 }, (_, j) => [i, j])).length;
  check(R, 'Handshakes', '', `10 people → ${pairs(10)}`);
  check(R, 'Matches', '', `16 teams → ${16 - 1} and ${pairs(16)}`);
  check(R, 'Net displacement', '', `→ ${Math.hypot(10 - 4, 6 - 2).toFixed(2)} km`);
  check(R, 'Shortest distance', '', `→ ${Math.hypot(3, 4)} km`);
  const triples = sheet(R).rows.find(([t]) => t === 'Pythagorean triples')[1].match(/\d+-\d+-\d+/g).map((x) => x.split('-').map(Number));
  assert.equal(triples.length, 6);
  for (const [p, q, h] of triples) assert.equal(p * p + q * q, h * h, `${p}-${q}-${h}`);
  check(R, 'Pythagorean triples', '', `→ ${Math.hypot(5, 12)} km`);
  check(R, 'Turns', '', 'Facing north, turn right → east');
});

test('reasoning sheet: clock and calendar examples recompute', () => {
  check(R, 'Hand positions', '', `→ ${30 * 4 + 20 / 2}° and ${6 * 20}°`);
  check(R, 'Angle between hands', '', `→ |${30 * 4} − ${5.5 * 20}| = ${Math.abs(30 * 4 - 5.5 * 20)}°`);
  check(R, 'Hands together', '', `${Math.floor(720 / 11)} ${720 % 11}/11 min apart`, `${Math.floor(180 / 11)} ${180 % 11}/11 min past 3`);
  const M = (60 * 3 + 2 * 90) / 11;
  close(Math.abs(30 * 3 - 5.5 * M), 90);
  check(R, 'Hands at angle θ', '', `3:${Math.floor(M)} ${360 % 11}/11`);
  const times = (a) => Array.from({ length: 12 }, (_, i) => (360 * i + a) / 5.5).filter((t) => t >= 0 && t < 720).length;
  const [together, line, right] = [times(0), times(180), times(90) + times(270)];
  check(R, 'Counts in a day', '', `overlap ${together} times, straight line ${line} times, right angle ${right} times (in 24 h: ${2 * together}, ${2 * line}, ${2 * right})`);
  const mirror = (720 - (4 * 60 + 20)) % 720;
  check(R, 'Mirror image of a clock', '', `4:20 → ${Math.floor(mirror / 60)}:${mirror % 60}`);
  check(R, 'Odd days', 'remainder', `365 days = ${Math.floor(365 / 7)} weeks + ${365 % 7}`);
  check(R, 'Odd days in centuries', '', ...[100, 200, 300, 400].map((c) => `${c} years = ${daysTo(1 + c) % 7}`), [100, 200, 300, 400].map((c) => weekday(c, 11, 31)).join(', '));
  check(R, 'Leap year', '', '1900 is not a leap year; 2000 is');
  const monthDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  check(R, 'Odd days in months', '', `January ${monthDays[0] % 7}, April ${monthDays[3] % 7}, February ${monthDays[1] % 7}`, 'February 0 (leap year 1)');
  assert.equal(29 % 7, 1);
  const monday = new Date(Date.UTC(2026, 0, 26));
  assert.equal(DAYS[monday.getUTCDay()], 'Monday');
  check(R, 'Day of the week', '', `201 mod 7 = ${201 % 7}) → ${DAYS[new Date(monday.getTime() + 201 * 864e5).getUTCDay()]}`);
  check(R, '53 weekdays', '', '1/7 in an ordinary year, 2/7 in a leap year');
  assert.deepEqual([365 % 7, 366 % 7], [1, 2]);
});

test('reasoning sheet: cubes, dice and arrangements recompute', () => {
  const painted = (l, b, h) => {
    const counts = [0, 0, 0, 0];
    for (let x = 0; x < l; x++) for (let y = 0; y < b; y++) for (let z = 0; z < h; z++) counts[(x === 0) + (x === l - 1) + (y === 0) + (y === b - 1) + (z === 0) + (z === h - 1)]++;
    return counts.reverse().join(', ');
  };
  check(R, 'Painted cube', '', `n = 4 → ${painted(4, 4, 4)}`);
  const [c3, c2, c1, c0] = painted(3, 4, 5).split(', ');
  check(R, 'Painted cuboid', '3 faces', `3 × 4 × 5 → ${c3} and ${c2}`);
  check(R, 'Painted cuboid', '1 face', `3 × 4 × 5 → ${c1} and ${c0}`);
  for (const n of [3, 4, 5, 6]) assert.equal(painted(n, n, n), [8, 12 * (n - 2), 6 * (n - 2) ** 2, (n - 2) ** 3].join(', '));
  for (const [l, b, h] of [[3, 4, 5], [4, 5, 6], [2, 3, 7]]) {
    const [x, y, z] = [l - 2, b - 2, h - 2];
    assert.equal(painted(l, b, h), [8, 4 * (x + y + z), 2 * (x * y + y * z + z * x), x * y * z].join(', '));
  }
  check(R, 'Cube cuts', '', `n = 4 → ${3 * (4 - 1)} cuts, ${4 ** 3} cubes`);
  const edge = gcd(gcd(12, 18), 24);
  check(R, 'Largest cube', '', `→ edge ${edge}, ${(12 * 18 * 24) / edge ** 3} cubes`);
  check(R, 'Cube parts', '', '6 faces, 12 edges, 8 vertices');
  assert.equal(8 - 12 + 6, 2);
  check(R, 'Dice', '', '1–6, 2–5, 3–4');
  const people = perms('ABCDE');
  const together = people.filter((p) => Math.abs(p.indexOf('A') - p.indexOf('B')) === 1).length;
  check(R, 'Row arrangement', '', `5 people → ${people.length}; together → ${together}`);
  check(R, 'Not together', '', `5 people → ${people.length} − ${together} = ${people.length - together}`);
  const ring = perms('BCDEF').map((p) => `A${p}`);
  const adjacent = (s) => { const i = s.indexOf('B'); return s[(i + 1) % 6] === 'C' || s[(i + 5) % 6] === 'C'; };
  check(R, 'Circular arrangement', '', `6 people → ${ring.length}; together → ${ring.filter(adjacent).length}`);
  check(R, 'Garland', '', `6 beads → ${new Set(ring.map((s) => [s, `A${[...s.slice(1)].reverse().join('')}`].sort()[0])).size}`);
  check(R, 'Opposite seat', '', `8 people → seat 3 faces seat ${((3 - 1 + 8 / 2) % 8) + 1}`);
  check(R, 'Between two seats', '', `n = 10, d = 3 → ${3 - 1} and ${10 - 3 - 1}`);
});

test('reasoning sheet: letters, words and logic recompute', () => {
  check(R, 'From the other end', '', `F is ${'F'.charCodeAt(0) - 64}th from the left → ${27 - 6}st from the right`);
  check(R, 'Opposite letters', '', `K (11) is ${letter(27 - 11)} (${27 - 11})`);
  for (let p = 1; p <= 13; p++) assert.equal(p + (27 - p), 27);
  check(R, 'Opposite letters', '', `A–${letter(26)}, B–${letter(25)}`, `M–${letter(14)}`);
  check(R, 'EJOTY', '', `positions ${[5, 10, 15, 20, 25].join(', ')}`);
  assert.equal([5, 10, 15, 20, 25].map(letter).join(''), 'EJOTY');
  assert.deepEqual([...'AEIOU'].map((c) => c.charCodeAt(0) - 64), [1, 5, 9, 15, 21]);
  check(R, 'Vowels', '', 'positions 1, 5, 9, 15, 21');
  const shift = (s, kk) => [...s].map((c) => letter(((c.charCodeAt(0) - 64 + kk - 1) % 26) + 1)).join('');
  check(R, 'Letter shift', '', `CAT + 2 → ${shift('CAT', 2)}`);
  assert.equal(shift('XYZ', 3), 'ABC');
  check(R, 'Word value', '', `CAT = 3 + 1 + 20 = ${[...'CAT'].reduce((s, c) => s + c.charCodeAt(0) - 64, 0)}`);
  check(R, 'Word arrangements', '', `LETTER → 6!/(2! 2!) = ${new Set(perms('LETTER')).size}`);
  check(R, 'Vowels together', '', `DESIGN → 5! × 2! = ${perms('DESIGN').filter((p) => Math.abs(p.indexOf('E') - p.indexOf('I')) === 1).length}`);
  check(R, 'Dictionary rank', '', `= ${[...new Set(perms('COLD'))].sort().indexOf('COLD') + 1}`);
  // Venn-style check on three non-empty subsets of a 4-element universe.
  const subsets = [...Array(15).keys()].map((i) => i + 1);
  const rel = {
    all: (x, y) => (x & ~y) === 0,
    some: (x, y) => (x & y) !== 0,
    no: (x, y) => (x & y) === 0,
    someNot: (x, y) => (x & ~y) !== 0,
  };
  const valid = (premises, conclusion) => subsets.every((A) => subsets.every((B) => subsets.every((C) => !premises.every((p) => p(A, B, C)) || conclusion(A, B, C))));
  assert.ok(valid([(A, B) => rel.all(A, B), (A, B, C) => rel.all(B, C)], (A, B, C) => rel.all(A, C)));
  assert.ok(valid([(A, B) => rel.some(A, B), (A, B, C) => rel.all(B, C)], (A, B, C) => rel.some(A, C)));
  assert.ok(valid([(A, B) => rel.no(A, B), (A, B, C) => rel.all(C, A)], (A, B, C) => rel.no(C, B)));
  for (const r of ['all', 'some', 'no', 'someNot']) assert.ok(!valid([(A, B) => rel.all(A, B), (A, B, C) => rel.some(B, C)], (A, B, C) => rel[r](A, C)), `All A are B + Some B are C must not give ${r}`);
  assert.ok(valid([], (A, B) => !rel.all(A, B) || rel.some(B, A)));
  assert.ok(valid([], (A, B) => !rel.some(A, B) || rel.some(B, A)));
  assert.ok(valid([], (A, B) => !rel.no(A, B) || rel.no(B, A)));
  for (const text of ['All A are B + All B are C ⇒ All A are C', 'Some A are B + All B are C ⇒ Some A are C', 'All A are B + Some B are C ⇒ no conclusion', 'No A is B + All C are A ⇒ No C is B']) {
    assert.ok(sheet(R).rows.some(([t, rule]) => t === 'Syllogism' && rule === text), text);
  }
  const chain = (a, b, c, d) => !(a > b && b === c && c >= d) || a > d;
  for (const q of [[3, 2, 2, 1], [5, 1, 1, 1], [9, 4, 4, 4]]) assert.ok(chain(...q));
  const outcomes = new Set([[1, 0, 2], [2, 0, 1], [1, 0, 1]].map(([a, b, c]) => (a > b && b < c ? Math.sign(a - c) : 'n/a')));
  assert.deepEqual([...outcomes].sort(), [-1, 0, 1]);
  check(R, 'Inequality', '', 'a > b = c ≥ d ⇒ a > d', 'a > b < c ⇒ no relation between a and c');
});

