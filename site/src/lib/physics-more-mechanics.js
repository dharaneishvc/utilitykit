// Mechanics: connected bodies, lifts, centre of mass, vertical circles and velocity–time graphs. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { sind, cosd, deg, parseRows } from './physics-more-core.js';

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
const acosd = (x) => deg(Math.acos(Math.min(1, Math.max(-1, x))));

// ---------- Connected bodies ----------

/**
 * Two masses joined by a string over a pulley, each on a surface at angle θ (0 = table, 90 = hanging) with friction μ.
 * M is the mass of a solid-disc pulley (0 = massless), so the two tensions differ by ½Ma.
 * At rest the tensions are only bounded by static friction: `T` is then null and `range` holds [low, high].
 * `axle` is the load on the pulley's support: the two string pulls plus the weight of the pulley.
 */
export function twoBodies({ m1, m2, th1, th2, mu, M, g }) {
  if (th1 === 0 && th2 === 0) fail('Both masses lie on horizontal surfaces, so nothing pulls the string. Put a mass on a slope or let it hang (90°)');
  const m = [m1, m2];
  const th = [th1, th2];
  const pull = m.map((x, i) => x * g * sind(th[i]));
  const normal = m.map((x, i) => x * g * cosd(th[i]));
  const drive = pull[0] - pull[1];
  const friction = mu * (normal[0] + normal[1]);
  const down = drive > 0 ? 0 : 1;
  const up = 1 - down;
  const scale = 1e-9 * Math.max(...pull);
  const moving = Math.abs(drive) - friction > scale;
  const axle = ([T1, T2]) => Math.hypot(T2 * cosd(th2) - T1 * cosd(th1), T1 * sind(th1) + T2 * sind(th2) + M * g);
  const out = { drive, friction, down, up, moving, balanced: Math.abs(drive) <= scale, a: 0, T: null, range: null, axle: null };
  if (moving) {
    out.a = (Math.abs(drive) - friction) / (m1 + m2 + M / 2);
    const Td = pull[down] - mu * normal[down] - m[down] * out.a;
    const Tu = m[up] * out.a + pull[up] + mu * normal[up];
    out.T = down === 0 ? [Td, Tu] : [Tu, Td];
  } else {
    const lo = Math.max(pull[down] - mu * normal[down], pull[up]);
    const hi = Math.min(pull[down], pull[up] + mu * normal[up]);
    if (near(lo, hi) || lo > hi) out.T = [Math.min(lo, hi), Math.min(lo, hi)];
    else out.range = [lo, hi];
  }
  if (out.T) out.axle = axle(out.T);
  return out;
}

/** Apparent weight of a passenger of mass m in a lift accelerating up or down at a; kgf is N ÷ g, as a weighing machine marked in kg shows. */
export function liftReading({ m, g, a, up }) {
  if (!up && a > g) fail('A lift cannot accelerate downwards faster than g: the passenger would be left behind. Keep the acceleration at g or less');
  const N = m * (up ? g + a : g - a);
  return { N, weight: m * g, kgf: N / g };
}

/** Block m1 pushed by F against block m2 on a rough floor (same μ for both, static equal to kinetic). */
export function pushedBlocks({ m1, m2, F, mu, g }) {
  const f = [mu * m1 * g, mu * m2 * g];
  const net = F - f[0] - f[1];
  if (net > 0 && !near(F, f[0] + f[1])) {
    const a = net / (m1 + m2);
    return { moving: true, a, contact: m2 * a + f[1], f };
  }
  const lo = Math.max(0, F - f[0]);
  return { moving: false, a: 0, contact: [lo, Math.max(lo, Math.min(F, f[1]))], f };
}

// ---------- Centre of mass ----------

/**
 * One body per line: "m, x" (1-D), "m, x, y", "m, x, y, z", "m, x, y, vx, vy" or "m, x, y, z, vx, vy, vz".
 * m may be a mass, an area or a volume; a removed part has a negative m.
 */
export function parseBodies(text) {
  const rows = parseRows(text, { label: 'Bodies', columns: [2, 3, 4, 5, 7], max: 30 });
  const cols = rows[0].length;
  const dim = cols === 2 ? 1 : cols === 3 || cols === 5 ? 2 : 3;
  const hasV = cols >= 5;
  return { dim, hasV, bodies: rows.map((r) => ({ m: r[0], r: r.slice(1, 1 + dim), v: hasV ? r.slice(1 + dim) : null })) };
}

export function centreOfMass({ dim, hasV, bodies }) {
  const M = bodies.reduce((a, b) => a + b.m, 0);
  if (!(M > 0)) fail('The total mass (or area) must be positive: a removed part cannot be larger than the body it is cut from');
  const moment = (get) => Array.from({ length: dim }, (_, k) => bodies.reduce((a, b) => a + b.m * get(b)[k], 0));
  const first = moment((b) => b.r);
  const R = first.map((x) => x / M);
  const P = hasV ? moment((b) => b.v) : null;
  // Removing part b moves the centre from the centre of everything else to R.
  const shifts = bodies.filter((b) => b.m < 0).map((b) => ({
    m: b.m,
    at: b.r,
    shift: R.map((x, k) => x - (first[k] - b.m * b.r[k]) / (M - b.m)),
  }));
  const out = { M, R, moments: first, P, V: P && P.map((x) => x / M), shifts, dist: Math.hypot(...R) };
  if (![out.dist, ...(out.V ?? []), ...shifts.flatMap((s) => s.shift)].every(Number.isFinite)) fail('These numbers are too large to combine. Use smaller masses or coordinates');
  return out;
}

/** Man of mass m walks L along a boat of mass M on still water: the centre of mass stays put. */
export const boatShift = ({ m, M, L }) => ({ boat: (m * L) / (M + m), man: (M * L) / (M + m) });

// ---------- Vertical circle ----------

/**
 * Object of mass m on a string or a rod of length L, speed vb at the lowest point; θ is measured from the downward vertical.
 * regime: 'full' (completes the circle), 'slack' (string only: leaves the circle) or 'swing' (turns back).
 */
export function verticalCircle({ rod, L, vb, theta, m, g }) {
  const gL = g * L;
  const vb2 = vb * vb;
  const full = vb2 >= (rod ? 4 : 5) * gL || near(vb2, (rod ? 4 : 5) * gL);
  const slack = !rod && !full && vb2 > 2 * gL ? acosd((2 * gL - vb2) / (3 * gL)) : null;
  const regime = full ? 'full' : slack != null ? 'slack' : 'swing';
  const reach = full ? 180 : slack ?? acosd(1 - vb2 / (2 * gL));
  const speed2 = (th) => vb2 - 2 * gL * (1 - cosd(th));
  const force = (th) => (m * speed2(th)) / L + m * g * cosd(th);
  const reached = theta <= reach + 1e-9;
  const top = full ? vb2 - 4 * gL : null;
  return {
    regime, reach, slack, reached,
    v: reached ? Math.sqrt(Math.max(0, speed2(theta))) : null,
    T: reached ? force(theta) : null,
    bottomT: force(0),
    topT: full ? (m * top) / L - m * g : null,
    topV: full ? Math.sqrt(top) : null,
    minBottom: Math.sqrt((rod ? 4 : 5) * gL),
    minTop: rod ? 0 : Math.sqrt(gL),
    slackV: slack == null ? null : Math.sqrt((vb2 - 2 * gL) / 3),
    height: regime === 'full' ? null : L * (1 - cosd(reach)),
  };
}

// ---------- Velocity–time graph ----------

/** Points "t, v" with strictly increasing times; values within ±1e9 keep every result finite. */
export function parsePoints(text) {
  const rows = parseRows(text, { label: 'Points', columns: [2], min: 2, max: 50 });
  if (rows.some((r) => r.some((x) => Math.abs(x) > 1e9))) fail('Points: keep every time and velocity between −1e9 and 1e9');
  const bad = rows.findIndex((r, i) => i && r[0] <= rows[i - 1][0]);
  if (bad >= 0) fail(`Points, line ${bad + 1}: the time must be larger than on the previous line`);
  return rows;
}

/**
 * Straight lines between the corner points: displacement, distance, turning points and one row per segment.
 * events lists every instant with v = 0; `turning` marks where the velocity changes sign.
 */
export function analyseVT(points, x0) {
  const segments = [];
  const events = [];
  let x = x0;
  let dist = 0;
  let vmax = { v: Math.abs(points[0][1]), t: points[0][0] };
  const sign = (i, step) => {
    for (let j = i + step; j >= 0 && j < points.length; j += step) if (points[j][1] !== 0) return Math.sign(points[j][1]);
    return 0;
  };
  if (points[0][1] === 0) events.push({ t: points[0][0], x, turning: false });
  for (let i = 1; i < points.length; i++) {
    const [t1, v1] = points[i - 1];
    const [t2, v2] = points[i];
    const dt = t2 - t1;
    let d = ((Math.abs(v1) + Math.abs(v2)) / 2) * dt;
    if (v1 * v2 < 0) {
      const ts = (v1 * dt) / (v1 - v2);
      d = (Math.abs(v1) * ts + Math.abs(v2) * (dt - ts)) / 2;
      events.push({ t: t1 + ts, x: x + (v1 * ts) / 2, turning: true });
    }
    x += ((v1 + v2) / 2) * dt;
    dist += d;
    if (v2 === 0) events.push({ t: t2, x, turning: i < points.length - 1 && points[i - 1][1] !== 0 && sign(i, -1) * sign(i, 1) < 0 });
    if (Math.abs(v2) > vmax.v) vmax = { v: Math.abs(v2), t: t2 };
    segments.push({ t1, t2, a: (v2 - v1) / dt, dx: ((v1 + v2) / 2) * dt, d, x });
  }
  const time = points.at(-1)[0] - points[0][0];
  return { segments, events, vmax, time, disp: x - x0, dist, final: x };
}
