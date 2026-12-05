// Boolean expression parser, truth tables and Quine–McCluskey minimisation. Pure.

import { fail } from '../core/kit.js';

export const MAX_VARS = 8;

const KEYWORDS = { AND: '&', OR: '|', NOT: '!', XOR: '^', NAND: 'nand', NOR: 'nor', XNOR: 'xnor' };
const SYMBOLS = {
  '&': '&', '*': '&', '·': '&', '.': '&', '∧': '&', '|': '|', '+': '|', '∨': '|', '^': '^', '⊕': '^',
  '!': '!', '~': '!', '¬': '!', "'": "'", '’': "'", '(': '(', ')': ')', '[': '(', ']': ')',
};

function tokenize(src) {
  const s = String(src).replace(/&&/g, '&').replace(/\|\|/g, '|');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (SYMBOLS[c]) { out.push({ t: SYMBOLS[c] }); i++; continue; }
    if (c === '0' || c === '1') { out.push({ t: 'const', v: c === '1' }); i++; continue; }
    const w = /^[A-Za-z][A-Za-z0-9]*/.exec(s.slice(i));
    if (!w) fail(`Unexpected character "${c}" in expression`);
    const up = w[0].toUpperCase();
    if (KEYWORDS[up]) out.push({ t: KEYWORDS[up] });
    else for (const v of up.match(/[A-Z]\d*/g)) out.push({ t: 'var', v });
    i += w[0].length;
  }
  return out;
}

/** Parse a Boolean expression. Precedence: NOT > AND/NAND > XOR/XNOR > OR/NOR; juxtaposition means AND. */
export function parseExpr(src) {
  const toks = tokenize(src);
  if (!toks.length) fail('Enter a Boolean expression, e.g. A\'B + AC');
  let p = 0;
  const vars = new Set();
  const peek = () => toks[p]?.t;
  const binary = (ops, next) => () => {
    let a = next();
    while (ops.includes(peek())) {
      const op = toks[p++].t;
      a = { op, a, b: next() };
    }
    return a;
  };
  const startsPrimary = () => ['var', 'const', '(', '!'].includes(peek());
  function and() {
    let a = unary();
    for (;;) {
      if (peek() === '&' || peek() === 'nand') { const op = toks[p++].t; a = { op, a, b: unary() }; }
      else if (startsPrimary()) a = { op: '&', a, b: unary() };
      else return a;
    }
  }
  function unary() {
    let depth = 0;
    while (peek() === '!') { p++; depth++; }
    let a = primary();
    while (peek() === "'") { p++; a = { op: '!', a }; }
    return depth % 2 ? { op: '!', a } : a;
  }
  const xor = binary(['^', 'xnor'], and);
  const or = binary(['|', 'nor'], xor);
  function primary() {
    const tk = toks[p++];
    if (!tk) fail('Expression ends unexpectedly');
    if (tk.t === 'var') { vars.add(tk.v); return { op: 'var', v: tk.v }; }
    if (tk.t === 'const') return { op: 'const', v: tk.v };
    if (tk.t === '(') {
      const e = or();
      if (peek() !== ')') fail('Missing closing parenthesis');
      p++;
      return e;
    }
    fail(`Unexpected "${tk.t}" in expression`);
  }
  if ((src.match(/[([]/g) || []).length > 100) fail('Too many nested parentheses');
  const ast = or();
  if (p < toks.length) fail(toks[p].t === ')' ? 'Unmatched closing parenthesis' : 'Unexpected token after end of expression');
  const list = [...vars].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
  if (list.length > MAX_VARS) fail(`Use at most ${MAX_VARS} variables (found ${list.length})`);
  return { ast, vars: list };
}

export function evaluate(node, env) {
  switch (node.op) {
    case 'var': return env[node.v];
    case 'const': return node.v;
    case '!': return !evaluate(node.a, env);
  }
  const a = evaluate(node.a, env);
  const b = evaluate(node.b, env);
  switch (node.op) {
    case '&': return a && b;
    case '|': return a || b;
    case '^': return a !== b;
    case 'nand': return !(a && b);
    case 'nor': return !(a || b);
    default: return a === b; // xnor
  }
}

/** Truth table with the first variable as the most significant bit. */
export function truthTable(src) {
  const { ast, vars } = parseExpr(src);
  const n = vars.length;
  const rows = [];
  const minterms = [];
  for (let i = 0; i < 2 ** n; i++) {
    const env = {};
    const bits = vars.map((v, k) => (i >> (n - 1 - k)) & 1);
    vars.forEach((v, k) => { env[v] = bits[k] === 1; });
    const out = evaluate(ast, env) ? 1 : 0;
    if (out) minterms.push(i);
    rows.push([...bits, out]);
  }
  return { vars, rows, minterms };
}

const popcount = (x) => { let c = 0; for (; x; x &= x - 1) c++; return c; };
const covers = (imp, x) => (x & ~imp.mask) === imp.value;

/** Prime implicants of minterms ∪ don't-cares. Each implicant is { value, mask } (mask bits are "don't care"). */
export function primeImplicants(on, dc = []) {
  let cur = new Map([...new Set([...on, ...dc])].map((x) => [`${x},0`, { value: x, mask: 0 }]));
  const primes = [];
  while (cur.size) {
    const next = new Map();
    const used = new Set();
    const list = [...cur.entries()];
    const byMask = new Map();
    for (const e of list) (byMask.get(e[1].mask) || byMask.set(e[1].mask, []).get(e[1].mask)).push(e);
    for (const group of byMask.values()) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const [ka, a] = group[i];
          const [kb, b] = group[j];
          const d = a.value ^ b.value;
          if (popcount(d) !== 1) continue;
          used.add(ka); used.add(kb);
          const imp = { value: a.value & ~d, mask: a.mask | d };
          next.set(`${imp.value},${imp.mask}`, imp);
        }
      }
    }
    for (const [k, imp] of list) if (!used.has(k)) primes.push(imp);
    cur = next;
  }
  return primes;
}

/** Minimal sum-of-products cover (exact branch and bound, falls back to greedy for huge searches). */
export function minimize(on, dc, n) {
  const all = 2 ** n;
  const onSet = [...new Set(on)].sort((a, b) => a - b);
  if (!onSet.length) return { terms: [], primes: [], essential: [] };
  const dcSet = new Set(dc.filter((x) => !onSet.includes(x)));
  if (onSet.length + dcSet.size === all) {
    const one = { value: 0, mask: all - 1 };
    return { terms: [one], primes: [one], essential: [one] };
  }
  const primes = primeImplicants(onSet, [...dcSet]);
  const lits = (imp) => n - popcount(imp.mask);
  const coverers = new Map(onSet.map((x) => [x, primes.filter((pi) => covers(pi, x))]));
  const essential = [];
  for (const list of coverers.values()) if (list.length === 1 && !essential.includes(list[0])) essential.push(list[0]);
  const remaining = onSet.filter((x) => !essential.some((e) => covers(e, x)));
  const cost = (set) => set.length * 1000 + set.reduce((s, x) => s + lits(x), 0);

  const greedy = () => {
    const chosen = [];
    let left = remaining;
    while (left.length) {
      let best = null;
      let bestN = -1;
      for (const pi of primes) {
        const c = left.filter((x) => covers(pi, x)).length;
        if (c > bestN || (c === bestN && lits(pi) < lits(best))) { best = pi; bestN = c; }
      }
      chosen.push(best);
      left = left.filter((x) => !covers(best, x));
    }
    return chosen;
  };
  let best = greedy();
  let nodes = 0;
  const search = (left, chosen) => {
    if (++nodes > 20000) return;
    if (!left.length) { if (cost(chosen) < cost(best)) best = [...chosen]; return; }
    if (chosen.length + 1 > best.length) return;
    let pick = left[0];
    for (const x of left) if (coverers.get(x).length < coverers.get(pick).length) pick = x;
    for (const pi of coverers.get(pick)) {
      chosen.push(pi);
      search(left.filter((x) => !covers(pi, x)), chosen);
      chosen.pop();
    }
  };
  search(remaining, []);
  const terms = [...essential, ...best].sort((a, b) => lits(a) - lits(b) || b.value - a.value);
  return { terms, primes, essential };
}

const literals = (imp, vars, pos) => {
  const n = vars.length;
  const out = [];
  vars.forEach((v, k) => {
    const bit = 1 << (n - 1 - k);
    if (imp.mask & bit) return;
    const one = (imp.value & bit) !== 0;
    out.push(one !== pos ? v : `${v}'`);
  });
  return out;
};

export const termSOP = (imp, vars) => literals(imp, vars, false).join('') || '1';

export function formatSOP(terms, vars) {
  if (!terms.length) return '0';
  return terms.map((t) => termSOP(t, vars)).join(' + ');
}

/** POS from a minimal SOP of the complement: each complement term becomes a sum with inverted literals. */
export function formatPOS(compTerms, vars) {
  if (!compTerms.length) return '1';
  const parts = compTerms.map((t) => literals(t, vars, true));
  if (parts.some((p) => !p.length)) return '0';
  return parts.map((p) => (p.length > 1 ? `(${p.join(' + ')})` : p[0])).join('');
}

/** Parse a list of term indices like "m(0, 1, 5)" or "0 1 5". */
export function parseTerms(text, n, label) {
  const nums = String(text || '').match(/\d+/g) || [];
  if (/[^\d\s,;()mMdΣ∑]/.test(String(text || ''))) fail(`${label}: use numbers separated by commas`);
  const xs = nums.map(Number);
  for (const x of xs) if (x >= 2 ** n) fail(`${label}: ${x} is out of range for ${n} variables (0–${2 ** n - 1})`);
  return [...new Set(xs)].sort((a, b) => a - b);
}

/** Simplify a function given by minterms/don't-cares over `vars`. */
export function simplify(on, dc, vars) {
  const n = vars.length;
  const all = [...Array(2 ** n).keys()];
  const off = all.filter((x) => !on.includes(x) && !dc.includes(x));
  const sop = minimize(on, dc, n);
  const pos = minimize(off, dc, n);
  return {
    sop: formatSOP(sop.terms, vars),
    pos: formatPOS(pos.terms, vars),
    primes: sop.primes.map((t) => termSOP(t, vars)),
    essential: sop.essential.map((t) => termSOP(t, vars)),
    terms: sop.terms,
  };
}

const gray = (k) => [...Array(2 ** k).keys()].map((i) => i ^ (i >> 1));

/** Karnaugh map (2–4 variables) in Gray-code order. */
export function kmap(on, dc, vars) {
  const n = vars.length;
  const rv = Math.floor(n / 2);
  const cv = n - rv;
  const bin = (x, k) => (k ? x.toString(2).padStart(k, '0') : '');
  const head = [`${vars.slice(0, rv).join('')}\\${vars.slice(rv).join('')}`, ...gray(cv).map((c) => bin(c, cv))];
  const rows = gray(rv).map((r) => [bin(r, rv) || '—', ...gray(cv).map((c) => {
    const idx = (r << cv) | c;
    return on.includes(idx) ? '1' : dc.includes(idx) ? 'X' : '0';
  })]);
  return { head, rows };
}
