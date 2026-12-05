// Kaplan–Meier survival estimates. Pure: no DOM access.
import { fail } from '../core/kit.js';
import { lines, clip } from './stats-summary.js';
import { toNumber } from './stats-entry.js';

export const MAX_SUBJECTS = 300;

/** Lines "time, event": a time of 0 or more and event 1 (it happened) or 0 (censored). */
export function parseSurvival(text) {
  const rows = lines(text);
  if (rows.length < 2) fail('Enter at least 2 subjects, one "time, event" pair per line');
  if (rows.length > MAX_SUBJECTS) fail(`At most ${MAX_SUBJECTS} subjects`);
  return rows.map((line, i) => {
    const [time, event, ...extra] = line.split(/[\s,;]+/);
    const t = toNumber(time);
    if (!(t >= 0) || !/^[01]$/.test(event ?? '') || extra.length) {
      fail(`Line ${i + 1} ("${clip(line)}"): enter "time, event" with a time of 0 or more and event 1 (it happened) or 0 (censored)`);
    }
    return { time: t, event: Number(event) };
  });
}

/** S(t) with its Greenwood standard error and log–log limits at the normal quantile z; null where S is 0 (undefined). */
function estimate(surv, green, z) {
  if (surv === 0) return { surv, se: null, lower: null, upper: null };
  if (surv === 1) return { surv, se: 0, lower: 1, upper: 1 };
  const spread = Math.exp((z * Math.sqrt(green)) / Math.abs(Math.log(surv)));
  return { surv, se: surv * Math.sqrt(green), lower: surv ** spread, upper: surv ** (1 / spread) };
}

/** Smallest time with S ≤ ½; when S equals ½ exactly up to the next event, the middle of that stretch. */
function medianTime(rows) {
  const i = rows.findIndex((r) => r.surv <= 0.5 + 1e-9);
  if (i < 0) return null;
  if (rows[i].surv < 0.5 - 1e-9) return rows[i].time;
  const next = rows.slice(i + 1).find((r) => r.events);
  return next ? (rows[i].time + next.time) / 2 : rows[i].time;
}

/** Kaplan–Meier table, one row per distinct time. Subjects censored at an event time stay in that risk set. */
export function kaplanMeier(obs, z) {
  const sorted = [...obs].sort((a, b) => a.time - b.time);
  const rows = [];
  let atRisk = sorted.length, surv = 1, green = 0, i = 0;
  while (i < sorted.length) {
    const time = sorted[i].time;
    let events = 0, censored = 0;
    for (; i < sorted.length && sorted[i].time === time; i++) {
      if (sorted[i].event) events += 1;
      else censored += 1;
    }
    if (events) {
      surv *= 1 - events / atRisk;
      green += atRisk > events ? events / (atRisk * (atRisk - events)) : Infinity;
    }
    rows.push({ time, atRisk, events, censored, ...estimate(surv, green, z) });
    atRisk -= events + censored;
  }
  return {
    rows,
    events: rows.reduce((a, r) => a + r.events, 0),
    censored: rows.reduce((a, r) => a + r.censored, 0),
    median: medianTime(rows),
  };
}
