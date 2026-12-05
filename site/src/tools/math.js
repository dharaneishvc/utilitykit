import { fail, UserError, parseList, sum } from '../core/kit.js';
import { compile, fnOf, taylor, polynomial, polyAdd, polyScale, polyMul, FUNCTION_NAMES } from '../lib/math-expr.js';
import {
  fnum, bgcd, blcm, babs, modPow, bigFact, bigSci, Frac, F0, isPrime, factorize, divisors, factorString, sup,
  C, cadd, csub, cmul, cdiv, cabs, carg, cpow, cpolar, cx, parseComplex, polyRoots, polyString,
  parseMatrix, matSize, matStr, matTable, transpose, identity, matMul, rref, inverse, charPoly,
} from '../lib/math-num.js';
import { sampleFn, sampleParam, samplePolar, autoRange, ticks, segments } from '../lib/math-plot.js';
import {
  placeName, indianPeriod, intlPeriod, parseDecimal, groupDigits, placeValueStr, digitsWithPlace,
  columnAdd, columnSub, longMultiply, sqrtLongDivision, decimalExpansion, parseSet, setStr,
  clockWords, clockAngles, partOfDay, pythagoreanTriplets, syntheticDivision, trigGeneral, piFraction,
} from '../lib/math-school.js';

const SAFE = Number.MAX_SAFE_INTEGER;
const N = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
const I = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
const T = (id, label, value, o = {}) => ({ id, label, type: 'text', value, required: true, ...o });
const TA = (id, label, value, o = {}) => ({ id, label, type: 'textarea', value, required: true, ...o });
const S = (id, label, options, value) => ({ id, label, type: 'select', options, value: value ?? [options[0]].flat()[0] });
const FX = (value, id = 'f', label = 'f(x)') => T(id, label, value, { help: 'Use x, + − × ÷ ^, sin, cos, tan, ln, log, sqrt, abs, exp, pi, e' });
const yesNo = (b) => (b ? 'Yes' : 'No');
const SUB = ['₁', '₂', '₃', '₄', '₅', '₆'];
const VARS = ['x', 'y', 'z', 'w', 'v', 'u'];
const bigVal = (b) => (babs(b) <= BigInt(SAFE) ? Number(b) : String(b));
const ANGLE_OPTS = [['deg', 'Degrees'], ['rad', 'Radians']];
const toRad = (x, u) => (u === 'deg' ? (x * Math.PI) / 180 : x);

/** f(x) from text that must be finite at the given x. */
function evalAt(f, x, what = 'f(x)') {
  const y = f(x);
  if (!Number.isFinite(y)) fail(`${what} is undefined or infinite at x = ${fnum(x)}`);
  return y;
}

/** Best rational approximation p/q (q ≤ maxDen) matching x to ~12 digits, or null. */
function approxFrac(x, maxDen = 1e6) {
  if (!Number.isFinite(x) || Number.isInteger(x) || Math.abs(x) > 1e12) return null;
  let [h1, h0, k1, k0, b] = [1, 0, 0, 1, x];
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(b);
    [h1, h0] = [a * h1 + h0, h1];
    [k1, k0] = [a * k1 + k0, k1];
    if (k1 > maxDen) return null;
    if (Math.abs(x - h1 / k1) <= 1e-12 * Math.max(1, Math.abs(x))) return [h1, k1];
    b = 1 / (b - a);
    if (!Number.isFinite(b)) return null;
  }
  return null;
}

/** Evaluate every line of `src`; prefixes errors with the line number when there are several. */
function evalLines(src, angle) {
  const lines = String(src).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter an expression');
  if (lines.length > 200) fail('At most 200 lines');
  return lines.map((line, i) => {
    try {
      const v = compile(line, { angle })({});
      if (!Number.isFinite(v)) fail('result is undefined or too large');
      return [line, v];
    } catch (e) {
      if (e instanceof UserError && lines.length > 1) fail(`Line ${i + 1}: ${e.message}`);
      throw e;
    }
  });
}

const parseInts = (text, label, min = 1) => parseList(text, { min, label }).map((x) => {
  if (!Number.isInteger(x) || Math.abs(x) > SAFE) fail(`${label}: ${x} is not a whole number`);
  return BigInt(x);
});

// Adaptive Gauss–Kronrod (7/15) quadrature constants (QUADPACK), kept at published precision.
/* eslint-disable no-loss-of-precision */
const XGK = [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440, 0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0];
const WGK = [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919, 0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828];
const WG = [0.129484966168869693, 0.279705391489276668, 0.381830050505118945, 0.417959183673469388];
/* eslint-enable no-loss-of-precision */

/** ∫ f over [a, b] → { value, err }. Never evaluates the end points. */
function integrate(f, a, b) {
  if (a === b) return { value: 0, err: 0 };
  const bad = () => fail('f(x) is undefined or infinite somewhere in the interval');
  const gk = (lo, hi) => {
    const c = (lo + hi) / 2;
    const h = (hi - lo) / 2;
    const fc = f(c);
    let k = WGK[7] * fc;
    let g = WG[3] * fc;
    for (let i = 0; i < 7; i++) {
      const s = f(c - h * XGK[i]) + f(c + h * XGK[i]);
      k += WGK[i] * s;
      if (i % 2) g += WG[(i - 1) / 2] * s;
    }
    if (!Number.isFinite(k)) bad();
    return { lo, hi, v: k * h, e: Math.abs((k - g) * h) };
  };
  const parts = [gk(a, b)];
  for (let n = 0; n < 500; n++) {
    const tot = sum(parts.map((p) => p.v));
    const err = sum(parts.map((p) => p.e));
    if (err <= Math.max(1e-13, 1e-11 * Math.abs(tot))) break;
    let w = 0;
    for (let i = 1; i < parts.length; i++) if (parts[i].e > parts[w].e) w = i;
    const { lo, hi } = parts[w];
    const mid = (lo + hi) / 2;
    parts.splice(w, 1, gk(lo, mid), gk(mid, hi));
  }
  return { value: sum(parts.map((p) => p.v)), err: sum(parts.map((p) => p.e)) };
}

/** Real roots as numbers, complex ones as "a ± bi" strings. */
const rootRows = (roots) => roots.map((z, i) => ({ label: `x${SUB[i]}`, value: z.im === 0 ? z.re : cx(z) }));

/** Exact Frac as a number when it is a safe integer, else "p/q ≈ decimal". */
const fracVal = (f) => {
  if (f.isInt()) return babs(f.n) <= BigInt(SAFE) ? Number(f.n) : String(f.n);
  const s = String(f);
  return s.length > 60 ? fnum(f.toNumber()) : `${s} ≈ ${fnum(f.toNumber())}`;
};

const vec = (text, label, min, max) => {
  const v = parseList(text, { min, label });
  if (v.length > max) fail(`${label}: at most ${max} components`);
  return v;
};

/** A real eigenvector of F for eigenvalue lam (float null space), as "(a, b, c)". */
function eigVec(F, lam) {
  const n = F.length;
  const M = F.map((r, i) => r.map((x, j) => x - (i === j ? lam : 0)));
  const tol = 1e-8 * Math.max(1, ...F.flat().map(Math.abs));
  const piv = [];
  let r = 0;
  for (let c = 0; c < n && r < n; c++) {
    let p = r;
    for (let i = r + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < tol) continue;
    [M[p], M[r]] = [M[r], M[p]];
    const pv = M[r][c];
    M[r] = M[r].map((x) => x / pv);
    for (let i = 0; i < n; i++) if (i !== r) { const f = M[i][c]; M[i] = M[i].map((x, j) => x - f * M[r][j]); }
    piv.push(c);
    r++;
  }
  const free = [...Array(n).keys()].find((c) => !piv.includes(c));
  if (free === undefined) return '—';
  const v = new Array(n).fill(0);
  v[free] = 1;
  piv.forEach((c, i) => { v[c] = -M[i][free]; });
  const big = v.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0);
  return `(${v.map((x) => { const y = x / big; return fnum(Math.abs(y) < 1e-10 ? 0 : y); }).join(', ')})`;
}

/** A limit/bound typed as text: a number, an expression like "2pi", or ±inf. */
function limIn(s, label) {
  const t = String(s ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const m = /^([-+−]?)(inf|infinity|∞)$/.exec(t);
  if (m) return m[1] === '' || m[1] === '+' ? Infinity : -Infinity;
  const v = compile(t || 'x', { vars: [] })({});
  if (!Number.isFinite(v)) fail(`${label} must be a finite number or ±inf`);
  return v;
}

/** Estimate lim y as h → 0 from samples y[i] = g(0.1/2^i): { kind: 'num'|'inf'|'osc', v }. */
function sideLimit(ys) {
  const fin = ys.filter(Number.isFinite);
  if (fin.length < ys.length) {
    const tail = ys.slice(-3);
    if (tail.every((y) => y === Infinity || y === -Infinity) && tail.every((y) => y === tail[0])) return { kind: 'inf', v: tail[0] };
    if (fin.length < 6) return { kind: 'osc' };
  }
  const y = ys.slice(0, 8);
  if (!y.every(Number.isFinite)) return { kind: 'osc' };
  const d = y.slice(1).map((v, i) => v - y[i]);
  const tailD = d.slice(-4);
  const scale = Math.max(1e-300, ...y.map(Math.abs));
  if (tailD.every((v) => Math.abs(v) <= 1e-13 * scale)) return { kind: 'num', v: y[y.length - 1] };
  const big = d.filter((v) => Math.abs(v) > 1e-9 * scale);
  if (big.slice(1).filter((v, i) => Math.sign(v) !== Math.sign(big[i])).length >= 2) return { kind: 'osc' };
  const ratios = tailD.slice(1).map((v, i) => Math.abs(v) / Math.abs(tailD[i]));
  if (ratios.every((r) => r >= 0.9)) {
    const sg = Math.sign(tailD[0]);
    if (tailD.every((v) => Math.sign(v) === sg)) return { kind: 'inf', v: sg };
    return { kind: 'osc' };
  }
  // Neville extrapolation of the samples (nodes h_i) to h = 0.
  const h = y.map((_, i) => 0.1 / 2 ** i);
  const P = [...y];
  for (let k = 1; k < P.length; k++) {
    for (let i = P.length - 1; i >= k; i--) P[i] = (h[i - k] * P[i] - h[i] * P[i - 1]) / (h[i - k] - h[i]);
  }
  let v = P[P.length - 1];
  const raw = ys.filter(Number.isFinite).pop();
  if (!Number.isFinite(v) || Math.abs(v - raw) > 1e-2 * Math.max(1, Math.abs(raw))) v = raw;
  const r = Math.round(v);
  if (Math.abs(v - r) < 1e-9 * Math.max(1, Math.abs(v))) v = r;
  else if (Math.abs(v) < 1e-12) v = 0;
  return { kind: 'num', v };
}

// ---- Plot UI (DOM; the sampling logic lives in lib/math-plot.js) ----

function rangeIn(s, label) {
  const v = compile(String(s ?? '').trim() || 'q', { vars: [] })({});
  if (!Number.isFinite(v)) fail(`${label} must be a finite number`);
  return v;
}

const fieldOf = (h, id, label, ctl) => h('label', { class: 'field', for: id }, h('span', { class: 'lbl' }, label), ctl);

const PLOT_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];
const tickLabel = (v) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(1) : String(Number(v.toPrecision(6))));

/** Draw curves on a canvas; returns a pixel → data mapper. */
function drawPlot(cv, { curves, xr, yr }, equal) {
  const W = Math.max(280, Math.min(1000, cv.parentElement?.clientWidth || 640));
  const H = Math.round(Math.max(240, Math.min(560, W * 0.62)));
  const dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.aspectRatio = `${W} / ${H}`;
  let [x0, x1] = xr;
  let [y0, y1] = yr;
  if (equal) {
    const s = Math.max((x1 - x0) / W, (y1 - y0) / H);
    const cx_ = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    [x0, x1, y0, y1] = [cx_ - (s * W) / 2, cx_ + (s * W) / 2, cy - (s * H) / 2, cy + (s * H) / 2];
  }
  const X = (x) => ((x - x0) / (x1 - x0)) * W;
  const Y = (y) => H - ((y - y0) / (y1 - y0)) * H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(cv);
  const fg = css.getPropertyValue('--text').trim() || '#222';
  const line = css.getPropertyValue('--line').trim() || '#ddd';
  ctx.clearRect(0, 0, W, H);
  ctx.font = '11px system-ui, sans-serif';
  ctx.lineWidth = 1;
  const ax = Math.min(H - 14, Math.max(2, Y(0)));
  const ay = Math.min(W - 30, Math.max(2, X(0)));
  for (const t of ticks(x0, x1, Math.round(W / 80))) {
    ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(X(t), 0); ctx.lineTo(X(t), H); ctx.stroke();
    ctx.fillStyle = fg; ctx.fillText(tickLabel(t), X(t) + 2, ax + 12);
  }
  for (const t of ticks(y0, y1, Math.round(H / 60))) {
    ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(0, Y(t)); ctx.lineTo(W, Y(t)); ctx.stroke();
    if (t !== 0) { ctx.fillStyle = fg; ctx.fillText(tickLabel(t), ay + 3, Y(t) - 2); }
  }
  ctx.strokeStyle = fg;
  ctx.lineWidth = 1.3;
  if (y0 <= 0 && y1 >= 0) { ctx.beginPath(); ctx.moveTo(0, Y(0)); ctx.lineTo(W, Y(0)); ctx.stroke(); }
  if (x0 <= 0 && x1 >= 0) { ctx.beginPath(); ctx.moveTo(X(0), 0); ctx.lineTo(X(0), H); ctx.stroke(); }
  ctx.lineWidth = 2;
  curves.forEach((c, i) => {
    ctx.strokeStyle = PLOT_COLORS[i % PLOT_COLORS.length];
    for (const seg of segments(c.pts, y0, y1)) {
      ctx.beginPath();
      seg.forEach(([x, y], k) => {
        const py = Math.max(-1e4, Math.min(1e4, Y(y)));
        if (k) ctx.lineTo(X(x), py); else ctx.moveTo(X(x), py);
      });
      ctx.stroke();
    }
  });
  return (px, py) => [x0 + (px / W) * (x1 - x0), y1 - (py / H) * (y1 - y0)];
}

/** Shared plotter shell: form fields, canvas, legend, error, cursor readout and resize handling. */
function plotUI(root, h, fields, watch, build, equal) {
  const cv = h('canvas', { role: 'img', 'aria-label': 'Graph' });
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const legend = h('div', { class: 'chips' });
  const pos = h('div', { class: 'muted small mono' }, 'Move over the graph to read coordinates.');
  let data = null;
  let map = null;
  const draw = () => {
    try {
      data = build();
      err.hidden = true;
      map = drawPlot(cv, data, equal);
      legend.replaceChildren(...data.curves.map((c, i) => h('span', { class: 'chip' },
        h('span', { class: 'plot-key', 'aria-hidden': 'true', style: `background-color:${PLOT_COLORS[i % PLOT_COLORS.length]}` }), c.label)));
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      err.textContent = e.message;
      err.hidden = false;
    }
  };
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(draw, 250); };
  watch.forEach((el) => el.addEventListener('input', later));
  const onMove = (e) => {
    if (!map) return;
    const r = cv.getBoundingClientRect();
    const scale = (cv.width / (window.devicePixelRatio || 1)) / r.width;
    const [x, y] = map((e.clientX - r.left) * scale, (e.clientY - r.top) * scale);
    pos.textContent = `x = ${fnum(x, 5)}, y = ${fnum(y, 5)}`;
  };
  cv.addEventListener('mousemove', onMove);
  const onResize = () => { if (data) map = drawPlot(cv, data, equal); };
  window.addEventListener('resize', onResize);
  root.append(h('div', { class: 'card' },
    h('div', { class: 'form' }, ...fields, h('div', { class: 'toolbar' }, h('button', { class: 'btn primary', type: 'button', onclick: draw }, 'Plot'))),
    err, h('div', { class: 'canvas-wrap' }, cv), legend, pos));
  draw();
  return () => { clearTimeout(timer); window.removeEventListener('resize', onResize); };
}

/** Frac coefficients as "2x − y + 3z". */
const linTerms = (cs) => {
  const t = cs.map((c, j) => [c, VARS[j]]).filter(([c]) => !c.isZero()).map(([c, v], i) => {
    const neg = c.cmp(F0) < 0;
    const a = neg ? c.neg() : c;
    const body = `${String(a) === '1' ? '' : String(a)}${v}`;
    return i === 0 ? (neg ? '−' : '') + body : ` ${neg ? '−' : '+'} ${body}`;
  });
  return t.length ? t.join('') : '0';
};

const cs3 = (id) => (id.startsWith('cubic')
  ? 'Closed-form Cardano / trigonometric roots, polished with Newton’s method. Vieta: Σx = −b/a, Πx = −d/a.'
  : 'Ferrari’s method via the resolvent cubic, polished with Newton’s method. Vieta: Σx = −b/a, Πx = e/a.');

const trimPoly = (p) => {
  const r = [...p];
  const big = Math.max(1, ...r.map(Math.abs));
  while (r.length > 1 && Math.abs(r[r.length - 1]) < 1e-12 * big) r.pop();
  return r;
};

/** Long division of low→high coefficient arrays. */
function polyDiv(P, Q) {
  const q = trimPoly(Q);
  const r = [...P];
  const dq = q.length - 1;
  if (r.length - 1 < dq) return { quo: [0], rem: trimPoly(r) };
  const quo = new Array(r.length - dq).fill(0);
  for (let i = r.length - 1; i >= dq; i--) {
    const c = r[i] / q[dq];
    quo[i - dq] = c;
    for (let j = 0; j <= dq; j++) r[i - dq + j] -= c * q[j];
    r[i] = 0;
  }
  return { quo, rem: trimPoly(dq ? r.slice(0, dq) : [0]) };
}

/** BigInt coefficients (low → high) as a polynomial string. */
function bigPolyString(cs, v = 'x') {
  const terms = [];
  for (let k = cs.length - 1; k >= 0; k--) {
    const c = cs[k];
    if (c === 0n) continue;
    const a = babs(c);
    const coef = a === 1n && k > 0 ? '' : String(a);
    terms.push([c < 0n ? '−' : '+', coef + (k === 0 ? '' : k === 1 ? v : `${v}${sup(k)}`)]);
  }
  if (!terms.length) return '0';
  return terms.map(([s, t], i) => (i === 0 ? (s === '−' ? '−' : '') + t : ` ${s} ${t}`)).join('');
}

/** Solution set of f(x) op 0 given sorted distinct real roots of f. */
function ineqSet(f, roots, op) {
  const ok = (y) => (op === '<' ? y < 0 : op === '<=' ? y <= 0 : op === '>' ? y > 0 : y >= 0);
  const closed = op.endsWith('=');
  const pieces = [];
  const add = (lo, hi, lc, hc) => {
    const last = pieces[pieces.length - 1];
    if (last && last[1] === lo && (last[3] || lc)) { last[1] = hi; last[3] = hc; } else pieces.push([lo, hi, lc, hc]);
  };
  const bounds = [-Infinity, ...roots, Infinity];
  for (let i = 0; i < bounds.length - 1; i++) {
    const lo = bounds[i];
    const hi = bounds[i + 1];
    const mid = lo === -Infinity ? (hi === Infinity ? 0 : hi - 1) : hi === Infinity ? lo + 1 : (lo + hi) / 2;
    if (i > 0 && closed) add(lo, lo, true, true);
    if (ok(f(mid))) add(lo, hi, false, false);
  }
  if (!pieces.length) return { interval: '∅ (no solution)', words: 'No real x satisfies it' };
  const n = (x) => fnum(x);
  const interval = pieces.map(([lo, hi, lc, hc]) => (lo === hi ? `{${n(lo)}}` : `${lc ? '[' : '('}${lo === -Infinity ? '−∞' : n(lo)}, ${hi === Infinity ? '∞' : n(hi)}${hc ? ']' : ')'}`)).join(' ∪ ');
  const words = pieces.map(([lo, hi, lc, hc]) => {
    if (lo === -Infinity && hi === Infinity) return 'All real numbers';
    if (lo === hi) return `x = ${n(lo)}`;
    if (lo === -Infinity) return `x ${hc ? '≤' : '<'} ${n(hi)}`;
    if (hi === Infinity) return `x ${lc ? '≥' : '>'} ${n(lo)}`;
    return `${n(lo)} ${lc ? '≤' : '<'} x ${hc ? '≤' : '<'} ${n(hi)}`;
  }).join(' or ');
  return { interval, words };
}

export default [
  // ---- Calculators ----
  { id: 'basic-calculator', name: 'Basic calculator', type: 'calc', group: 'Arithmetic',
    desc: 'Type a sum like (45 × 12) ÷ 3 + 7.5; one calculation per line with a running total.',
    keywords: ['calculator', 'online calculator', 'add', 'subtract', 'multiply', 'divide', 'arithmetic', 'jodna', 'ganit', 'hisab'],
    inputs: [TA('expr', 'Calculation (one per line)', '(45 × 12) ÷ 3 + 7.5\n1250 × 18%', { help: '+ − × ÷ ^ ( ) and % (18% = 0.18)' })],
    compute({ expr }) {
      const res = evalLines(expr, 'rad');
      const last = res[res.length - 1][1];
      if (res.length === 1) return [{ label: 'Result', value: last }];
      return {
        rows: [{ label: 'Result (last line)', value: last }, { label: 'Total of all lines', value: sum(res.map((r) => r[1])) }],
        table: { head: ['#', 'Calculation', 'Result'], rows: res.map(([l, v], i) => [i + 1, l, v]) },
      };
    },
    formula: 'Standard order of operations: brackets, powers, × and ÷, then + and −. "%" divides by 100.' },

  { id: 'scientific-calculator', name: 'Scientific calculator', type: 'calc', group: 'Arithmetic',
    desc: 'Evaluate expressions with trig, logs, roots, powers, factorials and constants in degree or radian mode.',
    keywords: ['scientific', 'sin', 'cos', 'tan', 'log', 'ln', 'factorial', 'trigonometry', 'casio', 'expression evaluator'],
    inputs: [
      TA('expr', 'Expression', 'sin(30) + sqrt(16) + 5! + ln(e^2)'),
      S('angle', 'Angle mode', [['deg', 'Degrees'], ['rad', 'Radians'], ['grad', 'Gradians']]),
    ],
    compute({ expr, angle }) {
      const res = evalLines(expr, angle);
      const v = res[res.length - 1][1];
      const fr = approxFrac(v, 10000);
      return {
        rows: [
          { label: 'Result', value: v },
          { label: 'Scientific notation', value: v, fmt: 'sci' },
          fr && { label: 'As a fraction', value: `${fr[0]}/${fr[1]}` },
        ],
        table: res.length > 1 ? { head: ['#', 'Expression', 'Result'], rows: res.map(([l, r], i) => [i + 1, l, r]) } : undefined,
      };
    },
    formula: `Functions: ${FUNCTION_NAMES.join(', ')}. Constants: pi, e, tau, phi. Postfix ! is factorial; implicit multiplication like 2pi or 3(x+1) works.`,
    note: 'Inverse trig functions return angles in the selected mode.' },

  { id: 'fraction-calculator', name: 'Fraction calculator', type: 'calc', group: 'Fractions and percentages',
    desc: 'Add, subtract, multiply or divide fractions and mixed numbers and get the simplified answer.',
    keywords: ['fraction', 'add fractions', 'simplify', 'numerator', 'denominator', 'bhinn', 'common denominator'],
    inputs: [
      T('a', 'First fraction', '3/4', { help: 'Like 3/4, -1 1/2 or 0.25' }),
      S('op', 'Operation', [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷']]),
      T('b', 'Second fraction', '1 2/3'),
    ],
    compute({ a, op, b }) {
      const x = Frac.parse(a, 'First fraction');
      const y = Frac.parse(b, 'Second fraction');
      if (op === 'div' && y.isZero()) fail('Cannot divide by zero');
      const r = x[op](y);
      const lcd = blcm(x.d, y.d);
      return [
        { label: 'Result', value: r.toString() },
        { label: 'Mixed number', value: r.toMixed() },
        { label: 'Decimal', value: r.toNumber() },
        { label: 'Percent', value: r.toNumber() * 100, fmt: 'pct' },
        (op === 'add' || op === 'sub') && { label: 'Common denominator', value: `${x.n * (lcd / x.d)}/${lcd} ${op === 'add' ? '+' : '−'} ${y.n * (lcd / y.d)}/${lcd}` },
      ];
    },
    formula: 'a/b ± c/d = (ad ± bc)/bd; a/b × c/d = ac/bd; a/b ÷ c/d = ad/bc; then divide by the GCD.' },

  { id: 'mixed-number-calculator', name: 'Mixed number calculator', type: 'calc', group: 'Fractions and percentages',
    desc: 'Add, subtract, multiply or divide two mixed numbers like 2 3/4 and 1 1/2, with improper and decimal forms.',
    keywords: ['mixed fraction', 'improper fraction', 'whole number', 'mixed numbers'],
    inputs: [
      I('w1', 'First: whole', 2, { min: -1e6, max: 1e6 }), I('n1', 'First: numerator', 3, { min: 0, max: 1e6 }), I('d1', 'First: denominator', 4, { min: 1, max: 1e6 }),
      S('op', 'Operation', [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷']]),
      I('w2', 'Second: whole', 1, { min: -1e6, max: 1e6 }), I('n2', 'Second: numerator', 1, { min: 0, max: 1e6 }), I('d2', 'Second: denominator', 2, { min: 1, max: 1e6 }),
    ],
    compute({ w1, n1, d1, op, w2, n2, d2 }) {
      const mk = (w, n, d) => { const f = new Frac(BigInt(Math.abs(w)) * BigInt(d) + BigInt(n), BigInt(d)); return w < 0 ? f.neg() : f; };
      const x = mk(w1, n1, d1);
      const y = mk(w2, n2, d2);
      if (op === 'div' && y.isZero()) fail('Cannot divide by zero');
      const r = x[op](y);
      return [
        { label: 'Result', value: r.toMixed() },
        { label: 'Improper fraction', value: r.toString() },
        { label: 'Decimal', value: r.toNumber() },
        { label: 'First as improper', value: x.toString() },
        { label: 'Second as improper', value: y.toString() },
      ];
    },
    formula: 'Convert each mixed number w n/d to (w·d + n)/d, operate, simplify, then convert back.',
    note: 'A negative whole part makes the whole mixed number negative.' },

  { id: 'percentage-calculator', name: 'Percentage calculator', type: 'calc', group: 'Fractions and percentages',
    desc: 'Every percentage question: X% of Y, X is what % of Y, X is Y% of what, and increase or decrease by a percent.',
    keywords: ['percent', 'percentage', 'pratishat', 'pratishat nikale', '% of', 'increase by percent', 'decrease by percent', 'marks percentage' , 'Literacy rate calculator', 'literacy rate', 'effective literacy', 'saksharta dar', 'literate population', 'census 2011', 'class 9 population', 'class 12', 'ncert', 'gender gap literacy', 'Urbanisation rate calculator', 'urbanisation rate', 'urbanisation', 'urbanization rate', 'urban population percentage', 'level of urbanisation', 'shahrikaran', 'census', 'class 12 geography', 'human settlements'],
    inputs: [
      S('mode', 'Question', [['of', 'What is X% of Y?'], ['what', 'X is what % of Y?'], ['whole', 'X is Y% of what?'], ['inc', 'Increase Y by X%'], ['dec', 'Decrease Y by X%']]),
      N('x', 'X', 18), N('y', 'Y', 2500),
    ],
    compute({ mode, x, y }) {
      if ((mode === 'what' || mode === 'whole') && y === 0) fail('Y cannot be zero for this question');
      const v = { of: (x * y) / 100, what: (x / y) * 100, whole: (x * 100) / y, inc: y * (1 + x / 100), dec: y * (1 - x / 100) }[mode];
      const say = {
        of: `${fnum(x)}% of ${fnum(y)} = ${fnum(v)}`, what: `${fnum(x)} is ${fnum(v)}% of ${fnum(y)}`, whole: `${fnum(x)} is ${fnum(y)}% of ${fnum(v)}`,
        inc: `${fnum(y)} + ${fnum(x)}% = ${fnum(v)}`, dec: `${fnum(y)} − ${fnum(x)}% = ${fnum(v)}`,
      }[mode];
      return [
        { label: 'Answer', value: v, fmt: mode === 'what' ? 'pct' : 'num' },
        { label: 'In words', value: say },
        (mode === 'inc' || mode === 'dec') && { label: 'Change', value: v - y },
      ];
    },
    formula: 'X% of Y = X·Y/100 · X as % of Y = X/Y × 100 · whole = X × 100/Y · Y ± X% = Y × (1 ± X/100)' },

  { id: 'percentage-change', name: 'Percentage change, difference and error', type: 'calc', group: 'Fractions and percentages',
    desc: 'Percent increase/decrease from an old to a new value, percent difference between two values, or percent error.',
    keywords: ['percent change', 'percentage increase', 'percentage decrease', 'percent difference', 'percent error', 'growth rate', 'badhotri'],
    inputs: [
      S('mode', 'Calculate', [['change', 'Percentage change (old → new)'], ['diff', 'Percentage difference'], ['error', 'Percentage error (true vs measured)']]),
      N('a', 'Old / first / true value', 1200), N('b', 'New / second / measured value', 1500),
    ],
    compute({ mode, a, b }) {
      if (mode === 'change') {
        if (a === 0) fail('Old value cannot be zero');
        const p = ((b - a) / Math.abs(a)) * 100;
        return [{ label: p >= 0 ? 'Increase' : 'Decrease', value: Math.abs(p), fmt: 'pct' }, { label: 'Percentage change', value: p, fmt: 'pct' }, { label: 'Absolute change', value: b - a }, { label: 'Multiplier', value: b / a }];
      }
      if (mode === 'diff') {
        if (a + b === 0) fail('The average of the two values cannot be zero');
        return [{ label: 'Percentage difference', value: (Math.abs(a - b) / Math.abs((a + b) / 2)) * 100, fmt: 'pct' }, { label: 'Absolute difference', value: Math.abs(a - b) }, { label: 'Average', value: (a + b) / 2 }];
      }
      if (a === 0) fail('True value cannot be zero');
      return [{ label: 'Percentage error', value: (Math.abs(b - a) / Math.abs(a)) * 100, fmt: 'pct' }, { label: 'Absolute error', value: Math.abs(b - a) }, { label: 'Relative error', value: Math.abs(b - a) / Math.abs(a) }];
    },
    formula: 'Change = (new − old)/|old| × 100 · Difference = |a − b| / ((a + b)/2) × 100 · Error = |measured − true|/|true| × 100' },

  { id: 'ratio-calculator', name: 'Ratio calculator', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Simplify a ratio A:B, scale it to find a missing value, and split a total in that ratio.',
    keywords: ['ratio', 'simplify ratio', 'anupat', 'proportion', 'aspect ratio', 'share in ratio', 'divide in ratio'],
    inputs: [
      N('a', 'A', 16, { min: 0 }), N('b', 'B', 9, { min: 0 }),
      N('c', 'Scale: new A (find B)', 1920, { optional: true }),
      N('total', 'Split this total in A:B', null, { optional: true }),
    ],
    compute({ a, b, c, total }) {
      if (a === 0 && b === 0) fail('A and B cannot both be zero');
      const fa = Frac.from(a);
      const fb = Frac.from(b);
      const l = blcm(fa.d, fb.d);
      const [ia, ib] = [fa.n * (l / fa.d), fb.n * (l / fb.d)];
      const g = bgcd(ia, ib);
      return [
        { label: 'Simplified ratio', value: `${ia / g} : ${ib / g}` },
        b > 0 && { label: 'A ÷ B', value: a / b },
        { label: 'A as share of total', value: (a / (a + b)) * 100, fmt: 'pct' },
        { label: 'B as share of total', value: (b / (a + b)) * 100, fmt: 'pct' },
        c != null && (a > 0 ? { label: `B for A = ${fnum(c)}`, value: (c * b) / a } : fail('A must be above zero to scale')),
        total != null && { label: 'Part A of total', value: (total * a) / (a + b) },
        total != null && { label: 'Part B of total', value: (total * b) / (a + b) },
      ];
    },
    formula: 'Scale both terms to whole numbers and divide by their GCD. Scaled B = new A × B/A. Parts = total × A/(A+B), total × B/(A+B).' },

  { id: 'rule-of-three', name: 'Proportion (rule of three) calculator', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Solve a/b = c/x for the missing value, for direct or inverse proportion.',
    keywords: ['rule of three', 'proportion', 'cross multiplication', 'unitary method', 'trairashik', 'direct proportion', 'inverse proportion'],
    inputs: [
      N('a', 'If A', 5), N('b', 'corresponds to B', 250), N('c', 'then C', 8),
      S('kind', 'Proportion', [['direct', 'Direct (more → more)'], ['inverse', 'Inverse (more → less)']]),
    ],
    compute({ a, b, c, kind }) {
      if (kind === 'direct' && a === 0) fail('A cannot be zero');
      if (kind === 'inverse' && c === 0) fail('C cannot be zero');
      const x = kind === 'direct' ? (b * c) / a : (a * b) / c;
      return [
        { label: 'Answer (X)', value: x },
        { label: 'Equation', value: kind === 'direct' ? `${fnum(a)} / ${fnum(b)} = ${fnum(c)} / X` : `${fnum(a)} × ${fnum(b)} = ${fnum(c)} × X` },
        kind === 'direct' && { label: 'Value per unit (B ÷ A)', value: b / a },
      ];
    },
    formula: 'Direct: X = B × C / A · Inverse: X = A × B / C' },

  

  { id: 'weighted-average', name: 'Weighted average calculator', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Average of values where each value has a weight, such as marks with credits or prices with quantities.',
    keywords: ['weighted mean', 'weighted average', 'weights', 'credits', 'weighted score'],
    inputs: [TA('vals', 'Values', '85, 90, 78'), TA('wts', 'Weights (same order)', '3, 4, 2')],
    compute({ vals, wts }) {
      const v = parseList(vals, { label: 'Values' });
      const w = parseList(wts, { label: 'Weights' });
      if (v.length !== w.length) fail(`Enter one weight per value (${v.length} values, ${w.length} weights)`);
      const sw = sum(w);
      if (sw === 0) fail('Weights must not add up to zero');
      const swx = sum(v.map((x, i) => x * w[i]));
      return {
        rows: [{ label: 'Weighted average', value: swx / sw }, { label: 'Sum of weights', value: sw }, { label: 'Σ value × weight', value: swx }, { label: 'Simple average', value: sum(v) / v.length }],
        table: v.length <= 500 ? { head: ['Value', 'Weight', 'Value × weight'], rows: v.map((x, i) => [x, w[i], x * w[i]]) } : undefined,
      };
    },
    formula: 'Weighted average = Σ(value × weight) / Σ weight' },

  ...['lcm', 'gcd'].map((kind) => ({
    id: kind === 'lcm' ? 'lcm-calculator' : 'gcd-hcf-calculator',
    name: kind === 'lcm' ? 'LCM calculator' : 'HCF / GCD calculator', type: 'calc', group: 'Number theory',
    desc: kind === 'lcm' ? 'Least common multiple of a list of whole numbers, with prime factorisations.' : 'Highest common factor (greatest common divisor) of whole numbers, with Euclid’s steps.',
    keywords: kind === 'lcm' ? ['lcm', 'least common multiple', 'lowest common multiple', 'lasa', 'laghuttam samapavartya'] : ['hcf', 'gcd', 'gcf', 'greatest common divisor', 'highest common factor', 'masa', 'euclid'],
    inputs: [TA('list', 'Whole numbers', kind === 'lcm' ? '12, 18, 30' : '84, 126, 210')],
    compute({ list }) {
      const xs = parseInts(list, 'Whole numbers', 2).map(babs);
      if (xs.length > 100) fail('At most 100 numbers');
      if (xs.every((x) => x === 0n)) fail('Enter at least one non-zero number');
      const g = xs.reduce(bgcd);
      const l = xs.reduce(blcm);
      const rows = kind === 'lcm'
        ? [{ label: 'LCM', value: bigVal(l), fmt: 'raw' }, { label: 'GCD / HCF', value: bigVal(g), fmt: 'raw' }]
        : [{ label: 'GCD / HCF', value: bigVal(g), fmt: 'raw' }, { label: 'LCM', value: bigVal(l), fmt: 'raw' }];
      const table = kind === 'lcm' || xs.length > 2
        ? { head: ['Number', 'Prime factorisation'], rows: xs.slice(0, 50).map((x) => [String(x), x > 1n ? factorString(factorize(Number(x))) : String(x)]) }
        : { head: ['Step', 'Division'], rows: (() => {
          const out = [];
          let [a, b] = xs[0] >= xs[1] ? xs : [xs[1], xs[0]];
          while (b) { out.push([out.length + 1, `${a} = ${b} × ${a / b} + ${a % b}`]); [a, b] = [b, a % b]; }
          return out;
        })(), caption: 'Euclid’s algorithm: the last non-zero remainder divisor is the GCD' };
      return { rows, table };
    },
    formula: 'GCD by Euclid: gcd(a, b) = gcd(b, a mod b). LCM(a, b) = |a·b| / GCD(a, b), applied pairwise.',
  })),
  // ---- Arithmetic and number theory ----
  { id: 'prime-number-checker', name: 'Prime number checker', type: 'calc', group: 'Number theory',
    desc: 'Check whether a whole number up to 9 quadrillion is prime, and find the previous and next primes.',
    keywords: ['prime', 'is prime', 'prime number', 'abhajya sankhya', 'composite', 'miller rabin', 'next prime'],
    inputs: [I('n', 'Number', 97, { min: 0, max: SAFE })],
    compute({ n }) {
      const p = isPrime(n);
      const f = n > 1 && !p ? factorize(n) : [];
      let next = BigInt(n) + 1n;
      while (!isPrime(next)) next++;
      let prev = BigInt(n) - 1n;
      while (prev >= 2n && !isPrime(prev)) prev--;
      return [
        { label: 'Is it prime?', value: p ? 'Yes, prime' : n < 2 ? 'No (0 and 1 are neither prime nor composite)' : 'No, composite' },
        f.length > 0 && { label: 'Smallest factor', value: f[0][0], fmt: 'raw' },
        f.length > 0 && { label: 'Factorisation', value: factorString(f) },
        { label: 'Next prime', value: bigVal(next), fmt: 'raw' },
        prev >= 2n && { label: 'Previous prime', value: Number(prev), fmt: 'raw' },
      ];
    },
    formula: 'Deterministic Miller–Rabin test with the first 12 prime bases (exact for every 64-bit number).' },

  { id: 'prime-factorization', name: 'Prime factorisation calculator', type: 'calc', group: 'Number theory',
    desc: 'Break a whole number into prime factors with exponents, number of divisors, divisor sum and Euler’s totient.',
    keywords: ['prime factorization', 'prime factors', 'factor tree', 'abhajya gunankhand', 'totient', 'number of divisors'],
    inputs: [I('n', 'Number', 360, { min: 2, max: SAFE })],
    compute({ n }) {
      const f = factorize(n);
      const bp = f.map(([p, e]) => [BigInt(p), e]);
      const sigma = bp.reduce((s, [p, e]) => s * ((p ** BigInt(e + 1) - 1n) / (p - 1n)), 1n);
      const phi = bp.reduce((s, [p, e]) => s * (p - 1n) * p ** BigInt(e - 1), 1n);
      return {
        rows: [
          { label: 'Prime factorisation', value: factorString(f) },
          { label: 'Expanded', value: f.flatMap(([p, e]) => Array(e).fill(p)).join(' × ') },
          { label: 'Distinct primes', value: f.length, fmt: 'int' },
          { label: 'Number of divisors', value: f.reduce((s, [, e]) => s * (e + 1), 1), fmt: 'int' },
          { label: 'Sum of divisors σ(n)', value: bigVal(sigma), fmt: 'raw' },
          { label: 'Euler’s totient φ(n)', value: bigVal(phi), fmt: 'raw' },
        ],
        table: { head: ['Prime', 'Exponent', 'Power'], rows: f.map(([p, e]) => [p, e, String(BigInt(p) ** BigInt(e))]) },
      };
    },
    formula: 'Trial division up to 100 000, then Pollard’s rho with Miller–Rabin. d(n) = Π(e+1), σ(n) = Π(p^(e+1) − 1)/(p − 1), φ(n) = Π p^(e−1)(p − 1).' },

  { id: 'factors-of-number', name: 'Factors calculator', type: 'calc', group: 'Number theory',
    desc: 'List every factor (divisor) of a whole number with factor pairs, count and sum.',
    keywords: ['factors', 'divisors', 'factor pairs', 'gunankhand', 'all factors of'],
    inputs: [I('n', 'Number', 60, { min: 1, max: SAFE })],
    compute({ n }) {
      const ds = divisors(n);
      const half = ds.filter((d) => d * d <= n);
      const shown = ds.length > 300 ? `${ds.slice(0, 300).join(', ')} … (${ds.length} in all)` : ds.join(', ');
      return {
        rows: [
          { label: 'Factors', value: shown },
          { label: 'Number of factors', value: ds.length, fmt: 'int' },
          { label: 'Sum of factors', value: sum(ds) },
          { label: 'Prime factorisation', value: n > 1 ? factorString(factorize(n)) : '1' },
        ],
        table: { head: ['Factor', 'Pair', 'Product'], rows: half.slice(0, 500).map((d) => [d, n / d, String(n)]) },
      };
    },
    formula: 'Factors are generated from the prime factorisation: every product p₁^a₁ × p₂^a₂ … with 0 ≤ aᵢ ≤ eᵢ.' },

  { id: 'divisibility-rules', name: 'Divisibility rules checker', type: 'calc', group: 'Number theory',
    desc: 'Test a number against the divisibility rules for 2 to 12, with the working for each rule.',
    keywords: ['divisibility test', 'divisible by', 'vibhajyata', 'divisibility rule of 7', 'divisibility rule of 11'],
    inputs: [I('n', 'Number', 2520, { min: 0, max: SAFE })],
    compute({ n }) {
      const s = String(n);
      const big = BigInt(n);
      const ds = sum([...s].map(Number));
      const alt = [...s].reverse().reduce((a, d, i) => a + (i % 2 ? -1 : 1) * Number(d), 0);
      const last = (k) => Number(s.slice(-k));
      const by = (k) => big % BigInt(k) === 0n;
      const rules = [
        [2, 'Last digit is even', `last digit ${s.slice(-1)}`],
        [3, 'Digit sum divisible by 3', `digit sum ${ds}`],
        [4, 'Last two digits divisible by 4', `last two digits ${last(2)}`],
        [5, 'Last digit is 0 or 5', `last digit ${s.slice(-1)}`],
        [6, 'Divisible by both 2 and 3', `by 2: ${yesNo(by(2))}, by 3: ${yesNo(by(3))}`],
        [7, 'Rest minus twice the last digit is divisible by 7', n >= 10 ? `${s.slice(0, -1)} − 2×${s.slice(-1)} = ${BigInt(s.slice(0, -1)) - 2n * BigInt(s.slice(-1))}` : `${n}`],
        [8, 'Last three digits divisible by 8', `last three digits ${last(3)}`],
        [9, 'Digit sum divisible by 9', `digit sum ${ds}`],
        [10, 'Last digit is 0', `last digit ${s.slice(-1)}`],
        [11, 'Alternating digit sum divisible by 11', `alternating sum ${alt}`],
        [12, 'Divisible by both 3 and 4', `by 3: ${yesNo(by(3))}, by 4: ${yesNo(by(4))}`],
      ];
      const yes = rules.filter(([k]) => by(k)).map(([k]) => k);
      return {
        rows: [{ label: 'Divisible by', value: yes.length ? yes.join(', ') : 'none of 2–12' }, { label: 'Digit sum', value: ds, fmt: 'int' }],
        table: { head: ['Divisor', 'Rule', 'Check', 'Divisible?'], rows: rules.map(([k, r, c]) => [k, r, c, yesNo(by(k))]) },
      };
    },
    formula: 'Each rule is confirmed by exact integer division.' },

  { id: 'square-root-cube-root', name: 'Square root and cube root calculator', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Square root and cube root of a number, with simplified radical form like √72 = 6√2 and perfect-power checks.',
    keywords: ['square root', 'cube root', 'sqrt', 'vargmool', 'ghanmool', 'radical', 'surd', 'perfect square'],
    inputs: [N('x', 'Number', 72)],
    compute({ x }) {
      const sq = Math.sqrt(Math.abs(x));
      const radical = (k) => {
        if (!Number.isInteger(x) || x === 0 || Math.abs(x) > SAFE) return null;
        let out = 1;
        let inside = 1;
        for (const [p, e] of factorize(Math.abs(x))) { out *= p ** Math.floor(e / k); inside *= p ** (e % k); }
        const sign = x < 0 && k === 3 ? '−' : '';
        const sym = k === 2 ? '√' : '∛';
        return inside === 1 ? `${sign}${out}` : `${sign}${out === 1 ? '' : out}${sym}${inside}`;
      };
      const r2 = radical(2);
      return [
        { label: 'Square root √x', value: x < 0 ? `${fnum(sq)}i` : sq },
        r2 && { label: 'Simplified √', value: x < 0 ? `${r2}i` : r2 },
        { label: 'Cube root ∛x', value: Math.cbrt(x) },
        radical(3) && { label: 'Simplified ∛', value: radical(3) },
        { label: 'Perfect square?', value: yesNo(Number.isInteger(x) && x >= 0 && Number.isInteger(Math.round(sq)) && Math.round(sq) ** 2 === x) },
        { label: 'Perfect cube?', value: yesNo(Number.isInteger(x) && Math.round(Math.cbrt(x)) ** 3 === x) },
        { label: 'x²', value: x * x },
        { label: 'x³', value: x ** 3 },
      ];
    },
    formula: 'Simplified radical: pull out every prime pair (√) or triple (∛) from the prime factorisation.',
    note: 'The square root of a negative number is imaginary (shown with i).' },

  { id: 'nth-root-calculator', name: 'Nth root calculator', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Any root of a number (cube, fourth, fifth …), with simplified radical form for whole numbers.',
    keywords: ['nth root', 'root', 'fifth root', 'fourth root', 'radical', 'surd'],
    inputs: [N('x', 'Number', 243), I('n', 'Root (n)', 5, { min: 1, max: 1000 })],
    compute({ x, n }) {
      const odd = n % 2 === 1;
      const mag = Math.abs(x) ** (1 / n);
      let root = x < 0 ? (odd ? -mag : null) : mag;
      if (root !== null && Number.isInteger(x) && Math.round(root) ** n === x) root = Math.round(root);
      let simp = null;
      if (Number.isInteger(x) && x !== 0 && Math.abs(x) <= SAFE && n > 1) {
        let out = 1;
        let inside = 1;
        for (const [p, e] of factorize(Math.abs(x))) { out *= p ** Math.floor(e / n); inside *= p ** (e % n); }
        if (inside !== 1 && out !== 1) simp = `${x < 0 && odd ? '−' : ''}${out}·${n}√${inside}`;
      }
      const z = cpolar(mag, x < 0 ? Math.PI / n : 0);
      return [
        { label: `Root (n = ${n})`, value: root ?? `${cx(z)} (principal, complex)` },
        simp && { label: 'Simplified radical', value: simp },
        root !== null && { label: 'Check: rootⁿ', value: root ** n },
        { label: 'As a power', value: `${fnum(x)}^(1/${n})` },
      ];
    },
    formula: 'ⁿ√x = x^(1/n). Odd roots of negative numbers are real; even roots of negatives are complex.' },

  { id: 'exponent-calculator', name: 'Exponent (power) calculator', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Raise a number to any power, with the exact integer result for big whole-number powers.',
    keywords: ['exponent', 'power', 'raised to', 'ghatank', 'square', 'cube', 'big number power', 'x^y'],
    inputs: [N('b', 'Base', 2), N('e', 'Exponent', 64)],
    compute({ b, e }) {
      if (b === 0 && e < 0) fail('0 to a negative power is undefined');
      if (b < 0 && !Number.isInteger(e)) fail('A negative base needs a whole-number exponent for a real result');
      const v = b ** e;
      const exact = Number.isInteger(b) && Number.isInteger(e) && e >= 0 && e * Math.log10(Math.abs(b) || 1) <= 3000 ? BigInt(b) ** BigInt(e) : null;
      return [
        Number.isFinite(v) ? { label: 'Result', value: v } : exact !== null ? { label: 'Result', value: bigSci(exact) } : fail('Result is too large to show'),
        exact !== null && babs(exact) > BigInt(SAFE) && { label: 'Exact value', value: String(exact) },
        exact !== null && { label: 'Digits', value: babs(exact).toString().length, fmt: 'int' },
        Number.isFinite(v) && v !== 0 && { label: 'Scientific', value: v, fmt: 'sci' },
        e < 0 && { label: 'As a fraction', value: `1/${fnum(b ** -e)}` },
      ];
    },
    formula: 'bᵉ = b × b × … (e times); b⁻ᵉ = 1/bᵉ; b^(p/q) = (q-th root of b)^p.' },

  { id: 'logarithm-calculator', name: 'Logarithm calculator', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Logarithm of a number to any base, plus natural log (ln), common log (log₁₀) and log₂.',
    keywords: ['log', 'logarithm', 'ln', 'natural log', 'log base', 'log10', 'log2', 'antilog'],
    inputs: [N('x', 'Number', 1000, { gt: 0 }), N('b', 'Base', 10, { gt: 0 })],
    compute({ x, b }) {
      if (b === 1) fail('Base cannot be 1');
      const y = Math.log(x) / Math.log(b);
      const r = Math.abs(y - Math.round(y)) < 1e-12 ? Math.round(y) : y;
      return [
        { label: `log base ${fnum(b)}`, value: r },
        { label: 'Natural log ln(x)', value: Math.log(x) },
        { label: 'Common log log₁₀(x)', value: Math.log10(x) },
        { label: 'Binary log log₂(x)', value: Math.log2(x) },
        { label: 'Check', value: `${fnum(b)}^${fnum(r)} = ${fnum(b ** r)}` },
      ];
    },
    formula: 'log_b(x) = ln(x) / ln(b)' },

  { id: 'long-division', name: 'Long division calculator with steps', type: 'calc', group: 'Arithmetic',
    desc: 'Divide step by step like on paper, with quotient, remainder and the repeating decimal.',
    keywords: ['long division', 'division steps', 'bhag', 'quotient', 'remainder', 'recurring decimal', 'repeating decimal'],
    inputs: [I('a', 'Dividend', 7896, { min: 0, max: 1e15 }), I('b', 'Divisor', 24, { min: 1, max: 1e9 }), I('dp', 'Decimal places in steps', 2, { min: 0, max: 30 })],
    compute({ a, b, dp }) {
      const steps = [];
      let cur = 0;
      for (const ch of String(a)) {
        cur = cur * 10 + Number(ch);
        const d = Math.floor(cur / b);
        steps.push([steps.length + 1, `Bring down ${ch} → ${cur}`, d, `${d} × ${b} = ${d * b}`, cur - d * b]);
        cur -= d * b;
      }
      const rem = cur;
      for (let i = 0; i < dp && cur; i++) {
        const c0 = cur * 10;
        const d = Math.floor(c0 / b);
        steps.push([steps.length + 1, `Bring down 0 → ${c0}${i === 0 ? ' (decimal point)' : ''}`, d, `${d} × ${b} = ${d * b}`, c0 - d * b]);
        cur = c0 - d * b;
      }
      // Exact decimal expansion with the repeating block in brackets.
      const seen = new Map();
      let digits = '';
      let r = rem;
      while (r && !seen.has(r) && digits.length < 1000) { seen.set(r, digits.length); r *= 10; digits += Math.floor(r / b); r %= b; }
      const intPart = Math.floor(a / b);
      const dec = !digits ? String(intPart) : seen.has(r) && r ? `${intPart}.${digits.slice(0, seen.get(r))}(${digits.slice(seen.get(r))})` : `${intPart}.${digits}${r ? '…' : ''}`;
      return {
        rows: [
          { label: 'Quotient', value: intPart, fmt: 'raw' },
          { label: 'Remainder', value: rem, fmt: 'raw' },
          { label: 'Decimal', value: dec },
          { label: 'Check', value: `${b} × ${intPart} + ${rem} = ${a}` },
        ],
        table: { head: ['Step', 'Working', 'Quotient digit', 'Multiply', 'Remainder'], rows: steps },
      };
    },
    formula: 'Dividend = divisor × quotient + remainder. Digits in brackets repeat forever.' },

  { id: 'remainder-calculator', name: 'Remainder calculator', type: 'calc', group: 'Number theory',
    desc: 'Quotient and remainder of a division, with truncated, floored and Euclidean conventions for negatives.',
    keywords: ['remainder', 'quotient', 'division', 'shesh', 'bhagfal', 'divide with remainder'],
    inputs: [N('a', 'Dividend', 47), N('b', 'Divisor', 5)],
    compute({ a, b }) {
      if (b === 0) fail('Divisor cannot be zero');
      const q = Math.trunc(a / b);
      const r = a - b * q;
      const rf = a - b * Math.floor(a / b);
      const re = ((a % Math.abs(b)) + Math.abs(b)) % Math.abs(b);
      return [
        { label: 'Quotient', value: q },
        { label: 'Remainder', value: r },
        { label: 'In words', value: `${fnum(a)} = ${fnum(b)} × ${fnum(q)} + ${fnum(r)}` },
        { label: 'Floored remainder (Python, Excel MOD)', value: rf },
        { label: 'Euclidean remainder (always ≥ 0)', value: re },
        { label: 'Exact quotient', value: a / b },
      ];
    },
    formula: 'Truncated: q = trunc(a/b), r = a − b·q (sign of a). Floored: r = a − b·⌊a/b⌋ (sign of b).' },

  { id: 'multiplication-table', name: 'Multiplication table generator', type: 'calc', group: 'Arithmetic',
    desc: 'Times table (pahada) for any number up to any length.',
    keywords: ['multiplication table', 'times table', 'pahada', 'table of', 'tables', 'ghadiya'],
    inputs: [N('n', 'Table of', 17), I('upto', 'Up to', 10, { min: 1, max: 1000 })],
    compute({ n, upto }) {
      const rows = Array.from({ length: upto }, (_, i) => [`${fnum(n)} × ${i + 1}`, n * (i + 1)]);
      return { rows: [{ label: `${fnum(n)} × ${upto}`, value: n * upto }], table: { head: ['Multiplication', 'Product'], rows } };
    } },

  { id: 'even-odd-checker', name: 'Even or odd checker', type: 'calc', group: 'Number theory',
    desc: 'Check if a whole number is even or odd, with the neighbouring even and odd numbers.',
    keywords: ['even', 'odd', 'sam', 'visham', 'parity', 'even or odd'],
    inputs: [I('n', 'Number', 2025, { min: -SAFE, max: SAFE })],
    compute({ n }) {
      const even = n % 2 === 0;
      const b = BigInt(n);
      return [
        { label: 'Result', value: even ? 'Even' : 'Odd' },
        { label: 'Remainder ÷ 2', value: Math.abs(n % 2), fmt: 'int' },
        { label: 'Next even', value: String(even ? b + 2n : b + 1n) },
        { label: 'Next odd', value: String(even ? b + 1n : b + 2n) },
        { label: 'Previous even', value: String(even ? b - 2n : b - 1n) },
      ];
    },
    formula: 'Even if divisible by 2 (last digit 0, 2, 4, 6 or 8), otherwise odd.' },

  { id: 'arithmetic-sequence', name: 'Arithmetic sequence (AP) calculator', type: 'calc', group: 'Sequences and series',
    desc: 'Nth term and sum of an arithmetic progression from the first term and common difference.',
    keywords: ['arithmetic progression', 'ap', 'nth term', 'sum of ap', 'samantar shreni', 'common difference', 'arithmetic series'],
    inputs: [N('a', 'First term (a)', 3), N('d', 'Common difference (d)', 4), I('n', 'Number of terms (n)', 20, { min: 1, max: 1e6 })],
    compute({ a, d, n }) {
      const an = a + (n - 1) * d;
      const k = Math.min(n, 50);
      return {
        rows: [
          { label: `Term ${n} (aₙ)`, value: an },
          { label: `Sum of ${n} terms (Sₙ)`, value: (n / 2) * (a + an) },
          { label: 'Average term', value: (a + an) / 2 },
          { label: 'Sequence', value: `${Array.from({ length: Math.min(n, 8) }, (_, i) => fnum(a + i * d)).join(', ')}${n > 8 ? ', …' : ''}` },
        ],
        table: { head: ['n', 'Term', 'Running sum'], rows: Array.from({ length: k }, (_, i) => [i + 1, a + i * d, ((i + 1) / 2) * (2 * a + i * d)]), caption: n > 50 ? 'First 50 terms' : undefined },
      };
    },
    formula: 'aₙ = a + (n − 1)d · Sₙ = n/2 × (2a + (n − 1)d) = n/2 × (a + aₙ)' },

  { id: 'geometric-sequence', name: 'Geometric sequence (GP) calculator', type: 'calc', group: 'Sequences and series',
    desc: 'Nth term, sum of n terms and infinite sum of a geometric progression.',
    keywords: ['geometric progression', 'gp', 'common ratio', 'gunottar shreni', 'sum to infinity', 'geometric series'],
    inputs: [N('a', 'First term (a)', 5), N('r', 'Common ratio (r)', 2), I('n', 'Number of terms (n)', 10, { min: 1, max: 10000 })],
    compute({ a, r, n }) {
      const an = a * r ** (n - 1);
      const sn = r === 1 ? a * n : (a * (1 - r ** n)) / (1 - r);
      if (!Number.isFinite(an) || !Number.isFinite(sn)) fail('Terms grow too large; use fewer terms');
      const k = Math.min(n, 50);
      return {
        rows: [
          { label: `Term ${n} (aₙ)`, value: an },
          { label: `Sum of ${n} terms (Sₙ)`, value: sn },
          { label: 'Sum to infinity', value: Math.abs(r) < 1 ? a / (1 - r) : 'diverges (|r| ≥ 1)' },
        ],
        table: { head: ['n', 'Term', 'Running sum'], rows: Array.from({ length: k }, (_, i) => [i + 1, a * r ** i, r === 1 ? a * (i + 1) : (a * (1 - r ** (i + 1))) / (1 - r)]), caption: n > 50 ? 'First 50 terms' : undefined },
      };
    },
    formula: 'aₙ = a·rⁿ⁻¹ · Sₙ = a(1 − rⁿ)/(1 − r) · S∞ = a/(1 − r) for |r| < 1' },

  { id: 'fibonacci-calculator', name: 'Fibonacci number calculator', type: 'calc', group: 'Sequences and series',
    desc: 'Exact nth Fibonacci number (up to n = 10 000) with digit count and the first terms of the sequence.',
    keywords: ['fibonacci', 'fibonacci sequence', 'fib', 'golden ratio', 'pingala'],
    inputs: [I('n', 'n', 50, { min: 0, max: 10000 })],
    compute({ n }) {
      let [a, b] = [0n, 1n];
      const first = [];
      for (let i = 0; i < n; i++) { if (i < 30) first.push([i, String(a)]); [a, b] = [b, a + b]; }
      if (n < 30) first.push([n, String(a)]);
      return {
        rows: [
          { label: `F(${n})`, value: bigVal(a), fmt: 'raw' },
          { label: 'Digits', value: a.toString().length, fmt: 'int' },
          a > BigInt(SAFE) && { label: 'Approximately', value: bigSci(a) },
          n > 1 && { label: 'F(n) / F(n−1)', value: Number(a * 10n ** 15n / (b - a)) / 1e15 },
        ],
        table: { head: ['n', 'F(n)'], rows: first },
      };
    },
    formula: 'F(0) = 0, F(1) = 1, F(n) = F(n−1) + F(n−2). The ratio tends to φ ≈ 1.6180339887.' },

  { id: 'sum-of-series', name: 'Sum of series (sigma) calculator', type: 'calc', group: 'Sequences and series',
    desc: 'Evaluate Σ f(n) from n = a to b for any expression in n, such as n^2 or 1/n!.',
    keywords: ['sigma', 'summation', 'sum of series', 'series sum', 'sum of squares', 'sum of cubes', 'yog'],
    inputs: [T('f', 'Term f(n)', 'n^2', { help: 'Expression in n, e.g. 1/n^2, 2^n, n!' }), I('a', 'From n =', 1, { min: -1e6, max: 1e6 }), I('b', 'To n =', 10, { min: -1e6, max: 1e6 })],
    compute({ f, a, b }) {
      if (b < a) fail('"To" must be at least "From"');
      if (b - a >= 1e6) fail('At most 1,000,000 terms');
      const g = fnOf(f, 'n');
      let s = 0;
      for (let n = a; n <= b; n++) s += evalAt(g, n, 'The term');
      if (!Number.isFinite(s)) fail('The sum is too large');
      return {
        rows: [{ label: `Σ from ${a} to ${b}`, value: s }, { label: 'Number of terms', value: b - a + 1, fmt: 'int' }],
        table: { head: ['n', 'f(n)'], rows: Array.from({ length: Math.min(20, b - a + 1) }, (_, i) => [a + i, g(a + i)]), caption: b - a >= 20 ? 'First 20 terms' : undefined },
      };
    },
    formula: 'Adds f(a) + f(a+1) + … + f(b) directly.' },

  { id: 'factorial-calculator', name: 'Factorial calculator', type: 'calc', group: 'Sets and combinatorics',
    desc: 'Exact n! for n up to 1000, with digit count, trailing zeros and scientific notation.',
    keywords: ['factorial', 'n!', 'kramguni', 'permutations', 'trailing zeros'],
    inputs: [I('n', 'n', 25, { min: 0, max: 1000 })],
    compute({ n }) {
      const f = bigFact(n);
      let z = 0;
      for (let p = 5; p <= n; p *= 5) z += Math.floor(n / p);
      return [
        { label: `${n}!`, value: bigVal(f), fmt: 'raw' },
        { label: 'Digits', value: f.toString().length, fmt: 'int' },
        { label: 'Trailing zeros', value: z, fmt: 'int' },
        f > BigInt(SAFE) && { label: 'Approximately', value: bigSci(f, 10) },
      ];
    },
    formula: 'n! = 1 × 2 × … × n, 0! = 1. Trailing zeros = ⌊n/5⌋ + ⌊n/25⌋ + ⌊n/125⌋ + …' },

  { id: 'double-factorial', name: 'Double factorial calculator', type: 'calc', group: 'Sets and combinatorics',
    desc: 'Exact n!! (product of every second number down to 1 or 2) for n up to 2000.',
    keywords: ['double factorial', 'n!!', 'semifactorial', 'odd factorial'],
    inputs: [I('n', 'n', 9, { min: -1, max: 2000 })],
    compute({ n }) {
      const f = n <= 0 ? 1n : bigFact(n, 2);
      const terms = [];
      for (let i = n; i > 0 && terms.length < 12; i -= 2) terms.push(i);
      return [
        { label: `${n}!!`, value: bigVal(f), fmt: 'raw' },
        { label: 'Product', value: n <= 0 ? '1 (by definition)' : `${terms.join(' × ')}${n > 22 ? ' × …' : ''}` },
        { label: 'Digits', value: f.toString().length, fmt: 'int' },
        f > BigInt(SAFE) && { label: 'Approximately', value: bigSci(f, 10) },
      ];
    },
    formula: 'n!! = n × (n − 2) × (n − 4) × … ; 0!! = (−1)!! = 1' },

  { id: 'modular-arithmetic', name: 'Modulo calculator', type: 'calc', group: 'Number theory',
    desc: 'a mod m, modular addition and multiplication, fast modular exponentiation and the modular inverse.',
    keywords: ['mod', 'modulo', 'modulus', 'modular exponentiation', 'powmod', 'modular inverse', 'congruence', 'clock arithmetic'],
    inputs: [
      S('op', 'Operation', [['pow', 'aᵇ mod m'], ['mod', 'a mod m'], ['add', '(a + b) mod m'], ['mul', '(a × b) mod m'], ['inv', 'Inverse of a mod m']]),
      I('a', 'a', 7, { min: -1e15, max: 1e15 }), I('b', 'b', 128, { min: -1e15, max: 1e15 }), I('m', 'Modulus m', 13, { min: 1, max: 1e15 }),
    ],
    compute({ op, a, b, m }) {
      const [A, B, M] = [BigInt(a), BigInt(b), BigInt(m)];
      const md = (x) => ((x % M) + M) % M;
      let r;
      if (op === 'pow') { if (b < 0) fail('Exponent b must not be negative'); r = modPow(A, B, M); }
      else if (op === 'mod') r = md(A);
      else if (op === 'add') r = md(A + B);
      else if (op === 'mul') r = md(A * B);
      else {
        let [r0, r1, s0, s1] = [md(A), M, 1n, 0n];
        while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
        if (r0 !== 1n) fail(`${a} has no inverse mod ${m} (gcd is ${r0})`);
        r = md(s0);
      }
      return [
        { label: 'Result', value: bigVal(r), fmt: 'raw' },
        { label: 'Statement', value: { pow: `${a}^${b} ≡ ${r} (mod ${m})`, mod: `${a} ≡ ${r} (mod ${m})`, add: `${a} + ${b} ≡ ${r} (mod ${m})`, mul: `${a} × ${b} ≡ ${r} (mod ${m})`, inv: `${a} × ${r} ≡ 1 (mod ${m})` }[op] },
      ];
    },
    formula: 'Results are always in 0 … m−1. Exponentiation by repeated squaring; inverse by the extended Euclidean algorithm.' },

  { id: 'absolute-value', name: 'Absolute value calculator', type: 'calc', group: 'Arithmetic',
    desc: 'Absolute value |x| of a number, and the distance |a − b| between two numbers.',
    keywords: ['absolute value', 'modulus', 'mod x', 'magnitude', 'distance between numbers', 'nirpeksh maan'],
    inputs: [N('x', 'Number', -42.5), N('b', 'Second number (optional, for |x − b|)', null, { optional: true })],
    compute({ x, b }) {
      return [
        { label: '|x|', value: Math.abs(x) },
        { label: 'Sign', value: x > 0 ? 'Positive' : x < 0 ? 'Negative' : 'Zero' },
        { label: 'Opposite −x', value: -x },
        b != null && { label: '|x − b| (distance)', value: Math.abs(x - b) },
      ];
    },
    formula: '|x| = x if x ≥ 0, otherwise −x.' },

  { id: 'reciprocal-calculator', name: 'Reciprocal calculator', type: 'calc', group: 'Fractions and percentages',
    desc: 'Reciprocal (multiplicative inverse) 1/x of a number as a decimal and an exact fraction.',
    keywords: ['reciprocal', 'multiplicative inverse', 'one over x', '1/x', 'vyutkram'],
    inputs: [T('x', 'Number or fraction', '0.125', { help: 'Like 8, 0.125, 3/4 or 2 1/2' })],
    compute({ x }) {
      const f = Frac.parse(x, 'Number');
      if (f.isZero()) fail('Zero has no reciprocal');
      const r = new Frac(f.d, f.n);
      return [
        { label: 'Reciprocal (decimal)', value: r.toNumber() },
        { label: 'Reciprocal (fraction)', value: r.toString() },
        { label: 'Mixed number', value: r.toMixed() },
        { label: 'Check', value: `${f} × ${r} = 1` },
      ];
    },
    formula: 'Reciprocal of a/b is b/a; x × (1/x) = 1.' },

  { id: 'golden-ratio-calculator', name: 'Golden ratio calculator', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Split a length in the golden ratio φ ≈ 1.618, or find the matching longer or shorter part.',
    keywords: ['golden ratio', 'phi', 'golden section', 'divine proportion', '1.618', 'golden rectangle'],
    inputs: [N('v', 'Known length', 100, { gt: 0 }), S('known', 'Known length is', [['whole', 'Whole (a + b)'], ['long', 'Longer part (a)'], ['short', 'Shorter part (b)']])],
    compute({ v, known }) {
      const phi = (1 + Math.sqrt(5)) / 2;
      const a = known === 'whole' ? v / phi : known === 'long' ? v : v * phi;
      return [
        { label: 'Longer part (a)', value: a },
        { label: 'Shorter part (b)', value: a / phi },
        { label: 'Whole (a + b)', value: a * phi },
        { label: 'φ', value: phi },
      ];
    },
    formula: 'φ = (1 + √5)/2 ≈ 1.6180339887; (a + b)/a = a/b = φ.' },

  { id: 'perfect-number-checker', name: 'Perfect number checker', type: 'calc', group: 'Number theory',
    desc: 'Check whether a number is perfect, abundant or deficient by summing its proper divisors.',
    keywords: ['perfect number', 'abundant number', 'deficient number', 'aliquot sum', 'sum of proper divisors', 'purna sankhya'],
    inputs: [I('n', 'Number', 496, { min: 1, max: SAFE })],
    compute({ n }) {
      const sigma = factorize(n).reduce((s, [p, e]) => s * ((BigInt(p) ** BigInt(e + 1) - 1n) / (BigInt(p) - 1n)), 1n);
      const al = sigma - BigInt(n);
      const N0 = BigInt(n);
      const ds = n <= 1e12 ? divisors(n).slice(0, -1) : null;
      return [
        { label: 'Classification', value: al === N0 ? 'Perfect' : al > N0 ? 'Abundant' : 'Deficient' },
        { label: 'Sum of proper divisors', value: bigVal(al), fmt: 'raw' },
        { label: 'Abundance (sum − n)', value: bigVal(al - N0), fmt: 'raw' },
        ds && { label: 'Proper divisors', value: ds.length > 200 ? `${ds.slice(0, 200).join(', ')} …` : ds.join(', ') || 'none' },
      ];
    },
    formula: 'Perfect: sum of proper divisors = n (6, 28, 496, 8128, 33550336, 8589869056, 137438691328). Abundant: sum > n; deficient: sum < n.' },

  { id: 'armstrong-number-checker', name: 'Armstrong number checker', type: 'calc', group: 'Number theory',
    desc: 'Check if a number equals the sum of its digits each raised to the number of digits (narcissistic number).',
    keywords: ['armstrong number', 'narcissistic number', 'pluperfect', '153', '370', '9474'],
    inputs: [I('n', 'Number', 153, { min: 0, max: SAFE })],
    compute({ n }) {
      const ds = String(n).split('').map(Number);
      const k = ds.length;
      const total = ds.reduce((s, d) => s + BigInt(d) ** BigInt(k), 0n);
      return {
        rows: [
          { label: 'Armstrong number?', value: total === BigInt(n) ? 'Yes' : 'No' },
          { label: `Sum of digits^${k}`, value: bigVal(total), fmt: 'raw' },
          { label: 'Working', value: ds.map((d) => `${d}${sup(k)}`).join(' + ') },
        ],
        table: { head: ['Digit', `Digit^${k}`], rows: ds.map((d) => [d, String(BigInt(d) ** BigInt(k))]) },
      };
    },
    formula: 'An n-digit number is Armstrong if it equals Σ dᵢⁿ. Examples: 153, 370, 371, 407, 1634, 8208, 9474, 54748.' },

  { id: 'collatz-sequence', name: 'Collatz sequence calculator', type: 'calc', group: 'Number theory',
    desc: 'Follow the 3n + 1 (Collatz) sequence from any starting number down to 1, with steps and the peak value.',
    keywords: ['collatz', '3n+1', 'hailstone sequence', 'collatz conjecture', 'syracuse'],
    inputs: [I('n', 'Start', 27, { min: 1, max: 1e12 })],
    compute({ n }) {
      let x = BigInt(n);
      let peak = x;
      const seq = [x];
      while (x !== 1n && seq.length < 100000) {
        x = x % 2n ? 3n * x + 1n : x / 2n;
        if (x > peak) peak = x;
        seq.push(x);
      }
      return {
        rows: [
          { label: 'Steps to reach 1', value: seq.length - 1, fmt: 'int' },
          { label: 'Highest value', value: bigVal(peak), fmt: 'raw' },
          { label: 'Odd steps (3n + 1)', value: seq.slice(0, -1).filter((v) => v % 2n).length, fmt: 'int' },
          { label: 'Sequence', value: `${seq.slice(0, 40).join(' → ')}${seq.length > 40 ? ' → … → 1' : ''}` },
        ],
        table: { head: ['Step', 'Value'], rows: seq.slice(0, 1000).map((v, i) => [i, String(v)]), caption: seq.length > 1000 ? 'First 1000 steps' : undefined },
      };
    },
    formula: 'If n is even, n → n/2; if odd, n → 3n + 1. Repeat until 1.' },
  // ---- Algebra ----
  { id: 'linear-equation-solver', name: 'Linear equation solver', type: 'calc', group: 'Equations and inequalities',
    desc: 'Solve ax + b = cx + d for x, including the no-solution and infinitely-many cases.',
    keywords: ['linear equation', 'solve for x', 'one variable equation', 'rekhik samikaran', 'ax+b=c'],
    inputs: [N('a', 'a (x coefficient, left)', 3), N('b', 'b (constant, left)', 5), N('c', 'c (x coefficient, right)', 1), N('d', 'd (constant, right)', 11)],
    compute({ a, b, c, d }) {
      const eq = `${polyString([b, a])} = ${polyString([d, c])}`;
      if (a === c) return [{ label: 'Solution', value: b === d ? 'Infinitely many (every x works)' : 'No solution' }, { label: 'Equation', value: eq }];
      const x = (d - b) / (a - c);
      const fr = approxFrac(x);
      return [
        { label: 'x', value: x },
        fr && { label: 'As a fraction', value: `${fr[0]}/${fr[1]}` },
        { label: 'Equation', value: eq },
        { label: 'Steps', value: `${fnum(a - c)}x = ${fnum(d - b)} → x = ${fnum(d - b)} / ${fnum(a - c)}` },
      ];
    },
    formula: 'ax + b = cx + d ⇒ (a − c)x = d − b ⇒ x = (d − b)/(a − c)' },

  { id: 'quadratic-equation-solver', name: 'Quadratic equation solver', type: 'calc', group: 'Equations and inequalities',
    desc: 'Roots of ax² + bx + c = 0 (real or complex), with discriminant, vertex, factored form, sum and product.',
    keywords: ['quadratic', 'quadratic formula', 'roots', 'dvighat samikaran', 'shridharacharya', 'ax2+bx+c', 'discriminant', 'vertex'],
    inputs: [N('a', 'a', 2), N('b', 'b', -4), N('c', 'c', -6)],
    compute({ a, b, c }) {
      if (a === 0) fail('a cannot be 0 (that is a linear equation)');
      const D = b * b - 4 * a * c;
      const roots = polyRoots([a, b, c]);
      const real = roots.every((z) => z.im === 0);
      return [
        ...(roots[0].im === 0 || roots.length < 2 ? rootRows(roots) : [{ label: 'x', value: `${fnum(-b / (2 * a))} ± ${fnum(Math.sqrt(-D) / Math.abs(2 * a))}i` }, ...rootRows(roots)]),
        { label: 'Discriminant (b² − 4ac)', value: D },
        { label: 'Nature of roots', value: D > 0 ? 'Two distinct real roots' : D === 0 ? 'One repeated real root' : 'Two complex conjugate roots' },
        { label: 'Vertex (h, k)', value: `(${fnum(-b / (2 * a))}, ${fnum(c - (b * b) / (4 * a))})` },
        real && { label: 'Factored form', value: `${fnum(a) === '1' ? '' : fnum(a)}(x ${roots[0].re < 0 ? '+' : '−'} ${fnum(Math.abs(roots[0].re))})(x ${roots[1].re < 0 ? '+' : '−'} ${fnum(Math.abs(roots[1].re))})` },
        { label: 'Sum of roots (−b/a)', value: -b / a },
        { label: 'Product of roots (c/a)', value: c / a },
      ];
    },
    formula: 'x = (−b ± √(b² − 4ac)) / 2a. Vertex at x = −b/2a.' },

  ...[
    ['cubic-equation-solver', 'Cubic equation solver', 'ax³ + bx² + cx + d = 0', [1, -6, 11, -6], ['cubic', 'cubic equation', 'third degree', 'cardano', 'trighat samikaran']],
    ['quartic-equation-solver', 'Quartic equation solver', 'ax⁴ + bx³ + cx² + dx + e = 0', [1, -10, 35, -50, 24], ['quartic', 'fourth degree', 'biquadratic', 'ferrari', 'chaturghat']],
  ].map(([id, name, eq, def, kw]) => ({
    id, name, type: 'calc', group: 'Equations and inequalities',
    desc: `All real and complex roots of ${eq}.`,
    keywords: [...kw, 'roots', 'polynomial roots', 'solve polynomial', 'complex roots'],
    inputs: def.map((v, i) => N('abcde'[i], 'abcde'[i], v)),
    compute(vals) {
      const cs = def.map((_, i) => vals['abcde'[i]]);
      if (cs[0] === 0) fail('a cannot be 0 (the degree would drop)');
      const roots = polyRoots(cs);
      const lo = [...cs].reverse();
      const nReal = roots.filter((z) => z.im === 0).length;
      let disc = null;
      if (cs.length === 4) { const [a, b, c, d] = cs; disc = 18 * a * b * c * d - 4 * b ** 3 * d + b * b * c * c - 4 * a * c ** 3 - 27 * a * a * d * d; }
      return [
        ...rootRows(roots),
        { label: 'Equation', value: `${polyString(lo)} = 0` },
        { label: 'Real roots', value: nReal, fmt: 'int' },
        disc !== null && { label: 'Discriminant Δ', value: disc },
        { label: 'Sum of roots', value: -cs[1] / cs[0] },
        { label: 'Product of roots', value: ((cs.length % 2 ? 1 : -1) * cs[cs.length - 1]) / cs[0] },
      ];
    },
    formula: cs3(id),
    note: 'Roots are computed in floating point and shown to 10 significant digits.',
  })),

  { id: 'system-of-equations-solver', name: 'System of linear equations solver', type: 'calc', group: 'Linear algebra',
    desc: 'Solve 2×2, 3×3 (up to 6×6) linear systems exactly by Gaussian elimination, detecting no or infinite solutions.',
    keywords: ['simultaneous equations', 'system of equations', '2x2', '3x3', 'gaussian elimination', 'cramer', 'linear system', 'yugpat samikaran'],
    inputs: [TA('m', 'Augmented matrix: one equation per row (coefficients then constant)', '2 1 -1 8\n-3 -1 2 -11\n-2 1 2 -3', { help: 'Row "2 1 -1 8" means 2x + y − z = 8' })],
    compute({ m }) {
      const A = parseMatrix(m, 'Equations', 7);
      const n = A.length;
      if (A[0].length !== n + 1) fail(`With ${n} equations each row needs ${n + 1} numbers (${n} coefficients and the constant)`);
      if (n > 6) fail('At most 6 equations');
      const { R, pivots } = rref(A);
      const eqs = A.map((r) => `${linTerms(r.slice(0, n))} = ${r[n]}`);
      const tbl = { head: [...VARS.slice(0, n), '='], rows: R.map((r) => r.map(String)), caption: 'Reduced row echelon form' };
      if (pivots.includes(n)) return { rows: [{ label: 'Solution', value: 'No solution (the equations are inconsistent)' }], table: tbl };
      if (pivots.length < n) {
        return { rows: [{ label: 'Solution', value: `Infinitely many solutions (${n - pivots.length} free variable${n - pivots.length > 1 ? 's' : ''})` }], table: tbl };
      }
      return {
        rows: [
          ...R.map((r, i) => ({ label: VARS[i], value: r[n].isInt() ? r[n].toNumber() : `${r[n]} ≈ ${fnum(r[n].toNumber())}` })),
          { label: 'Equations', value: eqs.join(' ; ') },
        ],
        table: tbl,
      };
    },
    formula: 'Gauss–Jordan elimination with exact fractions on [A | b]. A pivot in the constant column means no solution; fewer pivots than unknowns means infinitely many.' },

  { id: 'inequality-solver', name: 'Inequality solver', type: 'calc', group: 'Equations and inequalities',
    desc: 'Solve linear (ax + b < c) or quadratic (ax² + bx + c ≥ 0) inequalities in interval notation.',
    keywords: ['inequality', 'solve inequality', 'interval notation', 'asmikaran', 'quadratic inequality', 'linear inequality'],
    inputs: [
      S('kind', 'Type', [['quad', 'ax² + bx + c ? 0'], ['lin', 'ax + b ? c']]),
      S('op', 'Sign (?)', [['<', '<'], ['<=', '≤'], ['>', '>'], ['>=', '≥']], '>'),
      N('a', 'a', 1), N('b', 'b', -2), N('c', 'c', -3),
    ],
    compute({ kind, op, a, b, c }) {
      const f = kind === 'lin' ? (x) => a * x + b - c : (x) => a * x * x + b * x + c;
      const cs = kind === 'lin' ? [a, b - c] : [a, b, c];
      const roots = polyRoots(cs).filter((z) => z.im === 0).map((z) => z.re).sort((x, y) => x - y)
        .filter((x, i, arr) => i === 0 || Math.abs(x - arr[i - 1]) > 1e-12 * Math.max(1, Math.abs(x)));
      if (cs.every((v) => v === 0) || (cs.slice(0, -1).every((v) => v === 0))) roots.length = 0;
      const set = ineqSet(f, roots, op);
      const sym = { '<': '<', '<=': '≤', '>': '>', '>=': '≥' }[op];
      return [
        { label: 'Solution', value: set.interval },
        { label: 'As inequality', value: set.words },
        { label: 'Inequality', value: kind === 'lin' ? `${polyString([b, a])} ${sym} ${fnum(c)}` : `${polyString([c, b, a])} ${sym} 0` },
        roots.length > 0 && { label: 'Critical points', value: roots.map((x) => fnum(x)).join(', ') },
      ];
    },
    formula: 'Find where the expression equals zero, then test the sign of each interval between those points.' },

  { id: 'polynomial-calculator', name: 'Polynomial operations calculator', type: 'calc', group: 'Polynomials',
    desc: 'Add, subtract, multiply or divide polynomials, differentiate, or evaluate at a point.',
    keywords: ['polynomial', 'polynomial division', 'polynomial multiplication', 'bahupad', 'synthetic division', 'expand', 'simplify polynomial'],
    inputs: [
      T('p', 'P(x)', 'x^3 - 2x^2 + 4', { help: 'Like 3x^2 - 2x + 1 or (x+1)^3' }),
      S('op', 'Operation', [['div', 'P ÷ Q'], ['mul', 'P × Q'], ['add', 'P + Q'], ['sub', 'P − Q'], ['der', 'Derivative of P'], ['eval', 'P(x) at a value']]),
      T('q', 'Q(x)', 'x - 1'), N('at', 'x value (for evaluate)', 2),
    ],
    compute({ p, op, q, at }) {
      const P = polynomial(p);
      const needQ = ['div', 'mul', 'add', 'sub'].includes(op);
      const Q = needQ ? polynomial(q) : null;
      const deg = (c) => c.length - 1;
      if (op === 'eval') {
        const v = P.reduceRight((s, c) => s * at + c, 0);
        return [{ label: `P(${fnum(at)})`, value: v }, { label: 'P(x)', value: polyString(P) }];
      }
      if (op === 'der') {
        const d = P.slice(1).map((c, i) => c * (i + 1));
        return [{ label: "P′(x)", value: polyString(d.length ? d : [0]) }, { label: 'P(x)', value: polyString(P) }];
      }
      if (op === 'div') {
        if (Q.length === 1 && Q[0] === 0) fail('Cannot divide by the zero polynomial');
        const { quo, rem } = polyDiv(P, Q);
        return [
          { label: 'Quotient', value: polyString(quo) },
          { label: 'Remainder', value: polyString(rem) },
          { label: 'Check', value: `(${polyString(Q)})(${polyString(quo)}) + ${polyString(rem)}` },
        ];
      }
      const r = op === 'mul' ? polyMul(P, Q) : polyAdd(P, op === 'sub' ? polyScale(Q, -1) : Q);
      return [{ label: 'Result', value: polyString(r) }, { label: 'Degree', value: deg(r), fmt: 'int' }, { label: 'P(x)', value: polyString(P) }, { label: 'Q(x)', value: polyString(Q) }];
    },
    formula: 'Polynomials are expanded to coefficient lists; division is long division: P = Q × quotient + remainder.' },

  { id: 'binomial-expansion', name: 'Binomial expansion calculator', type: 'calc', group: 'Polynomials',
    desc: 'Expand (ax + b)ⁿ term by term with binomial coefficients from Pascal’s triangle.',
    keywords: ['binomial theorem', 'binomial expansion', 'pascal triangle', 'ncr', 'expand (a+b)^n', 'dvipad pramey'],
    inputs: [N('a', 'a (coefficient of x)', 2), N('b', 'b (constant)', 3), I('n', 'Power n', 4, { min: 0, max: 60 })],
    compute({ a, b, n }) {
      const exact = Number.isInteger(a) && Number.isInteger(b) && Math.abs(a) <= 1e6 && Math.abs(b) <= 1e6;
      const C = [1n];
      for (let k = 1; k <= n; k++) C.push((C[k - 1] * BigInt(n - k + 1)) / BigInt(k));
      const coef = (k) => (exact ? C[k] * BigInt(a) ** BigInt(k) * BigInt(b) ** BigInt(n - k) : Number(C[k]) * a ** k * b ** (n - k));
      const cs = Array.from({ length: n + 1 }, (_, k) => coef(k));
      if (!exact && !cs.every(Number.isFinite)) fail('Coefficients are too large to show; use smaller a, b or n');
      const str = exact ? bigPolyString(cs) : polyString(cs);
      return {
        rows: [{ label: `(${polyString([b, a])})${sup(n)}`, value: str }, { label: 'Number of terms', value: cs.filter((c) => c !== 0 && c !== 0n).length, fmt: 'int' }],
        table: { head: ['k (power of x)', 'C(n, k)', 'Coefficient'], rows: cs.map((c, k) => [k, String(C[k]), exact ? String(c) : c]).reverse() },
      };
    },
    formula: '(ax + b)ⁿ = Σ C(n, k)·aᵏ·bⁿ⁻ᵏ·xᵏ, k = 0…n, C(n, k) = n! / (k!(n − k)!)' },

  { id: 'completing-the-square', name: 'Completing the square calculator', type: 'calc', group: 'Equations and inequalities',
    desc: 'Rewrite ax² + bx + c in vertex form a(x − h)² + k and read off the vertex and roots.',
    keywords: ['completing the square', 'vertex form', 'perfect square', 'quadratic', 'vargpurti'],
    inputs: [N('a', 'a', 1), N('b', 'b', 6), N('c', 'c', 5)],
    compute({ a, b, c }) {
      if (a === 0) fail('a cannot be 0');
      const h = -b / (2 * a);
      const k = c - (b * b) / (4 * a);
      const inner = h === 0 ? 'x²' : `(x ${h < 0 ? '+' : '−'} ${fnum(Math.abs(h))})²`;
      const form = `${a === 1 ? '' : a === -1 ? '−' : fnum(a)}${inner}${k === 0 ? '' : ` ${k < 0 ? '−' : '+'} ${fnum(Math.abs(k))}`}`;
      const t = -k / a;
      return [
        { label: 'Vertex form', value: form },
        { label: 'Vertex (h, k)', value: `(${fnum(h)}, ${fnum(k)})` },
        { label: 'h', value: h }, { label: 'k', value: k },
        { label: 'Roots', value: t < 0 ? `${fnum(h)} ± ${fnum(Math.sqrt(-t))}i` : t === 0 ? fnum(h) : `${fnum(h - Math.sqrt(t))}, ${fnum(h + Math.sqrt(t))}` },
        { label: 'Steps', value: `${fnum(a)}(x² + ${fnum(b / a)}x) + ${fnum(c)} → add and subtract (${fnum(b / (2 * a))})²` },
      ];
    },
    formula: 'ax² + bx + c = a(x + b/2a)² + (c − b²/4a); vertex (−b/2a, c − b²/4a)' },

  { id: 'discriminant-calculator', name: 'Discriminant calculator', type: 'calc', group: 'Equations and inequalities',
    desc: 'Discriminant of a quadratic or cubic polynomial and what it says about the roots.',
    keywords: ['discriminant', 'nature of roots', 'b2-4ac', 'vivechak', 'real roots', 'complex roots'],
    inputs: [S('deg', 'Polynomial', [['2', 'Quadratic ax² + bx + c'], ['3', 'Cubic ax³ + bx² + cx + d']]), N('a', 'a', 1), N('b', 'b', -4), N('c', 'c', 4), N('d', 'd (cubic only)', 0)],
    compute({ deg, a, b, c, d }) {
      if (a === 0) fail('a cannot be 0');
      if (deg === '2') {
        const D = b * b - 4 * a * c;
        return [{ label: 'Discriminant Δ = b² − 4ac', value: D }, { label: 'Roots', value: D > 0 ? 'Two distinct real roots' : D === 0 ? 'One repeated real root' : 'Two complex conjugate roots' }, { label: '√Δ', value: D >= 0 ? Math.sqrt(D) : `${fnum(Math.sqrt(-D))}i` }];
      }
      const D = 18 * a * b * c * d - 4 * b ** 3 * d + b * b * c * c - 4 * a * c ** 3 - 27 * a * a * d * d;
      return [{ label: 'Discriminant Δ', value: D }, { label: 'Roots', value: D > 0 ? 'Three distinct real roots' : D === 0 ? 'A repeated root (all roots real)' : 'One real root and two complex conjugates' }];
    },
    formula: 'Quadratic: Δ = b² − 4ac. Cubic: Δ = 18abcd − 4b³d + b²c² − 4ac³ − 27a²d².' },

  { id: 'roots-of-unity', name: 'Roots of unity and nth roots calculator', type: 'calc', group: 'Complex numbers',
    desc: 'All n complex nth roots of 1 (roots of unity) or of any complex number, in rectangular and polar form.',
    keywords: ['roots of unity', 'nth roots', 'complex roots', 'de moivre', 'cube roots of unity', 'omega'],
    inputs: [I('n', 'n', 6, { min: 1, max: 360 }), T('z', 'Number z (1 for roots of unity)', '1')],
    compute({ n, z }) {
      const w = parseComplex(z, 'z');
      const r = cabs(w);
      if (r === 0) return [{ label: 'Roots', value: '0 (all n roots are 0)' }];
      const t = carg(w);
      const roots = Array.from({ length: n }, (_, k) => {
        const ang = (t + 2 * Math.PI * k) / n;
        return [k, cpolar(r ** (1 / n), ang), (ang * 180) / Math.PI];
      });
      return {
        rows: [
          { label: 'Principal root', value: cx(roots[0][1]) },
          { label: 'Modulus of each root', value: r ** (1 / n) },
          { label: 'Angle between roots', value: 360 / n, unit: '°' },
          { label: 'Sum of all roots', value: n === 1 ? cx(w) : '0' },
        ],
        table: { head: ['k', 'Root', 'Polar'], rows: roots.map(([k, v, a]) => [k, cx(v), `${fnum(r ** (1 / n))} ∠ ${fnum(a)}°`]) },
      };
    },
    formula: 'zₖ = |z|^(1/n) · (cos((θ + 2πk)/n) + i sin((θ + 2πk)/n)), k = 0 … n − 1' },

  { id: 'exponential-equation-solver', name: 'Log and exponential equation solver', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Solve a·bˣ = c, a·e^(bx) = c or a·log_b(x) = c for x.',
    keywords: ['exponential equation', 'logarithmic equation', 'solve for exponent', 'log equation', 'growth equation'],
    inputs: [S('kind', 'Equation', [['exp', 'a · bˣ = c'], ['nat', 'a · e^(b·x) = c'], ['log', 'a · log_b(x) = c']]), N('a', 'a', 3), N('b', 'b', 2), N('c', 'c', 96)],
    compute({ kind, a, b, c }) {
      if (a === 0) fail('a cannot be 0');
      let x;
      if (kind === 'exp') {
        if (!(b > 0) || b === 1) fail('Base b must be positive and not 1');
        if (!(c / a > 0)) fail('c / a must be positive: bˣ is always positive');
        x = Math.log(c / a) / Math.log(b);
      } else if (kind === 'nat') {
        if (b === 0) fail('b cannot be 0');
        if (!(c / a > 0)) fail('c / a must be positive: eˣ is always positive');
        x = Math.log(c / a) / b;
      } else {
        if (!(b > 0) || b === 1) fail('Base b must be positive and not 1');
        x = b ** (c / a);
      }
      const check = kind === 'exp' ? a * b ** x : kind === 'nat' ? a * Math.exp(b * x) : (a * Math.log(x)) / Math.log(b);
      return [
        { label: 'x', value: Math.abs(x - Math.round(x)) < 1e-12 ? Math.round(x) : x },
        { label: 'Steps', value: kind === 'exp' ? `bˣ = c/a = ${fnum(c / a)} → x = ln(${fnum(c / a)}) / ln(${fnum(b)})` : kind === 'nat' ? `x = ln(c/a) / b = ln(${fnum(c / a)}) / ${fnum(b)}` : `log_b(x) = ${fnum(c / a)} → x = ${fnum(b)}^${fnum(c / a)}` },
        { label: 'Check (left side)', value: check },
      ];
    },
    formula: 'a·bˣ = c ⇒ x = ln(c/a)/ln b · a·e^(bx) = c ⇒ x = ln(c/a)/b · a·log_b x = c ⇒ x = b^(c/a)' },
  // ---- Matrices, vectors and complex numbers ----
  { id: 'matrix-calculator', name: 'Matrix calculator (add, subtract, multiply)', type: 'calc', group: 'Linear algebra',
    desc: 'Add, subtract or multiply two matrices, multiply by a scalar, or raise a square matrix to a power, with exact fractions.',
    keywords: ['matrix', 'matrix multiplication', 'matrix addition', 'matrix power', 'aavyuh', 'linear algebra', 'scalar multiplication'],
    inputs: [
      TA('a', 'Matrix A (rows separated by ; or new lines)', '1 2\n3 4'),
      S('op', 'Operation', [['mul', 'A × B'], ['add', 'A + B'], ['sub', 'A − B'], ['scalar', 'k × A'], ['pow', 'Aᵏ (k = whole number)']]),
      TA('b', 'Matrix B', '5 6\n7 8', { required: false }), T('k', 'k (scalar or power)', '2', { required: false }),
    ],
    compute({ a, op, b, k }) {
      const A = parseMatrix(a, 'Matrix A', 8);
      let R;
      if (op === 'scalar' || op === 'pow') {
        const kf = Frac.parse(String(k ?? '').trim() || 'x', 'k');
        if (op === 'scalar') R = A.map((r) => r.map((x) => x.mul(kf)));
        else {
          if (A.length !== A[0].length) fail(`Aᵏ needs a square matrix (A is ${matSize(A)})`);
          if (!kf.isInt()) fail('The power k must be a whole number');
          let p = Number(kf.n);
          if (Math.abs(p) > 32) fail('The power k must be between −32 and 32');
          const base = p < 0 ? inverse(A) : A;
          p = Math.abs(p);
          R = identity(A.length);
          for (let i = 0; i < p; i++) R = matMul(R, base);
        }
      } else {
        const B = parseMatrix(b, 'Matrix B', 8);
        if (op === 'mul') R = matMul(A, B);
        else {
          if (matSize(A) !== matSize(B)) fail(`A (${matSize(A)}) and B (${matSize(B)}) must be the same size`);
          R = A.map((r, i) => r.map((x, j) => (op === 'add' ? x.add(B[i][j]) : x.sub(B[i][j]))));
        }
      }
      return { rows: [{ label: 'Result size', value: matSize(R) }, { label: 'Result', value: matStr(R) }], table: matTable(R, 'Result') };
    },
    formula: '(A + B)ᵢⱼ = Aᵢⱼ + Bᵢⱼ · (AB)ᵢⱼ = Σₖ Aᵢₖ Bₖⱼ (columns of A must equal rows of B)' },

  { id: 'matrix-determinant', name: 'Matrix determinant calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Exact determinant of a square matrix (up to 10×10) by row reduction with fractions.',
    keywords: ['determinant', 'det', 'matrix determinant', 'saarnik', '3x3 determinant', 'singular matrix'],
    inputs: [TA('m', 'Square matrix (rows separated by ; or new lines)', '2 -3 1\n2 0 -1\n1 4 5')],
    compute({ m }) {
      const A = parseMatrix(m);
      if (A.length !== A[0].length) fail(`Matrix must be square (got ${matSize(A)})`);
      const { det } = rref(A);
      const rows = [{ label: 'Determinant', value: fracVal(det) }, { label: 'Singular?', value: det.isZero() ? 'Yes (no inverse)' : 'No (invertible)' }];
      if (A.length === 2) rows.push({ label: 'Formula', value: `(${A[0][0]})(${A[1][1]}) − (${A[0][1]})(${A[1][0]})` });
      return rows;
    },
    formula: 'Row-reduce to triangular form; det = (−1)^swaps × product of pivots. 2×2: ad − bc.' },

  { id: 'matrix-inverse', name: 'Matrix inverse calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Exact inverse of a square matrix using Gauss–Jordan elimination, shown as fractions.',
    keywords: ['matrix inverse', 'inverse matrix', 'A inverse', 'vyutkram', 'gauss jordan', 'invert matrix'],
    inputs: [TA('m', 'Square matrix', '4 7\n2 6')],
    compute({ m }) {
      const A = parseMatrix(m);
      const inv = inverse(A);
      return { rows: [{ label: 'A⁻¹', value: matStr(inv) }, { label: 'det(A)', value: fracVal(rref(A).det) }], table: matTable(inv, 'A⁻¹') };
    },
    formula: 'Row-reduce [A | I] to [I | A⁻¹]. 2×2: (1/(ad − bc)) [d −b; −c a].' },

  { id: 'matrix-transpose', name: 'Matrix transpose calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Transpose of any matrix (swap rows and columns), and whether it is symmetric.',
    keywords: ['transpose', 'matrix transpose', 'A transpose', 'symmetric matrix', 'pakshantar'],
    inputs: [TA('m', 'Matrix', '1 2 3\n4 5 6')],
    compute({ m }) {
      const A = parseMatrix(m);
      const T_ = transpose(A);
      const sq = A.length === A[0].length;
      return {
        rows: [{ label: 'Aᵀ', value: matStr(T_) }, { label: 'Size', value: `${matSize(A)} → ${matSize(T_)}` }, sq && { label: 'Symmetric (A = Aᵀ)?', value: yesNo(matStr(A) === matStr(T_)) }],
        table: matTable(T_, 'Aᵀ'),
      };
    },
    formula: '(Aᵀ)ᵢⱼ = Aⱼᵢ' },

  { id: 'matrix-rank', name: 'Matrix rank calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Rank and nullity of any matrix from its exact row echelon form.',
    keywords: ['rank', 'matrix rank', 'nullity', 'linearly independent', 'kot'],
    inputs: [TA('m', 'Matrix', '1 2 3\n2 4 6\n1 0 1')],
    compute({ m }) {
      const A = parseMatrix(m);
      const { rank, pivots } = rref(A);
      return [
        { label: 'Rank', value: rank, fmt: 'int' },
        { label: 'Nullity (columns − rank)', value: A[0].length - rank, fmt: 'int' },
        { label: 'Pivot columns', value: pivots.length ? pivots.map((p) => p + 1).join(', ') : 'none' },
        { label: 'Full rank?', value: yesNo(rank === Math.min(A.length, A[0].length)) },
      ];
    },
    formula: 'Rank = number of pivots (non-zero rows) in row echelon form; rank + nullity = number of columns.' },

  { id: 'matrix-eigenvalues', name: 'Eigenvalue and eigenvector calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Real and complex eigenvalues of a 2×2, 3×3 or 4×4 matrix with eigenvectors for the real ones.',
    keywords: ['eigenvalues', 'eigenvectors', 'characteristic polynomial', 'eigen', 'swaguna', 'diagonalize'],
    inputs: [TA('m', 'Square matrix (2×2 to 4×4)', '2 0 0\n0 3 4\n0 4 9')],
    compute({ m }) {
      const A = parseMatrix(m, 'Matrix', 4);
      const n = A.length;
      if (n !== A[0].length) fail(`Matrix must be square (got ${matSize(A)})`);
      if (n < 2) fail('Enter at least a 2×2 matrix');
      const F = A.map((r) => r.map((x) => x.toNumber()));
      const cp = charPoly(F);
      if (!cp.every(Number.isFinite)) fail('Entries are too large');
      const vals = polyRoots(cp);
      const scale = Math.max(1, ...F.flat().map(Math.abs));
      const clean = (z) => C(Math.abs(z.re) < 1e-12 * scale ? 0 : z.re, Math.abs(z.im) < 1e-9 * scale ? 0 : z.im);
      const lam = vals.map(clean);
      return {
        rows: [
          ...lam.map((z, i) => ({ label: `λ${SUB[i]}`, value: z.im === 0 ? z.re : cx(z) })),
          { label: 'Characteristic polynomial', value: polyString([...cp].reverse(), 'λ') },
          { label: 'Trace (sum of λ)', value: F.reduce((s, r, i) => s + r[i], 0) },
          { label: 'Determinant (product of λ)', value: fracVal(rref(A).det) },
        ],
        table: { head: ['λ', 'Eigenvector'], rows: lam.map((z) => [z.im === 0 ? z.re : cx(z), z.im === 0 ? eigVec(F, z.re) : 'complex (not shown)']) },
      };
    },
    formula: 'Eigenvalues solve det(A − λI) = 0; eigenvectors span the null space of A − λI.',
    note: 'Computed in floating point; eigenvectors are scaled so the largest component is 1.' },

  { id: 'matrix-rref', name: 'RREF calculator (row reduction)', type: 'calc', group: 'Linear algebra',
    desc: 'Reduced row echelon form of any matrix with exact fractions, pivot columns and rank.',
    keywords: ['rref', 'row echelon form', 'gauss jordan', 'row reduction', 'echelon', 'reduce matrix'],
    inputs: [TA('m', 'Matrix', '1 2 -1 -4\n2 3 -1 -11\n-2 0 -3 22')],
    compute({ m }) {
      const A = parseMatrix(m);
      const { R, rank, pivots } = rref(A);
      return {
        rows: [{ label: 'RREF', value: matStr(R) }, { label: 'Rank', value: rank, fmt: 'int' }, { label: 'Pivot columns', value: pivots.length ? pivots.map((p) => p + 1).join(', ') : 'none' }],
        table: matTable(R, 'Reduced row echelon form'),
      };
    },
    formula: 'Gauss–Jordan: scale each pivot to 1 and clear every other entry in its column.' },

  { id: 'vector-dot-cross', name: 'Dot and cross product calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Dot product, cross product (3D), angle between and projection of two vectors.',
    keywords: ['dot product', 'cross product', 'scalar product', 'vector product', 'angle between vectors', 'projection', 'sadish'],
    inputs: [T('u', 'Vector u (comma separated)', '1, 2, 3'), T('v', 'Vector v', '4, -5, 6')],
    compute({ u, v }) {
      const a = vec(u, 'Vector u', 2, 10);
      const b = vec(v, 'Vector v', 2, 10);
      if (a.length !== b.length) fail(`u has ${a.length} components but v has ${b.length}`);
      const dot = sum(a.map((x, i) => x * b[i]));
      const na = Math.hypot(...a);
      const nb = Math.hypot(...b);
      const rows = [{ label: 'u · v', value: dot }];
      if (a.length === 3) {
        const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        rows.push({ label: 'u × v', value: `(${c.map((x) => fnum(x)).join(', ')})` }, { label: '|u × v| (parallelogram area)', value: Math.hypot(...c) });
      } else if (a.length === 2) rows.push({ label: 'u × v (z-component)', value: a[0] * b[1] - a[1] * b[0] });
      if (na > 0 && nb > 0) {
        const cos = Math.max(-1, Math.min(1, dot / (na * nb)));
        rows.push({ label: 'Angle between', value: (Math.acos(cos) * 180) / Math.PI, unit: '°' }, { label: 'Scalar projection of u on v', value: dot / nb }, { label: 'Orthogonal?', value: yesNo(Math.abs(cos) < 1e-12) });
      }
      rows.push({ label: '|u|', value: na }, { label: '|v|', value: nb });
      return rows;
    },
    formula: 'u·v = Σuᵢvᵢ = |u||v|cos θ; u × v = (u₂v₃ − u₃v₂, u₃v₁ − u₁v₃, u₁v₂ − u₂v₁)' },

  { id: 'vector-magnitude-angle', name: 'Vector magnitude and direction calculator', type: 'calc', group: 'Linear algebra',
    desc: 'Length, unit vector and direction angles of a 2D or 3D vector, from components or two points.',
    keywords: ['vector magnitude', 'vector length', 'unit vector', 'direction angle', 'direction cosines', 'norm'],
    inputs: [T('v', 'Vector components (or end point)', '3, 4'), T('p', 'Start point (optional)', '', { required: false })],
    compute({ v, p }) {
      let a = vec(v, 'Vector', 2, 3);
      if (String(p ?? '').trim()) {
        const s = vec(p, 'Start point', 2, 3);
        if (s.length !== a.length) fail('Start point and end point need the same number of coordinates');
        a = a.map((x, i) => x - s[i]);
      }
      const mag = Math.hypot(...a);
      const rows = [{ label: 'Magnitude |v|', value: mag }, { label: 'Vector', value: `(${a.map((x) => fnum(x)).join(', ')})` }];
      if (mag === 0) return [...rows, { label: 'Direction', value: 'Zero vector has no direction' }];
      rows.push({ label: 'Unit vector', value: `(${a.map((x) => fnum(x / mag)).join(', ')})` });
      if (a.length === 2) {
        let d = (Math.atan2(a[1], a[0]) * 180) / Math.PI;
        if (d < 0) d += 360;
        rows.push({ label: 'Direction angle (from +x)', value: d, unit: '°' });
      } else {
        ['α (to x-axis)', 'β (to y-axis)', 'γ (to z-axis)'].forEach((l, i) => rows.push({ label: l, value: (Math.acos(a[i] / mag) * 180) / Math.PI, unit: '°' }));
      }
      return rows;
    },
    formula: '|v| = √(x² + y² [+ z²]); unit vector v/|v|; direction θ = atan2(y, x), cos α = x/|v|' },

  { id: 'complex-calculator', name: 'Complex number calculator', type: 'calc', group: 'Complex numbers',
    desc: 'Add, subtract, multiply, divide and raise complex numbers to powers; modulus, argument and conjugate.',
    keywords: ['complex number', 'imaginary', 'a+bi', 'complex arithmetic', 'sammishra sankhya', 'iota', 'conjugate'],
    inputs: [T('z1', 'z₁', '3 + 4i'), S('op', 'Operation', [['*', 'z₁ × z₂'], ['+', 'z₁ + z₂'], ['-', 'z₁ − z₂'], ['/', 'z₁ ÷ z₂'], ['^', 'z₁ ^ z₂']]), T('z2', 'z₂', '1 - 2i')],
    compute({ z1, op, z2 }) {
      const a = parseComplex(z1, 'z₁');
      const b = parseComplex(z2, 'z₂');
      if (op === '/' && cabs(b) === 0) fail('Cannot divide by zero');
      if (op === '^' && cabs(a) === 0 && !(b.re > 0)) fail('0 raised to that power is undefined');
      const r = { '+': cadd, '-': csub, '*': cmul, '/': cdiv, '^': cpow }[op](a, b);
      if (!Number.isFinite(r.re) || !Number.isFinite(r.im)) fail('Result is too large');
      return [
        { label: 'Result', value: cx(r) },
        { label: 'Modulus |result|', value: cabs(r) },
        { label: 'Argument', value: (carg(r) * 180) / Math.PI, unit: '°' },
        { label: 'Polar form', value: `${fnum(cabs(r))} ∠ ${fnum((carg(r) * 180) / Math.PI)}°` },
        { label: 'Conjugate', value: cx(C(r.re, -r.im)) },
        op === '^' && { label: 'Note', value: 'Principal value (using the principal logarithm)' },
      ];
    },
    formula: '(a+bi)(c+di) = (ac − bd) + (ad + bc)i; (a+bi)/(c+di) = (a+bi)(c−di)/(c² + d²); z^w = e^(w ln z)' },

  { id: 'complex-polar-rectangular', name: 'Complex polar ↔ rectangular converter', type: 'calc', group: 'Complex numbers',
    desc: 'Convert a complex number between rectangular a + bi and polar r∠θ / exponential re^(iθ) forms.',
    keywords: ['polar form', 'rectangular form', 'complex polar', 'euler form', 'modulus argument', 'phasor'],
    inputs: [
      S('dir', 'Convert', [['r2p', 'Rectangular → polar'], ['p2r', 'Polar → rectangular']]),
      T('z', 'a + bi (rectangular)', '1 + i', { required: false }), N('r', 'r (modulus)', 2), N('t', 'θ (angle)', 60), S('u', 'Angle unit', ANGLE_OPTS),
    ],
    compute({ dir, z, r, t, u }) {
      let w;
      if (dir === 'p2r') {
        w = cpolar(r, toRad(t, u));
        if (u === 'deg' && Number.isInteger(t / 90)) w = C(Math.round(w.re * 1e12) / 1e12, Math.round(w.im * 1e12) / 1e12);
      } else w = parseComplex(String(z ?? '').trim() || 'x', 'a + bi');
      if (!Number.isFinite(w.re) || !Number.isFinite(w.im)) fail('Value is too large');
      const mod = cabs(w);
      const th = carg(w);
      return [
        { label: 'Rectangular', value: cx(w) },
        { label: 'Modulus r', value: mod },
        { label: 'Argument θ (degrees)', value: (th * 180) / Math.PI, unit: '°' },
        { label: 'Argument θ (radians)', value: th },
        { label: 'Polar form', value: `${fnum(mod)} ∠ ${fnum((th * 180) / Math.PI)}°` },
        { label: 'Exponential form', value: `${fnum(mod)} e^(${fnum(th)}i)` },
      ];
    },
    formula: 'r = √(a² + b²), θ = atan2(b, a); a = r cos θ, b = r sin θ' },
  // ---- Calculus ----
  { id: 'derivative-calculator', name: 'Derivative calculator (numeric)', type: 'calc', group: 'Calculus',
    desc: 'First, second and third derivatives of f(x) at a point, plus the tangent line.',
    keywords: ['derivative', 'differentiation', 'slope at a point', 'tangent line', 'avkalan', 'f prime', 'rate of change'],
    inputs: [FX('x^3 - 2*sin(x)'), N('x0', 'At x =', 1)],
    compute({ f, x0 }) {
      const fx = fnOf(f);
      const y = evalAt(fx, x0);
      let d = null;
      try {
        const c = taylor(f, 'x', x0, 4);
        if (c.every(Number.isFinite)) d = [c[1], 2 * c[2], 6 * c[3]];
      } catch (e) { if (!(e instanceof UserError)) throw e; }
      const h = 1e-5 * Math.max(1, Math.abs(x0));
      const cd = (fx(x0 + h) - fx(x0 - h)) / (2 * h);
      if (!d) {
        const h2 = 1e-3 * Math.max(1, Math.abs(x0));
        d = [cd, (fx(x0 + h2) - 2 * y + fx(x0 - h2)) / (h2 * h2), null];
        if (!Number.isFinite(d[0])) fail(`f(x) is not differentiable at x = ${fnum(x0)}`);
      }
      const clean = (v) => (Math.abs(v) < 1e-13 ? 0 : v);
      return [
        { label: `f′(${fnum(x0)})`, value: clean(d[0]) },
        Number.isFinite(d[1]) && { label: `f″(${fnum(x0)})`, value: clean(d[1]) },
        d[2] !== null && Number.isFinite(d[2]) && { label: `f‴(${fnum(x0)})`, value: clean(d[2]) },
        { label: `f(${fnum(x0)})`, value: y },
        { label: 'Tangent line', value: `y = ${polyString([y - clean(d[0]) * x0, clean(d[0])])}` },
        Number.isFinite(cd) && { label: 'Central-difference check', value: cd },
      ];
    },
    formula: 'f′(a) = lim (f(a + h) − f(a))/h. Computed with automatic differentiation; tangent: y = f(a) + f′(a)(x − a).',
    note: 'Trig functions use radians.' },

  { id: 'definite-integral-calculator', name: 'Definite integral calculator (numeric)', type: 'calc', group: 'Calculus',
    desc: 'Numerically integrate f(x) from a to b (infinite limits allowed) with adaptive Gauss–Kronrod quadrature.',
    keywords: ['integral', 'definite integral', 'area under curve', 'integration', 'samakalan', 'numerical integration', 'quadrature'],
    inputs: [FX('x^2'), T('a', 'Lower limit a', '0', { help: 'Number, pi, or -inf' }), T('b', 'Upper limit b', '3', { help: 'Number, pi, or inf' })],
    compute({ f, a, b }) {
      const fx = fnOf(f);
      const lo = limIn(a, 'a');
      const hi = limIn(b, 'b');
      let sign = 1;
      let [p, q] = [lo, hi];
      if (p > q) { [p, q] = [q, p]; sign = -1; }
      let g = fx;
      let A = p;
      let B = q;
      if (p === -Infinity && q === Infinity) { g = (t) => { const s = 1 - t * t; return (fx(t / s) * (1 + t * t)) / (s * s); }; A = -1; B = 1; }
      else if (q === Infinity) { g = (t) => fx(p + t / (1 - t)) / ((1 - t) * (1 - t)); A = 0; B = 1; }
      else if (p === -Infinity) { g = (t) => fx(q - t / (1 - t)) / ((1 - t) * (1 - t)); A = 0; B = 1; }
      const { value, err } = integrate(g, A, B);
      const v = sign * value;
      return [
        { label: `∫ f(x) dx from ${a} to ${b}`.slice(0, 80), value: Math.abs(v) < 1e-14 ? 0 : v },
        { label: 'Estimated error', value: err },
        err > 1e-6 * Math.max(1, Math.abs(v)) && { label: 'Warning', value: 'Accuracy is limited: the integrand may be singular or oscillate strongly' },
      ];
    },
    formula: '∫ₐᵇ f(x) dx by adaptive 15-point Gauss–Kronrod; infinite limits are mapped with x = t/(1 − t).',
    note: 'Trig functions use radians.' },

  { id: 'limit-calculator', name: 'Limit calculator (numeric)', type: 'calc', group: 'Calculus',
    desc: 'Estimate lim f(x) as x → a (or ±∞) from the left, right or both sides, detecting infinite limits.',
    keywords: ['limit', 'limits', 'x approaches', 'one sided limit', 'seema', 'lhopital', 'limit at infinity'],
    inputs: [FX('sin(x)/x'), T('a', 'x approaches', '0', { help: 'Number, pi, inf or -inf' }), S('side', 'Side', [['both', 'Both sides'], ['right', 'From the right (x → a⁺)'], ['left', 'From the left (x → a⁻)']])],
    compute({ f, a, side }) {
      const fx = fnOf(f);
      const x0 = limIn(a, 'a');
      const hs = Array.from({ length: 11 }, (_, i) => 0.1 / 2 ** i);
      const s = Number.isFinite(x0) ? Math.max(1, Math.abs(x0)) : 1;
      const sides = !Number.isFinite(x0) ? [x0 > 0 ? 'inf' : '-inf'] : side === 'both' ? ['left', 'right'] : [side];
      const at = (sd, h) => (sd === 'inf' ? 1 / h : sd === '-inf' ? -1 / h : sd === 'right' ? x0 + h * s : x0 - h * s);
      const res = sides.map((sd) => ({ sd, ...sideLimit(hs.map((h) => fx(at(sd, h)))) }));
      const show = (r) => (r.kind === 'num' ? fnum(r.v) : r.kind === 'inf' ? (r.v > 0 ? '∞' : '−∞') : 'does not exist');
      let main;
      if (res.length === 2 && show(res[0]) !== show(res[1])) main = 'Does not exist (left and right limits differ)';
      else main = res[0].kind === 'num' ? res[0].v : show(res[0]);
      return {
        rows: [
          { label: 'Limit', value: main },
          ...(res.length === 2 ? res.map((r) => ({ label: r.sd === 'left' ? 'Left limit (x → a⁻)' : 'Right limit (x → a⁺)', value: show(r) })) : []),
          res.some((r) => r.kind === 'osc') && { label: 'Note', value: 'Values oscillate or do not settle' },
        ],
        table: {
          head: ['x', 'f(x)'],
          rows: res.flatMap((r) => hs.filter((_, i) => i % 2 === 0).map((h) => { const x = at(r.sd, h); const y = fx(x); return [x, Number.isFinite(y) ? y : '—']; })),
          caption: 'Values approaching the limit',
        },
      };
    },
    formula: 'f is sampled at x = a ± h for h = 0.1, 0.05, …, then Richardson/Neville extrapolation to h = 0. Growing values signal ±∞.' },

  { id: 'taylor-series', name: 'Taylor series calculator', type: 'calc', group: 'Calculus',
    desc: 'Taylor (or Maclaurin) polynomial of f(x) about x = a up to order 20, with the approximation at a point.',
    keywords: ['taylor series', 'maclaurin series', 'power series', 'series expansion', 'taylor polynomial'],
    inputs: [FX('exp(x)'), N('a', 'About x = a', 0), I('n', 'Order', 5, { min: 0, max: 20 }), N('at', 'Compare at x =', 0.5)],
    compute({ f, a, n, at }) {
      const c = taylor(f, 'x', a, n + 1).map((v) => (Math.abs(v) < 1e-15 ? 0 : v));
      if (!c.every(Number.isFinite)) fail(`f(x) is not smooth at x = ${fnum(a)}`);
      const v = a === 0 ? 'x' : `(x ${a < 0 ? '+' : '−'} ${fnum(Math.abs(a))})`;
      const terms = c.map((k, i) => [k, i]).filter(([k]) => k !== 0).map(([k, i]) => {
        const coef = i > 0 && Math.abs(k) === 1 ? '' : fnum(Math.abs(k));
        return [k < 0 ? '−' : '+', coef + (i === 0 ? '' : i === 1 ? v : `${v}${sup(i)}`)];
      });
      const str = terms.length ? terms.map(([sg, t], i) => (i === 0 ? (sg === '−' ? '−' : '') + t : ` ${sg} ${t}`)).join('') : '0';
      const approx = c.reduceRight((s, k) => s * (at - a) + k, 0);
      const exact = fnOf(f)(at);
      let fact = 1;
      return {
        rows: [
          { label: `Taylor polynomial (order ${n})`, value: str },
          { label: `Approximation at x = ${fnum(at)}`, value: approx },
          Number.isFinite(exact) && { label: `Actual f(${fnum(at)})`, value: exact },
          Number.isFinite(exact) && { label: 'Error', value: Math.abs(exact - approx) },
        ],
        table: { head: ['k', 'f⁽ᵏ⁾(a)', 'Coefficient f⁽ᵏ⁾(a)/k!'], rows: c.map((k, i) => { if (i) fact *= i; return [i, k * fact, k]; }) },
      };
    },
    formula: 'f(x) ≈ Σₖ f⁽ᵏ⁾(a)/k! · (x − a)ᵏ. Derivatives are computed exactly by automatic differentiation.',
    note: 'Trig functions use radians.' },

  ...[
    ['riemann-sum-calculator', 'Riemann sum calculator', 'Left, right or midpoint Riemann sum of f(x) on [a, b] with n rectangles.', ['riemann sum', 'left riemann', 'right riemann', 'midpoint rule', 'rectangle method'], 'Σ f(xᵢ*)·Δx with Δx = (b − a)/n; xᵢ* is the left end, right end or midpoint of each strip.'],
    ['simpsons-rule-calculator', 'Simpson’s rule calculator', 'Approximate ∫ f(x) dx on [a, b] with Simpson’s 1/3 rule (n even).', ['simpson rule', 'simpsons 1/3', 'numerical integration', 'parabolic rule'], '(Δx/3)[f(x₀) + 4f(x₁) + 2f(x₂) + 4f(x₃) + … + f(xₙ)], n even'],
    ['trapezoidal-rule-calculator', 'Trapezoidal rule calculator', 'Approximate ∫ f(x) dx on [a, b] with the trapezoidal rule.', ['trapezoidal rule', 'trapezium rule', 'numerical integration', 'trapezoid method'], '(Δx/2)[f(x₀) + 2f(x₁) + … + 2f(xₙ₋₁) + f(xₙ)]'],
  ].map(([id, name, desc, kw, formula]) => ({
    id, name, type: 'calc', group: 'Calculus', desc, keywords: [...kw, 'area under curve', 'integral approximation'],
    inputs: [
      FX('x^2'), N('a', 'a (start)', 0), N('b', 'b (end)', 2), I('n', 'Number of subintervals n', 4, { min: 1, max: 100000 }),
      id.startsWith('riemann') && S('m', 'Sample point', [['left', 'Left'], ['right', 'Right'], ['mid', 'Midpoint']]),
    ].filter(Boolean),
    compute({ f, a, b, n, m }) {
      const fx = fnOf(f);
      if (a === b) fail('a and b must differ');
      if (id.startsWith('simpson') && n % 2) fail('Simpson’s rule needs an even n');
      const dx = (b - a) / n;
      const pts = [];
      let S_ = 0;
      for (let i = 0; i <= n; i++) {
        let x;
        let w;
        if (id.startsWith('riemann')) {
          if (i === n) break;
          x = a + (i + (m === 'left' ? 0 : m === 'right' ? 1 : 0.5)) * dx;
          w = 1;
        } else {
          x = a + i * dx;
          w = id.startsWith('trap') ? (i === 0 || i === n ? 1 : 2) : i === 0 || i === n ? 1 : i % 2 ? 4 : 2;
        }
        const y = evalAt(fx, x);
        S_ += w * y;
        if (pts.length < 50) pts.push([i, x, y, w]);
      }
      const approx = S_ * (id.startsWith('riemann') ? dx : id.startsWith('trap') ? dx / 2 : dx / 3);
      let ref = null;
      try { ref = integrate(fx, a, b).value; } catch (e) { if (!(e instanceof UserError)) throw e; }
      return {
        rows: [
          { label: 'Approximation', value: approx },
          { label: 'Δx', value: dx },
          ref !== null && { label: 'Accurate integral', value: ref },
          ref !== null && { label: 'Absolute error', value: Math.abs(approx - ref) },
        ],
        table: { head: ['i', 'xᵢ', 'f(xᵢ)', 'Weight'], rows: pts, caption: n > 50 ? 'First 50 points' : 'Sample points' },
      };
    },
    formula,
    note: 'Trig functions use radians.',
  })),

  { id: 'newton-raphson', name: 'Newton–Raphson root finder', type: 'calc', group: 'Calculus',
    desc: 'Find a root of f(x) = 0 with Newton’s method from a starting guess, showing every iteration.',
    keywords: ['newton raphson', 'newtons method', 'root finding', 'solve equation numerically', 'zero of function', 'iteration'],
    inputs: [FX('x^3 - 2x - 5'), N('x0', 'Starting guess x₀', 2), N('tol', 'Tolerance', 1e-12, { min: 1e-15, max: 1 }), I('max', 'Maximum iterations', 50, { min: 1, max: 100 })],
    compute({ f, x0, tol, max }) {
      const fx = fnOf(f);
      const deriv = (x) => {
        try { const c = taylor(f, 'x', x, 2); if (c.every(Number.isFinite)) return c[1]; } catch (e) { if (!(e instanceof UserError)) throw e; }
        const h = 1e-6 * Math.max(1, Math.abs(x));
        return (fx(x + h) - fx(x - h)) / (2 * h);
      };
      let x = x0;
      const rows = [];
      let ok = false;
      for (let i = 0; i < max; i++) {
        const y = evalAt(fx, x);
        const d = deriv(x);
        rows.push([i, x, y, Number.isFinite(d) ? d : '—']);
        if (y === 0) { ok = true; break; }
        if (!Number.isFinite(d) || d === 0) fail(`The derivative is ${d === 0 ? 'zero' : 'undefined'} at x = ${fnum(x)}; try another starting guess`);
        const nx = x - y / d;
        if (!Number.isFinite(nx)) fail('The iteration diverged; try another starting guess');
        const done = Math.abs(nx - x) <= tol * Math.max(1, Math.abs(nx));
        x = nx;
        if (done) { ok = true; rows.push([i + 1, x, fx(x), '']); break; }
      }
      const fr = fx(x);
      return {
        rows: [
          { label: ok ? 'Root x' : 'Last estimate', value: x },
          { label: 'f(x) at estimate', value: Number.isFinite(fr) ? fr : 'not finite' },
          { label: 'Iterations', value: rows.length - 1, fmt: 'int' },
          { label: 'Converged?', value: ok ? 'Yes' : `No (stopped after ${max} iterations)` },
        ],
        table: { head: ['n', 'xₙ', 'f(xₙ)', 'f′(xₙ)'], rows: rows.map((r) => r.map((v) => (typeof v === 'number' && !Number.isFinite(v) ? '—' : v))) },
      };
    },
    formula: 'xₙ₊₁ = xₙ − f(xₙ)/f′(xₙ), stopping when |xₙ₊₁ − xₙ| ≤ tolerance × max(1, |xₙ₊₁|).',
    note: 'Trig functions use radians.' },
  // ---- Graphing ----
  { id: 'function-plotter', name: 'Function plotter (graphing calculator)', type: 'custom', group: 'Functions and graphs',
    desc: 'Plot one or more functions y = f(x) on a zoomable grid with automatic y-range and coordinates under the cursor.',
    keywords: ['graph', 'function plotter', 'graphing calculator', 'plot function', 'desmos', 'curve', 'aalekh', 'plot y='],
    formula: 'Each f(x) is sampled at about 800 points; gaps and vertical asymptotes are detected and not joined.',
    note: 'Trig functions use radians. Separate several functions with new lines.',
    render(root, { h }) {
      const fs = h('textarea', { rows: 3, id: 'pl-f', spellcheck: false }, 'sin(x)\nx^2/4 - 1');
      const xa = h('input', { id: 'pl-x0', value: '-2pi', inputmode: 'text' });
      const xb = h('input', { id: 'pl-x1', value: '2pi', inputmode: 'text' });
      const ya = h('input', { id: 'pl-y0', value: '', placeholder: 'auto' });
      const yb = h('input', { id: 'pl-y1', value: '', placeholder: 'auto' });
      const build = () => {
        const lines = fs.value.split('\n').map((l) => l.trim().replace(/^y\s*=\s*/i, '')).filter(Boolean).slice(0, 6);
        if (!lines.length) fail('Enter at least one function of x');
        const x0 = rangeIn(xa.value, 'x min');
        const x1 = rangeIn(xb.value, 'x max');
        if (!(x1 > x0)) fail('x max must be greater than x min');
        const curves = lines.map((src) => ({ label: `y = ${src}`, pts: sampleFn(fnOf(src), x0, x1, 800) }));
        const yr = autoRange(curves.flatMap((c) => c.pts.map((p) => p[1])));
        if (ya.value.trim()) yr[0] = rangeIn(ya.value, 'y min');
        if (yb.value.trim()) yr[1] = rangeIn(yb.value, 'y max');
        if (!(yr[1] > yr[0])) fail('y max must be greater than y min');
        return { curves, xr: [x0, x1], yr };
      };
      return plotUI(root, h, [
        h('label', { class: 'field wide', for: 'pl-f' }, h('span', { class: 'lbl' }, 'Functions of x (one per line)'), fs),
        fieldOf(h, 'pl-x0', 'x min', xa), fieldOf(h, 'pl-x1', 'x max', xb), fieldOf(h, 'pl-y0', 'y min', ya), fieldOf(h, 'pl-y1', 'y max', yb),
      ], [fs, xa, xb, ya, yb], build, false);
    } },

  { id: 'parametric-polar-plotter', name: 'Parametric and polar plotter', type: 'custom', group: 'Functions and graphs',
    desc: 'Plot parametric curves (x(t), y(t)) or polar curves r(θ) with equal axis scaling.',
    keywords: ['parametric plot', 'polar plot', 'polar graph', 'rose curve', 'cardioid', 'lissajous', 'spiral', 'r theta'],
    formula: 'Polar: x = r(θ)·cos θ, y = r(θ)·sin θ. Use t (or theta) as the parameter.',
    note: 'Angles are in radians.',
    render(root, { h }) {
      const mode = h('select', { id: 'pp-m', value: 'polar' }, h('option', { value: 'polar' }, 'Polar r(θ)'), h('option', { value: 'param' }, 'Parametric x(t), y(t)'));
      const fa = h('input', { id: 'pp-a', value: '2 sin(4t)' });
      const fb = h('input', { id: 'pp-b', value: 'sin(3t)' });
      const ta = h('input', { id: 'pp-t0', value: '0' });
      const tb = h('input', { id: 'pp-t1', value: '2pi' });
      const la = h('span', { class: 'lbl' }, 'r(t)');
      const fbWrap = fieldOf(h, 'pp-b', 'y(t)', fb);
      const sync = () => { la.textContent = mode.value === 'polar' ? 'r(t)' : 'x(t)'; fbWrap.hidden = mode.value === 'polar'; };
      sync();
      mode.addEventListener('change', () => {
        fa.value = mode.value === 'polar' ? '2 sin(4t)' : 'cos(3t)';
        fb.value = 'sin(2t)';
        sync();
      });
      const fn = (src) => { const g = compile(src, { vars: ['t', 'theta'] }); return (t) => g({ t, theta: t }); };
      const build = () => {
        const t0 = rangeIn(ta.value, 't min');
        const t1 = rangeIn(tb.value, 't max');
        if (!(t1 > t0)) fail('t max must be greater than t min');
        const pts = mode.value === 'polar' ? samplePolar(fn(fa.value), t0, t1, 1500) : sampleParam(fn(fa.value), fn(fb.value), t0, t1, 1500);
        const xr = autoRange(pts.map((p) => p[0]));
        const yr = autoRange(pts.map((p) => p[1]));
        return { curves: [{ label: mode.value === 'polar' ? `r = ${fa.value}` : `(${fa.value}, ${fb.value})`, pts }], xr, yr };
      };
      return plotUI(root, h, [
        fieldOf(h, 'pp-m', 'Curve type', mode), h('label', { class: 'field', for: 'pp-a' }, la, fa), fbWrap,
        fieldOf(h, 'pp-t0', 't min', ta), fieldOf(h, 'pp-t1', 't max', tb),
      ], [mode, fa, fb, ta, tb], build, true);
    } },

  

  { id: 'distance-midpoint-calculator', name: 'Distance and midpoint calculator', type: 'calc', group: 'Functions and graphs',
    desc: 'Distance, midpoint and slope between two points in 2D or 3D.',
    keywords: ['distance formula', 'midpoint formula', 'distance between two points', 'doori', 'section formula', 'coordinate geometry'],
    inputs: [S('dim', 'Space', [['2', '2D (x, y)'], ['3', '3D (x, y, z)']]), N('x1', 'x₁', 1), N('y1', 'y₁', 2), N('z1', 'z₁ (3D)', 0), N('x2', 'x₂', 4), N('y2', 'y₂', 6), N('z2', 'z₂ (3D)', 0)],
    compute({ dim, x1, y1, z1, x2, y2, z2 }) {
      const three = dim === '3';
      const d = three ? [x2 - x1, y2 - y1, z2 - z1] : [x2 - x1, y2 - y1];
      const dist = Math.hypot(...d);
      const mid = three ? [(x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2] : [(x1 + x2) / 2, (y1 + y2) / 2];
      const sq = sum(d.map((v) => v * v));
      const r = Math.round(Math.sqrt(sq));
      return [
        { label: 'Distance', value: dist },
        Number.isInteger(sq) && r * r !== sq && sq < 1e12 && { label: 'Exact distance', value: `√${sq}` },
        { label: 'Midpoint', value: `(${mid.map((v) => fnum(v)).join(', ')})` },
        { label: three ? 'Δx, Δy, Δz' : 'Δx, Δy', value: d.map((v) => fnum(v)).join(', ') },
        !three && { label: 'Slope', value: d[0] === 0 ? (d[1] === 0 ? 'Same point' : 'Undefined (vertical)') : d[1] / d[0] },
      ];
    },
    formula: 'd = √((x₂ − x₁)² + (y₂ − y₁)² [+ (z₂ − z₁)²]); midpoint = ((x₁ + x₂)/2, (y₁ + y₂)/2 [, (z₁ + z₂)/2])' },

  

  // ---- Primary school (Class 1–5) ----

  { id: 'place-value-face-value', name: 'Place value and face value', type: 'calc', group: 'Arithmetic',
    desc: 'Face value, place and place value of every digit of a number, with Indian (lakh, crore) or international periods.',
    keywords: ['place value', 'face value', 'place value chart', 'periods', 'lakh crore', 'million billion', 'class 3 maths', 'class 4 maths', 'class 5 maths', 'ncert', 'sthaniya maan', 'plase value'],
    inputs: [T('n', 'Number', '4,50,72,318.65', { maxLength: 40 }), S('sys', 'Period system', [['indian', 'Indian (lakh, crore)'], ['intl', 'International (million, billion)']])],
    compute({ n, sys }) {
      const p = parseDecimal(n, { label: 'Number' });
      const ds = digitsWithPlace(p);
      const period = (i) => (i < 0 ? 'Decimal part' : sys === 'indian' ? indianPeriod(i) : intlPeriod(i));
      return {
        rows: [
          { label: 'Number', value: `${groupDigits(p.int, sys)}${p.dec ? `.${p.dec}` : ''}` },
          { label: 'Indian grouping', value: groupDigits(p.int, 'indian') + (p.dec ? `.${p.dec}` : '') },
          { label: 'International grouping', value: groupDigits(p.int, 'intl') + (p.dec ? `.${p.dec}` : '') },
          { label: 'Digits', value: ds.length },
        ],
        table: { head: ['Digit (face value)', 'Place', 'Period', 'Place value'], rows: ds.map(([d, i]) => [d, placeName(i, sys), period(i), placeValueStr(d, i)]) },
      };
    },
    formula: 'Face value = the digit itself. Place value = digit × value of its place (ones, tens, hundreds, …; tenths, hundredths after the point).',
    note: 'Indian periods: ones, thousands, lakhs, crores (groups of 2 after the first 3 digits). International: ones, thousands, millions, billions (groups of 3).' },

  { id: 'expanded-form', name: 'Expanded form and standard form', type: 'calc', group: 'Arithmetic',
    desc: 'Write a number in expanded form (place values, powers of ten) or turn an expanded form back into a standard number.',
    keywords: ['expanded form', 'standard form', 'expanded notation', 'powers of 10', 'short form', 'class 4 maths', 'class 7 exponents', 'ncert', 'vistarit roop', 'expended form'],
    inputs: [S('mode', 'Convert', [['expand', 'Number → expanded form'], ['standard', 'Expanded form → number']]),
      T('n', 'Number or expanded form', '3,04,52,070.5', { maxLength: 300, help: 'For expanded → number, type e.g. 3000 + 400 + 5 or 3×10^3 + 4×10^2 + 5' })],
    compute({ mode, n }) {
      if (mode === 'standard') {
        let v;
        try { v = compile(String(n).replace(/,/g, ''), { vars: [] })({}); } catch (e) { if (e instanceof UserError) fail(`Could not read the expanded form: ${e.message}`); throw e; }
        if (!Number.isFinite(v)) fail('The expanded form does not give a finite number');
        const r = Number(v.toPrecision(15));
        const neg = r < 0;
        const [ip, dp] = Math.abs(r).toFixed(Math.abs(r) >= 1e15 ? 0 : 10).replace(/\.?0+$/, '').split('.');
        return [
          { label: 'Standard form', value: r },
          Math.abs(r) < 1e15 && { label: 'With Indian commas', value: `${neg ? '−' : ''}${groupDigits(ip, 'indian')}${dp ? `.${dp}` : ''}` },
          Math.abs(r) < 1e15 && { label: 'With international commas', value: `${neg ? '−' : ''}${groupDigits(ip, 'intl')}${dp ? `.${dp}` : ''}` },
        ];
      }
      const p = parseDecimal(n, { label: 'Number' });
      const ds = digitsWithPlace(p).filter(([d]) => d !== '0');
      if (!ds.length) return [{ label: 'Expanded form', value: '0' }];
      const unit = (i) => (i >= 0 ? `1${'0'.repeat(i)}` : `1/1${'0'.repeat(-i)}`);
      const all = (p.int + p.dec).replace(/^0+/, '');
      const exp = p.int !== '0' ? p.int.length - 1 : -(p.dec.search(/[1-9]/) + 1);
      const rest = all.slice(1).replace(/0+$/, '');
      return [
        { label: 'Expanded form', value: ds.map(([d, i]) => placeValueStr(d, i)).join(' + ') },
        { label: 'Using place units', value: ds.map(([d, i]) => `${d} × ${unit(i)}`).join(' + ') },
        { label: 'Using powers of ten', value: ds.map(([d, i]) => `${d} × 10${sup(String(i))}`).join(' + ') },
        { label: 'Standard form', value: `${groupDigits(p.int, 'indian')}${p.dec ? `.${p.dec}` : ''}` },
        { label: 'Scientific notation', value: `${all[0]}${rest ? `.${rest}` : ''} × 10${sup(String(exp))}` },
      ];
    },
    formula: 'Each non-zero digit d at place 10ⁿ contributes d × 10ⁿ; the expanded form is the sum of these. Scientific notation writes the number as a × 10ⁿ with 1 ≤ a < 10.' },

  { id: 'compare-order-numbers', name: 'Compare and order numbers', type: 'calc', group: 'Arithmetic',
    desc: 'Arrange whole numbers, decimals, fractions and mixed numbers in ascending or descending order and compare them with < and =.',
    keywords: ['ascending order', 'descending order', 'compare numbers', 'order decimals', 'order fractions', 'greater than less than', 'smallest largest', 'class 2 maths', 'class 5 maths', 'arohi kram', 'avrohi kram', 'acending order'],
    inputs: [TA('list', 'Numbers', '3.5, 3.05, 7/2, 3 1/4, -2, 0.75', { help: 'Separate by commas, semicolons or new lines. Fractions like 3/4 and mixed numbers like 3 1/4 are fine.' }),
      S('order', 'Order', [['asc', 'Ascending (smallest first)'], ['desc', 'Descending (largest first)']])],
    compute({ list, order }) {
      const items = String(list).split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
      if (items.length < 2) fail('Enter at least two numbers');
      if (items.length > 200) fail('At most 200 numbers');
      const vals = items.map((s, i) => ({ s, f: Frac.parse(s, `Number ${i + 1}`) }));
      vals.sort((a, b) => (order === 'asc' ? a.f.cmp(b.f) : b.f.cmp(a.f)));
      const rel = order === 'asc' ? ' < ' : ' > ';
      const chain = vals.map((v, i) => (i ? (v.f.cmp(vals[i - 1].f) === 0 ? ' = ' : rel) : '') + v.s).join('');
      const lo = order === 'asc' ? vals[0] : vals[vals.length - 1];
      const hi = order === 'asc' ? vals[vals.length - 1] : vals[0];
      return {
        rows: [
          { label: order === 'asc' ? 'Ascending order' : 'Descending order', value: chain },
          { label: 'Smallest', value: lo.s },
          { label: 'Largest', value: hi.s },
          { label: 'Count', value: vals.length },
        ],
        table: { head: ['Rank', 'Number', 'Decimal value'], rows: vals.map((v, i) => [i + 1, v.s, fnum(v.f.toNumber())]) },
      };
    },
    formula: 'Every entry is turned into an exact fraction and compared exactly (no rounding), so 3.5 = 7/2 is shown with "=".' },

  { id: 'number-before-after-between', name: 'Number before, after and between', type: 'calc', group: 'Arithmetic',
    desc: 'Predecessor and successor of a whole number, and the numbers that lie between two numbers.',
    keywords: ['number before', 'number after', 'predecessor', 'successor', 'numbers between', 'just before just after', 'class 1 maths', 'class 2 maths', 'pehle ki sankhya', 'baad ki sankhya'],
    inputs: [I('a', 'Number', 99, { min: -1e15, max: 1e15 }), I('b', 'Second number (optional)', 105, { min: -1e15, max: 1e15, optional: true, help: 'Leave blank for just before/after' })],
    compute({ a, b }) {
      const rows = [{ label: 'Successor (just after)', value: a + 1 }, { label: 'Predecessor (just before)', value: a - 1 }];
      if (b == null) return rows;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const count = Math.max(0, hi - lo - 1);
      const k = Math.min(count, 50);
      const list = Array.from({ length: k }, (_, i) => lo + 1 + i);
      rows.push({ label: `Count of whole numbers between ${lo} and ${hi}`, value: count });
      rows.push({ label: 'Numbers between', value: count ? list.join(', ') + (count > 50 ? ', …' : '') : 'None' });
      if (count > 0 && count % 2 === 1) rows.push({ label: 'Middle number', value: (lo + hi) / 2 });
      return rows;
    },
    formula: 'Successor = n + 1; predecessor = n − 1. Whole numbers strictly between a and b (a < b): b − a − 1.' },

  { id: 'skip-counting', name: 'Skip counting sequence', type: 'calc', group: 'Arithmetic',
    desc: 'Count forwards or backwards in 2s, 5s, 10s, 25s or any step from any starting number.',
    keywords: ['skip counting', 'count by 2', 'count by 5', 'count by 10', 'counting backwards', 'number pattern', 'class 1 maths', 'class 2 maths', 'ginti', 'skip count'],
    inputs: [N('start', 'Start at', 5), N('step', 'Count by', 5, { min: -1e9, max: 1e9 }), I('count', 'How many numbers', 20, { min: 1, max: 200 }),
      S('dir', 'Direction', [['up', 'Forwards (adding)'], ['down', 'Backwards (subtracting)']])],
    compute({ start, step, count, dir }) {
      if (step === 0) fail('Step must not be zero');
      const d = dir === 'down' ? -step : step;
      const seq = Array.from({ length: count }, (_, i) => Number((start + i * d).toPrecision(12)));
      if (!seq.every(Number.isFinite)) fail('Numbers are too large');
      return [
        { label: 'Sequence', value: seq.map((v) => fnum(v)).join(', ') },
        { label: 'Last number', value: seq[seq.length - 1] },
        { label: 'Rule', value: `n-th number = ${fnum(start)} ${d < 0 ? '−' : '+'} ${fnum(Math.abs(d))} × (n − 1)` },
      ];
    },
    formula: 'Each number is the previous one plus the step (or minus it when counting backwards): aₙ = start ± step × (n − 1).' },
  { id: 'column-addition-steps', name: 'Column addition with carries', type: 'calc', group: 'Arithmetic',
    desc: 'Add two to five whole numbers or decimals in columns, showing each carry.',
    keywords: ['column addition', 'addition with carry', 'add decimals', 'class 3 maths', 'ncert', 'jama', 'vertical addition'],
    inputs: [TA('numbers', 'Numbers (one per line or comma separated)', '4785\n2396\n158')],
    compute({ numbers }) {
      const xs = String(numbers).split(/[,\n;]+/).map((s, i) => parseDecimal(s.trim(), { label: `Number ${i + 1}` }));
      if (xs.length < 2 || xs.length > 5) fail('Enter 2 to 5 numbers');
      const r = columnAdd(xs);
      return { rows: [{ label: 'Sum', value: r.sum }, { label: 'Final carry', value: r.finalCarry, fmt: 'int' }],
        table: { head: ['Column', 'Digits added', 'Carry in', 'Column total', 'Write', 'Carry out'], rows: r.steps.map((s) => [s.place, s.digits.join(' + '), s.carryIn, s.total, s.write, s.carryOut]) } };
    },
    formula: 'Add digits from right to left; write the ones digit and carry the tens to the next column.' },
  { id: 'column-subtraction-steps', name: 'Column subtraction with borrowing', type: 'calc', group: 'Arithmetic',
    desc: 'Subtract whole numbers or decimals in columns, showing where each borrow is taken.',
    keywords: ['column subtraction', 'subtraction with borrowing', 'subtract decimals', 'class 3 maths', 'ncert', 'vertical subtraction'],
    inputs: [T('a', 'Number to subtract from', '5003'), T('b', 'Number to subtract', '1758')],
    compute({ a, b }) {
      const r = columnSub(parseDecimal(a), parseDecimal(b));
      return { rows: [{ label: 'Difference', value: r.diff }],
        table: { head: ['Column', 'Top digit', 'Bottom digit', 'Borrow in', 'Borrowed?', 'Working', 'Difference digit'], rows: r.steps.map((s) => [s.place, s.top, s.bottom, s.lentAway, s.borrowed ? 'Yes' : 'No', s.work, s.result]) } };
    },
    formula: 'Subtract from right to left; when a top digit is smaller, borrow 1 from the next place (worth 10 here).' },
  { id: 'long-multiplication-steps', name: 'Long multiplication with partial products', type: 'calc', group: 'Arithmetic',
    desc: 'Multiply whole numbers or decimals using one shifted partial product for each multiplier digit.',
    keywords: ['long multiplication', 'partial products', 'multiply decimals', 'class 4 maths', 'ncert', 'guna'],
    inputs: [T('a', 'First number', '4567'), T('b', 'Second number', '308')],
    compute({ a, b }) {
      const r = longMultiply(parseDecimal(a), parseDecimal(b));
      return { rows: [{ label: 'Product', value: r.product }],
        table: { head: ['Multiplier digit', 'Unshifted product', 'Place shift', 'Partial product'], rows: r.partials.map((p) => [p.digit, String(p.product), p.shift, String(p.shifted)]).reverse() } };
    },
    formula: 'Multiply by each digit of the multiplier, shift each partial product by its place, then add.' },
  { id: 'equivalent-fractions-generator', name: 'Equivalent fractions generator', type: 'calc', group: 'Fractions and percentages',
    desc: 'Generate equivalent fractions by multiplying a numerator and denominator by the same non-zero integer.',
    keywords: ['equivalent fractions', 'fraction generator', 'same value fractions', 'class 5 maths', 'ncert'],
    inputs: [I('n', 'Numerator', 3, { min: -100000, max: 100000 }), I('d', 'Denominator', 4, { min: 1, max: 100000 }), I('count', 'How many', 6, { min: 1, max: 20 })],
    compute({ n, d, count }) {
      if (d === 0) fail('Denominator cannot be zero');
      return { rows: [{ label: 'Original fraction', value: `${n}/${d}` }],
        table: { head: ['Multiplier', 'Equivalent fraction', 'Value'], rows: Array.from({ length: count }, (_, i) => { const k = i + 1; return [k, `${n * k}/${d * k}`, n / d]; }) } };
    },
    formula: 'a/b = (k·a)/(k·b), for any non-zero integer k.' },
  { id: 'fraction-compare-simplify', name: 'Compare and simplify fractions', type: 'calc', group: 'Fractions and percentages',
    desc: 'Compare two exact fractions and reduce each to lowest terms using the greatest common divisor.',
    keywords: ['compare fractions', 'simplify fraction', 'reduce fractions', 'lowest terms', 'gcd', 'class 5 maths', 'ncert'],
    inputs: [T('a', 'First fraction', '3/4'), T('b', 'Second fraction', '5/8')],
    compute({ a, b }) {
      const x = Frac.parse(a, 'First fraction'); const y = Frac.parse(b, 'Second fraction');
      return [{ label: 'First in lowest terms', value: String(x) }, { label: 'Second in lowest terms', value: String(y) },
        { label: 'Comparison', value: x.cmp(y) === 0 ? 'Equal' : x.cmp(y) > 0 ? 'First is greater' : 'Second is greater' },
        { label: 'Cross products', value: `${x.n * y.d} ${x.cmp(y) > 0 ? '>' : x.cmp(y) < 0 ? '<' : '='} ${y.n * x.d}` }];
    },
    formula: 'Reduce by dividing numerator and denominator by their GCD; compare a/b and c/d using ad and bc.' },
  { id: 'clock-time-reader', name: 'Analog clock time and hand angles', type: 'calc', group: 'Time, work, distance and clocks',
    desc: 'Read a 24-hour time in words and find the hour- and minute-hand angles and smaller angle between them.',
    keywords: ['analog clock', 'clock time in words', 'clock hand angle', 'quarter past', 'class 3 maths', 'ncert'],
    inputs: [I('h', 'Hour (0–23)', 15, { min: 0, max: 23 }), I('m', 'Minute', 15, { min: 0, max: 59 })],
    compute({ h, m }) {
      const a = clockAngles(h, m);
      return [{ label: 'Time', value: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` },
        { label: 'In words', value: clockWords(h, m) }, { label: 'Hour-hand angle', value: a.hour, unit: '°' },
        { label: 'Minute-hand angle', value: a.minute, unit: '°' }, { label: 'Smaller angle', value: a.between, unit: '°' },
        { label: 'Part of day', value: partOfDay(h) }];
    },
    formula: 'Hour hand: 30h + 0.5m degrees; minute hand: 6m degrees, measured clockwise from 12.' },
  { id: 'profit-loss-percentage', name: 'Profit and loss percentage', type: 'calc', group: 'Fractions and percentages',
    desc: 'Find profit or loss, its percentage, and the selling price or cost price from the other values.',
    keywords: ['profit and loss', 'profit percent', 'loss percentage', 'cost price', 'selling price', 'class 8 maths', 'ncert', 'cbse'],
    inputs: [S('find', 'Find', [['sp', 'Selling price from cost price'], ['cp', 'Cost price from selling price']]), N('price', 'Known price (₹)', 800, { gt: 0, max: 1e12 }), N('pct', 'Profit (+) or loss (−) percentage', 20, { min: -99.99, max: 1e6 })],
    compute({ find, price, pct }) {
      const cp = find === 'sp' ? price : price / (1 + pct / 100);
      const sp = find === 'sp' ? price * (1 + pct / 100) : price;
      if (!(cp > 0) || !Number.isFinite(sp)) fail('These values do not give a positive cost price and finite selling price');
      return [{ label: 'Cost price', value: cp, fmt: 'money' }, { label: 'Selling price', value: sp, fmt: 'money' },
        { label: pct >= 0 ? 'Profit' : 'Loss', value: Math.abs(sp - cp), fmt: 'money' },
        { label: 'Profit / loss percentage', value: ((sp - cp) / cp) * 100, fmt: 'pct' }];
    },
    formula: 'Profit or loss = SP − CP; percentage = (SP − CP)/CP × 100.' },
  { id: 'successive-percentage-change', name: 'Successive percentage change and discounts', type: 'calc', group: 'Fractions and percentages',
    desc: 'Apply two successive percentage increases, decreases or discounts and compare with their simple sum.',
    keywords: ['successive percentage', 'successive discount', 'two discounts', 'increase decrease percent', 'class 8 maths', 'ncert', 'cbse'],
    inputs: [N('price', 'Starting amount (₹)', 1000, { gt: 0, max: 1e12 }), N('p', 'First change (%)', 20, { min: -99.99, max: 1e5 }), N('q', 'Second change (%)', -10, { min: -99.99, max: 1e5 })],
    compute({ price, p, q }) {
      const result = price * (1 + p / 100) * (1 + q / 100);
      return [{ label: 'Final amount', value: result, fmt: 'money' }, { label: 'Net percentage change', value: (result / (price || 1) - 1) * 100, fmt: 'pct' },
        { label: 'Equivalent single change', value: p + q + p * q / 100, fmt: 'pct' }, { label: 'Simple sum (not exact)', value: p + q, fmt: 'pct' }];
    },
    formula: 'Successive changes p% and q% give multiplier (1 + p/100)(1 + q/100), not simply p + q.' },
  { id: 'direct-inverse-proportion', name: 'Direct and inverse proportion solver', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Solve a direct or inverse proportion from three known values.',
    keywords: ['direct proportion', 'inverse proportion', 'rule of three', 'variation', 'class 8 maths', 'ncert', 'cbse'],
    inputs: [S('kind', 'Relationship', [['direct', 'Direct: y varies as x'], ['inverse', 'Inverse: y varies as 1/x']]), N('x1', 'First x', 4, { gt: 0 }), N('y1', 'First y', 12), N('x2', 'Second x', 10, { gt: 0 })],
    compute({ kind, x1, y1, x2 }) {
      if (kind === 'inverse' && y1 === 0) fail('For inverse proportion, the known y value must not be zero');
      const y2 = kind === 'direct' ? y1 * x2 / x1 : y1 * x1 / x2;
      return [{ label: 'Unknown y', value: y2 }, { label: 'Constant of variation', value: kind === 'direct' ? y1 / x1 : x1 * y1 },
        { label: 'Rule', value: kind === 'direct' ? 'y/x is constant' : 'x × y is constant' }];
    },
    formula: 'Direct: y₁/x₁ = y₂/x₂. Inverse: x₁y₁ = x₂y₂.' },
  { id: 'time-work-calculator', name: 'Time and work together calculator', type: 'calc', group: 'Time, work, distance and clocks',
    desc: 'Find how long workers take together and each worker’s share of the completed job.',
    keywords: ['time and work', 'work together', 'combined work rate', 'class 8 maths', 'ncert', 'cbse', 'jee'],
    inputs: [N('a', 'A alone (days)', 12, { gt: 0, max: 1e9 }), N('b', 'B alone (days)', 18, { gt: 0, max: 1e9 }), N('c', 'C alone (days, optional)', 0, { min: 0, max: 1e9 })],
    compute({ a, b, c }) {
      const rates = [1 / a, 1 / b, ...(c > 0 ? [1 / c] : [])]; const rate = sum(rates);
      return [{ label: 'Together (days)', value: 1 / rate }, { label: 'Combined rate (job/day)', value: rate },
        ...rates.map((r, i) => ({ label: `Worker ${'ABC'[i]} share`, value: r / rate, fmt: 'pct' }))];
    },
    formula: 'Work rates add: 1/T = 1/A + 1/B (+ 1/C).' },
  { id: 'pipes-cisterns-calculator', name: 'Pipes and cisterns calculator', type: 'calc', group: 'Time, work, distance and clocks',
    desc: 'Find the net fill or empty time for two inlet pipes and an optional outlet.',
    keywords: ['pipes and cisterns', 'fill tank', 'empty tank', 'inlet outlet rate', 'class 8 maths', 'ncert', 'jee'],
    inputs: [N('a', 'Pipe A fills in (hours)', 6, { gt: 0 }), N('b', 'Pipe B fills in (hours)', 8, { gt: 0 }), N('c', 'Outlet empties in (hours; 0 = none)', 0, { min: 0 })],
    compute({ a, b, c }) {
      const net = 1 / a + 1 / b - (c > 0 ? 1 / c : 0);
      if (net === 0) fail('Inlet and outlet rates balance; the tank will not fill or empty');
      return [{ label: net > 0 ? 'Time to fill (hours)' : 'Time to empty (hours)', value: 1 / Math.abs(net) },
        { label: 'Net rate (tank/hour)', value: net }, { label: 'Direction', value: net > 0 ? 'Filling' : 'Emptying' }];
    },
    formula: 'Add inlet rates and subtract outlet rates; time = 1 ÷ net rate.' },
  { id: 'boats-streams-calculator', name: 'Boats and streams calculator', type: 'calc', group: 'Time, work, distance and clocks',
    desc: 'Find still-water boat speed and stream speed from upstream and downstream speeds.',
    keywords: ['boats and streams', 'upstream downstream', 'boat speed current', 'class 8 maths', 'ncert', 'jee'],
    inputs: [N('down', 'Downstream speed (km/h)', 15, { gt: 0 }), N('up', 'Upstream speed (km/h)', 9, { min: 0 })],
    compute({ down, up }) {
      if (up > down) fail('Upstream speed cannot exceed downstream speed');
      return [{ label: 'Boat speed in still water (km/h)', value: (down + up) / 2 },
        { label: 'Stream speed (km/h)', value: (down - up) / 2 }];
    },
    formula: 'Downstream = boat + stream; upstream = boat − stream.' },
  { id: 'train-crossing-calculator', name: 'Train crossing time calculator', type: 'calc', group: 'Time, work, distance and clocks',
    desc: 'Calculate crossing time for a train passing a pole, platform or another train.',
    keywords: ['train crossing', 'train platform time', 'relative speed trains', 'class 8 maths', 'ncert', 'jee'],
    inputs: [S('case', 'Situation', [['pole', 'Pass a pole/person'], ['platform', 'Pass a platform'], ['train', 'Pass another train']]), N('length', 'Train A length (m)', 150, { gt: 0 }), N('speed', 'Train A speed (km/h)', 54, { gt: 0 }), N('other', 'Platform or train B length (m)', 100, { min: 0 }), N('speedB', 'Train B speed (km/h)', 36, { min: 0 }), S('dir', 'Train B direction', [['opposite', 'Opposite directions'], ['same', 'Same direction']])],
    compute({ case: kind, length, speed, other, speedB, dir }) {
      const dist = kind === 'pole' ? length : length + other;
      const rel = kind === 'train' ? (dir === 'opposite' ? speed + speedB : Math.abs(speed - speedB)) : speed;
      if (rel === 0) fail('Relative speed is zero, so the trains never cross');
      return [{ label: 'Distance to clear (m)', value: dist }, { label: 'Relative speed (m/s)', value: rel / 3.6 }, { label: 'Crossing time (s)', value: dist * 3.6 / rel }];
    },
    formula: 'Time = total length ÷ relative speed; convert km/h to m/s by dividing by 3.6.' },
  { id: 'mixture-alligation-calculator', name: 'Mixture and alligation calculator', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Find a two-item mixture’s mean price and the cheaper-to-dearer quantity ratio for a target price.',
    keywords: ['mixture', 'alligation', 'mean price', 'mixture ratio', 'class 8 maths', 'ncert', 'jee'],
    inputs: [N('cheap', 'Cheaper item price (₹/unit)', 20, { min: 0 }), N('dear', 'Dearer item price (₹/unit)', 50, { gt: 0 }), N('qc', 'Cheaper quantity', 3, { min: 0 }), N('qd', 'Dearer quantity', 2, { min: 0 }), N('target', 'Target mean price (₹/unit)', 32, { min: 0 })],
    compute({ cheap, dear, qc, qd, target }) {
      if (dear <= cheap) fail('Dearer price must exceed cheaper price');
      if (qc + qd === 0) fail('Enter a non-zero quantity');
      if (!(target > cheap && target < dear)) fail('Target price must lie strictly between the two item prices');
      const cheaperPart = Frac.from(dear - target); const dearerPart = Frac.from(target - cheap);
      const denominator = blcm(cheaperPart.d, dearerPart.d);
      let ratioA = cheaperPart.n * (denominator / cheaperPart.d);
      let ratioB = dearerPart.n * (denominator / dearerPart.d);
      const divisor = bgcd(ratioA, ratioB) || 1n;
      ratioA /= divisor; ratioB /= divisor;
      return [{ label: 'Actual mixture mean price', value: (cheap * qc + dear * qd) / (qc + qd), fmt: 'money' },
        { label: 'Alligation ratio (cheaper : dearer)', value: `${ratioA} : ${ratioB}` },
        { label: 'Quantity ratio from entered amounts', value: `${qc} : ${qd}` }];
    },
    formula: 'Alligation ratio (cheaper : dearer) = (dearer − mean) : (mean − cheaper).' },
  { id: 'partnership-share-calculator', name: 'Partnership profit-sharing calculator', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Divide a partnership profit in proportion to each partner’s capital multiplied by investment time.',
    keywords: ['partnership', 'profit sharing', 'capital time ratio', 'class 8 maths', 'ncert', 'jee'],
    inputs: [N('c1', 'Partner A capital (₹)', 50000, { gt: 0 }), N('t1', 'A investment time (months)', 12, { gt: 0 }), N('c2', 'Partner B capital (₹)', 30000, { gt: 0 }), N('t2', 'B investment time (months)', 8, { gt: 0 }), N('p', 'Total profit (₹)', 16000, { min: 0 })],
    compute({ c1, t1, c2, t2, p }) {
      const x = c1 * t1; const y = c2 * t2; const total = x + y;
      return [{ label: 'Capital × time ratio (A : B)', value: `${x} : ${y}` }, { label: 'A share', value: p * x / total, fmt: 'money' }, { label: 'B share', value: p * y / total, fmt: 'money' }];
    },
    formula: 'Each partner’s share is proportional to capital × time.' },
  { id: 'average-age-replacement', name: 'Average age after replacement', type: 'calc', group: 'Ratio, proportion and averages',
    desc: 'Find the new average age when one person leaves a group and another joins.',
    keywords: ['average age', 'replacement average', 'average changes', 'class 8 maths', 'ncert', 'cbse'],
    inputs: [I('n', 'Original group size', 5, { min: 2, max: 1e6 }), N('avg', 'Original average age (years)', 24, { min: 0, max: 150 }), N('old', 'Age of person leaving', 20, { min: 0, max: 150 }), N('fresh', 'Age of person joining', 30, { min: 0, max: 150 })],
    compute({ n, avg, old, fresh }) {
      const total = n * avg; const next = total - old + fresh;
      return [{ label: 'Original total age (years)', value: total }, { label: 'New total age (years)', value: next }, { label: 'New average age (years)', value: next / n }, { label: 'Average change (years)', value: (fresh - old) / n }];
    },
    formula: 'New average = (n × old average − leaving age + joining age) ÷ n.' },
  { id: 'rationalize-denominator', name: 'Rationalise a surd denominator', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Rationalise a denominator containing two square roots by multiplying by its conjugate.',
    keywords: ['rationalise denominator', 'rationalize denominator', 'conjugate surds', 'class 10 maths', 'ncert', 'cbse'],
    inputs: [N('a', 'Numerator', 1), N('b', 'First radicand', 5, { min: 0 }), N('c', 'Second radicand', 2, { min: 0 }), S('op', 'Denominator sign', [['plus', '√b + √c'], ['minus', '√b − √c']])],
    compute({ a, b, c, op }) {
      const s = op === 'plus' ? 1 : -1;
      if (b === c && (op === 'minus' || b === 0)) fail('The denominator is zero for these radicands');
      if (b === c) {
        return [{ label: 'Rationalised expression', value: `${a}√${b}/${2 * b}` },
          { label: 'Rational denominator', value: String(2 * b) }, { label: 'Numerical value', value: a / (2 * Math.sqrt(b)) },
          { label: 'Conjugate used', value: `√${b}` }];
      }
      const den = b - c;
      const coeff = a / den;
      return [{ label: 'Rationalised expression', value: `${coeff} (√${b} ${s > 0 ? '−' : '+'} √${c})` },
        { label: 'Rational denominator', value: `${b} − ${c} = ${den}` }, { label: 'Numerical value', value: a / (Math.sqrt(b) + s * Math.sqrt(c)) },
        { label: 'Conjugate used', value: `√${b} ${s > 0 ? '−' : '+'} √${c}` }];
    },
    formula: 'a/(√b ± √c) = a(√b ∓ √c)/(b − c).' },
  { id: 'rational-numbers-between', name: 'Rational numbers between two values', type: 'calc', group: 'Fractions and percentages',
    desc: 'Generate an exact sequence of rational numbers strictly between two integer or fractional endpoints.',
    keywords: ['rational numbers between', 'find fractions between', 'class 9 maths', 'ncert', 'cbse'],
    inputs: [T('a', 'Lower endpoint', '1/3'), T('b', 'Upper endpoint', '1/2'), I('count', 'How many', 5, { min: 1, max: 50 })],
    compute({ a, b, count }) {
      const x = Frac.parse(a, 'Lower endpoint'); const y = Frac.parse(b, 'Upper endpoint');
      if (x.cmp(y) >= 0) fail('Lower endpoint must be less than upper endpoint');
      const delta = y.sub(x).div(new Frac(BigInt(count + 1)));
      const vals = Array.from({ length: count }, (_, i) => x.add(delta.mul(new Frac(BigInt(i + 1)))));
      return { rows: [{ label: 'Numbers between', value: vals.map(String).join(', ') }],
        table: { head: ['Position', 'Exact rational', 'Decimal'], rows: vals.map((v, i) => [i + 1, String(v), v.toNumber()]) } };
    },
    formula: 'For a < b, the values a + i(b − a)/(n + 1), i = 1,…,n, are n evenly spaced rationals strictly between them.' },
  { id: 'decimal-expansion-type', name: 'Terminating or recurring decimal checker', type: 'calc', group: 'Fractions and percentages',
    desc: 'Classify a fraction’s decimal expansion and show its non-repeating and repeating digits.',
    keywords: ['terminating decimal', 'recurring decimal', 'repeating decimal type', 'class 10 maths', 'ncert', 'cbse'],
    inputs: [T('p', 'Numerator', '1'), T('q', 'Denominator (non-zero)', '7')],
    compute({ p, q }) {
      const a = Frac.parse(p, 'Numerator'); const b = Frac.parse(q, 'Denominator');
      if (b.isZero()) fail('Denominator must not be zero');
      const v = a.div(b);
      if (babs(v.d) > 10000n) fail('For a manageable repeating period, use a reduced denominator no greater than 10,000');
      const r = decimalExpansion(v.n, v.d, 60);
      return [{ label: 'Decimal expansion', value: r.text }, { label: 'Type', value: r.terminating ? 'Terminating' : 'Non-terminating recurring' },
        { label: 'Non-repeating decimal places', value: r.pre, fmt: 'int' }, { label: 'Recurring period length', value: Number.isFinite(r.period) ? r.period : 'longer than supported display', ...(Number.isFinite(r.period) ? { fmt: 'int' } : {}) },
        { label: 'Denominator after removing factors 2 and 5', value: String(v.d / (2n ** BigInt(r.twos) * 5n ** BigInt(r.fives))) }];
    },
    formula: 'A reduced fraction terminates exactly when its denominator has no prime factors other than 2 and 5.' },
  { id: 'pythagorean-triplet-generator', name: 'Pythagorean triplet generator', type: 'calc', group: 'Number theory',
    desc: 'List integer right-triangle side lengths up to a hypotenuse limit, with an option for primitive triplets only.',
    keywords: ['pythagorean triplets', 'integer right triangle', 'primitive triples', 'class 10 maths', 'ncert', 'cbse'],
    inputs: [I('limit', 'Largest hypotenuse', 50, { min: 5, max: 500 }), S('primitive', 'Triplets', [['all', 'All triplets'], ['primitive', 'Primitive only']])],
    compute({ limit, primitive }) {
      const xs = pythagoreanTriplets(limit, primitive === 'primitive');
      return { rows: [{ label: 'Triplet count', value: xs.length, fmt: 'int' }],
        table: { head: ['a', 'b', 'Hypotenuse c', 'Primitive?'], rows: xs.slice(0, 200).map(([a, b, c, p]) => [a, b, c, p ? 'Yes' : 'No']), caption: xs.length > 200 ? 'First 200 triplets' : undefined } };
    },
    formula: 'Generate primitive triples from m > n, gcd(m,n)=1 and opposite parity: (m²−n², 2mn, m²+n²), then scale.' },
  { id: 'square-root-long-division', name: 'Square root by long division', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Find a square root digit by digit using the long-division method, with each pair and remainder.',
    keywords: ['square root long division', 'square root steps', 'class 8 maths', 'ncert', 'vargmool'],
    inputs: [T('n', 'Non-negative number', '529'), I('dp', 'Decimal places', 2, { min: 0, max: 6 })],
    compute({ n, dp }) {
      const r = sqrtLongDivision(parseDecimal(n), dp);
      return { rows: [{ label: 'Square root (truncated)', value: r.root }, { label: 'Exact at displayed precision?', value: r.exact ? 'Yes' : 'No' }],
        table: { head: ['Digit pair', 'Pair value', 'Trial divisor', 'Root digit', 'Subtract', 'Remainder'], rows: r.steps.map((s) => [s.pair, String(s.current), String(s.divisor), s.digit, String(s.subtract), String(s.remainder)]) } };
    },
    formula: 'Bring down digit pairs; choose the largest digit d for which (20 × current root + d)d does not exceed the current dividend.' },
  { id: 'exponent-laws-demonstrator', name: 'Laws of exponents demonstrator', type: 'calc', group: 'Exponents, roots and logarithms',
    desc: 'Apply product, quotient or power-of-a-power exponent laws to a numeric base.',
    keywords: ['laws of exponents', 'index laws', 'exponent rules', 'class 8 maths', 'ncert', 'cbse'],
    inputs: [N('a', 'Non-zero base', 2, { gt: 0 }), N('m', 'Exponent m', 3, { min: -100, max: 100 }), N('n', 'Exponent n', 4, { min: -100, max: 100 }), S('law', 'Law', [['product', 'Same base: aᵐ × aⁿ'], ['quotient', 'Same base: aᵐ ÷ aⁿ'], ['power', 'Power: (aᵐ)ⁿ']])],
    compute({ a, m, n, law }) {
      const e = law === 'product' ? m + n : law === 'quotient' ? m - n : m * n;
      const v = a ** e;
      if (!Number.isFinite(v)) fail('Result is outside the finite numeric range');
      return [{ label: 'Simplified power', value: `(${a})^${e}` }, { label: 'Value', value: v },
        { label: 'Exponent rule', value: law === 'product' ? 'aᵐ × aⁿ = aᵐ⁺ⁿ' : law === 'quotient' ? 'aᵐ ÷ aⁿ = aᵐ⁻ⁿ' : '(aᵐ)ⁿ = aᵐⁿ' }];
    },
    formula: 'Product: add exponents; quotient: subtract exponents (non-zero base); power of a power: multiply exponents.' },
  { id: 'polynomial-remainder-factor-theorem', name: 'Polynomial remainder and factor theorem', type: 'calc', group: 'Polynomials',
    desc: 'Evaluate P(a) to find the remainder on division by x − a and test whether x − a is a factor.',
    keywords: ['remainder theorem', 'factor theorem', 'polynomial remainder', 'class 10 maths', 'ncert', 'cbse'],
    inputs: [T('p', 'Polynomial P(x)', 'x^3 - 6x^2 + 11x - 6'), N('a', 'Test value a', 2)],
    compute({ p, a }) {
      const cs = polynomial(p); const value = cs.reduceRight((s, c) => s * a + c, 0);
      if (!Number.isFinite(value)) fail('Polynomial value is too large');
      return [{ label: `Remainder when divided by x − ${a}`, value }, { label: 'Factor?', value: Math.abs(value) < 1e-10 ? 'Yes' : 'No' },
        { label: 'Theorem', value: 'Remainder = P(a); x − a is a factor exactly when P(a) = 0.' }];
    },
    formula: 'By the remainder theorem, dividing P(x) by x − a leaves remainder P(a); factor theorem is the zero-remainder case.' },
  { id: 'polynomial-roots-coefficients', name: 'Polynomial zeros and coefficient relations', type: 'calc', group: 'Polynomials',
    desc: 'Relate the roots of a quadratic or cubic to its coefficients using Vieta’s formulas.',
    keywords: ['zeros and coefficients', 'sum product roots', 'vieta theorem', 'class 10 maths', 'ncert', 'cbse'],
    inputs: [S('degree', 'Degree', [['2', 'Quadratic ax² + bx + c'], ['3', 'Cubic ax³ + bx² + cx + d']]), N('a', 'a', 1), N('b', 'b', -6), N('c', 'c', 11), N('d', 'd (cubic)', -6)],
    compute({ degree, a, b, c, d }) {
      if (a === 0) fail('Leading coefficient a cannot be zero');
      if (degree === '2') return [{ label: 'Sum of zeros', value: -b / a }, { label: 'Product of zeros', value: c / a },
        { label: 'Polynomial', value: `${a}x² + ${b}x + ${c}` }];
      return [{ label: 'Sum of zeros', value: -b / a }, { label: 'Sum of pairwise products', value: c / a },
        { label: 'Product of zeros', value: -d / a }, { label: 'Polynomial', value: `${a}x³ + ${b}x² + ${c}x + ${d}` }];
    },
    formula: 'For a∏(x − rᵢ), the elementary symmetric sums of roots alternate in sign and equal the coefficient ratios.' },
  { id: 'polynomial-from-roots', name: 'Form a polynomial from its roots', type: 'calc', group: 'Polynomials',
    desc: 'Construct a monic polynomial from up to six specified real roots and show its coefficients.',
    keywords: ['polynomial from roots', 'form polynomial', 'zeros to polynomial', 'class 10 maths', 'ncert', 'cbse'],
    inputs: [T('roots', 'Roots (comma separated)', '1, 2, 3')],
    compute({ roots }) {
      const rs = parseList(roots, { min: 1, label: 'Roots' });
      if (rs.length > 6) fail('Enter at most 6 roots');
      let cs = [1];
      for (const r of rs) { const next = new Array(cs.length + 1).fill(0); cs.forEach((v, i) => { next[i] -= v * r; next[i + 1] += v; }); cs = next; }
      return [{ label: 'Monic polynomial', value: polyString(cs) }, { label: 'Coefficient list (descending powers)', value: [...cs].reverse().join(', ') },
        { label: 'Sum of roots', value: sum(rs) }, { label: 'Product of roots', value: rs.reduce((v, x) => v * x, 1) }];
    },
    formula: 'Build ∏(x − rᵢ) by multiplying one linear factor per root.' },
  { id: 'synthetic-division-calculator', name: 'Synthetic division calculator', type: 'calc', group: 'Polynomials',
    desc: 'Divide a polynomial by x − c using synthetic division and display every product and sum.',
    keywords: ['synthetic division', 'polynomial division steps', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [T('p', 'Polynomial coefficients (highest power first)', '1, -6, 11, -6'), N('c', 'Divide by x − c', 2)],
    compute({ p, c }) {
      const cs = parseList(p, { min: 2, label: 'Coefficients' });
      if (cs.length > 20) fail('Enter at most 20 coefficients');
      const r = syntheticDivision(cs, c);
      return { rows: [{ label: 'Quotient coefficients', value: r.quotient.join(', ') }, { label: 'Remainder', value: r.remainder },
        { label: 'Quotient polynomial', value: polyString([...r.quotient].reverse()) }],
        table: { head: ['Position', 'Bring down / product', 'Sum'], rows: r.sums.map((v, i) => [i + 1, i ? r.products[i] : cs[0], v]) } };
    },
    formula: 'Bring down the first coefficient; multiply the current sum by c and add the next coefficient; the last sum is P(c).' },
  { id: 'set-operations-calculator', name: 'Set operations calculator', type: 'calc', group: 'Sets and combinatorics',
    desc: 'Find union, intersection, differences, symmetric difference and complement of finite sets.',
    keywords: ['set operations', 'union intersection difference', 'complement of set', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [T('a', 'Set A', '{1, 2, 3, 4}'), T('b', 'Set B', '{3, 4, 5}'), T('u', 'Universal set U (optional)', '{1, 2, 3, 4, 5, 6}', { required: false })],
    compute({ a, b, u }) {
      const A = parseSet(a, 'Set A'); const B = parseSet(b, 'Set B');
      const intersect = A.filter((x) => B.includes(x)); const union = [...new Set([...A, ...B])];
      const diff = A.filter((x) => !B.includes(x)); const sym = union.filter((x) => !intersect.includes(x));
      const U = String(u ?? '').trim() ? parseSet(u, 'Universal set') : null;
      if (U && [...A, ...B].some((x) => !U.includes(x))) fail('Every element of A and B must belong to the universal set U');
      return [{ label: 'A ∪ B', value: setStr(union) }, { label: 'A ∩ B', value: setStr(intersect) }, { label: 'A − B', value: setStr(diff) },
        { label: 'B − A', value: setStr(B.filter((x) => !A.includes(x))) }, { label: 'A △ B', value: setStr(sym) },
        U && { label: 'A complement (U − A)', value: setStr(U.filter((x) => !A.includes(x))) }];
    },
    formula: 'Union contains elements in either set; intersection in both; difference in the first only; symmetric difference in exactly one.' },
  { id: 'power-set-subsets-calculator', name: 'Power set and subset counter', type: 'calc', group: 'Sets and combinatorics',
    desc: 'Count all subsets of a finite set and list its power set when the set is small.',
    keywords: ['power set', 'subsets count', '2 to the n subsets', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [T('a', 'Set A', '{a, b, c}'), I('limit', 'Maximum elements to list', 7, { min: 0, max: 7 })],
    compute({ a, limit }) {
      const xs = parseSet(a, 'Set A'); if (xs.length > 500) fail('Set may contain at most 500 distinct elements');
      const count = 2n ** BigInt(xs.length); const rows = [];
      if (xs.length <= limit) for (let mask = 0; mask < 2 ** xs.length; mask++) rows.push([mask, setStr(xs.filter((_, i) => mask & (1 << i)))]);
      return { rows: [{ label: 'Number of elements', value: xs.length, fmt: 'int' }, { label: 'Number of subsets |P(A)|', value: String(count) },
        { label: 'Power set listed?', value: xs.length <= limit ? 'Yes' : `No (more than ${limit} elements)` }],
        table: rows.length ? { head: ['Subset index', 'Subset'], rows } : undefined };
    },
    formula: 'A set with n elements has 2ⁿ subsets, including the empty set and the set itself.' },
  { id: 'cartesian-product-calculator', name: 'Cartesian product of two sets', type: 'calc', group: 'Sets and combinatorics',
    desc: 'List ordered pairs in A × B and report the product set’s cardinality.',
    keywords: ['cartesian product', 'ordered pairs', 'set product', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [T('a', 'Set A', '{1, 2, 3}'), T('b', 'Set B', '{x, y}')],
    compute({ a, b }) {
      const A = parseSet(a, 'Set A'); const B = parseSet(b, 'Set B');
      if (A.length * B.length > 200) fail('Cartesian product is limited to 200 ordered pairs');
      const rows = A.flatMap((x) => B.map((y) => [`(${x}, ${y})`]));
      return { rows: [{ label: '|A × B|', value: A.length * B.length, fmt: 'int' }, { label: 'Ordered pairs', value: rows.map((r) => r[0]).join(', ') || '∅' }],
        table: { head: ['Pair'], rows } };
    },
    formula: 'A × B = {(a,b) | a ∈ A, b ∈ B}; its cardinality is |A| × |B|.' },
  { id: 'venn-diagram-counts', name: 'Venn diagram inclusion–exclusion counts', type: 'calc', group: 'Sets and combinatorics',
    desc: 'Use inclusion–exclusion to find the union, outside count and missing pairwise overlap for two or three sets.',
    keywords: ['venn diagram', 'inclusion exclusion', 'union count', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [S('sets', 'Number of sets', [['2', 'Two sets'], ['3', 'Three sets']]), S('find', 'Find', [['union', 'Calculate the union'], ['overlap', 'Solve for the missing overlap']]), I('u', 'Universal population', 100, { min: 0, max: 1e9 }), I('knownUnion', 'Known union count (solve mode)', 90, { min: 0 }),
      I('a', 'n(A)', 60, { min: 0 }), I('b', 'n(B)', 50, { min: 0 }), I('c', 'n(C), for 3 sets', 40, { min: 0 }),
      I('ab', 'n(A ∩ B)', 20, { min: 0 }), I('ac', 'n(A ∩ C)', 15, { min: 0 }), I('bc', 'n(B ∩ C)', 10, { min: 0 }), I('abc', 'n(A ∩ B ∩ C)', 5, { min: 0 })],
    compute({ sets, find, u, knownUnion, a, b, c, ab, ac, bc, abc }) {
      if (find === 'overlap') {
        if (sets === '2') ab = a + b - knownUnion;
        else abc = knownUnion - a - b - c + ab + ac + bc;
      }
      const union = sets === '2' ? a + b - ab : a + b + c - ab - ac - bc + abc;
      if ([a, b, c, ab, ac, bc, abc].some((v) => v > u)) fail('Each set and overlap count must be no greater than the universal population');
      if (find === 'overlap' && (ab < 0 || ab > Math.min(a, b) || (sets === '3' && (abc < 0 || abc > Math.min(ab, ac, bc))))) fail('The supplied counts do not give a feasible missing overlap');
      if (union < 0 || union > u) fail('The supplied counts produce a union outside the universal population');
      return [{ label: 'n(A ∪ B)', value: sets === '2' ? union : a + b - ab }, sets === '3' && { label: 'n(A ∪ B ∪ C)', value: union },
        find === 'overlap' && { label: sets === '2' ? 'Solved n(A ∩ B)' : 'Solved n(A ∩ B ∩ C)', value: sets === '2' ? ab : abc },
        { label: 'Outside all sets', value: u - union }, sets === '2' && { label: 'Consistent overlap range', value: `${Math.max(0, a + b - u)} to ${Math.min(a, b)}` }];
    },
    formula: 'Two sets: n(A∪B)=n(A)+n(B)−n(A∩B). Three sets: add singles and triple overlap, subtract pairwise overlaps.' },
  { id: 'function-composition-evaluator', name: 'Function composition evaluator', type: 'calc', group: 'Functions and graphs',
    desc: 'Evaluate g(x) first and then f(g(x)) using the safe mathematical expression parser.',
    keywords: ['function composition', 'f of g', 'fog', 'composite function', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [FX('x^2 + 1', 'f', 'f(x)'), FX('2*x', 'g', 'g(x)'), N('x0', 'Evaluate at x =', 3)],
    compute({ f, g, x0 }) {
      const gx = fnOf(g)(x0); if (!Number.isFinite(gx)) fail('g(x) is undefined at the chosen x');
      const fg = fnOf(f)(gx); if (!Number.isFinite(fg)) fail('f(g(x)) is undefined');
      return [{ label: 'g(x)', value: gx }, { label: 'f(g(x))', value: fg }, { label: 'Substitution', value: `f(${fnum(gx)})` }];
    },
    formula: '(f ∘ g)(x) = f(g(x)); evaluate the inner function g first.' },
  { id: 'function-domain-scan', name: 'Function domain checker (numeric scan)', type: 'calc', group: 'Functions and graphs',
    desc: 'Scan a finite interval for points where an expression is defined or undefined; useful for checking candidate domains.',
    keywords: ['domain of function', 'where function undefined', 'domain calculator', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [FX('1/(x-2)', 'f', 'f(x)'), N('lo', 'Interval start', -5), N('hi', 'Interval end', 5), I('points', 'Sample points', 21, { min: 2, max: 200 })],
    compute({ f, lo, hi, points }) {
      if (lo >= hi) fail('Interval start must be less than interval end');
      const fn = fnOf(f); const rows = []; let valid = 0;
      for (let i = 0; i < points; i++) {
        const x = lo + (hi - lo) * i / (points - 1); let y;
        try { y = fn(x); } catch { y = NaN; }
        const ok = Number.isFinite(y); if (ok) valid++;
        rows.push([x, ok ? y : 'undefined']);
      }
      return { rows: [{ label: 'Valid sample points', value: valid, fmt: 'int' }, { label: 'Undefined sample points', value: points - valid, fmt: 'int' },
        { label: 'Interpretation', value: 'A finite scan suggests domain restrictions; it does not prove continuity or detect every singularity.' }],
        table: { head: ['x', 'f(x)'], rows } };
    },
    formula: 'Evaluate the parsed expression at equally spaced points; undefined values flag possible domain exclusions.' },
  { id: 'harmonic-progression-calculator', name: 'Harmonic progression and AM–GM–HM', type: 'calc', group: 'Sequences and series',
    desc: 'Find a harmonic progression term from its reciprocal arithmetic progression and compare AM, GM and HM.',
    keywords: ['harmonic progression', 'hp nth term', 'am gm hm relation', 'class 11 maths', 'ncert', 'jee'],
    inputs: [N('a', 'First HP term (positive)', 2, { gt: 0 }), N('b', 'Second HP term (positive)', 3, { gt: 0 }), I('n', 'Term number', 5, { min: 1, max: 1e6 })],
    compute({ a, b, n }) {
      const d = 1 / b - 1 / a; const hn = 1 / (1 / a + (n - 1) * d);
      if (!Number.isFinite(hn)) fail('That term is undefined (reciprocal AP term is zero)');
      const am = (a + b) / 2; const gm = Math.sqrt(a * b); const hm = 2 * a * b / (a + b);
      return [{ label: `HP term H${n}`, value: hn }, { label: 'Reciprocal AP common difference', value: d },
        { label: 'AM of first two terms', value: am }, { label: 'GM of first two terms', value: gm }, { label: 'HM of first two terms', value: hm },
        { label: 'AM ≥ GM ≥ HM?', value: am + 1e-12 >= gm && gm + 1e-12 >= hm ? 'Yes' : 'No (for positive unequal inputs, check precision)' }];
    },
    formula: 'In an HP, reciprocals form an AP: Hₙ = 1/[1/a + (n−1)(1/b−1/a)]. For positive a,b: AM ≥ GM ≥ HM.' },
  { id: 'cramers-rule-pair-solver', name: 'Cramer’s rule and consistency for two equations', type: 'calc', group: 'Linear algebra',
    desc: 'Classify and solve a pair of linear equations using Cramer’s determinants, showing D, Dx and Dy.',
    keywords: ['cramers rule', 'cramer rule steps', 'pair of linear equations consistency', 'unique no infinite solutions', 'class 10 maths', 'class 11 maths', 'ncert', 'cbse'],
    inputs: [N('a1', 'Coefficient a₁', 2), N('b1', 'Coefficient b₁', 1), N('c1', 'Constant c₁', 8),
      N('a2', 'Coefficient a₂', 1), N('b2', 'Coefficient b₂', -1), N('c2', 'Constant c₂', 1)],
    compute({ a1, b1, c1, a2, b2, c2 }) {
      const D = a1 * b2 - a2 * b1; const Dx = c1 * b2 - c2 * b1; const Dy = a1 * c2 - a2 * c1;
      const rows = [{ label: 'Determinant D', value: D }, { label: 'Determinant Dx', value: Dx }, { label: 'Determinant Dy', value: Dy }];
      if (D !== 0) rows.push({ label: 'Consistency', value: 'Unique solution (D ≠ 0)' }, { label: 'x = Dx/D', value: Dx / D }, { label: 'y = Dy/D', value: Dy / D });
      else rows.push({ label: 'Consistency', value: Dx === 0 && Dy === 0 ? 'Infinitely many solutions (dependent equations)' : 'No solution (inconsistent equations)' });
      return { rows, table: { head: ['Determinant', 'Expansion', 'Value'], rows: [
        ['D', `${a1}·${b2} − ${a2}·${b1}`, D],
        ['Dx', `${c1}·${b2} − ${c2}·${b1}`, Dx],
        ['Dy', `${a1}·${c2} − ${a2}·${c1}`, Dy],
      ] } };
    },
    formula: 'For a₁x+b₁y=c₁ and a₂x+b₂y=c₂, D=a₁b₂−a₂b₁, Dx=c₁b₂−c₂b₁, Dy=a₁c₂−a₂c₁. D≠0 gives x=Dx/D, y=Dy/D; if D=0, Dx=Dy=0 means infinitely many solutions.' },
  { id: 'binomial-term-middle-calculator', name: 'Binomial general and middle term finder', type: 'calc', group: 'Polynomials',
    desc: 'Find a chosen general term or the middle term(s) of (ax + b)ⁿ without expanding every term.',
    keywords: ['binomial general term', 'middle term binomial', 'binomial term finder', 'class 11 maths', 'ncert', 'jee'],
    inputs: [S('mode', 'Find', [['term', 'A specified term'], ['middle', 'Middle term(s)']]), N('a', 'Coefficient a', 2, { min: -1000, max: 1000 }), N('b', 'Constant b', 3, { min: -1000, max: 1000 }), I('n', 'Power n', 4, { min: 0, max: 100 }), I('r', 'Term number r (1-based)', 3, { min: 1, max: 101 })],
    compute({ mode, a, b, n, r }) {
      if (!Number.isInteger(a) || !Number.isInteger(b)) fail('For exact binomial coefficients, a and b must be integers');
      if (mode === 'term' && r > n + 1) fail(`The expansion has only ${n + 1} terms`);
      const choose = (N0, K0) => {
        const k = Math.min(K0, N0 - K0); let v = 1n;
        for (let i = 1; i <= k; i++) v = v * BigInt(N0 - k + i) / BigInt(i);
        return v;
      };
      const at = (pos) => {
        const j = pos - 1; const c = choose(n, j) * BigInt(a) ** BigInt(n - j) * BigInt(b) ** BigInt(j);
        return [pos, `${c}x${n - j ? `^${n - j}` : ''}`, String(c), n - j];
      };
      const positions = mode === 'term' ? [r] : n % 2 === 0 ? [n / 2 + 1] : [(n + 1) / 2, (n + 3) / 2];
      return { rows: positions.map((pos) => ({ label: `Term T${pos}`, value: at(pos)[1] })),
        table: { head: ['Term number', 'Term', 'Coefficient', 'Power of x'], rows: positions.map(at) } };
    },
    formula: 'Tᵣ = C(n,r−1)(ax)ⁿ⁻ʳ⁺¹bʳ⁻¹, r=1,…,n+1; even n has one middle term and odd n has two.' },
  { id: 'arithmetic-geometric-progression-sum', name: 'Arithmetic–geometric progression sum', type: 'calc', group: 'Sequences and series',
    desc: 'Sum n terms of an arithmetic–geometric progression whose terms are (a + kd)rᵏ.',
    keywords: ['arithmetic geometric progression', 'agp sum', 'arithmetic-geometric series', 'class 11 maths', 'ncert', 'jee'],
    inputs: [N('a', 'Initial arithmetic term a', 2), N('d', 'Arithmetic increment d', 1), N('r', 'Geometric ratio r', 2), I('n', 'Number of terms', 5, { min: 1, max: 1000 })],
    compute({ a, d, r, n }) {
      let total = 0; let power = 1;
      for (let k = 0; k < n; k++) { total += (a + k * d) * power; power *= r; }
      if (!Number.isFinite(total)) fail('Sum is outside the finite numeric range');
      return [{ label: 'AGP sum', value: total }, { label: 'First term', value: a }, { label: 'Last term', value: (a + (n - 1) * d) * r ** (n - 1) },
        { label: 'Terms summed', value: n, fmt: 'int' }];
    },
    formula: 'Sₙ = Σₖ₌₀ⁿ⁻¹ (a + kd)rᵏ; at r=1 this reduces to the sum of an arithmetic progression.' },
  { id: 'permutations-repetition-calculator', name: 'Permutations with repetition and identical objects', type: 'calc', group: 'Sets and combinatorics',
    desc: 'Count ordered arrangements with repetition, in a circle, or when some objects are identical.',
    keywords: ['permutations with repetition', 'circular permutations', 'identical objects', 'class 11 maths', 'ncert', 'jee'],
    inputs: [S('kind', 'Arrangement', [['repeat', 'Length r, repetition allowed'], ['circle', 'Circular arrangement of n distinct objects'], ['identical', 'Arrange n objects with identical groups']]), I('n', 'Number of objects n', 5, { min: 0, max: 200 }), I('r', 'Length r (repetition mode)', 3, { min: 0, max: 200 }), T('groups', 'Identical group sizes (comma separated)', '2, 2', { required: false })],
    compute({ kind, n, r, groups }) {
      const fact = (v) => bigFact(v);
      let result;
      if (kind === 'repeat') result = BigInt(n) ** BigInt(r);
      else if (kind === 'circle') { if (n < 1) fail('Circular arrangement needs at least one object'); result = fact(Math.max(0, n - 1)); }
      else {
        const gs = String(groups ?? '').trim() ? parseList(groups, { min: 1, label: 'Identical group sizes' }) : [];
        if (gs.some((v) => !Number.isInteger(v) || v < 1) || gs.reduce((s, v) => s + v, 0) > n) fail('Group sizes must be positive integers whose total does not exceed n');
        result = fact(n) / gs.reduce((v, k) => v * fact(k), 1n);
      }
      return [{ label: 'Number of arrangements', value: String(result) }, { label: 'Mode', value: kind === 'repeat' ? `${n} choices for each of ${r} positions` : kind === 'circle' ? '(n − 1)! rotations' : 'n! divided by factorials of identical-group sizes' }];
    },
    formula: 'Repetition: nʳ. Circle: (n−1)!. Identical objects: n!/(n₁!n₂!…). Rotations are considered the same in a circle.' },
  { id: 'trigonometric-equation-general-solution', name: 'Trigonometric equation general solution', type: 'calc', group: 'Trigonometry',
    desc: 'Solve sin x = k, cos x = k or tan x = k in one cycle and state the periodic general-solution pattern.',
    keywords: ['trigonometric equation solution', 'sin x equals k', 'cos x equals k', 'tan x equals k', 'class 11 maths', 'ncert', 'jee'],
    inputs: [S('fn', 'Function', [['sin', 'sin x = k'], ['cos', 'cos x = k'], ['tan', 'tan x = k']]), N('k', 'Right side k', 0.5, { min: -100, max: 100 }), S('unit', 'Angle unit', ANGLE_OPTS)],
    compute({ fn, k, unit }) {
      const r = trigGeneral(fn, k); const toOut = (x) => unit === 'deg' ? x * 180 / Math.PI : x;
      return { rows: [{ label: 'Principal reference angle', value: toOut(r.alpha), unit: unit === 'deg' ? '°' : 'rad' },
        { label: 'Solutions in [0, one period)', value: r.solutions.map((x) => unit === 'deg' ? fnum(toOut(x)) + '°' : `${piFraction(x) ?? fnum(x)} rad`).join(', ') || 'None' },
        { label: 'General pattern', value: fn === 'sin' ? `x = nπ + (−1)ⁿα, n ∈ ℤ; α = ${piFraction(r.alpha) ?? fnum(r.alpha)}` :
          fn === 'cos' ? `x = 2nπ ± α, n ∈ ℤ; α = ${piFraction(r.alpha) ?? fnum(r.alpha)}` : `x = nπ + α, n ∈ ℤ; α = ${piFraction(r.alpha) ?? fnum(r.alpha)}` }],
        table: { head: ['n', 'Solution in one cycle'], rows: r.solutions.map((x, i) => [i, unit === 'deg' ? `${fnum(toOut(x))}°` : `${piFraction(x) ?? fnum(x)} rad`]) } };
    },
    formula: 'sin: x=nπ+(−1)ⁿα; cos: x=2nπ±α; tan: x=nπ+α, where α is the principal inverse-trigonometric value.' },
  { id: 'compound-angle-values', name: 'Compound and multiple-angle values', type: 'calc', group: 'Trigonometry',
    desc: 'Evaluate compound-angle identities and double- and triple-angle values for supplied angles.',
    keywords: ['compound angles', 'sin a plus b', 'cos a minus b', 'double angle', 'triple angle', 'class 11 maths', 'ncert', 'jee'],
    inputs: [N('a', 'Angle A', 30), N('b', 'Angle B', 45), S('unit', 'Input angle unit', ANGLE_OPTS)],
    compute({ a, b, unit }) {
      const k = unit === 'deg' ? Math.PI / 180 : 1; const A = a * k; const B = b * k;
      const values = (x) => [Math.sin(x), Math.cos(x), Math.tan(x)];
      const rows = [];
      for (const [label, x] of [['A + B', A + B], ['A − B', A - B], ['2A', 2 * A], ['3A', 3 * A]]) {
        const [s, c, t] = values(x);
        rows.push([label, s, c, Number.isFinite(t) ? t : 'undefined']);
      }
      return { rows: [{ label: 'Identities', value: 'sin(A±B)=sinA cosB±cosA sinB; cos(A±B)=cosA cosB∓sinA sinB; sin2A=2sinA cosA; sin3A=3sinA−4sin³A.' }],
        table: { head: ['Angle', 'Sine', 'Cosine', 'Tangent'], rows } };
    },
    formula: 'Evaluate sine, cosine and tangent using the sum/difference and double/triple-angle identities; trig values are dimensionless.' },
  { id: 'tangent-normal-line-calculator', name: 'Tangent and normal to a curve', type: 'calc', group: 'Calculus',
    desc: 'Estimate the derivative of f(x) at a point and find the tangent and normal line equations.',
    keywords: ['normal to curve', 'tangent and normal', 'derivative application', 'class 12 maths', 'ncert', 'jee'],
    inputs: [FX('x^2', 'f', 'f(x)'), N('x0', 'At x =', 2)],
    compute({ f, x0 }) {
      const fn = fnOf(f); const y = fn(x0); const h = 1e-5 * Math.max(1, Math.abs(x0)); const m = (fn(x0 + h) - fn(x0 - h)) / (2 * h);
      if (!Number.isFinite(y) || !Number.isFinite(m)) fail('Function or derivative is undefined at this point');
      return [{ label: 'Point on curve', value: `(${x0}, ${y})` }, { label: 'Tangent slope', value: m },
        { label: 'Tangent line', value: `y − ${fnum(y)} = ${fnum(m)}(x − ${fnum(x0)})` },
        { label: 'Normal slope', value: Math.abs(m) < 1e-12 ? 'Vertical' : -1 / m },
        { label: 'Normal line', value: Math.abs(m) < 1e-12 ? `x = ${fnum(x0)}` : `y − ${fnum(y)} = ${fnum(-1 / m)}(x − ${fnum(x0)})` }];
    },
    formula: 'Tangent slope m=f′(a); normal slope is −1/m (or vertical when m=0). Derivative is estimated by central difference.' },
  { id: 'function-monotonicity-extrema-scan', name: 'Increasing, decreasing and local extrema scan', type: 'calc', group: 'Calculus',
    desc: 'Scan a function over an interval to estimate increasing/decreasing stretches and local maxima or minima.',
    keywords: ['increasing decreasing function', 'local maxima minima', 'turning points', 'class 12 maths', 'ncert', 'jee'],
    inputs: [FX('x^3 - 3*x', 'f', 'f(x)'), N('lo', 'Interval start', -3), N('hi', 'Interval end', 3), I('points', 'Scan points', 101, { min: 5, max: 200 })],
    compute({ f, lo, hi, points }) {
      if (lo >= hi) fail('Interval start must be less than interval end');
      const fn = fnOf(f); const samples = Array.from({ length: points }, (_, i) => { const x = lo + (hi - lo) * i / (points - 1); return [x, fn(x)]; });
      const finite = samples.every(([, y]) => Number.isFinite(y)); if (!finite) fail('Function is undefined or non-finite within the sampled interval');
      const extrema = [];
      const refine = (left, right, maximize) => {
        const ratio = (Math.sqrt(5) - 1) / 2;
        const at = (x) => { try { return fn(x); } catch { return NaN; } };
        let x1 = right - ratio * (right - left); let x2 = left + ratio * (right - left);
        let y1 = at(x1); let y2 = at(x2);
        if (!Number.isFinite(y1) || !Number.isFinite(y2)) return null;
        for (let k = 0; k < 40; k++) {
          if ((y1 < y2) === maximize) { left = x1; x1 = x2; y1 = y2; x2 = left + ratio * (right - left); y2 = at(x2); }
          else { right = x2; x2 = x1; y2 = y1; x1 = right - ratio * (right - left); y1 = at(x1); }
          if (!Number.isFinite(y1) || !Number.isFinite(y2)) return null;
        }
        const x = (left + right) / 2; const y = at(x);
        return Number.isFinite(y) ? [x, y] : null;
      };
      for (let i = 1; i < points - 1; i++) {
        const isMax = samples[i][1] > samples[i - 1][1] && samples[i][1] > samples[i + 1][1];
        const isMin = samples[i][1] < samples[i - 1][1] && samples[i][1] < samples[i + 1][1];
        if (isMax || isMin) {
          const refined = refine(samples[i - 1][0], samples[i + 1][0], isMax);
          const [x, y] = refined || samples[i];
          extrema.push([isMax ? 'Local maximum (approx.)' : 'Local minimum (approx.)', x, x, y]);
        }
      }
      const slopes = samples.slice(1).map((p, i) => Math.sign(p[1] - samples[i][1]));
      const intervals = []; let direction = 0; let start = lo;
      slopes.forEach((s, i) => {
        if (!s) return;
        if (!direction) direction = s;
        else if (s !== direction) {
          intervals.push([direction > 0 ? 'Increasing (sampled)' : 'Decreasing (sampled)', start, samples[i][0], '—']);
          start = samples[i][0]; direction = s;
        }
      });
      if (direction) intervals.push([direction > 0 ? 'Increasing (sampled)' : 'Decreasing (sampled)', start, hi, '—']);
      const trend = !direction ? 'Constant on sampled interval' : intervals.length === 1 ? `${intervals[0][0].split(' ')[0]} on sampled interval` : 'Changes direction; see approximate intervals and extrema';
      return { rows: [{ label: 'Trend', value: trend }, { label: 'Approximate local extrema', value: extrema.length },
        { label: 'Method note', value: 'Finite grid scan; narrow extrema or discontinuities between sample points may be missed.' }],
        table: { head: ['Type', 'From x', 'To x', 'f(x)'], rows: [...intervals, ...(extrema.length ? extrema : [['No local extrema detected', '—', '—', '—']])] } };
    },
    formula: 'A finite scan compares adjacent function values; a change in discrete slope signals a candidate local extremum.' },
  { id: 'area-between-curves', name: 'Area between two curves (numeric)', type: 'calc', group: 'Calculus',
    desc: 'Estimate the area enclosed between two functions over a finite interval using numerical integration.',
    keywords: ['area between curves', 'area enclosed', 'definite integral application', 'class 12 maths', 'ncert', 'jee'],
    inputs: [FX('x', 'f', 'f(x)'), FX('x^2', 'g', 'g(x)'), N('a', 'Lower bound', 0), N('b', 'Upper bound', 1)],
    compute({ f, g, a, b }) {
      if (a >= b) fail('Lower bound must be less than upper bound');
      const F = fnOf(f); const G = fnOf(g); const points = 100;
      const crossings = [a]; let prevX = a; let prev = F(a) - G(a);
      for (let i = 1; i <= points; i++) {
        const x = a + (b - a) * i / points; const d = F(x) - G(x);
        if (!Number.isFinite(d)) fail('A curve is undefined within the integration interval');
        if (d === 0 || prev * d < 0) crossings.push((prevX + x) / 2);
        prevX = x; prev = d;
      }
      crossings.push(b);
      const pieces = crossings.slice(1).map((x, i) => {
        const left = crossings[i]; const sg = F((left + x) / 2) >= G((left + x) / 2) ? 1 : -1;
        return integrate((t) => sg * (F(t) - G(t)), left, x).value;
      });
      return { rows: [{ label: 'Area (square units)', value: sum(pieces) }, { label: 'Subintervals', value: pieces.length, fmt: 'int' },
        { label: 'Estimated intersections', value: crossings.slice(1, -1).map((x) => fnum(x)).join(', ') || 'None detected' }],
        table: { head: ['Interval', 'Signed area made positive'], rows: pieces.map((v, i) => [`${fnum(crossings[i])} to ${fnum(crossings[i + 1])}`, v]) } };
    },
    formula: 'Split at detected crossings and integrate |f(x) − g(x)| numerically on each subinterval.' },
  { id: 'related-rates-volume-calculator', name: 'Related rates for changing volumes', type: 'calc', group: 'Calculus',
    desc: 'Find the volume rate of change for a sphere, cylinder or cone from changing dimensions.',
    keywords: ['related rates', 'rate of change volume', 'dV/dt', 'sphere cylinder cone', 'class 12 maths', 'ncert', 'jee'],
    inputs: [S('shape', 'Solid', [['sphere', 'Sphere'], ['cylinder', 'Cylinder'], ['cone', 'Cone']]), N('r', 'Radius (m)', 2, { min: 0 }), N('dr', 'Radius rate dr/dt (m/s)', 0.5), N('h', 'Height (m; cylinder/cone)', 5, { min: 0 }), N('dh', 'Height rate dh/dt (m/s)', 0)],
    compute({ shape, r, dr, h, dh }) {
      if (r <= 0) fail('Radius must be positive');
      const dv = shape === 'sphere' ? 4 * Math.PI * r * r * dr : Math.PI * (shape === 'cylinder' ? 2 * r * h * dr + r * r * dh : (2 * r * h * dr + r * r * dh) / 3);
      const volume = shape === 'sphere' ? 4 * Math.PI * r ** 3 / 3 : Math.PI * r * r * h * (shape === 'cone' ? 1 / 3 : 1);
      return [{ label: 'Volume (m³)', value: volume }, { label: 'Rate dV/dt (m³/s)', value: dv },
        { label: 'Radius contribution (m³/s)', value: shape === 'sphere' ? 4 * Math.PI * r * r * dr : Math.PI * 2 * r * h * dr * (shape === 'cone' ? 1 / 3 : 1) },
        shape !== 'sphere' && { label: 'Height contribution (m³/s)', value: Math.PI * r * r * dh * (shape === 'cone' ? 1 / 3 : 1) }];
    },
    formula: 'Sphere V=4πr³/3; cylinder V=πr²h; cone V=πr²h/3. Differentiate with respect to time using the product/chain rules.' },
  { id: 'analog-clock-drawing', name: 'Analog clock reader and setter', type: 'custom', group: 'Time, work, distance and clocks',
    desc: 'Set an hour and minute and see the corresponding hands, time in words and hand angles on an analog clock face.',
    keywords: ['analog clock', 'clock setter', 'draw clock face', 'time in words', 'class 3 maths', 'ncert'],
    formula: 'The clock face is a visual aid. Hour-hand angle is 30h + 0.5m degrees; minute-hand angle is 6m degrees.',
    render(root, { h }) {
      const hour = h('input', { type: 'number', min: 0, max: 23, value: 15, inputmode: 'numeric' });
      const minute = h('input', { type: 'number', min: 0, max: 59, value: 15, inputmode: 'numeric' });
      const status = h('p', { class: 'muted', role: 'status' });
      const face = h('svg:svg', { class: 'clock-face', viewBox: '0 0 220 220', width: 220, height: 220, role: 'img', 'aria-label': 'Analog clock face' });
      const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
      const center = 110;
      function update() {
        const hr = Number(hour.value); const mn = Number(minute.value);
        const validHour = hour.value !== '' && Number.isInteger(hr) && hr >= 0 && hr <= 23;
        const validMinute = minute.value !== '' && Number.isInteger(mn) && mn >= 0 && mn <= 59;
        hour.setAttribute('aria-invalid', String(!validHour));
        minute.setAttribute('aria-invalid', String(!validMinute));
        face.toggleAttribute('hidden', !validHour || !validMinute);
        if (!validHour || !validMinute) { status.textContent = 'Enter an hour from 0 to 23 and a minute from 0 to 59.'; return; }
        const a = clockAngles(hr, mn);
        const point = (angle, length) => {
          const rad = (angle - 90) * Math.PI / 180;
          return [center + length * Math.cos(rad), center + length * Math.sin(rad)];
        };
        const ticks = Array.from({ length: 60 }, (_, i) => {
          const p1 = point(i * 6, i % 5 === 0 ? 87 : 93); const p2 = point(i * 6, 98);
          return h('svg:line', { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], stroke: '#64748b', 'stroke-width': i % 5 === 0 ? 2 : 1 });
        });
        const nums = Array.from({ length: 12 }, (_, i) => {
          const v = i || 12; const p = point(v * 30, 75);
          return h('svg:text', { x: p[0], y: p[1], 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: 'currentColor', 'font-size': 14 }, String(v));
        });
        const hp = point(a.hour, 48); const mp = point(a.minute, 70);
        face.replaceChildren(
          h('svg:circle', { cx: center, cy: center, r: 101, fill: 'none', stroke: 'currentColor', 'stroke-width': 3 }),
          ...ticks, ...nums,
          h('svg:line', { x1: center, y1: center, x2: hp[0], y2: hp[1], stroke: '#2563eb', 'stroke-width': 6, 'stroke-linecap': 'round' }),
          h('svg:line', { x1: center, y1: center, x2: mp[0], y2: mp[1], stroke: '#dc2626', 'stroke-width': 3, 'stroke-linecap': 'round' }),
          h('svg:circle', { cx: center, cy: center, r: 4, fill: 'currentColor' }),
        );
        status.textContent = `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')} — ${clockWords(hr, mn)}; smaller hand angle ${fnum(a.between)}°.`;
      }
      hour.addEventListener('input', update); minute.addEventListener('input', update);
      root.replaceChildren(h('div', { class: 'grid-auto' }, field('Hour (0–23)', hour), field('Minute (0–59)', minute)), face, status);
      update();
      return () => { hour.removeEventListener('input', update); minute.removeEventListener('input', update); };
    } },
  // @@v2-end
];
