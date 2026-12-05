import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/economics-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { marginalUtilities, firstRise, consumerEquilibrium } from '../../site/src/lib/economics-utility.js';
import { keynesian, employmentGap, incomeWindow } from '../../site/src/lib/economics-keynes.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, values, label) => {
  const row = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(row, `${id}: no row starting "${label}"`);
  return row.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

test('every tool sits in a declared Economics topic', () => {
  const groups = { 'consumer-equilibrium-mu-schedule': 'Consumer theory', 'keynesian-income-determination': 'Multipliers and fiscal policy' };
  for (const [id, group] of Object.entries(groups)) assert.equal(tool(id).group, group, id);
  for (const t of tools) assert.ok(CATEGORY_BY_ID.economics.topics.includes(t.group), `${t.id}: ${t.group}`);
});

// ---------- Consumer equilibrium from utility schedules ----------

const CE = 'consumer-equilibrium-mu-schedule';

test('consumer equilibrium: the defaults give 5 of X and 2 of Y, MU ÷ P = 4 for both, total utility 87', () => {
  assert.equal(val(CE, {}, 'Units of X'), 5);
  assert.equal(val(CE, {}, 'Units of Y'), 2);
  assert.equal(val(CE, {}, 'Money spent'), 16);
  assert.equal(val(CE, {}, 'Money left'), 0);
  assert.equal(val(CE, {}, 'MUx'), 4);
  assert.equal(val(CE, {}, 'MUy'), 4);
  assert.equal(val(CE, {}, 'Total utility'), 87);
  assert.equal(val(CE, {}, 'Marginal utility of money'), 4);
  assert.match(val(CE, {}, 'Equilibrium condition'), /^Holds: MUx ÷ Px = MUy ÷ Py = 4/);
  assert.equal(val(CE, {}, 'Equilibrium bundle'), '5 units of X and 2 units of Y');
  const { table } = calc(CE);
  assert.equal(table.rows.length, 6);
  assert.deepEqual(table.rows[0], [1, 16, 8, 16, 15, 5, 15, 'X and Y']);
  assert.deepEqual(table.rows[4].slice(1, 4), [8, 4, 60]);
  assert.deepEqual(table.rows.map((r) => r[7]), ['X and Y', 'X and Y', 'X', 'X', 'X', '']);
  assert.equal(calc(CE).note, undefined);
});

test('consumer equilibrium: total utility schedules give the same answer as the marginal ones', () => {
  const totals = { schedType: 'tu', muX: '16, 30, 42, 52, 60, 66', muY: '15, 27, 36, 42, 45, 46' };
  assert.equal(val(CE, totals, 'Units of X'), 5);
  assert.equal(val(CE, totals, 'Units of Y'), 2);
  assert.equal(val(CE, totals, 'Total utility'), 87);
  assert.deepEqual(marginalUtilities([16, 30, 42, 52], 'tu'), [16, 14, 12, 10]);
  assert.deepEqual(marginalUtilities([10.1, 18.3, 24.6], 'tu'), [10.1, 8.2, 6.3]);
  assert.deepEqual(marginalUtilities([3, 2, 1], 'mu'), [3, 2, 1]);
});

test('consumer equilibrium: the result matches a brute-force search over every affordable bundle', () => {
  let seed = 12345;
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const int = (lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
  for (let trial = 0; trial < 200; trial++) {
    const schedule = () => Array.from({ length: int(1, 8) }, () => int(1, 20)).sort((a, b) => b - a);
    const muX = schedule();
    const muY = schedule();
    const px = int(1, 5);
    const py = int(1, 5);
    const income = Math.max(int(1, 30), Math.min(px, py));
    const bundles = [];
    for (let x = 0; x <= muX.length; x++) for (let y = 0; y <= muY.length; y++) if (px * x + py * y <= income) bundles.push({ x, y, spend: px * x + py * y, tu: sum(muX.slice(0, x)) + sum(muY.slice(0, y)) });
    const top = Math.max(...bundles.map((b) => b.tu));
    const cheapest = Math.min(...bundles.filter((b) => b.tu === top).map((b) => b.spend));
    const e = consumerEquilibrium(muX, muY, px, py, income);
    assert.equal(e.tu, top, `${muX} | ${muY} | ${px} ${py} ${income}`);
    assert.equal(e.spend, cheapest);
    assert.equal(e.tu, sum(muX.slice(0, e.x)) + sum(muY.slice(0, e.y)));
    assert.ok(e.spend <= income);
  }
});

test('consumer equilibrium: whole units can leave the two ratios unequal, and the table marks the bought units', () => {
  const v = { muX: '10, 8, 6, 4, 2', muY: '9, 7, 5, 3, 1', px: '1', py: '1', income: '5' };
  assert.equal(val(CE, v, 'Units of X'), 3);
  assert.equal(val(CE, v, 'Units of Y'), 2);
  assert.equal(val(CE, v, 'Total utility'), 40);
  assert.equal(val(CE, v, 'MUx'), 6);
  assert.equal(val(CE, v, 'MUy'), 7);
  assert.match(val(CE, v, 'Equilibrium condition'), /^Not met exactly: MUx ÷ Px is 6 but MUy ÷ Py is 7/);
  assert.equal(val(CE, v, 'Marginal utility of money'), 'Between 6 and 7');
  assert.deepEqual(calc(CE, v).table.rows.map((r) => r[7]), ['X and Y', 'X and Y', 'X', '', '']);
});

test('consumer equilibrium: a good that is not bought, money left over and unit ties are explained', () => {
  const corner = { muX: '10, 8, 6', muY: '20, 10', px: '1', py: '5', income: '3' };
  assert.equal(val(CE, corner, 'Units of Y'), 0);
  assert.equal(val(CE, corner, 'MUy'), 'No Y is bought');
  assert.match(val(CE, corner, 'Equilibrium condition'), /only X is bought/);
  assert.equal(val(CE, corner, 'Marginal utility of money'), 6);
  const left = { muX: '10, 8, 6', muY: '10, 8, 6', px: '4', py: '4', income: '10' };
  assert.equal(val(CE, left, 'Money left'), 2);
  assert.match(val(CE, left, 'Equilibrium condition'), /₹2\.00 of income is left unspent/);
  assert.equal(val(CE, { muX: '5, 0', muY: '1', px: '1', py: '9', income: '3' }, 'Units of X'), 1);
  assert.equal(val(CE, { muX: '5, -2, 1', muY: '1', px: '1', py: '9', income: '3' }, 'Units of X'), 1);
  const floating = { muX: '10, 9, 8', muY: '1', px: '0.1', py: '0.2', income: '0.3' };
  assert.equal(val(CE, floating, 'Units of X'), 3);
  assert.equal(val(CE, floating, 'Money left'), 0);
});

test('consumer equilibrium: a schedule that does not diminish gets a warning', () => {
  const rising = calc(CE, { muX: '5, 8, 3', muY: '9, 6, 3', px: '1', py: '1', income: '4' });
  assert.match(rising.note, /Marginal utility of X rises at unit 2 \(5 to 8\)/);
  assert.doesNotMatch(rising.note, /of Y rises/);
  assert.equal(firstRise([9, 7, 7, 5]), -1);
  assert.equal(firstRise([9, 7, 8]), 2);
  const totals = calc(CE, { schedType: 'tu', muX: '5, 13, 16', muY: '9, 15, 18', px: '1', py: '1', income: '4' });
  assert.match(totals.note, /rises at unit 2 \(5 to 8\)/);
});

test('consumer equilibrium: schedules that cannot be used are rejected with a reason', () => {
  fails(CE, { income: '1', px: '5', py: '5' }, /buys nothing/);
  fails(CE, { muX: '-1, -2', muY: '0' }, /buys nothing/);
  fails(CE, { muX: Array.from({ length: 21 }, (_, k) => 30 - k).join(', ') }, /at most 20 values/);
  fails(CE, { muX: '5, x, 3' }, /Good X: "x" is not a number/);
  fails(CE, { muY: '' }, /required/);
  fails(CE, { muY: '2e9, 1' }, /between −1,000,000,000/);
  fails(CE, { px: '0' }, /greater than 0/);
});

// ---------- Keynesian income determination ----------

const KY = 'keynesian-income-determination';

test('Keynesian: the defaults give Y* = 1,200, C = 1,000, S = 200, multiplier 4 and a deflationary gap of 75', () => {
  assert.equal(val(KY, {}, 'Equilibrium income'), 1200);
  assert.equal(val(KY, {}, 'Consumption'), 1000);
  assert.equal(val(KY, {}, 'Saving'), 200);
  assert.equal(val(KY, {}, 'Check'), '200 = 200');
  assert.equal(val(KY, {}, 'Autonomous spending'), 300);
  assert.equal(val(KY, {}, 'Multiplier'), 4);
  assert.equal(val(KY, {}, 'Tax multiplier'), -3);
  assert.equal(val(KY, {}, 'Break-even'), 400);
  near(val(KY, {}, 'Average propensity to consume'), 0.8333, 1e-4);
  near(val(KY, {}, 'Average propensity to save'), 0.1667, 1e-4);
  assert.equal(val(KY, {}, 'Full-employment income less'), 300);
  assert.equal(val(KY, {}, 'Deflationary gap'), 75);
  assert.equal(val(KY, {}, 'Raise autonomous spending by'), 75);
  assert.equal(val(KY, {}, 'Or cut lump-sum taxes by'), 100);
});

test('Keynesian: NCERT example C = 100 + 0.75Y with I = 50 gives Y* = 600, C = 550, S = 50', () => {
  const v = { invest: '50', fullEmp: '' };
  assert.equal(val(KY, v, 'Equilibrium income'), 600);
  assert.equal(val(KY, v, 'Consumption'), 550);
  assert.equal(val(KY, v, 'Saving'), 50);
  assert.ok(!calc(KY, v).rows.some((r) => /gap|Full-employment/.test(r.label)));
  const five = { mpc: '0.8', fullEmp: '' };
  assert.equal(val(KY, { ...five, invest: '50' }, 'Equilibrium income'), 750);
  assert.equal(val(KY, { ...five, invest: '100' }, 'Equilibrium income') - 750, 250);
});

test('Keynesian: government, lump-sum taxes and net exports (a 100, b 0.8, I 50, G 100, T 100, NX −20)', () => {
  const v = { a: '100', mpc: '0.8', invest: '50', govt: '100', tax: '100', netExp: '-20', fullEmp: '' };
  assert.equal(val(KY, v, 'Equilibrium income'), 750);
  assert.equal(val(KY, v, 'Consumption'), 620);
  assert.equal(val(KY, v, 'Saving'), 30);
  assert.equal(val(KY, v, 'Check'), '130 = 130');
  assert.equal(val(KY, v, 'Autonomous spending'), 150);
  assert.equal(val(KY, v, 'Multiplier'), 5);
  assert.equal(val(KY, v, 'Tax multiplier'), -4);
  near(val(KY, v, 'Average propensity to consume'), 620 / 650, 1e-4);
  const m = keynesian({ a: 100, mpc: 0.8, invest: 50, govt: 100, tax: 100, netExp: -20 });
  near(m.breakEven, 100 / 0.2 + 100);
  near(m.at(m.breakEven).s, 0, 1e-9);
  near(m.at(m.y).excess, 0, 1e-9);
});

test('Keynesian: the gap is the spending change that closes it, and the tax change does the same job', () => {
  const inflation = { fullEmp: '1000' };
  assert.equal(val(KY, inflation, 'Inflationary gap'), 50);
  assert.equal(val(KY, inflation, 'Cut autonomous spending by'), 50);
  near(val(KY, inflation, 'Or raise lump-sum taxes by'), 50 / 0.75);
  assert.equal(val(KY, inflation, 'Full-employment income less'), -200);
  assert.equal(val(KY, { invest: '150' }, 'Equilibrium income'), 1000);
  near(val(KY, { tax: String(50 / 0.75) }, 'Equilibrium income'), 1000);
  assert.equal(val(KY, { invest: '275' }, 'Equilibrium income'), 1500);
  assert.match(val(KY, { fullEmp: '1200' }, 'Gap in aggregate demand'), /^None/);
  const g = employmentGap(1200, 1500, 0.75);
  assert.deepEqual([g.kind, g.shortfall, g.gap], ['deflationary', 300, 75]);
  assert.equal(employmentGap(1200, 1000, 0.75).kind, 'inflationary');
});

test('Keynesian: the schedule is ascending, marks the equilibrium, break-even and full employment, and AD − Y falls with income', () => {
  const { table } = calc(KY);
  assert.deepEqual(table.head.slice(0, 2), ['Income Y', 'Consumption C']);
  assert.ok(table.rows.length <= 14);
  const incomes = table.rows.map((r) => r[0]);
  assert.deepEqual(incomes, [...incomes].sort((a, b) => a - b));
  assert.deepEqual(table.rows.filter((r) => r[6]).map((r) => [r[0], r[6]]), [[400, 'Break-even'], [1200, 'Equilibrium'], [1500, 'Full employment']]);
  const eq = table.rows.find((r) => r[6] === 'Equilibrium');
  assert.deepEqual([eq[1], eq[2], eq[3], eq[4], eq[5]], [1000, 200, 200, 1200, 0]);
  for (const r of table.rows) {
    near(r[4], r[1] + r[3]);
    near(r[5], r[4] - r[0]);
    near(r[2], r[0] - r[1]);
  }
  for (let k = 1; k < 8; k++) near(table.rows[k][5] - table.rows[k - 1][5], -(incomes[k] - incomes[k - 1]) * 0.25, 1e-9);
  const odd = calc(KY, { invest: '210', step: '50', fullEmp: '' }).table;
  assert.ok(odd.rows.some((r) => r[0] === 1240 && r[6] === 'Equilibrium'));
  assert.deepEqual(incomeWindow(40, 100), [0, 40, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  assert.equal(new Set(incomeWindow(1200, 100, [1200, 400])).size, incomeWindow(1200, 100, [1200, 400]).length);
});

test('Keynesian: impossible combinations are explained', () => {
  fails(KY, { netExp: '-1000' }, /negative because autonomous spending/);
  fails(KY, { a: '0', invest: '0', tax: '10' }, /negative/);
  fails(KY, { a: '100', invest: '100', tax: '300', mpc: '0.5' }, /taxes are larger than the equilibrium income/);
  fails(KY, { mpc: '1' }, /less than 1/);
  fails(KY, { mpc: '0' }, /greater than 0/);
  fails(KY, { step: '0' }, /greater than 0/);
  fails(KY, { a: '-1' }, /at least 0/);
  assert.throws(() => keynesian({ a: 0, mpc: 0.5, invest: 0, govt: 0, tax: 0, netExp: -5 }), /negative/);
});
