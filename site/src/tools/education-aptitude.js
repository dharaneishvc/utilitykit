import { fail, round, mean, parseDate, longDate } from '../core/kit.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import {
  POINTS, SEAT_MAX, parseMoves, walk, endDirection, bearing, handTimes, clockReading, paintedCubes,
  wordRank, nthWord, arrangementsText, pairs, knockout, gridCounts, seatingWays,
} from '../lib/education-aptitude.js';
import { parseAnswers, parseResponses, parseQuestionList, scoreSheet, ageEligibility } from '../lib/education-exams.js';
import { ymd, ymdText } from '../lib/datetime-careers.js';

const REASONING = 'Aptitude and reasoning';
const SCORING = 'Exam scoring';
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
// Exact digits when a count is beyond what a number can hold.
const big = (v) => (typeof v === 'bigint' && v > SAFE ? String(v) : Number(v));
const count = (label, v, hint) => {
  const value = big(v);
  return { label, value, fmt: 'int', hint: typeof value === 'string' ? `${value.length} digits` : hint };
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const CHECK = 'Check the current rule.';

export default [
  {
    id: 'direction-sense-calculator', name: 'Direction sense calculator', type: 'calc', group: REASONING,
    desc: 'Distance and direction from the start after walks with left or right turns, with a step-by-step path table.',
    keywords: ['direction sense test', 'direction test reasoning', 'how far from starting point', 'left right turn problems', 'north east south west', 'shortest distance walked', 'ssc cgl reasoning', 'ibps po reasoning', 'bank exam reasoning', 'disha gyan', 'dishabodh', 'direction sence test'],
    inputs: [
      S('mode', 'Moves are written as', [['turns', 'Turns: F, L, R or B, then a distance'], ['compass', 'Compass points: N, NE, E … then a distance']]),
      S('start', 'Facing at the start (turns mode)', [['N', 'North'], ['E', 'East'], ['S', 'South'], ['W', 'West']]),
      TA('moves', 'Moves, one per line', 'F 10\nR 5\nR 4\nL 3', {
        maxLength: 2000, help: 'Turns mode: F = straight on, L = turn left, R = turn right, B = turn back, then walk the distance. Example: R 5. Up to 50 moves; ";" can separate moves on one line.',
      }),
    ],
    compute({ mode, start, moves }) {
      const compass = mode === 'compass';
      const w = walk(parseMoves(moves, compass), compass ? null : POINTS.indexOf(start));
      const where = endDirection(w.x, w.y);
      return {
        rows: [
          { label: 'Distance from the start', value: round(Math.hypot(w.x, w.y), 4) },
          { label: 'Direction from the start', value: where || 'Back at the starting point', hint: where ? `bearing ${round(bearing(w.x, w.y), 2)}° clockwise from North` : undefined },
          { label: 'Facing now', value: w.facing },
          { label: 'Net east (+) or west (−)', value: round(w.x, 4) },
          { label: 'Net north (+) or south (−)', value: round(w.y, 4) },
          { label: 'Total distance walked', value: round(w.total, 4) },
        ],
        table: { head: ['Step', 'Move', 'East (x)', 'North (y)', 'Facing'], rows: w.path },
      };
    },
    formula: 'Each turn rotates the heading by 90° (left −90°, right +90°, back 180°) and the walk is added as an (east, north) step.\nDistance = √(east² + north²). The end point is North-East, South-West and so on by the signs of its north and east distances.',
    note: 'Compass mode also takes diagonal moves (NE, SE, SW, NW); a diagonal walk of d covers d ÷ √2 in each direction.',
  },
  {
    id: 'clock-hands-time-finder', name: 'Clock hands time finder', type: 'calc', group: REASONING,
    desc: 'Times when the clock hands overlap, make a right angle, a straight line or any angle you choose.',
    keywords: ['clock angle problem', 'when do hands overlap', 'hands of a clock at right angle', 'time when angle between hands', 'minute hand hour hand', 'angle between hands of clock', 'ghadi ki suiyan', 'clock reasoning', 'ssc cgl clock', 'bank exam clock questions', 'class 10 clock'],
    inputs: [
      S('angle', 'Angle between the hands', [['0', '0° (hands overlap)'], ['90', '90° (right angle)'], ['180', '180° (straight line)'], ['custom', 'Custom angle']], '90'),
      N('custom', 'Custom angle', 30, { unit: '°', min: 0, max: 180, help: 'Used when the angle above is "Custom angle".' }),
      I('from', 'From hour (0 means 12 o’clock)', 0, { min: 0, max: 11, help: 'The window starts at this hour and stops before the "up to" hour.' }),
      I('to', 'Up to hour', 12, { min: 1, max: 12 }),
    ],
    compute({ angle, custom, from, to }) {
      if (to <= from) fail('"Up to hour" must be after "From hour"');
      const all = handTimes(angle === 'custom' ? custom : Number(angle));
      const inWindow = all.filter((n) => n >= from * 660 && n < to * 660).map(clockReading);
      return {
        rows: [
          { label: 'Times in this window', value: inWindow.length, fmt: 'int' },
          { label: 'Times in 12 hours', value: all.length, fmt: 'int' },
          { label: 'Times in 24 hours', value: 2 * all.length, fmt: 'int' },
          { label: 'Each pattern repeats every', value: '65 5/11 minutes (720/11)' },
        ],
        table: inWindow.length ? { head: ['Hour', 'Time (hh:mm:ss)', 'Minutes past the hour'], rows: inWindow.map((r) => [String(r.hour || 12), r.time, r.minutes]) } : undefined,
      };
    },
    formula: 'At H hours M minutes the hour hand is at 30H + M/2 degrees and the minute hand at 6M, so the angle between them is |30H − 5.5M|.\nSolving 5.5M = 30H ± θ (+ 360 if needed) gives M = (60H ± 2θ) ÷ 11. The hands overlap 11 times and make a right angle 22 times in 12 hours.',
    note: 'Hours are on the 12-hour dial. The window includes its first hour at :00 and excludes its last.',
  },
  {
    id: 'painted-cube-counts', name: 'Painted cube counts', type: 'calc', group: REASONING,
    desc: 'Small cubes with 0, 1, 2 or 3 painted faces after cutting a painted cube or cuboid, plus the cuts needed.',
    keywords: ['painted cube problem', 'cube cut into small cubes', 'faces painted cube', 'cuboid cut into cubes', 'number of cuts cube', 'ghan reasoning', 'cube painting reasoning', 'ssc cgl cubes', 'bank exam cube and dice', 'class 8 mensuration cube'],
    inputs: [
      I('l', 'Length (small cubes)', 4, { min: 1, max: 20 }),
      I('b', 'Breadth (small cubes)', 4, { min: 1, max: 20 }),
      I('h', 'Height (small cubes)', 4, { min: 1, max: 20 }),
      ...['top', 'bottom', 'front', 'back', 'left', 'right'].map((face) => C(face, `${face[0].toUpperCase()}${face.slice(1)} face painted`, true)),
    ],
    compute({ l, b, h, ...faces }) {
      const c = paintedCubes(l, b, h, Object.keys(faces).filter((f) => faces[f]));
      const many = c[4] + c[5] + c[6];
      return [
        ...[3, 2, 1, 0].map((k) => ({ label: `Cubes with ${plural(k, 'painted face')}`, value: c[k], fmt: 'int' })),
        ...(many ? [{ label: 'Cubes with 4 or more painted faces', value: many, fmt: 'int' }] : []),
        { label: 'Small cubes in all', value: l * b * h, fmt: 'int' },
        { label: 'Cuts to separate every small cube', value: l + b + h - 3, fmt: 'int', hint: 'without rearranging the pieces' },
      ];
    },
    formula: 'Every small cube is checked, so any set of painted faces works. With all six faces painted and every side at least 2 cubes long:\n3 faces = 8 (corners)\n2 faces = 4[(l − 2) + (b − 2) + (h − 2)] (edges)\n1 face = 2[(l − 2)(b − 2) + (b − 2)(h − 2) + (h − 2)(l − 2)] (face centres)\n0 faces = (l − 2)(b − 2)(h − 2) (inside)\nFor an n-cube these are 8, 12(n − 2), 6(n − 2)² and (n − 2)³. Cuts = (l − 1) + (b − 1) + (h − 1).',
    note: 'A block only 1 cube thick has cubes with more than 3 painted faces; they are counted in their own row.',
  },
  {
    id: 'dictionary-rank-of-word-calculator', name: 'Rank of a word in dictionary order', type: 'calc', group: REASONING,
    desc: 'Rank of a word among all arrangements of its letters in dictionary order, or the nth word, with working.',
    keywords: ['rank of a word', 'dictionary order', 'alphabetical order of letters', 'arrangements of letters', 'word rank permutation', 'rank of word in dictionary', 'shabdkosh kram', 'cat quant permutations', 'bank exam permutations', 'class 11 permutations', 'placement aptitude'],
    inputs: [
      T('word', 'Word (letters A–Z)', 'BANK', { maxLength: 15, placeholder: 'BANK', help: 'Up to 15 letters; repeated letters are handled.' }),
      S('mode', 'Find', [['rank', 'Rank of the word'], ['nth', 'The nth word']]),
      I('n', 'n (for the nth word)', 25, { min: 1, max: 1e13 }),
    ],
    compute({ word, mode, n }) {
      const w = word.trim().toUpperCase();
      if (!/^[A-Z]{1,15}$/.test(w)) fail('Word: use 1 to 15 letters A–Z, with no spaces');
      const first = [...w].sort().join('');
      const last = [...first].reverse().join('');
      const ends = [{ label: 'First word in dictionary order', value: first }, { label: 'Last word in dictionary order', value: last }];
      if (mode === 'nth') {
        const r = nthWord(w, BigInt(n));
        return {
          rows: [{ label: `Word number ${n}`, value: r.word }, count('Total distinct arrangements', r.total, arrangementsText(w)), ...ends],
          table: { head: ['Position', 'Letter chosen', 'Words skipped', 'Place in the rest'], rows: r.steps.map((s) => [s.position, s.letter, big(s.skipped), big(s.within)]) },
        };
      }
      const r = wordRank(w);
      return {
        rows: [count(`Rank of ${w}`, r.rank), count('Total distinct arrangements', r.total, arrangementsText(w)), ...ends],
        table: {
          head: ['Position', 'Letter', 'Smaller letters still unused', 'Arrangements before it'],
          rows: r.steps.map((s) => [s.position, s.letter, s.smaller.join(', ') || '—', big(s.count)]),
        },
      };
    },
    formula: 'Rank = 1 + the arrangements that come before the word. At each position, for every unused letter smaller than the word’s letter, count the arrangements of the remaining letters: (remaining)! ÷ (repeats)!.\nThe nth word is found the opposite way, choosing the smallest letter whose block still contains n.',
  },
  {
    id: 'counting-puzzles-calculator', name: 'Counting puzzles calculator', type: 'calc', group: REASONING,
    desc: 'Handshakes, league and knockout matches, grid rectangles and seating arrangements with together or apart rules.',
    keywords: ['handshakes problem', 'round robin matches', 'knockout tournament matches', 'rectangles in a grid', 'squares in a chessboard', 'seating arrangement count', 'circular arrangement', 'together and apart', 'class 11 permutations', 'ssc cgl permutation combination', 'cat counting problems'],
    inputs: [
      S('puzzle', 'Puzzle', [
        ['handshakes', 'Handshakes among n people'], ['league', 'League matches (all play all)'], ['knockout', 'Knockout matches and byes'],
        ['grid', 'Rectangles and squares in a grid'], ['row', 'Seating in a row'], ['circle', 'Seating around a round table'],
      ]),
      I('n', 'n: people, teams or grid columns', 10, { min: 1, max: 10000 }),
      I('m', 'm: grid rows (grid puzzle)', 5, { min: 1, max: 1000 }),
      I('k', 'k: people who must sit together or apart', 2, { min: 2, max: 10000 }),
      S('cond', 'Seating condition', [['none', 'No condition'], ['together', 'k particular people sit together'], ['apart', 'k particular people do not all sit together'], ['alternate', 'Boys and girls sit alternately']]),
      I('boys', 'Boys (alternate seating)', 5, { min: 0, max: SEAT_MAX }),
      I('girls', 'Girls (alternate seating)', 5, { min: 0, max: SEAT_MAX }),
    ],
    compute({ puzzle, n, m, k, cond, boys, girls }) {
      const work = (value) => ({ label: 'Working', value });
      if (puzzle === 'handshakes') return [count('Handshakes', pairs(n)), work(`n(n − 1) ÷ 2 = ${n} × ${n - 1} ÷ 2`)];
      if (puzzle === 'league') {
        return [
          count('League matches (each pair plays once)', pairs(n)), count('Double league (home and away)', n * (n - 1)),
          count('Rounds in a round-robin schedule', n < 2 ? 0 : n % 2 ? n : n - 1), work(`n(n − 1) ÷ 2 = ${n} × ${n - 1} ÷ 2`),
        ];
      }
      if (puzzle === 'knockout') {
        const t = knockout(n);
        return [
          count('Matches in all', t.matches), count('Rounds', t.rounds), count('Byes in round 1', t.byes), count('Matches in round 1', t.firstRound),
          count('Draw size (next power of 2)', t.draw), work(`Every match knocks out one team: n − 1 = ${t.matches}. Rounds = ⌈log₂ ${n}⌉ = ${t.rounds}; byes = 2^${t.rounds} − ${n} = ${t.byes}`),
        ];
      }
      if (puzzle === 'grid') {
        const g = gridCounts(m, n);
        return [
          count('Rectangles (squares included)', g.rectangles), count('Squares', g.squares), count('Rectangles that are not squares', g.rectangles - g.squares),
          work(`Rectangles = C(${m} + 1, 2) × C(${n} + 1, 2) = ${pairs(m + 1)} × ${pairs(n + 1)}; squares = Σ (${m} − i)(${n} − i) for i = 0 to ${Math.min(m, n) - 1}`),
        ];
      }
      const circle = puzzle === 'circle';
      const s = seatingWays({ circle, cond, n, k, boys, girls });
      const place = circle ? 'around a table' : 'in a row';
      const label = {
        none: `Ways to seat ${n} people ${place}`,
        together: `Ways to seat ${n} people ${place} with ${k} particular people together`,
        apart: `Ways to seat ${n} people ${place} with ${k} particular people not all together`,
        alternate: `Ways to seat ${boys} boys and ${girls} girls alternately ${place}`,
      }[cond];
      return [count(label, s.ways), work(s.working)];
    },
    formula: 'Handshakes and league matches: n(n − 1) ÷ 2 (a double league has n(n − 1)). Knockout: n − 1 matches, ⌈log₂ n⌉ rounds, 2^rounds − n byes.\nGrid of m × n squares: rectangles C(m + 1, 2) × C(n + 1, 2), squares Σ (m − i)(n − i).\nRow: n!; around a table: (n − 1)!. k together: treat them as one person, then k! inside. Apart = all − together.\nAlternate boys and girls: a row needs b = g (2 × b! × g!) or |b − g| = 1 (b! × g!); a table needs b = g ((b − 1)! × g!).',
    note: 'Seating counts use at most 100 people. For "alternate" the total is boys + girls, so n is ignored. Large results show every digit.',
  },
  {
    id: 'gate-score-normalisation-calculator', name: 'GATE score and normalised marks calculator', type: 'calc', group: SCORING,
    desc: 'GATE score from marks and session-normalised marks for multi-session papers, using the published formulas.',
    keywords: ['gate score calculator', 'gate normalisation formula', 'gate marks to score', 'normalised marks gate', 'multi session paper normalization', 'gate qualifying marks', 'mtech admission gate score', 'psu recruitment gate score', 'gate score kaise nikale', 'gate cse score', 'gate ece score'],
    inputs: [
      S('mode', 'Calculate', [['score', 'GATE score from marks'], ['norm', 'Normalise session marks, then find the score']]),
      N('m', 'Your marks, M', 52.4, { min: 0, max: 1000, help: 'Used for "GATE score from marks".' }),
      N('mq', 'Qualifying marks of the paper (general), M_q', 28, { min: 0, max: 1000, help: 'Announced for each paper and year.' }),
      N('mt', 'Average marks of the top 0.1% (top 10 if fewer than 10,000 appeared), M̄_t', 80, { min: 0, max: 1000, help: 'Announced for each paper and year.' }),
      N('sq', 'Score at the qualifying marks, S_q', 350, { gt: 0, max: 10000, help: `As printed in the brochure. ${CHECK}` }),
      N('st', 'Score at the top average, S_t', 900, { gt: 0, max: 10000, help: `As printed in the brochure. ${CHECK}` }),
      N('mij', 'Your marks in your session, M_ij', 48, { min: 0, max: 1000, help: 'Used for "Normalise session marks".' }),
      N('mgt', 'Normalisation: top 0.1% average over all sessions, M_gt', 80, { min: 0, max: 1000 }),
      N('mgq', 'Normalisation: mean + SD over all sessions, M_gq', 32, { min: 0, max: 1000 }),
      N('mti', 'Normalisation: top 0.1% average in your session, M_ti', 78, { min: 0, max: 1000 }),
      N('miq', 'Normalisation: mean + SD in your session, M_iq', 30, { min: 0, max: 1000 }),
    ],
    compute({ mode, m, mq, mt, sq, st, mij, mgt, mgq, mti, miq }) {
      if (mt <= mq) fail('The top-0.1% average must be more than the qualifying marks');
      if (st <= sq) fail('S_t must be more than S_q');
      const norm = mode === 'norm';
      if (norm && mti <= miq) fail('The session’s top-0.1% average must be more than its mean + SD');
      const marks = norm ? ((mgt - mgq) / (mti - miq)) * (mij - miq) + mgq : m;
      const score = sq + ((st - sq) * (marks - mq)) / (mt - mq);
      const rows = [
        ...(norm ? [{ label: 'Normalised marks', value: round(marks, 2), hint: `(${mgt} − ${mgq}) ÷ (${mti} − ${miq}) × (${mij} − ${miq}) + ${mgq}` }] : []),
        { label: 'GATE score', value: Math.round(score), fmt: 'int' },
        { label: 'Score before rounding', value: round(score, 1), fmt: 1 },
        { label: 'Qualifies (general category)?', value: marks >= mq ? `Yes: ${round(marks, 2)} is at least ${mq}` : `No: ${round(marks, 2)} is below ${mq}` },
        { label: 'Working', value: `${sq} + (${st} − ${sq}) × (${round(marks, 2)} − ${mq}) ÷ (${mt} − ${mq})` },
      ];
      return { rows, note: marks < mq ? 'Below the qualifying marks no GATE score is issued; the score shown only extends the formula.' : undefined };
    },
    formula: 'GATE score = S_q + (S_t − S_q) × (M − M_q) ÷ (M̄_t − M_q)\nNormalised marks M̂ = (M_gt − M_gq) ÷ (M_ti − M_iq) × (M_ij − M_iq) + M_gq, where M_gq and M_iq are mean + standard deviation, used for papers held in several sessions.',
    note: 'Unofficial estimate. M_q, M̄_t and the session statistics are announced for each paper and year, and S_q and S_t are set by the organising institute, so type the current values. The official scorecard is final.',
  },
  {
    id: 'mcq-answer-key-scorer', name: 'MCQ answer key scorer', type: 'calc', group: SCORING,
    desc: 'Compare responses with an answer key for marks, wrong questions and accuracy, or score a whole class.',
    keywords: ['answer key checker', 'omr checker', 'mcq marks calculator', 'jee main answer key marks', 'neet answer key marks', 'response sheet calculator', 'mock test checker', 'uttar kunji', 'ssc cgl answer key', 'ibps answer key', 'class test marks teacher'],
    inputs: [
      TA('key', 'Answer key', 'B C A D A C B D A B', { maxLength: 2000, help: 'Letters or digits as "A B C D", "ABCD" or "1A 2C 3B". Single-correct questions only, up to 200.' }),
      TA('responses', 'Responses, one student per line', 'Asha: B C A D A C B D A B\nRavi: B C A A A - B D C B\nMeena: A C A D B C B D A -', {
        help: 'Optional "name: answers". Use the character below for unattempted questions. A numbered line like "1A 3C" leaves the missing numbers unattempted.',
      }),
      N('plus', 'Marks for a correct answer', 4, { gt: 0, max: 1000 }),
      N('minus', 'Marks lost for a wrong answer', 1, { min: 0, max: 1000 }),
      T('blank', 'Character for unattempted', '-', { maxLength: 1 }),
      T('dropped', 'Dropped or bonus questions (optional)', '', { required: false, maxLength: 200, placeholder: '5, 9-11', help: 'Question numbers credited as correct to everyone.' }),
    ],
    compute({ key, responses, plus, minus, blank, dropped }) {
      const mark = blank.trim().toUpperCase();
      if ([...mark].length !== 1 || /[\s,;]/.test(mark)) fail('Unattempted character: type one character, such as -');
      const keyed = parseAnswers(key, { label: 'Answer key' }).list;
      const gap = keyed.indexOf(null);
      if (gap >= 0) fail(`Answer key: question ${gap + 1} has no answer`);
      if (keyed.includes(mark)) fail(`"${mark}" is also an answer in the key: choose another character for unattempted questions`);
      const credited = parseQuestionList(dropped, keyed.length, 'Dropped questions');
      const sheets = parseResponses(responses, keyed.length, mark).map((s) => ({ ...s, ...scoreSheet(keyed, s.answers, { dropped: credited, plus, minus }) }));
      const out = keyed.length * plus;
      const list = (qs) => qs.join(', ') || 'None';
      const pct = (s) => round(s.percent, 2);
      if (sheets.length === 1) {
        const [s] = sheets;
        return {
          rows: [
            { label: 'Net marks', value: s.marks, unit: `/ ${round(out, 2)}` },
            { label: 'Percentage', value: pct(s), fmt: 'pct' },
            { label: 'Correct', value: s.correct, fmt: 'int' },
            { label: 'Wrong', value: s.wrong.length, fmt: 'int' },
            { label: 'Unattempted', value: s.blank.length, fmt: 'int' },
            s.accuracy == null ? { label: 'Accuracy (of attempted)', value: '—' } : { label: 'Accuracy (of attempted)', value: round(s.accuracy, 2), fmt: 'pct' },
            { label: 'Wrong questions to review', value: list(s.wrong) },
            { label: 'Unattempted questions', value: list(s.blank) },
          ],
          table: {
            head: ['Question', 'Key', 'Response', 'Result'],
            rows: keyed.map((right, i) => [i + 1, right, s.answers[i] ?? '—', credited.has(i + 1) ? 'Credited (dropped)' : s.answers[i] === right ? 'Correct' : s.answers[i] == null ? 'Unattempted' : 'Wrong']),
          },
        };
      }
      const top = Math.max(...sheets.map((s) => s.marks));
      return {
        rows: [
          { label: 'Class average', value: round(mean(sheets.map((s) => s.marks)), 2), unit: `/ ${round(out, 2)}` },
          { label: 'Average percentage', value: round(mean(sheets.map((s) => s.percent)), 2), fmt: 'pct' },
          { label: 'Students', value: sheets.length, fmt: 'int' },
          { label: 'Topper', value: `${sheets.filter((s) => s.marks === top).map((s) => s.name).join(', ')} (${top})` },
          { label: 'Lowest marks', value: Math.min(...sheets.map((s) => s.marks)) },
        ],
        table: {
          head: ['Student', 'Correct', 'Wrong', 'Unattempted', 'Marks', '%', 'Wrong questions'],
          rows: sheets.map((s) => [s.name, s.correct, s.wrong.length, s.blank.length, s.marks, pct(s), list(s.wrong)]),
        },
      };
    },
    formula: 'Each response is compared with the key question by question.\nMarks = correct × marks per correct − wrong × marks lost per wrong; unattempted questions score 0. Dropped questions count as correct for everyone.',
    note: 'The marking scheme is whatever you type: use the current one from your exam’s notice. Single-correct questions only; schemes with partial marks for multiple-correct questions differ by exam and year.',
  },
  {
    id: 'exam-age-eligibility-calculator', name: 'Exam age eligibility calculator', type: 'calc', group: SCORING,
    desc: 'Check age against an exam\'s limits on the cut-off date, with relaxation and the eligible birth-date window.',
    keywords: ['age limit calculator', 'age eligibility', 'age relaxation', 'age as on date', 'upsc age limit', 'ssc age calculator', 'bank exam age limit', 'rrb age limit', 'aayu seema', 'nda age eligibility', 'state psc age limit'],
    inputs: [
      { id: 'dob', label: 'Date of birth', type: 'date', value: '2001-03-15' },
      { id: 'cutoff', label: 'Age as on (cut-off date)', type: 'date', value: '2027-01-01' },
      I('minAge', 'Minimum age', 21, { unit: 'years', min: 0, max: 60, help: `From the notification. ${CHECK}` }),
      I('maxAge', 'Upper age limit', 30, { unit: 'years', min: 1, max: 70, help: `From the notification. ${CHECK}` }),
      I('relax', 'Age relaxation for you', 0, { unit: 'years', min: 0, max: 20, help: `Category or service relaxation from the notification. ${CHECK}` }),
      S('upper', 'The upper limit means', [['below', 'Must not have attained that age'], ['upto', 'Must not be older than that (completed years)']]),
    ],
    compute({ dob, cutoff, minAge, maxAge, relax, upper }) {
      const born = parseDate(dob, 'Date of birth');
      const asOn = parseDate(cutoff, 'Age as on');
      if (born > asOn) fail('Date of birth must be on or before the cut-off date');
      const strict = upper === 'below';
      const top = maxAge + relax;
      if (minAge >= top + (strict ? 0 : 1)) fail('The minimum age must be below the upper age limit');
      const a = ageEligibility({ dob: born, cutoff: asOn, minAge, maxAge, relax, strict });
      const rule = strict ? `at least ${minAge} and not yet ${top} years old` : `at least ${minAge} and at most ${top} completed years`;
      const left = a.tooOld
        ? { label: 'Over the upper limit by', value: ymdText(ymd(a.crossesMax, asOn)) }
        : a.tooYoung
          ? { label: 'Time until the minimum age', value: ymdText(ymd(asOn, a.reachesMin)) }
          : { label: 'Time left before the upper limit', value: ymdText(ymd(asOn, a.crossesMax)) };
      return [
        { label: 'Eligible on the cut-off date?', value: a.tooYoung ? 'No: below the minimum age' : a.tooOld ? 'No: above the upper age limit' : 'Yes: within the age limits', hint: rule },
        { label: 'Age on the cut-off date', value: ymdText(a.age) },
        { label: 'Earliest eligible date of birth', value: longDate(a.earliestBirth) },
        { label: 'Latest eligible date of birth', value: longDate(a.latestBirth) },
        { label: 'You qualify for cut-off dates from', value: longDate(a.reachesMin) },
        { label: 'Last cut-off date you still qualify', value: longDate(a.lastCutoff) },
        left,
      ];
    },
    formula: 'Upper limit = upper age + relaxation. "Must not have attained": eligible while cut-off < date of birth + limit years.\n"Must not be older than": eligible while cut-off < date of birth + (limit + 1) years.\nMinimum: cut-off ≥ date of birth + minimum age. A person reaches an age on the same day and month of the birth year (29 February → 28 February).',
    note: 'Date arithmetic only. Each notification states its own cut-off date, wording and relaxations, so check the official notice.',
  },
];
