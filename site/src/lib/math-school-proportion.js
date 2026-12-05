// Proportion: test a : b = c : d, fourth, third and mean proportionals, continued proportion and the
// invertendo, alternendo, componendo, dividendo forms, all with exact fractions. Pure: no DOM access.

import { Frac, fnum } from './math-num.js';

const fr = (x) => Frac.from(x);
const quotient = (x, y) => (y.isZero() ? null : x.div(y));
const minus = (s) => s.replace(/-/g, '−');
const term = (f) => (f.isInt() ? String(f.n) : `${f.n}/${f.d}`);

/** An exact ratio as "5/3 (1.666667)", whole numbers plainly, and "undefined" for a zero denominator. */
const fracText = (f) => (!f ? 'undefined' : f.isInt() ? minus(String(f)) : minus(`${f} (${fnum(f.toNumber(), 6)})`));

/** x : y in lowest terms, such as "2 : 3". */
const lowest = (x, y) => {
  const r = x.div(y);
  return `${r.n} : ${r.d}`;
};

const isqrt = (n) => {
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) ** 2n <= n) x++;
  return x;
};
/** The exact square root of a fraction, or null when it is irrational. */
export function fracSqrt(f) {
  const [n, d] = [isqrt(f.n), isqrt(f.d)];
  return n * n === f.n && d * d === f.d ? new Frac(n, d) : null;
}

export const fourth = (a, b, c) => fr(b).mul(fr(c)).div(fr(a));
export const third = (a, b) => fr(b).mul(fr(b)).div(fr(a));

/** The proportion a : b = c : d and its five standard rewritings, each with both ratios and whether they are equal (null: undefined). */
export function forms([A, B, C, D]) {
  const [a, b, c, d] = [A, B, C, D].map(term);
  return [
    ['Given', `${a} : ${b} = ${c} : ${d}`, quotient(A, B), quotient(C, D)],
    ['Invertendo', `${b} : ${a} = ${d} : ${c}`, quotient(B, A), quotient(D, C)],
    ['Alternendo', `${a} : ${c} = ${b} : ${d}`, quotient(A, C), quotient(B, D)],
    ['Componendo', `(${a} + ${b}) : ${b} = (${c} + ${d}) : ${d}`, quotient(A.add(B), B), quotient(C.add(D), D)],
    ['Dividendo', `(${a} − ${b}) : ${b} = (${c} − ${d}) : ${d}`, quotient(A.sub(B), B), quotient(C.sub(D), D)],
    ['Componendo and dividendo', `(${a} + ${b}) : (${a} − ${b}) = (${c} + ${d}) : (${c} − ${d})`, quotient(A.add(B), A.sub(B)), quotient(C.add(D), C.sub(D))],
  ].map(([name, text, left, right]) => ({ name, text, left, right, holds: left && right ? left.cmp(right) === 0 : null }));
}

const verdict = (holds) => (holds === null ? 'Undefined' : holds ? 'Yes' : 'No');
const tableOf = (terms) => ({
  head: ['Form', 'With the numbers', 'Left ratio', 'Right ratio', 'Equal?'],
  rows: forms(terms).map((f) => [f.name, f.text, fracText(f.left), fracText(f.right), verdict(f.holds)]),
  caption: 'The same proportion written in other ways',
});

const row = (label, value, hint) => ({ label, value: typeof value === 'object' ? value.toNumber() : value, hint });

/** Rows and the rewriting table for one of the modes: test, fourth, third, mean, continued, cd. */
export function solveProportion(mode, a, b, c, d) {
  const [A, B, C, D] = [a, b, c, d].map(fr);
  const [na, nb, nc, nd] = [a, b, c, d].map((x) => fnum(x));
  const exact = (f) => (f.isInt() ? undefined : `Exactly ${minus(String(f))}`);
  switch (mode) {
    case 'fourth': {
      const x = fourth(a, b, c);
      return {
        rows: [
          row('Fourth proportional x', x, exact(x)),
          row('Working', `x = b × c ÷ a = ${nb} × ${nc} ÷ ${na} = ${fracText(x)}`),
          row('Proportion', `${na} : ${nb} = ${nc} : ${term(x)}`),
          row('Common ratio a ÷ b', fracText(A.div(B))),
        ],
        table: tableOf([A, B, C, x]),
      };
    }
    case 'third': {
      const x = third(a, b);
      return {
        rows: [
          row('Third proportional x', x, exact(x)),
          row('Working', `x = b² ÷ a = ${nb}² ÷ ${na} = ${fracText(x)}`),
          row('Continued proportion', `${na} : ${nb} : ${term(x)}`, `${na} : ${nb} = ${nb} : ${term(x)}`),
          row('Common ratio b ÷ a', fracText(B.div(A))),
        ],
        table: tableOf([A, B, B, x]),
      };
    }
    case 'mean': {
      const product = A.mul(B);
      const m = fracSqrt(product);
      const working = `m = √(a × b) = √(${na} × ${nb}) = √${term(product)}`;
      if (!m) {
        return {
          rows: [row('Mean proportional m', Math.sqrt(product.toNumber()), 'Irrational: a × b is not the square of a rational number'), row('Working', `${working} ≈ ${fnum(Math.sqrt(product.toNumber()), 8)}`)],
        };
      }
      return {
        rows: [
          row('Mean proportional m', m, exact(m)),
          row('Working', `${working} = ${fracText(m)}`),
          row('Proportion', `${na} : ${term(m)} = ${term(m)} : ${nb}`),
          row('Common ratio a ÷ m', fracText(A.div(m))),
        ],
        table: tableOf([A, m, m, B]),
      };
    }
    case 'continued': {
      const [square, product] = [B.mul(B), A.mul(C)];
      const yes = square.cmp(product) === 0;
      return {
        rows: [
          row('Are a, b, c in continued proportion?', yes ? 'Yes' : 'No', yes ? `${na} : ${nb} = ${nb} : ${nc}` : 'b² must equal a × c'),
          row('b²', square, `${nb} × ${nb}`),
          row('a × c', product, `${na} × ${nc}`),
          yes
            ? row('Common ratio b ÷ a', fracText(B.div(A)), `b is the mean proportional between a and c; c is the third proportional to a and b`)
            : row('For a continued proportion c would have to be', third(a, b), 'The third proportional b² ÷ a'),
        ],
        table: tableOf([A, B, B, C]),
      };
    }
    case 'cd': {
      const f = Object.fromEntries(forms([A, B, C, D]).map((x) => [x.name, x]));
      const show = (x, label, hint) => row(label, x.holds === null ? 'Undefined' : x.holds ? fracText(x.left) : `${fracText(x.left)} ≠ ${fracText(x.right)}`, x.holds === null ? 'A denominator is zero (a − b or c − d is 0)' : x.holds ? hint : 'The numbers are not in proportion, so this form does not hold');
      return {
        rows: [
          show(f['Componendo and dividendo'], 'Componendo and dividendo', `${f['Componendo and dividendo'].text}; both ratios are equal`),
          show(f.Componendo, 'Componendo', `${f.Componendo.text}; both ratios are equal`),
          show(f.Dividendo, 'Dividendo', `${f.Dividendo.text}; both ratios are equal`),
          show(f.Invertendo, 'Invertendo', `${f.Invertendo.text}; both ratios are equal`),
          show(f.Alternendo, 'Alternendo', `${f.Alternendo.text}; both ratios are equal`),
          show(f.Given, 'Given a ÷ b = c ÷ d', `${f.Given.text}; both ratios are equal`),
        ],
        table: tableOf([A, B, C, D]),
      };
    }
    default: {
      const [ad, bc] = [A.mul(D), B.mul(C)];
      const yes = ad.cmp(bc) === 0;
      return {
        rows: [
          row('Is a : b = c : d a proportion?', yes ? 'Yes' : 'No', yes ? `${na} : ${nb} = ${nc} : ${nd} because ${na} × ${nd} = ${fracText(ad)} = ${nb} × ${nc}` : `${na} × ${nd} = ${fracText(ad)} but ${nb} × ${nc} = ${fracText(bc)}`),
          row('Product of the extremes a × d', ad, `${na} × ${nd}`),
          row('Product of the means b × c', bc, `${nb} × ${nc}`),
          row('a : b in lowest terms', lowest(A, B)),
          row('c : d in lowest terms', lowest(C, D)),
          yes ? row('Common ratio a ÷ b', fracText(A.div(B))) : row('For a proportion d would have to be', fourth(a, b, c), 'The fourth proportional b × c ÷ a'),
        ],
        table: tableOf([A, B, C, D]),
      };
    }
  }
}
