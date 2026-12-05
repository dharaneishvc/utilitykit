import { fail, round, parseDate, parseList, isoDate, longDate, today } from '../core/kit.js';
import { normCdf } from '../lib/stats-dist.js';
import { addDays, daysBetween, percentileFromRank, rankFromPercentile, spacedSchedule, studyDates, evenSplit } from '../lib/education-plan.js';
import { countWords, typingStats, readingStats, rng, mulQuestion, mathQuestion, drillScore, allocate, timetable, PASSAGES, TYPING_TEXTS } from '../lib/education-practice.js';

const num = (id, label, value, unit, o = {}) => ({ id, label, type: 'number', value, unit, ...o });
const int = (id, label, value, unit, o = {}) => ({ id, label, type: 'int', value, unit, ...o });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const area = (id, label, value, help) => ({ id, label, type: 'textarea', value, help, maxLength: 5000 });
const DAY = 864e5;

/** Parse "a, b, c" lines; returns arrays of trimmed strings. Ignores blank lines and lines starting with #. */
function lines(text, label, max = 60) {
  const out = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(/\s*[,;\t|]\s*/).filter((x) => x !== ''));
  if (!out.length) fail(`Enter at least one line in ${label}`);
  if (out.length > max) fail(`${label}: at most ${max} lines`);
  return out;
}
const isNum = (s) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s);
function toNum(s, what, line) {
  if (!isNum(s)) fail(`Line ${line}: "${s.slice(0, 20)}" is not a valid ${what}`);
  return +s;
}

// Letter → grade points per scale.
const SCALES = {
  4: { name: '4-point (US)', max: 4, map: { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 } },
  5: { name: '5-point', max: 5, map: { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 } },
  10: { name: '10-point (UGC CBCS)', max: 10, map: { O: 10, 'A+': 9, A: 8, 'B+': 7, B: 6, C: 5, P: 4, F: 0, AB: 0 } },
};

// Grade bands: [minimum %, grade, grade point].
const BANDS = {
  ugc: ['10-point (typical UGC CBCS)', [[90, 'O (Outstanding)', 10], [80, 'A+ (Excellent)', 9], [70, 'A (Very good)', 8], [60, 'B+ (Good)', 7], [50, 'B (Above average)', 6], [45, 'C (Average)', 5], [40, 'P (Pass)', 4], [0, 'F (Fail)', 0]]],
  cbse: ['CBSE 9-point (classes IX–XII)', [[91, 'A1', 10], [81, 'A2', 9], [71, 'B1', 8], [61, 'B2', 7], [51, 'C1', 6], [41, 'C2', 5], [33, 'D', 4], [0, 'E (needs improvement)', 0]]],
  us: ['US letter grade', [[97, 'A+', 4], [93, 'A', 4], [90, 'A−', 3.7], [87, 'B+', 3.3], [83, 'B', 3], [80, 'B−', 2.7], [77, 'C+', 2.3], [73, 'C', 2], [70, 'C−', 1.7], [67, 'D+', 1.3], [63, 'D', 1], [60, 'D−', 0.7], [0, 'F', 0]]],
};
const bandOf = (pct, scheme) => BANDS[scheme][1].find(([m]) => pct >= m - 1e-9);

// CGPA ↔ % formulas: pct = cgpa × mult + offset.
const CGPA_F = { cbse: ['CGPA × 9.5 (CBSE)', 9.5, 0], sub: ['(CGPA − 0.75) × 10', 10, -7.5], x10: ['CGPA × 10', 10, 0], custom: ['Custom multiplier and offset', null, null] };

const grades = [
  { id: 'gpa-calculator', name: 'GPA calculator (4, 5 or 10-point)', type: 'calc', group: 'Grades and marks',
    desc: 'Credit-weighted GPA from letter grades or grade points on a 4, 5 or 10-point scale.',
    keywords: ['gpa calculator', 'grade point average', 'sgpa', 'credits', '4.0 scale', '10 point', 'semester gpa'],
    inputs: [sel('scale', 'Scale', Object.entries(SCALES).map(([k, s]) => [k, s.name]), '10'),
      area('list', 'Courses (grade, credits)', 'Maths, A+, 4\nPhysics, A, 4\nChemistry, O, 3\nEnglish, B+, 2\nLab, O, 1', 'One course per line: optional name, grade letter or points, credits')],
    compute({ scale, list }) {
      const S = SCALES[scale];
      let qp = 0; let cr = 0;
      const rows = lines(list, 'Courses').map((p, i) => {
        if (p.length < 2) fail(`Line ${i + 1}: enter grade and credits`);
        const [g, c] = p.slice(-2);
        const name = p.length > 2 ? p.slice(0, -2).join(' ') : `Course ${i + 1}`;
        const key = g.toUpperCase().replace('−', '-');
        const pts = key in S.map ? S.map[key] : toNum(g, 'grade', i + 1);
        if (pts < 0 || pts > S.max) fail(`Line ${i + 1}: grade points must be 0–${S.max}`);
        const credits = toNum(c, 'credit value', i + 1);
        if (credits < 0 || credits > 100) fail(`Line ${i + 1}: credits must be 0–100`);
        qp += pts * credits; cr += credits;
        return [name.slice(0, 40), g.slice(0, 10), pts, credits, round(pts * credits, 2)];
      });
      if (cr <= 0) fail('Total credits must be more than 0');
      return { rows: [{ label: 'GPA', value: round(qp / cr, 2), unit: `/ ${S.max}` }, { label: 'Total credits', value: cr }, { label: 'Quality points', value: round(qp, 2) }],
        table: { head: ['Course', 'Grade', 'Points', 'Credits', 'Points × credits'], rows } };
    },
    note: 'Letter-to-point maps are common defaults; check your institution\'s scheme or type grade points directly.',
    formula: 'GPA = Σ(grade points × credits) ÷ Σ credits' },

  { id: 'cgpa-to-percentage', name: 'CGPA ↔ percentage converter', type: 'calc', group: 'Grades and marks',
    desc: 'Convert CGPA to percentage or back using the formula your board or university specifies (×9.5, (CGPA−0.75)×10, ×10 or custom).',
    keywords: ['cgpa to percentage', 'percentage to cgpa', 'cbse 9.5', 'sgpa to percentage', 'cgpa converter', 'vtu', 'anna university'],
    inputs: [sel('dir', 'Convert', [['c2p', 'CGPA → percentage'], ['p2c', 'Percentage → CGPA']], 'c2p'), num('v', 'Value', 8.2, null, { min: 0, max: 100 }),
      sel('f', 'Formula', Object.entries(CGPA_F).map(([k, [n]]) => [k, n]), 'cbse'),
      num('mult', 'Custom multiplier', 9.5, null, { gt: 0, max: 100, help: 'Used only with the custom formula' }), num('off', 'Custom offset', 0, '%', { min: -100, max: 100 })],
    compute({ dir, v, f, mult, off }) {
      const [name, m0, o0] = CGPA_F[f];
      const m = m0 ?? mult; const o = o0 ?? off;
      if (dir === 'c2p') {
        if (f !== 'custom' && v > 10) fail('CGPA must be 10 or less for this formula');
        const p = v * m + o;
        if (p < 0 || p > 100) fail('Result is outside 0–100%; check the formula');
        return [{ label: 'Percentage', value: round(p, 2), fmt: 'pct' }, { label: 'Formula used', value: name }];
      }
      const c = (v - o) / m;
      if (c < 0) fail('Percentage is too low for this formula');
      if (f !== 'custom' && c > 10) fail('Percentage is too high for this 10-point formula');
      return [{ label: 'CGPA', value: round(c, 2) }, { label: 'Formula used', value: name }];
    },
    note: 'There is no universal formula. Use the one printed on your marksheet or stated by your university.',
    formula: 'Percentage = CGPA × multiplier + offset; CBSE: × 9.5; some universities: (CGPA − 0.75) × 10' },

  { id: 'sgpa-to-cgpa', name: 'SGPA to CGPA calculator', type: 'calc', group: 'Grades and marks',
    desc: 'Combine semester SGPAs into an overall CGPA, weighted by credits (or equally if credits are left out).',
    keywords: ['sgpa to cgpa', 'cgpa calculator', 'semester gpa', 'overall gpa', 'cumulative gpa'],
    inputs: [area('list', 'Semesters (SGPA, credits)', '8.2, 22\n7.9, 24\n8.6, 23\n8.1, 21', 'One semester per line: SGPA and optional credits')],
    compute({ list }) {
      let s = 0; let c = 0;
      const rows = lines(list, 'Semesters', 20).map((p, i) => {
        const g = toNum(p[0], 'SGPA', i + 1);
        const cr = p[1] != null ? toNum(p[1], 'credit value', i + 1) : 1;
        if (g < 0 || g > 10) fail(`Line ${i + 1}: SGPA must be 0–10`);
        if (cr <= 0 || cr > 200) fail(`Line ${i + 1}: credits must be 1–200`);
        s += g * cr; c += cr;
        return [`Semester ${i + 1}`, g, cr, round(s / c, 2)];
      });
      return { rows: [{ label: 'CGPA', value: round(s / c, 2) }, { label: 'Total credits', value: c }, { label: 'Semesters', value: rows.length, fmt: 'int' }],
        table: { head: ['Semester', 'SGPA', 'Credits', 'Running CGPA'], rows } };
    },
    formula: 'CGPA = Σ(SGPA × semester credits) ÷ Σ credits' },

  { id: 'grade-from-marks', name: 'Grade from marks', type: 'calc', group: 'Grades and marks',
    desc: 'Find the grade and grade point for your marks under a 10-point UGC-style, CBSE or US scheme.',
    keywords: ['grade calculator', 'marks to grade', 'grade point', 'cbse grade', 'a1 grade', 'letter grade'],
    inputs: [num('m', 'Marks obtained', 78, null, { min: 0, max: 1e6 }), num('max', 'Maximum marks', 100, null, { gt: 0, max: 1e6 }),
      sel('s', 'Scheme', Object.entries(BANDS).map(([k, [n]]) => [k, n]), 'ugc')],
    compute({ m, max, s }) {
      if (m > max) fail('Marks cannot exceed the maximum');
      const pct = (m / max) * 100;
      const [, g, gp] = bandOf(pct, s);
      return { rows: [{ label: 'Percentage', value: round(pct, 2), fmt: 'pct' }, { label: 'Grade', value: g }, { label: 'Grade point', value: gp }],
        table: { head: ['From %', 'Grade', 'Point'], rows: BANDS[s][1].map(([a, b, c]) => [a, b, c]) } };
    },
    note: 'Bands vary by institution; these are common published defaults.' },

  { id: 'weighted-grade', name: 'Weighted grade calculator', type: 'calc', group: 'Grades and marks',
    desc: 'Course grade from assignments, tests and exams with different weights.',
    keywords: ['weighted grade', 'course grade', 'internal marks', 'grade weight', 'assessment weight'],
    inputs: [area('list', 'Components (name, score %, weight %)', 'Assignments, 88, 20\nMid-term, 72, 30\nQuizzes, 90, 10', 'Name optional; score and weight in %')],
    compute({ list }) {
      let s = 0; let w = 0;
      const rows = lines(list, 'Components').map((p, i) => {
        if (p.length < 2) fail(`Line ${i + 1}: enter score and weight`);
        const [a, b] = p.slice(-2).map((x, k) => toNum(x, k ? 'weight' : 'score', i + 1));
        if (a < 0 || a > 200 || b < 0 || b > 100) fail(`Line ${i + 1}: score 0–200%, weight 0–100%`);
        s += a * b; w += b;
        return [p.length > 2 ? p.slice(0, -2).join(' ').slice(0, 40) : `Item ${i + 1}`, a, b, round(a * b / 100, 2)];
      });
      if (w <= 0) fail('Total weight must be more than 0');
      if (w > 100 + 1e-9) fail('Weights add up to more than 100%');
      return { rows: [{ label: 'Weighted grade (completed work)', value: round(s / w, 2), fmt: 'pct' }, { label: 'Points earned so far', value: round(s / 100, 2), unit: `of ${round(w, 2)}` },
        { label: 'Weight remaining', value: round(100 - w, 2), fmt: 'pct' }],
      table: { head: ['Component', 'Score %', 'Weight %', 'Contribution'], rows } };
    },
    formula: 'Grade = Σ(score × weight) ÷ Σ weight' },
];

const plusDays = (n) => isoDate(new Date(parseDate(today()).getTime() + n * DAY));

const exams = [
  { id: 'final-exam-score-needed', name: 'Final exam score needed', type: 'calc', group: 'Exam scoring',
    desc: 'The score you need in the final exam to reach a target overall grade.',
    keywords: ['final exam calculator', 'what do i need on my final', 'marks needed', 'target grade', 'pass marks needed'],
    inputs: [num('cur', 'Current grade', 72, '%', { min: 0, max: 200 }), num('w', 'Final exam weight', 40, '%', { gt: 0, lt: 100 }), num('tgt', 'Target overall grade', 75, '%', { min: 0, max: 200 })],
    compute({ cur, w, tgt }) {
      const f = w / 100;
      const need = (tgt - cur * (1 - f)) / f;
      return [{ label: 'Score needed in final', value: round(need, 2), fmt: 'pct' },
        { label: 'Verdict', value: need > 100 ? 'Above 100%: not reachable without extra credit' : need <= 0 ? 'Already secured, even with 0 in the final' : 'Reachable' },
        { label: 'Overall if you score 100%', value: round(cur * (1 - f) + 100 * f, 2), fmt: 'pct' }, { label: 'Overall if you score 0%', value: round(cur * (1 - f), 2), fmt: 'pct' }];
    },
    formula: 'Needed = (target − current × (1 − w)) ÷ w' },

  { id: 'marks-percentage', name: 'Marks percentage calculator', type: 'calc', group: 'Exam scoring',
    desc: 'Total marks and percentage across subjects, with best-five percentage (as used by CBSE).',
    keywords: ['percentage calculator marks', 'marks to percentage', 'board exam percentage', 'best of five', 'total marks'],
    inputs: [area('list', 'Subjects (name, marks, max marks)', 'English, 85, 100\nHindi, 78, 100\nMaths, 92, 100\nScience, 88, 100\nSocial Science, 81, 100\nIT, 95, 100', 'Max marks defaults to 100 if left out')],
    compute({ list }) {
      const subs = lines(list, 'Subjects', 30).map((p, i) => {
        const nums = p.filter(isNum).map(Number);
        const name = p.filter((x) => !isNum(x)).join(' ').slice(0, 40) || `Subject ${i + 1}`;
        if (!nums.length || nums.length > 2) fail(`Line ${i + 1}: enter marks and optional max marks`);
        const [m, mx = 100] = nums;
        if (mx <= 0 || m < 0 || m > mx) fail(`Line ${i + 1}: marks must be between 0 and the maximum`);
        return [name, m, mx, round(m / mx * 100, 2)];
      });
      const M = subs.reduce((a, s) => a + s[1], 0); const X = subs.reduce((a, s) => a + s[2], 0);
      const best = [...subs].sort((a, b) => b[3] - a[3]).slice(0, 5);
      return { rows: [{ label: 'Total', value: round(M, 2), unit: `/ ${round(X, 2)}` }, { label: 'Percentage', value: round(M / X * 100, 2), fmt: 'pct' },
        subs.length > 5 ? { label: 'Best five percentage', value: round(best.reduce((a, s) => a + s[3], 0) / 5, 2), fmt: 'pct' } : null],
      table: { head: ['Subject', 'Marks', 'Max', '%'], rows: subs } };
    },
    formula: 'Percentage = total marks ÷ total maximum × 100' },

  { id: 'exam-countdown', name: 'Exam countdown and study days', type: 'calc', group: 'Study planning',
    desc: 'Days, weeks and study hours left until your exam.',
    keywords: ['exam countdown', 'days left for exam', 'board exam countdown', 'jee neet countdown', 'study days'],
    inputs: [{ id: 'exam', label: 'Exam date', type: 'date', value: plusDays(60) }, { id: 'from', label: 'From', type: 'date', value: 'today' },
      num('hpd', 'Study hours per day', 4, 'h', { min: 0, max: 24 }), int('off', 'Rest days per week', 1, null, { min: 0, max: 7 })],
    compute({ exam, from, hpd, off }) {
      const a = parseDate(from); const b = parseDate(exam, 'Exam date');
      const d = Math.round((b - a) / DAY);
      if (d <= 0) fail('Exam date must be after the start date');
      const study = d * (7 - off) / 7;
      return [{ label: 'Days left', value: d, fmt: 'int' }, { label: 'Weeks', value: `${Math.floor(d / 7)} weeks ${d % 7} days` },
        { label: 'Study days (approx.)', value: Math.floor(study), fmt: 'int' }, { label: 'Study hours available', value: round(Math.floor(study) * hpd), fmt: 'int' },
        { label: 'Exam day', value: longDate(b) }];
    } },
];

const attendance = [
  { id: 'attendance-percentage', name: 'Attendance percentage calculator', type: 'calc', group: 'Attendance',
    desc: 'Your attendance percentage and whether it meets the required minimum (often 75%).',
    keywords: ['attendance calculator', 'attendance percentage', '75 percent attendance', 'bunk', 'college attendance'],
    inputs: [int('a', 'Classes attended', 45, null, { min: 0, max: 1e5 }), int('t', 'Classes held', 60, null, { gt: 0, max: 1e5 }), num('r', 'Required attendance', 75, '%', { gt: 0, max: 100 })],
    compute({ a, t, r }) {
      if (a > t) fail('Attended classes cannot exceed classes held');
      const p = a / t * 100;
      return [{ label: 'Attendance', value: round(p, 2), fmt: 'pct' }, { label: 'Status', value: p >= r ? `Meets ${r}%` : `Below ${r}%` }, { label: 'Classes missed', value: t - a, fmt: 'int' }];
    } },

  { id: 'classes-can-skip', name: 'Classes you can skip (bunk calculator)', type: 'calc', group: 'Attendance',
    desc: 'How many upcoming classes you can miss and still stay at or above the required attendance.',
    keywords: ['bunk calculator', 'how many classes can i skip', 'attendance 75', 'leave calculator', 'class bunk' , 'Classes needed to reach target attendance', 'classes needed', 'attendance shortage', 'reach 75 attendance', 'attendance recovery'],
    inputs: [int('a', 'Classes attended', 50, null, { min: 0, max: 1e5 }), int('t', 'Classes held', 60, null, { gt: 0, max: 1e5 }), num('r', 'Required attendance', 75, '%', { gt: 0, max: 100 })],
    compute({ a, t, r }) {
      if (a > t) fail('Attended classes cannot exceed classes held');
      const f = r / 100;
      const k = Math.max(0, Math.floor(a / f - t + 1e-9));
      const need = a / t < f ? Math.ceil((f * t - a) / (1 - f) - 1e-9) : 0;
      return [{ label: 'Classes you can skip', value: k, fmt: 'int' }, { label: 'Attendance after skipping', value: round(a / (t + k) * 100, 2), fmt: 'pct' },
        need > 0 && f < 1 ? { label: 'Classes to attend next', value: need, unit: 'classes', fmt: 'int' } : null];
    },
    formula: 'Skippable k = ⌊attended ÷ required − held⌋' },
];

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const hhmm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const LAYOUT = { s12: ['Typed, 12 pt, single spaced', 500], h12: ['Typed, 12 pt, 1.5 spaced', 375], d12: ['Typed, 12 pt, double spaced', 250], hand: ['Handwritten, ruled A4', 200], custom: ['Custom (words per line × lines)', null] };
const pagesIn = [sel('lay', 'Page layout', Object.entries(LAYOUT).map(([k, [n]]) => [k, n]), 's12'),
  int('wpl', 'Words per line (custom)', 10, null, { min: 1, max: 40 }), int('lpp', 'Lines per page (custom)', 25, null, { min: 1, max: 100 })];
const wpp = (lay, wpl, lpp) => LAYOUT[lay][1] ?? wpl * lpp;

/** Shared drill UI: asks `count` questions from `next()`, scores answers, shows time. */
function drill(root, h, next, count) {
  const q = h('div', { class: 'big mono' }, 'Ready?');
  const ans = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Answer', disabled: true });
  const msg = h('div', { class: 'muted' }, 'Answer with Enter.');
  let cur = null; let res = []; let t0 = 0; let n = 0;
  const show = () => { cur = next(); q.textContent = `${cur.text} = ?`; ans.value = ''; ans.focus(); };
  const finish = () => {
    const s = drillScore(res, (Date.now() - t0) / 1000);
    q.textContent = `${s.right} / ${s.total}`;
    msg.textContent = `${round(s.pct)}% correct · ${round((Date.now() - t0) / 1000)} s · ${round(s.perMin, 1)} correct per minute`;
    ans.disabled = true; cur = null;
  };
  const onKey = (e) => {
    if (e.key !== 'Enter' || !cur) return;
    const ok = Number(ans.value.trim()) === cur.answer && ans.value.trim() !== '';
    res.push(ok);
    msg.textContent = ok ? '✓ Correct' : `✗ ${cur.text} = ${cur.answer}`;
    if (++n >= count()) finish(); else show();
  };
  ans.addEventListener('keydown', onKey);
  const start = h('button', { class: 'btn primary', onclick: () => { res = []; n = 0; t0 = Date.now(); ans.disabled = false; show(); } }, 'Start');
  root.append(h('div', { class: 'card' }, q, ans, msg, h('div', { class: 'toolbar' }, start)));
}
const countSel = (h) => h('select', { 'aria-label': 'Questions' }, [10, 20, 30, 50].map((n) => h('option', { value: String(n) }, `${n} questions`)));

const study = [
  { id: 'study-timetable', name: 'Study timetable generator', type: 'calc', group: 'Study planning',
    desc: 'Turn your subjects and priorities into a weekly study timetable with balanced time slots.',
    keywords: ['study timetable', 'study planner', 'time table maker', 'exam schedule', 'revision plan', 'padhai timetable'],
    inputs: [area('list', 'Subjects (name, priority)', 'Maths, 3\nPhysics, 2\nChemistry, 2\nEnglish, 1\nBiology, 2', 'Priority 1–10: higher gets more slots'),
      int('days', 'Study days per week', 6, null, { min: 1, max: 7 }), num('hpd', 'Hours per day', 4, 'h', { gt: 0, max: 16 }),
      sel('slot', 'Slot length', [['30', '30 min'], ['45', '45 min'], ['60', '1 hour'], ['90', '1.5 hours']], '60'),
      { id: 'start', label: 'Start time', type: 'time', value: '17:00' }, int('brk', 'Break between slots', 10, 'min', { min: 0, max: 60 })],
    compute({ list, days, hpd, slot, start, brk }) {
      const subs = lines(list, 'Subjects', 20).map((p, i) => {
        const w = p.length > 1 && isNum(p[p.length - 1]) ? +p[p.length - 1] : 1;
        if (w < 0 || w > 10) fail(`Line ${i + 1}: priority must be 0–10`);
        return [(p.length > 1 && isNum(p[p.length - 1]) ? p.slice(0, -1) : p).join(' ').slice(0, 40), w];
      });
      const per = Math.floor(hpd * 60 / +slot);
      if (per < 1) fail('Hours per day must fit at least one slot');
      const counts = allocate(subs.map((s) => s[1]), per * days, 1);
      const grid = timetable(counts, days, per);
      const rows = [];
      grid.forEach((d, di) => d.forEach((si, k) => {
        if (si < 0) return;
        const t = toMin(start) + k * (+slot + brk);
        rows.push([DAYS[di], `${hhmm(t)}–${hhmm(t + +slot)}`, subs[si][0]]);
      }));
      return { rows: subs.map(([n], i) => ({ label: n, value: round(counts[i] * +slot / 60, 2), unit: 'h/week' })),
        table: { head: ['Day', 'Time', 'Subject'], rows } };
    },
    note: 'Slots are shared in proportion to priority (largest-remainder rounding), interleaved so subjects rotate.' },

  { id: 'typing-speed-test', name: 'Typing speed test (WPM)', type: 'custom', group: 'Skill practice',
    desc: 'Test your typing speed in words per minute with accuracy and net WPM.',
    keywords: ['typing test', 'typing speed', 'wpm test', 'keyboard speed', 'typing practice', 'ssc typing'],
    render(root, { h }) {
      const pick = h('select', { 'aria-label': 'Passage' }, TYPING_TEXTS.map((t, i) => h('option', { value: String(i) }, `Passage ${i + 1}`)));
      const target = h('p', { class: 'card mono' }, TYPING_TEXTS[0]);
      const box = h('textarea', { rows: '4', 'aria-label': 'Type here', spellcheck: 'false', autocomplete: 'off' });
      const stats = h('div', { class: 'big' }, '0 WPM');
      const sub = h('div', { class: 'muted' }, 'The timer starts with your first key.');
      let t0 = 0; let id = null;
      const upd = () => {
        const txt = TYPING_TEXTS[+pick.value];
        const s = typingStats(txt, box.value, t0 ? (Date.now() - t0) / 1000 : 1);
        stats.textContent = `${round(s.net)} WPM`;
        sub.textContent = `Gross ${round(s.gross)} WPM · accuracy ${round(s.accuracy, 1)}% · ${s.errors} errors · ${round(t0 ? (Date.now() - t0) / 1000 : 0)} s`;
        if (s.done) { clearInterval(id); id = null; box.disabled = true; sub.textContent = `Finished. ${sub.textContent}`; }
      };
      const reset = () => { clearInterval(id); id = null; t0 = 0; box.value = ''; box.disabled = false; target.textContent = TYPING_TEXTS[+pick.value]; stats.textContent = '0 WPM'; box.focus(); };
      box.addEventListener('input', () => { if (!t0) { t0 = Date.now(); id = setInterval(upd, 500); } upd(); });
      pick.addEventListener('change', reset);
      root.append(h('div', { class: 'toolbar' }, pick, h('button', { class: 'btn', onclick: reset }, 'Restart')), target, box, stats, sub);
      return () => clearInterval(id);
    },
    note: 'A "word" is 5 characters. Net WPM = gross WPM − uncorrected errors per minute.' },

  { id: 'reading-speed-test', name: 'Reading speed test', type: 'custom', group: 'Skill practice',
    desc: 'Measure your reading speed in words per minute, then check comprehension with three questions.',
    keywords: ['reading speed test', 'words per minute reading', 'reading test', 'comprehension', 'speed reading'],
    render(root, { h }) {
      const pick = h('select', { 'aria-label': 'Passage' }, PASSAGES.map((p, i) => h('option', { value: String(i) }, p.title)));
      const area2 = h('div', { class: 'card' });
      const out = h('div', { class: 'big' });
      let t0 = 0; let secs = 0;
      const P = () => PASSAGES[+pick.value];
      const quiz = () => {
        secs = (Date.now() - t0) / 1000;
        const sels = P().questions.map(([q, opts]) => h('select', { 'aria-label': q }, h('option', { value: '' }, '— choose —'), opts.map((o, i) => h('option', { value: String(i) }, o))));
        area2.replaceChildren(...P().questions.map(([q], i) => h('label', { class: 'field' }, h('span', {}, q), sels[i])),
          h('button', { class: 'btn primary', onclick: () => {
            const right = P().questions.filter((q, i) => sels[i].value === String(q[2])).length;
            const s = readingStats(countWords(P().text), secs, right, P().questions.length);
            out.textContent = `${round(s.wpm)} WPM`;
            area2.replaceChildren(h('p', {}, `${s.level} · comprehension ${round(s.comp)}% · effective ${round(s.effective)} WPM · ${round(secs)} s`));
          } }, 'Check answers'));
      };
      const start = () => {
        t0 = Date.now(); out.textContent = '';
        area2.replaceChildren(h('h3', {}, P().title), h('p', {}, P().text), h('button', { class: 'btn primary', onclick: quiz }, 'I have finished reading'));
      };
      root.append(h('div', { class: 'toolbar' }, pick, h('button', { class: 'btn primary', onclick: start }, 'Start reading')), area2, out,
        h('p', { class: 'muted' }, 'Read at your normal pace. Typical adults read 200–300 words per minute.'));
    } },

  

  { id: 'essay-length', name: 'Essay length planner', type: 'calc', group: 'Study planning',
    desc: 'Plan an essay from words, pages or exam time: paragraphs plus writing, typing, reading and speaking time.',
    keywords: ['essay length', 'how long is an essay', 'essay planner', 'exam answer length', 'words in minutes' , 'Words per page calculator', 'words to pages', 'pages to words', 'words per page', 'how many pages is 1000 words', 'assignment pages'],
    inputs: [sel('by', 'Plan from', [['w', 'Word target'], ['p', 'Number of pages'], ['m', 'Writing time (minutes)']], 'w'), num('v', 'Value', 1000, null, { gt: 0, max: 1e6 }),
      ...pagesIn, int('hw', 'Handwriting speed', 15, 'words/min', { min: 5, max: 60 })],
    compute({ by, v, lay, wpl, lpp, hw }) {
      const k = wpp(lay, wpl, lpp);
      const w = by === 'w' ? v : by === 'p' ? v * k : v * hw;
      const t = (x) => `${round(w / x)} min`;
      return [{ label: 'Words', value: Math.round(w), fmt: 'int' }, { label: 'Pages', value: round(w / k, 1) },
        { label: 'Paragraphs (~150 words)', value: Math.max(1, Math.round(w / 150)), fmt: 'int' },
        { label: 'Intro / body / conclusion', value: `${Math.round(w * 0.1)} / ${Math.round(w * 0.8)} / ${Math.round(w * 0.1)} words` },
        { label: 'Handwriting time', value: t(hw) }, { label: 'Typing time (40 wpm)', value: t(40) }, { label: 'Reading time (238 wpm)', value: t(238) }, { label: 'Speaking time (130 wpm)', value: t(130) }];
    },
    note: 'Silent reading 238 wpm (Brysbaert 2019 meta-analysis); presentation speech ~130 wpm.' },

  { id: 'multiplication-drill', name: 'Multiplication tables drill', type: 'custom', group: 'Skill practice',
    desc: 'Timed practice of multiplication tables (pahade) with instant feedback and score.',
    keywords: ['multiplication tables', 'times tables', 'pahada', 'tables practice', 'maths drill', 'kids maths'],
    render(root, { h }) {
      const range = h('select', { 'aria-label': 'Tables' }, [['2-10', 'Tables 2–10'], ['2-12', 'Tables 2–12'], ['2-20', 'Tables 2–20'], ['11-20', 'Tables 11–20'], ...Array.from({ length: 19 }, (_, i) => [`${i + 2}-${i + 2}`, `Only table of ${i + 2}`])]
        .map(([v, l]) => h('option', { value: v }, l)));
      const count = countSel(h);
      const r = rng();
      root.append(h('div', { class: 'toolbar' }, range, count));
      drill(root, h, () => { const [a, b] = range.value.split('-').map(Number); return mulQuestion(r, a, b, 10); }, () => +count.value);
    } },

  { id: 'mental-math-practice', name: 'Mental math practice', type: 'custom', group: 'Skill practice',
    desc: 'Practise addition, subtraction, multiplication and division in your head at three levels.',
    keywords: ['mental math', 'mental maths practice', 'arithmetic practice', 'speed maths', 'abacus', 'vedic maths practice'],
    render(root, { h }) {
      const lvl = h('select', { 'aria-label': 'Level' }, h('option', { value: '1' }, 'Easy'), h('option', { value: '2' }, 'Medium'), h('option', { value: '3' }, 'Hard'));
      const ops = h('select', { 'aria-label': 'Operations' }, [['+-×÷', 'All operations'], ['+-', 'Add and subtract'], ['×÷', 'Multiply and divide'], ['+', 'Addition'], ['-', 'Subtraction'], ['×', 'Multiplication'], ['÷', 'Division']]
        .map(([v, l]) => h('option', { value: v }, l)));
      const count = countSel(h);
      const r = rng();
      root.append(h('div', { class: 'toolbar' }, lvl, ops, count));
      drill(root, h, () => mathQuestion(r, +lvl.value, ops.value), () => +count.value);
    } },
];

const sheet = (id, name, desc, keywords, rows) => ({ id, name, type: 'table', group: 'Formula references', desc, keywords, head: ['Topic', 'Formula', 'Notes'], rows });

const reference = [
  

  sheet('math-formula-sheet', 'Math formula sheet', 'Key school and college maths formulas: algebra, geometry, trigonometry, calculus and statistics.',
    ['math formulas', 'maths formula sheet', 'algebra formulas', 'trigonometry formulas', 'mensuration', 'class 10 formulas'], [
      ['Algebra', '(a + b)² = a² + 2ab + b²', ''], ['Algebra', '(a − b)² = a² − 2ab + b²', ''], ['Algebra', 'a² − b² = (a + b)(a − b)', ''],
      ['Algebra', '(a + b)³ = a³ + 3a²b + 3ab² + b³', ''], ['Algebra', 'a³ + b³ = (a + b)(a² − ab + b²)', ''],
      ['Quadratic', 'x = [−b ± √(b² − 4ac)] ÷ 2a', 'Discriminant D = b² − 4ac'], ['Quadratic', 'α + β = −b/a, αβ = c/a', 'Sum and product of roots'],
      ['AP', 'aₙ = a + (n − 1)d; Sₙ = n/2 [2a + (n − 1)d]', 'Arithmetic progression'], ['GP', 'aₙ = arⁿ⁻¹; Sₙ = a(rⁿ − 1)/(r − 1)', 'Geometric progression; S∞ = a/(1 − r), |r| < 1'],
      ['Logarithms', 'log(ab) = log a + log b; log(aⁿ) = n log a', 'logₐb = log b / log a'], ['Exponents', 'aᵐ·aⁿ = aᵐ⁺ⁿ; (aᵐ)ⁿ = aᵐⁿ; a⁰ = 1', ''],
      ['Combinatorics', 'ⁿPᵣ = n!/(n − r)!; ⁿCᵣ = n!/[r!(n − r)!]', ''], ['Binomial', '(a + b)ⁿ = Σ ⁿCᵣ aⁿ⁻ʳ bʳ', ''],
      ['Coordinate', 'd = √[(x₂ − x₁)² + (y₂ − y₁)²]', 'Distance formula'], ['Coordinate', 'm = (y₂ − y₁)/(x₂ − x₁); y = mx + c', 'Slope and line'],
      ['Coordinate', 'Section: ((mx₂ + nx₁)/(m + n), (my₂ + ny₁)/(m + n))', 'Midpoint when m = n'],
      ['Trigonometry', 'sin²θ + cos²θ = 1; 1 + tan²θ = sec²θ', ''], ['Trigonometry', 'sin 2θ = 2 sinθ cosθ; cos 2θ = cos²θ − sin²θ', ''],
      ['Trigonometry', 'sin(A ± B) = sinA cosB ± cosA sinB', ''], ['Trigonometry', 'a/sinA = b/sinB = c/sinC', 'Sine rule; cosine rule c² = a² + b² − 2ab cosC'],
      ['Mensuration', 'Circle: A = πr², C = 2πr', ''], ['Mensuration', 'Triangle: A = ½bh = √[s(s − a)(s − b)(s − c)]', "Heron's formula, s = semi-perimeter"],
      ['Mensuration', 'Sphere: V = 4/3 πr³, S = 4πr²', ''], ['Mensuration', 'Cylinder: V = πr²h, CSA = 2πrh', ''],
      ['Mensuration', 'Cone: V = ⅓πr²h, CSA = πrl', 'l = √(r² + h²)'], ['Mensuration', 'Cuboid: V = lbh, S = 2(lb + bh + hl)', ''],
      ['Calculus', 'd/dx xⁿ = nxⁿ⁻¹; ∫xⁿ dx = xⁿ⁺¹/(n + 1) + C', 'n ≠ −1'], ['Calculus', 'd/dx sin x = cos x; d/dx eˣ = eˣ; d/dx ln x = 1/x', ''],
      ['Calculus', '(uv)′ = u′v + uv′; (u/v)′ = (u′v − uv′)/v²', 'Product and quotient rules'],
      ['Statistics', 'Mean = Σx/n; σ = √[Σ(x − x̄)²/n]', ''], ['Probability', 'P(A ∪ B) = P(A) + P(B) − P(A ∩ B)', ''],
      ['Interest', 'SI = PRT/100; A = P(1 + r/100)ⁿ', 'Simple and compound interest'],
    ]),

  sheet('physics-formula-sheet', 'Physics formula sheet', 'Core physics formulas: motion, forces, energy, waves, electricity, optics and modern physics.',
    ['physics formulas', 'physics formula sheet', 'equations of motion', 'ohms law', 'class 12 physics formulas'], [
      ['Kinematics', 'v = u + at', 'u initial velocity, a acceleration'], ['Kinematics', 's = ut + ½at²', ''], ['Kinematics', 'v² = u² + 2as', ''],
      ['Projectile', 'R = u² sin2θ / g; H = u² sin²θ / 2g', 'Range and max height'], ['Force', 'F = ma; p = mv; impulse = FΔt', "Newton's second law"],
      ['Friction', 'f = μN', ''], ['Circular motion', 'a = v²/r; F = mv²/r', ''], ['Work and energy', 'W = Fs cosθ; KE = ½mv²; PE = mgh', ''],
      ['Power', 'P = W/t = Fv', ''], ['Gravitation', 'F = Gm₁m₂/r²; g = GM/R²', 'G = 6.674 × 10⁻¹¹ N m² kg⁻²'],
      ['Escape velocity', 'vₑ = √(2GM/R)', '≈ 11.2 km/s for Earth'], ['Rotation', 'τ = Iα; L = Iω', ''], ['SHM', 'T = 2π√(l/g); T = 2π√(m/k)', 'Pendulum, spring'],
      ['Waves', 'v = fλ', ''], ['Pressure', 'P = F/A; P = ρgh', ''], ['Heat', 'Q = mcΔT; Q = mL', ''], ['Gas', 'PV = nRT', 'R = 8.314 J mol⁻¹ K⁻¹'],
      ['Electrostatics', 'F = kq₁q₂/r²', 'k = 8.988 × 10⁹ N m² C⁻²'], ['Capacitance', 'C = Q/V; C = ε₀A/d; E = ½CV²', ''],
      ['Current', 'V = IR; P = VI = I²R', "Ohm's law"], ['Resistors', 'Series R = R₁ + R₂; parallel 1/R = 1/R₁ + 1/R₂', ''],
      ['Magnetism', 'F = qvB sinθ; F = BIL sinθ', ''], ['Induction', 'ε = −dΦ/dt', "Faraday's law"],
      ['Optics', '1/f = 1/v − 1/u (lens); 1/f = 1/v + 1/u (mirror)', 'Sign convention: Cartesian'], ['Optics', 'n₁ sinθ₁ = n₂ sinθ₂', "Snell's law"],
      ['Optics', 'm = v/u; P = 1/f (dioptre, f in m)', ''], ['Modern', 'E = hf; λ = h/p', 'h = 6.626 × 10⁻³⁴ J s'], ['Modern', 'E = mc²', ''],
      ['Photoelectric', 'KEmax = hf − φ', ''], ['Radioactivity', 'N = N₀e^(−λt); t½ = 0.693/λ', ''],
    ]),

  sheet('chemistry-formula-sheet', 'Chemistry formula sheet', 'Essential chemistry formulas: mole concept, solutions, gases, thermodynamics, equilibrium, kinetics and electrochemistry.',
    ['chemistry formulas', 'chemistry formula sheet', 'mole concept', 'molarity formula', 'class 12 chemistry formulas'], [
      ['Mole concept', 'n = mass / molar mass = N / Nₐ', 'Nₐ = 6.022 × 10²³ mol⁻¹'], ['Mole concept', 'n = V / 22.4 L (gas at STP, 0 °C, 1 atm)', '22.7 L at 0 °C, 1 bar'],
      ['Solutions', 'Molarity M = moles solute / L solution', ''], ['Solutions', 'Molality m = moles solute / kg solvent', ''],
      ['Solutions', 'M₁V₁ = M₂V₂', 'Dilution'], ['Solutions', 'Normality N = M × n-factor', ''], ['Solutions', 'Mole fraction xₐ = nₐ / Σn', ''],
      ['Gases', 'PV = nRT', 'R = 0.0821 L atm mol⁻¹ K⁻¹ = 8.314 J mol⁻¹ K⁻¹'], ['Gases', 'P₁V₁/T₁ = P₂V₂/T₂', 'Combined gas law'],
      ['Gases', 'r₁/r₂ = √(M₂/M₁)', "Graham's law"], ['Colligative', 'ΔTb = Kb·m; ΔTf = Kf·m', ''], ['Colligative', 'π = iCRT', 'Osmotic pressure'],
      ['Colligative', '(P° − P)/P° = x(solute)', "Raoult's law"], ['Thermodynamics', 'ΔU = q + w; ΔH = ΔU + ΔnRT', ''],
      ['Thermodynamics', 'ΔG = ΔH − TΔS; ΔG° = −RT ln K', ''], ['Equilibrium', 'Kp = Kc(RT)^Δn', ''], ['Acids and bases', 'pH = −log[H⁺]; pH + pOH = 14 (25 °C)', ''],
      ['Acids and bases', 'pH = pKa + log([A⁻]/[HA])', 'Henderson–Hasselbalch'], ['Kinetics', 'First order: k = (2.303/t) log([A]₀/[A]); t½ = 0.693/k', ''],
      ['Kinetics', 'k = A e^(−Ea/RT)', 'Arrhenius equation'], ['Electrochemistry', 'E = E° − (0.0591/n) log Q (25 °C)', 'Nernst equation'],
      ['Electrochemistry', 'ΔG° = −nFE°', 'F = 96485 C mol⁻¹'], ['Electrochemistry', 'm = ZIt = (M/nF) It', "Faraday's first law"],
      ['Atomic structure', 'E = −13.6 Z²/n² eV', 'Bohr model, hydrogen-like'], ['Atomic structure', 'λ = h/mv', 'de Broglie'],
      ['Atomic structure', '1/λ = R Z² (1/n₁² − 1/n₂²)', 'Rydberg R = 1.097 × 10⁷ m⁻¹'], ['Solid state', 'ρ = Z M / (a³ Nₐ)', 'Unit-cell density'],
      ['Percent', '% element = (mass in formula / molar mass) × 100', ''], ['Yield', '% yield = actual / theoretical × 100', ''],
    ]),
];

const dateIn = (id, label, value) => ({ id, label, type: 'date', value });
const tbl = (rows, cap = 200) => (rows.length > cap ? { rows: rows.slice(0, cap), caption: `First ${cap} of ${rows.length} days shown` } : { rows });
const short = (d) => isoDate(d);
// UGC 10-point letter grade → usual US 4.0 equivalent (indicative band mapping, not an official standard).
const GPA4_BANDS = [[9, 'O / A+', 'A / A+', 4], [8, 'A', 'A−', 3.7], [7, 'B+', 'B+', 3.3], [6, 'B', 'B', 3], [5, 'C', 'C', 2], [4, 'P', 'D', 1], [0, 'F', 'F', 0]];

const v2 = [
  // ---------- Exams (v2) ----------
  { id: 'exam-rank-percentile', name: 'Rank ↔ percentile calculator (JEE/NTA style)', type: 'calc', group: 'Exam scoring',
    desc: 'Percentile from your rank and number of candidates, or the expected rank for a percentile, as used by NTA (JEE Main, CUET) and CAT.',
    keywords: ['percentile to rank', 'rank to percentile', 'jee main percentile', 'nta percentile', 'cat percentile', 'cuet', 'neet rank', 'rank predictor', 'percentile calculator exam', 'jee mains'],
    inputs: [sel('mode', 'Calculate', [['p', 'Percentile from rank'], ['r', 'Rank from percentile']], 'p'),
      int('n', 'Total candidates', 1200000, null, { min: 1, max: 1e9 }), int('rank', 'Your rank', 10000, null, { min: 1, max: 1e9 }),
      num('p', 'Your percentile', 99.5, null, { min: 0, max: 100 })],
    compute({ mode, n, rank, p }) {
      if (mode === 'p') {
        if (rank > n) fail('Rank cannot be more than the number of candidates');
        const P = percentileFromRank(rank, n);
        return [{ label: 'Percentile', value: round(P, 7), fmt: 7 }, { label: 'Candidates ahead of you', value: rank - 1, fmt: 'int' },
          { label: 'Candidates at or below you', value: n - rank + 1, fmt: 'int' }, { label: 'Top', value: round(rank / n * 100, 4), fmt: 'pct' }];
      }
      const r = Math.min(n, rankFromPercentile(p, n));
      return [{ label: 'Expected rank', value: r, fmt: 'int' }, { label: 'Candidates ahead of you', value: r - 1, fmt: 'int' }, { label: 'Top', value: round(100 - p, 7), fmt: 'pct' }];
    },
    formula: 'Percentile = 100 × (candidates with score ≤ yours) ÷ total = 100 × (N − rank + 1) ÷ N\nRank ≈ (100 − percentile) × N ÷ 100 + 1',
    note: 'Ties share a percentile, and JEE Main percentiles are computed per session before merging, so real ranks can differ.' },

  { id: 'negative-marking-calculator', name: 'Negative marking score calculator', type: 'calc', group: 'Exam scoring',
    desc: 'Net score with negative marking from correct, wrong and unattempted questions, with accuracy and whether guessing pays.',
    keywords: ['negative marking', 'jee main marks', 'neet score calculator', '+4 -1', 'mcq score', 'ssc cgl marks', 'upsc prelims', 'gate negative marking', 'guessing strategy', 'marks calculator'],
    inputs: [int('total', 'Total questions', 75, null, { min: 1, max: 10000 }), int('c', 'Correct answers', 50, null, { min: 0, max: 10000 }),
      int('w', 'Wrong answers', 10, null, { min: 0, max: 10000 }), num('plus', 'Marks per correct', 4, null, { gt: 0, max: 1000 }),
      num('minus', 'Marks deducted per wrong', 1, null, { min: 0, max: 1000 }), int('k', 'Options per question', 4, null, { min: 2, max: 10 })],
    compute({ total, c, w, plus, minus, k }) {
      if (c + w > total) fail('Correct + wrong answers cannot exceed total questions');
      const score = c * plus - w * minus;
      const ev = (n) => plus / n - minus * (n - 1) / n;
      const verdict = (x) => (x > 1e-12 ? `+${round(x, 3)} marks: worth it` : x < -1e-12 ? `${round(x, 3)} marks: avoid` : '0 marks: neutral');
      return [{ label: 'Score', value: round(score, 2), unit: `/ ${round(total * plus, 2)}` }, { label: 'Percentage', value: round(score / (total * plus) * 100, 2), fmt: 'pct' },
        { label: 'Unattempted', value: total - c - w, fmt: 'int' }, { label: 'Accuracy (of attempted)', value: c + w ? round(c / (c + w) * 100, 2) : 0, fmt: 'pct' },
        { label: 'Marks lost to negatives', value: round(w * minus, 2) }, { label: 'Break-even accuracy for attempting', value: round(minus / (plus + minus) * 100, 2), fmt: 'pct' },
        { label: 'Blind guess (expected)', value: verdict(ev(k)) }, k > 2 ? { label: 'Guess after eliminating one option', value: verdict(ev(k - 1)) } : null];
    },
    formula: 'Score = correct × (+marks) − wrong × (−marks)\nExpected marks of a random guess among n options = marks/n − penalty × (n − 1)/n',
    note: 'Default: JEE Main pattern (+4/−1). For NEET use +4/−1, GATE 1-mark MCQ +1/−⅓, UPSC prelims GS +2/−0.66.' },

  { id: 'exam-time-per-question', name: 'Exam pacing calculator (time per question)', type: 'calc', group: 'Exam scoring',
    desc: 'Split exam time across sections by questions or weight, with time per question and clock checkpoints, keeping a review buffer.',
    keywords: ['time per question', 'exam time management', 'exam pacing', 'section wise time', 'jee time strategy', 'cat sectional time', 'board exam time plan', 'mock test strategy'],
    inputs: [num('dur', 'Exam duration', 180, 'min', { gt: 0, max: 1440 }), num('buf', 'Review buffer at the end', 15, 'min', { min: 0, max: 1440 }),
      { id: 'start', label: 'Exam starts at', type: 'time', value: '09:00' },
      area('list', 'Sections (name, questions, weight)', 'Physics, 25\nChemistry, 25\nMathematics, 25, 1.2', 'Weight is optional (default 1): use it for harder or higher-mark sections')],
    compute({ dur, buf, start, list }) {
      if (buf >= dur) fail('Review buffer must be shorter than the exam');
      const secs = lines(list, 'Sections', 30).map((p, i) => {
        const nums = p.filter(isNum).map(Number);
        const name = p.filter((x) => !isNum(x)).join(' ').slice(0, 40) || `Section ${i + 1}`;
        if (!nums.length || nums.length > 2) fail(`Line ${i + 1}: enter number of questions and optional weight`);
        const [q, wt = 1] = nums;
        if (!Number.isInteger(q) || q < 1 || q > 10000) fail(`Line ${i + 1}: questions must be a whole number from 1 to 10000`);
        if (wt <= 0 || wt > 100) fail(`Line ${i + 1}: weight must be more than 0 and at most 100`);
        return [name, q, wt];
      });
      const work = dur - buf;
      const W = secs.reduce((a, [, q, wt]) => a + q * wt, 0);
      const Q = secs.reduce((a, [, q]) => a + q, 0);
      let t = toMin(start);
      const rows = secs.map(([name, q, wt]) => {
        const m = work * q * wt / W;
        const r = [name, q, round(m, 1), `${round(m / q * 60)} s`, hhmm(t), hhmm(t + m)];
        t += m;
        return r;
      });
      return { rows: [{ label: 'Average time per question', value: round(work / Q * 60, 1), unit: 's' }, { label: 'Working time', value: work, unit: 'min' },
        { label: 'Total questions', value: Q, fmt: 'int' }, { label: 'Start review by', value: hhmm(toMin(start) + work) }, { label: 'Exam ends', value: hhmm(toMin(start) + dur) }],
      table: { head: ['Section', 'Questions', 'Minutes', 'Per question', 'Start', 'Finish by'], rows } };
    },
    formula: 'Section time = (duration − buffer) × questions × weight ÷ Σ(questions × weight)' },

  { id: 'normalised-score-calculator', name: 'Normalised score calculator (z-score scaling)', type: 'calc', group: 'Exam scoring',
    desc: 'Rescale a raw score to a target mean and standard deviation via its z-score, with the percentile under a normal curve.',
    keywords: ['normalisation', 'normalization marks', 'normalized score', 'z score scaling', 'scaled score', 't score', 'standard score', 'multi shift exam normalisation', 'ssc normalisation', 'relative marking'],
    inputs: [num('x', 'Raw score', 72, null, { min: -1e6, max: 1e6 }), num('m', 'Group mean', 60, null, { min: -1e6, max: 1e6 }), num('s', 'Group standard deviation', 12, null, { gt: 0, max: 1e6 }),
      num('tm', 'Target mean', 50, null, { min: -1e6, max: 1e6 }), num('ts', 'Target standard deviation', 10, null, { gt: 0, max: 1e6 })],
    compute({ x, m, s, tm, ts }) {
      const z = (x - m) / s;
      return [{ label: 'Normalised score', value: round(tm + z * ts, 3) }, { label: 'z-score', value: round(z, 4) },
        { label: 'Percentile (if scores are normal)', value: round(normCdf(z) * 100, 2), fmt: 'pct' },
        { label: 'Position', value: z === 0 ? 'Exactly at the mean' : `${round(Math.abs(z), 2)} SD ${z > 0 ? 'above' : 'below'} the mean` }];
    },
    formula: 'z = (x − mean) ÷ SD;  scaled = target mean + z × target SD',
    note: 'Generic linear scaling. Official schemes (e.g. SSC, GATE) use their own published normalisation formulas.' },

  { id: 'cgpa-to-gpa-4-scale', name: 'CGPA to GPA 4.0 scale converter', type: 'calc', group: 'Grades and marks',
    desc: 'Convert a 10-point (or other) CGPA to the US 4.0 GPA scale and back, linearly and with a common letter-grade band mapping.',
    keywords: ['cgpa to gpa', '10 point to 4 point', 'gpa 4.0 scale', 'indian cgpa to us gpa', 'ms in us', 'wes gpa', 'gpa conversion', 'study abroad', 'btech cgpa'],
    inputs: [sel('dir', 'Convert', [['to4', 'CGPA → 4.0 GPA'], ['from4', '4.0 GPA → CGPA']], 'to4'), num('v', 'Value', 8.2, null, { min: 0, max: 100 }),
      num('max', 'CGPA scale maximum', 10, null, { gt: 0, max: 100 })],
    compute({ dir, v, max }) {
      if (dir === 'to4') {
        if (v > max) fail(`CGPA cannot exceed the scale maximum (${max})`);
        const band = max === 10 ? GPA4_BANDS.find(([lo]) => v >= lo) : null;
        return { rows: [{ label: 'GPA (linear, 4.0 scale)', value: round(v / max * 4, 2) }, band ? { label: 'GPA (letter-band mapping)', value: band[3], unit: `(${band[2]})` } : null,
          { label: 'Percentage of scale', value: round(v / max * 100, 2), fmt: 'pct' }],
        ...(max === 10 ? { table: { head: ['CGPA from', 'Indian grade', 'US letter', 'GPA'], rows: GPA4_BANDS.map(([a, b, c, d]) => [a, b, c, d]) } } : {}) };
      }
      if (v > 4) fail('GPA on the 4.0 scale cannot exceed 4');
      return [{ label: 'CGPA (linear)', value: round(v / 4 * max, 2), unit: `/ ${max}` }];
    },
    formula: 'Linear: GPA₄ = CGPA ÷ scale max × 4',
    note: 'Indicative only. Credential evaluators (WES etc.) convert course by course; universities may publish their own tables.' },

  { id: 'best-five-grade-points', name: 'Best five subjects percentage and grade points', type: 'calc', group: 'Grades and marks',
    desc: 'Board-exam best-of-five: percentage and average grade point of the five best subjects, optionally always keeping the language subject.',
    keywords: ['best of five', 'best 5 subjects', 'cbse best five', 'class 10 percentage', 'class 12 percentage', 'board exam gpa', 'grade point average', 'a1 a2 grade', 'cgpa class 10'],
    inputs: [area('list', 'Subjects (name, marks, max marks)', 'English, 85\nHindi, 78\nMaths, 92\nScience, 88\nSocial Science, 81\nIT, 95', 'Max marks defaults to 100'),
      { id: 'lang', label: 'Always include the first subject (language)', type: 'checkbox', value: true }],
    compute({ list, lang }) {
      const subs = lines(list, 'Subjects', 30).map((p, i) => {
        const nums = p.filter(isNum).map(Number);
        if (!nums.length || nums.length > 2) fail(`Line ${i + 1}: enter marks and optional max marks`);
        const [m, mx = 100] = nums;
        if (mx <= 0 || m < 0 || m > mx) fail(`Line ${i + 1}: marks must be between 0 and the maximum`);
        const pct = m / mx * 100;
        const [, g, gp] = bandOf(pct, 'cbse');
        return { i, name: p.filter((x) => !isNum(x)).join(' ').slice(0, 40) || `Subject ${i + 1}`, m, mx, pct, g, gp };
      });
      if (subs.length < 5) fail('Enter at least five subjects');
      const rest = subs.slice(lang ? 1 : 0).sort((a, b) => b.pct - a.pct);
      const best = lang ? [subs[0], ...rest.slice(0, 4)] : rest.slice(0, 5);
      const pick = new Set(best.map((s) => s.i));
      const avg = (k) => best.reduce((a, s) => a + s[k], 0) / 5;
      return { rows: [{ label: 'Best five percentage', value: round(avg('pct'), 2), fmt: 'pct' }, { label: 'Best five grade point average', value: round(avg('gp'), 2), unit: '/ 10' },
        { label: 'Best five total', value: round(best.reduce((a, s) => a + s.m, 0), 2), unit: `/ ${round(best.reduce((a, s) => a + s.mx, 0), 2)}` },
        { label: 'All subjects percentage', value: round(subs.reduce((a, s) => a + s.m, 0) / subs.reduce((a, s) => a + s.mx, 0) * 100, 2), fmt: 'pct' }],
      table: { head: ['Subject', 'Marks', '%', 'Grade', 'Grade point', 'Counted'], rows: subs.map((s) => [s.name, `${s.m}/${s.mx}`, round(s.pct, 2), s.g, s.gp, pick.has(s.i) ? '✓' : '']) } };
    },
    formula: 'Best five % = average of the five highest subject percentages;  GPA = average grade point of those five',
    note: 'Grades use the CBSE 9-point absolute bands (A1 ≥ 91 … E < 33). Boards set their own rules on which subjects may be counted.' },

  // ---------- Study planning (v2) ----------
  { id: 'spaced-repetition-schedule', name: 'Spaced repetition schedule', type: 'calc', group: 'Study planning',
    desc: 'Review dates for a topic from the day you first study it, using 1-3-7-14-30 day spacing or your own intervals.',
    keywords: ['spaced repetition', 'revision schedule', 'forgetting curve', 'ebbinghaus', 'review dates', '1 3 7 21', 'active recall', 'revision plan', 'neet revision', 'upsc revision'],
    inputs: [dateIn('start', 'First studied on', 'today'), { id: 'gaps', label: 'Intervals (days)', type: 'text', value: '1, 3, 7, 14, 30', maxLength: 300, required: true },
      sel('mode', 'Intervals are', [['start', 'Days after first study'], ['prev', 'Gaps after the previous review']], 'start')],
    compute({ start, gaps, mode }) {
      const g = parseList(gaps, { label: 'Intervals' });
      if (g.length > 30) fail('Use at most 30 intervals');
      if (g.some((x) => !Number.isInteger(x) || x < 1 || x > 3650)) fail('Intervals must be whole numbers of days from 1 to 3650');
      if (mode === 'start' && g.some((x, i) => i && x <= g[i - 1])) fail('Days after first study must increase (e.g. 1, 3, 7, 14, 30)');
      const s = spacedSchedule(parseDate(start, 'Start date'), g, mode === 'prev');
      if (s[s.length - 1].offset > 3650) fail('The schedule must end within 10 years');
      return { rows: [{ label: 'First review', value: longDate(s[0].date) }, { label: 'Last review', value: longDate(s[s.length - 1].date) },
        { label: 'Reviews', value: s.length, fmt: 'int' }],
      table: { head: ['Review', 'Date', 'Day', 'Days after first study'], rows: s.map((r) => [r.n, short(r.date), longDate(r.date).split(',')[0], r.offset]) } };
    },
    note: 'Expanding intervals fight the forgetting curve; test yourself (active recall) at each review rather than re-reading.' },

  { id: 'syllabus-completion-planner', name: 'Syllabus completion planner', type: 'calc', group: 'Study planning',
    desc: 'Chapters or topics per day needed to finish the syllabus by a date (keeping revision days), or your finish date at a given pace.',
    keywords: ['syllabus planner', 'chapters per day', 'topics per day', 'finish syllabus', 'study target', 'board exam plan', 'jee neet syllabus', 'upsc plan', 'portion completion'],
    inputs: [int('total', 'Total chapters / topics', 120, null, { min: 1, max: 100000 }), int('done', 'Already completed', 0, null, { min: 0, max: 100000 }),
      dateIn('start', 'Start date', 'today'), sel('mode', 'Plan by', [['date', 'Finish-by date → daily target'], ['pace', 'Daily pace → finish date']], 'date'),
      dateIn('end', 'Exam / finish-by date', plusDays(60)), num('pace', 'Topics per study day', 2, null, { min: 0.1, max: 10000, help: 'Used with Daily pace' }),
      int('rev', 'Revision days to keep before the exam', 10, 'days', { min: 0, max: 3650 }), { id: 'sun', label: 'Sundays off', type: 'checkbox', value: true }],
    compute({ total, done, start, mode, end, pace, rev, sun }) {
      if (done >= total) fail('Already completed must be less than the total');
      const left = total - done;
      const s = parseDate(start, 'Start date');
      const off = sun ? [0] : [];
      let per; let dates;
      if (mode === 'date') {
        const e = parseDate(end, 'Finish-by date');
        const last = addDays(e, -rev - 1);
        if (daysBetween(s, e) > 3650) fail('Plan at most 10 years ahead');
        if (last < s) fail('No study days left before the revision period: move the date or reduce revision days');
        dates = studyDates(s, { end: last, off });
        if (!dates.length) fail('No study days in this period');
        per = Math.ceil(left / dates.length);
      } else {
        per = pace;
        const need = Math.ceil(left / pace - 1e-9);
        if (need > 3000) fail('That pace needs more than 3000 study days; increase the pace');
        dates = studyDates(s, { count: need, off });
      }
      let cum = done;
      const plan = [];
      for (const d of dates) {
        if (cum >= total) break;
        const to = Math.min(total, mode === 'pace' ? Math.round(done + per * (plan.length + 1)) : cum + per);
        plan.push([plan.length + 1, short(d), cum + 1 > to ? '—' : cum + 1 === to ? `${to}` : `${cum + 1}–${to}`, round(to / total * 100, 1)]);
        cum = to;
      }
      const fin = parseDate(plan[plan.length - 1][1]);
      return { rows: [mode === 'date' ? { label: 'Daily target', value: per, unit: 'topics per study day', fmt: 'int' } : { label: 'Finish date', value: longDate(fin) },
        { label: 'Exact rate needed', value: round(left / dates.length, 2), unit: 'topics/day' }, { label: 'Study days used', value: plan.length, fmt: 'int' },
        mode === 'date' ? { label: 'Syllabus finished on', value: longDate(fin) } : { label: 'Ready for exam after revision', value: longDate(addDays(fin, rev + 1)) },
        mode === 'date' ? { label: 'Spare study days', value: dates.length - plan.length, fmt: 'int' } : null],
      table: { head: ['Day', 'Date', 'Topics', 'Done %'], ...tbl(plan) } };
    },
    formula: 'Daily target = ⌈remaining topics ÷ study days⌉;  study days = days from start to (exam − revision days − 1), minus days off',
    note: 'Revision days are kept free just before the exam date. Default exam date is 60 days from today.' },

  { id: 'revision-hours-by-weightage', name: 'Revision hours by weightage', type: 'calc', group: 'Study planning',
    desc: 'Split your available revision hours across subjects or chapters in proportion to exam weightage (and optional difficulty).',
    keywords: ['revision time', 'weightage', 'chapter weightage', 'marks weightage', 'study hours split', 'time allocation', 'jee chapter weightage', 'board exam revision', 'neet weightage'],
    inputs: [num('hrs', 'Total revision hours', 60, 'h', { gt: 0, max: 10000 }), int('days', 'Over how many days (optional)', 15, null, { optional: true, min: 1, max: 3650 }),
      area('list', 'Subjects (name, weightage, difficulty)', 'Physics, 30, 1.5\nChemistry, 30\nMathematics, 40, 1.2', 'Weightage in marks or %; difficulty multiplier optional (default 1)')],
    compute({ hrs, days, list }) {
      const subs = lines(list, 'Subjects', 60).map((p, i) => {
        const nums = p.filter(isNum).map(Number);
        if (!nums.length || nums.length > 2) fail(`Line ${i + 1}: enter weightage and optional difficulty`);
        const [w, d = 1] = nums;
        if (w < 0 || w > 1e6) fail(`Line ${i + 1}: weightage must be 0 or more`);
        if (d <= 0 || d > 10) fail(`Line ${i + 1}: difficulty must be more than 0 and at most 10`);
        return [p.filter((x) => !isNum(x)).join(' ').slice(0, 40) || `Subject ${i + 1}`, w, d];
      });
      const W = subs.reduce((a, [, w, d]) => a + w * d, 0);
      const tw = subs.reduce((a, [, w]) => a + w, 0);
      if (W <= 0) fail('Total weightage must be more than 0');
      const hm = (h) => `${Math.floor(h + 1e-9)} h ${Math.round((h - Math.floor(h + 1e-9)) * 60)} min`;
      const rows = subs.map(([n, w, d]) => { const h = hrs * w * d / W; return [n, round(w / tw * 100, 1), d, round(h, 2), hm(h), days ? round(h / days * 60) : '—']; });
      return { rows: rows.map((r) => ({ label: r[0], value: r[3], unit: 'h' })),
        table: { head: ['Subject', 'Weightage %', 'Difficulty', 'Hours', 'Time', 'Minutes per day'], rows } };
    },
    formula: 'Hours for a subject = total hours × (weightage × difficulty) ÷ Σ(weightage × difficulty)' },

  { id: 'book-reading-pace', name: 'Pages per day to finish a book', type: 'calc', group: 'Study planning',
    desc: 'How many pages to read each day to finish a book (or textbook) by a date, and how long that takes daily.',
    keywords: ['pages per day', 'finish book by date', 'reading goal', 'reading plan', 'book reading calculator', 'textbook reading', 'ncert reading plan', 'reading challenge'],
    inputs: [int('pages', 'Total pages', 320, null, { min: 1, max: 100000 }), int('read', 'Pages already read', 40, null, { min: 0, max: 100000 }),
      dateIn('start', 'Start date', 'today'), dateIn('end', 'Finish by', plusDays(13)), num('pph', 'Reading speed (optional)', 30, 'pages/hour', { optional: true, gt: 0, max: 1000 })],
    compute({ pages, read, start, end, pph }) {
      if (read >= pages) fail('Pages already read must be less than the total');
      const s = parseDate(start, 'Start date'); const e = parseDate(end, 'Finish-by date');
      const days = daysBetween(s, e) + 1;
      if (days < 1) fail('Finish date must be on or after the start date');
      if (days > 36600) fail('Finish date must be within 100 years');
      const left = pages - read;
      const per = Math.ceil(left / days);
      const plan = evenSplit(left, Math.min(days, left));
      let p = read;
      const rows = plan.map((n, i) => { const from = p + 1; p += n; return [i + 1, short(addDays(s, i)), `${from}–${p}`, round(p / pages * 100, 1)]; });
      return { rows: [{ label: 'Pages per day', value: per, fmt: 'int' }, { label: 'Pages left', value: left, fmt: 'int' }, { label: 'Reading days (inclusive)', value: days, fmt: 'int' },
        pph != null ? { label: 'Reading time per day', value: round(per / pph * 60), unit: 'min' } : null,
        { label: 'Exact pages per day', value: round(left / days, 2) }],
      table: { head: ['Day', 'Date', 'Pages', 'Done %'], ...tbl(rows) } };
    },
    formula: 'Pages per day = ⌈(total − read) ÷ days⌉, counting both the start and finish dates' },
];

export default [...grades, ...exams, ...attendance, ...study, ...reference, ...v2];
