import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/cs-systems-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import {
  parseItems, parseJobs, parseActivities, fractionalKnapsack, jobSequencing, activitySelection, optimalMerge,
} from '../../site/src/lib/cs-systems-b-greedy.js';
import { convertNumber, parseNumber, fractionDigits, integerSteps, decimalText, groupSize } from '../../site/src/lib/cs-systems-b-numbase.js';
import { chars, equality, prefixTable, naiveSearch, kmpSearch, rabinKarp } from '../../site/src/lib/cs-systems-b-strings.js';
import { parseOps, simulate } from '../../site/src/lib/cs-systems-b-linear.js';
import { parseOps as parseTreeOps, build } from '../../site/src/lib/cs-systems-b-trees.js';

const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

function calc(id, over = {}) {
  const t = byId[id];
  assert.ok(t, `missing tool ${id}`);
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `${id} has no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
const ok = (id, over) => {
  const r = calc(id, over);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const rows = (id, over) => Object.fromEntries(ok(id, over).rows.map((r) => [r.label, r.value]));
const fails = (id, over, pattern) => {
  const r = calc(id, over);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(over)}`);
  if (pattern) assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);

// Small deterministic generator so the brute-force comparisons are repeatable.
function rng(seed) {
  let s = seed;
  return (n) => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return Math.floor((s / 4294967296) * n);
  };
}

const GROUPS = {
  'greedy-algorithms-trace': 'Algorithms and data structures',
  'number-system-conversion-steps': 'Data representation',
  'string-matching-trace': 'Algorithms and data structures',
  'cs-stack-queue-simulator': 'Algorithms and data structures',
  'bst-avl-heap-builder': 'Algorithms and data structures',
};

test('every cs-systems-b tool sits in a declared topic of the cs category', () => {
  const topics = CATEGORY_BY_ID.cs.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a cs topic`);
  for (const [id, group] of Object.entries(GROUPS)) assert.equal(byId[id]?.group, group, id);
});

// ---------------------------------------------------------------- greedy-algorithms-trace

test('greedy: the four default examples give the textbook answers', () => {
  const k = rows('greedy-algorithms-trace', { problem: 'knapsack' });
  assert.equal(k['Maximum total value'], 240);
  assert.equal(k['Capacity used'], 50);
  assert.equal(k['Items taken whole'], 'Item 1, Item 2');
  assert.equal(k['Item taken in part'], 'Item 3: 20/30 = 0.6667');
  const j = rows('greedy-algorithms-trace', { problem: 'jobs' });
  assert.equal(j['Maximum total profit'], 142);
  assert.equal(j['Jobs scheduled (slot order)'], 'J3, J1, J5');
  assert.equal(j['Jobs rejected'], 'J4, J2');
  const a = rows('greedy-algorithms-trace', { problem: 'activity' });
  assert.equal(a['Maximum number of activities'], 4);
  assert.equal(a['Activities selected'], 'A1, A4, A8, A11');
  const m = rows('greedy-algorithms-trace', { problem: 'merge' });
  assert.equal(m['Total merge cost'], 205);
  assert.equal(m['Merges needed'], 4);
  assert.equal(m['Merge order'], '5 + 10 = 15; 15 + 20 = 35; 30 + 30 = 60; 35 + 60 = 95');
});

test('greedy: knapsack table is sorted by value per weight and the capacity left reaches zero', () => {
  const t = ok('greedy-algorithms-trace', { problem: 'knapsack' }).table;
  assert.deepEqual(t.rows.map((r) => r[1]), ['Item 1', 'Item 2', 'Item 3']);
  assert.deepEqual(t.rows.map((r) => r[4]), [6, 5, 4]);
  assert.deepEqual(t.rows.map((r) => r[6]), [60, 100, 80]);
  assert.deepEqual(t.rows.map((r) => r[7]), [40, 20, 0]);
});

test('greedy: knapsack worked examples (Horowitz-Sahni n = 3 and a tie)', () => {
  // m = 20, profits (25, 24, 15), weights (18, 15, 10): optimum 31.5
  const k = fractionalKnapsack(parseItems('18 25\n15 24\n10 15'), 20);
  near(k.total, 31.5);
  assert.deepEqual(k.steps.map((s) => s.id), [2, 3, 1]);
  near(k.steps[0].gain, 24);
  near(k.steps[1].gain, 7.5);
  assert.equal(k.steps[2].taken, 0);
  // equal ratios keep the order typed, and a roomy knapsack takes everything
  const tie = fractionalKnapsack(parseItems('2 6\n1 3\n4 12'), 100);
  assert.deepEqual(tie.steps.map((s) => s.id), [1, 2, 3]);
  assert.equal(tie.total, 21);
  assert.equal(tie.left, 93);
  const r = ok('greedy-algorithms-trace', { problem: 'knapsack', items: '2 6\n1 3\n4 12', capacity: 100 });
  assert.match(r.note, /Every item fits, so 93 of the capacity is left over/);
});

test('greedy: fractional knapsack equals the exact LP optimum on random small instances', () => {
  const next = rng(7);
  for (let round = 0; round < 150; round++) {
    const items = Array.from({ length: 1 + next(6) }, (_, i) => ({ id: i + 1, w: 1 + next(12), v: next(40) }));
    const capacity = 1 + next(30);
    let best = 0;
    // an LP optimum sits at a vertex: whole items plus at most one fractional item
    for (let mask = 0; mask < 1 << items.length; mask++) {
      const inside = items.filter((_, i) => (mask >> i) & 1);
      const weight = inside.reduce((s, it) => s + it.w, 0);
      if (weight > capacity) continue;
      const value = inside.reduce((s, it) => s + it.v, 0);
      best = Math.max(best, value);
      for (const it of items.filter((_, i) => !((mask >> i) & 1))) best = Math.max(best, value + it.v * Math.min(1, (capacity - weight) / it.w));
    }
    near(fractionalKnapsack(items, capacity).total, best, 1e-9);
  }
});

test('greedy: job sequencing textbook examples and brute force', () => {
  // Horowitz-Sahni: profits (100, 10, 15, 27), deadlines (2, 1, 2, 1) -> jobs d and a, profit 127
  const j = jobSequencing(parseJobs('a 2 100\nb 1 10\nc 2 15\nd 1 27'));
  assert.equal(j.profit, 127);
  assert.deepEqual(j.placed.map((p) => [p.slot, p.job.name]), [[1, 'd'], [2, 'a']]);
  assert.deepEqual(j.rejected.map((x) => x.name), ['c', 'b']);
  // a deadline beyond the job count leaves a gap rather than moving the job earlier
  const gap = jobSequencing(parseJobs('X 5 10\nY 1 5'));
  assert.deepEqual(gap.placed.map((p) => [p.slot, p.job.name]), [[1, 'Y'], [5, 'X']]);
  const next = rng(11);
  for (let round = 0; round < 150; round++) {
    const jobs = Array.from({ length: 1 + next(7) }, (_, i) => ({ index: i, name: `J${i}`, deadline: 1 + next(5), profit: 1 + next(50) }));
    let best = 0;
    for (let mask = 0; mask < 1 << jobs.length; mask++) {
      const chosen = jobs.filter((_, i) => (mask >> i) & 1).sort((a, b) => a.deadline - b.deadline);
      if (chosen.every((x, i) => x.deadline >= i + 1)) best = Math.max(best, chosen.reduce((s, x) => s + x.profit, 0));
    }
    assert.equal(jobSequencing(jobs).profit, best);
  }
});

test('greedy: activity selection (CLRS 16.1) and brute force', () => {
  const a = activitySelection(parseActivities('A1 1 4\nA2 3 5\nA3 0 6\nA4 5 7\nA5 3 9\nA6 5 9\nA7 6 10\nA8 8 11\nA9 8 12\nA10 2 14\nA11 12 16'));
  assert.deepEqual(a.chosen.map((x) => x.name), ['A1', 'A4', 'A8', 'A11']);
  // back-to-back activities are compatible
  assert.equal(activitySelection(parseActivities('P 0 2\nQ 2 4\nR 4 6')).chosen.length, 3);
  const next = rng(23);
  for (let round = 0; round < 150; round++) {
    const acts = Array.from({ length: 1 + next(8) }, (_, i) => {
      const start = next(10);
      return { index: i, name: `A${i}`, start, finish: start + 1 + next(5) };
    });
    let best = 0;
    for (let mask = 0; mask < 1 << acts.length; mask++) {
      const chosen = acts.filter((_, i) => (mask >> i) & 1).sort((x, y) => x.start - y.start);
      if (chosen.every((x, i) => i === 0 || chosen[i - 1].finish <= x.start)) best = Math.max(best, chosen.length);
    }
    assert.equal(activitySelection(acts).chosen.length, best);
  }
});

test('greedy: optimal merge pattern (Horowitz-Sahni 2, 3, 5, 7, 9, 13) and brute force', () => {
  const m = optimalMerge([2, 3, 5, 7, 9, 13]);
  assert.equal(m.total, 93);
  assert.deepEqual(m.steps.map((s) => s.merged), [5, 10, 16, 23, 39]);
  assert.deepEqual(m.steps.at(-1).left, [39]);
  const cheapest = (xs) => {
    if (xs.length === 1) return 0;
    let best = Infinity;
    for (let i = 0; i < xs.length; i++) {
      for (let j = i + 1; j < xs.length; j++) {
        const rest = xs.filter((_, k) => k !== i && k !== j);
        best = Math.min(best, xs[i] + xs[j] + cheapest([...rest, xs[i] + xs[j]]));
      }
    }
    return best;
  };
  const next = rng(5);
  for (let round = 0; round < 60; round++) {
    const sizes = Array.from({ length: 2 + next(5) }, () => 1 + next(30));
    assert.equal(optimalMerge(sizes).total, cheapest(sizes));
  }
});

test('greedy: bad input is rejected with a clear message', () => {
  fails('greedy-algorithms-trace', { items: '10' }, /Line 1: enter weight and value/);
  fails('greedy-algorithms-trace', { items: '0 5' }, /weight must be a number above 0/);
  fails('greedy-algorithms-trace', { items: '5 -2' }, /value must be a number from 0/);
  fails('greedy-algorithms-trace', { items: '' }, /Enter items/);
  fails('greedy-algorithms-trace', { capacity: '' }, /capacity/);
  fails('greedy-algorithms-trace', { problem: 'jobs', jobs: 'J1 0 5' }, /deadline must be a whole number from 1/);
  fails('greedy-algorithms-trace', { problem: 'jobs', jobs: 'J1 2 5\nJ1 1 4' }, /used twice/);
  fails('greedy-algorithms-trace', { problem: 'jobs', jobs: 'bad name 2 5' }, /Line 1/);
  fails('greedy-algorithms-trace', { problem: 'activity', acts: 'A 5 5' }, /finish must be after start/);
  fails('greedy-algorithms-trace', { problem: 'merge', files: '7' }, /at least two/);
  fails('greedy-algorithms-trace', { problem: 'merge', files: '4, 2.5' }, /whole number/);
  fails('greedy-algorithms-trace', { problem: 'merge', files: Array.from({ length: 31 }, () => 3).join(' ') }, /at most 30/);
  assert.throws(() => parseItems(Array.from({ length: 31 }, () => '1 1').join('\n')), /at most 30/);
});

test('greedy: inputs of the other problems may be blank', () => {
  assert.ok(calc('greedy-algorithms-trace', { problem: 'merge', items: '', jobs: '', acts: '', capacity: '' }).ok);
  assert.ok(calc('greedy-algorithms-trace', { problem: 'knapsack', jobs: '', acts: '', files: '' }).ok);
});

test('greedy: decimal weights and values work and equal ratios stay in typed order', () => {
  const k = fractionalKnapsack(parseItems('0.1 0.3\n0.3 0.9\n0.5 2'), 0.7);
  assert.deepEqual(k.steps.map((s) => s.id), [3, 1, 2]);
  near(k.total, 2.6);
  near(k.used, 0.7);
  near(ok('greedy-algorithms-trace', { items: '0.1 0.3\n0.3 0.9\n0.5 2', capacity: 0.7 }).rows[0].value, 2.6);
});

// ---------------------------------------------------------------- number-system-conversion-steps

const NUM = 'number-system-conversion-steps';
const conv = (value, from, to, digits = 8) => convertNumber(value, from, to, digits);
const bigOf = (text, base) => [...text.replace('.', '')].reduce((n, ch) => n * BigInt(base) + BigInt(parseInt(ch, 36)), 0n);

test('number conversion: the Class 11 worked example 25.625 to binary, with working', () => {
  const r = rows(NUM);
  assert.equal(r['Converted number'], '11001.101');
  assert.equal(r['Exact decimal value'], '25.625');
  assert.equal(r['Fraction digits'], 'Ends exactly after 3 digits');
  const table = ok(NUM).table;
  assert.deepEqual(table.head, ['Part', 'Working', 'Digit', 'Carried on']);
  const div = table.rows.filter((x) => x[0] === 'Integer ÷ 2');
  assert.deepEqual(div.map((x) => x[1]), ['25 ÷ 2 = 12 remainder 1', '12 ÷ 2 = 6 remainder 0', '6 ÷ 2 = 3 remainder 0', '3 ÷ 2 = 1 remainder 1', '1 ÷ 2 = 0 remainder 1']);
  assert.equal(div.map((x) => x[2]).reverse().join(''), '11001');
  const mul = table.rows.filter((x) => x[0] === 'Fraction × 2');
  assert.deepEqual(mul.map((x) => [x[1], x[2], x[3]]), [['0.625 × 2 = 1.25', '1', '0.25'], ['0.25 × 2 = 0.5', '0', '0.5'], ['0.5 × 2 = 1', '1', '0']]);
  assert.equal(table.rows.length, 8);
});

test('number conversion: place values give binary, octal and hex to decimal', () => {
  assert.equal(conv('1101.011', 2, 10).converted, '13.375');
  const t = conv('1101.011', 2, 10).rows;
  assert.equal(t.length, 7);
  assert.deepEqual(t[0].slice(0, 3), ['Place value', '1 × 2³ = 8', '1']);
  assert.deepEqual(t[4].slice(0, 2), ['Place value', '0 × 2⁻¹ = 0']);
  assert.equal(t[6][3], '13.375');
  assert.equal(conv('FF.8', 16, 10).converted, '255.5');
  assert.deepEqual(conv('FF.8', 16, 10).rows[0].slice(0, 3), ['Place value', '15 × 16¹ = 240', 'F (15)']);
  assert.equal(conv('777', 8, 10).converted, '511');
  assert.equal(conv('Z', 36, 10).converted, '35');
  assert.equal(conv('10', 36, 10).converted, '36');
  assert.equal(conv('0xFF', 16, 10).converted, '255');
  assert.equal(conv('0b101', 2, 10).converted, '5');
  assert.equal(conv('0o17', 8, 10).converted, '15');
  assert.equal(conv('0b11', 16, 10).converted, '2833');
});

test('number conversion: binary to octal and hex by grouping bits', () => {
  assert.equal(groupSize(2, 16), 4);
  assert.equal(groupSize(8, 2), 3);
  assert.equal(groupSize(8, 16), 0);
  assert.equal(groupSize(2, 10), 0);
  assert.equal(groupSize(32, 2), 5);
  const hex = conv('11001.101', 2, 16);
  assert.equal(hex.converted, '19.A');
  assert.deepEqual(hex.rows.map((x) => [x[0], x[1]]), [['Group integer bits', '0001 = 1'], ['Group integer bits', '1001 = 9'], ['Group fraction bits', '1010 = 10']]);
  assert.match(hex.shortcut, /Group the bits in 4s/);
  assert.equal(conv('11001.101', 2, 8).converted, '31.5');
  assert.equal(conv('1111 0000.1', 2, 16).converted, 'F0.8');
  assert.equal(conv('0.0000', 2, 16).converted, '0');
  assert.equal(conv('.1', 2, 16).converted, '0.8');
  assert.equal(conv('1', 2, 16, 1).fraction, '');
  assert.equal(conv('1F.8', 16, 2).converted, '11111.1');
  assert.deepEqual(conv('1F.8', 16, 2).rows.map((x) => x[1]), ['1 = 0001', '15 = 1111', '8 = 1000']);
  assert.equal(conv('7.4', 8, 2).converted, '111.1');
  assert.equal(conv('0.0', 16, 2).converted, '0');
  assert.equal(conv('1011', 2, 4).converted, '23');
  assert.equal(conv('11111', 2, 32).converted, 'V');
  assert.equal(conv('A', 16, 2).converted, '1010');
  assert.match(conv('A', 16, 2).shortcut, /each base-16 digit as 4 bits/);
});

test('number conversion: repeating fractions are detected, shown cut and never rounded', () => {
  const r = conv('0.1', 10, 2);
  assert.equal(r.converted, '0.00011001…');
  assert.match(r.fraction, /\.0\(0011\)/);
  assert.equal(r.decimal, '0.1');
  const last = r.rows.at(-1);
  assert.match(last[1], /0\.2 came up before \(step 2\)/);
  assert.deepEqual(r.rows.filter((x) => x[0] === 'Fraction × 2').slice(0, 5).map((x) => x[2]), ['0', '0', '0', '1', '1']);
  assert.equal(conv('0.1', 10, 2, 3).converted, '0.000…');
  assert.equal(conv('0.1', 10, 2, 40).converted, `0.${`0${'0011'.repeat(10)}`.slice(0, 40)}…`);
  assert.equal(conv('0.1', 3, 10).decimal, '0.(3)');
  assert.equal(conv('0.1', 3, 10).converted, '0.33333333…');
  assert.equal(conv('0.1', 7, 10).decimal, '0.(142857)');
  assert.equal(conv('0.1', 10, 3).converted, '0.00220022…');
  assert.match(conv('0.1', 10, 3).fraction, /\(0022\)/);
  assert.equal(conv('0.2', 10, 2, 10).converted, '0.0011001100…');
  assert.equal(conv('1.6', 10, 6, 4).converted, '1.3333…');
  assert.equal(decimalText(1n, 6n), '0.1(6)');
  assert.equal(decimalText(25n, 8n), '3.125');
  assert.equal(conv('1.5', 10, 3, 6).converted, '1.111111…');
});

test('number conversion: expansions that end late or never end within the scan are reported honestly', () => {
  const late = conv('0.000000000001', 2, 10, 8);
  assert.equal(late.decimal, '0.000244140625');
  assert.equal(late.converted, '0.00024414…');
  assert.equal(late.fraction, 'Ends after 12 digits; only the first 8 are shown');
  assert.equal(conv('0.000000000001', 2, 10, 12).converted, '0.000244140625');
  assert.equal(conv('0.000000000001', 2, 10, 12).fraction, 'Ends exactly after 12 digits');
  const long = conv('0.00001', 7, 10, 6);
  assert.match(long.decimal, /^0\.\d{20}…$/);
  assert.match(long.fraction, /longer than 400 digits/);
  const res = fractionDigits(1n, 1000003n, 10n);
  assert.equal(res.kind, 'long');
  assert.equal(res.steps.length, 400);
  assert.deepEqual([fractionDigits(1n, 7n, 10n).start, fractionDigits(1n, 7n, 10n).steps.length], [0, 6]);
  assert.deepEqual([fractionDigits(1n, 6n, 10n).start, fractionDigits(1n, 6n, 10n).steps.length], [1, 2]);
  assert.equal(fractionDigits(0n, 5n, 10n).kind, 'ends');
});

test('number conversion: signs, zero and layout of the input', () => {
  assert.equal(conv('-25.625', 10, 2).converted, '-11001.101');
  assert.equal(conv('-25.625', 10, 2).decimal, '-25.625');
  assert.equal(conv('+5', 10, 2).converted, '101');
  assert.equal(conv('−5', 10, 2).converted, '-101');
  assert.equal(conv('-0', 10, 2).converted, '0');
  assert.equal(conv('-0.0', 10, 16).decimal, '0');
  assert.equal(conv('0', 10, 2).rows.length, 0);
  assert.equal(conv('.5', 10, 2).converted, '0.1');
  assert.equal(conv('5.', 10, 2).converted, '101');
  assert.equal(conv('1_000 0001', 2, 10).converted, '129');
  assert.equal(conv('ff', 16, 10).converted, '255');
  assert.deepEqual(parseNumber('Ab.C', 16), { neg: false, int: [10, 11], frac: [12] });
  assert.equal(conv('00025.62500', 10, 2).converted, '11001.101');
  assert.equal(conv('255', 10, 16).converted, 'FF');
  assert.equal(conv('255', 10, 36).converted, '73');
  assert.equal(conv('0.5', 10, 36).converted, '0.I');
});

test('number conversion: integer part agrees with BigInt for every pair of bases 2 to 36', () => {
  const next = rng(11);
  for (let i = 0; i < 400; i++) {
    const from = 2 + next(35);
    let to = 2 + next(35);
    if (to === from) to = to === 36 ? 2 : to + 1;
    const text = Array.from({ length: 1 + next(25) }, () => next(from).toString(36)).join('');
    const out = conv(text, from, to).converted;
    assert.equal(out, bigOf(text, from).toString(to).toUpperCase(), `${text} base ${from} → ${to}`);
    if (from !== 10) assert.equal(conv(text, from, 10).decimal, bigOf(text, from).toString());
  }
});

test('number conversion: fraction digits agree with an independent digit formula', () => {
  const next = rng(23);
  for (let i = 0; i < 400; i++) {
    const from = 2 + next(35);
    let to = 2 + next(35);
    if (to === from) to = to === 36 ? 2 : to + 1;
    const int = Array.from({ length: next(5) }, () => next(from).toString(36)).join('');
    const frac = Array.from({ length: 1 + next(6) }, () => next(from).toString(36)).join('');
    const digits = 1 + next(12);
    const N = bigOf(int + frac, from);
    const D = BigInt(from) ** BigInt(frac.length);
    // Binary, octal and hex shortcuts are exact whatever the digit limit.
    const count = groupSize(from, to) ? 5 * frac.length : digits;
    const expected = Array.from({ length: count }, (_, k) => ((N * BigInt(to) ** BigInt(k + 1) / D) % BigInt(to)).toString(to).toUpperCase()).join('');
    const out = conv(`${int || '0'}.${frac}`, from, to, digits).converted;
    const [w, f = ''] = out.replace('…', '').split('.');
    assert.equal(w, (N / D).toString(to).toUpperCase(), `${int}.${frac} base ${from} → ${to}`);
    // A cut-off result shows exactly `digits` digits; an exact one shows them without trailing zeros.
    assert.equal(out.endsWith('…') ? f : f.padEnd(count, '0'), expected, `${int}.${frac} base ${from} → ${to}, ${digits} digits`);
  }
});

test('number conversion: binary-friendly values match the JavaScript radix output', () => {
  const next = rng(5);
  for (let i = 0; i < 300; i++) {
    const x = next(1 << 24) / 2 ** next(13);
    if (x >= 4096) continue;
    for (const base of [2, 4, 8, 16, 32]) {
      assert.equal(conv(String(x), 10, base, 40).converted, x.toString(base).toUpperCase(), `${x} → base ${base}`);
      assert.equal(conv(x.toString(base), base, 10, 40).converted, String(x), `${x.toString(base)} base ${base} → 10`);
    }
  }
});

test('number conversion: long values keep exact digits and a bounded working table', () => {
  const out = conv('Z'.repeat(59), 36, 2, 40);
  assert.equal(out.converted, bigOf('Z'.repeat(59), 36).toString(2));
  assert.equal(out.decimal, bigOf('Z'.repeat(59), 36).toString());
  assert.equal(out.rows.length, 59 + 101);
  assert.match(out.rows.at(-1)[1], new RegExp(`^… ${out.converted.length - 100} more divisions`));
  const frac = conv(`.${'V'.repeat(59)}`, 32, 10, 40);
  assert.equal(frac.fraction, 'Ends after 295 digits; only the first 40 are shown');
  assert.ok(frac.rows.length <= 201);
  assert.equal(integerSteps(0n, 2n).length, 1);
  assert.deepEqual(integerSteps(10n, 2n).map((s) => s.r), [0, 1, 0, 1]);
});

test('number conversion: the tool shows the rows, hides empty tables and rejects bad input', () => {
  const t = ok(NUM, { value: '0', from: 10, to: 2 });
  assert.equal(t.table, undefined);
  assert.equal(t.rows[0].value, '0');
  assert.equal(ok(NUM, { value: '25.625', from: 10, to: 16 }).rows[0].hint, 'Base 16 (hexadecimal)');
  assert.equal(ok(NUM, { value: '25.625', from: 10, to: 7 }).rows[0].hint, 'Base 7');
  fails(NUM, { value: '' }, /required/);
  fails(NUM, { value: '-' }, /Enter a number/);
  fails(NUM, { value: '.' }, /Enter a number/);
  fails(NUM, { value: '1.2.3' }, /one radix point/);
  fails(NUM, { value: '12', from: 2, to: 10 }, /"2" is not a digit in base 2; use 0-1/);
  fails(NUM, { value: '1G', from: 16 }, /"G" is not a digit in base 16; use 0-9 and A-F/);
  fails(NUM, { value: '1B', from: 11 }, /use 0-9 and A\b/);
  fails(NUM, { value: '1😀' }, /not a digit in base 10/);
  fails(NUM, { value: '1', from: 5, to: 5 }, /two different bases/);
  fails(NUM, { value: '1', from: 1 }, /From base must be at least 2/);
  fails(NUM, { value: '1', to: 37 }, /To base must be at most 36/);
  fails(NUM, { value: '1', digits: 0 }, /Fraction digits must be at least 1/);
  fails(NUM, { value: '1'.repeat(61) }, /too long/);
});

// ---------------------------------------------------------------- string-matching-trace

const SM = 'string-matching-trace';
const eqCase = equality(false);
const split = chars;
// Independent definitions: every overlapping occurrence by direct comparison, and the longest proper border of each prefix.
const occurrences = (t, p) => Array.from({ length: Math.max(0, t.length - p.length + 1) }, (_, s) => s).filter((s) => p.every((c, k) => t[s + k] === c));
const borders = (p) => p.map((_, i) => {
  for (let len = i; len > 0; len--) if (p.slice(0, len).join('') === p.slice(i + 1 - len, i + 1).join('')) return len;
  return 0;
});
// Polynomial hash of a window evaluated directly with BigInt (no rolling update).
const directHash = (cs, base, mod) => Number(cs.reduce((h, c) => (h * BigInt(base) + BigInt(c.codePointAt(0))) % BigInt(mod), 0n));

test('string matching: the classic KMP example (text ABABDABACDABABCABAB, pattern ABABCABAB)', () => {
  const r = rows(SM);
  assert.equal(r['Match positions (0-based index)'], '10');
  assert.equal(r['Prefix table π (LPS)'], '0 0 1 2 0 1 2 3 4');
  assert.equal(r.Pattern, 'A B A B C A B A B');
  assert.equal(r['Character comparisons'], 23);
  assert.equal(r['Comparisons to build the prefix table'], 9);
  assert.equal(r['Naive method would compare'], 29);
  assert.equal(r['Shifts tried'], 8);
  const t = ok(SM).table;
  assert.deepEqual(t.head, ['Shift', 'Text window', 'Skipped', 'Compared', 'Result']);
  assert.deepEqual(t.rows.map((x) => x[0]), [0, 2, 4, 5, 7, 8, 9, 10]);
  assert.deepEqual(t.rows[0], [0, 'ABABDABAC', 0, 'A=A B=B A=A B=B D≠C', 'Mismatch at pattern index 4; π[3] = 2, so shift by 2']);
  assert.deepEqual(t.rows[1].slice(2, 4), [2, 'D≠A']);
  assert.equal(t.rows[7][4], 'Match at 10; π[8] = 4 is kept for an overlapping match');
  const naive = rows(SM, { algo: 'naive' });
  assert.equal(naive['Match positions (0-based index)'], '10');
  assert.equal(naive['Character comparisons'], 29);
  assert.equal(naive['Shifts tried'], 11);
  const nt = ok(SM, { algo: 'naive' }).table;
  assert.deepEqual(nt.rows[0], [0, 'ABABDABAC', 'A=A B=B A=A B=B D≠C', 'Mismatch at pattern index 4 (5 comparisons)']);
  assert.deepEqual(nt.rows[1], [1, 'BABDABACD', 'B≠A', 'Mismatch at pattern index 0 (1 comparison)']);
  assert.equal(nt.rows[10][3], 'Match (9 comparisons)');
});

test('string matching: prefix tables from the textbooks and by the definition of a border', () => {
  const table = (s) => prefixTable(split(s), eqCase).pi.join(' ');
  assert.equal(table('ABABCABAB'), '0 0 1 2 0 1 2 3 4');
  assert.equal(table('AAAA'), '0 1 2 3');
  assert.equal(table('AABAAAB'), '0 1 0 1 2 2 3');
  assert.equal(table('AAACAAAAAC'), '0 1 2 0 1 2 3 3 3 4');
  assert.equal(table('abcabcabc'), '0 0 0 1 2 3 4 5 6');
  assert.equal(table('A'), '0');
  assert.equal(table('ABCD'), '0 0 0 0');
  const next = rng(7);
  for (let round = 0; round < 200; round++) {
    const p = Array.from({ length: 1 + next(14) }, () => 'ab'[next(2)]);
    assert.deepEqual(prefixTable(p, eqCase).pi, borders(p), p.join(''));
    assert.ok(prefixTable(p, eqCase).comparisons <= 2 * p.length);
  }
});

test('string matching: Rabin–Karp hashes equal the direct polynomial hash and spurious hits are flagged', () => {
  const r = rows(SM, { algo: 'rk' });
  assert.equal(r['Match positions (0-based index)'], '10');
  assert.equal(r['Pattern hash'], directHash(split('ABABCABAB'), 256, 101));
  assert.equal(r['Spurious hits'], 1);
  assert.equal(r['Character comparisons'], 10);
  const t = ok(SM, { algo: 'rk' }).table;
  assert.deepEqual(t.head, ['Shift', 'Text window', 'Window hash', 'Compared', 'Result']);
  assert.equal(t.rows[6][4], 'Spurious hit: equal hashes, different characters (1 comparison)');
  assert.equal(t.rows[10][4], 'Match (9 comparisons)');
  assert.equal(t.rows[0][4], 'Hashes differ: no characters compared');
  const tiny = rabinKarp(split('ABC'), split('BC'), eqCase, { base: 256, mod: 101, ci: false });
  assert.equal(tiny.patternHash, 96);
  assert.deepEqual(tiny.rows.map((x) => x[2]), [41, 96]);
  assert.deepEqual(tiny.matches, [1]);
  const next = rng(41);
  for (let round = 0; round < 150; round++) {
    const text = Array.from({ length: 1 + next(40) }, () => 'abc'[next(3)]);
    const pattern = Array.from({ length: 1 + next(Math.min(6, text.length)) }, () => 'abc'[next(3)]);
    const base = 2 + next(300);
    const mod = 2 + next(150);
    const got = rabinKarp(text, pattern, eqCase, { base, mod, ci: false });
    const ph = directHash(pattern, base, mod);
    assert.equal(got.patternHash, ph);
    got.rows.forEach((row, s) => assert.equal(row[2], directHash(text.slice(s, s + pattern.length), base, mod), `window ${s}`));
    assert.deepEqual(got.matches, occurrences(text, pattern));
    const equalHash = got.rows.filter((row) => row[2] === ph).length;
    assert.equal(got.spurious, equalHash - got.matches.length);
    assert.ok(got.comparisons >= pattern.length * got.matches.length);
  }
});

test('string matching: all three algorithms find every overlapping occurrence, as a brute-force search does', () => {
  const next = rng(99);
  for (let round = 0; round < 300; round++) {
    const text = Array.from({ length: 1 + next(40) }, () => 'ab'[next(2)]);
    const pattern = Array.from({ length: 1 + next(Math.min(8, text.length)) }, () => 'ab'[next(2)]);
    const expected = occurrences(text, pattern);
    const naive = naiveSearch(text, pattern, eqCase);
    const kmp = kmpSearch(text, pattern, eqCase);
    assert.deepEqual(naive.matches, expected, `${text.join('')} / ${pattern.join('')}`);
    assert.deepEqual(kmp.matches, expected, `${text.join('')} / ${pattern.join('')}`);
    assert.equal(naive.rows.length, text.length - pattern.length + 1);
    assert.ok(naive.comparisons >= text.length - pattern.length + 1 && naive.comparisons <= (text.length - pattern.length + 1) * pattern.length);
    assert.ok(kmp.comparisons <= 2 * text.length, `KMP used ${kmp.comparisons} comparisons on ${text.length} characters`);
    assert.ok(kmp.rows.length <= text.length - pattern.length + 1);
    const shifts = kmp.rows.map((x) => x[0]);
    assert.deepEqual(shifts, [...shifts].sort((a, b) => a - b));
    assert.equal(new Set(shifts).size, shifts.length, 'each shift is tried once');
  }
  assert.equal(rows(SM, { algo: 'naive', text: 'AAAAA', pattern: 'AA' })['Match positions (0-based index)'], '0, 1, 2, 3');
  assert.equal(rows(SM, { algo: 'kmp', text: 'AAAAA', pattern: 'AA' })['Match positions (0-based index)'], '0, 1, 2, 3');
  assert.equal(rows(SM, { algo: 'rk', text: 'AAAAA', pattern: 'AA' })['Match positions (0-based index)'], '0, 1, 2, 3');
  assert.equal(rows(SM, { algo: 'kmp', text: 'AAAAA', pattern: 'AA' })['Character comparisons'], 5);
});

test('string matching: worst cases, case folding, symbols and text in other scripts', () => {
  const nm = (algo, extra) => rows(SM, { algo, ...extra });
  const worst = { text: 'a'.repeat(40), pattern: `${'a'.repeat(9)}b` };
  assert.equal(nm('naive', worst)['Character comparisons'], (40 - 10 + 1) * 10);
  assert.ok(nm('kmp', worst)['Character comparisons'] <= 80);
  assert.equal(nm('kmp', worst)['Match positions (0-based index)'], 'none');
  assert.equal(nm('naive', { text: 'a'.repeat(40), pattern: `b${'a'.repeat(9)}` })['Character comparisons'], 31);
  assert.equal(nm('kmp', { text: 'aBc', pattern: 'AbC', ci: true })['Match positions (0-based index)'], '0');
  assert.equal(nm('kmp', { text: 'aBc', pattern: 'AbC' })['Match positions (0-based index)'], 'none');
  assert.equal(nm('rk', { text: 'aBc', pattern: 'AbC', ci: true })['Match positions (0-based index)'], '0');
  assert.equal(nm('rk', { text: 'aBc', pattern: 'AbC', ci: true })['Spurious hits'], 0);
  assert.equal(nm('naive', { text: 'same', pattern: 'same' })['Match positions (0-based index)'], '0');
  assert.equal(nm('naive', { text: 'a b a b', pattern: 'b a' })['Match positions (0-based index)'], '2');
  assert.equal(ok(SM, { algo: 'naive', text: 'a b', pattern: 'a b' }).table.rows[0][2], 'a=a ␣=␣ b=b');
  assert.equal(nm('naive', { text: '😀a😀', pattern: '😀' })['Match positions (0-based index)'], '0, 2');
  assert.equal(ok(SM, { algo: 'kmp', text: 'नमस्ते दुनिया नमस्ते', pattern: 'नमस्ते' }).rows[0].hint, '2 matches');
  assert.equal(split('e\u0301x').length, 2);
  assert.equal(ok(SM, { algo: 'kmp', text: 'abab', pattern: 'xyz' }).rows[0].hint, '0 matches');
  assert.equal(ok(SM, { text: 'abab', pattern: 'ab' }).rows[0].hint, '2 matches');
  assert.equal(ok(SM, { text: 'ab', pattern: 'ab' }).rows[0].hint, '1 match');
  assert.equal(ok(SM, { algo: 'naive', text: 'a'.repeat(200), pattern: 'a' }).table.rows.length, 200);
  const long = ok(SM, { algo: 'naive', text: 'a'.repeat(200), pattern: 'a'.repeat(50) }).table;
  assert.equal(long.rows.length, 151);
  assert.match(long.rows[0][2], /… \(50 in all\)$/);
});

test('string matching: bad input is rejected with a clear message', () => {
  fails(SM, { text: 'abc', pattern: 'abcd' }, /pattern \(4 characters\) is longer than the text \(3\)/);
  fails(SM, { pattern: '' }, /Pattern is required/);
  fails(SM, { text: '' }, /Text is required/);
  fails(SM, { text: 'x'.repeat(201) }, /Text is too long \(max 200 characters\)/);
  fails(SM, { pattern: 'x'.repeat(51) }, /Pattern is too long \(max 50 characters\)/);
  fails(SM, { algo: 'rk', base: '' }, /Enter the radix and the modulus/);
  fails(SM, { algo: 'rk', mod: '' }, /Enter the radix and the modulus/);
  fails(SM, { algo: 'rk', base: 1 }, /Radix must be at least 2/);
  fails(SM, { algo: 'rk', mod: 1000004 }, /Modulus must be at most 1000003/);
  ok(SM, { algo: 'kmp', base: '', mod: '' });
  ok(SM, { algo: 'rk', base: 65536, mod: 1000003 });
  ok(SM, { algo: 'rk', base: 2, mod: 2, text: 'ab'.repeat(50), pattern: 'abab' });
});

// ---------------------------------------------------------------- cs-stack-queue-simulator

const SQ = 'cs-stack-queue-simulator';
const sim = (structure, text, capacity = 0) => simulate(structure, parseOps(text, structure), capacity);
const results = (r) => r.steps.map((s) => s[2]);

test('stack and queue simulator: the default stack run ends empty', () => {
  const r = rows(SQ);
  assert.equal(r['Final contents'], 'Empty');
  assert.equal(r['Overflow events'], 0);
  assert.equal(r['Underflow events'], 0);
  assert.equal(r['Values returned, in order'], '30, 20, 40, 20, 10');
  assert.equal(r['Largest size reached'], 3);
  assert.equal(r['Python: push x'], 'stack.append(x)');
  assert.equal(r['Python: pop'], 'stack.pop()');
  const t = ok(SQ).table;
  assert.deepEqual(t.head, ['Step', 'Operation', 'Result', 'Stack (bottom → top)', 'Size', 'Top index']);
  assert.equal(t.rows.length, 9);
  assert.deepEqual(t.rows[0], [1, 'push 10', '–', '[10]', 1, 0]);
  assert.deepEqual(t.rows[3], [4, 'pop', '30', '[10, 20]', 2, 1]);
  assert.deepEqual(t.rows[4], [5, 'peek', '20', '[10, 20]', 2, 1]);
  assert.deepEqual(t.rows[8], [9, 'pop', '10', '[]', 0, -1]);
});

test('stack and queue simulator: overflow and underflow are counted, and values named like errors are not', () => {
  const s = sim('stack', 'pop\npeek\npush 1\npush 2\npush 3\npop', 2);
  assert.deepEqual(results(s), ['Underflow', 'Underflow', '–', '–', 'Overflow', '2']);
  assert.deepEqual([s.overflow, s.underflow, s.peak, s.final, s.size], [1, 2, 2, '[1]', 1]);
  const named = sim('stack', 'push Overflow\npop\npush Underflow\npop');
  assert.deepEqual(results(named), ['–', 'Overflow', '–', 'Underflow']);
  assert.deepEqual([named.overflow, named.underflow], [0, 0]);
  const q = sim('queue', 'enqueue a\nenqueue b\nenqueue c\ndequeue\npeek\ndequeue\ndequeue\ndequeue', 2);
  assert.deepEqual(results(q), ['–', '–', 'Overflow', 'a', 'b', 'b', 'Underflow', 'Underflow']);
  assert.deepEqual([q.overflow, q.underflow, q.returned.join()], [1, 2, 'a,b,b']);
  assert.deepEqual(q.steps[1].slice(3), ['[a, b]', 2, 'a', 'b']);
  assert.equal(sim('stack', 'push 1\npush 2\npush 3', 0).overflow, 0);
  const limit = ok(SQ, { ops: 'push 1\npush 2\npush 3', capacity: 2 });
  assert.equal(limit.rows[1].value, 1);
  assert.equal(limit.rows[0].value, '[1, 2]');
});

test('stack and queue simulator: a circular queue wraps round the array', () => {
  const r = sim('circular', 'enqueue 10\nenqueue 20\nenqueue 30\nenqueue 99\ndequeue\nenqueue 40\npeek\ndequeue\ndequeue\ndequeue\ndequeue', 3);
  assert.deepEqual(r.head, ['Step', 'Operation', 'Result', 'Array (index 0, 1, …)', 'Size', 'Front index', 'Rear index']);
  assert.deepEqual(r.steps.map((s) => s.slice(2)), [
    ['–', '[10, _, _]', 1, 0, 0],
    ['–', '[10, 20, _]', 2, 0, 1],
    ['–', '[10, 20, 30]', 3, 0, 2],
    ['Overflow', '[10, 20, 30]', 3, 0, 2],
    ['10', '[_, 20, 30]', 2, 1, 2],
    ['–', '[40, 20, 30]', 3, 1, 0],
    ['20', '[40, 20, 30]', 3, 1, 0],
    ['20', '[40, _, 30]', 2, 2, 0],
    ['30', '[40, _, _]', 1, 0, 0],
    ['40', '[_, _, _]', 0, 1, '–'],
    ['Underflow', '[_, _, _]', 0, 1, '–'],
  ]);
  assert.deepEqual([r.overflow, r.underflow, r.peak], [1, 1, 3]);
  const one = sim('circular', 'enqueue a\nenqueue b\ndequeue\nenqueue c\ndequeue', 1);
  assert.deepEqual(results(one), ['–', 'Overflow', 'a', '–', 'c']);
});

test('stack and queue simulator: a circular queue gives the same results as a bounded queue on random runs', () => {
  const next = rng(13);
  for (let round = 0; round < 150; round++) {
    const capacity = 1 + next(6);
    const text = Array.from({ length: 1 + next(30) }, (_, i) => ['enqueue', 'dequeue', 'peek'][next(3)].replace(/^enqueue$/, `enqueue v${i}`)).join('\n');
    const circular = sim('circular', text, capacity);
    const queue = sim('queue', text, capacity);
    assert.deepEqual(results(circular), results(queue), text);
    assert.deepEqual([circular.overflow, circular.underflow, circular.peak], [queue.overflow, queue.underflow, queue.peak]);
    circular.steps.forEach((s, i) => {
      const cells = s[3].slice(1, -1).split(', ');
      const inOrder = Array.from({ length: s[4] }, (_, k) => cells[(s[5] + k) % capacity]);
      assert.equal(`[${inOrder.join(', ')}]`, queue.steps[i][3], `step ${i + 1} of ${text}`);
      assert.equal(s[6], s[4] ? (s[5] + s[4] - 1) % capacity : '–');
    });
  }
});

test('stack and queue simulator: a deque works at both ends', () => {
  const d = sim('deque', 'insertrear 1\ninsertrear 2\ninsertfront 0\npeekfront\npeekrear\ndeletefront\ndeleterear\ndeletefront\ndeletefront\ndeleterear\npeekrear');
  assert.deepEqual(results(d), ['–', '–', '–', '0', '2', '0', '2', '1', 'Underflow', 'Underflow', 'Underflow']);
  assert.deepEqual(d.steps.map((s) => s[3]), ['[1]', '[1, 2]', '[0, 1, 2]', '[0, 1, 2]', '[0, 1, 2]', '[1, 2]', '[1]', '[]', '[]', '[]', '[]']);
  assert.deepEqual(d.steps[2].slice(4), [3, '0', '2']);
  assert.deepEqual(d.steps[7].slice(4), [0, '–', '–']);
  assert.deepEqual([d.overflow, d.underflow], [0, 3]);
  const bounded = sim('deque', 'insertfront a\ninsertrear b\ninsertfront c\ninsertrear d\ndeletefront', 2);
  assert.deepEqual(results(bounded), ['–', '–', 'Overflow', 'Overflow', 'a']);
  assert.equal(bounded.final, '[b]');
});

test('stack and queue simulator: the priority queue serves the smallest number first and keeps arrival order on ties', () => {
  const p = sim('priority', 'enqueue print 3\nenqueue scan 1\nenqueue mail 3\nenqueue fax 1\npeek\ndequeue\ndequeue\ndequeue\ndequeue\ndequeue');
  assert.deepEqual(results(p), ['–', '–', '–', '–', 'scan:1', 'scan:1', 'fax:1', 'print:3', 'mail:3', 'Underflow']);
  assert.equal(p.steps[3][3], '[scan:1, fax:1, print:3, mail:3]');
  assert.equal(p.steps[3][5], 'scan:1');
  assert.deepEqual(p.head.slice(3), ['Queue (front → back, value:priority)', 'Size', 'Front']);
  const next = rng(77);
  for (let round = 0; round < 100; round++) {
    const model = [];
    const lines = [];
    const expected = [];
    const count = 1 + next(30);
    for (let i = 0; i < count; i++) {
      if (next(3) === 0) {
        lines.push('dequeue');
        // The smallest priority number, and the earliest arrival among equals.
        const best = model.reduce((b, e) => (b === undefined || e.p < b.p || (e.p === b.p && e.seq < b.seq) ? e : b), undefined);
        if (best) model.splice(model.indexOf(best), 1);
        expected.push(best ? `v${best.seq}:${best.p}` : 'Underflow');
      } else {
        const p2 = next(4) - 1;
        lines.push(`enqueue v${i} ${p2}`);
        model.push({ seq: i, p: p2 });
        expected.push('–');
      }
    }
    assert.deepEqual(results(sim('priority', lines.join('\n'))), expected, lines.join(' | '));
  }
});

test('stack and queue simulator: operations are read leniently and bad lines are reported by number', () => {
  assert.deepEqual(parseOps('PUSH(5)\n  Pop \n\n peek', 'stack').map((o) => o.text), ['push 5', 'pop', 'peek']);
  assert.deepEqual(parseOps('Enqueue (task, 2)', 'priority')[0], { name: 'enqueue', text: 'enqueue task 2', value: 'task', priority: 2 });
  assert.deepEqual(parseOps('insertFront 7\nDeleteRear', 'deque').map((o) => o.name), ['insertfront', 'deleterear']);
  fails(SQ, { ops: 'push 1\nenqueue 2' }, /Line 2: "enqueue" is not a stack operation; use push x, pop or peek/);
  fails(SQ, { ops: 'constructor' }, /not a stack operation/);
  fails(SQ, { ops: 'push' }, /Line 1: push needs 1 value/);
  fails(SQ, { ops: 'push 1 2' }, /Line 1: push needs 1 value/);
  fails(SQ, { ops: 'pop 3' }, /Line 1: pop needs no value/);
  fails(SQ, { structure: 'priority', ops: 'enqueue a' }, /Line 1: enqueue needs 2 values/);
  fails(SQ, { structure: 'priority', ops: 'enqueue a high' }, /Line 1: the priority must be a number/);
  fails(SQ, { structure: 'queue', ops: 'push 1' }, /not a queue operation; use enqueue x, dequeue or peek/);
  fails(SQ, { ops: 'push 1234567890123' }, /at most 12 characters/);
  fails(SQ, { ops: Array(81).fill('pop').join('\n') }, /at most 80 operations/);
  ok(SQ, { ops: Array(80).fill('push 1').join('\n'), capacity: 0 });
  fails(SQ, { structure: 'circular', capacity: 0, ops: 'enqueue 1' }, /circular queue needs a capacity of at least 1/);
  fails(SQ, { ops: '   ' }, /Operations is required/);
  fails(SQ, { ops: 'x'.repeat(2001) }, /too long \(max 2000 characters\)/);
  fails(SQ, { capacity: 51 }, /Capacity must be at most 50/);
  fails(SQ, { capacity: -1 }, /Capacity must be at least 0/);
});

test('stack and queue simulator: every structure shows its own columns and Python idioms', () => {
  const heads = {
    stack: ['Stack (bottom → top)', 'Size', 'Top index'],
    queue: ['Queue (front → rear)', 'Size', 'Front', 'Rear'],
    circular: ['Array (index 0, 1, …)', 'Size', 'Front index', 'Rear index'],
    deque: ['Deque (front → rear)', 'Size', 'Front', 'Rear'],
    priority: ['Queue (front → back, value:priority)', 'Size', 'Front'],
  };
  const first = { stack: 'push 1', queue: 'enqueue 1', circular: 'enqueue 1', deque: 'insertfront 1', priority: 'enqueue a 1' };
  const idioms = { stack: 3, queue: 3, circular: 3, deque: 6, priority: 3 };
  for (const [structure, ops] of Object.entries(first)) {
    const out = ok(SQ, { structure, ops, capacity: 3 });
    assert.deepEqual(out.table.head, ['Step', 'Operation', 'Result', ...heads[structure]]);
    assert.equal(out.table.rows.length, 1);
    assert.equal(out.rows.filter((r) => r.label.startsWith('Python: ')).length, idioms[structure], structure);
  }
  const queue = ok(SQ, { structure: 'queue', ops: 'enqueue 1' }).rows.find((r) => r.label === 'Python: dequeue');
  assert.equal(queue.value, 'queue.pop(0)');
  assert.match(queue.hint, /^O\(n\)/);
  assert.equal(ok(SQ, { structure: 'deque', ops: 'insertfront 1' }).rows.find((r) => r.label === 'Python: insertfront x').value, 'd.appendleft(x)');
  assert.match(ok(SQ, { structure: 'priority', ops: 'enqueue a 1' }).rows.find((r) => r.label === 'Python: enqueue x p').value, /^heapq\.heappush/);
  assert.match(ok(SQ, { structure: 'circular', ops: 'enqueue 1' }).note, /front keeps moving round the array/);
  assert.doesNotMatch(ok(SQ).note, /circular/);
});

// ---------------------------------------------------------------- bst-avl-heap-builder

const TREE = 'bst-avl-heap-builder';
const run3 = (structure, text) => build(structure, parseTreeOps(text, structure.endsWith('heap')));
const finalBracket = (structure, text) => run3(structure, text).tree.bracket;

// Reads a bracket form such as 30(20(10,-),40(-,50)); "-" alone is a missing child, "-5" a negative key.
function parseBracket(s) {
  if (s === '(empty)') return null;
  let i = 0;
  const node = () => {
    const key = /^-?\d+/.exec(s.slice(i));
    if (!key) {
      assert.equal(s[i], '-', `missing child expected in ${s} at ${i}`);
      i++;
      return null;
    }
    i += key[0].length;
    const n = { key: Number(key[0]), left: null, right: null };
    if (s[i] === '(') {
      i++;
      n.left = node();
      assert.equal(s[i++], ',');
      n.right = node();
      assert.equal(s[i++], ')');
    }
    return n;
  };
  const tree = node();
  assert.equal(i, s.length, `unread text in ${s}`);
  return tree;
}
const heightOf = (n) => (n ? 1 + Math.max(heightOf(n.left), heightOf(n.right)) : 0);
const inorderOf = (n) => (n ? [...inorderOf(n.left), n.key, ...inorderOf(n.right)] : []);
const balanced = (n) => !n || (Math.abs(heightOf(n.left) - heightOf(n.right)) <= 1 && balanced(n.left) && balanced(n.right));
const levelOf = (n) => {
  const out = [];
  for (let queue = n ? [n] : []; queue.length;) {
    const x = queue.shift();
    out.push(x.key);
    queue.push(...[x.left, x.right].filter(Boolean));
  }
  return out;
};
const rotationEvents = (action) => (action.match(/\b(LL|RR|LR|RL) rotation at/g) ?? []).map((m) => m.slice(0, 2));
const sortedUnique = (xs) => [...new Set(xs)].sort((a, b) => a - b);

test('tree builder: the default AVL run gives root 30 with children 20(10, 25) and 40(-, 50)', () => {
  const r = rows(TREE);
  assert.equal(r['Final tree'], '30(20(10,25),40(-,50))');
  assert.equal(r.Height, 3);
  assert.equal(r.Nodes, 6);
  assert.equal(r.Rotations, 4);
  assert.equal(r.Inorder, '10, 20, 25, 30, 40, 50');
  assert.equal(r.Preorder, '30, 20, 10, 25, 40, 50');
  assert.equal(r.Postorder, '10, 25, 20, 50, 40, 30');
  assert.equal(r['Level order'], '30, 20, 40, 10, 25, 50');
  const out = ok(TREE);
  assert.equal(out.rows[0].hint, 'root 30; - marks a missing child');
  assert.equal(out.rows.find((x) => x.label === 'Rotations').hint, '2 single and 1 double (a double counts as 2)');
  const t = out.table;
  assert.deepEqual(t.head, ['Step', 'Operation', 'Action', 'Tree after the step']);
  assert.deepEqual(t.rows[0], [1, 'insert 10', 'Inserted 10 as the root', '10']);
  assert.deepEqual(t.rows[1], [2, 'insert 20', 'Inserted 20 as the right child of 10', '10(-,20)']);
  assert.deepEqual(t.rows[2], [3, 'insert 30', 'Inserted 30 as the right child of 20; RR rotation at 10 (single left rotation)', '20(10,30)']);
  assert.deepEqual(t.rows[4].slice(2), ['Inserted 50 as the right child of 40; RR rotation at 30 (single left rotation)', '20(10,40(30,50))']);
  assert.deepEqual(t.rows[5].slice(2), ['Inserted 25 as the left child of 30; RL rotation at 20 (right rotation at 40, then left rotation at 20)', '30(20(10,25),40(-,50))']);
  const nbsp = '\u00a0';
  const listing = out.rows.filter((x) => String(x.value).startsWith('height '));
  assert.deepEqual(listing.map((x) => [x.label.replaceAll(nbsp, '.'), x.value]), [
    ['......50', 'height 1, balance factor 0'],
    ['...40', 'height 2, balance factor -1'],
    ['30', 'height 3, balance factor 0'],
    ['......25', 'height 1, balance factor 0'],
    ['...20', 'height 2, balance factor 0'],
    ['......10', 'height 1, balance factor 0'],
  ]);
});

test('tree builder: a BST does not rebalance, so the same keys make a lopsided tree', () => {
  assert.equal(finalBracket('bst', '10, 20, 30, 40, 50, 25'), '10(-,20(-,30(25,40(-,50))))');
  const r = rows(TREE, { structure: 'bst' });
  assert.equal(r.Height, 5);
  assert.equal(r.Rotations, undefined);
  assert.equal(run3('bst', '1 2 3 4 5 6 7').tree.height, 7);
  assert.equal(run3('avl', '1 2 3 4 5 6 7').tree.bracket, '4(2(1,3),6(5,7))');
  assert.equal(run3('avl', '1 2 3 4 5 6 7').rotations.total, 4);
  assert.equal(run3('avl', '3 2 1').tree.bracket, '2(1,3)');
  assert.match(run3('avl', '3 2 1').steps[2][2], /LL rotation at 3 \(single right rotation\)/);
  assert.match(run3('avl', '3 1 2').steps[2][2], /LR rotation at 3 \(left rotation at 1, then right rotation at 3\)/);
  assert.equal(run3('avl', '3 1 2').tree.bracket, '2(1,3)');
  assert.match(run3('avl', '1 3 2').steps[2][2], /RL rotation at 1 \(right rotation at 3, then left rotation at 1\)/);
  assert.deepEqual(run3('avl', '3 1 2').rotations, { total: 2, single: 0, double: 1 });
  assert.deepEqual(run3('avl', '1 2 3').rotations, { total: 1, single: 1, double: 0 });
});

test('tree builder: BST deletion of a leaf, a node with one child and a node with two children', () => {
  const base = '50, 30, 70, 20, 40, 60, 80';
  assert.equal(finalBracket('bst', base), '50(30(20,40),70(60,80))');
  assert.equal(finalBracket('bst', `${base}\ndelete 20`), '50(30(-,40),70(60,80))');
  assert.equal(finalBracket('bst', `${base}\ndelete 20\ndelete 30`), '50(40,70(60,80))');
  const two = run3('bst', `${base}\ndelete 20\ndelete 30\ndelete 50`);
  assert.equal(two.tree.bracket, '60(40,70(-,80))');
  assert.equal(two.steps[7][2], 'Deleted 20 (a leaf)');
  assert.equal(two.steps[8][2], 'Deleted 30 (one child)');
  assert.equal(two.steps[9][2], 'Deleted 50 (two children: replaced by its inorder successor 60)');
  assert.equal(run3('bst', '5 3 8\ndelete 99').steps[3][2], '99 is not in the tree');
  assert.equal(run3('bst', '5 3 5').steps[2][2], '5 is already in the tree: ignored');
  assert.equal(run3('bst', '5 3 5').tree.nodes, 2);
  assert.equal(run3('bst', '5\ndelete 5').tree.bracket, '(empty)');
  assert.deepEqual(run3('bst', '5\ndelete 5').steps[1], [2, 'delete 5', 'Deleted 5 (a leaf)', '(empty)']);
  assert.equal(finalBracket('bst', '10, -5, 20, -7, 0'), '10(-5(-7,0),20)');
});

test('tree builder: AVL deletion rotates when a subtree becomes too short', () => {
  const single = run3('avl', '2, 1, 4, 3, 5\ndelete 1');
  assert.equal(single.steps[4][3], '2(1,4(3,5))');
  assert.equal(single.steps[5][2], 'Deleted 1 (a leaf); RR rotation at 2 (single left rotation)');
  assert.equal(single.tree.bracket, '4(2(-,3),5)');
  const double = run3('avl', '3, 1, 5, 4\ndelete 1');
  assert.equal(double.steps[3][3], '3(1,5(4,-))');
  assert.match(double.steps[4][2], /^Deleted 1 \(a leaf\); RL rotation at 3/);
  assert.equal(double.tree.bracket, '4(3,5)');
  const left = run3('avl', '4, 2, 6, 3, 1\ndelete 6');
  assert.match(left.steps[5][2], /LL rotation at 4/);
  assert.equal(left.tree.bracket, '2(1,4(3,-))');
  const root = run3('avl', '5, 3, 8, 2, 4, 7, 9\ndelete 5');
  assert.equal(root.steps[7][2], 'Deleted 5 (two children: replaced by its inorder successor 7)');
  assert.equal(root.tree.bracket, '7(3(2,4),8(-,9))');
});

test('tree builder: random inserts and deletes keep the BST order, the AVL balance and the right keys', () => {
  const next = rng(2024);
  for (const kind of ['bst', 'avl']) {
    for (let round = 0; round < 80; round++) {
      const ops = Array.from({ length: 1 + next(55) }, () => (next(10) < 6 ? `insert ${next(40) - 5}` : `delete ${next(40) - 5}`));
      const model = new Set();
      const out = run3(kind, ops.join('\n'));
      let single = 0;
      out.steps.forEach(([, text, action, shape], i) => {
        const [name, key] = [text.split(' ')[0], Number(text.split(' ')[1])];
        if (name === 'insert') model.add(key);
        else model.delete(key);
        const tree = parseBracket(shape);
        assert.deepEqual(inorderOf(tree), sortedUnique([...model]), `${kind} step ${i + 1}: ${ops.slice(0, i + 1).join(', ')}`);
        if (kind === 'avl') {
          assert.ok(balanced(tree), `unbalanced after ${ops.slice(0, i + 1).join(', ')}`);
          const n = model.size;
          assert.ok(heightOf(tree) <= 1.4405 * Math.log2(n + 2), `height ${heightOf(tree)} for ${n} keys`);
          if (name === 'insert') assert.ok(rotationEvents(action).length <= 1, 'an insertion needs at most one rotation');
          single += rotationEvents(action).reduce((t, r) => t + (r[0] === r[1] ? 1 : 2), 0);
        } else assert.equal(rotationEvents(action).length, 0);
      });
      assert.equal(out.tree.nodes, model.size);
      assert.deepEqual(out.tree.inorder, sortedUnique([...model]));
      assert.equal(out.tree.height, heightOf(parseBracket(out.tree.bracket)));
      assert.equal(out.rotations?.total ?? 0, kind === 'avl' ? single : 0);
      const final = parseBracket(out.tree.bracket);
      assert.deepEqual(out.tree.level, levelOf(final));
      assert.equal(out.tree.preorder.length + out.tree.postorder.length, 2 * model.size);
      for (const l of out.tree.listing) {
        const find = (n) => (n.key === l.key ? n : find(l.key < n.key ? n.left : n.right));
        const node = find(final);
        const bf = heightOf(node.left) - heightOf(node.right);
        const want = kind === 'avl' ? `height ${heightOf(node)}, balance factor ${bf > 0 ? '+' : ''}${bf}` : `height ${heightOf(node)}`;
        assert.equal(l.info, want);
      }
    }
  }
});

test('tree builder: min-heap and max-heap insertion, deletion and swaps', () => {
  const min = run3('minheap', '5, 3, 8, 1, 9, 2');
  assert.deepEqual(min.array, [1, 3, 2, 5, 9, 8]);
  assert.deepEqual(min.steps.map((s) => s[2]), [
    'Placed 5 at index 0; no swap needed', 'Placed 3 at index 1; swap 3 ↔ 5', 'Placed 8 at index 2; no swap needed',
    'Placed 1 at index 3; swap 1 ↔ 5; swap 1 ↔ 3', 'Placed 9 at index 4; no swap needed', 'Placed 2 at index 5; swap 2 ↔ 8',
  ]);
  assert.equal(min.tree.bracket, '1(3(5,9),2(8,-))');
  assert.deepEqual(min.sorted, [1, 2, 3, 5, 8, 9]);
  assert.equal(min.swaps, 4);
  assert.deepEqual(run3('maxheap', '5, 3, 8, 1, 9, 2').array, [9, 8, 5, 1, 3, 2]);
  assert.deepEqual(run3('maxheap', '5, 3, 8, 1, 9, 2').sorted, [9, 8, 5, 3, 2, 1]);
  assert.equal(run3('maxheap', '5, 3, 8, 1, 9, 2').steps[4][2], 'Placed 9 at index 4; swap 9 ↔ 3; swap 9 ↔ 8');
  const del = run3('minheap', '5, 3, 8, 1, 9, 2\ndelete\ndelete 8');
  assert.equal(del.steps[6][2], 'Removed the root 1; moved the last element 8 there; swap 8 ↔ 2');
  assert.equal(del.steps[7][2], 'Removed 8 at index 2; moved the last element 9 there; no swap needed');
  assert.deepEqual(del.array, [2, 3, 9, 5]);
  const up = run3('minheap', '1, 10, 2, 11, 12, 3, 4\ndelete 11');
  assert.deepEqual(up.steps[6][2], 'Placed 4 at index 6; no swap needed');
  assert.equal(up.steps[7][2], 'Removed 11 at index 3; moved the last element 4 there; swap 4 ↔ 10');
  assert.deepEqual(up.array, [1, 4, 2, 10, 12, 3]);
  assert.equal(run3('minheap', '7\ndelete').steps[1][2], 'Removed the root 7 (it was the last element)');
  assert.equal(run3('minheap', '7, 9\ndelete 9').steps[2][2], 'Removed 9 at index 1 (it was the last element)');
  assert.equal(run3('minheap', 'delete').steps[0][2], 'The heap is empty: nothing to delete');
  assert.equal(run3('minheap', '4\ndelete 99').steps[1][2], '99 is not in the heap');
  assert.deepEqual(run3('minheap', '5, 5, 5\ndelete 5').array, [5, 5]);
  assert.equal(run3('minheap', '5, 5, 5').swaps, 0);
  assert.equal(run3('maxheap', '2\nextract').tree.bracket, '(empty)');
  assert.deepEqual(run3('minheap', '-3, 4, -9').array, [-9, 4, -3]);
});

test('tree builder: random heap operations keep the heap order and the right multiset', () => {
  const next = rng(808);
  for (const kind of ['minheap', 'maxheap']) {
    const sign = kind === 'minheap' ? 1 : -1;
    for (let round = 0; round < 80; round++) {
      const ops = Array.from({ length: 1 + next(55) }, () => {
        const pick = next(5);
        return pick < 3 ? `insert ${next(20)}` : pick === 3 ? 'delete' : `delete ${next(20)}`;
      });
      const model = [];
      const out = run3(kind, ops.join('\n'));
      out.steps.forEach(([, text, action, shape], i) => {
        const [name, arg] = text.split(' ');
        if (name === 'insert') model.push(Number(arg));
        else if (arg === 'root') {
          if (model.length) model.splice(model.indexOf(sign === 1 ? Math.min(...model) : Math.max(...model)), 1);
        } else if (model.includes(Number(arg))) model.splice(model.indexOf(Number(arg)), 1);
        else if (model.length) assert.match(action, /is not in the heap/);
        const array = levelOf(parseBracket(shape));
        assert.deepEqual([...array].sort((a, b) => a - b), [...model].sort((a, b) => a - b), `step ${i + 1}: ${ops.slice(0, i + 1).join(', ')}`);
        array.forEach((x, k) => assert.ok(k === 0 || sign * array[(k - 1) >> 1] <= sign * x, `heap order broken at index ${k} after ${ops.slice(0, i + 1).join(', ')}`));
      });
      assert.deepEqual(out.sorted, [...model].sort((a, b) => sign * (a - b)));
      assert.equal(out.tree.nodes, model.length);
      assert.deepEqual(out.tree.level, out.array);
      assert.equal(out.tree.height, model.length ? Math.floor(Math.log2(model.length)) + 1 : 0);
    }
  }
});

test('tree builder: operations are read leniently and bad lines are reported by number', () => {
  assert.deepEqual(parseTreeOps('10, 20\n30', false).map((o) => o.text), ['insert 10', 'insert 20', 'insert 30']);
  assert.deepEqual(parseTreeOps('INSERT(5)\n  Add 6 7\nRemove 5, 6', false).map((o) => o.text), ['insert 5', 'insert 6', 'insert 7', 'delete 5', 'delete 6']);
  assert.deepEqual(parseTreeOps('insert -4\n\n+7', false).map((o) => o.key), [-4, 7]);
  assert.deepEqual(parseTreeOps('delete\nextract\nExtractMin\ndelete 3', true).map((o) => o.text), ['delete root', 'delete root', 'delete root', 'delete 3']);
  assert.deepEqual(parseTreeOps('(,)\n5', false).map((o) => o.text), ['insert 5']);
  fails(TREE, { ops: 'insert 5\nrotate 5' }, /Line 2: "rotate" is not an operation; use insert x, delete x/);
  fails(TREE, { ops: 'insert' }, /Line 1: insert needs a key/);
  fails(TREE, { ops: 'delete' }, /Line 1: delete needs a key/);
  fails(TREE, { ops: 'extract' }, /Line 1: "extract" is not an operation/);
  fails(TREE, { structure: 'minheap', ops: 'extract 5' }, /Line 1: extract takes no key/);
  fails(TREE, { ops: '1, 2.5' }, /Line 1: "2.5" is not a whole number/);
  fails(TREE, { ops: 'insert abc' }, /"abc" is not a whole number/);
  fails(TREE, { ops: '1, 2000000000' }, /keys must be between/);
  fails(TREE, { ops: Array.from({ length: 61 }, (_, i) => i).join(', ') }, /at most 60 operations/);
  ok(TREE, { ops: Array.from({ length: 60 }, (_, i) => i).join(', ') });
  fails(TREE, { ops: '   ' }, /Operations is required/);
  fails(TREE, { ops: 'x'.repeat(1501) }, /too long \(max 1500 characters\)/);
});

test('tree builder: the tool shows heap and tree specifics, the sideways listing and the note', () => {
  const heap = ok(TREE, { structure: 'minheap', ops: '5, 3, 8, 1, 9, 2' });
  const r = Object.fromEntries(heap.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Final tree'], '1(3(5,9),2(8,-))');
  assert.equal(r['Heap array'], '[1, 3, 2, 5, 9, 8]');
  assert.equal(r.Swaps, 4);
  assert.equal(r['Heap-sort output'], '1, 2, 3, 5, 8, 9');
  assert.equal(r.Rotations, undefined);
  assert.match(heap.note, /Duplicate keys are kept/);
  const listing = heap.rows.filter((x) => /^index \d+$/.test(x.value));
  assert.equal(listing.length, 6);
  assert.equal(listing[0].value, 'index 2');
  assert.deepEqual(listing.map((x) => x.label.replaceAll('\u00a0', '.')), ['...2', '......8', '1', '......9', '...3', '......5']);
  assert.equal(rows(TREE, { structure: 'minheap', ops: '5, 3', sorted: false })['Heap-sort output'], undefined);
  assert.equal(rows(TREE, { structure: 'maxheap', ops: '5, 3' })['Heap-sort output'], '5, 3');
  assert.equal(rows(TREE, { structure: 'avl', ops: '5, 3', sorted: true })['Heap-sort output'], undefined);
  const empty = ok(TREE, { ops: '5\ndelete 5' });
  assert.equal(empty.rows[0].value, '(empty)');
  assert.equal(empty.rows[0].hint, undefined);
  assert.equal(empty.rows.find((x) => x.label === 'Tree drawn sideways'), undefined);
  assert.equal(rows(TREE, { ops: '5\ndelete 5' }).Inorder, 'none');
  assert.match(ok(TREE, { structure: 'bst' }).note, /A BST does not rebalance/);
  assert.match(ok(TREE).note, /LL, RR, LR or RL rotation/);
  assert.equal(ok(TREE, { structure: 'bst' }).rows.find((x) => x.label === 'Inorder').hint, 'sorted order');
  assert.equal(ok(TREE, { structure: 'maxheap', ops: '1, 2' }).rows.find((x) => x.label === 'Inorder').hint, undefined);
  const skew = ok(TREE, { structure: 'bst', ops: Array.from({ length: 60 }, (_, i) => i).join(' ') });
  assert.equal(skew.rows.filter((x) => String(x.value).startsWith('height ')).length, 60);
  assert.equal(skew.table.rows.length, 60);
});
