// Calendar helpers for the finance packs. UTC dates only, so results never shift with the time zone. Pure: no DOM access.

const DAY = 864e5;

/** UTC midnight of a calendar date (years 0–99 are not remapped to 19xx). */
export function utc(year, month, day) {
  const d = new Date(0);
  d.setUTCFullYear(year, month, day);
  return d;
}

/** `d` plus `k` calendar months; a day past the end of the target month moves to its last day (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(d, k) {
  const t = d.getUTCFullYear() * 12 + d.getUTCMonth() + k;
  const y = Math.floor(t / 12);
  const m = t - y * 12;
  return utc(y, m, Math.min(d.getUTCDate(), utc(y, m + 1, 0).getUTCDate()));
}

/** Calendar days from a to b. */
export const daysBetween = (a, b) => Math.round((b - a) / DAY);

/** Whole calendar months from a to b (b on or after a): the largest k with a + k months ≤ b. */
export function wholeMonths(a, b) {
  const k = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return addMonths(a, k) > b ? k - 1 : k;
}
