import { fail, round } from '../core/kit.js';
import { N, I } from '../lib/inputs.js';
import { M } from '../lib/finance-fields.js';
import { gratuity, ctcBreakup, hraExemption, leaveEncashment, epfCorpus } from '../lib/finance-pay.js';

const CHECK = 'Check the current rule.';
const perMonth = '₹ / month';
const perYear = '₹ / year';

export default [
  {
    id: 'gratuity-calculator', name: 'Gratuity calculator', type: 'calc', group: 'Salary and pay',
    desc: 'Gratuity from last drawn basic plus DA and years of service using the 15/26 formula, with every figure editable.',
    keywords: ['gratuity calculator', 'gratuity formula', 'payment of gratuity act', '15/26 formula', 'retirement gratuity', 'last drawn salary basic da', '5 years service gratuity', 'upadan', 'gratuity kaise nikale', 'gratuty calculator', 'hr payroll', 'mba hr'],
    inputs: [
      N('wage', 'Last drawn monthly wage (basic + DA)', 50000, { unit: perMonth, gt: 0, max: 1e9 }),
      I('years', 'Completed years of service', 10, { min: 0, max: 60 }),
      I('months', 'Extra months', 7, { min: 0, max: 11 }),
      N('days', 'Days of wages for each year of service', 15, { gt: 0, max: 365, help: `Statutory figure. ${CHECK}` }),
      N('divisor', 'Days in a month for the daily wage', 26, { gt: 0, max: 31, help: `26 for monthly-rated staff under the Act; some employers use 30. ${CHECK}` }),
      N('roundAbove', 'Count extra months as a full year above', 6, { optional: true, min: 0, max: 11, unit: 'months', help: `Blank counts completed years only. ${CHECK}` }),
      N('cap', 'Maximum gratuity (cap)', null, { optional: true, min: 0, max: 1e13, unit: '₹', help: `Blank means no cap; type the current limit if one applies. ${CHECK}` }),
    ],
    compute(v) {
      const g = gratuity(v);
      const roundedUp = g.counted > v.years;
      return [
        M('Gratuity payable', g.payable),
        {
          label: 'Years of service counted', value: g.counted, fmt: 'int',
          hint: roundedUp ? `${v.months} extra months count as a full year` : v.months ? `${v.months} extra months are not counted` : undefined,
        },
        M('Gratuity for each year of service', g.perYear),
        M('Daily wage', v.wage / v.divisor),
        ...(v.cap == null ? [] : [M('Amount before the cap', g.full), { label: 'Cap applied?', value: g.full > v.cap ? 'Yes' : 'No' }]),
      ];
    },
    formula: 'Gratuity = last drawn wage × days ÷ divisor × years counted\nThe defaults are the Payment of Gratuity Act figures for monthly-rated staff: 15 days, a 26-day month, and a part-year above six months counted as a full year. Employers outside the Act often use 30 and completed years only.',
    note: 'Educational estimate. Gratuity is generally payable after a minimum period of continuous service (five years is usual, with exceptions such as death or disablement). The wage definition, formula and any cap can change or differ by employer, so check the current rule and confirm with your employer.',
  },
  {
    id: 'ctc-to-in-hand-salary-calculator', name: 'CTC to in-hand salary calculator', type: 'calc', group: 'Salary and pay',
    desc: 'Split annual CTC into basic, HRA and special allowance and find monthly take-home from the deductions you enter.',
    keywords: ['ctc to in hand', 'take home salary calculator', 'ctc breakup', 'salary structure', 'basic hra special allowance', 'pf deduction', 'lpa to monthly salary', 'in hand salary', 'salary slip', 'vetan', 'offer letter comparison', 'campus placement salary'],
    inputs: [
      N('ctc', 'Annual CTC', 1200000, { unit: perYear, gt: 0, max: 1e11 }),
      N('basicPct', 'Basic pay', 40, { unit: '% of CTC', min: 1, max: 100 }),
      N('hraPct', 'HRA', 50, { unit: '% of basic', min: 0, max: 100 }),
      N('pfPct', 'PF rate (employee and employer each)', 12, { unit: '%', min: 0, max: 30, help: `Charged on basic pay; 0 means no PF. ${CHECK}` }),
      N('pfCap', 'PF wage ceiling', null, { optional: true, min: 0, max: 1e9, unit: perMonth, help: `Blank means PF on the full basic. ${CHECK}` }),
      N('gratPct', 'Employer gratuity provision', 4.81, { unit: '% of basic', min: 0, max: 100, help: `15/26 ÷ 12 is about 4.81%; 0 if your CTC leaves it out. ${CHECK}` }),
      N('variable', 'Variable pay inside CTC', 0, { unit: perYear, min: 0, max: 1e11, help: 'Paid outside the monthly salary.' }),
      N('otherCost', 'Other employer costs inside CTC', 0, { unit: perYear, min: 0, max: 1e11, help: 'Insurance, bonus, meal cards and so on.' }),
      N('pt', 'Professional tax', 200, { unit: perMonth, min: 0, max: 1e6, help: `Set by your state. ${CHECK}` }),
      N('tds', 'Income tax (TDS)', 0, { unit: perMonth, min: 0, max: 1e9, help: 'Type the amount from your payslip.' }),
      N('other', 'Other deductions', 0, { unit: perMonth, min: 0, max: 1e9 }),
    ],
    compute({ pt, tds, other, ...v }) {
      const b = ctcBreakup(v);
      const deductions = b.pfMonthly + pt + tds + other;
      const takeHome = b.gross / 12 - deductions;
      if (takeHome < 0) fail('The deductions are more than the monthly gross salary');
      const lines = [
        ['Basic pay', 'Pay', b.basic], ['HRA', 'Pay', b.hra], ['Special allowance', 'Pay', b.special], ['Gross salary', 'Total', b.gross],
        ['Employer PF', 'Employer cost', 12 * b.pfMonthly], ['Gratuity provision', 'Employer cost', b.gratuityCost],
        ['Other employer costs', 'Employer cost', v.otherCost], ['Variable pay', 'Variable', v.variable], ['CTC', 'Total', v.ctc],
        ['Employee PF', 'Deduction', 12 * b.pfMonthly], ['Professional tax', 'Deduction', 12 * pt],
        ['Income tax (TDS)', 'Deduction', 12 * tds], ['Other deductions', 'Deduction', 12 * other], ['Take-home', 'Total', 12 * takeHome],
      ];
      return {
        rows: [
          M('Monthly take-home', takeHome),
          M('Annual take-home', 12 * takeHome, v.variable ? 'Monthly × 12; variable pay comes on top' : 'Monthly take-home × 12'),
          M('Monthly gross salary', b.gross / 12),
          M('Monthly deductions', deductions),
        ],
        table: {
          head: ['Item', 'Type', 'Per month', 'Per year'],
          rows: lines.filter(([, type, amount]) => amount || type === 'Total').map(([item, type, amount]) => [item, type, round(amount / 12, 2), round(amount, 2)]),
        },
      };
    },
    formula: 'Basic = % × CTC;  HRA = % × basic;  PF = rate × min(monthly basic, ceiling)\nGratuity provision = % × basic\nGross = CTC − variable − employer PF − gratuity − other costs;  special allowance = gross − basic − HRA\nTake-home = gross ÷ 12 − employee PF − professional tax − TDS − other deductions',
    note: 'Educational estimate: income tax is not computed, so type the TDS from your payslip. PF rate and ceiling, the gratuity share and professional tax change over time and differ by employer and state. Check the current rules and compare with your offer letter.',
  },
  {
    id: 'hra-exemption-calculator', name: 'HRA exemption calculator', type: 'calc', group: 'Salary and pay',
    desc: 'House rent allowance exemption as the least of the HRA received, a share of salary and the rent above 10% of salary, with the taxable part.',
    keywords: ['hra exemption', 'hra calculator', 'house rent allowance', 'hra exemption calculation', 'section 10(13a)', 'rent paid and hra tax', 'metro and non metro hra', 'hra tax saving', 'hra kaise nikale', 'makan kiraya bhatta', 'salaried tax saving', 'rent receipt hra', 'old tax regime hra'],
    inputs: [
      N('basic', 'Basic salary plus DA', 50000, { unit: perMonth, gt: 0, max: 1e9, help: 'Add any commission that is a fixed percentage of turnover.' }),
      N('hra', 'HRA received', 20000, { unit: perMonth, min: 0, max: 1e9 }),
      N('rent', 'Rent paid', 18000, { unit: perMonth, min: 0, max: 1e9 }),
      N('cityPct', 'Share of salary allowed for your city', 50, { unit: '%', gt: 0, max: 100, help: `Usually 50 for metro cities and 40 for others. ${CHECK}` }),
      N('rentPct', 'Share of salary taken off the rent', 10, { unit: '%', min: 0, max: 100, help: `Statutory figure. ${CHECK}` }),
      I('months', 'Months of rent and HRA in the year', 12, { min: 1, max: 12 }),
    ],
    compute(v) {
      const h = hraExemption(v);
      const names = ['HRA received', `${round(v.cityPct, 2)}% of basic plus DA`, `Rent paid minus ${round(v.rentPct, 2)}% of basic plus DA`];
      return {
        rows: [
          M('Exempt HRA', h.exempt, `Over ${v.months} months`),
          M('Exempt HRA per month', h.exempt / v.months),
          M('Taxable HRA', h.taxable, 'HRA received minus the exempt part'),
          {
            label: 'Limit that applies', value: names[h.least],
            hint: h.limits[2] === 0 ? `The rent is not more than ${round(v.rentPct, 2)}% of salary, so nothing is exempt` : undefined,
          },
        ],
        table: { head: ['Limit', 'Amount', 'Applies'], rows: names.map((n, i) => [n, round(h.limits[i], 2), i === h.least ? 'Least' : '']) },
      };
    },
    formula: 'Exempt HRA = the least of (a) HRA received, (b) the city share × (basic + DA), (c) rent paid − the rent share × (basic + DA), each over the same number of months\nTaxable HRA = HRA received − exempt HRA\nThe defaults are the usual figures: 50% of salary for metro cities (40% elsewhere) and 10% of salary taken off the rent.',
    note: 'Educational estimate. HRA exemption is for salaried people who pay rent, and it applies under the old tax regime only. The percentages, what counts as salary and which cities count as metro are set by the tax rules and can change, so check the current rule and keep your rent receipts.',
  },
  {
    id: 'leave-encashment-calculator', name: 'Leave encashment calculator', type: 'calc', group: 'Salary and pay',
    desc: 'Cash value of unused earned leave from monthly basic plus DA, days to encash and your policy\'s divisor.',
    keywords: ['leave encashment', 'earned leave encashment', 'el encashment', 'privilege leave', 'pl encashment', 'unused leave', 'retirement leave encashment', 'avkash nakdikaran', 'cash equivalent of leave', 'leave encashment formula', 'hr payroll'],
    inputs: [
      N('pay', 'Monthly pay used for encashment (basic + DA)', 50000, { unit: perMonth, gt: 0, max: 1e9 }),
      N('days', 'Leave days to encash', 20, { unit: 'days', min: 0, max: 1000 }),
      N('divisor', 'Days in a month for the daily rate', 30, { unit: 'days', min: 1, max: 31, help: `30 is common; some policies use 26. ${CHECK}` }),
      N('cap', 'Maximum days that can be encashed', null, { optional: true, unit: 'days', min: 0, max: 1e5, help: `Blank means no cap. ${CHECK}` }),
    ],
    compute(v) {
      const e = leaveEncashment(v);
      return [
        M('Leave encashment amount', e.amount),
        M('Per-day rate', e.daily),
        { label: 'Days encashed', value: e.paid, unit: 'days' },
        ...(v.cap == null ? [] : [{ label: 'Days left unencashed (above the cap)', value: e.over, unit: 'days' }]),
      ];
    },
    formula: 'Amount = monthly pay ÷ days in a month × days encashed\nCentral-government cash equivalent of earned leave uses (pay + DA) ÷ 30; private employers follow their own leave policy.',
    note: 'Educational estimate. Policies differ on basic or gross pay, the 26 or 30-day divisor and day caps. Tax treatment of encashment is not computed. Check your leave policy and the current rules.',
  },
  {
    id: 'epf-corpus-calculator', name: 'EPF corpus calculator', type: 'calc', group: 'Savings and deposits',
    desc: 'Provident fund corpus at retirement from wage, contribution rates, wage growth and the interest rate you enter.',
    keywords: ['epf calculator', 'pf calculator', 'provident fund calculator', 'epf corpus', 'employee contribution 12%', 'eps pension share 8.33%', 'employer share 3.67%', 'pf interest', 'pf maturity amount', 'bhavishya nidhi', 'epfo', 'provident fund calculater'],
    inputs: [
      N('wage', 'Monthly wage (basic + DA)', 30000, { unit: perMonth, gt: 0, max: 1e9 }),
      N('empPct', 'Employee contribution', 12, { unit: '% of wage', min: 0, max: 30, help: CHECK }),
      N('erPct', 'Employer contribution (total)', 12, { unit: '% of wage', min: 0, max: 30, help: CHECK }),
      N('epsPct', 'Pension scheme (EPS) share of the employer part', 8.33, { unit: '% of wage', min: 0, max: 30, help: CHECK }),
      N('epsCeiling', 'Wage ceiling for the pension share', 15000, { optional: true, min: 0, max: 1e9, unit: perMonth, help: `Blank means no ceiling. ${CHECK}` }),
      N('opening', 'Existing PF balance', 0, { unit: '₹', min: 0, max: 1e13 }),
      N('ratePct', 'Interest rate', 8, { unit: '% p.a.', min: 0, max: 20, help: `Declared every year, so this is your assumption. ${CHECK}` }),
      I('years', 'Years of contribution', 25, { min: 1, max: 45 }),
      N('raisePct', 'Yearly wage growth', 5, { unit: '%', min: 0, max: 30 }),
    ],
    compute(v) {
      const r = epfCorpus(v);
      return {
        rows: [
          M('Corpus at the end', r.balance),
          M('Total employee contributions', r.total.employee),
          M('Total employer contributions to EPF', r.total.employer),
          M('Total interest', r.total.interest),
          M('Employer share diverted to EPS', r.total.eps, 'goes to the pension scheme, not to this corpus'),
          M('Monthly wage in the last year', r.lastWage),
        ],
        table: {
          head: ['Year', 'Monthly wage', 'Contributions', 'Interest', 'Closing balance'],
          rows: r.rows.map((x) => [x.year, round(x.wage, 2), round(x.contribution, 2), round(x.interest, 2), round(x.balance, 2)]),
        },
      };
    },
    formula: 'Employer EPF share = employer % × wage − EPS % × min(wage, ceiling)\nEach month: interest = running balance × rate ÷ 12, then that month’s contributions are added.\nInterest is credited at the end of the year, and wages grow by the yearly rate.',
    note: 'Educational estimate. Contribution rates, the wage ceiling and the yearly interest rate are fixed by the government and EPFO and change over time. Check the current rules; your passbook is final.',
  },
];
