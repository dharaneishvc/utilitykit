import { fail, parseList } from '../core/kit.js';
import { fnum } from '../lib/math-num.js';
import { compile } from '../lib/math-expr.js';
import { solveTriangle, segmentArea, tankVolume, toDMS, specialTrig, circleFrom3, convertCoords } from '../lib/geometry-calc.js';
import { dot, cross, add, sub, scale, norm, triple, snap, pt, exprStr, linStr, shiftStr, niceCoeffs, ratioStr, symStr, parseVec, parseLinear, parseConic, classifyConic, triangleCentres, footImage, sectionPoint, skewLines, planesLine } from '../lib/geometry-analytic.js';
import { SOLIDS, solidVolume, RADIUS_POWER, twoAngleHeight } from '../lib/geometry-school.js';

const N = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
const P = (id, label, value, o = {}) => N(id, label, value, { gt: 0, ...o });
const OPT = (id, label, value = '') => ({ id, label, type: 'number', value, optional: true });
const S = (id, label, options, value) => ({ id, label, type: 'select', options, value: value ?? [options[0]].flat()[0] });
const T = (id, label, value, o = {}) => ({ id, label, type: 'text', value, required: true, ...o });

const UNITS = [['cm', 'cm'], ['m', 'm'], ['mm', 'mm'], ['km', 'km'], ['in', 'in'], ['ft', 'ft'], ['yd', 'yd'], ['mi', 'mi']];
const LEN_M = { m: 1, cm: 0.01, mm: 0.001, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
const UNIT = S('u', 'Unit', UNITS);
const ANG = S('au', 'Angle unit', [['deg', 'Degrees'], ['rad', 'Radians']]);
const PI = Math.PI;
const deg = (x) => (x * 180) / PI;
const rad = (x, au = 'deg') => (au === 'deg' ? (x * PI) / 180 : x);

const len = (label, value, u) => ({ label, value, unit: u });
const area = (label, value, u) => ({ label, value, unit: `${u}²` });
const vol = (label, value, u) => ({ label, value, unit: `${u}³` });
const litres = (v, u) => ({ label: 'Volume in litres', value: v * LEN_M[u] ** 3 * 1000, unit: 'L' });
const angRow = (label, r) => ({ label, value: deg(r), unit: '°' });

/** Shape tool: appends the unit select and passes the unit to f. */
const shape = ({ id, name, group, desc, keywords, inputs, f, formula, note }) => ({
  id, name, type: 'calc', group, desc, keywords, inputs: [...inputs, UNIT], formula, note,
  compute: (v) => f(v, v.u),
});

/** Regular n-gon with side s: area, apothem, circumradius. */
const ngon = (n, s) => ({ area: (n * s * s) / (4 * Math.tan(PI / n)), apothem: s / (2 * Math.tan(PI / n)), R: s / (2 * Math.sin(PI / n)) });

const heron = (a, b, c) => {
  const s = (a + b + c) / 2;
  const q = s * (s - a) * (s - b) * (s - c);
  // Kahan's stable form avoids cancellation for needle-like triangles.
  const [x, y, z] = [a, b, c].sort((p, r) => r - p);
  const k = (x + (y + z)) * (z - (x - y)) * (z + (x - y)) * (x + (y - z));
  return k > 0 ? Math.sqrt(k) / 4 : q > 0 ? Math.sqrt(q) : 0;
};

export default [
  // ---- 2D shapes ----
  shape({ id: 'square-calculator', name: 'Square calculator', group: 'Lines, angles and polygons',
    desc: 'Area, perimeter, diagonal, inradius and circumradius of a square from any one known measurement.',
    keywords: ['square', 'area of square', 'square perimeter', 'diagonal of square', 'varg', 'varg ka kshetrafal'],
    inputs: [S('k', 'Known', [['s', 'Side'], ['d', 'Diagonal'], ['A', 'Area'], ['P', 'Perimeter']]), P('x', 'Value', 5)],
    f({ k, x }, u) {
      const s = { s: x, d: x / Math.SQRT2, A: Math.sqrt(x), P: x / 4 }[k];
      return [len('Side', s, u), area('Area', s * s, u), len('Perimeter', 4 * s, u), len('Diagonal', s * Math.SQRT2, u), len('Inradius (s/2)', s / 2, u), len('Circumradius (d/2)', (s * Math.SQRT2) / 2, u)];
    },
    formula: 'A = s², P = 4s, d = s√2' }),

  shape({ id: 'rectangle-calculator', name: 'Rectangle calculator', group: 'Lines, angles and polygons',
    desc: 'Area, perimeter, diagonal and aspect ratio of a rectangle from its length and width.',
    keywords: ['rectangle', 'area of rectangle', 'perimeter of rectangle', 'aayat', 'length breadth', 'diagonal'],
    inputs: [P('l', 'Length', 8), P('w', 'Width', 6)],
    f({ l, w }, u) {
      const d = Math.hypot(l, w);
      return [area('Area', l * w, u), len('Perimeter', 2 * (l + w), u), len('Diagonal', d, u), len('Circumradius', d / 2, u), { label: 'Aspect ratio (l : w)', value: `${fnum(l / w, 6)} : 1` }, angRow('Diagonal angle to length', Math.atan2(w, l))];
    },
    formula: 'A = l × w, P = 2(l + w), d = √(l² + w²)' }),

  

  shape({ id: 'circle-calculator', name: 'Circle calculator', group: 'Circles',
    desc: 'Radius, diameter, circumference and area of a circle from any one of them.',
    keywords: ['circle', 'area of circle', 'circumference', 'radius', 'diameter', 'vritt', 'pi r squared', '2 pi r' , 'Circumference calculator', 'perimeter of circle', 'paridhi', 'pi d', 'circle perimeter'],
    inputs: [S('k', 'Known', [['r', 'Radius'], ['d', 'Diameter'], ['C', 'Circumference'], ['A', 'Area']]), P('x', 'Value', 7)],
    f({ k, x }, u) {
      const r = { r: x, d: x / 2, C: x / (2 * PI), A: Math.sqrt(x / PI) }[k];
      return [len('Radius', r, u), len('Diameter', 2 * r, u), len('Circumference', 2 * PI * r, u), area('Area', PI * r * r, u),
        len('Semicircle perimeter (arc + diameter)', (PI + 2) * r, u), len('Quarter-circle perimeter (arc + two radii)', (PI / 2 + 2) * r, u)];
    },
    formula: 'C = 2πr = πd, A = πr²; semicircle perimeter = (π + 2)r; quarter-circle perimeter = (π/2 + 2)r' }),

  shape({ id: 'ellipse-calculator', name: 'Ellipse calculator', group: 'Conic sections',
    desc: 'Area, perimeter (Ramanujan), eccentricity and foci of an ellipse from its semi-axes.',
    keywords: ['ellipse', 'oval', 'area of ellipse', 'ellipse perimeter', 'eccentricity', 'foci', 'deerghavritt'],
    inputs: [P('a', 'Semi-major axis a', 5), P('b', 'Semi-minor axis b', 3)],
    f({ a, b }, u) {
      const [A, B] = a >= b ? [a, b] : [b, a];
      const h = ((A - B) / (A + B)) ** 2;
      const per = PI * (A + B) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
      const c = Math.sqrt(A * A - B * B);
      return [area('Area', PI * A * B, u), len('Perimeter (approx.)', per, u), { label: 'Eccentricity e', value: c / A }, len('Focal distance c (centre to focus)', c, u), len('Distance between foci', 2 * c, u), len('Semi-latus rectum b²/a', (B * B) / A, u)];
    },
    formula: 'A = πab; P ≈ π(a + b)(1 + 3h/(10 + √(4 − 3h))), h = ((a − b)/(a + b))²; e = √(1 − b²/a²)',
    note: 'If b > a the axes are swapped automatically.' }),

  shape({ id: 'parallelogram-calculator', name: 'Parallelogram calculator', group: 'Lines, angles and polygons',
    desc: 'Area, perimeter, height and both diagonals of a parallelogram from two sides and the angle between them.',
    keywords: ['parallelogram', 'area of parallelogram', 'samantar chaturbhuj', 'diagonals', 'base height'],
    inputs: [P('a', 'Side a (base)', 8), P('b', 'Side b', 5), P('t', 'Angle between a and b (°)', 60, { lt: 180 })],
    f({ a, b, t }, u) {
      const th = rad(t);
      const sin = Math.sin(th);
      const cos = t === 90 ? 0 : Math.cos(th);
      return [area('Area', a * b * sin, u), len('Perimeter', 2 * (a + b), u), len('Height (to base a)', b * sin, u), len('Long diagonal', Math.sqrt(a * a + b * b + 2 * a * b * Math.abs(cos)), u), len('Short diagonal', Math.sqrt(Math.max(0, a * a + b * b - 2 * a * b * Math.abs(cos))), u), { label: 'Other angle', value: 180 - t, unit: '°' }];
    },
    formula: 'A = ab·sin θ, P = 2(a + b), d² = a² + b² ± 2ab·cos θ' }),

  shape({ id: 'trapezoid-calculator', name: 'Trapezoid (trapezium) calculator', group: 'Lines, angles and polygons',
    desc: 'Area, height, angles, median and diagonals of a trapezoid from its two parallel sides and two legs.',
    keywords: ['trapezoid', 'trapezium', 'samlamb chaturbhuj', 'area of trapezium', 'parallel sides'],
    inputs: [P('a', 'Base a (parallel side)', 10), P('b', 'Base b (parallel side)', 6), P('c', 'Leg c', 5), P('d', 'Leg d', 5)],
    f({ a, b, c, d }, u) {
      if (a === b) fail('The parallel sides must differ (equal bases make a parallelogram, which needs an angle)');
      const [L, S_] = a > b ? [a, b] : [b, a];
      const e = L - S_;
      const [x, y, z] = [e, c, d].sort((p, q) => q - p);
      if (!(y + z > x)) fail('These sides cannot form a trapezoid: legs c, d and the base difference |a − b| must form a triangle');
      const h = (2 * heron(e, c, d)) / e;
      const p = (e * e + c * c - d * d) / (2 * e);
      const d1 = Math.hypot(p + S_, h);
      const d2 = Math.hypot(L - p, h);
      return [
        area('Area', ((a + b) / 2) * h, u), len('Height', h, u), len('Perimeter', a + b + c + d, u), len('Median (midline)', (a + b) / 2, u),
        len('Diagonal 1', d1, u), len('Diagonal 2', d2, u),
        angRow('Angle between long base and leg c', Math.atan2(h, p)), angRow('Angle between long base and leg d', Math.atan2(h, e - p)),
      ];
    },
    formula: 'A = (a + b)/2 × h; h from the triangle with sides |a − b|, c, d' }),

  shape({ id: 'rhombus-calculator', name: 'Rhombus calculator', group: 'Lines, angles and polygons',
    desc: 'Side, area, perimeter, height and angles of a rhombus from its two diagonals.',
    keywords: ['rhombus', 'area of rhombus', 'diagonals', 'samchaturbhuj', 'diamond shape'],
    inputs: [P('p', 'Diagonal p', 8), P('q', 'Diagonal q', 6)],
    f({ p, q }, u) {
      const s = Math.hypot(p, q) / 2;
      const A = (p * q) / 2;
      return [len('Side', s, u), area('Area', A, u), len('Perimeter', 4 * s, u), len('Height', A / s, u), len('Inradius', A / (2 * s), u), angRow('Angle (at ends of p)', 2 * Math.atan(q / p)), angRow('Angle (at ends of q)', 2 * Math.atan(p / q))];
    },
    formula: 'A = pq/2, side = √(p² + q²)/2, h = A/side' }),

  shape({ id: 'kite-calculator', name: 'Kite calculator', group: 'Lines, angles and polygons',
    desc: 'Area, perimeter, diagonals and angles of a kite from its two side lengths and the angle between them.',
    keywords: ['kite', 'area of kite', 'deltoid', 'patang', 'diagonals'],
    inputs: [P('a', 'Side a (pair of equal sides)', 5), P('b', 'Side b (other pair)', 8), P('t', 'Angle between a and b (°)', 90, { lt: 180 })],
    f({ a, b, t }, u) {
      const th = rad(t);
      const A = a * b * Math.sin(th);
      const p = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(th));
      const q = (2 * A) / p;
      const apexA = 2 * Math.asin(Math.min(1, q / (2 * a)));
      const apexB = 2 * Math.asin(Math.min(1, q / (2 * b)));
      return [area('Area', A, u), len('Perimeter', 2 * (a + b), u), len('Symmetry diagonal', p, u), len('Cross diagonal', q, u), { label: 'Angle between a and b (two equal corners)', value: t, unit: '°' }, angRow('Angle between the two a sides', apexA), angRow('Angle between the two b sides', apexB)];
    },
    formula: 'A = ab·sin θ = (p × q)/2; p² = a² + b² − 2ab·cos θ',
    note: 'If the shape is concave (a dart), the angles reported are for the convex kite with the same sides.' }),

  shape({ id: 'regular-polygon-calculator', name: 'Regular polygon calculator', group: 'Lines, angles and polygons',
    desc: 'Area, perimeter, apothem, circumradius and angles of a regular polygon with n sides.',
    keywords: ['regular polygon', 'pentagon', 'hexagon', 'octagon', 'apothem', 'interior angle', 'bahubhuj', 'n-gon'],
    inputs: [N('n', 'Number of sides', 6, { min: 3, max: 1000000, step: 1 }), P('s', 'Side length', 4)],
    f({ n, s }, u) {
      if (!Number.isInteger(n)) fail('Number of sides must be a whole number');
      const g = ngon(n, s);
      const NAMES = { 3: 'Equilateral triangle', 4: 'Square', 5: 'Pentagon', 6: 'Hexagon', 7: 'Heptagon', 8: 'Octagon', 9: 'Nonagon', 10: 'Decagon', 12: 'Dodecagon' };
      return [
        NAMES[n] && { label: 'Shape', value: NAMES[n] },
        area('Area', g.area, u), len('Perimeter', n * s, u), len('Apothem (inradius)', g.apothem, u), len('Circumradius', g.R, u),
        { label: 'Interior angle', value: ((n - 2) * 180) / n, unit: '°' }, { label: 'Exterior angle', value: 360 / n, unit: '°' },
        { label: 'Sum of interior angles', value: (n - 2) * 180, unit: '°' }, { label: 'Number of diagonals', value: (n * (n - 3)) / 2, fmt: 'int' },
      ];
    },
    formula: 'A = ns²/(4·tan(π/n)), apothem = s/(2·tan(π/n)), R = s/(2·sin(π/n)), interior angle = (n − 2)·180°/n' }),

  

  shape({ id: 'circular-segment-calculator', name: 'Circular segment calculator', group: 'Circles',
    desc: 'Area, chord, arc length and central angle of a circular segment from radius and either height or angle.',
    keywords: ['circular segment', 'segment area', 'sagitta', 'chord height', 'vrittkhand', 'cap of circle' , 'Chord length calculator', 'chord length', 'chord of circle', 'jeeva', 'distance from centre'],
    inputs: [P('r', 'Radius', 10), S('k', 'Known', [['h', 'Segment height (sagitta)'], ['t', 'Central angle (°)']]), P('x', 'Value', 4)],
    f({ r, k, x }, u) {
      let th;
      if (k === 'h') {
        if (x > 2 * r) fail('Height cannot exceed the diameter');
        th = 2 * Math.acos((r - x) / r);
      } else {
        if (x > 360) fail('Angle must be at most 360°');
        th = rad(x);
      }
      const h = r * (1 - Math.cos(th / 2));
      return [area('Segment area', segmentArea(r, th), u), len('Chord length', 2 * r * Math.sin(th / 2), u), len('Arc length', r * th, u),
        len('Distance from centre to chord', r * Math.abs(Math.cos(th / 2)), u), len('Height (sagitta)', h, u), angRow('Central angle', th), { label: 'Fraction of circle area', value: (segmentArea(r, th) / (PI * r * r)) * 100, unit: '%' }];
    },
    formula: 'Area = ½r²(θ − sin θ); h = r(1 − cos(θ/2)); chord = 2r·sin(θ/2)' }),

  shape({ id: 'annulus-calculator', name: 'Annulus (ring) calculator', group: 'Circles',
    desc: 'Area, width and circumferences of an annulus (ring) between two concentric circles.',
    keywords: ['annulus', 'ring area', 'washer', 'donut area', 'concentric circles', 'valay'],
    inputs: [P('R', 'Outer radius R', 10), P('r', 'Inner radius r', 6)],
    f({ R, r }, u) {
      if (r >= R) fail('Inner radius must be smaller than the outer radius');
      return [area('Area', PI * (R * R - r * r), u), len('Width (R − r)', R - r, u), len('Outer circumference', 2 * PI * R, u), len('Inner circumference', 2 * PI * r, u), len('Mean radius', (R + r) / 2, u), len('Longest chord inside ring', 2 * Math.sqrt(R * R - r * r), u)];
    },
    formula: 'A = π(R² − r²)' }),
  // ---- 3D shapes ----
  shape({ id: 'cube-calculator', name: 'Cube calculator', group: 'Solid figures',
    desc: 'Volume, surface area and diagonals of a cube from its edge, volume, surface area or diagonal.',
    keywords: ['cube', 'volume of cube', 'surface area of cube', 'ghan', 'space diagonal', 'a cubed'],
    inputs: [S('k', 'Known', [['a', 'Edge'], ['V', 'Volume'], ['S', 'Surface area'], ['d', 'Space diagonal']]), P('x', 'Value', 4)],
    f({ k, x }, u) {
      const a = { a: x, V: Math.cbrt(x), S: Math.sqrt(x / 6), d: x / Math.sqrt(3) }[k];
      const V = a ** 3;
      return [len('Edge', a, u), vol('Volume', V, u), litres(V, u), area('Surface area', 6 * a * a, u), len('Face diagonal', a * Math.SQRT2, u), len('Space diagonal', a * Math.sqrt(3), u), len('Inscribed sphere radius', a / 2, u), len('Circumscribed sphere radius', (a * Math.sqrt(3)) / 2, u)];
    },
    formula: 'V = a³, S = 6a², space diagonal = a√3' }),

  shape({ id: 'cuboid-calculator', name: 'Cuboid (rectangular box) calculator', group: 'Solid figures',
    desc: 'Volume, surface area and diagonals of a cuboid (rectangular prism) from length, width and height.',
    keywords: ['cuboid', 'rectangular prism', 'box volume', 'ghanabh', 'volume of box', 'lbh'],
    inputs: [P('l', 'Length', 5), P('w', 'Width', 4), P('h', 'Height', 3)],
    f({ l, w, h }, u) {
      const V = l * w * h;
      return [vol('Volume', V, u), litres(V, u), area('Surface area', 2 * (l * w + w * h + l * h), u), area('Lateral surface area', 2 * h * (l + w), u), len('Space diagonal', Math.hypot(l, w, h), u), len('Total edge length', 4 * (l + w + h), u)];
    },
    formula: 'V = lwh, S = 2(lw + wh + lh), d = √(l² + w² + h²)' }),

  shape({ id: 'sphere-calculator', name: 'Sphere calculator', group: 'Solid figures',
    desc: 'Volume, surface area, diameter and circumference of a sphere from any one of them.',
    keywords: ['sphere', 'ball', 'volume of sphere', 'surface area of sphere', 'gola', 'golak', '4/3 pi r cubed'],
    inputs: [S('k', 'Known', [['r', 'Radius'], ['d', 'Diameter'], ['V', 'Volume'], ['S', 'Surface area'], ['C', 'Circumference']]), P('x', 'Value', 5)],
    f({ k, x }, u) {
      const r = { r: x, d: x / 2, V: Math.cbrt((3 * x) / (4 * PI)), S: Math.sqrt(x / (4 * PI)), C: x / (2 * PI) }[k];
      const V = (4 / 3) * PI * r ** 3;
      return [len('Radius', r, u), len('Diameter', 2 * r, u), vol('Volume', V, u), litres(V, u), area('Surface area', 4 * PI * r * r, u), len('Great-circle circumference', 2 * PI * r, u)];
    },
    formula: 'V = (4/3)πr³, S = 4πr²' }),

  shape({ id: 'hemisphere-calculator', name: 'Hemisphere calculator', group: 'Solid figures',
    desc: 'Volume, curved surface area and total surface area of a hemisphere from its radius.',
    keywords: ['hemisphere', 'half sphere', 'ardhgolak', 'dome volume', 'bowl volume'],
    inputs: [P('r', 'Radius', 5)],
    f({ r }, u) {
      const V = (2 / 3) * PI * r ** 3;
      return [vol('Volume', V, u), litres(V, u), area('Curved surface area', 2 * PI * r * r, u), area('Base area', PI * r * r, u), area('Total surface area', 3 * PI * r * r, u), len('Centroid height above base', (3 * r) / 8, u)];
    },
    formula: 'V = (2/3)πr³, curved S = 2πr², total S = 3πr²' }),

  shape({ id: 'cylinder-calculator', name: 'Cylinder calculator', group: 'Solid figures',
    desc: 'Volume, lateral and total surface area of a right circular cylinder from its radius and height.',
    keywords: ['cylinder', 'volume of cylinder', 'surface area of cylinder', 'belan', 'pipe volume', 'pi r squared h'],
    inputs: [P('r', 'Radius', 3), P('h', 'Height', 10)],
    f({ r, h }, u) {
      const V = PI * r * r * h;
      return [vol('Volume', V, u), litres(V, u), area('Lateral (curved) surface area', 2 * PI * r * h, u), area('Base area', PI * r * r, u), area('Total surface area', 2 * PI * r * (r + h), u), len('Diagonal through axis', Math.hypot(2 * r, h), u)];
    },
    formula: 'V = πr²h, lateral S = 2πrh, total S = 2πr(r + h)' }),

  shape({ id: 'cone-calculator', name: 'Cone calculator', group: 'Solid figures',
    desc: 'Volume, slant height and surface areas of a right circular cone from its radius and height.',
    keywords: ['cone', 'volume of cone', 'slant height', 'shanku', 'surface area of cone', 'one third pi r squared h'],
    inputs: [P('r', 'Base radius', 3), P('h', 'Height', 4)],
    f({ r, h }, u) {
      const l = Math.hypot(r, h);
      const V = (PI * r * r * h) / 3;
      return [vol('Volume', V, u), litres(V, u), len('Slant height', l, u), area('Lateral surface area', PI * r * l, u), area('Base area', PI * r * r, u), area('Total surface area', PI * r * (r + l), u), angRow('Apex angle', 2 * Math.atan(r / h))];
    },
    formula: 'V = πr²h/3, l = √(r² + h²), lateral S = πrl' }),

  shape({ id: 'frustum-calculator', name: 'Frustum of a cone calculator', group: 'Solid figures',
    desc: 'Volume, slant height and surface area of a truncated cone (frustum) from both radii and the height.',
    keywords: ['frustum', 'truncated cone', 'bucket volume', 'cone frustum', 'shanku chhinnak'],
    inputs: [P('R', 'Bottom radius R', 5), P('r', 'Top radius r', 3), P('h', 'Height', 6)],
    f({ R, r, h }, u) {
      const l = Math.hypot(R - r, h);
      const V = (PI * h * (R * R + R * r + r * r)) / 3;
      return [vol('Volume', V, u), litres(V, u), len('Slant height', l, u), area('Lateral surface area', PI * (R + r) * l, u), area('Total surface area', PI * ((R + r) * l + R * R + r * r), u), area('Top area', PI * r * r, u), area('Bottom area', PI * R * R, u)];
    },
    formula: 'V = πh(R² + Rr + r²)/3, l = √((R − r)² + h²), lateral S = π(R + r)l' }),

  shape({ id: 'pyramid-calculator', name: 'Pyramid calculator', group: 'Solid figures',
    desc: 'Volume, slant height, edge length and surface area of a right pyramid with a regular polygon base.',
    keywords: ['pyramid', 'square pyramid', 'volume of pyramid', 'pyramid volume', 'tetrahedron', 'slant height'],
    inputs: [N('n', 'Number of base sides', 4, { min: 3, max: 1000, step: 1 }), P('s', 'Base edge', 6), P('h', 'Height', 4)],
    f({ n, s, h }, u) {
      if (!Number.isInteger(n)) fail('Number of base sides must be a whole number');
      const g = ngon(n, s);
      const slant = Math.hypot(h, g.apothem);
      const lat = (n * s * slant) / 2;
      const V = (g.area * h) / 3;
      return [vol('Volume', V, u), litres(V, u), area('Base area', g.area, u), len('Slant height (face height)', slant, u), len('Lateral edge', Math.hypot(h, g.R), u), area('Lateral surface area', lat, u), area('Total surface area', lat + g.area, u)];
    },
    formula: 'V = (base area × h)/3; slant = √(h² + apothem²); lateral S = ½ × perimeter × slant' }),

  shape({ id: 'prism-calculator', name: 'Prism calculator', group: 'Solid figures',
    desc: 'Volume and surface area of a right prism with a regular polygon cross-section (triangular, hexagonal…).',
    keywords: ['prism', 'triangular prism', 'hexagonal prism', 'volume of prism', 'prism volume', 'regular prism'],
    inputs: [N('n', 'Number of sides of the base', 3, { min: 3, max: 1000, step: 1 }), P('s', 'Base edge', 4), P('L', 'Length (height of prism)', 10)],
    f({ n, s, L }, u) {
      if (!Number.isInteger(n)) fail('Number of sides must be a whole number');
      const g = ngon(n, s);
      const V = g.area * L;
      return [vol('Volume', V, u), litres(V, u), area('Base area', g.area, u), area('Lateral surface area', n * s * L, u), area('Total surface area', n * s * L + 2 * g.area, u), { label: 'Faces, edges, vertices', value: `${n + 2}, ${3 * n}, ${2 * n}` }];
    },
    formula: 'V = base area × length; S = perimeter × length + 2 × base area' }),

  shape({ id: 'torus-calculator', name: 'Torus calculator', group: 'Solid figures',
    desc: 'Volume and surface area of a torus (ring/donut) from its major and minor radii.',
    keywords: ['torus', 'donut', 'doughnut', 'ring volume', 'tyre volume', 'o-ring'],
    inputs: [P('R', 'Major radius R (centre to tube centre)', 10), P('r', 'Minor radius r (tube)', 3)],
    f({ R, r }, u) {
      if (r > R) fail('Tube radius r must not exceed the major radius R');
      const V = 2 * PI * PI * R * r * r;
      return [vol('Volume', V, u), litres(V, u), area('Surface area', 4 * PI * PI * R * r, u), len('Outer radius (R + r)', R + r, u), len('Inner radius (R − r)', R - r, u)];
    },
    formula: 'V = 2π²Rr², S = 4π²Rr' }),

  shape({ id: 'capsule-calculator', name: 'Capsule calculator', group: 'Solid figures',
    desc: 'Volume and surface area of a capsule (a cylinder with hemispherical ends).',
    keywords: ['capsule', 'spherocylinder', 'pill shape', 'stadium solid', 'tank with round ends'],
    inputs: [P('r', 'Radius', 2), N('a', 'Cylinder length (between the ends)', 6, { min: 0 })],
    f({ r, a }, u) {
      const V = PI * r * r * ((4 / 3) * r + a);
      return [vol('Volume', V, u), litres(V, u), area('Surface area', 2 * PI * r * (2 * r + a), u), len('Total length', a + 2 * r, u)];
    },
    formula: 'V = πr²(4r/3 + a), S = 2πr(2r + a)' }),

  shape({ id: 'ellipsoid-calculator', name: 'Ellipsoid calculator', group: 'Solid figures',
    desc: 'Volume and approximate surface area of an ellipsoid from its three semi-axes.',
    keywords: ['ellipsoid', 'spheroid', 'egg volume', 'oblate', 'prolate', 'volume of ellipsoid'],
    inputs: [P('a', 'Semi-axis a', 5), P('b', 'Semi-axis b', 4), P('c', 'Semi-axis c', 3)],
    f({ a, b, c }, u) {
      const p = 1.6075;
      const S = 4 * PI * (((a * b) ** p + (a * c) ** p + (b * c) ** p) / 3) ** (1 / p);
      const V = (4 / 3) * PI * a * b * c;
      const kind = a === b && b === c ? 'Sphere' : a === b || b === c || a === c ? 'Spheroid' : 'Scalene (triaxial) ellipsoid';
      return [vol('Volume', V, u), litres(V, u), area('Surface area (approx.)', S, u), { label: 'Type', value: kind }];
    },
    formula: 'V = (4/3)πabc; S ≈ 4π((aᵖbᵖ + aᵖcᵖ + bᵖcᵖ)/3)^(1/p), p = 1.6075 (Knud Thomsen, error ≤ 1.06%)' }),

  { id: 'tank-volume-calculator', name: 'Tank volume calculator (full or partly filled)', type: 'calc', group: 'Solid figures',
    desc: 'Total and filled volume in litres and gallons for vertical or horizontal cylinder, rectangular and spherical tanks.',
    keywords: ['tank volume', 'water tank capacity', 'horizontal cylinder', 'oil tank', 'partially filled tank', 'tanki', 'litres in tank', 'fuel tank' , 'Water tank capacity calculator', 'water tank', 'tank capacity', 'sump', 'overhead tank', 'litres', 'cylindrical tank', 'horizontal tank', 'gallons'],
    inputs: [
      S('shape', 'Tank shape', [['hcyl', 'Horizontal cylinder'], ['vcyl', 'Vertical cylinder'], ['rect', 'Rectangular'], ['sphere', 'Sphere']]),
      P('d', 'Diameter (cylinder, sphere)', 1.2), P('len', 'Length (horizontal cylinder, rectangular)', 3), P('w', 'Width (rectangular)', 1),
      P('h', 'Height (vertical cylinder, rectangular)', 2), OPT('fill', 'Liquid depth (blank = full)', 0.4), S('u', 'Unit', UNITS, 'm'),
    ],
    compute({ shape: sh, d, len: L, w, h, fill, u }) {
      const { total, filled, maxFill } = tankVolume(sh, { d, len: L, w, h }, fill);
      const toL = LEN_M[u] ** 3 * 1000;
      return [
        { label: 'Filled volume', value: filled * toL, unit: 'L' },
        { label: 'Filled (US gallons)', value: (filled * toL) / 3.785411784, unit: 'gal' },
        { label: 'Fill level', value: (filled / total) * 100, unit: '%' },
        { label: 'Total capacity', value: total * toL, unit: 'L' },
        { label: 'Total capacity (US gallons)', value: (total * toL) / 3.785411784, unit: 'gal' },
        { label: 'Total capacity (Imperial gallons)', value: (total * toL) / 4.54609, unit: 'gal' },
        vol('Total volume', total, u),
        len('Maximum liquid depth', maxFill, u),
        { label: 'Empty space', value: (total - filled) * toL, unit: 'L' },
      ];
    },
    formula: 'Horizontal cylinder: V = L[r²·acos((r − h)/r) − (r − h)√(2rh − h²)]; sphere cap: πh²(3r − h)/3; vertical/rectangular: base area × depth',
    note: 'Only the dimensions for the chosen shape are used. 1 m³ = 1000 L; 1 US gal = 3.785 L.' },
  // ---- Triangles and trig ----
  { id: 'triangle-solver', name: 'Triangle solver (SSS, SAS, ASA, AAS, SSA)', type: 'calc', group: 'Triangles',
    desc: 'Solve any triangle from three known sides/angles, including both solutions of the ambiguous SSA case.',
    keywords: ['triangle solver', 'solve triangle', 'sss', 'sas', 'asa', 'aas', 'ssa', 'ambiguous case', 'missing side', 'missing angle' , 'Law of cosines calculator', 'law of cosines', 'cosine rule', 'cosine law', 'cos rule', 'Law of sines calculator', 'law of sines', 'sine rule', 'sine law', 'sin rule', 'oblique triangle', 'Triangle calculator (Heron’s formula)', 'triangle calculator', 'triangle area', 'heron formula', 'three sides', 'tribhuj', 'tribhuj ka kshetrafal', 'scalene', 'isosceles', 'equilateral'],
    inputs: [OPT('a', 'Side a', 7), OPT('b', 'Side b', 10), OPT('c', 'Side c'), OPT('A', 'Angle A (°, opposite a)', 40), OPT('B', 'Angle B (°, opposite b)'), OPT('C', 'Angle C (°, opposite c)')],
    compute(v) {
      const { case: kind, solutions } = solveTriangle(v);
      const props = (s) => {
        const ar = 0.5 * s.a * s.b * Math.sin((s.C * PI) / 180);
        const heights = [s.a, s.b, s.c].map((side) => (2 * ar) / side);
        const medians = [
          0.5 * Math.sqrt(Math.max(0, 2 * s.b * s.b + 2 * s.c * s.c - s.a * s.a)),
          0.5 * Math.sqrt(Math.max(0, 2 * s.a * s.a + 2 * s.c * s.c - s.b * s.b)),
          0.5 * Math.sqrt(Math.max(0, 2 * s.a * s.a + 2 * s.b * s.b - s.c * s.c)),
        ];
        return [s.a, s.b, s.c, s.A, s.B, s.C, ar, s.a + s.b + s.c, ...heights, ...medians];
      };
      const names = ['Side a', 'Side b', 'Side c', 'Angle A (°)', 'Angle B (°)', 'Angle C (°)', 'Area', 'Perimeter',
        'Height to side a', 'Height to side b', 'Height to side c', 'Median to side a', 'Median to side b', 'Median to side c'];
      const p1 = props(solutions[0]);
      const rows = [
        { label: 'Case', value: kind },
        { label: 'Number of triangles', value: solutions.length, fmt: 'int' },
        ...names.map((n, i) => ({ label: solutions.length > 1 ? `${n} (solution 1)` : n, value: p1[i], unit: i >= 3 && i <= 5 ? '°' : undefined })).map((r) => (r.unit ? r : { label: r.label, value: r.value })),
      ];
      if (solutions.length === 1) return rows;
      const p2 = props(solutions[1]);
      return { rows, table: { head: ['Quantity', 'Solution 1', 'Solution 2'], rows: names.map((n, i) => [n, p1[i], p2[i]]) }, note: 'SSA ambiguous case: two different triangles fit the given values.' };
    },
    formula: 'Law of sines a/sin A = b/sin B = c/sin C; law of cosines c² = a² + b² − 2ab·cos C; hₐ = 2A/a; mₐ = ½√(2b² + 2c² − a²); angles sum to 180°.',
    note: 'Fill in exactly three values, at least one of them a side. Leave the others blank.' },

  shape({ id: 'right-triangle-calculator', name: 'Right triangle calculator', group: 'Triangles',
    desc: 'Solve a right triangle from any two values (legs, hypotenuse or an acute angle): sides, angles, area, altitude.',
    keywords: ['right triangle', 'right angled triangle', 'samkon tribhuj', 'hypotenuse', 'legs', 'soh cah toa' , 'Pythagorean theorem calculator', 'pythagoras', 'pythagorean theorem', 'a2+b2=c2', 'baudhayan', 'pythagorean triple'],
    inputs: [OPT('a', 'Leg a', 3), OPT('b', 'Leg b', 4), OPT('c', 'Hypotenuse c'), OPT('A', 'Angle A (°, opposite a)')],
    f({ a, b, c, A }, u) {
      const given = [a, b, c, A].filter((x) => x != null).length;
      if (given !== 2) fail('Enter exactly two values');
      for (const [x, n] of [[a, 'a'], [b, 'b'], [c, 'c']]) if (x != null && !(x > 0)) fail(`${n} must be greater than 0`);
      if (A != null && !(A > 0 && A < 90)) fail('Angle A must be between 0° and 90°');
      const t = A != null ? (A * PI) / 180 : null;
      if (a != null && b != null) c = Math.hypot(a, b);
      else if (a != null && c != null) { if (!(c > a)) fail('The hypotenuse must be the longest side'); b = Math.sqrt(c * c - a * a); }
      else if (b != null && c != null) { if (!(c > b)) fail('The hypotenuse must be the longest side'); a = Math.sqrt(c * c - b * b); }
      else if (a != null) { c = a / Math.sin(t); b = a / Math.tan(t); }
      else if (b != null) { a = b * Math.tan(t); c = b / Math.cos(t); }
      else if (c != null) { a = c * Math.sin(t); b = c * Math.cos(t); }
      else fail('Enter at least one side');
      const Ar = Math.atan2(a, b);
      const integerSide = (side) => Math.abs(side - Math.round(side)) <= 1e-10 * Math.max(1, side);
      const triple = [a, b, c].every(integerSide) && Math.abs(a * a + b * b - c * c) <= 1e-10 * Math.max(1, c * c);
      return [len('Leg a', a, u), len('Leg b', b, u), len('Hypotenuse c', c, u), angRow('Angle A', Ar), angRow('Angle B', PI / 2 - Ar), area('Area', (a * b) / 2, u), len('Perimeter', a + b + c, u), len('Altitude to hypotenuse', (a * b) / c, u), len('Inradius', (a + b - c) / 2, u), len('Circumradius (c/2)', c / 2, u), { label: 'Pythagorean triple', value: triple ? 'Yes' : 'No' }];
    },
    formula: 'c² = a² + b²; integer side lengths satisfying this exactly form a Pythagorean triple; sin A = a/c, cos A = b/c, tan A = a/b' }),

  

  shape({ id: 'special-right-triangles', name: 'Special right triangles (30-60-90, 45-45-90)', group: 'Triangles',
    desc: 'All sides, area and perimeter of a 30-60-90 or 45-45-90 triangle from any one side, with exact ratios.',
    keywords: ['30 60 90', '45 45 90', 'special triangles', 'isosceles right triangle', 'side ratios', '1 root3 2'],
    inputs: [S('t', 'Triangle', [['3060', '30-60-90'], ['45', '45-45-90']]), S('k', 'Known side', [['s', 'Short leg (opposite 30°) / leg'], ['l', 'Long leg (opposite 60°)'], ['h', 'Hypotenuse']]), P('x', 'Length', 5)],
    f({ t, k, x }, u) {
      if (t === '45') {
        const leg = k === 'h' ? x / Math.SQRT2 : x;
        return [{ label: 'Ratio', value: '1 : 1 : √2' }, len('Each leg', leg, u), len('Hypotenuse', leg * Math.SQRT2, u), area('Area', (leg * leg) / 2, u), len('Perimeter', leg * (2 + Math.SQRT2), u)];
      }
      const s = { s: x, l: x / Math.sqrt(3), h: x / 2 }[k];
      return [{ label: 'Ratio', value: '1 : √3 : 2' }, len('Short leg (opposite 30°)', s, u), len('Long leg (opposite 60°)', s * Math.sqrt(3), u), len('Hypotenuse', 2 * s, u), area('Area', (s * s * Math.sqrt(3)) / 2, u), len('Perimeter', s * (3 + Math.sqrt(3)), u)];
    },
    formula: '30-60-90: x : x√3 : 2x. 45-45-90: x : x : x√2.',
    note: 'For 45-45-90, "Short leg" and "Long leg" both mean a leg.' }),

  { id: 'trig-functions-calculator', name: 'Trigonometric functions calculator', type: 'calc', group: 'Trigonometry',
    desc: 'sin, cos, tan, csc, sec and cot of an angle in degrees or radians, with exact values for special angles.',
    keywords: ['sin', 'cos', 'tan', 'trigonometry', 'trikonmiti', 'cosec', 'sec', 'cot', 'trig ratios', 'sine cosine'],
    inputs: [T('x', 'Angle', '30', { help: 'A number or expression such as pi/6' }), ANG],
    compute({ x, au }) {
      const v = compile(String(x).trim(), { vars: [] })({});
      if (!Number.isFinite(v)) fail('Enter a finite angle');
      if (Math.abs(v) > 1e15) fail('Angle is too large for meaningful precision');
      const dg = au === 'deg' ? v : (v * 180) / PI;
      const exact = au === 'deg' || Math.abs(dg - Math.round(dg)) < 1e-9 ? specialTrig(Math.round(dg * 1e9) / 1e9) : null;
      const r = au === 'deg' ? (v * PI) / 180 : v;
      const sin = exact ? (exact.sin === '0' ? 0 : Math.sin(r)) : Math.sin(r);
      const cos = exact ? (exact.cos === '0' ? 0 : Math.cos(r)) : Math.cos(r);
      const nd = 'Not defined';
      const show = (name, num, ex) => ({ label: name, value: ex === nd || !Number.isFinite(num) ? nd : ex && ex !== fnum(num) ? `${ex} ≈ ${fnum(num)}` : num });
      return [
        show('sin', sin, exact?.sin), show('cos', cos, exact?.cos),
        show('tan', cos === 0 ? NaN : sin / cos, exact?.tan), show('csc', sin === 0 ? NaN : 1 / sin, exact?.csc),
        show('sec', cos === 0 ? NaN : 1 / cos, exact?.sec), show('cot', sin === 0 ? NaN : cos / sin, exact?.cot),
        { label: au === 'deg' ? 'In radians' : 'In degrees', value: au === 'deg' ? r : dg },
        { label: 'Quadrant', value: quadrant(dg) },
      ];
    },
    formula: 'tan = sin/cos, csc = 1/sin, sec = 1/cos, cot = cos/sin' },

  { id: 'inverse-trig-calculator', name: 'Inverse trig calculator (arcsin, arccos, arctan)', type: 'calc', group: 'Trigonometry',
    desc: 'Principal angle for arcsin, arccos, arctan, arccsc, arcsec or arccot of a value, in degrees and radians.',
    keywords: ['arcsin', 'arccos', 'arctan', 'inverse sine', 'sin inverse', 'tan inverse', 'inverse trigonometry', 'angle from ratio'],
    inputs: [S('fn', 'Function', [['asin', 'arcsin'], ['acos', 'arccos'], ['atan', 'arctan'], ['acsc', 'arccsc'], ['asec', 'arcsec'], ['acot', 'arccot']]), N('x', 'Value', 0.5)],
    compute({ fn, x }) {
      let t;
      if (fn === 'asin' || fn === 'acos') {
        if (Math.abs(x) > 1) fail(`${fn === 'asin' ? 'arcsin' : 'arccos'} needs a value between −1 and 1`);
        t = fn === 'asin' ? Math.asin(x) : Math.acos(x);
      } else if (fn === 'atan') t = Math.atan(x);
      else if (fn === 'acot') t = x === 0 ? PI / 2 : Math.atan(1 / x) + (x < 0 ? PI : 0);
      else {
        if (Math.abs(x) < 1) fail(`${fn === 'acsc' ? 'arccsc' : 'arcsec'} needs |value| ≥ 1`);
        t = fn === 'acsc' ? Math.asin(1 / x) : Math.acos(1 / x);
      }
      const dg = (t * 180) / PI;
      const gen = { asin: `θ = ${fnum(dg)}° + 360°k or ${fnum(180 - dg)}° + 360°k`, acos: `θ = ±${fnum(dg)}° + 360°k`, atan: `θ = ${fnum(dg)}° + 180°k`, acot: `θ = ${fnum(dg)}° + 180°k`, acsc: `θ = ${fnum(dg)}° + 360°k or ${fnum(180 - dg)}° + 360°k`, asec: `θ = ±${fnum(dg)}° + 360°k` }[fn];
      return [
        { label: 'Angle (degrees)', value: Math.abs(dg - Math.round(dg)) < 1e-10 ? Math.round(dg) : dg, unit: '°' },
        { label: 'Angle (radians)', value: t },
        { label: 'As DMS', value: toDMS(dg) },
        { label: 'All solutions', value: gen },
      ];
    },
    formula: 'Principal ranges: arcsin, arccsc ∈ [−90°, 90°]; arccos, arcsec, arccot ∈ [0°, 180°]; arctan ∈ (−90°, 90°)' },

  

  

  { id: 'unit-circle-calculator', name: 'Unit circle calculator', type: 'calc', group: 'Trigonometry',
    desc: 'Point (cos θ, sin θ) on the unit circle, quadrant, reference angle and exact coordinates for special angles.',
    keywords: ['unit circle', 'reference angle', 'coterminal angle', 'quadrant', 'cos sin coordinates', 'ekak vritt'],
    inputs: [T('x', 'Angle', '135', { help: 'A number or expression such as 3pi/4' }), ANG],
    compute({ x, au }) {
      const v = compile(String(x).trim(), { vars: [] })({});
      if (!Number.isFinite(v) || Math.abs(v) > 1e15) fail('Enter a finite angle');
      const dg = au === 'deg' ? v : (v * 180) / PI;
      const co = ((dg % 360) + 360) % 360;
      const ex = Math.abs(dg - Math.round(dg)) < 1e-9 ? specialTrig(Math.round(dg)) : null;
      const r = (co * PI) / 180;
      const cs = ex?.cos === '0' ? 0 : Math.cos(r);
      const sn = ex?.sin === '0' ? 0 : Math.sin(r);
      const ref = co <= 90 ? co : co <= 180 ? 180 - co : co <= 270 ? co - 180 : 360 - co;
      const piFrac = approxPi(co);
      return [
        { label: 'Point (cos θ, sin θ)', value: ex ? `(${ex.cos}, ${ex.sin})` : `(${fnum(cs)}, ${fnum(sn)})` },
        ex && { label: 'Decimal point', value: `(${fnum(cs)}, ${fnum(sn)})` },
        { label: 'Quadrant', value: quadrant(dg) },
        { label: 'Coterminal angle in [0°, 360°)', value: co, unit: '°' },
        { label: 'Reference angle', value: ref, unit: '°' },
        { label: 'Radians', value: piFrac ? `${piFrac} ≈ ${fnum(r)}` : r },
        { label: 'tan θ', value: Math.abs(cs) < 1e-15 ? 'Not defined' : ex ? ex.tan : sn / cs },
      ];
    },
    formula: '(x, y) = (cos θ, sin θ); reference angle is the acute angle to the x-axis' },

  
  // ---- Circles and coordinates ----
  shape({ id: 'arc-length-calculator', name: 'Arc length calculator', group: 'Circles',
    desc: 'Arc length from radius and central angle, or the angle or radius from the other two.',
    keywords: ['arc length', 'length of arc', 'chaap', 'central angle', 'radian measure', 's = r theta' , 'Circle sector calculator', 'sector calculator', 'sector', 'sector area', 'pie slice', 'trijyakhand'],
    inputs: [S('find', 'Find', [['s', 'Arc length (from r and θ)'], ['t', 'Angle (from r and arc)'], ['r', 'Radius (from arc and θ)']]), OPT('r', 'Radius r', 10), OPT('t', 'Central angle θ', 90), OPT('s', 'Arc length s'), ANG],
    f({ find, r, t, s, au }, u) {
      const need = (v, n) => { if (v == null) fail(`Enter ${n}`); if (!(v > 0)) fail(`${n} must be greater than 0`); return v; };
      let th;
      if (find === 's') { need(r, 'the radius'); th = rad(need(t, 'the angle'), au); s = r * th; }
      else if (find === 't') { need(r, 'the radius'); need(s, 'the arc length'); th = s / r; }
      else { th = rad(need(t, 'the angle'), au); need(s, 'the arc length'); r = s / th; }
      return [len('Arc length', s, u), len('Radius', r, u), angRow('Central angle (degrees)', th), { label: 'Central angle (radians)', value: th }, len('Chord length', 2 * r * Math.abs(Math.sin(th / 2)), u), area('Sector area', (r * r * th) / 2, u),
        th <= 2 * PI && len('Sector perimeter', th < 2 * PI ? s + 2 * r : 2 * PI * r, u), th > 2 * PI && { label: 'Note', value: 'Angle exceeds a full turn (arc wraps around); sector perimeter is not defined' }];
    },
    formula: 's = rθ (θ in radians) = 2πr × θ°/360; sector perimeter = s + 2r (for θ < 2π)' }),

  

  

  { id: 'circle-from-three-points', name: 'Circle through three points calculator', type: 'calc', group: 'Conic sections',
    desc: 'Centre, radius and equation of the unique circle passing through three non-collinear points.',
    keywords: ['circle through 3 points', 'circumcircle', 'three point circle', 'circle equation', 'centre and radius'],
    inputs: [N('x1', 'x₁', 0), N('y1', 'y₁', 0), N('x2', 'x₂', 4), N('y2', 'y₂', 0), N('x3', 'x₃', 0), N('y3', 'y₃', 3)],
    compute({ x1, y1, x2, y2, x3, y3 }) {
      const { cx, cy, r } = circleFrom3([x1, y1], [x2, y2], [x3, y3]);
      const sgn = (v) => (v < 0 ? `+ ${fnum(-v)}` : `− ${fnum(v)}`);
      const D = -2 * cx;
      const E = -2 * cy;
      const F = cx * cx + cy * cy - r * r;
      const t = (v, s) => (v === 0 ? '' : ` ${v < 0 ? '−' : '+'} ${fnum(Math.abs(v))}${s}`);
      return [
        { label: 'Centre', value: `(${fnum(cx)}, ${fnum(cy)})` },
        { label: 'Radius', value: r },
        { label: 'Standard form', value: `(x ${sgn(cx)})² + (y ${sgn(cy)})² = ${fnum(r * r)}` },
        { label: 'General form', value: `x² + y²${t(D, 'x')}${t(E, 'y')}${t(Math.abs(F) < 1e-12 * Math.max(1, r * r) ? 0 : F, '')} = 0` },
        { label: 'Diameter', value: 2 * r }, { label: 'Area', value: PI * r * r }, { label: 'Circumference', value: 2 * PI * r },
      ];
    },
    formula: 'Centre is where the perpendicular bisectors meet; (x − h)² + (y − k)² = r²' },

  shape({ id: 'incircle-circumcircle-calculator', name: 'Inscribed and circumscribed circle calculator', group: 'Triangles',
    desc: 'Inradius, circumradius and circle areas for a triangle from its three sides.',
    keywords: ['inradius', 'circumradius', 'incircle', 'circumcircle', 'inscribed circle', 'circumscribed circle', 'antahvritt', 'parivritt'],
    inputs: [P('a', 'Side a', 5), P('b', 'Side b', 6), P('c', 'Side c', 7)],
    f({ a, b, c }, u) {
      const [x, y, z] = [a, b, c].sort((p, q) => q - p);
      if (!(y + z > x)) fail('These sides cannot form a triangle');
      const A = heron(a, b, c);
      const s = (a + b + c) / 2;
      const r = A / s;
      const R = (a * b * c) / (4 * A);
      return [len('Inradius r', r, u), len('Circumradius R', R, u), area('Incircle area', PI * r * r, u), area('Circumcircle area', PI * R * R, u), len('Incircle circumference', 2 * PI * r, u), len('Circumcircle circumference', 2 * PI * R, u), len('Distance between centres', Math.sqrt(Math.max(0, R * (R - 2 * r))), u), area('Triangle area', A, u)];
    },
    formula: 'r = Area/s, R = abc/(4·Area), Euler: d² = R(R − 2r)' }),

  { id: 'polygon-area-coordinates', name: 'Polygon area from coordinates (shoelace)', type: 'calc', group: 'Coordinate geometry',
    desc: 'Area, perimeter, centroid and orientation of a polygon from its vertex coordinates (shoelace formula).',
    keywords: ['shoelace formula', 'polygon area', 'area from coordinates', 'surveyor formula', 'land area coordinates', 'gauss area' , 'Area by coordinates (shoelace)', 'area by coordinates', 'plot area', 'land area', 'traverse area', 'acre', 'guntha', 'cent', 'hectare'],
    inputs: [{ id: 'pts', label: 'Vertices in order, one "x y" pair per line', type: 'textarea', value: '0 0\n4 0\n4 3\n0 3', required: true }],
    compute({ pts }) {
      const lines = String(pts).split(/\n|;/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 3) fail('Enter at least 3 vertices, one per line');
      if (lines.length > 5000) fail('At most 5000 vertices');
      const P_ = lines.map((l, i) => {
        const v = parseList(l, { min: 2, label: `Line ${i + 1}` });
        if (v.length !== 2) fail(`Line ${i + 1}: enter exactly two numbers (x y)`);
        return v;
      });
      const n = P_.length;
      let s = 0;
      let per = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < n; i++) {
        const [x1, y1] = P_[i];
        const [x2, y2] = P_[(i + 1) % n];
        const cr = x1 * y2 - x2 * y1;
        s += cr;
        cx += (x1 + x2) * cr;
        cy += (y1 + y2) * cr;
        per += Math.hypot(x2 - x1, y2 - y1);
      }
      const A = s / 2;
      let sign = 0;
      let convex = true;
      for (let i = 0; i < n; i++) {
        const [a, b, c] = [P_[i], P_[(i + 1) % n], P_[(i + 2) % n]];
        const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        if (z !== 0) { if (sign && Math.sign(z) !== sign) convex = false; sign = Math.sign(z); }
      }
      return [
        { label: 'Area', value: Math.abs(A) },
        { label: 'Perimeter', value: per },
        A !== 0 && { label: 'Centroid', value: `(${fnum(cx / (6 * A))}, ${fnum(cy / (6 * A))})` },
        { label: 'Vertex order', value: A > 0 ? 'Counter-clockwise' : A < 0 ? 'Clockwise' : 'Degenerate (zero area)' },
        { label: 'Convex?', value: convex ? 'Yes' : 'No' },
        { label: 'Vertices', value: n, fmt: 'int' },
      ];
    },
    formula: 'Area = ½|Σ(xᵢyᵢ₊₁ − xᵢ₊₁yᵢ)|',
    note: 'List the vertices in order around the polygon; the result is wrong for self-intersecting shapes.' },

  { id: 'coordinate-converter', name: 'Polar, Cartesian, cylindrical and spherical converter', type: 'calc', group: 'Coordinate geometry',
    desc: 'Convert points between Cartesian (2D/3D), polar, cylindrical and spherical coordinates.',
    keywords: ['polar to cartesian', 'cartesian to polar', 'spherical coordinates', 'cylindrical coordinates', 'rectangular to polar', 'coordinate conversion'],
    inputs: [
      S('from', 'From', [['cart2', 'Cartesian 2D (x, y)'], ['polar', 'Polar (r, θ)'], ['cart3', 'Cartesian 3D (x, y, z)'], ['cyl', 'Cylindrical (ρ, φ, z)'], ['sph', 'Spherical (r, θ polar, φ azimuth)']]),
      N('p1', '1st value (x / r / ρ)', 3), N('p2', '2nd value (y / θ / φ)', 4), N('p3', '3rd value (z / φ), 3D only', 5), ANG,
    ],
    compute({ from, p1, p2, p3, au }) {
      const toR = (v) => rad(v, au);
      const fromR = (v) => (au === 'deg' ? deg(v) : v);
      const inp = { cart2: [p1, p2], polar: [p1, toR(p2)], cart3: [p1, p2, p3], cyl: [p1, toR(p2), p3], sph: [p1, toR(p2), toR(p3)] }[from];
      if ((from === 'polar' || from === 'cyl' || from === 'sph') && p1 < 0) fail('The radius must not be negative');
      const o = convertCoords(from, inp);
      const f = (v) => fnum(v);
      const au_ = au === 'deg' ? '°' : ' rad';
      if (o.polar) return [{ label: 'Cartesian (x, y)', value: `(${f(o.cart2[0])}, ${f(o.cart2[1])})` }, { label: 'Polar (r, θ)', value: `(${f(o.polar[0])}, ${f(fromR(o.polar[1]))}${au_})` }, { label: 'r', value: o.polar[0] }, { label: `θ (${au})`, value: fromR(o.polar[1]) }];
      return [
        { label: 'Cartesian (x, y, z)', value: `(${o.cart3.map(f).join(', ')})` },
        { label: 'Cylindrical (ρ, φ, z)', value: `(${f(o.cyl[0])}, ${f(fromR(o.cyl[1]))}${au_}, ${f(o.cyl[2])})` },
        { label: 'Spherical (r, θ, φ)', value: `(${f(o.sph[0])}, ${f(fromR(o.sph[1]))}${au_}, ${f(fromR(o.sph[2]))}${au_})` },
        { label: 'Distance from origin', value: o.sph[0] },
      ];
    },
    formula: 'x = r cos θ, y = r sin θ; spherical: x = r sin θ cos φ, y = r sin θ sin φ, z = r cos θ',
    note: 'Spherical uses the physics (ISO) convention: θ is measured from the +z axis, φ around from the +x axis.' },

  { id: 'slope-angle-converter', name: 'Slope converter (angle, percent, ratio)', type: 'calc', group: 'Trigonometry',
    desc: 'Convert a slope between degrees, percent grade, rise:run ratio and per-mille.',
    keywords: ['slope percent', 'grade', 'gradient', 'pitch', 'slope angle', 'ramp slope', 'roof pitch', 'dhalan', '1 in 12' , 'Slope and gradient', 'slope gradient', 'slope', 'percent slope', '1 in n', 'fall', 'rise over run'],
    inputs: [S('from', 'From', [['deg', 'Angle (degrees)'], ['pct', 'Percent grade (%)'], ['ratio', 'Ratio 1 : n (rise : run)'], ['rr', 'Rise ÷ run']]), N('x', 'Value', 5)],
    compute({ from, x }) {
      let g;
      if (from === 'deg') { if (!(x > -90 && x < 90)) fail('Angle must be between −90° and 90°'); g = Math.tan((x * PI) / 180); }
      else if (from === 'pct') g = x / 100;
      else if (from === 'ratio') { if (x === 0) fail('n cannot be 0'); g = 1 / x; }
      else g = x;
      const a = Math.atan(g) * 180 / PI;
      return [
        { label: 'Angle', value: Math.abs(a - Math.round(a)) < 1e-10 ? Math.round(a) : a, unit: '°' },
        { label: 'Percent grade', value: g * 100, unit: '%' },
        { label: 'Ratio (rise : run)', value: g === 0 ? 'Flat (0 : 1)' : `1 : ${fnum(1 / g, 6)}` },
        { label: 'Rise per 12 (roof pitch)', value: `${fnum(g * 12, 4)} / 12` },
        { label: 'Per mille', value: g * 1000, unit: '‰' },
        { label: 'Angle (radians)', value: Math.atan(g) },
      ];
    },
    formula: 'grade % = 100 × tan θ = 100 × rise/run; θ = atan(rise/run)' },
  // ---- School geometry ----
  { id: 'polygon-angle-sum-diagonals', name: 'Polygon angle sum and diagonals calculator', type: 'calc', group: 'Lines, angles and polygons',
    desc: 'Sum of interior angles, each interior and exterior angle and number of diagonals of a polygon, or its number of sides from any of these.',
    keywords: ['angle sum property', 'sum of interior angles', 'exterior angle of polygon', 'number of diagonals', '(n-2) x 180', 'number of sides of a polygon', 'bahubhuj ke kon', 'class 8', 'class 9', 'understanding quadrilaterals', 'ncert', 'cbse', 'polygon angels'],
    inputs: [S('k', 'Known', [['n', 'Number of sides n'], ['int', 'Each interior angle of a regular polygon (°)'], ['ext', 'Each exterior angle of a regular polygon (°)'], ['sum', 'Sum of interior angles (°)'], ['diag', 'Number of diagonals']]), N('x', 'Value', 8, { min: 0 })],
    compute({ k, x }) {
      if (k === 'int' && x >= 180) fail('An interior angle of a polygon must be less than 180°');
      const n0 = { n: x, int: 360 / (180 - x), ext: 360 / x, sum: x / 180 + 2, diag: (3 + Math.sqrt(9 + 8 * x)) / 2 }[k];
      const n = Math.round(n0);
      if (!(n <= 1e6)) fail('At most 1,000,000 sides');
      if (Math.abs(n0 - n) > 1e-9 * n) fail(`No polygon fits: this gives n = ${fnum(n0)}, which is not a whole number`);
      if (n < 3) fail('A polygon needs at least 3 sides');
      const tot = (n - 2) * 180;
      const d = (n * (n - 3)) / 2;
      const name = { 3: 'Triangle', 4: 'Quadrilateral', 5: 'Pentagon', 6: 'Hexagon', 7: 'Heptagon', 8: 'Octagon', 9: 'Nonagon', 10: 'Decagon', 11: 'Hendecagon', 12: 'Dodecagon', 15: 'Pentadecagon', 20: 'Icosagon' }[n];
      return {
        rows: [
          { label: 'Number of sides', value: n, fmt: 'int' }, name && { label: 'Name', value: name },
          { label: 'Sum of interior angles', value: tot, unit: '°' }, { label: 'Each interior angle (regular)', value: tot / n, unit: '°' },
          { label: 'Each exterior angle (regular)', value: 360 / n, unit: '°' }, { label: 'Sum of exterior angles', value: 360, unit: '°' },
          { label: 'Number of diagonals', value: d, fmt: 'int' }, { label: 'Triangles formed from one vertex', value: n - 2, fmt: 'int' },
        ],
        table: { head: ['Quantity', 'Formula', 'Working'], rows: [
          ['Sum of interior angles', '(n − 2) × 180°', `(${n} − 2) × 180° = ${tot}°`],
          ['Each interior angle', '(n − 2) × 180° ÷ n', `${tot}° ÷ ${n} = ${fnum(tot / n)}°`],
          ['Each exterior angle', '360° ÷ n', `360° ÷ ${n} = ${fnum(360 / n)}°`],
          ['Diagonals', 'n(n − 3) ÷ 2', `${n} × ${n - 3} ÷ 2 = ${d}`],
        ] },
      };
    },
    formula: 'Interior sum = (n − 2) × 180°; exterior angles always total 360°; diagonals = n(n − 3)/2',
    note: '“Each angle” values assume a regular polygon (all sides and angles equal).' },

  { id: 'triangle-classifier', name: 'Triangle classifier (by sides and angles)', type: 'calc', group: 'Triangles',
    desc: 'Check whether sides or angles form a triangle; classify it as scalene, isosceles or equilateral and acute, right or obtuse.',
    keywords: ['type of triangle', 'classify triangle', 'triangle inequality', 'can these sides form a triangle', 'scalene isosceles equilateral', 'acute obtuse right', 'angle sum property', 'class 6', 'class 7', 'ncert', 'tribhuj ke prakar'],
    inputs: [S('by', 'Classify using', [['sides', 'Three side lengths'], ['angles', 'Three angles (°)']]), P('p', 'Side a / angle A', 7), P('q', 'Side b / angle B', 7), P('r', 'Side c / angle C', 10)],
    compute({ by, p, q, r }) {
      const eq = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);
      const kindOf = (n) => (n === 3 ? 'Equilateral' : n ? 'Isosceles' : 'Scalene');
      const equalPairs = [eq(p, q), eq(q, r), eq(p, r)].filter(Boolean).length;
      let ang;
      let big;
      let check;
      if (by === 'angles') {
        const s = p + q + r;
        if (!eq(s, 180)) return [{ label: 'Valid triangle?', value: `No: the angles add up to ${fnum(s)}°, not 180°` }];
        big = Math.max(p, q, r);
        ang = eq(big, 90) ? 'Right' : big > 90 ? 'Obtuse' : 'Acute';
        check = `${fnum(p)}° + ${fnum(q)}° + ${fnum(r)}° = 180°`;
      } else {
        const [x, y, z] = [p, q, r].sort((m, n) => n - m);
        if (!(y + z - x > 1e-12 * x)) return [{ label: 'Valid triangle?', value: `No: ${fnum(y)} + ${fnum(z)} = ${fnum(y + z)} is not greater than ${fnum(x)}` }];
        const diff = x * x - (y * y + z * z);
        ang = Math.abs(diff) <= 1e-9 * x * x ? 'Right' : diff > 0 ? 'Obtuse' : 'Acute';
        big = (Math.acos(Math.max(-1, Math.min(1, (y * y + z * z - x * x) / (2 * y * z)))) * 180) / PI;
        check = `Longest side² = ${fnum(x * x)} ${ang === 'Right' ? '=' : ang === 'Obtuse' ? '>' : '<'} ${fnum(y * y + z * z)} = sum of squares of the other two`;
      }
      const side = kindOf(equalPairs);
      return [
        { label: 'Valid triangle?', value: 'Yes' },
        { label: 'Triangle type', value: side === 'Equilateral' ? 'Equilateral triangle (every angle 60°)' : `${side} ${ang.toLowerCase()}-angled triangle` },
        { label: 'By sides', value: side }, { label: 'By angles', value: `${ang}-angled` },
        { label: 'Largest angle', value: big, unit: '°' }, { label: 'Check', value: check },
      ];
    },
    formula: 'Sides: each side < sum of the other two; c² = a² + b² (right), > (obtuse), < (acute) for the longest side c. Angles: A + B + C = 180°.' },

  { id: 'angle-pair-finder', name: 'Complementary, supplementary and vertically opposite angle finder', type: 'calc', group: 'Lines, angles and polygons',
    desc: 'Complement, supplement, vertically opposite, linear-pair and parallel-line partner angles of a given angle, with the angle type.',
    keywords: ['complementary angle', 'supplementary angle', 'vertically opposite angles', 'linear pair', 'corresponding angles', 'alternate interior angles', 'co-interior angles', 'reflex angle', 'class 7', 'lines and angles', 'class 9', 'ncert', 'purak kon', 'sampurak kon'],
    inputs: [N('a', 'Angle (°)', 35, { min: 0, max: 360 })],
    compute({ a }) {
      const type = a === 0 ? 'Zero angle' : a < 90 ? 'Acute' : a === 90 ? 'Right angle' : a < 180 ? 'Obtuse' : a === 180 ? 'Straight angle' : a < 360 ? 'Reflex' : 'Complete angle';
      const inLine = a > 0 && a < 180;
      const rows = [
        a < 90 ? { label: 'Complement (90° − θ)', value: 90 - a, unit: '°' } : { label: 'Complement (90° − θ)', value: 'None (angle is 90° or more)' },
        a < 180 ? { label: 'Supplement (180° − θ)', value: 180 - a, unit: '°' } : { label: 'Supplement (180° − θ)', value: 'None (angle is 180° or more)' },
        inLine ? { label: 'Vertically opposite angle', value: a, unit: '°' } : { label: 'Vertically opposite angle', value: 'Not applicable' },
        { label: 'Conjugate (360° − θ)', value: 360 - a, unit: '°' },
        { label: 'Angle type', value: type },
      ];
      if (!inLine) return rows;
      return {
        rows,
        table: { head: ['Pair (two lines / parallel lines and a transversal)', 'Rule', 'Value'], rows: [
          ['Vertically opposite', 'equal', `${fnum(a)}°`], ['Linear pair', 'add up to 180°', `${fnum(180 - a)}°`],
          ['Corresponding angles', 'equal', `${fnum(a)}°`], ['Alternate interior / exterior angles', 'equal', `${fnum(a)}°`],
          ['Co-interior (same-side interior) angles', 'add up to 180°', `${fnum(180 - a)}°`],
        ] },
      };
    },
    formula: 'Complementary: θ + φ = 90°; supplementary / linear pair: θ + φ = 180°; vertically opposite angles are equal.' },

  { id: 'similar-triangles-calculator', name: 'Similar triangles calculator (scale factor, area and perimeter ratio)', type: 'calc', group: 'Triangles',
    desc: 'Scale factor, ratio of sides, perimeters and areas of two similar triangles from corresponding sides, areas or perimeters.',
    keywords: ['similar triangles', 'ratio of areas of similar triangles', 'scale factor', 'area ratio theorem', 'bpt', 'similarity', 'class 10', 'triangles chapter', 'ncert', 'cbse', 'samrup tribhuj', 'similiar triangles'],
    inputs: [
      S('k', 'Known pair', [['side', 'Corresponding sides (or heights, medians)'], ['area', 'Areas'], ['per', 'Perimeters']], 'area'),
      P('x1', 'Value for triangle 1', 64), P('x2', 'Value for triangle 2', 121),
      OPT('y', 'Another measurement of triangle 1 (optional)'), S('yk', 'That measurement is', [['len', 'A length (side, height, perimeter…)'], ['area', 'An area']]),
    ],
    compute({ k, x1, x2, y, yk }) {
      const [s1, s2] = k === 'area' ? [Math.sqrt(x1), Math.sqrt(x2)] : [x1, x2];
      const f = s2 / s1;
      return {
        rows: [
          { label: 'Scale factor k (triangle 2 ÷ triangle 1)', value: f },
          { label: 'Ratio of corresponding sides', value: ratioStr(s1, s2) },
          { label: 'Ratio of perimeters', value: ratioStr(s1, s2) },
          { label: 'Ratio of areas', value: ratioStr(s1 * s1, s2 * s2) },
          y != null && { label: `Matching ${yk === 'area' ? 'area' : 'length'} in triangle 2`, value: yk === 'area' ? y * f * f : y * f },
        ],
        note: 'Corresponding heights, medians, angle bisectors and perimeters are in the ratio of the sides; areas are in the ratio of the squares of the sides.',
      };
    },
    formula: 'If △ABC ~ △PQR with AB/PQ = k, then perimeters are in ratio k and ar(ABC)/ar(PQR) = k²' },

  { id: 'tangent-length-calculator', name: 'Tangent length from an external point calculator', type: 'calc', group: 'Circles',
    desc: 'Length of a tangent from an external point, angle between the two tangents and chord of contact, using the radius ⟂ tangent theorem.',
    keywords: ['length of tangent', 'tangent to a circle', 'external point', 'angle between tangents', 'chord of contact', 'angle in a semicircle', 'class 10', 'circles chapter', 'ncert', 'sparsh rekha'],
    inputs: [S('find', 'Find', [['L', 'Tangent length (from r and d)'], ['r', 'Radius (from d and tangent length)'], ['d', 'Distance from centre (from r and tangent length)']]), P('r', 'Radius r', 7), P('d', 'Distance of the point from the centre d', 25), P('L', 'Tangent length', 24)],
    compute({ find, r, d, L }) {
      if (find === 'L') { if (!(d > r)) fail('The point must lie outside the circle (d > r)'); L = Math.sqrt((d - r) * (d + r)); }
      else if (find === 'r') { if (!(d > L)) fail('The distance from the centre must be greater than the tangent length'); r = Math.sqrt((d - L) * (d + L)); }
      else d = Math.hypot(r, L);
      const apb = (2 * Math.asin(Math.min(1, r / d)) * 180) / PI;
      return {
        rows: [
          { label: { L: 'Tangent length', r: 'Radius', d: 'Distance from centre' }[find], value: { L, r, d }[find] },
          { label: 'Working', value: { L: `√(d² − r²) = √(${fnum(d)}² − ${fnum(r)}²)`, r: `√(d² − L²) = √(${fnum(d)}² − ${fnum(L)}²)`, d: `√(r² + L²) = √(${fnum(r)}² + ${fnum(L)}²)` }[find] },
          { label: 'Angle between the two tangents ∠APB', value: apb, unit: '°' },
          { label: 'Angle at centre ∠AOB', value: 180 - apb, unit: '°' },
          { label: 'Area of quadrilateral OAPB (r × L)', value: r * L },
          { label: 'Length of chord of contact AB', value: (2 * r * L) / d },
        ],
        table: { head: ['Circle fact', 'Value'], rows: [
          ['Radius ⟂ tangent at the point of contact (∠OAP)', '90°'], ['Two tangents from an external point', 'are equal (PA = PB)'],
          ['∠APB + ∠AOB', '180°'], ['Angle in a semicircle', '90°'], ['Angles in the same segment', 'are equal'],
        ] },
      };
    },
    formula: 'OA ⟂ PA, so PA² = OP² − OA² (Pythagoras): L = √(d² − r²); ∠APB = 2·sin⁻¹(r/d)' },

  { id: 'heights-and-distances', name: 'Heights and distances calculator (angle of elevation and depression)', type: 'calc', group: 'Trigonometry',
    desc: 'Height of a tower or building, distance or angle of elevation/depression, including two-angle problems, with the working shown.',
    keywords: ['heights and distances', 'angle of elevation', 'angle of depression', 'height of tower', 'some applications of trigonometry', 'class 10', 'ncert', 'cbse', 'line of sight', 'unchai aur doori', 'hights and distances'],
    inputs: [
      S('mode', 'Problem type', [['h', 'Height from distance and angle'], ['d', 'Distance from height and angle'], ['ang', 'Angle from height and distance'], ['two', 'Height from two angles (both points on the same side)'], ['opp', 'Height from two angles (points on opposite sides)']]),
      P('a1', 'Angle of elevation / depression α (°)', 60, { lt: 90 }), P('a2', 'Second angle β (°) (two-angle problems)', 30, { lt: 90 }),
      P('d', 'Horizontal distance (or distance between the two points)', 15), P('h', 'Height (distance / angle problems)', 20), N('eye', 'Observer’s eye height (optional)', 0, { min: 0 }),
    ],
    compute({ mode, a1, a2, d, h, eye }) {
      const t1 = Math.tan(rad(a1));
      if (mode === 'h') {
        const H = d * t1;
        return [{ label: 'Height', value: H + eye }, { label: 'Working', value: `h = d·tan α = ${fnum(d)} × tan ${fnum(a1)}° = ${fnum(H)}${eye ? ` (+ eye height ${fnum(eye)})` : ''}` }, { label: 'Line of sight (slant distance)', value: d / Math.cos(rad(a1)) }];
      }
      if ((mode === 'd' || mode === 'ang') && !(h > eye)) fail('The height must be greater than the observer’s eye height');
      if (mode === 'd') {
        const D = (h - eye) / t1;
        return [{ label: 'Horizontal distance', value: D }, { label: 'Working', value: `d = h ÷ tan α = ${fnum(h - eye)} ÷ tan ${fnum(a1)}°` }, { label: 'Line of sight (slant distance)', value: Math.hypot(D, h - eye) }];
      }
      if (mode === 'ang') {
        const A = deg(Math.atan((h - eye) / d));
        return [{ label: 'Angle of elevation', value: A, unit: '°' }, { label: 'Working', value: `α = tan⁻¹(h ÷ d) = tan⁻¹(${fnum(h - eye)} ÷ ${fnum(d)})` }, { label: 'Line of sight (slant distance)', value: Math.hypot(d, h - eye) }];
      }
      const res = twoAngleHeight(mode, a1, a2, d);
      const same = mode === 'two';
      return [
        { label: 'Height', value: res.h + eye },
        { label: 'Working', value: same ? `h = d·tan α·tan β ÷ (tan β − tan α) with α < β = ${fnum(res.h)}` : `h = d·tan α·tan β ÷ (tan α + tan β) = ${fnum(res.h)}` },
        { label: same ? 'Distance of the nearer point from the foot' : 'Distance of point 1 (angle α) from the foot', value: res.d1 },
        { label: same ? 'Distance of the farther point from the foot' : 'Distance of point 2 (angle β) from the foot', value: res.d2 },
      ];
    },
    formula: 'tan θ = height ÷ horizontal distance. Same side: h = d·tan α·tan β/(tan β − tan α). Opposite sides: h = d/(cot α + cot β).',
    note: 'The angle of depression from the top equals the angle of elevation from the ground (alternate angles). Eye height is added to the height.' },

  { id: 'combined-solids-calculator', name: 'Combination of solids calculator (surface area and volume)', type: 'calc', group: 'Solid figures',
    desc: 'Total surface area and volume of combined solids: cylinder with hemisphere, cone on hemisphere, cone on cylinder and hollowed cylinder.',
    keywords: ['combination of solids', 'surface areas and volumes', 'cone on hemisphere', 'toy', 'ice cream cone', 'tent', 'cylinder with hemisphere', 'capsule', 'class 10', 'ncert', 'cbse', 'total surface area', 'tsa'],
    inputs: [
      S('shape', 'Solid', [['cyl-hemi', 'Cylinder with a hemisphere on top'], ['cone-hemi', 'Cone on a hemisphere (toy, ice-cream)'], ['cone-cyl', 'Cone on a cylinder (tent, rocket)'], ['cyl-out', 'Cylinder with a hemisphere scooped out of each end']]),
      P('r', 'Common radius r', 3.5), P('h1', 'Cylinder height (cylinder shapes)', 10), P('h2', 'Cone height (cone shapes)', 12),
      S('pi', 'Value of π', [['pi', 'π = 3.14159…'], ['22/7', 'π = 22/7 (NCERT)']]),
    ],
    compute({ shape, r, h1, h2, pi }) {
      const p = pi === '22/7' ? 22 / 7 : PI;
      if (shape === 'cyl-out' && 2 * r > h1) fail('The two hemispheres need a cylinder height of at least 2r');
      const l = Math.hypot(r, h2);
      const hemi = [2 * p * r * r, (2 / 3) * p * r ** 3];
      const cyl = [2 * p * r * h1, p * r * r * h1];
      const cone = [p * r * l, (p * r * r * h2) / 3];
      const base = [p * r * r, 0];
      const parts = {
        'cyl-hemi': [['Cylinder (curved surface)', cyl], ['Hemisphere (curved surface)', hemi], ['Base circle', base]],
        'cone-hemi': [['Cone (curved surface)', cone], ['Hemisphere (curved surface)', hemi]],
        'cone-cyl': [['Cone (curved surface)', cone], ['Cylinder (curved surface)', cyl], ['Base circle', base]],
        'cyl-out': [['Cylinder (curved surface)', cyl], ['Two hemispherical hollows', [2 * hemi[0], -2 * hemi[1]]]],
      }[shape];
      const S_ = parts.reduce((s, [, v]) => s + v[0], 0);
      const V = parts.reduce((s, [, v]) => s + v[1], 0);
      const hasBase = parts.some(([n]) => n === 'Base circle');
      return {
        rows: [
          { label: 'Total surface area', value: S_, unit: 'unit²' }, { label: 'Volume', value: V, unit: 'unit³' },
          hasBase && { label: 'Surface area without the base', value: S_ - base[0], unit: 'unit²' },
          { label: 'Total height', value: { 'cyl-hemi': h1 + r, 'cone-hemi': h2 + r, 'cone-cyl': h1 + h2, 'cyl-out': h1 }[shape] },
          shape.startsWith('cone') && { label: 'Slant height of cone l = √(r² + h²)', value: l },
        ],
        table: { head: ['Part', 'Surface area', 'Volume'], rows: parts.map(([n, [s, v]]) => [n, s, v]) },
      };
    },
    formula: 'CSA: cylinder 2πrh, cone πrl, hemisphere 2πr². Volume: cylinder πr²h, cone πr²h/3, hemisphere (2/3)πr³. Add the outer surfaces only.',
    note: 'Use one length unit for every input; the joined faces are not counted in the surface area.' },

  { id: 'melt-recast-solids', name: 'Melting and recasting solids calculator', type: 'calc', group: 'Solid figures',
    desc: 'Number of small solids made by melting a big one, or the missing radius/height of the recast solid, using equal volumes.',
    keywords: ['conversion of solids', 'melted and recast', 'number of balls', 'how many spheres', 'recast into cylinder', 'volume conservation', 'class 10', 'surface areas and volumes', 'ncert', 'cbse', 'pighla kar'],
    inputs: [
      S('find', 'Find', [['count', 'Number of new solids'], ['h', 'Height of each new solid'], ['r', 'Radius (or side) of each new solid']]),
      S('s1', 'Original (melted) solid', SOLIDS, 'cuboid'), P('a1', 'Original: radius / side / length', 66), P('b1', 'Original: height (cylinder, cone, cuboid)', 21), P('c1', 'Original: width (cuboid)', 42),
      S('s2', 'New (recast) solid', SOLIDS, 'sphere'), P('a2', 'New: radius / side / length', 2.1), P('b2', 'New: height (cylinder, cone, cuboid)', 1), P('c2', 'New: width (cuboid)', 1),
      { id: 'cnt', label: 'Number of new solids (when finding a dimension)', type: 'int', value: 1, min: 1, max: 1e9 },
      S('pi', 'Value of π', [['pi', 'π = 3.14159…'], ['22/7', 'π = 22/7 (NCERT)']]),
    ],
    compute({ find, s1, a1, b1, c1, s2, a2, b2, c2, cnt, pi }) {
      const p = pi === '22/7' ? 22 / 7 : PI;
      const V1 = solidVolume(s1, a1, b1, c1, p);
      const vRow = { label: 'Volume of the original solid', value: V1, unit: 'unit³' };
      if (find === 'count') {
        const V2 = solidVolume(s2, a2, b2, c2, p);
        const n = V1 / V2;
        const whole = Math.floor(n * (1 + 1e-12));
        const left = V1 - whole * V2;
        return [
          { label: 'Number of new solids', value: whole, fmt: 'int' }, { label: 'Exact volume ratio', value: n },
          vRow, { label: 'Volume of each new solid', value: V2, unit: 'unit³' },
          { label: 'Material left over', value: left <= 1e-9 * V1 ? 0 : left, unit: 'unit³' },
        ];
      }
      const Vt = V1 / cnt;
      let x;
      if (find === 'h') {
        if (!['cylinder', 'cone', 'cuboid'].includes(s2)) fail('Only a cylinder, cone or cuboid has a height to find');
        x = Vt / solidVolume(s2, a2, 1, c2, p);
      } else {
        if (s2 === 'cuboid') fail('For a cuboid, find the height instead');
        x = (Vt / solidVolume(s2, 1, b2, c2, p)) ** (1 / RADIUS_POWER[s2]);
      }
      const what = find === 'h' ? 'Height' : s2 === 'cube' ? 'Side' : 'Radius';
      return [{ label: `${what} of each new solid`, value: x }, find === 'r' && s2 !== 'cube' && { label: 'Diameter', value: 2 * x }, vRow, { label: 'Volume of each new solid', value: Vt, unit: 'unit³' }];
    },
    formula: 'Volume is conserved: number of new solids = V(original) ÷ V(one new solid)',
    note: 'Radius/side means the radius for spheres, cylinders and cones, the edge for a cube and the length for a cuboid. No material is assumed lost.' },
  // ---- Coordinate geometry ----
  { id: 'section-formula-calculator', name: 'Section formula calculator (2D, 3D and position vectors)', type: 'calc', group: 'Coordinate geometry',
    desc: 'Point dividing a segment internally or externally in m : n, or the ratio in which a point, axis or coordinate plane divides it.',
    keywords: ['section formula', 'internal division', 'external division', 'divides the line segment in the ratio', 'ratio in which x-axis divides', 'yz-plane divides', 'position vector section formula', 'class 10', 'class 11', 'class 12', 'coordinate geometry', 'ncert', 'jee'],
    inputs: [
      S('find', 'Find', [['in', 'Point dividing AB internally in m : n'], ['ex', 'Point dividing AB externally in m : n'], ['ratio', 'Ratio in which point P divides AB'], ['x0', 'Ratio in which x = 0 (y-axis / yz-plane) divides AB'], ['y0', 'Ratio in which y = 0 (x-axis / xz-plane) divides AB'], ['z0', 'Ratio in which z = 0 (xy-plane) divides AB']]),
      T('A', 'Point A (x, y) or (x, y, z)', '4, -3'), T('B', 'Point B', '8, 5'), P('m', 'm', 3), P('n', 'n', 1), T('P', 'Point P (ratio mode)', '7, 3', { required: false }),
    ],
    compute({ find, A, B, m, n, P: Ptxt }) {
      const a = parseVec(A, 'Point A', { dims: [2, 3] });
      const b = parseVec(B, 'Point B', { dims: [2, 3] });
      if (a.length !== b.length) fail('A and B need the same number of coordinates');
      if (find === 'in' || find === 'ex') {
        const ex = find === 'ex';
        if (ex && m === n) fail('For external division m and n must be different');
        const Pt = snap(sectionPoint(a, b, m, n, ex));
        const sg = ex ? '−' : '+';
        return {
          rows: [
            { label: `Point dividing AB ${ex ? 'externally' : 'internally'} in ${fnum(m)} : ${fnum(n)}`, value: pt(Pt) },
            { label: 'Midpoint of AB', value: pt(sectionPoint(a, b, 1, 1)) },
            { label: 'Position-vector form', value: `r = (${fnum(m)}b ${sg} ${fnum(n)}a) ÷ (${fnum(m)} ${sg} ${fnum(n)})` },
          ],
          table: { head: ['Coordinate', 'Working', 'Value'], rows: Pt.map((v, i) => ['xyz'[i], `(${fnum(m)} × ${fnum(b[i])} ${sg} ${fnum(n)} × ${fnum(a[i])}) ÷ (${fnum(m)} ${sg} ${fnum(n)})`, v]) },
        };
      }
      const ab = sub(b, a);
      if (!norm(ab)) fail('A and B must be different points');
      let t;
      if (find === 'ratio') {
        const p = parseVec(Ptxt, 'Point P', { dims: [a.length] });
        t = dot(sub(p, a), ab) / dot(ab, ab);
        if (norm(sub(p, add(a, scale(ab, t)))) > 1e-9 * Math.max(1, norm(a), norm(b))) fail('P does not lie on the line AB');
      } else {
        const i = { x0: 0, y0: 1, z0: 2 }[find];
        if (i >= a.length) fail('z = 0 (the xy-plane) needs 3D points');
        if (a[i] === b[i]) fail(a[i] === 0 ? 'AB lies entirely in that axis / plane' : 'AB is parallel to that axis / plane, so it never meets it');
        t = a[i] / (a[i] - b[i]);
      }
      if (Math.abs(1 - t) < 1e-12) fail('The dividing point is B itself (ratio 1 : 0)');
      const internal = t >= 0 && t <= 1;
      return [
        { label: 'Ratio AP : PB', value: ratioStr(Math.abs(t), Math.abs(1 - t)) },
        { label: 'Division', value: internal ? 'Internal' : 'External' },
        { label: 'As k : 1, k =', value: t / (1 - t) },
        { label: 'Point of division P', value: pt(add(a, scale(ab, t))) },
      ];
    },
    formula: 'Internal: P = ((mx₂ + nx₁)/(m + n), (my₂ + ny₁)/(m + n)[, …]); external: replace + by −. Position vectors: r = (mb + na)/(m + n).',
    note: 'A negative k (k : 1) means external division.' },

  { id: 'triangle-centres-calculator', name: 'Triangle centres calculator (centroid, incentre, circumcentre, orthocentre)', type: 'calc', group: 'Triangles',
    desc: 'Centroid, incentre, circumcentre and orthocentre of a triangle from its vertex coordinates, with inradius, circumradius and area.',
    keywords: ['centroid of triangle', 'incentre', 'incenter', 'circumcentre', 'circumcenter', 'orthocentre', 'orthocenter', 'euler line', 'class 10', 'class 11', 'jee', 'coordinate geometry', 'kendrak'],
    inputs: [N('x1', 'x₁ (A)', 0), N('y1', 'y₁ (A)', 0), N('x2', 'x₂ (B)', 4), N('y2', 'y₂ (B)', 0), N('x3', 'x₃ (C)', 0), N('y3', 'y₃ (C)', 3)],
    compute({ x1, y1, x2, y2, x3, y3 }) {
      const c = triangleCentres([x1, y1], [x2, y2], [x3, y3]);
      return {
        rows: [
          { label: 'Centroid G', value: pt(c.G) }, { label: 'Incentre I', value: pt(c.I) }, { label: 'Circumcentre O', value: pt(c.O) }, { label: 'Orthocentre H', value: pt(c.H) },
          { label: 'Inradius r', value: c.r }, { label: 'Circumradius R', value: c.R }, { label: 'Area', value: c.area },
          { label: 'Sides a = BC, b = CA, c = AB', value: `${fnum(c.a)}, ${fnum(c.b)}, ${fnum(c.c)}` },
        ],
        table: { head: ['Centre', 'Where lines meet', 'Formula'], rows: [
          ['Centroid G', 'Medians', '((x₁ + x₂ + x₃)/3, (y₁ + y₂ + y₃)/3)'], ['Incentre I', 'Angle bisectors', '((ax₁ + bx₂ + cx₃)/(a + b + c), (ay₁ + by₂ + cy₃)/(a + b + c))'],
          ['Circumcentre O', 'Perpendicular bisectors', 'Point equidistant from A, B and C'], ['Orthocentre H', 'Altitudes', 'H = A + B + C − 2O'],
        ] },
        note: 'O, G and H lie on the Euler line with HG : GO = 2 : 1.',
      };
    },
    formula: 'G = (A + B + C)/3; I = (aA + bB + cC)/(a + b + c); O from |OA| = |OB| = |OC|; H = 3G − 2O' },

  { id: 'collinearity-checker', name: 'Collinearity of three points checker', type: 'calc', group: 'Coordinate geometry',
    desc: 'Check whether three points lie on one straight line using the area of the triangle, slopes and distances.',
    keywords: ['collinear points', 'are the points collinear', 'area of triangle zero', 'three points on a line', 'class 10', 'class 11', 'coordinate geometry', 'ncert', 'samrekh bindu', 'colinear'],
    inputs: [N('x1', 'x₁ (A)', 1), N('y1', 'y₁ (A)', -1), N('x2', 'x₂ (B)', 2), N('y2', 'y₂ (B)', 1), N('x3', 'x₃ (C)', 4), N('y3', 'y₃ (C)', 5)],
    compute({ x1, y1, x2, y2, x3, y3 }) {
      const D = x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2);
      const [ab, bc, ac] = [Math.hypot(x2 - x1, y2 - y1), Math.hypot(x3 - x2, y3 - y2), Math.hypot(x3 - x1, y3 - y1)];
      const s = Math.max(ab, bc, ac);
      const col = Math.abs(D) <= 1e-12 * s * s;
      const slope = (dx, dy) => (dx === 0 ? (dy === 0 ? 'Same point' : 'Undefined (vertical)') : dy / dx);
      return [
        { label: 'Collinear?', value: col ? 'Yes, the points lie on one line' : 'No' },
        { label: 'Area of triangle ABC', value: col ? 0 : Math.abs(D) / 2 },
        { label: 'Working', value: `x₁(y₂ − y₃) + x₂(y₃ − y₁) + x₃(y₁ − y₂) = ${fnum(col ? 0 : D)}` },
        { label: 'Slope AB', value: slope(x2 - x1, y2 - y1) }, { label: 'Slope BC', value: slope(x3 - x2, y3 - y2) },
        { label: 'AB, BC, AC', value: `${fnum(ab)}, ${fnum(bc)}, ${fnum(ac)}` },
      ];
    },
    formula: 'Collinear ⇔ area = ½|x₁(y₂ − y₃) + x₂(y₃ − y₁) + x₃(y₁ − y₂)| = 0 ⇔ slope AB = slope BC' },

  { id: 'angle-between-two-lines', name: 'Angle between two lines calculator', type: 'calc', group: 'Coordinate geometry',
    desc: 'Acute and obtuse angle between two straight lines, whether they are parallel or perpendicular, and their point of intersection.',
    keywords: ['angle between two lines', 'tan theta = (m2-m1)/(1+m1m2)', 'parallel lines', 'perpendicular lines', 'point of intersection', 'class 11', 'straight lines', 'ncert', 'jee'],
    inputs: [T('l1', 'Line 1', 'x - 2y + 3 = 0', { help: 'Any form, e.g. y = 2x + 3 or 3x − 4y + 5 = 0' }), T('l2', 'Line 2', '3x + y - 1 = 0')],
    compute({ l1, l2 }) {
      const L1 = parseLinear(l1);
      const L2 = parseLinear(l2);
      const [[a1, b1], [a2, b2]] = [L1.n, L2.n];
      const cr = a1 * b2 - a2 * b1;
      const dt = a1 * a2 + b1 * b2;
      const sc = norm(L1.n) * norm(L2.n);
      const par = Math.abs(cr) <= 1e-12 * sc;
      const perp = Math.abs(dt) <= 1e-12 * sc;
      const th = par ? 0 : perp ? 90 : deg(Math.atan(Math.abs(cr / dt)));
      const same = par && Math.abs(a1 * L2.c - a2 * L1.c) + Math.abs(b1 * L2.c - b2 * L1.c) <= 1e-12 * sc * Math.max(1, Math.abs(L1.c), Math.abs(L2.c));
      const slope = (a, b) => (b === 0 ? 'not defined' : fnum(-a / b || 0));
      return [
        { label: 'Acute angle θ', value: th, unit: '°' },
        { label: 'Obtuse angle (180° − θ)', value: 180 - th, unit: '°' },
        { label: 'tan θ', value: perp ? 'Not defined (θ = 90°)' : Math.abs(cr / dt) },
        { label: 'Relation', value: same ? 'Coincident (the same line)' : par ? 'Parallel' : perp ? 'Perpendicular' : 'Intersecting' },
        { label: 'Slopes m₁, m₂', value: `${slope(a1, b1)}, ${slope(a2, b2)}` },
        !par && { label: 'Point of intersection', value: pt([(b1 * L2.c - b2 * L1.c) / cr, (a2 * L1.c - a1 * L2.c) / cr]) },
      ];
    },
    formula: 'tan θ = |(m₂ − m₁)/(1 + m₁m₂)|; for a₁x + b₁y + c₁ = 0 and a₂x + b₂y + c₂ = 0: tan θ = |a₁b₂ − a₂b₁| / |a₁a₂ + b₁b₂|' },

  { id: 'point-line-distance', name: 'Distance of a point from a line calculator', type: 'calc', group: 'Coordinate geometry',
    desc: 'Distance from a point to the line ax + by + c = 0, which side it lies on, and the foot of the perpendicular.',
    keywords: ['distance of a point from a line', 'perpendicular distance', '|ax1+by1+c|/sqrt(a2+b2)', 'class 11', 'straight lines', 'ncert', 'jee', 'lamb doori'],
    inputs: [N('x0', 'x₀', 3), N('y0', 'y₀', -5), T('line', 'Line', '3x - 4y - 26 = 0', { help: 'Any form, e.g. y = 2x + 3' })],
    compute({ x0, y0, line }) {
      const { n, c } = parseLinear(line);
      const r = footImage([x0, y0], n, c);
      const k = niceCoeffs([...n, c]);
      const side = Math.abs(r.signed) <= 1e-12 * Math.max(1, Math.abs(c), norm(n) * Math.hypot(x0, y0)) ? 'On the line' : c === 0 ? 'Not on the line (the line passes through the origin)' : Math.sign(r.signed) === Math.sign(c) ? 'Same side as the origin' : 'Opposite side to the origin';
      return [
        { label: 'Distance', value: side === 'On the line' ? 0 : r.dist },
        { label: 'Working', value: `|a·x₀ + b·y₀ + c| ÷ √(a² + b²) = |${fnum(r.signed)}| ÷ ${fnum(norm(n))}` },
        { label: 'Position', value: side },
        { label: 'Foot of the perpendicular', value: pt(r.foot) },
        { label: 'Distance of the origin from the line', value: Math.abs(c) / norm(n) },
        { label: 'Line (general form)', value: linStr(k.slice(0, 2), ['x', 'y'], k[2]) },
      ];
    },
    formula: 'd = |ax₀ + by₀ + c| / √(a² + b²)' },

  { id: 'parallel-lines-distance', name: 'Distance between parallel lines calculator', type: 'calc', group: 'Coordinate geometry',
    desc: 'Distance between two parallel straight lines, after rewriting them with the same x and y coefficients.',
    keywords: ['distance between parallel lines', '|c1-c2|/sqrt(a2+b2)', 'parallel lines', 'class 11', 'straight lines', 'ncert', 'jee'],
    inputs: [T('l1', 'Line 1', '3x - 4y + 7 = 0'), T('l2', 'Line 2 (parallel)', '6x - 8y + 5 = 0')],
    compute({ l1, l2 }) {
      const L1 = parseLinear(l1);
      const L2 = parseLinear(l2);
      const cr = L1.n[0] * L2.n[1] - L2.n[0] * L1.n[1];
      if (Math.abs(cr) > 1e-12 * norm(L1.n) * norm(L2.n)) fail('These lines are not parallel, so they intersect (distance 0)');
      const k = dot(L1.n, L2.n) / dot(L2.n, L2.n);
      const c2 = L2.c * k;
      const d = Math.abs(L1.c - c2) / norm(L1.n);
      return [
        { label: 'Distance between the lines', value: d <= 1e-12 * Math.max(1, Math.abs(L1.c)) ? 0 : d },
        { label: 'Line 2 rewritten', value: linStr(L1.n, ['x', 'y'], c2) },
        { label: 'Working', value: `|c₁ − c₂| ÷ √(a² + b²) = |${fnum(L1.c)} − (${fnum(c2)})| ÷ ${fnum(norm(L1.n))}` },
        d <= 1e-12 * Math.max(1, Math.abs(L1.c)) && { label: 'Note', value: 'The two equations describe the same line' },
      ];
    },
    formula: 'For ax + by + c₁ = 0 and ax + by + c₂ = 0: d = |c₁ − c₂| / √(a² + b²)' },

  { id: 'foot-of-perpendicular-image', name: 'Foot of perpendicular and image of a point in a line', type: 'calc', group: 'Coordinate geometry',
    desc: 'Foot of the perpendicular from a point to a line, the mirror image (reflection) of the point and the perpendicular line through it.',
    keywords: ['foot of perpendicular', 'image of a point in a line', 'reflection of a point', 'mirror image', 'class 11', 'straight lines', 'jee', 'ncert'],
    inputs: [N('x0', 'x₀', 1), N('y0', 'y₀', 2), T('line', 'Line (mirror)', 'x - 3y + 4 = 0')],
    compute({ x0, y0, line }) {
      const { n, c } = parseLinear(line);
      const r = footImage([x0, y0], n, c);
      const pc = niceCoeffs([n[1], -n[0], n[0] * y0 - n[1] * x0]);
      return [
        { label: 'Foot of the perpendicular', value: pt(r.foot) },
        { label: 'Image (reflection) of the point', value: pt(r.image) },
        { label: 'Distance from the line', value: r.dist },
        { label: 'Perpendicular through the point', value: linStr(pc.slice(0, 2), ['x', 'y'], pc[2]) },
      ];
    },
    formula: '(h − x₀)/a = (k − y₀)/b = −(ax₀ + by₀ + c)/(a² + b²) gives the foot; use −2(ax₀ + by₀ + c)/(a² + b²) for the image' },

  { id: 'line-equation-forms', name: 'Equation of a line in all forms', type: 'calc', group: 'Coordinate geometry',
    desc: 'Line equation in general, slope-intercept, intercept and normal form from two points, point-slope, intercepts or an equation.',
    keywords: ['equation of a line', 'slope intercept form', 'intercept form', 'normal form', 'x cos w + y sin w = p', 'two point form', 'point slope form', 'general form', 'class 11', 'straight lines', 'ncert', 'jee' , 'Equation of a line from two points', 'line from two points', 'line through two points', 'equation of line', 'slope formula', 'perpendicular slope', 'Slope and intercept calculator', 'slope intercept calculator', 'y = mx + c', 'gradient', 'y intercept', 'x intercept', 'dhal', 'line equation', 'standard form'],
    inputs: [
      S('mode', 'Given', [['two', 'Two points: x₁, y₁, x₂, y₂'], ['ps', 'Point and slope: x₁, y₁, m'], ['si', 'Slope and y-intercept: m, c'], ['int', 'Intercepts: a, b'], ['normal', 'Normal: p, ω (°)'], ['gen', 'Any equation, e.g. 3x + 2y = 12']]),
      T('v', 'Values', '1, 3, 4, 9', { help: 'Comma-separated numbers in the order shown, or the equation' }),
    ],
    compute({ mode, v }) {
      let a;
      let b;
      let c;
      if (mode === 'gen') ({ n: [a, b], c } = parseLinear(v));
      else {
        const need = { two: 4, ps: 3, si: 2, int: 2, normal: 2 }[mode];
        const x = parseList(v, { label: 'Values' });
        if (x.length !== need) fail(`Enter exactly ${need} numbers for this form`);
        if (x.some((t) => Math.abs(t) > 1e12)) fail('Values must be at most 10¹² in size');
        if (mode === 'two') {
          const [x1, y1, x2, y2] = x;
          if (x1 === x2 && y1 === y2) fail('The two points must be different');
          [a, b, c] = [y2 - y1, x1 - x2, x2 * y1 - x1 * y2];
        } else if (mode === 'ps') [a, b, c] = [x[2], -1, x[1] - x[2] * x[0]];
        else if (mode === 'si') [a, b, c] = [x[0], -1, x[1]];
        else if (mode === 'int') {
          if (!x[0] || !x[1]) fail('Both intercepts must be non-zero');
          [a, b, c] = [x[1], x[0], -x[0] * x[1]];
        } else {
          if (x[0] < 0) fail('In normal form p (distance from the origin) must not be negative');
          [a, b, c] = [Math.cos(rad(x[1])), Math.sin(rad(x[1])), -x[0]];
        }
      }
      [a, b, c] = snap([a, b, c]);
      const k = niceCoeffs([a, b, c]);
      const L = Math.hypot(a, b);
      const s = c !== 0 ? -Math.sign(c) / L : b < 0 || (b === 0 && a < 0) ? -1 / L : 1 / L;
      const w = (((deg(Math.atan2(b * s, a * s)) % 360) + 360) % 360);
      const den = (t) => (t < 0 ? `(${fnum(t)})` : fnum(t));
      return [
        { label: 'General form', value: linStr(k.slice(0, 2), ['x', 'y'], k[2]) },
        { label: 'Slope-intercept form', value: b ? `y = ${exprStr([-a / b], ['x'], -c / b)}` : `x = ${fnum(-c / a)} (vertical line)` },
        { label: 'Intercept form', value: a && b && c ? `x/${den(-c / a)} + y/${den(-c / b)} = 1` : 'Not possible (the line passes through the origin or is parallel to an axis)' },
        { label: 'Normal form', value: `x cos ${fnum(w)}° + y sin ${fnum(w)}° = ${fnum(Math.abs(c) / L)}` },
        { label: 'Slope m', value: b ? -a / b || 0 : 'Not defined (vertical line)' },
        { label: 'Inclination (angle with +x-axis)', value: b ? (deg(Math.atan(-a / b)) + 180) % 180 : 90, unit: '°' },
        { label: 'x-intercept', value: a ? -c / a || 0 : c ? 'None (horizontal line)' : 'The line is the x-axis' },
        { label: 'y-intercept', value: b ? -c / b || 0 : c ? 'None (vertical line)' : 'The line is the y-axis' },
        { label: 'Distance from the origin p', value: Math.abs(c) / L },
      ];
    },
    formula: 'ax + by + c = 0 ⇒ y = −(a/b)x − c/b; x/(−c/a) + y/(−c/b) = 1; divide by ∓√(a² + b²) (sign opposite to c) for x cos ω + y sin ω = p' },

  { id: 'circle-equation-calculator', name: 'Equation of a circle calculator', type: 'calc', group: 'Conic sections',
    desc: 'Circle equation from centre and radius or diameter ends, or centre and radius from x² + y² + 2gx + 2fy + c = 0.',
    keywords: ['equation of circle', 'centre and radius of circle', 'x2+y2+2gx+2fy+c=0', 'general equation of circle', 'standard form of circle', 'diameter form', 'class 11', 'conic sections', 'ncert', 'jee', 'vritt ka samikaran'],
    inputs: [
      S('mode', 'Given', [['cr', 'Centre and radius'], ['gen', 'General equation'], ['dia', 'Ends of a diameter']]),
      T('c', 'Centre (h, k) or first end of the diameter', '-3, 2'), P('r', 'Radius (centre mode)', 4),
      T('eq', 'General equation (equation mode)', 'x^2 + y^2 + 8x + 10y - 8 = 0', { required: false }), T('e2', 'Second end of the diameter (diameter mode)', '3, 6', { required: false }),
    ],
    compute({ mode, c, r, eq, e2 }) {
      let h;
      let k;
      if (mode === 'gen') {
        const q = parseConic(eq);
        if (q.A === 0 || q.B !== 0 || Math.abs(q.A - q.C) > 1e-12 * Math.abs(q.A)) fail('A circle needs equal x² and y² coefficients and no xy term');
        h = -q.D / q.A / 2;
        k = -q.E / q.A / 2;
        const F = q.F / q.A;
        const r2 = h * h + k * k - F;
        if (r2 < -1e-12 * Math.max(1, h * h + k * k, Math.abs(F))) fail(`No real circle: g² + f² − c = ${fnum(r2)} is negative`);
        r = Math.sqrt(Math.max(0, r2));
      } else if (mode === 'cr') [h, k] = parseVec(c, 'Centre', { dims: [2] });
      else {
        const A = parseVec(c, 'First end', { dims: [2] });
        const B = parseVec(e2, 'Second end', { dims: [2] });
        if (!norm(sub(B, A))) fail('The two ends of the diameter must be different');
        [h, k] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        r = norm(sub(B, A)) / 2;
      }
      const F = h * h + k * k - r * r;
      return [
        { label: 'Centre', value: pt([h, k]) }, { label: 'Radius', value: r },
        { label: 'Standard form', value: `${shiftStr('x', h)}² + ${shiftStr('y', k)}² = ${fnum(r * r)}` },
        { label: 'General form', value: `${exprStr([1, 1, -2 * h, -2 * k], ['x²', 'y²', 'x', 'y'], F)} = 0` },
        { label: 'g, f, c', value: `${fnum(-h)}, ${fnum(-k)}, ${fnum(F)}` },
        { label: 'Diameter', value: 2 * r }, { label: 'Area', value: PI * r * r }, { label: 'Circumference', value: 2 * PI * r },
        r === 0 && { label: 'Note', value: 'Radius 0: this is a point circle' },
      ];
    },
    formula: '(x − h)² + (y − k)² = r²; x² + y² + 2gx + 2fy + c = 0 has centre (−g, −f) and r = √(g² + f² − c); diameter form (x − x₁)(x − x₂) + (y − y₁)(y − y₂) = 0' },
  // ---- Conic sections ----
  { id: 'parabola-calculator', name: 'Parabola calculator (focus, directrix, latus rectum)', type: 'calc', group: 'Conic sections',
    desc: 'Vertex, focus, directrix, axis and latus rectum of a parabola from y² = 4ax, x² = 4ay, their shifted forms or y = Ax² + Bx + C.',
    keywords: ['parabola', 'focus of parabola', 'directrix', 'latus rectum', 'y2=4ax', 'x2=4ay', 'vertex of parabola', 'class 11', 'conic sections', 'ncert', 'jee', 'parvalay'],
    inputs: [
      S('form', 'Equation form', [['y2', '(y − k)² = 4a(x − h)  (axis horizontal)'], ['x2', '(x − h)² = 4a(y − k)  (axis vertical)'], ['quad', 'y = Ax² + Bx + C (enter A, B, C below)']]),
      N('a', 'a (or A)', 3), N('h', 'h (or B)', 0), N('k', 'k (or C)', 0),
    ],
    compute({ form, a, h, k }) {
      if (form === 'quad') {
        if (!a) fail('A must not be 0 (that is a straight line)');
        [a, h, k] = [1 / (4 * a), -h / (2 * a), k - (h * h) / (4 * a)];
      }
      if (!a) fail('a must not be 0 (that is not a parabola)');
      const v = form !== 'y2';
      const P_ = (along, across) => pt(v ? [h + across, k + along] : [h + along, k + across]);
      const co = fnum(4 * a) === '1' ? '' : fnum(4 * a) === '-1' ? '−' : fnum(4 * a);
      return {
        rows: [
          { label: 'Vertex', value: pt([h, k]) }, { label: 'Focus', value: P_(a, 0) },
          { label: 'Directrix', value: v ? `y = ${fnum(k - a)}` : `x = ${fnum(h - a)}` },
          { label: 'Axis of symmetry', value: v ? `x = ${fnum(h)}` : `y = ${fnum(k)}` },
          { label: 'Length of latus rectum |4a|', value: Math.abs(4 * a) },
          { label: 'Ends of latus rectum', value: `${P_(a, 2 * a)} and ${P_(a, -2 * a)}` },
          { label: 'Opens', value: v ? (a > 0 ? 'Upward' : 'Downward') : a > 0 ? 'To the right' : 'To the left' },
          { label: 'Focal length |a|', value: Math.abs(a) }, { label: 'Eccentricity', value: 1 },
          { label: 'Standard form', value: v ? `${shiftStr('x', h)}² = ${co}${shiftStr('y', k)}` : `${shiftStr('y', k)}² = ${co}${shiftStr('x', h)}` },
          { label: 'Expanded form', value: `${v ? exprStr([1, -2 * h, -4 * a], ['x²', 'x', 'y'], h * h + 4 * a * k) : exprStr([1, -2 * k, -4 * a], ['y²', 'y', 'x'], k * k + 4 * a * h)} = 0` },
        ],
      };
    },
    formula: 'y² = 4ax: focus (a, 0), directrix x = −a, latus rectum 4a. y = Ax² + Bx + C: vertex (−B/2A, C − B²/4A), a = 1/(4A).' },

  { id: 'ellipse-properties', name: 'Ellipse properties calculator (foci, eccentricity, directrix)', type: 'calc', group: 'Conic sections',
    desc: 'Foci, vertices, eccentricity, latus rectum and directrices of an ellipse (x − h)²/A + (y − k)²/B = 1 with the major axis along x or y.',
    keywords: ['ellipse', 'foci of ellipse', 'eccentricity of ellipse', 'latus rectum of ellipse', 'directrix', 'major axis', 'minor axis', 'x2/a2+y2/b2=1', 'class 11', 'conic sections', 'ncert', 'jee', 'deerghvritt'],
    inputs: [S('given', 'Values entered are', [['sq', 'Denominators (e.g. 36 and 16 in x²/36 + y²/16 = 1)'], ['len', 'Semi-axis lengths along x and y']]), P('A', 'Under (x − h)²', 36), P('B', 'Under (y − k)²', 16), N('h', 'Centre h', 0), N('k', 'Centre k', 0)],
    compute({ given, A, B, h, k }) {
      const [X, Y] = given === 'len' ? [A * A, B * B] : [A, B];
      const alongX = X >= Y;
      const a = Math.sqrt(Math.max(X, Y));
      const b = Math.sqrt(Math.min(X, Y));
      const c = Math.sqrt((a - b) * (a + b));
      const e = c / a;
      const P_ = (u, w) => pt(alongX ? [h + u, k + w] : [h + w, k + u]);
      const ax = alongX ? 'x' : 'y';
      const c0 = alongX ? h : k;
      return [
        { label: 'Eccentricity e', value: e },
        { label: 'Foci', value: `${P_(c, 0)} and ${P_(-c, 0)}` },
        { label: 'Vertices (ends of major axis)', value: `${P_(a, 0)} and ${P_(-a, 0)}` },
        { label: 'Ends of minor axis', value: `${P_(0, b)} and ${P_(0, -b)}` },
        { label: 'a, b, c', value: `${fnum(a)}, ${fnum(b)}, ${fnum(c)}` },
        { label: 'Major axis length 2a', value: 2 * a }, { label: 'Minor axis length 2b', value: 2 * b },
        { label: 'Length of latus rectum 2b²/a', value: (2 * b * b) / a },
        { label: 'Directrices', value: e > 0 ? `${ax} = ${fnum(c0 + a / e)} and ${ax} = ${fnum(c0 - a / e)}` : 'None (this is a circle)' },
        { label: 'Major axis along', value: X === Y ? 'Circle (a = b)' : `${ax}-direction` },
        { label: 'Area πab', value: PI * a * b },
        { label: 'Equation', value: `${shiftStr('x', h)}²/${fnum(X)} + ${shiftStr('y', k)}²/${fnum(Y)} = 1` },
      ];
    },
    formula: 'a ≥ b, c² = a² − b², e = c/a; foci (±c, 0), latus rectum 2b²/a, directrices x = ±a/e (major axis along x, centre at origin)' },

  { id: 'hyperbola-calculator', name: 'Hyperbola calculator (foci, asymptotes, eccentricity)', type: 'calc', group: 'Conic sections',
    desc: 'Foci, vertices, eccentricity, latus rectum, directrices and asymptotes of a hyperbola with its transverse axis along x or y.',
    keywords: ['hyperbola', 'asymptotes of hyperbola', 'foci of hyperbola', 'eccentricity of hyperbola', 'transverse axis', 'conjugate axis', 'x2/a2-y2/b2=1', 'rectangular hyperbola', 'class 11', 'conic sections', 'ncert', 'jee', 'atiparvalay'],
    inputs: [
      S('axis', 'Transverse axis', [['x', 'Along x: (x − h)²/a² − (y − k)²/b² = 1'], ['y', 'Along y: (y − k)²/a² − (x − h)²/b² = 1']]),
      S('given', 'Values entered are', [['sq', 'Denominators a² and b²'], ['len', 'Lengths a and b']]), P('A', 'a² (under the positive term)', 16), P('B', 'b² (under the negative term)', 9), N('h', 'Centre h', 0), N('k', 'Centre k', 0),
    ],
    compute({ axis, given, A, B, h, k }) {
      const [a2, b2] = given === 'len' ? [A * A, B * B] : [A, B];
      const [a, b] = [Math.sqrt(a2), Math.sqrt(b2)];
      const c = Math.sqrt(a2 + b2);
      const e = c / a;
      const X = axis === 'x';
      const P_ = (u, w) => pt(X ? [h + u, k + w] : [h + w, k + u]);
      const ax = X ? 'x' : 'y';
      const c0 = X ? h : k;
      const m = X ? b / a : a / b;
      const ms = fnum(m) === '1' ? '' : fnum(m);
      return [
        { label: 'Eccentricity e', value: e },
        { label: 'Foci', value: `${P_(c, 0)} and ${P_(-c, 0)}` },
        { label: 'Vertices', value: `${P_(a, 0)} and ${P_(-a, 0)}` },
        { label: 'Ends of conjugate axis', value: `${P_(0, b)} and ${P_(0, -b)}` },
        { label: 'a, b, c', value: `${fnum(a)}, ${fnum(b)}, ${fnum(c)}` },
        { label: 'Transverse axis length 2a', value: 2 * a }, { label: 'Conjugate axis length 2b', value: 2 * b },
        { label: 'Length of latus rectum 2b²/a', value: (2 * b2) / a },
        { label: 'Asymptotes', value: `${shiftStr('y', k)} = ±${ms}${shiftStr('x', h)}` },
        { label: 'Directrices', value: `${ax} = ${fnum(c0 + a / e)} and ${ax} = ${fnum(c0 - a / e)}` },
        a2 === b2 && { label: 'Type', value: 'Rectangular hyperbola (a = b, e = √2)' },
        { label: 'Equation', value: X ? `${shiftStr('x', h)}²/${fnum(a2)} − ${shiftStr('y', k)}²/${fnum(b2)} = 1` : `${shiftStr('y', k)}²/${fnum(a2)} − ${shiftStr('x', h)}²/${fnum(b2)} = 1` },
      ];
    },
    formula: 'c² = a² + b², e = c/a > 1; foci (±c, 0), latus rectum 2b²/a, directrices x = ±a/e, asymptotes y = ±(b/a)x (transverse axis along x, centre at origin)' },

  { id: 'conic-section-identifier', name: 'Conic section identifier (general second-degree equation)', type: 'calc', group: 'Conic sections',
    desc: 'Identify the conic Ax² + Bxy + Cy² + Dx + Ey + F = 0 as a circle, ellipse, parabola, hyperbola or degenerate case using B² − 4AC and Δ.',
    keywords: ['identify conic', 'type of conic', 'discriminant b2-4ac', 'general second degree equation', 'circle ellipse parabola hyperbola', 'pair of straight lines', 'rotation of axes', 'class 11', 'jee', 'conic sections'],
    inputs: [T('eq', 'Equation', '4x^2 + 9y^2 - 16x + 18y - 11 = 0', { help: 'Use x^2 or x², and xy or x*y' })],
    compute({ eq }) {
      const q = parseConic(eq);
      const r = classifyConic(q);
      const rows = [
        { label: 'Conic', value: r.type },
        { label: 'B² − 4AC', value: r.disc },
        { label: 'Δ (3×3 determinant)', value: r.delta },
        { label: 'A, B, C, D, E, F', value: [q.A, q.B, q.C, q.D, q.E, q.F].map((x) => fnum(x)).join(', ') },
      ];
      if (r.centre) rows.push({ label: 'Centre', value: pt(r.centre) });
      if (q.B !== 0) rows.push({ label: 'Rotation of axes to remove xy', value: r.rotation, unit: '°' });
      if (r.type === 'Parabola') rows.push({ label: 'Eccentricity', value: 1 });
      if (r.centre && /^(Circle|Ellipse|Hyperbola|Rectangular)/.test(r.type)) {
        const [x0, y0] = r.centre;
        const Fp = q.F + (q.D * x0 + q.E * y0) / 2;
        const t = rad(r.rotation);
        const [cs, sn] = [Math.cos(t), Math.sin(t)];
        const pX = -Fp / (q.A * cs * cs + q.B * sn * cs + q.C * sn * sn);
        const pY = -Fp / (q.A * sn * sn - q.B * sn * cs + q.C * cs * cs);
        const hyp = pX < 0 || pY < 0;
        const e = hyp ? Math.sqrt(1 + Math.abs(Math.min(pX, pY)) / Math.max(pX, pY)) : Math.sqrt(1 - Math.min(pX, pY) / Math.max(pX, pY));
        rows.push(
          { label: 'Eccentricity', value: e },
          { label: `Reduced form (X, Y measured from the centre${q.B ? ', rotated axes' : ''})`, value: !hyp ? `X²/${fnum(pX)} + Y²/${fnum(pY)} = 1` : pX > 0 ? `X²/${fnum(pX)} − Y²/${fnum(-pY)} = 1` : `Y²/${fnum(pY)} − X²/${fnum(-pX)} = 1` },
        );
      }
      return { rows, note: 'B² − 4AC < 0: ellipse (circle if A = C, B = 0); = 0: parabola; > 0: hyperbola. Δ = 0 means a degenerate conic (lines or a point).' };
    },
    formula: 'Δ = det[[A, B/2, D/2], [B/2, C, E/2], [D/2, E/2, F]]; type from the sign of B² − 4AC when Δ ≠ 0' },
  // ---- 3D geometry ----
  { id: 'direction-cosines-ratios', name: 'Direction cosines and direction ratios calculator', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Direction cosines l, m, n and direction angles of a line from its direction ratios or two points, or the third angle from two of them.',
    keywords: ['direction cosines', 'direction ratios', 'l2+m2+n2=1', 'direction angles', 'dc', 'dr', 'line through two points', 'class 12', 'three dimensional geometry', 'ncert', 'jee', 'cbse'],
    inputs: [
      S('mode', 'Given', [['dr', 'Direction ratios a, b, c'], ['pts', 'Two points on the line'], ['ang', 'Two direction angles α, β (°): find γ']]),
      T('p', 'Direction ratios / point A / angles α, β', '2, -1, -2'), T('q', 'Point B (two-points mode)', '1, 2, 3', { required: false }),
    ],
    compute({ mode, p, q }) {
      if (mode === 'ang') {
        const [al, be] = parseVec(p, 'Angles α, β', { dims: [2] });
        if ([al, be].some((x) => x < 0 || x > 180)) fail('Direction angles must be between 0° and 180°');
        const [l, m] = [Math.cos(rad(al)), Math.cos(rad(be))];
        const s = 1 - l * l - m * m;
        if (s < -1e-12) fail('No line makes these two angles: cos²α + cos²β must not exceed 1');
        const n = Math.sqrt(Math.max(0, s));
        const g = deg(Math.acos(n));
        return [
          { label: 'Angle γ with the z-axis', value: Math.abs(g - 90) < 1e-9 ? '90°' : `${fnum(g)}° or ${fnum(180 - g)}°` },
          { label: 'Direction cosines (l, m, n)', value: `${pt(snap([l, m, n]))}${n ? ` or ${pt(snap([l, m, -n]))}` : ''}` },
          { label: 'Working', value: `cos²γ = 1 − cos²α − cos²β = ${fnum(Math.max(0, s))}` },
        ];
      }
      const v = mode === 'pts' ? sub(parseVec(q, 'Point B'), parseVec(p, 'Point A')) : parseVec(p, 'Direction ratios');
      const L = norm(v);
      if (!L) fail(mode === 'pts' ? 'The two points must be different' : 'Direction ratios cannot all be 0');
      const dc = v.map((x) => x / L);
      const ints = v.every((x) => Number.isInteger(x)) && L * L < 1e12;
      const S2 = Math.round(L * L);
      const rt = Math.round(Math.sqrt(S2));
      const exact = (x) => {
        if (rt * rt !== S2) return `${x}/√${S2}`;
        const [u, w] = niceCoeffs([Math.abs(x), rt]);
        return `${x < 0 ? '−' : ''}${x === 0 ? 0 : w === 1 ? u : `${u}/${w}`}`;
      };
      return [
        { label: 'Direction cosines (l, m, n)', value: pt(dc) },
        ints && { label: 'Exact', value: `(${v.map(exact).join(', ')})` },
        { label: 'Direction ratios', value: pt(niceCoeffs(v)) },
        { label: 'Angles α, β, γ with the x, y, z axes', value: dc.map((x) => `${fnum(deg(Math.acos(Math.max(-1, Math.min(1, x)))))}°`).join(', ') },
        { label: 'Magnitude √(a² + b² + c²)', value: L },
        { label: 'Check l² + m² + n²', value: dot(dc, dc) },
      ];
    },
    formula: 'l = a/√(a² + b² + c²), m = b/√(…), n = c/√(…); l = cos α, m = cos β, n = cos γ; l² + m² + n² = 1',
    note: '(−l, −m, −n) describe the same line in the opposite direction.' },

  { id: 'angle-between-lines-3d', name: 'Angle between two lines in 3D calculator', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Angle between two lines in space from their direction ratios, and whether they are parallel or perpendicular.',
    keywords: ['angle between two lines', '3d lines', 'direction ratios', 'cos theta = |a1a2+b1b2+c1c2|', 'parallel lines 3d', 'perpendicular lines', 'class 12', 'three dimensional geometry', 'ncert', 'jee'],
    inputs: [T('b1', 'Direction ratios of line 1', '5, -12, 13'), T('b2', 'Direction ratios of line 2', '-3, 4, 5')],
    compute({ b1, b2 }) {
      const u = parseVec(b1, 'Line 1');
      const v = parseVec(b2, 'Line 2');
      const nu = norm(u);
      const nv = norm(v);
      if (!nu || !nv) fail('Direction ratios cannot all be 0');
      const cosv = Math.min(1, Math.abs(dot(u, v)) / (nu * nv));
      const par = norm(cross(u, v)) <= 1e-12 * nu * nv;
      const perp = Math.abs(dot(u, v)) <= 1e-12 * nu * nv;
      const th = par ? 0 : perp ? 90 : deg(Math.acos(cosv));
      return [
        { label: 'Angle θ (acute)', value: th, unit: '°' },
        { label: 'cos θ', value: perp ? 0 : cosv },
        { label: 'Working', value: `cos θ = |${fnum(dot(u, v))}| ÷ (${fnum(nu)} × ${fnum(nv)})` },
        { label: 'Relation', value: par ? 'Parallel' : perp ? 'Perpendicular' : 'Neither parallel nor perpendicular' },
        { label: 'Obtuse angle (180° − θ)', value: 180 - th, unit: '°' },
      ];
    },
    formula: 'cos θ = |a₁a₂ + b₁b₂ + c₁c₂| / (√(a₁² + b₁² + c₁²)·√(a₂² + b₂² + c₂²))' },

  { id: 'plane-through-three-points', name: 'Equation of a plane through three points', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Cartesian, vector and intercept form of the plane through three non-collinear points, with its normal and distance from the origin.',
    keywords: ['equation of plane', 'plane through three points', 'normal vector', 'intercept form of plane', 'vector equation of plane', 'class 12', 'three dimensional geometry', 'ncert', 'jee', 'samtal'],
    inputs: [T('A', 'Point A', '1, 1, 0'), T('B', 'Point B', '1, 2, 1'), T('C', 'Point C', '-2, 2, -1')],
    compute({ A, B, C }) {
      const [a, b, c] = [parseVec(A, 'Point A'), parseVec(B, 'Point B'), parseVec(C, 'Point C')];
      const n0 = cross(sub(b, a), sub(c, a));
      if (norm(n0) <= 1e-12 * norm(sub(b, a)) * norm(sub(c, a))) fail('The three points are collinear (or repeated), so they do not fix a unique plane');
      const k = niceCoeffs([...n0, -dot(n0, a)]);
      const n = k.slice(0, 3);
      const d = -k[3];
      const den = (t) => (t < 0 ? `(${fnum(t)})` : fnum(t));
      return [
        { label: 'Equation of the plane', value: linStr(n, ['x', 'y', 'z'], -d, true) },
        { label: 'Normal vector n', value: pt(n) },
        { label: 'Vector form', value: `r · ${pt(n)} = ${fnum(d)}` },
        { label: 'Intercept form', value: d && n.every(Boolean) ? `x/${den(d / n[0])} + y/${den(d / n[1])} + z/${den(d / n[2])} = 1` : 'Not possible (the plane passes through the origin or is parallel to an axis)' },
        { label: 'Distance from the origin', value: Math.abs(d) / norm(n) },
        { label: 'Unit normal', value: pt(scale(n, 1 / norm(n))) },
      ];
    },
    formula: 'n = AB × AC; plane: n · (r − a) = 0, i.e. ax + by + cz = d' },

  { id: 'point-plane-distance', name: 'Distance of a point from a plane calculator', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Perpendicular distance of a point from a plane, the foot of the perpendicular and the image (reflection) of the point in the plane.',
    keywords: ['distance of a point from a plane', 'perpendicular distance plane', 'foot of perpendicular plane', 'image of a point in a plane', '|ax1+by1+cz1-d|', 'class 12', 'three dimensional geometry', 'ncert', 'jee'],
    inputs: [T('P', 'Point (x, y, z)', '2, 5, -3'), T('plane', 'Plane', '6x - 3y + 2z = 4', { help: 'e.g. 2x − y + 3z = 5' })],
    compute({ P, plane }) {
      const p = parseVec(P, 'Point');
      const { n, c } = parseLinear(plane, ['x', 'y', 'z'], 'plane');
      const r = footImage(p, n, c);
      const on = Math.abs(r.signed) <= 1e-12 * Math.max(1, Math.abs(c), norm(n) * norm(p));
      return [
        { label: 'Distance', value: on ? 0 : r.dist },
        { label: 'Working', value: `|a·x₁ + b·y₁ + c·z₁ − d| ÷ √(a² + b² + c²) = |${fnum(r.signed)}| ÷ ${fnum(norm(n))}` },
        { label: 'Foot of the perpendicular', value: pt(r.foot) },
        { label: 'Image of the point', value: pt(r.image) },
        { label: 'Position', value: on ? 'On the plane' : c === 0 ? 'Not on the plane (the plane passes through the origin)' : Math.sign(r.signed) === Math.sign(c) ? 'Same side as the origin' : 'Opposite side to the origin' },
        { label: 'Distance of the origin from the plane', value: Math.abs(c) / norm(n) },
      ];
    },
    formula: 'd = |ax₁ + by₁ + cz₁ − d| / √(a² + b² + c²) for the plane ax + by + cz = d' },

  { id: 'angle-between-planes', name: 'Angle between two planes or a line and a plane', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Angle between two planes from their normals, or between a line and a plane, with parallel and perpendicular checks.',
    keywords: ['angle between two planes', 'angle between line and plane', 'normal vectors', 'sin phi = |b.n|', 'parallel planes', 'perpendicular planes', 'class 12', 'three dimensional geometry', 'ncert', 'jee'],
    inputs: [
      S('mode', 'Angle between', [['pp', 'Two planes'], ['lp', 'A line and a plane']]),
      T('pl1', 'Plane 1', '2x + y - 2z = 5'), T('pl2', 'Plane 2 (two-planes mode)', '3x - 6y - 2z = 7', { required: false }),
      T('b', 'Direction ratios of the line (line-plane mode)', '2, 3, 6', { required: false }),
    ],
    compute({ mode, pl1, pl2, b }) {
      const n1 = parseLinear(pl1, ['x', 'y', 'z'], 'plane').n;
      const u = mode === 'pp' ? parseLinear(pl2, ['x', 'y', 'z'], 'plane').n : parseVec(b, 'Direction ratios of the line');
      if (!norm(u)) fail('Direction ratios cannot all be 0');
      const sc = norm(n1) * norm(u);
      const f = Math.min(1, Math.abs(dot(n1, u)) / sc);
      const zero = Math.abs(dot(n1, u)) <= 1e-12 * sc;
      const par = norm(cross(n1, u)) <= 1e-12 * sc;
      if (mode === 'pp') {
        const th = par ? 0 : zero ? 90 : deg(Math.acos(f));
        return [
          { label: 'Angle between the planes', value: th, unit: '°' }, { label: 'cos θ', value: zero ? 0 : f },
          { label: 'Working', value: `cos θ = |n₁·n₂| ÷ (|n₁||n₂|) = |${fnum(dot(n1, u))}| ÷ (${fnum(norm(n1))} × ${fnum(norm(u))})` },
          { label: 'Relation', value: par ? 'Parallel planes' : zero ? 'Perpendicular planes' : 'Intersecting planes' },
        ];
      }
      const ph = zero ? 0 : par ? 90 : deg(Math.asin(f));
      return [
        { label: 'Angle between the line and the plane', value: ph, unit: '°' }, { label: 'sin φ', value: zero ? 0 : f },
        { label: 'Working', value: `sin φ = |b·n| ÷ (|b||n|) = |${fnum(dot(n1, u))}| ÷ (${fnum(norm(u))} × ${fnum(norm(n1))})` },
        { label: 'Relation', value: zero ? 'Line is parallel to the plane (or lies in it)' : par ? 'Line is perpendicular to the plane' : 'Line meets the plane obliquely' },
      ];
    },
    formula: 'Planes: cos θ = |n₁·n₂| / (|n₁||n₂|). Line and plane: sin φ = |b·n| / (|b||n|).' },

  { id: 'skew-lines-shortest-distance', name: 'Shortest distance between two lines (skew lines) calculator', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Shortest distance between two lines r = a + λb in space, whether they are skew, parallel or intersecting, and the nearest points.',
    keywords: ['shortest distance between two lines', 'skew lines', 'distance between parallel lines 3d', 'common perpendicular', 'do the lines intersect', 'class 12', 'three dimensional geometry', 'ncert', 'jee', 'cbse'],
    inputs: [T('a1', 'Line 1: point a₁', '1, 2, 1'), T('b1', 'Line 1: direction b₁', '1, -1, 1'), T('a2', 'Line 2: point a₂', '2, -1, -1'), T('b2', 'Line 2: direction b₂', '2, 1, 2')],
    compute({ a1, b1, a2, b2 }) {
      const [p1, d1, p2, d2] = [parseVec(a1, 'Point a₁'), parseVec(b1, 'Direction b₁'), parseVec(a2, 'Point a₂'), parseVec(b2, 'Direction b₂')];
      if (!norm(d1) || !norm(d2)) fail('Direction vectors cannot be zero');
      const r = skewLines(p1, d1, p2, d2);
      const tiny = 1e-12 * Math.max(1, norm(p1), norm(p2));
      if (r.parallel) {
        return [
          { label: 'Shortest distance', value: r.d <= tiny ? 0 : r.d },
          { label: 'Relation', value: r.d <= tiny ? 'Coincident (the same line)' : 'Parallel lines' },
          { label: 'Working', value: `|b × (a₂ − a₁)| ÷ |b| = ${fnum(norm(cross(d1, sub(p2, p1))))} ÷ ${fnum(norm(d1))}` },
        ];
      }
      const w = sub(p2, p1);
      const meet = r.d <= tiny;
      return [
        { label: 'Shortest distance', value: meet ? 0 : r.d },
        { label: 'Relation', value: meet ? 'Intersecting lines' : 'Skew lines (neither parallel nor intersecting)' },
        { label: 'Working', value: `|(a₂ − a₁)·(b₁ × b₂)| ÷ |b₁ × b₂| = |${fnum(dot(w, r.n))}| ÷ ${fnum(norm(r.n))}` },
        { label: 'b₁ × b₂ (common perpendicular)', value: pt(r.n) },
        meet ? { label: 'Point of intersection', value: pt(r.P1) } : { label: 'Nearest point on line 1', value: pt(r.P1) },
        !meet && { label: 'Nearest point on line 2', value: pt(r.P2) },
      ];
    },
    formula: 'd = |(a₂ − a₁)·(b₁ × b₂)| / |b₁ × b₂|; parallel lines: d = |b × (a₂ − a₁)| / |b|' },

  { id: 'planes-intersection-line', name: 'Line of intersection of two planes calculator', type: 'calc', group: 'Three-dimensional geometry',
    desc: 'Direction, a point and the symmetric and vector equations of the line where two planes meet.',
    keywords: ['line of intersection of two planes', 'intersection of planes', 'symmetric form', 'n1 x n2', 'class 12', 'three dimensional geometry', 'jee', 'btech'],
    inputs: [T('pl1', 'Plane 1', 'x + y + z = 1'), T('pl2', 'Plane 2', '2x + 3y + 4z = 5')],
    compute({ pl1, pl2 }) {
      const P1 = parseLinear(pl1, ['x', 'y', 'z'], 'plane');
      const P2 = parseLinear(pl2, ['x', 'y', 'z'], 'plane');
      const L = planesLine(P1.n, P1.c, P2.n, P2.c);
      if (!L) fail('The planes are parallel (or the same plane), so they do not meet in a single line');
      const d = niceCoeffs(L.dir);
      const p = snap(L.point);
      return [
        { label: 'Symmetric (Cartesian) form', value: symStr(p, d) },
        { label: 'Vector form', value: `r = ${pt(p)} + λ${pt(d)}` },
        { label: 'Direction (n₁ × n₂)', value: pt(d) },
        { label: 'A point on the line', value: pt(p) },
        { label: 'Angle between the planes', value: deg(Math.acos(Math.min(1, Math.abs(dot(P1.n, P2.n)) / (norm(P1.n) * norm(P2.n))))), unit: '°' },
      ];
    },
    formula: 'Direction = n₁ × n₂; a point is found by setting one coordinate to 0 and solving the two plane equations' },
  // ---- Vectors ----
  { id: 'scalar-triple-product', name: 'Scalar triple product and coplanarity calculator', type: 'calc', group: 'Vector algebra',
    desc: 'Box product [a b c], volume of the parallelepiped and tetrahedron, and coplanarity of three vectors or four points.',
    keywords: ['scalar triple product', 'box product', '[a b c]', 'coplanar vectors', 'coplanarity of four points', 'volume of parallelepiped', 'volume of tetrahedron', 'class 12', 'vector algebra', 'ncert', 'jee'],
    inputs: [
      S('mode', 'Given', [['vec', 'Three vectors a, b, c'], ['pts', 'Four points A, B, C, D']]),
      T('a', 'Vector a (or point A)', '2, 1, 3'), T('b', 'Vector b (or point B)', '-1, 2, 1'), T('c', 'Vector c (or point C)', '3, 1, 2'), T('d', 'Point D (four-points mode)', '-4, 4, 4', { required: false }),
    ],
    compute({ mode, a, b, c, d }) {
      let [u, v, w] = [parseVec(a, mode === 'pts' ? 'Point A' : 'Vector a'), parseVec(b, mode === 'pts' ? 'Point B' : 'Vector b'), parseVec(c, mode === 'pts' ? 'Point C' : 'Vector c')];
      if (mode === 'pts') [u, v, w] = [sub(v, u), sub(w, u), sub(parseVec(d, 'Point D'), u)];
      const t0 = triple(u, v, w);
      const t = Math.abs(t0) <= 1e-12 * norm(u) * norm(v) * norm(w) ? 0 : t0;
      return {
        rows: [
          { label: mode === 'pts' ? '[AB AC AD]' : '[a b c] = a · (b × c)', value: t },
          { label: 'Coplanar?', value: t === 0 ? `Yes, the ${mode === 'pts' ? 'four points' : 'vectors'} are coplanar` : 'No' },
          { label: 'Volume of parallelepiped |[a b c]|', value: Math.abs(t) },
          { label: 'Volume of tetrahedron |[a b c]| ÷ 6', value: Math.abs(t) / 6 },
          t !== 0 && { label: 'Orientation', value: t > 0 ? 'Right-handed (positive)' : 'Left-handed (negative)' },
        ],
        table: { head: ['', 'x (i)', 'y (j)', 'z (k)'], rows: [[mode === 'pts' ? 'AB' : 'a', ...u], [mode === 'pts' ? 'AC' : 'b', ...v], [mode === 'pts' ? 'AD' : 'c', ...w]], caption: 'The determinant of this matrix is the scalar triple product' },
      };
    },
    formula: '[a b c] = a · (b × c) = det[a; b; c]; coplanar ⇔ [a b c] = 0' },

  { id: 'vector-triple-product', name: 'Vector triple product calculator', type: 'calc', group: 'Vector algebra',
    desc: 'a × (b × c) and (a × b) × c using the BAC−CAB expansion, with each dot and cross product shown.',
    keywords: ['vector triple product', 'a x (b x c)', 'bac cab rule', 'cross product of three vectors', 'class 12', 'vector algebra', 'jee', 'btech', 'engineering mathematics'],
    inputs: [T('a', 'Vector a', '1, 2, 3'), T('b', 'Vector b', '2, -1, 1'), T('c', 'Vector c', '0, 1, -2')],
    compute({ a, b, c }) {
      const [u, v, w] = [parseVec(a, 'Vector a', { dims: [2, 3], pad3: true }), parseVec(b, 'Vector b', { dims: [2, 3], pad3: true }), parseVec(c, 'Vector c', { dims: [2, 3], pad3: true })];
      const r1 = sub(scale(v, dot(u, w)), scale(w, dot(u, v)));
      const r2 = sub(scale(v, dot(u, w)), scale(u, dot(v, w)));
      return {
        rows: [
          { label: 'a × (b × c)', value: pt(r1) }, { label: '(a × b) × c', value: pt(r2) },
          { label: '|a × (b × c)|', value: norm(r1) },
          { label: 'Are they equal?', value: norm(sub(r1, r2)) <= 1e-12 * Math.max(1, norm(r1), norm(r2)) ? 'Yes (in this case)' : 'No (the cross product is not associative)' },
        ],
        table: { head: ['Step', 'Value'], rows: [
          ['b × c', pt(cross(v, w))], ['a × b', pt(cross(u, v))], ['a · c', dot(u, w)], ['a · b', dot(u, v)], ['b · c', dot(v, w)],
          ['a × (b × c) = (a·c)b − (a·b)c', pt(r1)], ['(a × b) × c = (a·c)b − (b·c)a', pt(r2)],
        ] },
      };
    },
    formula: 'a × (b × c) = (a·c)b − (a·b)c; (a × b) × c = (a·c)b − (b·c)a' },

  { id: 'vector-area-calculator', name: 'Area of triangle and parallelogram using vectors', type: 'calc', group: 'Vector algebra',
    desc: 'Area of a parallelogram or triangle from adjacent side vectors, diagonals or three vertices using the cross product.',
    keywords: ['area of triangle using vectors', 'area of parallelogram using vectors', '1/2 |a x b|', 'diagonals of parallelogram', 'cross product area', 'class 12', 'vector algebra', 'ncert', 'jee'],
    inputs: [
      S('mode', 'Given', [['sides', 'Two adjacent sides a, b'], ['diag', 'Two diagonals of a parallelogram'], ['pts', 'Three vertices A, B, C of a triangle']]),
      T('a', 'Vector a / diagonal 1 / point A', '3, 1, 4'), T('b', 'Vector b / diagonal 2 / point B', '1, -1, 1'), T('c', 'Point C (vertices mode)', '2, 3, 1', { required: false }),
    ],
    compute({ mode, a, b, c }) {
      const o = { dims: [2, 3], pad3: true };
      let [u, v] = [parseVec(a, mode === 'pts' ? 'Point A' : 'Vector a', o), parseVec(b, mode === 'pts' ? 'Point B' : 'Vector b', o)];
      if (mode === 'pts') [u, v] = [sub(v, u), sub(parseVec(c, 'Point C', o), u)];
      const x = cross(u, v);
      const A = norm(x);
      const par = mode === 'diag' ? A / 2 : A;
      return [
        { label: mode === 'pts' ? 'Area of triangle ABC' : 'Area of parallelogram', value: mode === 'pts' ? A / 2 : par },
        { label: mode === 'pts' ? 'Area of parallelogram on AB, AC' : 'Area of triangle (half)', value: mode === 'pts' ? A : par / 2 },
        { label: mode === 'pts' ? 'AB × AC' : mode === 'diag' ? 'd₁ × d₂' : 'a × b', value: pt(x) },
        A > 0 ? { label: 'Unit vector perpendicular to both', value: pt(scale(x, 1 / A)) } : { label: 'Note', value: 'The vectors are parallel, so the area is 0' },
      ];
    },
    formula: 'Parallelogram with sides a, b: |a × b|; with diagonals d₁, d₂: ½|d₁ × d₂|; triangle ABC: ½|AB × AC|' },
];

function quadrant(dg) {
  const co = ((dg % 360) + 360) % 360;
  if (co % 90 === 0) return ['On the +x axis', 'On the +y axis', 'On the −x axis', 'On the −y axis'][co / 90];
  return ['I', 'II', 'III', 'IV'][Math.floor(co / 90)];
}

/** Degrees as a simple multiple of π ("3π/4"), or null. */
function approxPi(d) {
  const q = d / 180;
  for (let den = 1; den <= 360; den++) {
    const num = Math.round(q * den);
    if (Math.abs(q * den - num) < 1e-9 && Math.abs(num) < 1e6) {
      if (num === 0) return '0';
      const g = gcd(Math.abs(num), den);
      const [n, m] = [num / g, den / g];
      const top = n === 1 ? 'π' : n === -1 ? '−π' : `${n < 0 ? '−' : ''}${Math.abs(n)}π`;
      return m === 1 ? top : `${top}/${m}`;
    }
  }
  return null;
}

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
