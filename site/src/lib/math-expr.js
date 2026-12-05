// Safe math expression parser (no eval): AST, compiled evaluator, Taylor-series
// (automatic differentiation) and polynomial extraction. Pure: no DOM access.

import { fail } from '../core/kit.js';

const PHI = (1 + Math.sqrt(5)) / 2;
const CONST = { pi: Math.PI, 'π': Math.PI, e: Math.E, tau: 2 * Math.PI, 'τ': 2 * Math.PI, phi: PHI, 'φ': PHI };

// Lanczos approximation (g = 7, n = 9), accurate to ~15 significant digits.
const LZ = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function gamma(x) {
  if (Number.isInteger(x) && x <= 0) return NaN;
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  x -= 1;
  let a = LZ[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LZ[i] / (x + i);
  return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * a;
}

const FACT = [1];
for (let i = 1; i <= 170; i++) FACT[i] = FACT[i - 1] * i;
export const factorial = (x) => (Number.isInteger(x) ? (x < 0 ? NaN : x > 170 ? Infinity : FACT[x]) : gamma(x + 1));

const nPr = (n, r) => (Number.isInteger(n) && Number.isInteger(r) && r >= 0 && r <= n ? factorial(n) / factorial(n - r) : NaN);
const nCr = (n, r) => {
  if (!(Number.isInteger(n) && Number.isInteger(r) && r >= 0 && r <= n)) return NaN;
  let c = 1;
  for (let i = 1; i <= Math.min(r, n - r); i++) c = (c * (n - Math.min(r, n - r) + i)) / i;
  return Math.round(c);
};

// [min args, max args, fn]; trig flag: 1 = takes an angle, 2 = returns an angle.
const FN = {
  sin: [1, 1, Math.sin, 1], cos: [1, 1, Math.cos, 1], tan: [1, 1, Math.tan, 1],
  sec: [1, 1, (x) => 1 / Math.cos(x), 1], csc: [1, 1, (x) => 1 / Math.sin(x), 1], cot: [1, 1, (x) => 1 / Math.tan(x), 1],
  asin: [1, 1, Math.asin, 2], acos: [1, 1, Math.acos, 2], atan: [1, 1, Math.atan, 2], acot: [1, 1, (x) => Math.atan(1 / x), 2],
  atan2: [2, 2, Math.atan2, 2],
  sinh: [1, 1, Math.sinh], cosh: [1, 1, Math.cosh], tanh: [1, 1, Math.tanh],
  asinh: [1, 1, Math.asinh], acosh: [1, 1, Math.acosh], atanh: [1, 1, Math.atanh],
  exp: [1, 1, Math.exp], ln: [1, 1, Math.log], log: [1, 2, (x, b) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b))],
  log10: [1, 1, Math.log10], log2: [1, 1, Math.log2],
  sqrt: [1, 1, Math.sqrt], cbrt: [1, 1, Math.cbrt],
  root: [2, 2, (x, n) => (x < 0 && Number.isInteger(n) && n % 2 ? -((-x) ** (1 / n)) : x ** (1 / n))],
  abs: [1, 1, Math.abs], sign: [1, 1, Math.sign], floor: [1, 1, Math.floor], ceil: [1, 1, Math.ceil], round: [1, 1, Math.round],
  min: [1, 50, Math.min], max: [1, 50, Math.max], hypot: [1, 50, Math.hypot],
  mod: [2, 2, (a, b) => ((a % b) + b) % b],
  fact: [1, 1, factorial], gamma: [1, 1, gamma], ncr: [2, 2, nCr], npr: [2, 2, nPr],
};
export const FUNCTION_NAMES = Object.keys(FN);

const NUM_RE = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const ID_RE = /[a-zA-Z_πτφθ][a-zA-Z0-9_]*/y;
// Bounds recursion depth (unary chains, a^b^c…) so hostile input cannot overflow the stack.
const MAX_TOKENS = 500;

function tokenize(src) {
  const s = String(src ?? '')
    .replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^')
    .replace(/²/g, '^2').replace(/³/g, '^3');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if ('+-*/^!%(),√'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    NUM_RE.lastIndex = i;
    let m = NUM_RE.exec(s);
    if (m) { out.push({ k: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    ID_RE.lastIndex = i;
    m = ID_RE.exec(s);
    if (m) { out.push({ k: 'id', v: m[0].toLowerCase() }); i += m[0].length; continue; }
    fail(`Unexpected character "${String.fromCodePoint(s.codePointAt(i))}" in expression`);
  }
  return out;
}

/** Parse an expression into an AST. `vars` lists allowed variable names (lower-case). */
export function parseExpr(src, vars = []) {
  const t = tokenize(src);
  if (!t.length) fail('Enter an expression');
  if (t.length > MAX_TOKENS) fail(`Expression is too long (up to ${MAX_TOKENS} symbols)`);
  let p = 0;
  let depth = 0;
  const isOp = (tok, v) => tok && tok.k === 'op' && tok.v === v;
  const show = (tok) => (tok ? String(tok.v).slice(0, 20) : 'end');
  const expect = (v) => {
    if (!isOp(t[p], v)) fail(t[p] ? `Expected "${v}" before "${show(t[p])}"` : 'Incomplete expression: missing ")"');
    p++;
  };
  const startsAtom = (tok) => tok && (tok.k === 'id' || isOp(tok, '(') || isOp(tok, '√'));

  function expr() {
    if (++depth > 100) fail('Expression is nested too deeply');
    let a = term();
    while (isOp(t[p], '+') || isOp(t[p], '-')) a = { t: 'bin', op: t[p++].v, a, b: term() };
    depth--;
    return a;
  }
  function term() {
    let a = unary();
    for (;;) {
      if (isOp(t[p], '*') || isOp(t[p], '/')) a = { t: 'bin', op: t[p++].v, a, b: unary() };
      else if (startsAtom(t[p])) a = { t: 'bin', op: '*', a, b: power() };
      else return a;
    }
  }
  function unary() {
    if (isOp(t[p], '-')) { p++; return { t: 'neg', a: unary() }; }
    if (isOp(t[p], '+')) { p++; return unary(); }
    return power();
  }
  function power() {
    const a = postfix();
    if (isOp(t[p], '^')) { p++; return { t: 'bin', op: '^', a, b: unary() }; }
    return a;
  }
  function postfix() {
    let a = atom();
    while (isOp(t[p], '!') || isOp(t[p], '%')) a = t[p++].v === '!' ? { t: 'call', f: 'fact', args: [a] } : { t: 'bin', op: '*', a, b: { t: 'num', v: 0.01 } };
    return a;
  }
  function atom() {
    const tok = t[p++];
    if (!tok) fail('Incomplete expression');
    if (tok.k === 'num') return { t: 'num', v: tok.v };
    if (isOp(tok, '(')) { const e = expr(); expect(')'); return e; }
    if (isOp(tok, '√')) return { t: 'call', f: 'sqrt', args: [power()] };
    if (tok.k === 'id') {
      const name = tok.v;
      if (vars.includes(name)) return { t: 'var', n: name };
      if (Object.hasOwn(CONST, name)) return { t: 'num', v: CONST[name] };
      const fn = Object.hasOwn(FN, name) ? FN[name] : null;
      if (fn) {
        let args;
        if (isOp(t[p], '(')) {
          p++;
          if (isOp(t[p], ')')) fail(`${name}() needs an argument`);
          args = [expr()];
          while (isOp(t[p], ',')) { p++; args.push(expr()); }
          expect(')');
        } else args = [power()];
        if (args.length < fn[0] || args.length > fn[1]) fail(`${name}() takes ${fn[0] === fn[1] ? fn[0] : `${fn[0]}–${fn[1]}`} argument${fn[1] > 1 ? 's' : ''}`);
        return { t: 'call', f: name, args };
      }
      fail(`Unknown name "${name.slice(0, 20)}"${vars.length ? ` (variables: ${vars.join(', ')})` : ''}`);
    }
    fail(`Unexpected "${show(tok)}"`);
  }

  const ast = expr();
  if (p < t.length) fail(`Unexpected "${show(t[p])}"`);
  return ast;
}

const ANGLE = { rad: 1, deg: Math.PI / 180, grad: Math.PI / 200 };

// Degree mode: exact results at multiples of 90° (cos 90° = 0, not 6e-17).
function exactTrig(f, x, unit) {
  const full = unit === 'deg' ? 360 : 400;
  const q = (((x % full) + full) % full) / (full / 4);
  if (!Number.isInteger(q)) return null;
  const s = [0, 1, 0, -1][q];
  const c = [1, 0, -1, 0][q];
  return { sin: s, cos: c, tan: s / c, sec: 1 / c, csc: 1 / s, cot: c / s }[f];
}

function build(n, unit) {
  switch (n.t) {
    case 'num': { const v = n.v; return () => v; }
    case 'var': { const k = n.n; return (s) => s[k]; }
    case 'neg': { const a = build(n.a, unit); return (s) => -a(s); }
    case 'bin': {
      const a = build(n.a, unit);
      const b = build(n.b, unit);
      switch (n.op) {
        case '+': return (s) => a(s) + b(s);
        case '-': return (s) => a(s) - b(s);
        case '*': return (s) => a(s) * b(s);
        case '/': return (s) => a(s) / b(s);
        default: return (s) => {
          const x = a(s);
          const y = b(s);
          // Real odd roots of negatives: (-8)^(1/3) = -2.
          if (x < 0 && !Number.isInteger(y)) {
            const inv = 1 / y;
            if (Math.abs(inv - Math.round(inv)) < 1e-12 && Math.round(inv) % 2) return -((-x) ** y);
          }
          return x ** y;
        };
      }
    }
    default: {
      const [, , f, trig] = FN[n.f];
      const args = n.args.map((a) => build(a, unit));
      const k = ANGLE[unit] ?? 1;
      if (trig === 1 && k !== 1) return (s) => { const x = args[0](s); return exactTrig(n.f, x, unit) ?? f(x * k); };
      if (trig === 2 && k !== 1) return (s) => f(...args.map((g) => g(s))) / k;
      if (args.length === 1) { const a = args[0]; return (s) => f(a(s)); }
      return (s) => f(...args.map((g) => g(s)));
    }
  }
}

/** Compile an expression (string or AST) to fn(scope) → number. opts: { vars, angle: 'rad'|'deg'|'grad' }. */
export function compile(src, { vars = [], angle = 'rad' } = {}) {
  const ast = typeof src === 'string' ? parseExpr(src, vars) : src;
  return build(ast, angle);
}

/** One-variable function f(x) from an expression string. */
export function fnOf(src, v = 'x', angle = 'rad') {
  const g = compile(src, { vars: [v], angle });
  return (x) => g({ [v]: x });
}

export const evaluate = (src, scope = {}, opts = {}) => compile(src, { vars: Object.keys(scope), ...opts })(scope);

// ---- Truncated Taylor series arithmetic (automatic differentiation) ----

const zeros = (N) => new Array(N).fill(0);
const cst = (v, N) => { const a = zeros(N); a[0] = v; return a; };
const sAdd = (a, b) => a.map((x, i) => x + b[i]);
const sSub = (a, b) => a.map((x, i) => x - b[i]);
const sScale = (a, k) => a.map((x) => x * k);
function sMul(a, b) {
  const N = a.length;
  const c = zeros(N);
  for (let i = 0; i < N; i++) if (a[i]) for (let j = 0; i + j < N; j++) c[i + j] += a[i] * b[j];
  return c;
}
function sDiv(a, b) {
  const N = a.length;
  const q = zeros(N);
  for (let k = 0; k < N; k++) {
    let s = a[k];
    for (let j = 1; j <= k; j++) s -= b[j] * q[k - j];
    q[k] = s / b[0];
  }
  return q;
}
// f with f' = d·a', f(a0) = f0. `d` may be `out` itself (self-referential, e.g. exp).
function sInteg(a, f0, d, out = zeros(a.length)) {
  out[0] = f0;
  for (let k = 1; k < a.length; k++) {
    let s = 0;
    for (let j = 1; j <= k; j++) s += j * a[j] * d[k - j];
    out[k] = s / k;
  }
  return out;
}
const sExp = (a) => { const o = zeros(a.length); return sInteg(a, Math.exp(a[0]), o, o); };
const sLn = (a) => sInteg(a, Math.log(a[0]), sDiv(cst(1, a.length), a));
function sSinCos(a, hyper) {
  const N = a.length;
  const s = zeros(N);
  const c = zeros(N);
  s[0] = hyper ? Math.sinh(a[0]) : Math.sin(a[0]);
  c[0] = hyper ? Math.cosh(a[0]) : Math.cos(a[0]);
  for (let k = 1; k < N; k++) {
    let ss = 0;
    let cc = 0;
    for (let j = 1; j <= k; j++) { ss += j * a[j] * c[k - j]; cc += j * a[j] * s[k - j]; }
    s[k] = ss / k;
    c[k] = (hyper ? cc : -cc) / k;
  }
  return [s, c];
}
function sPowConst(a, r) {
  const N = a.length;
  if (r === 0) return cst(1, N);
  if (a[0] === 0) {
    if (!(Number.isInteger(r) && r > 0)) return cst(NaN, N);
    let out = cst(1, N);
    let base = a;
    for (let e = r; e > 0; e >>= 1) {
      if (e & 1) out = sMul(out, base);
      if (e > 1) base = sMul(base, base);
    }
    return out;
  }
  const p = zeros(N);
  p[0] = a[0] ** r;
  for (let k = 1; k < N; k++) {
    let s = 0;
    for (let j = 1; j <= k; j++) s += (r * j - (k - j)) * a[j] * p[k - j];
    p[k] = s / (k * a[0]);
  }
  return p;
}
const isConst = (a) => a.every((x, i) => i === 0 || x === 0);
const sDeriv = (a) => a.map((_, k) => (k + 1 < a.length ? (k + 1) * a[k + 1] : 0));
const sOne = (a) => cst(1, a.length);
const sSq = (a) => sMul(a, a);

const SERIES_FN = {
  sin: (a) => sSinCos(a)[0], cos: (a) => sSinCos(a)[1],
  tan: (a) => { const [s, c] = sSinCos(a); return sDiv(s, c); },
  sec: (a) => sDiv(sOne(a), sSinCos(a)[1]), csc: (a) => sDiv(sOne(a), sSinCos(a)[0]),
  cot: (a) => { const [s, c] = sSinCos(a); return sDiv(c, s); },
  sinh: (a) => sSinCos(a, true)[0], cosh: (a) => sSinCos(a, true)[1],
  tanh: (a) => { const [s, c] = sSinCos(a, true); return sDiv(s, c); },
  asin: (a) => sInteg(a, Math.asin(a[0]), sPowConst(sSub(sOne(a), sSq(a)), -0.5)),
  acos: (a) => sInteg(a, Math.acos(a[0]), sScale(sPowConst(sSub(sOne(a), sSq(a)), -0.5), -1)),
  atan: (a) => sInteg(a, Math.atan(a[0]), sDiv(sOne(a), sAdd(sOne(a), sSq(a)))),
  acot: (a) => sInteg(a, Math.atan(1 / a[0]), sScale(sDiv(sOne(a), sAdd(sOne(a), sSq(a))), -1)),
  asinh: (a) => sInteg(a, Math.asinh(a[0]), sPowConst(sAdd(sOne(a), sSq(a)), -0.5)),
  acosh: (a) => sInteg(a, Math.acosh(a[0]), sPowConst(sSub(sSq(a), sOne(a)), -0.5)),
  atanh: (a) => sInteg(a, Math.atanh(a[0]), sDiv(sOne(a), sSub(sOne(a), sSq(a)))),
  exp: sExp, ln: sLn,
  log: (a, b) => (b ? sDiv(sLn(a), sLn(b)) : sScale(sLn(a), 1 / Math.LN10)),
  log10: (a) => sScale(sLn(a), 1 / Math.LN10), log2: (a) => sScale(sLn(a), 1 / Math.LN2),
  sqrt: (a) => sPowConst(a, 0.5),
  cbrt: (a) => (a[0] < 0 ? sScale(sPowConst(sScale(a, -1), 1 / 3), -1) : sPowConst(a, 1 / 3)),
  root: (a, n) => {
    if (!isConst(n)) fail('root(x, n) needs a constant n for derivatives');
    return a[0] < 0 && n[0] % 2 ? sScale(sPowConst(sScale(a, -1), 1 / n[0]), -1) : sPowConst(a, 1 / n[0]);
  },
  abs: (a) => (a[0] < 0 ? sScale(a, -1) : a),
  hypot: (...xs) => sPowConst(xs.map(sSq).reduce(sAdd), 0.5),
  atan2: (y, x) => {
    const d = sDiv(sSub(sMul(x, sDeriv(y)), sMul(y, sDeriv(x))), sAdd(sSq(x), sSq(y)));
    return d.map((_, k) => (k === 0 ? Math.atan2(y[0], x[0]) : d[k - 1] / k));
  },
  min: (...xs) => xs.reduce((m, x) => (x[0] < m[0] ? x : m)),
  max: (...xs) => xs.reduce((m, x) => (x[0] > m[0] ? x : m)),
  mod: (a, b) => sSub(a, sScale(b, Math.floor(a[0] / b[0]))),
};

/**
 * Taylor coefficients c[k] = f⁽ᵏ⁾(x0)/k! for k < N (radians).
 * `scope` supplies other variables as constants.
 */
export function taylor(src, v, x0, N, scope = {}) {
  const ast = typeof src === 'string' ? parseExpr(src, [v, ...Object.keys(scope)]) : src;
  const ev = (n) => {
    switch (n.t) {
      case 'num': return cst(n.v, N);
      case 'var': { if (n.n !== v) return cst(scope[n.n], N); const a = cst(x0, N); if (N > 1) a[1] = 1; return a; }
      case 'neg': return sScale(ev(n.a), -1);
      case 'bin': {
        const a = ev(n.a);
        const b = ev(n.b);
        if (n.op === '+') return sAdd(a, b);
        if (n.op === '-') return sSub(a, b);
        if (n.op === '*') return sMul(a, b);
        if (n.op === '/') return sDiv(a, b);
        if (isConst(b)) {
          if (a[0] < 0 && isConst(a) === false && !Number.isInteger(b[0])) {
            const inv = 1 / b[0];
            if (Math.abs(inv - Math.round(inv)) < 1e-12 && Math.round(inv) % 2) return sScale(sPowConst(sScale(a, -1), b[0]), -1);
          }
          return isConst(a) ? cst(build(n, 'rad')({ ...scope, [v]: x0 }), N) : sPowConst(a, b[0]);
        }
        return sExp(sMul(b, sLn(a)));
      }
      default: {
        const args = n.args.map(ev);
        if (args.every(isConst) || ['sign', 'floor', 'ceil', 'round'].includes(n.f)) return cst(FN[n.f][2](...args.map((a) => a[0])), N);
        const f = SERIES_FN[n.f];
        if (!f) fail(`Derivatives of ${n.f}() are not supported`);
        return f(...args);
      }
    }
  };
  return ev(ast);
}

// ---- Polynomial extraction (coefficients low → high) ----

const MAX_DEG = 100;
const trim = (c) => { while (c.length > 1 && c[c.length - 1] === 0) c.pop(); return c; };
export const polyAdd = (a, b) => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] || 0) + (b[i] || 0)));
export const polyScale = (a, k) => trim(a.map((x) => x * k));
export function polyMul(a, b) {
  if (a.length + b.length - 2 > MAX_DEG) fail(`Polynomial degree is limited to ${MAX_DEG}`);
  const c = zeros(a.length + b.length - 1);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) c[i + j] += a[i] * b[j];
  return trim(c);
}

/** Coefficients (low → high) of a polynomial expression in `v`; fails if it is not a polynomial. */
export function polynomial(src, v = 'x') {
  const ast = typeof src === 'string' ? parseExpr(src, [v]) : src;
  const notPoly = () => fail(`Not a polynomial in ${v}: use numbers, ${v}, + − × and whole-number powers`);
  const ev = (n) => {
    switch (n.t) {
      case 'num': return [n.v];
      case 'var': return [0, 1];
      case 'neg': return polyScale(ev(n.a), -1);
      case 'bin': {
        const a = ev(n.a);
        const b = ev(n.b);
        if (n.op === '+') return polyAdd(a, b);
        if (n.op === '-') return polyAdd(a, polyScale(b, -1));
        if (n.op === '*') return polyMul(a, b);
        if (n.op === '/') { if (b.length > 1 || b[0] === 0) notPoly(); return polyScale(a, 1 / b[0]); }
        if (b.length > 1 || !Number.isInteger(b[0]) || b[0] < 0) notPoly();
        if (a.length === 1) return [a[0] ** b[0]];
        if ((a.length - 1) * b[0] > MAX_DEG) fail(`Polynomial degree is limited to ${MAX_DEG}`);
        let r = [1];
        for (let i = 0; i < b[0]; i++) r = polyMul(r, a);
        return r;
      }
      default: {
        const args = n.args.map(ev);
        if (args.some((a) => a.length > 1)) notPoly();
        return [FN[n.f][2](...args.map((a) => a[0]))];
      }
    }
  };
  const c = ev(ast);
  if (!c.every(Number.isFinite)) fail('Polynomial coefficients must be finite');
  return c;
}
