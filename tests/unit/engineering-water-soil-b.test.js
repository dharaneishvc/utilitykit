import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engineering-water-soil-b.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import * as fluids from '../../site/src/lib/engineering-water-soil-b-fluids.js';
import * as pipework from '../../site/src/lib/engineering-water-soil-b-pipework.js';
import * as atm from '../../site/src/lib/engineering-water-soil-b-atmosphere.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, label) => {
  const found = out(id, v).rows.find((x) => x.label === label || x.label.startsWith(`${label} `));
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);
const near = (a, b, rel) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} ≉ ${b} (relative ${rel})`);

test('the tools sit in topics of the engineering category', () => {
  const groups = Object.fromEntries(tools.map((t) => [t.id, t.group]));
  assert.deepEqual(groups, {
    'hydrostatic-force-centre-of-pressure': 'Fluid mechanics',
    'dimensionless-numbers': 'Fluid mechanics',
    'pipe-fitting-calculator': 'Building services',
    'isa-atmosphere': 'Gas dynamics and aerospace',
  });
  for (const t of tools) {
    assert.ok(CATEGORY_BY_ID.engineering.topics.includes(t.group), `${t.id}: unknown topic ${t.group}`);
    assert.ok(t.desc.length <= 140, `${t.id}: description too long`);
  }
});

// ---------- Hydrostatic force ----------

// Integrates the pressure over the surface numerically, independently of the closed forms in the library.
function integrate({ shape, w, hh, hTop, theta, rho }) {
  const sin = Math.sin((theta * Math.PI) / 180);
  const top = hTop / sin;
  const extent = shape === 'circle' ? w : hh;
  const width = {
    rect: () => w,
    triTop: (s) => w * (1 - s / hh),
    triApex: (s) => (w * s) / hh,
    circle: (s) => 2 * Math.sqrt(Math.max(0, s * (w - s))),
  }[shape];
  const steps = 200000;
  let area = 0;
  let m1 = 0;
  let m2 = 0;
  for (let i = 0; i < steps; i++) {
    const s = ((i + 0.5) * extent) / steps;
    const dA = (width(s) * extent) / steps;
    area += dA;
    m1 += (top + s) * dA;
    m2 += (top + s) ** 2 * dA;
  }
  return { area, force: rho * fluids.G * sin * m1, ycp: m2 / m1 };
}

test('hydrostatic: the textbook vertical rectangle 2 × 3 m with its top 1 m down', () => {
  const o = out('hydrostatic-force-centre-of-pressure');
  assert.equal(o.rows[0].unit, 'kN');
  close(o.rows[0].value, 147.1, 0.01);
  close(row('hydrostatic-force-centre-of-pressure', {}, 'Depth of the centre of pressure').value, 2.8, 1e-9);
  close(row('hydrostatic-force-centre-of-pressure', {}, 'Centre of pressure below the centroid').value, 0.3, 1e-9);
  close(row('hydrostatic-force-centre-of-pressure', {}, 'Centre of pressure above the bottom edge').value, 1.2, 1e-9);
  close(row('hydrostatic-force-centre-of-pressure', {}, 'Moment about the top-edge hinge').value, 264.78, 0.01);
  close(row('hydrostatic-force-centre-of-pressure', {}, 'Depth of the centroid hc').value, 2.5, 1e-9);
});

test('hydrostatic: the exact centre of pressure of figures with the top edge at the free surface', () => {
  const at = (shape, extra = {}) => fluids.plane({ shape, w: 2, hh: 3, hTop: 0, theta: 90, rho: 1000, ...extra });
  close(at('rect').ycp, 2, 1e-12); // 2h/3
  close(at('triTop').ycp, 1.5, 1e-12); // h/2
  close(at('triApex').ycp, 2.25, 1e-12); // 3h/4
  close(at('circle').ycp, 1.25, 1e-12); // 5d/8
  close(at('triTop').force, 1000 * fluids.G * 1 * 3, 1e-6);
  close(at('triApex').force, 1000 * fluids.G * 2 * 3, 1e-6);
  close(at('circle').force, 1000 * fluids.G * Math.PI, 1e-6);
});

test('hydrostatic: force and centre of pressure agree with numerical integration for every shape and inclination', () => {
  for (const shape of ['rect', 'triTop', 'triApex', 'circle']) {
    for (const [theta, hTop] of [[90, 0], [90, 1.5], [60, 0.5], [30, 1], [5, 0.2]]) {
      const v = { shape, w: 2.4, hh: 3.1, hTop, theta, rho: 1025 };
      const p = fluids.plane(v);
      const n = integrate(v);
      near(p.area, n.area, 1e-6);
      near(p.force, n.force, 1e-6);
      near(p.ycp, n.ycp, 1e-6);
      close(p.hcp, p.ycp * Math.sin((theta * Math.PI) / 180), 1e-12);
    }
  }
});

test('hydrostatic: an inclined rectangle works along the slope', () => {
  const p = fluids.plane({ shape: 'rect', w: 2, hh: 3, hTop: 1, theta: 30, rho: 1000 });
  close(p.depth, 1.75, 1e-12);
  close(p.force, 1000 * fluids.G * 1.75 * 6, 1e-6);
  close(p.ycp, 3.5 + 4.5 / 21, 1e-12);
  close(p.hcp, (3.5 + 4.5 / 21) / 2, 1e-12);
  close(p.fromBottom, 2 + 3 - p.ycp, 1e-12); // the top edge lies 1 / sin 30° = 2 m along the slope
  const r = out('hydrostatic-force-centre-of-pressure', { theta: '30' });
  assert.match(r.rows[1].hint, /m from the free-surface line/);
});

test('hydrostatic: quadrant and semicircular gates match their textbook values and the integrated pressure', () => {
  const o = out('hydrostatic-force-centre-of-pressure', { mode: 'gate' });
  close(row('hydrostatic-force-centre-of-pressure', { mode: 'gate' }, 'Horizontal component FH').value, 58.84, 0.01);
  close(row('hydrostatic-force-centre-of-pressure', { mode: 'gate' }, 'Vertical component FV, downward').value, 92.43, 0.01);
  close(o.rows[0].value, (1000 * fluids.G * 3 * 4 * Math.sqrt(0.25 + (Math.PI / 4) ** 2)) / 1000, 0.01); // 109.57 kN
  close(row('hydrostatic-force-centre-of-pressure', { mode: 'gate' }, 'Angle of the resultant below the horizontal').value, (Math.atan(Math.PI / 2) * 180) / Math.PI, 0.001); // FV / FH = π / 2
  const semi = fluids.gate({ gateType: 'semicircle', radius: 2, width: 3, rho: 1000 });
  close(semi.fh / 1000, 235.36, 0.01);
  close(semi.fv / 1000, 184.86, 0.01);
  // Pressure ρgy acting normal to the arc, summed over its length (y downwards, centre at depth yc).
  const arcForce = (from, to, yc) => {
    const R = 2;
    const steps = 100000;
    let fh = 0;
    let fv = 0;
    for (let i = 0; i < steps; i++) {
      const phi = from + ((i + 0.5) * (to - from)) / steps;
      const dF = (1000 * fluids.G * (yc + R * Math.cos(phi)) * 3 * R * (to - from)) / steps;
      fh += dF * Math.sin(phi);
      fv += dF * Math.cos(phi);
    }
    return [fh, fv];
  };
  const [qh, qv] = arcForce(0, Math.PI / 2, 0);
  const quad = fluids.gate({ gateType: 'quadrant', radius: 2, width: 3, rho: 1000 });
  near(quad.fh, qh, 1e-6);
  near(quad.fv, qv, 1e-6);
  // Semicircle: the arc runs from the free surface (φ = π, directly above the centre) round to the bottom (φ = 0), the centre at depth R.
  const [sh, sv] = arcForce(0, Math.PI, 2);
  near(semi.fh, sh, 1e-6);
  near(semi.fv, sv, 1e-6);
});

test('hydrostatic: the resultant on a gate passes through the centre of curvature (zero moment about it)', () => {
  const q = fluids.gate({ gateType: 'quadrant', radius: 2, width: 3, rho: 1000 });
  close(q.fh * (q.fhDepth - 0) - q.fv * q.fvArm, 0, 1e-6);
  const s = fluids.gate({ gateType: 'semicircle', radius: 2, width: 3, rho: 1000 });
  close(s.fh * (s.fhDepth - 2) - s.fv * s.fvArm, 0, 1e-6);
  close(q.angle, (Math.atan2(q.fv, q.fh) * 180) / Math.PI, 1e-12);
});

test('hydrostatic: the differential U-tube manometer', () => {
  const m = (v) => out('hydrostatic-force-centre-of-pressure', { mode: 'manometer', ...v });
  close(m().rows[0].value, 30891, 1); // 9.80665 × (13600 − 1000) × 0.25
  close(m().rows[1].value, 30.891, 0.001);
  close(m().rows[2].value, 3.15, 1e-9); // metres of water
  close(m({ z: '1' }).rows[0].value, 30891 + 9806.65, 1);
  close(m({ z: '-1' }).rows[0].value, 30891 - 9806.65, 1);
  close(m({ h: '0' }).rows[0].value, 0, 1e-9);
  close(fluids.manometer({ rho: 800, rhoM: 13600, h: 0.2, z: 0.5 }).dp, fluids.G * ((13600 - 800) * 0.2 + 800 * 0.5), 1e-9);
  fails('hydrostatic-force-centre-of-pressure', { mode: 'manometer', rhoM: '1000' }, /denser/);
  fails('hydrostatic-force-centre-of-pressure', { mode: 'manometer', rhoM: '500' }, /denser/);
});

test('hydrostatic: input limits', () => {
  fails('hydrostatic-force-centre-of-pressure', { theta: '4' }, /at least 5/);
  fails('hydrostatic-force-centre-of-pressure', { theta: '91' }, /at most 90/);
  fails('hydrostatic-force-centre-of-pressure', { w: '0' }, /greater than 0/);
  assert.ok(run(tool('hydrostatic-force-centre-of-pressure'), { hTop: '0' }).ok);
  assert.ok(out('hydrostatic-force-centre-of-pressure', { shape: 'circle', hh: '1' }).rows[0].value > 0);
});

// ---------- Dimensionless numbers ----------

test('dimensionless: the water defaults reproduce the hand calculation', () => {
  const val = (key) => row('dimensionless-numbers', {}, key).value;
  const want = {
    'Reynolds number Re': 74850, 'Prandtl number Pr': 6.97, 'Péclet number Pe': 521705, 'Nusselt number Nu': 125,
    'Stanton number St': 2.396e-4, 'Grashof number Gr': 5.055e6, 'Rayleigh number Ra': 3.523e7, 'Froude number Fr': 2.142,
    'Weber number We': 1559, 'Mach number Ma': 1.0135e-3, 'Capillary number Ca': 0.02083, 'Bond number Bo': 339.8,
    'Schmidt number Sc': 1002, 'Sherwood number Sh': 500, 'Lewis number Le': 143.8, 'Biot number Bi': 1.667,
    'Fourier number Fo': 0.48, 'Euler number Eu': 2.227, 'Strouhal number Sr': 0.3333,
  };
  for (const [label, expected] of Object.entries(want)) near(val(label), expected, 1.5e-3);
  assert.equal(out('dimensionless-numbers').rows.length, 19);
  assert.match(row('dimensionless-numbers', {}, 'Reynolds number Re').hint, /^Turbulent in a pipe/);
});

test('dimensionless: the numbers are tied together by their definitions', () => {
  const x = { rho: 850, mu: 0.02, cp: 2000, k: 0.14, v: 0.8, len: 0.03, beta: 0.0007, dT: 35, sigma: 0.03, dab: 2e-10, h: 300, hm: 4e-6, a: 1300, dp: 1200, f: 5, ks: 16, alpha: 4e-6, t: 50 };
  const n = Object.fromEntries(fluids.dimensionless(x).done.map((d) => [d.key, d.value]));
  close(n.Pe / (n.Re * n.Pr), 1, 1e-12);
  close(n.St / (n.Nu / (n.Re * n.Pr)), 1, 1e-12);
  close(n.Ra / (n.Gr * n.Pr), 1, 1e-12);
  close(n.Le / (n.Sc / n.Pr), 1, 1e-12);
  close(n.Sr, (5 * 0.03) / 0.8, 1e-12);
  close(n.Fr, 0.8 / Math.sqrt(fluids.G * 0.03), 1e-12);
});

test('dimensionless: the regime readings switch at the textbook limits', () => {
  const re = (v) => row('dimensionless-numbers', { v: String(v) }, 'Reynolds number Re').hint;
  assert.match(re(0.02), /^Laminar/); // Re = 998 × 0.02 × 0.05 / 0.001 = 998
  assert.match(re(0.06), /^Transitional/); // 2994
  assert.match(re(0.1), /^Turbulent/); // 4990
  const ra = (dT) => row('dimensionless-numbers', { dT: String(dT) }, 'Rayleigh number Ra').hint;
  assert.match(ra(20), /^Laminar/);
  assert.match(ra(1e4), /^Turbulent/);
  assert.match(row('dimensionless-numbers', { h: '1', ks: '45' }, 'Biot number Bi').hint, /lumped-capacitance model is valid/);
  assert.match(row('dimensionless-numbers', { v: '0.2' }, 'Froude number Fr').hint, /^Subcritical/);
  assert.match(row('dimensionless-numbers', { v: '2' }, 'Froude number Fr').hint, /^Supercritical/);
  assert.match(row('dimensionless-numbers', { v: '200', a: '340' }, 'Mach number Ma').hint, /^Subsonic/);
  assert.match(row('dimensionless-numbers', { v: '680', a: '340' }, 'Mach number Ma').hint, /^Supersonic/);
});

test('dimensionless: a blank input leaves out only the numbers that need it, and says which', () => {
  const labels = (v) => out('dimensionless-numbers', v).rows.map((r) => r.label.split(' ')[0]);
  const noK = labels({ k: '' });
  for (const gone of ['Prandtl', 'Péclet', 'Nusselt', 'Rayleigh', 'Lewis']) assert.ok(!noK.includes(gone), gone);
  assert.ok(noK.includes('Reynolds') && noK.includes('Stanton') && noK.includes('Grashof'));
  const note = row('dimensionless-numbers', { k: '' }, 'Not calculated (inputs left blank)');
  assert.equal(note.value, 'Pr, Pe, Nu, Ra, Le');
  assert.match(note.hint, /Pr needs k; Pe needs k/);
  assert.equal(out('dimensionless-numbers', { mu: '', k: '', h: '', sigma: '', dab: '' }).rows.some((r) => r.label.startsWith('Reynolds')), false);
  const onlyReynolds = out('dimensionless-numbers', { rho: '1000', mu: '0.001', v: '1', len: '0.1', cp: '', k: '', beta: '', dT: '', sigma: '', dab: '', h: '', hm: '', a: '', dp: '', f: '', ks: '', alpha: '', t: '' });
  assert.deepEqual(onlyReynolds.rows.map((r) => r.label.split(' ')[0]), ['Reynolds', 'Froude', 'Not']);
  fails('dimensionless-numbers', { rho: '', mu: '', cp: '', k: '', v: '', len: '', beta: '', dT: '', sigma: '', dab: '', h: '', hm: '', a: '', dp: '', f: '', ks: '', alpha: '', t: '' }, /at least one number/);
  fails('dimensionless-numbers', { v: '-1' }, /greater than 0/);
});

// ---------- Pipe fitting ----------

test('pipe fitting: the default 300 mm offset at 45°', () => {
  const v = {};
  close(row('pipe-fitting-calculator', v, 'Travel').value, 424.26, 0.005);
  close(row('pipe-fitting-calculator', v, 'Run').value, 300, 1e-9);
  close(row('pipe-fitting-calculator', v, 'Multiplier').value, 1.4142, 1e-4);
  close(row('pipe-fitting-calculator', v, 'Shrink').value, 124.26, 0.005);
});

test('pipe fitting: multipliers match the conduit-bending table and the geometry closes', () => {
  for (const [angle, multiplier] of [[11.25, 5.126], [22.5, 2.613], [30, 2], [45, 1.414], [60, 1.155], [90, 1]]) {
    close(pipework.offset(100, angle).multiplier, multiplier, 0.001);
  }
  for (const angle of [11.25, 22.5, 30, 45, 60, 90]) {
    const o = pipework.offset(250, angle);
    close(o.travel ** 2, 250 ** 2 + o.run ** 2, 1e-6);
    close(o.shrink, o.travel - o.run, 1e-9);
  }
  close(pipework.offset(1, 22.5).shrink, 0.1989, 1e-4);
  close(pipework.offset(1, 45).shrink, 0.4142, 1e-4);
  assert.equal(pipework.offset(300, 90).run, 0);
  assert.equal(row('pipe-fitting-calculator', { ang: '90' }, 'Run').value, 0);
  close(row('pipe-fitting-calculator', { ang: '30' }, 'Run').value, 519.62, 0.005);
});

test('pipe fitting: a rolling offset uses the diagonal of roll and set', () => {
  const v = { mode: 'rolling', roll: '200', set: '300' };
  close(row('pipe-fitting-calculator', v, 'True offset').value, 360.56, 0.005);
  close(row('pipe-fitting-calculator', v, 'Travel').value, 509.9, 0.05);
  close(row('pipe-fitting-calculator', v, 'Run').value, 360.56, 0.005);
  close(row('pipe-fitting-calculator', v, 'Angle of the offset plane from the set direction').value, 33.69, 0.005);
  close(row('pipe-fitting-calculator', { ...v, roll: '0' }, 'True offset').value, 300, 1e-9);
  close(row('pipe-fitting-calculator', { ...v, roll: '0' }, 'Angle of the offset plane from the set direction').value, 0, 1e-9);
  fails('pipe-fitting-calculator', { mode: 'rolling', roll: '0', set: '0' }, /cannot both be zero/);
});

test('pipe fitting: the fall of a drain', () => {
  const v = { mode: 'fall' };
  close(row('pipe-fitting-calculator', v, 'Fall over the run').value, 150, 1e-9);
  close(row('pipe-fitting-calculator', v, 'Fall per metre of run').value, 25, 1e-9);
  close(row('pipe-fitting-calculator', v, 'Slope').value, 2.5, 1e-9);
  assert.equal(row('pipe-fitting-calculator', v, 'Slope').fmt, 'pct');
  close(row('pipe-fitting-calculator', v, 'Angle').value, 1.4321, 1e-4);
  close(row('pipe-fitting-calculator', { ...v, slope: '100' }, 'Fall over the run').value, 60, 1e-9);
  close(row('pipe-fitting-calculator', { ...v, slope: 'custom', n: '75' }, 'Fall over the run').value, 80, 1e-9);
  close(row('pipe-fitting-calculator', { ...v, slope: 'custom', n: '1' }, 'Angle').value, 45, 1e-9);
  fails('pipe-fitting-calculator', { ...v, slope: 'custom', n: '0.5' }, /at least 1/);
});

test('pipe fitting: cut length between fittings', () => {
  const v = { mode: 'cut' };
  close(row('pipe-fitting-calculator', v, 'Cut length').value, 1980, 1e-9); // 2000 − 2 × 25 + 2 × 15
  close(row('pipe-fitting-calculator', v, 'Allowance per fitting').value, 10, 1e-9);
  close(row('pipe-fitting-calculator', v, 'Total taken off the centre-to-centre distance').value, 20, 1e-9);
  close(row('pipe-fitting-calculator', { ...v, eng: '0' }, 'Cut length').value, 1950, 1e-9);
  close(pipework.cutLength(1000, 30, 30), 1000, 1e-12);
  fails('pipe-fitting-calculator', { ...v, eng: '30' }, /engagement cannot be more/);
  fails('pipe-fitting-calculator', { ...v, cc: '10' }, /too short/);
  fails('pipe-fitting-calculator', { ...v, cc: '20' }, /too short/);
});

test('pipe fitting: the pipe size for a flow', () => {
  const v = { mode: 'size' };
  close(row('pipe-fitting-calculator', v, 'Theoretical bore').value, 41.2, 0.05); // √(4 × 0.002 / (π × 1.5)) m
  close(row('pipe-fitting-calculator', v, 'Smallest nominal size (DN)').value, 50, 1e-9);
  close(row('pipe-fitting-calculator', v, 'Real velocity in that size').value, 1.0186, 1e-4);
  close(pipework.bore(60, 1).theoretical, 35.68, 0.01);
  assert.equal(pipework.bore(60, 1).size, 40);
  assert.equal(pipework.bore(1, 1).size, 15);
  const big = out('pipe-fitting-calculator', { ...v, flow: '1000', vel: '2' });
  assert.equal(big.rows[0].value, 'Above DN 100');
  assert.equal(big.rows.length, 2);
  fails('pipe-fitting-calculator', { ...v, vel: '0.2' }, /at least 0.3/);
  fails('pipe-fitting-calculator', { ...v, vel: '6' }, /at most 5/);
});

// ---------- ISA ----------

const tropo = (H) => {
  const T = 288.15 - 0.0065 * H;
  return { T, p: 101325 * (T / 288.15) ** (9.80665 / (287.05287 * 0.0065)) };
};
const atGeometric = (h, dT = 0) => atm.atmosphere(atm.toGeopotential(h), dT);

test('isa: the base pressures follow ICAO Doc 7488 to within 10 ppm', () => {
  const tabulated = [101325, 22632.06, 5474.889, 868.0187, 110.9063, 66.93887, 3.95642];
  atm.BASE_PRESSURES.forEach((p, i) => near(p, tabulated[i], 1e-5));
});

test('isa: temperature, pressure and density at geometric altitudes match the US Standard Atmosphere 1976', () => {
  const rows = [
    [0, 288.15, 101325, 1.225],
    [5000, 255.676, 54048.3, 0.73643],
    [10000, 223.252, 26499.9, 0.41351],
    [20000, 216.65, 5529.3, 0.08891],
    [30000, 226.509, 1197.0, 0.01841],
    [50000, 270.65, 79.779, 1.0269e-3],
    [80000, 198.639, 1.0524, 1.8458e-5],
  ];
  for (const [h, T, p, rho] of rows) {
    const s = atGeometric(h);
    close(s.T, T, 0.001);
    near(s.p, p, 2e-4);
    near(s.rho, rho, 2e-4);
    near(s.a, Math.sqrt(1.4 * 287.05287 * T), 1e-5);
  }
  close(atGeometric(0).a, 340.294, 0.001);
  close(atGeometric(86000).T, 186.946, 0.001); // 214.65 − 2 K/km × (84.852 − 71) km
});

test('isa: the troposphere agrees with the closed-form power law and every layer boundary is continuous', () => {
  for (const H of [-500, 0, 1500, 5000, 9999, 11000]) {
    const t = tropo(H);
    close(atm.isa(H).T, t.T, 1e-9);
    near(atm.isa(H).p, t.p, 2e-6);
  }
  for (const H of [11000, 20000, 32000, 47000, 51000, 71000]) {
    close(atm.isa(H - 1e-6).T, atm.isa(H + 1e-6).T, 1e-6);
    near(atm.isa(H - 1e-6).p, atm.isa(H + 1e-6).p, 1e-9);
  }
  near(atm.isa(11000).p, 22632.06, 1e-5);
  close(atm.isa(11000).T, 216.65, 1e-9);
});

test('isa: geopotential and geometric altitude', () => {
  close(atm.toGeopotential(5000), 4996.07, 0.005);
  close(atm.toGeometric(atm.toGeopotential(12345)), 12345, 1e-9);
  close(atm.toGeopotential(86000), 84852, 1);
});

test('isa: the properties tool at the default 5000 m, in other units, and as geopotential height', () => {
  const v = {};
  close(row('isa-atmosphere', v, 'Temperature T').value, 255.68, 0.005);
  close(out('isa-atmosphere', v).rows[1].value, -17.47, 0.005);
  near(row('isa-atmosphere', v, 'Pressure p').value, 54048, 1e-4);
  near(row('isa-atmosphere', v, 'Density ρ').value, 0.7364, 1e-3);
  near(row('isa-atmosphere', v, 'Speed of sound a').value, 320.55, 1e-4);
  near(row('isa-atmosphere', v, 'Dynamic viscosity μ').value, 1.6282e-5, 1e-3);
  near(row('isa-atmosphere', v, 'Pressure ratio δ').value, 0.5334, 1e-3);
  near(row('isa-atmosphere', v, 'Density ratio σ').value, 0.6012, 1e-3);
  close(row('isa-atmosphere', v, 'Geopotential altitude H').value, 4996.1, 0.05);
  close(row('isa-atmosphere', v, 'Geometric altitude h').value, 5000, 0.05);
  close(row('isa-atmosphere', { alt: '5', altUnit: 'km' }, 'Temperature T').value, 255.68, 0.005);
  close(row('isa-atmosphere', { alt: '16404.2', altUnit: 'ft' }, 'Temperature T').value, 255.68, 0.005);
  const geo = { altType: 'geopotential' };
  close(row('isa-atmosphere', geo, 'Temperature T').value, 255.65, 1e-9);
  near(row('isa-atmosphere', geo, 'Pressure p').value, tropo(5000).p, 5e-5);
  const sea = { alt: '0', dT: '15' };
  close(row('isa-atmosphere', sea, 'Temperature T').value, 303.15, 1e-9);
  near(row('isa-atmosphere', sea, 'Density ρ').value, 101325 / (287.05287 * 303.15), 1e-4);
  near(row('isa-atmosphere', sea, 'Speed of sound a').value, Math.sqrt(1.4 * 287.05287 * 303.15), 1e-4);
  close(row('isa-atmosphere', { alt: '0' }, 'Density ratio σ').value, 1, 1e-9);
});

test('isa: the altitude range of the model is enforced', () => {
  fails('isa-atmosphere', { alt: '90000' }, /Altitude must be from -500 to 86000 m \(geometric\)/);
  fails('isa-atmosphere', { alt: '-600' }, /Altitude must be from/);
  fails('isa-atmosphere', { alt: '300000', altUnit: 'ft' }, /Altitude must be from/);
  fails('isa-atmosphere', { alt: '85000', altType: 'geopotential' }, /geopotential/);
  assert.ok(run(tool('isa-atmosphere'), { alt: '86', altUnit: 'km' }).ok);
  assert.ok(run(tool('isa-atmosphere'), { alt: '-500' }).ok);
  const t = out('isa-atmosphere').table;
  assert.equal(t.rows.length, 21);
  assert.deepEqual(t.rows.map((r) => r[0]), Array.from({ length: 21 }, (_, i) => i));
  assert.deepEqual(t.rows[0], [0, 288.15, 101.33, 1.225, 340.29, 1]);
  assert.equal(t.rows[11][1], 216.77); // 11 km geometric is 10 981 m geopotential
  assert.equal(t.rows[20][1], 216.65);
  for (let i = 1; i < t.rows.length; i++) assert.ok(t.rows[i][2] < t.rows[i - 1][2] && t.rows[i][3] < t.rows[i - 1][3]);
});

test('isa: altitude from pressure inverts the pressure model in every layer', () => {
  for (const H of [-500, 0, 2000, 11000, 15000, 25000, 40000, 49000, 60000, 80000, 84000]) {
    close(atm.heightFromPressure(atm.isa(H).p), H, 1e-3);
  }
  const o = out('isa-atmosphere', { mode: 'pressure', p: '101.325' });
  close(o.rows[0].value, 0, 0.05);
  const p5 = out('isa-atmosphere', { mode: 'pressure' });
  assert.equal(p5.rows[0].label, 'Pressure altitude (geopotential)');
  close(p5.rows[0].value, 4996.1, 1); // 54.05 kPa
  close(row('isa-atmosphere', { mode: 'pressure', p: '22.63206' }, 'Pressure altitude (geopotential)').value, 11000, 0.05);
  const hot = row('isa-atmosphere', { mode: 'pressure', p: '54.05', dT: '10' }, 'Temperature T');
  close(hot.value, row('isa-atmosphere', { mode: 'pressure', p: '54.05' }, 'Temperature T').value + 10, 1e-9);
  fails('isa-atmosphere', { mode: 'pressure', p: '200' }, /pressure must be from/);
  fails('isa-atmosphere', { mode: 'pressure', p: '0.0001' }, /pressure must be from/);
});

test('isa: density altitude matches the closed form in the troposphere', () => {
  const R = 287.05287;
  const rho0 = 101325 / (R * 288.15);
  // ρ/ρ0 = (T/T0)^(g/(R·L) − 1) on the ISA, so the temperature and the height of that density follow directly
  const closed = (Hp, oat) => (288.15 * (1 - (tropo(Hp).p / (R * (oat + 273.15)) / rho0) ** (1 / (9.80665 / (R * 0.0065) - 1)))) / 0.0065;
  for (const [Hp, oat] of [[0, 15], [1500, 30], [5000, -10], [3000, -40], [2000, 45]]) {
    close(atm.densityAltitude(Hp, oat + 273.15), closed(Hp, oat), 1e-3);
  }
  close(atm.densityAltitude(0, 288.15), 0, 1e-6);
  for (const Hp of [-300, 4000, 15000, 30000, 70000]) close(atm.densityAltitude(Hp, atm.isa(Hp).T), Hp, 1e-3);
  const o = out('isa-atmosphere', { mode: 'density', alt: '5000', oat: '-10' });
  assert.equal(o.rows[0].label, 'Density altitude');
  close(o.rows[0].value, closed(5000, -10), 0.06); // 7.5 K above the ISA at 5000 m: about 5268 m
  assert.ok(o.rows[0].value > 5200 && o.rows[0].value < 5300);
  close(o.rows[1].value, 5000, 1e-9);
  close(o.rows[2].value, -17.5, 1e-9);
  close(o.rows[3].value, 7.5, 1e-9);
  near(o.rows[5].value, tropo(5000).p / (R * 263.15), 1e-4);
  fails('isa-atmosphere', { mode: 'density', alt: '84000', oat: '150' }, /density altitude falls outside/);
  fails('isa-atmosphere', { mode: 'density', alt: '-500', oat: '-150' }, /density altitude falls outside/);
  fails('isa-atmosphere', { mode: 'density', alt: '90000' }, /Altitude must be from/);
});

test('isa: pitot airspeed relations', () => {
  close(atm.impactRatio(1), 1.2 ** 3.5 - 1, 1e-12);
  close(atm.impactRatio(1 - 1e-9), atm.impactRatio(1 + 1e-9), 1e-7);
  close(atm.impactRatio(2) + 1, 5.64, 0.001); // total-pressure ratio behind the normal shock plus the pitot tube, Mach 2
  for (const M of [0.05, 0.5, 0.99, 1.01, 1.5, 3, 8]) close(atm.machFromImpact(atm.impactRatio(M)), M, 1e-9);
  // Mach 0.8 at 10 000 m: the subsonic formulas written out
  const s = atGeometric(10000);
  const qc = s.p * ((1 + 0.2 * 0.64) ** 3.5 - 1);
  const cas = atm.A0 * Math.sqrt(5 * ((qc / 101325 + 1) ** (2 / 7) - 1));
  const r = atm.airspeeds({ H: s.H, dT: 0, type: 'mach', speed: 0.8 });
  close(r.tas, 0.8 * s.a, 1e-9);
  close(r.qc, qc, 1e-6);
  close(r.cas, cas, 1e-9);
  close(r.cas, 147.15, 0.01);
  close(r.eas, r.tas * Math.sqrt(s.rho / atm.RHO0), 1e-9);
  close(r.q, 0.5 * s.rho * r.tas ** 2, 1e-9);
  // Sea level: CAS, EAS and TAS coincide below Mach 0.3 to a fraction of a percent, and exactly for the standard day
  const sea = atm.airspeeds({ H: 0, dT: 0, type: 'cas', speed: 100 });
  close(sea.tas, 100, 1e-9);
  close(sea.eas, 100, 1e-9);
  const fast = atm.airspeeds({ H: 0, dT: 0, type: 'mach', speed: 2 });
  close(fast.cas, 2 * atm.A0, 1e-6);
});

test('isa: every airspeed type converts to the others and back', () => {
  for (const [H, dT] of [[atm.toGeopotential(5000), 0], [3000, 20], [12000, -10]]) {
    const base = atm.airspeeds({ H, dT, type: 'cas', speed: 150 });
    for (const [type, speed] of [['tas', base.tas], ['eas', base.eas], ['mach', base.mach]]) {
      const r = atm.airspeeds({ H, dT, type, speed });
      close(r.cas, 150, 1e-6);
      close(r.tas, base.tas, 1e-6);
    }
    assert.ok(base.tas > base.eas && base.tas > 150);
  }
  const tool5 = out('isa-atmosphere', { mode: 'speed' }).rows;
  const byLabel = (label) => tool5.find((x) => x.label.startsWith(label));
  close(byLabel('Calibrated airspeed CAS').value, 150, 0.01);
  const p5 = atGeometric(5000);
  const mc = 150 / atm.A0;
  const qc = 101325 * ((1 + 0.2 * mc * mc) ** 3.5 - 1);
  const mach = Math.sqrt(5 * ((qc / p5.p + 1) ** (2 / 7) - 1));
  near(byLabel('Mach number').value, mach, 1e-4);
  near(byLabel('True airspeed TAS').value, mach * p5.a, 1e-4);
  near(byLabel('Equivalent airspeed EAS').value, mach * p5.a * Math.sqrt(p5.sigma), 1e-4);
  assert.match(byLabel('True airspeed TAS').hint, /kt, .* km\/h/);
  close(row('isa-atmosphere', { mode: 'speed', speedType: 'mach', speed: '0.8', alt: '10000' }, 'True airspeed TAS').value, 239.63, 0.01);
  close(row('isa-atmosphere', { mode: 'speed', speed: '0' }, 'True airspeed TAS').value, 0, 1e-12);
  fails('isa-atmosphere', { mode: 'speed', speedType: 'mach', speed: '11' }, /Mach 11/);
  fails('isa-atmosphere', { mode: 'speed', speedType: 'cas', speed: '5000' }, /Mach/);
});
