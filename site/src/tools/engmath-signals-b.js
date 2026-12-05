import { T, S, C } from '../lib/inputs.js';
import { fnum } from '../lib/math-num.js';
import { parseSamples, fft, directDft, operationCounts, twiddleLabel, rect, cleaned, polar } from '../lib/engmath-signals-b-fft.js';

const degrees = (p) => `${fnum(p, 5)}°`.replace('-', '−');

export default [
  // ---------- Transforms and signals ----------
  {
    id: 'fft-radix2-butterfly', name: 'FFT butterfly trace (radix-2 DIT and DIF)', type: 'calc', group: 'Transforms and signals',
    desc: 'Radix-2 decimation-in-time or frequency FFT for 2ᵐ points with each butterfly stage, twiddle factors and the final spectrum.',
    keywords: ['fft calculator', 'radix 2 fft', 'dit fft', 'dif fft', 'butterfly diagram', 'twiddle factor', '8 point fft', '4 point fft', 'bit reversal', 'fast fourier transform steps', 'dsp', 'gate ec'],
    inputs: [
      T('x', 'Samples x[n]', '1 2 3 4 4 3 2 1', { maxLength: 2000, help: 'Real or complex samples separated by spaces or commas, such as 1 2 3 4 or 1+2i 3-1j (no spaces inside a complex sample). 2 to 64 samples, a power of two' }),
      S('algo', 'Algorithm', [['dit', 'Decimation in time (DIT)'], ['dif', 'Decimation in frequency (DIF)']]),
      C('inverse', 'Inverse FFT (twiddles e^(+j2πk/N), result divided by N)', false),
    ],
    compute({ x, algo, inverse }) {
      const samples = parseSamples(x);
      const n = samples.length;
      const { spectrum, order, stages } = fft(samples, algo, inverse);
      const magnitudes = [...samples, ...spectrum, ...stages.flat().flatMap((b) => [b.up, b.low])].map((z) => Math.hypot(z.re, z.im));
      const scale = Math.max(1e-300, ...magnitudes);
      const reference = directDft(samples, inverse);
      const error = Math.max(...spectrum.map((z, k) => Math.hypot(z.re - reference[k].re, z.im - reference[k].im)));
      const ops = operationCounts(n);
      const name = inverse ? 'x' : 'X';
      return {
        rows: [
          ...spectrum.map((z, k) => {
            const c = cleaned(z, scale);
            const [mag, phase] = polar(c);
            return { label: `${name}[${k}]`, value: rect(c), hint: phase === null ? `|${name}| = 0` : `|${name}| = ${fnum(mag, 5)}, phase ${degrees(phase)}` };
          }),
          { label: 'Bit-reversed index order', value: order.join(', '), hint: algo === 'dit' ? 'the input samples are fed in this order' : 'the last stage delivers the outputs in this order' },
          { label: 'Complex multiplications', value: ops.mults, fmt: 'int', hint: `(N/2)·log₂N, against N² = ${ops.dftMults} for the direct DFT` },
          { label: 'Complex additions', value: ops.adds, fmt: 'int', hint: `N·log₂N, against N(N − 1) = ${ops.dftAdds} for the direct DFT` },
          { label: 'Check against the direct DFT', value: error <= 1e-9 * Math.max(1, scale) ? `Matches (largest difference ${fnum(error, 2)})` : `Differs by ${fnum(error, 2)}: the result is not reliable` },
        ],
        table: {
          head: ['Stage', 'Upper index', 'Lower index', 'Twiddle', 'Upper output', 'Lower output'],
          caption: algo === 'dit' ? 'DIT butterflies: upper = a + W·b, lower = a − W·b' : 'DIF butterflies: upper = a + b, lower = (a − b)·W',
          rows: stages.flatMap((stage, s) => stage.map((b) => [s + 1, b.upper, b.lower, `${twiddleLabel(b.k, n, inverse)} = ${rect(b.w)}`, rect(cleaned(b.up, scale)), rect(cleaned(b.low, scale))])),
        },
      };
    },
    formula: 'DIT: bit-reverse the input, then at stage s combine blocks of 2ˢ points with the butterfly a + W·b, a − W·b\nDIF: at stage s use blocks of N/2ˢ⁻¹ points with the butterfly a + b, (a − b)·W, then bit-reverse the output\nW = W_N^k = e^(−j2πk/N); the inverse uses e^(+j2πk/N) and divides the result by N\nCost: (N/2)·log₂N complex multiplications and N·log₂N additions, against N² and N(N − 1) for the direct DFT',
    note: 'Samples may be real or complex. The length must be a power of two: pad with zeros otherwise. Multiplications by W⁰ = 1 are counted, although a program would skip them. Values are shown to 5 significant digits.',
  },
];
