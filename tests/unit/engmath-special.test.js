import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTool } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import tools from '../../site/src/tools/engmath-special.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { gammaFn, lnGamma, betaFn, lnBeta, digamma, erf, erfc, erfInv, evaluate } from '../../site/src/lib/engmath-special.js';

const tool = tools.find((t) => t.id === 'special-functions');
const EULER = 0.5772156649015329;
const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${a} ≉ ${b}`);
const near = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const go = (raw) => {
  const r = run(tool, { ...defaults(tool), ...raw });
  assert.ok(r.ok, r.error);
  return r.out;
};
const first = (raw) => go(raw).rows[0].value;
const bad = (raw, re) => {
  const r = run(tool, { ...defaults(tool), ...raw });
  assert.equal(r.ok, false, `should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, re);
};

test('pack tool is valid and sits in a declared applied-mathematics topic', () => {
  assert.deepEqual(tools.map((t) => t.id), ['special-functions']);
  assert.deepEqual(validateTool(tool), []);
  assert.equal(tool.group, 'Numerical calculus');
  assert.ok(CATEGORIES.find((c) => c.id === 'engmath').topics.includes(tool.group));
  assert.ok(tool.desc.length <= 140 && tool.keywords.length >= 8 && tool.keywords.length <= 12);
});

test('Γ: whole numbers are exact factorials and half-integers follow √π', () => {
  assert.equal(gammaFn(5), 24);
  assert.equal(gammaFn(1), 1);
  assert.equal(gammaFn(2), 1);
  assert.ok(Number.isFinite(gammaFn(171)));
  assert.equal(gammaFn(172), Infinity);
  close(gammaFn(0.5), Math.sqrt(Math.PI), 1e-15);
  close(gammaFn(1.5), Math.sqrt(Math.PI) / 2, 1e-14);
  close(gammaFn(-0.5), -2 * Math.sqrt(Math.PI), 1e-14);
  close(gammaFn(-1.5), (4 * Math.sqrt(Math.PI)) / 3, 1e-14);
});

test('Γ matches reference values from a C library', () => {
  const refs = [[5.5, 52.34277778455352], [7.3, 1271.4236336639085], [0.1, 9.513507698668732], [-3.7, 0.25164399590242265],
    [-2.5, -0.9453087204829417], [100.5, 9.320963104082718e156], [170.5, 5.56209241456e305], [1e-9, 999999999.4227841]];
  for (const [x, want] of refs) close(gammaFn(x), want, 1e-12);
});

test('Γ identities: recurrence, reflection and poles', () => {
  for (const x of [0.3, 1.7, 4.2, 12.9, -0.4, -2.6, -7.1]) {
    close(gammaFn(x + 1), x * gammaFn(x), 1e-13);
    close(gammaFn(x) * gammaFn(1 - x), Math.PI / Math.sin(Math.PI * x), 1e-12);
  }
  for (const x of [0, -1, -2, -30]) {
    assert.ok(Number.isNaN(gammaFn(x)));
    assert.ok(Number.isNaN(lnGamma(x)));
    assert.ok(Number.isNaN(digamma(x)));
  }
});

test('ln Γ: factorial logs, reflection and huge arguments', () => {
  assert.equal(lnGamma(1), 0);
  assert.equal(lnGamma(2), 0);
  close(lnGamma(100), 359.1342053695754, 1e-14);
  close(lnGamma(0.5), Math.log(Math.sqrt(Math.PI)), 1e-14);
  close(lnGamma(1e6), 12815504.569147611, 1e-14);
  close(lnGamma(-0.5), Math.log(2 * Math.sqrt(Math.PI)), 1e-14);
  close(lnGamma(-2.5), -0.05624371649767457, 1e-12);
});

test('ψ digamma: known values, recurrence and reflection', () => {
  close(digamma(1), -EULER, 1e-14);
  close(digamma(0.5), -EULER - 2 * Math.LN2, 1e-14);
  const harmonic = (n) => Array.from({ length: n }, (_, k) => 1 / (k + 1)).reduce((s, v) => s + v, 0);
  close(digamma(100), harmonic(99) - EULER, 1e-14);
  for (const x of [0.2, 3.3, 9.9, 25.5, -0.5, -3.3]) {
    close(digamma(x + 1), digamma(x) + 1 / x, 1e-12);
    near(digamma(1 - x) - digamma(x), Math.PI / Math.tan(Math.PI * x));
  }
  close(digamma(1e-9), -1e9 - EULER, 1e-14);
});

test('B(a, b): textbook values and symmetry', () => {
  close(betaFn(2, 3), 1 / 12, 1e-15);
  close(betaFn(1, 1), 1, 1e-15);
  close(betaFn(0.5, 0.5), Math.PI, 1e-14);
  close(betaFn(2.5, 1.5), Math.PI / 16, 1e-14);
  close(betaFn(3.7, 1.2), betaFn(1.2, 3.7), 1e-14);
  close(betaFn(40, 70), Math.exp(lnBeta(40, 70)), 1e-12);
  assert.equal(betaFn(1000, 1000), 0);
});

test('erf and erfc: reference values and symmetry', () => {
  const refs = [[0.1, 0.1124629160182849, 0.8875370839817152], [0.5, 0.5204998778130465, 0.4795001221869534], [1, 0.8427007929497149, 0.1572992070502851],
    [2, 0.9953222650189527, 0.004677734981047265], [3, 0.9999779095030014, 2.209049699858544e-5]];
  for (const [x, e, c] of refs) {
    close(erf(x), e, 1e-14);
    close(erfc(x), c, 1e-13);
    close(erf(-x), -e, 1e-14);
  }
  close(erfc(5), 1.5374597944280351e-12, 1e-13);
  close(erfc(10), 2.088487583762545e-45, 1e-12);
  close(erfc(-1), 1.842700792949715, 1e-14);
  close(erf(1e-9), 1.1283791670955127e-9, 1e-14);
  assert.equal(erf(0), 0);
  assert.equal(erf(1e-200), (2 / Math.sqrt(Math.PI)) * 1e-200);
});

test('erf⁻¹: reference values and round trips', () => {
  const refs = [[0.5, 0.47693627620446977], [0.9, 1.163087153676674], [0.999999, 3.458910737275499], [-0.3, -0.2724627147267543], [1e-9, 8.862269254527579e-10], [0.99, 1.8213863677184494]];
  for (const [p, want] of refs) close(erfInv(p), want, 1e-13);
  for (const x of [-2.5, -0.7, 0.01, 0.9, 1.7, 2.5]) close(erfInv(erf(x)), x, 1e-12);
  assert.equal(erfInv(0), 0);
});

test('tool: Γ(½) = √π, Γ(5) = 24 and the default Γ(5.5)', () => {
  const out = go({});
  assert.equal(out.rows[0].label, 'Γ(5.5)');
  assert.equal(out.rows[0].value, 52.34277778);
  assert.equal(first({ fn: 'gamma', x: '0.5' }), Number(Math.sqrt(Math.PI).toPrecision(10)));
  assert.equal(first({ fn: 'gamma', x: '5' }), 24);
  assert.match(go({ fn: 'gamma', x: '5' }).rows[1].value, /n!/);
  assert.match(go({ fn: 'gamma', x: '0.5' }).rows[1].value, /√π/);
});

test('tool: negative x applies the reflection formula and says so', () => {
  const out = go({ fn: 'gamma', x: '-0.5' });
  assert.equal(out.rows[0].value, -3.544907702);
  assert.match(out.note, /reflection/i);
  assert.equal(go({ fn: 'gamma', x: '3.5' }).note, undefined);
  assert.match(go({ fn: 'lngamma', x: '-2.5' }).note, /negative/);
});

test('tool: poles, overflow and domain errors are user errors', () => {
  bad({ fn: 'gamma', x: '0' }, /poles/);
  bad({ fn: 'gamma', x: '-3' }, /poles/);
  bad({ fn: 'gamma', x: '172' }, /overflows/);
  bad({ fn: 'gamma', x: '-1000000.5' }, /below 10⁻³⁰⁸/);
  bad({ fn: 'lngamma', x: '-4' }, /undefined/);
  bad({ fn: 'digamma', x: '0' }, /poles/);
  bad({ fn: 'erfinv', x: '1' }, /−1 < p < 1/);
  bad({ fn: 'erfinv', x: '-1.5' }, /−1 < p < 1/);
  bad({ fn: 'gammap', a: '2', x: '-1' }, /0 or more/);
  bad({ fn: 'beta', a: '1000', b: '1000' }, /below/);
  bad({ fn: 'beta', a: '0', b: '1' }, /greater than 0/);
});

test('tool: ln Γ, ψ, B, erf and erfc rows', () => {
  close(first({ fn: 'lngamma', x: '100' }), 359.1342054, 1e-9);
  assert.equal(first({ fn: 'digamma', x: '1' }), -0.5772156649);
  assert.equal(first({ fn: 'beta', a: '2', b: '3' }), 0.08333333333);
  assert.match(go({ fn: 'beta', a: '2', b: '3' }).rows[1].value, /1!·2! \/ 4!/);
  assert.equal(first({ fn: 'beta', a: '2.5', b: '1.5' }), Number((Math.PI / 16).toPrecision(10)));
  assert.equal(first({ fn: 'erf', x: '1' }), 0.8427007929);
  assert.equal(go({ fn: 'erf', x: '1' }).rows[2].value, 0.1572992071);
  assert.equal(first({ fn: 'erfc', x: '1' }), 0.1572992071);
  assert.equal(first({ fn: 'erfc', x: '-1' }), 1.842700793);
  assert.equal(first({ fn: 'erfinv', x: '0.5' }), 0.4769362762);
  assert.equal(go({ fn: 'erfinv', x: '0.5' }).rows[3].value, 0.6744897502);
});

test('tool: incomplete gamma functions P and Q', () => {
  close(first({ fn: 'gammap', a: '1', x: '2' }), 1 - Math.exp(-2), 1e-9);
  close(first({ fn: 'gammaq', a: '3', x: '2' }), 5 * Math.exp(-2), 1e-9);
  close(first({ fn: 'gammap', a: '0.5', x: '1' }), erf(1), 1e-9);
  const p = go({ fn: 'gammap', a: '2.5', x: '5.5' });
  close(p.rows[0].value, 0.9486200165, 1e-9);
  close(p.rows[3].value, 0.9486200165 * gammaFn(2.5), 1e-9);
  assert.equal(go({ fn: 'gammap', a: '2.5', x: '0' }).rows[0].value, 0);
  assert.equal(go({ fn: 'gammaq', a: '2.5', x: '0' }).rows[0].value, 1);
});

test('evaluate returns labelled values for every function key', () => {
  for (const fn of ['gamma', 'lngamma', 'digamma', 'beta', 'erf', 'erfc', 'gammap', 'gammaq']) {
    const r = evaluate(fn, { x: 0.7, a: 2.5, b: 1.5 });
    assert.ok(r.label.length && Number.isFinite(r.value) && r.identity.length, fn);
  }
});
