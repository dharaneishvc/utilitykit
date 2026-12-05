// Basic proportionality (Thales), its converse, the angle bisector theorem and the mid-point theorem: solve a missing length or test a proportion. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { Frac, fnum } from './math-num.js';

const BPT = ['AD', 'DB', 'AE', 'EC'];
const BISECTOR = ['AB', 'AC', 'BD', 'DC'];
// For a ÷ b = c ÷ d with the entry i blank, x = v[p] × v[q] ÷ v[r] (from a·d = b·c).
const SOLVE = [[1, 2, 3], [0, 3, 2], [0, 3, 1], [1, 2, 0]];

const g = (x) => fnum(x, 10);
const yes = (b) => (b ? 'Yes' : 'No');
const same = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));

/** "2/3 (0.666667)" for a ÷ b: lowest terms when they are small, else a decimal. */
export function ratioText(a, b) {
  const f = Frac.from(a).div(Frac.from(b));
  if (f.n >= 1000000n || f.d >= 1000000n) return g(a / b);
  return f.isInt() ? String(f) : `${f} (${fnum(a / b, Math.max(6, String(Math.floor(a / b)).length + 5))})`;
}

/** Fill the one blank of a ÷ b = c ÷ d: { full, i, working }. `names` label the four entries. */
function solveProportion(names, v, hint) {
  const blanks = [0, 1, 2, 3].filter((i) => v[i] == null);
  const [n1, n2, n3, n4] = names;
  if (blanks.length === 0) fail(`All four lengths are filled in: ${hint}`);
  if (blanks.length > 1) fail(`Fill in three of ${n1}, ${n2}, ${n3} and ${n4} and leave only the one to find blank`);
  const i = blanks[0];
  const [p, q, r] = SOLVE[i];
  const value = (v[p] * v[q]) / v[r];
  const full = v.map((x, j) => (j === i ? value : x));
  return { full, i, working: `${n1} ÷ ${n2} = ${n3} ÷ ${n4}, so ${names[i]} = ${names[p]} × ${names[q]} ÷ ${names[r]} = ${g(v[p])} × ${g(v[q])} ÷ ${g(v[r])} = ${g(value)}` };
}

// DE ÷ BC = AD ÷ AB (similar triangles ADE and ABC): the other of DE and BC from the one given, or a consistency check.
function sideRows(ad, ab, de, bc) {
  const ratio = { label: 'DE ÷ BC = AD ÷ AB = AE ÷ AC', value: ratioText(ad, ab), hint: 'Triangles ADE and ABC are similar when DE ∥ BC' };
  if (bc != null && de == null) return [ratio, { label: 'DE', value: (bc * ad) / ab, hint: `DE ÷ BC = AD ÷ AB, so DE = ${g(bc)} × ${g(ad)} ÷ ${g(ab)}` }];
  if (de != null && bc == null) return [ratio, { label: 'BC', value: (de * ab) / ad, hint: `BC = DE × AB ÷ AD = ${g(de)} × ${g(ab)} ÷ ${g(ad)}` }];
  if (de != null && bc != null) return [ratio, { label: 'Is DE ÷ BC equal to AD ÷ AB?', value: yes(same(de * ab, bc * ad)), hint: `DE ÷ BC = ${ratioText(de, bc)} and AD ÷ AB = ${ratioText(ad, ab)}` }];
  return [ratio];
}

function findLength(v, { de, bc }) {
  const { full: [ad, db, ae, ec], i, working } = solveProportion(BPT, v, 'clear the one to find, or use the converse mode to test whether DE ∥ BC');
  return [
    { label: BPT[i], value: [ad, db, ae, ec][i], hint: working },
    { label: 'AD ÷ DB = AE ÷ EC', value: ratioText(ad, db) },
    { label: 'AB = AD + DB', value: ad + db },
    { label: 'AC = AE + EC', value: ae + ec },
    ...sideRows(ad, ad + db, de, bc),
  ];
}

function converse(v, { de, bc }) {
  if (v.some((x) => x == null)) fail('Enter all four lengths AD, DB, AE and EC to test the converse');
  const [ad, db, ae, ec] = v;
  const parallel = same(ad * ec, db * ae);
  const [first, second] = [ratioText(ad, db), ratioText(ae, ec)];
  const verdict = parallel ? 'equal, so DE ∥ BC by the converse of the basic proportionality theorem' : 'not equal, so DE is not parallel to BC';
  return [
    { label: 'DE ∥ BC?', value: yes(parallel), hint: `AD ÷ DB = ${g(ad)} ÷ ${g(db)} = ${first} and AE ÷ EC = ${g(ae)} ÷ ${g(ec)} = ${second}: ${verdict}` },
    { label: 'AD ÷ DB', value: first },
    { label: 'AE ÷ EC', value: second },
    { label: 'AB = AD + DB', value: ad + db },
    { label: 'AC = AE + EC', value: ae + ec },
    ...(parallel ? sideRows(ad, ad + db, de, bc) : []),
  ];
}

// Fields hold AB, AC, BD and DC here: AD bisects the angle A when AB ÷ AC = BD ÷ DC.
function angleBisector(v, { bc }) {
  const [ab, ac, bd, dc] = v;
  if (bd == null && dc == null) {
    if (ab == null || ac == null || bc == null) fail('To split BC into BD and DC, enter AB, AC and BC and leave BD and DC blank');
    const [x, y] = [(bc * ab) / (ab + ac), (bc * ac) / (ab + ac)];
    return [
      { label: 'BD', value: x, hint: `BD ÷ DC = AB ÷ AC, so BD = BC × AB ÷ (AB + AC) = ${g(bc)} × ${g(ab)} ÷ ${g(ab + ac)}` },
      { label: 'DC', value: y, hint: `DC = BC × AC ÷ (AB + AC) = ${g(bc)} × ${g(ac)} ÷ ${g(ab + ac)}` },
      { label: 'AB ÷ AC = BD ÷ DC', value: ratioText(ab, ac) },
    ];
  }
  if (v.every((x) => x != null)) {
    const bisects = same(ab * dc, ac * bd);
    return [
      { label: 'Does AD bisect angle A?', value: yes(bisects), hint: `AB ÷ AC = ${ratioText(ab, ac)} and BD ÷ DC = ${ratioText(bd, dc)}: ${bisects ? 'equal, so AD bisects ∠A (converse of the theorem)' : 'not equal, so AD is not the bisector of ∠A'}` },
      { label: 'BC = BD + DC', value: bd + dc },
    ];
  }
  const { full, i, working } = solveProportion(BISECTOR, v, 'clear the one to find');
  return [
    { label: BISECTOR[i], value: full[i], hint: working },
    { label: 'AB ÷ AC = BD ÷ DC', value: ratioText(full[0], full[1]) },
    { label: 'BC = BD + DC', value: full[2] + full[3], hint: bc != null && !same(bc, full[2] + full[3]) ? `This differs from the BC you entered (${g(bc)})` : undefined },
  ];
}

function midPoint({ de, bc }) {
  if (de == null && bc == null) fail('Enter BC to find DE, or DE to find BC');
  const known = de == null
    ? { label: 'DE', value: bc / 2, hint: `DE = BC ÷ 2 = ${g(bc)} ÷ 2` }
    : bc == null
      ? { label: 'BC', value: 2 * de, hint: `BC = 2 × DE = 2 × ${g(de)}` }
      : { label: 'Is DE = BC ÷ 2?', value: yes(same(2 * de, bc)), hint: `DE = ${g(de)} and BC ÷ 2 = ${g(bc / 2)}` };
  return [known, { label: 'Mid-point theorem', value: 'DE ∥ BC and DE = ½ BC', hint: 'D and E are the mid-points of AB and AC' }];
}

/** Result rows for the chosen theorem; values are null where the user left a box blank. */
export function proportionRows(mode, { ad, db, ae, ec, de, bc }) {
  const v = [ad, db, ae, ec];
  switch (mode) {
    case 'find': return findLength(v, { de, bc });
    case 'converse': return converse(v, { de, bc });
    case 'bisector': return angleBisector(v, { bc });
    case 'midpoint': return midPoint({ de, bc });
    default: return fail('Choose one of the listed theorems');
  }
}
