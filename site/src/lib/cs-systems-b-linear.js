// Stack, queue, circular queue, deque and priority queue simulated one operation at a time. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';

export const MAX_OPS = 80;

const NAMES = { stack: 'stack', queue: 'queue', circular: 'circular queue', deque: 'deque', priority: 'priority queue' };
// Operation name → number of operands.
const COMMANDS = {
  stack: { push: 1, pop: 0, peek: 0 },
  queue: { enqueue: 1, dequeue: 0, peek: 0 },
  circular: { enqueue: 1, dequeue: 0, peek: 0 },
  deque: { insertfront: 1, insertrear: 1, deletefront: 0, deleterear: 0, peekfront: 0, peekrear: 0 },
  priority: { enqueue: 2, dequeue: 0, peek: 0 },
};
const USAGE = {
  stack: 'push x, pop or peek',
  queue: 'enqueue x, dequeue or peek',
  circular: 'enqueue x, dequeue or peek',
  deque: 'insertfront x, insertrear x, deletefront, deleterear, peekfront or peekrear',
  priority: 'enqueue x p (p = priority), dequeue or peek',
};
const EXAMPLE = { stack: 'push 10', queue: 'enqueue 10', circular: 'enqueue 10', deque: 'insertrear 10', priority: 'enqueue task 2' };

/** Operations such as "push 10" or "enqueue(task, 2)", one per line. */
export function parseOps(text, structure) {
  const ls = lines(text);
  if (!ls.length) fail(`Enter at least one operation, one per line, such as ${EXAMPLE[structure]}`);
  if (ls.length > MAX_OPS) fail(`Enter at most ${MAX_OPS} operations`);
  const allowed = COMMANDS[structure];
  return ls.map((line, i) => {
    const where = `Line ${i + 1}`;
    const [word = '', ...args] = line.replace(/[(),]/g, ' ').split(/\s+/).filter(Boolean);
    const name = word.toLowerCase();
    if (!Object.keys(allowed).includes(name)) fail(`${where}: "${word.slice(0, 20)}" is not a ${NAMES[structure]} operation; use ${USAGE[structure]}`);
    if (args.length !== allowed[name]) fail(`${where}: ${name} needs ${allowed[name] === 0 ? 'no value' : `${allowed[name]} value${allowed[name] > 1 ? 's' : ''} (${USAGE[structure]})`}`);
    if (args.some((a) => a.length > 12)) fail(`${where}: values can have at most 12 characters`);
    const op = { name, text: [name, ...args].join(' ') };
    if (allowed[name]) op.value = args[0];
    if (allowed[name] === 2) {
      op.priority = Number(args[1]);
      if (!Number.isFinite(op.priority) || Math.abs(op.priority) > 1e9) fail(`${where}: the priority must be a number, for example enqueue ${args[0]} 2`);
    }
    return op;
  });
}

const list = (xs) => `[${xs.join(', ')}]`;
const pair = (e) => `${e.value}:${e.priority}`;

// Every structure: its starting state, one operation on it, and how to show it. An operation returns { value } or { error }.
const OVER = { error: 'Overflow' };
const UNDER = { error: 'Underflow' };
const STRUCTURES = {
  stack: {
    columns: ['Stack (bottom → top)', 'Size', 'Top index'],
    create: () => [],
    apply: (s, op, cap) => {
      if (op.name === 'push') return cap && s.length >= cap ? OVER : (s.push(op.value), {});
      if (!s.length) return UNDER;
      return { value: op.name === 'pop' ? s.pop() : s.at(-1) };
    },
    view: (s) => [list(s), s.length, s.length - 1],
  },
  queue: {
    columns: ['Queue (front → rear)', 'Size', 'Front', 'Rear'],
    create: () => [],
    apply: (s, op, cap) => {
      if (op.name === 'enqueue') return cap && s.length >= cap ? OVER : (s.push(op.value), {});
      if (!s.length) return UNDER;
      return { value: op.name === 'dequeue' ? s.shift() : s[0] };
    },
    view: (s) => [list(s), s.length, s[0] ?? '–', s.at(-1) ?? '–'],
  },
  circular: {
    columns: ['Array (index 0, 1, …)', 'Size', 'Front index', 'Rear index'],
    create: (cap) => ({ cells: Array(cap).fill(null), front: 0, size: 0 }),
    apply: (s, op, cap) => {
      if (op.name === 'enqueue') {
        if (s.size === cap) return OVER;
        s.cells[(s.front + s.size++) % cap] = op.value;
        return {};
      }
      if (!s.size) return UNDER;
      const value = s.cells[s.front];
      if (op.name === 'dequeue') {
        s.cells[s.front] = null;
        s.front = (s.front + 1) % cap;
        s.size--;
      }
      return { value };
    },
    view: (s, cap) => [list(s.cells.map((c) => c ?? '_')), s.size, s.front, s.size ? (s.front + s.size - 1) % cap : '–'],
  },
  deque: {
    columns: ['Deque (front → rear)', 'Size', 'Front', 'Rear'],
    create: () => [],
    apply: (s, op, cap) => {
      if (op.name.startsWith('insert')) {
        if (cap && s.length >= cap) return OVER;
        if (op.name === 'insertfront') s.unshift(op.value);
        else s.push(op.value);
        return {};
      }
      if (!s.length) return UNDER;
      const front = op.name.endsWith('front');
      if (op.name.startsWith('peek')) return { value: front ? s[0] : s.at(-1) };
      return { value: front ? s.shift() : s.pop() };
    },
    view: (s) => [list(s), s.length, s[0] ?? '–', s.at(-1) ?? '–'],
  },
  priority: {
    columns: ['Queue (front → back, value:priority)', 'Size', 'Front'],
    create: () => [],
    apply: (s, op, cap) => {
      if (op.name === 'enqueue') {
        if (cap && s.length >= cap) return OVER;
        // Stable: goes behind every element of the same or a smaller priority number.
        const at = s.findIndex((e) => e.priority > op.priority);
        s.splice(at < 0 ? s.length : at, 0, { value: op.value, priority: op.priority });
        return {};
      }
      if (!s.length) return UNDER;
      return { value: pair(op.name === 'dequeue' ? s.shift() : s[0]) };
    },
    view: (s) => [list(s.map(pair)), s.length, s.length ? pair(s[0]) : '–'],
  },
};

/** Python idiom and cost of each operation: [operation, code, cost]. */
export const IDIOMS = {
  stack: [['push x', 'stack.append(x)', 'O(1) amortised'], ['pop', 'stack.pop()', 'O(1)'], ['peek', 'stack[-1]', 'O(1)']],
  queue: [
    ['enqueue x', 'queue.append(x)', 'O(1) amortised'],
    ['dequeue', 'queue.pop(0)', 'O(n): every other element shifts left; collections.deque.popleft() is O(1)'],
    ['peek', 'queue[0]', 'O(1)'],
  ],
  circular: [
    ['enqueue x', 'cells[(front + size) % n] = x; size += 1', 'O(1)'],
    ['dequeue', 'x = cells[front]; front = (front + 1) % n; size -= 1', 'O(1)'],
    ['peek', 'cells[front]', 'O(1)'],
  ],
  deque: [
    ['insertfront x', 'd.appendleft(x)', 'O(1)'], ['insertrear x', 'd.append(x)', 'O(1)'],
    ['deletefront', 'd.popleft()', 'O(1)'], ['deleterear', 'd.pop()', 'O(1)'],
    ['peekfront', 'd[0]', 'O(1)'], ['peekrear', 'd[-1]', 'O(1)'],
  ],
  priority: [
    ['enqueue x p', 'heapq.heappush(pq, (p, count, x))', 'O(log n); count is a running number that keeps equal priorities in arrival order'],
    ['dequeue', 'heapq.heappop(pq)', 'O(log n)'],
    ['peek', 'pq[0]', 'O(1)'],
  ],
};

/** Extra explanation for the structures that need one. */
export const NOTES = {
  circular: 'The circular queue keeps a size counter: it writes at (front + size) mod capacity, its rear index is (front + size − 1) mod capacity, and front keeps moving round the array even when the queue is empty.',
  priority: 'The smallest priority number stays in front; equal priorities leave in arrival order.',
};

/** Run the operations; capacity 0 means no limit (a circular queue needs at least 1). */
export function simulate(structure, ops, capacity) {
  if (structure === 'circular' && capacity < 1) fail('A circular queue needs a capacity of at least 1');
  const model = STRUCTURES[structure];
  const state = model.create(capacity);
  const steps = [];
  let [overflow, underflow, peak] = [0, 0, 0];
  const returned = [];
  ops.forEach((op, i) => {
    const r = model.apply(state, op, capacity);
    if (r.error === 'Overflow') overflow++;
    if (r.error === 'Underflow') underflow++;
    if (r.value !== undefined) returned.push(r.value);
    const view = model.view(state, capacity);
    peak = Math.max(peak, view[1]);
    steps.push([i + 1, op.text, r.error ?? r.value ?? '–', ...view]);
  });
  const [final, size] = model.view(state, capacity);
  return { head: ['Step', 'Operation', 'Result', ...model.columns], steps, overflow, underflow, peak, returned, final, size };
}
