// Compact textarea parsers shared by the computer-science tools. Pure: no DOM access.

import { fail, parseList } from '../core/kit.js';

/** Non-empty trimmed lines. */
export const lines = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Natural ordering for node/process names ("2" < "10", "A" < "B"). */
export const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

const NAME = /^[A-Za-z0-9_]{1,12}$/;

/** Validate a short name (node, process, state). */
export function checkName(name, where) {
  if (!NAME.test(name)) fail(`${where}: "${name.slice(0, 20)}" is not a valid name (use up to 12 letters, digits or _)`);
  return name;
}

/** Integers from a list, with range and count checks. */
export function parseInts(text, { label = 'List', min = -1e9, max = 1e9, minCount = 1, maxCount = 100 } = {}) {
  const xs = parseList(text, { min: minCount, label });
  if (xs.length > maxCount) fail(`${label}: enter at most ${maxCount} numbers`);
  for (const x of xs) {
    if (!Number.isInteger(x)) fail(`${label}: ${x} is not a whole number`);
    if (x < min || x > max) fail(`${label}: values must be between ${min} and ${max}`);
  }
  return xs;
}

/** Matrix with one row per line; every row must have `cols` numbers (or the width of the first row). */
export function parseMatrix(text, { label = 'Matrix', cols = null, maxRows = 20, maxCols = 10, min = 0, max = 1e9 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail(`${label}: enter one row per line`);
  if (ls.length > maxRows) fail(`${label}: at most ${maxRows} rows`);
  const rows = ls.map((l, i) => parseInts(l, { label: `${label} row ${i + 1}`, min, max, maxCount: maxCols }));
  const w = cols ?? rows[0].length;
  rows.forEach((r, i) => { if (r.length !== w) fail(`${label} row ${i + 1}: expected ${w} numbers, got ${r.length}`); });
  return rows;
}

/**
 * Parse a graph: one edge per line "A B 4" (weight optional unless `weighted`), or a lone node name.
 * Returns { nodes: [names], edges: [{ u, v, w }] } with node indices.
 */
export function parseGraph(text, { weighted = true, maxNodes = 26, maxEdges = 300 } = {}) {
  const nodes = [];
  const index = new Map();
  const edges = [];
  const add = (name, where) => {
    checkName(name, where);
    if (!index.has(name)) {
      if (nodes.length >= maxNodes) fail(`At most ${maxNodes} nodes are supported`);
      index.set(name, nodes.length);
      nodes.push(name);
    }
    return index.get(name);
  };
  lines(text).forEach((l, i) => {
    const where = `Line ${i + 1}`;
    const t = l.replace(/->|→/g, ' ').split(/[\s,]+/).filter(Boolean);
    if (t.length > 3) fail(`${where}: enter "from to${weighted ? ' weight' : ''}"`);
    const u = add(t[0], where);
    if (t.length === 1) return;
    const v = add(t[1], where);
    let w = 1;
    if (t.length === 3) {
      w = Number(t[2].replace(/[−–]/g, '-'));
      if (!Number.isFinite(w) || Math.abs(w) > 1e9) fail(`${where}: weight "${t[2].slice(0, 20)}" is not a valid number`);
    } else if (weighted) fail(`${where}: missing weight (enter "from to weight")`);
    edges.push({ u, v, w });
  });
  if (!nodes.length) fail('Enter at least one edge, e.g. "A B 4"');
  if (edges.length > maxEdges) fail(`At most ${maxEdges} edges are supported`);
  return { nodes, edges, index };
}

/** Index of a node by name, or a user error. */
export function nodeOf(g, name, label = 'Node') {
  const n = String(name ?? '').trim();
  if (!g.index.has(n)) fail(`${label} "${n.slice(0, 20)}" is not in the graph`);
  return g.index.get(n);
}

/** Adjacency lists [{ v, w }] sorted by neighbour name; undirected graphs get both directions. */
export function adjacency(g, directed) {
  const adj = g.nodes.map(() => []);
  for (const { u, v, w } of g.edges) {
    adj[u].push({ v, w });
    if (!directed && u !== v) adj[v].push({ v: u, w });
  }
  for (const a of adj) a.sort((x, y) => natural(g.nodes[x.v], g.nodes[y.v]));
  return adj;
}
