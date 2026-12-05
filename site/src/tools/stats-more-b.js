import { fail, round, sum } from '../core/kit.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import { parsePairs, forecastMetrics } from '../lib/stats-forecast.js';
import { parseSlices, pieSlices, fractionText, splitResponses, frequencyTable, crosstab } from '../lib/stats-tally.js';
import { parseBag, parseBagEvent, bagOutcomes, bagBreakdown, CARD_EVENTS, RANKS, SUITS, cardGrid, deckOutcomes, coinBreakdown, oddsText } from '../lib/stats-draws.js';

// ---------- forecast error metrics ----------

const FORECAST_DEFAULT = 'Jan, 120, 115\nFeb, 125, 120\nMar, 134, 140\nApr, 137, 131\nMay, 142, 146\nJun, 148, 141\nJul, 152, 155\nAug, 161, 156\nSep, 167, 172\nOct, 170, 166';

const LEFT_OUT = { MAPE: ['an actual of 0', 'Every actual is 0'], sMAPE: ['actual and forecast both 0', 'Every actual and forecast is 0'] };

const percentRow = (label, p, n) => {
  const [reason, none] = LEFT_OUT[label], left = p ? n - p.used : 0;
  if (!p) return { label, value: 'Not defined', hint: none };
  return { label, value: round(p.value, 4), fmt: 2, unit: '%', hint: left ? `${left} period${left === 1 ? '' : 's'} with ${reason} left out` : undefined };
};

function forecastOutput({ pairs, limit }) {
  const m = forecastMetrics(parsePairs(pairs), limit), bound = `±${limit}`, alarms = m.rows.filter((r) => r.alarm).length;
  const bias = m.bias > 0 ? 'Actuals are above the forecasts on average (forecasts too low)' : m.bias < 0 ? 'Actuals are below the forecasts on average (forecasts too high)' : 'No bias';
  return {
    rows: [
      { label: 'MAD (mean absolute deviation)', value: round(m.mad, 4), hint: 'Average size of the errors, in the units of the data' },
      { label: 'Mean error (bias)', value: round(m.bias, 4), hint: bias },
      { label: 'MSE', value: round(m.mse, 4) },
      { label: 'RMSE', value: round(m.rmse, 4) },
      percentRow('MAPE', m.mape, m.n),
      percentRow('sMAPE', m.smape, m.n),
      m.mase == null
        ? { label: 'MASE', value: 'Not defined', hint: 'The actuals never change, so the naive forecast has no error' }
        : { label: 'MASE', value: round(m.mase, 4), hint: 'Below 1 beats forecasting each period with the previous actual' },
      { label: 'Final tracking signal', value: round(m.final.signal, 4), fmt: 2, hint: m.final.alarm ? `Outside ${bound}: the forecast looks biased` : `Inside ${bound}` },
      { label: 'Largest absolute tracking signal', value: round(Math.abs(m.worst.signal), 4), fmt: 2, hint: `In ${m.worst.label}; ${alarms} of ${m.n} periods outside ${bound}` },
      { label: 'Periods', value: m.n, fmt: 'int' },
    ],
    table: {
      caption: 'Period by period',
      head: ['Period', 'Actual', 'Forecast', 'Error', 'Absolute error', 'Squared error', '% error', 'Cumulative error', 'Running MAD', 'Tracking signal', 'Flag'],
      fmt: ['raw', 'num', 'num', 'num', 'num', 'num', 2, 'num', 2, 2, 'raw'],
      rows: m.rows.map((r) => [r.label, r.actual, r.forecast, r.error, r.abs, r.squared, r.pct ?? '—', r.cum, r.mad, r.signal, r.alarm ? 'Alarm' : 'OK']),
    },
    note: `Error = actual − forecast, so a positive error means the forecast was too low. The tracking signal is the cumulative error divided by the running MAD; a value outside ${bound} points to a biased forecast (limits of about ±4 to ±6 are common).`,
  };
}

// ---------- pie chart angles ----------

const PIE_DEFAULT = 'Rent, 12000\nFood, 8000\nTravel, 4000\nSavings, 6000';

function pieOutput({ data, mode, total }) {
  const pie = pieSlices(parseSlices(data), mode, total), listed = pie.rows;
  const top = Math.max(...listed.map((r) => r.pct)), leaders = listed.filter((r) => r.pct === top);
  const unlisted = 360 - pie.listed;
  return {
    rows: [
      { label: 'Total', value: pie.total },
      { label: 'Largest category', value: leaders.map((r) => r.label).join(' and '), hint: `${round(top, 2)}% of the total, central angle ${round(leaders[0].angle, 2)}°` },
    ],
    table: {
      caption: 'Pie chart sectors',
      head: ['Category', 'Value', '% of total', 'Central angle (°)', 'Fraction of the circle'],
      fmt: ['raw', 'num', 2, 2, 'raw'],
      rows: [
        ...listed.map((r) => [r.label, r.value, r.pct, r.angle, r.fraction]),
        [unlisted > 1e-9 ? 'Listed total' : 'Total', sum(listed.map((r) => r.value)), sum(listed.map((r) => r.pct)), pie.listed, fractionText(pie.listed, 360)],
      ],
    },
    note: `Central angle = value ÷ total × 360°, so each 1% of the total is 3.6° of the circle.${mode === 'angles' && unlisted > 1e-9 ? ` The angles add up to ${round(pie.listed, 6)}°, so ${round(unlisted, 6)}° of the circle is not listed.` : ''}`,
  };
}

// ---------- frequency table and cross-tabulation ----------

const RESPONSES_DEFAULT = 'Yes, No, Yes, Maybe, Yes, No, Yes, Yes, Maybe, No, Yes, Yes';

const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
const share = (part, whole) => (100 * part) / whole;

function frequencyOutput(f) {
  const tied = f.modes.length > 1;
  return {
    rows: [
      { label: tied ? 'Modes (tied)' : 'Mode', value: f.modes.join(', '), hint: tied ? `${f.top} of ${f.n} responses each` : `${f.top} of ${f.n} responses (${round(share(f.top, f.n), 2)}%)` },
      { label: 'Distinct values', value: f.distinct, fmt: 'int' },
      { label: 'Responses counted', value: f.n, fmt: 'int', hint: f.blanks ? `${plural(f.blanks, 'blank entry')} skipped` : undefined },
    ],
    table: {
      caption: 'Frequency table',
      head: ['Category', 'Count', '%', 'Cumulative %', 'Pie angle (°)'],
      fmt: ['raw', 'int', 2, 2, 2],
      rows: [...f.rows.map((r) => [r.label, r.count, r.pct, r.cumPct, r.angle]), ['Total', f.n, 100, 100, 360]],
    },
    note: 'Counts are descriptive. For numbers grouped into class intervals use the frequency distribution table (frequency-distribution-table).',
  };
}

function crosstabOutput(ct) {
  const cells = ct.rows.length * ct.cols.length;
  const body = [];
  ct.rows.forEach((r, i) => {
    ct.cols.forEach((c, j) => body.push([r, c, ct.counts[i][j], ct.expected[i][j], share(ct.counts[i][j], ct.rowTotals[i]), share(ct.counts[i][j], ct.colTotals[j]), share(ct.counts[i][j], ct.n)]));
    body.push([r, 'Total', ct.rowTotals[i], '—', 100, share(ct.rowTotals[i], ct.n), share(ct.rowTotals[i], ct.n)]);
  });
  ct.cols.forEach((c, j) => body.push(['Total', c, ct.colTotals[j], '—', share(ct.colTotals[j], ct.n), 100, share(ct.colTotals[j], ct.n)]));
  body.push(['Total', 'Total', ct.n, '—', 100, 100, 100]);
  return {
    rows: [
      { label: 'Chi-square (χ²)', value: round(ct.chi, 4), hint: `df = ${ct.df}` },
      { label: 'Degrees of freedom', value: ct.df, fmt: 'int' },
      { label: 'p-value', value: Number(ct.p.toPrecision(4)), fmt: ct.p > 0 && ct.p < 1e-4 ? 'sci' : 'num' },
      { label: 'Cramér’s V', value: round(ct.v, 4), hint: 'Strength of association, from 0 to 1' },
      { label: 'Paired responses', value: ct.n, fmt: 'int', hint: ct.dropped ? `${plural(ct.dropped, 'pair')} with a blank answer left out` : undefined },
      { label: 'Cells with an expected count below 5', value: `${ct.small} of ${cells}` },
    ],
    table: {
      caption: 'Cross-tabulation: rows from the first list, columns from the second',
      head: ['Row', 'Column', 'Count', 'Expected', 'Row %', 'Column %', '% of total'],
      fmt: ['raw', 'raw', 'int', 2, 2, 2, 2],
      rows: body,
    },
    note: [
      'Pearson χ² without continuity correction. It tests association only and does not show cause.',
      ct.small && `${ct.small} of ${cells} cells (${round(share(ct.small, cells), 1)}%) have an expected count below 5, so the chi-square approximation may be unreliable: combine categories or, for a 2 × 2 table, use Fisher's exact test (fisher-exact-test).`,
    ].filter(Boolean).join(' '),
  };
}

function frequencyCompute({ data, data2, caseSensitive, sort }) {
  const opts = { caseSensitive, sort }, first = splitResponses(data);
  return data2.trim() ? crosstabOutput(crosstab(first, splitResponses(data2), opts)) : frequencyOutput(frequencyTable(first, opts));
}

// ---------- bag, cards and coins ----------

const plural1 = (k) => (k === 1 ? '' : 's');

function probabilityOutput(what, { favourable, total }, table, note) {
  const p = favourable / total;
  return {
    rows: [
      { label: 'Probability', value: fractionText(favourable, total), hint: what },
      { label: 'Favourable outcomes', value: favourable, fmt: 'int' },
      { label: 'Total outcomes', value: total, fmt: 'int' },
      { label: 'Decimal', value: round(p, 6) },
      { label: 'Percent', value: round(100 * p, 4), fmt: 'pct' },
      { label: 'Probability of the complement', value: fractionText(total - favourable, total), hint: `${round(1 - p, 6)} = ${round(100 * (1 - p), 4)}%` },
      { label: 'Odds in favour (for : against)', value: oddsText(favourable, total) },
    ],
    table,
    note: `Every outcome is taken as equally likely (balls drawn at random, a well-shuffled deck, fair coins). ${note}`,
  };
}

const outcomeTable = (caption, breakdown, total) => ({
  caption,
  head: ['Outcome', 'Ways', 'Probability', 'Decimal', 'In the event'],
  fmt: ['raw', 'int', 'raw', 4, 'raw'],
  rows: [...breakdown.map((b) => [b.label, b.ways, fractionText(b.ways, total), b.ways / total, b.hit ? 'Yes' : 'No']), ['Total', total, '1', 1, '—']],
});

function bagOutput({ bag, event, draws, replace }) {
  const balls = parseBag(bag), sets = parseBagEvent(event, balls, draws), back = replace === 'with';
  const result = bagOutcomes(balls, sets, back);
  const how = draws === 2 ? `, ${back ? 'with' : 'without'} replacement` : '';
  const table = outcomeTable(draws === 1 ? 'Every colour' : 'Every ordered pair of colours', bagBreakdown(balls, sets, back), result.total);
  return probabilityOutput(`P(${event.trim()})${how}`, result, table, 'Two draws are ordered: "red then blue" is a different event from "blue then red".');
}

function deckOutput({ card, draws, replace }) {
  const [, label, test] = CARD_EVENTS.find(([id]) => id === card), grid = cardGrid(test), back = replace === 'with';
  const result = deckOutcomes(sum(grid.flat()), draws, back);
  const what = draws === 1 ? `One card from the 52: ${label}` : `Two cards from the 52, ${back ? 'with' : 'without'} replacement, both in the event: ${label}`;
  const bySuit = SUITS.map((_, s) => sum(grid.map((r) => r[s])));
  return probabilityOutput(what, result, {
    caption: 'Cards in the event (1 = in the event)',
    head: ['Rank', '♥ Hearts', '♦ Diamonds', '♣ Clubs', '♠ Spades', 'Total'],
    fmt: ['raw', 'int', 'int', 'int', 'int', 'int'],
    rows: [...grid.map((r, i) => [RANKS[i], ...r, sum(r)]), ['Total', ...bySuit, sum(bySuit)]],
  }, 'A deck has 52 cards: 4 suits of 13 ranks, 26 red and 26 black. The face cards are the jack, queen and king.');
}

const HEADS_WORDS = { exactly: 'exactly', atleast: 'at least', atmost: 'at most' };

function coinsOutput({ coins, heads, cmp }) {
  if (heads > coins) fail(`The number of heads cannot be more than the number of coins (${coins})`);
  const breakdown = coinBreakdown(coins, heads, cmp), total = 2 ** coins;
  const favourable = sum(breakdown.filter((b) => b.hit).map((b) => b.ways));
  const table = outcomeTable('Number of heads', breakdown.map((b) => ({ label: `${b.heads} head${plural1(b.heads)}`, ways: b.ways, hit: b.hit })), total);
  return probabilityOutput(`P(${HEADS_WORDS[cmp]} ${heads} head${plural1(heads)} in ${coins} coin${plural1(coins)})`, { favourable, total }, table, `${coins} coin${plural1(coins)} give 2ⁿ = ${total} outcomes, and exactly k heads can happen in C(n, k) ways.`);
}

const DRAWS = { bag: bagOutput, deck: deckOutput, coins: coinsOutput };

export default [
  {
    id: 'forecast-error-metrics', name: 'Forecast accuracy calculator (MAD, MSE, MAPE, tracking signal)', type: 'calc', group: 'Time series',
    desc: 'Compare forecasts with actuals: bias, MAD, MSE, RMSE, MAPE, sMAPE and the tracking signal period by period.',
    keywords: ['forecast accuracy calculator', 'mad mse mape', 'tracking signal', 'forecast error metrics', 'forecast bias', 'rmse smape', 'demand forecasting accuracy', 'supply chain forecasting', 'operations management', 'mba', 'mase', 'mean absolute percentage error'],
    inputs: [
      TA('pairs', 'Actual and forecast, one period per line', FORECAST_DEFAULT, { maxLength: 20000, rows: 8, help: '"actual, forecast" in time order, optionally after a period label, for example "Jan, 120, 115". From 3 to 500 periods, without thousands separators.' }),
      N('limit', 'Tracking-signal alarm limit (±)', 4, { min: 0, max: 1e6 }),
    ],
    compute: forecastOutput,
    formula: 'Error eₜ = Aₜ − Fₜ (actual − forecast)\nBias = Σe/n; MAD = Σ|e|/n; MSE = Σe²/n; RMSE = √MSE\nMAPE = (100/n) Σ |e|/|A|, leaving out periods with A = 0; sMAPE = (100/n) Σ 2|e|/(|A| + |F|)\nMASE = MAD ÷ [Σ|Aₜ − Aₜ₋₁|/(n − 1)], the error of forecasting each period with the previous actual (Hyndman and Koehler 2006)\nTracking signal TSₜ = Σᵢ≤ₜ eᵢ ÷ running MADₜ, where running MADₜ = Σᵢ≤ₜ |eᵢ|/t',
  },
  {
    id: 'pie-chart-angles-calculator', name: 'Pie chart angle calculator', type: 'calc', group: 'Descriptive statistics',
    desc: 'Percentage share and central angle of each pie-chart category, or values back from angles and a total.',
    keywords: ['pie chart angle calculator', 'central angle', 'sector angle', 'percentage share', 'data interpretation', 'circle graph', 'vritt aarekh', 'data handling', 'class 8', 'pie diagram', 'angle of a sector', 'pie chart degrees'],
    inputs: [
      TA('data', 'Categories, one per line', PIE_DEFAULT, { maxLength: 3000, rows: 5, help: '"label, value" per line, from 2 to 30 categories. For "Angles → values" enter each category\'s angle in degrees instead.' }),
      S('mode', 'What to find', [['values', 'Values → % and angles'], ['angles', 'Angles → values']]),
      N('total', 'Total of all categories (angles → values only)', 30000, { gt: 0, max: 1e15 }),
    ],
    compute: pieOutput,
    formula: 'Share = value ÷ total × 100%\nCentral angle = value ÷ total × 360° = share × 3.6°\nValue from an angle = angle ÷ 360 × total\nFraction of the circle = value ÷ total in lowest terms (NCERT Class 8, Data Handling)',
  },
  {
    id: 'categorical-frequency-crosstab', name: 'Frequency table and cross-tabulation of responses', type: 'calc', group: 'Descriptive statistics',
    desc: 'Count each category in pasted survey responses with percentages and pie angles, or cross-tabulate two questions with chi-square.',
    keywords: ['frequency table', 'value counts', 'survey data analysis', 'count responses', 'percentage of each answer', 'pie chart angles from data', 'cross tabulation', 'contingency table', 'chi square independence', 'project survey analysis', 'tally of responses', 'crosstab'],
    inputs: [
      TA('data', 'Responses', RESPONSES_DEFAULT, { maxLength: 20000, rows: 5, help: 'One response per line or separated by commas, from 2 to 2000. With a second list, these become the rows of the cross-tabulation.' }),
      TA('data2', 'Second list for a cross-tabulation (optional)', '', { required: false, maxLength: 20000, rows: 3, help: 'The same number of responses in the same order; leave an answer blank where it is missing. Leave this empty for a frequency table.' }),
      C('caseSensitive', 'Treat "Yes" and "yes" as different answers', false),
      S('sort', 'Order of categories', [['count', 'By count'], ['first', 'By first appearance'], ['alpha', 'Alphabetical']]),
    ],
    compute: frequencyCompute,
    formula: 'Count of each trimmed response (case ignored unless ticked); % = count ÷ n × 100; cumulative % follows the chosen order; pie angle = count ÷ n × 360°\nCross-tabulation: E = row total × column total ÷ n; χ² = Σ (O − E)²/E; df = (r − 1)(c − 1); p = P(χ² ≥ observed)\nCramér’s V = √(χ² / (n · min(r − 1, c − 1)))\nPairs with a blank answer in either list are left out (as pandas crosstab does)',
  },
  {
    id: 'bag-cards-probability-calculator', name: 'Probability with bags, cards and coins', type: 'calc', group: 'Probability and counting',
    desc: 'Class 9-10 probability from counts: a bag of coloured balls, a 52-card deck or coins, with one or two draws, with or without replacement.',
    keywords: ['probability of drawing a card', 'probability of a red ball from a bag', 'probability class 10', 'probability of a king', 'with and without replacement', 'probability of a face card', 'two coins tossed probability', 'three coins probability', 'bag of marbles probability', 'sambhavna class 10', 'playing cards probability', 'coin toss probability'],
    inputs: [
      S('mode', 'What is drawn', [['bag', 'Bag of balls'], ['deck', 'Deck of 52 cards'], ['coins', 'Coins']]),
      T('bag', 'Bag: colours and numbers of balls', 'red 5, blue 3, green 2', { required: false, maxLength: 300, help: 'Colour and number, separated by commas, for example "red 5, blue 3, green 2".' }),
      T('event', 'Bag: event', 'red or blue', { required: false, maxLength: 200, help: 'Colours joined by "or"; start with "not" to invert. For two draws write "red then blue".' }),
      S('card', 'Deck: event', CARD_EVENTS.map(([id, label]) => [id, label]), 'face'),
      I('draws', 'Bag and deck: number of draws', 1, { min: 1, max: 2, help: 'With 2 draws on the deck, both cards must be in the event. For the bag, write the event as "first then second".' }),
      S('replace', 'Two draws', [['with', 'With replacement'], ['without', 'Without replacement']], 'without'),
      I('coins', 'Coins: number of coins', 3, { min: 1, max: 10 }),
      I('heads', 'Coins: number of heads', 2, { min: 0, max: 10 }),
      S('cmp', 'Coins: heads are', [['exactly', 'Exactly'], ['atleast', 'At least'], ['atmost', 'At most']]),
    ],
    compute: (v) => DRAWS[v.mode](v),
    formula: 'Classical probability P(E) = favourable outcomes ÷ total outcomes, with every outcome equally likely\nBag, one draw: P = (balls of the wanted colours) ÷ N, so "or" adds the counts\nTwo draws with replacement: P(A then B) = (nA ÷ N)(nB ÷ N)\nTwo draws without replacement: favourable = |A|·|B| − |A ∩ B| of the N(N − 1) ordered pairs, so P(red then blue) = (n_red ÷ N)(n_blue ÷ (N − 1)) and P(red then red) = (n_red ÷ N)((n_red − 1) ÷ (N − 1))\nDeck: 52 cards, 12 face cards, 26 red, 4 kings, 2 red kings, 4 aces, 36 number cards from 2 to 10\nCoins: n coins give 2ⁿ outcomes, and exactly k heads in C(n, k) of them\nOdds in favour = favourable : (total − favourable) (NCERT Class 10 ch 14, Class 9 ch 15)',
  },
];
