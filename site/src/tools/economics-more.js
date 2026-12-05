import { fail, round, parseList } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, T, S } from '../lib/inputs.js';
import { marginalUtilities, firstRise, consumerEquilibrium } from '../lib/economics-utility.js';
import { keynesian, employmentGap, incomeWindow } from '../lib/economics-keynes.js';

// Topics declared for the economics category in categories.js.
const CONSUMER = 'Consumer theory';
const FISCAL = 'Multipliers and fiscal policy';

const num = (x) => fmt(round(x, 4));
const money = (x) => fmt(x, 'money');

// ---------- Consumer equilibrium from utility schedules ----------

const MAX_UNITS = 20;
const UTILITY_LIMIT = 1e9;

function schedule(text, label, kind) {
  const values = parseList(text, { min: 1, label });
  if (values.length > MAX_UNITS) fail(`${label}: enter at most ${MAX_UNITS} values`);
  if (values.some((x) => Math.abs(x) > UTILITY_LIMIT)) fail(`${label}: values must lie between −1,000,000,000 and 1,000,000,000`);
  return marginalUtilities(values, kind);
}

function equilibriumVerdict(e) {
  const issues = [];
  if (!e.x || !e.y) issues.push(`only ${e.x ? 'X' : 'Y'} is bought, so there are no last units of two goods to compare`);
  else if (!e.equal) issues.push(`MUx ÷ Px is ${num(e.rx)} but MUy ÷ Py is ${num(e.ry)}; units come in whole numbers, so the ratios cannot be made equal`);
  if (!e.budgetUsed) issues.push(`₹${money(e.left)} of income is left unspent`);
  return issues.length ? `Not met exactly: ${issues.join('; ')}` : `Holds: MUx ÷ Px = MUy ÷ Py = ${num(e.rx)}, and the whole income is spent`;
}

function moneyUtility({ rx, ry, equal }) {
  if (rx == null || ry == null) return round(rx ?? ry, 6);
  return equal ? round(rx, 6) : `Between ${num(Math.min(rx, ry))} and ${num(Math.max(rx, ry))}`;
}

function risingNote(good, mu) {
  const k = firstRise(mu);
  return k < 0 ? '' : `Marginal utility of ${good} rises at unit ${k + 1} (${num(mu[k - 1])} to ${num(mu[k])}), so the law of diminishing marginal utility does not hold for it.`;
}

function consumerOutput(v) {
  const muX = schedule(v.muX, 'Good X', v.schedType);
  const muY = schedule(v.muY, 'Good Y', v.schedType);
  const e = consumerEquilibrium(muX, muY, v.px, v.py, v.income);
  const warnings = [risingNote('X', muX), risingNote('Y', muY)].filter(Boolean);
  const units = (n) => `${n} unit${n === 1 ? '' : 's'}`;
  const side = (mu, tu, price, k) => (k < mu.length ? [round(mu[k], 6), round(mu[k] / price, 4), round(tu[k], 6)] : ['', '', '']);
  return {
    rows: [
      { label: 'Equilibrium bundle', value: `${units(e.x)} of X and ${units(e.y)} of Y`, hint: 'The affordable bundle with the highest total utility' },
      { label: 'Units of X bought', value: e.x, fmt: 'int' },
      { label: 'Units of Y bought', value: e.y, fmt: 'int' },
      { label: 'Money spent', value: e.spend, fmt: 'money', hint: `₹${money(v.px * e.x)} on X and ₹${money(v.py * e.y)} on Y` },
      { label: 'Money left', value: e.left, fmt: 'money' },
      { label: 'MUx ÷ Px at the last unit of X', value: e.rx == null ? 'No X is bought' : round(e.rx, 6), hint: 'Marginal utility per rupee spent on X' },
      { label: 'MUy ÷ Py at the last unit of Y', value: e.ry == null ? 'No Y is bought' : round(e.ry, 6), hint: 'Marginal utility per rupee spent on Y' },
      { label: 'Equilibrium condition', value: equilibriumVerdict(e) },
      { label: 'Total utility', value: round(e.tu, 6), hint: `${num(e.tuX)} from X and ${num(e.tuY)} from Y` },
      { label: 'Marginal utility of money', value: moneyUtility(e), hint: 'Utils from one more rupee: the common MU ÷ price at equilibrium' },
    ],
    table: {
      caption: 'Utility schedules and marginal utility per rupee',
      head: ['Unit', 'MUx', 'MUx ÷ Px', 'TUx', 'MUy', 'MUy ÷ Py', 'TUy', 'In the bundle'],
      fmt: ['int', 'num', 'num', 'num', 'num', 'num', 'num', 'raw'],
      rows: Array.from({ length: Math.max(muX.length, muY.length) }, (_, k) => [k + 1, ...side(muX, e.totals[0], v.px, k), ...side(muY, e.totals[1], v.py, k), [k < e.x && 'X', k < e.y && 'Y'].filter(Boolean).join(' and ')]),
    },
    note: warnings.length ? `${warnings.join(' ')} The result is still the affordable bundle with the highest total utility, but the equi-marginal rule may not describe it.` : undefined,
  };
}

// ---------- Keynesian income determination ----------

function keynesianOutput(v) {
  const m = keynesian(v);
  const { eq } = m;
  const disposable = eq.income - v.tax;
  const share = (x) => (disposable > 0 ? round(x / disposable, 4) : 'Not defined: disposable income is zero');
  const rows = [
    { label: 'Equilibrium income Y*', value: round(eq.income, 6), hint: 'Where aggregate demand equals output: Y = C + I + G + NX' },
    { label: 'Consumption C at Y*', value: round(eq.c, 6) },
    { label: 'Saving S at Y*', value: round(eq.s, 6), hint: 'S = Y − T − C' },
    { label: 'Check: S + T = I + G + NX', value: `${fmt(round(eq.s + v.tax, 6))} = ${fmt(round(m.injections, 6))}`, hint: 'Leakages equal injections at equilibrium' },
    { label: 'Autonomous spending', value: round(m.auto, 6), hint: 'a − b·T + I + G + NX, so that AD = this + b·Y' },
    { label: 'Multiplier', value: round(m.k, 6), hint: `1 ÷ (1 − MPC) = 1 ÷ MPS, with MPS = ${num(1 - v.mpc)}` },
    { label: 'Tax multiplier', value: round(m.taxMultiplier, 6), hint: '−MPC ÷ (1 − MPC): the change in income for a rise of 1 in lump-sum taxes' },
    { label: 'Break-even income', value: round(m.breakEven, 6), hint: 'Saving is zero: consumption equals disposable income (C = Y when there is no tax)' },
    { label: 'Average propensity to consume (APC)', value: share(eq.c), hint: 'Consumption ÷ disposable income' },
    { label: 'Average propensity to save (APS)', value: share(eq.s), hint: 'Saving ÷ disposable income' },
  ];
  const marks = new Map();
  const mark = (income, label) => marks.set(round(income, 6), [...(marks.get(round(income, 6)) ?? []), label]);
  mark(eq.income, 'Equilibrium');
  mark(m.breakEven, 'Break-even');
  if (v.fullEmp != null) {
    mark(v.fullEmp, 'Full employment');
    const g = employmentGap(eq.income, v.fullEmp, v.mpc);
    rows.push({ label: 'Full-employment income less Y*', value: round(g.shortfall, 6), hint: 'Positive: output is below full employment' });
    if (g.kind === 'none') rows.push({ label: 'Gap in aggregate demand', value: 'None: the economy is at its full-employment income' });
    else {
      const deflation = g.kind === 'deflationary';
      rows.push(
        { label: `${deflation ? 'Deflationary' : 'Inflationary'} gap`, value: round(g.gap, 6), hint: `${deflation ? 'Shortfall' : 'Excess'} of aggregate demand at the full-employment income: income gap × (1 − MPC)` },
        { label: `${deflation ? 'Raise' : 'Cut'} autonomous spending by`, value: round(g.gap, 6), hint: 'Equal to the gap: income gap ÷ multiplier' },
        { label: `Or ${deflation ? 'cut' : 'raise'} lump-sum taxes by`, value: round(g.taxChange, 6), hint: 'Income gap ÷ tax multiplier, ignoring the sign' },
      );
    }
  }
  return {
    rows,
    table: {
      caption: 'Aggregate demand schedule around the equilibrium',
      head: ['Income Y', 'Consumption C', 'Saving S', 'I + G + NX', 'AD = C + I + G + NX', 'AD − Y', 'Mark'],
      fmt: ['num', 'num', 'num', 'num', 'num', 'num', 'raw'],
      rows: incomeWindow(eq.income, v.step, [...marks.keys()]).map((y) => {
        const p = m.at(y);
        return [...[y, p.c, p.s, m.injections, p.ad, p.excess].map((x) => round(x, 4)), (marks.get(y) ?? []).join(', ')];
      }),
    },
  };
}

export default [
  {
    id: 'consumer-equilibrium-mu-schedule', name: 'Consumer equilibrium from utility schedules', type: 'calc', group: CONSUMER,
    desc: 'Utility-maximising bundle from marginal or total utility schedules, prices and income, with MU per rupee and total utility.',
    keywords: ['consumer equilibrium', 'equi marginal utility', 'law of diminishing marginal utility', 'marginal utility per rupee', 'mux/px = muy/py', 'cardinal utility approach', 'utility schedule', 'consumer’s equilibrium two goods', 'marshall law of equi marginal utility', 'upbhokta santulan', 'class 12 economics'],
    inputs: [
      S('schedType', 'The schedules give', [['mu', 'Marginal utility of each unit'], ['tu', 'Total utility after each unit']]),
      T('muX', 'Good X: utility of the 1st, 2nd, 3rd … unit', '16, 14, 12, 10, 8, 6', { maxLength: 500, help: '1 to 20 values separated by commas' }),
      T('muY', 'Good Y: utility of the 1st, 2nd, 3rd … unit', '15, 12, 9, 6, 3, 1', { maxLength: 500, help: '1 to 20 values separated by commas' }),
      N('px', 'Price of X', 2, { unit: '₹', gt: 0, max: 1e9 }),
      N('py', 'Price of Y', 3, { unit: '₹', gt: 0, max: 1e9 }),
      N('income', 'Income (budget)', 16, { unit: '₹', gt: 0, max: 1e12 }),
    ],
    compute: consumerOutput,
    formula: 'Cardinal approach: when total utility is given, MUₙ = TUₙ − TUₙ₋₁ (MU₁ = TU₁).\nEvery bundle (x, y) with Px·x + Py·y ≤ income is tried within the two schedules and the one with the highest total utility is kept (ties: the lower spend).\nMarshall’s law of equi-marginal utility: at the optimum MUx ÷ Px = MUy ÷ Py = marginal utility of money, and all income is spent. With whole units the two ratios are often only close.',
    note: 'The utility schedules are your own figures: cardinal utility is a textbook assumption. For the ordinal, indifference-curve approach see Utility maximisation (Cobb–Douglas).',
  },
  {
    id: 'keynesian-income-determination', name: 'Keynesian income determination (C = a + bY)', type: 'calc', group: FISCAL,
    desc: 'Equilibrium income, saving, multiplier and break-even income from a consumption function, with an AD schedule and income gaps.',
    keywords: ['income determination', 'equilibrium level of income', 'consumption function', 'saving function', 'keynesian cross', 'aggregate demand schedule', 'deflationary gap', 'inflationary gap', 'break even income', 'ad as', 'class 12 macroeconomics', 'ncert'],
    inputs: [
      N('a', 'Autonomous consumption (a)', 100, { min: 0, max: 1e12 }),
      N('mpc', 'Marginal propensity to consume (b)', 0.75, { gt: 0, lt: 1 }),
      N('invest', 'Investment (I)', 200, { min: 0, max: 1e12 }),
      N('govt', 'Government spending (G)', 0, { min: 0, max: 1e12 }),
      N('tax', 'Lump-sum taxes (T)', 0, { min: 0, max: 1e12 }),
      N('netExp', 'Net exports (X − M)', 0, { min: -1e12, max: 1e12 }),
      N('fullEmp', 'Full-employment income (optional)', 1500, { optional: true, min: 0, max: 1e13, help: 'Leave blank to skip the deflationary or inflationary gap' }),
      N('step', 'Table step', 100, { gt: 0, max: 1e12, help: 'Gap between incomes in the schedule' }),
    ],
    compute: keynesianOutput,
    formula: 'Y = C + I + G + NX with C = a + b(Y − T), so Y* = (a − bT + I + G + NX) ÷ (1 − b) and the multiplier is 1 ÷ (1 − b).\nS = Y − T − C; at equilibrium S + T = I + G + NX. Break-even income (S = 0): a ÷ (1 − b) + T.\nDeflationary gap = (Yf − Y*)(1 − b) when Y* < Yf; inflationary gap = (Y* − Yf)(1 − b) when Y* > Yf. The change in autonomous spending needed is (Yf − Y*) ÷ multiplier.',
    note: 'A simple model with fixed investment, government spending, lump-sum taxes and net exports. Use one unit for every amount (textbooks use ₹ crore).',
  },
];
