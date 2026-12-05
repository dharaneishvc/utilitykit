import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engmath-signals-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { validateTool } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { fft, directDft, twiddle, twiddleLabel, operationCounts, parseSamples, rect, polar, cleaned } from '../../site/src/lib/engmath-signals-b-fft.js';

const FFT = 'fft-radix2-butterfly';
const tool = tools.find((t) => t.id === FFT);
const calc = (values = {}) => {
  const r = run(tool, values);
  assert.ok(r.ok, r.error);
  return r.out;
};
const row = (values, label) => {
  const found = calc(values).rows.find((r) => r.label === label);
  assert.ok(found, `no row "${label}"`);
  return found;
};
const fails = (values, pattern) => {
  const r = run(tool, values);
  assert.equal(r.ok, false, `should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const within = (actual, expected, abs) => {
  assert.ok(Math.abs(actual - expected) <= abs, `${actual} not within ${abs} of ${expected}`);
};
const real = (...xs) => xs.map((re) => ({ re, im: 0 }));
const gap = (a, b) => Math.max(...a.map((z, i) => Math.hypot(z.re - b[i].re, z.im - b[i].im)));

// Reference: the textbook double loop, independent of the library's own DFT.
const naive = (x, inverse = false) => x.map((_, k) => {
  let re = 0;
  let im = 0;
  x.forEach((z, j) => {
    const a = ((inverse ? 2 : -2) * Math.PI * k * j) / x.length;
    re += z.re * Math.cos(a) - z.im * Math.sin(a);
    im += z.re * Math.sin(a) + z.im * Math.cos(a);
  });
  return inverse ? { re: re / x.length, im: im / x.length } : { re, im };
});

let seed = 7;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const randomSamples = (n) => Array.from({ length: n }, () => ({ re: random() * 10 - 5, im: random() * 10 - 5 }));

test('the FFT tool is valid and sits in a topic of the engineering mathematics subject', () => {
  assert.deepEqual(tools.map((t) => t.id), [FFT]);
  assert.deepEqual(validateTool(tool), []);
  assert.equal(tool.group, 'Transforms and signals');
  assert.ok(CATEGORY_BY_ID.engmath.topics.includes(tool.group));
  assert.ok(tool.desc.length <= 140, `description is ${tool.desc.length} characters`);
  assert.ok(tool.keywords.length >= 8 && tool.keywords.length <= 12);
});

test('the default 8-point sequence gives the textbook spectrum', () => {
  assert.equal(row({}, 'X[0]').value, '20');
  assert.equal(row({}, 'X[1]').value, '−5.8284 − j2.4142');
  assert.equal(row({}, 'X[2]').value, '0');
  assert.equal(row({}, 'X[3]').value, '−0.17157 − j0.41421');
  assert.equal(row({}, 'X[5]').value, '−0.17157 + j0.41421');
  assert.equal(row({}, 'X[7]').value, '−5.8284 + j2.4142');
  assert.equal(row({}, 'X[1]').hint, '|X| = 6.3086, phase −157.5°');
  assert.equal(row({}, 'X[0]').hint, '|X| = 20, phase 0°');
  assert.equal(row({}, 'X[4]').hint, '|X| = 0');
  assert.equal(calc().rows.filter((r) => r.label.startsWith('X[')).length, 8);
});

test('both algorithms match the direct DFT for every size, real and complex', () => {
  for (const n of [2, 4, 8, 16, 32, 64]) {
    const x = randomSamples(n);
    for (const algo of ['dit', 'dif']) {
      assert.ok(gap(fft(x, algo).spectrum, naive(x)) < 1e-10, `${algo} ${n}`);
      assert.ok(gap(fft(x, algo, true).spectrum, naive(x, true)) < 1e-12, `${algo} inverse ${n}`);
      assert.ok(gap(fft(x, algo).spectrum, directDft(x)) < 1e-10, `${algo} ${n} against directDft`);
      assert.ok(gap(directDft(x, true), naive(x, true)) < 1e-12, `directDft inverse ${n}`);
    }
    assert.ok(gap(fft(x, 'dit').spectrum, fft(x, 'dif').spectrum) < 1e-10);
  }
});

test('the inverse FFT undoes the FFT', () => {
  for (const algo of ['dit', 'dif']) {
    const x = randomSamples(32);
    assert.ok(gap(fft(fft(x, algo).spectrum, algo, true).spectrum, x) < 1e-12);
  }
});

test('known transforms: impulse, constant, alternating signal, cosine and Parseval', () => {
  const ones = fft(real(1, 0, 0, 0, 0, 0, 0, 0)).spectrum;
  assert.ok(gap(ones, real(1, 1, 1, 1, 1, 1, 1, 1)) < 1e-15);
  const dc = fft(real(3, 3, 3, 3)).spectrum;
  assert.ok(gap(dc, real(12, 0, 0, 0)) < 1e-15);
  const alt = fft(real(1, -1, 1, -1)).spectrum;
  assert.ok(gap(alt, real(0, 0, 4, 0)) < 1e-15);
  const cosine = fft(Array.from({ length: 16 }, (_, n) => ({ re: Math.cos((2 * Math.PI * 3 * n) / 16), im: 0 }))).spectrum;
  within(cosine[3].re, 8, 1e-12);
  within(cosine[13].re, 8, 1e-12);
  assert.ok(cosine.every((z, k) => k === 3 || k === 13 || Math.hypot(z.re, z.im) < 1e-12));
  const x = randomSamples(16);
  const energy = (v) => v.reduce((s, z) => s + z.re * z.re + z.im * z.im, 0);
  within(energy(x), energy(fft(x).spectrum) / 16, 1e-9);
});

test('bit-reversed order, twiddle factors and operation counts', () => {
  assert.deepEqual(fft(real(1, 2, 3, 4, 5, 6, 7, 8)).order, [0, 4, 2, 6, 1, 5, 3, 7]);
  assert.deepEqual(fft(Array.from({ length: 16 }, () => ({ re: 1, im: 0 }))).order, [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15]);
  assert.deepEqual(twiddle(0, 8), { re: 1, im: 0 });
  assert.deepEqual(twiddle(2, 8), { re: 0, im: -1 });
  assert.deepEqual(twiddle(2, 8, true), { re: 0, im: 1 });
  assert.deepEqual(twiddle(4, 8), { re: -1, im: 0 });
  assert.deepEqual(twiddle(6, 8), { re: 0, im: 1 });
  within(twiddle(1, 8).re, Math.SQRT1_2, 1e-15);
  within(twiddle(1, 8).im, -Math.SQRT1_2, 1e-15);
  within(twiddle(3, 16, true).im, Math.sin((3 * Math.PI) / 8), 1e-15);
  assert.equal(twiddleLabel(2, 8, false), 'W₈²');
  assert.equal(twiddleLabel(1, 64, true), 'W₆₄⁻¹');
  assert.deepEqual(operationCounts(8), { mults: 12, adds: 24, dftMults: 64, dftAdds: 56 });
  assert.deepEqual(operationCounts(64), { mults: 192, adds: 384, dftMults: 4096, dftAdds: 4032 });
  assert.equal(row({}, 'Complex multiplications').value, 12);
  assert.equal(row({}, 'Complex additions').value, 24);
  assert.match(row({}, 'Complex multiplications').hint, /N² = 64/);
  assert.match(row({}, 'Complex additions').hint, /N\(N − 1\) = 56/);
});

test('the butterfly trace lists every stage with the right indices, twiddles and values', () => {
  const x = real(1, 2, 3, 4, 4, 3, 2, 1);
  const dit = fft(x, 'dit').stages;
  assert.deepEqual(dit.map((s) => s.length), [4, 4, 4]);
  assert.deepEqual(dit[0].map((b) => [b.upper, b.lower, b.k]), [[0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0]]);
  assert.deepEqual(dit[1].map((b) => [b.upper, b.lower, b.k]), [[0, 2, 0], [1, 3, 2], [4, 6, 0], [5, 7, 2]]);
  assert.deepEqual(dit[2].map((b) => [b.upper, b.lower, b.k]), [[0, 4, 0], [1, 5, 1], [2, 6, 2], [3, 7, 3]]);
  assert.deepEqual(dit[0].map((b) => [b.up.re, b.low.re]), [[5, -3], [5, 1], [5, -1], [5, 3]]);
  const dif = fft(x, 'dif').stages;
  assert.deepEqual(dif[0].map((b) => [b.upper, b.lower, b.k]), [[0, 4, 0], [1, 5, 1], [2, 6, 2], [3, 7, 3]]);
  assert.deepEqual(dif[1].map((b) => [b.upper, b.lower, b.k]), [[0, 2, 0], [1, 3, 2], [4, 6, 0], [5, 7, 2]]);
  assert.deepEqual(dif[2].map((b) => [b.upper, b.lower, b.k]), [[0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0]]);
  const [d0, d1, d2, d3] = dif[0];
  assert.deepEqual([d0, d1, d2, d3].map((b) => b.up.re), [5, 5, 5, 5]);
  within(d0.low.re, -3, 1e-15);
  within(d1.low.re, -Math.SQRT1_2, 1e-15);
  within(d1.low.im, Math.SQRT1_2, 1e-15);
  within(d2.low.re, 0, 1e-15);
  within(d2.low.im, -1, 1e-15);
  within(d3.low.re, -3 * Math.SQRT1_2, 1e-15);
  within(d3.low.im, -3 * Math.SQRT1_2, 1e-15);
  const out = calc();
  assert.equal(out.table.rows.length, 12);
  assert.deepEqual(out.table.head, ['Stage', 'Upper index', 'Lower index', 'Twiddle', 'Upper output', 'Lower output']);
  assert.deepEqual(out.table.rows[0], [1, 0, 1, 'W₈⁰ = 1', '5', '−3']);
  assert.deepEqual(out.table.rows[5], [2, 1, 3, 'W₈² = 0 − j1', '−3 − j1', '−3 + j1']);
  assert.deepEqual(out.table.rows[9], [3, 1, 5, 'W₈¹ = 0.70711 − j0.70711', '−5.8284 − j2.4142', '−0.17157 + j0.41421']);
  assert.equal(calc({ x: Array.from({ length: 64 }, (_, i) => i).join(' ') }).table.rows.length, 192);
  assert.match(calc({ algo: 'dif' }).table.caption, /DIF/);
  assert.equal(row({ algo: 'dif' }, 'Bit-reversed index order').value, '0, 4, 2, 6, 1, 5, 3, 7');
});

test('complex samples and the inverse transform', () => {
  const out = calc({ x: '1+2i 3 -1j 0', inverse: '1' });
  assert.equal(out.rows[0].label, 'x[0]');
  assert.equal(out.rows[0].value, '1 + j0.25');
  assert.equal(out.rows[3].value, '0.25');
  const x = parseSamples('1+2i, 3; -1j  0');
  assert.deepEqual(x, [{ re: 1, im: 2 }, { re: 3, im: 0 }, { re: 0, im: -1 }, { re: 0, im: 0 }]);
  const forward = calc({ x: '1+2i 3 -1j 0' });
  assert.deepEqual(forward.rows.slice(0, 4).map((r) => r.value), ['4 + j1', '1', '−2 + j1', '1 + j6']);
  assert.ok(gap(fft(x).spectrum, naive(x)) < 1e-12);
  assert.equal(parseSamples('1/2 2^3 0.5e1 1e-3 0 0 0 0')[1].re, 8);
  assert.match(row({}, 'Check against the direct DFT').value, /^Matches \(largest difference /);
});

test('input errors and formatting helpers', () => {
  fails({ x: '1 2 3' }, /power of two .*you entered 3\. Pad with zeros up to 4/);
  fails({ x: '1 2 3 4 5 6' }, /Pad with zeros up to 8/);
  fails({ x: '1' }, /at least 2 samples/);
  fails({ x: 'abc 1' }, /Sample 1: enter a value like 3\+4i/);
  fails({ x: '1 2 1e13 0' }, /Sample 3 is too large/);
  fails({ x: Array.from({ length: 65 }, () => '1').join(' ') }, /at most 64 samples/);
  fails({ x: '' }, /Samples x\[n\] is required/);
  assert.equal(parseSamples(Array.from({ length: 64 }, () => '1').join(' ')).length, 64);
  assert.equal(rect({ re: -1.5, im: 0 }), '−1.5');
  assert.equal(rect({ re: 0, im: -2 }), '0 − j2');
  assert.deepEqual(polar({ re: 0, im: 0 }), [0, null]);
  assert.deepEqual(polar({ re: 0, im: 3 }), [3, 90]);
  assert.deepEqual(cleaned({ re: 1e-14, im: 5 }, 20), { re: 0, im: 5 });
  assert.deepEqual(cleaned({ re: 1e-3, im: -5 }, 20), { re: 1e-3, im: -5 });
});
