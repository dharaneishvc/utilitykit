// Reference data for the shapes table: triangles, quadrilaterals, regular polygons, the circle and the common solids. Pure: no DOM access.

import { Frac, fnum } from './math-num.js';

export const SHAPE_HEAD = ['Shape', 'Kind', 'Sides or faces', 'Vertices', 'Edges', 'Key properties', 'Symmetry (lines or planes, rotational order)', 'Euler check (F + V − E)'];

const NONE = '—';

// [name, key properties, symmetry]
const TRIANGLES = [
  ['Equilateral triangle', 'All 3 sides equal and all 3 angles 60°; angle sum 180°', '3 lines, order 3'],
  ['Isosceles triangle', '2 equal sides, and the angles opposite them are equal; angle sum 180°', '1 line, order 1'],
  ['Scalene triangle', 'No 2 sides equal and no 2 angles equal; angle sum 180°', '0 lines, order 1'],
  ['Acute-angled triangle', 'All 3 angles are less than 90°; angle sum 180°', '0, 1 or 3 lines; order 1 (3 if equilateral)'],
  ['Right-angled triangle', 'One angle is 90°; the hypotenuse, opposite it, is the longest side; a² + b² = c²', '0 or 1 line, order 1'],
  ['Obtuse-angled triangle', 'One angle is more than 90°, and the side opposite it is the longest; angle sum 180°', '0 or 1 line, order 1'],
  ['Isosceles right triangle', 'Angles 45°, 45° and 90°; sides in the ratio 1 : 1 : √2', '1 line, order 1'],
  ['30°-60°-90° triangle', 'Angles 30°, 60° and 90°; sides in the ratio 1 : √3 : 2', '0 lines, order 1'],
];

// Every quadrilateral has 4 sides, 4 vertices, 2 diagonals and an angle sum of 360°.
const QUADRILATERALS = [
  ['Square', 'All 4 sides equal and all 4 angles 90°; diagonals are equal, bisect each other at right angles and bisect the angles', '4 lines, order 4'],
  ['Rectangle', 'Opposite sides equal and parallel, all 4 angles 90°; diagonals are equal and bisect each other', '2 lines, order 2'],
  ['Rhombus', 'All 4 sides equal; opposite angles equal; diagonals bisect each other at right angles and bisect the angles', '2 lines, order 2'],
  ['Parallelogram', 'Opposite sides equal and parallel; opposite angles equal; adjacent angles add up to 180°; diagonals bisect each other', '0 lines, order 2'],
  ['Kite', '2 pairs of equal adjacent sides; 1 pair of equal opposite angles; diagonals meet at right angles and one bisects the other', '1 line, order 1'],
  ['Trapezium', 'Exactly 1 pair of parallel sides; the 2 angles at the ends of each slanting side add up to 180°', '0 lines, order 1'],
  ['Isosceles trapezium', '1 pair of parallel sides and the other 2 sides equal; base angles equal; diagonals equal', '1 line, order 1'],
  ['Irregular quadrilateral', 'Any closed 4-sided shape: angle sum 360° and 2 diagonals', '0 lines, order 1'],
];

export const POLYGON_NAMES = { 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 9: 'nonagon', 10: 'decagon', 11: 'hendecagon', 12: 'dodecagon' };

/** Interior and exterior angles (exact fractions), angle sum and diagonal count of a convex regular polygon with n sides. */
export function polygonFacts(n) {
  return { interior: new Frac((n - 2) * 180, n), exterior: new Frac(360, n), angleSum: (n - 2) * 180, diagonals: (n * (n - 3)) / 2 };
}

const degrees = (f) => (f.isInt() ? `${f}°` : `${fnum(f.toNumber(), 5)}° (${f.n}/${f.d})`);

// [name, faces, vertices, edges, key properties, symmetry, optional Euler text]: the counts must satisfy F + V − E = 2.
// The two "n-sided base" rows are symbolic, so they carry their own Euler text.
export const POLYHEDRA = [
  ['Cube', 6, 8, 12, 'Platonic solid. 6 equal square faces; 12 equal edges; 4 space diagonals; volume a³, surface area 6a²', '9 planes'],
  ['Cuboid', 6, 8, 12, 'Opposite faces are equal rectangles; 4 edges of each of 3 lengths; volume lbh, surface area 2(lb + bh + hl)', '3 planes (all edges different)'],
  ['Triangular prism', 5, 6, 9, '2 parallel triangular bases and 3 rectangular faces; volume = base area × height', '4 planes (equilateral base)'],
  ['Pentagonal prism', 7, 10, 15, '2 parallel pentagonal bases and 5 rectangular faces; volume = base area × height', '6 planes (regular base)'],
  ['Hexagonal prism', 8, 12, 18, '2 parallel hexagonal bases and 6 rectangular faces; volume = base area × height', '7 planes (regular base)'],
  ['Prism with an n-sided base', 'n + 2', '2n', '3n', '2 parallel n-sided bases and n rectangular faces; volume = base area × height', 'n + 1 planes (regular base)', '(n + 2) + 2n − 3n = 2'],
  ['Tetrahedron (triangular pyramid)', 4, 4, 6, 'Platonic solid when regular. 4 triangular faces; 3 faces meet at each vertex; volume = ⅓ × base area × height', '6 planes (regular)'],
  ['Square pyramid', 5, 5, 8, '1 square base and 4 triangular faces meeting at the apex; volume = ⅓ × base area × height', '4 planes (right pyramid)'],
  ['Pentagonal pyramid', 6, 6, 10, '1 pentagonal base and 5 triangular faces meeting at the apex', '5 planes (regular base)'],
  ['Hexagonal pyramid', 7, 7, 12, '1 hexagonal base and 6 triangular faces meeting at the apex', '6 planes (regular base)'],
  ['Pyramid with an n-sided base', 'n + 1', 'n + 1', '2n', '1 n-sided base and n triangular faces meeting at the apex; volume = ⅓ × base area × height', 'n planes (regular base)', '(n + 1) + (n + 1) − 2n = 2'],
  ['Octahedron', 8, 6, 12, 'Platonic solid. 8 equilateral triangular faces; 4 faces meet at each vertex', '9 planes'],
  ['Dodecahedron', 12, 20, 30, 'Platonic solid. 12 regular pentagonal faces; 3 faces meet at each vertex', '15 planes'],
  ['Icosahedron', 20, 12, 30, 'Platonic solid. 20 equilateral triangular faces; 5 faces meet at each vertex', '15 planes'],
];

// [name, faces, vertices, edges, key properties, symmetry]: not polyhedra, so Euler's formula does not apply.
const CURVED = [
  ['Cylinder', '3 (2 flat + 1 curved)', 0, '2 (curved)', '2 parallel circular flat faces and 1 curved surface; volume πr²h, curved surface area 2πrh, total surface area 2πr(r + h)', 'Infinite planes through the axis, plus 1 across the middle'],
  ['Cone', '2 (1 flat + 1 curved)', 1, '1 (curved)', '1 circular flat face, 1 curved surface and 1 apex; slant height l = √(r² + h²); volume ⅓πr²h, curved surface area πrl', 'Infinite planes through the axis'],
  ['Sphere', '1 (curved)', 0, 0, 'Every point of the surface is at distance r from the centre; volume ⁴⁄₃πr³, surface area 4πr²', 'Infinite planes through the centre'],
  ['Hemisphere', '2 (1 flat + 1 curved)', 0, '1 (curved)', 'Half a sphere: volume ⅔πr³, curved surface area 2πr², total surface area 3πr²', 'Infinite planes through the axis'],
];

const euler = (f, v, e) => `${f} + ${v} − ${e} = ${f + v - e}`;

/** All rows of the table, in reading order: triangles, quadrilaterals, regular polygons, circle, then solids. */
export function shapeRows() {
  const polygon = (n) => {
    const { interior, exterior, angleSum, diagonals } = polygonFacts(n);
    return [`Regular ${POLYGON_NAMES[n]}`, 'Regular polygon', n, n, n,
      `All sides and angles equal; interior angle ${degrees(interior)}, exterior angle ${degrees(exterior)}; angle sum ${angleSum}°; ${diagonals} diagonals`, `${n} lines, order ${n}`, NONE];
  };
  return [
    ...TRIANGLES.map(([name, props, symmetry]) => [name, 'Triangle', 3, 3, 3, props, symmetry, NONE]),
    ...QUADRILATERALS.map(([name, props, symmetry]) => [name, 'Quadrilateral', 4, 4, 4, props, symmetry, NONE]),
    ...Object.keys(POLYGON_NAMES).map((n) => polygon(Number(n))),
    ['Polygon with n sides', 'Polygon', 'n', 'n', 'n', 'Angle sum (n − 2) × 180°; exterior angles add up to 360°; n(n − 3) ÷ 2 diagonals; regular: interior angle (n − 2) × 180° ÷ n', 'Regular: n lines, order n', NONE],
    ['Circle', 'Circle', '1 (curved)', 0, '1 (curved)', 'Every point is at distance r (the radius) from the centre; diameter 2r, circumference 2πr, area πr²', 'Infinite lines, every rotation', NONE],
    ...POLYHEDRA.map(([name, f, v, e, props, symmetry, check = euler(f, v, e)]) => [name, 'Solid', f, v, e, props, symmetry, check]),
    ...CURVED.map(([name, f, v, e, props, symmetry]) => [name, 'Solid', f, v, e, props, symmetry, 'Not a polyhedron']),
  ];
}
