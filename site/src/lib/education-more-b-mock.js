// Subject-wise mock test analysis: net marks, accuracy, attempt rate and the cost of wrong answers. Pure: no DOM access.

import { fail, sum } from '../core/kit.js';

export const MAX_SUBJECTS = 10;
const MAX_QUESTIONS = 1000;
const WHOLE = /^\d+$/;
const DECIMAL = /^(?:\d+\.?\d*|\.\d+)$/;

/** Lines of "subject, correct, wrong, unattempted, minutes, negative marks"; the last two are optional (`minus` fills a blank negative). */
export function parseSubjects(text, minus) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) fail('Enter at least one subject: "subject, correct, wrong, unattempted"');
  if (lines.length > MAX_SUBJECTS) fail(`At most ${MAX_SUBJECTS} subjects (lines)`);
  return lines.map((line, i) => {
    const f = line.split(/[,;\t|]/).map((s) => s.trim());
    const at = `Line ${i + 1}`;
    if (f.length < 4 || f.length > 6 || !f[0]) fail(`${at}: write "subject, correct, wrong, unattempted, minutes, negative marks" (the last two are optional)`);
    const [correct, wrong, left] = f.slice(1, 4).map((t) => (WHOLE.test(t) ? Number(t) : NaN));
    if (![correct, wrong, left].every((x) => x <= MAX_QUESTIONS)) fail(`${at}: correct, wrong and unattempted must be whole numbers from 0 to ${MAX_QUESTIONS}`);
    if (correct + wrong + left < 1) fail(`${at}: the subject has no questions`);
    const optional = (token, max, what) => {
      if (!token) return null;
      const x = DECIMAL.test(token) ? Number(token) : NaN;
      if (!(x <= max)) fail(`${at}: ${what} must be a number from 0 to ${max}`);
      return x;
    };
    return {
      name: f[0].slice(0, 30), correct, wrong, left,
      minutes: optional(f[4], 1000, 'minutes') ?? 0,
      negative: optional(f[5], 100, 'negative marks') ?? minus,
    };
  });
}

const pctOf = (part, whole) => (whole ? (part / whole) * 100 : null);

/** Figures per subject and overall; `plus` is the marks for a right answer and every subject carries its own negative marking. */
export function analyseMock(subjects, plus) {
  const per = subjects.map((s) => {
    const attempted = s.correct + s.wrong;
    const questions = attempted + s.left;
    const penalty = s.wrong * s.negative;
    const net = s.correct * plus - penalty;
    const max = questions * plus;
    return {
      ...s, attempted, questions, penalty, net, max,
      lost: s.wrong * (plus + s.negative),
      accuracy: pctOf(s.correct, attempted),
      pct: pctOf(net, max),
      seconds: attempted && s.minutes ? (s.minutes * 60) / attempted : null,
    };
  });
  const total = (key) => sum(per.map((s) => s[key]));
  const timed = per.filter((s) => s.seconds != null);
  const net = total('net');
  const max = total('max');
  const penalty = total('penalty');
  const lost = total('lost');
  const worst = per.reduce((a, s) => (s.lost > a.lost ? s : a));
  return {
    per, net, max, penalty, lost,
    pct: pctOf(net, max),
    attempted: total('attempted'),
    questions: total('questions'),
    accuracy: pctOf(total('correct'), total('attempted')),
    attemptRate: pctOf(total('attempted'), total('questions')),
    blank: net + penalty,
    allRight: net + lost,
    worst: worst.lost > 0 ? worst : null,
    seconds: timed.length ? (sum(timed.map((s) => s.minutes)) * 60) / sum(timed.map((s) => s.attempted)) : null,
  };
}
