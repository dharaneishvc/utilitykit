// Class result analysis: pass percentage, grades, divisions and a rank list. Pure: no DOM access.

import { fail, sum, mean } from '../core/kit.js';

export const MAX_STUDENTS = 300;
const EPS = 1e-9;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const ABSENT = /^(?:ab|abs|absent)$/i;

/** Split one line into a name and a marks token: "name, marks", "name marks" or just "marks". */
function splitLine(line) {
  const parts = line.split(/[,;\t|]/).map((s) => s.trim());
  if (parts.length > 1) return { name: parts.slice(0, -1).filter(Boolean).join(', '), token: parts[parts.length - 1] };
  const spaced = /^(.*\S)\s+(\S+)$/.exec(line);
  return spaced ? { name: spaced[1], token: spaced[2] } : { name: '', token: line };
}

/** Students from lines of "name, marks" (name optional); AB marks an absent student, who is not ranked. */
export function parseMarks(text, max) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) fail('Enter at least one line: "name, marks" or just the marks');
  if (lines.length > MAX_STUDENTS) fail(`At most ${MAX_STUDENTS} students (lines)`);
  return lines.map((line, i) => {
    const { name, token } = splitLine(line);
    const who = (name || `Student ${i + 1}`).slice(0, 40);
    if (ABSENT.test(token)) return { name: who, marks: null };
    const plain = token.replace('−', '-');
    if (!NUMBER.test(plain)) fail(`Line ${i + 1}: "${token.slice(0, 12)}" is not a number of marks (write AB for an absent student)`);
    const marks = Number(plain);
    if (marks < 0 || marks > max) fail(`Line ${i + 1}: marks must be between 0 and ${max}`);
    return { name: who, marks };
  });
}

/** Lower limits in %, highest first, e.g. "91, 81, 71". */
export function parseBands(text) {
  const limits = String(text ?? '').split(/[\s,;]+/).filter(Boolean).map(Number);
  if (!limits.length || limits.length > 14 || limits.some((x) => !(x > 0 && x <= 100))) fail('Grade limits: enter 1 to 14 percentages between 0 and 100, like 91, 81, 71');
  if (limits.some((x, i) => i && x >= limits[i - 1])) fail('Grade limits must go from high to low, like 91, 81, 71');
  return limits;
}

export function parseGrades(text, count) {
  const names = String(text ?? '').split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
  if (names.length !== count) fail(`Give ${count} grade names (one more than the ${count - 1} grade limits), separated by commas`);
  return names;
}

/** Standard competition ranking: equal marks share a rank and the next rank is skipped (1, 2, 2, 4). */
export const rankMarks = (marks) => marks.map((m) => 1 + marks.filter((x) => x > m).length);

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/**
 * Result statistics. A student passes with marks of at least pass% of max. The grade is the first band whose
 * lower limit the percentage reaches; the divisions need the first-division and second-division percentages.
 */
export function analyseClass(students, { max, pass, bands, grades, div1, div2, distinction, top }) {
  if (!(pass <= div2 && div2 <= div1)) fail('Division limits must satisfy: pass % ≤ second division % ≤ first division %');
  const sat = students.filter((s) => s.marks != null);
  if (!sat.length) fail('Every student is marked absent, so there is nothing to analyse');
  const reaches = (m, limit) => (m / max) * 100 >= limit - EPS;
  const ranks = rankMarks(sat.map((s) => s.marks));
  const ranked = sat.map((s, i) => {
    const band = bands.findIndex((limit) => reaches(s.marks, limit));
    const gradeIndex = band < 0 ? bands.length : band;
    const ok = reaches(s.marks, pass);
    return {
      ...s, rank: ranks[i], pct: (s.marks / max) * 100, gradeIndex, grade: grades[gradeIndex], pass: ok,
      division: !ok ? 0 : reaches(s.marks, div1) ? 1 : reaches(s.marks, div2) ? 2 : 3,
    };
  }).sort((a, b) => a.rank - b.rank);
  const marks = ranked.map((s) => s.marks);
  const n = marks.length;
  const m = mean(marks);
  const passed = ranked.filter((s) => s.pass).length;
  return {
    appeared: n,
    absent: students.length - n,
    passed,
    failed: n - passed,
    passPct: (passed / n) * 100,
    mean: m,
    median: median(marks),
    sd: n > 1 ? Math.sqrt(sum(marks.map((x) => (x - m) ** 2)) / (n - 1)) : null,
    highest: Math.max(...marks),
    lowest: Math.min(...marks),
    distinction: ranked.filter((s) => reaches(s.marks, distinction)).length,
    divisions: [1, 2, 3].map((d) => ranked.filter((s) => s.division === d).length),
    gradeCounts: grades.map((grade, i) => ({ grade, count: ranked.filter((s) => s.gradeIndex === i).length })),
    ranked,
    toppers: ranked.filter((s) => s.rank <= top),
  };
}
