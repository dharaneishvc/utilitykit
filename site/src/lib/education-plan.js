const DAY = 864e5;

export const addDays = (d, n) => new Date(d.getTime() + n * DAY);
export const daysBetween = (a, b) => Math.round((b - a) / DAY);

/** NTA/JEE style: percentile = 100 × (candidates scoring ≤ you) ÷ total, with rank r → N − r + 1 at or below. */
export const percentileFromRank = (rank, n) => (100 * (n - rank + 1)) / n;
export const rankFromPercentile = (p, n) => Math.max(1, Math.round(((100 - p) * n) / 100 + 1));

/** Review dates: offsets are days after the start, or gaps after the previous review when `chained`. */
export function spacedSchedule(start, gaps, chained) {
  let t = 0;
  return gaps.map((g, i) => {
    t = chained ? t + g : g;
    return { n: i + 1, offset: t, date: addDays(start, t) };
  });
}

/** Calendar dates from `start` on, skipping weekdays listed in `off` (0 = Sunday); stops at `count` dates or `end`. */
export function studyDates(start, { count = Infinity, end = null, off = [] }) {
  const out = [];
  for (let i = 0; out.length < count && i < 40000; i++) {
    const d = addDays(start, i);
    if (end && d > end) break;
    if (!off.includes(d.getUTCDay())) out.push(d);
  }
  return out;
}

/** Split `total` items over `days` days as evenly as possible (earlier days take the extra). */
export function evenSplit(total, days) {
  const base = Math.floor(total / days);
  const extra = total - base * days;
  return Array.from({ length: days }, (_, i) => base + (i < extra ? 1 : 0));
}
