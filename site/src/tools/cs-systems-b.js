// Algorithm, data-structure and data-representation tools (part B). Logic lives in lib/cs-systems-b-*.js.

import { fail, round } from '../core/kit.js';
import { N, I, T, TA, S, C } from '../lib/inputs.js';
import {
  parseItems, parseJobs, parseActivities, parseSizes, fractionalKnapsack, jobSequencing, activitySelection, optimalMerge,
} from '../lib/cs-systems-b-greedy.js';
import { convertNumber, baseText } from '../lib/cs-systems-b-numbase.js';
import { chars, equality, naiveSearch, kmpSearch, rabinKarp } from '../lib/cs-systems-b-strings.js';
import { parseOps, simulate, IDIOMS, NOTES } from '../lib/cs-systems-b-linear.js';
import { parseOps as parseTreeOps, build } from '../lib/cs-systems-b-trees.js';

const ALGO = 'Algorithms and data structures';
const REPRESENTATION = 'Data representation';
const INDENT = '\u00a0'.repeat(3);

const list = (xs) => xs.join(', ') || 'none';
const sig = (x) => Number(x.toPrecision(12));
const takenText = (s) => (s.taken === 0 ? 'None' : s.taken === s.w ? 'Whole' : `${sig(s.taken)}/${s.w} = ${round(s.taken / s.w, 4)}`);

export default [
  {
    id: 'greedy-algorithms-trace', name: 'Greedy algorithms trace', type: 'calc', group: ALGO,
    desc: 'Fractional knapsack, job sequencing with deadlines, activity selection and optimal merge pattern, traced step by step.',
    keywords: ['fractional knapsack', 'job sequencing with deadlines', 'activity selection problem', 'greedy algorithm', 'optimal merge pattern', 'greedy method', 'daa', 'profit maximisation', 'gate cs', 'scheduling jobs', 'huffman merge'],
    inputs: [
      S('problem', 'Problem', [['knapsack', 'Fractional knapsack'], ['jobs', 'Job sequencing with deadlines'], ['activity', 'Activity selection'], ['merge', 'Optimal merge pattern']]),
      TA('items', 'Items (weight value)', '10 60\n20 100\n30 120', { required: false, maxLength: 1000, help: 'Knapsack: one item per line, up to 30' }),
      N('capacity', 'Knapsack capacity', 50, { gt: 0, max: 1e9, optional: true, help: 'Knapsack' }),
      TA('jobs', 'Jobs (name deadline profit)', 'J1 2 100\nJ2 1 19\nJ3 2 27\nJ4 1 25\nJ5 3 15', { required: false, maxLength: 1500, help: 'Job sequencing: one job per line, up to 30; every job takes one time slot' }),
      TA('acts', 'Activities (name start finish)', 'A1 1 4\nA2 3 5\nA3 0 6\nA4 5 7\nA5 3 9\nA6 5 9\nA7 6 10\nA8 8 11\nA9 8 12\nA10 2 14\nA11 12 16', { required: false, maxLength: 2000, help: 'Activity selection: one activity per line, up to 40' }),
      T('files', 'File sizes', '20, 30, 10, 5, 30', { required: false, maxLength: 400, help: 'Optimal merge: up to 30 sizes' }),
    ],
    compute({ problem, items, capacity, jobs, acts, files }) {
      if (problem === 'knapsack') {
        if (capacity === null) fail('Enter the knapsack capacity');
        const k = fractionalKnapsack(parseItems(items), capacity);
        const part = k.steps.find((s) => s.taken > 0 && s.taken < s.w);
        return {
          rows: [
            { label: 'Maximum total value', value: k.total, hint: 'Take items in order of value ÷ weight; the last one may be split' },
            { label: 'Capacity used', value: k.used, hint: `of ${capacity}` },
            { label: 'Items taken whole', value: list(k.steps.filter((s) => s.taken === s.w).map((s) => `Item ${s.id}`)) },
            { label: 'Item taken in part', value: part ? `Item ${part.id}: ${takenText(part)}` : 'none' },
          ],
          table: {
            head: ['Rank', 'Item', 'Weight', 'Value', 'Value ÷ weight', 'Taken', 'Value added', 'Capacity left'],
            rows: k.steps.map((s, i) => [i + 1, `Item ${s.id}`, s.w, s.v, s.ratio, takenText(s), s.gain, s.left]),
            fmt: ['raw'],
          },
          note: `${k.left > 0 ? `Every item fits, so ${sig(k.left)} of the capacity is left over. ` : ''}Items may be split here. With the 0/1 knapsack (no splitting) greedy is not always optimal; use the dynamic programming solver.`,
        };
      }
      if (problem === 'jobs') {
        const j = jobSequencing(parseJobs(jobs));
        return {
          rows: [
            { label: 'Maximum total profit', value: j.profit, hint: 'Highest profit first, each in the latest free slot at or before its deadline' },
            { label: 'Jobs scheduled (slot order)', value: list(j.placed.map((p) => p.job.name)) },
            { label: 'Schedule (slot: job)', value: list(j.placed.map((p) => `${p.slot}: ${p.job.name}`)) },
            { label: 'Jobs rejected', value: list(j.rejected.map((x) => x.name)) },
          ],
          table: {
            head: ['Step', 'Job', 'Deadline', 'Profit', 'Decision', 'Slots filled so far'],
            rows: j.steps.map((s, i) => [i + 1, s.job.name, s.job.deadline, s.job.profit, s.slot ? `Slot ${s.slot}` : `Rejected: no free slot by ${s.job.deadline}`, list(s.filled)]),
            fmt: ['raw', 'raw', 'raw'],
          },
          note: 'Every job takes one unit of time and must finish by its deadline. Ties in profit keep the order you typed.',
        };
      }
      if (problem === 'activity') {
        const a = activitySelection(parseActivities(acts));
        return {
          rows: [
            { label: 'Maximum number of activities', value: a.chosen.length, fmt: 'int', hint: 'Earliest finish time first' },
            { label: 'Activities selected', value: list(a.chosen.map((x) => x.name)) },
            { label: 'Activities skipped', value: list(a.steps.filter((s) => !s.chosen).map((s) => s.act.name)) },
          ],
          table: {
            head: ['Order', 'Activity', 'Start', 'Finish', 'Finish of last chosen', 'Decision'],
            rows: a.steps.map((s, i) => [i + 1, s.act.name, s.act.start, s.act.finish, Number.isFinite(s.lastFinish) ? s.lastFinish : '–', s.chosen ? 'Selected' : `Skipped: starts at ${s.act.start}, before ${s.lastFinish}`]),
            fmt: ['raw', 'raw'],
          },
          note: 'An activity may start exactly when the previous one finishes. Equal finish times keep the order you typed.',
        };
      }
      const m = optimalMerge(parseSizes(files));
      return {
        rows: [
          { label: 'Total merge cost', value: m.total, fmt: 'int', hint: 'Sum of the sizes of all merged files' },
          { label: 'Merges needed', value: m.steps.length, fmt: 'int' },
          { label: 'Merge order', value: m.steps.map((s) => `${s.a} + ${s.b} = ${s.merged}`).join('; ') },
        ],
        table: {
          head: ['Step', 'Merge', 'Merged size (cost)', 'Running cost', 'Files left'],
          rows: m.steps.map((s, i) => [i + 1, `${s.a} + ${s.b}`, s.merged, s.total, s.left.join(', ')]),
          fmt: ['raw'],
        },
        note: 'Merging two files of sizes a and b costs a + b record moves. This is the Huffman-coding idea; any tie order gives the same total.',
      };
    },
    formula: 'Fractional knapsack: sort by value ÷ weight (largest first); take whole items, then the fitting fraction of the next one.\nJob sequencing: sort by profit (largest first); put each job in the latest free slot at or before its deadline, else reject it.\nActivity selection: sort by finish time; keep an activity when its start is at or after the finish of the last kept one.\nOptimal merge pattern: repeatedly merge the two smallest files; a merge costs the size of the merged file.',
  },
  {
    id: 'number-system-conversion-steps', name: 'Number system conversion with working', type: 'calc', group: REPRESENTATION,
    desc: 'Convert numbers with fractions between bases 2–36 and see the repeated division and multiplication working, as taught in Class 11.',
    keywords: ['decimal to binary with steps', 'binary to decimal with fraction', 'number system conversion', 'octal to binary', 'hex to decimal', 'binary point', 'fractional binary conversion', 'base conversion working', 'class 11 computer science', 'ncert', 'decimal se binary kaise banaye', 'binary to hexadecimal grouping'],
    inputs: [
      T('value', 'Number', '25.625', { maxLength: 60, help: 'Digits of the "from" base (A–Z are 10–35) with an optional sign and radix point' }),
      I('from', 'From base', 10, { min: 2, max: 36 }),
      I('to', 'To base', 2, { min: 2, max: 36 }),
      I('digits', 'Fraction digits', 8, { min: 1, max: 40, help: 'Most fraction digits to compute when the expansion does not end; binary, octal and hex shortcuts are always exact' }),
    ],
    compute({ value, from, to, digits }) {
      const r = convertNumber(value, from, to, digits);
      const rows = [
        { label: 'Converted number', value: r.converted, hint: baseText(to) },
        { label: 'Exact decimal value', value: r.decimal },
      ];
      if (r.fraction) rows.push({ label: 'Fraction digits', value: r.fraction });
      if (r.shortcut) rows.push({ label: 'Shortcut used', value: r.shortcut });
      return {
        rows,
        table: r.rows.length ? { head: ['Part', 'Working', 'Digit', 'Carried on'], rows: r.rows } : undefined,
        note: 'Integer part: divide by the new base again and again and read the remainders from the last division to the first. Fraction part: multiply by the new base and read the integer digits from the first multiplication to the last. Digits that do not end are cut, not rounded.',
      };
    },
    formula: 'Integer part: repeated division by the new base; the remainders, read bottom-up, are the digits.\nFraction part: repeated multiplication by the new base; the integer parts, read top-down, are the digits. A fraction left that came up before means the digits repeat.\nValue of a digit: digit × base^position (positions are negative after the radix point).\nBinary ↔ octal or hex: group the bits in 3s or 4s from the radix point.',
  },
  {
    id: 'string-matching-trace', name: 'String matching trace', type: 'calc', group: ALGO,
    desc: 'Pattern search with the naive method, KMP prefix table and Rabin–Karp hashing, showing comparisons, shifts and matches.',
    keywords: ['kmp algorithm', 'prefix function', 'lps array', 'string matching', 'rabin karp', 'naive string search', 'pattern searching', 'failure function', 'pattern matching', 'daa', 'gate cs', 'knuth morris pratt'],
    inputs: [
      S('algo', 'Algorithm', [['naive', 'Naive'], ['kmp', 'Knuth–Morris–Pratt'], ['rk', 'Rabin–Karp']], 'kmp'),
      T('text', 'Text', 'ABABDABACDABABCABAB', { maxLength: 200 }),
      T('pattern', 'Pattern', 'ABABCABAB', { maxLength: 50 }),
      I('base', 'Radix', 256, { min: 2, max: 65536, optional: true, help: 'Rabin–Karp: the base d of the rolling hash' }),
      I('mod', 'Modulus', 101, { min: 2, max: 1000003, optional: true, help: 'Rabin–Karp: a prime spreads the hashes best; a small one gives many spurious hits' }),
      C('ci', 'Ignore case'),
    ],
    compute({ algo, text, pattern, base, mod, ci }) {
      const [t, p] = [chars(text), chars(pattern)];
      if (p.length > t.length) fail(`The pattern (${p.length} characters) is longer than the text (${t.length})`);
      const eq = equality(ci);
      const naive = naiveSearch(t, p, eq);
      const vsNaive = { label: 'Naive method would compare', value: naive.comparisons, fmt: 'int' };
      let r = naive;
      let head = ['Shift', 'Text window', 'Compared', 'Result'];
      let more = [];
      let note = 'The pattern is tried at every shift from left to right; a mismatch ends that shift. Overlapping matches are all reported.';
      if (algo === 'kmp') {
        r = kmpSearch(t, p, eq);
        head = ['Shift', 'Text window', 'Skipped', 'Compared', 'Result'];
        more = [
          { label: 'Pattern', value: p.join(' ') },
          { label: 'Prefix table π (LPS)', value: r.pi.join(' '), hint: 'longest proper prefix that is also a suffix' },
          { label: 'Comparisons to build the prefix table', value: r.building, fmt: 'int' },
          vsNaive,
        ];
        note = 'After a mismatch at pattern index j the pattern slides by j − π[j − 1] and the first π[j − 1] characters are not compared again, so the text pointer never moves back. Skipped = characters already known to match.';
      } else if (algo === 'rk') {
        if (base === null || mod === null) fail('Enter the radix and the modulus for Rabin–Karp');
        r = rabinKarp(t, p, eq, { base, mod, ci });
        head = ['Shift', 'Text window', 'Window hash', 'Compared', 'Result'];
        more = [
          { label: 'Pattern hash', value: r.patternHash, fmt: 'raw', hint: `radix ${base}, modulus ${mod}` },
          { label: 'Spurious hits', value: r.spurious, fmt: 'int', hint: 'equal hash, different characters' },
          vsNaive,
        ];
        note = 'Each window hash is h(s + 1) = (radix × (h(s) − T[s] × radix^(m − 1)) + T[s + m]) mod modulus, with each character valued by its Unicode code point. Characters are compared only when the hashes are equal.';
      }
      const shifts = t.length - p.length + 1;
      return {
        rows: [
          { label: 'Match positions (0-based index)', value: r.matches.join(', ') || 'none', hint: `${r.matches.length} match${r.matches.length === 1 ? '' : 'es'}` },
          { label: 'Character comparisons', value: r.comparisons, fmt: 'int', hint: algo === 'kmp' ? 'matching phase only' : `at most ${shifts * p.length}` },
          { label: 'Shifts tried', value: r.rows.length, fmt: 'int', hint: `of ${shifts} possible` },
          ...more,
        ],
        table: { head, rows: r.rows, fmt: head.map(() => 'raw') },
        note: `${note} In the table = marks equal characters, ≠ different ones, and ␣ is a space.`,
      };
    },
    formula: 'Naive: try every shift s from 0 to n − m and compare left to right: O((n − m + 1)·m).\nKMP: π[i] = length of the longest proper prefix of P[0…i] that is also a suffix; on a mismatch at pattern index j fall back to π[j − 1]: O(n + m).\nRabin–Karp: h(s + 1) = (d·(h(s) − T[s]·d^(m − 1)) + T[s + m]) mod q; compare characters only when the hashes are equal: O(n + m) expected, O(nm) worst case.',
  },
  {
    id: 'cs-stack-queue-simulator', name: 'Stack and queue simulator', type: 'calc', group: ALGO,
    desc: 'Run push, pop, enqueue and dequeue steps on a stack, queue, circular queue, deque or priority queue and see every state.',
    keywords: ['stack simulator', 'queue simulator', 'push pop peek', 'enqueue dequeue', 'circular queue', 'deque operations', 'overflow underflow', 'stack using list python', 'queue using list', 'data structures class 12', 'priority queue', 'ncert computer science stack'],
    inputs: [
      S('structure', 'Structure', [['stack', 'Stack'], ['queue', 'Queue'], ['circular', 'Circular queue'], ['deque', 'Deque'], ['priority', 'Priority queue (smallest first)']]),
      TA('ops', 'Operations', 'push 10\npush 20\npush 30\npop\npeek\npush 40\npop\npop\npop', { maxLength: 2000, help: 'One per line, up to 80. Stack: push x, pop, peek. Queue and circular queue: enqueue x, dequeue, peek. Deque: insertfront x, insertrear x, deletefront, deleterear, peekfront, peekrear. Priority queue: enqueue x p, dequeue, peek.' }),
      I('capacity', 'Capacity', 5, { min: 0, max: 50, help: 'Largest size before Overflow; 0 means no limit (a circular queue needs at least 1)' }),
    ],
    compute({ structure, ops, capacity }) {
      const r = simulate(structure, parseOps(ops, structure), capacity);
      return {
        rows: [
          { label: 'Final contents', value: r.size ? r.final : 'Empty', hint: `${r.size} item${r.size === 1 ? '' : 's'}` },
          { label: 'Overflow events', value: r.overflow, fmt: 'int', hint: 'adding to a full structure' },
          { label: 'Underflow events', value: r.underflow, fmt: 'int', hint: 'removing from or reading an empty structure' },
          { label: 'Values returned, in order', value: r.returned.join(', ') || 'none', hint: 'pop, dequeue, delete and peek results' },
          { label: 'Largest size reached', value: r.peak, fmt: 'int' },
          ...IDIOMS[structure].map(([op, code, cost]) => ({ label: `Python: ${op}`, value: code, hint: cost })),
        ],
        table: { head: r.head, rows: r.steps, fmt: r.head.map(() => 'raw') },
        note: `Overflow = adding to a full structure. Underflow = removing from, or reading, an empty one (NCERT prints "Underflow" for pop and peek on an empty stack). Capacity 0 means no limit, like a Python list. ${NOTES[structure] ?? ''}`.trim(),
      };
    },
    formula: 'Stack: last in, first out (push, pop, peek at the top).\nQueue: first in, first out (enqueue at the rear, dequeue at the front).\nCircular queue: enqueue writes at (front + size) mod n, dequeue moves front to (front + 1) mod n; full when size = n, empty when size = 0.\nDeque: insert and delete at both ends.\nPriority queue: the smallest priority number leaves first; ties leave in arrival order.',
  },
      {
        id: 'bst-avl-heap-builder', name: 'BST, AVL tree and heap builder', type: 'calc', group: ALGO,
        desc: 'Insert and delete keys in a BST, AVL tree, min-heap or max-heap and see each rotation or swap, the final tree and its traversals.',
        keywords: ['avl tree', 'avl rotation', 'binary search tree insertion', 'bst deletion', 'heap insertion', 'build heap', 'min heap', 'max heap', 'tree rotation', 'balance factor', 'data structures', 'gate cs'],
        inputs: [
          S('structure', 'Structure', [['bst', 'Binary search tree'], ['avl', 'AVL tree'], ['minheap', 'Min-heap'], ['maxheap', 'Max-heap']], 'avl'),
          TA('ops', 'Operations', '10, 20, 30, 40, 50, 25', { maxLength: 1500, help: 'One per line, such as insert 10 or delete 20; a plain list of numbers means inserts. A heap also takes delete or extract for the root. Up to 60 operations on whole numbers.' }),
          C('sorted', 'Show the heap-sort output', true),
        ],
        compute({ structure, ops, sorted }) {
          const heap = structure.endsWith('heap');
          const r = build(structure, parseTreeOps(ops, heap));
          const t = r.tree;
          const list = (xs) => xs.join(', ') || 'none';
          return {
            rows: [
              { label: 'Final tree', value: t.bracket, hint: t.nodes ? `root ${t.root}; - marks a missing child` : undefined },
              { label: 'Height', value: t.height, fmt: 'int', hint: 'levels on the longest path' },
              { label: 'Nodes', value: t.nodes, fmt: 'int' },
              ...(r.rotations ? [{ label: 'Rotations', value: r.rotations.total, fmt: 'int', hint: `${r.rotations.single} single and ${r.rotations.double} double (a double counts as 2)` }] : []),
              ...(heap ? [
                { label: 'Heap array', value: `[${r.array.join(', ')}]`, hint: 'node i has children 2i + 1 and 2i + 2' },
                { label: 'Swaps', value: r.swaps, fmt: 'int' },
              ] : []),
              ...(heap && sorted ? [{ label: 'Heap-sort output', value: list(r.sorted), hint: `remove the root ${r.array.length} times` }] : []),
              { label: 'Inorder', value: list(t.inorder), hint: heap ? undefined : 'sorted order' },
              { label: 'Preorder', value: list(t.preorder) },
              { label: 'Postorder', value: list(t.postorder) },
              { label: 'Level order', value: list(t.level) },
              ...(t.nodes ? [{ label: 'Tree drawn sideways', value: 'root at the left, right subtree above, left below' }] : []),
              ...t.listing.map((l) => ({ label: `${INDENT.repeat(l.depth)}${l.key}`, value: l.info })),
            ],
            table: { head: ['Step', 'Operation', 'Action', 'Tree after the step'], rows: r.steps, fmt: ['raw', 'raw', 'raw', 'raw'] },
            note: heap
              ? 'Duplicate keys are kept. Insert puts the key at the end of the array and sifts it up; deleting the root moves the last key to the root and sifts it down; delete x removes the first x in array order. Equal keys never swap.'
              : `Duplicate keys are ignored. Deleting a node with two children copies its inorder successor, the smallest key of the right subtree.${structure === 'avl' ? ' After each insert or delete the first unbalanced node on the way up (balance factor outside −1 to +1) is fixed by an LL, RR, LR or RL rotation; balance factor = height of the left subtree − height of the right subtree.' : ' A BST does not rebalance, so sorted input makes a chain.'}`,
          };
        },
        formula: 'BST: go left for a smaller key and right for a larger one; a node with two children is deleted by copying its inorder successor.\nAVL: balance factor = height(left) − height(right). LL → right rotation, RR → left rotation, LR → left rotation at the child, then right rotation, RL → right rotation at the child, then left rotation.\nHeap array: the children of index i are 2i + 1 and 2i + 2; sift up after an insert, sift down after removing the root.',
      },
];
