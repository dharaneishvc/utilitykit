// CSV/TSV serialisation for result tables. Pure.

function cell(v, sep) {
  let s = v == null ? '' : String(v);
  // Spreadsheet importers may ignore leading whitespace or normalise full-width prefixes.
  const formula = /^\s*[=+\-@\t\r\n|\uFF1D\uFF0B\uFF0D\uFF20\uFE66\uFE62\uFE63\uFE6B]/.test(s);
  if (formula && (s !== s.trim() || !/^[-+]?(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(s))) s = `'${s}`;
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Serialise head + rows to CSV (sep=',') or TSV (sep='\t'). */
export function toDelimited(head, rows, sep = ',') {
  return [head, ...rows].map((r) => r.map((c) => cell(c, sep)).join(sep)).join('\r\n');
}
