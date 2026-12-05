// More school geometry: trigonometric ratios from one ratio, quadrilaterals and transformations on the coordinate plane, triangle theorems and a shapes table.
// Logic lives in lib/geometry-more-b-*.js.

import { N, S, T, TA } from '../lib/inputs.js';
import { F1, fnum } from '../lib/math-num.js';
import { toDMS } from '../lib/geometry-calc.js';
import { QUADRANTS, RATIOS, radNum, radText, ratioSquare, signOf, solveFromRatio, triangleWorking } from '../lib/geometry-more-b-trig.js';
import { parsePoints, pointText, signedArea } from '../lib/geometry-more-b-points.js';
import { classifyQuadrilateral } from '../lib/geometry-more-b-quad.js';
import { ANGLES, OPS, apply, buildTransform, isInvariant, ruleText } from '../lib/geometry-more-b-transform.js';
import { proportionRows } from '../lib/geometry-more-b-proportion.js';
import { SHAPE_HEAD, shapeRows } from '../lib/geometry-more-b-shapes.js';

// Topics declared for the geometry subject in categories.js.
const TRIG = 'Trigonometry';
const COORD = 'Coordinate geometry';
const TRIANGLES = 'Triangles';
const POLYGONS = 'Lines, angles and polygons';

// A length that may be left blank (the one to solve for).
const LENGTH = (id, label, value) => N(id, label, value, { optional: true, gt: 0, max: 1e9 });

const show = (x) => (x ? radText(x) : 'Not defined');
const terminates = (x) => {
  let d = x.c.d;
  while (d % 2n === 0n) d /= 2n;
  while (d % 5n === 0n) d /= 5n;
  return x.r === 1n && d === 1n;
};
const withDecimal = (x) => (!x || (x.r === 1n && x.c.isInt()) ? show(x) : `${radText(x)} ${terminates(x) ? '=' : '≈'} ${fnum(radNum(x), 8).replace('-', '−')}`);

function trigResult(ratio, value, quad) {
  const sol = solveFromRatio(ratio, value, quad);
  const { values: v, sides } = sol;
  const sq = (k) => ratioSquare(sol, k);
  const identity = (k, rec) => v[k] && v[rec] && `1 + (${radText(v[k])})² = 1 + ${sq(k)} = ${F1.add(sq(k))} = (${radText(v[rec])})²`;
  return {
    rows: [
      ...RATIOS.map((k) => ({ label: `${k} A`, value: withDecimal(v[k]), hint: k === ratio ? 'Given' : undefined })),
      { label: 'Opposite, adjacent, hypotenuse', value: sides.map(radText).join(', '), hint: triangleWorking(sol) },
      { label: 'Angle A', value: `${fnum(sol.angle, 6)}°`, hint: `${toDMS(sol.angle, 0)}; reference angle ${fnum(sol.reference, 6)}°` },
      { label: 'Identity sin² A + cos² A = 1', value: `(${radText(v.sin)})² + (${radText(v.cos)})² = ${sq('sin')} + ${sq('cos')} = ${sq('sin').add(sq('cos'))}` },
      v.tan && v.sec && { label: 'Identity 1 + tan² A = sec² A', value: identity('tan', 'sec') },
      v.cot && v.cosec && { label: 'Identity 1 + cot² A = cosec² A', value: identity('cot', 'cosec') },
      { label: 'Complementary angle 90° − A', value: `sin(90° − A) = cos A = ${show(v.cos)} · cos(90° − A) = sin A = ${show(v.sin)} · tan(90° − A) = cot A = ${show(v.cot)}` },
    ],
    table: {
      head: ['Ratio', 'Value', ...QUADRANTS.map((q) => `Quadrant ${q}`)],
      rows: RATIOS.map((k) => [`${k} A`, show(v[k]), ...QUADRANTS.map((q) => (signOf(k, q) > 0 ? '+' : '−'))]),
      caption: 'Signs by quadrant (ASTC: all are positive in I, sin and cosec in II, tan and cot in III, cos and sec in IV)',
    },
    note: 'Exact values come from the right triangle and Pythagoras; decimals are rounded. An angle on an axis (0°, 90°, 180° or 270°) collapses the triangle, so some ratios are not defined.',
  };
}

function quadResult(text, order) {
  const points = parsePoints(text, { min: 4, max: 4 });
  const q = classifyQuadrilateral(points, order);
  const names = (list) => list.map((s) => s.name).join(', ');
  const type = q.concave ? `${q.type} (concave${q.type === 'Kite' ? ', a dart' : ''})` : q.type;
  return {
    rows: [
      { label: 'Type of quadrilateral', value: type, hint: q.reason },
      q.order.some((v, i) => v !== i) && { label: 'Order of the vertices', value: q.labels.join(' → '), hint: 'The points were re-ordered so that the sides do not cross' },
      { label: `Sides ${names(q.sides)}`, value: q.sides.map((s) => s.text).join(', ') },
      { label: `Diagonals ${names(q.diagonals)}`, value: q.diagonals.map((d) => d.text).join(', ') },
      { label: `Midpoints of ${q.diagonals[0].name} and ${q.diagonals[1].name}`, value: q.diagonals.map((d) => `${d.name}: ${d.mid}`).join('; ') },
      { label: `Slopes of ${names(q.sides)}`, value: q.sides.map((s) => `${s.name}: ${s.slope}`).join('; ') },
      { label: 'Perimeter', value: q.perimeter },
      { label: 'Area (shoelace formula)', value: q.area },
    ],
    table: { head: ['Test', 'Result', 'Working'], rows: q.tests, caption: `Tests on the quadrilateral ${q.labels.join('')}` },
  };
}

function transformResult({ pts, op, p1, p2, ang, k }) {
  const points = parsePoints(pts, { min: 1, max: 12 });
  const tr = buildTransform(op, { p1, p2, ang, k });
  const images = points.map((p) => apply(tr, p.x, p.y));
  const still = points.filter((p) => isInvariant(tr, p.x, p.y));
  const single = points.length === 1;
  const imageRow = single
    ? { label: `Image of ${points[0].label}`, value: pointText(...images[0]) }
    : { label: 'Image points', value: points.map((p, i) => `${p.label}′ ${pointText(...images[i])}`).join(', ') };
  const rows = [{ label: 'Rule', value: ruleText(tr), hint: tr.name }];
  rows.splice(single ? 0 : 1, 0, imageRow);
  rows.push({ label: 'Invariant points', value: still.length === points.length ? 'All of them' : still.map((p) => p.label).join(', ') || 'None', hint: 'Points that map to themselves' });
  if (points.length >= 3) {
    const before = Math.abs(signedArea(points));
    const after = Math.abs(signedArea(images.map(([x, y]) => ({ x, y }))));
    rows.push({ label: 'Area of the polygon before', value: before }, { label: 'Area after', value: after });
    if (before > 0) {
      const hint = op === 'enlarge' ? `k² = ${fnum(k * k)}: enlarging by k multiplies every area by k²` : 'Reflections, rotations and translations preserve area';
      rows.push({ label: 'Area ratio (after ÷ before)', value: after / before, hint });
    }
  }
  return {
    rows,
    table: { head: ['Point', '(x, y)', 'Image (x′, y′)'], rows: points.map((p, i) => [`${p.label} → ${p.label}′`, pointText(p.x, p.y), pointText(...images[i])]), caption: tr.name },
    note: 'Three or more points are read as the corners of a polygon in the order given, for the area rows. Rotations are through multiples of 90°, so the images are exact.',
  };
}

export default [
  {
    id: 'trig-ratios-from-one-ratio', name: 'Find all trig ratios from one ratio', type: 'calc', group: TRIG,
    desc: 'Give one trig ratio (like sin A = 3/5) and get the other five exactly, with the triangle sides, the angle and quadrant signs.',
    keywords: ['find all trigonometric ratios', 'if sin a = 3/5 find cos a', 'trigonometric ratios from one ratio', 'tan a = 3/4 find sin a', 'class 10 trigonometry', 'signs of trig ratios', 'astc rule', 'all six trig ratios', 'trikonmitiy anupat', 'sec a from tan a'],
    inputs: [
      S('ratio', 'Given ratio', [['sin', 'sin A'], ['cos', 'cos A'], ['tan', 'tan A'], ['cot', 'cot A'], ['sec', 'sec A'], ['cosec', 'cosec A']]),
      T('value', 'Value of the ratio', '3/5', { maxLength: 60, help: 'A fraction, a decimal or a surd, for example 3/5, 0.6, sqrt(3)/2 or 1/√2' }),
      S('quad', 'Quadrant of A', [['I', 'I (0° to 90°)'], ['II', 'II (90° to 180°)'], ['III', 'III (180° to 270°)'], ['IV', 'IV (270° to 360°)']]),
    ],
    compute: ({ ratio, value, quad }) => trigResult(ratio, value, quad),
    formula: `sin = opposite ÷ hypotenuse, cos = adjacent ÷ hypotenuse, tan = opposite ÷ adjacent; cosec, sec and cot are their reciprocals.
Pythagoras: opposite² + adjacent² = hypotenuse², so sin² A + cos² A = 1, 1 + tan² A = sec² A and 1 + cot² A = cosec² A.
Signs: sin and cosec are positive in quadrants I and II, cos and sec in I and IV, tan and cot in I and III.`,
  },
  {
    id: 'quadrilateral-from-coordinates', name: 'Quadrilateral type from four points', type: 'calc', group: COORD,
    desc: 'Enter four points to test for a square, rectangle, rhombus, parallelogram, trapezium or kite, with sides, diagonals and area.',
    keywords: ['show that the points are the vertices of a square', 'rhombus from coordinates', 'rectangle from coordinates', 'parallelogram vertices coordinates', 'type of quadrilateral from points', 'coordinate geometry class 10', 'four points quadrilateral', 'is it a square', 'chaturbhuj ke shirsh'],
    inputs: [
      TA('pts', 'Four points, one per line', 'A 0 0\nB 4 0\nC 4 3\nD 0 3', { maxLength: 400, help: 'Each line is "x y" with an optional label, for example A 0 0 or B: 4, 0' }),
      S('order', 'Order of the points', [['ordered', 'Points are in order around the shape'], ['any', 'Try every ordering']]),
    ],
    compute: ({ pts, order }) => quadResult(pts, order),
    formula: `Length = √((x₂ − x₁)² + (y₂ − y₁)²), slope = (y₂ − y₁) ÷ (x₂ − x₁), midpoint = ((x₁ + x₂)/2, (y₁ + y₂)/2), area = ½|Σ(xᵢyᵢ₊₁ − xᵢ₊₁yᵢ)|.
Square: four equal sides and equal diagonals. Rhombus: four equal sides. Rectangle: the diagonals bisect each other and are equal.
Parallelogram: the diagonals bisect each other. Trapezium: exactly one pair of parallel sides. Kite: two pairs of equal adjacent sides.`,
  },
  {
    id: 'coordinate-transformations', name: 'Reflection, rotation, translation and enlargement', type: 'calc', group: COORD,
    desc: 'Translate, reflect, rotate or enlarge points or a polygon on the coordinate plane and list the image points.',
    keywords: ['reflection in x axis', 'reflection in y axis', 'reflection in the origin', 'image of a point', 'rotation about origin', 'translation of points', 'enlargement scale factor', 'transformations on coordinate plane', 'icse reflection class 9', 'mirror image coordinates'],
    inputs: [
      TA('pts', 'Points, one per line', '2, 3\n5, 3\n4, 6', { maxLength: 600, help: 'Each line is "x, y" with an optional label such as A 2, 3. Up to 12 points; three or more are read as a polygon in the order given' }),
      S('op', 'Transformation', OPS, 'x-axis'),
      N('p1', 'a, c or centre x', 0, { min: -1e9, max: 1e9, help: 'The translation a, the mirror line x = c or y = c, or the x of the centre' }),
      N('p2', 'b or centre y', 0, { min: -1e9, max: 1e9, help: 'The translation b, or the y of the centre' }),
      S('ang', 'Rotation angle', ANGLES),
      N('k', 'Scale factor k', 2, { min: -1e6, max: 1e6, help: 'For enlargement, not 0. A negative k also turns the figure through 180° about the centre' }),
    ],
    compute: (values) => transformResult(values),
    formula: `Translation by (a, b): (x, y) → (x + a, y + b).
Reflections: x-axis (x, −y); y-axis (−x, y); origin (−x, −y); y = x (y, x); y = −x (−y, −x); x = c (2c − x, y); y = c (x, 2c − y).
Rotation about (p, q): 90° anticlockwise (p − (y − q), q + (x − p)); 180° (2p − x, 2q − y); 270° anticlockwise or 90° clockwise (p + (y − q), q − (x − p)).
Enlargement about (p, q) with scale factor k: (p + k(x − p), q + k(y − q)); lengths are multiplied by |k| and areas by k².`,
  },
  {
    id: 'triangle-proportionality-theorems', name: 'BPT, angle bisector and mid-point theorems', type: 'calc', group: TRIANGLES,
    desc: 'Basic proportionality (Thales), its converse, the angle bisector theorem and the mid-point theorem: find a length or test parallel lines.',
    keywords: ['basic proportionality theorem', 'thales theorem calculator', 'bpt class 10', 'converse of bpt', 'angle bisector theorem', 'midpoint theorem', 'de parallel to bc', 'triangles class 10', 'find ec from ad db ae', 'samanupat ka prameya'],
    inputs: [
      S('mode', 'Theorem', [['find', 'BPT: find a missing length'], ['converse', 'BPT converse: is DE parallel to BC'], ['bisector', 'Angle bisector theorem'], ['midpoint', 'Mid-point theorem']]),
      { ...LENGTH('ad', 'AD (angle bisector: AB)', 4), help: 'D is on AB and E is on AC. Leave the length to find blank. For the angle bisector theorem fill AB, AC, BD and DC in the first four boxes (AB ÷ AC = BD ÷ DC)' },
      LENGTH('db', 'DB (angle bisector: AC)', 6),
      LENGTH('ae', 'AE (angle bisector: BD)', 5),
      LENGTH('ec', 'EC (angle bisector: DC)', ''),
      { ...LENGTH('de', 'DE (optional)', ''), help: 'With BC, it gives the other of the two from DE ÷ BC = AD ÷ AB' },
      { ...LENGTH('bc', 'BC (optional)', 12), help: 'Also splits BC into BD and DC when BD and DC are blank in the angle bisector theorem' },
    ],
    compute: ({ mode, ...lengths }) => ({ rows: proportionRows(mode, lengths) }),
    formula: `Basic proportionality (Thales): if DE ∥ BC then AD ÷ DB = AE ÷ EC, and AD ÷ AB = AE ÷ AC = DE ÷ BC. Converse: if AD ÷ DB = AE ÷ EC then DE ∥ BC.
Angle bisector: if AD bisects angle A then BD ÷ DC = AB ÷ AC, so BD = BC × AB ÷ (AB + AC).
Mid-point: if D and E are the mid-points of AB and AC then DE ∥ BC and DE = BC ÷ 2.`,
  },
  {
    id: 'shapes-properties-table', name: 'Shapes: sides, vertices, faces, edges and symmetry', type: 'table', group: POLYGONS,
    desc: 'Properties of 2D shapes, quadrilaterals and 3D solids: sides, vertices, faces, edges, angle sums, symmetry and Euler’s formula.',
    keywords: ['faces edges vertices of a cube', 'properties of quadrilaterals', "euler's formula", '3d shapes properties', '2d shapes properties', 'lines of symmetry of shapes', 'platonic solids', 'shapes chart for kids', 'diagonals of a rhombus properties', 'aakriti ke gun'],
    head: SHAPE_HEAD,
    rows: shapeRows,
    note: 'Symmetry counts assume regular shapes and right solids. Euler’s formula F + V − E = 2 holds for every convex polyhedron; cylinders, cones, spheres and hemispheres are not polyhedra.',
  },
];
