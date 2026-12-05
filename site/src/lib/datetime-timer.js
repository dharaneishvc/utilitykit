// Timer helpers shared by the stopwatch/countdown/Pomodoro/interval/visual timers. Pure: no DOM access.

const pad = (n) => String(n).padStart(2, '0');

/** Elapsed time with centiseconds: "mm:ss.cc" or "h:mm:ss.cc". */
export function fmtElapsed(ms) {
  const cs = Math.floor(Math.max(0, ms) / 10);
  const s = Math.floor(cs / 100), h = Math.floor(s / 3600);
  const core = `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}.${pad(cs % 100)}`;
  return h ? `${h}:${core}` : core;
}

/** Remaining time rounded up to whole seconds: "mm:ss" or "h:mm:ss". */
export function fmtRemaining(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000), h = Math.floor(s / 3600);
  const core = `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  return h ? `${h}:${core}` : core;
}

/**
 * Where `ms` falls in a list of phases [{ label, ms }].
 * Returns { index, phase, remaining, done }. Zero-length phases are skipped.
 */
export function phaseAt(phases, ms) {
  let t = ms;
  for (let i = 0; i < phases.length; i++) {
    if (t < phases[i].ms) return { index: i, phase: phases[i], remaining: phases[i].ms - t, done: false };
    t -= phases[i].ms;
  }
  return { index: phases.length, phase: phases[phases.length - 1] ?? null, remaining: 0, done: true };
}

export const totalMs = (phases) => phases.reduce((a, p) => a + p.ms, 0);

const MIN = 60000;

/** One Pomodoro cycle: `every` focus sessions separated by short breaks, then a long break. */
export function pomodoroPhases({ work = 25, short = 5, long = 15, every = 4 }) {
  const out = [];
  for (let i = 1; i <= every; i++) {
    out.push({ label: `Focus ${i} of ${every}`, ms: work * MIN, kind: 'work' });
    out.push(i < every ? { label: 'Short break', ms: short * MIN, kind: 'rest' } : { label: 'Long break', ms: long * MIN, kind: 'rest' });
  }
  return out.filter((p) => p.ms > 0);
}

/** Interval (HIIT/Tabata) workout: optional warm-up, then `rounds` × (work, rest) without a trailing rest. */
export function intervalPhases({ prep = 10, work = 20, rest = 10, rounds = 8 }) {
  const out = [{ label: 'Get ready', ms: prep * 1000, kind: 'rest' }];
  for (let i = 1; i <= rounds; i++) {
    out.push({ label: `Work — round ${i} of ${rounds}`, ms: work * 1000, kind: 'work' });
    if (i < rounds) out.push({ label: `Rest — round ${i} of ${rounds}`, ms: rest * 1000, kind: 'rest' });
  }
  return out.filter((p) => p.ms > 0);
}
