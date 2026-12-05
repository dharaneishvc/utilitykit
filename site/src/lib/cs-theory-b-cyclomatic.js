// McCabe cyclomatic complexity: formulas, SEI risk bands and a keyword counter for pasted code. Pure.

import { fail, sum } from '../core/kit.js';

// Upper limit of each band (SEI, Carnegie Mellon).
export const RISK = [[10, 'Simple, low risk'], [20, 'Moderate complexity, moderate risk'], [50, 'Complex, high risk'], [Infinity, 'Untestable, very high risk']];
export const riskBand = (v) => RISK.find(([max]) => v <= max)[1];

/** V(G) = E − N + 2P. A graph of N nodes in P connected components has at least N − P edges. */
export function graphComplexity(e, n, p) {
  if (p > n) fail(`${p} connected components need at least ${p} nodes`);
  if (e < n - p) fail(`${n} nodes in ${p} connected component${p > 1 ? 's' : ''} need at least ${n - p} edges`);
  return e - n + 2 * p;
}

/** Index just after the string that opens at `i`; a single- or double-quoted string ends at the line end. */
function stringEnd(s, i) {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === s[i]) return j + 1;
    else if (s[j] === '\n' && s[i] !== '`') return j;
  }
  return s.length;
}

/** Index just after the comment or string that starts at `i`, or -1 when `i` is code. */
function skippedEnd(s, i) {
  const c = s[i];
  const two = s.slice(i, i + 2);
  const three = s.slice(i, i + 3);
  const after = (end, len) => (end < 0 ? s.length : end + len);
  if (two === '//' || (c === '#' && (i === 0 || /\s/.test(s[i - 1])))) return after(s.indexOf('\n', i), 0);
  if (two === '/*') return after(s.indexOf('*/', i + 2), 2);
  if (three === '"""' || three === "'''") return after(s.indexOf(three, i + 3), 3);
  return c === '"' || c === "'" || c === '`' ? stringEnd(s, i) : -1;
}

/** The code with comments and string literals replaced by spaces. Comments are `//` and C block comments, and `#` after whitespace. */
export function stripCode(code) {
  const s = String(code ?? '');
  let out = '';
  for (let i = 0; i < s.length;) {
    const end = skippedEnd(s, i);
    out += end < 0 ? s[i] : ' ';
    i = end < 0 ? i + 1 : end;
  }
  return out;
}

const DECISIONS = [
  ['if, else if, elif', /\b(?:if|elif|elsif|elseif|unless)\b/g],
  ['for, foreach', /\b(?:for|foreach)\b/g],
  ['while, until', /\b(?:while|until)\b/g],
  ['case', /\bcase\b/g],
  ['catch, except', /\b(?:catch|except)\b/g],
  ['&&, and', /&&|\band\b/g],
  ['||, or, ??', /\|\||\bor\b|\?\?/g],
];
const count = (text, re) => (text.match(re) ?? []).length;

/**
 * Decision tokens in pasted code, after removing comments and strings. `else if` counts once (its `if`) and a short-circuit operator
 * counts as one decision. The ternary `?:` is counted from the `?` that is not part of `??` or `?.`. { rows: [[label, count]], total }
 */
export function decisionCounts(code) {
  const text = stripCode(code);
  const rows = [...DECISIONS.map(([label, re]) => [label, count(text, re)]), ['?: (conditional operator)', count(text.replace(/\?[?.]/g, ' '), /\?/g)]];
  return { rows, total: sum(rows.map((r) => r[1])) };
}

/**
 * V(G) by the chosen route: { v, how, parts, tokens }. `parts` is the number of connected components, `how` shows the arithmetic and
 * `tokens` holds the decision count of pasted code (code mode only).
 */
export function complexityOf(mode, { e, n, p, d, r, code }) {
  if (mode === 'graph') return { v: graphComplexity(e, n, p), how: `E − N + 2P = ${e} − ${n} + 2 × ${p}`, parts: p };
  if (mode === 'decisions') return { v: d + 1, how: `decision points + 1 = ${d} + 1`, parts: 1 };
  if (mode === 'regions') return { v: r, how: `${r} regions`, parts: 1 };
  if (!String(code ?? '').trim()) fail('Code: paste a function to analyse');
  const tokens = decisionCounts(code);
  return { v: tokens.total + 1, how: `decision tokens + 1 = ${tokens.total} + 1`, parts: 1, tokens };
}
