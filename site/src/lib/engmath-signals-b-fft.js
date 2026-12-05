// Radix-2 FFT with the butterfly trace of both the decimation-in-time and the decimation-in-frequency algorithm.
// Pure: no DOM access.
import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { C, cadd, csub, cmul, cabs, carg, fnum, parseComplex, sup } from './math-num.js';
import { dft } from './engmath-signal.js';

const MAX_POINTS = 64;
const MAX_SAMPLE = 1e12;
const SUB = '₀₁₂₃₄₅₆₇₈₉';

const degrees = (rad) => (rad * 180) / Math.PI;

const signed = (x, sig) => `${x < 0 ? '−' : ''}${fnum(Math.abs(x), sig)}`;

/** "−5.8284 − j2.4142" (just the real part when the imaginary part is 0). */
export const rect = (z, sig = 5) => (z.im === 0 ? signed(z.re, sig) : `${signed(z.re, sig)} ${z.im < 0 ? '−' : '+'} j${fnum(Math.abs(z.im), sig)}`);

/** Zero the real or imaginary part when it is only floating-point noise next to `scale`. */
export const cleaned = (z, scale) => C(Math.abs(z.re) <= 1e-12 * scale ? 0 : z.re, Math.abs(z.im) <= 1e-12 * scale ? 0 : z.im);

/** Parse real or complex samples ("1 2 3 4", "1+2i 3-1j") separated by spaces, commas or semicolons; the count must be a power of two. */
export function parseSamples(text) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > MAX_POINTS) fail(`Enter at most ${MAX_POINTS} samples (you entered ${tokens.length})`);
  const samples = tokens.map((token, i) => {
    const v = parseNumber(token);
    const z = Number.isFinite(v) ? C(v) : parseComplex(token.slice(0, 30), `Sample ${i + 1}`);
    if (Math.abs(z.re) > MAX_SAMPLE || Math.abs(z.im) > MAX_SAMPLE) fail(`Sample ${i + 1} is too large: keep samples below ${MAX_SAMPLE.toExponential(0)}`);
    return z;
  });
  const n = samples.length;
  if (n < 2) fail('Enter at least 2 samples, such as 1 2 3 4 4 3 2 1');
  if (n & (n - 1)) fail(`The number of samples must be a power of two (2, 4, 8, 16, 32 or 64): you entered ${n}. Pad with zeros up to ${2 ** Math.ceil(Math.log2(n))}`);
  return samples;
}

const bitReverse = (i, bits) => {
  let r = 0;
  for (let b = 0; b < bits; b++) r = (r << 1) | ((i >> b) & 1);
  return r;
};

/** W = e^(−j2πk/N), or e^(+j2πk/N) for the inverse transform; exact at multiples of a quarter turn. */
export function twiddle(k, n, inverse = false) {
  const s = inverse ? 1 : -1;
  if ((4 * k) % n === 0) return [C(1), C(0, s), C(-1), C(0, -s)][((4 * k) / n) % 4];
  const angle = (2 * Math.PI * k) / n;
  return C(Math.cos(angle), s * Math.sin(angle));
}

/**
 * Radix-2 FFT of the samples `x` (length a power of two) by decimation in time ('dit') or frequency ('dif').
 * Returns the spectrum in natural order (divided by N for the inverse transform), the bit-reversed index order and, for
 * every stage, its butterflies { upper, lower, k, w, up, low } with the indices, the exponent k of W_N^k and both outputs.
 */
export function fft(x, algo = 'dit', inverse = false) {
  const n = x.length;
  const bits = Math.log2(n);
  const order = Array.from({ length: n }, (_, i) => bitReverse(i, bits));
  const dit = algo === 'dit';
  let a = dit ? order.map((i) => x[i]) : [...x];
  const stages = [];
  for (let s = 1; s <= bits; s++) {
    const size = dit ? 2 ** s : n / 2 ** (s - 1);
    const half = size / 2;
    const next = [...a];
    const butterflies = [];
    for (let start = 0; start < n; start += size) {
      for (let j = 0; j < half; j++) {
        const [p, q, k] = [start + j, start + j + half, j * (n / size)];
        const w = twiddle(k, n, inverse);
        const t = dit ? cmul(w, a[q]) : null;
        const up = dit ? cadd(a[p], t) : cadd(a[p], a[q]);
        const low = dit ? csub(a[p], t) : cmul(csub(a[p], a[q]), w);
        next[p] = up;
        next[q] = low;
        butterflies.push({ upper: p, lower: q, k, w, up, low });
      }
    }
    stages.push(butterflies);
    a = next;
  }
  const natural = dit ? a : order.map((r) => a[r]);
  return { spectrum: inverse ? natural.map((z) => C(z.re / n, z.im / n)) : natural, order, stages };
}

/** Direct O(N²) DFT (or inverse DFT) of complex samples, from the real-input `dft` by linearity. */
export function directDft(x, inverse = false) {
  const n = x.length;
  const input = inverse ? x.map((z) => C(z.re, -z.im)) : x;
  const re = dft(input.map((z) => z.re));
  const im = dft(input.map((z) => z.im));
  return input.map((_, k) => {
    const z = C(re[k].re - im[k].im, re[k].im + im[k].re);
    return inverse ? C(z.re / n, -z.im / n) : z;
  });
}

/** Complex multiplications and additions of the FFT, and of the direct DFT for comparison. */
export function operationCounts(n) {
  const bits = Math.log2(n);
  return { mults: (n / 2) * bits, adds: n * bits, dftMults: n * n, dftAdds: n * (n - 1) };
}

/** "W₈²": the twiddle factor label, with a negative exponent for the inverse transform. */
export const twiddleLabel = (k, n, inverse) => `W${String(n).replace(/\d/g, (d) => SUB[d])}${sup(inverse ? -k : k)}`;

/** Magnitude and phase (degrees) of a spectrum value; the phase is null for a zero value. */
export const polar = (z) => (z.re === 0 && z.im === 0 ? [0, null] : [cabs(z), degrees(carg(z))]);
