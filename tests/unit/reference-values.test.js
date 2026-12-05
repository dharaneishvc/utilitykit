// Hand-checked reference values for tools whose formulas sit inline in a tool definition
// (basic geometry shapes) and for unit converters that other tests only round-trip.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import geometry from '../../site/src/tools/geometry.js';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { units, convert } from '../../site/src/core/units.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const PI = Math.PI;

/** Runs a geometry tool and returns its rows keyed by label. */
function rows(id, values = {}) {
  const tool = geometry.find((t) => t.id === id);
  assert.ok(tool, id);
  const r = run(tool, { ...defaults(tool), ...values });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return Object.fromEntries(r.out.rows.map((x) => [x.label, x.value]));
}

const GEOMETRY = [
  ['square-calculator', { k: 'd', x: 10 }, { Side: 10 / Math.SQRT2, Area: 50, Perimeter: 40 / Math.SQRT2 }],
  ['square-calculator', { k: 'A', x: 49 }, { Side: 7, Diagonal: 7 * Math.SQRT2 }],
  ['square-calculator', { k: 'P', x: 20 }, { Side: 5, 'Inradius (s/2)': 2.5 }],
  ['rectangle-calculator', { l: 8, w: 6 }, { Area: 48, Perimeter: 28, Diagonal: 10, 'Diagonal angle to length': (Math.atan(0.75) * 180) / PI }],
  ['ellipse-calculator', { a: 5, b: 3 }, { Area: 15 * PI, 'Eccentricity e': 0.8, 'Focal distance c (centre to focus)': 4, 'Semi-latus rectum b²/a': 1.8 }],
  ['ellipse-calculator', { a: 3, b: 5 }, { Area: 15 * PI, 'Eccentricity e': 0.8 }],
  ['ellipse-calculator', { a: 4, b: 4 }, { 'Perimeter (approx.)': 8 * PI, 'Eccentricity e': 0 }],
  ['parallelogram-calculator', { a: 8, b: 5, t: 60 }, { Area: 20 * Math.sqrt(3), 'Long diagonal': Math.sqrt(129), 'Short diagonal': 7, 'Other angle': 120 }],
  ['parallelogram-calculator', { a: 8, b: 6, t: 90 }, { Area: 48, 'Long diagonal': 10, 'Short diagonal': 10 }],
  ['trapezoid-calculator', { a: 10, b: 6, c: 5, d: 5 }, { Height: Math.sqrt(21), Area: 8 * Math.sqrt(21), 'Median (midline)': 8, 'Diagonal 1': Math.sqrt(85) }],
  ['trapezoid-calculator', { a: 11, b: 6, c: 3, d: 4 }, { Height: 2.4, Area: 20.4 }],
  ['rhombus-calculator', { p: 8, q: 6 }, { Side: 5, Area: 24, Height: 4.8, Inradius: 2.4, 'Angle (at ends of p)': (2 * Math.atan(0.75) * 180) / PI }],
  ['kite-calculator', { a: 5, b: 8, t: 90 }, { Area: 40, 'Symmetry diagonal': Math.sqrt(89), 'Cross diagonal': 80 / Math.sqrt(89), 'Angle between the two a sides': (2 * Math.atan(8 / 5) * 180) / PI }],
  ['annulus-calculator', { R: 10, r: 6 }, { Area: 64 * PI, 'Width (R − r)': 4, 'Longest chord inside ring': 16 }],
  ['cube-calculator', { k: 'V', x: 27 }, { Edge: 3, 'Surface area': 54, 'Space diagonal': 3 * Math.sqrt(3) }],
  ['cube-calculator', { k: 'a', x: 10, u: 'cm' }, { 'Volume in litres': 1 }],
  ['cuboid-calculator', { l: 5, w: 4, h: 3 }, { Volume: 60, 'Surface area': 94, 'Lateral surface area': 54, 'Space diagonal': Math.sqrt(50) }],
  ['hemisphere-calculator', { r: 3 }, { Volume: 18 * PI, 'Curved surface area': 18 * PI, 'Total surface area': 27 * PI, 'Centroid height above base': 9 / 8 }],
  ['cylinder-calculator', { r: 3, h: 10 }, { Volume: 90 * PI, 'Lateral (curved) surface area': 60 * PI, 'Total surface area': 78 * PI }],
  ['cylinder-calculator', { r: 1, h: 1, u: 'm' }, { 'Volume in litres': 1000 * PI }],
  ['frustum-calculator', { R: 5, r: 3, h: 6 }, { Volume: 98 * PI, 'Slant height': Math.sqrt(40), 'Lateral surface area': 8 * PI * Math.sqrt(40) }],
  ['pyramid-calculator', { n: 4, s: 6, h: 4 }, { Volume: 48, 'Slant height (face height)': 5, 'Lateral surface area': 60, 'Total surface area': 96, 'Lateral edge': Math.sqrt(34) }],
  ['prism-calculator', { n: 3, s: 4, L: 10 }, { 'Base area': 4 * Math.sqrt(3), Volume: 40 * Math.sqrt(3), 'Lateral surface area': 120 }],
  ['prism-calculator', { n: 4, s: 2, L: 5 }, { Volume: 20, 'Total surface area': 48 }],
  ['capsule-calculator', { r: 2, a: 6 }, { Volume: 24 * PI + (32 * PI) / 3, 'Surface area': 40 * PI, 'Total length': 10 }],
  ['capsule-calculator', { r: 3, a: 0 }, { Volume: 36 * PI, 'Surface area': 36 * PI }],
  ['ellipsoid-calculator', { a: 5, b: 4, c: 3 }, { Volume: 80 * PI }],
  ['ellipsoid-calculator', { a: 2, b: 2, c: 2 }, { Volume: (32 * PI) / 3, 'Surface area (approx.)': 16 * PI }],
  ['special-right-triangles', { t: '3060', k: 'h', x: 10 }, { 'Short leg (opposite 30°)': 5, 'Long leg (opposite 60°)': 5 * Math.sqrt(3) }],
  ['incircle-circumcircle-calculator', { a: 5, b: 6, c: 7 }, { 'Triangle area': Math.sqrt(216), 'Inradius r': Math.sqrt(216) / 9, 'Circumradius R': 210 / (4 * Math.sqrt(216)) }],
  ['incircle-circumcircle-calculator', { a: 3, b: 4, c: 5 }, { 'Inradius r': 1, 'Circumradius R': 2.5, 'Distance between centres': Math.sqrt(6.25 - 5) }],
];

test('basic shape tools match hand-worked textbook values', () => {
  for (const [id, values, want] of GEOMETRY) {
    const got = rows(id, values);
    for (const [label, v] of Object.entries(want)) {
      assert.ok(label in got, `${id}: no row "${label}"`);
      near(got[label], v, 1e-9);
    }
  }
});

test('the 45-45-90 triangle and an equilateral-ish incircle check', () => {
  const r = rows('special-right-triangles', { t: '45', k: 's', x: 4 });
  assert.ok(Object.values(r).some((v) => typeof v === 'number' && Math.abs(v - 4 * Math.SQRT2) < 1e-9), 'hypotenuse 4√2');
  const eq = rows('incircle-circumcircle-calculator', { a: 6, b: 6, c: 6 });
  near(eq['Circumradius R'], 2 * eq['Inradius r']);
  near(eq['Distance between centres'], 0, 1e-6);
});

test('impossible shapes are refused, not given numbers', () => {
  const bad = [
    ['trapezoid-calculator', { a: 10, b: 6, c: 1, d: 1 }],
    ['trapezoid-calculator', { a: 6, b: 6, c: 5, d: 5 }],
    ['annulus-calculator', { R: 3, r: 5 }],
    ['incircle-circumcircle-calculator', { a: 1, b: 2, c: 5 }],
  ];
  for (const [id, values] of bad) {
    const tool = geometry.find((t) => t.id === id);
    const r = run(tool, { ...defaults(tool), ...values });
    assert.equal(r.ok, false, `${id} ${JSON.stringify(values)} should be refused`);
  }
});

// One unit from each converter, in its own SI unit, from the exact or standard definition.
const UNITS = [
  ['dry-volume-converter', 'bu', 'L', 35.23907016688], ['dry-volume-converter', 'bu-uk', 'L', 36.36872],
  ['data-rate-converter', 'MiB/s', 'bit/s', 8388608], ['data-rate-converter', 'Gbit/s', 'MB/s', 125],
  ['number-prefix-converter', 'crore', 'lakh', 100], ['number-prefix-converter', 'kharab', 'arab', 100], ['number-prefix-converter', 'gross', 'dozen', 12],
  ['angular-velocity-converter', 'rpm', 'rad/s', (2 * PI) / 60],
  ['acceleration-converter', 'g₀', 'm/s²', 9.80665], ['acceleration-converter', 'mGal', 'm/s²', 1e-5],
  ['angular-acceleration-converter', 'rev/s²', 'rad/s²', 2 * PI],
  ['density-converter', 'lb/ft³', 'kg/m³', 0.45359237 / 0.3048 ** 3], ['density-converter', 'g/cm³', 'kg/m³', 1000],
  ['specific-volume-converter', 'ft³/lb', 'm³/kg', 0.3048 ** 3 / 0.45359237],
  ['moment-of-inertia-converter', 'lb·ft²', 'kg·m²', 0.45359237 * 0.3048 ** 2],
  ['strain-converter', 'µε', 'ε', 1e-6], ['jerk-converter', 'ft/s³', 'm/s³', 0.3048],
  ['fuel-efficiency-mass-converter', 'BTU/lb', 'J/kg', 2326], ['fuel-efficiency-volume-converter', 'kWh/L', 'MJ/m³', 3600],
  ['thermal-expansion-converter', '1/°F', '1/K', 1.8],
  ['thermal-resistance-converter', '°F·h/BTU', 'K/W', ((5 / 9) * 3600) / 1055.05585262],
  ['thermal-conductivity-converter', 'BTU/(h·ft·°F)', 'W/(m·K)', 1.730734666],
  ['specific-heat-converter', 'BTU/(lb·°F)', 'J/(kg·K)', 4186.8], ['heat-density-converter', 'cal/cm²', 'J/m²', 41840],
  ['heat-flux-converter', 'BTU/(h·ft²)', 'W/m²', 3.154590745], ['heat-transfer-coefficient-converter', 'BTU/(h·ft²·°F)', 'W/(m²·K)', 5.678263341],
  ['entropy-converter', 'cal/K', 'J/K', 4.184], ['entropy-converter', 'k_B', 'J/K', 1.380649e-23],
  ['volumetric-flow-converter', 'gpm', 'L/s', 3.785411784 / 60], ['volumetric-flow-converter', 'MLD', 'm³/d', 1000],
  ['mass-flow-converter', 'lb/h', 'kg/h', 0.45359237], ['molar-flow-converter', 'lbmol/s', 'mol/s', 453.59237],
  ['mass-flux-converter', 'g/(cm²·s)', 'kg/(m²·s)', 10],
  ['molar-concentration-converter', 'mol/L', 'mmol/L', 1000], ['molar-concentration-converter', 'mol/m³', 'mmol/L', 1],
  ['solution-concentration-converter', 'mg/dL', 'mg/L', 10], ['solution-concentration-converter', '%w/v', 'g/L', 10],
  ['dynamic-viscosity-converter', 'cP', 'mPa·s', 1], ['dynamic-viscosity-converter', 'reyn', 'Pa·s', 6894.757293168],
  ['kinematic-viscosity-converter', 'cSt', 'm²/s', 1e-6], ['surface-tension-converter', 'dyn/cm', 'mN/m', 1],
  ['fluid-permeability-converter', 'D', 'µm²', 0.9869233],
  ['luminance-converter', 'fL', 'cd/m²', 3.4262591], ['luminance-converter', 'La', 'cd/m²', 1e4 / PI],
  ['luminous-intensity-converter', 'kcd', 'cd', 1000], ['luminous-flux-converter', 'W₅₅₅', 'lm', 683],
  ['linear-charge-density-converter', 'C/in', 'C/m', 1 / 0.0254], ['surface-charge-density-converter', 'µC/cm²', 'C/m²', 0.01],
  ['volume-charge-density-converter', 'C/L', 'C/m³', 1000], ['electric-current-converter', 'abA', 'A', 10],
  ['linear-current-density-converter', 'A/cm', 'A/m', 100], ['surface-current-density-converter', 'mA/cm²', 'A/m²', 10],
  ['electric-field-converter', 'kV/mm', 'V/m', 1e6], ['electric-field-converter', 'statV/cm', 'V/m', 29979.2458],
  ['resistance-converter', 'MΩ', 'kΩ', 1000], ['resistivity-converter', 'Ω·mm²/m', 'µΩ·cm', 100],
  ['conductance-converter', 'mS', 'S', 1e-3], ['electrical-conductivity-converter', 'µS/cm', 'mS/m', 0.1],
  ['capacitance-converter', 'µF', 'nF', 1000], ['inductance-converter', 'mH', 'µH', 1000],
  ['magnetomotive-force-converter', 'Gb', 'At', 10 / (4 * PI)], ['magnetic-field-strength-converter', 'Oe', 'A/m', 1000 / (4 * PI)],
  ['magnetic-flux-converter', 'Mx', 'Wb', 1e-8], ['radiation-exposure-converter', 'R', 'C/kg', 2.58e-4],
  ['absorbed-dose-converter', 'rad', 'cGy', 1], ['sound-intensity-converter', 'W/cm²', 'W/m²', 1e4],
];

test('every round-trip-only unit converter has a correct factor against its standard definition', async () => {
  const tools = await loadTools({ cats: ['units', 'numbers', 'physics', 'chemistry', 'electrical', 'engineering', 'science'], strict: true });
  const seen = new Set();
  for (const [id, from, to, want] of UNITS) {
    const tool = tools.find((t) => t.id === id);
    assert.ok(tool, `missing converter ${id}`);
    const ids = units(tool).map((u) => u.id);
    for (const u of [from, to]) assert.ok(ids.includes(u), `${id}: no unit ${u}`);
    near(convert(tool, 1, from, to), want, 1e-8);
    seen.add(id);
  }
  assert.equal(seen.size, 53);
});
