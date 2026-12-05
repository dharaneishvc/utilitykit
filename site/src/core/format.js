// Number formatting shared by the UI and tests. Pure: no DOM access.

/** Global display settings. The UI mutates these; nothing is persisted. */
export const settings = { grouping: 'in', dp: 'auto' };

const cache = new Map();
function nf(locale, opts) {
  const key = locale + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat(locale, opts)));
  return f;
}

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

/** 0.000012345 → "1.2345 × 10⁻⁵" */
export function sci(v, digits = 6) {
  const [m, e] = v.toExponential(digits).split('e');
  return `${Number(m)} × 10${String(Number(e)).replace(/./g, (c) => SUP[c])}`;
}

/**
 * Format a value for display.
 * kind: 'num' (smart) | 'int' | 'money' | 'pct' | 'sci' | 'raw' | number (fixed decimals)
 */
export function fmt(v, kind = 'num', s = settings) {
  if (v == null || v === '') return '—';
  if (typeof v !== 'number') return String(v);
  if (Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (Object.is(v, -0)) v = 0;
  const loc = s.grouping === 'intl' ? 'en-US' : 'en-IN';
  if (typeof kind === 'number') return nf(loc, { minimumFractionDigits: kind, maximumFractionDigits: kind }).format(v);
  switch (kind) {
    case 'raw': return String(v);
    case 'sci': return sci(v);
    case 'int': return nf(loc, { maximumFractionDigits: 0 }).format(v);
    case 'money': return nf(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
    case 'pct': return `${fmt(v, 'num', s)}%`;
  }
  if (s.dp !== 'auto') return nf(loc, { minimumFractionDigits: +s.dp, maximumFractionDigits: +s.dp }).format(v);
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e15 || a < 1e-6)) return sci(v);
  // 12 significant digits hide float noise (0.1 + 0.2) while keeping real precision.
  let r = Number(v.toPrecision(12));
  if (Object.is(r, -0)) r = 0;
  return nf(loc, { maximumFractionDigits: 10 }).format(r);
}

const PLAIN = /^-?[\d,]+(?:\.(\d+))?$/;

/** Pad a column of formatted numbers to one decimal count (≤ max), so 196,196.8 sits under 210,591.24. */
export function alignDecimals(col, max = 4) {
  let d = 0;
  for (const s of col) {
    const m = PLAIN.exec(s);
    if (!m) return col;
    d = Math.max(d, m[1]?.length || 0);
  }
  if (!d || d > max) return col;
  return col.map((s) => {
    const f = PLAIN.exec(s)[1]?.length || 0;
    return f === d ? s : `${s}${f ? '' : '.'}${'0'.repeat(d - f)}`;
  });
}
