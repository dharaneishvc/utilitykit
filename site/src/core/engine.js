// Tool execution engine: coerces raw (string) inputs, validates them, runs compute().
// Pure: shared by the UI and the test-suite.

import { UserError, fail, today } from './kit.js';
import { parseNumber, numberTip } from './expr.js';

const NUMERIC = new Set(['number', 'int']);
export const INPUT_TYPES = new Set(['number', 'int', 'select', 'text', 'textarea', 'date', 'time', 'checkbox', 'color']);

// Default input length limits; a tool that really needs more sets `maxLength`.
export const DEFAULT_MAX_LENGTH = { text: 2000, textarea: 100000 };
// Hostile or oversized input can exhaust the stack or the regex engine. These are limits, not bugs.
const RESOURCE_LIMIT = /call stack|too much recursion|Invalid (?:array|string) length|Regular expression too large/i;

/** Option list normalised to [{ value, label }]. Accepts ['a', 'b'] or [['a', 'A'], ...]. */
export function options(input) {
  return (input.options || []).map((o) => (Array.isArray(o) ? { value: String(o[0]), label: String(o[1]) } : { value: String(o), label: String(o) }));
}

/** Default raw value of an input as a string ('today' resolves to the local date). */
export function defaultRaw(input) {
  const v = input.value;
  if (input.type === 'checkbox') return v ? '1' : '';
  if (input.type === 'select' && v == null) return options(input)[0]?.value ?? '';
  if (input.type === 'date' && v === 'today') return today();
  return v == null ? '' : String(v);
}

export function defaults(tool) {
  const out = {};
  for (const i of tool.inputs || []) out[i.id] = defaultRaw(i);
  return out;
}

const fmtLimit = (n) => String(n);

/** Convert raw string values to typed values; throws UserError on invalid input. */
export function coerce(tool, raw = {}) {
  const values = {};
  for (const input of tool.inputs || []) {
    const label = input.label || input.id;
    let s = raw[input.id];
    if (s == null) s = defaultRaw(input);
    s = String(s);
    const blank = s.trim() === '';

    if (NUMERIC.has(input.type)) {
      if (blank) {
        if (input.optional) { values[input.id] = null; continue; }
        fail(`${label} is required`);
      }
      const n = parseNumber(s);
      if (Number.isNaN(n)) fail(`${label}: enter a valid number${numberTip(s) && `. ${numberTip(s)}`}`);
      if (input.type === 'int' && !Number.isInteger(n)) fail(`${label} must be a whole number`);
      if (input.min != null && n < input.min) fail(`${label} must be at least ${fmtLimit(input.min)}`);
      if (input.max != null && n > input.max) fail(`${label} must be at most ${fmtLimit(input.max)}`);
      if (input.gt != null && !(n > input.gt)) fail(`${label} must be greater than ${fmtLimit(input.gt)}`);
      if (input.lt != null && !(n < input.lt)) fail(`${label} must be less than ${fmtLimit(input.lt)}`);
      values[input.id] = n;
    } else if (input.type === 'select') {
      const opts = options(input);
      values[input.id] = opts.some((o) => o.value === s) ? s : defaultRaw(input);
    } else if (input.type === 'checkbox') {
      values[input.id] = s === '1' || s === 'true';
    } else if (input.type === 'date') {
      if (blank) {
        if (input.optional) { values[input.id] = null; continue; }
        fail(`${label} is required`);
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) fail(`${label}: enter a valid date`);
      values[input.id] = s;
    } else if (input.type === 'time') {
      if (blank) {
        if (input.optional) { values[input.id] = null; continue; }
        fail(`${label} is required`);
      }
      const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
      if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) fail(`${label}: enter a valid time (HH:MM)`);
      values[input.id] = s;
    } else {
      const max = input.maxLength ?? DEFAULT_MAX_LENGTH[input.type] ?? DEFAULT_MAX_LENGTH.text;
      if (s.length > max) fail(`${label} is too long (max ${max} characters)`);
      if (blank && input.required) fail(`${label} is required`);
      values[input.id] = s;
    }
  }
  return values;
}

/** Normalise compute() output to { rows, table?, note? }. */
export function normalize(out) {
  if (out == null) return { rows: [] };
  if (Array.isArray(out)) return { rows: out.filter(Boolean) };
  return { ...out, rows: (out.rows || []).filter(Boolean) };
}

/**
 * Run a calc tool with raw values.
 * Returns { ok: true, values, out } or { ok: false, error } for user errors and input-size limits.
 * Programming errors propagate so tests catch them.
 */
export function run(tool, raw) {
  try {
    const values = coerce(tool, raw);
    const out = normalize(tool.compute(values));
    const bad = (v) => typeof v === 'number' && !Number.isFinite(v);
    if (out.rows.some((r) => bad(r.value)) || out.table?.rows?.some((row) => row.some(bad))) {
      return { ok: false, error: 'No valid result for these inputs (undefined or too large).' };
    }
    return { ok: true, values, out };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (['RangeError', 'InternalError', 'SyntaxError'].includes(e?.name) && RESOURCE_LIMIT.test(e.message)) {
      return { ok: false, error: 'This input is too large or too deeply nested for this tool.' };
    }
    throw e;
  }
}
