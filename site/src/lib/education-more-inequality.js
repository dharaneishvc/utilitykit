// Pure logic for the inequality chain checker (coded inequalities in reasoning tests). No DOM.
import { fail } from '../core/kit.js';

export const MAX_SYMBOLS = 20;
export const MAX_STATEMENTS = 40;
export const MAX_CONCLUSIONS = 8;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

const SIGN_RE = /(>=|<=|!=|==|≥|≤|≠|>|<|=)/;
const CANON = { '>=': '≥', '<=': '≤', '==': '=', '!=': '≠' };
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_]{0,11}$/u;
const LABEL_RE = /^(?:i{1,3}|iv|v|vi{1,3}|\d{1,2})[.)]\s*/i;

// A relation between two symbols is one or more of: gt (a > b), eq (a = b), lt (a < b).
const ORDER = ['gt', 'eq', 'lt'];
const ALLOWED = { '>': ['gt'], '≥': ['gt', 'eq'], '=': ['eq'], '≤': ['eq', 'lt'], '<': ['lt'], '≠': ['gt', 'lt'] };
const SIGN_OF = { gt: '>', eq: '=', lt: '<' };
const SYMBOL = { gt: '>', 'gt,eq': '≥', eq: '=', 'eq,lt': '≤', lt: '<' };
const MIRROR = { gt: 'lt', eq: 'eq', lt: 'gt' };
const UP = { '>': '<', '≥': '≤', '=': '=' };

const clip = (s) => (s.length > 30 ? `${s.slice(0, 30)}…` : s);
const joinOr = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}` : xs[0]);
const joinAnd = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);

function parseOne(item, where, single) {
  const parts = item.split(SIGN_RE).map((p) => p.trim());
  if (parts.length < 3) fail(`${where}: "${clip(item)}" needs a sign between two symbols, such as P > Q`);
  if (single && parts.length > 3) fail(`${where}: use one sign per conclusion; write each part of a chain on its own line`);
  const names = [];
  const signs = [];
  parts.forEach((p, k) => {
    if (k % 2) signs.push(CANON[p] ?? p);
    else if (!p) fail(`${where}: a sign has no symbol beside it in "${clip(item)}"`);
    else if (!NAME_RE.test(p)) fail(`${where}: "${clip(p)}" is not a symbol; use a letter or a short word, with a sign between each pair`);
    else names.push(p.toUpperCase());
  });
  return { names, signs };
}

/** Split text into relations (one per line, or separated by ; or ,). Leading numbers such as "I." are ignored. */
export function parseRelations(text, what, { max, single = false } = {}) {
  const items = String(text).split(/[\n;,]+/).map((s) => s.trim().replace(LABEL_RE, '').replace(/[.\s]+$/, '')).filter(Boolean);
  if (!items.length) fail(`Write at least one ${what.toLowerCase()}`);
  if (items.length > max) fail(`Up to ${max} ${what.toLowerCase()}s are allowed`);
  return items.map((item, i) => parseOne(item, `${what} ${i + 1}`, single));
}

// rel[i][j]: 0 no chain from i down to j, 1 a chain of ≥ and = links (i ≥ j), 2 a chain with at least one > link (i > j).
function closure(adj) {
  const n = adj.length;
  const rel = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));
  adj.forEach((links, a) => links.forEach((sym, b) => { rel[a][b] = Math.max(rel[a][b], sym === '>' ? 2 : 1); }));
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      if (!rel[i][k]) continue;
      for (let j = 0; j < n; j++) {
        if (rel[k][j]) rel[i][j] = Math.max(rel[i][j], rel[i][k], rel[k][j]);
      }
    }
  }
  return rel;
}

/** Shortest chain of links from node `from` down to `to` (with a > link when `strict`), as [symbol, node] steps. */
function findChain(g, from, to, strict) {
  const seen = new Map([[from * 2, null]]);
  const queue = [[from, 0]];
  for (const [node, hit] of queue) {
    if (node === to && (hit || !strict)) {
      const steps = [];
      for (let at = node * 2 + hit; seen.get(at); at = seen.get(at).prev) steps.unshift(seen.get(at).step);
      return steps;
    }
    for (const [next, sym] of g.adj[node]) {
      const state = next * 2 + (hit || sym === '>' ? 1 : 0);
      if (!seen.has(state)) {
        seen.set(state, { prev: node * 2 + hit, step: [sym, next] });
        queue.push([next, state % 2]);
      }
    }
  }
  return null;
}

// Writes a chain from a down to b ("P > Q ≥ R"), or from b up to a when `up` ("R ≤ Q < P").
function chainText(g, from, steps, up) {
  const nodes = [from, ...steps.map(([, n]) => n)];
  const syms = steps.map(([s]) => s);
  if (up) { nodes.reverse(); syms.reverse(); }
  return nodes.map((n, i) => g.names[n] + (i < syms.length ? ` ${up ? UP[syms[i]] : syms[i]} ` : '')).join('');
}

export function buildGraph(chains) {
  const names = [];
  const index = new Map();
  const node = (name) => {
    if (!index.has(name)) { index.set(name, names.length); names.push(name); }
    return index.get(name);
  };
  const links = [];
  chains.forEach(({ names: ns, signs }, c) => {
    signs.forEach((s, k) => {
      if (s === '≠') fail(`Statement ${c + 1}: ≠ gives no order, so use only > < ≥ ≤ = in the statements`);
      const [a, b] = [node(ns[k]), node(ns[k + 1])];
      if (s === '=') links.push([a, b, '='], [b, a, '=']);
      else if (s === '>' || s === '≥') links.push([a, b, s]);
      else links.push([b, a, s === '<' ? '>' : '≥']);
    });
  });
  if (names.length > MAX_SYMBOLS) fail(`The statements use ${names.length} different symbols; up to ${MAX_SYMBOLS} are allowed`);
  const adj = names.map(() => new Map());
  for (const [a, b, sym] of links) {
    const old = adj[a].get(b);
    if (!old || (sym === '>' && old !== '>') || (sym === '=' && old === '≥')) adj[a].set(b, sym);
  }
  const g = { names, index, adj, rel: closure(adj) };
  const loop = g.rel.findIndex((row, i) => row[i] === 2);
  if (loop >= 0) fail(`The statements contradict each other: ${chainText(g, loop, findChain(g, loop, loop, true), false)}`);
  return g;
}

/** Relations (gt, eq, lt) that a and b can have in some ordering that fits every statement. */
export function feasible(rel, a, b) {
  return ORDER.filter((r) => (r === 'gt' ? !rel[b][a] : r === 'lt' ? !rel[a][b] : rel[a][b] !== 2 && rel[b][a] !== 2));
}

function derive(g, a, b) {
  const F = feasible(g.rel, a, b);
  const sym = SYMBOL[F.join()] ?? null;
  let how = '';
  if (sym === '>' || sym === '≥') how = chainText(g, a, findChain(g, a, b, sym === '>'), false);
  else if (sym === '<' || sym === '≤') how = chainText(g, b, findChain(g, b, a, sym === '<'), true);
  else if (sym === '=') {
    const there = findChain(g, a, b, false);
    how = there.every(([s]) => s === '=') ? chainText(g, a, there, false) : `${chainText(g, a, there, false)}; ${chainText(g, b, findChain(g, b, a, false), false)}`;
  }
  return { F, sym, how };
}

function judge(g, a, sign, b) {
  const [i, j] = [g.index.get(a), g.index.get(b)];
  const allowed = ALLOWED[sign];
  const text = `${a} ${sign} ${b}`;
  const missing = [a, b].filter((x, k, all) => !g.index.has(x) && all.indexOf(x) === k);
  if (missing.length) return { text, verdict: 'Possible', hint: `${joinAnd(missing)} ${missing.length > 1 ? 'are' : 'is'} not in the statements, so nothing follows` };
  const { F, sym, how } = derive(g, i, j);
  const kept = F.filter((r) => allowed.includes(r));
  const verdict = kept.length === F.length ? 'True' : kept.length ? 'Possible' : 'False';
  const options = joinOr(F.map((r) => SIGN_OF[r]));
  const known = sym && `${a} ${sym} ${b}`;
  let hint;
  if (i === j) hint = 'A symbol is always equal to itself';
  else if (verdict === 'True') hint = how;
  else if (!sym) hint = `No relation follows between ${a} and ${b}; it can be ${options}`;
  else hint = `${known} follows${how === known ? '' : ` (${how})`}${verdict === 'False' ? ', which rules this out' : `; it can be ${options}`}`;
  return { text, verdict, hint, pair: [i, j], F, allowed };
}

// Two conclusions about the same pair are "either-or" when neither follows alone but together they cover every case left open.
function eitherPairs(items) {
  const used = new Set();
  const out = [];
  items.forEach((x, p) => items.slice(p + 1).forEach((y, q) => {
    const r = p + 1 + q;
    if (used.has(p) || used.has(r) || !x.pair || !y.pair || x.verdict === 'True' || y.verdict === 'True') return;
    const same = x.pair[0] === y.pair[0] && x.pair[1] === y.pair[1];
    const swapped = x.pair[0] === y.pair[1] && x.pair[1] === y.pair[0];
    if (!same && !swapped) return;
    const second = swapped ? y.allowed.map((v) => MIRROR[v]) : y.allowed;
    if (x.F.every((v) => x.allowed.includes(v) || second.includes(v))) { used.add(p).add(r); out.push([p, r]); }
  }));
  return out;
}

/** The answer in exam wording, from the verdicts and the either-or pairs. */
export function answerText(verdicts, pairs) {
  const n = verdicts.length;
  const yes = verdicts.flatMap((v, i) => (v === 'True' ? [ROMAN[i]] : []));
  if (yes.length === n) return n === 1 ? 'I follows' : n === 2 ? 'Both I and II follow' : `All ${n} follow`;
  const either = pairs.map(([x, y]) => `either ${ROMAN[x]} or ${ROMAN[y]}`);
  const parts = [...(yes.length ? [joinAnd(yes)] : []), ...either];
  if (!parts.length) return n === 1 ? 'I does not follow' : n === 2 ? 'Neither I nor II follows' : 'None of them follows';
  const verb = yes.length > 1 || either.length > 1 || (yes.length && either.length) ? 'follow' : 'follows';
  const body = joinAnd(parts);
  return `${yes.length ? `Only ${body}` : body.charAt(0).toUpperCase() + body.slice(1)} ${verb}`;
}

/** Check conclusions against statements. Returns { answer, items, pairs } with a row for every pair of symbols. */
export function checkInequalities(statements, conclusions) {
  const g = buildGraph(parseRelations(statements, 'Statement', { max: MAX_STATEMENTS }));
  const items = parseRelations(conclusions, 'Conclusion', { max: MAX_CONCLUSIONS, single: true })
    .map(({ names, signs }, i) => ({ roman: ROMAN[i], ...judge(g, names[0], signs[0], names[1]) }));
  const pairs = [];
  for (let a = 0; a < g.names.length; a++) {
    for (let b = a + 1; b < g.names.length; b++) {
      const { sym, how } = derive(g, a, b);
      pairs.push([`${g.names[a]} and ${g.names[b]}`, sym ? `${g.names[a]} ${sym} ${g.names[b]}` : 'None', how || '—']);
    }
  }
  return { answer: answerText(items.map((c) => c.verdict), eitherPairs(items)), items, pairs };
}
