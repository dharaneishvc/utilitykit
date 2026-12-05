// Field tests of aerobic fitness: the Harvard step test index, the Queens College step test, the Rockport walk and the 20 m shuttle (beep) test. Pure: no DOM.

import { fail, round } from '../core/kit.js';

const LB_PER_KG = 2.2046226218;
export const MILE_KM = 1.609344;

// Brouha (1943) ratings of the Harvard step test index: lowest index of each band, best first.
const HARVARD_RATINGS = [[90, 'Excellent'], [80, 'Good'], [65, 'High average'], [55, 'Low average'], [0, 'Poor']];
export const harvardRating = (index) => HARVARD_RATINGS.find(([from]) => index >= from)[1];

/** Harvard step test: `dur` seconds stepped; `p1`, `p2` and `p3` are the 30-second pulse counts at 1–1.5, 2–2.5 and 3–3.5 minutes of recovery. */
export function harvard({ dur, p1, p2, p3 }) {
  const long = round((100 * dur) / (2 * (p1 + p2 + p3)), 1);
  const short = round((100 * dur) / (5.5 * p1), 1);
  return { long, short, rating: harvardRating(long), shortRating: harvardRating(short) };
}

/** Queens College step test (McArdle 1972): VO₂max in mL/kg/min from the recovery heart rate in bpm (15-second count × 4). */
export const queens = (sex, hr) => (sex === 'male' ? 111.33 - 0.42 * hr : 65.81 - 0.1847 * hr);

/** Rockport 1-mile walk (Kline 1987): VO₂max from the weight in kg, the age, the sex, the time in minutes and the heart rate at the end of the walk. */
export const rockport = ({ sex, age, wt, walk, hr }) =>
  132.853 - 0.0769 * wt * LB_PER_KG - 0.3877 * age + (sex === 'male' ? 6.315 : 0) - 3.2649 * walk - 0.1565 * hr;

/** Speed in km/h of a level of the 20 m shuttle run: 8.5 km/h at level 1, then 0.5 km/h more at each level. */
export const beepSpeed = (level) => 8 + 0.5 * level;

/** 20 m shuttle run (Léger): VO₂max from the speed of the last level completed; the equation for ages 8–19 uses the age. */
export function beep({ level, age }) {
  const x = beepSpeed(level);
  return age < 20 ? 31.025 + 3.238 * x - 3.248 * age + 0.1536 * age * x : 5.857 * x - 19.458;
}

/** An estimate below 10 mL/kg/min (under 3 METs) means the inputs are outside what the equation was built for. */
export function credible(vo2) {
  if (!(vo2 >= 10)) fail('These figures give a VO₂max below 10 mL/kg/min, which is not credible: check the heart rate, the time, the weight and the age');
  return vo2;
}
