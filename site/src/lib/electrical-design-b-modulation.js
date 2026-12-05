// Digital modulation over an AWGN channel: Q function, theoretical BER, Eb/N0 for a target BER, symbol rate and bandwidth. Pure.

import { gammaQ } from './stats-dist.js';
import { sci } from '../core/format.js';

/** Gaussian tail Q(x) = ½·erfc(x/√2); gammaQ keeps the far tail accurate. */
export const qfunc = (x) => (x < 0 ? 1 - qfunc(-x) : 0.5 * gammaQ(0.5, (x * x) / 2));

// Bit error probability from g = Eb/N0 (linear) with coherent detection and Gray mapping; M = 2^k.
const psk = (k) => (g) => (2 / k) * qfunc(Math.sqrt(2 * k * g) * Math.sin(Math.PI / 2 ** k));
const qam = (k) => (g) => (4 / k) * (1 - 2 ** (-k / 2)) * qfunc(Math.sqrt((3 * k * g) / (2 ** k - 1)));

export const SCHEMES = [
  { id: 'bask', name: 'BASK (coherent)', k: 1, ber: (g) => qfunc(Math.sqrt(g)) },
  { id: 'bfsk', name: 'BFSK (coherent)', k: 1, ber: (g) => qfunc(Math.sqrt(g)), fsk: true },
  { id: 'bpsk', name: 'BPSK', k: 1, ber: (g) => qfunc(Math.sqrt(2 * g)) },
  { id: 'qpsk', name: 'QPSK', k: 2, ber: (g) => qfunc(Math.sqrt(2 * g)) },
  { id: '8psk', name: '8-PSK', k: 3, ber: psk(3), approx: true },
  { id: '16qam', name: '16-QAM', k: 4, ber: qam(4), approx: true },
  { id: '64qam', name: '64-QAM', k: 6, ber: qam(6), approx: true },
  { id: '256qam', name: '256-QAM', k: 8, ber: qam(8), approx: true },
];
export const SCHEME_BY_ID = Object.fromEntries(SCHEMES.map((s) => [s.id, s]));

/** BER of a scheme at Eb/N0 in dB. */
export const berAt = (scheme, ebn0Db) => scheme.ber(10 ** (ebn0Db / 10));

/** Eb/N0 (dB) that gives the target BER, by bisection; null when the target is above the scheme's BER at −30 dB. */
export function ebn0For(scheme, target) {
  let lo = -30;
  let hi = 60;
  if (berAt(scheme, lo) < target) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (berAt(scheme, mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Symbol rate and bandwidth for a bit rate rb: null-to-null 2·Rs (3·Rb for orthogonal BFSK with tone spacing Rb) and the
 * raised-cosine occupied bandwidth Rs(1 + α), which only applies to the linear schemes.
 */
export function bandwidths(scheme, rb, alpha) {
  const rs = rb / scheme.k;
  return { rs, nullToNull: scheme.fsk ? 3 * rb : 2 * rs, raisedCosine: scheme.fsk ? null : rs * (1 + alpha) };
}

export const TABLE_DB = [0, 2, 4, 6, 8, 10, 12, 14];

/** BER as text, "3.87 × 10⁻⁶"; a probability that underflows is shown as a bound. */
export const berText = (ber, digits = 3) => (ber > 0 ? sci(ber, digits - 1) : '< 1e-300');

/** Theoretical BER of every scheme at 0 to 14 dB. */
export const berTable = () => ({
  head: ['Eb/N0 (dB)', ...SCHEMES.map((s) => s.name)],
  rows: TABLE_DB.map((db) => [db, ...SCHEMES.map((s) => berText(berAt(s, db)))]),
});
