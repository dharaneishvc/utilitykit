import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, TA, S } from '../lib/inputs.js';
import { M, PC, R, S as txt } from '../lib/finance-fields.js';
import { annuity } from '../lib/finance-more-b-annuity.js';
import { MAX_GOALS, MAX_YEARS, lifeCover, parseGoals } from '../lib/finance-more-b-cover.js';
import { PURITIES, goldPrice } from '../lib/finance-more-b-gold.js';
import { legPayoff, parseLegs, strategy } from '../lib/finance-options.js';
import { MAX_VALUES, analyse, parseSeries, seriesRows } from '../lib/finance-series.js';

const BIG = 1e13;
const rs = (id, label, value, o = {}) => N(id, label, value, { unit: '₹', min: 0, max: BIG, ...o });
const pct4 = (label, x, hint) => ({ label, value: round(x, 4), fmt: 'pct', ...(hint && { hint }) });
const ratio = (label, x, missing) => (x == null ? txt(label, `n/a: ${missing}`) : R(label, round(x, 3)));

const LEGS = 'buy, call, 22000, 200, 1\nsell, call, 22200, 90, 1';
const LEG_HELP = 'One leg per line: buy or sell, call, put or stock, strike (stock: entry price), premium (stock: 0), lots. Straddle: buy call + buy put at one strike. Strangle: buy put below + buy call above. Iron condor: sell put + sell call, buy a lower put + a higher call. Butterfly: buy low call, sell 2 middle calls, buy high call. Covered call: buy stock + sell call. Protective put: buy stock + buy put.';

export default [
  {
    id: 'growing-deferred-annuity', name: 'Growing, increasing and deferred annuities', type: 'calc', group: 'Time value of money',
    desc: 'Present and future value of a level, growing, increasing or deferred annuity, with a payment-by-payment table.',
    keywords: ['growing annuity calculator', 'increasing annuity', 'arithmetic gradient annuity', 'deferred annuity', 'pv of growing annuity', 'escalating payments', 'annuity with annual increase', 'salary linked payments', 'annuity due calculator', 'ca foundation business maths', 'actuarial financial mathematics', 'anuity calculator'],
    inputs: [
      S('kind', 'Payments are', [['level', 'Level (the same every period)'], ['growing', 'Growing by a fixed % each period'], ['increasing', 'Increasing by a fixed amount each period']], 'growing'),
      rs('pmt', 'First payment', 10000, { gt: 0 }),
      N('rate', 'Discount rate', 9, { unit: '% per period', min: 0, max: 100, help: 'Per payment period: use the monthly rate for monthly payments' }),
      N('g', 'Growth of the payments', 5, { unit: '% per period', min: -100, max: 100, help: 'Used when payments grow by a percentage; applies from the second payment' }),
      rs('step', 'Increase per period', 1000, { unit: '₹ per period', min: -BIG, help: 'Used when payments increase by an amount; a negative number makes them fall' }),
      I('n', 'Number of payments', 10, { min: 1, max: 600 }),
      I('defer', 'Deferred by', 0, { unit: 'periods', min: 0, max: 600, help: 'Empty periods before the first payment' }),
      S('timing', 'Each payment falls', [['end', 'At the end of the period'], ['start', 'At the start of the period (annuity due)']]),
    ],
    compute({ kind, pmt, rate, g, step, n, defer, timing }) {
      const a = annuity({ kind, pmt, rate, g, step, n, defer, due: timing === 'start' });
      return {
        rows: [
          M('Present value (today)', a.pv),
          M(`Future value at the end of period ${n + defer}`, a.fv, 'the end of the last payment period'),
          ...(defer ? [M(`Value at the end of period ${defer}`, a.atStart, 'when the deferment ends')] : []),
          M('Total of the payments', a.total),
          M('Last payment', a.last),
        ],
        table: { caption: n > 200 ? 'First and last 100 payments' : 'Payment schedule', head: ['Period paid', 'Payment', 'Discount factor', 'Present value'], fmt: ['int', 'money', 6, 'money'], rows: a.rows },
      };
    },
    formula: 'Level: PV = C·(1 − vⁿ) ÷ r, with v = 1 ÷ (1 + r)\nGrowing: PV = C ÷ (r − g) × [1 − ((1 + g) ÷ (1 + r))ⁿ]; at r = g, PV = n·C ÷ (1 + r)\nIncreasing by G: PV = C·aₙ + G·(aₙ − n·vⁿ) ÷ r, with aₙ = (1 − vⁿ) ÷ r\nDeferred by m periods: PV × (1 + r)⁻ᵐ; payments at the start of each period: PV × (1 + r)\nFV at the end of the last payment period = PV × (1 + r)ⁿ⁺ᵐ',
    note: 'Educational calculation. The rate and the growth are per payment period, so they must match the payment interval (use the monthly rate for monthly payments). The first payment is the amount you type; the growth or increase starts from the second.',
  },
  {
    id: 'return-series-analysis', name: 'Return and risk from a price series', type: 'calc', group: 'Investment returns',
    desc: 'Period returns, CAGR, volatility, Sharpe, Sortino and maximum drawdown from a list of prices, NAVs or returns.',
    keywords: ['return calculator from prices', 'volatility calculator', 'max drawdown calculator', 'geometric mean return', 'annualised volatility', 'sharpe ratio from prices', 'nav returns', 'stock return analysis', 'historical volatility', 'cagr from price series', 'sortino ratio', 'sharp ratio calculator'],
    inputs: [
      TA('data', 'Prices, NAVs or returns (oldest first)', '100, 102, 101, 105, 108, 104, 99, 103, 109, 112, 118, 121, 125', { maxLength: 40000, rows: 5, help: `From 3 to ${MAX_VALUES} numbers separated by spaces, commas or new lines. Do not use thousands separators. Returns are in %.` }),
      S('kind', 'The numbers are', [['prices', 'Prices or NAVs'], ['simple', 'Simple returns in %'], ['log', 'Log returns in %']]),
      S('ppy', 'How often they were recorded', [['252', 'Daily (252 trading days a year)'], ['52', 'Weekly'], ['12', 'Monthly'], ['4', 'Quarterly'], ['1', 'Yearly']], '12'),
      N('rf', 'Risk-free rate', 6.5, { unit: '% p.a.', min: -50, max: 100, optional: true, help: 'Used for Sharpe and Sortino. Blank means 0.' }),
    ],
    compute({ data, kind, ppy, rf }) {
      const a = analyse({ values: parseSeries(data), kind, ppy: +ppy, rf: rf ?? 0 });
      const { depth, peak, trough } = a.maxDrawdown;
      return {
        rows: [
          a.cagr == null ? txt('CAGR (annualised return)', 'n/a: the growth is too large to annualise') : pct4('CAGR (annualised return)', a.cagr * 100, 'geometric, compounded to a year'),
          pct4('Total return', a.total * 100, `over ${a.n} periods`),
          { label: 'Periods of returns', value: a.n, fmt: 'int', hint: `${round(a.n / +ppy, 2)} ${a.n === +ppy ? 'year' : 'years'} of data` },
          pct4('Mean return per period (arithmetic)', a.mean * 100),
          pct4('Mean return per period (geometric)', a.geometric * 100),
          pct4('Standard deviation per period', a.sd * 100, 'sample, n − 1'),
          pct4('Annualised volatility', a.volatility * 100, `standard deviation × √${ppy}`),
          ratio('Sharpe ratio', a.sharpe, 'the returns do not vary'),
          ratio('Sortino ratio', a.sortino, 'no period earned less than the risk-free rate'),
          pct4('Maximum drawdown', depth * 100, depth ? `from the high at period ${peak} to the low at period ${trough}` : 'the value never fell below an earlier high'),
          pct4('Best period', a.bestPeriod.r * 100, `period ${a.bestPeriod.period}`),
          pct4('Worst period', a.worstPeriod.r * 100, `period ${a.worstPeriod.period}`),
          PC('Periods with a gain', a.positive),
        ],
        table: {
          caption: 'Period 0 is the first value',
          head: ['Period', kind === 'prices' ? 'Price' : 'Index (start 100)', 'Return %', 'Cumulative return %', 'Drawdown %'],
          fmt: ['int', 'num', 2, 2, 2],
          rows: seriesRows(a),
        },
      };
    },
    formula: 'Return rₜ = Pₜ ÷ Pₜ₋₁ − 1 (returns typed in are chained into a price index; a log return l gives eˡ − 1)\nCAGR = (Π(1 + rₜ))^(periods per year ÷ n) − 1; volatility = s × √(periods per year), s = sample standard deviation\nWith the risk-free return per period f = (1 + rf)^(1 ÷ periods per year) − 1: Sharpe = (mean − f) ÷ s × √(periods per year); Sortino = (mean − f) ÷ DD × √(periods per year), DD = √(Σ min(0, r − f)² ÷ n)\nDrawdownₜ = Pₜ ÷ (highest price up to t) − 1; the maximum drawdown is the lowest of these',
    note: 'Past performance only; annualising a short history is unreliable. Educational analysis, not investment advice.',
  },
  {
    id: 'option-strategy-payoff', name: 'Option strategy payoff', type: 'calc', group: 'Trading and technical analysis',
    desc: 'Payoff, break-evens, maximum profit and loss of multi-leg option strategies: spreads, straddle, strangle, condor, covered call.',
    keywords: ['option strategy payoff calculator', 'bull call spread', 'bear put spread', 'long straddle', 'strangle', 'iron condor', 'butterfly spread', 'covered call', 'protective put', 'option payoff diagram', 'f&o strategy calculator', 'nifty option strategy'],
    inputs: [
      TA('legs', 'Legs (one per line)', LEGS, { maxLength: 1000, rows: 5, help: LEG_HELP }),
      I('lot', 'Lot size', 75, { unit: 'units per lot', min: 1, max: 1e6 }),
      N('spot', 'Price at expiry to evaluate', 22150, { gt: 0, max: 1e7 }),
      N('range', 'Table range', 8, { unit: '% either side of that price', min: 1, max: 50 }),
    ],
    compute({ legs, lot, spot, range }) {
      const parsed = parseLegs(legs);
      const s = strategy(parsed, lot);
      const limit = (label, x, hint) => (x === Infinity ? txt(label, 'Unlimited') : M(label, x, hint));
      const prices = Array.from({ length: 13 }, (_, k) => round(spot * (1 + ((range / 100) * (k - 6)) / 6), 2));
      return {
        rows: [
          M('Profit or loss at the chosen price', s.pl(spot), `expiry price ${fmt(spot)}`),
          M(s.netPremium < 0 ? 'Net premium received (credit)' : 'Net premium paid (debit)', Math.abs(s.netPremium)),
          limit('Maximum profit', s.maxProfit, s.maxProfit < 0 ? 'even the best outcome is a loss' : undefined),
          limit('Maximum loss', s.maxLoss),
          ...(s.breakEvens.length
            ? s.breakEvens.map((x, k) => ({ label: s.breakEvens.length > 1 ? `Break-even price ${k + 1}` : 'Break-even price', value: round(x, 2), fmt: 'num' }))
            : [txt('Break-even price', 'None: the profit or loss never crosses zero')]),
          ...parsed.map((leg, k) => M(`Leg ${k + 1}: ${leg.name}`, legPayoff(leg, spot, lot), 'profit or loss at the chosen price')),
        ],
        table: {
          caption: `Strategy profit or loss at expiry, ${fmt(prices[0])} to ${fmt(prices[12])}`,
          head: ['Price at expiry', 'Change from the chosen price %', 'Profit or loss'],
          fmt: ['num', 2, 'money'],
          rows: prices.map((p) => [p, round((p / spot - 1) * 100, 2), round(s.pl(p), 2)]),
        },
      };
    },
    formula: 'Call leg = ±lots × lot × (max(S − K, 0) − premium); put leg = ±lots × lot × (max(K − S, 0) − premium); stock leg = ±lots × lot × (S − entry price); + for buy, − for sell\nStrategy = sum of the legs. It is piecewise linear in S with kinks only at the strikes, so the extremes sit at S = 0 or a strike, break-evens lie where it changes sign between those points, and the slope above the top strike shows whether profit or loss is unlimited',
    note: 'Payoff at expiry only: ignores brokerage, taxes, margin, early exercise and the time value before expiry. Educational, not trading advice.',
  },
  {
    id: 'life-cover-needs', name: 'Life insurance cover needed', type: 'calc', group: 'Financial planning',
    desc: 'Life cover needed by human life value or needs analysis: income, expenses, loans and goals less assets and existing cover.',
    keywords: ['life insurance calculator', 'term insurance cover needed', 'how much life cover do i need', 'human life value calculator', 'insurance coverage calculator', 'needs analysis', 'term plan calculator', 'family protection cover', 'hlv method', 'bima kitna lena chahiye', 'term insurence calculator'],
    inputs: [
      rs('income', 'Annual income', 1200000, { unit: '₹ per year', gt: 0 }),
      I('yearsToRetire', 'Years to retirement', 25, { unit: 'years', min: 1, max: MAX_YEARS }),
      N('replacePct', 'Share of income the family depends on', 70, { unit: '%', min: 1, max: 100, help: 'Income less your own spending and tax' }),
      N('incomeGrowth', 'Income growth', 6, { unit: '% per year', min: 0, max: 30 }),
      rs('expense', 'Household expenses to support', 600000, { unit: '₹ per year', help: 'In today\'s money; they rise with inflation' }),
      I('supportYears', 'Years the family needs support', 20, { unit: 'years', min: 1, max: MAX_YEARS }),
      N('inflation', 'Inflation', 6, { unit: '% per year', min: 0, max: 30 }),
      N('returnRate', 'Return on the cover proceeds', 7, { unit: '% per year', min: 0, max: 30, help: 'After tax; used to discount every future amount' }),
      rs('loans', 'Loans to clear', 3500000, { help: 'Home, car, personal and other loans outstanding' }),
      TA('goals', 'Future goals (optional)', 'Child education, 2500000, 12\nMarriage, 2000000, 20', { required: false, maxLength: 1000, rows: 3, help: `One goal per line: name, cost in today's money, years from now. Up to ${MAX_GOALS} lines; leave blank for none.` }),
      rs('finalExp', 'Final expenses', 300000, { help: 'Medical and funeral costs' }),
      rs('assets', 'Assets and investments to count on', 1500000, { help: 'Liquid savings and investments' }),
      rs('existingCover', 'Existing life cover', 2500000),
    ],
    compute(v) {
      const c = lifeCover({ ...v, goals: parseGoals(v.goals) });
      const times = (x) => `${round(x / v.income, 1)} × annual income`;
      const line = (label, amount) => [label, round(amount, 2), round(amount / v.income, 2)];
      return {
        rows: [
          M('Additional cover needed (needs analysis)', c.additional, c.additional ? times(c.additional) : 'your assets and existing cover already meet the need'),
          M('Total need before assets and cover', c.need, times(c.need)),
          M('Human life value (HLV)', c.hlv, times(c.hlv)),
          M('Additional cover by human life value', c.hlvAdditional, `HLV less existing cover, ${times(c.hlvAdditional)}`),
        ],
        table: {
          caption: 'Needs analysis',
          head: ['Component', 'Amount today (present value)', 'Multiple of annual income'],
          fmt: ['raw', 'money', 2],
          rows: [
            line(`Household expenses for ${v.supportYears} years`, c.expenses),
            line('Loans to clear', v.loans),
            ...c.goals.map((x) => line(`Goal: ${x.name} (${fmt(round(x.future), 'int')} in ${fmt(x.years)} years)`, x.pv)),
            line('Final expenses', v.finalExp),
            line('Total need', c.need),
            line('Less: assets and investments', -v.assets),
            line('Less: existing life cover', -v.existingCover),
            line('Additional cover needed', c.additional),
          ],
        },
      };
    },
    formula: 'Present value of a stream that starts at C and grows at g, discounted at r for n years: C ÷ (r − g) × [1 − ((1 + g) ÷ (1 + r))ⁿ] (n·C ÷ (1 + r) when r = g)\nHuman life value = that value for income × the share the family depends on, growing at the income growth, until retirement\nNeeds analysis = present value of the household expenses (growing at inflation) + loans + goals + final expenses − assets − existing cover, never below 0\nA goal that costs X today and falls due in t years is worth X × ((1 + inflation) ÷ (1 + r))ᵗ now\nAdditional cover by HLV = HLV − existing cover',
    note: 'Educational estimate only, not insurance, tax or financial advice. The result depends strongly on the return and inflation you assume.',
  },
  {
    id: 'gold-jewellery-calculator', name: 'Gold jewellery price and purity calculator', type: 'calc', group: 'Shopping and discounts',
    desc: 'Pure gold content and jewellery price with making charges, wastage and GST from weight, carat purity and your gold rate.',
    keywords: ['gold price calculator', 'jewellery price calculator', 'making charges calculator', '22k gold calculator', 'gold wastage charges', '24k to 22k price', 'gold purity calculator', 'jewelry price calculator', 'gold gst calculator', 'sone ka bhav calculator', 'carat to percentage', 'hallmark 916'],
    inputs: [
      N('wt', 'Weight of the jewellery', 10, { unit: 'g', gt: 0, max: 1e6 }),
      S('purity', 'Purity', [...PURITIES.map(([k, f]) => [String(f), `${k}K (${f})`]), ['custom', 'Custom fineness']], '916'),
      N('fine', 'Custom fineness', null, { unit: 'parts per 1000', min: 1, max: 1000, optional: true, help: 'Used only when the purity is Custom: parts of pure gold in 1000, for example 875 for 21K' }),
      N('rate', 'Rate of pure (24K) gold', 6500, { unit: '₹ per g', gt: 0, max: 1e7, help: 'Your jeweller\'s 24K rate for today. It is applied to the pure gold in the piece, so 22K (916) is priced at 91.6% of it. The default is only a placeholder.' }),
      S('mtype', 'Making charge is', [['percent', 'A percentage of the gold value'], ['gram', 'An amount per gram'], ['flat', 'A flat amount']]),
      N('mk', 'Making charge', 12, { unit: '%, ₹ per g or ₹', min: 0, max: 1e7, help: 'In the unit chosen above' }),
      N('wst', 'Wastage', 0, { unit: '% of the weight', min: 0, max: 30 }),
      rs('stone', 'Stones and other items', 0),
      N('gst', 'GST', 3, { unit: '% of the bill value', min: 0, max: 30, help: 'Check the current rate and what it applies to on your bill' }),
    ],
    compute({ wt, purity, fine, rate, mtype, mk, wst, stone, gst }) {
      const fineness = purity === 'custom' ? fine : +purity;
      if (fineness == null) fail('Enter the custom fineness, or choose a standard purity');
      if (mtype === 'percent' && mk > 100) fail('A making charge in percent cannot be above 100');
      const p = goldPrice({ wt, fineness, rate, mtype, mk, wst, stone, gst });
      return [
        M('Total payable', p.total, 'including GST'),
        { ...R('Pure gold content', round(p.pure, 4), 'num', 'g'), hint: `fineness ${fineness} is ${round((fineness / 1000) * 24, 1)}K` },
        M('Gold value', p.gold, `pure gold × ₹${fmt(rate)} per g`),
        M('Making charge', p.making, mtype === 'percent' ? `${mk}% of the gold value` : mtype === 'gram' ? `₹${fmt(mk)} per g` : undefined),
        wst ? M('Wastage', p.wastage, `${wst}% of the weight, at the gold rate`) : null,
        stone ? M('Stones and other items', p.stone) : null,
        M('Subtotal before GST', p.subtotal),
        M('GST', p.tax, `${gst}% of the subtotal`),
        M('All-in price per gram', p.perGram, 'total payable ÷ weight'),
        PC('Making charge as a share of the total', p.makingShare),
      ];
    },
    formula: 'Pure gold = weight × fineness ÷ 1000 (BIS hallmark fineness: 24K 999, 23K 958, 22K 916, 20K 833, 18K 750, 14K 585)\nGold value = pure gold × rate; wastage = gold value × wastage %\nMaking charge = % of the gold value, or ₹ per gram × weight, or a flat amount\nGST = GST % × (gold value + making + wastage + stones); total = subtotal + GST',
    note: 'Gold rates change daily, so the default rate is only a placeholder: type your jeweller\'s rate. GST and making-charge terms differ by shop and bill type. This is an estimate, not an invoice or financial advice.',
  },
];
