// Pure state helpers for the interactive health timers (fasting, eye breaks, breathing).

/** Fasting progress at `now` (ms) for a fast that started at `start` (ms) and lasts `hours`. */
export function fastingStatus(start, hours, now) {
  const total = hours * 3600e3;
  const elapsed = Math.max(0, now - start);
  const remaining = Math.max(0, total - elapsed);
  return { elapsed, remaining, end: start + total, pct: total ? Math.min(100, (elapsed / total) * 100) : 100, done: remaining === 0 };
}

/** 20-20-20 rule: `workSec` of screen time, then `breakSec` looking 20 ft away, repeating. */
export function eyeBreakPhase(elapsedSec, workSec = 1200, breakSec = 20) {
  const cycle = workSec + breakSec;
  const t = ((elapsedSec % cycle) + cycle) % cycle;
  const round = Math.floor(elapsedSec / cycle) + 1;
  return t < workSec
    ? { phase: 'work', left: workSec - t, round }
    : { phase: 'break', left: cycle - t, round };
}

export const BREATH_PATTERNS = {
  box: [['Breathe in', 4], ['Hold', 4], ['Breathe out', 4], ['Hold', 4]],
  '478': [['Breathe in', 4], ['Hold', 7], ['Breathe out', 8]],
  coherent: [['Breathe in', 5.5], ['Breathe out', 5.5]],
};

/** Current step of a breathing pattern after `elapsedSec` seconds. */
export function breathPhase(pattern, elapsedSec) {
  const cycle = pattern.reduce((a, [, s]) => a + s, 0);
  let t = ((elapsedSec % cycle) + cycle) % cycle;
  const round = Math.floor(elapsedSec / cycle) + 1;
  for (const [label, secs] of pattern) {
    if (t < secs) return { label, left: secs - t, secs, progress: t / secs, round };
    t -= secs;
  }
  const [label, secs] = pattern[pattern.length - 1];
  return { label, left: 0, secs, progress: 1, round };
}

/** "h:mm:ss" from milliseconds. */
export function clock(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}
