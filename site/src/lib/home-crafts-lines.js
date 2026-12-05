// Line-based list inputs shared by the home-crafts tools. Pure: no DOM.

import { fail } from '../core/kit.js';

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
const plain = (token) => String(token).replace(/^[−–]/, '-');

/** True when the token is a plain number (the Unicode minus is accepted). */
export const isNumeric = (token) => NUMBER.test(plain(token));

/** Non-empty trimmed lines of a textarea; fails when there are none or more than `max`. */
export function dataLines(text, max, label) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) fail(`${label}: enter at least one line`);
  if (lines.length > max) fail(`${label}: at most ${max} lines (you entered ${lines.length})`);
  return lines;
}

/** One plain number from a token (the Unicode minus is accepted); a clear error names the line. */
export function lineNumber(token, line, label) {
  const t = plain(token);
  const v = NUMBER.test(t) ? Number(t) : NaN;
  if (!Number.isFinite(v) || Math.abs(v) > 1e9) fail(`${label}, line ${line}: "${t.length > 20 ? `${t.slice(0, 20)}…` : t}" is not a usable number`);
  return v;
}

/** The numbers of one line, split on commas, semicolons or spaces; exactly `count` are required. */
export function lineNumbers(line, index, count, label, what) {
  const tokens = line.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== count) fail(`${label}, line ${index}: enter ${what}`);
  return tokens.map((t) => lineNumber(t, index, label));
}
