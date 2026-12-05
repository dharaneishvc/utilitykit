// Exam helpers: answer-key scoring and age-limit checks. Pure: no DOM access.

import { fail, round } from '../core/kit.js';
import { addDays, addMonths, ymd } from './datetime-careers.js';

const MAX_QUESTIONS = 200;
const MAX_STUDENTS = 200;
const NUMBERED = /^(\d{1,3})[-:.)]*([A-Z])$/;
const OPTION = /^[A-Z0-9]$/;

/**
 * Answers from "A B C D", "ABCD", "1A 2C 3B" or "1 3 2 4" (a letter or digit is one option).
 * `blank` is the character that marks an unattempted question, which comes back as null.
 */
export function parseAnswers(text, { label = 'Answers', blank = null } = {}) {
  const tokens = String(text ?? '').toUpperCase().split(/[\s,;]+/).filter(Boolean);
  if (!tokens.length) fail(`${label}: enter the answers`);
  let list;
  const numbered = tokens.every((t) => NUMBERED.test(t));
  if (numbered) {
    const slots = [];
    for (const t of tokens) {
      const [, q, a] = NUMBERED.exec(t);
      if (+q < 1 || +q > MAX_QUESTIONS) fail(`${label}: question numbers run from 1 to ${MAX_QUESTIONS}`);
      slots[q - 1] = a === blank ? null : a;
    }
    list = Array.from(slots, (a) => a ?? null);
  } else {
    list = (tokens.length === 1 ? [...tokens[0]] : tokens).map((s) => {
      if (s === blank) return null;
      if (!OPTION.test(s)) fail(`${label}: "${s.slice(0, 12)}" is not one answer. Use one letter or digit per question, and "name: answers" for named students.`);
      return s;
    });
  }
  if (list.length > MAX_QUESTIONS) fail(`${label}: at most ${MAX_QUESTIONS} questions`);
  return { list, numbered };
}

/** Responses, one student per line, optionally "name: answers"; every student gets one answer (or null) per question. */
export function parseResponses(text, size, blank) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Responses: enter at least one line of answers');
  if (lines.length > MAX_STUDENTS) fail(`Responses: at most ${MAX_STUDENTS} students`);
  return lines.map((line, i) => {
    const colon = line.indexOf(':');
    const head = colon > 0 ? line.slice(0, colon).trim() : '';
    const named = head !== '' && !/^\d+$/.test(head);
    const who = named ? head.slice(0, 40) : lines.length === 1 ? 'Your answers' : `Student ${i + 1}`;
    const { list, numbered } = parseAnswers(named ? line.slice(colon + 1) : line, { label: `Responses (${who})`, blank });
    if (list.length > size || (!numbered && list.length < size)) {
      fail(`Responses (${who}): ${list.length} answers but the key has ${size}. Mark unattempted questions with "${blank}".`);
    }
    return { name: who, answers: Array.from({ length: size }, (_, q) => list[q] ?? null) };
  });
}

/** Question numbers like "5, 9-11" as a Set, each between 1 and `size`. */
export function parseQuestionList(text, size, label) {
  const out = new Set();
  for (const token of String(text ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(token);
    const [from, to] = m ? [+m[1], +(m[2] ?? m[1])] : [0, 0];
    if (!m || from < 1 || to > size || from > to) fail(`${label}: "${token.slice(0, 12)}" is not a question number from 1 to ${size}`);
    for (let q = from; q <= to; q++) out.add(q);
  }
  return out;
}

/** Score one sheet against the key. Questions in `dropped` are credited to everyone as correct. */
export function scoreSheet(key, answers, { dropped, plus, minus }) {
  const wrong = [];
  const blank = [];
  let correct = 0;
  key.forEach((right, i) => {
    const a = answers[i];
    if (dropped.has(i + 1) || a === right) correct++;
    else if (a == null) blank.push(i + 1);
    else wrong.push(i + 1);
  });
  const marks = round(correct * plus - wrong.length * minus, 6);
  const attempted = correct + wrong.length;
  return {
    correct, wrong, blank, marks,
    percent: (marks / (key.length * plus)) * 100,
    accuracy: attempted ? (correct / attempted) * 100 : null,
  };
}

// ---------- age limits ----------

/** The latest date of birth that has reached `years` years of age by `cutoff` (a 29 February birthday is reached on 28 February). */
export function latestBirth(cutoff, years) {
  let d = addMonths(cutoff, -12 * years);
  while (addMonths(addDays(d, 1), 12 * years) <= cutoff) d = addDays(d, 1);
  return d;
}

/**
 * Age-limit check on a cut-off date. `strict` reads the rule as "must not have attained the upper age";
 * otherwise "completed years must not exceed it". The upper age is maxAge + relax years.
 */
export function ageEligibility({ dob, cutoff, minAge, maxAge, relax, strict }) {
  const limit = maxAge + relax + (strict ? 0 : 1);
  const reachesMin = addMonths(dob, 12 * minAge);
  const crossesMax = addMonths(dob, 12 * limit);
  return {
    age: ymd(dob, cutoff),
    tooYoung: cutoff < reachesMin,
    tooOld: cutoff >= crossesMax,
    reachesMin,
    crossesMax,
    lastCutoff: addDays(crossesMax, -1),
    earliestBirth: addDays(latestBirth(cutoff, limit), 1),
    latestBirth: latestBirth(cutoff, minAge),
    limit,
  };
}
