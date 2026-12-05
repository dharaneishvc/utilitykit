// Standard (normal-curve) scores used in educational and psychological testing. Pure: no DOM access.

import { clamp } from '../core/kit.js';
import { normCdf, normInv } from './stats-dist.js';

/** Scales defined by a mean and SD: z = (score − mean) / SD. NCE uses 21.06 so that NCE 1, 50 and 99 match percentile ranks 1, 50 and 99. */
export const SCALES = {
  t: { label: 'T-score', mean: 50, sd: 10 },
  iq15: { label: 'IQ (SD 15)', mean: 100, sd: 15 },
  iq16: { label: 'IQ (SD 16)', mean: 100, sd: 16 },
  nce: { label: 'NCE', mean: 50, sd: 21.06 },
  ceeb: { label: 'CEEB 500/100', mean: 500, sd: 100 },
};

/** Share of a normal group (%) in stanines 1 to 9. */
export const STANINE_PCT = [4, 7, 12, 17, 20, 17, 12, 7, 4];

const EPS = 1e-9;
const reach = (z) => clamp(z, -40, 40);

/** Percentile rank (0 to 100) of a z-score under the normal curve. */
export const percentileRank = (z) => 100 * normCdf(reach(z));

/** Stanine bands are 0.5 SD wide and centred on 5: stanine 5 covers z from −0.25 to +0.25. */
export const stanineOf = (z) => clamp(Math.floor(2 * z + 5.5 + EPS), 1, 9);

/** Sten bands are 0.5 SD wide and centred on 5.5: sten 5 covers z from −0.5 to 0, sten 6 from 0 to +0.5. */
export const stenOf = (z) => clamp(Math.floor(2 * z + 6 + EPS), 1, 10);

/** z limits and percentile ranks of a stanine band (the two end bands are open). */
export function stanineBand(s) {
  const lo = s === 1 ? -Infinity : (s - 5.5) / 2;
  const hi = s === 9 ? Infinity : (s - 4.5) / 2;
  return { lo, hi, pctLo: percentileRank(lo), pctHi: percentileRank(hi), share: STANINE_PCT[s - 1] };
}

/** Wechsler-style descriptors; publishers word them differently. */
const IQ_BANDS = [[130, 'Very superior'], [120, 'Superior'], [110, 'High average'], [90, 'Average'], [80, 'Low average'], [70, 'Borderline'], [-Infinity, 'Extremely low']];
export const iqDescriptor = (iq) => IQ_BANDS.find(([from]) => Math.round(iq) >= from)[1];

/** Ratio IQ = mental age ÷ chronological age × 100 (both in the same unit). */
export const ratioIq = (ma, ca) => (ma / ca) * 100;

const scaleScore = (key, z) => SCALES[key].mean + SCALES[key].sd * z;

/** Every scale for one z-score. */
export function allScales(z) {
  return {
    z,
    percentile: percentileRank(z),
    t: scaleScore('t', z),
    stanine: stanineOf(z),
    sten: stenOf(z),
    iq15: scaleScore('iq15', z),
    iq16: scaleScore('iq16', z),
    nce: scaleScore('nce', z),
    ceeb: scaleScore('ceeb', z),
  };
}

/** z-score of a value on any input scale. A stanine or sten stands for the middle of its band. */
export function toZ(from, value, { mean, sd }) {
  if (from === 'z') return value;
  if (from === 'raw') return (value - mean) / sd;
  if (from === 'pct') return normInv(value / 100);
  if (from === 'stanine') return (value - 5) / 2;
  if (from === 'sten') return (value - 5.5) / 2;
  return (value - SCALES[from].mean) / SCALES[from].sd;
}

/** Reference norms for z = −3 to +3 in steps of 0.5. */
export const normsTable = () => Array.from({ length: 13 }, (_, i) => allScales(-3 + i / 2));
