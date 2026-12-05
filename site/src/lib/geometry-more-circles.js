// Circle theorems for school geometry: chords, intersecting chords and secants, tangents, common tangents, angle facts. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { Frac, fnum } from './math-num.js';

const DEG = 180 / Math.PI;
const q = (x) => Frac.from(x);

/** Chord length c, radius r and distance d of the chord from the centre: any two give the third. */
export function chordFromTwo(r, d, c) {
  const given = [r, d, c].filter((x) => x != null).length;
  if (given === 3) fail('Leave one of the radius, the distance and the chord length blank: that is the one to find');
  if (given < 2) fail('Enter any two of the radius, the distance from the centre and the chord length');
  let key;
  let working;
  if (c == null) {
    if (!(d < r)) fail('The distance from the centre must be less than the radius, because a chord lies inside the circle');
    key = 'c';
    const rad = (r - d) * (r + d);
    c = 2 * Math.sqrt(rad);
    working = `c = 2√(r² − d²) = 2√(${fnum(r)}² − ${fnum(d)}²) = 2√${fnum(rad)} = ${fnum(c)}`;
  } else if (d == null) {
    if (c > 2 * r) fail(`A chord cannot be longer than the diameter (2r = ${fnum(2 * r)})`);
    key = 'd';
    const rad = (r - c / 2) * (r + c / 2);
    d = Math.sqrt(rad);
    working = `d = √(r² − (c ÷ 2)²) = √(${fnum(r)}² − ${fnum(c / 2)}²) = √${fnum(rad)} = ${fnum(d)}`;
  } else {
    key = 'r';
    const rad = d * d + (c / 2) ** 2;
    r = Math.sqrt(rad);
    working = `r = √(d² + (c ÷ 2)²) = √(${fnum(d)}² + ${fnum(c / 2)}²) = √${fnum(rad)} = ${fnum(r)}`;
  }
  return { r, d, c, key, working, half: c / 2, sagitta: r - d, angle: 2 * Math.asin(Math.min(1, c / (2 * r))) * DEG };
}

const SEGMENTS = {
  chords: { names: ['PA', 'PB', 'PC', 'PD'], rule: 'PA × PB = PC × PD', parts: ['part PA of the first chord', 'part PB of the first chord', 'part PC of the second chord', 'part PD of the second chord'] },
  secants: { names: ['PA', 'PB', 'PC', 'PD'], rule: 'PA × PB = PC × PD', parts: ['outside part PA of the first secant', 'whole first secant PB', 'outside part PC of the second secant', 'whole second secant PD'] },
  tangent: { names: ['PT', 'PA', 'PB'], rule: 'PT² = PA × PB', parts: ['tangent PT', 'outside part PA of the secant', 'whole secant PB'] },
};

/**
 * Power of the point P: chords PA·PB = PC·PD, secants PA·PB = PC·PD (PA, PC outside, PB, PD whole), tangent PT² = PA·PB.
 * `v` holds the lengths in the order of SEGMENTS[kind].names; at most one may be null (solved), none means a check.
 */
export function segments(kind, v) {
  const { names, rule, parts } = SEGMENTS[kind];
  const vals = v.slice(0, names.length);
  const blank = vals.flatMap((x, i) => (x == null ? [i] : []));
  if (blank.length > 1) fail(`Enter all but one of ${names.join(', ')}: leave the length to find blank`);
  const tangent = kind === 'tangent';
  if (blank.length) {
    const [p, s, t, u] = vals;
    vals[blank[0]] = tangent ? [Math.sqrt(s * t), (p * p) / t, (p * p) / s][blank[0]] : [(t * u) / s, (t * u) / p, (p * s) / u, (p * s) / t][blank[0]];
  }
  const [a, b, c, d] = vals;
  if (kind === 'secants' && !(b > a && d > c)) fail('Each secant starts at P, so the whole secant must be longer than its outside part: PB > PA and PD > PC');
  if (tangent && !(c > b)) fail('PB is the whole secant, so it must be longer than PA, its outside part');
  const lhs = tangent ? a * a : a * b;
  const rhs = tangent ? b * c : c * d;
  const text = (i) => (blank[0] === i ? names[i] : fnum(vals[i]));
  const sides = tangent ? `${text(0)}² = ${text(1)} × ${text(2)}` : `${text(0)} × ${text(1)} = ${text(2)} × ${text(3)}`;
  let working;
  let holds = null;
  if (blank.length) {
    const i = blank[0];
    const solve = tangent
      ? [`√(${fnum(b)} × ${fnum(c)})`, `${fnum(a)}² ÷ ${fnum(c)}`, `${fnum(a)}² ÷ ${fnum(b)}`][i]
      : [`${fnum(c)} × ${fnum(d)} ÷ ${fnum(b)}`, `${fnum(c)} × ${fnum(d)} ÷ ${fnum(a)}`, `${fnum(a)} × ${fnum(b)} ÷ ${fnum(d)}`, `${fnum(a)} × ${fnum(b)} ÷ ${fnum(c)}`][i];
    working = `${sides}, so ${names[i]} = ${solve} = ${fnum(vals[i])}`;
  } else {
    holds = (tangent ? q(a).mul(q(a)).cmp(q(b).mul(q(c))) : q(a).mul(q(b)).cmp(q(c).mul(q(d)))) === 0;
    working = `${rule}: ${fnum(lhs)} ${holds ? '=' : '≠'} ${fnum(rhs)}`;
  }
  const extra = {
    chords: [['First chord AB = PA + PB', a + b], ['Second chord CD = PC + PD', c + d]],
    secants: [['Chord AB inside the circle = PB − PA', b - a], ['Chord CD inside the circle = PD − PC', d - c]],
    tangent: [['Chord AB inside the circle = PB − PA', c - b]],
  }[kind];
  return { names, parts, rule, vals, solved: blank.length ? blank[0] : null, holds, lhs, rhs, working, extra };
}

const POSITIONS = [
  ['Separate, outside each other', 'D > r₁ + r₂', 4, '2 direct and 2 transverse'],
  ['Touching externally', 'D = r₁ + r₂', 3, '2 direct and 1 at the point of contact'],
  ['Intersecting at two points', '|r₁ − r₂| < D < r₁ + r₂', 2, 'both direct'],
  ['Touching internally', 'D = |r₁ − r₂|', 1, 'at the point of contact'],
  ['One circle inside the other', 'D < |r₁ − r₂|', 0, 'none'],
];

export const TANGENT_TABLE = POSITIONS.map(([position, condition, count, kinds]) => [position, condition, count ? `${count} (${kinds})` : '0']);

/** Number and lengths of the common tangents of two circles with radii r1, r2 and centres D apart. */
export function commonTangents(r1, r2, D) {
  const [a, b, gap] = [q(r1), q(r2), q(D)];
  const sum = a.add(b);
  const diff = a.cmp(b) >= 0 ? a.sub(b) : b.sub(a);
  if (gap.isZero() && diff.isZero()) fail('Two equal circles with the same centre are one circle: it has infinitely many common tangents');
  const c = gap.cmp(sum);
  const e = gap.cmp(diff);
  const index = c > 0 ? 0 : c === 0 ? 1 : e > 0 ? 2 : e === 0 ? 3 : 4;
  const [position, , count] = POSITIONS[index];
  const [s, t] = [r1 + r2, Math.abs(r1 - r2)];
  return {
    count,
    position,
    index,
    sum: s,
    diff: t,
    direct: e > 0 ? Math.sqrt((D - t) * (D + t)) : null,
    transverse: c > 0 ? Math.sqrt((D - s) * (D + s)) : null,
  };
}

/** Related angles for one given angle (degrees). */
export function angleFacts(rel, ang) {
  const a = fnum(ang);
  const limit = (max) => { if (!(ang < max)) fail(`This angle must be less than ${max}°`); };
  switch (rel) {
    case 'central': {
      return {
        working: `Angle at the circumference = ½ × angle at the centre = ½ × ${a}° = ${fnum(ang / 2)}°`,
        rows: [
          ['Angle at the circumference (same arc)', ang / 2, ang === 180 ? 'The arc is a semicircle, so the angle in a semicircle is 90°' : 'Half the angle at the centre'],
          ['Angle from a point on the other arc', 180 - ang / 2, 'Opposite angles of a cyclic quadrilateral add up to 180°'],
        ],
      };
    }
    case 'circumference': {
      limit(180);
      return {
        working: `Angle at the centre = 2 × angle at the circumference = 2 × ${a}° = ${fnum(2 * ang)}°`,
        rows: [
          ['Angle at the centre (same arc)', 2 * ang, ang > 90 ? 'More than 180°: a reflex angle at the centre' : 'Twice the angle at the circumference'],
          ['Angle from a point on the other arc', 180 - ang, 'Opposite angles of a cyclic quadrilateral add up to 180°'],
        ],
      };
    }
    case 'cyclic': {
      limit(180);
      return {
        working: `Opposite angle = 180° − ${a}° = ${fnum(180 - ang)}°`,
        rows: [
          ['Opposite angle of the cyclic quadrilateral', 180 - ang, 'Opposite angles add up to 180°'],
          ['Exterior angle at the opposite vertex', ang, 'An exterior angle equals the interior opposite angle'],
        ],
      };
    }
    default: {
      limit(180);
      return {
        working: `Angle in the alternate segment = tangent-chord angle = ${a}°`,
        rows: [
          ['Angle in the alternate segment', ang, 'The tangent-chord angle equals the angle in the alternate segment'],
          ['Angle at the centre on the same arc', 2 * ang, 'Twice the angle in the alternate segment'],
          ['Angle between the chord and the tangent on the other side', 180 - ang, 'The two angles on a straight line add up to 180°'],
        ],
      };
    }
  }
}

export const CIRCLE_FACTS = [
  ['Angle in a semicircle', 'A right angle (90°)'],
  ['Angles in the same segment', 'Equal'],
  ['Angle at the centre', 'Twice the angle at the circumference on the same arc'],
  ['Opposite angles of a cyclic quadrilateral', 'Add up to 180°'],
  ['Tangent and radius', 'Perpendicular at the point of contact'],
  ['Tangents from an external point', 'Equal in length'],
  ['Tangent-chord angle', 'Equals the angle in the alternate segment'],
  ['Perpendicular from the centre to a chord', 'Bisects the chord'],
  ['Equal chords', 'Are the same distance from the centre'],
  ['Intersecting chords, secants, tangent', 'PA × PB = PC × PD and PT² = PA × PB'],
];
