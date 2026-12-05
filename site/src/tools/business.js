import { fail, round, sum, parseList, parseDate, isoDate, DAY_NAMES } from '../core/kit.js';
import { parseRows, guarded, r2 } from '../lib/finance-core.js';
import { money, pct, pa, num, int, select, area, M, PC, R, S, inGroup, ym } from '../lib/finance-fields.js';
import { normInv, twoProportionZ, mmc } from '../lib/business-stats.js';

const count = (id, label, value, o = {}) => int(id, label, value, { min: 0, max: 1e12, ...o });
const ratio = (a, b) => (b ? (a / b) * 100 : 0);

// ---------- Invoicing ----------

function lineItems(text, withDiscount) {
  return parseRows(text, { label: 'Line', cols: withDiscount ? 3 : 2, minCols: 2, max: 500 }).map(({ name, nums: [q, p, d = 0] }, k) => {
    if (q < 0 || p < 0) fail(`Line ${k + 1}: quantity and price must be zero or more`);
    if (d < 0 || d > 100) fail(`Line ${k + 1}: discount must be between 0 and 100%`);
    return { name, q, p, d, amt: q * p * (1 - d / 100) };
  });
}

const invoicing = inGroup('Invoicing and billing', [
  {
    id: 'invoice-total-calculator', name: 'Invoice total',
    desc: 'Invoice subtotal, line and overall discounts, tax and grand total, with optional nearest-rupee rounding.',
    keywords: 'invoice, bill, billing, line items, gst invoice, tax invoice, subtotal, grand total, challan, bill banane, Quotation total, quotation total calculator, quotation, quote, estimate, proforma, price quote, tender, line discount, round off',
    inputs: [area('lines', 'Items: description, qty, price, optional discount %', 'Website design, 1, 45000\nHosting (months), 12, 800\nLogo, 1, 8000', 'description, qty, price[, discount %]'),
      pct('disc', 'Discount on subtotal', 5), pct('tax', 'Tax rate (GST/VAT)', 18, { max: 1000 }), money('ship', 'Shipping / other charges', 0),
      select('rounding', 'Grand total rounding', [['none', 'No rounding'], ['rupee', 'Nearest rupee']])],
    compute({ lines, disc, tax, ship, rounding }) {
      const items = lineItems(lines, true);
      const sub = sum(items.map((x) => x.amt));
      const d = (sub * disc) / 100;
      const t = ((sub - d) * tax) / 100;
      const total = sub - d + t + ship;
      const finalTotal = rounding === 'rupee' ? Math.round(total) : total;
      return {
        rows: [M('Grand total', finalTotal), M('Subtotal', sub), M('Discount', d), M('Taxable value', sub - d), M('Tax', t),
          rounding === 'rupee' ? M('Round-off', finalTotal - total) : null, ship ? M('Shipping / other', ship) : null],
        table: { head: ['Item', 'Qty', 'Price', 'Line discount %', 'Amount'], rows: items.map((x) => [x.name, x.q, x.p, x.d, r2(x.amt)]) },
      };
    },
    formula: 'Line amount = qty × price × (1 − line discount %); subtotal = Σ line amount; tax = (subtotal − overall discount) × rate; total = taxable + tax + shipping. Optional rounding is to the nearest rupee.',
  },
  
  {
    id: 'combined-sales-tax-calculator', name: 'Sales tax (combined rates)',
    desc: 'Sales tax and total when state, county/local and city/special tax rates stack on a purchase.',
    keywords: 'sales tax, combined sales tax, state tax, local tax, city tax, county tax, us sales tax, tax rate',
    inputs: [money('p', 'Price before tax', 250, { gt: 0 }), pct('st', 'State rate', 6.25), pct('lo', 'County / local rate', 1), pct('ci', 'City / special rate', 1)],
    compute({ p, st, lo, ci }) {
      const r = st + lo + ci;
      const parts = [['State', st], ['County / local', lo], ['City / special', ci]];
      return {
        rows: [M('Total with tax', p * (1 + r / 100)), M('Sales tax', (p * r) / 100), PC('Combined rate', r)],
        table: { head: ['Tax', 'Rate %', 'Amount'], rows: parts.map(([l, x]) => [l, x, r2((p * x) / 100)]) },
      };
    },
    formula: 'Combined rate = state + local + city rates; tax = price × combined rate.',
    note: 'Enter the rates that apply at your location; they are not built in.',
  },
]);

// ---------- Marketing ----------

const marketing = inGroup('Marketing analytics', [
  {
    id: 'cpm-cpc-ctr-calculator', name: 'CPM, CPC and CTR calculator',
    desc: 'Cost per thousand impressions, cost per click, click-through rate, conversion rate and cost per acquisition.',
    keywords: 'cpm, cpc, ctr, cpa, cost per click, cost per mille, click through rate, ad metrics, google ads, meta ads, ppc',
    inputs: [money('spend', 'Ad spend', 25000), count('imp', 'Impressions', 500000, { min: 1 }), count('clk', 'Clicks', 7500), count('conv', 'Conversions', 300)],
    compute({ spend, imp, clk, conv }) {
      if (clk > imp) fail('Clicks cannot exceed impressions');
      if (conv > clk) fail('Conversions cannot exceed clicks');
      return [M('CPM (per 1000 impressions)', (spend / imp) * 1000), clk ? M('CPC (per click)', spend / clk) : S('CPC', 'No clicks'), PC('CTR', ratio(clk, imp)),
        clk ? PC('Conversion rate', ratio(conv, clk)) : null, conv ? M('CPA (per conversion)', spend / conv) : null];
    },
    formula: 'CPM = spend / impressions × 1000; CPC = spend / clicks; CTR = clicks / impressions; CPA = spend / conversions.',
  },
  {
    id: 'conversion-rate-calculator', name: 'Conversion rate',
    desc: 'Website or funnel conversion rate, revenue per visitor and average order value.',
    keywords: 'conversion rate, cvr, ecommerce conversion, funnel, visitors to customers, revenue per visitor, aov',
    inputs: [count('vis', 'Visitors / sessions', 20000, { min: 1 }), count('conv', 'Conversions / orders', 450), money('rev', 'Revenue (optional)', 900000, { optional: true })],
    compute({ vis, conv, rev }) {
      if (conv > vis) fail('Conversions cannot exceed visitors');
      return [PC('Conversion rate', ratio(conv, vis)), R('Visitors per conversion', conv ? round(vis / conv, 2) : 0),
        rev != null ? M('Revenue per visitor', rev / vis) : null, rev != null && conv ? M('Average order value', rev / conv) : null];
    },
    formula: 'Conversion rate = conversions / visitors × 100.',
  },
  {
    id: 'nps-calculator', name: 'NPS (Net Promoter Score)',
    desc: 'Net Promoter Score from the number of promoters (9–10), passives (7–8) and detractors (0–6).',
    keywords: 'nps, net promoter score, customer satisfaction, promoters, detractors, survey score, csat, loyalty',
    inputs: [count('pro', 'Promoters (9–10)', 120), count('pas', 'Passives (7–8)', 50), count('det', 'Detractors (0–6)', 30)],
    compute({ pro, pas, det }) {
      const n = pro + pas + det;
      if (!n) fail('Enter at least one response');
      const nps = ((pro - det) / n) * 100;
      return [R('NPS', round(nps, 1), 'num'), PC('Promoters', ratio(pro, n)), PC('Passives', ratio(pas, n)), PC('Detractors', ratio(det, n)), R('Responses', n, 'int')];
    },
    formula: 'NPS = % promoters − % detractors (range −100 to +100).',
  },
  {
    id: 'ab-test-significance', name: 'A/B test significance',
    desc: 'Check whether the difference in conversion rate between variants A and B is statistically significant (z-test).',
    keywords: 'ab test, a/b testing, split test, statistical significance, p value, z test, conversion uplift, experiment',
    inputs: [count('na', 'Visitors A', 5000, { min: 1 }), count('ca', 'Conversions A', 250), count('nb', 'Visitors B', 5000, { min: 1 }), count('cb', 'Conversions B', 300),
      select('conf', 'Confidence level', [['90', '90%'], ['95', '95%'], ['99', '99%']], '95'), select('tails', 'Test', [['2', 'Two-sided'], ['1', 'One-sided (B better)']])],
    compute({ na, ca, nb, cb, conf, tails }) {
      if (ca > na || cb > nb) fail('Conversions cannot exceed visitors');
      const t = twoProportionZ(na, ca, nb, cb);
      const p = tails === '2' ? t.pTwo : t.pOne;
      const alpha = 1 - +conf / 100;
      const se = Math.sqrt((t.pA * (1 - t.pA)) / na + (t.pB * (1 - t.pB)) / nb);
      const zc = normInv(1 - alpha / 2);
      return [S('Result', p < alpha ? `Significant at ${conf}%` : `Not significant at ${conf}%`), R('p-value', round(p, 6)), R('z-score', round(t.z, 4)),
        PC('Conversion rate A', t.pA * 100), PC('Conversion rate B', t.pB * 100), t.pA ? PC('Relative uplift (B vs A)', ((t.pB - t.pA) / t.pA) * 100) : null,
        S(`${conf}% CI for B − A`, `${round((t.pB - t.pA - zc * se) * 100, 2)}% to ${round((t.pB - t.pA + zc * se) * 100, 2)}%`)];
    },
    formula: 'z = (p_B − p_A) / √(p(1−p)(1/n_A + 1/n_B)), p = pooled rate. p-value from the normal distribution.',
    note: 'Decide the sample size before the test; stopping early when it looks significant inflates false positives.',
  },
  {
    id: 'email-marketing-metrics', name: 'Email open and click rate',
    desc: 'Email campaign delivery, open, click-through, click-to-open, bounce and unsubscribe rates.',
    keywords: 'email open rate, ctr, ctor, click to open, bounce rate, unsubscribe rate, newsletter, mailchimp, email marketing',
    inputs: [count('sent', 'Emails sent', 10000, { min: 1 }), count('bounce', 'Bounced', 200), count('open', 'Unique opens', 2600), count('click', 'Unique clicks', 390), count('unsub', 'Unsubscribes', 25)],
    compute({ sent, bounce, open, click, unsub }) {
      const del = sent - bounce;
      if (del <= 0) fail('Bounces must be fewer than emails sent');
      if (open > del || click > del || unsub > del) fail('Opens, clicks and unsubscribes cannot exceed delivered emails');
      return [PC('Open rate', ratio(open, del)), PC('Click-through rate', ratio(click, del)), PC('Click-to-open rate', ratio(click, open)),
        PC('Delivery rate', ratio(del, sent)), PC('Bounce rate', ratio(bounce, sent)), PC('Unsubscribe rate', ratio(unsub, del)), R('Delivered', del, 'int')];
    },
    formula: 'Open rate = opens / delivered; CTR = clicks / delivered; CTOR = clicks / opens; delivered = sent − bounced.',
  },
]);

// ---------- Team and time ----------

const team = inGroup('Project and team planning', [
  {
    id: 'meeting-cost-calculator', name: 'Meeting cost calculator',
    desc: 'What a meeting costs in salary time per occurrence and per year, from attendees, pay and duration.',
    keywords: 'meeting cost, cost of meetings, salary cost, meeting time, productivity, standup cost, recurring meeting',
    inputs: [int('n', 'Attendees', 8, { min: 1, max: 10000 }), money('ctc', 'Average yearly cost per person (CTC)', 1800000, { gt: 0 }),
      num('hrs', 'Working hours per year', 2000, { gt: 0, max: 8784 }), num('min', 'Meeting length', 60, { unit: 'minutes', gt: 0, max: 1440 }),
      num('freq', 'Meetings per week', 1, { min: 0, max: 100 })],
    compute({ n, ctc, hrs, min, freq }) {
      const per = (n * ctc * min) / 60 / hrs;
      return [M('Cost per meeting', per), M('Cost per year', per * freq * 52), M('Cost per minute', per / min), R('Person-hours per year', round((n * min * freq * 52) / 60, 1))];
    },
    formula: 'Cost = attendees × (yearly cost / working hours) × hours in the meeting.',
  },
  {
    id: 'automation-time-saved', name: 'Automation time saved',
    desc: 'Hours and money saved by automating a repetitive task, and how soon the automation effort pays back.',
    keywords: 'automation, time saved, roi of automation, script, is it worth the time, xkcd, productivity, rpa',
    inputs: [num('min', 'Minutes per task', 5, { gt: 0, max: 1440 }), num('perDay', 'Times per day', 10, { gt: 0, max: 10000 }), int('ppl', 'People doing it', 3, { min: 1, max: 100000 }),
      int('days', 'Working days per year', 250, { min: 1, max: 366 }), num('build', 'Hours to automate', 40, { min: 0, max: 100000 }), money('rate', 'Cost per hour', 800)],
    compute({ min, perDay, ppl, days, build, rate: r }) {
      const perDayH = (min * perDay * ppl) / 60;
      const yearH = perDayH * days;
      return [R('Hours saved per year', round(yearH, 1)), M('Value saved per year', yearH * r), M('Automation cost', build * r),
        S('Pays back after', build ? `${round(build / perDayH, 1)} working days` : 'Immediately'), M('Net saving in year 1', yearH * r - build * r)];
    },
    formula: 'Hours saved = minutes × times/day × people × working days / 60. Payback = build hours / hours saved per day.',
  },
  {
    id: 'work-hours-planner', name: 'Work hours planner',
    desc: 'Total effort, working days and calendar weeks needed for a list of tasks, with a contingency buffer.',
    keywords: 'work planner, effort estimate, task hours, project timeline, workload, man hours, schedule, deadline',
    inputs: [area('tasks', 'Task, hours', 'Requirements, 12\nDesign, 20\nBuild, 60\nTesting, 24\nLaunch, 6', 'task, hours'),
      num('hpd', 'Productive hours per day', 6, { gt: 0, max: 24 }), int('dpw', 'Working days per week', 5, { min: 1, max: 7 }), pct('buf', 'Contingency buffer', 20, { max: 500 })],
    compute({ tasks, hpd, dpw, buf }) {
      let cum = 0;
      const rows = parseRows(tasks, { label: 'Task', max: 500 }).map(({ name, nums: [h] }, k) => {
        if (h < 0) fail(`Task ${k + 1}: hours must be zero or more`);
        const hb = h * (1 + buf / 100);
        cum += hb;
        return [name, h, r2(hb), round(Math.ceil(cum / hpd - 1e-9), 0)];
      });
      const days = cum / hpd;
      return {
        rows: [R('Working days needed', round(days, 1)), R('Calendar weeks', round(days / dpw, 1)), R('Total hours with buffer', round(cum, 1)), R('Hours without buffer', round(sum(rows.map((x) => x[1])), 1))],
        table: { head: ['Task', 'Hours', 'With buffer', 'Done by working day'], rows },
      };
    },
    formula: 'Days = Σ hours × (1 + buffer) / productive hours per day; weeks = days / working days per week.',
  },
  {
    id: 'okr-progress-calculator', name: 'OKR progress',
    desc: 'Progress of each key result from its start, target and current value, and the weighted objective score.',
    keywords: 'okr, objectives and key results, key result progress, goal tracking, kpi progress, quarterly goals, scoring',
    inputs: [area('krs', 'Key result, start, target, current, weight (optional)', 'Monthly active users, 10000, 25000, 19000, 2\nNPS, 30, 50, 42, 1\nChurn %, 5, 3, 4.2, 1', 'name, start, target, current, weight')],
    compute({ krs }) {
      const list = parseRows(krs, { label: 'Key result', cols: 4, minCols: 3, max: 100 }).map(({ name, nums: [a, b, c, w = 1] }, k) => {
        if (a === b) fail(`Key result ${k + 1}: target must differ from start`);
        if (w < 0) fail(`Key result ${k + 1}: weight must be zero or more`);
        return { name, a, b, c, w, p: Math.min(1, Math.max(0, (c - a) / (b - a))) };
      });
      const tw = sum(list.map((x) => x.w));
      if (!tw) fail('At least one weight must be more than zero');
      const score = sum(list.map((x) => x.p * x.w)) / tw;
      return {
        rows: [PC('Objective progress', score * 100), R('Score (0–1)', round(score, 2)), R('Key results on track (≥ 70%)', list.filter((x) => x.p >= 0.7).length, 'int')],
        table: { head: ['Key result', 'Start', 'Target', 'Current', 'Weight', 'Progress %'], rows: list.map((x) => [x.name, x.a, x.b, x.c, x.w, round(x.p * 100, 1)]) },
      };
    },
    formula: 'Progress = (current − start) / (target − start), clamped to 0–100%; works for decreasing targets too. Objective = weighted average.',
  },
  {
    id: 'team-capacity-calculator', name: 'Team capacity',
    desc: 'Available working hours of a team for a sprint or period after leave, meetings and a focus factor.',
    keywords: 'team capacity, sprint capacity, resource planning, availability, focus factor, scrum, agile capacity, bandwidth',
    inputs: [int('n', 'Team members', 6, { min: 1, max: 10000 }), int('days', 'Working days in sprint', 10, { min: 1, max: 366 }), num('hpd', 'Hours per day', 8, { gt: 0, max: 24 }),
      num('leave', 'Total leave (person-days)', 4, { min: 0, max: 1e6 }), num('mtg', 'Meetings per person (hours)', 8, { min: 0, max: 1e6 }), pct('focus', 'Focus factor', 80, { gt: 0 })],
    compute({ n, days, hpd, leave, mtg, focus }) {
      const gross = n * days * hpd;
      const after = gross - leave * hpd - n * mtg;
      if (after < 0) fail('Leave and meetings exceed the available time');
      const cap = (after * focus) / 100;
      return [R('Capacity', round(cap, 1), 'num', 'hours'), R('Ideal person-days', round(cap / hpd, 1)), R('Gross hours', gross), PC('Share of gross time', ratio(cap, gross))];
    },
    formula: 'Capacity = (members × days × hours − leave × hours − meeting hours) × focus factor.',
  },
  {
    id: 'sprint-velocity-calculator', name: 'Sprint velocity and forecast',
    desc: 'Average sprint velocity from past sprints and how many sprints the remaining backlog will take.',
    keywords: 'sprint velocity, story points, scrum, agile forecast, backlog, burndown, release planning',
    inputs: [{ ...area('pts', 'Story points completed in past sprints', '21, 25, 18, 27, 24', '21, 25, 18'), maxLength: 5000 }, num('backlog', 'Remaining backlog points', 180, { min: 0, max: 1e9 }),
      int('len', 'Sprint length', 2, { unit: 'weeks', min: 1, max: 8 })],
    compute({ pts, backlog, len }) {
      const v = parseList(pts, { label: 'Story points' });
      if (v.some((x) => x < 0)) fail('Story points must be zero or more');
      if (v.length > 200) fail('Enter at most 200 sprints');
      const avg = sum(v) / v.length;
      const last3 = sum(v.slice(-3)) / Math.min(3, v.length);
      const lo = Math.min(...v);
      const hi = Math.max(...v);
      if (!avg) fail('Average velocity must be more than zero');
      const sprints = (x) => (x ? Math.ceil(backlog / x - 1e-9) : 'Never');
      return {
        rows: [R('Average velocity', round(avg, 2), 'num', 'points/sprint'), R('Sprints needed (average)', sprints(avg)), R('Weeks needed (average)', sprints(avg) * len),
          R('Recent velocity (last 3)', round(last3, 2)), S('Range', `${sprints(hi)} sprints (best) – ${sprints(lo)} ${lo ? 'sprints ' : ''}(worst)`)],
        table: { head: ['Sprint', 'Points'], rows: v.map((x, k) => [k + 1, x]) },
      };
    },
    formula: 'Velocity = average points per sprint; sprints = backlog / velocity (rounded up). Best/worst use the max/min past velocity.',
  },
  {
    id: 'shift-roster-generator', name: 'Shift roster generator',
    desc: 'Rotating shift roster that spreads staff evenly across 1–3 daily shifts for up to two months.',
    keywords: 'shift roster, duty roster, rota, shift schedule, rotation, staff scheduling, night shift, nurse roster, security duty',
    inputs: [area('staff', 'Staff names (one per line or comma separated)', 'Anil\nBhavna\nChetan\nDeepa\nFaisal\nGeeta', 'names'),
      { id: 'start', label: 'Start date', type: 'date', value: '2026-12-01' }, int('days', 'Days', 14, { min: 1, max: 62 }),
      select('shifts', 'Shifts per day', [['1', '1 (Day)'], ['2', '2 (Day, Night)'], ['3', '3 (Morning, Evening, Night)']], '3'), int('per', 'Staff per shift', 2, { min: 1, max: 50 })],
    compute({ staff, start, days, shifts, per }) {
      const names = [...new Set(String(staff).split(/[\n,;]+/).map((s) => s.trim().slice(0, 40)).filter(Boolean))];
      if (!names.length) fail('Enter at least one staff name');
      if (names.length > 200) fail('Enter at most 200 staff');
      const k = +shifts;
      if (names.length < k * per) fail(`Need at least ${k * per} staff so nobody works two shifts in a day`);
      const labels = { 1: ['Day'], 2: ['Day', 'Night'], 3: ['Morning', 'Evening', 'Night'] }[k];
      const d0 = parseDate(start, 'Start date').getTime();
      const tally = Object.fromEntries(names.map((n) => [n, 0]));
      let slot = 0;
      const rows = [];
      for (let d = 0; d < days; d++) {
        const dt = new Date(d0 + d * 864e5);
        const cells = labels.map(() => Array.from({ length: per }, () => {
          const who = names[slot++ % names.length];
          tally[who]++;
          return who;
        }).join(', '));
        rows.push([isoDate(dt), DAY_NAMES[dt.getUTCDay()].slice(0, 3), ...cells]);
      }
      const counts = Object.values(tally);
      return {
        rows: [R('Total shifts', days * k * per, 'int'), S('Shifts per person', Math.min(...counts) === Math.max(...counts) ? `${counts[0]}` : `${Math.min(...counts)}–${Math.max(...counts)}`),
          R('Staff', names.length, 'int')],
        table: { head: ['Date', 'Day', ...labels], rows },
      };
    },
    formula: 'Staff are assigned round-robin across consecutive shift slots, so duties rotate evenly and nobody repeats within a day.',
    note: 'Check local labour rules for rest periods between shifts.',
  },
]);

// ---------- Operations ----------

const operations = inGroup('Operations and supply chain', [
  {
    id: 'inventory-turnover-calculator', name: 'Inventory turnover',
    desc: 'Inventory turnover ratio and days inventory outstanding from cost of goods sold and average inventory.',
    keywords: 'inventory turnover, stock turnover, dio, days inventory outstanding, days sales of inventory, stock rotation',
    inputs: [money('cogs', 'Cost of goods sold', 6000000), money('open', 'Opening inventory', 900000), money('close', 'Closing inventory', 1100000), int('days', 'Days in period', 365, { min: 1, max: 3660 })],
    compute({ cogs, open, close, days }) {
      const avg = (open + close) / 2;
      if (!avg) fail('Average inventory must be more than zero');
      const t = cogs / avg;
      return [R('Inventory turnover', round(t, 2), 'num', 'times'), t ? R('Days inventory outstanding', round(days / t, 1), 'num', 'days') : S('Days inventory outstanding', 'No sales'), M('Average inventory', avg)];
    },
    formula: 'Turnover = COGS / average inventory; DIO = days in period / turnover.',
  },
  {
    id: 'eoq-calculator', name: 'Economic order quantity (EOQ)',
    desc: 'Optimal order size that minimises ordering plus holding costs, with orders per year and total cost.',
    keywords: 'eoq, economic order quantity, wilson formula, order size, inventory optimisation, holding cost, ordering cost',
    inputs: [num('d', 'Annual demand', 12000, { unit: 'units', gt: 0, max: 1e12 }), money('s', 'Cost per order', 1500, { gt: 0 }), money('h', 'Holding cost per unit per year', 40, { gt: 0 }),
      int('days', 'Working days per year', 365, { min: 1, max: 366 })],
    compute({ d, s, h, days }) {
      const q = Math.sqrt((2 * d * s) / h);
      return [R('EOQ', round(q, 1), 'num', 'units'), R('Orders per year', round(d / q, 2)), R('Days between orders', round((days * q) / d, 1)),
        M('Annual ordering cost', (d / q) * s), M('Annual holding cost', (q / 2) * h), M('Total annual cost', (d / q) * s + (q / 2) * h)];
    },
    formula: 'EOQ = √(2·D·S / H). At EOQ, ordering cost equals holding cost.',
  },
  {
    id: 'reorder-point-calculator', name: 'Reorder point',
    desc: 'Stock level at which to place a new order, from daily demand, supplier lead time and safety stock.',
    keywords: 'reorder point, rop, reorder level, lead time demand, stock replenishment, minimum stock',
    inputs: [num('d', 'Average daily demand', 40, { unit: 'units', min: 0, max: 1e9 }), num('lt', 'Lead time', 7, { unit: 'days', min: 0, max: 3650 }), num('ss', 'Safety stock', 100, { unit: 'units', min: 0, max: 1e12 })],
    compute({ d, lt, ss }) {
      return [R('Reorder point', round(d * lt + ss, 1), 'num', 'units'), R('Lead-time demand', round(d * lt, 1), 'num', 'units')];
    },
    formula: 'Reorder point = daily demand × lead time + safety stock.',
  },
  {
    id: 'safety-stock-calculator', name: 'Safety stock',
    desc: 'Safety stock for a target service level from demand variability and lead time (z × σ × √L), with reorder point.',
    keywords: 'safety stock, buffer stock, service level, z score, demand variability, standard deviation, stockout',
    inputs: [num('sl', 'Service level', 95, { unit: '%', gt: 50, lt: 100 }), num('sd', 'Std. deviation of daily demand', 12, { unit: 'units', min: 0, max: 1e9 }),
      num('lt', 'Lead time', 7, { unit: 'days', gt: 0, max: 3650 }), num('d', 'Average daily demand', 40, { unit: 'units', min: 0, max: 1e9 }),
      num('sdl', 'Std. deviation of lead time (optional)', 0, { unit: 'days', min: 0, max: 3650 })],
    compute({ sl, sd, lt, d, sdl }) {
      const z = normInv(sl / 100);
      const ss = z * Math.sqrt(lt * sd ** 2 + d ** 2 * sdl ** 2);
      return [R('Safety stock', round(ss, 1), 'num', 'units'), R('z-score', round(z, 4)), R('Reorder point', round(d * lt + ss, 1), 'num', 'units')];
    },
    formula: 'SS = z × √(L·σ_d² + d²·σ_L²); with constant lead time SS = z × σ_d × √L. z from the normal distribution.',
  },
  {
    id: 'littles-law-calculator', name: 'Little\'s law',
    desc: 'Solve Little\'s law L = λW for items in the system, arrival (throughput) rate or time in the system.',
    keywords: 'littles law, little law, queue, throughput, cycle time, work in progress, wip, lead time, l = lambda w',
    inputs: [select('solve', 'Solve for', [['L', 'Items in system (L)'], ['lam', 'Arrival rate (λ)'], ['W', 'Time in system (W)']]),
      num('L', 'Items in system (L)', 30, { min: 0, max: 1e12 }), num('lam', 'Arrival rate λ (items per time unit)', 10, { min: 0, max: 1e12 }), num('W', 'Time in system W (time units)', 3, { min: 0, max: 1e12 })],
    compute({ solve, L, lam, W }) {
      if (solve === 'L') L = lam * W;
      if (solve === 'lam') { if (!W) fail('Time in system must be more than zero'); lam = L / W; }
      if (solve === 'W') { if (!lam) fail('Arrival rate must be more than zero'); W = L / lam; }
      const all = { L: R('Items in system (L)', L), lam: R('Arrival rate (λ)', lam), W: R('Time in system (W)', W) };
      return [all[solve], ...Object.entries(all).filter(([k]) => k !== solve).map(([, v]) => v)];
    },
    formula: 'L = λ × W (use the same time unit for λ and W).',
  },
  {
    id: 'queue-wait-time-calculator', name: 'Queue wait time (M/M/c)',
    desc: 'Average wait, queue length and utilisation for a queue with random arrivals and one or more servers (Erlang C).',
    keywords: 'queue, waiting time, erlang c, call centre staffing, m/m/1, m/m/c, queueing theory, counters, tellers',
    inputs: [num('lam', 'Arrivals per hour', 50, { gt: 0, max: 1e6 }), num('mu', 'Customers served per hour per server', 12, { gt: 0, max: 1e6 }), int('c', 'Servers / counters', 5, { min: 1, max: 1000 })],
    compute({ lam, mu, c }) {
      const q = mmc(lam, mu, c);
      if (!q) fail(`The queue grows without limit: need more than ${round(lam / mu, 2)} servers`);
      return [R('Average wait in queue', round(q.wq * 60, 2), 'num', 'minutes'), R('Average time in system', round(q.w * 60, 2), 'num', 'minutes'),
        R('Average queue length', round(q.lq, 3)), R('Average customers in system', round(q.l, 3)), PC('Server utilisation', q.rho * 100), PC('Chance a customer waits', q.pWait * 100)];
    },
    formula: 'Erlang C: P(wait) = B/(1 − ρ(1 − B)) with Erlang B; Lq = P(wait)·ρ/(1 − ρ); Wq = Lq/λ; W = Wq + 1/μ.',
    note: 'Assumes random (Poisson) arrivals, exponential service times and a first-come-first-served queue.',
  },
  {
    id: 'unit-economics-calculator', group: 'Startup finance', name: 'Unit economics',
    desc: 'Contribution margin, customer lifetime value, LTV:CAC and CAC payback for a subscription or repeat business.',
    keywords: 'unit economics, ltv cac, ltv to cac, contribution margin, cac payback, saas metrics, startup metrics, d2c',
    inputs: [money('arpu', 'Revenue per customer per month', 1500, { gt: 0 }), pct('gm', 'Gross margin', 70), money('cac', 'Customer acquisition cost', 6000, { gt: 0 }),
      pct('churn', 'Monthly churn', 4, { gt: 0 })],
    compute({ arpu, gm, cac, churn }) {
      const cm = (arpu * gm) / 100;
      const ltv = cm / (churn / 100);
      return [R('LTV : CAC', round(ltv / cac, 2), 'num', '×'), M('Lifetime value (LTV)', ltv), M('Contribution per month', cm),
        cm ? R('CAC payback', round(cac / cm, 1), 'num', 'months') : S('CAC payback', 'Never'), R('Average lifetime', round(100 / churn, 1), 'num', 'months')];
    },
    formula: 'LTV = ARPU × gross margin / monthly churn. CAC payback = CAC / (ARPU × gross margin).',
    note: 'An LTV:CAC of about 3× is a common benchmark.',
  },
  {
    id: 'cac-calculator', group: 'Marketing analytics', name: 'Customer acquisition cost (CAC)',
    desc: 'Customer acquisition cost from marketing and sales spend and new customers won.',
    keywords: 'cac, customer acquisition cost, cost per customer, blended cac, marketing efficiency, sales cost',
    inputs: [money('mkt', 'Marketing spend', 400000), money('sales', 'Sales spend (salaries, tools)', 200000), money('other', 'Other acquisition costs', 0),
      count('n', 'New customers', 120, { min: 1 }), money('ltv', 'Customer LTV (optional)', null, { optional: true })],
    compute({ mkt, sales, other, n, ltv }) {
      const cac = (mkt + sales + other) / n;
      return [M('CAC', cac), M('Total acquisition spend', mkt + sales + other), ltv != null && cac ? R('LTV : CAC', round(ltv / cac, 2), 'num', '×') : null];
    },
    formula: 'CAC = (marketing + sales + other acquisition costs) / new customers.',
  },
  {
    id: 'ltv-calculator', group: 'Marketing analytics', name: 'Customer lifetime value (LTV)',
    desc: 'Customer lifetime value from average revenue, gross margin and churn, optionally discounted.',
    keywords: 'ltv, clv, customer lifetime value, lifetime revenue, churn, arpu, saas ltv',
    inputs: [money('arpu', 'Revenue per customer per month', 1500, { gt: 0 }), pct('gm', 'Gross margin', 70), pct('churn', 'Monthly churn', 4, { gt: 0 }),
      pa('d', 'Discount rate (optional)', 0)],
    compute({ arpu, gm, churn, d }) {
      const cm = (arpu * gm) / 100;
      const dm = (1 + d / 100) ** (1 / 12) - 1;
      const ltv = (cm * (1 + dm)) / (dm + churn / 100);
      return [M('Lifetime value', ltv), R('Average customer lifetime', round(100 / churn, 1), 'num', 'months'), M('Lifetime revenue (undiscounted)', arpu / (churn / 100))];
    },
    formula: 'LTV = ARPU × margin / churn. With discount rate d (monthly): LTV = margin·ARPU·(1 + d)/(d + churn).',
  },
  {
    id: 'churn-rate-calculator', group: 'Marketing analytics', name: 'Churn rate',
    desc: 'Customer churn and retention rate for a period, converted to monthly and annual equivalents.',
    keywords: 'churn, churn rate, customer churn, retention rate, attrition, cancellations, monthly churn, annual churn',
    inputs: [count('start', 'Customers at start', 2000, { min: 1 }), count('fresh', 'New customers in period', 300), count('end', 'Customers at end', 2150),
      select('per', 'Period', [['1', 'Month'], ['3', 'Quarter'], ['12', 'Year']])],
    compute({ start, fresh, end, per }) {
      const lost = start + fresh - end;
      if (lost < 0) fail('Customers at end cannot exceed start + new customers');
      if (lost > start + fresh) fail('Lost customers cannot exceed start + new customers');
      const c = Math.min(1, lost / start);
      const monthly = 1 - (1 - c) ** (1 / +per);
      return [PC('Churn rate', c * 100), R('Customers lost', lost, 'int'), PC('Retention rate', (1 - c) * 100), PC('Monthly equivalent churn', monthly * 100), PC('Annual equivalent churn', (1 - (1 - monthly) ** 12) * 100)];
    },
    formula: 'Churn = customers lost / customers at start; lost = start + new − end. Monthly ↔ annual: 1 − (1 − c)^(1/12).',
  },
  {
    id: 'mrr-arr-calculator', group: 'Startup finance', name: 'MRR and ARR',
    desc: 'Ending MRR, ARR, net new MRR, growth and net/gross revenue retention from MRR movements.',
    keywords: 'mrr, arr, monthly recurring revenue, annual recurring revenue, nrr, net revenue retention, expansion, saas',
    inputs: [money('mrr', 'Starting MRR', 1000000, { gt: 0 }), money('nw', 'New MRR', 120000), money('exp', 'Expansion MRR', 50000), money('con', 'Contraction MRR', 20000), money('ch', 'Churned MRR', 40000)],
    compute({ mrr, nw, exp, con, ch }) {
      if (con + ch > mrr) fail('Contraction and churn cannot exceed starting MRR');
      const end = mrr + nw + exp - con - ch;
      return [M('Ending MRR', end), M('ARR', end * 12), M('Net new MRR', end - mrr), PC('MRR growth', ((end - mrr) / mrr) * 100),
        PC('Net revenue retention', ((mrr + exp - con - ch) / mrr) * 100), PC('Gross revenue retention', ((mrr - con - ch) / mrr) * 100),
        con + ch ? R('SaaS quick ratio', round((nw + exp) / (con + ch), 2)) : null];
    },
    formula: 'Ending MRR = start + new + expansion − contraction − churn. ARR = MRR × 12. NRR = (start + expansion − contraction − churn) / start.',
  },
  {
    id: 'runway-burn-rate-calculator', group: 'Startup finance', name: 'Runway and burn rate',
    desc: 'Monthly gross and net burn and how many months of cash runway a startup has, with optional growth.',
    keywords: 'runway, burn rate, cash burn, startup runway, net burn, gross burn, months of cash, default alive',
    inputs: [money('cash', 'Cash in bank', 20000000, { gt: 0 }), money('rev', 'Monthly revenue', 800000), money('exp', 'Monthly expenses', 2500000),
      num('rg', 'Revenue growth per month', 5, { unit: '%', min: -100, max: 100 }), num('eg', 'Expense growth per month', 1, { unit: '%', min: -100, max: 100 })],
    compute({ cash, rev, exp, rg, eg }) {
      let bal = cash;
      let m = 0;
      let r = rev;
      let e = exp;
      while (bal > 0 && m < 600) {
        bal -= e - r;
        m++;
        r *= 1 + rg / 100;
        e *= 1 + eg / 100;
        if (bal > cash * 1e6) break;
      }
      const net = exp - rev;
      return [S('Runway', bal > 0 ? 'Cash does not run out within 50 years' : ym(m)), M('Net burn (this month)', net), M('Gross burn', exp),
        net > 0 ? R('Runway at current burn', round(cash / net, 1), 'num', 'months') : S('Runway at current burn', 'Not burning cash')];
    },
    formula: 'Net burn = expenses − revenue. Runway: cash is reduced month by month by net burn, with revenue and expenses growing at their rates.',
  },
  {
    id: 'cap-table-dilution', group: 'Startup finance', name: 'Cap table dilution',
    desc: 'Ownership before and after a funding round from pre-money valuation, investment and an option pool top-up.',
    keywords: 'cap table, dilution, funding round, pre money, post money, esop pool, option pool, equity, startup fundraising, shares',
    inputs: [area('holders', 'Shareholders: name, shares', 'Founder A, 4000000\nFounder B, 4000000\nAngel, 1000000\nESOP pool, 1000000', 'name, shares'),
      money('pre', 'Pre-money valuation', 200000000, { gt: 0 }), money('inv', 'Investment', 50000000, { gt: 0 }), pct('pool', 'New option pool (% of post-money)', 0, { lt: 100 })],
    compute({ holders, pre, inv, pool }) {
      const hs = parseRows(holders, { label: 'Holder', max: 200 });
      if (hs.some((h) => h.nums[0] < 0)) fail('Shares must be zero or more');
      const sh = sum(hs.map((h) => h.nums[0]));
      if (!sh) fail('Total shares must be more than zero');
      const k = (pre + inv) / pre;
      const q = pool / 100;
      if (q * k >= 1) fail('Option pool is too large for this round');
      const poolSh = (q * sh * k) / (1 - q * k);
      const price = pre / (sh + poolSh);
      const invSh = inv / price;
      const post = sh + poolSh + invSh;
      const row = (name, before, after) => [name, round(before), round((before / sh) * 100, 2), round(after), round((after / post) * 100, 2)];
      return {
        rows: [M('Price per share', price), M('Post-money valuation', pre + inv), PC('Investor ownership', (invSh / post) * 100), R('New shares issued', round(invSh + poolSh), 'int'), PC('Existing holders diluted by', (1 - sh / post) * 100)],
        table: { head: ['Holder', 'Shares before', '% before', 'Shares after', '% after'],
          rows: [...hs.map((h) => row(h.name, h.nums[0], h.nums[0])), ...(poolSh ? [['New option pool', 0, 0, round(poolSh), round((poolSh / post) * 100, 2)]] : []), ['New investor', 0, 0, round(invSh), round((invSh / post) * 100, 2)]] },
      };
    },
    formula: 'Price = pre-money / (existing shares + new pool); investor shares = investment / price. The new pool is created pre-money so it dilutes existing holders only.',
  },
  {
    id: 'equity-split-calculator', group: 'Startup finance', name: 'Founder equity split',
    desc: 'Split founder equity from weighted contribution scores (e.g. idea, time, capital, expertise).',
    keywords: 'equity split, founder equity, cofounder split, shares split, startup equity, ownership, contribution, partnership share',
    inputs: [area('people', 'Name, score 1, score 2, … (one founder per line)', 'Asha, 8, 10, 5, 9\nRahul, 6, 10, 8, 7\nZoya, 4, 6, 2, 8', 'name, scores…'),
      { id: 'w', label: 'Weights for each score (optional)', type: 'text', value: '20, 40, 20, 20', placeholder: 'e.g. idea 20, time 40, capital 20, expertise 20', maxLength: 500 }],
    compute({ people, w }) {
      const ps = parseRows(people, { label: 'Founder', cols: 10, minCols: 1, max: 50 });
      const n = ps[0].nums.length;
      if (ps.some((p) => p.nums.length !== n)) fail('Every founder needs the same number of scores');
      if (ps.some((p) => p.nums.some((x) => x < 0))) fail('Scores must be zero or more');
      const ws = String(w).trim() ? parseList(w, { label: 'Weights' }) : Array(n).fill(1);
      if (ws.length !== n) fail(`Enter ${n} weight${n > 1 ? 's' : ''}, one per score`);
      if (ws.some((x) => x < 0)) fail('Weights must be zero or more');
      const pts = ps.map((p) => sum(p.nums.map((x, k) => x * ws[k])));
      const total = sum(pts);
      if (!total) fail('Total weighted score must be more than zero');
      return {
        rows: ps.map((p, k) => PC(p.name, (pts[k] / total) * 100)),
        table: { head: ['Founder', 'Weighted points', 'Equity %'], rows: ps.map((p, k) => [p.name, round(pts[k], 2), round((pts[k] / total) * 100, 2)]) },
      };
    },
    formula: 'Points = Σ score × weight; equity % = founder points / total points.',
    note: 'A starting point for discussion; consider vesting (e.g. 4 years with a 1-year cliff).',
  },
]);

export default guarded([...invoicing, ...marketing, ...team, ...operations]);
