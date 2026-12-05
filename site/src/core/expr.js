// Safe arithmetic parser for number fields (no eval).
// Supports: 1,00,000 · 1_000 · 2.5e3 · + - * / ^ % ( ) · unary minus · × ÷ −
// suffixes k (thousand), l/lakh/lac, cr/crore, m/mn (million), b/bn (billion),
// a leading ₹ $ € £ ¥ / Rs / INR, and digits of Indian and Arabic scripts (१२३).

const SUFFIX = { k: 1e3, l: 1e5, lakh: 1e5, lac: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, mn: 1e6, b: 1e9, bn: 1e9 };

// Code point of the digit zero in each supported script: Arabic-Indic, Persian, the Indian scripts, full-width.
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xff10];

/** Replace non-ASCII decimal digits (१२३, ௧௨௩, １２３ …) with 0-9. */
export function asciiDigits(s) {
  return String(s).replace(/\p{Nd}/gu, (c) => {
    const cp = c.codePointAt(0);
    const zero = ZEROS.find((z) => cp >= z && cp <= z + 9);
    return zero === undefined ? c : String(cp - zero);
  });
}

// Thousands grouping must end in exactly three digits and be uniform: 1,23,456 (Indian) or 123,456 (international).
// This rejects decimal commas (1,5 · 1,50 · 0,500), which would otherwise be silently read as 15, 150 or 500.
const GROUPED = /^[1-9]\d{0,2}(?:(?:,\d{2})*,\d{3}|(?:,\d{3})+)$/;
export const isGrouped = (digits) => GROUPED.test(digits);

/** The most likely reason a number was rejected, or '' when there is no specific tip. */
export function numberTip(src) {
  const s = asciiDigits(String(src ?? '')).trim();
  return !s.includes('.') && /\d,\d{1,2}(?![\d,])|(?:^|\D)0,\d/.test(s) ? 'Use a dot for decimals (1.5, not 1,5).' : '';
}

function tokenize(src) {
  const s = asciiDigits(src).replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/').toLowerCase()
    .replace(/(?:[₹$€£¥]|\brs\.?|\binr)\s*(?=[\d.])/g, '');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if ('+-*/^%()'.includes(c)) { out.push(c); i++; continue; }
    const num = /^(?:\d[\d,_]*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/.exec(s.slice(i));
    if (num) {
      const raw = num[0];
      // Reject misplaced separators like "1,,2" or trailing ",", and comma groups that are not thousands groups.
      if (/[,_]{2}|[,_]$|[,_]\./.test(raw)) return null;
      const whole = /^[\d,_]*/.exec(raw)[0];
      if (whole.includes(',') && !isGrouped(whole)) return null;
      let v = Number(raw.replace(/[,_]/g, ''));
      i += raw.length;
      const suf = /^\s*([a-z]+)/.exec(s.slice(i));
      if (suf) {
        if (!(suf[1] in SUFFIX)) return null;
        v *= SUFFIX[suf[1]];
        i += suf[0].length;
      }
      out.push(v);
      continue;
    }
    return null;
  }
  return out;
}

/** Evaluate `src`; returns NaN for anything invalid. */
export function parseNumber(src) {
  if (typeof src === 'number') return src;
  const str = String(src ?? '').trim();
  if (!str || str.length > 200) return NaN;
  const t = tokenize(str);
  if (!t || !t.length) return NaN;
  let p = 0;
  const peek = () => t[p];

  // expr := term (('+'|'-') term)*
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') v = t[p++] === '+' ? v + term() : v - term();
    return v;
  }
  // term := unary (('*'|'/'|'%') unary)*
  function term() {
    let v = unary();
    for (;;) {
      const op = peek();
      if (op === '*') { p++; v *= unary(); }
      else if (op === '/') { p++; v /= unary(); }
      else if (op === '%') {
        p++;
        // "50%" alone means 0.5; "a % b" means modulo.
        const n = peek();
        if (n === undefined || n === ')' || n === '+' || n === '-' || n === '*' || n === '/') v /= 100;
        else v %= unary();
      } else return v;
    }
  }
  // unary := ('-'|'+') unary | power
  function unary() {
    if (peek() === '-') { p++; return -unary(); }
    if (peek() === '+') { p++; return unary(); }
    return power();
  }
  // power := atom ('^' unary)?   (right-associative)
  function power() {
    const b = atom();
    if (peek() === '^') { p++; return b ** unary(); }
    return b;
  }
  function atom() {
    const tok = t[p++];
    if (typeof tok === 'number') return tok;
    if (tok === '(') {
      const v = expr();
      if (t[p++] !== ')') throw new Error('paren');
      return v;
    }
    throw new Error('token');
  }

  try {
    const v = expr();
    return p === t.length && Number.isFinite(v) ? v : NaN;
  } catch {
    return NaN;
  }
}

/** True when the text is more than a plain number, so the UI can show "= result". */
export function isExpression(src) {
  const s = String(src ?? '').trim();
  return s !== '' && !/^[-−+]?(?:\d[\d,_]*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s);
}

/** Flip the sign of typed text (the ± key for touch keypads); an expression is negated as a whole. */
export function flipSign(text) {
  const v = String(text ?? '').trim();
  if (!v) return '-';
  const negative = /^[-−]/.test(v);
  const rest = negative ? v.slice(1).trim() : v;
  if (!isExpression(rest)) return negative ? rest : `-${v}`;
  return negative && isOneGroup(rest) ? rest.slice(1, -1) : `-(${v})`;
}

/** True when the text is a single parenthesised group, e.g. "(5+3)" but not "(1)+(2)". */
function isOneGroup(s) {
  if (s[0] !== '(' || s.at(-1) !== ')') return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0 && i < s.length - 1) return false;
  }
  return depth === 0;
}
