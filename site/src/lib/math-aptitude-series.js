// Number and letter series: finds the rule, predicts the next terms and locates a wrong term (exact fractions).
// Pure: no DOM access.

import { fail } from '../core/kit.js';
import { Frac, F0, F1, blcm, isPrime, sup } from './math-num.js';

const diffs = (s) => s.slice(1).map((x, i) => x.sub(s[i]));
const allEqual = (xs) => xs.every((x) => x.cmp(xs[0]) === 0);
const mod26 = (x) => ((x % 26) + 26) % 26;
const ORD = ['', '1st', '2nd', '3rd', '4th'];
const PASCAL = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1], [1, 5, 10, 10, 5, 1]];

/** 2.5 for 5/2 (terminating decimals), otherwise a fraction such as 1/3. */
export function showFrac(f) {
  if (f.d === 1n) return String(f.n);
  let d = f.d;
  for (const p of [2n, 5n]) while (d % p === 0n) d /= p;
  return d === 1n && String(f.n).length < 16 ? String(f.toNumber()) : `${f.n}/${f.d}`;
}

const signed = (f) => `${f.n < 0n ? '−' : '+'}${showFrac(f.n < 0n ? f.neg() : f)}`;
const times = (r) => (r.n === 1n && r.d > 1n ? `÷${r.d}` : r.n < 0n ? `×(−${showFrac(r.neg())})` : `×${showFrac(r)}`);

const letterOf = (f) => (f.isInt() ? String.fromCharCode(65 + mod26(Number(f.n) - 1)) : showFrac(f));

/** Letters become positions A = 1 … Z = 26, unwrapped so that neighbours are at most 13 places apart. */
function unwrap(pos) {
  const out = [pos[0]];
  for (let i = 1; i < pos.length; i++) {
    let step = mod26(pos[i] - pos[i - 1]);
    if (step > 13) step -= 26;
    out.push(out[i - 1] + step);
  }
  return out;
}

/** Terms typed as numbers or fractions, or as letters ("A, C, F" or "ACF"). */
export function parseSeries(text) {
  let tokens = String(text).split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 1 && /^[a-z]{3,20}$/i.test(tokens[0])) tokens = [...tokens[0]];
  const isLetter = (t) => /^[a-z]$/i.test(t);
  const letters = tokens.length > 0 && tokens.every(isLetter);
  if (!letters && tokens.some(isLetter)) fail('Use either numbers or single letters in a series, not both.');
  if (tokens.length < 3 || tokens.length > 20) fail(`Enter 3 to 20 terms (you gave ${tokens.length}).`);
  if (letters) {
    const terms = unwrap(tokens.map((t) => t.toUpperCase().charCodeAt(0) - 64)).map((x) => new Frac(x));
    return { letters, terms, show: letterOf };
  }
  return { letters, terms: tokens.map((t) => Frac.parse(t, 'Series')), show: showFrac };
}

// ---- Closed form in n ----

function polyString(coef) {
  const den = coef.reduce((d, c) => blcm(d, c.d), 1n);
  let out = '';
  for (let e = coef.length - 1; e >= 0; e--) {
    const c = coef[e].n * (den / coef[e].d);
    if (c === 0n) continue;
    const mag = c < 0n ? -c : c;
    const term = e === 0 ? String(mag) : `${mag === 1n ? '' : mag}n${e > 1 ? sup(e) : ''}`;
    out += out ? ` ${c < 0n ? '−' : '+'} ${term}` : `${c < 0n ? '−' : ''}${term}`;
  }
  return den === 1n ? out : `(${out})/${den}`;
}

/** nth term from Newton's forward differences (first term is n = 1), e.g. "n² + n". */
function polyText(s, k) {
  const coef = Array(k + 1).fill(F0);
  let [row, basis] = [s, [F1]]; // basis = C(n − 1, j) as a polynomial in n
  for (let j = 0; j <= k; j++) {
    basis.forEach((c, e) => { coef[e] = coef[e].add(c.mul(row[0])); });
    row = diffs(row);
    const next = Array(basis.length + 1).fill(F0); // multiply by (n − j − 1) / (j + 1)
    basis.forEach((c, e) => { next[e + 1] = next[e + 1].add(c); next[e] = next[e].sub(c.mul(new Frac(j + 1))); });
    basis = next.map((c) => c.div(new Frac(j + 1)));
  }
  return polyString(coef);
}

// ---- Rule families. Each returns { id, p (free parameters), name, text, step(history) → next term } or null. ----
// `strict` demands a check beyond the data that fixes the rule; non-strict is used to guess a missing term.

function fitAP(s, strict) {
  const d = diffs(s);
  if (d.length < (strict ? 2 : 1) || !allEqual(d)) return null;
  const k = d[0];
  return { id: 'ap', p: 2, name: k.isZero() ? 'Constant series' : 'Arithmetic progression (constant difference)', text: k.isZero() ? 'the same number each time' : `${signed(k)} each time`, step: (h) => h.at(-1).add(k) };
}

function fitGP(s, strict) {
  if (s.slice(0, -1).some((x) => x.isZero())) return null;
  const r = s.slice(1).map((x, i) => x.div(s[i]));
  if (r.length < (strict ? 2 : 1) || !allEqual(r) || r[0].cmp(F1) === 0) return null;
  return { id: 'gp', p: 2, name: 'Geometric progression (constant ratio)', text: `${times(r[0])} each time`, step: (h) => h.at(-1).mul(r[0]) };
}

function fitPoly(s, strict, maxK = 4) {
  let row = s;
  for (let k = 1; k <= maxK; k++) {
    row = diffs(row);
    if (k > 1 && row.length >= (strict ? 2 : 1) && allEqual(row) && !row[0].isZero()) {
      const text = polyText(s, k);
      return {
        id: 'poly', p: k + 1, name: `Polynomial of degree ${k} (${ORD[k]} differences constant = ${showFrac(row[0])})`, text,
        alt: k === 2 ? `steps ${diffs(s).slice(0, 3).map(signed).join(', ')}, … (the step changes by ${signed(row[0])} each time)` : text,
        step: (h) => {
          let x = F0;
          for (let j = 1; j <= k + 1; j++) {
            const t = h[h.length - j].mul(new Frac(PASCAL[k + 1][j]));
            x = j % 2 ? x.add(t) : x.sub(t);
          }
          return x;
        },
      };
    }
  }
  return null;
}

function fitAffine(s, strict) {
  if (s.length < (strict ? 4 : 3) || s[1].cmp(s[0]) === 0) return null;
  const r = s[2].sub(s[1]).div(s[1].sub(s[0]));
  const c = s[1].sub(r.mul(s[0]));
  if (r.isZero() || r.cmp(F1) === 0 || c.isZero() || s.slice(0, -1).some((x, i) => r.mul(x).add(c).cmp(s[i + 1]) !== 0)) return null;
  return { id: 'affine', p: 3, name: 'Each term from the previous: multiply, then add', text: `${times(r)} ${c.n < 0n ? '−' : '+'} ${showFrac(c.n < 0n ? c.neg() : c)}`, step: (h) => h.at(-1).mul(r).add(c) };
}

function fitFib(s, strict) {
  if (s.length < (strict ? 4 : 2) || s.every((x) => x.isZero()) || s.some((x, i) => i > 1 && x.cmp(s[i - 1].add(s[i - 2])) !== 0)) return null;
  return { id: 'fib', p: 2, name: 'Fibonacci type (sum of the previous two)', text: 'each term is the sum of the previous two', step: (h) => h.at(-1).add(h.at(-2)) };
}

function fitRatioAP(s, strict) {
  if (s.length < (strict ? 4 : 3) || s.slice(0, -1).some((x) => x.isZero())) return null;
  const r = s.slice(1).map((x, i) => x.div(s[i]));
  const d = diffs(r);
  if (d.length < (strict ? 2 : 1) || !allEqual(d) || d[0].isZero()) return null;
  const e = d[0];
  return {
    id: 'ratio', p: 3, name: 'The multiplier itself changes by a constant', text: `${r.slice(0, 3).map(times).join(', ')}, … (the multiplier changes by ${signed(e)} each time)`,
    step: (h) => (h.at(-2).isZero() ? F0 : h.at(-1).mul(h.at(-1).div(h.at(-2)).add(e))),
  };
}

const nextPrime = (n) => {
  let x = n + 1n;
  while (!isPrime(x)) x++;
  return x;
};

function fitPrimes(s, strict) {
  if (s.length < (strict ? 3 : 2) || s.some((x, i) => !x.isInt() || !isPrime(x.n) || (i > 0 && x.n !== nextPrime(s[i - 1].n)))) return null;
  return { id: 'primes', p: 2, name: 'Consecutive prime numbers', text: 'the next prime each time', step: (h) => new Frac(nextPrime(h.at(-1).n)) };
}

/** Squares or cubes of consecutive whole numbers plus a constant, e.g. (n + 1)² − 1 = 3, 8, 15, 24. */
function fitPowers(s) {
  if (s.length < 4 || s.some((x) => !x.isInt())) return null;
  for (const k of [2n, 3n]) {
    for (let r = 0; r <= 40; r++) {
      const c = s[0].n - BigInt(r) ** k;
      if (!s.every((x, i) => x.n === BigInt(r + i) ** k + c)) continue;
      const base = r === 1 ? 'n' : r > 1 ? `(n + ${r - 1})` : '(n − 1)';
      return {
        id: 'powers', p: 2, name: `${k === 2n ? 'Squares' : 'Cubes'} of consecutive numbers plus a constant`,
        text: `${base}${sup(k)}${c === 0n ? '' : ` ${c < 0n ? '−' : '+'} ${c < 0n ? -c : c}`}`, step: (h) => new Frac(BigInt(r + h.length) ** k + c),
      };
    }
  }
  return null;
}

// "+d" and "×r" as [learn from two neighbours, apply, show, undo].
const OPS = [
  [(a, b) => b.sub(a), (v, x) => x.add(v), signed, (v, x) => x.sub(v)],
  [(a, b) => (a.isZero() ? null : b.div(a)), (v, x) => x.mul(v), times, (v, x) => (v.isZero() ? null : x.div(v))],
];

/** Every way of reading `s` as two different operations (+d or ×r) used alternately, e.g. ×2, +1, ×2, +1. */
function alternatingRules(s) {
  const found = [];
  for (const op0 of OPS) {
    for (const op1 of OPS) {
      const ops = [[op0, op0[0](s[0], s[1])], [op1, op1[0](s[1], s[2])]];
      if (ops.some(([, v]) => !v) || (op0 === op1 && ops[0][1].cmp(ops[1][1]) === 0)) continue;
      const apply = (i, x) => ops[i % 2][0][1](ops[i % 2][1], x);
      if (s.slice(0, -1).some((x, i) => apply(i, x).cmp(s[i + 1]) !== 0)) continue;
      found.push({
        id: 'alt', p: 4, name: 'Two operations used alternately', text: `alternately ${ops.map(([op, v]) => op[2](v)).join(' and ')}`,
        step: (h) => apply(h.length - 1, h.at(-1)),
        before: (x) => ops[1][0][3](ops[1][1], x), // the term before the first term
      });
    }
  }
  return found;
}

const fitAlternating = (s, strict) => (strict && s.length >= 5 ? alternatingRules(s)[0] ?? null : null);

const FAMILIES = [fitAP, fitGP, fitPowers, fitPoly, fitAffine, fitAlternating, fitFib, fitRatioAP, fitPrimes];
const HALF_FAMILIES = [fitAP, fitGP, fitPoly, fitAffine, fitRatioAP];
const ORDER = ['ap', 'gp', 'powers', 'poly', 'affine', 'alt', 'fib', 'ratio', 'primes', 'interleaved'];
const BACKWARD = ['ap', 'gp', 'poly', 'affine']; // families that stay the same type when the series is reversed

/** Odd and even positions each follow a simple rule (tried only when no single rule fits). */
function fitInterleaved(s) {
  if (s.length < 6) return null;
  const rules = [0, 1].map((r) => {
    const half = s.filter((_, i) => i % 2 === r);
    return HALF_FAMILIES.map((f) => f(half, true)).find(Boolean);
  });
  if (rules.some((r) => !r)) return null;
  return {
    id: 'interleaved', p: rules[0].p + rules[1].p, name: 'Two interleaved series (odd and even positions)',
    text: `odd positions: ${rules[0].text}; even positions: ${rules[1].text}`,
    step: (h) => rules[h.length % 2].step(h.filter((_, i) => i % 2 === h.length % 2)),
  };
}

/** Every rule that fits all of `s`, simplest first. */
export function findRules(s, maxK = 4) {
  let found = FAMILIES.map((f) => f(s, true, maxK)).filter(Boolean);
  if (found.some((r) => r.id === 'powers')) found = found.filter((r) => r.id !== 'poly'); // the same polynomial, less readable
  return found.length ? found : [fitInterleaved(s)].filter(Boolean);
}

const extend = (s, rule, count) => {
  const out = [...s];
  for (let i = 0; i < count; i++) out.push(rule.step(out));
  return out.slice(s.length);
};

// ---- Wrong term ----

/** Next term after `s` from every rule (of the given families) that fits it with as few checks as possible. */
const guess = (s, ids) => FAMILIES.map((f) => f(s, false, 3)).filter((r) => r && (!ids || ids.includes(r.id))).map((r) => r.step(s));

/** Values that term `i` would have if the terms before it, or the terms after it, follow a rule. */
function candidates(s, i) {
  const [before, after] = [s.slice(0, i), s.slice(i + 1)];
  const [u, v, w] = after;
  const out = [...guess(before), ...guess([...after].reverse(), BACKWARD)];
  if (before.length > 2) out.push(...alternatingRules(before).map((r) => r.step(before)));
  if (after.length > 2) out.push(...alternatingRules(after).map((r) => r.before(after[0])));
  if (v) out.push(v.sub(u)); // Fibonacci type read backwards
  if (w && !u.isZero() && !v.isZero()) {
    const earlier = v.div(u).mul(new Frac(2)).sub(w.div(v)); // the multiplier before u, when multipliers change steadily
    if (!earlier.isZero()) out.push(u.div(earlier));
  }
  if (s.every((x) => x.isInt())) {
    const [a, b] = [0, 1, 2].filter((j) => j !== i); // two other terms: one fixes the constant, the other must agree
    for (const k of [2n, 3n]) {
      for (let r = 0; r <= 40; r++) {
        const c = s[a].n - BigInt(r + a) ** k;
        if (s[b].n === BigInt(r + b) ** k + c) out.push(new Frac(BigInt(r + i) ** k + c));
      }
    }
  }
  return [...new Map(out.filter(Boolean).map((x) => [String(x), x])).values()];
}

/** Positions where changing one term makes the series follow a rule that at least two other terms confirm beyond those that fix it. */
export function findWrongTerm(s) {
  const hits = [];
  s.forEach((wrong, i) => {
    for (const right of candidates(s, i)) {
      if (right.cmp(wrong) === 0) continue;
      const rule = findRules(s.map((v, j) => (j === i ? right : v)), 3).find((r) => s.length - 1 - r.p >= 2);
      if (rule) { hits.push({ index: i, wrong, right, rule }); break; }
    }
  });
  return hits.sort((a, b) => ORDER.indexOf(a.rule.id) - ORDER.indexOf(b.rule.id) || a.index - b.index);
}

// ---- Report ----

/** Term, differences and ratio for each row; rows from `given` onwards are predictions. */
function seriesTable(values, labels, given, letters) {
  const levels = [values];
  for (let j = 1; j <= 3; j++) levels.push(diffs(levels[j - 1]));
  const cell = (f) => (f ? showFrac(f) : '');
  return {
    head: ['No.', letters ? 'Letter' : 'Term', ...(letters ? ['Position'] : []), '1st difference', '2nd difference', '3rd difference', ...(letters ? [] : ['Ratio'])],
    rows: values.map((v, i) => [
      `${i + 1}${i >= given ? ' (next)' : ''}`, labels[i],
      ...(letters ? [v.isInt() ? String(mod26(Number(v.n)) || 26) : '—'] : []),
      ...[1, 2, 3].map((j) => cell(levels[j][i])),
      ...(letters ? [] : [i + 1 < values.length && !v.isZero() ? showFrac(values[i + 1].div(v)) : '']),
    ]),
    caption: letters ? 'Letters as positions (A = 1 … Z = 26) and their differences' : 'Terms, differences and ratios',
  };
}

/** Rows, table and note for "find the rule and next terms" or "find the wrong term". */
export function seriesReport(text, mode, count) {
  const { letters, terms, show } = parseSeries(text);
  const ruleText = (r) => (letters && r.alt ? r.alt : r.text);
  const list = (xs) => xs.map(show).join(', ');
  const plain = () => seriesTable(terms, terms.map(show), terms.length, letters);

  if (mode === 'wrong') {
    if (terms.length < 5) fail('Enter at least 5 terms to look for a wrong term.');
    const own = findRules(terms, 3);
    if (own.length) {
      return { rows: [{ label: 'Wrong term', value: 'None: every term fits' }, { label: 'Rule followed by all terms', value: ruleText(own[0]) }], table: plain() };
    }
    const hits = findWrongTerm(terms);
    if (!hits.length) return { rows: [{ label: 'Wrong term', value: 'No single wrong term found' }], table: plain(), note: 'No one-term change makes these terms follow a simple rule. There may be more than one wrong term, or a rule this tool does not test.' };
    const [best, ...rest] = hits;
    const fixed = terms.map((t, i) => (i === best.index ? best.right : t));
    const labels = terms.map((t, i) => (i === best.index ? `${show(t)} → ${show(best.right)}` : show(t)));
    return {
      rows: [
        { label: 'Wrong term', value: show(best.wrong) },
        { label: 'Position', value: best.index + 1, fmt: 'int' },
        { label: 'It should be', value: show(best.right) },
        { label: 'Rule of the corrected series', value: ruleText(best.rule) },
        { label: 'Pattern family', value: best.rule.name },
        rest.length && { label: 'Other possibilities', value: rest.slice(0, 3).map((h) => `term ${h.index + 1}: ${show(h.wrong)} → ${show(h.right)} (${ruleText(h.rule)})`).join('; ') },
      ],
      table: seriesTable(fixed, labels, terms.length, letters),
      note: rest.length ? 'More than one correction works; the first is the simplest rule. Check which one your question intends.' : undefined,
    };
  }

  const [main, ...others] = findRules(terms);
  if (!main) return { rows: [{ label: 'Rule found', value: 'No simple rule found' }], table: plain(), note: 'Try more terms. If one term looks out of place, switch to “find the wrong term”.' };
  const next = extend(terms, main, count);
  const firstOf = others.map((r) => extend(terms, r, 1)[0]);
  const differ = firstOf.some((x) => x.cmp(next[0]) !== 0);
  return {
    rows: [
      { label: 'Rule found', value: ruleText(main), hint: ['poly', 'powers'].includes(main.id) && !letters ? 'n is the position of the term (first term n = 1)' : undefined },
      { label: 'Next terms', value: list(next) },
      { label: 'Pattern family', value: main.name },
      others.length && { label: 'Other rules that also fit', value: others.map((r, i) => `${ruleText(r)} → next ${show(firstOf[i])}`).join('; ') },
    ],
    table: seriesTable([...terms, ...next], [...terms, ...next].map(show), terms.length, letters),
    note: differ ? 'Several rules fit these terms but predict different next terms; the answer key may follow a different one.' : undefined,
  };
}
