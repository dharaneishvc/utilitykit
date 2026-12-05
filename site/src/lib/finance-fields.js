// Compact builders for tool inputs and result rows, shared by finance and business tools.

import { round } from '../core/kit.js';

export const money = (id, label, value, o = {}) => ({ id, label, type: 'number', unit: '₹', value, min: 0, max: 1e13, ...o });
export const pct = (id, label, value, o = {}) => ({ id, label, type: 'number', unit: '%', value, min: 0, max: 100, ...o });
export const pa = (id, label, value, o = {}) => pct(id, label, value, { unit: '% p.a.', ...o });
export const num = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
export const int = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
export const years = (id, label, value, o = {}) => int(id, label, value, { unit: 'years', min: 1, max: 50, ...o });
export const months = (id, label, value, o = {}) => int(id, label, value, { unit: 'months', min: 1, max: 600, ...o });
export const select = (id, label, options, value) => ({ id, label, type: 'select', options, value: value ?? [options[0]].flat()[0] });
export const area = (id, label, value, placeholder) => ({ id, label, type: 'textarea', value, placeholder, maxLength: 20000 });
export const check = (id, label, value = false) => ({ id, label, type: 'checkbox', value });

const withHint = (row, hint) => (hint ? { ...row, hint } : row);
export const M = (label, value, hint) => withHint({ label, value, fmt: 'money' }, hint);
export const PC = (label, value, hint) => withHint({ label, value: round(value, 2), fmt: 'pct' }, hint);
export const R = (label, value, fmt = 'num', unit) => ({ label, value, fmt, ...(unit && { unit }) });
export const S = (label, value, hint) => withHint({ label, value: String(value) }, hint);

/** Add type 'calc' and the group to each tool; `keywords` may be a comma-separated string. */
export const inGroup = (group, tools) => tools.map((t) => ({
  type: 'calc',
  group,
  ...t,
  keywords: typeof t.keywords === 'string' ? t.keywords.split(/\s*,\s*/) : t.keywords,
}));

/** "3 years 4 months" from a month count. */
export function ym(n) {
  const m = Math.ceil(n - 1e-9);
  const y = Math.floor(m / 12);
  const r = m % 12;
  const part = (k, w) => (k ? `${k} ${w}${k === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(r, 'month')].filter(Boolean).join(' ') || '0 months';
}
