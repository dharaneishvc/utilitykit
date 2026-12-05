// Offsets, falls, cut lengths and bore sizing for plumbers, pipe fitters and conduit benders. Pure: no DOM.

const DEG = Math.PI / 180;

/** Nominal pipe sizes (mm) offered by the sizing mode. */
export const SIZES = [15, 20, 25, 32, 40, 50, 65, 80, 100];

/** Offset `off` made with two bends of `angle` degrees: diagonal (travel), length covered along the pipe (run), multiplier and shrink. */
export function offset(off, angle) {
  const rad = angle * DEG;
  const sin = Math.sin(rad);
  const cos = angle === 90 ? 0 : Math.cos(rad); // cos(π/2) is 6e-17 in floating point
  return { travel: off / sin, run: (off * cos) / sin, multiplier: 1 / sin, shrink: off * Math.tan(rad / 2) };
}

/** Rolling offset: the true offset is the diagonal of the roll and set; `plane` is the angle of its plane from the set direction. */
export function rolling(roll, set, angle) {
  const trueOffset = Math.hypot(roll, set);
  return { trueOffset, plane: Math.atan2(roll, set) / DEG, ...offset(trueOffset, angle) };
}

/** Fall of a pipe laid at a gradient of 1 in `n` over a run `len`. */
export const fall = (len, n) => ({ drop: len / n, percent: 100 / n, angle: Math.atan(1 / n) / DEG, perMetre: 1000 / n });

/** Length of pipe to cut between two fittings: centre to centre less the part of each fitting that is not pipe. */
export const cutLength = (cc, take, engagement) => cc - 2 * (take - engagement);

/** Theoretical bore (mm) for a flow in L/min at a design velocity in m/s, the smallest nominal size that holds it and its real velocity. */
export function bore(flow, vel) {
  const q = flow / 60000;
  const theoretical = Math.sqrt((4 * q) / (Math.PI * vel)) * 1000;
  const size = SIZES.find((d) => d >= theoretical);
  return { theoretical, size, velocity: size && (4 * q) / (Math.PI * (size / 1000) ** 2) };
}
