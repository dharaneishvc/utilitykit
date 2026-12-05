// Binary search tree, AVL tree and binary heap builders that record every rotation and swap. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';

export const MAX_OPS = 60;
const INT = /^[+-]?\d+$/;
const ALIASES = { insert: 'insert', add: 'insert', delete: 'delete', remove: 'delete', extract: 'root', extractmin: 'root', extractmax: 'root' };

/** Operations "insert 10", "delete 20" (a heap also takes "delete" or "extract" for the root) or a bare list of keys. */
export function parseOps(text, heap) {
  const ops = [];
  lines(text).forEach((line, i) => {
    const where = `Line ${i + 1}`;
    const tokens = line.replace(/[(),;]/g, ' ').split(/\s+/).filter(Boolean);
    if (!tokens.length) return;
    const word = INT.test(tokens[0]) ? 'insert' : tokens.shift().toLowerCase();
    const keys = tokens.map((t) => {
      if (!INT.test(t)) fail(`${where}: "${t.slice(0, 20)}" is not a whole number`);
      if (Math.abs(Number(t)) > 1e9) fail(`${where}: keys must be between -1000000000 and 1000000000`);
      return Number(t);
    });
    const name = Object.keys(ALIASES).includes(word) ? ALIASES[word] : null;
    if (!name || (name === 'root' && !heap)) {
      fail(`${where}: "${word.slice(0, 20)}" is not an operation; use insert x, delete x${heap ? ' or delete / extract for the root' : ''}`);
    }
    if (name === 'root' && keys.length) fail(`${where}: ${word} takes no key; it removes the root`);
    if (name === 'insert' && !keys.length) fail(`${where}: insert needs a key, for example insert 10`);
    if (name === 'delete' && !keys.length && !heap) fail(`${where}: delete needs a key, for example delete 20`);
    if (name === 'root' || (name === 'delete' && !keys.length)) ops.push({ name: 'root', text: 'delete root' });
    else keys.forEach((key) => ops.push({ name, key, text: `${name} ${key}` }));
  });
  if (!ops.length) fail('Enter at least one operation, for example 10, 20, 30');
  if (ops.length > MAX_OPS) fail(`Enter at most ${MAX_OPS} operations`);
  return ops;
}

/* ---------- tree shapes ---------- */

const height = (n) => (n ? n.h : 0);
const update = (n) => {
  n.h = 1 + Math.max(height(n.left), height(n.right));
};
/** Height of the left subtree minus the right one; an AVL tree keeps it within -1 … 1. */
const balance = (n) => height(n.left) - height(n.right);

function rotateRight(y) {
  const x = y.left;
  y.left = x.right;
  x.right = y;
  update(y);
  update(x);
  return x;
}

function rotateLeft(x) {
  const y = x.right;
  x.right = y.left;
  y.left = x;
  update(x);
  update(y);
  return y;
}

/** Restore |balance| ≤ 1 at n with a single or double rotation; every rotation is logged. */
function rebalance(n, log) {
  const b = balance(n);
  if (b > 1) {
    const double = balance(n.left) < 0;
    log.push({ kind: double ? 'LR' : 'LL', at: n.key, child: n.left.key });
    if (double) n.left = rotateLeft(n.left);
    return rotateRight(n);
  }
  if (b < -1) {
    const double = balance(n.right) > 0;
    log.push({ kind: double ? 'RL' : 'RR', at: n.key, child: n.right.key });
    if (double) n.right = rotateRight(n.right);
    return rotateLeft(n);
  }
  return n;
}

function insertNode(n, key, avl, log) {
  if (!n) return { key, left: null, right: null, h: 1 };
  if (key < n.key) n.left = insertNode(n.left, key, avl, log);
  else n.right = insertNode(n.right, key, avl, log);
  update(n);
  return avl ? rebalance(n, log) : n;
}

/** The key must be in the tree; a node with two children takes the key of its inorder successor. */
function removeNode(n, key, avl, log) {
  if (key < n.key) n.left = removeNode(n.left, key, avl, log);
  else if (key > n.key) n.right = removeNode(n.right, key, avl, log);
  else if (!n.left || !n.right) return n.left ?? n.right;
  else {
    n.key = minNode(n.right).key;
    n.right = removeNode(n.right, n.key, avl, log);
  }
  update(n);
  return avl ? rebalance(n, log) : n;
}

function minNode(n) {
  while (n.left) n = n.left;
  return n;
}

function locate(root, key) {
  let [node, parent, side] = [root, null, ''];
  while (node && node.key !== key) {
    parent = node;
    side = key < node.key ? 'left' : 'right';
    node = node[side];
  }
  return { node, parent, side };
}

const ROTATION = {
  LL: (r) => `LL rotation at ${r.at} (single right rotation)`,
  RR: (r) => `RR rotation at ${r.at} (single left rotation)`,
  LR: (r) => `LR rotation at ${r.at} (left rotation at ${r.child}, then right rotation at ${r.at})`,
  RL: (r) => `RL rotation at ${r.at} (right rotation at ${r.child}, then left rotation at ${r.at})`,
};
const withRotations = (text, log) => [text, ...log.map((r) => ROTATION[r.kind](r))].join('; ');

/** One BST or AVL step: returns the new root and the action text. */
function treeStep(root, op, avl, rotations) {
  const log = [];
  const { node, parent, side } = locate(root, op.key);
  if (op.name === 'insert') {
    if (node) return { root, action: `${op.key} is already in the tree: ignored` };
    const next = insertNode(root, op.key, avl, log);
    log.forEach((r) => rotations.push(r));
    return { root: next, action: withRotations(`Inserted ${op.key} ${parent ? `as the ${side} child of ${parent.key}` : 'as the root'}`, log) };
  }
  if (!node) return { root, action: `${op.key} is not in the tree` };
  const kind = !node.left && !node.right ? 'a leaf' : node.left && node.right ? `two children: replaced by its inorder successor ${minNode(node.right).key}` : 'one child';
  const next = removeNode(root, op.key, avl, log);
  log.forEach((r) => rotations.push(r));
  return { root: next, action: withRotations(`Deleted ${op.key} (${kind})`, log) };
}

/* ---------- binary heap ---------- */

function siftUp(a, start, better, swaps) {
  for (let i = start; i > 0;) {
    const p = (i - 1) >> 1;
    if (!better(a[i], a[p])) return;
    swaps.push(`swap ${a[i]} ↔ ${a[p]}`);
    [a[i], a[p]] = [a[p], a[i]];
    i = p;
  }
}

function siftDown(a, start, better, swaps) {
  for (let i = start; ;) {
    let best = i;
    for (const c of [2 * i + 1, 2 * i + 2]) if (c < a.length && better(a[c], a[best])) best = c;
    if (best === i) return;
    swaps.push(`swap ${a[i]} ↔ ${a[best]}`);
    [a[i], a[best]] = [a[best], a[i]];
    i = best;
  }
}

const swapText = (swaps) => (swaps.length ? swaps.join('; ') : 'no swap needed');

/** One heap step on the array `a`; returns the action text. */
function heapStep(a, op, better, swaps) {
  const log = [];
  if (op.name === 'insert') {
    a.push(op.key);
    siftUp(a, a.length - 1, better, log);
    swaps.push(...log);
    return `Placed ${op.key} at index ${a.length - 1}; ${swapText(log)}`;
  }
  if (!a.length) return 'The heap is empty: nothing to delete';
  const at = op.name === 'root' ? 0 : a.indexOf(op.key);
  if (at < 0) return `${op.key} is not in the heap`;
  const gone = a[at];
  const last = a.pop();
  const where = op.name === 'root' ? `the root ${gone}` : `${gone} at index ${at}`;
  if (at === a.length) return `Removed ${where} (it was the last element)`;
  a[at] = last;
  if (at > 0 && better(a[at], a[(at - 1) >> 1])) siftUp(a, at, better, log);
  else siftDown(a, at, better, log);
  swaps.push(...log);
  return `Removed ${where}; moved the last element ${last} there; ${swapText(log)}`;
}

/* ---------- shapes, traversals and the sideways listing ---------- */

const bracket = (n) => (!n ? '-' : !n.left && !n.right ? String(n.key) : `${n.key}(${bracket(n.left)},${bracket(n.right)})`);
const inorder = (n) => (n ? [...inorder(n.left), n.key, ...inorder(n.right)] : []);
const preorder = (n) => (n ? [n.key, ...preorder(n.left), ...preorder(n.right)] : []);
const postorder = (n) => (n ? [...postorder(n.left), ...postorder(n.right), n.key] : []);

function levelOrder(root) {
  const out = [];
  for (let queue = root ? [root] : []; queue.length;) {
    const n = queue.shift();
    out.push(n.key);
    queue.push(...[n.left, n.right].filter(Boolean));
  }
  return out;
}

/** Binary tree of the heap array: node i has children 2i + 1 and 2i + 2. */
function heapTree(a, i = 0) {
  if (i >= a.length) return null;
  const node = { key: a[i], index: i, left: heapTree(a, 2 * i + 1), right: heapTree(a, 2 * i + 2) };
  node.h = 1 + Math.max(height(node.left), height(node.right));
  return node;
}

/** Right subtree first, so the tree reads sideways with the root at the left. */
function sideways(n, depth = 0) {
  return n ? [...sideways(n.right, depth + 1), { depth, node: n }, ...sideways(n.left, depth + 1)] : [];
}

const signed = (b) => (b > 0 ? `+${b}` : String(b));

/**
 * Apply the operations to a 'bst', 'avl', 'minheap' or 'maxheap'.
 * Returns the step rows and the final tree: bracket form, height, traversals, the sideways listing and the counts.
 */
export function build(kind, ops) {
  const heap = kind.endsWith('heap');
  const avl = kind === 'avl';
  const better = kind === 'minheap' ? (x, y) => x < y : (x, y) => x > y;
  const array = [];
  const [rotations, swaps] = [[], []];
  let root = null;
  const steps = ops.map((op, i) => {
    let action;
    if (heap) action = heapStep(array, op, better, swaps);
    else ({ root, action } = treeStep(root, op, avl, rotations));
    const shape = heap ? heapTree(array) : root;
    return [i + 1, op.text, action, shape ? bracket(shape) : '(empty)'];
  });
  const tree = heap ? heapTree(array) : root;
  const doubles = rotations.filter((r) => r.kind[0] !== r.kind[1]).length;
  // Heap-sort output: remove the root again and again from a copy.
  const rest = [...array];
  const sorted = [];
  while (rest.length) {
    sorted.push(rest[0]);
    const last = rest.pop();
    if (rest.length) {
      rest[0] = last;
      siftDown(rest, 0, better, []);
    }
  }
  return {
    steps,
    tree: {
      bracket: tree ? bracket(tree) : '(empty)',
      root: tree ? tree.key : null,
      height: height(tree),
      nodes: inorder(tree).length,
      inorder: inorder(tree),
      preorder: preorder(tree),
      postorder: postorder(tree),
      level: levelOrder(tree),
      listing: sideways(tree).map(({ depth, node }) => ({
        depth,
        key: node.key,
        info: heap ? `index ${node.index}` : avl ? `height ${node.h}, balance factor ${signed(balance(node))}` : `height ${node.h}`,
      })),
    },
    array: heap ? array : null,
    sorted: heap ? sorted : null,
    rotations: avl ? { total: rotations.length + doubles, single: rotations.length - doubles, double: doubles } : null,
    swaps: heap ? swaps.length : null,
  };
}
