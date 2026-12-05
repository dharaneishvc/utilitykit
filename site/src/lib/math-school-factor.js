// Factorising a polynomial in x over the rationals with the textbook working:
// common factor, identities, splitting the middle term, factor theorem. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { polynomial } from './math-expr.js';
import { Frac, divisors, polyString, sup } from './math-num.js';

const MAX_DEGREE = 8;
const MAX_COEFF = 1e6;
const SEARCH_LIMIT = 300000;

const gcd = (a, b) => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
const num = (n) => (n < 0 ? `−${-n}` : String(n));
const par = (n) => (n < 0 ? `(−${-n})` : String(n));
const brk = (cs) => `(${polyString(cs)})`;
const root = (n, k) => {
  const r = Math.round(n ** (1 / k));
  return r ** k === n ? r : 0;
};
const mono = (c, m) => `${c === 1 ? '' : c}x${m > 1 ? sup(m) : ''}`;
const power = (a, k) => (a === 'x' ? `x${sup(k)}` : `(${a})${sup(k)}`);
const sumOf = (terms) => terms.map(([c, m], i) => {
  const body = m ? mono(Math.abs(c), m) : String(Math.abs(c));
  return i === 0 ? (c < 0 ? '−' : '') + body : `${c < 0 ? '−' : '+'} ${body}`;
}).join(' ');
const plainSum = (vs) => vs.map((v, i) => (i === 0 ? num(v) : `${v < 0 ? '−' : '+'} ${Math.abs(v)}`)).join(' ');
const term = (m, lead, c0) => Object.assign(new Array(m + 1).fill(0), { [m]: lead, 0: c0 });

export function mul(a, b) {
  const r = new Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; }));
  return r;
}

/** Quotient of q by f (both integer, low → high) when f divides q exactly, otherwise null. */
export function divide(q, f) {
  const r = q.map(BigInt);
  const m = f.length - 1;
  const lead = BigInt(f[m]);
  const quo = new Array(q.length - m);
  for (let k = q.length - 1; k >= m; k--) {
    if (r[k] % lead) return null;
    const t = r[k] / lead;
    quo[k - m] = Number(t);
    for (let j = 0; j <= m; j++) r[k - m + j] -= t * BigInt(f[j]);
  }
  return r.slice(0, m).every((x) => x === 0n) ? quo : null;
}

/** Whole-number coefficients (low → high) of a polynomial in x typed as text. */
export function parsePolynomial(src) {
  const cs = polynomial(String(src)).map((c) => {
    const r = Math.round(c);
    if (Math.abs(c - r) > 1e-9 * Math.max(1, Math.abs(c))) fail('Use whole-number coefficients: multiply the polynomial by the common denominator first');
    return r || 0;
  });
  if (cs.length === 1) fail(cs[0] === 0 ? 'The zero polynomial has no factors' : 'Enter a polynomial in x of degree 1 or more, such as x^2 - 5x + 6');
  if (cs.length > MAX_DEGREE + 1) fail(`Polynomials up to degree ${MAX_DEGREE} are supported`);
  if (cs.some((c) => Math.abs(c) > MAX_COEFF)) fail('Coefficients can be at most 1,000,000');
  return cs;
}

const use = (ctx, label) => { if (!ctx.methods.includes(label)) ctx.methods.push(label); };

// Binomials and trinomials in x^m that match a² − b², a³ ± b³ or a² ± 2ab + b².
function identity(q) {
  const n = q.length - 1;
  const idx = q.flatMap((c, i) => (c ? [i] : []));
  const [lead, last] = [q[n], q[0]];
  const sqLead = root(lead, 2);
  const m2 = n / 2;
  if (idx.length === 2 && n % 2 === 0 && last < 0 && sqLead && root(-last, 2)) {
    const b = root(-last, 2);
    const parts = [term(m2, sqLead, -b), term(m2, sqLead, b)];
    return { label: 'Identity a² − b²', parts, working: `${polyString(q)} = ${power(mono(sqLead, m2), 2)} − ${b}² = ${parts.map(brk).join('')}` };
  }
  const cubeLead = root(lead, 3);
  const cubeLast = root(Math.abs(last), 3);
  if (idx.length === 2 && n % 3 === 0 && cubeLead && cubeLast) {
    const m3 = n / 3;
    const plus = last > 0;
    const mid = Object.assign(new Array(2 * m3 + 1).fill(0), { 0: cubeLast ** 2, [m3]: (plus ? -1 : 1) * cubeLead * cubeLast, [2 * m3]: cubeLead ** 2 });
    const parts = [term(m3, cubeLead, plus ? cubeLast : -cubeLast), mid];
    return { label: 'Identity a³ ± b³', parts, working: `${polyString(q)} = ${power(mono(cubeLead, m3), 3)} ${plus ? '+' : '−'} ${cubeLast}³ = ${parts.map(brk).join('')}` };
  }
  const sqLast = root(last, 2);
  if (idx.length === 3 && n % 2 === 0 && idx[1] === m2 && sqLead && sqLast && Math.abs(q[m2]) === 2 * sqLead * sqLast) {
    const neg = q[m2] < 0;
    const a = mono(sqLead, m2);
    const f = term(m2, sqLead, neg ? -sqLast : sqLast);
    return { label: 'Identity (a ± b)²', parts: [f], twice: true, working: `${polyString(q)} = ${power(a, 2)} ${neg ? '−' : '+'} 2 × ${a} × ${sqLast} + ${sqLast}² = ${brk(f)}²` };
  }
  return null;
}

function quadratic(q, ctx) {
  const [c, b, a] = q;
  const disc = b * b - 4 * a * c;
  const r = disc >= 0 ? Math.round(Math.sqrt(disc)) : -1;
  if (r < 0 || r * r !== disc) {
    use(ctx, 'Discriminant test');
    ctx.steps.push(['Discriminant', `b² − 4ac = ${par(b)}² − 4 × ${a} × ${par(c)} = ${num(disc)}, which is ${disc < 0 ? 'negative' : 'not a perfect square'}, so ${polyString(q)} cannot be factorised over the rationals`]);
    ctx.out.push(q);
    ctx.irreducible.push(q);
    return;
  }
  use(ctx, 'Splitting the middle term');
  const pair = [(b + r) / 2, (b - r) / 2];
  // Same signs: the smaller number first (x² + 2x + 3x + 6); opposite signs: the larger first (6x² + 9x − 4x − 6).
  const smallerFirst = Math.abs(pair[0]) < Math.abs(pair[1]);
  const [m, n] = smallerFirst === (a * c > 0) ? pair : [pair[1], pair[0]];
  const g1 = gcd(a, m);
  const bracket = [m / g1, a / g1];
  const g2 = (n * g1) / a;
  const second = [g2, g1];
  ctx.steps.push(
    ['Find two numbers', `ac = ${a} × ${par(c)} = ${num(a * c)} and b = ${num(b)}, so the numbers are ${num(m)} and ${num(n)}`],
    ['Split the middle term', `${sumOf([[a, 2], [m, 1], [n, 1], [c, 0]])} = ${g1 === 1 ? '' : g1}x${brk(bracket)} ${g2 < 0 ? '−' : '+'} ${Math.abs(g2)}${brk(bracket)}`],
    ['Common bracket', `= ${brk(bracket)}${brk(second)}`],
  );
  ctx.out.push(bracket, second);
}

// Candidate roots p/d in order of size; p·x − d is tested through P(1) and P(−1) before the exact division.
function rationalRoot(q) {
  const n = q.length - 1;
  const at1 = q.reduce((s, c) => s + c, 0);
  const atM1 = q.reduce((s, c, i) => s + (i % 2 ? -c : c), 0);
  const found = [];
  const leads = divisors(q[n]);
  for (const p of divisors(Math.abs(q[0]))) {
    for (const d of leads) {
      if (gcd(p, d) !== 1) continue;
      for (const s of [1, -1]) {
        const x = d - s * p;
        const y = -d - s * p;
        if ((x && at1 % x) || (y && atM1 % y)) continue;
        found.push([s * p, d]);
      }
    }
  }
  found.sort((u, v) => Math.abs(u[0]) / u[1] - Math.abs(v[0]) / v[1] || v[0] - u[0]);
  for (const [p, d] of found) {
    const quo = divide(q, [-p, d]);
    if (quo) return { p, d, quo };
  }
  return null;
}

// Integer quadratic factors f of a polynomial with no rational root: f(0), f(1), f(−1) must divide q(0), q(1), q(−1).
function quadraticFactor(q) {
  const n = q.length - 1;
  const at1 = q.reduce((s, c) => s + c, 0);
  const atM1 = q.reduce((s, c, i) => s + (i % 2 ? -c : c), 0);
  const [d1, dm] = [divisors(Math.abs(at1)), divisors(Math.abs(atM1))];
  let steps = 0;
  for (const c of divisors(Math.abs(q[0]))) {
    for (const u of d1) {
      for (const v of dm) {
        for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          if (++steps > SEARCH_LIMIT) return 'limit';
          const [f1, fm] = [su * u, sv * v];
          if ((f1 - fm) % 2) continue;
          const a = (f1 + fm) / 2 - c;
          if (a === 0 || q[n] % a) continue;
          const f = [c, (f1 - fm) / 2, a];
          const quo = divide(q, f);
          if (quo) return a > 0 ? { f, quo } : { f: f.map((x) => -x), quo: quo.map((x) => -x) };
        }
      }
    }
  }
  return null;
}

function split(q, ctx) {
  const n = q.length - 1;
  if (n === 1) {
    ctx.out.push(q);
    return;
  }
  const id = identity(q);
  if (id) {
    use(ctx, id.label);
    ctx.steps.push([id.label, id.working]);
    if (id.twice) {
      const start = ctx.out.length;
      split(id.parts[0], ctx);
      ctx.out.push(...ctx.out.slice(start));
    } else {
      for (const part of id.parts) split(part, ctx);
    }
    return;
  }
  if (n === 2) {
    quadratic(q, ctx);
    return;
  }
  const rule = `± p ÷ q with p a factor of ${Math.abs(q[0])} and q a factor of ${q[n]}`;
  const hit = rationalRoot(q);
  if (hit) {
    use(ctx, 'Factor theorem');
    const { p, d, quo } = hit;
    const factor = [-p, d];
    const shown = d === 1 ? q.map((c, i) => c * p ** i).reverse().filter(Boolean) : [];
    const sum = shown.length && shown.every((v) => Math.abs(v) < 1e9) ? `${plainSum(shown)} = ` : '';
    ctx.steps.push(
      ['Factor theorem', `${ctx.rule ? '' : `Possible rational roots: ${rule}. `}P(${d === 1 ? num(p) : `${num(p)}/${d}`}) = ${sum}0, so ${brk(factor)} is a factor`],
      ['Divide', `Dividing by ${brk(factor)} leaves ${polyString(quo)}`],
    );
    ctx.rule = true;
    ctx.out.push(factor);
    split(quo, ctx);
    return;
  }
  const nothing = `No rational root (${rule})`;
  use(ctx, 'Factor theorem');
  const pair = n >= 4 ? quadraticFactor(q) : null;
  if (pair && pair !== 'limit') {
    use(ctx, 'Trial of quadratic factors');
    ctx.steps.push(['Quadratic factor', `${nothing}. Trying quadratic factors: ${brk(pair.f)} divides ${polyString(q)} and leaves ${polyString(pair.quo)}`]);
    ctx.out.push(pair.f);
    ctx.irreducible.push(pair.f);
    split(pair.quo, ctx);
    return;
  }
  ctx.out.push(q);
  if (n <= 5 && !pair) {
    ctx.irreducible.push(q);
    ctx.steps.push(['No further factors', `${nothing}${n >= 4 ? ' and no quadratic factor with whole-number coefficients' : ''}, so ${polyString(q)} is irreducible over the rationals`]);
  } else {
    ctx.unsure.push(q);
    ctx.steps.push(['No further factors found', `${nothing}${pair ? '; the search for quadratic factors stopped at its limit' : ' and no quadratic factor; factors of degree 3 or more are not searched'}`]);
  }
}

const group = (list) => {
  const seen = new Map();
  for (const f of list) {
    const key = f.join();
    seen.set(key, { cs: f, mult: (seen.get(key)?.mult ?? 0) + 1 });
  }
  return [...seen.values()].sort((a, b) => a.cs.length - b.cs.length);
};

const part = (f) => `${brk(f.cs)}${f.mult > 1 ? sup(f.mult) : ''}`;
const distinct = (list) => [...new Map(list.map((f) => [f.join(), f])).values()];

/** The polynomial (integer coefficients, low → high) as a product, with the steps and the check. */
export function factorPolynomial(cs) {
  const lowest = cs.findIndex(Boolean);
  const rest = cs.slice(lowest);
  const content = (rest[rest.length - 1] < 0 ? -1 : 1) * rest.reduce((g, c) => gcd(g, c), 0);
  const q = rest.map((c) => c / content);
  const outer = `${content === 1 ? '' : content === -1 ? '−' : num(content)}${lowest ? mono(1, lowest) : ''}`;
  const ctx = { steps: [], methods: [], out: [], irreducible: [], unsure: [], rule: false };
  if (outer) {
    use(ctx, 'Common factor');
    ctx.steps.push(['Common factor', q.length > 1 ? `${polyString(cs)} = ${outer}${brk(q)}` : `${polyString(cs)} is a single term, so it is already factorised as ${outer}`]);
  }
  if (q.length > 1) split(q, ctx);
  if (q.length === 2) ctx.steps.push(['Linear', `${polyString(q)} has degree 1, so it cannot be factorised further`]);
  const factors = group(ctx.out);
  const display = !factors.length ? outer : !outer && factors.length === 1 && factors[0].mult === 1 ? polyString(factors[0].cs) : outer + factors.map(part).join('');
  let product = [content];
  if (lowest) product = mul(product, term(lowest, 1, 0));
  for (const f of factors) for (let i = 0; i < f.mult; i++) product = mul(product, f.cs);
  const check = product.length === cs.length && product.every((c, i) => c === cs[i]);
  ctx.steps.push(['Result', `${polyString(cs)} = ${display}`]);
  return {
    cs, content, lowest, outer, factors, display, check,
    expanded: polyString(product),
    steps: ctx.steps,
    methods: ctx.methods,
    irreducible: distinct(ctx.irreducible),
    unsure: distinct(ctx.unsure),
    zeros: [...(lowest ? [new Frac(0n)] : []), ...factors.filter((f) => f.cs.length === 2).map((f) => new Frac(-f.cs[0], f.cs[1]))].sort((a, b) => a.cmp(b)),
  };
}
