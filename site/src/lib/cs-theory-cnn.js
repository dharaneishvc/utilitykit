// Output sizes, parameters, multiply-adds and receptive fields of convolution, pooling and dense layers. Pure.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';

const KIND = {
  conv: 'conv', conv2d: 'conv', pool: 'pool', maxpool: 'pool', avgpool: 'pool', pool2d: 'pool',
  flatten: 'flatten', gap: 'gap', globalavgpool: 'gap', dense: 'dense', fc: 'dense', linear: 'dense',
};
// Numbers each layer type takes: [name, min, max]; the last ones may be left out (stride 1, padding 0, pool stride = size).
const ARGS = {
  conv: [['kernel', 1, 1024], ['filters', 1, 65536], ['stride', 1, 1024], ['padding', 0, 1024]],
  pool: [['size', 1, 1024], ['stride', 1, 1024]],
  flatten: [],
  gap: [],
  dense: [['units', 1, 1e6]],
};
const REQUIRED = { conv: 2, pool: 1, flatten: 0, gap: 0, dense: 1 };
const usage = (type) => [type, ...ARGS[type].map(([name], j) => (j < REQUIRED[type] ? name : `[${name}]`))].join(' ');

/** Layer lines such as "conv 5 6 1 0", "pool 2 2", "flatten", "gap", "dense 120". */
export function parseLayers(text, { max = 30 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail('Layers: enter one layer per line, e.g. conv 5 6 1 0');
  if (ls.length > max) fail(`Layers: at most ${max} layers`);
  return ls.map((l, i) => {
    const [word = '', ...rest] = l.toLowerCase().split(/[\s,]+/).filter(Boolean);
    const where = `Layers (line ${i + 1})`;
    const type = Object.hasOwn(KIND, word) ? KIND[word] : null;
    if (!type) fail(`${where}: "${word.slice(0, 20)}" is not a layer type (use conv, pool, flatten, gap or dense)`);
    const spec = ARGS[type];
    if (rest.length < REQUIRED[type] || rest.length > spec.length) fail(`${where}: write ${usage(type)}`);
    const v = rest.map((x, j) => {
      const [name, lo, hi] = spec[j];
      const n = Number(x);
      if (!Number.isInteger(n) || n < lo || n > hi) fail(`${where}: ${name} must be a whole number from ${lo} to ${hi}`);
      return n;
    });
    if (type === 'conv') return { type, k: v[0], f: v[1], s: v[2] ?? 1, p: v[3] ?? 0 };
    if (type === 'pool') return { type, k: v[0], s: v[1] ?? v[0] };
    return type === 'dense' ? { type, units: v[0] } : { type };
  });
}

const describe = (L) => ({
  conv: `conv ${L.k}×${L.k}, ${L.f} filters, stride ${L.s}, padding ${L.p}`,
  pool: `pool ${L.k}×${L.k}, stride ${L.s}`,
  flatten: 'flatten',
  gap: 'global average pool',
  dense: `dense ${L.units}`,
})[L.type];

/**
 * Shape, parameters, multiply-adds (MACs), receptive field and jump after every layer.
 * output = ⌊(W − K + 2P) / S⌋ + 1; receptive field r ← r + (K − 1)·jump, jump ← jump·S.
 */
export function cnnStack(layers, { h, w, c }, bias) {
  const b = bias ? 1 : 0;
  let st = { h, w, c, flat: null, r: 1, j: 1 };
  const shape = (s) => (s.flat === null ? `${s.h}×${s.w}×${s.c}` : String(s.flat));
  const rows = [['Input', shape(st), 0, 0, 1, 1]];
  const warnings = [];
  let params = 0;
  let macs = 0;
  layers.forEach((L, i) => {
    const where = `Layer ${i + 1} (${describe(L)})`;
    let p = 0;
    let m = 0;
    if (L.type === 'conv' || L.type === 'pool') {
      if (st.flat !== null) fail(`${where}: needs an image-shaped input, but the data is already flattened`);
      const pad = L.type === 'conv' ? L.p : 0;
      const spans = [st.h, st.w].map((n) => n - L.k + 2 * pad);
      if (spans.some((x) => x < 0)) fail(`${where}: the ${L.k}×${L.k} kernel does not fit the ${st.h}×${st.w} input${pad ? ` even with padding ${pad}` : ''}`);
      if (spans.some((x) => x % L.s)) warnings.push(`${where}: (size − ${L.k} + 2·${pad}) ÷ ${L.s} is not a whole number, so the output size is rounded down`);
      const [oh, ow] = spans.map((x) => Math.floor(x / L.s) + 1);
      if (L.type === 'conv') {
        p = (L.k * L.k * st.c + b) * L.f;
        m = oh * ow * L.k * L.k * st.c * L.f;
      }
      st = { h: oh, w: ow, c: L.type === 'conv' ? L.f : st.c, flat: null, r: st.r === null ? null : st.r + (L.k - 1) * st.j, j: st.j * L.s };
    } else if (L.type === 'gap') {
      if (st.flat !== null) fail(`${where}: needs an image-shaped input, but the data is already flattened`);
      st = { h: 1, w: 1, c: st.c, flat: null, r: null, j: st.j };
    } else if (L.type === 'flatten') {
      st = { ...st, flat: st.flat ?? st.h * st.w * st.c };
    } else {
      const inputs = st.flat ?? st.h * st.w * st.c;
      p = (inputs + b) * L.units;
      m = inputs * L.units;
      st = { ...st, flat: L.units, r: null };
    }
    params += p;
    macs += m;
    if (!Number.isSafeInteger(params) || !Number.isSafeInteger(macs)) fail(`${where}: the network is too large to count exactly`);
    rows.push([`${i + 1}. ${describe(L)}`, shape(st), p, m, st.r ?? 'whole input', st.r === null ? '—' : st.j]);
  });
  return { rows, params, macs, warnings };
}
