import { fail, parseDate, round, sum } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import { M, PC, R, S as txt } from '../lib/finance-fields.js';
import { duesSchedule, parsePayments } from '../lib/finance-dues.js';
import { capitalGain, gstSetOff, incomeTax, marginalRate, parseSlabs, parseTiers } from '../lib/finance-tax.js';
import { FACTORS, factors, gradientSeries } from '../lib/finance-tvm.js';
import { allFactorRows, benefitCost, equivalents, factorTable, parseRates } from '../lib/finance-factors.js';
import { lifetimeCosts, parseOptions } from '../lib/finance-cost.js';

const BIG = 1e13;
const rs = (id, label, value, o = {}) => N(id, label, value, { unit: '₹', min: 0, max: BIG, ...o });
const date = (id, label, value) => ({ id, label, type: 'date', value });
const inr = (x) => `₹${fmt(round(x, 2), Number.isInteger(round(x, 2)) ? 'int' : 'money')}`;

const SLABS = '300000, 0\n700000, 5\n1000000, 10\n1200000, 15\n1500000, 20\nabove, 30';
const TIERS = '5000000, 10\n10000000, 15\n20000000, 25';
const OPTIONS = '3-star AC, 38000, 1500, 8, 1200, 10\n5-star inverter AC, 46000, 1000, 8, 1200, 10';

// Interest factors: formula and meaning, keyed like FACTORS.
const FACTOR_TEXT = {
  fp: ['(1 + i)ⁿ', 'future value of ₹1 after n periods'],
  pf: ['(1 + i)⁻ⁿ', 'present value of ₹1 due after n periods'],
  fa: ['((1 + i)ⁿ − 1) ÷ i', 'future value of ₹1 paid every period'],
  pa: ['(1 − (1 + i)⁻ⁿ) ÷ i', 'present value of ₹1 paid every period'],
  af: ['i ÷ ((1 + i)ⁿ − 1)', 'the sinking fund payment every period that grows to ₹1'],
  ap: ['i ÷ (1 − (1 + i)⁻ⁿ)', 'the capital recovery payment every period that repays ₹1'],
  ag: ['1 ÷ i − n ÷ ((1 + i)ⁿ − 1)', 'uniform equivalent of a gradient of ₹1 per period'],
  pg: ['((1 + i)ⁿ − i·n − 1) ÷ (i²(1 + i)ⁿ)', 'present value of a gradient of ₹1 per period'],
};
// Only the annuity factors move to the start of each period for an annuity due.
const ANNUITY = ['fa', 'pa', 'af', 'ap'];
const entryOf = (key) => FACTORS.find(([k]) => k === key);
const factorName = ([, name, notation]) => (name === notation ? name : `${name} (${notation})`);
const factorCall = ([key, name, notation], rate, n, due) => {
  const args = `(${notation}, ${rate}%, ${n})${due && ANNUITY.includes(key) ? ', annuity due' : ''}`;
  return name === notation ? args : `${name} ${args}`;
};

function factorTableOutput({ factor, rates, periods, due, dp }) {
  const entry = entryOf(factor);
  const [formula, meaning] = FACTOR_TEXT[factor];
  const annuityDue = due && ANNUITY.includes(factor);
  return {
    rows: [txt('Factor shown', `${factorName(entry)}${annuityDue ? ', annuity due' : ''}`, `${formula}: ${meaning}${annuityDue ? '; annuity due = the ordinary factor × (1 + i)' : ''}`)],
    table: { caption: `${factorName(entry)}, n = 1 to ${periods}`, head: ['n', ...rates.map((r) => `${r}%`)], fmt: ['int', ...rates.map(() => dp)], rows: factorTable(factor, rates, periods, due) },
  };
}

// Every factor at one rate and period, the chosen one first. Huge values fall back to scientific notation.
function factorRows(rate, n, { factor, due, dp }) {
  const f = factors(rate / 100, n, due);
  return [entryOf(factor), ...FACTORS.filter(([key]) => key !== factor)]
    .map((entry) => ({ label: factorCall(entry, rate, n, due), value: f[entry[0]], fmt: Math.abs(f[entry[0]]) < 1e15 ? dp : 'num', hint: FACTOR_TEXT[entry[0]][1] }));
}

function allFactorsOutput({ factor, rate, periods, due, dp, known, amount }) {
  const i = rate / 100;
  const eq = equivalents(known, amount, factors(i, periods, due));
  const given = (key) => (known === key ? 'the amount you entered' : undefined);
  return {
    rows: [
      ...factorRows(rate, periods, { factor, due, dp }),
      M('Present amount P', eq.P, given('P')),
      M('Future amount F', eq.F, given('F')),
      M(due ? 'Uniform amount A at the start of each period' : 'Uniform amount A at the end of each period', eq.A, given('A')),
      ...(i > 0 ? [M('Capitalised cost, A ÷ i', (eq.A / i) * (due ? 1 + i : 1), 'present value of the uniform amount paid for ever')] : []),
    ],
    table: { caption: `All factors at ${rate}%`, head: ['n', ...FACTORS.map(([, name]) => name)], fmt: ['int', ...FACTORS.map(() => dp)], rows: allFactorRows(i, periods, due) },
  };
}

function benefitCostOutput({ rate, periods, dp, benefit, first, om }) {
  const r = benefitCost({ i: rate / 100, n: periods, benefit, first, om });
  return {
    rows: [
      { label: 'Benefit–cost ratio, B/C', value: r.bc, fmt: dp, hint: r.bc >= 1 ? 'the benefits are worth more than the costs' : 'the costs are worth more than the benefits' },
      M('Present worth of the benefits', r.pwBenefit),
      M('Present worth of the costs', r.pwCost, 'first cost plus the running cost'),
      M('Net present worth', r.npw, 'benefits less costs'),
      M('Equivalent uniform annual worth', r.annual, 'net present worth spread over the years'),
      ...(r.modified == null ? [] : [{ label: 'Modified B/C', value: r.modified, fmt: dp, hint: '(benefits − running cost) ÷ first cost' }]),
    ],
  };
}

function seriesOutput({ rate, periods, dp, a1, gradient, growth }) {
  if (a1 + (periods - 1) * gradient < 0) fail('The gradient series turns negative before the last period: lower the gradient or the number of periods');
  const s = gradientSeries({ i: rate / 100, n: periods, a1, grad: gradient, g: growth / 100 });
  const block = (name, x) => [M(`${name}: present worth`, x.pw), M(`${name}: future worth`, x.fw), M(`${name}: equivalent uniform amount`, x.eua), M(`${name}: total of the payments`, x.total), M(`${name}: last payment`, x.last)];
  const call = (key) => ({ label: factorCall(entryOf(key), rate, periods), value: s.factors[key], fmt: dp });
  return {
    rows: [...block('Gradient series', s.arith), ...block('Geometric series', s.geo), call('pa'), call('pg'), call('ag')],
    table: {
      caption: 'Payments and present values',
      head: ['Period', 'Gradient payment', 'Geometric payment', 'PV of gradient payment', 'PV of geometric payment'],
      fmt: ['int', 'money', 'money', 'money', 'money'],
      rows: s.rows.map(([k, ...x]) => [k, ...x.map((y) => round(y, 2))]),
    },
  };
}

export default [
  {
    id: 'interest-on-dues-calculator', name: 'Interest on overdue dues', type: 'calc', group: 'Loans and debt',
    desc: 'Interest on an overdue amount from its due date, with part payments applied to interest first; simple or compounded.',
    keywords: ['interest on delayed payment', 'interest on overdue amount', 'interest on arrears', 'part payment interest', 'decree interest', 'rent arrears interest', 'interest on dues', 'msme delayed payment interest', 'simple interest between dates', 'pending dues interest', 'byaj ki ganana'],
    inputs: [
      rs('principal', 'Amount overdue', 100000, { gt: 0 }),
      N('rate', 'Interest rate', 12, { unit: '% p.a.', min: 0, max: 100, help: 'From the contract, the statute or the court order' }),
      date('from', 'Due date (interest runs from)', '2025-04-01'),
      date('to', 'Calculate up to', 'today'),
      S('basis', 'Interest basis', [['simple', 'Simple interest on the outstanding principal'], ['monthly', 'Compounded monthly'], ['quarterly', 'Compounded quarterly'], ['yearly', 'Compounded yearly']]),
      S('daycount', 'Day count', [['365', 'Actual/365'], ['360', 'Actual/360'], ['30360', '30/360 (every month has 30 days)']]),
      TA('payments', 'Part payments: date, amount (one per line)', '2025-09-30, 20000', { required: false, maxLength: 3000, rows: 4, help: 'Up to 60 lines such as 2025-09-30, 20000. Leave blank if nothing was paid.' }),
      S('appropriation', 'Each payment is applied to', [['interest', 'Interest first, then principal'], ['principal', 'Principal first, then interest']]),
    ],
    compute({ principal, rate, from, to, basis, daycount, payments, appropriation }) {
      const r = duesSchedule({ principal, rate, from: parseDate(from), to: parseDate(to), basis, daycount, payments: parsePayments(payments), appropriation });
      return {
        rows: [
          M('Interest accrued up to the end date', r.interest, 'including interest already paid'),
          M('Payments received', r.paid),
          M('Principal outstanding', r.principal),
          M('Interest outstanding', r.unpaid),
          M('Total payable on the end date', r.total),
          R('Days elapsed', r.days, 'int', 'days'),
        ],
        table: {
          caption: 'Step by step',
          head: ['Date', 'Event', 'Days since last event', 'Interest accrued', 'Payment', 'Applied to interest', 'Applied to principal', 'Principal outstanding', 'Interest outstanding'],
          fmt: ['raw', 'raw', 'int', 'money', 'money', 'money', 'money', 'money', 'money'],
          rows: r.rows.map(([day, event, days, ...amounts]) => [day, event, days, ...amounts.map((x) => round(x, 2))]),
        },
      };
    },
    formula: 'Simple interest = principal outstanding × rate × days ÷ 365 (or 360; 30/360 counts every month as 30 days)\nCompounded: at every rest (monthly, quarterly or yearly from the due date) the unpaid interest is added to the amount that earns interest\nA part payment clears unpaid interest first and then principal (or the reverse if chosen); interest then runs on what is left',
    note: 'Educational estimate, not legal or financial advice. The rate, the compounding rests, the day count and the rule for applying part payments come from your contract, the statute or the court order: check them before relying on a figure.',
  },
  {
    id: 'income-tax-slab-calculator', name: 'Slab-wise tax calculator', type: 'calc', group: 'Tax computation',
    desc: 'Tax from your own slabs with rebate, surcharge and cess: total tax, effective and marginal rate, and a slab-wise table.',
    keywords: ['income tax calculator', 'tax slab calculator', 'slab wise tax', 'old vs new regime', 'income tax on salary', 'progressive tax', 'rebate 87a', 'surcharge and cess', 'marginal relief', 'aayakar calculator', 'tax kitna lagega', 'tiered commission'],
    inputs: [
      rs('income', 'Income for the year', 1500000, { unit: '₹ / year', max: 1e12 }),
      rs('deductions', 'Deductions', 0, { optional: true, max: 1e12, help: 'Subtracted from income to get taxable income. Blank means none.' }),
      TA('slabs', 'Slabs: up to amount, rate % (one per line)', SLABS, { maxLength: 2000, rows: 6, help: 'Rising amounts, at most 20 lines; end with a line such as "above, 30". Amounts like 7L or 1cr work. The defaults are only an example.' }),
      rs('rebateLimit', 'Rebate: taxable income up to', 700000, { optional: true, help: 'The rebate applies when taxable income is at most this. Blank means no rebate.' }),
      rs('rebateMax', 'Rebate: maximum amount', 25000, { optional: true, help: 'Blank means the rebate can wipe out the whole tax.' }),
      C('marginalRelief', 'Apply marginal relief at the rebate limit and surcharge tiers', true),
      TA('tiers', 'Surcharge: income above amount, rate % (one per line)', TIERS, { required: false, maxLength: 1000, rows: 3, help: 'Blank means no surcharge. The rate of the highest tier your taxable income crosses is charged on the tax.' }),
      N('cess', 'Cess on tax and surcharge', 4, { unit: '%', min: 0, max: 100 }),
      TA('slabsB', 'Set B: slabs to compare (optional)', '', { required: false, maxLength: 2000, rows: 5, placeholder: '250000, 0\n500000, 5\n1000000, 20\nabove, 30', help: 'Same format, for example the other tax regime. Surcharge, relief and cess are shared with set A.' }),
      rs('deductionsB', 'Set B: deductions', null, { optional: true, max: 1e12, help: 'Blank means none (not the same as set A).' }),
      rs('rebateLimitB', 'Set B: rebate for taxable income up to', null, { optional: true, help: 'Blank means no rebate in set B.' }),
      rs('rebateMaxB', 'Set B: maximum rebate', null, { optional: true }),
    ],
    compute(v) {
      const cfg = { slabs: parseSlabs(v.slabs), rebateLimit: v.rebateLimit, rebateMax: v.rebateMax, relief: v.marginalRelief, tiers: parseTiers(v.tiers), cess: v.cess };
      const taxable = Math.max(0, v.income - (v.deductions ?? 0));
      const compare = v.slabsB.trim() !== '';
      const a = incomeTax(taxable, cfg, compare ? 'set A' : '');
      const takableB = Math.max(0, v.income - (v.deductionsB ?? 0));
      const b = compare && incomeTax(takableB, { ...cfg, slabs: parseSlabs(v.slabsB, 'Set B slabs'), rebateLimit: v.rebateLimitB, rebateMax: v.rebateMaxB }, 'set B');
      const marginal = marginalRate(taxable, cfg);
      const gap = b && a.total - b.total;
      return {
        rows: [
          M('Total tax payable', a.total, compare ? 'slab set A' : undefined),
          M('Taxable income', taxable),
          M('Tax on slabs', a.slabTax),
          ...(cfg.rebateLimit == null ? [] : [M('Rebate', a.rebate)]),
          ...(a.rebateRelief > 0 ? [M('Marginal relief at the rebate limit', a.rebateRelief, 'tax capped at the income above the limit')] : []),
          ...(cfg.tiers.length ? [M('Surcharge', a.surcharge, a.surchargeRelief > 0 ? `after marginal relief of ${inr(a.surchargeRelief)}` : undefined)] : []),
          M('Cess', a.cess),
          PC('Effective tax rate', v.income > 0 ? (a.total / v.income) * 100 : 0, 'total tax ÷ income before deductions'),
          ...(marginal == null ? [] : [PC('Marginal tax rate', marginal, 'on the next rupee, with relief, surcharge and cess')]),
          M('Monthly tax', a.total / 12),
          M('Income after tax', v.income - a.total),
          ...(b ? [
            M('Total tax under set B', b.total, `taxable income ${inr(takableB)}`),
            M('Difference between the sets', Math.abs(gap)),
            txt('Lower tax', Math.abs(gap) < 0.005 ? 'Both sets give the same tax' : `Set ${gap > 0 ? 'B' : 'A'}`),
          ] : []),
        ],
        table: {
          caption: compare ? 'Tax by slab (set A)' : 'Tax by slab',
          head: ['From', 'Up to', 'Income in slab', 'Rate', 'Tax'],
          fmt: ['money', 'money', 'money', 'pct', 'money'],
          rows: a.rows.map((s) => [s.from, Number.isFinite(s.to) ? s.to : 'and above', round(s.amount, 2), s.rate, round(s.tax, 2)]),
        },
      };
    },
    formula: 'Taxable income = income − deductions\nTax = sum of rate × the part of taxable income inside each slab\nRebate = the smaller of the tax and the maximum, when taxable income is within the limit. Just above the limit, marginal relief caps the tax at the income above it.\nSurcharge = rate of the highest tier crossed × tax, never more than the extra income above the tier (marginal relief)\nCess = rate × (tax − rebate + surcharge)',
    note: 'Slabs, rebate, surcharge and cess change by year, regime and taxpayer category. The defaults are only an example, so enter the figures for your year from the official source. Educational estimate, not tax advice.',
  },
  {
    id: 'time-value-factor-tables', name: 'Time value of money factor tables', type: 'calc', group: 'Time value of money',
    desc: 'FVIF, PVIF, FVIFA and PVIFA tables for any rates and periods, with sinking fund, capital recovery and gradient factors.',
    keywords: ['pv factor table', 'fv factor table', 'pvifa table', 'fvifa table', 'present value of 1 table', 'present value of annuity table', 'discount factor table', 'sinking fund factor', 'capital recovery factor', 'tvm tables ca foundation', 'engineering economics factors', 'gradient series benefit cost ratio'],
    inputs: [
      S('mode', 'What to show', [['table', 'Classic table: periods down, rates across'], ['all', 'All factors at one rate, with equivalent amounts'], ['series', 'Gradient and geometric series'], ['bc', 'Benefit–cost ratio']]),
      S('factor', 'Factor', FACTORS.map((entry) => [entry[0], `${factorName(entry)} · ${FACTOR_TEXT[entry[0]][1]}`]), 'pf'),
      T('rates', 'Rates for the classic table', '1, 2, 3, 4, 5, 6, 8, 10, 12, 15', { required: false, maxLength: 300, unit: '% per period', help: 'Up to 12 rates between 0 and 100, separated by commas' }),
      N('oneRate', 'Rate (all-factors, series and B/C modes)', 10, { unit: '% per period', min: 0, max: 100 }),
      I('periods', 'Periods', 10, { min: 1, max: 60, help: 'Rows of the tables, and the periods or years in the other modes' }),
      { ...S('timing', 'Annuity payments fall at the', [['end', 'End of each period (ordinary annuity)'], ['start', 'Start of each period (annuity due)']]), help: 'Used by FVIFA, PVIFA, SFF and CRF. The gradient, series and B/C modes always use end-of-period amounts.' },
      S('decimals', 'Decimal places', ['3', '4', '5', '6'], '4'),
      N('lookupRate', 'Exact factors at rate (optional)', null, { optional: true, unit: '% per period', min: 0, max: 100, help: 'Fill this and the next box to see every factor at one rate and period, such as 0.75% for 240 months' }),
      I('lookupN', 'Exact factors at periods (optional)', null, { optional: true, min: 1, max: 1000 }),
      S('known', 'The amount below is a', [['P', 'Present amount P'], ['F', 'Future amount F'], ['A', 'Uniform amount A per period']]),
      rs('amount', 'Amount (all-factors mode)', 100000, { gt: 0, max: 1e12 }),
      rs('a1', 'First-period amount A1 (series mode)', 10000, { max: 1e12 }),
      rs('gradient', 'Gradient G per period (series mode)', 5000, { min: -1e12, max: 1e12, help: 'The arithmetic series is A1, A1 + G, A1 + 2G and so on' }),
      N('growth', 'Geometric growth g (series mode)', 5, { unit: '% per period', min: -50, max: 100, help: 'The geometric series is A1, A1(1 + g), A1(1 + g)² and so on' }),
      rs('benefit', 'Benefit every year (B/C mode)', 30000, { max: 1e12 }),
      rs('firstCost', 'First cost (B/C mode)', 100000, { max: 1e12 }),
      rs('omCost', 'Running cost every year (B/C mode)', 5000, { max: 1e12 }),
    ],
    compute(v) {
      if ((v.lookupRate == null) !== (v.lookupN == null)) fail('Enter both the lookup rate and the lookup periods, or leave both blank');
      const base = { factor: v.factor, periods: v.periods, due: v.timing === 'start', dp: +v.decimals };
      const out = {
        table: () => factorTableOutput({ ...base, rates: parseRates(v.rates) }),
        all: () => allFactorsOutput({ ...base, rate: v.oneRate, known: v.known, amount: v.amount }),
        series: () => seriesOutput({ ...base, rate: v.oneRate, a1: v.a1, gradient: v.gradient, growth: v.growth }),
        bc: () => benefitCostOutput({ ...base, rate: v.oneRate, benefit: v.benefit, first: v.firstCost, om: v.omCost }),
      }[v.mode]();
      return { ...out, rows: [...out.rows, ...(v.lookupRate == null ? [] : factorRows(v.lookupRate, v.lookupN, base))] };
    },
    formula: 'i = rate ÷ 100 per period, n = number of periods\nFVIF (F/P) = (1 + i)ⁿ and PVIF (P/F) = (1 + i)⁻ⁿ\nFVIFA (F/A) = ((1 + i)ⁿ − 1) ÷ i and PVIFA (P/A) = (1 − (1 + i)⁻ⁿ) ÷ i; at i = 0 both equal n\nSFF (A/F) = 1 ÷ FVIFA and CRF (A/P) = 1 ÷ PVIFA; annuity due = the ordinary factor × (1 + i)\nA/G = 1 ÷ i − n ÷ ((1 + i)ⁿ − 1) and P/G = ((1 + i)ⁿ − i·n − 1) ÷ (i²(1 + i)ⁿ)\nGradient series: PW = A1·(P/A) + G·(P/G). Geometric series: PW = A1 × (1 − ((1 + g) ÷ (1 + i))ⁿ) ÷ (i − g), or A1·n ÷ (1 + i) when g = i\nB/C = (benefit × P/A) ÷ (first cost + running cost × P/A)',
    note: 'The factors are computed exactly. Printed exam tables are rounded to four or five places, so a hand answer can differ in the last digit. Educational, not financial advice.',
  },
  {
    id: 'product-lifetime-cost-comparison', name: 'Lifetime cost comparison', type: 'calc', group: 'Shopping and discounts',
    desc: 'Compare appliances or plans by price plus running cost over their life: yearly cost, total cost and the break-even year.',
    keywords: ['appliance cost comparison', '3 star vs 5 star ac', 'total cost of ownership', 'lifetime cost', 'running cost vs price', 'led vs cfl cost', 'inverter vs non inverter ac', 'which is cheaper to own', 'break even years', 'electricity cost comparison', 'kharcha comparison', 'sasta kaun sa padega'],
    inputs: [
      TA('opts', 'Options: name, price, watts, hours a day, other yearly cost, life in years (one per line)', OPTIONS, { maxLength: 2000, rows: 5, help: '2 to 4 lines, numbers without commas (38000 or 38k). Use 0 watts for a plan or anything that uses no electricity.' }),
      I('days', 'Days used in a year', 240, { min: 1, max: 366 }),
      N('tariff', 'Electricity tariff', 8, { unit: '₹ per kWh', gt: 0, max: 1e5 }),
      I('years', 'Comparison period', 10, { unit: 'years', min: 1, max: 30 }),
      N('esc', 'Yearly rise in tariff and other costs', 3, { unit: '%', min: 0, max: 20 }),
    ],
    compute({ opts, days, tariff, years, esc }) {
      const r = lifetimeCosts(parseOptions(opts), { days, tariff, years, esc });
      const { best, cheapestToBuy: cheap } = r;
      const span = years === 1 ? '1 year' : `${years} years`;
      const extra = best === cheap ? [txt('Break-even year', 'Not needed', 'the cheapest to buy is also the cheapest to own')] : [
        M(`Saving over ${span} against ${cheap.name}`, cheap.total - best.total),
        M('Extra upfront cost', best.price - cheap.price, `${best.name} against ${cheap.name}`),
        M('Yearly running-cost saving, year 1', cheap.first - best.first, cheap.first < best.first ? 'negative: it costs more to run but is cheaper over its longer life' : undefined),
        r.breakEven == null
          ? txt('Break-even year', `Not within ${span}`, `${best.name} does not make up its higher price within the period`)
          : { label: 'Break-even year', value: r.breakEven, fmt: 'int', hint: `from this year the cost so far of ${best.name} is no higher than ${cheap.name}` },
      ];
      return {
        rows: [{ label: `Cheapest to own over ${span}`, value: best.name, hint: `${inr(best.total)} in all, ${inr(best.total / years)} a year` }, ...extra],
        table: {
          caption: `Cost over ${span}`,
          head: ['Option', 'Price', 'kWh a year', 'Running cost, year 1', `Total over ${span}`, 'Cost a year', 'Cost a month', 'Rank'],
          fmt: ['raw', 'money', 'num', 'money', 'money', 'money', 'money', 'int'],
          rows: r.rows.map((o) => [o.name, o.price, round(o.kwh, 2), round(o.first, 2), round(o.total, 2), round(o.total / years, 2), round(o.total / (years * 12), 2), o.rank]),
        },
      };
    },
    formula: 'kWh a year = watts ÷ 1000 × hours a day × days used\nRunning cost in year y = (kWh × tariff + other yearly cost) × (1 + rise)^(y − 1)\nTotal over the period = price × years ÷ life + the running costs of every year (so a short life means replacements)\nBreak-even year = the first year in which price + running costs so far of the cheapest option overall is no higher than for the option that is cheapest to buy',
    note: 'Prices, tariffs and lifetimes are your own figures, so the result is a comparison, not a forecast or financial advice. The total counts the price in proportion to the years used; the break-even year counts the full price paid today.',
  },
  {
    id: 'capital-gains-computation', name: 'Capital gains computation', type: 'calc', group: 'Tax computation',
    desc: 'Short- or long-term capital gain with optional indexation, costs and exemption, taxed at the rates you enter.',
    keywords: ['capital gains calculator', 'ltcg stcg calculator', 'indexation calculator', 'cost inflation index', 'indexed cost of acquisition', 'property sale capital gain', 'capital gains tax on house', 'long term capital gain', 'sale of land tax', 'aayakar capital gain'],
    inputs: [
      rs('buyPrice', 'Purchase price (cost of acquisition)', 5000000, { gt: 0 }),
      date('buyDate', 'Purchase date', '2018-06-15'),
      rs('salePrice', 'Sale price', 8500000, { gt: 0 }),
      date('saleDate', 'Sale date', '2024-08-20'),
      rs('improve', 'Cost of improvement', 200000),
      rs('expenses', 'Brokerage and transfer costs on the sale', 50000),
      I('ltMonths', 'Long-term when held for more than', 24, { unit: 'months', min: 1, max: 120, help: 'The holding period the law sets for this kind of asset' }),
      C('index', 'Apply indexation to a long-term gain', true, { help: 'Only where the law allows indexation for this asset and sale date' }),
      N('ciiBuy', 'Cost inflation index, year of purchase', 280, { gt: 0, max: 1e6, help: 'From the official table of indices' }),
      N('ciiSale', 'Cost inflation index, year of sale', 363, { gt: 0, max: 1e6 }),
      N('ciiImprove', 'Cost inflation index, year of improvement', null, { optional: true, gt: 0, max: 1e6, help: 'Blank: the improvement is taken at its actual cost, not indexed' }),
      rs('exemption', 'Exemption claimed on the gain', 0, { help: 'An exemption you qualify for, such as for reinvesting the gain' }),
      N('stRate', 'Tax rate on a short-term gain', 30, { unit: '%', min: 0, max: 100, help: 'From the law for this asset and sale date' }),
      N('ltRate', 'Tax rate on a long-term gain', 20, { unit: '%', min: 0, max: 100, help: 'From the law for this asset and sale date' }),
      N('cess', 'Cess on the tax', 4, { unit: '%', min: 0, max: 100 }),
    ],
    compute(v) {
      const r = capitalGain(v);
      const kind = r.long ? 'long-term' : 'short-term';
      const exempt = Math.max(0, Math.min(v.exemption, r.gain));
      const costHint = r.indexed ? `${inr(v.buyPrice)} × ${v.ciiSale} ÷ ${v.ciiBuy}` : v.index && !r.long ? 'not indexed: indexation applies only to a long-term gain' : undefined;
      return {
        rows: [
          r.gain < 0 ? M('Capital loss', -r.gain, 'no tax; carrying the loss forward is not modelled') : M('Capital gain', r.gain),
          txt('Type of gain', r.long ? 'Long-term' : 'Short-term', `the ${kind} rate of ${r.rate}% applies; long-term needs more than ${v.ltMonths} months`),
          { label: 'Holding period', value: r.months, fmt: 'int', unit: 'months', hint: `and ${r.days} ${r.days === 1 ? 'day' : 'days'}` },
          M(r.indexed ? 'Indexed cost of acquisition' : 'Cost of acquisition', r.cost, costHint),
          ...(v.improve > 0 ? [M('Cost of improvement', r.improvement, r.indexed && v.ciiImprove != null ? 'indexed' : 'at actual cost')] : []),
          M('Taxable gain after exemption', r.taxable),
          M('Tax', r.tax, `${r.rate}% on the taxable gain`),
          M('Cess', r.cess, `${v.cess}% of the tax`),
          M('Total tax', r.total),
          PC('Effective rate on the gain', r.gain > 0 ? (r.total / r.gain) * 100 : 0, 'total tax ÷ capital gain'),
          M('Net sale proceeds after tax', r.net, 'sale price − selling costs − tax'),
        ],
        table: {
          caption: 'Computation',
          head: ['Step', 'Amount'],
          fmt: ['raw', 'money'],
          rows: [
            ['Sale consideration', v.salePrice],
            ['Less: expenses on the sale', v.expenses],
            [r.indexed ? 'Less: indexed cost of acquisition' : 'Less: cost of acquisition', r.cost],
            ['Less: cost of improvement', r.improvement],
            ['Capital gain (a loss if negative)', r.gain],
            ['Less: exemption', exempt],
            ['Taxable gain', r.taxable],
            [`Tax at ${r.rate}%`, r.tax],
            [`Cess at ${v.cess}%`, r.cess],
            ['Total tax', r.total],
          ].map(([step, x]) => [step, round(x, 2)]),
        },
      };
    },
    formula: 'Holding period = whole months between the dates; the gain is long-term when the sale falls after the purchase date plus the months you set\nIndexed cost = cost × index of the sale year ÷ index of the purchase year (the same for an improvement when you give its index); only for a long-term gain, and only if ticked\nCapital gain = sale price − selling costs − cost of acquisition − cost of improvement\nTaxable gain = gain − exemption, never below 0; tax = rate × taxable gain; cess = cess % × tax\nA negative gain is a loss and carries no tax',
    note: 'The holding period, tax rates, indexation, exemptions and cost inflation indices depend on the law, the asset and the date of sale. The defaults are only an example, so enter the current figures from the official source. Educational estimate, not tax advice.',
  },
  {
    id: 'gst-itc-set-off', name: 'GST liability and ITC set-off', type: 'calc', group: 'Tax computation',
    desc: 'Net GST payable from output tax and input credit using the IGST, CGST, SGST set-off order, with carry-forward credit.',
    keywords: ['gst input tax credit set off', 'itc utilisation order', 'gst liability calculator', 'igst cgst sgst set off', 'gstr 3b payable', 'net gst payable', 'input tax credit balance', 'rule 88a', 'gst payable after itc'],
    inputs: [
      rs('outCgst', 'Output tax: CGST', 90000),
      rs('outSgst', 'Output tax: SGST or UTGST', 90000),
      rs('outIgst', 'Output tax: IGST', 50000),
      rs('itcCgst', 'Input credit: CGST', 60000, { help: 'Including the opening balance' }),
      rs('itcSgst', 'Input credit: SGST or UTGST', 60000),
      rs('itcIgst', 'Input credit: IGST', 150000),
      rs('rcm', 'Reverse-charge tax', 0, { help: 'Payable in cash only, never from input credit' }),
      S('order', 'IGST credit left after IGST is paid goes against', [['cgst', 'CGST first, then SGST (the usual order)'], ['sgst', 'SGST first, then CGST'], ['least', 'The mix that leaves the least cash to pay']]),
    ],
    compute(v) {
      const r = gstSetOff({ cgst: v.outCgst, sgst: v.outSgst, igst: v.outIgst }, { cgst: v.itcCgst, sgst: v.itcSgst, igst: v.itcIgst }, v.order);
      const rcm = round(v.rcm, 2);
      const used = round(sum(r.steps.map((s) => s.used)), 2);
      const cash = round(r.cash.cgst + r.cash.sgst + r.cash.igst + rcm, 2);
      const HEAD = { cgst: 'CGST', sgst: 'SGST', igst: 'IGST' };
      return {
        rows: [
          M('Net GST payable in cash', cash, rcm > 0 ? 'including the reverse-charge tax' : undefined),
          M('Total liability', round(v.outCgst + v.outSgst + v.outIgst + rcm, 2), rcm > 0 ? 'output tax plus reverse-charge tax' : 'output tax'),
          M('Input credit used', used),
          M('Cash payable: CGST', r.cash.cgst),
          M('Cash payable: SGST or UTGST', r.cash.sgst),
          M('Cash payable: IGST', r.cash.igst),
          ...(rcm > 0 ? [M('Cash payable: reverse charge', rcm)] : []),
          M('Credit carried forward: CGST', r.carried.cgst),
          M('Credit carried forward: SGST or UTGST', r.carried.sgst),
          M('Credit carried forward: IGST', r.carried.igst),
        ],
        table: {
          caption: 'Set-off steps',
          head: ['Credit of', 'Used against', 'Amount', 'Liability left on that head', 'Credit left'],
          fmt: ['raw', 'raw', 'money', 'money', 'money'],
          rows: r.steps.map((s) => [HEAD[s.credit], HEAD[s.against], s.used, s.dueLeft, s.creditLeft]),
        },
      };
    },
    formula: 'IGST credit pays IGST first, then CGST and SGST in any order and proportion, and must be used up before any other credit\nCGST credit pays CGST, then IGST\nSGST credit pays SGST, then IGST\nCGST credit never pays SGST and SGST credit never pays CGST\nCash payable = liability left after all credit + reverse-charge tax; unused credit is carried forward',
    note: 'The order of utilisation follows section 49 of the CGST Act and rule 88A and can be amended, so check the current rule. Blocked or ineligible credit, interest and late fee are not modelled. Educational, not tax advice.',
  },
];
