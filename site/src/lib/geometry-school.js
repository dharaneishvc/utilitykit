import { fail } from '../core/kit.js';

export const SOLIDS = [['sphere', 'Sphere'], ['hemisphere', 'Hemisphere'], ['cylinder', 'Cylinder'], ['cone', 'Cone'], ['cuboid', 'Cuboid'], ['cube', 'Cube']];

/** Volume of a basic solid: a = radius / side / length, b = height, c = width (cuboid). */
export function solidVolume(shape, a, b, c, pi = Math.PI) {
  switch (shape) {
    case 'sphere': return (4 / 3) * pi * a ** 3;
    case 'hemisphere': return (2 / 3) * pi * a ** 3;
    case 'cylinder': return pi * a * a * b;
    case 'cone': return (pi * a * a * b) / 3;
    case 'cuboid': return a * b * c;
    case 'cube': return a ** 3;
    default: return fail('Unknown solid');
  }
}

/** Power of the radius/side in the volume formula (for solving a missing radius). */
export const RADIUS_POWER = { sphere: 3, hemisphere: 3, cube: 3, cylinder: 2, cone: 2 };

const rad = (d) => (d * Math.PI) / 180;

/**
 * Heights and distances with angles in degrees.
 * two: angles α (far point) and β (near point) seen from points d apart on the same side.
 * opp: angles α, β seen from points d apart on opposite sides of the object.
 */
export function twoAngleHeight(kind, alpha, beta, d) {
  const [ta, tb] = [Math.tan(rad(alpha)), Math.tan(rad(beta))];
  if (kind === 'opp') {
    const h = (d * ta * tb) / (ta + tb);
    return { h, d1: h / ta, d2: h / tb };
  }
  if (Math.abs(ta - tb) <= 1e-12 * Math.max(ta, tb)) fail('The two angles must be different when both points are on the same side');
  const [far, near] = ta < tb ? [ta, tb] : [tb, ta];
  const h = (d * far * near) / (near - far);
  return { h, d1: h / near, d2: h / far };
}
