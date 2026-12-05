// Walking time for a hike or trek: Naismith's rule (1892), Langmuir's correction and Tobler's hiking function. Pure: no DOM.

import { fail, round, sum } from '../core/kit.js';

export const MAX_LEGS = 30;
const TOBLER_PACE = 5; // km/h: Tobler's function gives 5.04 km/h on the flat
const OFF_PATH = 0.6;
const GENTLE_LIMIT = Math.tan((12 * Math.PI) / 180); // the steepest gradient of a "gentle" descent
const LANGMUIR_SIGN = { none: 0, gentle: -1, steep: 1 };

/** Naismith's rule in hours: `dist` km at `pace` km/h plus one hour per 600 m of ascent. */
export const naismith = (dist, up, pace) => dist / pace + up / 600;

/** Langmuir's correction in hours for `down` metres of descent: 10 minutes per 300 m, saved on gentle slopes (5° to 12°) and added on steeper ones. */
export const langmuir = (down, kind) => (LANGMUIR_SIGN[kind] * down) / 1800;

/** Tobler's hiking function: km/h on a path of slope `s` (rise over run, negative downhill); fastest, 6 km/h, on a 5% descent. */
export const toblerSpeed = (s) => 6 * Math.exp(-3.5 * Math.abs(s + 0.05));

const tooSteep = (up, down, dist, who) => {
  if (up + down > 1000 * dist) fail(`${who}the ascent plus descent is more than the distance, a slope of over 100%: the distance is in km and the heights are in metres`);
};

// Hours to walk `dist` km at a constant slope, at the walker's own flat pace and, off the path, at 0.6 of the speed.
const partTime = (dist, slope, { pace, offPath }) => dist / (toblerSpeed(slope) * (pace / TOBLER_PACE) * (offPath ? OFF_PATH : 1));

/** Tobler time of each leg from its net slope (ascent minus descent over the distance). */
function toblerLegs(legs, opts) {
  return legs.map(({ dist, up, down }) => {
    const slope = (up - down) / (1000 * dist);
    const hours = partTime(dist, slope, opts);
    return { dist, up, down, slope, hours, speed: dist / hours };
  });
}

/** Tobler time of a route known only by its totals: the distance is shared between a climbing and a descending part in proportion to the ascent and descent, at one gradient. */
export function toblerRoute({ dist, up, down }, opts) {
  const total = up + down;
  if (!total) return partTime(dist, 0, opts);
  const gradient = total / (1000 * dist);
  return partTime((dist * up) / total, gradient, opts) + partTime((dist * down) / total, -gradient, opts);
}

/** Legs from lines of "distance km, ascent m, descent m"; the ascent and the descent may be left out. */
export function parseLegs(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_LEGS) fail(`Enter at most ${MAX_LEGS} legs, one per line`);
  return lines.map((line, i) => {
    const who = `Leg ${i + 1}: `;
    const tokens = line.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length > 3) fail(`${who}use "distance km, ascent m, descent m"`);
    const [dist, up = 0, down = 0] = tokens.map((t) => {
      const n = Number(t.replace(/[−–]/g, '-'));
      return Number.isFinite(n) ? n : fail(`${who}"${t.slice(0, 20)}" is not a number`);
    });
    if (!(dist > 0 && dist <= 500)) fail(`${who}the distance must be above 0 and at most 500 km`);
    if (up < 0 || up > 10000 || down < 0 || down > 10000) fail(`${who}the ascent and the descent must each be between 0 and 10000 m`);
    tooSteep(up, down, dist, who);
    return { dist, up, down };
  });
}

/** Times in hours for the route totals, or for `legs` when there are any (then their totals replace `dist`, `up` and `down`). */
export function hike({ dist, up, down, pace, descent, rest, offPath, legs }) {
  const opts = { pace, offPath };
  const parts = legs.length ? toblerLegs(legs, opts) : null;
  const total = (key) => round(sum(legs.map((l) => l[key])), 3);
  const totals = parts ? { dist: total('dist'), up: total('up'), down: total('down') } : { dist, up, down };
  if (!parts) tooSteep(up, down, dist, '');
  if (descent === 'gentle' && totals.down > GENTLE_LIMIT * 1000 * totals.dist) {
    fail(`${totals.down} m of descent over ${totals.dist} km is steeper than 12° on average, so it is not a gentle descent: choose "Steep" or check the figures`);
  }
  const plain = naismith(totals.dist, totals.up, pace);
  const correction = langmuir(totals.down, descent);
  const moving = plain + correction;
  return { totals, parts, plain, correction, moving, tobler: parts ? sum(parts.map((p) => p.hours)) : toblerRoute(totals, opts), rests: (moving * rest) / 100 };
}

/** "3 h 7 min" from hours, to the nearest minute. */
export function hm(hours) {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  return h ? `${h} h ${total % 60} min` : `${total} min`;
}

/** Clock time `hours` after 'HH:MM', with the days later when the walk runs past midnight. */
export function arrival(start, hours) {
  const [h, m] = start.split(':').map(Number);
  const total = Math.round(h * 60 + m + hours * 60);
  const days = Math.floor(total / 1440);
  const day = total - days * 1440;
  const clock = `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`;
  return days ? `${clock} (${days} day${days > 1 ? 's' : ''} later)` : clock;
}
