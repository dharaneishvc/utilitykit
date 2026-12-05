// Dimensional analysis: quantity table and a small formula checker. Pure, no DOM.
// Dimension vectors are [M, L, T, I, Θ, N] exponents.

import { fail } from '../core/kit.js';

export const BASE = ['M', 'L', 'T', 'I', 'K', 'N'];
const D = (M = 0, L = 0, T = 0, I = 0, K = 0, N = 0) => [M, L, T, I, K, N];
const ONE = D();

// [name, dims, SI unit, symbol aliases]
export const QUANTITIES = [
  ['Length / distance / displacement', D(0, 1), 'm', ['length', 'distance', 'displacement', 'height', 'radius', 'wavelength']],
  ['Mass', D(1), 'kg', ['mass']],
  ['Time / period', D(0, 0, 1), 's', ['time', 'period']],
  ['Electric current', D(0, 0, 0, 1), 'A', ['current']],
  ['Temperature', D(0, 0, 0, 0, 1), 'K', ['temperature']],
  ['Amount of substance', D(0, 0, 0, 0, 0, 1), 'mol', ['amount', 'moles']],
  ['Area', D(0, 2), 'm²', ['area']],
  ['Volume', D(0, 3), 'm³', ['volume']],
  ['Velocity / speed', D(0, 1, -1), 'm/s', ['velocity', 'speed']],
  ['Acceleration (incl. g)', D(0, 1, -2), 'm/s²', ['acceleration']],
  ['Force / weight', D(1, 1, -2), 'N', ['force', 'weight', 'tension', 'thrust']],
  ['Momentum / impulse', D(1, 1, -1), 'kg·m/s', ['momentum', 'impulse']],
  ['Work / energy / heat', D(1, 2, -2), 'J', ['work', 'energy', 'heat']],
  ['Power', D(1, 2, -3), 'W', ['power']],
  ['Pressure / stress / modulus of elasticity', D(1, -1, -2), 'Pa', ['pressure', 'stress', 'modulus', 'youngs modulus', 'bulk modulus']],
  ['Density', D(1, -3), 'kg/m³', ['density']],
  ['Frequency / angular velocity / decay constant', D(0, 0, -1), 'Hz, rad/s', ['frequency', 'angular velocity', 'angular frequency', 'decay constant']],
  ['Angular acceleration', D(0, 0, -2), 'rad/s²', ['angular acceleration']],
  ['Torque / moment of force', D(1, 2, -2), 'N·m', ['torque', 'moment of force']],
  ['Angular momentum / Planck constant', D(1, 2, -1), 'J·s', ['angular momentum', 'planck constant']],
  ['Moment of inertia', D(1, 2), 'kg·m²', ['moment of inertia']],
  ['Gravitational constant G', D(-1, 3, -2), 'N·m²/kg²', ['gravitational constant']],
  ['Gravitational potential / latent heat', D(0, 2, -2), 'J/kg', ['gravitational potential', 'latent heat']],
  ['Gravitational field intensity', D(0, 1, -2), 'N/kg', ['gravitational field']],
  ['Spring constant / surface tension', D(1, 0, -2), 'N/m', ['spring constant', 'surface tension', 'force constant']],
  ['Coefficient of viscosity', D(1, -1, -1), 'Pa·s', ['viscosity']],
  ['Strain / angle / refractive index / relative density', ONE, '— (dimensionless)', ['strain', 'angle', 'refractive index', 'dimensionless']],
  ['Specific heat capacity', D(0, 2, -2, 0, -1), 'J/(kg·K)', ['specific heat']],
  ['Heat capacity / entropy / Boltzmann constant', D(1, 2, -2, 0, -1), 'J/K', ['heat capacity', 'entropy', 'boltzmann constant']],
  ['Gas constant R / molar heat capacity', D(1, 2, -2, 0, -1, -1), 'J/(mol·K)', ['gas constant', 'molar heat capacity']],
  ['Thermal conductivity', D(1, 1, -3, 0, -1), 'W/(m·K)', ['thermal conductivity']],
  ['Coefficient of thermal expansion', D(0, 0, 0, 0, -1), '1/K', ['expansion coefficient']],
  ['Stefan–Boltzmann constant', D(1, 0, -3, 0, -4), 'W/(m²·K⁴)', ['stefan constant']],
  ['Wien constant', D(0, 1, 0, 0, 1), 'm·K', ['wien constant']],
  ['Intensity (wave)', D(1, 0, -3), 'W/m²', ['intensity']],
  ['Electric charge', D(0, 0, 1, 1), 'C', ['charge']],
  ['Potential difference / EMF', D(1, 2, -3, -1), 'V', ['voltage', 'potential', 'emf', 'potential difference']],
  ['Resistance / impedance / reactance', D(1, 2, -3, -2), 'Ω', ['resistance', 'impedance', 'reactance']],
  ['Resistivity', D(1, 3, -3, -2), 'Ω·m', ['resistivity']],
  ['Conductance', D(-1, -2, 3, 2), 'S', ['conductance']],
  ['Capacitance', D(-1, -2, 4, 2), 'F', ['capacitance']],
  ['Inductance', D(1, 2, -2, -2), 'H', ['inductance']],
  ['Electric field', D(1, 1, -3, -1), 'N/C = V/m', ['electric field']],
  ['Electric dipole moment', D(0, 1, 1, 1), 'C·m', ['dipole moment']],
  ['Electric flux', D(1, 3, -3, -1), 'V·m', ['electric flux']],
  ['Permittivity ε', D(-1, -3, 4, 2), 'F/m', ['permittivity']],
  ['Magnetic field B', D(1, 0, -2, -1), 'T', ['magnetic field', 'magnetic induction', 'flux density']],
  ['Magnetic flux', D(1, 2, -2, -1), 'Wb', ['magnetic flux']],
  ['Permeability μ', D(1, 1, -2, -2), 'H/m', ['permeability']],
  ['Magnetic moment', D(0, 2, 0, 1), 'A·m²', ['magnetic moment']],
  ['Current density', D(0, -2, 0, 1), 'A/m²', ['current density']],
  ['Power of a lens / wave number', D(0, -1), 'D = 1/m', ['lens power', 'wave number']],
  ['Molar mass', D(1, 0, 0, 0, 0, -1), 'kg/mol', ['molar mass']],
];

// Default meaning of common textbook symbols (override with "symbol = quantity" lines).
const DEFAULT_SYMBOLS = {
  v: 'velocity', u: 'velocity', c: 'velocity', a: 'acceleration', g: 'acceleration',
  s: 'length', x: 'length', y: 'length', h: 'length', l: 'length', L: 'length', d: 'length', r: 'length', R: 'length', lambda: 'length',
  t: 'time', T: 'time', m: 'mass', M: 'mass', F: 'force', E: 'energy', W: 'work', U: 'energy', K: 'energy', Q: 'heat',
  P: 'power', p: 'momentum', rho: 'density', f: 'frequency', nu: 'frequency', omega: 'angular velocity', w: 'angular velocity',
  theta: 'angle', k: 'spring constant', G: 'gravitational constant', I: 'moment of inertia', A: 'area', V: 'volume', eta: 'viscosity',
};

const norm = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
const ALIAS = new Map(QUANTITIES.flatMap(([name, dims, , aliases]) => [[norm(name), dims], ...aliases.map((a) => [norm(a), dims])]));

const fix = (x) => Math.round(x * 1e9) / 1e9;
const add = (a, b) => a.map((x, i) => fix(x + b[i]));
const scale = (a, k) => a.map((x) => fix(x * k));
const same = (a, b) => a.every((x, i) => x === b[i]);
const isOne = (a) => same(a, ONE);

const SUP = { '-': '⁻', '/': 'ᐟ', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '.': '·' };
function expText(x) {
  if (x === 1) return '';
  const q = [2, 3, 4].find((k) => Number.isInteger(x * k));
  const s = q && !Number.isInteger(x) ? `${x * q}/${q}` : String(x);
  return [...s].map((ch) => SUP[ch] ?? ch).join('');
}

/** "[M L² T⁻²]" — M, L, T always shown (with ⁰ when absent, NCERT style), I, K, mol only when present. */
export function formatDims(d) {
  const names = ['M', 'L', 'T', 'A', 'K', 'mol'];
  const parts = d.map((e, i) => (i < 3 || e !== 0 ? `${names[i]}${e === 0 ? '⁰' : expText(e)}` : null)).filter(Boolean);
  return `[${parts.join(' ')}]`;
}

/** Parse "M L^2 T^-2" / "[M1 L1 T-2]" or a quantity name into a dimension vector. */
export function parseDims(text) {
  const t = text.trim();
  const byName = ALIAS.get(norm(t));
  if (byName) return byName;
  const body = t.replace(/^\[|\]$/g, '').trim();
  if (!body || body === '1' || /^dimensionless$/i.test(body)) return ONE;
  const d = [...ONE];
  const re = /\s*(M|L|T|I|A|K|N|mol|Θ|θ)\s*(?:\^?\s*(-?\d+(?:\.\d+)?(?:\/\d+)?))?\s*/gy;
  let pos = 0;
  while (pos < body.length) {
    re.lastIndex = pos;
    const m = re.exec(body);
    if (!m || m[0] === '') fail(`Cannot read dimensions "${text}" — use a quantity name or e.g. M L^2 T^-2`);
    const idx = { M: 0, L: 1, T: 2, I: 3, A: 3, K: 4, Θ: 4, θ: 4, N: 5, mol: 5 }[m[1]];
    const [p, q = 1] = (m[2] ?? '1').split('/').map(Number);
    d[idx] = fix(d[idx] + p / q);
    pos = re.lastIndex;
  }
  return d;
}

/** Symbol table from "sym = quantity or dims" lines merged over defaults. */
export function symbolTable(text) {
  const table = new Map(Object.entries(DEFAULT_SYMBOLS).map(([k, v]) => [k, { dims: ALIAS.get(v), src: v }]));
  for (const line of text.split(/[\n;]+/)) {
    if (!line.trim()) continue;
    const m = /^\s*([A-Za-z_\u0370-\u03ff][\w\u0370-\u03ff]*)\s*[=:]\s*(.+)$/.exec(line);
    if (!m) fail(`Cannot read symbol line "${line.trim().slice(0, 40)}" — use the form v = velocity`);
    table.set(m[1], { dims: parseDims(m[2]), src: m[2].trim() });
  }
  return table;
}

const FUNCS = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'ln', 'log10', 'sqrt', 'cbrt']);

function tokenize(src) {
  const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_\u0370-\u03ff][\w\u0370-\u03ff]*)|(\*\*|[-+*/^()=·×÷√]))/y;
  const out = [];
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) fail(`Unexpected character "${src.slice(pos).trim()[0]}" in formula`);
    if (m[1] != null) out.push({ t: 'num', v: +m[1] });
    else if (m[2] != null) out.push({ t: 'id', v: m[2] });
    else out.push({ t: 'op', v: { '**': '^', '·': '*', '×': '*', '÷': '/' }[m[3]] ?? m[3] });
    pos = re.lastIndex;
  }
  return out;
}

/**
 * Check a formula like "v^2 = u^2 + 2*a*s" for dimensional consistency.
 * Returns { sides: [{ text, dims }], terms: [{ side, text, dims }], issues: [], consistent }.
 */
export function checkFormula(formula, symbolsText = '') {
  const syms = symbolTable(symbolsText);
  const parts = formula.split('=');
  if (parts.length > 2) fail('Use at most one "=" sign');
  if (parts.some((p) => !p.trim())) fail('Both sides of the "=" need an expression');
  const issues = [];
  const terms = [];
  const used = new Map();

  const sides = parts.map((text, sideIdx) => {
    const toks = tokenize(text);
    if (toks.length > 500) fail('Formula is too long');
    let i = 0;
    const peek = () => toks[i];
    const isOp = (v) => peek()?.t === 'op' && peek().v === v;
    const expect = (v) => {
      if (!isOp(v)) fail(`Expected "${v}" in formula`);
      i++;
    };

    function sum(top) {
      let start = i;
      let left = product();
      const collect = (node) => top && terms.push({ side: sideIdx, text: toks.slice(start, i).map((k) => k.v).join(' '), dims: node.dims });
      collect(left);
      while (isOp('+') || isOp('-')) {
        const sign = peek().v === '-' ? -1 : 1;
        i++;
        start = i;
        const right = product();
        collect(right);
        if (!same(left.dims, right.dims)) issues.push(`Adding/subtracting unlike terms: ${formatDims(left.dims)} and ${formatDims(right.dims)}`);
        left = { dims: left.dims, val: left.val != null && right.val != null ? left.val + sign * right.val : null };
      }
      return left;
    }
    function product() {
      let left = unary();
      for (;;) {
        if (isOp('*') || isOp('/')) {
          const div = peek().v === '/';
          i++;
          const r = unary();
          left = { dims: add(left.dims, scale(r.dims, div ? -1 : 1)), val: left.val != null && r.val != null ? (div ? left.val / r.val : left.val * r.val) : null };
        } else if (peek() && (peek().t !== 'op' || isOp('(') || isOp('√'))) {
          const r = unary();
          left = { dims: add(left.dims, r.dims), val: left.val != null && r.val != null ? left.val * r.val : null };
        } else return left;
      }
    }
    function unary() {
      if (isOp('-') || isOp('+')) {
        const neg = peek().v === '-';
        i++;
        const r = unary();
        return { dims: r.dims, val: r.val != null && neg ? -r.val : r.val };
      }
      return power();
    }
    function power() {
      const base = atom();
      if (!isOp('^')) return base;
      i++;
      const e = unary();
      if (e.val == null || !Number.isFinite(e.val)) {
        if (!isOne(e.dims)) issues.push(`Exponent must be dimensionless, got ${formatDims(e.dims)}`);
        if (!isOne(base.dims)) issues.push('A dimensional quantity raised to a symbolic power');
        return { dims: ONE, val: null };
      }
      return { dims: scale(base.dims, e.val), val: base.val != null ? base.val ** e.val : null };
    }
    function atom() {
      const tok = peek();
      if (!tok) fail('Formula ended unexpectedly');
      i++;
      if (tok.t === 'num') return { dims: ONE, val: tok.v };
      if (tok.t === 'op' && tok.v === '(') {
        const r = sum(false);
        expect(')');
        return r;
      }
      if (tok.t === 'op' && tok.v === '√') {
        const r = power();
        return { dims: scale(r.dims, 0.5), val: r.val != null ? Math.sqrt(r.val) : null };
      }
      if (tok.t === 'id') {
        if (FUNCS.has(tok.v) && isOp('(')) {
          i++;
          const arg = sum(false);
          expect(')');
          if (tok.v === 'sqrt') return { dims: scale(arg.dims, 0.5), val: arg.val != null ? Math.sqrt(arg.val) : null };
          if (tok.v === 'cbrt') return { dims: scale(arg.dims, 1 / 3), val: arg.val != null ? Math.cbrt(arg.val) : null };
          if (!isOne(arg.dims)) issues.push(`Argument of ${tok.v}() must be dimensionless, got ${formatDims(arg.dims)}`);
          return { dims: ONE, val: null };
        }
        if (tok.v === 'pi' || tok.v === 'π') return { dims: ONE, val: Math.PI };
        if (tok.v === 'e' && !syms.has('e')) return { dims: ONE, val: Math.E };
        const s = syms.get(tok.v);
        if (!s) fail(`Unknown symbol "${tok.v}" — add a line like ${tok.v} = velocity (or use * between symbols)`);
        used.set(tok.v, s);
        return { dims: s.dims, val: null };
      }
      fail(`Unexpected "${tok.v}" in formula`);
    }

    const r = sum(true);
    if (i < toks.length) fail(`Unexpected "${toks[i].v}" in formula`);
    return { text: text.trim(), dims: r.dims };
  });

  if (sides.length === 2 && !same(sides[0].dims, sides[1].dims)) issues.push(`Left side ${formatDims(sides[0].dims)} ≠ right side ${formatDims(sides[1].dims)}`);
  return { sides, terms, issues, consistent: issues.length === 0, used };
}
