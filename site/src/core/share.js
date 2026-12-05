// Plain-text summaries of a result for chat apps and notes. Pure: no DOM access.

import { fmt } from './format.js';
import { options } from './engine.js';

const isNum = (v) => typeof v === 'number';
export const show = (v, kind) => (isNum(v) ? fmt(v, kind) : String(v));

/** One line per result, e.g. "Monthly EMI: 21,695.58". A label that already ends in "=" or ":" is not given another colon. */
export const summaryLine = (r) => `${r.label}${/[=:]$/.test(r.label) ? '' : ':'} ${show(r.value, r.fmt)}${r.unit ? ` ${r.unit}` : ''}`;

const MAX_VALUE = 40;
const MAX_ROWS = 8;
const clip = (s) => (s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE - 1).trimEnd()}…` : s);

/** "Loan amount 25,00,000 · Rate 8.5 %" from a tool's inputs and the raw values typed into them. Blank values are left out. */
export function describeInputs(tool, raw) {
  const parts = [];
  for (const input of tool.inputs || []) {
    let v = String(raw[input.id] ?? '').trim();
    if (input.type === 'checkbox') {
      if (v === '1' || v === 'true') parts.push(input.label || input.id);
      continue;
    }
    if (!v) continue;
    if (input.type === 'select') v = options(input).find((o) => o.value === raw[input.id])?.label ?? v;
    parts.push(`${input.label || input.id} ${clip(v.replace(/\s*\n\s*/g, ' / '))}${input.unit ? ` ${input.unit}` : ''}`);
  }
  return parts.join(' · ');
}

/**
 * The message people paste into a chat: title, inputs, results and the link that reopens the calculation.
 * `rows` are normalised result rows; only the first few are listed so the message stays short.
 */
export function buildMessage({ title, inputs = '', rows, url = '', site = 'UtilityKit' }) {
  const lines = [title];
  if (inputs) lines.push(inputs);
  const shown = rows.slice(0, MAX_ROWS).map(summaryLine);
  if (shown.length) lines.push('', ...shown);
  if (rows.length > MAX_ROWS) lines.push(`…and ${rows.length - MAX_ROWS} more`);
  lines.push('', url ? `${site}: ${url}` : site);
  return lines.join('\n');
}
