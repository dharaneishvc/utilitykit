// Unit conversion engine. Pure: no DOM access.
// A unit is either [id, label, factor, aliases?] (factor = base units per 1 unit)
// or { id, label, to(x) → base, from(base) → x, aliases? } for affine/inverse scales.

const normCache = new WeakMap();

/** Normalised unit objects for a units tool (cached). */
export function units(tool) {
  let list = normCache.get(tool);
  if (!list) {
    list = tool.units.map((u) => (Array.isArray(u) ? { id: u[0], label: u[1], factor: u[2], aliases: u[3] || [] } : { aliases: [], ...u }));
    normCache.set(tool, list);
  }
  return list;
}

export const unitById = (tool, id) => units(tool).find((u) => u.id === id);
export const toBase = (u, x) => (u.to ? u.to(x) : x * u.factor);
export const fromBase = (u, b) => (u.from ? u.from(b) : b / u.factor);

/** Convert `x` between unit ids of a units tool. Returns NaN for unknown units. */
export function convert(tool, x, fromId, toId) {
  const a = unitById(tool, fromId);
  const b = unitById(tool, toId);
  if (!a || !b) return NaN;
  if (a === b) return x;
  const base = toBase(a, x);
  // A finite linear result can survive an overflowing or subnormal intermediate.
  if (!a.to && !b.from && x !== 0 && (!Number.isFinite(base) || Math.abs(base) < 2 ** -1022)) {
    return x * (a.factor / b.factor);
  }
  return fromBase(b, base);
}

/** Lower-case, strip dots and extra spaces so "Sq. Ft" ≈ "sq ft". */
export const normUnitName = (s) => String(s).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();

/** All names a unit can be searched by: id, label, label without parenthetical, aliases. */
export function unitNames(u) {
  const names = new Set([u.id, u.label, u.label.replace(/\s*\(.*?\)\s*/g, ' '), ...u.aliases].map(normUnitName).filter(Boolean));
  return [...names];
}
