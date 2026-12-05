// Word-problem solvers: motion, work, trade, ages, chain rule, mixtures, series and number theory. Logic lives in lib/math-aptitude*.js.

import { fail, round } from '../core/kit.js';
import { N, I, T, TA, S } from '../lib/inputs.js';
import { F0, F1, Frac, fnum } from '../lib/math-num.js';
import {
  hms, clockAfter, ratioText, roadMeeting, circleMeeting, workRates, workPhases, solveTrade, raceMargin, raceWithStart,
  solveAges, chainRule, replacementRatio, replacementsNeeded,
} from '../lib/math-aptitude.js';
import { hcfLcmReport, unitDigitReport, congruenceReport } from '../lib/math-aptitude-numbers.js';
import { seriesReport } from '../lib/math-aptitude-series.js';

// Topics declared for the math subject in categories.js.
const MOTION = 'Time, work, distance and clocks';
const PERCENT = 'Fractions and percentages';
const RATIO = 'Ratio, proportion and averages';
const NUMBER_THEORY = 'Number theory';
const SEQUENCES = 'Sequences and series';
const dayText = (f) => `${f.toMixed()} day${f.cmp(F1) > 0 ? 's' : ''}`;

// Marked price solver: find → [unknown, wording in messages, headline label].
const TRADE_FIND = {
  profit: ['P', 'profit', 'Profit (+) or loss (−) %'],
  mp: ['MP', 'marked price', 'Marked price'],
  disc: ['D', 'discount', 'Discount % needed'],
  markup: ['M', 'markup', 'Markup % needed (above cost)'],
  cp: ['CP', 'cost price', 'Cost price'],
};

// Chain rule: name and unit of the blank case 2 value, and the names of all five quantities.
const CHAIN_ANSWER = { m: ['Men or machines needed', 'men'], d: ['Days needed', 'days'], h: ['Hours per day needed', 'hours'], w: ['Work that can be done', 'units'] };
const CHAIN_NAMES = { m: 'Men or machines', d: 'Days', h: 'Hours per day', w: 'Work', e: 'Efficiency' };

export default [
  {
    id: 'relative-speed-meeting-calculator', name: 'Relative speed and meeting calculator', type: 'calc', group: MOTION,
    desc: 'Meeting or catch-up time and place for two movers on a road, plus meetings on a circular track.',
    keywords: ['relative speed', 'relativ speed', 'meeting point', 'overtake', 'catch up', 'two trains meet', 'towards each other', 'circular track', 'time and distance', 'ssc cgl', 'class 9 motion', 'sapeksh gati'],
    inputs: [
      S('case', 'Situation', [['toward', 'Towards each other'], ['chase', 'Same direction: B chases A'], ['circle-same', 'Circular track, same direction'], ['circle-opp', 'Circular track, opposite directions']]),
      S('units', 'Units', [['kmh', 'Distance in km, speed in km/h (time in hours)'], ['ms', 'Distance in m, speed in m/s (time in seconds)']]),
      N('va', 'Speed of A', 60, { gt: 0, max: 1e9, help: 'A is the mover who starts first (and is in front in a chase)' }),
      N('vb', 'Speed of B', 40, { gt: 0, max: 1e9 }),
      N('dist', 'Distance', 200, { min: 0, max: 1e12, help: 'Distance apart (towards each other), A’s lead (chase) or the track length (circular)' }),
      N('delay', 'B starts later by', 0, { min: 0, max: 1e9, help: 'Hours or seconds, for the two road cases; ignored on a circular track' }),
      N('window', 'Count meetings in this time', null, { optional: true, min: 0, max: 1e9, help: 'Optional, for circular tracks: hours or seconds' }),
      { id: 'start', label: 'A starts at (optional)', type: 'time', value: '', optional: true, help: 'Adds the clock time of the meeting' },
    ],
    compute({ case: kind, units, va, vb, dist, delay, window, start }) {
      const ms = units === 'ms';
      const [dUnit, sUnit, tUnit] = ms ? ['m', 'm/s', 's'] : ['km', 'km/h', 'h'];
      const secs = (t) => t * (ms ? 1 : 3600);
      const when = (t, label) => [
        { label, value: t, unit: tUnit },
        { label: 'As h:mm:ss', value: hms(secs(t)) },
        start && clockAfter(start, secs(t)) && { label: 'Clock time', value: clockAfter(start, secs(t)) },
      ];
      const speed = (v) => [
        { label: 'Relative speed', value: v, unit: sUnit },
        { label: 'Relative speed in other units', value: ms ? v * 3.6 : (v * 5) / 18, unit: ms ? 'km/h' : 'm/s' },
      ];
      if (kind.startsWith('circle')) {
        const c = circleMeeting(kind === 'circle-same', va, vb, dist, window);
        return [
          ...when(c.first, 'First meeting after'),
          ...speed(c.rel),
          { label: 'Laps run by A and B at the first meeting', value: `${fnum(c.lapsFirst[0])} and ${fnum(c.lapsFirst[1])}` },
          { label: 'Together again at the starting point after', value: c.start, unit: tUnit, hint: 'LCM of the two lap times' },
          { label: 'Laps run by A and B at that point', value: `${fnum(c.lapsStart[0])} and ${fnum(c.lapsStart[1])}` },
          c.meetings != null && { label: `Meetings in ${fnum(window)} ${tUnit}`, value: c.meetings, fmt: 'int', hint: 'not counting the start' },
        ];
      }
      const r = roadMeeting(kind === 'chase', va, vb, dist, delay);
      return [
        ...when(r.t, kind === 'chase' ? 'Time to catch up' : 'Time to meet'),
        ...speed(r.rel),
        { label: 'A has covered (meeting point from A’s start)', value: r.a, unit: dUnit },
        { label: 'B has covered', value: r.b, unit: dUnit },
        delay > 0 && { label: 'Time after B starts', value: r.t - delay, unit: tUnit },
      ];
    },
    formula: 'Towards each other: t = (D + v_B·delay) ÷ (v_A + v_B). Chase: t = (D + v_B·delay) ÷ (v_B − v_A). Circular track: first meeting t = L ÷ (v_A ± v_B); together again at the start after LCM(L/v_A, L/v_B). km/h × 5/18 = m/s.',
    note: 'Times are measured from A’s start. On a circular track both runners start together from the same point.',
  },

  {
    id: 'time-work-schedule-calculator', name: 'Time and work: leaves, late joiners and alternate days', type: 'calc', group: MOTION,
    desc: 'Days to finish when a worker leaves early, joins late or workers alternate days, with wages split by work done.',
    keywords: ['time and work', 'time & work', 'alternate days', 'leaves after', 'joins after', 'left before completion', 'work and wages', 'efficiency', 'ssc cgl', 'class 8 maths', 'samay aur kaam', 'kaam aur majdoori'],
    inputs: [
      S('scenario', 'Scenario', [['leaves', 'All start together; one leaves after d days'], ['leaves-before', 'All start together; one leaves d days before the end'], ['joins', 'The others start; one joins after d days'], ['alternate', 'Workers take turns on alternate days']]),
      N('a', 'A alone takes (days)', 10, { gt: 0, max: 1e6 }),
      N('b', 'B alone takes (days)', 15, { gt: 0, max: 1e6 }),
      N('c', 'C alone takes (days; 0 = no third worker)', 0, { min: 0, max: 1e6 }),
      S('who', 'The worker who leaves, joins late or goes first', [['0', 'A'], ['1', 'B'], ['2', 'C']]),
      N('d', 'd (days)', 2, { min: 0, max: 1e6, help: 'Days before they leave or join, or days before the end; ignored for alternate days' }),
      N('wages', 'Total wages (₹; 0 = skip)', 3000, { min: 0, max: 1e12 }),
    ],
    compute({ scenario, a, b, c, who, d, wages }) {
      const alone = c > 0 ? [a, b, c] : [a, b];
      const first = Number(who);
      if (first >= alone.length) fail('C is not in the team: enter C’s days, or choose A or B.');
      const rates = workRates(alone);
      const phases = workPhases(scenario, alone, first, d);
      const total = phases.reduce((s, p) => s.add(p.days), F0);
      const days = alone.map((_, i) => phases.reduce((s, p) => s.add(p.done[i]), F0));
      const work = days.map((t, i) => t.mul(rates[i]));
      let left = F1;
      const steps = phases.map((p, i) => {
        const done = p.done.reduce((s, t, j) => s.add(t.mul(rates[j])), F0);
        left = left.sub(done);
        return { label: `Step ${i + 1}`, value: `${p.text}, ${dayText(p.days)}: ${done.cmp(F1) === 0 ? 'all of the work' : `${done} of the work`}${left.isZero() ? ' (finished)' : `, ${left} left`}` };
      });
      return {
        rows: [
          { label: 'Total days', value: total.toNumber(), unit: 'days' },
          !total.isInt() && { label: 'As a mixed number', value: `${total.toMixed()} days` },
          { label: 'Work per day, all together', value: rates.reduce((s, r) => s.add(r), F0).toString() },
          ...steps,
        ],
        table: {
          head: ['Worker', 'Alone (days)', 'Work per day', 'Days worked', 'Work done', '% of the work', ...(wages > 0 ? ['Wage (₹)'] : [])],
          rows: alone.map((x, i) => ['ABC'[i], x, rates[i].toString(), days[i].toMixed(), work[i].toString(), work[i].mul(new Frac(100)).toNumber(), ...(wages > 0 ? [Frac.from(wages).mul(work[i]).toNumber()] : [])]),
          fmt: ['num', 'num', 'num', 'num', 'num', 'pct', 'money'],
          caption: 'Work and wages of each worker',
        },
      };
    },
    formula: 'Work per day = 1 ÷ days alone. Work done = work per day × days worked, and all the workers together complete 1 whole job. Wages are shared in the ratio of work done, not of days present.',
  },

  {
    id: 'profit-discount-marked-price-solver', name: 'Marked price, discount and profit solver', type: 'calc', group: PERCENT,
    desc: 'Solve any link between cost, marked price, discount and profit, plus a dealer’s real gain with a false weight.',
    keywords: ['marked price', 'discount and profit', 'mp cp sp', 'markup', 'false weight', 'dishonest dealer', 'profit and loss', 'ssc cgl', 'bank po', 'class 8 maths', 'labh hani', 'chhoot'],
    inputs: [
      S('find', 'Find', [['profit', 'Profit % (from markup and discount)'], ['mp', 'Marked price'], ['disc', 'Discount % needed'], ['markup', 'Markup % needed'], ['cp', 'Cost price'], ['weight', 'Real gain with a false weight']]),
      N('cp', 'Cost price (₹)', 500, { optional: true, gt: 0, max: 1e12 }),
      N('mp', 'Marked price (₹)', null, { optional: true, gt: 0, max: 1e12 }),
      N('markup', 'Markup: marked price above cost', 40, { optional: true, gt: -100, max: 1e6, unit: '%' }),
      N('disc', 'Discount on the marked price', 25, { optional: true, min: 0, lt: 100, unit: '%' }),
      N('profit', 'Profit (+) or loss (−) on cost', null, { optional: true, gt: -100, max: 1e6, unit: '%', help: 'For a false weight: the profit the dealer claims (blank = sells at cost)' }),
      N('claimed', 'False weight: units charged for', 1000, { gt: 0, max: 1e12 }),
      N('given', 'False weight: units actually given', 900, { gt: 0, max: 1e12 }),
    ],
    compute({ find, cp, mp, markup, disc, profit, claimed, given }) {
      if (find === 'weight') {
        const p = profit ?? 0;
        return [
          { label: 'Real gain (+) or loss (−)', value: ((claimed / given) * (1 + p / 100) - 1) * 100, fmt: 'pct' },
          { label: 'Gain from the false weight alone', value: (claimed / given - 1) * 100, fmt: 'pct' },
          { label: 'Profit claimed on cost', value: p, fmt: 'pct' },
          { label: 'Weight short by', value: (1 - given / claimed) * 100, fmt: 'pct' },
        ];
      }
      const [target, what, headline] = TRADE_FIND[find];
      const multiplier = (pct, sign) => (pct == null ? null : 1 + (sign * pct) / 100);
      let v = solveTrade({ CP: cp, MP: mp, M: multiplier(markup, 1), D: multiplier(disc, -1), P: multiplier(profit, 1), [target]: null });
      if (v[target] == null) fail(`Not enough information to find the ${what}. Fill in more of: cost price, marked price, markup, discount and profit.`);
      const assumed = v.CP == null && v.MP == null && v.SP == null;
      if (assumed) v = solveTrade({ ...v, CP: 100 });
      if (v.D > 1 + 1e-9) fail('No discount can do this: the marked price is too low for that profit.');
      const pct = { M: v.M && (v.M - 1) * 100, D: v.D && (1 - v.D) * 100, P: v.P && (v.P - 1) * 100 };
      const gap = (x, y) => (x != null && y != null ? x - y : null);
      const chain = [
        ['CP', 'Cost price', v.CP, 'money'], ['MP', 'Marked price', v.MP, 'money'], ['', 'Discount amount', gap(v.MP, v.SP), 'money'],
        ['SP', 'Selling price', v.SP, 'money'], ['', 'Profit (+) or loss (−) amount', gap(v.SP, v.CP), 'money'],
        ['P', 'Profit (+) or loss (−) %', pct.P, 'pct'], ['M', 'Markup % above cost', pct.M, 'pct'], ['D', 'Discount % on the marked price', pct.D, 'pct'],
      ];
      return {
        rows: [
          { label: headline, value: { CP: v.CP, MP: v.MP, ...pct }[target], fmt: target === 'CP' || target === 'MP' ? 'money' : 'pct' },
          ...chain.filter(([key, , value]) => key !== target && value != null).map(([, label, value, fmt]) => ({ label, value, fmt })),
        ],
        note: assumed ? 'No cost or price was entered, so the amounts are shown for a cost price of ₹100.' : undefined,
      };
    },
    formula: 'MP = CP × (1 + markup), SP = MP × (1 − discount) = CP × (1 + profit), so 1 + profit = (1 + markup)(1 − discount). False weight: real gain % = (claimed ÷ given × (1 + profit) − 1) × 100.',
    note: 'The value you are finding is ignored if it is filled in. Fill in whatever else you know; entries that contradict each other are reported.',
  },

  {
    id: 'races-head-start-calculator', name: 'Races and head-start calculator', type: 'calc', group: MOTION,
    desc: '“A beats B by” race problems: speed ratio, finishing gap, head start and the start for a dead heat.',
    keywords: ['races and games', 'a beats b by', 'head start', 'dead heat', 'race problems', 'speed ratio', 'beats by metres', 'ssc cgl', 'rrb ntpc', 'bank po', 'class 10 maths', 'daud'],
    inputs: [
      S('mode', 'Problem', [['distance', 'A beats B by a distance'], ['time', 'A beats B by a time'], ['start', 'B gets a head start (speeds known)']]),
      N('len', 'Race length (m)', 1000, { gt: 0, max: 1e9 }),
      N('gap', 'A beats B by', 40, { gt: 0, max: 1e9, help: 'Metres in “distance”, seconds in “time”' }),
      N('tA', 'A’s finishing time (s)', 100, { optional: true, gt: 0, max: 1e9, help: 'Needed for “time”; adds speeds and times to “distance”' }),
      N('va', 'Speed of A (m/s)', 5, { gt: 0, max: 1e9, help: 'Head-start problem only' }),
      N('vb', 'Speed of B (m/s)', 4.5, { gt: 0, max: 1e9 }),
      N('start', 'Head start given to B (m)', 50, { min: 0, max: 1e9 }),
    ],
    compute({ mode, len, gap, tA, va, vb, start }) {
      if (mode === 'start') {
        const r = raceWithStart(len, va, vb, start);
        const tie = r.winner === 'Dead heat';
        return [
          { label: 'Winner', value: r.winner },
          !tie && { label: 'Wins by (time)', value: r.by, unit: 's' },
          !tie && { label: 'Wins by (distance)', value: r.behind, unit: 'm' },
          { label: 'A finishes in', value: r.tA, unit: 's' },
          { label: 'B finishes in', value: r.tB, unit: 's' },
          { label: 'Speed ratio A : B', value: ratioText(va, vb) },
          { label: `Head start for a dead heat (${r.faster} gives it)`, value: r.give, unit: 'm' },
        ];
      }
      const r = raceMargin(mode === 'time', len, gap, tA);
      const timed = r.tB != null;
      return [
        { label: 'Speed ratio A : B', value: ratioText(len, r.bRun) },
        { label: 'B has run when A finishes', value: r.bRun, unit: 'm' },
        { label: 'A beats B by (distance)', value: len - r.bRun, unit: 'm', hint: 'the head start A must give B for a dead heat' },
        timed && { label: 'A beats B by (time)', value: r.tB - r.tA, unit: 's' },
        timed && { label: 'A finishes in', value: r.tA, unit: 's' },
        timed && { label: 'B finishes in', value: r.tB, unit: 's' },
        timed && { label: 'Speed of A', value: len / r.tA, unit: 'm/s' },
        timed && { label: 'Speed of B', value: r.bRun / r.tA, unit: 'm/s' },
      ];
    },
    formula: 'When A finishes L, B has run L − d, so speed A : speed B = L : (L − d). “Beaten by t seconds” means B’s time = A’s time + t. A start for a dead heat is L(1 − slower speed ÷ faster speed).',
  },

  {
    id: 'age-ratio-problem-solver', name: 'Age problems solver', type: 'calc', group: RATIO,
    desc: 'Present ages from ratio, sum or multiple clues given now, years ago or years later.',
    keywords: ['age problems', 'ratio of ages', 'present age', 'ages after years', 'ages years ago', 'father and son age', 'sum of ages', 'ssc cgl', 'bank po', 'class 8 equations', 'aayu prashn', 'umar ka sawal'],
    inputs: [
      S('kind', 'Clues', [['ratios', 'Two ratios of A : B at two different times'], ['sum', 'One ratio of A : B and the sum of the present ages'], ['multiples', 'A is m times B now and n times B at another time']]),
      I('a', 'First ratio, A’s part', 3, { min: 1, max: 1e6 }),
      I('b', 'First ratio, B’s part', 4, { min: 1, max: 1e6 }),
      N('t1', 'First ratio holds (years from now)', 0, { min: -150, max: 150, help: '0 = now, negative = years ago, positive = years later' }),
      I('c', 'Second ratio, A’s part (two ratios)', 4, { min: 1, max: 1e6 }),
      I('d', 'Second ratio, B’s part (two ratios)', 5, { min: 1, max: 1e6 }),
      N('t2', 'Second ratio or multiple holds (years from now)', 6, { min: -150, max: 150 }),
      N('total', 'Sum of present ages (sum clue)', 63, { gt: 0, max: 1e6 }),
      N('m', 'A is m times B now (multiples)', 3, { gt: 0, max: 1e6 }),
      N('n', 'A is n times B then (multiples)', 2, { gt: 0, max: 1e6 }),
    ],
    compute(v) {
      const { A, B, times } = solveAges(v.kind, v);
      const when = (t) => (t === 0 ? 'Now' : t > 0 ? `${t} years later` : `${-t} years ago`);
      return {
        rows: [
          { label: 'Present age of A', value: A, unit: 'years' },
          { label: 'Present age of B', value: B, unit: 'years' },
          { label: 'Age difference', value: Math.abs(A - B), unit: 'years', hint: 'the same at every time' },
        ],
        table: { head: ['When', 'Age of A', 'Age of B', 'Ratio A : B'], rows: times.map((t) => [when(t), round(A + t, 9), round(B + t, 9), ratioText(A + t, B + t)]), caption: 'Check against the clues' },
      };
    },
    formula: 'A ratio a : b at time t means b(A + t) = a(B + t). Two such clues, or one clue and A + B = total, give two linear equations in A and B. Ratios a : b now and c : d after x years give k = x(c − d) ÷ (ad − bc), A = ak, B = bk.',
  },

  {
    id: 'chain-rule-calculator', name: 'Chain rule calculator (men, days, hours)', type: 'calc', group: RATIO,
    desc: 'Solve men, days, hours and work (chain rule) problems for the one value you leave blank.',
    keywords: ['chain rule', 'men days hours', 'work and wages', 'm1d1h1', 'machines and days', 'compound proportion', 'efficiency', 'inverse proportion', 'rrb ntpc', 'ssc cgl', 'class 8 variation', 'shrinkhala niyam'],
    inputs: [
      N('m1', 'Case 1: men or machines', 15, { gt: 0, max: 1e9 }),
      N('d1', 'Case 1: days', 28, { gt: 0, max: 1e9 }),
      N('h1', 'Case 1: hours per day', 8, { gt: 0, max: 1e9 }),
      N('w1', 'Case 1: work', 1, { gt: 0, max: 1e9, help: 'Any unit, such as 1 job, 20 m of trench or 500 pages' }),
      N('e1', 'Case 1: efficiency', 1, { gt: 0, max: 1e9 }),
      N('m2', 'Case 2: men or machines', null, { optional: true, gt: 0, max: 1e9, help: 'Leave exactly one of the four case 2 boxes empty: that is the answer' }),
      N('d2', 'Case 2: days', 20, { optional: true, gt: 0, max: 1e9 }),
      N('h2', 'Case 2: hours per day', 7, { optional: true, gt: 0, max: 1e9 }),
      N('w2', 'Case 2: work', 1, { optional: true, gt: 0, max: 1e9 }),
      N('e2', 'Case 2: efficiency', 1, { gt: 0, max: 1e9 }),
    ],
    compute(v) {
      const c1 = { m: v.m1, d: v.d1, h: v.h1, w: v.w1, e: v.e1 };
      const c2 = { m: v.m2, d: v.d2, h: v.h2, w: v.w2, e: v.e2 };
      const { key, value } = chainRule(c1, c2);
      c2[key] = value;
      const effort = (c) => c.m * c.d * c.h * c.e;
      const relation = (k) => (k === key ? 'To find' : k === 'w' || key === 'w' ? 'Direct' : 'Inverse');
      const [label, unit] = CHAIN_ANSWER[key];
      const whole = Math.ceil(round(value, 9));
      return {
        rows: [
          { label, value, unit },
          key === 'm' && whole !== round(value, 9) && { label: 'Whole men or machines needed', value: whole, fmt: 'int' },
          { label: 'Man-days: case 1 and case 2', value: `${fnum(c1.m * c1.d)} and ${fnum(c2.m * c2.d)}` },
          { label: 'Man-hours: case 1 and case 2', value: `${fnum(c1.m * c1.d * c1.h)} and ${fnum(c2.m * c2.d * c2.h)}` },
          { label: 'Proportion used', value: `${fnum(effort(c1))} ÷ ${fnum(c1.w)} = ${fnum(effort(c2))} ÷ ${fnum(c2.w)}`, hint: 'men × days × hours × efficiency ÷ work is the same in both cases' },
        ],
        table: { head: ['Quantity', 'Case 1', 'Case 2', 'Relation to the answer'], rows: Object.keys(CHAIN_NAMES).map((k) => [CHAIN_NAMES[k], c1[k], c2[k], relation(k)]), caption: 'Work ∝ men × days × hours × efficiency' },
      };
    },
    formula: '(M₁ × D₁ × H₁ × E₁) ÷ W₁ = (M₂ × D₂ × H₂ × E₂) ÷ W₂, because work is proportional to men × days × hours per day × efficiency. More workers, hours or efficiency need fewer days (inverse); more work needs more of each (direct).',
  },

  {
    id: 'mixture-replacement-calculator', name: 'Mixture replacement calculator', type: 'calc', group: RATIO,
    desc: 'Pure liquid left after repeated replacement, or the replacements needed for a target strength.',
    keywords: ['replacement of liquid', 'milk and water', 'repeated dilution', 'mixture and alligation', 'mixture and allegation', 'vessel replacement', 'ssc cgl', 'cat', 'bank po', 'placement aptitude', 'mishran', 'doodh pani'],
    inputs: [
      S('mode', 'Find', [['result', 'Pure liquid left after n replacements'], ['needed', 'Replacements needed for a target strength']]),
      N('q', 'Liquid in the vessel (litres)', 40, { gt: 0, max: 1e12 }),
      N('x', 'Drawn off and replaced each time (litres)', 4, { gt: 0, max: 1e12 }),
      I('n', 'Number of replacements', 3, { min: 1, max: 1000 }),
      N('target', 'Target: pure liquid down to (%)', 50, { gt: 0, lt: 100 }),
    ],
    compute({ mode, q, x, n, target }) {
      if (x > q) fail('The amount replaced each time cannot be more than the vessel holds.');
      const times = mode === 'needed' ? replacementsNeeded(q, x, target / 100) : n;
      const at = (k) => (1 - x / q) ** k;
      const ratio = replacementRatio(q, x, times);
      return {
        rows: [
          mode === 'needed' && { label: 'Replacements needed', value: times, fmt: 'int', hint: `fewest that bring the pure liquid down to ${fnum(target)}% or less` },
          { label: mode === 'needed' ? 'Pure liquid left then' : 'Pure liquid left', value: q * at(times), unit: 'litres' },
          { label: 'Other liquid in the vessel', value: q - q * at(times), unit: 'litres' },
          { label: 'Pure fraction', value: at(times) * 100, fmt: 'pct' },
          ratio && { label: 'Ratio pure : other', value: ratio },
        ],
        table: times > 100 ? undefined : {
          head: ['After replacement', 'Pure liquid (litres)', 'Other liquid (litres)', 'Pure fraction'],
          rows: Array.from({ length: times + 1 }, (_, k) => [k, q * at(k), q - q * at(k), at(k) * 100]),
          fmt: ['int', 'num', 'num', 'pct'],
          caption: 'After each replacement',
        },
      };
    },
    formula: 'Pure liquid left = Q(1 − x/Q)ⁿ for a vessel of Q litres with x litres drawn off and replaced n times. Replacements for a target fraction f: n = ln f ÷ ln(1 − x/Q), rounded up.',
  },

  {
    id: 'hcf-lcm-word-problem-solver', name: 'HCF and LCM word problem solver', type: 'calc', group: NUMBER_THEORY,
    desc: 'HCF and LCM word problems: divisor or number with given remainders, bells together, largest tile.',
    keywords: ['hcf lcm word problems', 'greatest number remainders', 'least number leaves remainder', 'bells tolling together', 'largest square tile', 'chinese remainder', 'class 6 maths', 'ssc cgl', 'cat', 'rrb ntpc', 'mahattam samapavartak', 'laghuttam'],
    inputs: [
      S('problem', 'Problem', [['greatest', 'Greatest number that divides these numbers leaving given remainders'], ['least', 'Least number that leaves given remainders on dividing by these numbers'], ['events', 'Events repeating together (bells, lights): when together again'], ['tile', 'Largest square tile for a floor']]),
      T('nums', 'Numbers', '1657, 2037', { maxLength: 100, help: '2 to 6 whole numbers, separated by commas (for events: the intervals)' }),
      T('rems', 'Remainders (optional)', '6, 5', { required: false, maxLength: 100, help: 'One remainder for all, or one per number. Blank: the same unknown remainder (greatest) or none (least)' }),
      I('floorL', 'Floor length (tile problem)', 1872, { min: 1, max: 1e12, help: 'Use one unit for both, such as cm' }),
      I('floorB', 'Floor breadth (tile problem)', 1320, { min: 1, max: 1e12 }),
    ],
    compute: ({ problem, nums, rems, floorL, floorB }) => hcfLcmReport(problem, nums, rems, floorL, floorB),
    formula: 'Greatest divisor leaving remainders r: HCF of (number − remainder); with one unknown common remainder: HCF of the differences. Least number: LCM − k when every divisor − remainder = k, LCM + r when every remainder = r. Events together: LCM. Largest square tile: HCF of the two sides.',
  },

  {
    id: 'number-series-solver', name: 'Number series solver', type: 'calc', group: SEQUENCES,
    desc: 'Finds the rule in a number or letter series, shows differences, predicts next terms and can spot the wrong term.',
    keywords: ['number series', 'series completion', 'missing number', 'next number in series', 'wrong number series', 'pattern finder', 'letter series', 'alphabet series', 'ibps po', 'ssc cgl', 'shreni', 'agli sankhya'],
    inputs: [
      T('series', 'Series', '2, 6, 12, 20, 30', { maxLength: 200, placeholder: '2, 6, 12, 20, 30  or  A, C, F, J', help: '3 to 20 numbers (fractions such as 1/2 are fine) or single letters A–Z' }),
      S('mode', 'Find', [['rule', 'The rule and the next terms'], ['wrong', 'The wrong term']]),
      I('count', 'Next terms to predict', 3, { min: 1, max: 10 }),
    ],
    compute: ({ series, mode, count }) => seriesReport(series, mode, count),
    formula: 'Tests, in order: constant difference, constant ratio, constant 2nd to 4th differences (n², n³, triangular numbers), ×r + c, sum of the previous two, a changing multiplier, consecutive primes, and two interleaved series. Letters count A = 1 … Z = 26 and wrap round. Wrong term: the one change that makes the rest follow a rule.',
    note: 'A finite series fits many rules. The tool shows the simplest fit and flags ambiguity, so a question’s answer key may follow a different rule.',
  },

  {
    id: 'unit-digit-cyclicity-calculator', name: 'Unit digit and cyclicity calculator', type: 'calc', group: NUMBER_THEORY,
    desc: 'Unit digit and last two digits of powers, products or sums of powers, with each base’s cycle.',
    keywords: ['unit digit', 'units digit', 'last digit', 'last two digits', 'cyclicity', 'power cycle', 'ssc cgl', 'nda', 'cat', 'bank po', 'ikai ka ank', 'unit place'],
    inputs: [
      T('terms', 'Terms', '7^123, 13^45, 8^22', { maxLength: 400, help: '1 to 6 powers like 7^123 (exponent up to 10^18), separated by commas; a plain number means exponent 1' }),
      S('combine', 'Combine the terms by', [['product', 'Multiplying them'], ['sum', 'Adding them']]),
    ],
    compute: ({ terms, combine }) => unitDigitReport(terms, combine),
    formula: 'The unit digit of aᵇ repeats with period 1 (0, 1, 5, 6), 2 (4, 9) or 4 (2, 3, 7, 8). Take b mod the cycle length (0 means the last digit of the cycle). Last two digits: modular exponentiation mod 100. A product or sum has the unit digit of the product or sum of the unit digits.',
  },

  {
    id: 'linear-congruence-crt', name: 'Linear congruences, CRT and linear Diophantine equations', type: 'calc', group: NUMBER_THEORY,
    desc: 'Solve ax ≡ b (mod m), systems of congruences by the Chinese remainder theorem, and ax + by = c in integers.',
    keywords: ['chinese remainder theorem', 'crt', 'linear congruence', 'diophantine equation', 'diaphantine equation', 'ax+by=c', 'solve congruence', 'extended euclid', 'number theory', 'simultaneous congruences', 'msc mathematics', 'csir net'],
    inputs: [
      S('mode', 'Solve', [['crt', 'System of congruences (Chinese remainder theorem)'], ['linear', 'ax ≡ b (mod m)'], ['diophantine', 'ax + by = c in integers']]),
      I('a', 'a (linear and Diophantine)', 3, { min: -1e15, max: 1e15 }),
      I('b', 'b (linear and Diophantine)', 4, { min: -1e15, max: 1e15 }),
      I('m', 'Modulus m (linear)', 7, { min: 1, max: 1e15 }),
      I('c', 'c (Diophantine)', 14, { min: -1e15, max: 1e15 }),
      TA('system', 'Congruences (system)', '2 3\n3 5\n2 7', { maxLength: 500, help: 'One per line as “remainder modulus”: x ≡ 2 (mod 3) is written 2 3. Up to 10 lines' }),
      I('tmax', 'Sample solutions for t = −T … T (Diophantine)', 5, { min: 0, max: 50 }),
    ],
    compute: ({ mode, a, b, m, c, system, tmax }) => congruenceReport(mode, { a, b, m, c, system, tmax }),
    formula: 'ax ≡ b (mod m) is solvable iff g = gcd(a, m) divides b, with g solutions modulo m. A system is merged two congruences at a time; x ≡ r₁ (mod m₁) and x ≡ r₂ (mod m₂) are compatible iff gcd(m₁, m₂) divides r₁ − r₂, and the result has modulus lcm(m₁, m₂). ax + by = c is solvable iff gcd(a, b) divides c, with x = x₀ + (b/g)t and y = y₀ − (a/g)t.',
  },
];
