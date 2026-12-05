// Helpers and exact constants for unit-converter definitions. Pure: no DOM access.

export const { PI } = Math;
// International yard and pound agreement (1959): exact.
export const IN = 0.0254;
export const FT = 0.3048;
export const YD = 0.9144;
export const MI = 1609.344;
export const NMI = 1852;
export const LB = 0.45359237;
export const OZ = LB / 16;
export const G0 = 9.80665; // standard gravity, m/s²
export const LBF = LB * G0;
export const GAL = 3.785411784e-3; // US gallon = 231 in³, m³
export const IMPGAL = 4.54609e-3; // imperial gallon, m³
export const CAL = 4.184; // thermochemical calorie, J
export const BTU = 1055.05585262; // International Table BTU, J
export const HP = 550 * FT * LBF; // mechanical horsepower = 550 ft·lbf/s
// SI 2019 defining constants (exact).
export const C = 299792458;
export const H = 6.62607015e-34;
export const QE = 1.602176634e-19;
export const NA = 6.02214076e23;
export const KB = 1.380649e-23;
export const DAY = 86400;
export const TOLA = 11.6638038e-3; // kg, Indian Standards of Weights and Measures Act equivalent

const PREFIX = {
  Q: [1e30, 'quetta'], R: [1e27, 'ronna'], Y: [1e24, 'yotta'], Z: [1e21, 'zetta'], E: [1e18, 'exa'],
  P: [1e15, 'peta'], T: [1e12, 'tera'], G: [1e9, 'giga'], M: [1e6, 'mega'], k: [1e3, 'kilo'],
  h: [1e2, 'hecto'], da: [10, 'deca'], '-': [1, ''], d: [0.1, 'deci'], c: [0.01, 'centi'], m: [1e-3, 'milli'],
  µ: [1e-6, 'micro'], n: [1e-9, 'nano'], p: [1e-12, 'pico'], f: [1e-15, 'femto'], a: [1e-18, 'atto'],
  z: [1e-21, 'zepto'], y: [1e-24, 'yocto'], r: [1e-27, 'ronto'], q: [1e-30, 'quecto'],
};
export const SI_PREFIXES = PREFIX;

const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** SI-prefixed variants: si('m', 'metre', '- k c m µ') → [['m','Metre',1], ['km','Kilometre',1000], …]. */
export function si(sym, name, prefixes, factor = 1, extra = {}) {
  return prefixes.split(' ').map((p) => {
    const [f, pn] = PREFIX[p];
    const id = (p === '-' ? '' : p) + sym;
    return [id, cap(pn + name), f * factor, extra[p] || []];
  });
}

/** Unit whose base value is k / x (e.g. L/100 km, wavelength, indirect yarn counts). */
export const inv = (id, label, k, aliases = []) => ({ id, label, to: (x) => k / x, from: (b) => k / b, aliases });

/** Affine unit: base = a·x + b (e.g. temperature scales). */
export const lin = (id, label, a, b, aliases = []) => ({ id, label, to: (x) => a * x + b, from: (y) => (y - b) / a, aliases });

/** Logarithmic unit: base = ref · 10^(x / mult) (decibels: mult 10 for power, 20 for field quantities). */
export const log = (id, label, ref, mult, aliases = []) => ({
  id, label, to: (x) => ref * 10 ** (x / mult), from: (b) => mult * Math.log10(b / ref), aliases,
});

const IRREGULAR = { foot: 'feet', inch: 'inches' };
const plural = (w) => IRREGULAR[w] || (/(s|x|z|ch|sh)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);

/** "square foot per hour" → "square feet per hour". */
export function pluralPhrase(s) {
  const [head, ...rest] = s.split(' per ');
  const words = head.split(' ');
  words.push(plural(words.pop()));
  return [words.join(' '), ...rest].join(' per ');
}

/** Search aliases derived from id and label: ASCII symbol, plural, US spelling, "(US) gallon" → "us gallon". */
export function autoAliases(id, label) {
  const out = new Set([id.replace(/µ/g, 'u').replace(/²/g, '2').replace(/³/g, '3').replace(/·/g, ' ').replace(/°/g, '').replace(/Ω/g, 'ohm').replace(/⁻¹/g, '-1')]);
  if (id.includes('µ')) out.add(id.replace(/µ/g, 'μ'));
  const lower = label.toLowerCase();
  const m = /^(.*?)\s*\(([^()]*)\)$/.exec(lower);
  const bases = m ? [m[1], `${m[2]} ${m[1]}`] : [lower];
  for (const b of bases) {
    for (const v of [b, pluralPhrase(b)]) {
      out.add(v);
      out.add(v.replace(/metre/g, 'meter').replace(/litre/g, 'liter'));
    }
  }
  return [...out];
}

const withAliases = (u) => (Array.isArray(u)
  ? [u[0], u[1], u[2], [...autoAliases(u[0], u[1]), ...(u[3] || [])]]
  : { ...u, aliases: [...autoAliases(u.id, u.label), ...(u.aliases || [])] });

/** Build a units tool. `keywords` is a comma-separated string. */
export function conv(id, name, group, desc, keywords, list, from, to, extra = {}) {
  return {
    id, name, type: 'units', group, desc,
    keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
    from, to, value: 1, units: list.map(withAliases), ...extra,
  };
}
