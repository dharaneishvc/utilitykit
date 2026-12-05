// Sports and games: cricket, tournaments and rankings, ground sizes, running and trekking, fitness testing.
// The arithmetic lives in lib/sports-*.js; the definitions here stay declarative.

import { fail, round, sum, mean } from '../core/kit.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import { plural, parseOvers, oversText, runRate, runsAtRate, verdict, batting, runsForAverage, bowling } from '../lib/sports-cricket.js';
import { parseMatches, totals, nrrOf, nrrRows, signed, maxConceded, maxChaseBalls } from '../lib/sports-nrr.js';
import { parseResults, standings, expectedScore, parseGames, performanceRating } from '../lib/sports-rankings.js';
import { teamList, shuffled, leagueMatches, knockoutPlan, knockoutPairs, roundRobin, dealGroups, combinationPlan } from '../lib/sports-fixtures.js';
import { GROUND_HEAD, GROUND_ROWS } from '../lib/sports-grounds.js';
import { MILE_KM, VDOT_RANGE, oxygenCost, vdot, equivalentSeconds, paceSecondsPerKm, parseClock, formatClock } from '../lib/sports-vdot.js';

// Topics declared for the sports category in categories.js.
const CRICKET = 'Cricket';
const RANKINGS = 'Tournaments and rankings';
const GROUNDS = 'Grounds and equipment';
const RUNNING = 'Running and trekking';

const STEADY_RATES = [6, 8, 10, 12, 14];

// Race distances in metres, for the picker and for the equivalent times.
const RACES = [['1500 m', 1500], ['1 mile', 1609.344], ['3 km', 3000], ['5 km', 5000], ['10 km', 10000], ['15 km', 15000], ['10 miles', 16093.44], ['Half marathon', 21097.5], ['Marathon', 42195]];
const SHOWN = ['1500 m', '1 mile', '3 km', '5 km', '10 km', 'Half marathon', 'Marathon'];

// One row of the training-pace table; several paces make a range (fastest first). The 400 m column is the time for one lap at that pace.
const paceRow = (name, intensity, ...paces) => {
  const joined = (list, f) => [...new Set(list.map((p) => f(p)))].join('–');
  return [name, intensity, joined(paces, formatClock), joined(paces, (p) => formatClock(p * MILE_KM)), joined([...paces].reverse(), (p) => (3600 / p).toFixed(1)), joined(paces, (p) => formatClock(p * 0.4))];
};

const knockoutOutput = (teams) => {
  const p = knockoutPlan(teams.length);
  const half = p.size / 4;
  const side = (h) => `${plural(h.teams, 'team')}, ${plural(h.byes, 'bye')}`;
  return {
    rows: [
      { label: 'Matches', value: p.matches, fmt: 'int', hint: `${plural(teams.length, 'team')}: every match knocks out one team (n − 1)` },
      { label: 'Byes', value: p.byes, fmt: 'int', hint: `${p.size} − ${teams.length}` },
      { label: 'Rounds', value: p.rounds, fmt: 'int' },
      { label: 'Matches by round', value: p.perRound.join(', ') },
      { label: 'Matches in round 1', value: p.perRound[0], fmt: 'int', hint: `${teams.length} − ${p.size / 2}` },
      teams.length > 2 && { label: 'Upper half', value: side(p.upper) },
      teams.length > 2 && { label: 'Lower half', value: side(p.lower) },
    ],
    table: {
      head: ['Half', 'Tie', 'Team 1', 'Team 2'],
      rows: knockoutPairs(teams).map(([a, b], i) => [p.size === 2 ? 'Final' : i < half ? 'Upper' : 'Lower', i + 1, a, b ?? 'Bye: straight to round 2']),
      fmt: ['num', 'int'],
      caption: 'Round 1 pairings (byes at the foot of the upper half and the head of the lower half)',
    },
  };
};

const leagueOutput = (teams, double) => {
  const n = teams.length;
  const rounds = roundRobin(teams, double);
  const odd = n % 2 === 1;
  return {
    rows: [
      { label: 'Matches', value: leagueMatches(n, double), fmt: 'int', hint: `${n} × ${n - 1} ÷ 2${double ? ' × 2 (home and away)' : ''}` },
      { label: 'Rounds', value: rounds.length, fmt: 'int', hint: odd ? 'One team rests in every round' : undefined },
      { label: 'Matches in each round', value: Math.floor(n / 2), fmt: 'int' },
      { label: 'Matches for each team', value: (n - 1) * (double ? 2 : 1), fmt: 'int' },
    ],
    table: {
      head: ['Round', 'Matches', ...(odd ? ['Rests'] : [])],
      rows: rounds.map(({ pairs, rest }, i) => [i + 1, pairs.map(([a, b]) => `${a} v ${b}`).join('; '), ...(odd ? [rest] : [])]),
      fmt: ['int'],
      caption: double ? 'Circle method; the second half repeats the pairs with home and away swapped' : 'Circle method schedule',
    },
  };
};

const comboOutput = (teams, groups, qualify, double) => {
  const plan = combinationPlan(teams.length, groups, qualify, double);
  const dealt = dealGroups(teams, groups);
  return {
    rows: [
      { label: 'Total matches', value: plan.total, fmt: 'int', hint: 'League matches plus knockout matches' },
      { label: 'League matches in all groups', value: plan.groupMatches, fmt: 'int' },
      { label: 'League matches in each group', value: plan.perGroup.join(', ') },
      { label: 'Teams qualifying', value: plan.qualifiers, fmt: 'int', hint: `${qualify} from each of ${groups} groups` },
      { label: 'Knockout matches', value: plan.knockout.matches, fmt: 'int', hint: `${plural(plan.knockout.rounds, 'round')}, ${plural(plan.knockout.byes, 'bye')}` },
    ],
    table: {
      head: ['Group', 'Teams', 'Size', 'League matches'],
      rows: dealt.map((members, i) => [`Group ${String.fromCharCode(65 + i)}`, members.join(', '), members.length, plan.perGroup[i]]),
      fmt: ['num', 'num', 'int', 'int'],
      caption: 'Teams dealt to the groups in turn',
    },
  };
};

export default [
  {
    id: 'cricket-run-rate-calculator', name: 'Cricket run rate and required rate', type: 'calc', group: CRICKET,
    desc: 'Current and required run rate, runs per over needed and projected total for T20, ODI or club innings, using overs like 9.2.',
    keywords: ['run rate calculator', 'required run rate', 'rrr calculator', 'crr', 'cricket run rate', 'runs per over', 'overs to balls', 'target chase calculator', 't20 run rate', 'odi run rate', 'ipl run rate', 'run rate kaise nikale'],
    inputs: [
      I('total', 'Overs in the innings', 20, { unit: 'overs', min: 1, max: 100, help: '10 for T10, 20 for T20, 50 for ODI' }),
      I('runs', 'Runs scored', 78, { unit: 'runs', min: 0, max: 2000 }),
      T('overs', 'Overs bowled', '9.2', { maxLength: 10, help: 'Cricket notation: 9.2 is 9 overs and 2 balls (the ball part is 0 to 5)' }),
      I('wkts', 'Wickets down', 3, { optional: true, min: 0, max: 10 }),
      I('target', 'Target (runs to win)', 165, { optional: true, min: 1, max: 2000, help: 'First-innings total + 1. Leave blank when not chasing' }),
    ],
    compute({ total, runs, overs, wkts, target }) {
      const quota = total * 6;
      const balls = parseOvers(overs, 'Overs bowled');
      if (!balls) fail('Overs bowled: enter at least one ball (for example 0.1) to get a run rate');
      if (balls > quota) fail(`Overs bowled: ${oversText(balls)} is more than the ${total} overs of the innings`);
      const left = quota - balls;
      const done = !left || wkts === 10;
      const need = target == null ? 0 : Math.max(0, target - runs);
      const chasing = need > 0 && !done;
      const projected = Math.floor((runs * quota) / balls);
      const crr = runRate(runs, balls);
      const rows = [
        { label: 'Current run rate', value: crr, unit: 'runs per over', fmt: 2, hint: `${runs} runs in ${oversText(balls)} overs` },
        chasing && { label: 'Required run rate', value: runRate(need, left), unit: 'runs per over', fmt: 2, hint: `${need} runs from ${left} balls` },
        chasing && { label: 'Runs needed', value: need, fmt: 'int' },
        chasing && { label: 'Required minus current rate', value: runRate(need, left) - crr, fmt: 2, hint: 'Above 0: score faster than so far' },
        chasing && { label: 'Runs needed per ball', value: need / left, fmt: 3 },
        chasing && { label: 'Boundaries needed', value: `${Math.ceil(need / 4)} fours or ${Math.ceil(need / 6)} sixes`, hint: 'If every run came in boundaries' },
        target != null && !chasing && { label: 'Against the target', value: runs >= target ? 'Target reached' : verdict(runs, target) },
        { label: 'Balls bowled', value: balls, fmt: 'int' },
        done ? { label: 'Innings', value: wkts === 10 ? 'All out' : 'Completed' } : { label: 'Balls left', value: left, fmt: 'int' },
        !done && { label: 'Overs left', value: oversText(left), hint: 'Overs and balls, like 10.4' },
        wkts != null && { label: 'Wickets in hand', value: 10 - wkts, fmt: 'int' },
        !done && { label: 'Projected total at the current rate', value: projected, fmt: 'int', hint: target == null ? undefined : `At this rate: ${verdict(projected, target)}` },
      ];
      if (done) return rows;
      return {
        rows,
        table: {
          head: ['Runs per over from now', 'Runs added', 'Final total', ...(target == null ? [] : ['Result'])],
          rows: STEADY_RATES.map((rate) => {
            const added = runsAtRate(rate, left);
            return [rate, added, runs + added, ...(target == null ? [] : [verdict(runs + added, target)])];
          }),
          fmt: ['int', 'int', 'int'],
          caption: 'Rest of the innings at a steady rate (whole runs)',
        },
      };
    },
    formula: 'Balls = 6 × whole overs + extra balls (9.2 = 56 balls)\nCurrent run rate = runs × 6 ÷ balls bowled\nRequired run rate = (target − runs) × 6 ÷ balls left\nProjected total = runs × (6 × innings overs) ÷ balls bowled, in whole runs',
    note: 'The target is the first-innings total plus one. Rain-shortened targets (DLS) are not worked out: enter the revised target and overs yourself.',
  },

  {
    id: 'net-run-rate-calculator', name: 'Net run rate (NRR) calculator', type: 'calc', group: CRICKET,
    desc: 'Net run rate from match results with the all-out rule, plus the runs or overs needed in the next match to reach a target NRR.',
    keywords: ['net run rate', 'nrr calculator', 'nrr kaise nikale', 'nrr formula', 'ipl points table nrr', 'qualification scenario', 'all out overs rule', 'world cup nrr', 't20 nrr', 'run rate difference', 'how to calculate nrr', 'points table tie break'],
    inputs: [
      TA('matches', 'Matches', '176, 20, 170, 19.2\n120, 16.3ao, 125, 20\n198, 20, 150, 18ao', { rows: 6, maxLength: 3000, help: 'One match per line: runs scored, overs faced, runs conceded, overs bowled. Write ao after the overs of an all-out innings (16.3ao); 176/6 style scores also work' }),
      I('quota', 'Overs in a full innings', 20, { unit: 'overs', min: 1, max: 100 }),
      N('target', 'Target NRR', 1, { optional: true, min: -10, max: 10, help: 'Adds the scenarios below' }),
      I('s', 'Your score if you bat first next', 180, { optional: true, min: 0, max: 2000, unit: 'runs' }),
      I('chase', 'Target you will chase next', 165, { optional: true, min: 1, max: 2000, unit: 'runs' }),
    ],
    compute({ matches, quota, target, s, chase }) {
      const ms = parseMatches(matches, quota);
      const t = totals(ms);
      const nrr = nrrOf(t);
      const rows = [
        { label: 'Net run rate', value: signed(nrr), hint: 'Run rate for minus run rate against' },
        { label: 'Run rate for', value: runRate(t.rf, t.bf), unit: 'runs per over', fmt: 3, hint: `${t.rf} runs in ${oversText(t.bf)} overs` },
        { label: 'Run rate against', value: runRate(t.ra, t.bb), unit: 'runs per over', fmt: 3, hint: `${t.ra} runs in ${oversText(t.bb)} overs` },
        { label: 'Matches counted', value: ms.length, fmt: 'int' },
      ];
      if (target != null) {
        rows.push({ label: 'Target NRR', value: signed(target), hint: nrr >= target ? 'Already at or above the target' : `${signed(target - nrr)} more needed` });
        if (s != null) {
          const most = maxConceded(t, quota, s, target);
          rows.push({
            label: `Bat first and score ${s}`,
            value: most < 0 ? 'Not possible' : most >= s - 1 ? 'Any win is enough' : `Restrict them to ${plural(most, 'run')} or fewer`,
            hint: most < 0 ? 'Even a 0-run opposition leaves the NRR short' : most >= s - 1 ? 'Even a one-run win reaches the target' : `A win by ${s - most} runs or more`,
          });
        }
        if (chase != null) {
          const balls = maxChaseBalls(t, quota, chase, target);
          const any = balls >= quota * 6;
          const hopeless = balls < Math.ceil(chase / 6);
          rows.push({
            label: `Chase ${chase}`,
            value: any ? 'Any chase inside the quota is enough' : hopeless ? 'Not possible' : `Finish within ${oversText(balls)} overs`,
            hint: any ? undefined : hopeless ? 'Not even a six off every ball is quick enough' : `${balls} balls or fewer`,
          });
        }
      }
      return { rows, table: { head: ['Match', 'Run rate for', 'Run rate against', 'Match NRR', 'NRR so far'], rows: nrrRows(ms), fmt: ['int', 3, 3, 3, 3], caption: 'Match by match' } };
    },
    formula: 'NRR = total runs scored ÷ total overs faced − total runs conceded ÷ total overs bowled\nOvers are counted as balls ÷ 6 (19.3 overs = 19.5)\nAn all-out innings counts the full quota of overs, not the overs actually used\nBatting first, score s: opposition runs X ≤ (OB + Q) × ((RF + s) ÷ (OF + Q) − N) − RA\nChasing T: finish within y overs with OF + y ≤ (RF + T) ÷ K, where K = N + (RA + T − 1) ÷ (OB + Q)\n(N = target NRR, Q = full quota, RF/OF/RA/OB = totals so far)',
    note: 'Matches shortened by rain use the runs and overs your tournament’s playing conditions credit (often DLS-adjusted): type those instead. Abandoned matches are not counted. The scenarios assume the opposition uses its full quota or is bowled out.',
  },

  {
    id: 'cricket-stats-calculator', name: 'Cricket batting and bowling statistics', type: 'calc', group: CRICKET,
    desc: 'Batting average, strike rate, bowling average, economy and strike rate from match or career figures, with runs for a target average.',
    keywords: ['batting average calculator', 'strike rate calculator', 'bowling average', 'economy rate', 'bowling strike rate', 'cricket stats calculator', 'cricket average kaise nikale', 'not out average', 'boundary percentage', 'target average', 'runs per ball', 'ipl stats'],
    inputs: [
      S('mode', 'Statistics for', [['bat', 'Batting (first block of boxes)'], ['bowl', 'Bowling (second block of boxes)']]),
      I('inns', 'Innings batted', 30, { min: 1, max: 2000 }),
      I('notouts', 'Not outs', 4, { min: 0, max: 2000 }),
      I('runs', 'Runs scored', 1250, { min: 0, max: 200000 }),
      I('balls', 'Balls faced', 1480, { optional: true, min: 1, max: 300000, help: 'Leave blank if not recorded: the strike rate is skipped' }),
      I('fours', 'Fours', 120, { optional: true, min: 0, max: 100000 }),
      I('sixes', 'Sixes', 25, { optional: true, min: 0, max: 100000 }),
      N('tavg', 'Target batting average', 50, { optional: true, min: 1, max: 200, help: 'Shows the runs needed in the next innings to reach it' }),
      T('overs', 'Overs bowled', '210.3', { required: false, maxLength: 12, help: 'Cricket notation: 210.3 is 210 overs and 3 balls' }),
      I('conc', 'Runs conceded', 1050, { min: 0, max: 1000000 }),
      I('wkts', 'Wickets taken', 42, { min: 0, max: 10000 }),
      I('mdns', 'Maiden overs', 18, { optional: true, min: 0, max: 100000 }),
    ],
    compute({ mode, inns, notouts, runs, balls, fours, sixes, tavg, overs, conc, wkts, mdns }) {
      if (mode === 'bowl') {
        const bowled = parseOvers(overs, 'Overs bowled');
        if (!bowled) fail('Overs bowled: enter at least one ball');
        const r = bowling({ balls: bowled, conc, wkts, mdns });
        return [
          { label: 'Economy rate', value: r.economy, unit: 'runs per over', fmt: 2 },
          { label: 'Bowling average', value: r.average ?? 'Not defined (no wickets)', unit: r.average == null ? undefined : 'runs per wicket', fmt: 2 },
          { label: 'Bowling strike rate', value: r.strikeRate ?? 'Not defined (no wickets)', unit: r.strikeRate == null ? undefined : 'balls per wicket', fmt: 1 },
          { label: 'Balls bowled', value: bowled, fmt: 'int', hint: `${oversText(bowled)} overs` },
          r.maidenShare != null && { label: 'Maidens as a share of overs', value: round(r.maidenShare * 100, 2), fmt: 'pct' },
        ];
      }
      const r = batting({ inns, notouts, runs, balls, fours, sixes });
      const [ifOut, ifNotOut] = tavg == null ? [] : runsForAverage({ runs, outs: r.outs }, tavg);
      const already = (need) => (need === 0 ? 'Already at or above the target' : undefined);
      return [
        { label: 'Batting average', value: r.average ?? 'Not defined (never dismissed)', fmt: 2, hint: `${runs} runs in ${plural(r.outs, 'dismissal')}` },
        r.strikeRate != null && { label: 'Strike rate', value: r.strikeRate, fmt: 2, hint: 'Runs per 100 balls' },
        { label: 'Runs per innings', value: r.perInnings, fmt: 2 },
        (fours != null || sixes != null) && r.boundaryShare != null && { label: 'Runs from boundaries', value: round(r.boundaryShare * 100, 2), fmt: 'pct', hint: `${r.boundaryRuns} of ${runs} runs` },
        r.ballsPerBoundary != null && { label: 'Balls per boundary', value: r.ballsPerBoundary, fmt: 1 },
        ifOut != null && { label: `Next innings if dismissed: runs for an average of ${tavg}`, value: ifOut, fmt: 'int', hint: already(ifOut) },
        ifNotOut != null && { label: `Next innings if not out: runs for an average of ${tavg}`, value: ifNotOut, fmt: 'int', hint: already(ifNotOut) },
      ];
    },
    formula: 'Batting average = runs ÷ (innings − not outs)\nStrike rate = runs ÷ balls faced × 100\nBoundary share = (4 × fours + 6 × sixes) ÷ runs\nRuns needed for average A: A × (dismissals + 1) − runs if dismissed, A × dismissals − runs if not out\nEconomy = runs conceded × 6 ÷ balls bowled; bowling average = runs conceded ÷ wickets; strike rate = balls ÷ wickets\n(average = economy × strike rate ÷ 6)',
    note: 'For run rates and chases use the run rate calculator; for tournament tables use the net run rate calculator.',
  },

  {
    id: 'league-table-maker', name: 'League table and points table maker', type: 'calc', group: RANKINGS,
    desc: 'Standings from match results: played, won, drawn, lost, goals for and against, goal difference and points, with your tie-break order.',
    keywords: ['league table maker', 'points table calculator', 'standings calculator', 'football league table', 'kabaddi points table', 'goal difference calculator', 'round robin table', 'school tournament points table', 'group stage table', 'win draw loss points', 'league standings', 'points table kaise banaye'],
    inputs: [
      TA('results', 'Results', 'Lions 2-1 Tigers\nEagles 0-0 Lions\nTigers 3-1 Eagles\nLions 1-0 Hawks\nHawks 2-2 Tigers', { rows: 6, maxLength: 30000, help: 'One match per line: Home 2-1 Away, or Home, 2, 1, Away (a dash, – or : between the scores). Up to 400 matches and 40 teams' }),
      I('win', 'Points for a win', 3, { min: 0, max: 10 }),
      I('draw', 'Points for a draw', 1, { min: 0, max: 10 }),
      I('loss', 'Points for a loss', 0, { min: 0, max: 10 }),
      S('tie', 'Tie-break after points', [['gd', 'Goal difference, then goals scored'], ['gf', 'Goals scored, then goal difference'], ['wins', 'Wins, then goal difference']]),
    ],
    compute({ results, win, draw, loss, tie }) {
      const matches = parseResults(results);
      const { rows, level, leaders } = standings(matches, { win, draw, loss, tie });
      const goals = sum(matches.map((m) => m.hg + m.ag));
      return {
        rows: [
          { label: 'Leader', value: leaders.join(', '), hint: `${rows[0].pts} points from ${rows[0].p} played${leaders.length > 1 ? '; level on every criterion' : ''}` },
          { label: 'Teams', value: rows.length, fmt: 'int' },
          { label: 'Matches', value: matches.length, fmt: 'int' },
          { label: 'Total goals', value: goals, fmt: 'int' },
          { label: 'Goals per match', value: goals / matches.length, fmt: 2 },
        ],
        table: {
          head: ['Pos', 'Team', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'],
          rows: rows.map((r, i) => [i + 1, r.name, r.p, r.w, r.d, r.l, r.gf, r.ga, r.gd, r.pts]),
          fmt: ['int', 'num', 'int', 'int', 'int', 'int', 'int', 'int', 'int', 'int'],
          caption: 'Standings',
        },
        note: level.length ? `Still level on every criterion (listed alphabetically): ${level.map((g) => g.join(', ')).join('; ')}. Decide these by head-to-head or your competition’s rule.` : undefined,
      };
    },
    formula: 'Points = wins × points for a win + draws × points for a draw + losses × points for a loss\nGoal difference = goals for − goals against\nSorted by points, then the tie-break you choose, then team name. Team names match regardless of capitals and extra spaces',
    note: 'Head-to-head, fair-play and lots tie-breaks differ by competition and are not applied. For cricket, use the net run rate calculator as the tie-break.',
  },

  {
    id: 'elo-rating-calculator', name: 'Elo rating calculator', type: 'calc', group: RANKINGS,
    desc: 'Expected score, rating change and new Elo ratings after a game or tournament, with performance rating, for chess and other games.',
    keywords: ['elo rating calculator', 'chess rating calculator', 'expected score', 'win probability', 'rating change', 'fide rating calculator', 'performance rating', 'tpr calculator', 'k factor', 'chess elo kaise nikale', 'board game rating', 'e-sports elo'],
    inputs: [
      S('mode', 'Mode', [['game', 'One game'], ['tournament', 'Tournament (several games)']]),
      I('ra', 'Your rating', 1500, { min: 100, max: 3500 }),
      I('rb', 'Opponent rating (one game)', 1600, { min: 100, max: 3500 }),
      S('result', 'Result (one game)', [['win', 'Win'], ['draw', 'Draw'], ['loss', 'Loss']]),
      I('k', 'K-factor', 20, { min: 1, max: 100, help: 'FIDE: 40 for new players, 20 normally, 10 once rated 2400 or more' }),
      TA('games', 'Games', '1650, 1\n1580, 0.5\n1720, 0\n1490, 1', { required: false, rows: 5, maxLength: 3000, help: 'Tournament mode: one game per line, opponent rating then score (1 for a win, 0.5 for a draw, 0 for a loss; W, D, L also work). Up to 60 games' }),
    ],
    compute({ mode, ra, rb, result, k, games }) {
      if (mode === 'tournament') {
        const list = parseGames(games);
        const expected = list.map((g) => expectedScore(ra, g.rating));
        const score = sum(list.map((g) => g.score));
        const change = k * (score - sum(expected));
        const average = mean(list.map((g) => g.rating));
        return {
          rows: [
            { label: 'New rating', value: ra + change, fmt: 1 },
            { label: 'Rating change', value: signed(change, 1), hint: `K × (score − expected) = ${k} × (${score} − ${round(sum(expected), 2)})` },
            { label: 'Games', value: list.length, fmt: 'int' },
            { label: 'Score', value: score, hint: `${round((score / list.length) * 100, 1)}% of the points` },
            { label: 'Expected score', value: sum(expected), fmt: 2 },
            { label: 'Average opponent rating', value: average, fmt: 1 },
            { label: 'Performance rating', value: Math.round(performanceRating(average, score, list.length)), fmt: 'int', hint: 'Approximate: the logistic curve, not the FIDE lookup table' },
          ],
          table: {
            head: ['Game', 'Opponent', 'Score', 'Expected', 'Change'],
            rows: list.map((g, i) => [i + 1, g.rating, g.score, expected[i], k * (g.score - expected[i])]),
            fmt: ['int', 'int', 'num', 3, 2],
            caption: `Game by game (K = ${k})`,
          },
        };
      }
      const expected = expectedScore(ra, rb);
      const change = (score) => k * (score - expected);
      const actual = { win: 1, draw: 0.5, loss: 0 }[result];
      return {
        rows: [
          { label: 'Your new rating', value: ra + change(actual), fmt: 1 },
          { label: 'Rating change', value: signed(change(actual), 1), hint: `K × (score − expected) = ${k} × (${actual} − ${round(expected, 3)})` },
          { label: 'Your expected score', value: expected, fmt: 3, hint: `${round(expected * 100, 1)}% to win if draws are ignored` },
          { label: 'Opponent’s expected score', value: 1 - expected, fmt: 3, hint: `${round((1 - expected) * 100, 1)}% to win if draws are ignored` },
          { label: 'Opponent’s new rating', value: rb - change(actual), fmt: 1, hint: 'If they use the same K' },
        ],
        table: {
          head: ['Result', 'Score', 'Rating change', 'New rating'],
          rows: [['Win', 1], ['Draw', 0.5], ['Loss', 0]].map(([name, score]) => [name, score, change(score), ra + change(score)]),
          fmt: ['num', 'num', 2, 1],
          caption: `Your rating after each possible result (K = ${k})`,
        },
      };
    },
    formula: 'Expected score E = 1 ÷ (1 + 10^((opponent rating − your rating) ÷ 400))\nNew rating = rating + K × (score − E), with score 1 for a win, 0.5 for a draw, 0 for a loss\nTournament: change = K × (total score − sum of the expected scores)\nPerformance rating ≈ average opponent rating + 400 × log₁₀(p ÷ (1 − p)), where p = score ÷ games, kept between 0.01 and 0.99',
    note: 'The textbook formula. Federations differ on provisional ratings, rating floors, K changes, the 400-point cap on rating differences and the performance-rating lookup table, so official results can differ by a few points.',
  },

  {
    id: 'tournament-fixture-generator', name: 'Tournament fixtures: knockout, league and combination', type: 'calc', group: RANKINGS,
    desc: 'Byes, rounds and matches for knockout and league events, with round-robin schedules and first-round pairings.',
    keywords: ['knockout fixture byes', 'league fixture', 'round robin schedule', 'number of matches in knockout', 'tournament bracket maker', 'cyclic method fixture', 'staircase method', 'league cum knockout', 'byes calculator', 'physical education fixtures', 'sports tournament planner', 'fixture banane ka tarika'],
    live: false, action: 'Make fixtures',
    inputs: [
      S('mode', 'Format', [['knockout', 'Knockout'], ['league', 'League (round robin)'], ['combo', 'League cum knockout']]),
      I('n', 'Number of teams', 13, { min: 2, max: 64, help: 'Ignored when you list team names below' }),
      TA('names', 'Team names', '', { required: false, rows: 4, maxLength: 2000, help: 'Optional: one team per line. Leave blank for Team 1, Team 2, …' }),
      S('draw', 'Order of teams', [['listed', 'As listed, top to bottom'], ['random', 'Random draw']]),
      C('double', 'Home and away (each league pair plays twice)'),
      I('groups', 'Groups', 3, { min: 2, max: 8, help: 'League cum knockout only' }),
      I('qualify', 'Qualifying teams', 2, { min: 1, max: 4, help: 'League cum knockout only: how many go through from each group' }),
    ],
    compute({ mode, n, names, draw, double, groups, qualify }) {
      const listed = teamList(names, n);
      const teams = draw === 'random' ? shuffled(listed) : listed;
      if (mode === 'league') return leagueOutput(teams, double);
      return mode === 'combo' ? comboOutput(teams, groups, qualify, double) : knockoutOutput(teams);
    },
    formula: 'Knockout: matches = n − 1, rounds = ⌈log₂ n⌉, byes = next power of 2 − n\nIf n is odd the upper half has (n + 1) ÷ 2 teams and the lower half (n − 1) ÷ 2; the byes are shared equally and an odd bye goes to the lower half\nLeague: matches = n(n − 1) ÷ 2 (twice for home and away), rounds = n − 1 (n when n is odd)\nCircle (cyclic) method: team 1 stays, the others move one place every round\nLeague cum knockout: league matches of all groups + (qualifiers − 1)',
    note: 'Byes sit at the foot of the upper half and the head of the lower half, as in the usual physical education fixtures. Seeding and venues are not assigned: "As listed" places teams in the order you type them, and the knockout of a league cum knockout is drawn after the group results.',
  },

  {
    id: 'sports-ground-dimensions-table', name: 'Playing field, court and equipment dimensions', type: 'table', group: GROUNDS,
    desc: 'Pitch and court sizes, net heights, ball specifications and athletics throw and hurdle standards for 20 sports.',
    keywords: ['size of football ground', 'cricket pitch length', 'volleyball court size', 'basketball court dimensions', 'kabaddi court size', 'kho kho ground size', 'badminton court size', 'athletics track 400 m', 'shot put weight', 'net height', 'hockey field size', 'khel ke maidan ka naap'],
    head: GROUND_HEAD, rows: GROUND_ROWS,
    note: 'Senior international rules as published by each federation, checked in 2026. Federations revise details, so confirm against the current rulebook before marking a ground. School and recreational courts are often smaller.',
  },

  {
    id: 'vdot-training-paces-calculator', name: 'VDOT and running training paces', type: 'calc', group: RUNNING,
    desc: 'VDOT from a race result, equivalent times for other distances, and approximate Easy, Marathon, Threshold, Interval and Repetition paces.',
    keywords: ['vdot calculator', 'jack daniels running calculator', 'training pace calculator', 'threshold pace', 'easy pace running', 'interval pace', 'marathon pace from 5k', 'equivalent race times', 'running pace zones', 'vo2max from race time', 'runner training paces', 'daniels formula'],
    inputs: [
      S('dist', 'Race distance', [...RACES.map(([name, metres]) => [String(metres), name]), ['custom', 'Custom distance']], '5000'),
      N('custom', 'Custom distance', 5, { unit: 'km', optional: true, min: 0.8, max: 100, help: 'Used only when the race distance is Custom' }),
      T('time', 'Race time', '25:00', { maxLength: 12, help: 'Minutes:seconds or hours:minutes:seconds, for example 25:00 or 1:45:30' }),
      N('pel', 'Easy pace, slow end', 62, { unit: '% of VDOT', min: 40, max: 100 }),
      N('peh', 'Easy pace, fast end', 70, { unit: '% of VDOT', min: 40, max: 100 }),
      N('pt', 'Threshold pace', 88, { unit: '% of VDOT', min: 50, max: 110 }),
      N('pi', 'Interval pace', 98, { unit: '% of VDOT', min: 60, max: 120 }),
      N('pr', 'Repetition pace', 105, { unit: '% of VDOT', min: 70, max: 130 }),
    ],
    compute({ dist, custom, time, pel, peh, pt, pi, pr }) {
      if (dist === 'custom' && custom == null) fail('Custom distance: enter the distance in km');
      const metres = dist === 'custom' ? custom * 1000 : Number(dist);
      const seconds = parseClock(time, 'Race time');
      const score = vdot(metres, seconds);
      if (!(score >= VDOT_RANGE[0] && score <= VDOT_RANGE[1])) fail(`Race time: this result gives a VDOT of ${round(score, 1)}, outside ${VDOT_RANGE[0]} to ${VDOT_RANGE[1]}. Check the distance and the time`);
      if (peh < pel) fail('Easy pace, fast end: it must not be below the slow end');
      const pace = (percent) => paceSecondsPerKm(score, percent / 100);
      const marathon = equivalentSeconds(score, 42195) / 42.195;
      const raceName = dist === 'custom' ? `${custom} km` : RACES.find(([, m]) => m === metres)[0];
      const minutes = seconds / 60;
      return {
        rows: [
          { label: 'VDOT', value: score, fmt: 1, hint: `${raceName} in ${formatClock(seconds)}, ${formatClock(seconds / (metres / 1000))} per km` },
          ...RACES.filter(([name]) => SHOWN.includes(name)).map(([name, m]) => {
            const t = equivalentSeconds(score, m);
            return { label: `Equivalent ${name}`, value: formatClock(t), hint: `${formatClock(t / (m / 1000))} per km` };
          }),
        ],
        table: {
          head: ['Training pace', 'Intensity (% of VDOT)', 'Per km', 'Per mile', 'Speed (km/h)', '400 m'],
          rows: [
            paceRow('Easy', `${pel}–${peh}%`, pace(peh), pace(pel)),
            paceRow('Marathon', `about ${Math.round((oxygenCost(60000 / marathon) / score) * 100)}%`, marathon),
            paceRow('Threshold', `${pt}%`, pace(pt)),
            paceRow('Interval', `${pi}%`, pace(pi)),
            paceRow('Repetition', `${pr}%`, pace(pr)),
          ],
          caption: 'Approximate training paces',
        },
        note: minutes < 3.5 || minutes > 300 ? `A race of ${formatClock(seconds)} is outside the 3.5 minutes to 5 hours that the model covers, so treat these figures with extra care.` : undefined,
      };
    },
    formula: 'Speed v = distance ÷ time (m/min); oxygen cost = −4.60 + 0.182258·v + 0.000104·v²\nShare of VO₂max held for t minutes: F = 0.8 + 0.1894393·e^(−0.012778·t) + 0.2989558·e^(−0.1932605·t)\nVDOT = oxygen cost ÷ F\nEquivalent time for another distance: the time that gives the same VDOT\nTraining pace at intensity I: solve 0.000104·v² + 0.182258·v − 4.60 = I × VDOT for v\nMarathon pace comes from the equivalent marathon time',
    note: 'Approximate paces from the Daniels and Gilbert model, best from a recent all-out race on a flat course. The intensities are editable approximations of the published Daniels paces. Marathon and half-marathon equivalents are optimistic without the matching training. This is not coaching or medical advice.',
  },
];
