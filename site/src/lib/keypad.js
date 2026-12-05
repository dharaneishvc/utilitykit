// Keypad calculator logic: editing the expression text and evaluating it. Pure: no DOM access.
// Expressions use × ÷ − so the display reads like a school calculator; lib/math-expr.js evaluates them.

import { evaluate } from './math-expr.js';
import { UserError } from '../core/kit.js';

export const MAX_LENGTH = 120;
export const FUNCTION_KEYS = ['sin(', 'cos(', 'tan(', 'asin(', 'acos(', 'atan(', 'ln(', 'log(', 'sqrt(', 'exp('];
const CONSTANT_KEYS = ['π', 'e', 'Ans', 'M'];
const OPS = new Set(['+', '−', '×', '÷', '^']);
const OPERAND_END = /[\d.)%!]$|(?:π|e|Ans|M)$/;
const IDENT_END = /(?:π|e|Ans|M)$/;
const FUNCTION_TAIL = /(?:asin|acos|atan|sin|cos|tan|ln|log|sqrt|exp)\($/;
const DANGLING = /(?:(?:asin|acos|atan|sin|cos|tan|ln|log|sqrt|exp)?\(|[+−×÷^])+$/;

const operandEnds = (t) => OPERAND_END.test(t);
const openBrackets = (t) => [...t].reduce((n, c) => n + (c === '(') - (c === ')'), 0);
// Keys that carry on from a result instead of starting a new calculation.
const continues = (key) => OPS.has(key) || ['%', '!', '²', '1/x', '±', ')'].includes(key);

/** Remove the last symbol: a whole function name with its bracket, "Ans", or one character. */
function backspace(t) {
  const fn = FUNCTION_TAIL.exec(t);
  if (fn) return t.slice(0, -fn[0].length);
  return t.endsWith('Ans') ? t.slice(0, -3) : t.slice(0, -1);
}

function negate(t) {
  const m = /^(.*?)(\d+\.?\d*|\.\d+)$/.exec(t);
  if (!m) return !t || /[+−×÷^(]$/.test(t) ? `${t}−` : t;
  const before = m[1];
  // A minus that follows an operator or bracket is a sign: toggle it. After an operand it is a subtraction: add a sign.
  if (before.endsWith('−') && !operandEnds(before.slice(0, -1))) return before.slice(0, -1) + m[2];
  return `${before}−${m[2]}`;
}

/**
 * Apply one key to the editor state { text, fresh } and return the new state.
 * `fresh` is true right after "=": a digit then starts a new calculation, an operator continues from the result.
 */
export function press(state, key) {
  if (key === 'AC') return { text: '', fresh: false };
  if (key === '⌫') return { text: state.fresh ? '' : backspace(state.text), fresh: false };
  const t = state.fresh && !continues(key) ? '' : state.text;
  const next = (text) => ({ text: text.length > MAX_LENGTH ? state.text : text, fresh: false });

  if (/^\d$/.test(key)) {
    if (IDENT_END.test(t)) return next(`${t}×${key}`);
    return next(/(?:^|[^\d.])0$/.test(t) ? t.slice(0, -1) + key : t + key);
  }
  if (key === '.') {
    if (/\d*\.\d*$/.test(t) && !IDENT_END.test(t)) return next(t);
    if (IDENT_END.test(t)) return next(`${t}×0.`);
    return next(/\d$/.test(t) ? `${t}.` : `${t}0.`);
  }
  if (OPS.has(key)) {
    if (!t) return next(key === '−' ? '−' : '');
    const last = t.at(-1);
    if (last === '(') return next(key === '−' ? `${t}−` : t);
    if (!OPS.has(last)) return next(t + key);
    if (key === '−' && '×÷^'.includes(last)) return next(t + key);
    const stripped = t.replace(/[+−×÷^]+$/, '');
    return next(stripped ? stripped + key : key === '−' ? '−' : '');
  }
  switch (key) {
    case '(': return next(IDENT_END.test(t) || /[\d.)%!]$/.test(t) ? `${t}×(` : `${t}(`);
    case ')': return next(openBrackets(t) > 0 && operandEnds(t) ? `${t})` : t);
    case '%': case '!': return next(operandEnds(t) ? t + key : t);
    case '²': return next(operandEnds(t) ? `${t}^2` : t);
    case '1/x': return next(operandEnds(t) ? `${t}^(−1)` : t);
    case '±': return next(negate(t));
    default: {
      if (!CONSTANT_KEYS.includes(key) && !FUNCTION_KEYS.includes(key)) return next(t);
      // A name glued to a name or digit would read as one word ("π2") or an exponent ("2e5"), so multiply explicitly.
      const needsTimes = IDENT_END.test(t) || (key === 'e' && /[\d.]$/.test(t));
      return next(needsTimes ? `${t}×${key}` : t + key);
    }
  }
}

const clean = (v) => Number(v.toPrecision(12));

/**
 * Evaluate the typed text. A dangling operator or open bracket is ignored and unclosed brackets are closed.
 * "200+10%" means 200 + 10% of 200 (as on a phone calculator); elsewhere % divides by 100.
 * Returns { ok: true, value } or { ok: false, empty, error }.
 */
export function evalText(text, { ans = 0, mem = 0, angle = 'deg' } = {}) {
  let t = text.replace(DANGLING, '');
  if (!t) return { ok: false, empty: true, error: '' };
  t += ')'.repeat(Math.max(0, openBrackets(t)));
  const scope = { ans, m: mem };
  try {
    const pct = /^(.+?)([+−])(\d+\.?\d*|\.\d+)%$/.exec(t);
    let value;
    if (pct) {
      const base = evaluate(pct[1], scope, { angle });
      value = pct[2] === '+' ? base + (base * Number(pct[3])) / 100 : base - (base * Number(pct[3])) / 100;
    } else value = evaluate(t, scope, { angle });
    if (Number.isNaN(value)) return { ok: false, empty: false, error: 'Not a number' };
    if (!Number.isFinite(value)) return { ok: false, empty: false, error: 'Cannot divide by zero, or the result is too large' };
    return { ok: true, value: clean(value) };
  } catch (e) {
    return { ok: false, empty: false, error: e instanceof UserError ? e.message : 'Check the expression' };
  }
}

/** Text form of a result that can be carried on into the next calculation. */
export const resultText = (v) => String(v).replace('-', '−');

/** Press "=": the new state and the history entry, or the error to show. */
export function equals(state, ctx) {
  const r = evalText(state.text, ctx);
  if (!r.ok) return { error: r.empty ? '' : r.error };
  return { state: { text: resultText(r.value), fresh: true }, entry: { expr: state.text, value: r.value } };
}
