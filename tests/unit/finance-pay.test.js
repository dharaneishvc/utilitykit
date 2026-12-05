import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { gratuity, ctcBreakup, hraExemption, leaveEncashment, epfCorpus } from '../../site/src/lib/finance-pay.js';

const tools = await loadTools({ cats: ['finance'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const row = label == null ? rows[0] : rows.find((x) => x.label === label);
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const fails = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};

test('lib: gratuity rounds a part-year only above the threshold and applies the cap', () => {
  const base = { wage: 20000, years: 15, months: 0, days: 15, divisor: 26, roundAbove: 6, cap: null };
  near(gratuity(base).payable, 173076.92); // 20000 × 15 / 26 × 15
  assert.equal(gratuity({ ...base, months: 6 }).counted, 15);
  assert.equal(gratuity({ ...base, months: 7 }).counted, 16);
  assert.equal(gratuity({ ...base, months: 11, roundAbove: null }).counted, 15);
  near(gratuity({ ...base, divisor: 30, roundAbove: null }).payable, 150000);
  const capped = gratuity({ ...base, wage: 200000, years: 30, cap: 2000000 });
  near(capped.full, 3461538.46);
  assert.equal(capped.payable, 2000000);
});

test('lib: CTC breakup of the default offer, the PF ceiling and impossible splits', () => {
  const v = { ctc: 1200000, basicPct: 40, hraPct: 50, pfPct: 12, pfCap: null, gratPct: 4.81, variable: 0, otherCost: 0 };
  const b = ctcBreakup(v);
  near(b.basic + b.hra + b.special, b.gross);
  near(b.gross + 12 * b.pfMonthly + b.gratuityCost, v.ctc);
  near(ctcBreakup({ ...v, pfCap: 15000 }).pfMonthly, 1800);
  near(ctcBreakup({ ...v, pfCap: 100000 }).pfMonthly, 4800); // ceiling above basic changes nothing
  assert.throws(() => ctcBreakup({ ...v, basicPct: 95 }), /lower the basic or HRA/);
  assert.throws(() => ctcBreakup({ ...v, variable: 1200000 }), /leave nothing/);
});

test('lib: CTC breakup always adds back up to the CTC', () => {
  let seed = 5;
  const next = (lo, hi) => lo + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (hi - lo);
  let valid = 0;
  for (let i = 0; i < 200; i++) {
    const ctc = next(2e5, 5e7);
    const v = {
      ctc, basicPct: next(20, 60), hraPct: next(0, 50), pfPct: next(0, 12), pfCap: i % 2 ? next(5000, 30000) : null,
      gratPct: next(0, 5), variable: ctc * next(0, 0.2), otherCost: ctc * next(0, 0.05),
    };
    let b;
    try {
      b = ctcBreakup(v);
    } catch (e) {
      assert.match(e.message, /lower the basic or HRA|leave nothing/);
      continue;
    }
    valid++;
    near(b.basic + b.hra + b.special, b.gross, 1e-6);
    near(b.gross + 12 * b.pfMonthly + b.gratuityCost + v.variable + v.otherCost, ctc, 1e-6);
    assert.ok(b.special >= 0 && b.pfMonthly >= 0);
  }
  assert.ok(valid > 100, `${valid} valid cases`);
});

test('lib: leave encashment and the day cap', () => {
  const e = leaveEncashment({ pay: 50000, days: 20, divisor: 30, cap: 15 });
  near(e.amount, 25000);
  assert.equal(e.over, 5);
  assert.equal(leaveEncashment({ pay: 50000, days: 20, divisor: 30, cap: null }).over, 0);
});

test('lib: EPF corpus matches a month-by-month rebuild', () => {
  const rebuild = (p) => {
    let balance = p.opening;
    let wage = p.wage;
    for (let year = 0; year < p.years; year++) {
      const monthly = (p.empPct / 100) * wage + ((p.erPct / 100) * wage - (p.epsPct / 100) * Math.min(wage, p.epsCeiling ?? Infinity));
      let credited = 0;
      let pending = 0; // contributions of the year so far, which earn interest from the next month
      for (let m = 0; m < 12; m++) {
        credited += ((balance + pending) * p.ratePct) / 1200;
        pending += monthly;
      }
      balance += pending + credited;
      wage *= 1 + p.raisePct / 100;
    }
    return balance;
  };
  const p = { wage: 30000, empPct: 12, erPct: 12, epsPct: 8.33, epsCeiling: 15000, opening: 50000, ratePct: 8.25, years: 12, raisePct: 6 };
  const r = epfCorpus(p);
  near(r.balance, rebuild(p), 1e-6);
  assert.equal(r.rows.length, 12);
  near(r.rows.at(-1).balance, r.balance, 1e-9);
  near(r.total.interest + r.total.employee + r.total.employer + p.opening, r.balance, 1e-6);
  let seed = 3;
  const next = (lo, hi) => lo + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (hi - lo);
  for (let i = 0; i < 40; i++) {
    const q = {
      wage: next(5000, 250000), empPct: next(0, 20), erPct: next(9, 20), epsPct: next(0, 8.5), epsCeiling: i % 3 ? next(5000, 30000) : null,
      opening: next(0, 1e6), ratePct: next(0, 12), years: 1 + Math.floor(next(0, 40)), raisePct: next(0, 15),
    };
    near(epfCorpus(q).balance, rebuild(q), 1e-5);
  }
});

test('gratuity calculator: textbook figures', () => {
  const id = 'gratuity-calculator';
  near(val(id, {}), 317307.69); // 50,000 × 15/26 × 11 (10 years 7 months counts as 11)
  assert.equal(val(id, {}, 'Years of service counted'), 11);
  near(val(id, {}, 'Gratuity for each year of service'), 28846.15);
  near(val(id, { wage: '20000', years: '15', months: '0' }), 173076.92);
  assert.equal(val(id, { years: '10', months: '6' }, 'Years of service counted'), 10);
  near(val(id, { years: '10', months: '7', divisor: '30', roundAbove: '' }), 250000); // not covered by the Act: 15/30, completed years
  assert.equal(val(id, { years: '0', months: '0' }), 0);
  const capped = { wage: '200000', years: '30', months: '0', cap: '20,00,000' };
  assert.equal(val(id, capped), 2000000);
  near(val(id, capped, 'Amount before the cap'), 3461538.46);
  assert.equal(val(id, capped, 'Cap applied?'), 'Yes');
  assert.equal(val(id, { ...capped, cap: '5000000' }, 'Cap applied?'), 'No');
  assert.equal(out(id, {}).rows.some((r) => r.label === 'Cap applied?'), false);
  assert.match(tool(id).note, /Check the current rule/i);
});

test('lib: HRA exemption is the least of three limits, with the first winning a tie', () => {
  const base = { basic: 50000, hra: 20000, rent: 18000, cityPct: 50, rentPct: 10, months: 12 };
  assert.deepEqual(hraExemption(base), { limits: [240000, 300000, 156000], exempt: 156000, taxable: 84000, least: 2 });
  assert.equal(hraExemption({ ...base, rent: 40000 }).least, 0);
  assert.equal(hraExemption({ ...base, basic: 30000, rent: 25000 }).least, 1);
  const tie = hraExemption({ ...base, cityPct: 40, rent: 40000 }); // 40% of 50,000 × 12 is exactly the HRA received
  assert.equal(tie.least, 0);
  assert.equal(tie.exempt, 240000);
  assert.equal(tie.taxable, 0);
  assert.equal(hraExemption({ ...base, rent: 4000 }).exempt, 0, 'rent below the rent share is never negative');
});

test('HRA exemption calculator: textbook figures and edge cases', () => {
  const id = 'hra-exemption-calculator';
  near(val(id, {}), 156000); // rent 18,000 − 10% of 50,000 = 13,000 a month
  near(val(id, {}, 'Exempt HRA per month'), 13000);
  near(val(id, {}, 'Taxable HRA'), 84000);
  assert.equal(val(id, {}, 'Limit that applies'), 'Rent paid minus 10% of basic plus DA');
  assert.deepEqual(out(id, {}).table.rows, [['HRA received', 240000, ''], ['50% of basic plus DA', 300000, ''], ['Rent paid minus 10% of basic plus DA', 156000, 'Least']]);
  near(val(id, { rent: '40000' }), 240000); // the HRA received is the least
  near(val(id, { rent: '40000' }, 'Taxable HRA'), 0);
  near(val(id, { basic: '30000', rent: '25000' }), 180000); // 50% of 30,000 × 12
  near(val(id, { cityPct: '40' }), 156000); // non-metro share
  near(val(id, { months: '6' }), 78000);
  assert.equal(val(id, { rent: '4000' }), 0);
  assert.match(out(id, { rent: '4000' }).rows.find((r) => r.label === 'Limit that applies').hint, /nothing is exempt/);
  assert.equal(val(id, { rent: '0' }), 0);
  assert.equal(val(id, { hra: '0' }), 0);
  fails(id, { basic: '0' }, /greater than 0/);
  fails(id, { months: '13' }, /at most 12/);
  assert.match(tool(id).note, /check the current rule/i);
});

test('CTC to in-hand: default breakup and take-home', () => {
  const id = 'ctc-to-in-hand-salary-calculator';
  near(val(id, {}), 88276); // gross 93,276 − PF 4,800 − professional tax 200
  near(val(id, {}, 'Monthly gross salary'), 93276);
  near(val(id, {}, 'Annual take-home'), 88276 * 12);
  near(val(id, {}, 'Monthly deductions'), 5000);
  const { table } = out(id, {});
  const row = (item) => table.rows.find((r) => r[0] === item);
  assert.deepEqual(row('Basic pay'), ['Basic pay', 'Pay', 40000, 480000]);
  assert.deepEqual(row('Special allowance'), ['Special allowance', 'Pay', 33276, 399312]);
  assert.deepEqual(row('Employer PF'), ['Employer PF', 'Employer cost', 4800, 57600]);
  assert.equal(row('CTC')[3], 1200000);
  assert.equal(row('Variable pay'), undefined, 'zero lines are left out');
  near(row('Gratuity provision')[3], 23088);
});

test('CTC to in-hand: PF ceiling, variable pay and typed deductions', () => {
  const id = 'ctc-to-in-hand-salary-calculator';
  near(val(id, { pfCap: '15000' }), 94276); // PF 1,800 instead of 4,800 and the CTC saving goes to salary
  near(val(id, { pfPct: '0', gratPct: '0' }), 99800);
  near(val(id, { variable: '120000' }), 78276);
  near(val(id, { tds: '5000', other: '1000' }), 82276);
  assert.equal(out(id, { variable: '120000' }).table.rows.find((r) => r[0] === 'Variable pay')[3], 120000);
  fails(id, { basicPct: '90' }, /lower the basic or HRA/);
  fails(id, { variable: '1200000' }, /leave nothing/);
  fails(id, { tds: '1000000' }, /deductions are more than/);
  fails(id, { ctc: '0' }, /greater than 0/);
});

test('leave encashment: policy divisor and cap', () => {
  const id = 'leave-encashment-calculator';
  near(val(id, {}), 33333.33);
  near(val(id, {}, 'Per-day rate'), 1666.67);
  near(val(id, { divisor: '26' }), 38461.54);
  assert.equal(val(id, { cap: '15' }), 25000);
  assert.equal(val(id, { cap: '15' }, 'Days encashed'), 15);
  assert.equal(val(id, { cap: '15' }, 'Days left unencashed (above the cap)'), 5);
  assert.equal(val(id, { cap: '300' }, 'Days encashed'), 20);
  assert.equal(val(id, { days: '0' }), 0);
  assert.equal(out(id, {}).rows.some((r) => r.label.startsWith('Days left')), false);
  fails(id, { divisor: '0' }, /at least 1/);
});

test('EPF corpus: first year, opening balance, rates typed by the user', () => {
  const id = 'epf-corpus-calculator';
  const { table, rows } = out(id, {});
  assert.deepEqual(table.rows[0], [1, 30000, 71406, 2618.22, 74024.22]); // 5,950.50 a month; interest on 0, 1 … 11 months of contributions
  assert.equal(table.rows.length, 25);
  near(rows[0].value, 9200163.59, 0.5);
  near(val(id, {}, 'Employer share diverted to EPS'), 8.33 / 100 * 15000 * 12 * 25);
  near(val(id, { years: '1', raisePct: '0', empPct: '0', erPct: '0', epsPct: '0', opening: '100000' }), 108000);
  near(val(id, { years: '3', ratePct: '0', raisePct: '0' }), 3 * 71406);
  near(val(id, { years: '1', raisePct: '0', epsCeiling: '' }, 'Employer share diverted to EPS'), 0.0833 * 30000 * 12);
  near(val(id, {}, 'Monthly wage in the last year'), 96753, 0.01);
  fails(id, { erPct: '3' }, /pension/);
  near(val(id, { erPct: '5', years: '1', raisePct: '0' }, 'Total employer contributions to EPF'), 12 * (0.05 * 30000 - 0.0833 * 15000));
});

test('every pack tool sits in a topic declared for its subject', () => {
  const topics = CATEGORIES.find((c) => c.id === 'finance').topics;
  const groups = {
    'gratuity-calculator': 'Salary and pay', 'ctc-to-in-hand-salary-calculator': 'Salary and pay', 'hra-exemption-calculator': 'Salary and pay', 'leave-encashment-calculator': 'Salary and pay',
    'epf-corpus-calculator': 'Savings and deposits',
  };
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(topics.includes(group), `${group} is not declared in categories.js`);
  }
});
