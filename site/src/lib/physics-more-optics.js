// Mirror and lens formulas in the New Cartesian and the real-is-positive sign conventions. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { sig } from './physics-more-core.js';

export const DEVICES = [['concave-mirror', 'Concave mirror'], ['convex-mirror', 'Convex mirror'], ['convex-lens', 'Convex lens'], ['concave-lens', 'Concave lens']];
export const CONVENTIONS = [['cartesian', 'New Cartesian (NCERT, CBSE, ICSE)'], ['real', 'Real is positive']];

const NAMES = { f: 'focal length', u: 'object distance', v: 'image distance' };
const isMirror = (device) => device.endsWith('-mirror');
const converging = (device) => device === 'concave-mirror' || device === 'convex-lens';

/**
 * Every case is 1/f = 1/v + c/u: c is −1 only for a lens in the New Cartesian convention (1/v − 1/u = 1/f).
 * fSign is the sign of f for the device; a real image has v × realSign > 0.
 */
function rule(device, convention) {
  const cartesian = convention === 'cartesian';
  return {
    c: cartesian && !isMirror(device) ? -1 : 1,
    fSign: (converging(device) ? 1 : -1) * (cartesian && isMirror(device) ? -1 : 1),
    realSign: cartesian && isMirror(device) ? -1 : 1,
  };
}

/** The one of f, u, v named by `find`, from the other two (signed as the convention says). */
export function solveOptic({ device, convention, find, f, u, v }) {
  const { c, fSign } = rule(device, convention);
  for (const [k, val] of Object.entries({ f, u, v })) if (k !== find && val === 0) fail(`The ${NAMES[k]} cannot be zero`);
  const x = { f: () => (u * v) / (u + c * v), u: () => (c * f * v) / (v - f), v: () => (f * u) / (u - c * f) }[find]();
  if (!Number.isFinite(x) || x === 0) fail(`The ${NAMES[find]} comes out infinite for these values (parallel rays, or a plane surface)`);
  const focal = find === 'f' ? x : f;
  if (focal * fSign < 0) {
    const name = DEVICES.find(([id]) => id === device)[1].toLowerCase();
    fail(`A ${name} has a ${fSign > 0 ? 'positive' : 'negative'} focal length in the ${convention === 'cartesian' ? 'New Cartesian' : 'real-is-positive'} convention, but these values give f = ${sig(focal)} cm. Check the signs of u and v, or choose another device`);
  }
  return x;
}

/** Magnification, nature and position of the image, lens power in dioptres (f in cm; null for a mirror) and whether the object is virtual. */
export function imageFacts({ device, convention, f, u, v }) {
  const { c, realSign } = rule(device, convention);
  const mirror = isMirror(device);
  const m = (-c * v) / u;
  const real = v * realSign > 0;
  const size = Math.abs(Math.abs(m) - 1) < 1e-9 ? 'same size' : Math.abs(m) > 1 ? 'magnified' : 'diminished';
  const side = real ? ['In front of the mirror', 'On the other side of the lens'] : ['Behind the mirror', 'On the same side of the lens as the object'];
  return {
    m, real,
    summary: `${real ? 'Real' : 'Virtual'}, ${m > 0 ? 'upright' : 'inverted'}, ${size}`,
    where: side[mirror ? 0 : 1],
    power: mirror || f == null ? null : 100 / f,
    virtualObject: u * (convention === 'cartesian' ? -1 : 1) < 0,
  };
}
