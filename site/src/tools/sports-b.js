// Sports and games, second pack: trekking time, aerobic field tests and training load. The arithmetic lives in lib/sports-b-*.js.

import { round } from '../core/kit.js';
import { N, I, TA, C, S } from '../lib/inputs.js';
import { MAX_LEGS, hike, parseLegs, hm, arrival } from '../lib/sports-b-hiking.js';
import { MILE_KM, harvard, queens, rockport, beepSpeed, beep, credible } from '../lib/sports-b-fitness.js';
import { MAX_LINES, MAX_DAY, MONOTONY_FLAG, monitor, acwrBand } from '../lib/sports-b-load.js';

// Topics declared for the sports subject in categories.js.
const RUNNING = 'Running and trekking';
const FITNESS = 'Fitness testing and training load';

const DESCENT = [['none', 'No correction'], ['gentle', 'Gentle slopes, 5° to 12°'], ['steep', 'Steep slopes, over 12°']];

const trekking = [
  {
    id: 'hiking-time-calculator', name: 'Hiking and trekking time', type: 'calc', group: RUNNING,
    desc: 'Walking time for a hike or trek from distance, ascent and descent using Naismith’s rule, Langmuir’s correction and Tobler’s function.',
    keywords: ['hiking time calculator', 'naismith rule', 'trek time calculator', 'tobler hiking function', 'walking time uphill', 'how long will the trek take', 'trekking pace', 'langmuir correction', 'mountain walk time', 'trek ka time kitna lagega', 'ascent descent hiking time', 'scout hike planner'],
    inputs: [
      N('dist', 'Distance', 12, { unit: 'km', min: 0.1, max: 500 }),
      N('up', 'Total ascent', 800, { unit: 'm', min: 0, max: 10000 }),
      N('down', 'Total descent', 800, { unit: 'm', min: 0, max: 10000 }),
      N('pace', 'Flat walking speed', 5, { unit: 'km/h', min: 2, max: 8, help: 'Naismith’s rule assumes 5 km/h' }),
      S('descent', 'Slope of the descents (Langmuir)', DESCENT, 'gentle'),
      N('rest', 'Extra time for rests', 15, { unit: '%', min: 0, max: 100, help: 'Added to the walking time' }),
      C('offPath', 'Off the path (open ground): Tobler speed × 0.6'),
      { id: 'start', label: 'Start time (optional)', type: 'time', value: '07:00', optional: true },
      TA('legs', 'Legs for a leg-by-leg Tobler estimate (optional)', '', { required: false, rows: 4, maxLength: 2000, placeholder: '4, 350, 20\n3.5, 0, 300', help: `One leg per line: distance km, ascent m, descent m (up to ${MAX_LEGS} legs). The totals of the legs then replace the distance, ascent and descent above` }),
    ],
    compute(v) {
      const r = hike({ ...v, legs: parseLegs(v.legs) });
      const { totals: t, parts } = r;
      const total = r.moving + r.rests;
      return {
        rows: [
          { label: 'Walking time (Naismith with Langmuir)', value: hm(r.moving), hint: v.descent === 'none' ? 'No correction for the descent' : `Langmuir ${r.correction < 0 ? 'saves' : 'adds'} ${Math.round(Math.abs(r.correction) * 60)} min for ${t.down} m of ${v.descent} descent` },
          { label: 'Naismith time', value: hm(r.plain), hint: `${t.dist} km ÷ ${v.pace} km/h + ${t.up} m ÷ 600 m per hour` },
          { label: 'Tobler time', value: hm(r.tobler), hint: `${round(t.dist / r.tobler, 1)} km/h on average${v.offPath ? ', off the path' : ''}` },
          { label: 'Average speed', value: t.dist / r.moving, unit: 'km/h', fmt: 1, hint: 'Distance ÷ walking time (Naismith with Langmuir)' },
          { label: 'Time with rests', value: hm(total), hint: `${hm(r.rests)} of rests at ${v.rest}% of the walking time` },
          v.start ? { label: 'Arrival time', value: arrival(v.start, total), hint: `Starting at ${v.start}` } : null,
          parts ? { label: 'Totals from your legs', value: `${parts.length} ${parts.length > 1 ? 'legs' : 'leg'}, ${t.dist} km`, hint: `Ascent ${t.up} m, descent ${t.down} m` } : null,
        ],
        table: parts ? {
          head: ['Leg', 'Distance (km)', 'Ascent (m)', 'Descent (m)', 'Slope (%)', 'Tobler speed (km/h)', 'Time'],
          rows: [
            ...parts.map((p, i) => [i + 1, p.dist, p.up, p.down, round(p.slope * 100, 1), round(p.speed, 2), hm(p.hours)]),
            ['Total', t.dist, t.up, t.down, round((t.up - t.down) / (10 * t.dist), 1), round(t.dist / r.tobler, 2), hm(r.tobler)],
          ],
          caption: 'Tobler estimate by leg',
        } : undefined,
      };
    },
    formula: 'Naismith (1892): hours = distance ÷ pace + ascent ÷ 600, with the distance in km, the pace in km/h and the ascent in m\nLangmuir: − 10 min for every 300 m of descent on gentle slopes (5° to 12°), + 10 min for every 300 m on steeper slopes\nTobler: speed = 6 · e^(−3.5 · |S + 0.05|) km/h with S = rise ÷ run, multiplied by pace ÷ 5 for your own pace and by 0.6 off the path. A leg has S = (ascent − descent) ÷ (1000 × distance); a route given only by its totals is split into a climbing and a descending part in proportion to the ascent and descent\nRests = rest % × walking time (Naismith with Langmuir)',
    note: 'Estimate for fit walkers in fair conditions. Altitude, load, weather and trail surface add time, so keep a daylight margin and never plan a trek on this estimate alone.',
  },
];

const PROTOCOL = {
  harvard: 'Protocol: step up and down a bench (50.8 cm or 20 in for men, 41 to 46 cm for women) 30 times a minute for 5 minutes, or until you cannot keep the rhythm for 15 seconds. Then sit and count the pulse for 30 seconds at 1 to 1½, 2 to 2½ and 3 to 3½ minutes.',
  queens: 'Protocol: step on a 41.3 cm (16¼ in) bench for 3 minutes at 24 steps a minute (men) or 22 (women), in an up-up-down-down count. Stop, count the pulse for 15 seconds starting 5 seconds later, and multiply by 4.',
  rockport: 'Protocol: walk 1 mile (1.609 km) on a flat course as fast as you can without jogging, and take the heart rate at once at the end. The equation was built on adults aged 30 to 69.',
  beep: 'Protocol: run 20 m shuttles in time with the beeps. Level 1 is 8.5 km/h and each level adds 0.5 km/h. Enter the last level you completed, not the level at which you stopped.',
};

const vo2 = (label, value, hint) => ({ label, value: round(credible(value), 2), unit: 'mL/kg/min', fmt: 1, hint });

const ESTIMATE = {
  harvard(v) {
    const h = harvard(v);
    return [
      { label: 'Physical fitness index (long form)', value: h.long, fmt: 1, hint: `${h.rating}: 100 × ${v.dur} s ÷ (2 × ${v.p1 + v.p2 + v.p3} beats)` },
      { label: 'Short form index', value: h.short, fmt: 1, hint: `${h.shortRating}: 100 × ${v.dur} s ÷ (5.5 × ${v.p1} beats)` },
      { label: 'Rating (long form)', value: h.rating, hint: 'Below 55 poor, 55–64 low average, 65–79 high average, 80–89 good, 90 and above excellent' },
    ];
  },
  queens: ({ sex, hr }) => [vo2('VO₂max (Queens College step test)', queens(sex, hr), `${sex === 'male' ? '111.33 − 0.42' : '65.81 − 0.1847'} × ${hr} bpm`)],
  rockport: (v) => [
    vo2('VO₂max (Rockport walk test)', rockport(v), `Mile in ${v.walk} min, heart rate ${v.hr} bpm at the end`),
    { label: 'Walking speed', value: (60 * MILE_KM) / v.walk, unit: 'km/h', fmt: 1 },
  ],
  beep: ({ level, age }) => [
    vo2('VO₂max (20 m shuttle run)', beep({ level, age }), age < 20 ? 'Léger equation for ages 8 to 19' : 'Léger equation for adults'),
    { label: 'Final speed', value: beepSpeed(level), unit: 'km/h', fmt: 1, hint: '8.5 km/h at level 1, plus 0.5 km/h for each level after it' },
  ],
};

const fitness = [
  {
    id: 'step-test-aerobic-fitness', name: 'Step test, Rockport walk and beep test', type: 'calc', group: FITNESS,
    desc: 'Harvard step test index with rating, and VO₂max from the Queens College step test, Rockport walk and 20 m beep test.',
    keywords: ['harvard step test calculator', 'physical fitness index', 'queens college step test', 'rockport walk test', 'beep test vo2max', '20m shuttle run', 'bleep test calculator', 'vo2 max estimate', 'class 12 physical education practical', 'aerobic fitness test', 'step test pulse', 'b.p.ed practical'],
    inputs: [
      S('mode', 'Test', [['harvard', 'Harvard step test'], ['queens', 'Queens College step test'], ['rockport', 'Rockport 1-mile walk'], ['beep', '20 m shuttle (beep) test']]),
      S('sex', 'Sex (Queens College, Rockport)', [['male', 'Male'], ['female', 'Female']]),
      I('age', 'Age (Rockport, beep test)', 20, { unit: 'years', min: 8, max: 90 }),
      N('wt', 'Body weight (Rockport)', 65, { unit: 'kg', min: 20, max: 200 }),
      N('dur', 'Harvard: time stepped', 300, { unit: 's', min: 0, max: 300, help: '300 s when the whole 5 minutes were completed' }),
      I('p1', 'Harvard: pulse 1 to 1½ min after', 60, { unit: 'beats in 30 s', min: 10, max: 120 }),
      I('p2', 'Harvard: pulse 2 to 2½ min after', 54, { unit: 'beats in 30 s', min: 10, max: 120 }),
      I('p3', 'Harvard: pulse 3 to 3½ min after', 48, { unit: 'beats in 30 s', min: 10, max: 120 }),
      I('hr', 'Queens College, Rockport: heart rate', 150, { unit: 'bpm', min: 40, max: 240, help: 'Queens College: the 15-second count × 4. Rockport: the rate at the end of the walk' }),
      N('walk', 'Rockport: time for the mile', 14.5, { unit: 'min', min: 5, max: 40 }),
      I('level', 'Beep test: last level completed', 9, { min: 1, max: 21, help: 'The level, not the shuttle count' }),
    ],
    compute(v) {
      return { rows: ESTIMATE[v.mode](v), note: PROTOCOL[v.mode] };
    },
    formula: 'Harvard: index (long form) = 100 × time stepped (s) ÷ (2 × (P₁ + P₂ + P₃)); short form = 100 × time ÷ (5.5 × P₁), where P₁, P₂ and P₃ are the pulse counts in 30 s at 1–1½, 2–2½ and 3–3½ min of recovery. Rating (Brouha): below 55 poor, 55–64 low average, 65–79 high average, 80–89 good, 90 and above excellent\nQueens College (McArdle 1972): VO₂max = 111.33 − 0.42 × HR for men, 65.81 − 0.1847 × HR for women, with HR the 15-second count × 4\nRockport (Kline 1987): VO₂max = 132.853 − 0.0769 × weight (lb) − 0.3877 × age + 6.315 × (1 for men, 0 for women) − 3.2649 × time (min) − 0.1565 × HR\n20 m shuttle run (Léger): speed = 8 + 0.5 × level (km/h); ages 8–19: VO₂max = 31.025 + 3.238 × speed − 3.248 × age + 0.1536 × age × speed; adults: 5.857 × speed − 19.458',
    note: 'Field-test estimates, accurate to about ±10–15%: follow the protocol (step height, cadence, pulse timing) exactly. For study and training, not a medical test: stop if you feel unwell. Authors differ on the Harvard rating cut-offs, so quote the scale your syllabus uses.',
  },
];

// Five weeks of an athlete's sessions: day, RPE, minutes.
const SAMPLE_LOG = [
  '1, 5, 60', '2, 6, 45', '4, 7, 60', '4, 3, 30', '5, 4, 40', '6, 6, 75',
  '8, 5, 60', '9, 6, 50', '11, 7, 60', '12, 5, 45', '13, 6, 80', '13, 3, 30',
  '15, 6, 60', '16, 7, 50', '18, 7, 65', '19, 5, 45', '20, 7, 80',
  '22, 6, 55', '23, 7, 50', '25, 7, 60', '26, 5, 40', '27, 7, 75', '27, 3, 30',
  '29, 6, 60', '30, 7, 55', '32, 8, 60', '33, 5, 45', '34, 7, 100',
].join('\n');

const training = [
  {
    id: 'training-load-monitoring', name: 'Training load, monotony, strain and ACWR', type: 'calc', group: FITNESS,
    desc: 'Session-RPE load, weekly load, monotony, strain and the acute:chronic workload ratio (ACWR) from a training log.',
    keywords: ['training load calculator', 'acute chronic workload ratio', 'acwr calculator', 'session rpe', 'srpe load', 'training monotony', 'training strain', 'workload monitoring athletes', 'injury risk workload', 'ewma workload', 'sports science calculator', 'load management'],
    inputs: [
      TA('log', 'Training log', SAMPLE_LOG, { rows: 10, maxLength: 6000, help: `One session per line: day, RPE (0 to 10), minutes. Days are numbered from 1; a day without a line is a rest day and sessions on one day add up. End the log on a rest day with a line such as 36, 0, 1. Up to ${MAX_LINES} lines and day ${MAX_DAY}` }),
      I('acute', 'Acute window', 7, { unit: 'days', min: 3, max: 14 }),
      I('chronic', 'Chronic window', 28, { unit: 'days', min: 14, max: 60 }),
      S('method', 'Averages', [['rolling', 'Rolling average'], ['ewma', 'Exponentially weighted (EWMA)']]),
    ],
    compute({ log, acute, chronic, method }) {
      const { days, last, week, change } = monitor(log, { acute, chronic, method });
      const day = last.day;
      const none = (x, dp) => (x == null ? '—' : round(x, dp));
      return {
        rows: [
          last.acwr == null
            ? { label: `ACWR (day ${day})`, value: 'Not available', hint: last.chronic == null ? `The log covers ${day} days and the chronic window needs ${chronic}` : 'The chronic load is 0' }
            : { label: `ACWR (day ${day})`, value: round(last.acwr, 2), fmt: 2, hint: `${acwrBand(last.acwr)}: acute ${round(last.acute, 1)} ÷ chronic ${round(last.chronic, 1)}, ${method === 'ewma' ? 'EWMA' : 'rolling average'}` },
          { label: `Load, days ${day - 6} to ${day}`, value: round(week.total, 1), unit: 'AU', hint: 'Sum of the last 7 daily loads (RPE × minutes)' },
          { label: 'Monotony', value: none(week.monotony, 2), fmt: 2, hint: week.monotony == null ? 'All 7 days have the same load, so there is no monotony to report' : `Mean ÷ SD of the 7 daily loads${week.monotony > MONOTONY_FLAG ? `: above ${MONOTONY_FLAG}, so the week varied little` : ''}` },
          { label: 'Strain', value: none(week.strain, 0), fmt: 'int', hint: 'Weekly load × monotony' },
          { label: 'Change on the week before', value: none(change, 1), fmt: 'pct', hint: change != null ? 'Load of the last 7 days against the 7 before' : day < 14 ? 'Needs 14 days of log' : 'The week before had no load' },
        ],
        table: {
          head: ['Day', 'Load (AU)', `Acute (${acute} d)`, `Chronic (${chronic} d)`, 'ACWR'],
          rows: days.map((d) => [d.day, round(d.load, 1), none(d.acute, 1), none(d.chronic, 1), none(d.acwr, 2)]),
          fmt: ['int', 1, 1, 1, 2],
          caption: 'Load by day (AU = RPE × minutes)',
        },
      };
    },
    formula: 'Session load = RPE × minutes (the session-RPE method); a day’s load is the sum of its sessions and a day with no session counts as 0\nRolling average: acute = mean daily load of the last 7 days, chronic = mean of the last 28 days (the windows you set); ACWR = acute ÷ chronic\nEWMA: E(t) = λ × load(t) + (1 − λ) × E(t − 1), λ = 2 ÷ (N + 1), started from the first day’s load, with N the acute or the chronic window\nWeekly load = sum of the last 7 daily loads; monotony = mean ÷ sample standard deviation (n − 1) of those 7 loads; strain = weekly load × monotony\nZones: ACWR below 0.8 low, 0.8–1.3 sweet spot, 1.3–1.5 caution, above 1.5 high; a monotony above 2.0 is flagged',
    note: 'A monitoring aid, not an injury predictor: the ACWR zones are debated in the literature, including how rolling and EWMA averages compare. Read them with how the athlete feels, and with a coach or physio. The ratio needs a full chronic window of days.',
  },
];

export default [...trekking, ...fitness, ...training];
