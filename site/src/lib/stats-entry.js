// Parsers for pasted lists of labels and values. Pure: no DOM access.

const GROUPED = /^-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?$/;
const PLAIN = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const TAIL = /^(.*?)[\s,;:=\t]+(-?[\d.][\d.,]*(?:e[+-]?\d+)?%?)\s*$/i;

/** Number from text such as "1,20,000", "12.5", "7%" or "2e3"; NaN for anything else. */
export function toNumber(text) {
  const s = String(text).trim().replace(/^[−–]/, '-').replace(/%$/, '');
  if (GROUPED.test(s)) return Number(s.replace(/,/g, ''));
  return PLAIN.test(s) ? Number(s) : NaN;
}

/** Splits "Rent, 12,000" or "2021 120" into a label and a value (label is '' for a bare number); null when the line has no number at its end. */
export function labelValue(line) {
  const s = line.trim();
  const bare = toNumber(s);
  if (!Number.isNaN(bare)) return { label: '', value: bare };
  const m = TAIL.exec(s);
  if (!m) return null;
  const value = toNumber(m[2]);
  return Number.isNaN(value) ? null : { label: m[1].trim(), value };
}
