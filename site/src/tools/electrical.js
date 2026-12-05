import { fail, round, sum } from '../core/kit.js';
import { eng, parseSIList, parseSI, nearestE, nextE, prevE, E_SERIES } from '../lib/electrical-si.js';
import { truthTable, parseTerms, simplify, kmap, MAX_VARS } from '../lib/electrical-logic.js';
import { parsePoly, polyAdd, polyText, routh, stepResponse, crossTime, settlingTime, besselJ } from '../lib/electrical-control.js';

const num = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
const int = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const SQRT3 = Math.sqrt(3);
const TAU = 2 * Math.PI;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

const PHASE = [['1', 'Single-phase'], ['3', 'Three-phase']];
const SERIES_OPTS = ['E6', 'E12', 'E24', 'E48', 'E96'];

// Annealed copper 1/58 Ω·mm²/m (IEC 60028); aluminium 0.02826 Ω·mm²/m (IEC 60889). α = temperature coefficient at 20 °C.
const COND = { cu: { rho: 1.724e-8, alpha: 0.00393, name: 'Copper' }, al: { rho: 2.826e-8, alpha: 0.00403, name: 'Aluminium' } };
const MATERIAL = [['cu', 'Copper'], ['al', 'Aluminium']];
const rhoAt = (mat, t) => COND[mat].rho * (1 + COND[mat].alpha * (t - 20));
const awgDiameter = (n) => 0.127 * 92 ** ((36 - n) / 39);
const awgArea = (n) => (Math.PI / 4) * awgDiameter(n) ** 2;
const areaToAwg = (a) => 36 - 39 * Math.log(Math.sqrt((4 * a) / Math.PI) / 0.127) / Math.log(92);
const awgLabel = (n) => (n < 0 ? `${'0'.repeat(1 - n)} (${-n + 1}/0)` : String(n));
const IEC_SIZES = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630];

// ---------- component colour codes (IEC 60062) ----------
const COLORS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
const MULT = { ...Object.fromEntries(COLORS.map((c, i) => [c, i])), gold: -1, silver: -2, pink: -3 };
const RES_TOL = { brown: 1, red: 2, orange: 0.05, yellow: 0.02, green: 0.5, blue: 0.25, violet: 0.1, grey: 0.01, gold: 5, silver: 10, none: 20 };
const TCR = { black: 250, brown: 100, red: 50, orange: 15, yellow: 25, green: 20, blue: 10, violet: 5, grey: 1 };
const IND_TOL = { black: 20, brown: 1, red: 2, orange: 3, yellow: 4, gold: 5, silver: 10, none: 20 };
const digitOpts = COLORS.map((c, i) => [c, `${cap(c)} (${i})`]);
const multLabel = (e) => (e >= 0 ? `×${(10 ** e).toLocaleString('en-IN')}` : `×${10 ** e}`);
const multOpts = Object.entries(MULT).map(([c, e]) => [c, `${cap(c)} (${multLabel(e)})`]);
const tolOpts = (t) => Object.entries(t).map(([c, v]) => [c, `${cap(c)} (±${v}%)`]);
const clean = (x) => Number(x.toPrecision(12));
const fromBands = (digits, mult) => clean(Number(digits.map((c) => COLORS.indexOf(c)).join('')) * 10 ** MULT[mult]);

/** Significant digits + power of ten for `v` with `n` digits (mantissa n digits). */
function sigDigits(v, n) {
  let e = Math.floor(Math.log10(v) + 1e-12) - (n - 1);
  let m = Math.round(clean(v / 10 ** e));
  if (m >= 10 ** n) { m /= 10; e++; }
  return { m, e };
}

const multiplierColour = (e) => Object.keys(MULT).find((c) => MULT[c] === e);

// ---------- SMD / capacitor codes ----------
const EIA_MULT = { Z: -3, Y: -2, R: -2, X: -1, S: -1, A: 0, B: 1, H: 1, C: 2, D: 3, E: 4, F: 5 };
const EIA_LETTER = { '-3': 'Z', '-2': 'Y', '-1': 'X', 0: 'A', 1: 'B', 2: 'C', 3: 'D', 4: 'E', 5: 'F' };
const E96_CODES = E_SERIES.E96.map((x) => Math.round(x * 100));
const CAP_TOL = { B: '±0.1 pF', C: '±0.25 pF', D: '±0.5 pF', F: '±1%', G: '±2%', J: '±5%', K: '±10%', M: '±20%', Z: '+80% / −20%' };

function rNotation(v, sig) {
  const s = v.toPrecision(sig);
  if (s.includes('e')) return null;
  const t = s.replace(/^0\./, '.');
  return t.includes('.') ? t.replace('.', 'R') : `${t}R`;
}

function digitCode(v, n) {
  if (v < 10 ** (n - 2)) return rNotation(v, n - 1);
  const { m, e } = sigDigits(v, n - 1);
  return e >= 0 && e <= 9 ? `${m}${e}` : null;
}

export function decodeSmd(code) {
  const s = code.trim().toUpperCase().replace(/\s+/g, '');
  if (!s) fail('Enter the code printed on the resistor, e.g. 103, 4R7, 1002 or 01C');
  if (/^0+$/.test(s)) return { value: 0, kind: 'Zero-ohm jumper' };
  let m;
  if ((m = /^(\d*)R(\d*)$/.exec(s)) && s.length <= 5 && (m[1] || m[2])) return { value: Number(`${m[1] || 0}.${m[2] || 0}`), kind: 'R = decimal point' };
  if ((m = /^(\d{2})([ZYXSABHCDEF])$/.exec(s))) {
    const i = +m[1];
    if (i < 1 || i > 96) fail('EIA-96 codes use numbers 01 to 96');
    return { value: clean(E96_CODES[i - 1] * 10 ** EIA_MULT[m[2]]), kind: 'EIA-96 (1%)' };
  }
  if (/^\d{3}$/.test(s)) return { value: clean(+s.slice(0, 2) * 10 ** +s[2]), kind: '3-digit (5%)' };
  if (/^\d{4}$/.test(s)) return { value: clean(+s.slice(0, 3) * 10 ** +s[3]), kind: '4-digit (1%)' };
  fail('Unrecognised code: use 3 digits (103), 4 digits (1002), R notation (4R7) or EIA-96 (01C)');
}

export function encodeSmd(v) {
  let eia = '—';
  for (let k = -3; k <= 5; k++) {
    const m = Math.round(clean(v / 10 ** k));
    const i = E96_CODES.indexOf(m);
    if (i >= 0 && Math.abs(m * 10 ** k - v) <= 1e-9 * v) { eia = `${String(i + 1).padStart(2, '0')}${EIA_LETTER[k]}`; break; }
  }
  return { three: digitCode(v, 3) || '—', four: digitCode(v, 4) || '—', eia };
}

export function decodeCap(code) {
  const s = code.trim().replace(/\s+/g, '');
  if (!s) fail('Enter the capacitor code, e.g. 104, 472J or 4n7');
  let m;
  if ((m = /^(\d{2})([0-9])([BCDFGJKMZ])?$/i.exec(s))) {
    const d = +m[2];
    if (d === 7) fail('Multiplier digit 7 is not used in capacitor codes');
    const mult = d === 8 ? 0.01 : d === 9 ? 0.1 : 10 ** d;
    return { pf: clean(+m[1] * mult), tol: m[3] ? CAP_TOL[m[3].toUpperCase()] : '' };
  }
  if ((m = /^(\d{1,2})([BCDFGJKMZ])?$/i.exec(s))) return { pf: +m[1], tol: m[2] ? CAP_TOL[m[2].toUpperCase()] : '' };
  if ((m = /^(\d*)[Rr](\d*)([BCDFGJKMZ])?$/.exec(s)) && (m[1] || m[2])) return { pf: Number(`${m[1] || 0}.${m[2] || 0}`), tol: m[3] ? CAP_TOL[m[3].toUpperCase()] : '' };
  if (/^\d*\.?\d*[pnuµμ]\d*F?$/i.test(s) && /[pnuµμ]/.test(s)) {
    const v = parseSI(s.replace(/F$/i, ''));
    if (Number.isFinite(v) && v > 0) return { pf: clean(v * 1e12), tol: '' };
  }
  fail('Unrecognised code: use 3 digits (104), 2 digits (22), R notation (4R7) or 4n7 / 2u2 style');
}

// ---------- energy / tariffs ----------
function parseAppliances(text) {
  const lines = String(text).split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one appliance line: name, watts, hours per day[, quantity]');
  if (lines.length > 200) fail('Enter at most 200 appliances');
  return lines.map((line, i) => {
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    const nums = [];
    while (parts.length > 1 && /^[\d.]+$/.test(parts[parts.length - 1])) nums.unshift(Number(parts.pop()));
    if (nums.length < 2 || nums.length > 3 || nums.some((x) => !Number.isFinite(x))) fail(`Line ${i + 1}: use "name, watts, hours per day[, quantity]"`);
    const [w, h, q = 1] = nums;
    if (h > 24) fail(`Line ${i + 1}: hours per day cannot exceed 24`);
    return { name: parts.join(', ').slice(0, 40) || `Item ${i + 1}`, w, h, q };
  });
}

export function parseSlabs(text) {
  const lines = String(text).split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one slab: upper limit (units), rate per unit');
  if (lines.length > 50) fail('Enter at most 50 slabs');
  let prev = 0;
  return lines.map((line, i) => {
    const parts = line.split(/[\s,@:=]+/).filter(Boolean);
    if (parts.length !== 2) fail(`Slab line ${i + 1}: use "upper limit, rate" e.g. "100, 3.5" or "above, 7"`);
    const open = /^(above|rest|inf|\*|max|-)$/i.test(parts[0]);
    const upto = open ? Infinity : Number(parts[0]);
    const rate = Number(parts[1]);
    if (!open && !(upto > prev)) fail(`Slab line ${i + 1}: upper limits must increase`);
    if (!Number.isFinite(rate) || rate < 0) fail(`Slab line ${i + 1}: rate must be a number ≥ 0`);
    if (open && i !== lines.length - 1) fail('"above" must be the last slab');
    const from = prev;
    prev = upto;
    return { from, upto, rate };
  });
}

export function slabCharge(units, slabs) {
  const rows = [];
  let left = units;
  let total = 0;
  slabs.forEach((s, i) => {
    const last = i === slabs.length - 1;
    const width = last ? Infinity : s.upto - s.from;
    const u = Math.max(0, Math.min(left, width));
    left -= u;
    total += u * s.rate;
    rows.push([`${s.from + (i ? 1 : 0)}–${Number.isFinite(s.upto) && !last ? s.upto : '∞'}`, u, s.rate, round(u * s.rate, 2)]);
  });
  return { total, rows };
}

// ---------- binary helpers ----------
const BASES = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
const PREFIXES = { 2: /^0b/i, 8: /^0o/i, 16: /^0x/i };
function parseBig(text, base, label) {
  let s = String(text).trim().replace(/[\s_]/g, '');
  let neg = false;
  if (/^[-−]/.test(s)) { neg = true; s = s.slice(1); }
  if (PREFIXES[base]) s = s.replace(PREFIXES[base], '');
  if (!s) fail(`${label} is required`);
  if (!BASES[base].test(s)) fail(`${label}: "${s.slice(0, 20)}" is not a valid base-${base} number`);
  const v = base === 10 ? BigInt(s) : BigInt(`${{ 2: '0b', 8: '0o', 16: '0x' }[base]}${s}`);
  return neg ? -v : v;
}
const big = (v, b) => (v < 0n ? `-${(-v).toString(b)}` : v.toString(b));
const group4 = (s) => s.replace(/\B(?=(\d{4})+$)/g, ' ');

// ---------- tool factories ----------
const combo = (id, name, kind, unit, keywords, seriesSum, group) => ({
  id, name, type: 'calc', group,
  desc: `Total ${kind} of ${kind === 'resistance' ? 'resistors' : kind === 'capacitance' ? 'capacitors' : 'inductors'} in series and in parallel. Accepts values like 4.7k, 100n, 2u2.`,
  keywords,
  inputs: [{ id: 'list', label: `Values (${unit})`, type: 'textarea', value: unit === 'Ω' ? '1k, 2.2k, 4.7k' : unit === 'F' ? '100n, 220n, 1u' : '10u, 22u, 4.7u', maxLength: 5000, help: 'Separate with commas or new lines; prefixes p n u m k M G allowed' }],
  compute({ list }) {
    const xs = parseSIList(list, { label: 'Values', min: 1 });
    if (xs.some((x) => x <= 0)) fail('All values must be greater than zero');
    const s = sum(xs);
    const p = 1 / sum(xs.map((x) => 1 / x));
    const [series, parallel] = seriesSum ? [s, p] : [p, s];
    return {
      rows: [
        { label: 'Series total', value: eng(series, unit) },
        { label: 'Parallel total', value: eng(parallel, unit) },
        { label: `Series (${unit})`, value: series, fmt: 'sci' },
        { label: `Parallel (${unit})`, value: parallel, fmt: 'sci' },
        { label: 'Components', value: xs.length, fmt: 'int' },
      ],
    };
  },
  formula: seriesSum
    ? 'Series: X = X₁ + X₂ + …\nParallel: 1/X = 1/X₁ + 1/X₂ + …'
    : 'Series: 1/C = 1/C₁ + 1/C₂ + …\nParallel: C = C₁ + C₂ + …',
  note: kind === 'inductance' ? 'Assumes no mutual coupling between inductors.' : undefined,
});

// ---------- v2 helpers (machines, electronics, communication, control) ----------
const C_LIGHT = 299792458; // m/s (exact)
const MU0 = 1.25663706212e-6; // H/m (CODATA 2018)
const K_BOLTZ = 1.380649e-23; // J/K (exact)
const DBU_REF = Math.sqrt(0.6); // 0 dBu = 0.7746 V (1 mW into 600 Ω)
const INF = '∞';
const dB10 = (x) => 10 * Math.log10(x);
const dB20 = (x) => 20 * Math.log10(x);
const fin = (x, f = (v) => v) => (Number.isFinite(x) ? f(x) : INF);
const sig = (x, p = 6) => (Number.isFinite(x) ? Number(x.toPrecision(p)) : INF);
const kohm = (id, label, value, o = {}) => num(id, label, value, { unit: 'kΩ', gt: 0, max: 1e6, ...o });
const SKIN_RHO = { cu: 1.724, al: 2.826, ag: 1.59, au: 2.44 }; // µΩ·cm at 20 °C (Cu/Al per IEC 60028/60889)

export default [
  // ---------------- Circuits ----------------
  {
    id: 'ohms-law', name: "Ohm's law calculator", type: 'calc', group: 'DC circuit analysis',
    desc: 'Enter any two of voltage, current, resistance and power to get the other two.',
    keywords: ['ohm', 'ohms law', 'v=ir', 'voltage', 'current', 'resistance', 'power', 'watt', 'volt', 'amp', 'vir'],
    inputs: [
      num('v', 'Voltage', 12, { unit: 'V', optional: true, min: 0 }),
      num('i', 'Current', '', { unit: 'A', optional: true, min: 0 }),
      num('r', 'Resistance', 220, { unit: 'Ω', optional: true, min: 0 }),
      num('p', 'Power', '', { unit: 'W', optional: true, min: 0 }),
    ],
    compute({ v, i, r, p }) {
      const given = [v, i, r, p].filter((x) => x != null).length;
      if (given !== 2) fail('Fill in exactly two of the four fields and leave the others blank');
      if (v != null && i != null) r = v / i, p = v * i;
      else if (v != null && r != null) i = v / r, p = (v * v) / r;
      else if (v != null && p != null) i = p / v, r = (v * v) / p;
      else if (i != null && r != null) v = i * r, p = i * i * r;
      else if (i != null && p != null) v = p / i, r = p / (i * i);
      else v = Math.sqrt(p * r), i = Math.sqrt(p / r);
      if (![v, i, r, p].every(Number.isFinite)) fail('These values give no finite result (division by zero)');
      return [
        { label: 'Voltage', value: eng(v, 'V') },
        { label: 'Current', value: eng(i, 'A') },
        { label: 'Resistance', value: eng(r, 'Ω') },
        { label: 'Power', value: eng(p, 'W') },
      ];

    },
    formula: 'V = I·R, P = V·I = I²R = V²/R',
  },
  {
    id: 'electric-power', name: 'Electrical power (DC, AC 1-phase, 3-phase)', type: 'calc', group: 'Power systems',
    desc: 'Real, apparent and reactive power from voltage, current and power factor for DC, single-phase or three-phase supply.',
    keywords: ['power', 'watts', 'kw', 'kva', 'kvar', 'power factor', 'ac power', 'dc power', 'three phase', '3 phase', 'single phase'],
    inputs: [
      sel('sys', 'System', [['dc', 'DC'], ['1', 'AC single-phase'], ['3', 'AC three-phase (line values)']], '1'),
      num('v', 'Voltage', 230, { unit: 'V', min: 0 }),
      num('i', 'Current', 10, { unit: 'A', min: 0 }),
      num('pf', 'Power factor', 0.9, { min: 0, max: 1, help: 'Ignored for DC' }),
    ],
    compute({ sys, v, i, pf }) {
      const s = sys === '3' ? SQRT3 * v * i : v * i;
      const k = sys === 'dc' ? 1 : pf;
      const p = s * k;
      const q = sys === 'dc' ? 0 : s * Math.sqrt(1 - k * k);
      return [
        { label: 'Real power', value: p / 1000, unit: 'kW' },
        { label: 'Real power', value: p, unit: 'W' },
        { label: 'Apparent power', value: s / 1000, unit: 'kVA' },
        { label: 'Reactive power', value: q / 1000, unit: 'kVAR' },
        { label: 'Phase angle', value: sys === 'dc' ? 0 : (Math.acos(k) * 180) / Math.PI, unit: '°' },
      ];
    },
    formula: 'DC: P = V·I\nSingle-phase: S = V·I, P = S·PF\nThree-phase: S = √3·V_L·I_L, P = S·PF\nQ = S·sin(acos PF)',
  },
  combo('resistor-series-parallel', 'Series and parallel resistors', 'resistance', 'Ω', ['resistor', 'series', 'parallel', 'equivalent resistance', 'total resistance', 'combination'], true, 'DC circuit analysis'),
  combo('capacitor-series-parallel', 'Series and parallel capacitors', 'capacitance', 'F', ['capacitor', 'series', 'parallel', 'equivalent capacitance', 'total capacitance', 'farad', 'uf', 'nf'], false, 'Capacitors and inductors'),
  combo('inductor-series-parallel', 'Series and parallel inductors', 'inductance', 'H', ['inductor', 'coil', 'series', 'parallel', 'equivalent inductance', 'henry', 'uh', 'mh'], true, 'Capacitors and inductors'),
  {
    id: 'voltage-divider', name: 'Voltage divider calculator', type: 'calc', group: 'DC circuit analysis',
    desc: 'Output voltage of a two-resistor divider, with optional load resistance and the nearest E24 value for a target output.',
    keywords: ['voltage divider', 'potential divider', 'resistor divider', 'vout', 'r1 r2', 'level shift'],
    inputs: [
      num('vin', 'Input voltage', 12, { unit: 'V' }),
      num('r1', 'R1 (top)', 10000, { unit: 'Ω', min: 0 }),
      num('r2', 'R2 (bottom)', 4700, { unit: 'Ω', min: 0 }),
      num('rl', 'Load resistance', '', { unit: 'Ω', optional: true, gt: 0, help: 'Blank = no load' }),
      num('target', 'Target output (find R2)', '', { unit: 'V', optional: true, help: 'Optional: solve R2 for this output with the given R1' }),
    ],
    compute({ vin, r1, r2, rl, target }) {
      if (r1 + r2 === 0) fail('R1 and R2 cannot both be zero');
      const r2e = rl == null ? r2 : r2 === 0 ? 0 : (r2 * rl) / (r2 + rl);
      const vout = (vin * r2e) / (r1 + r2e);
      const rows = [
        { label: 'Output voltage', value: vout, unit: 'V' },
        { label: 'Divider current', value: (r1 + r2e) ? (vin / (r1 + r2e)) * 1000 : 0, unit: 'mA' },
        { label: 'Ratio Vout/Vin', value: r2e / (r1 + r2e), fmt: 4 },
        { label: 'Power in R1', value: r1 ? ((vin - vout) ** 2 / r1) * 1000 : 0, unit: 'mW' },
      ];
      if (rl != null) rows.push({ label: 'Unloaded output', value: (vin * r2) / (r1 + r2), unit: 'V' });
      if (target != null) {
        if (vin === 0 || target / vin <= 0 || target / vin >= 1) fail('Target output must lie between 0 and the input voltage');
        const need = (r1 * target) / (vin - target);
        const e = nearestE(need, 'E24');
        rows.push({ label: 'R2 for target', value: eng(need, 'Ω') }, { label: 'Nearest E24 R2', value: eng(e, 'Ω'), hint: `gives ${round((vin * e) / (r1 + e), 3)} V unloaded` });
      }
      return rows;
    },
    formula: 'Vout = Vin · R2 / (R1 + R2)\nWith load: R2 → R2‖RL = R2·RL/(R2 + RL)\nR2 = R1·Vout/(Vin − Vout)',
  },
  {
    id: 'current-divider', name: 'Current divider calculator', type: 'calc', group: 'DC circuit analysis',
    desc: 'Split a total current between parallel branches of known resistance.',
    keywords: ['current divider', 'parallel branches', 'branch current', 'shunt', 'kcl'],
    inputs: [
      num('it', 'Total current', 1, { unit: 'A' }),
      { id: 'list', label: 'Branch resistances (Ω)', type: 'textarea', value: '100, 220, 470', maxLength: 5000, help: 'Prefixes like 4.7k allowed' },
    ],
    compute({ it, list }) {
      const rs = parseSIList(list, { label: 'Resistances', min: 2 });
      if (rs.some((r) => r <= 0)) fail('All resistances must be greater than zero');
      const g = sum(rs.map((r) => 1 / r));
      const rows = rs.map((r, k) => [`Branch ${k + 1}`, eng(r, 'Ω'), round((it * (1 / r)) / g, 6), round(((1 / r) / g) * 100, 3)]);
      return {
        rows: [
          { label: 'Equivalent resistance', value: eng(1 / g, 'Ω') },
          { label: 'Voltage across branches', value: it / g, unit: 'V' },
          { label: 'Branch 1 current', value: (it / rs[0]) / g, unit: 'A' },
        ],
        table: { head: ['Branch', 'Resistance', 'Current (A)', 'Share %'], rows },
      };
    },
    formula: 'Iₖ = I_total · (1/Rₖ) / Σ(1/R)',
  },

  // ---------------- Component codes ----------------
  {
    id: 'resistor-color-code', name: 'Resistor colour code (bands → value)', type: 'calc', group: 'Components and PCB design',
    desc: 'Decode 4, 5 or 6 band resistor colour bands into resistance, tolerance range and temperature coefficient.',
    keywords: ['resistor color code', 'colour code', 'bands', '4 band', '5 band', '6 band', 'bb roy', 'resistance value', 'tolerance'],
    inputs: [
      sel('bands', 'Number of bands', [['4', '4 bands'], ['5', '5 bands'], ['6', '6 bands']], '4'),
      sel('b1', 'Band 1 (digit)', digitOpts, 'yellow'),
      sel('b2', 'Band 2 (digit)', digitOpts, 'violet'),
      sel('b3', 'Band 3 (digit, 5/6 band only)', digitOpts, 'black'),
      sel('mult', 'Multiplier', multOpts, 'red'),
      sel('tol', 'Tolerance', tolOpts(RES_TOL), 'gold'),
      sel('tcr', 'Temp. coefficient (6 band only)', Object.entries(TCR).map(([c, v]) => [c, `${cap(c)} (${v} ppm/K)`]), 'brown'),
    ],
    compute({ bands, b1, b2, b3, mult, tol, tcr }) {
      const digits = bands === '4' ? [b1, b2] : [b1, b2, b3];
      const r = fromBands(digits, mult);
      const t = RES_TOL[tol];
      const seq = [...digits, mult, tol, ...(bands === '6' ? [tcr] : [])].map(cap).join(' – ');
      return [
        { label: 'Resistance', value: `${eng(r, 'Ω')} ±${t}%` },
        { label: 'Resistance (Ω)', value: r },
        { label: 'Minimum', value: eng(r * (1 - t / 100), 'Ω') },
        { label: 'Maximum', value: eng(r * (1 + t / 100), 'Ω') },
        bands === '6' && { label: 'Temperature coefficient', value: TCR[tcr], unit: 'ppm/K' },
        { label: 'Bands', value: seq },
      ];
    },
    formula: 'Value = (significant digits) × multiplier; 4-band uses 2 digits, 5/6-band use 3 digits (IEC 60062).',
  },
  {
    id: 'resistor-value-to-color', name: 'Resistor value to colour bands', type: 'calc', group: 'Components and PCB design',
    desc: 'Get the 4 or 5 band colour code for a resistance, optionally snapped to the nearest E6–E96 standard value.',
    keywords: ['resistor color code', 'value to colour', 'which colours', 'e12', 'e24', 'e96', 'standard resistor', 'nearest value'],
    inputs: [
      num('value', 'Resistance', 4.7, { gt: 0 }),
      sel('unit', 'Unit', [['1', 'Ω'], ['1000', 'kΩ'], ['1000000', 'MΩ']], '1000'),
      sel('bands', 'Bands', [['4', '4 bands (2 digits)'], ['5', '5 bands (3 digits)']], '4'),
      sel('series', 'Snap to series', [['none', 'Exact value'], ...SERIES_OPTS.map((s) => [s, `Nearest ${s}`])], 'E24'),
      sel('tol', 'Tolerance band', tolOpts(RES_TOL), 'gold'),
    ],
    compute({ value, unit, bands, series, tol }) {
      let v = value * Number(unit);
      if (series !== 'none') v = nearestE(v, series);
      const n = Number(bands) - 2;
      const { m, e } = sigDigits(v, n);
      if (e < -2) fail(`Values below ${n === 2 ? '0.1' : '1'} Ω cannot be shown with ${bands} bands`);
      if (e > 9) fail('Value is too large for a colour code');
      const digits = String(m).padStart(n, '0').split('').map((d) => COLORS[+d]);
      const coded = clean(m * 10 ** e);
      const bandsList = [...digits, multiplierColour(e), tol];
      return {
        rows: [
          { label: 'Colour bands', value: bandsList.map(cap).join(' – ') },
          { label: 'Coded value', value: `${eng(coded, 'Ω')} ±${RES_TOL[tol]}%` },
          series !== 'none' && { label: `Nearest ${series}`, value: eng(v, 'Ω') },
          coded !== v && { label: 'Note', value: `Rounded to ${n} significant digits` },
        ],
        table: {
          head: ['Band', 'Colour', 'Meaning'],
          rows: bandsList.map((c, k) => [String(k + 1), cap(c), k < n ? `Digit ${COLORS.indexOf(c)}` : k === n ? `Multiplier ${multLabel(e)}` : `Tolerance ±${RES_TOL[tol]}%`]),
        },
      };
    },
    formula: 'Write the value as n significant digits × 10^k; digits → colours 0–9, k → multiplier band (gold = −1, silver = −2).',
  },
  {
    id: 'smd-resistor-code', name: 'SMD resistor code calculator', type: 'calc', group: 'Components and PCB design',
    desc: 'Decode or create SMD resistor markings: 3-digit (103), 4-digit (1002), R-notation (4R7) and EIA-96 (01C).',
    keywords: ['smd resistor', 'smd code', 'eia-96', 'eia96', '103', '4r7', 'chip resistor', 'surface mount'],
    inputs: [
      sel('mode', 'Mode', [['decode', 'Code → value'], ['encode', 'Value → codes']], 'decode'),
      { id: 'code', label: 'Code on part', type: 'text', value: '103', maxLength: 10 },
      num('value', 'Resistance (encode)', 10000, { unit: 'Ω', gt: 0, max: 1e12 }),
    ],
    compute({ mode, code, value }) {
      if (mode === 'decode') {
        const { value: v, kind } = decodeSmd(code);
        return [
          { label: 'Resistance', value: eng(v, 'Ω') },
          { label: 'Resistance (Ω)', value: v },
          { label: 'Code type', value: kind },
        ];
      }
      const c = encodeSmd(value);
      return [
        { label: '3-digit code', value: c.three },
        { label: '4-digit code', value: c.four },
        { label: 'EIA-96 code', value: c.eia, hint: c.eia === '—' ? 'Only E96 values have an EIA-96 code' : '' },
        { label: 'Value', value: eng(value, 'Ω') },
      ];
    },
    formula: '3-digit: AB C = AB × 10^C Ω; 4-digit: ABC D = ABC × 10^D Ω; R marks the decimal point.\nEIA-96: two-digit index into the E96 table + letter multiplier (Z 0.001, Y/R 0.01, X/S 0.1, A 1, B/H 10, C 100, D 1k, E 10k, F 100k).',
    note: 'In this tool R is always read as the decimal point (e.g. 10R = 10 Ω), not as the EIA-96 ×0.01 letter.',
  },
  {
    id: 'capacitor-code', name: 'Capacitor code calculator', type: 'calc', group: 'Components and PCB design',
    desc: 'Decode ceramic/film capacitor markings like 104, 472J or 4n7, or find the code for a capacitance.',
    keywords: ['capacitor code', '104', '103', 'ceramic capacitor', 'pf nf uf', 'capacitor marking', '474', 'tolerance letter'],
    inputs: [
      sel('mode', 'Mode', [['decode', 'Code → value'], ['encode', 'Value → code']], 'decode'),
      { id: 'code', label: 'Code on part', type: 'text', value: '104K', maxLength: 10 },
      num('value', 'Capacitance (encode)', 100, { gt: 0, max: 1e9 }),
      sel('unit', 'Unit (encode)', [['1', 'pF'], ['1000', 'nF'], ['1000000', 'µF']], '1000'),
    ],
    compute({ mode, code, value, unit }) {
      if (mode === 'decode') {
        const { pf, tol } = decodeCap(code);
        return [
          { label: 'Capacitance', value: eng(pf * 1e-12, 'F') },
          { label: 'Picofarads', value: pf, unit: 'pF' },
          { label: 'Nanofarads', value: pf / 1000, unit: 'nF' },
          { label: 'Microfarads', value: pf / 1e6, unit: 'µF' },
          tol && { label: 'Tolerance', value: tol },
        ];
      }
      const pf = value * Number(unit);
      if (pf < 0.1) fail('Capacitance must be at least 0.1 pF');
      const code3 = digitCode(pf, 3);
      if (!code3) fail('Too large for a 3-digit code (max 99 × 10⁹ pF)');
      return [
        { label: 'Code', value: code3 },
        { label: 'Capacitance', value: eng(pf * 1e-12, 'F') },
        clean(pf) !== decodeCap(code3).pf && { label: 'Note', value: `Rounded to ${eng(decodeCap(code3).pf * 1e-12, 'F')}` },
      ];
    },
    formula: 'Code AB C = AB × 10^C pF (C = 8 → ×0.01, 9 → ×0.1). Letters: F ±1%, G ±2%, J ±5%, K ±10%, M ±20%, Z +80/−20%.',
  },
  {
    id: 'inductor-color-code', name: 'Inductor colour code', type: 'calc', group: 'Components and PCB design',
    desc: 'Decode 4-band colour codes on axial inductors into inductance (µH) and tolerance.',
    keywords: ['inductor color code', 'coil', 'choke', 'uh', 'microhenry', 'bands'],
    inputs: [
      sel('b1', 'Band 1 (digit)', digitOpts, 'red'),
      sel('b2', 'Band 2 (digit)', digitOpts, 'red'),
      sel('mult', 'Multiplier', multOpts.filter(([c]) => c !== 'pink'), 'black'),
      sel('tol', 'Tolerance', tolOpts(IND_TOL), 'silver'),
    ],
    compute({ b1, b2, mult, tol }) {
      const uh = fromBands([b1, b2], mult);
      return [
        { label: 'Inductance', value: `${eng(uh * 1e-6, 'H')} ±${IND_TOL[tol]}%` },
        { label: 'Microhenries', value: uh, unit: 'µH' },
        { label: 'Range', value: `${eng(uh * (1 - IND_TOL[tol] / 100) * 1e-6, 'H')} to ${eng(uh * (1 + IND_TOL[tol] / 100) * 1e-6, 'H')}` },
      ];
    },
    formula: 'L (µH) = (2 digits) × multiplier. Military-style codes with a wide silver first band are not covered.',
  },

  // ---------------- Design ----------------
  {
    id: 'led-resistor', name: 'LED resistor calculator', type: 'calc', group: 'Analog electronics',
    desc: 'Series resistor for one or more LEDs, rounded to a standard E12/E24 value with the power rating to buy.',
    keywords: ['led resistor', 'current limiting resistor', 'led', 'series resistor', 'forward voltage', 'vf', 'arduino led'],
    inputs: [
      num('vs', 'Supply voltage', 5, { unit: 'V', gt: 0 }),
      num('vf', 'LED forward voltage', 2, { unit: 'V', gt: 0, help: 'Red ≈ 2 V, white/blue ≈ 3–3.3 V' }),
      num('ma', 'LED current', 20, { unit: 'mA', gt: 0, max: 10000 }),
      int('n', 'LEDs in series', 1, { min: 1, max: 1000 }),
      sel('series', 'Standard series', ['E12', 'E24'], 'E12'),
    ],
    compute({ vs, vf, ma, n, series }) {
      const drop = vs - n * vf;
      if (drop <= 0) fail(`Supply must exceed the total LED voltage (${round(n * vf, 3)} V)`);
      const i = ma / 1000;
      const r = drop / i;
      const std = nextE(r, series);
      const iStd = drop / std;
      const p = iStd * iStd * std;
      const rating = [0.125, 0.25, 0.5, 1, 2, 3, 5, 10, 25, 50, 100].find((w) => w >= 2 * p);
      return [
        { label: `Standard resistor (${series}, next higher)`, value: eng(std, 'Ω') },
        { label: 'Exact resistance', value: eng(r, 'Ω') },
        { label: `Nearest ${series}`, value: eng(nearestE(r, series), 'Ω') },
        { label: 'Actual current', value: iStd * 1000, unit: 'mA' },
        { label: 'Resistor dissipation', value: p * 1000, unit: 'mW' },
        { label: 'Suggested rating (≥2× dissipation)', value: rating ? eng(rating, 'W') : `${round(2 * p, 1)} W or more` },
        { label: 'LED power (each)', value: vf * iStd * 1000, unit: 'mW' },
      ];
    },
    formula: 'R = (Vs − n·Vf) / I\nP = I²·R; choose a resistor rated at least 2× P.',
  },
  {
    id: 'led-array', name: 'LED array calculator', type: 'calc', group: 'Analog electronics',
    desc: 'Arrange many LEDs into series strings with one resistor each, and get resistor values and total power.',
    keywords: ['led array', 'led strip', 'series parallel led', 'led wizard', 'led matrix', 'multiple leds'],
    inputs: [
      num('vs', 'Supply voltage', 12, { unit: 'V', gt: 0 }),
      num('vf', 'LED forward voltage', 3.2, { unit: 'V', gt: 0 }),
      num('ma', 'LED current', 20, { unit: 'mA', gt: 0, max: 10000 }),
      int('count', 'Number of LEDs', 10, { min: 1, max: 10000 }),
      sel('series', 'Standard series', ['E12', 'E24'], 'E24'),
    ],
    compute({ vs, vf, ma, count, series }) {
      let per = Math.ceil(vs / vf) - 1;
      if (per < 1) fail('Supply voltage must be higher than one LED forward voltage');
      per = Math.min(per, count);
      const i = ma / 1000;
      const strings = Math.ceil(count / per);
      const lastN = count - (strings - 1) * per;
      const design = (n) => {
        const r = nextE((vs - n * vf) / i, series);
        const cur = (vs - n * vf) / r;
        return { r, cur, p: cur * cur * r };
      };
      const full = design(per);
      const groups = [[strings - (lastN === per ? 0 : 1), per, full]];
      if (lastN !== per) groups.push([1, lastN, design(lastN)]);
      const total = sum(groups.map(([k, , d]) => k * d.cur));
      return {
        rows: [
          { label: 'LEDs per string', value: per, fmt: 'int' },
          { label: 'Strings', value: strings, fmt: 'int' },
          { label: 'Resistor per full string', value: eng(full.r, 'Ω') },
          { label: 'Total supply current', value: total * 1000, unit: 'mA' },
          { label: 'Total power from supply', value: total * vs, unit: 'W' },
          { label: 'Power lost in resistors', value: sum(groups.map(([k, , d]) => k * d.p)), unit: 'W' },
        ],
        table: {
          head: ['Strings', 'LEDs each', 'Resistor', 'Current (mA)', 'Resistor W'],
          rows: groups.filter(([k]) => k > 0).map(([k, n, d]) => [k, n, eng(d.r, 'Ω'), round(d.cur * 1000, 2), round(d.p, 4)]),
        },
      };
    },
    formula: 'LEDs per string = largest n with n·Vf < Vs; R = (Vs − n·Vf)/I rounded up to the series.',
  },
  {
    id: 'rc-rl-time-constant', name: 'RC / RL time constant', type: 'calc', group: 'Capacitors and inductors',
    desc: 'Time constant τ of an RC or RL circuit with charge/discharge percentages at 1τ to 5τ.',
    keywords: ['time constant', 'tau', 'rc circuit', 'rl circuit', 'charging time', 'capacitor charge', 'discharge'],
    inputs: [
      sel('kind', 'Circuit', [['rc', 'RC (resistor + capacitor)'], ['rl', 'RL (resistor + inductor)']], 'rc'),
      num('r', 'Resistance', 10000, { unit: 'Ω', gt: 0 }),
      num('c', 'Capacitance (RC)', 100, { unit: 'µF', gt: 0 }),
      num('l', 'Inductance (RL)', 10, { unit: 'mH', gt: 0 }),
    ],
    compute({ kind, r, c, l }) {
      const tau = kind === 'rc' ? r * c * 1e-6 : (l * 1e-3) / r;
      return {
        rows: [
          { label: 'Time constant τ', value: eng(tau, 's') },
          { label: 'τ (seconds)', value: tau, fmt: 'sci' },
          { label: '≈ Fully charged (5τ)', value: eng(5 * tau, 's') },
          { label: 'Corner frequency 1/(2πτ)', value: eng(1 / (TAU * tau), 'Hz') },
        ],
        table: {
          head: ['Time', 'Seconds', 'Charge / rise %', 'Discharge / decay %'],
          rows: [0.5, 1, 2, 3, 4, 5].map((k) => [`${k}τ`, eng(k * tau, 's'), round(100 * (1 - Math.exp(-k)), 2), round(100 * Math.exp(-k), 2)]),
        },
      };
    },
    formula: 'RC: τ = R·C; RL: τ = L/R\nCharging: v = V(1 − e^(−t/τ)); discharging: v = V·e^(−t/τ)',
  },
  {
    id: 'rc-filter-cutoff', name: 'RC filter cutoff frequency', type: 'calc', group: 'AC circuit analysis',
    desc: 'Cutoff (−3 dB) frequency of a first-order RC low-pass or high-pass filter, or the R needed for a target cutoff.',
    keywords: ['rc filter', 'cutoff frequency', 'low pass', 'high pass', '-3db', 'corner frequency', 'fc'],
    inputs: [
      num('r', 'Resistance', 1000, { unit: 'Ω', gt: 0 }),
      num('c', 'Capacitance', 100, { unit: 'nF', gt: 0 }),
      num('f', 'Frequency to evaluate', 1000, { unit: 'Hz', gt: 0 }),
    ],
    compute({ r, c, f }) {
      const fc = 1 / (TAU * r * c * 1e-9);
      const x = f / fc;
      const lp = 1 / Math.sqrt(1 + x * x);
      const hp = x / Math.sqrt(1 + x * x);
      return [
        { label: 'Cutoff frequency', value: eng(fc, 'Hz') },
        { label: 'Cutoff (Hz)', value: fc },
        { label: 'Time constant', value: eng(r * c * 1e-9, 's') },
        { label: `Low-pass gain at ${eng(f, 'Hz')}`, value: 20 * Math.log10(lp), unit: 'dB' },
        { label: `High-pass gain at ${eng(f, 'Hz')}`, value: 20 * Math.log10(hp), unit: 'dB' },
        { label: 'Low-pass phase', value: (-Math.atan(x) * 180) / Math.PI, unit: '°' },
      ];
    },
    formula: 'fc = 1 / (2πRC)\n|H_LP| = 1/√(1 + (f/fc)²), |H_HP| = (f/fc)/√(1 + (f/fc)²)',
  },
  {
    id: 'lc-resonance', name: 'LC resonant frequency', type: 'calc', group: 'AC circuit analysis',
    desc: 'Resonant frequency of an LC tank circuit plus characteristic impedance and reactance at resonance.',
    keywords: ['lc resonance', 'resonant frequency', 'tank circuit', 'tuned circuit', 'oscillator', 'radio', 'lc filter'],
    inputs: [
      num('l', 'Inductance', 10, { unit: 'µH', gt: 0 }),
      num('c', 'Capacitance', 100, { unit: 'pF', gt: 0 }),
    ],
    compute({ l, c }) {
      const L = l * 1e-6;
      const C = c * 1e-12;
      const f = 1 / (TAU * Math.sqrt(L * C));
      return [
        { label: 'Resonant frequency', value: eng(f, 'Hz') },
        { label: 'Frequency (Hz)', value: f },
        { label: 'Angular frequency ω₀', value: TAU * f, unit: 'rad/s' },
        { label: 'Characteristic impedance √(L/C)', value: eng(Math.sqrt(L / C), 'Ω') },
        { label: 'Wavelength (free space)', value: eng(299792458 / f, 'm') },
      ];
    },
    formula: 'f₀ = 1 / (2π√(LC))',
  },
  {
    id: 'reactance', name: 'Capacitive and inductive reactance', type: 'calc', group: 'AC circuit analysis',
    desc: 'Reactance of a capacitor and an inductor at a given frequency.',
    keywords: ['reactance', 'xc', 'xl', 'capacitive reactance', 'inductive reactance', 'ac resistance'],
    inputs: [
      num('f', 'Frequency', 50, { unit: 'Hz', gt: 0 }),
      num('c', 'Capacitance', 10, { unit: 'µF', gt: 0 }),
      num('l', 'Inductance', 100, { unit: 'mH', gt: 0 }),
    ],
    compute({ f, c, l }) {
      const xc = 1 / (TAU * f * c * 1e-6);
      const xl = TAU * f * l * 1e-3;
      return [
        { label: 'Capacitive reactance Xc', value: eng(xc, 'Ω') },
        { label: 'Inductive reactance XL', value: eng(xl, 'Ω') },
        { label: 'Xc (Ω)', value: xc },
        { label: 'XL (Ω)', value: xl },
        { label: 'Resonance of this L and C', value: eng(1 / (TAU * Math.sqrt(c * 1e-6 * l * 1e-3)), 'Hz') },
      ];
    },
    formula: 'Xc = 1/(2πfC), XL = 2πfL',
  },
  {
    id: 'rlc-impedance', name: 'RLC impedance calculator', type: 'calc', group: 'AC circuit analysis',
    desc: 'Impedance magnitude, phase angle and current of a series or parallel RLC circuit.',
    keywords: ['impedance', 'rlc', 'series rlc', 'parallel rlc', 'phase angle', 'z', 'ac circuit'],
    inputs: [
      sel('conn', 'Connection', [['series', 'Series'], ['parallel', 'Parallel']], 'series'),
      num('r', 'Resistance', 100, { unit: 'Ω', gt: 0 }),
      num('l', 'Inductance', 100, { unit: 'mH', gt: 0 }),
      num('c', 'Capacitance', 10, { unit: 'µF', gt: 0 }),
      num('f', 'Frequency', 50, { unit: 'Hz', gt: 0 }),
      num('v', 'Supply voltage', 230, { unit: 'V', min: 0 }),
    ],
    compute({ conn, r, l, c, f, v }) {
      const w = TAU * f;
      const xl = w * l * 1e-3;
      const xc = 1 / (w * c * 1e-6);
      let z;
      let phi;
      if (conn === 'series') {
        const x = xl - xc;
        z = Math.hypot(r, x);
        phi = Math.atan2(x, r);
      } else {
        const g = 1 / r;
        const b = 1 / xc - 1 / xl;
        z = 1 / Math.hypot(g, b);
        phi = -Math.atan2(b, g);
      }
      return [
        { label: 'Impedance |Z|', value: eng(z, 'Ω') },
        { label: 'Phase angle', value: (phi * 180) / Math.PI, unit: '°', hint: phi > 0 ? 'inductive (current lags)' : phi < 0 ? 'capacitive (current leads)' : 'resistive' },
        { label: 'Current', value: eng(v / z, 'A') },
        { label: 'Power factor', value: Math.cos(phi), fmt: 4 },
        { label: 'XL', value: eng(xl, 'Ω') },
        { label: 'Xc', value: eng(xc, 'Ω') },
        { label: 'Resonant frequency', value: eng(1 / (TAU * Math.sqrt(l * 1e-3 * c * 1e-6)), 'Hz') },
        { label: 'Current at resonance', value: eng(v / r, 'A'), hint: 'Ideal circuit at resonance: impedance equals resistance' },
      ];
    },
    formula: 'Series: Z = √(R² + (XL − Xc)²), φ = atan((XL − Xc)/R)\nParallel: 1/Z = √((1/R)² + (1/Xc − 1/XL)²)',
  },
  {
    id: 'timer-555', name: '555 timer calculator', type: 'calc', group: 'Analog electronics',
    desc: 'Frequency, duty cycle and high/low times of a 555 astable, or the pulse width of a 555 monostable.',
    keywords: ['555', 'ne555', '555 timer', 'astable', 'monostable', 'oscillator', 'duty cycle', 'pulse'],
    inputs: [
      sel('mode', 'Mode', [['astable', 'Astable (oscillator)'], ['mono', 'Monostable (one-shot)']], 'astable'),
      num('r1', 'R1', 1, { unit: 'kΩ', gt: 0 }),
      num('r2', 'R2 (astable only)', 10, { unit: 'kΩ', gt: 0 }),
      num('c', 'C', 10, { unit: 'µF', gt: 0 }),
    ],
    compute({ mode, r1, r2, c }) {
      const C = c * 1e-6;
      const R1 = r1 * 1e3;
      if (mode === 'mono') {
        const t = Math.log(3) * R1 * C;
        return [{ label: 'Pulse width', value: eng(t, 's') }, { label: 'Pulse width (s)', value: t }];
      }
      const R2 = r2 * 1e3;
      const th = Math.LN2 * (R1 + R2) * C;
      const tl = Math.LN2 * R2 * C;
      return [
        { label: 'Frequency', value: eng(1 / (th + tl), 'Hz') },
        { label: 'Frequency (Hz)', value: 1 / (th + tl) },
        { label: 'Duty cycle', value: (100 * th) / (th + tl), fmt: 'pct' },
        { label: 'High time', value: eng(th, 's') },
        { label: 'Low time', value: eng(tl, 's') },
        { label: 'Period', value: eng(th + tl, 's') },
      ];
    },
    formula: 'Astable: t_H = ln2·(R1 + R2)·C, t_L = ln2·R2·C, f = 1.44/((R1 + 2R2)·C)\nMonostable: t = ln3·R·C ≈ 1.1·R·C',
    note: 'Astable duty cycle is always above 50% unless a diode bypasses R2.',
  },
  {
    id: 'op-amp-gain', name: 'Op-amp gain calculator', type: 'calc', group: 'Analog electronics',
    desc: 'Voltage gain and output of inverting and non-inverting op-amp amplifiers, with optional supply-rail clipping.',
    keywords: ['op amp', 'opamp', 'operational amplifier', 'inverting', 'non-inverting', 'gain', 'rf rin', 'amplifier'],
    inputs: [
      sel('mode', 'Configuration', [['inv', 'Inverting'], ['non', 'Non-inverting']], 'non'),
      num('rf', 'Feedback resistor Rf', 100, { unit: 'kΩ', min: 0 }),
      num('rin', 'Input / ground resistor Rin', 10, { unit: 'kΩ', gt: 0 }),
      num('vin', 'Input voltage', 0.1, { unit: 'V' }),
      num('rail', 'Supply rail (±)', '', { unit: 'V', optional: true, gt: 0 }),
    ],
    compute({ mode, rf, rin, vin, rail }) {
      const g = mode === 'inv' ? -rf / rin : 1 + rf / rin;
      const vout = g * vin;
      const clipped = rail != null && Math.abs(vout) > rail;
      return [
        { label: 'Voltage gain', value: g },
        { label: 'Gain', value: 20 * Math.log10(Math.abs(g) || 1e-12), unit: 'dB' },
        { label: 'Ideal output', value: vout, unit: 'V' },
        clipped && { label: 'Output (clipped at rail)', value: Math.sign(vout) * rail, unit: 'V', hint: 'Output saturates at the supply rail' },
        { label: 'Input impedance', value: mode === 'inv' ? eng(rin * 1e3, 'Ω') : 'Very high (op-amp input)' },
      ];
    },
    formula: 'Inverting: G = −Rf/Rin\nNon-inverting: G = 1 + Rf/Rin',
    note: 'Ideal op-amp; real outputs usually stop 0.1–2 V short of the rails.',
  },
  {
    id: 'zener-regulator', name: 'Zener regulator calculator', type: 'calc', group: 'Analog electronics',
    desc: 'Series resistor and power ratings for a Zener diode shunt regulator.',
    keywords: ['zener', 'zener diode', 'shunt regulator', 'voltage regulator', 'series resistor', 'zener current'],
    inputs: [
      num('vin', 'Minimum input voltage', 12, { unit: 'V', gt: 0 }),
      num('vmax', 'Maximum input voltage', 14, { unit: 'V', gt: 0 }),
      num('vz', 'Zener voltage', 5.1, { unit: 'V', gt: 0 }),
      num('il', 'Load current', 20, { unit: 'mA', min: 0 }),
      num('iz', 'Minimum Zener current', 5, { unit: 'mA', gt: 0 }),
    ],
    compute({ vin, vmax, vz, il, iz }) {
      if (vmax < vin) fail('Maximum input voltage must be at least the minimum input voltage');
      if (vin <= vz) fail('Input voltage must be higher than the Zener voltage');
      const r = (vin - vz) / ((il + iz) / 1000);
      const std = prevE(r, 'E24');
      const izMax = (vmax - vz) / std;
      const pz = vz * izMax;
      const pr = (vmax - vz) ** 2 / std;
      return [
        { label: 'Series resistor (max)', value: eng(r, 'Ω') },
        { label: 'Standard E24 (≤ max)', value: eng(std, 'Ω') },
        { label: 'Zener dissipation (no load, max Vin)', value: pz, unit: 'W' },
        { label: 'Resistor dissipation (max Vin)', value: pr, unit: 'W' },
        { label: 'Max Zener current', value: izMax * 1000, unit: 'mA' },
      ];
    },
    formula: 'R = (Vin_min − Vz)/(I_L + I_Z,min)\nP_Z = Vz·(Vin_max − Vz)/R (worst case, load disconnected)\nP_R = (Vin_max − Vz)²/R',
    note: 'Choose a Zener rated at least 1.5–2× the worst-case dissipation.',
  },

  // ---------------- Power systems ----------------
  {
    id: 'transformer-turns-ratio', name: 'Transformer turns ratio', type: 'calc', group: 'Electrical machines',
    desc: 'Turns ratio, secondary turns and primary/secondary currents of an ideal transformer.',
    keywords: ['transformer', 'turns ratio', 'step down', 'step up', 'primary', 'secondary', 'winding', 'va rating'],
    inputs: [
      num('vp', 'Primary voltage', 230, { unit: 'V', gt: 0 }),
      num('vs', 'Secondary voltage', 12, { unit: 'V', gt: 0 }),
      num('np', 'Primary turns', 1000, { gt: 0 }),
      num('va', 'Rating', 60, { unit: 'VA', min: 0 }),
    ],
    compute({ vp, vs, np, va }) {
      const a = vp / vs;
      return [
        { label: 'Turns ratio Np:Ns', value: `${round(a, 4)} : 1` },
        { label: 'Secondary turns', value: np / a, fmt: 1 },
        { label: 'Primary current', value: va / vp, unit: 'A' },
        { label: 'Secondary current', value: va / vs, unit: 'A' },
        { label: 'Type', value: a > 1 ? 'Step-down' : a < 1 ? 'Step-up' : 'Isolation (1:1)' },
        { label: 'Impedance ratio', value: a * a },
      ];
    },
    formula: 'Vp/Vs = Np/Ns = Is/Ip; impedance ratio = (Np/Ns)²',
    note: 'Ideal (lossless) transformer.',
  },
  {
    id: 'kva-kw-amps', name: 'kVA ↔ kW ↔ amps converter', type: 'calc', group: 'Power systems',
    desc: 'Convert between kVA, kW, kVAR and line current for single-phase or three-phase loads.',
    keywords: ['kva to kw', 'kw to kva', 'kva to amps', 'amps to kva', 'kw to amps', 'amps to kw', 'kvar', 'generator kva'],
    inputs: [
      sel('known', 'I know the', [['kva', 'kVA'], ['kw', 'kW'], ['amps', 'Current (A)']], 'kva'),
      num('x', 'Value', 10, { gt: 0 }),
      sel('ph', 'Supply', PHASE, '3'),
      num('v', 'Voltage (line-line for 3-phase)', 415, { unit: 'V', gt: 0 }),
      num('pf', 'Power factor', 0.8, { gt: 0, max: 1 }),
    ],
    compute({ known, x, ph, v, pf }) {
      const k = ph === '3' ? SQRT3 * v : v;
      const kva = known === 'kva' ? x : known === 'kw' ? x / pf : (x * k) / 1000;
      return [
        { label: 'Apparent power', value: kva, unit: 'kVA' },
        { label: 'Real power', value: kva * pf, unit: 'kW' },
        { label: 'Reactive power', value: kva * Math.sqrt(1 - pf * pf), unit: 'kVAR' },
        { label: 'Current', value: (kva * 1000) / k, unit: 'A' },
        { label: 'Horsepower (kW ÷ 0.7457)', value: (kva * pf) / 0.745699872, unit: 'hp' },
      ];
    },
    formula: 'kW = kVA × PF\nSingle-phase: I = kVA·1000 / V\nThree-phase: I = kVA·1000 / (√3·V_L)',
  },
  {
    id: 'power-factor-correction', name: 'Power factor correction capacitor', type: 'calc', group: 'Power systems',
    desc: 'kVAR and capacitance needed to raise power factor from an existing value to a target value.',
    keywords: ['power factor correction', 'pf improvement', 'capacitor bank', 'kvar', 'apfc', 'capacitor sizing'],
    inputs: [
      num('p', 'Real power', 50, { unit: 'kW', gt: 0 }),
      num('pf1', 'Present power factor', 0.75, { gt: 0, max: 1 }),
      num('pf2', 'Target power factor', 0.95, { gt: 0, max: 1 }),
      sel('ph', 'Supply', PHASE, '3'),
      num('v', 'Voltage (line-line for 3-phase)', 415, { unit: 'V', gt: 0 }),
      num('f', 'Frequency', 50, { unit: 'Hz', gt: 0 }),
    ],
    compute({ p, pf1, pf2, ph, v, f }) {
      if (pf2 <= pf1) fail('Target power factor must be higher than the present one');
      const t = (x) => Math.tan(Math.acos(x));
      const q = p * (t(pf1) - t(pf2));
      const w = TAU * f;
      const cTotal = (q * 1000) / (w * v * v);
      return [
        { label: 'Capacitor rating needed', value: q, unit: 'kVAR' },
        { label: ph === '3' ? 'Capacitance per phase (delta)' : 'Capacitance', value: (ph === '3' ? cTotal / 3 : cTotal) * 1e6, unit: 'µF' },
        { label: 'kVA before', value: p / pf1, unit: 'kVA' },
        { label: 'kVA after', value: p / pf2, unit: 'kVA' },
        { label: 'Current reduction', value: (1 - pf1 / pf2) * 100, fmt: 'pct' },
      ];
    },
    formula: 'Q = P·(tan φ₁ − tan φ₂)\nSingle-phase C = Q/(2πf·V²); three-phase delta C per phase = Q/(3·2πf·V_L²)',
  },
  {
    id: 'star-delta-conversion', name: 'Star ↔ delta conversion', type: 'calc', group: 'DC circuit analysis',
    desc: 'Convert three resistances or impedances between star (Y / wye) and delta (Δ / mesh) networks.',
    keywords: ['star delta', 'y delta', 'wye delta', 'delta to star', 'star to delta', 'pi t', 'kennelly'],
    inputs: [
      sel('dir', 'Convert', [['d2s', 'Delta → star'], ['s2d', 'Star → delta']], 'd2s'),
      num('a', 'Rab (delta) / Ra (star)', 10, { unit: 'Ω', gt: 0 }),
      num('b', 'Rbc (delta) / Rb (star)', 20, { unit: 'Ω', gt: 0 }),
      num('c', 'Rca (delta) / Rc (star)', 30, { unit: 'Ω', gt: 0 }),
    ],
    compute({ dir, a, b, c }) {
      if (dir === 'd2s') {
        const s = a + b + c;
        return [
          { label: 'Ra', value: (a * c) / s, unit: 'Ω' },
          { label: 'Rb', value: (a * b) / s, unit: 'Ω' },
          { label: 'Rc', value: (b * c) / s, unit: 'Ω' },
        ];
      }
      const n = a * b + b * c + c * a;
      return [
        { label: 'Rab', value: n / c, unit: 'Ω' },
        { label: 'Rbc', value: n / a, unit: 'Ω' },
        { label: 'Rca', value: n / b, unit: 'Ω' },
      ];
    },
    formula: 'Δ→Y: Ra = Rab·Rca/ΣΔ, Rb = Rab·Rbc/ΣΔ, Rc = Rbc·Rca/ΣΔ\nY→Δ: Rab = (RaRb + RbRc + RcRa)/Rc, etc.',
    note: 'Ra connects to node A, Rab sits between nodes A and B. Balanced loads: R_Y = R_Δ/3.',
  },
  {
    id: 'three-phase-power', name: 'Three-phase power calculator', type: 'calc', group: 'Power systems',
    desc: 'Three-phase kW, kVA, kVAR and phase voltages/currents for star or delta connected loads.',
    keywords: ['three phase power', '3 phase', '415v', '440v', 'line voltage', 'phase voltage', 'star', 'delta', 'kw'],
    inputs: [
      num('vl', 'Line voltage', 415, { unit: 'V', gt: 0 }),
      num('il', 'Line current', 20, { unit: 'A', min: 0 }),
      num('pf', 'Power factor', 0.85, { min: 0, max: 1 }),
      sel('conn', 'Load connection', [['star', 'Star (Y)'], ['delta', 'Delta (Δ)']], 'star'),
    ],
    compute({ vl, il, pf, conn }) {
      const s = SQRT3 * vl * il;
      const star = conn === 'star';
      return [
        { label: 'Real power', value: (s * pf) / 1000, unit: 'kW' },
        { label: 'Apparent power', value: s / 1000, unit: 'kVA' },
        { label: 'Reactive power', value: (s * Math.sqrt(1 - pf * pf)) / 1000, unit: 'kVAR' },
        { label: 'Phase voltage', value: star ? vl / SQRT3 : vl, unit: 'V' },
        { label: 'Phase current', value: star ? il : il / SQRT3, unit: 'A' },
        { label: 'Power per phase', value: (s * pf) / 3000, unit: 'kW' },
      ];
    },
    formula: 'P = √3·V_L·I_L·PF\nStar: V_ph = V_L/√3, I_ph = I_L; Delta: V_ph = V_L, I_ph = I_L/√3',
  },

  // ---------------- Wiring ----------------
  {
    id: 'wire-size-calculator', name: 'Wire size from current', type: 'calc', group: 'Wiring and installation',
    desc: 'Minimum cable cross-section for a load current from a current-density limit and an allowed voltage drop.',
    keywords: ['wire size', 'cable size', 'sq mm', 'mm2', 'wire gauge', 'cable sizing', 'awg', 'house wiring', 'tar ka size'],
    inputs: [
      num('i', 'Load current', 16, { unit: 'A', gt: 0, max: 10000 }),
      num('len', 'One-way length', 25, { unit: 'm', gt: 0, max: 100000 }),
      num('v', 'Supply voltage', 230, { unit: 'V', gt: 0 }),
      sel('sys', 'System', [['2', 'DC / single-phase'], ['3', 'Three-phase']], '2'),
      num('drop', 'Allowed voltage drop', 3, { unit: '%', gt: 0, max: 50 }),
      sel('mat', 'Conductor', MATERIAL, 'cu'),
      num('j', 'Max current density', 5, { unit: 'A/mm²', gt: 0, max: 50 }),
    ],
    compute({ i, len, v, sys, drop, mat, j }) {
      const k = sys === '3' ? SQRT3 : 2;
      const dv = (v * drop) / 100;
      const aDrop = ((k * COND[mat].rho * len * i) / dv) * 1e6;
      const aJ = i / j;
      const need = Math.max(aDrop, aJ);
      const std = IEC_SIZES.find((s) => s >= need);
      const awg = Math.ceil(areaToAwg(need) - 1e-9) - 1;
      return [
        { label: 'Recommended standard size', value: std ? `${std} mm²` : `> 630 mm² (${round(need, 1)} mm² — use parallel runs)` },
        { label: 'Minimum area (voltage drop)', value: aDrop, unit: 'mm²' },
        { label: 'Minimum area (current density)', value: aJ, unit: 'mm²' },
        { label: 'Equivalent AWG (≥ area)', value: awg >= -3 ? awgLabel(Math.min(awg, 40)) : 'Larger than 0000' },
        std && { label: 'Drop with standard size', value: (100 * k * COND[mat].rho * len * i) / (std * 1e-6) / v, fmt: 'pct' },
      ];
    },
    formula: 'A_drop = k·ρ·L·I / ΔV (k = 2 for DC/1-phase, √3 for 3-phase)\nA_density = I / J; choose the larger, round up to IEC 60228 sizes.',
    note: 'Indicative only. Final sizing must use the ampacity tables, installation method and derating factors of IS 732 / IEC 60364-5-52 / NEC.',
  },
  {
    id: 'voltage-drop-calculator', name: 'Voltage drop calculator', type: 'calc', group: 'Wiring and installation',
    desc: 'Voltage drop, percentage drop and power loss in copper or aluminium cable for DC, single-phase or three-phase.',
    keywords: ['voltage drop', 'cable drop', 'line loss', 'cable loss', 'copper', 'aluminium', 'long cable', 'solar cable'],
    inputs: [
      num('i', 'Current', 16, { unit: 'A', min: 0 }),
      num('len', 'One-way length', 30, { unit: 'm', gt: 0 }),
      num('a', 'Conductor size', 2.5, { unit: 'mm²', gt: 0 }),
      num('v', 'Supply voltage', 230, { unit: 'V', gt: 0 }),
      sel('sys', 'System', [['2', 'DC / single-phase'], ['3', 'Three-phase']], '2'),
      sel('mat', 'Conductor', MATERIAL, 'cu'),
      num('t', 'Conductor temperature', 20, { unit: '°C', min: -50, max: 250 }),
    ],
    compute({ i, len, a, v, sys, mat, t }) {
      const rLine = (rhoAt(mat, t) * len) / (a * 1e-6);
      const k = sys === '3' ? SQRT3 : 2;
      const dv = k * rLine * i;
      const loss = (sys === '3' ? 3 : 2) * i * i * rLine;
      return [
        { label: 'Voltage drop', value: dv, unit: 'V' },
        { label: 'Drop', value: (100 * dv) / v, fmt: 'pct' },
        { label: 'Voltage at load', value: v - dv, unit: 'V' },
        { label: 'Power loss in cable', value: loss, unit: 'W' },
        { label: 'Resistance per conductor', value: rLine, unit: 'Ω' },
      ];
    },
    formula: 'R = ρ(T)·L/A, ρ(T) = ρ₂₀·(1 + α(T − 20))\nΔV = 2·I·R (DC/1-phase) or √3·I·R (3-phase)',
    note: 'Resistive drop only (reactance ignored, fine for cables up to ~25 mm²). ρ₂₀: Cu 0.01724, Al 0.02826 Ω·mm²/m.',
  },
  {
    id: 'cable-resistance', name: 'Cable resistance calculator', type: 'calc', group: 'Wiring and installation',
    desc: 'DC resistance of copper or aluminium wire by mm² or AWG size, length and temperature.',
    keywords: ['wire resistance', 'cable resistance', 'ohms per km', 'awg resistance', 'copper wire', 'conductor resistance'],
    inputs: [
      num('size', 'Size', 1.5, { gt: -4, max: 1000 }),
      sel('su', 'Size unit', [['mm2', 'mm²'], ['awg', 'AWG (0000 = −3)']], 'mm2'),
      num('len', 'Length', 100, { unit: 'm', gt: 0 }),
      sel('mat', 'Conductor', MATERIAL, 'cu'),
      num('t', 'Temperature', 20, { unit: '°C', min: -50, max: 250 }),
    ],
    compute({ size, su, len, mat, t }) {
      let a = size;
      if (su === 'awg') {
        if (!Number.isInteger(size) || size < -3 || size > 40) fail('AWG must be a whole number from −3 (0000) to 40');
        a = awgArea(size);
      } else if (size <= 0) fail('Size must be greater than zero');
      const rpm = rhoAt(mat, t) / (a * 1e-6);
      return [
        { label: 'Resistance (one conductor)', value: eng(rpm * len, 'Ω') },
        { label: 'Loop resistance (go + return)', value: eng(2 * rpm * len, 'Ω') },
        { label: 'Per km', value: rpm * 1000, unit: 'Ω/km' },
        { label: 'Cross-section', value: a, unit: 'mm²' },
        { label: 'Diameter (solid)', value: Math.sqrt((4 * a) / Math.PI), unit: 'mm' },
      ];
    },
    formula: 'R = ρ(T)·L/A; AWG diameter d = 0.127 mm × 92^((36 − n)/39)',
  },

  // ---------------- Batteries and solar ----------------
  {
    id: 'battery-life', name: 'Battery life calculator', type: 'calc', group: 'Batteries and solar PV',
    desc: 'How long a battery lasts for a given load current, with a usable-capacity factor.',
    keywords: ['battery life', 'battery runtime', 'mah', 'ah', 'how long battery', 'power bank', 'backup hours'],
    inputs: [
      num('cap', 'Battery capacity', 2000, { unit: 'mAh', gt: 0 }),
      num('load', 'Load current', 100, { unit: 'mA', gt: 0 }),
      num('use', 'Usable capacity', 85, { unit: '%', gt: 0, max: 100, help: 'Accounts for ageing, cut-off voltage and temperature' }),
    ],
    compute({ cap: c, load, use }) {
      const h = (c * use) / 100 / load;
      return [
        { label: 'Battery life', value: h, unit: 'hours' },
        { label: 'Days', value: h / 24 },
        { label: 'Usable capacity', value: (c * use) / 100, unit: 'mAh' },
      ];
    },
    formula: 'Hours = Capacity (mAh) × usable % / Load (mA)',
  },
  {
    id: 'battery-bank-series-parallel', name: 'Battery bank series/parallel', type: 'calc', group: 'Batteries and solar PV',
    desc: 'Voltage, capacity and energy of a battery bank built from cells in series and parallel strings.',
    keywords: ['battery bank', 'series parallel', '2s', '4s', '13s', 'lithium pack', 'cells', 'battery pack', 'wh'],
    inputs: [
      num('v', 'Cell / battery voltage', 3.7, { unit: 'V', gt: 0 }),
      num('ah', 'Cell / battery capacity', 2.6, { unit: 'Ah', gt: 0 }),
      int('s', 'In series (S)', 4, { min: 1, max: 10000 }),
      int('p', 'Parallel strings (P)', 3, { min: 1, max: 10000 }),
    ],
    compute({ v, ah, s, p }) {
      return [
        { label: 'Bank voltage', value: v * s, unit: 'V' },
        { label: 'Bank capacity', value: ah * p, unit: 'Ah' },
        { label: 'Energy', value: (v * s * ah * p) / 1000, unit: 'kWh' },
        { label: 'Total cells', value: s * p, fmt: 'int' },
        { label: 'Configuration', value: `${s}S${p}P` },
      ];
    },
    formula: 'V = S × V_cell; Ah = P × Ah_cell; Wh = V × Ah',
  },
  {
    id: 'inverter-backup-time', name: 'Inverter / UPS backup time', type: 'calc', group: 'Batteries and solar PV',
    desc: 'Backup hours of an inverter or UPS from battery Ah, voltage, count, load watts, efficiency and depth of discharge.',
    keywords: ['inverter backup', 'ups backup', 'battery backup time', '150ah', 'inverter battery', 'power cut', 'home ups'],
    inputs: [
      num('ah', 'Battery capacity', 150, { unit: 'Ah', gt: 0 }),
      num('v', 'Battery voltage', 12, { unit: 'V', gt: 0 }),
      int('n', 'Number of batteries', 1, { min: 1, max: 1000 }),
      num('load', 'Load', 300, { unit: 'W', gt: 0 }),
      num('eff', 'Inverter efficiency', 85, { unit: '%', gt: 0, max: 100 }),
      num('dod', 'Usable depth of discharge', 80, { unit: '%', gt: 0, max: 100 }),
    ],
    compute({ ah, v, n, load, eff, dod }) {
      const wh = ah * v * n;
      const h = (wh * (dod / 100) * (eff / 100)) / load;
      return [
        { label: 'Backup time', value: `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min` },
        { label: 'Backup hours', value: h, fmt: 2 },
        { label: 'Stored energy', value: wh / 1000, unit: 'kWh' },
        { label: 'Usable energy', value: (wh * dod * eff) / 1e7, unit: 'kWh' },
      ];
    },
    formula: 'Hours = Ah × V × n × DoD × η / Load (W)',
    note: 'Lead-acid capacity falls at high discharge rates (Peukert effect); real backup can be lower at heavy loads.',
  },
  {
    id: 'solar-panel-sizing', name: 'Solar panel sizing', type: 'calc', group: 'Batteries and solar PV',
    desc: 'Solar array size and number of panels to cover a daily energy need, from your peak sun hours and system losses.',
    keywords: ['solar panel', 'solar sizing', 'rooftop solar', 'how many panels', 'kw solar', 'peak sun hours', 'pv'],
    inputs: [
      num('kwh', 'Daily energy use', 10, { unit: 'kWh/day', gt: 0 }),
      num('psh', 'Peak sun hours', 5, { unit: 'h/day', gt: 0, max: 12 }),
      num('loss', 'System losses', 20, { unit: '%', min: 0, max: 90 }),
      num('w', 'Panel rating', 540, { unit: 'Wp', gt: 0 }),
    ],
    compute({ kwh, psh, loss, w }) {
      const kw = kwh / (psh * (1 - loss / 100));
      const n = Math.ceil((kw * 1000) / w - 1e-9);
      return [
        { label: 'Array size needed', value: kw, unit: 'kWp' },
        { label: 'Number of panels', value: n, fmt: 'int' },
        { label: 'Installed capacity', value: (n * w) / 1000, unit: 'kWp' },
        { label: 'Expected generation', value: ((n * w) / 1000) * psh * (1 - loss / 100), unit: 'kWh/day' },
        { label: 'Roof area (≈ 10 m²/kWp)', value: ((n * w) / 1000) * 10, unit: 'm²' },
      ];
    },
    formula: 'kWp = Daily kWh / (Peak sun hours × (1 − losses))',
    note: 'Roof area uses a rough 10 m² per kWp; check your panel dimensions and shading.',
  },
  {
    id: 'solar-battery-sizing', name: 'Solar battery bank sizing', type: 'calc', group: 'Batteries and solar PV',
    desc: 'Battery bank Ah and battery count for off-grid solar from daily load, days of autonomy, DoD and efficiency.',
    keywords: ['solar battery', 'battery sizing', 'off grid', 'autonomy', 'battery bank ah', 'solar inverter battery'],
    inputs: [
      num('wh', 'Daily load', 3000, { unit: 'Wh/day', gt: 0 }),
      num('days', 'Days of autonomy', 1, { gt: 0, max: 30 }),
      num('sv', 'System voltage', 24, { unit: 'V', gt: 0 }),
      num('dod', 'Depth of discharge', 50, { unit: '%', gt: 0, max: 100 }),
      num('eff', 'Battery + inverter efficiency', 85, { unit: '%', gt: 0, max: 100 }),
      num('bah', 'Single battery capacity', 150, { unit: 'Ah', gt: 0 }),
      num('bv', 'Single battery voltage', 12, { unit: 'V', gt: 0 }),
    ],
    compute({ wh, days, sv, dod, eff, bah, bv }) {
      const ah = (wh * days) / (sv * (dod / 100) * (eff / 100));
      const s = Math.ceil(sv / bv - 1e-9);
      if (Math.abs(s * bv - sv) > 1e-9) fail('System voltage should be a multiple of the battery voltage');
      const p = Math.ceil(ah / bah - 1e-9);
      return [
        { label: 'Bank capacity needed', value: ah, unit: `Ah @ ${sv} V` },
        { label: 'Batteries needed', value: s * p, fmt: 'int' },
        { label: 'Arrangement', value: `${s} in series × ${p} parallel` },
        { label: 'Bank energy', value: (s * p * bah * bv) / 1000, unit: 'kWh' },
      ];
    },
    formula: 'Ah = Daily Wh × days / (V_sys × DoD × η)',
  },
  {
    id: 'battery-charge-time', name: 'Battery charging time', type: 'calc', group: 'Batteries and solar PV',
    desc: 'Time to charge a battery from one state of charge to another with a given charger current and efficiency.',
    keywords: ['charging time', 'battery charge time', 'charger', 'how long to charge', 'ah', 'charge current'],
    inputs: [
      num('ah', 'Battery capacity', 150, { unit: 'Ah', gt: 0 }),
      num('i', 'Charging current', 15, { unit: 'A', gt: 0 }),
      num('from', 'Starting charge', 20, { unit: '%', min: 0, max: 100 }),
      num('to', 'Target charge', 100, { unit: '%', min: 0, max: 100 }),
      num('eff', 'Charging efficiency', 80, { unit: '%', gt: 0, max: 100, help: 'Lead-acid ≈ 70–85%, lithium ≈ 95%' }),
    ],
    compute({ ah, i, from, to, eff }) {
      if (to <= from) fail('Target charge must be higher than the starting charge');
      const need = (ah * (to - from)) / 100;
      const h = need / (i * (eff / 100));
      return [
        { label: 'Charging time', value: `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min` },
        { label: 'Hours', value: h, fmt: 2 },
        { label: 'Charge to put in', value: need, unit: 'Ah' },
        { label: 'C-rate', value: i / ah, fmt: 3, hint: 'charging current ÷ capacity' },
      ];
    },
    formula: 'Hours = Ah × (target − start)% / (I × efficiency)',
    note: 'Chargers taper current near full charge, so the last 10–20% takes longer in practice.',
  },

  // ---------------- Appliances ----------------
  {
    id: 'appliance-energy-use', name: 'Appliance energy use (kWh)', type: 'calc', group: 'Energy use and tariffs',
    desc: 'Daily, monthly and yearly units (kWh) used by a list of appliances from watts and hours per day.',
    keywords: ['kwh', 'units', 'electricity consumption', 'appliance power', 'energy use', 'bijli units', 'unit calculation', 'load calculation'],
    inputs: [
      { id: 'list', label: 'Appliances (name, watts, hours/day[, qty])', type: 'textarea', maxLength: 10000, value: 'Ceiling fan, 75, 12, 3\nLED bulb, 9, 6, 6\nRefrigerator, 150, 10\nTV, 100, 4\nAC 1.5 ton, 1500, 6' },
      int('days', 'Days per month', 30, { min: 1, max: 31 }),
    ],
    compute({ list, days }) {
      const items = parseAppliances(list);
      const rows = items.map((a) => [a.name, a.w, a.h, a.q, round((a.w * a.h * a.q) / 1000, 3), round((a.w * a.h * a.q * days) / 1000, 2)]);
      const daily = sum(items.map((a) => (a.w * a.h * a.q) / 1000));
      return {
        rows: [
          { label: 'Monthly consumption', value: daily * days, unit: 'kWh (units)' },
          { label: 'Daily consumption', value: daily, unit: 'kWh' },
          { label: 'Yearly consumption', value: daily * 365, unit: 'kWh' },
          { label: 'Connected load', value: sum(items.map((a) => a.w * a.q)) / 1000, unit: 'kW' },
        ],
        table: { head: ['Appliance', 'Watts', 'Hours/day', 'Qty', 'kWh/day', 'kWh/month'], rows },
      };
    },
    formula: 'kWh = Watts × hours × quantity / 1000 (1 unit = 1 kWh)',
  },
  {
    id: 'electricity-cost', name: 'Electricity cost calculator', type: 'calc', group: 'Energy use and tariffs',
    desc: 'Running cost of an appliance per hour, day, month and year at your tariff per unit.',
    keywords: ['electricity cost', 'running cost', 'cost per unit', 'tariff', 'bijli bill', 'power cost', 'appliance cost'],
    inputs: [
      num('w', 'Power', 1500, { unit: 'W', gt: 0 }),
      num('h', 'Hours per day', 6, { gt: 0, max: 24 }),
      num('rate', 'Tariff', 8, { unit: '₹/kWh', min: 0 }),
      int('days', 'Days per month', 30, { min: 1, max: 31 }),
    ],
    compute({ w, h, rate, days }) {
      const kwhDay = (w * h) / 1000;
      return [
        { label: 'Monthly cost', value: kwhDay * days * rate, fmt: 'money' },
        { label: 'Per hour', value: (w / 1000) * rate, fmt: 'money' },
        { label: 'Per day', value: kwhDay * rate, fmt: 'money' },
        { label: 'Per year', value: kwhDay * 365 * rate, fmt: 'money' },
        { label: 'Monthly units', value: kwhDay * days, unit: 'kWh' },
      ];
    },
    formula: 'Cost = W × hours / 1000 × tariff',
  },
  {
    id: 'electricity-bill-estimator', name: 'Electricity bill estimator (slabs)', type: 'calc', group: 'Energy use and tariffs',
    desc: 'Estimate a telescopic slab-wise electricity bill from units consumed and the slab rates you enter.',
    keywords: ['electricity bill', 'bijli bill', 'slab rate', 'telescopic tariff', 'eb bill', 'tneb', 'msedcl', 'bescom', 'units bill'],
    inputs: [
      num('units', 'Units consumed', 350, { unit: 'kWh', min: 0 }),
      { id: 'slabs', label: 'Slabs (upper limit, ₹ per unit)', type: 'textarea', maxLength: 2000, value: '100, 0\n200, 2.35\n400, 4.7\nabove, 6.3', help: 'One slab per line; last line can be "above, rate"' },
      num('fixed', 'Fixed / meter charges', 50, { unit: '₹', min: 0 }),
      num('duty', 'Electricity duty / tax', 0, { unit: '%', min: 0, max: 100 }),
    ],
    compute({ units, slabs, fixed, duty }) {
      const sl = parseSlabs(slabs);
      const { total, rows } = slabCharge(units, sl);
      const tax = (total * duty) / 100;
      return {
        rows: [
          { label: 'Estimated bill', value: total + fixed + tax, fmt: 'money' },
          { label: 'Energy charges', value: total, fmt: 'money' },
          { label: 'Fixed charges', value: fixed, fmt: 'money' },
          { label: 'Duty / tax', value: tax, fmt: 'money' },
          { label: 'Average rate', value: units ? (total + fixed + tax) / units : 0, unit: '₹/unit' },
        ],
        table: { head: ['Slab (units)', 'Units', 'Rate', 'Amount'], rows },
      };
    },
    formula: 'Each slab charges only the units that fall inside it; the last slab rate applies to all remaining units.',
    note: 'Enter your DISCOM\'s current tariff; some tariffs charge all units at one rate once a limit is crossed.',
  },
  {
    id: 'motor-full-load-current', name: 'Motor full-load current', type: 'calc', group: 'Wiring and installation',
    desc: 'Full-load current of a single-phase or three-phase motor from kW/HP, voltage, efficiency and power factor.',
    keywords: ['motor current', 'flc', 'full load current', 'hp to amps', 'kw to amps', 'pump motor', 'induction motor'],
    inputs: [
      num('p', 'Motor output', 5, { gt: 0 }),
      sel('u', 'Unit', [['kw', 'kW'], ['hp', 'HP']], 'hp'),
      sel('ph', 'Supply', PHASE, '3'),
      num('v', 'Voltage', 415, { unit: 'V', gt: 0 }),
      num('eff', 'Efficiency', 85, { unit: '%', gt: 0, max: 100 }),
      num('pf', 'Power factor', 0.85, { gt: 0, max: 1 }),
    ],
    compute({ p, u, ph, v, eff, pf }) {
      const w = u === 'hp' ? p * 745.699872 : p * 1000;
      const input = w / (eff / 100);
      const i = input / ((ph === '3' ? SQRT3 : 1) * v * pf);
      return [
        { label: 'Full-load current', value: i, unit: 'A' },
        { label: 'Input power', value: input / 1000, unit: 'kW' },
        { label: 'Input kVA', value: input / pf / 1000, unit: 'kVA' },
        { label: 'Typical DOL starting current (6×)', value: 6 * i, unit: 'A' },
      ];
    },
    formula: 'I = P_out / (η × PF × V) single-phase; I = P_out / (√3 × V × η × PF) three-phase; 1 HP = 745.7 W',
  },
  {
    id: 'generator-sizing', name: 'Generator (DG set) sizing', type: 'calc', group: 'Power systems',
    desc: 'Generator kVA rating for running loads plus motor starting surge, power factor and safety margin.',
    keywords: ['generator size', 'dg set', 'kva', 'genset', 'diesel generator', 'backup generator', 'starting current'],
    inputs: [
      num('run', 'Total running load', 20, { unit: 'kW', gt: 0 }),
      num('motor', 'Largest motor', 5, { unit: 'kW', min: 0 }),
      num('mult', 'Motor starting multiplier', 3, { min: 1, max: 10, help: 'Starting kVA ÷ running kVA: DOL ≈ 6, star-delta ≈ 2–3, soft start ≈ 2' }),
      num('pf', 'Power factor', 0.8, { gt: 0, max: 1 }),
      num('margin', 'Safety margin', 25, { unit: '%', min: 0, max: 200 }),
    ],
    compute({ run, motor, mult, pf, margin }) {
      if (motor > run) fail('Largest motor cannot exceed the total running load');
      const peak = run + motor * (mult - 1);
      const kva = (peak / pf) * (1 + margin / 100);
      const ratings = [5, 7.5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 62.5, 75, 82.5, 100, 125, 160, 180, 200, 250, 320, 380, 400, 500, 600, 625, 750, 1000, 1250, 1500, 2000, 2500];
      const std = ratings.find((r) => r >= kva);
      return [
        { label: 'Required generator', value: kva, unit: 'kVA' },
        { label: 'Next common rating', value: std ? `${std} kVA` : `${Math.ceil(kva / 250) * 250} kVA or parallel sets` },
        { label: 'Peak load incl. starting', value: peak, unit: 'kW' },
        { label: 'Running load', value: run / pf, unit: 'kVA' },
      ];
    },
    formula: 'Peak kW = running kW + largest motor kW × (multiplier − 1)\nkVA = Peak / PF × (1 + margin)',
    note: 'Start the largest motor last. Ratings listed are common market sizes, not a standard.',
  },

  // ---------------- Digital logic ----------------
  {
    id: 'binary-hex-arithmetic', name: 'Binary / hex arithmetic', type: 'calc', group: 'Digital logic',
    desc: 'Add, subtract, multiply, divide, AND, OR, XOR and shift binary, octal, decimal or hex numbers of any size.',
    keywords: ['binary calculator', 'hex calculator', 'binary addition', 'hex addition', 'bitwise', 'and or xor', 'shift', 'octal'],
    inputs: [
      sel('base', 'Input base', [['2', 'Binary'], ['8', 'Octal'], ['10', 'Decimal'], ['16', 'Hexadecimal']], '2'),
      { id: 'a', label: 'A', type: 'text', value: '101101', maxLength: 300 },
      sel('op', 'Operation', [['+', 'A + B'], ['-', 'A − B'], ['*', 'A × B'], ['/', 'A ÷ B (integer)'], ['&', 'A AND B'], ['|', 'A OR B'], ['^', 'A XOR B'], ['<<', 'A << B'], ['>>', 'A >> B']], '+'),
      { id: 'b', label: 'B', type: 'text', value: '1011', maxLength: 300 },
    ],
    compute({ base, a, op, b }) {
      const bs = Number(base);
      const x = parseBig(a, bs, 'A');
      const y = parseBig(b, bs, 'B');
      let r;
      let rem = null;
      if ((op === '<<' || op === '>>') && (y < 0n || y > 4096n)) fail('Shift amount must be between 0 and 4096');
      switch (op) {
        case '+': r = x + y; break;
        case '-': r = x - y; break;
        case '*': r = x * y; break;
        case '/': if (y === 0n) fail('Cannot divide by zero'); r = x / y; rem = x % y; break;
        case '&': r = x & y; break;
        case '|': r = x | y; break;
        case '^': r = x ^ y; break;
        case '<<': r = x << y; break;
        default: r = x >> y;
      }
      return [
        { label: `Result (base ${bs})`, value: big(r, bs).toUpperCase() },
        { label: 'Binary', value: group4(big(r, 2)) },
        { label: 'Octal', value: big(r, 8) },
        { label: 'Decimal', value: big(r, 10) },
        { label: 'Hexadecimal', value: big(r, 16).toUpperCase() },
        rem != null && { label: 'Remainder', value: big(rem, bs).toUpperCase() },
      ];
    },
    formula: 'Exact arbitrary-precision integer arithmetic (BigInt). Bitwise ops on negatives use infinite two\'s complement.',
  },
  
  {
    id: 'logic-gate-truth-table', name: 'Logic gate truth tables', type: 'calc', group: 'Digital logic',
    desc: 'Truth tables of AND, OR, NAND, NOR, XOR, XNOR (and NOT/buffer) gates for 1 to 4 inputs.',
    keywords: ['logic gates', 'truth table', 'and gate', 'or gate', 'nand', 'nor', 'xor', 'xnor', 'not gate', 'digital electronics'],
    inputs: [sel('n', 'Inputs', [['1', '1 (NOT / buffer)'], ['2', '2'], ['3', '3'], ['4', '4']], '2')],
    compute({ n }) {
      const k = Number(n);
      const names = ['A', 'B', 'C', 'D'].slice(0, k);
      const rows = [];
      for (let i = 0; i < 2 ** k; i++) {
        const bits = names.map((_, j) => (i >> (k - 1 - j)) & 1);
        const ones = sum(bits);
        if (k === 1) rows.push([bits[0], 1 - bits[0], bits[0]]);
        else {
          const and = ones === k ? 1 : 0;
          const or = ones > 0 ? 1 : 0;
          const xor = ones % 2;
          rows.push([...bits, and, or, 1 - and, 1 - or, xor, 1 - xor]);
        }
      }
      return {
        rows: [{ label: 'Gates', value: k === 1 ? 'NOT, buffer' : 'AND, OR, NAND, NOR, XOR, XNOR' }],
        table: { head: k === 1 ? ['A', 'NOT A', 'Buffer'] : [...names, 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'], rows },
      };
    },
    formula: 'AND = 1 only if all inputs are 1; OR = 1 if any input is 1; XOR = 1 for an odd number of 1s; NAND/NOR/XNOR invert them.',
  },
  {
    id: 'boolean-truth-table', name: 'Truth table generator', type: 'calc', group: 'Digital logic',
    desc: 'Truth table, minterms and maxterms for any Boolean expression such as A\'B + C(A xor B).',
    keywords: ['truth table generator', 'boolean expression', 'logic expression', 'minterms', 'maxterms', 'sop', 'pos', 'boolean algebra'],
    inputs: [{ id: 'expr', label: 'Expression', type: 'text', value: "A'B + AC", maxLength: 300, help: "NOT: ' ! ~ ; AND: · & * or juxtaposition; OR: + |; XOR: ^; words AND OR NOT XOR NAND NOR XNOR" }],
    compute({ expr }) {
      const { vars, rows, minterms } = truthTable(expr);
      const maxterms = rows.map((_, i) => i).filter((i) => !minterms.includes(i));
      return {
        rows: [
          { label: 'Minterms Σm', value: minterms.length ? minterms.join(', ') : 'none (always 0)' },
          { label: 'Maxterms ΠM', value: maxterms.length ? maxterms.join(', ') : 'none (always 1)' },
          { label: 'Variables', value: vars.length ? vars.join(', ') : 'none (constant)' },
          { label: 'True rows', value: minterms.length, fmt: 'int' },
        ],
        table: { head: ['#', ...vars, 'Out'], rows: rows.map((r, i) => [i, ...r]) },
      };
    },
    formula: 'Precedence: NOT > AND > XOR > OR. The first variable (alphabetical) is the most significant bit.',
  },
  {
    id: 'boolean-simplifier', name: 'Boolean simplifier (K-map)', type: 'calc', group: 'Digital logic',
    desc: "Minimise a Boolean expression or minterm list to its simplest SOP and POS forms using Quine–McCluskey, with a K-map.",
    keywords: ['boolean simplifier', 'k map', 'karnaugh map', 'quine mccluskey', 'logic minimization', 'sop', 'pos', 'minterms', "don't care"],
    inputs: [
      sel('mode', 'Input', [['expr', 'Expression'], ['terms', 'Minterms (Σm)']], 'expr'),
      { id: 'expr', label: 'Expression', type: 'text', value: "A'B'C + A'BC + AB'C + ABC + ABC'", maxLength: 300 },
      int('n', 'Variables (minterm mode)', 4, { min: 1, max: MAX_VARS }),
      { id: 'mins', label: 'Minterms', type: 'text', value: '0, 1, 2, 5, 6, 7, 8, 9, 10, 14', maxLength: 2000 },
      { id: 'dcs', label: "Don't-cares", type: 'text', value: '', maxLength: 2000 },
    ],
    compute({ mode, expr, n, mins, dcs }) {
      let vars;
      let on;
      let dc = [];
      if (mode === 'expr') {
        const t = truthTable(expr);
        if (!t.vars.length) return [{ label: 'Simplified', value: t.minterms.length ? '1' : '0' }];
        ({ vars } = t);
        on = t.minterms;
      } else {
        vars = 'ABCDEFGH'.slice(0, n).split('');
        on = parseTerms(mins, n, 'Minterms');
        dc = parseTerms(dcs, n, "Don't-cares");
        if (on.some((x) => dc.includes(x))) fail("A term cannot be both a minterm and a don't-care");
      }
      const r = simplify(on, dc, vars);
      const out = {
        rows: [
          { label: 'Minimal SOP', value: r.sop },
          { label: 'Minimal POS', value: r.pos },
          { label: 'Prime implicants', value: r.primes.join(', ') || '—' },
          { label: 'Essential prime implicants', value: r.essential.join(', ') || '—' },
          { label: 'Minterms', value: `Σm(${on.join(', ')})${dc.length ? ` + d(${dc.join(', ')})` : ''}` },
        ],
      };
      if (vars.length >= 2 && vars.length <= 4) out.table = { ...kmap(on, dc, vars), caption: 'Karnaugh map (Gray-code order)' };
      return out;
    },
    formula: 'Quine–McCluskey: combine terms differing in one bit to find prime implicants, pick essential ones, then the smallest cover.',
    note: "Notation: A' = NOT A; juxtaposition = AND; + = OR.",
  },
  // ---------------- Machines ----------------
  {
    id: 'synchronous-speed-frequency', name: 'Synchronous speed and frequency (f = PN/120)', type: 'calc', group: 'Electrical machines',
    desc: 'Solve f = PN/120 for synchronous speed, supply frequency or number of poles of an AC machine, with a speed table by pole count.',
    keywords: ['synchronous speed', 'ns = 120f/p', 'f = pn/120', 'number of poles', 'alternator frequency', 'motor rpm', 'rpm from poles', 'eee', 'theraja', 'btech', 'gate ee'],
    inputs: [
      sel('solve', 'Solve for', [['n', 'Synchronous speed Ns'], ['f', 'Frequency f'], ['p', 'Number of poles P']], 'n'),
      num('f', 'Frequency', 50, { unit: 'Hz', gt: 0, max: 1e6 }),
      int('p', 'Number of poles', 4, { min: 2, max: 1000 }),
      num('n', 'Speed', 1500, { unit: 'rpm', gt: 0, max: 1e7 }),
    ],
    compute({ solve, f, p, n }) {
      if (solve !== 'p' && p % 2) fail('Number of poles must be even');
      const rows = [];
      let freq = f;
      if (solve === 'n') rows.push({ label: 'Synchronous speed Ns', value: (120 * f) / p, unit: 'rpm' });
      else if (solve === 'f') {
        freq = (p * n) / 120;
        rows.push({ label: 'Frequency f', value: freq, unit: 'Hz' });
      } else {
        const P = (120 * f) / n;
        const even = Math.max(2, 2 * Math.round(P / 2));
        rows.push({ label: 'Number of poles P', value: P, hint: Math.abs(P - even) < 1e-9 ? 'exact' : `nearest even: ${even} (Ns = ${round((120 * f) / even, 2)} rpm)` });
      }
      rows.push({ label: 'Synchronous speed (rad/s)', value: solve === 'n' ? (4 * Math.PI * f) / p : (TAU * (solve === 'f' ? n : (120 * f) / ((120 * f) / n))) / 60, unit: 'rad/s' });
      return {
        rows,
        table: { head: ['Poles', `Ns at ${round(freq, 3)} Hz (rpm)`], rows: [2, 4, 6, 8, 10, 12, 16, 24].map((P) => [P, round((120 * freq) / P, 2)]) },
      };
    },
    formula: 'Ns = 120·f / P   (rpm)\nf = P·N / 120;  P = 120·f / N',
  },
  {
    id: 'induction-motor-slip', name: 'Induction motor slip, torque and efficiency', type: 'calc', group: 'Electrical machines',
    desc: 'Synchronous speed, slip, rotor frequency, air-gap power, rotor copper loss, torque, shaft power and efficiency of a 3-phase induction motor.',
    keywords: ['induction motor', 'slip', 'rotor frequency', 'rotor copper loss', 'air gap power', 'power flow', 'gross torque', 'shaft torque', 'motor efficiency', 'theraja', 'eee', 'gate ee'],
    inputs: [
      num('f', 'Supply frequency', 50, { unit: 'Hz', gt: 0, max: 1000 }),
      int('p', 'Number of poles', 6, { min: 2, max: 200 }),
      num('nr', 'Rotor speed', 975, { unit: 'rpm', gt: 0, max: 1e6 }),
      num('pin', 'Stator input power', 40, { unit: 'kW', gt: 0, max: 1e6 }),
      num('ls', 'Stator losses (Cu + iron)', 1, { unit: 'kW', min: 0, max: 1e6 }),
      num('lm', 'Friction and windage losses', 2, { unit: 'kW', min: 0, max: 1e6 }),
    ],
    compute({ f, p, nr, pin, ls, lm }) {
      if (p % 2) fail('Number of poles must be even');
      const ns = (120 * f) / p;
      if (nr >= ns) fail(`Rotor speed must be below synchronous speed (${round(ns, 2)} rpm) for motoring`);
      const s = (ns - nr) / ns;
      const pag = pin - ls;
      if (pag <= 0) fail('Stator losses must be less than the input power');
      const pm = (1 - s) * pag;
      const shaft = pm - lm;
      if (shaft < 0) fail('Friction and windage losses exceed the gross mechanical power');
      const wS = (TAU * ns) / 60;
      const wR = (TAU * nr) / 60;
      return [
        { label: 'Slip', value: s * 100, fmt: 'pct', hint: `s = ${round(s, 5)}` },
        { label: 'Synchronous speed Ns', value: ns, unit: 'rpm' },
        { label: 'Rotor current frequency', value: s * f, unit: 'Hz' },
        { label: 'Air-gap (rotor input) power', value: pag, unit: 'kW' },
        { label: 'Rotor copper loss (s·Pag)', value: s * pag, unit: 'kW' },
        { label: 'Gross mechanical power', value: pm, unit: 'kW' },
        { label: 'Shaft output power', value: shaft, unit: 'kW', hint: `${round(shaft / 0.746, 2)} hp` },
        { label: 'Gross (electromagnetic) torque', value: (pag * 1000) / wS, unit: 'N·m' },
        { label: 'Shaft torque', value: (shaft * 1000) / wR, unit: 'N·m' },
        { label: 'Efficiency', value: (100 * shaft) / pin, fmt: 'pct' },
      ];
    },
    formula: 'Ns = 120f/P; s = (Ns − Nr)/Ns; fr = s·f\nPag = Pin − stator losses; rotor Cu loss = s·Pag; Pm = (1 − s)·Pag\nT = Pag/ωs = Pm/ωr; η = (Pm − friction & windage)/Pin',
  },
  {
    id: 'dc-machine-emf', name: 'DC machine EMF, back EMF, speed and torque', type: 'calc', group: 'Electrical machines',
    desc: 'Generated EMF E = PφZN/60A of a DC generator or motor, back EMF, speed and armature torque for lap or wave winding.',
    keywords: ['dc generator emf', 'emf equation', 'back emf', 'dc motor speed', 'armature torque', 'pφzn/60a', 'lap winding', 'wave winding', 'eb = v - iara', 'theraja', 'eee'],
    inputs: [
      sel('mode', 'Calculate', [['emf', 'EMF from speed'], ['gen', 'Generator: EMF & speed from terminal voltage'], ['motor', 'Motor: back EMF, speed & torque']], 'emf'),
      int('p', 'Number of poles P', 4, { min: 2, max: 200 }),
      num('phi', 'Flux per pole φ', 7, { unit: 'mWb', gt: 0, max: 1e6 }),
      int('z', 'Total armature conductors Z', 1020, { min: 1, max: 1e7 }),
      sel('wind', 'Winding', [['lap', 'Lap (A = P)'], ['wave', 'Wave (A = 2)']], 'wave'),
      num('n', 'Speed N (EMF mode)', 1500, { unit: 'rpm', min: 0, max: 1e6 }),
      num('v', 'Terminal voltage V', 220, { unit: 'V', min: 0, max: 1e6 }),
      num('ia', 'Armature current Ia', 20, { unit: 'A', min: 0, max: 1e6 }),
      num('ra', 'Armature resistance Ra', 0.5, { unit: 'Ω', min: 0, max: 1e6 }),
    ],
    compute({ mode, p, phi, z, wind, n, v, ia, ra }) {
      if (p % 2) fail('Number of poles must be even');
      const A = wind === 'lap' ? p : 2;
      const k = (p * z) / (60 * A);
      const fl = phi / 1000;
      const torque = (p * z * fl * ia) / (TAU * A);
      if (mode === 'emf') {
        const e = k * fl * n;
        return [
          { label: 'Generated EMF E', value: e, unit: 'V' },
          { label: 'Parallel paths A', value: A, fmt: 'int' },
          { label: `Torque at Ia = ${ia} A`, value: torque, unit: 'N·m' },
          { label: 'Electrical power E·Ia', value: (e * ia) / 1000, unit: 'kW' },
        ];
      }
      const e = mode === 'gen' ? v + ia * ra : v - ia * ra;
      if (e <= 0) fail('Armature drop Ia·Ra must be less than the supply voltage');
      const speed = e / (k * fl);
      return [
        { label: mode === 'gen' ? 'Generated EMF Eg = V + IaRa' : 'Back EMF Eb = V − IaRa', value: e, unit: 'V' },
        { label: 'Speed N', value: speed, unit: 'rpm' },
        { label: 'Armature torque Ta', value: torque, unit: 'N·m', hint: 'Ta = PφZIa / (2πA) ≈ 0.159·φZIa·P/A' },
        { label: mode === 'gen' ? 'Power developed Eg·Ia' : 'Mechanical power developed Eb·Ia', value: (e * ia) / 1000, unit: 'kW' },
        { label: 'Armature copper loss Ia²Ra', value: ia * ia * ra, unit: 'W' },
        { label: 'Parallel paths A', value: A, fmt: 'int' },
      ];
    },
    formula: 'E = P·φ·Z·N / (60·A), A = P (lap) or 2 (wave)\nGenerator: Eg = V + IaRa; motor: Eb = V − IaRa\nTa = P·φ·Z·Ia / (2πA)',
    note: 'Brush drop and armature reaction are neglected; Ia is the armature (not line) current.',
  },
  {
    id: 'transformer-efficiency', name: 'Transformer efficiency and maximum efficiency', type: 'calc', group: 'Electrical machines',
    desc: 'Transformer efficiency at any load and power factor from iron and full-load copper losses, plus load and value of maximum efficiency.',
    keywords: ['transformer efficiency', 'maximum efficiency', 'iron loss', 'copper loss', 'core loss', 'half load efficiency', 'kva', 'theraja', 'eee', 'gate ee', 'polytechnic'],
    inputs: [
      num('s', 'Rating', 150, { unit: 'kVA', gt: 0, max: 1e7 }),
      num('pi', 'Iron (core) loss', 1400, { unit: 'W', min: 0, max: 1e9 }),
      num('pcu', 'Full-load copper loss', 1600, { unit: 'W', min: 0, max: 1e9 }),
      num('pf', 'Power factor', 0.8, { gt: 0, max: 1 }),
      num('x', 'Load (fraction of full load)', 1, { gt: 0, max: 10, help: '0.5 = half load, 1 = full load' }),
    ],
    compute({ s, pi, pcu, pf, x }) {
      const eff = (k) => { const out = k * s * 1000 * pf; return (100 * out) / (out + pi + k * k * pcu); };
      const xm = pcu ? Math.sqrt(pi / pcu) : null;
      return {
        rows: [
          { label: 'Efficiency', value: eff(x), fmt: 'pct' },
          { label: 'Output power', value: x * s * pf, unit: 'kW' },
          { label: 'Copper loss at this load', value: x * x * pcu, unit: 'W' },
          { label: 'Total losses', value: pi + x * x * pcu, unit: 'W' },
          xm == null ? null : { label: 'Max efficiency at load', value: xm * 100, fmt: 'pct', hint: `${round(xm * s, 2)} kVA (where Cu loss = iron loss)` },
          xm == null || xm === 0 ? null : { label: 'Maximum efficiency', value: eff(xm), fmt: 'pct' },
        ],
        table: { head: ['Load', 'Output kW', 'Cu loss W', 'Efficiency %'], rows: [0.25, 0.5, 0.75, 1, 1.25].map((k) => [`${k * 100}%`, round(k * s * pf, 3), round(k * k * pcu, 2), round(eff(k), 3)]) },
      };
    },
    formula: 'η = x·S·cosφ / (x·S·cosφ + Pi + x²·Pcu)\nMax efficiency when x²·Pcu = Pi → x = √(Pi / Pcu)',
  },
  {
    id: 'transformer-voltage-regulation', name: 'Transformer voltage regulation', type: 'calc', group: 'Electrical machines',
    desc: 'Voltage regulation of a transformer at lagging, leading or unity power factor from per-unit resistance and reactance.',
    keywords: ['voltage regulation', 'transformer regulation', 'percentage resistance', 'percentage reactance', 'per unit impedance', 'zero regulation', 'lagging pf', 'leading pf', 'theraja', 'eee'],
    inputs: [
      num('er', 'Resistance drop εr', 2, { unit: '%', min: 0, max: 100 }),
      num('ex', 'Reactance drop εx', 4, { unit: '%', min: 0, max: 100 }),
      num('pf', 'Power factor', 0.8, { min: 0, max: 1 }),
      sel('kind', 'Power factor type', [['lag', 'Lagging'], ['lead', 'Leading']], 'lag'),
      num('x', 'Load (fraction of full load)', 1, { min: 0, max: 10 }),
      num('v2', 'Rated secondary voltage', 230, { unit: 'V', gt: 0, max: 1e7 }),
    ],
    compute({ er, ex, pf, kind, x, v2 }) {
      const sgn = kind === 'lag' ? 1 : -1;
      const sin = Math.sqrt(1 - pf * pf);
      const r = (x * er) / 100;
      const xx = (x * ex) / 100;
      const exact = Math.hypot(pf + r, sin + sgn * xx) - 1;
      const approx = r * pf + sgn * xx * sin;
      const z = Math.hypot(er, ex);
      return [
        { label: 'Regulation (exact)', value: exact * 100, fmt: 'pct' },
        { label: 'Regulation (approx. εr cosφ ± εx sinφ)', value: approx * 100, fmt: 'pct' },
        { label: 'No-load secondary voltage', value: v2 * (1 + exact), unit: 'V' },
        { label: 'Per-unit impedance εz', value: z, fmt: 'pct' },
        { label: 'Power factor for zero regulation', value: z ? ex / z : 1, fmt: 4, hint: 'leading' },
        { label: 'Power factor for maximum regulation', value: z ? er / z : 1, fmt: 4, hint: `lagging, regulation ≈ ${round(x * z, 3)}%` },
      ];
    },
    formula: 'Exact: VR = √((cosφ + εr)² + (sinφ ± εx)²) − 1 (+ lagging, − leading)\nApprox: VR ≈ εr·cosφ ± εx·sinφ',
  },
  {
    id: 'alternator-emf', name: 'Alternator EMF, pitch and distribution factor', type: 'calc', group: 'Electrical machines',
    desc: 'Frequency, pitch factor, distribution factor and phase/line EMF of a 3-phase alternator from poles, slots, conductors and flux.',
    keywords: ['alternator emf', 'synchronous generator', 'pitch factor', 'coil span factor', 'distribution factor', 'breadth factor', 'winding factor', '4.44 f phi t', 'short pitch', 'theraja', 'eee'],
    inputs: [
      int('p', 'Number of poles', 16, { min: 2, max: 500 }),
      num('n', 'Speed', 375, { unit: 'rpm', gt: 0, max: 1e5 }),
      int('slots', 'Number of slots', 144, { min: 1, max: 10000 }),
      int('cps', 'Conductors per slot', 10, { min: 1, max: 10000 }),
      int('span', 'Coil span (in slots)', 9, { min: 1, max: 10000, help: 'Full pitch = slots / poles' }),
      int('ph', 'Phases', 3, { min: 1, max: 12 }),
      num('phi', 'Flux per pole', 0.03, { unit: 'Wb', gt: 0, max: 1000 }),
      sel('conn', 'Connection', [['star', 'Star (Y)'], ['delta', 'Delta (Δ)']], 'star'),
    ],
    compute({ p, n, slots, cps, span, ph, phi, conn }) {
      if (p % 2) fail('Number of poles must be even');
      const pole = slots / p;
      const m = slots / (p * ph);
      if (m < 1) fail('Need at least one slot per pole per phase');
      if (span > 2 * pole) fail(`Coil span cannot exceed two pole pitches (${round(2 * pole, 2)} slots)`);
      const f = (p * n) / 120;
      const beta = (180 * p) / slots;
      const alpha = 180 * (1 - span / pole);
      const r = Math.PI / 180;
      const kp = Math.abs(Math.cos((alpha / 2) * r));
      const kd = Math.abs(Math.sin((m * beta * r) / 2) / (m * Math.sin((beta * r) / 2)));
      const turns = (slots * cps) / (2 * ph);
      const eph = 4.44 * f * phi * turns * kp * kd;
      return [
        { label: 'Phase EMF', value: eph, unit: 'V' },
        { label: 'Line EMF', value: conn === 'star' ? SQRT3 * eph : eph, unit: 'V' },
        { label: 'Frequency', value: f, unit: 'Hz' },
        { label: 'Pitch factor Kp', value: kp, fmt: 4, hint: `short-pitch angle α = ${round(alpha, 3)}°` },
        { label: 'Distribution factor Kd', value: kd, fmt: 4, hint: `slot angle β = ${round(beta, 3)}°, m = ${round(m, 3)}` },
        { label: 'Winding factor Kw', value: kp * kd, fmt: 4 },
        { label: 'Turns per phase', value: turns },
        { label: 'Pole pitch', value: pole, unit: 'slots' },
      ];
    },
    formula: 'f = PN/120; β = 180°·P / slots; m = slots/(P·phases)\nKp = cos(α/2), α = 180°·(1 − span/pole pitch)\nKd = sin(mβ/2) / (m·sin(β/2))\nEph = 4.44·f·φ·T·Kp·Kd, T = slots × conductors per slot / (2 × phases)',
    note: 'Uses the textbook constant 4.44 (exact π√2 = 4.443) and a sinusoidal flux distribution.',
  },
  // ---------------- Electronics ----------------
  {
    id: 'rectifier-calculator', name: 'Rectifier calculator (half-wave, centre-tap, bridge)', type: 'calc', group: 'Analog electronics',
    desc: 'DC and RMS output, ripple factor, efficiency, PIV and capacitor-filter ripple of half-wave, centre-tapped and bridge rectifiers.',
    keywords: ['rectifier', 'half wave rectifier', 'full wave rectifier', 'bridge rectifier', 'centre tap', 'center tap', 'ripple factor', 'piv', 'peak inverse voltage', 'rectification efficiency', 'capacitor filter', 'tuf', 'ece', 'class 12'],
    inputs: [
      sel('type', 'Rectifier', [['half', 'Half-wave'], ['centre', 'Full-wave centre-tap'], ['bridge', 'Full-wave bridge']], 'bridge'),
      sel('vtype', 'Secondary voltage given as', [['rms', 'RMS'], ['peak', 'Peak (Vm)']], 'rms'),
      num('v', 'Secondary voltage (each half for centre-tap)', 12, { unit: 'V', gt: 0, max: 1e6 }),
      num('vd', 'Diode forward drop', 0.7, { unit: 'V', min: 0, max: 100, help: '0 for ideal diodes' }),
      num('rl', 'Load resistance', 1000, { unit: 'Ω', gt: 0, max: 1e12 }),
      num('f', 'Supply frequency', 50, { unit: 'Hz', gt: 0, max: 1e9 }),
      num('c', 'Filter capacitor (0 = none)', 1000, { unit: 'µF', min: 0, max: 1e9 }),
    ],
    compute({ type, vtype, v, vd, rl, f, c }) {
      const vsp = vtype === 'rms' ? v * Math.SQRT2 : v;
      const vm = vsp - (type === 'bridge' ? 2 : 1) * vd;
      if (vm <= 0) fail('Peak voltage must exceed the diode drops');
      const half = type === 'half';
      const fr = (half ? 1 : 2) * f;
      const vdc = half ? vm / Math.PI : (2 * vm) / Math.PI;
      const vrms = half ? vm / 2 : vm / Math.SQRT2;
      const piv = half ? vsp : type === 'centre' ? 2 * vsp - vd : vsp - vd;
      const rows = [];
      if (c > 0) {
        const C = c * 1e-6;
        const vdcF = vm / (1 + 1 / (2 * fr * rl * C));
        rows.push(
          { label: 'DC output with capacitor filter', value: vdcF, unit: 'V' },
          { label: 'Ripple voltage (peak-to-peak)', value: vdcF / (fr * rl * C), unit: 'V' },
          { label: 'Ripple factor with filter', value: 1 / (2 * SQRT3 * fr * C * rl), fmt: 5 },
        );
      }
      rows.push(
        { label: c > 0 ? 'DC output without filter' : 'DC output voltage Vdc', value: vdc, unit: 'V' },
        { label: 'Peak output Vm', value: vm, unit: 'V' },
        { label: 'RMS output voltage', value: vrms, unit: 'V' },
        { label: 'DC load current', value: (vdc / rl) * 1000, unit: 'mA' },
        { label: 'Ripple factor (no filter)', value: Math.sqrt((vrms / vdc) ** 2 - 1), fmt: 4 },
        { label: 'Rectification efficiency', value: (100 * vdc * vdc) / (vrms * vrms), fmt: 'pct' },
        { label: 'Peak inverse voltage (PIV)', value: piv, unit: 'V' },
        { label: 'Ripple frequency', value: fr, unit: 'Hz' },
        { label: 'Transformer utilisation factor', value: half ? 0.287 : type === 'centre' ? 0.693 : 0.812, fmt: 3 },
      );
      return rows;
    },
    formula: 'Half-wave: Vdc = Vm/π, Vrms = Vm/2, γ = 1.21, η = 40.6%, PIV = Vm\nFull-wave: Vdc = 2Vm/π, Vrms = Vm/√2, γ = 0.482, η = 81.2%, PIV = 2Vm (centre-tap) or Vm (bridge)\nC filter: Vr(p-p) = Idc/(fr·C), γ = 1/(2√3·fr·C·RL)',
    note: 'Efficiency assumes zero diode and transformer resistance; filter values use the small-ripple approximation.',
  },
  {
    id: 'bjt-biasing', name: 'BJT biasing (fixed and voltage-divider bias)', type: 'calc', group: 'Analog electronics',
    desc: 'Q-point (IB, IC, VCE), operating region, DC load line and stability factor of fixed-bias and voltage-divider-bias BJT circuits.',
    keywords: ['bjt biasing', 'transistor biasing', 'q point', 'operating point', 'fixed bias', 'voltage divider bias', 'potential divider bias', 'dc load line', 'stability factor', 'ib ic vce', 'boylestad', 'ece', 'btech'],
    inputs: [
      sel('mode', 'Bias circuit', [['divider', 'Voltage-divider bias'], ['fixed', 'Fixed (base resistor) bias']], 'divider'),
      num('vcc', 'Supply VCC', 22, { unit: 'V', gt: 0, max: 1e4 }),
      kohm('rb', 'Base resistor RB (fixed bias)', 240),
      kohm('r1', 'R1 (VCC to base)', 39),
      kohm('r2', 'R2 (base to ground)', 3.9),
      kohm('rc', 'Collector resistor RC', 10, { gt: undefined, min: 0 }),
      kohm('re', 'Emitter resistor RE', 1.5, { gt: undefined, min: 0 }),
      num('beta', 'Current gain β (hFE)', 140, { gt: 0, max: 1e5 }),
      num('vbe', 'VBE', 0.7, { unit: 'V', min: 0, max: 5 }),
    ],
    compute({ mode, vcc, rb, r1, r2, rc, re, beta, vbe }) {
      const vth = mode === 'fixed' ? vcc : (vcc * r2) / (r1 + r2);
      const rth = mode === 'fixed' ? rb : (r1 * r2) / (r1 + r2);
      const ib = Math.max(0, (vth - vbe) / (rth + (beta + 1) * re));
      const ic = beta * ib;
      const ie = ib + ic;
      const vce = vcc - ic * rc - ie * re;
      const icsat = rc + re > 0 ? vcc / (rc + re) : Infinity;
      const region = ib === 0 ? 'Cut-off' : vce < 0.2 ? 'Saturation' : 'Active (amplifier)';
      const S = (1 + beta) / (1 + (beta * re) / (re + rth));
      return [
        { label: 'Operating region', value: region },
        { label: 'Base current IB', value: ib * 1000, unit: 'µA' },
        { label: 'Collector current IC (Q-point)', value: ic, unit: 'mA' },
        { label: 'Collector-emitter VCE (Q-point)', value: vce, unit: 'V', hint: vce < 0.2 ? 'transistor saturates; active-region formulas no longer hold' : '' },
        { label: 'Emitter current IE', value: ie, unit: 'mA' },
        { label: 'Base voltage VB', value: vbe * (ib > 0 ? 1 : 0) + ie * re, unit: 'V' },
        { label: 'Collector voltage VC', value: vcc - ic * rc, unit: 'V' },
        mode === 'divider' ? { label: 'Thevenin VBB / RBB', value: `${round(vth, 4)} V / ${round(rth, 4)} kΩ` } : null,
        { label: 'Load line: IC(sat) ≈ VCC/(RC+RE)', value: fin(icsat, (v) => round(v, 4)), unit: 'mA' },
        { label: 'Load line: VCE(cut-off) = VCC', value: vcc, unit: 'V' },
        { label: 'Stability factor S(ICO)', value: S, fmt: 3, hint: 'ideal = 1; fixed bias = 1 + β' },
      ];
    },
    formula: 'Fixed: IB = (VCC − VBE)/(RB + (β+1)RE)\nDivider: VBB = VCC·R2/(R1+R2), RBB = R1‖R2, IB = (VBB − VBE)/(RBB + (β+1)RE)\nIC = β·IB; VCE = VCC − IC·RC − IE·RE; S = (1+β)/(1 + β·RE/(RE + RBB))',
    note: 'Exact (Thevenin) analysis with IE = (β+1)IB; resistances in kΩ give currents in mA.',
  },
  {
    id: 'mosfet-drain-current', name: 'MOSFET drain current (square law)', type: 'calc', group: 'Analog electronics',
    desc: 'Operating region, drain current, overdrive voltage, transconductance and output resistance of an enhancement n-MOSFET.',
    keywords: ['mosfet', 'drain current', 'square law', 'saturation region', 'triode region', 'ohmic region', 'threshold voltage', 'vth', 'transconductance gm', 'channel length modulation', 'enhancement mosfet', 'ece', 'sedra smith', 'gate ec'],
    inputs: [
      sel('conv', 'Equation form', [['k', 'ID = K(VGS − VT)²'], ['kn', 'ID = ½·kn(VGS − VT)², kn = µnCox·W/L']], 'k'),
      num('k', 'K or kn', 0.3, { unit: 'mA/V²', gt: 0, max: 1e6 }),
      num('vt', 'Threshold voltage VT', 3, { unit: 'V', min: -100, max: 100 }),
      num('vgs', 'VGS', 8, { unit: 'V', min: -1000, max: 1000 }),
      num('vds', 'VDS', 10, { unit: 'V', min: 0, max: 1e4 }),
      num('lambda', 'Channel-length modulation λ', 0, { unit: '1/V', min: 0, max: 10 }),
    ],
    compute({ conv, k, vt, vgs, vds, lambda }) {
      const K = conv === 'k' ? k : k / 2;
      const vov = vgs - vt;
      if (vov <= 0) {
        return [
          { label: 'Region', value: 'Cut-off (VGS ≤ VT)' },
          { label: 'Drain current ID', value: 0, unit: 'mA' },
          { label: 'Overdrive VGS − VT', value: vov, unit: 'V' },
        ];
      }
      const sat = vds >= vov;
      const id = sat ? K * vov * vov * (1 + lambda * vds) : K * (2 * vov * vds - vds * vds);
      return [
        { label: 'Region', value: sat ? 'Saturation (VDS ≥ VGS − VT)' : 'Triode / ohmic (VDS < VGS − VT)' },
        { label: 'Drain current ID', value: id, unit: 'mA' },
        { label: 'Overdrive VGS − VT', value: vov, unit: 'V' },
        { label: 'VDS(sat)', value: vov, unit: 'V' },
        sat ? { label: 'Transconductance gm', value: 2 * K * vov * (1 + lambda * vds), unit: 'mA/V' } : { label: 'Channel resistance rDS (small VDS)', value: 1000 / (2 * K * vov), unit: 'Ω' },
        sat ? { label: 'Output resistance ro = 1/(λ·ID)', value: lambda ? fin(1 / (lambda * id), (v) => round(v, 4)) : INF, unit: 'kΩ' } : null,
      ];
    },
    formula: 'Saturation: ID = K(VGS − VT)²(1 + λVDS)\nTriode: ID = K[2(VGS − VT)VDS − VDS²]\nK = ½·µnCox·W/L; gm = 2K(VGS − VT)',
    note: 'For a p-MOSFET use magnitudes |VGS|, |VT|, |VDS|.',
  },
  {
    id: 'decibel-gain-calculator', name: 'Decibel gain / loss and dBm converter', type: 'calc', group: 'Analog electronics',
    desc: 'Convert power or voltage ratios to dB and back, dBm ↔ watts, and volts ↔ dBV / dBu for amplifier gain and attenuation.',
    keywords: ['decibel', 'db gain', 'db loss', 'power gain db', 'voltage gain db', 'dbm to watts', 'watts to dbm', 'dbw', 'dbv', 'dbu', 'attenuation', '3 db', 'amplifier gain', 'ece'],
    inputs: [
      sel('mode', 'Convert', [
        ['p', 'Power ratio P₂/P₁ → dB'], ['v', 'Voltage/current ratio V₂/V₁ → dB'], ['db', 'dB → power & voltage ratio'],
        ['dbm', 'dBm → watts'], ['w', 'Watts → dBm / dBW'], ['dbv', 'dBV → volts'], ['dbu', 'dBu → volts'], ['volts', 'Volts (RMS) → dBV / dBu'],
      ], 'p'),
      num('x', 'Value (P₂, V₂, dB, dBm, W or V)', 100, { min: -1e6, max: 1e15 }),
      num('ref', 'Reference P₁ or V₁ (ratio modes)', 1, { gt: 0, max: 1e15 }),
    ],
    compute({ mode, x, ref }) {
      const pos = (label) => { if (x <= 0) fail(`${label} must be greater than zero`); };
      switch (mode) {
        case 'p': pos('Power'); return [{ label: 'Power gain', value: dB10(x / ref), unit: 'dB' }, { label: 'Power ratio', value: x / ref }, { label: 'Equivalent voltage ratio (same impedance)', value: Math.sqrt(x / ref) }];
        case 'v': pos('Voltage'); return [{ label: 'Voltage gain', value: dB20(x / ref), unit: 'dB' }, { label: 'Voltage ratio', value: x / ref }, { label: 'Equivalent power ratio (same impedance)', value: (x / ref) ** 2 }];
        case 'db': return [{ label: 'Power ratio', value: 10 ** (x / 10) }, { label: 'Voltage / current ratio', value: 10 ** (x / 20) }, { label: x >= 0 ? 'Gain' : 'Loss', value: Math.abs(x), unit: 'dB' }];
        case 'dbm': return [{ label: 'Power', value: eng(1e-3 * 10 ** (x / 10), 'W') }, { label: 'Power (W)', value: 1e-3 * 10 ** (x / 10), fmt: 'sci' }, { label: 'dBW', value: x - 30 }, { label: 'RMS voltage into 50 Ω', value: eng(Math.sqrt(50e-3 * 10 ** (x / 10)), 'V') }];
        case 'w': pos('Power'); return [{ label: 'dBm', value: dB10(x / 1e-3) }, { label: 'dBW', value: dB10(x) }, { label: 'RMS voltage into 50 Ω', value: eng(Math.sqrt(50 * x), 'V') }];
        case 'dbv': return [{ label: 'Voltage (RMS)', value: eng(10 ** (x / 20), 'V') }, { label: 'Voltage (V)', value: 10 ** (x / 20), fmt: 'sci' }, { label: 'dBu', value: x - dB20(DBU_REF) }];
        case 'dbu': return [{ label: 'Voltage (RMS)', value: eng(DBU_REF * 10 ** (x / 20), 'V') }, { label: 'Voltage (V)', value: DBU_REF * 10 ** (x / 20), fmt: 'sci' }, { label: 'dBV', value: x + dB20(DBU_REF) }];
        default: pos('Voltage'); return [{ label: 'dBV (re 1 V)', value: dB20(x) }, { label: 'dBu (re 0.7746 V)', value: dB20(x / DBU_REF) }, { label: 'dBmV', value: dB20(x / 1e-3) }, { label: 'dBµV', value: dB20(x / 1e-6) }];
      }
    },
    formula: 'Power: dB = 10·log₁₀(P₂/P₁); voltage/current: dB = 20·log₁₀(V₂/V₁)\ndBm = 10·log₁₀(P / 1 mW); dBV re 1 V; dBu re 0.7746 V (1 mW in 600 Ω)',
  },
  {
    id: 'adc-dac-resolution', name: 'ADC / DAC resolution, step size and SQNR', type: 'calc', group: 'Communication systems',
    desc: 'Step size (LSB), levels, quantisation noise, SQNR and dynamic range of an n-bit ADC or DAC, plus the code for an input voltage.',
    keywords: ['adc resolution', 'dac resolution', 'step size', 'lsb', 'quantization noise', 'quantisation error', 'sqnr', '6.02n + 1.76', 'bits', 'analog to digital', 'digital to analog', 'ece', 'microprocessor'],
    inputs: [
      int('bits', 'Resolution', 8, { unit: 'bits', min: 1, max: 32 }),
      num('vfs', 'Full-scale / reference voltage', 5, { unit: 'V', gt: 0, max: 1e6 }),
      sel('conv', 'Step definition', [['2n', 'VFS / 2ⁿ (ADC)'], ['2n1', 'VFS / (2ⁿ − 1) (DAC, full scale at all ones)']], '2n'),
      num('vin', 'Analog input to convert', 3.3, { unit: 'V', min: 0, max: 1e6 }),
      int('code', 'Digital code for DAC output', 100, { min: 0, max: 4294967295 }),
    ],
    compute({ bits, vfs, conv, vin, code }) {
      const levels = 2 ** bits;
      const q = vfs / (conv === '2n' ? levels : levels - 1);
      if (code > levels - 1) fail(`Code must be at most ${levels - 1} for ${bits} bits`);
      const raw = Math.floor(vin / q + 1e-9);
      const adc = Math.min(levels - 1, raw);
      return [
        { label: 'Step size (1 LSB)', value: eng(q, 'V') },
        { label: 'Step size (V)', value: q, fmt: 'sci' },
        { label: 'Quantisation levels', value: levels, fmt: 'int' },
        { label: 'Resolution (% of full scale)', value: (100 * q) / vfs, fmt: 'pct' },
        { label: 'Max quantisation error (±½ LSB)', value: eng(q / 2, 'V') },
        { label: 'RMS quantisation noise (q/√12)', value: eng(q / Math.sqrt(12), 'V') },
        { label: 'SQNR (full-scale sine)', value: 6.02 * bits + 1.76, unit: 'dB' },
        { label: 'Dynamic range 20·log(2ⁿ)', value: dB20(levels), unit: 'dB' },
        { label: `ADC code for ${vin} V`, value: `${adc} = ${adc.toString(2).padStart(bits, '0')}₂`, hint: raw > levels - 1 ? 'input above full scale: clipped' : '' },
        { label: `DAC output for code ${code}`, value: code * q, unit: 'V' },
      ];
    },
    formula: 'Step q = VFS / 2ⁿ (or VFS/(2ⁿ − 1)); levels = 2ⁿ\nQuantisation noise = q/√12; SQNR = 6.02·n + 1.76 dB\nCode = ⌊Vin / q⌋; DAC Vout = code × q',
  },
  {
    id: 'nyquist-aliasing', name: 'Nyquist rate and aliasing frequency', type: 'calc', group: 'Communication systems',
    desc: 'Nyquist sampling rate and interval for a signal, and the aliased (folded) frequency of each component at a chosen sampling rate.',
    keywords: ['nyquist rate', 'nyquist frequency', 'sampling theorem', 'aliasing', 'alias frequency', 'folding frequency', 'sampling rate', 'fs > 2fm', 'signals and systems', 'dsp', 'ece', 'gate ec'],
    inputs: [
      { id: 'list', label: 'Signal frequencies (Hz)', type: 'textarea', value: '1k, 3k, 7k', maxLength: 5000, help: 'Comma separated; k and M prefixes allowed' },
      num('fs', 'Sampling rate fs', 10000, { unit: 'Hz', gt: 0, max: 1e15 }),
    ],
    compute({ list, fs }) {
      const fsList = parseSIList(list, { label: 'Signal frequencies' });
      if (fsList.length > 200) fail('Enter at most 200 frequencies');
      if (fsList.some((x) => x < 0)) fail('Frequencies cannot be negative');
      const fmax = Math.max(...fsList);
      const alias = (f) => Math.abs(f - fs * Math.round(f / fs));
      const n = fsList.filter((f) => f > fs / 2).length;
      return {
        rows: [
          { label: 'Nyquist rate (2·fmax)', value: eng(2 * fmax, 'Hz') },
          { label: 'Nyquist interval 1/(2·fmax)', value: fmax ? eng(1 / (2 * fmax), 's') : INF },
          { label: 'Folding frequency fs/2', value: eng(fs / 2, 'Hz') },
          { label: 'Components aliased', value: n, fmt: 'int', hint: n ? 'increase fs or add an anti-aliasing filter' : 'fs satisfies the sampling theorem' },
        ],
        table: { head: ['Signal (Hz)', 'Appears at (Hz)', 'Status'], rows: fsList.map((f) => [f, sig(alias(f)), f < fs / 2 ? 'OK' : f === fs / 2 ? 'at Nyquist limit' : 'aliased']) },
      };
    },
    formula: 'Nyquist rate = 2·fmax; a tone at f sampled at fs appears at |f − k·fs| (nearest integer k), folded into 0 … fs/2',
  },
  {
    id: 'rlc-q-factor-bandwidth', name: 'Resonance Q factor and bandwidth', type: 'calc', group: 'AC circuit analysis',
    desc: 'Resonant frequency, quality factor, bandwidth and half-power frequencies of a series or parallel RLC circuit.',
    keywords: ['q factor', 'quality factor', 'bandwidth', 'half power frequency', 'selectivity', 'series resonance', 'parallel resonance', 'rlc resonance', 'voltage magnification', 'f1 f2', 'theraja', 'class 12' , 'Series LCR resonance, Q factor and bandwidth', 'lcr resonance q factor', 'lcr circuit', 'sharpness of resonance', 'alternating current', 'class 12 physics', 'ncert', 'cbse', 'jee', 'neet'],
    inputs: [
      sel('conn', 'Circuit', [['series', 'Series RLC'], ['parallel', 'Parallel RLC (R ‖ L ‖ C)']], 'series'),
      num('r', 'Resistance R', 10, { unit: 'Ω', gt: 0, max: 1e12 }),
      num('l', 'Inductance L', 200, { unit: 'mH', gt: 0, max: 1e9 }),
      num('c', 'Capacitance C', 40, { unit: 'µF', gt: 0, max: 1e9 }),
    ],
    compute({ conn, r, l, c }) {
      const L = l * 1e-3;
      const C = c * 1e-6;
      const f0 = 1 / (TAU * Math.sqrt(L * C));
      const q = conn === 'series' ? Math.sqrt(L / C) / r : r * Math.sqrt(C / L);
      const bw = f0 / q;
      const k = Math.sqrt(1 + 1 / (4 * q * q));
      return [
        { label: 'Quality factor Q', value: q, fmt: 4 },
        { label: 'Resonant frequency f₀', value: f0, unit: 'Hz' },
        { label: 'Bandwidth (f₂ − f₁)', value: bw, unit: 'Hz' },
        { label: 'Lower half-power frequency f₁', value: f0 * (k - 1 / (2 * q)), unit: 'Hz' },
        { label: 'Upper half-power frequency f₂', value: f0 * (k + 1 / (2 * q)), unit: 'Hz' },
        { label: 'Characteristic impedance √(L/C)', value: Math.sqrt(L / C), unit: 'Ω' },
        { label: 'Damping ratio ζ = 1/(2Q)', value: 1 / (2 * q), fmt: 4 },
      ];
    },
    formula: 'f₀ = 1/(2π√LC)\nSeries: Q = (1/R)√(L/C), BW = R/(2πL)\nParallel: Q = R√(C/L), BW = 1/(2πRC)\nf₁,₂ = f₀[√(1 + 1/4Q²) ∓ 1/2Q]',
  },
  {
    id: 'pcb-trace-width', name: 'PCB trace width (IPC-2221)', type: 'calc', group: 'Components and PCB design',
    desc: 'Minimum PCB track width for a current and temperature rise (IPC-2221, outer or inner layer) with trace resistance, voltage drop and loss.',
    keywords: ['pcb trace width', 'track width', 'ipc 2221', 'ipc-2152', 'trace current', 'copper thickness', 'oz copper', 'trace resistance', 'pcb design', 'mil'],
    inputs: [
      num('i', 'Current', 1, { unit: 'A', gt: 0, max: 1000 }),
      num('dt', 'Allowed temperature rise', 10, { unit: '°C', gt: 0, max: 500 }),
      num('oz', 'Copper weight', 1, { unit: 'oz/ft²', gt: 0, max: 20, help: '1 oz = 35 µm (1.378 mil)' }),
      sel('layer', 'Layer', [['ext', 'External (outer)'], ['int', 'Internal (inner)']], 'ext'),
      num('len', 'Trace length', 50, { unit: 'mm', min: 0, max: 1e6 }),
      num('ta', 'Ambient temperature', 25, { unit: '°C', min: -100, max: 300 }),
    ],
    compute({ i, dt, oz, layer, len, ta }) {
      const k = layer === 'ext' ? 0.048 : 0.024;
      const area = (i / (k * dt ** 0.44)) ** (1 / 0.725);
      const tMil = oz * 1.378;
      const wMil = area / tMil;
      const wMm = wMil * 0.0254;
      const r = (rhoAt('cu', ta + dt) * (len / 1000)) / (wMm * 1e-3 * tMil * 0.0254e-3);
      return [
        { label: 'Minimum trace width', value: wMm, unit: 'mm', fmt: 3 },
        { label: 'Width', value: wMil, unit: 'mil', fmt: 2 },
        { label: 'Cross-section area', value: area, unit: 'mil²', fmt: 2 },
        { label: 'Copper thickness', value: oz * 35, unit: 'µm' },
        { label: 'Trace resistance', value: r * 1000, unit: 'mΩ' },
        { label: 'Voltage drop', value: i * r * 1000, unit: 'mV' },
        { label: 'Power loss', value: i * i * r * 1000, unit: 'mW' },
      ];
    },
    formula: 'I = k·ΔT^0.44·A^0.725 (A in mil², k = 0.048 outer, 0.024 inner)\nWidth = A / (1.378 mil × oz); R = ρ·L/(w·t), ρ(Cu) at ambient + rise',
    note: 'IPC-2221 curve fit, valid to about 35 A, 400 mil width and 10–100 °C rise; IPC-2152 is less conservative for inner layers.',
  },
  {
    id: 'thevenin-norton-conversion', name: 'Thevenin ↔ Norton source transformation', type: 'calc', group: 'DC circuit analysis',
    desc: 'Convert a Thevenin voltage source with series resistance to an equivalent Norton current source (or back), with load current and power.',
    keywords: ['thevenin', 'norton', 'source transformation', 'source conversion', 'equivalent circuit', 'thevenin to norton', 'norton to thevenin', 'network theorems', 'circuit theory', 'eee', 'btech'],
    inputs: [
      sel('mode', 'Convert', [['t2n', 'Thevenin (V, R) → Norton'], ['n2t', 'Norton (I, R) → Thevenin']], 't2n'),
      num('v', 'Thevenin voltage Vth', 10, { unit: 'V', min: -1e9, max: 1e9 }),
      num('i', 'Norton current In', 2, { unit: 'A', min: -1e9, max: 1e9 }),
      num('r', 'Source resistance R', 5, { unit: 'Ω', gt: 0, max: 1e12 }),
      num('rl', 'Load resistance (optional)', '', { unit: 'Ω', min: 0, max: 1e12, optional: true }),
    ],
    compute({ mode, v, i, r, rl }) {
      const vth = mode === 't2n' ? v : i * r;
      const rows = [mode === 't2n' ? { label: 'Norton current In = Vth/R', value: vth / r, unit: 'A' } : { label: 'Thevenin voltage Vth = In·R', value: vth, unit: 'V' }];
      rows.push({ label: mode === 't2n' ? 'Norton resistance (parallel)' : 'Thevenin resistance (series)', value: r, unit: 'Ω' });
      if (rl != null) {
        const il = vth / (r + rl);
        rows.push({ label: 'Load current', value: il, unit: 'A' }, { label: 'Load voltage', value: il * rl, unit: 'V' }, { label: 'Load power', value: il * il * rl, unit: 'W' });
      }
      return rows;
    },
    formula: 'In = Vth / R; Vth = In × R; same R (series for Thevenin, parallel for Norton)\nIL = Vth / (R + RL)',
  },
  {
    id: 'maximum-power-transfer', name: 'Maximum power transfer theorem', type: 'calc', group: 'DC circuit analysis',
    desc: 'Load power and efficiency for any load on a Thevenin source, the maximum transferable power (RL = Rth) and a power-versus-load table.',
    keywords: ['maximum power transfer', 'max power theorem', 'rl = rth', 'load matching', 'impedance matching', 'thevenin', 'network theorem', 'eee', 'btech', 'class 12'],
    inputs: [
      num('vth', 'Thevenin voltage', 12, { unit: 'V', gt: 0, max: 1e9 }),
      num('rth', 'Thevenin resistance', 4, { unit: 'Ω', gt: 0, max: 1e12 }),
      num('rl', 'Load resistance', 2, { unit: 'Ω', min: 0, max: 1e12 }),
    ],
    compute({ vth, rth, rl }) {
      const p = (R) => (vth * vth * R) / (rth + R) ** 2;
      const pmax = (vth * vth) / (4 * rth);
      return {
        rows: [
          { label: 'Maximum power (RL = Rth)', value: pmax, unit: 'W' },
          { label: 'Power in given load', value: p(rl), unit: 'W', hint: `${round((100 * p(rl)) / pmax, 2)}% of maximum` },
          { label: 'Efficiency at given load', value: (100 * rl) / (rth + rl), fmt: 'pct' },
          { label: 'Load current', value: vth / (rth + rl), unit: 'A' },
          { label: 'Efficiency at maximum power', value: 50, fmt: 'pct' },
        ],
        table: { head: ['RL / Rth', 'RL (Ω)', 'Power (W)', 'Efficiency %'], rows: [0.25, 0.5, 1, 2, 4].map((k) => [k, sig(k * rth), sig(p(k * rth)), round((100 * k) / (1 + k), 2)]) },
      };
    },
    formula: 'P = Vth²·RL / (Rth + RL)²; maximum when RL = Rth: Pmax = Vth² / (4·Rth)\n(AC: ZL = Zth*, the complex conjugate)',
  },
  // ---------------- Communication ----------------
  {
    id: 'am-modulation-index', name: 'AM modulation index, power and efficiency', type: 'calc', group: 'Communication systems',
    desc: 'Modulation index, total and sideband power, transmission efficiency, bandwidth and sideband frequencies of an AM (DSB-FC) signal.',
    keywords: ['amplitude modulation', 'am', 'modulation index', 'depth of modulation', 'sideband power', 'total power', 'transmission efficiency', 'vmax vmin', 'dsb', 'ssb', 'kennedy', 'communication', 'ece'],
    inputs: [
      sel('mode', 'Modulation index from', [['amp', 'Carrier & message amplitudes'], ['env', 'Envelope Vmax & Vmin']], 'amp'),
      num('ec', 'Carrier amplitude Ec', 10, { unit: 'V', gt: 0, max: 1e9 }),
      num('em', 'Message amplitude Em', 7.5, { unit: 'V', min: 0, max: 1e9 }),
      num('vmax', 'Envelope Vmax', 17.5, { unit: 'V', gt: 0, max: 1e9 }),
      num('vmin', 'Envelope Vmin', 2.5, { unit: 'V', min: 0, max: 1e9 }),
      num('pc', 'Carrier power', 400, { unit: 'W', gt: 0, max: 1e12 }),
      num('fc', 'Carrier frequency', 1000, { unit: 'kHz', gt: 0, max: 1e9 }),
      num('fm', 'Message frequency', 5, { unit: 'kHz', gt: 0, max: 1e9 }),
    ],
    compute({ mode, ec, em, vmax, vmin, pc, fc, fm }) {
      if (mode === 'env' && vmin > vmax) fail('Vmin cannot exceed Vmax');
      if (fm >= fc) fail('Message frequency must be below the carrier frequency');
      const m = mode === 'amp' ? em / ec : (vmax - vmin) / (vmax + vmin);
      const pt = pc * (1 + (m * m) / 2);
      const psb = (pc * m * m) / 4;
      return [
        { label: 'Modulation index m', value: m, fmt: 4, hint: m > 1 ? 'over-modulated: envelope distortion' : `${round(m * 100, 2)}% modulation` },
        { label: 'Total power Pt = Pc(1 + m²/2)', value: pt, unit: 'W' },
        { label: 'Power in each sideband', value: psb, unit: 'W' },
        { label: 'Total sideband power', value: 2 * psb, unit: 'W' },
        { label: 'Transmission efficiency', value: (100 * m * m) / (2 + m * m), fmt: 'pct' },
        { label: 'Current ratio It / Ic', value: Math.sqrt(1 + (m * m) / 2), fmt: 4 },
        { label: 'Bandwidth 2fm', value: 2 * fm, unit: 'kHz' },
        { label: 'Upper / lower sideband', value: `${round(fc + fm, 6)} / ${round(fc - fm, 6)} kHz` },
        { label: 'Power saving with DSB-SC', value: (100 * pc) / pt, fmt: 'pct' },
        { label: 'Power saving with SSB-SC', value: (100 * (pc + psb)) / pt, fmt: 'pct' },
      ];
    },
    formula: 'm = Em/Ec = (Vmax − Vmin)/(Vmax + Vmin)\nPt = Pc(1 + m²/2); each sideband Pc·m²/4; η = m²/(2 + m²)\nBW = 2fm; It = Ic√(1 + m²/2)',
  },
  {
    id: 'fm-modulation-carson', name: "FM modulation index and Carson's rule bandwidth", type: 'calc', group: 'Communication systems',
    desc: "Modulation index, Carson's rule bandwidth, Bessel-function sideband amplitudes and significant sidebands of a tone-modulated FM signal.",
    keywords: ['frequency modulation', 'fm', 'modulation index', 'frequency deviation', 'carson rule', 'fm bandwidth', 'bessel function', 'sidebands', 'narrowband fm', 'wideband fm', 'nbfm', 'wbfm', 'communication', 'ece'],
    inputs: [
      num('df', 'Peak frequency deviation Δf', 75, { unit: 'kHz', gt: 0, max: 1e9 }),
      num('fm', 'Modulating frequency fm', 15, { unit: 'kHz', gt: 0, max: 1e9 }),
    ],
    compute({ df, fm }) {
      const b = df / fm;
      const rows = [
        { label: 'Modulation index β = Δf/fm', value: b, fmt: 4, hint: b < 0.3 ? 'narrowband FM' : 'wideband FM' },
        { label: "Carson's rule bandwidth 2(Δf + fm)", value: 2 * (df + fm), unit: 'kHz' },
      ];
      if (b > 100) return { rows, note: 'Bessel sideband table shown for β ≤ 100 only.' };
      const N = Math.ceil(b + 10);
      const J = Array.from({ length: N + 1 }, (_, n) => besselJ(n, b));
      let last = 0;
      J.forEach((j, n) => { if (n && Math.abs(j) >= 0.01) last = n; });
      rows.push(
        { label: 'Significant sideband pairs (|Jn| ≥ 0.01)', value: last, fmt: 'int' },
        { label: 'Bandwidth by 1% rule (2·n·fm)', value: 2 * last * fm, unit: 'kHz' },
        { label: 'Carrier amplitude J₀(β)', value: J[0], fmt: 4 },
      );
      return {
        rows,
        table: { head: ['n', 'Jn(β)', 'Power in pair (% of total)'], rows: J.slice(0, Math.min(N, last + 3) + 1).map((j, n) => [n, round(j, 4), round((n ? 2 : 1) * j * j * 100, 3)]) },
      };
    },
    formula: 'β = Δf / fm; Carson BW ≈ 2(Δf + fm) = 2fm(β + 1)\nSideband n has amplitude Jn(β)·Ec at fc ± n·fm',
  },
  {
    id: 'channel-capacity-shannon', name: 'Shannon channel capacity and Nyquist bit rate', type: 'calc', group: 'Communication systems',
    desc: 'Shannon–Hartley capacity of a noisy channel, Nyquist noiseless bit rate for M signal levels, and levels needed to reach capacity.',
    keywords: ['shannon capacity', 'channel capacity', 'shannon hartley', 'nyquist bit rate', 'signal levels', 'snr', 'bandwidth', 'data rate', 'bits per second', 'forouzan', 'computer networks', 'information theory', 'ece', 'cse'],
    inputs: [
      num('b', 'Bandwidth', 3000, { unit: 'Hz', gt: 0, max: 1e15 }),
      sel('snrType', 'SNR given as', [['db', 'dB'], ['ratio', 'Power ratio']], 'db'),
      num('snr', 'Signal-to-noise ratio', 35, { min: -1000, max: 1e12 }),
      int('m', 'Signal levels M (Nyquist)', 2, { min: 2, max: 1e9 }),
    ],
    compute({ b, snrType, snr, m }) {
      if (snrType === 'ratio' && snr < 0) fail('SNR as a power ratio cannot be negative');
      const s = snrType === 'db' ? 10 ** (snr / 10) : snr;
      const c = b * Math.log2(1 + s);
      return [
        { label: 'Shannon capacity C', value: eng(c, 'bit/s') },
        { label: 'Capacity (bit/s)', value: c, fmt: 0 },
        { label: 'Spectral efficiency C/B', value: Math.log2(1 + s), unit: 'bit/s/Hz' },
        { label: `Nyquist bit rate (M = ${m})`, value: eng(2 * b * Math.log2(m), 'bit/s') },
        { label: 'Levels needed to reach capacity', value: Math.sqrt(1 + s), fmt: 2 },
        { label: 'SNR', value: snrType === 'db' ? s : dB10(s), unit: snrType === 'db' ? '(ratio)' : 'dB' },
      ];
    },
    formula: 'Shannon: C = B·log₂(1 + SNR)\nNyquist (noiseless): R = 2B·log₂M\nSNR(dB) = 10·log₁₀(SNR)',
  },
  {
    id: 'link-budget-fspl', name: 'Free-space path loss and link budget (Friis)', type: 'calc', group: 'Antennas and transmission lines',
    desc: 'Free-space path loss and received power from transmit power, antenna gains, distance, frequency and losses, with fade margin.',
    keywords: ['free space path loss', 'fspl', 'link budget', 'friis transmission', 'received power', 'fade margin', 'antenna gain', 'dbi', 'wireless range', 'microwave link', 'satellite', 'ece'],
    inputs: [
      num('f', 'Frequency', 2400, { unit: 'MHz', gt: 0, max: 1e7 }),
      num('d', 'Distance', 1, { unit: 'km', gt: 0, max: 1e9 }),
      num('pt', 'Transmit power', 20, { unit: 'dBm', min: -300, max: 300 }),
      num('gt', 'Transmit antenna gain', 2, { unit: 'dBi', min: -100, max: 100 }),
      num('gr', 'Receive antenna gain', 2, { unit: 'dBi', min: -100, max: 100 }),
      num('loss', 'Other losses (cables, connectors)', 3, { unit: 'dB', min: 0, max: 1000 }),
      num('sens', 'Receiver sensitivity (optional)', -90, { unit: 'dBm', min: -400, max: 300, optional: true }),
    ],
    compute({ f, d, pt, gt, gr, loss, sens }) {
      const lambda = C_LIGHT / (f * 1e6);
      const fspl = dB20((4 * Math.PI * d * 1000) / lambda);
      const pr = pt + gt + gr - fspl - loss;
      return [
        { label: 'Received power', value: pr, unit: 'dBm', hint: eng(1e-3 * 10 ** (pr / 10), 'W') },
        { label: 'Free-space path loss', value: fspl, unit: 'dB' },
        { label: 'EIRP', value: pt + gt, unit: 'dBm' },
        sens == null ? null : { label: 'Fade margin', value: pr - sens, unit: 'dB', hint: pr >= sens ? 'link closes' : 'below sensitivity' },
        { label: 'Wavelength', value: eng(lambda, 'm') },
      ];
    },
    formula: 'FSPL = 20·log₁₀(4πd/λ) = 20·log₁₀(d km) + 20·log₁₀(f MHz) + 32.45 dB\nPr = Pt + Gt + Gr − FSPL − losses (Friis)',
    note: 'Free-space (line-of-sight) propagation; ground reflection, rain and obstructions add further loss.',
  },
  {
    id: 'noise-figure-cascade', name: 'Cascaded noise figure (Friis) and kTB noise', type: 'calc', group: 'Communication systems',
    desc: "Overall noise figure, noise temperature and gain of cascaded amplifier stages by Friis' formula, with thermal noise power kTB.",
    keywords: ['noise figure', 'friis formula', 'cascade noise figure', 'noise factor', 'noise temperature', 'ktb', 'thermal noise', '-174 dbm', 'lna', 'receiver sensitivity', 'ece', 'communication'],
    inputs: [
      { id: 'stages', label: 'Stages: gain dB, noise figure dB (one per line)', type: 'textarea', value: '15, 1.5\n10, 6\n20, 10', maxLength: 3000 },
      num('b', 'Bandwidth', 1e6, { unit: 'Hz', gt: 0, max: 1e15 }),
      num('t0', 'Reference temperature', 290, { unit: 'K', gt: 0, max: 1e6 }),
    ],
    compute({ stages, b, t0 }) {
      const lines = String(stages).split(/\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) fail('Enter at least one stage as "gain dB, NF dB"');
      if (lines.length > 50) fail('Enter at most 50 stages');
      const st = lines.map((l, i) => {
        const p = l.split(/[,;\s]+/).filter(Boolean).map(Number);
        if (p.length !== 2 || p.some((x) => !Number.isFinite(x))) fail(`Line ${i + 1}: enter "gain dB, noise figure dB"`);
        if (p[1] < 0) fail(`Line ${i + 1}: noise figure cannot be negative`);
        if (Math.abs(p[0]) > 300 || p[1] > 300) fail(`Line ${i + 1}: values must be within ±300 dB`);
        return { g: p[0], nf: p[1] };
      });
      let F = 0;
      let G = 1;
      const rows = st.map((s, i) => {
        F += (10 ** (s.nf / 10) - (i ? 1 : 0)) / G;
        G *= 10 ** (s.g / 10);
        return [i + 1, s.g, s.nf, round(dB10(F), 4), round(dB10(G), 4), round(t0 * (F - 1), 2)];
      });
      const n0 = K_BOLTZ * t0 * b;
      return {
        rows: [
          { label: 'Overall noise figure', value: dB10(F), unit: 'dB' },
          { label: 'Noise factor F', value: F, fmt: 4 },
          { label: 'Equivalent noise temperature Te', value: t0 * (F - 1), unit: 'K' },
          { label: 'Total gain', value: dB10(G), unit: 'dB' },
          { label: 'Input noise power kTB', value: dB10(n0 / 1e-3), unit: 'dBm', hint: eng(n0, 'W') },
          { label: 'Output noise power kTB·F·G', value: dB10((n0 * F * G) / 1e-3), unit: 'dBm' },
        ],
        table: { head: ['Stage', 'Gain dB', 'NF dB', 'Cumulative NF dB', 'Cumulative gain dB', 'Te so far K'], rows },
      };
    },
    formula: 'F = F₁ + (F₂ − 1)/G₁ + (F₃ − 1)/(G₁G₂) + … (linear ratios)\nTe = T₀(F − 1); N = k·T·B (−174 dBm/Hz at 290 K)',
  },
  {
    id: 'dipole-antenna-length', name: 'Dipole and monopole antenna length', type: 'calc', group: 'Antennas and transmission lines',
    desc: 'Wavelength and practical lengths of half-wave dipole, quarter-wave monopole (ground plane) and 5/8-wave antennas for a frequency.',
    keywords: ['antenna length', 'dipole length', 'half wave dipole', 'quarter wave', 'monopole', 'ground plane antenna', '5/8 wave', '468/f', 'ham radio', 'wavelength', 'ece'],
    inputs: [
      num('f', 'Frequency', 100, { unit: 'MHz', gt: 0, max: 1e6 }),
      num('k', 'Shortening (end-effect) factor', 0.95, { gt: 0, max: 1, help: 'Typical wire dipole 0.95; 1 for the theoretical length' }),
    ],
    compute({ f, k }) {
      const lam = C_LIGHT / (f * 1e6);
      const L = (x) => ({ value: k * lam * x, unit: 'm', hint: `${round((k * lam * x) / 0.3048, 3)} ft` });
      return [
        { label: 'Half-wave dipole (total)', ...L(0.5) },
        { label: 'Each dipole leg', ...L(0.25) },
        { label: 'Quarter-wave monopole', ...L(0.25) },
        { label: '5/8-wave vertical', ...L(0.625) },
        { label: 'Full-wave loop (perimeter)', value: 1.02 * lam, unit: 'm' },
        { label: 'Free-space wavelength λ', value: lam, unit: 'm' },
        { label: 'Theoretical λ/2', value: lam / 2, unit: 'm' },
      ];
    },
    formula: 'λ = c / f; dipole ≈ k·λ/2 (k ≈ 0.95 for end effect, i.e. 142.5/f MHz metres); monopole ≈ k·λ/4',
  },
  {
    id: 'skin-depth', name: 'Skin depth calculator', type: 'calc', group: 'Antennas and transmission lines',
    desc: 'Skin depth of AC current in copper, aluminium, silver, gold or any conductor at a frequency, with a table across frequencies.',
    keywords: ['skin depth', 'skin effect', 'penetration depth', 'ac resistance', 'litz wire', 'high frequency conductor', 'delta', 'emft', 'electromagnetics', 'ece'],
    inputs: [
      sel('mat', 'Conductor', [['cu', 'Copper'], ['al', 'Aluminium'], ['ag', 'Silver'], ['au', 'Gold'], ['custom', 'Custom resistivity']], 'cu'),
      num('rho', 'Resistivity (custom)', 9.71, { unit: 'µΩ·cm', gt: 0, max: 1e12, help: 'Iron ≈ 9.71, brass ≈ 6–7, stainless ≈ 70' }),
      num('mur', 'Relative permeability µr', 1, { gt: 0, max: 1e7 }),
      num('f', 'Frequency', 50, { unit: 'Hz', gt: 0, max: 1e15 }),
    ],
    compute({ mat, rho, mur, f }) {
      const r = (mat === 'custom' ? rho : SKIN_RHO[mat]) * 1e-8;
      const d = (fr) => Math.sqrt(r / (Math.PI * fr * MU0 * mur));
      return {
        rows: [
          { label: 'Skin depth δ', value: eng(d(f), 'm') },
          { label: 'Skin depth (mm)', value: d(f) * 1000, fmt: 'sci' },
          { label: 'Wire diameter fully used (≈ 2δ)', value: eng(2 * d(f), 'm') },
          { label: 'Resistivity used', value: r * 1e8, unit: 'µΩ·cm' },
        ],
        table: { head: ['Frequency', 'Skin depth'], rows: [50, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9].map((x) => [eng(x, 'Hz'), eng(d(x), 'm')]) },
      };
    },
    formula: 'δ = √(ρ / (π·f·µ₀·µr)); current density falls to 1/e (37%) at depth δ',
    note: 'Resistivities at 20 °C; good-conductor approximation (valid well below optical frequencies).',
  },
  {
    id: 'vswr-return-loss', name: 'VSWR, reflection coefficient and return loss', type: 'calc', group: 'Antennas and transmission lines',
    desc: 'Convert between VSWR, reflection coefficient |Γ|, return loss and mismatch loss, or compute them from load and line impedance.',
    keywords: ['vswr', 'swr', 'reflection coefficient', 'gamma', 'return loss', 'mismatch loss', 'standing wave ratio', 'impedance mismatch', 'transmission line', 'antenna matching', 'ece'],
    inputs: [
      sel('given', 'Given', [['vswr', 'VSWR'], ['gamma', '|Γ| reflection coefficient'], ['rl', 'Return loss (dB)'], ['z', 'Load & line impedance (resistive)']], 'vswr'),
      num('x', 'Value of VSWR, |Γ| or return loss', 2, { min: 0, max: 1e9 }),
      num('zl', 'Load impedance ZL', 75, { unit: 'Ω', min: 0, max: 1e12 }),
      num('z0', 'Line impedance Z₀', 50, { unit: 'Ω', gt: 0, max: 1e12 }),
    ],
    compute({ given, x, zl, z0 }) {
      let g;
      if (given === 'vswr') { if (x < 1) fail('VSWR must be at least 1'); g = (x - 1) / (x + 1); }
      else if (given === 'gamma') { if (x > 1) fail('|Γ| must be between 0 and 1 for a passive load'); g = x; }
      else if (given === 'rl') g = 10 ** (-x / 20);
      else g = Math.abs((zl - z0) / (zl + z0));
      const vswr = g < 1 ? (1 + g) / (1 - g) : Infinity;
      return [
        { label: 'VSWR', value: fin(vswr, (v) => round(v, 6)) },
        { label: 'Reflection coefficient |Γ|', value: g, fmt: 5 },
        { label: 'Return loss', value: g > 0 ? -dB20(g) : INF, unit: 'dB' },
        { label: 'Mismatch loss', value: g < 1 ? -dB10(1 - g * g) : INF, unit: 'dB' },
        { label: 'Reflected power', value: 100 * g * g, fmt: 'pct' },
        { label: 'Transmitted power', value: 100 * (1 - g * g), fmt: 'pct' },
        given === 'z' ? { label: 'Signed Γ = (ZL − Z₀)/(ZL + Z₀)', value: (zl - z0) / (zl + z0), fmt: 5 } : null,
      ];
    },
    formula: '|Γ| = (VSWR − 1)/(VSWR + 1) = |ZL − Z₀|/(ZL + Z₀)\nRL = −20·log₁₀|Γ|; mismatch loss = −10·log₁₀(1 − |Γ|²)',
  },
  {
    id: 'transmission-line-impedance', name: 'Coax and microstrip characteristic impedance', type: 'calc', group: 'Antennas and transmission lines',
    desc: 'Characteristic impedance of coaxial cable from conductor diameters, or of a PCB microstrip from trace width, height and εr (approximate).',
    keywords: ['characteristic impedance', 'coax impedance', 'coaxial cable', 'microstrip', '50 ohm trace', 'z0', 'hammerstad', 'ipc 2141', 'transmission line', 'rf pcb', 'fr4', 'velocity factor', 'ece'],
    inputs: [
      sel('type', 'Line', [['coax', 'Coaxial cable'], ['micro', 'Microstrip (PCB)']], 'coax'),
      num('er', 'Dielectric constant εr', 2.25, { min: 1, max: 1000, help: 'PE 2.25, PTFE 2.1, foam PE ≈ 1.5, FR-4 ≈ 4.4' }),
      num('d', 'Coax inner conductor diameter d', 0.81, { unit: 'mm', gt: 0, max: 1e5 }),
      num('D', 'Coax dielectric (shield inner) diameter D', 2.95, { unit: 'mm', gt: 0, max: 1e5 }),
      num('w', 'Microstrip trace width w', 3, { unit: 'mm', gt: 0, max: 1e4 }),
      num('h', 'Substrate height h', 1.6, { unit: 'mm', gt: 0, max: 1e4 }),
      num('t', 'Copper thickness t', 35, { unit: 'µm', min: 0, max: 1e4 }),
    ],
    compute({ type, er, d, D, w, h, t }) {
      if (type === 'coax') {
        if (D <= d) fail('Outer diameter D must be larger than inner diameter d');
        const ln = Math.log(D / d);
        return [
          { label: 'Characteristic impedance Z₀', value: (59.9585 / Math.sqrt(er)) * ln, unit: 'Ω' },
          { label: 'Capacitance', value: (2 * Math.PI * 8.8541878128e-12 * er) / ln * 1e12, unit: 'pF/m' },
          { label: 'Inductance', value: ((MU0 / (2 * Math.PI)) * ln) * 1e9, unit: 'nH/m' },
          { label: 'Velocity factor', value: 1 / Math.sqrt(er), fmt: 4 },
          { label: 'TE₁₁ cut-off (approx.)', value: eng((2 * C_LIGHT) / (Math.PI * (D + d) * 1e-3 * Math.sqrt(er)), 'Hz') },
        ];
      }
      const u = w / h;
      const eEff = (er + 1) / 2 + ((er - 1) / 2) * ((1 + 12 / u) ** -0.5 + (u < 1 ? 0.04 * (1 - u) ** 2 : 0));
      const z = u <= 1 ? (60 / Math.sqrt(eEff)) * Math.log(8 / u + u / 4) : (120 * Math.PI) / (Math.sqrt(eEff) * (u + 1.393 + 0.667 * Math.log(u + 1.444)));
      const arg = (5.98 * h) / (0.8 * w + t / 1000);
      return [
        { label: 'Characteristic impedance Z₀ (Hammerstad)', value: z, unit: 'Ω' },
        { label: 'Effective dielectric constant εeff', value: eEff, fmt: 4 },
        { label: 'Z₀ (IPC-2141, includes thickness)', value: arg > 1 ? (87 / Math.sqrt(er + 1.41)) * Math.log(arg) : '—', unit: arg > 1 ? 'Ω' : '' },
        { label: 'Velocity factor', value: 1 / Math.sqrt(eEff), fmt: 4 },
        { label: 'Delay', value: (Math.sqrt(eEff) / C_LIGHT) * 1e12 * 1e-3, unit: 'ps/mm' },
      ];
    },
    formula: 'Coax: Z₀ = (η₀/2π√εr)·ln(D/d) ≈ (60/√εr)·ln(D/d)\nMicrostrip (Hammerstad): w/h ≤ 1: Z₀ = (60/√εeff)·ln(8h/w + w/4h); w/h ≥ 1: Z₀ = 120π / [√εeff(w/h + 1.393 + 0.667·ln(w/h + 1.444))]',
    note: 'Quasi-static approximations (±1–2%); use a field solver for final RF designs.',
  },
  // ---------------- Control systems ----------------
  {
    id: 'second-order-response', name: 'Second-order system step response', type: 'calc', group: 'Control systems',
    desc: 'Rise time, peak time, settling time, percent overshoot and step-response table of a second-order system from ζ and ωn.',
    keywords: ['second order system', 'damping ratio', 'natural frequency', 'zeta', 'omega n', 'rise time', 'peak time', 'settling time', 'percent overshoot', 'maximum overshoot', 'time response', 'nise', 'nagrath gopal', 'control systems', 'gate ee', 'gate ec'],
    inputs: [
      sel('mode', 'Input', [['zw', 'ζ and ωn'], ['tf', 'Denominator s² + a·s + b']], 'zw'),
      num('zeta', 'Damping ratio ζ', 0.75, { min: 0, max: 100 }),
      num('wn', 'Natural frequency ωn', 10, { unit: 'rad/s', gt: 0, max: 1e6 }),
      num('a', 'Coefficient a', 15, { min: 0, max: 1e9 }),
      num('b', 'Coefficient b', 100, { gt: 0, max: 1e12 }),
    ],
    compute({ mode, zeta, wn, a, b }) {
      const z = mode === 'tf' ? a / (2 * Math.sqrt(b)) : zeta;
      const w = mode === 'tf' ? Math.sqrt(b) : wn;
      const under = z < 1;
      const wd = under ? w * Math.sqrt(1 - z * z) : 0;
      const kind = z === 0 ? 'Undamped' : under ? 'Underdamped' : z === 1 ? 'Critically damped' : 'Overdamped';
      const sigma = z * w;
      const r = Math.sqrt(Math.abs(z * z - 1)) * w;
      const poles = under ? `${sig(-sigma, 5)} ± j${sig(wd, 5)}` : `${sig(-sigma + r, 5)}, ${sig(-sigma - r, 5)}`;
      const tEnd = under ? Math.PI / wd : 15 / (z * w - Math.sqrt(z * z - 1) * w || w);
      const t10 = crossTime(z, w, 0.1, tEnd);
      const t90 = crossTime(z, w, 0.9, tEnd);
      const ts = settlingTime(z, w);
      const os = under ? 100 * Math.exp((-z * Math.PI) / Math.sqrt(1 - z * z)) : 0;
      const T = Number.isFinite(ts) && ts > 0 ? 1.25 * ts : 4 * Math.PI / w;
      return {
        rows: [
          { label: 'Percent overshoot %OS', value: os, fmt: 'pct' },
          { label: 'Response type', value: kind, hint: `ζ = ${sig(z, 5)}, ωn = ${sig(w, 6)} rad/s` },
          { label: 'Peak time Tp = π/ωd', value: under ? Math.PI / wd : INF, unit: 's' },
          { label: 'Rise time 0–100% (π − θ)/ωd', value: under ? (Math.PI - Math.acos(z)) / wd : '—', unit: under ? 's' : '' },
          { label: 'Rise time 10–90%', value: t90 - t10, unit: 's' },
          { label: 'Settling time 2% ≈ 4/(ζωn)', value: z > 0 ? 4 / sigma : INF, unit: 's' },
          { label: 'Settling time 5% ≈ 3/(ζωn)', value: z > 0 ? 3 / sigma : INF, unit: 's' },
          { label: 'Settling time 2% (exact)', value: fin(ts, (v) => sig(v)), unit: 's' },
          { label: 'Damped frequency ωd', value: wd, unit: 'rad/s' },
          { label: 'Closed-loop poles', value: poles },
        ],
        table: { head: ['t (s)', 'c(t)'], rows: Array.from({ length: 26 }, (_, i) => { const t = (T * i) / 25; return [sig(t, 4), round(stepResponse(z, w, t), 5)]; }) },
      };
    },
    formula: 'T(s) = ωn² / (s² + 2ζωn·s + ωn²); ωd = ωn√(1 − ζ²); θ = cos⁻¹ζ\n%OS = 100·e^(−ζπ/√(1−ζ²)); Tp = π/ωd; Tr = (π − θ)/ωd; Ts ≈ 4/(ζωn) (2%), 3/(ζωn) (5%)',
    note: 'Unit-step input; numerator ωn² (unity DC gain). The 10–90% rise time and exact settling time are computed numerically.',
  },
  {
    id: 'steady-state-error', name: 'Steady-state error and error constants', type: 'calc', group: 'Control systems',
    desc: 'System type, static error constants Kp, Kv, Ka and steady-state errors for step, ramp and parabolic inputs of a unity-feedback system.',
    keywords: ['steady state error', 'error constants', 'position error constant', 'velocity error constant', 'acceleration error constant', 'kp kv ka', 'system type', 'type 0 type 1 type 2', 'unity feedback', 'nise', 'control systems', 'gate ee'],
    inputs: [
      { id: 'num', label: 'Open-loop G(s) numerator', type: 'text', value: '500 (1 2)(1 5)(1 6)', maxLength: 300, help: 'Coefficients, highest power first; products like 120 (1 2) allowed' },
      { id: 'den', label: 'Open-loop G(s) denominator', type: 'text', value: '(1 0)(1 8)(1 10)(1 12)', maxLength: 300, help: '(1 0) = s; (1 3) = s + 3' },
      num('rs', 'Step input magnitude', 1, { min: 0, max: 1e9 }),
      num('rr', 'Ramp input slope', 1, { min: 0, max: 1e9 }),
      num('rp', 'Parabolic input magnitude (r = A·t²/2)', 1, { min: 0, max: 1e9 }),
    ],
    compute({ num: nt, den: dt, rs, rr, rp }) {
      const N = parsePoly(nt, 'Numerator');
      const D = parsePoly(dt, 'Denominator');
      if (N.length > D.length) fail('Numerator degree must not exceed denominator degree (proper G(s))');
      const zeros = (p) => { let k = 0; while (k < p.length - 1 && p[p.length - 1 - k] === 0) k++; return k; };
      const zn = zeros(N);
      const zd = zeros(D);
      const type = zd - zn;
      const k0 = N[N.length - 1 - zn] / D[D.length - 1 - zd];
      const K = (k) => (k < type ? Infinity : k === type ? k0 : 0);
      const err = (r, k, step) => { if (!r) return 0; const v = step ? 1 + k : k; return !Number.isFinite(k) ? 0 : v === 0 ? Infinity : r / v; };
      const cl = routh(polyAdd(D, N));
      const stable = cl.rhp === 0 && cl.jw === 0 && cl.origin === 0;
      const show = (x) => fin(x, (v) => sig(v));
      return {
        rows: [
          { label: 'System type', value: type < 0 ? `${type} (zeros at origin)` : `Type ${type}`, hint: `${zd} pole(s) at s = 0` },
          { label: 'Kp = lim G(s)', value: show(K(0)) },
          { label: 'Kv = lim s·G(s)', value: show(K(1)) },
          { label: 'Ka = lim s²·G(s)', value: show(K(2)) },
          { label: 'Error for step', value: show(err(rs, K(0), true)) },
          { label: 'Error for ramp', value: show(err(rr, K(1))) },
          { label: 'Error for parabola', value: show(err(rp, K(2))) },
          { label: 'Closed-loop characteristic equation', value: `${polyText(polyAdd(D, N))} = 0` },
          { label: 'Closed-loop stability', value: stable ? 'Stable' : cl.rhp ? `Unstable (${cl.rhp} RHP pole${cl.rhp > 1 ? 's' : ''})` : 'Marginally stable' },
        ],
        note: stable ? 'Limits as s → 0; unity negative feedback assumed.' : 'Closed loop is not stable, so these steady-state errors are not meaningful.',
      };
    },
    formula: 'Kp = lim(s→0) G(s); Kv = lim s·G(s); Ka = lim s²·G(s)\ness: step = R/(1 + Kp), ramp = R/Kv, parabola = R/Ka',
  },
  {
    id: 'routh-hurwitz-stability', name: 'Routh–Hurwitz stability criterion', type: 'calc', group: 'Control systems',
    desc: 'Routh array of a characteristic polynomial (up to 10th order), with special cases and RHP, jω-axis and LHP root counts.',
    keywords: ['routh hurwitz', 'routh array', 'routh table', 'stability criterion', 'characteristic equation', 'rhp poles', 'sign changes', 'auxiliary polynomial', 'epsilon method', 'marginally stable', 'nise', 'control systems', 'gate ee', 'btech'],
    inputs: [{ id: 'poly', label: 'Characteristic polynomial coefficients (highest power first)', type: 'text', value: '1 10 31 1030', maxLength: 300, help: 'e.g. 1 10 31 1030 for s³ + 10s² + 31s + 1030; products like (1 2)(1 3 5) allowed' }],
    compute({ poly }) {
      const p = parsePoly(poly, 'Polynomial');
      if (p.length < 2) fail('Enter a polynomial of degree 1 or more');
      const r = routh(p);
      const jw = r.jw + r.origin;
      const verdict = r.rhp ? 'Unstable' : jw ? 'Marginally stable' : 'Stable';
      const width = r.rows[0].vals.length;
      const hint = p.every((c) => Math.sign(c) === Math.sign(p[0])) ? '' : 'coefficients differ in sign or are missing: not stable';
      return {
        rows: [
          { label: 'Stability', value: verdict, hint },
          { label: 'Right-half-plane roots (sign changes)', value: r.rhp, fmt: 'int' },
          { label: 'Roots on jω-axis', value: jw, fmt: 'int', hint: r.origin ? `including ${r.origin} at s = 0` : '' },
          { label: 'Left-half-plane roots', value: r.lhp, fmt: 'int' },
          { label: 'Polynomial', value: polyText(p) },
        ],
        table: {
          head: ['Row', ...Array.from({ length: width }, (_, j) => `Col ${j + 1}`), 'Note'],
          rows: r.rows.map((row) => [`s^${row.power}`, ...row.vals.map((x, j) => (row.eps && j === 0 ? 'ε' : sig(x))), row.aux ? `zero row → d/ds of A(s), order ${row.aux}` : row.eps ? 'zero → ε' : '']),
        },
        note: r.usedEps ? 'ε (small positive) replaced a zero in the first column; values below it are shown for ε = 10⁻⁷ × largest coefficient.' : undefined,
      };
    },
    formula: 'Row entries: b = (a₁·aₖ₊₁ − a₀·b... ) / pivot (Routh rule)\nNumber of sign changes in the first column = number of right-half-plane roots\nRow of zeros → replace with derivative of the auxiliary polynomial formed from the row above',
  },
  ...electricalV2Tools,
];

import { electricalV2Tools } from '../lib/electrical-v2.js';
