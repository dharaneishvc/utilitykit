// Transmission-line performance: ABCD constants of the short, nominal-π, nominal-T and long (distributed) models,
// sending-end quantities and line characteristics. Pure: no DOM access.
import { fail } from '../core/kit.js';
import { C, cadd, cmul, cdiv, cabs, carg, csqrt, cpolar, fnum } from './math-num.js';

const SQRT3 = Math.sqrt(3);
const ONE = C(1);
const MAX_ELECTRICAL_LENGTH = 50; // rad: beyond this cosh and sinh overflow, and no real line comes anywhere near it

const degrees = (rad) => (rad * 180) / Math.PI;

/** [magnitude, angle in degrees] of a complex number. */
export const polar = (z) => [cabs(z), degrees(carg(z))];

const signed = (x, sig) => `${x < 0 ? '−' : ''}${fnum(Math.abs(x), sig)}`;

/** Rectangular form with an engineering j: "20 + j80". */
export const rect = (z, sig = 5) => `${signed(z.re, sig)} ${z.im < 0 ? '−' : '+'} j${fnum(Math.abs(z.im), sig)}`;

const scale = (a, k) => C(a.re * k, a.im * k);
const conj = (a) => C(a.re, -a.im);
const csinh = (a) => C(Math.sinh(a.re) * Math.cos(a.im), Math.cosh(a.re) * Math.sin(a.im));
const ccosh = (a) => C(Math.cosh(a.re) * Math.cos(a.im), Math.sinh(a.re) * Math.sin(a.im));

// The line is { r, x, g, b }: series resistance and reactance in Ω/km, shunt conductance and susceptance in S/km.
const perKm = ({ r, x, g, b }) => [C(r, x), C(g, b)];

/** Propagation constant γ (1/km) and characteristic impedance Zc (Ω); null when the line has no shunt path (g = b = 0). */
export function lineCharacteristics(line) {
  const [z, y] = perKm(line);
  if (cabs(y) === 0) return null;
  return { gamma: csqrt(cmul(z, y)), zc: csqrt(cdiv(z, y)) };
}

/** Total Z and Y and the ABCD constants of a `len` km line in the chosen model: short, pi, t or long. */
export function lineConstants(model, line, len) {
  const [z, y] = perKm(line);
  const zt = scale(z, len);
  const yt = scale(y, len);
  const yz = cmul(yt, zt);
  const half = cadd(ONE, scale(yz, 0.5));
  const quarter = cadd(ONE, scale(yz, 0.25));
  if (model === 'short') return { zt, yt, a: ONE, b: zt, c: C(0), d: ONE };
  if (model === 'pi') return { zt, yt, a: half, b: zt, c: cmul(yt, quarter), d: half };
  if (model === 't') return { zt, yt, a: half, b: cmul(zt, quarter), c: yt, d: half };
  const ch = lineCharacteristics(line);
  if (!ch) fail('The long-line model needs a shunt susceptance or conductance above 0');
  const gl = scale(ch.gamma, len);
  if (cabs(gl) > MAX_ELECTRICAL_LENGTH) fail('The line is electrically far too long for these values (γ·l above 50): check that r and x are in Ω/km and b in µS/km');
  const cosh = ccosh(gl);
  const sinh = csinh(gl);
  return { zt, yt, a: cosh, b: cmul(ch.zc, sinh), c: cdiv(sinh, ch.zc), d: cosh };
}

/**
 * Receiving end at `vr` kV (line to line) carrying `pr` MW (three-phase) at power factor `pf`, and the sending end that
 * the ABCD constants then need. Phasors are per phase with the receiving-end voltage as the 0° reference.
 */
export function lineOperation({ a, b, c, d, yt }, { vr, pr, pf, leading }) {
  if (cabs(a) < 1e-9) fail('A is almost zero: the line is at quarter-wave resonance, where the no-load voltage is unbounded. Change the length or the parameters');
  const vrPhase = (vr * 1000) / SQRT3;
  const ir = cpolar((pr * 1e6) / (3 * vrPhase * pf), (leading ? 1 : -1) * Math.acos(pf));
  const vs = cadd(cmul(a, C(vrPhase)), cmul(b, ir));
  const is = cadd(cmul(c, C(vrPhase)), cmul(d, ir));
  const s = cmul(vs, conj(is)); // complex power per phase at the sending end
  const ps = Math.max(3 * s.re, pr * 1e6); // a passive line never delivers more than it takes in; this only absorbs rounding noise
  const noLoadPhase = cabs(vs) / cabs(a); // receiving-end voltage with the load removed and the sending end unchanged
  return {
    vrPhase,
    ir,
    vs,
    is,
    vsKv: (SQRT3 * cabs(vs)) / 1000,
    noLoadKv: (SQRT3 * noLoadPhase) / 1000,
    ferranti: 1 / cabs(a) - 1,
    regulation: (noLoadPhase - vrPhase) / vrPhase,
    psMw: ps / 1e6,
    lossMw: ps / 1e6 - pr,
    efficiency: (pr * 1e6) / ps,
    pf: s.re / cabs(s),
    lagging: s.im >= 0,
    charging: cabs(yt) * vrPhase,
    chargingMvar: vr * vr * cabs(yt),
  };
}

/** Distributed-line quantities: γ, Zc, surge impedance loading (MW), wavelength (km) and phase velocity (km/s); null without a shunt path. */
export function lineProfile(line, { vr, freq }) {
  const ch = lineCharacteristics(line);
  if (!ch) return null;
  const wavelength = (2 * Math.PI) / ch.gamma.im;
  return { ...ch, silMw: (vr * vr) / cabs(ch.zc), wavelength, velocity: freq * wavelength };
}
