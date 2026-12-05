// More school geometry: circle theorems (chords, secants, tangents, angles). Logic lives in lib/geometry-more-*.js.

import { fail } from '../core/kit.js';
import { N, S } from '../lib/inputs.js';
import { fnum } from '../lib/math-num.js';
import { CIRCLE_FACTS, TANGENT_TABLE, angleFacts, chordFromTwo, commonTangents, segments } from '../lib/geometry-more-circles.js';

// Topic declared for the geometry subject in categories.js.
const CIRCLES = 'Circles';

const opt = (id, label, value, o = {}) => N(id, label, value, { optional: true, ...o });
const CHORD_LABEL = { c: 'Chord length c', d: 'Distance of the chord from the centre d', r: 'Radius r' };

function chordRows(x) {
  return [
    { label: CHORD_LABEL[x.key], value: x[x.key] },
    { label: 'Working', value: x.working },
    { label: 'Half the chord (c ÷ 2)', value: x.half, hint: 'The perpendicular from the centre bisects the chord' },
    { label: 'Height of the minor segment (r − d)', value: x.sagitta },
    { label: 'Angle the chord makes at the centre', value: x.angle, unit: '°', hint: x.d === 0 ? 'The chord passes through the centre, so it is a diameter' : undefined },
  ];
}

function productRows(s) {
  const both = s.holds === false
    ? [{ label: 'Left side', value: s.lhs }, { label: 'Right side', value: s.rhs }]
    : [{ label: `Both sides: ${s.rule}`, value: s.lhs }];
  return [
    s.solved == null
      ? { label: 'Does the theorem hold?', value: s.holds ? 'Yes' : 'No', hint: s.holds ? 'The two products are equal' : 'The two products are different, so these lengths cannot come from one figure' }
      : { label: `Length ${s.names[s.solved]}`, value: s.vals[s.solved], hint: s.parts[s.solved] },
    { label: 'Working', value: s.working },
    ...both,
    ...(s.holds === false ? [] : s.extra.map(([label, value]) => ({ label, value }))),
  ];
}

function tangentRows(t, D) {
  return {
    rows: [
      { label: 'Common tangents', value: t.count, fmt: 'int', hint: t.position },
      t.direct != null && { label: 'Length of each direct common tangent', value: t.direct, hint: `√(D² − (r₁ − r₂)²) = √(${fnum(D)}² − ${fnum(t.diff)}²) = √${fnum((D - t.diff) * (D + t.diff))}` },
      t.transverse != null && { label: 'Length of each transverse common tangent', value: t.transverse, hint: `√(D² − (r₁ + r₂)²) = √(${fnum(D)}² − ${fnum(t.sum)}²) = √${fnum((D - t.sum) * (D + t.sum))}` },
      { label: 'Sum of the radii r₁ + r₂', value: t.sum },
      { label: 'Difference of the radii |r₁ − r₂|', value: t.diff },
    ],
    table: { head: ['Position of the circles', 'Condition', 'Common tangents'], rows: TANGENT_TABLE, caption: 'Common tangents of two circles' },
  };
}

export default [
  {
    id: 'circle-chord-theorems-calculator', name: 'Circle theorems: chords, secants and tangents', type: 'calc', group: CIRCLES,
    desc: 'Chord length from radius and distance, intersecting chords, secant and tangent products, common tangents and circle angle facts.',
    keywords: ['chord length from radius and distance', 'intersecting chords theorem', 'secant tangent theorem', 'power of a point', 'length of common tangent', 'direct common tangent', 'transverse common tangent', 'cyclic quadrilateral angles', 'angle at centre and circumference', 'class 9 circles', 'class 10 circles', 'vritt ki jya'],
    inputs: [
      S('mode', 'Find', [['chord', 'Chord, radius and distance from the centre'], ['product', 'Chords and secants: product of segments'], ['tangents', 'Two circles: common tangents'], ['angles', 'Angles in a circle']]),
      opt('r', 'Radius r (chord)', 13, { gt: 0, help: 'Chord: give any two of r, d and c and leave the third blank' }),
      opt('d', 'Distance of the chord from the centre d (chord)', 5, { min: 0 }),
      opt('c', 'Chord length c (chord)', '', { gt: 0 }),
      {
        ...S('kind', 'Figure (product of segments)', [['chords', 'Two chords cross inside the circle'], ['secants', 'Two secants from an outside point P'], ['tangent', 'A tangent and a secant from an outside point P']]),
        help: 'Chords: PA, PB and PC, PD are the parts of each chord. Secants: PA, PC are the outside parts and PB, PD the whole secants from P. Tangent: PT is the tangent, PA the outside part and PB the whole secant. Leave one length blank to find it.',
      },
      opt('v1', 'PA, or PT for a tangent (product)', 6, { gt: 0 }),
      opt('v2', 'PB, or PA for a tangent (product)', 4, { gt: 0 }),
      opt('v3', 'PC, or PB for a tangent (product)', 3, { gt: 0 }),
      opt('v4', 'PD, not used for a tangent (product)', '', { gt: 0 }),
      N('r1', 'Radius r₁ (common tangents)', 7, { gt: 0, optional: true }),
      N('r2', 'Radius r₂ (common tangents)', 3, { gt: 0, optional: true }),
      N('D', 'Distance between the centres D (common tangents)', 13, { min: 0, optional: true }),
      N('ang', 'Angle (angles)', 70, { unit: '°', gt: 0, lt: 360, optional: true }),
      S('rel', 'Relation (angles)', [['central', 'Central angle to angle on the circumference'], ['circumference', 'Circumference angle to central angle'], ['cyclic', 'Cyclic quadrilateral opposite angle'], ['tangent', 'Tangent-chord angle']]),
    ],
    compute({ mode, r, d, c, kind, v1, v2, v3, v4, r1, r2, D, ang, rel }) {
      if (mode === 'chord') return chordRows(chordFromTwo(r, d, c));
      if (mode === 'product') return productRows(segments(kind, [v1, v2, v3, v4]));
      if (mode === 'tangents') {
        if (r1 == null || r2 == null || D == null) fail('Enter both radii and the distance between the centres');
        return tangentRows(commonTangents(r1, r2, D), D);
      }
      if (ang == null) fail('Enter the angle');
      const a = angleFacts(rel, ang);
      return {
        rows: [...a.rows.map(([label, value, hint]) => ({ label, value, unit: '°', hint })), { label: 'Working', value: a.working }],
        table: { head: ['Circle fact', 'Result'], rows: CIRCLE_FACTS, caption: 'Circle theorems for angles, chords and tangents' },
      };
    },
    formula: 'Chord: c = 2√(r² − d²), so r = √(d² + (c ÷ 2)²) and d = √(r² − (c ÷ 2)²).\nPower of a point P: chords PA × PB = PC × PD; secants PA × PB = PC × PD (PA, PC outside the circle, PB, PD whole secants); tangent and secant PT² = PA × PB.\nCommon tangents of circles with radii r₁, r₂ and centres D apart: direct √(D² − (r₁ − r₂)²) when D > |r₁ − r₂|; transverse √(D² − (r₁ + r₂)²) when D > r₁ + r₂. There are 4, 3, 2, 1 or 0 common tangents as D is more than, equal to, between, equal to or less than r₁ + r₂ and |r₁ − r₂|.\nAngles: the angle at the centre is twice the angle at the circumference on the same arc; opposite angles of a cyclic quadrilateral add up to 180°; the tangent-chord angle equals the angle in the alternate segment.',
    note: 'P is the point where the lines meet; A, B, C, D are where they meet the circle. All lengths use one unit. Diagrams are not drawn.',
  },
];
