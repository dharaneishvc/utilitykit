// String matching traces: naive search, Knuth–Morris–Pratt and Rabin–Karp, with exact comparison counts. Pure: no DOM access.

/** User-perceived characters (so Hindi or Tamil letters stay whole); code points where Intl.Segmenter is missing. */
export const chars = (s) => (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment) : [...s]);

export const equality = (ci) => (ci ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b);

const show = (c) => (c === ' ' ? '␣' : c);
const PAIR_CAP = 16;
const count = (n) => `${n} comparison${n === 1 ? '' : 's'}`;

function pairText(done) {
  const text = done.slice(0, PAIR_CAP).map(([a, b, ok]) => `${show(a)}${ok ? '=' : '≠'}${show(b)}`).join(' ');
  return done.length > PAIR_CAP ? `${text} … (${done.length} in all)` : text;
}

/** Compare T[s…] with the pattern from its first character; returns the pairs compared and whether all of it matched. */
function compareAt(T, P, s, eq) {
  const done = [];
  let k = 0;
  while (k < P.length) {
    const ok = eq(T[s + k], P[k]);
    done.push([T[s + k], P[k], ok]);
    if (!ok) break;
    k++;
  }
  return { done, hit: k === P.length, at: k };
}

/** π[i] = length of the longest proper prefix of P[0…i] that is also its suffix. */
export function prefixTable(P, eq) {
  const pi = [0];
  let comparisons = 0;
  for (let i = 1, k = 0; i < P.length; i++) {
    for (;;) {
      comparisons++;
      if (eq(P[i], P[k])) {
        k++;
        break;
      }
      if (k === 0) break;
      k = pi[k - 1];
    }
    pi[i] = k;
  }
  return { pi, comparisons };
}

export function naiveSearch(T, P, eq) {
  const rows = [];
  const matches = [];
  let comparisons = 0;
  for (let s = 0; s + P.length <= T.length; s++) {
    const { done, hit, at } = compareAt(T, P, s, eq);
    comparisons += done.length;
    if (hit) matches.push(s);
    rows.push([s, T.slice(s, s + P.length).join(''), pairText(done), hit ? `Match (${count(done.length)})` : `Mismatch at pattern index ${at} (${count(done.length)})`]);
  }
  return { rows, matches, comparisons };
}

/** Each row is one alignment of the pattern; after a mismatch the already matched prefix π[j − 1] is not compared again. */
export function kmpSearch(T, P, eq) {
  const { pi, comparisons: building } = prefixTable(P, eq);
  const m = P.length;
  const rows = [];
  const matches = [];
  let comparisons = 0;
  let [i, j] = [0, 0];
  let cur = { shift: 0, skipped: 0, done: [] };
  const close = (result) => rows.push([cur.shift, T.slice(cur.shift, cur.shift + m).join(''), cur.skipped, pairText(cur.done), result]);
  const restart = (k) => {
    j = k;
    cur = { shift: i - j, skipped: j, done: [] };
  };
  // Stop as soon as the text left is shorter than the rest of the pattern.
  while (T.length - i >= m - j) {
    comparisons++;
    const ok = eq(T[i], P[j]);
    cur.done.push([T[i], P[j], ok]);
    if (ok) {
      i++;
      j++;
      if (j === m) {
        matches.push(i - m);
        close(`Match at ${i - m}; π[${m - 1}] = ${pi[m - 1]} is kept for an overlapping match`);
        restart(pi[m - 1]);
      }
    } else if (j > 0) {
      close(`Mismatch at pattern index ${j}; π[${j - 1}] = ${pi[j - 1]}, so shift by ${j - pi[j - 1]}`);
      restart(pi[j - 1]);
    } else {
      close('Mismatch at pattern index 0; shift by 1');
      i++;
      restart(0);
    }
  }
  return { rows, matches, comparisons, pi, building };
}

/** Numeric value of a character; any value works because every hit is checked character by character. */
const value = (c) => [...c].reduce((v, ch) => (v * 1114112 + ch.codePointAt(0)) % 2147483647, 0);

export function rabinKarp(T, P, eq, { base, mod, ci }) {
  const [n, m] = [T.length, P.length];
  const digit = (c) => value(ci ? c.toLowerCase() : c) % mod;
  const [t, p] = [T.map(digit), P.map(digit)];
  let high = 1;
  for (let k = 1; k < m; k++) high = (high * base) % mod;
  let [hp, ht] = [0, 0];
  for (let k = 0; k < m; k++) {
    hp = (hp * base + p[k]) % mod;
    ht = (ht * base + t[k]) % mod;
  }
  const rows = [];
  const matches = [];
  let [comparisons, spurious] = [0, 0];
  for (let s = 0; s + m <= n; s++) {
    let compared = '–';
    let result = 'Hashes differ: no characters compared';
    if (ht === hp) {
      const { done, hit } = compareAt(T, P, s, eq);
      comparisons += done.length;
      compared = pairText(done);
      if (hit) matches.push(s);
      else spurious++;
      result = hit ? `Match (${count(done.length)})` : `Spurious hit: equal hashes, different characters (${count(done.length)})`;
    }
    rows.push([s, T.slice(s, s + m).join(''), ht, compared, result]);
    if (s + m < n) ht = ((((ht - t[s] * high) % mod) + mod) * base + t[s + m]) % mod;
  }
  return { rows, matches, comparisons, spurious, patternHash: hp };
}
