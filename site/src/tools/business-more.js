import { fail, round, parseList } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, TA, C, S } from '../lib/inputs.js';
import { parseRows, r2 } from '../lib/finance-core.js';
import { oee, reliability, takt, timeStudy, parseTiers, eoqTiers, abcAnalysis, parseDemand, newsvendor, orderGrid } from '../lib/business-operations.js';
import { marketplaceOrder, parcelWeight, containerLoad, landedCost, parseInvoiceLines, gstInvoice, CONTAINER_CBM } from '../lib/business-commerce.js';
import { evm } from '../lib/business-project.js';
import { normInv } from '../lib/stats-dist.js';

// Topics declared for the business category in categories.js.
const OPS = 'Operations and supply chain';
const RETAIL = 'E-commerce and retail';
const INVOICING = 'Invoicing and billing';
const PROJECT = 'Project and team planning';

const money = (x) => fmt(x, 'money');
const pct = (x) => round(x * 100, 2);
const WORLD_CLASS_OEE = 0.85;
const TOLERANCE = 1e-9;

// ---------- OEE, MTBF, takt time and standard time ----------

function oeeOutput(v) {
  const o = oee(v);
  const share = (m) => r2((m / v.planned) * 100);
  const gap = round((o.oee - WORLD_CLASS_OEE) * 100, 2);
  return {
    rows: [
      { label: 'OEE', value: pct(o.oee), fmt: 'pct', hint: 'Availability × performance × quality' },
      { label: 'Availability', value: pct(o.availability), fmt: 'pct', hint: 'Run time ÷ planned production time' },
      { label: 'Performance', value: pct(o.performance), fmt: 'pct', hint: 'Ideal cycle time × parts made ÷ run time' },
      { label: 'Quality', value: pct(o.quality), fmt: 'pct', hint: 'Good parts ÷ parts made' },
      { label: 'Run time', value: r2(o.run), unit: 'min' },
      { label: 'Good parts', value: o.good, fmt: 'int' },
      { label: 'Against the 85% benchmark', value: `${Math.abs(gap)} percentage points ${gap >= 0 ? 'above' : 'below'}`, hint: 'World class, after Nakajima: availability 90%, performance 95%, quality 99%' },
    ],
    table: {
      caption: 'Where the planned time goes',
      head: ['Time', 'Minutes', '% of planned time'],
      rows: [
        ['Planned production time', v.planned, 100],
        ['Availability loss: stops and breakdowns', r2(o.lost.availability), share(o.lost.availability)],
        ['Performance loss: slow cycles and small stops', r2(o.lost.performance), share(o.lost.performance)],
        ['Quality loss: time spent on rejected parts', r2(o.lost.quality), share(o.lost.quality)],
        ['Fully productive time', r2(o.productive), share(o.productive)],
      ],
    },
  };
}

function mtbfOutput(v) {
  const r = reliability(v);
  return [
    { label: 'MTBF (mean time between failures)', value: round(r.mtbf, 4), unit: 'h', hint: 'Operating hours ÷ failures' },
    { label: 'MTTR (mean time to repair)', value: round(r.mttr, 4), unit: 'h', hint: 'Repair hours ÷ failures' },
    { label: 'Inherent availability', value: round(r.availability * 100, 3), fmt: 'pct', hint: 'MTBF ÷ (MTBF + MTTR)' },
    { label: 'Failure rate', value: r.rate, unit: 'per hour', hint: '1 ÷ MTBF' },
    { label: `Reliability over ${v.mission} h`, value: round(r.survival, 4), hint: `R(t) = e^(−t ÷ MTBF): a ${round(r.survival * 100, 2)}% chance of no failure` },
  ];
}

function taktOutput(v) {
  const t = takt(v);
  return [
    { label: 'Takt time', value: round(t.time, 4), unit: 'min per unit', hint: 'Available time ÷ demand' },
    { label: 'Takt time in seconds', value: round(t.time * 60, 2), unit: 's' },
    { label: 'Minimum stations', value: t.minStations, hint: 'Work content ÷ takt time, rounded up' },
    { label: 'Line efficiency', value: pct(t.efficiency), fmt: 'pct', hint: `Work content ÷ (${v.stations} stations × ${round(t.cycle, 4)} min, the slower of takt and bottleneck)` },
    { label: 'Balance delay', value: pct(t.delay), fmt: 'pct', hint: '100% − line efficiency' },
    { label: 'Bottleneck capacity', value: round(t.capacity, 2), unit: 'units per shift', hint: 'Available time ÷ longest station time' },
    { label: 'Against takt', value: t.meets ? 'Pass: the bottleneck keeps up with demand' : `Fail: the bottleneck is slower than takt, ${round(v.demand - t.capacity, 1)} units short per shift` },
  ];
}

function studyOutput(v) {
  const times = parseList(v.obs, { min: 2, label: 'Observed times' });
  if (times.length > 500) fail('Enter at most 500 observed times');
  const s = timeStudy(times, v.rating, v.allow, v.allowBasis);
  const needed = Math.max(1, Math.ceil(s.needed - 1e-9));
  const working = v.allowBasis === 'working';
  return {
    rows: [
      { label: 'Standard time', value: round(s.standard, 4), unit: 'min per piece', hint: 'Normal time plus the allowance' },
      { label: 'Mean observed time', value: round(s.mean, 4), unit: 'min' },
      { label: 'Normal time', value: round(s.normal, 4), unit: 'min', hint: 'Mean observed time × rating' },
      { label: 'Pieces per hour', value: round(60 / s.standard, 2) },
      { label: 'Pieces per 8-hour shift', value: round(480 / s.standard, 1) },
      { label: 'Readings needed for ±5% at 95% confidence', value: needed, hint: s.n >= needed ? `You took ${s.n}: enough` : `You took ${s.n}: take ${needed - s.n} more` },
    ],
    table: {
      caption: 'Working',
      head: ['Step', 'Calculation', 'Minutes'],
      rows: [
        ['Mean observed time', `${round(s.mean * s.n, 4)} ÷ ${s.n}`, round(s.mean, 4)],
        ['Normal time', `${round(s.mean, 4)} × ${v.rating}%`, round(s.normal, 4)],
        ['Standard time', working ? `${round(s.normal, 4)} ÷ (1 − ${v.allow}%)` : `${round(s.normal, 4)} × (1 + ${v.allow}%)`, round(s.standard, 4)],
      ],
    },
  };
}

const OEE_MODES = { oee: oeeOutput, mtbf: mtbfOutput, takt: taktOutput, std: studyOutput };

// ---------- EOQ with quantity discounts ----------

function eoqOutput({ demand, orderCost, holdMode, holdVal, breaks }) {
  if (holdMode === 'pct' && holdVal > 100) fail('A holding rate above 100% of the price a year is not realistic');
  const r = eoqTiers(demand, orderCost, holdMode === 'pct' ? (price) => (price * holdVal) / 100 : () => holdVal, parseTiers(breaks));
  const { best } = r;
  const tier = r.rows.indexOf(best) + 1;
  return {
    rows: [
      { label: 'Best order quantity', value: best.q, unit: 'units', fmt: 'int', hint: best.q === best.min && best.eoq < best.min ? 'The EOQ of this tier is below its price break, so order exactly the break quantity' : best.q === best.max ? 'Order just below the next price break' : 'The EOQ of this tier lies inside its range' },
      { label: 'Unit price at that quantity', value: best.price, fmt: 'money', hint: `Tier ${tier}` },
      { label: 'Total annual cost', value: best.total, fmt: 'money', hint: 'Purchase + ordering + holding' },
      { label: 'Orders per year', value: round(demand / best.q, 2) },
      { label: 'Saving against the plain EOQ at the basic price', value: r.plain - best.total, fmt: 'money', hint: `The plain EOQ at the first price costs ${money(r.plain)} a year` },
    ],
    table: {
      caption: 'Total annual cost at every price break',
      head: ['Tier', 'From quantity', 'To quantity', 'Unit price', 'EOQ', 'Order quantity used', 'Purchase cost', 'Ordering cost', 'Holding cost', 'Total cost', 'Cheapest'],
      fmt: ['int', 'int', 'int', 'money', 1, 'int', 'money', 'money', 'money', 'money'],
      rows: r.rows.map((t, k) => [k + 1, t.min, Number.isFinite(t.max) ? t.max : 'No limit', t.price, t.eoq, t.q, t.purchase, t.ordering, t.holding, t.total, t === best ? '✓' : '']),
    },
  };
}

// ---------- ABC and Pareto analysis ----------

function abcOutput({ rows, valueMode, cutA, cutB }) {
  if (cutB < cutA) fail('Cut-off B must be at least cut-off A');
  const qc = valueMode === 'qc';
  const items = parseRows(rows, { label: 'Item', cols: qc ? 2 : 1, min: 2, max: 200 }).map(({ name, nums }) => {
    if (nums.some((x) => x < 0)) fail(`${name}: quantity, cost and value must not be negative`);
    return { name, value: qc ? nums[0] * nums[1] : nums[0] };
  });
  if (!items.every((x) => Number.isFinite(x.value))) fail('These values are too large to add up');
  const a = abcAnalysis(items, cutA, cutB);
  const p1 = (x) => `${round(x, 1)}%`;
  return {
    rows: [
      ...a.classes.map((c) => ({ label: `Class ${c.cls}`, value: c.count ? `${c.count} item${c.count === 1 ? '' : 's'} (${p1(c.itemShare)} of items) hold ${p1(c.valueShare)} of the value` : 'No items' })),
      { label: 'Total value', value: a.total, fmt: 'money' },
      { label: 'Items', value: a.n, fmt: 'int' },
      { label: 'Value held by the top 20% of items', value: round(a.top20, 1), fmt: 'pct', hint: 'Interpolated when 20% is not a whole number of items' },
    ],
    table: {
      caption: 'Items ranked by value',
      head: ['Rank', 'Item', 'Value', '% of total', 'Cumulative %', 'Cumulative % of items', 'Class'],
      fmt: ['int', 'raw', 'money', 2, 2, 2],
      rows: a.rows.map((x) => [x.rank, x.name, x.value, x.share, x.cum, x.cumItems, x.cls]),
    },
  };
}

// ---------- Newsvendor (single-period) inventory ----------

function demandFrom(v) {
  if (v.dist === 'uniform') {
    if (!(v.maxD > v.minD)) fail('Maximum demand must be more than minimum demand');
    return { kind: 'uniform', lo: v.minD, hi: v.maxD };
  }
  if (v.dist === 'list') return { kind: 'discrete', points: parseDemand(v.list) };
  return { kind: 'normal', mean: v.mean, sd: v.sd };
}

function newsvendorOutput(v) {
  const demand = demandFrom(v);
  const n = newsvendor({ ...v, shortage: v.shortage ?? 0 }, demand);
  const { best } = n;
  const exactHint = { normal: `Mean + z × standard deviation, with z = ${round(normInv(n.cr), 4)}`, uniform: 'Minimum + critical ratio × (maximum − minimum)' }[demand.kind];
  return {
    rows: [
      { label: 'Best order quantity', value: best.q, unit: 'units', hint: exactHint ? 'The whole number with the higher expected profit beside the exact optimum' : 'The smallest scenario whose chance of being met reaches the critical ratio' },
      exactHint && { label: 'Exact optimum', value: round(n.exact, 4), unit: 'units', hint: exactHint },
      { label: 'Critical ratio', value: round(n.cr, 4), hint: 'Cu ÷ (Cu + Co): the in-stock probability to aim for' },
      { label: 'Underage cost (Cu)', value: n.cu, fmt: 'money', hint: 'Profit lost on each unit of demand that goes unmet' },
      { label: 'Overage cost (Co)', value: n.co, fmt: 'money', hint: 'Loss on each unsold unit: cost − salvage' },
      { label: 'In-stock probability', value: round(best.inStock * 100, 2), fmt: 'pct', hint: 'Chance that demand does not exceed the order' },
      { label: 'Expected sales', value: round(best.sales, 4), unit: 'units' },
      { label: 'Expected lost sales', value: round(best.lost, 4), unit: 'units' },
      { label: 'Expected leftover', value: round(best.leftover, 4), unit: 'units' },
      { label: 'Fill rate', value: round(best.fill * 100, 2), fmt: 'pct', hint: 'Expected sales ÷ expected demand' },
      { label: 'Expected profit', value: best.profit, fmt: 'money', hint: 'At the best order quantity' },
    ],
    table: {
      caption: 'Expected profit by order quantity',
      head: ['Order quantity', 'Expected sales', 'Expected leftover', 'Expected lost sales', 'Expected profit', 'Best'],
      fmt: ['num', 2, 2, 2, 'money', 'raw'],
      rows: orderGrid(demand, best.q).map((q) => {
        const p = n.at(q);
        return [q, round(p.sales, 4), round(p.leftover, 4), round(p.lost, 4), round(p.profit, 2), q === best.q ? '✓' : ''];
      }),
    },
    note: n.lowTail > 0.005 ? `This normal curve puts ${round(n.lowTail * 100, 1)}% of demand below zero. That part is treated as zero demand, so the expected demand is ${round(n.mean, 2)} rather than ${v.mean}.` : undefined,
  };
}

// ---------- Marketplace seller profit ----------

const NOT_REACHABLE = 'Not reachable at any price: fees take too large a share of each rupee';

function marketplaceOutput(v) {
  const o = marketplaceOrder(v);
  return {
    rows: [
      { label: 'Profit per order sold', value: o.profit, fmt: 'money', hint: 'Expected, after fees, returns, ads and costs' },
      { label: 'Net payout from the marketplace', value: o.payout, fmt: 'money', hint: 'Cash for a delivered order, after fees, GST on fees, TCS and TDS' },
      { label: 'Profit margin on the ex-GST price', value: round(o.margin, 2), fmt: 'pct' },
      { label: 'ROI on cost and packaging', value: o.roi == null ? 'No cost entered' : round(o.roi, 2), fmt: 'pct' },
      { label: 'Break-even selling price', value: o.breakEven ?? NOT_REACHABLE, fmt: 'money', hint: 'Customer price (incl. GST) at which profit is zero' },
      { label: `Selling price for a ${v.targetMargin}% margin`, value: o.forMargin ?? NOT_REACHABLE, fmt: 'money', hint: 'Customer price (incl. GST) that gives the target margin on the ex-GST price' },
      { label: 'Marketplace fees', value: o.fees, fmt: 'money', hint: 'Commission, fixed, shipping and other fees, before GST' },
      { label: 'GST on fees', value: o.feeGst, fmt: 'money', hint: v.registered ? 'Claimed back as input credit' : 'Counted as a cost' },
      { label: 'TCS withheld', value: o.tcs, fmt: 'money', hint: 'A claimable GST credit' },
      { label: 'TDS withheld', value: o.tds, fmt: 'money', hint: 'Adjustable against income tax' },
    ],
    table: {
      caption: 'Waterfall for one order',
      head: ['Step', '₹ per order', '% of customer price'],
      fmt: ['raw', 'money', 2],
      rows: o.steps.map(([label, amount]) => [label, amount, (amount / v.price) * 100]),
    },
  };
}

// ---------- Volumetric weight, CBM and container load ----------

function parcelOutput(v) {
  const p = parcelWeight(v);
  const saved = p.governs === 'volumetric' && v.actual > 0 ? p.chargeable - p.onActual : 0;
  return [
    { label: 'Chargeable weight per piece', value: round(p.chargeable, 3), unit: 'kg', hint: `${p.governs === 'volumetric' ? 'Volumetric' : 'Actual'} weight is higher, rounded up to your slab` },
    { label: 'Volume per piece', value: round(p.volume, 2), unit: 'cm³', hint: `${round(p.volume / 1e6, 6)} m³` },
    { label: 'Volumetric weight per piece', value: round(p.volumetric, 3), unit: 'kg', hint: 'Length × width × height (cm) ÷ divisor' },
    { label: 'Actual weight per piece', value: v.actual, unit: 'kg' },
    { label: `Chargeable weight for ${fmt(v.qty, 'int')} piece${v.qty === 1 ? '' : 's'}`, value: round(p.chargeable * v.qty, 3), unit: 'kg' },
    v.rate != null && { label: 'Freight cost', value: p.chargeable * v.qty * v.rate, fmt: 'money', hint: 'Chargeable weight × rate per kg' },
    saved > TOLERANCE && { label: 'Saving if the box shrinks to match the actual weight', value: round(saved, 3), unit: 'kg per piece', hint: `Cut the box volume by ${round((1 - v.actual / p.volumetric) * 100, 1)}%, to at most ${round(v.actual * v.divisor, 0)} cm³` },
  ];
}

function containerOutput(v) {
  const nominal = v.container === 'custom' ? v.customCbm : CONTAINER_CBM[v.container];
  const c = containerLoad({ ...v, nominal });
  return [
    { label: 'Containers needed', value: c.containers, fmt: 'int', hint: `${fmt(c.perContainer, 'int')} cartons fit in one container, limited by ${c.limit}` },
    { label: 'CBM per carton', value: round(c.cbm, 6), unit: 'm³' },
    { label: 'Total CBM', value: round(c.cbm * v.qty, 4), unit: 'm³' },
    { label: 'Cartons per container by volume', value: c.byVolume, fmt: 'int', hint: `${nominal} m³ × ${v.efficiency}% usable ÷ CBM per carton` },
    { label: 'Cartons per container by weight', value: Number.isFinite(c.byWeight) ? c.byWeight : 'No limit: the cartons weigh nothing', fmt: 'int', hint: `${fmt(v.maxPayload, 'int')} kg payload ÷ weight per carton` },
    { label: 'Limiting factor', value: c.limit === 'volume' ? 'Volume' : 'Weight' },
    { label: 'Fill of the last container', value: round(c.lastFill, 1), fmt: 'pct', hint: 'Share of its capacity in the limiting factor' },
    { label: 'Total weight', value: round(v.qty * v.actual, 3), unit: 'kg' },
  ];
}

// ---------- Import landed cost ----------

function landedOutput(v) {
  const c = landedCost(v);
  const credit = v.igstCredit;
  const rows = [
    { label: 'Landed cost per unit', value: c.perUnit, fmt: 'money', hint: credit ? 'IGST left out: it is claimed back as input tax credit' : 'IGST included: it cannot be claimed back' },
    { label: 'Landed cost, total', value: c.landed, fmt: 'money', hint: 'Assessable value + duties + clearing costs' },
    { label: 'CIF value', value: c.cif, fmt: 'money', hint: 'Invoice value + freight + insurance, in rupees' },
    { label: 'Assessable value', value: c.av, fmt: 'money', hint: `CIF plus ${v.landing}% landing charges: the value duty is charged on` },
    { label: 'Basic customs duty (BCD)', value: c.bcd, fmt: 'money' },
    { label: 'Social welfare surcharge (SWS)', value: c.sws, fmt: 'money' },
    { label: 'Other duties and cess', value: c.other, fmt: 'money' },
    { label: 'IGST', value: c.igst, fmt: 'money', hint: credit ? 'Paid at the port, then claimed back, so not in the landed cost' : 'Counted in the landed cost' },
    { label: 'Total duty payable at customs', value: c.duty, fmt: 'money', hint: 'BCD + SWS + other duties + IGST' },
    { label: 'Duty as % of the invoice value', value: round((c.duty / c.fob) * 100, 2), fmt: 'pct', hint: 'All duties including IGST ÷ invoice value in rupees' },
    { label: 'Landed cost above the invoice value', value: round(((c.landed - c.fob) / c.fob) * 100, 2), fmt: 'pct', hint: 'Freight, insurance, duties and clearing on top of the invoice' },
  ];
  if (v.sellPrice != null) {
    const margin = v.sellPrice - c.perUnit;
    rows.push(
      { label: 'Margin per unit', value: margin, fmt: 'money', hint: 'Selling price − landed cost per unit' },
      { label: 'Margin on the selling price', value: round((margin / v.sellPrice) * 100, 2), fmt: 'pct' },
      { label: 'Markup on landed cost', value: round((margin / c.perUnit) * 100, 2), fmt: 'pct' },
    );
  }
  const parts = [
    ['Invoice value (FOB)', 'Invoice value × exchange rate', c.fob],
    ['Freight', 'Freight × exchange rate', c.freight],
    ['Insurance', `${v.insurance}% of FOB`, c.insurance],
    ['Landing charges', `${v.landing}% of CIF`, c.landing],
    ['Basic customs duty', `${v.bcd}% of assessable value`, c.bcd],
    ['Social welfare surcharge', `${v.sws}% of BCD`, c.sws],
    ['Other duties and cess', `${v.otherDuty}% of assessable value`, c.other],
    ['IGST', `${v.igst}% of value plus duties${credit ? ', claimed back' : ''}`, credit ? 0 : c.igst],
    ['Clearing, port and local transport', 'Your figure', v.clearing],
  ];
  return {
    rows,
    table: {
      caption: 'Where the landed cost comes from',
      head: ['Cost', 'Basis', 'Amount (₹)', 'Per unit (₹)', 'Share of landed cost'],
      fmt: ['raw', 'raw', 'money', 'money', 'pct'],
      rows: [...parts, ['Landed cost', '', c.landed]].map(([label, basis, amount]) => [label, basis, round(amount, 2), round(amount / v.qty, 2), round((amount / c.landed) * 100, 2)]),
    },
  };
}

// ---------- Multi-rate GST invoice ----------

function invoiceOutput(v) {
  const inter = v.supply === 'inter';
  const g = gstInvoice(parseInvoiceLines(v.lines), { inter, inclusive: v.priceMode === 'incl', cess: v.cess, freight: v.freight, freightGst: v.freightGst, rounding: v.round });
  const withCess = v.cess > 0;
  const withFreight = g.freight > 0;
  const rows = [
    { label: 'Grand total', value: g.grand, fmt: 'money', hint: `Taxable value + GST${withCess ? ' + cess' : ''}${withFreight ? ' + freight' : ''}${v.round === 'rupee' ? ', rounded to the nearest rupee' : ''}` },
    { label: 'Taxable value of items', value: g.taxableItems, fmt: 'money', hint: v.priceMode === 'incl' ? 'The rates with their GST taken out' : 'After line discounts' },
    ...(inter
      ? [{ label: 'IGST', value: g.igst, fmt: 'money', hint: 'Integrated GST on all items and freight' }]
      : [
        { label: 'CGST', value: g.cgst, fmt: 'money', hint: 'Central GST: half of the tax at each rate' },
        { label: 'SGST', value: g.sgst, fmt: 'money', hint: 'State GST: the other half, with any odd paisa' },
      ]),
    withCess && { label: 'Cess', value: g.cess, fmt: 'money', hint: `${v.cess}% of the taxable value of each item` },
    withFreight && { label: 'Freight with its GST', value: round(g.freight + g.freightTax, 2), fmt: 'money', hint: `Freight ₹${money(g.freight)} + GST ₹${money(g.freightTax)}; the GST is part of the tax rows` },
    v.round === 'rupee' && { label: 'Round-off', value: g.roundOff, fmt: 'money', hint: 'Added to reach a whole rupee; negative means rounded down' },
    ...g.byRate.map((r) => ({
      label: `GST ${r.rate}%`, value: r.tax, fmt: 'money',
      hint: `Taxable value ₹${money(r.taxable)}${inter ? '' : `; CGST ₹${money(r.cgst)} + SGST ₹${money(r.sgst)}`}`,
    })),
  ];
  const line = (x) => [x.name, x.qty, x.taxable, x.gst, x.tax, ...(withCess ? [x.cess] : []), x.total];
  return {
    rows,
    table: {
      caption: 'Invoice lines',
      head: ['Item', 'Qty', 'Taxable value', 'GST %', 'GST', ...(withCess ? ['Cess'] : []), 'Line total'],
      fmt: ['raw', 'num', 'money', 'num', 'money', ...(withCess ? ['money'] : []), 'money'],
      rows: [...g.items.map(line), ...(withFreight ? [line({ name: 'Freight and other charges', qty: '', taxable: g.freight, gst: v.freightGst, tax: g.freightTax, cess: 0, total: round(g.freight + g.freightTax, 2) })] : [])],
    },
  };
}

// ---------- Earned value management ----------

const EAC_METHODS = {
  cpi: 'BAC ÷ CPI: the cost performance so far continues',
  budget: 'AC + (BAC − EV): the rest of the work goes at the budgeted rate',
  both: 'AC + (BAC − EV) ÷ (CPI × SPI): cost and schedule both drive the rest',
  bottom: 'AC + the bottom-up estimate to complete',
};

function evmOutput(v) {
  const e = evm({ ...v, method: v.eacMethod });
  const verdict = (x, below, level, above) => (x < 1 - TOLERANCE ? below : x > 1 + TOLERANCE ? above : level);
  const status = `${verdict(e.cpi, 'Over budget', 'On budget', 'Under budget')} and ${verdict(e.spi, 'behind schedule', 'on schedule', 'ahead of schedule')}`;
  const index = (x, why) => (x == null ? why : round(x, 3));
  return [
    { label: 'Estimate at completion (EAC)', value: e.eac, fmt: 'money', hint: EAC_METHODS[v.eacMethod] },
    { label: 'Estimate to complete (ETC)', value: e.etc, fmt: 'money', hint: 'EAC − AC' },
    { label: 'Variance at completion (VAC)', value: e.vac, fmt: 'money', hint: 'BAC − EAC; negative means a forecast overrun' },
    { label: 'Cost performance index (CPI)', value: round(e.cpi, 3), fmt: 3, hint: 'EV ÷ AC; below 1 is over budget' },
    { label: 'Schedule performance index (SPI)', value: round(e.spi, 3), fmt: 3, hint: 'EV ÷ PV; below 1 is behind schedule' },
    { label: 'Cost variance (CV)', value: e.cv, fmt: 'money', hint: 'EV − AC' },
    { label: 'Schedule variance (SV)', value: e.sv, fmt: 'money', hint: 'EV − PV' },
    { label: 'TCPI to finish within the BAC', value: index(e.tcpiBudget, 'Not possible: the budget is already spent'), fmt: 3, hint: '(BAC − EV) ÷ (BAC − AC); above 1 needs better cost performance than so far' },
    { label: 'TCPI to finish within the EAC', value: index(e.tcpiEac, 'Not meaningful: the EAC is not above the actual cost'), fmt: 3, hint: '(BAC − EV) ÷ (EAC − AC)' },
    { label: 'Work complete', value: round(e.complete, 2), fmt: 'pct', hint: 'EV ÷ BAC' },
    { label: 'Budget spent', value: round(e.spent, 2), fmt: 'pct', hint: 'AC ÷ BAC' },
    { label: 'Status', value: status },
  ];
}

export default [
  {
    id: 'oee-takt-standard-time', name: 'OEE, MTBF, takt time and standard time', type: 'calc', group: OPS,
    desc: 'OEE, availability from MTBF and MTTR, takt time with line efficiency, and standard time from time-study readings.',
    keywords: ['oee calculator', 'overall equipment effectiveness', 'availability performance quality', 'mtbf mttr calculator', 'takt time', 'line efficiency', 'balance delay', 'standard time', 'time study', 'work measurement', 'lean manufacturing', 'tpm'],
    inputs: [
      S('mode', 'Calculate', [['oee', 'OEE (overall equipment effectiveness)'], ['mtbf', 'MTBF, MTTR and availability'], ['takt', 'Takt time and line efficiency'], ['std', 'Standard time from a time study']]),
      N('planned', 'OEE: planned production time', 480, { unit: 'min', gt: 0, max: 1e7, help: 'Shift length less scheduled breaks' }),
      N('stops', 'OEE: stop time', 47, { unit: 'min', min: 0, max: 1e7, help: 'Breakdowns, changeovers and waiting' }),
      N('ideal', 'OEE: ideal cycle time', 0.5, { unit: 'min per part', gt: 0, max: 1e6 }),
      I('total', 'OEE: total parts made', 780, { unit: 'parts', min: 1, max: 1e9, help: 'Good and rejected' }),
      I('rejects', 'OEE: rejected parts', 20, { unit: 'parts', min: 0, max: 1e9 }),
      N('opHours', 'MTBF: operating hours', 1000, { unit: 'h', gt: 0, max: 1e9 }),
      I('failures', 'MTBF: number of failures', 8, { min: 1, max: 1e9 }),
      N('repairHours', 'MTBF: total repair time', 24, { unit: 'h', min: 0, max: 1e9 }),
      N('mission', 'MTBF: mission time for reliability', 100, { unit: 'h', min: 0, max: 1e9 }),
      N('avail', 'Takt: available time per shift', 450, { unit: 'min', gt: 0, max: 1e7 }),
      N('demand', 'Takt: demand per shift', 225, { unit: 'units', gt: 0, max: 1e9 }),
      N('work', 'Takt: work content per unit', 6.5, { unit: 'min', gt: 0, max: 1e7, help: 'Total of all station times' }),
      I('stations', 'Takt: number of stations', 4, { min: 1, max: 1000 }),
      N('bottleneck', 'Takt: longest station time', 2, { unit: 'min', gt: 0, max: 1e7 }),
      TA('obs', 'Time study: observed times (min)', '0.52, 0.55, 0.50, 0.54, 0.53, 0.51, 0.56, 0.52, 0.53, 0.55', { maxLength: 5000, help: '2 to 500 readings, separated by commas, spaces or new lines' }),
      N('rating', 'Time study: performance rating', 110, { unit: '%', gt: 0, max: 300 }),
      N('allow', 'Time study: allowance', 15, { unit: '%', min: 0, max: 99 }),
      S('allowBasis', 'Time study: allowance is a % of', [['normal', 'Normal time'], ['working', 'Working time']]),
    ],
    compute: (v) => OEE_MODES[v.mode](v),
    formula: 'OEE = A × P × Q with A = (planned − stops) ÷ planned, P = ideal cycle time × parts ÷ run time, Q = good parts ÷ parts made.\nMTBF = operating hours ÷ failures; MTTR = repair hours ÷ failures; A = MTBF ÷ (MTBF + MTTR); R(t) = e^(−t ÷ MTBF).\nTakt = available time ÷ demand; stations ≥ ⌈work ÷ takt⌉; line efficiency = work ÷ (stations × the slower of takt and bottleneck).\nNormal time = mean × rating; standard time = normal × (1 + allowance), or normal ÷ (1 − allowance) on working time.\nReadings needed for ±5% at 95%: N′ = (40·√(NΣx² − (Σx)²) ÷ Σx)².',
    note: 'Planned production time should already exclude scheduled breaks; counting them measures TEEP, not OEE. Ratings and allowances are judgements from your time-study method.',
  },
  {
    id: 'eoq-quantity-discount', name: 'EOQ with quantity discounts', type: 'calc', group: OPS,
    desc: 'Best order quantity when unit price falls with order size: total annual cost at every price break and the cheapest option.',
    keywords: ['eoq with quantity discount', 'price break eoq', 'all units discount', 'bulk discount order quantity', 'total cost at price breaks', 'purchasing decision', 'economic order quantity discount', 'wilson formula price breaks', 'operations management', 'ca inter costing'],
    inputs: [
      N('demand', 'Annual demand', 10000, { unit: 'units', gt: 0, max: 1e12 }),
      N('orderCost', 'Ordering cost per order', 200, { unit: '₹', gt: 0, max: 1e9 }),
      S('holdMode', 'Holding cost is', [['pct', 'A % of the unit price per year'], ['fixed', 'A fixed ₹ per unit per year']]),
      N('holdVal', 'Holding cost', 20, { gt: 0, max: 1e9, help: 'The % of price, or the ₹ per unit per year, as chosen above' }),
      TA('breaks', 'Price breaks: minimum quantity, unit price', '1, 10.00\n500, 9.50\n1000, 9.00', { maxLength: 1000, help: 'One tier per line, 2 to 10 tiers. The tier price applies to the whole order once its minimum quantity is reached' }),
    ],
    compute: eoqOutput,
    formula: 'For each tier with price P and range [L, U]: H = i·P (or the fixed H), EOQ = √(2DS ÷ H), Q = EOQ limited to [L, U], total cost = D·P + (D ÷ Q)·S + (Q ÷ 2)·H. The tier with the lowest total cost gives the best quantity. Quantities are whole units.',
    note: 'Assumes constant demand, instant delivery and an all-units discount (the price applies to the whole order). Incremental discounts need a different calculation.',
  },
  {
    id: 'abc-pareto-analysis', name: 'ABC and Pareto analysis', type: 'calc', group: OPS,
    desc: 'Rank items by value with cumulative share and A, B, C classes for stock, customers or defects (80/20 check).',
    keywords: ['abc analysis', 'pareto analysis calculator', '80 20 rule', 'abc inventory classification', 'cumulative percentage', 'vital few trivial many', 'store management', 'material control', 'pareto chart data', 'abc analysis inventory'],
    inputs: [
      TA('rows', 'Items', 'Hydraulic power pack, 8, 50000\nServo drive, 25, 10000\nBearing set, 300, 200\nProximity sensor, 125, 400\nFilter element, 400, 100\nHydraulic hose, 200, 150\nFasteners (box), 2000, 4\nGasket, 400, 15\nLubricant (litre), 100, 50\nCleaning rags (kg), 200, 20\nSafety gloves (pair), 150, 20\nLabels (roll), 1000, 2', { maxLength: 20000, help: 'One item per line: item, annual quantity, unit cost (or item, value). 2 to 200 items' }),
      S('valueMode', 'Each line gives', [['qc', 'Item, annual quantity, unit cost'], ['value', 'Item, value']]),
      N('cutA', 'Class A: cumulative value up to', 70, { unit: '%', min: 1, max: 99 }),
      N('cutB', 'Class B: cumulative value up to', 90, { unit: '%', min: 1, max: 100, help: 'The rest is class C. Must be at least the class A cut-off' }),
    ],
    compute: abcOutput,
    formula: 'Sort by value, highest first. An item is class A while the cumulative share before it is below the A cut-off (the item that crosses the cut-off stays in A), class B while below the B cut-off, otherwise class C.',
    note: 'Cut-offs of 70/90 are common; 80/95 is also used. Value is annual quantity × unit cost unless you enter the value directly.',
  },
  {
    id: 'newsvendor-model', name: 'Newsvendor (single-period) inventory', type: 'calc', group: OPS,
    desc: 'Optimal order quantity for a perishable or one-season item from price, cost, salvage and demand, with expected profit.',
    keywords: ['newsvendor model calculator', 'newsboy problem', 'single period inventory model', 'critical ratio', 'optimal order quantity perishable', 'overage underage cost', 'seasonal inventory ordering', 'fashion retail order quantity', 'operations management', 'mba'],
    inputs: [
      N('price', 'Selling price per unit', 150, { unit: '₹', gt: 0, max: 1e9 }),
      N('cost', 'Purchase cost per unit', 90, { unit: '₹', min: 0, max: 1e9 }),
      N('salvage', 'Salvage value of an unsold unit', 40, { unit: '₹', min: -1e9, max: 1e9, help: 'Negative if you pay to dispose of leftovers' }),
      N('shortage', 'Shortage penalty per lost sale (optional)', 0, { unit: '₹', optional: true, min: 0, max: 1e9, help: 'Goodwill lost when a customer finds the item out of stock' }),
      S('dist', 'Demand follows', [['normal', 'A normal distribution'], ['uniform', 'A uniform distribution'], ['list', 'A list of scenarios']]),
      N('mean', 'Normal: mean demand', 200, { unit: 'units', gt: 0, max: 1e12 }),
      N('sd', 'Normal: standard deviation', 40, { unit: 'units', gt: 0, max: 1e12 }),
      N('minD', 'Uniform: minimum demand', 100, { unit: 'units', min: 0, max: 1e12 }),
      N('maxD', 'Uniform: maximum demand', 300, { unit: 'units', gt: 0, max: 1e12 }),
      TA('list', 'Scenarios: demand, probability %', '100, 10\n150, 20\n200, 40\n250, 20\n300, 10', { maxLength: 5000, help: 'One scenario per line, 2 to 200 lines; the probabilities must add up to 100%' }),
    ],
    compute: newsvendorOutput,
    formula: 'Underage cost Cu = price − cost + shortage penalty; overage cost Co = cost − salvage; critical ratio CR = Cu ÷ (Cu + Co).\nNormal demand: Q* = μ + zσ with z = Φ⁻¹(CR). Uniform: Q* = a + CR(b − a). Scenario list: the smallest Q whose cumulative probability reaches CR.\nProfit(Q, D) = price·min(D, Q) + salvage·max(Q − D, 0) − cost·Q − shortage·max(D − Q, 0). Expected sales and lost sales come from the normal loss function, the uniform formula or a sum over the scenarios.',
    note: 'A single-period model: leftovers are sold at the salvage value and cannot be carried over. Normal demand is floored at zero. Every price and cost is your own figure.',
  },
  {
    id: 'marketplace-seller-profit-calculator', name: 'Marketplace seller profit and payout', type: 'calc', group: RETAIL,
    desc: 'Net payout and profit per order for an online seller after commission, fixed fee, shipping, GST on fees, TCS, returns and ads.',
    keywords: ['amazon seller fees calculator', 'flipkart seller profit', 'meesho profit calculator', 'marketplace fee calculator', 'ecommerce profit margin', 'net settlement amount', 'selling price calculator', 'rto loss', 'gst on seller fees', 'amazon fba profit', 'online seller profit', 'tcs tds on sales'],
    inputs: [
      N('price', 'Selling price (customer pays, incl. GST)', 999, { unit: '₹', gt: 0, max: 1e9 }),
      N('gst', 'GST rate on the product', 5, { unit: '%', min: 0, max: 100 }),
      N('cost', 'Purchase cost per unit (excl. GST)', 450, { unit: '₹', min: 0, max: 1e9 }),
      N('pack', 'Packaging per order', 20, { unit: '₹', min: 0, max: 1e9 }),
      N('commission', 'Commission (referral fee)', 14, { unit: '%', min: 0, max: 100 }),
      S('commBase', 'Commission is charged on', [['incl', 'Price including GST'], ['excl', 'Price excluding GST']]),
      N('fixedFee', 'Fixed (closing) fee per order', 25, { unit: '₹', min: 0, max: 1e9 }),
      N('shipFee', 'Shipping and weight-handling fee', 70, { unit: '₹', min: 0, max: 1e9 }),
      N('otherFee', 'Other marketplace fees', 0, { unit: '₹', min: 0, max: 1e9 }),
      N('feeGst', 'GST on marketplace fees', 18, { unit: '%', min: 0, max: 100 }),
      C('registered', 'GST on fees is claimable as input credit (GST-registered seller)', true),
      N('tcs', 'GST TCS withheld', 0.5, { unit: '% of taxable value', min: 0, max: 100 }),
      N('tds', 'Income-tax TDS withheld', 0.1, { unit: '% of taxable value', min: 0, max: 100 }),
      N('returnPct', 'Orders returned', 10, { unit: '%', min: 0, max: 100 }),
      N('returnLoss', 'Loss per returned order', 140, { unit: '₹', min: 0, max: 1e9, help: 'Reverse shipping, fees not refunded and damage' }),
      N('ads', 'Ad spend per order', 30, { unit: '₹', min: 0, max: 1e9 }),
      N('targetMargin', 'Target margin on the ex-GST price', 15, { unit: '%', min: 0, max: 99 }),
    ],
    compute: marketplaceOutput,
    formula: 'Taxable value = price ÷ (1 + GST). Fees = commission + fixed + shipping + other; GST on fees = fees × rate. Payout = price − fees − GST on fees − (TCS% + TDS%) × taxable value.\nProfit per order sold = (1 − r)·(taxable − fees − unclaimable GST on fees − cost − packaging) − r·loss per return − ads, with r the share returned.\nProfit is linear in the price, so the break-even price and the price for the target margin are solved exactly.',
    note: 'Fee cards, GST, TCS and TDS rules differ by marketplace, category and date, so every rate is typed: take them from your seller agreement and settlement report. Estimates only, not tax or accounting advice.',
  },
  {
    id: 'volumetric-weight-cbm-calculator', name: 'Volumetric weight, CBM and container load', type: 'calc', group: RETAIL,
    desc: 'Volumetric and chargeable weight for parcels, plus carton CBM and how many cartons fit a 20 ft or 40 ft container.',
    keywords: ['volumetric weight calculator', 'dimensional weight', 'chargeable weight', 'cbm calculator', 'container loading calculator', '20ft 40ft container capacity', 'courier volumetric charges', 'air freight volumetric', 'shiprocket weight', 'parcel size and weight', 'kitne carton aayenge', 'courier ka weight kaise nikale'],
    inputs: [
      S('mode', 'Calculate', [['parcel', 'Parcel weight and freight'], ['container', 'Carton CBM and container load']]),
      S('unit', 'Dimensions in', [['cm', 'Centimetres'], ['mm', 'Millimetres'], ['m', 'Metres'], ['in', 'Inches'], ['ft', 'Feet']]),
      N('l', 'Length', 40, { gt: 0, max: 1e5 }),
      N('w', 'Width', 30, { gt: 0, max: 1e5 }),
      N('h', 'Height', 20, { gt: 0, max: 1e5 }),
      I('qty', 'Number of pieces', 1000, { min: 1, max: 1e6, help: 'Pieces or cartons in the consignment' }),
      N('actual', 'Actual weight per piece', 2.5, { unit: 'kg', min: 0, max: 1e6 }),
      N('divisor', 'Volumetric divisor', 5000, { unit: 'cm³ per kg', gt: 0, max: 1e6, help: '5000 is common for couriers, 6000 for IATA air freight; use your carrier’s figure' }),
      N('roundTo', 'Round each piece up to', 0.5, { unit: 'kg', min: 0, max: 1000, help: 'Your carrier’s weight slab; 0 for none' }),
      N('rate', 'Freight rate (optional)', null, { unit: '₹ per kg', optional: true, min: 0, max: 1e7 }),
      S('container', 'Container', [['20', '20 ft (33.2 m³)'], ['40', '40 ft (67.7 m³)'], ['40hc', '40 ft high cube (76.3 m³)'], ['custom', 'Custom volume']], '40'),
      N('customCbm', 'Custom container volume', 60, { unit: 'm³', gt: 0, max: 1e4 }),
      N('efficiency', 'Usable share of the container volume', 85, { unit: '%', min: 1, max: 100, help: 'Allows for stowage gaps and pallets' }),
      N('maxPayload', 'Maximum payload per container', 26000, { unit: 'kg', gt: 0, max: 1e6, help: 'Check the container’s rated payload' }),
    ],
    compute: (v) => (v.mode === 'container' ? containerOutput(v) : parcelOutput(v)),
    formula: 'Convert L, W, H to cm (1 in = 2.54 cm, 1 ft = 30.48 cm). Volumetric weight = L × W × H ÷ divisor. Chargeable weight = the larger of actual and volumetric, rounded up to the slab.\nCBM = L × W × H in metres. Cartons per container = the smaller of ⌊nominal m³ × usable % ÷ carton m³⌋ and ⌊payload ÷ carton kg⌋; containers = ⌈pieces ÷ cartons per container⌉.',
    note: 'Carrier divisors, rounding slabs and container inner sizes vary: confirm with the carrier or forwarder. Nominal ISO volumes: 20 ft 33.2 m³, 40 ft 67.7 m³, 40 ft high cube 76.3 m³.',
  },
  {
    id: 'landed-cost-calculator', name: 'Landed cost for imports', type: 'calc', group: RETAIL,
    desc: 'Landed cost per unit from invoice value, freight, insurance, duty, tax and clearing costs at the rates you enter.',
    keywords: ['landed cost calculator', 'import duty calculator', 'customs duty calculation', 'cif value', 'assessable value', 'bcd igst sws', 'import cost per unit', 'cost of imported goods', 'exim', 'sourcing cost calculator', 'aayat shulk', 'landed cost kaise nikale'],
    inputs: [
      N('goods', 'Invoice value (FOB)', 100000, { unit: 'invoice currency', gt: 0, max: 1e12, help: 'Value of the goods on the supplier’s invoice' }),
      N('fx', 'Exchange rate', 83, { unit: '₹ per currency unit', gt: 0, max: 1e5, help: 'Rupees for one unit of the invoice currency (1 if the invoice is in rupees). Customs applies its own notified rate for duty' }),
      N('freight', 'Freight', 8000, { unit: 'invoice currency', min: 0, max: 1e12 }),
      N('insurance', 'Insurance', 1.125, { unit: '% of FOB', min: 0, max: 100, help: 'Customs deems 1.125% of FOB when the actual premium is not known' }),
      N('landing', 'Landing charges', 1, { unit: '% of CIF', min: 0, max: 100, help: 'Customs adds this to reach the assessable value. Use 0 if your clearing costs below already include port handling' }),
      N('bcd', 'Basic customs duty (BCD)', 10, { unit: '% of assessable value', min: 0, max: 500 }),
      N('sws', 'Social welfare surcharge (SWS)', 10, { unit: '% of BCD', min: 0, max: 100, help: '0 where the goods are exempt from it' }),
      N('otherDuty', 'Other duties and cess', 0, { unit: '% of assessable value', min: 0, max: 500, help: 'Anti-dumping, safeguard or any other duty charged on the assessable value' }),
      N('igst', 'IGST on imports', 18, { unit: '%', min: 0, max: 100, help: 'Charged on the assessable value plus BCD, SWS and other duties' }),
      N('clearing', 'Clearing, port and local transport', 25000, { unit: '₹ in total', min: 0, max: 1e12, help: 'Customs broker, terminal and handling charges and transport to your warehouse' }),
      I('qty', 'Quantity in the consignment', 500, { min: 1, max: 1e9, help: 'Units, to share the landed cost over' }),
      C('igstCredit', 'IGST can be claimed as input tax credit', true, { help: 'Usually true for a GST-registered business using the goods for business' }),
      N('sellPrice', 'Selling price per unit (optional)', null, { unit: '₹ excl. GST', optional: true, gt: 0, max: 1e12, help: 'To see the margin on each unit' }),
    ],
    compute: landedOutput,
    formula: 'CIF = invoice value (FOB) + freight + insurance, converted to rupees. Assessable value = CIF × (1 + landing %).\nBCD = assessable value × BCD %; SWS = BCD × SWS %; other duty = assessable value × other %.\nIGST = (assessable value + BCD + SWS + other duty) × IGST %: each duty is charged on the ones before it.\nLanded cost = assessable value + BCD + SWS + other duty + clearing costs, plus IGST only when it cannot be claimed as credit. Per unit = landed cost ÷ quantity.',
    note: 'Duty rates, exemptions, valuation rules and tariff classification change, so enter the current figures for your goods. The landing charge is a deemed addition for customs value: set it to 0 if your clearing costs already cover port handling. An estimate for planning, not customs or tax advice.',
  },
  {
    id: 'gst-invoice-multi-rate', name: 'Multi-rate GST invoice summary', type: 'calc', group: INVOICING,
    desc: 'Items at different GST rates into a tax summary by rate with CGST and SGST or IGST, round-off and grand total.',
    keywords: ['gst invoice calculator', 'tax invoice multiple gst rates', 'cgst sgst igst split', 'hsn wise tax summary', 'invoice total with gst', 'gst bill calculator', 'bill banane ka calculator', 'tax summary by rate', 'inclusive and exclusive gst invoice', 'invoice with discount and gst'],
    inputs: [
      TA('lines', 'Items: item, qty, rate per unit, GST %, discount % (optional)', 'Packed groceries, 20, 85.55, 5\nDry fruits pack, 6, 650, 5, 10\nKitchen mixer, 2, 3499, 18\nGift hamper box, 12, 275, 18, 5', { maxLength: 10000, placeholder: 'Item, qty, rate, GST %, discount %', help: '1 to 100 lines, one item each. Do not use commas inside an item name or a number' }),
      S('supply', 'Supply', [['within', 'Within the state (CGST + SGST)'], ['inter', 'To another state (IGST)']]),
      S('priceMode', 'Rates you entered', [['excl', 'Exclude GST'], ['incl', 'Include GST']]),
      N('cess', 'Compensation cess', 0, { unit: '% on every item', min: 0, max: 100, help: 'Added on top of the taxable value, also when rates include GST. Leave 0 if it does not apply' }),
      N('freight', 'Freight or other charges (before GST)', 0, { unit: '₹', min: 0, max: 1e9 }),
      N('freightGst', 'GST on freight', 18, { unit: '%', min: 0, max: 100 }),
      S('round', 'Grand total', [['none', 'Exact, to the paisa'], ['rupee', 'Rounded to the nearest rupee']], 'rupee'),
    ],
    compute: invoiceOutput,
    formula: 'Line amount = qty × rate × (1 − discount %), rounded to the paisa. Rates excluding GST: taxable value = amount and tax = taxable value × GST %. Rates including GST: taxable value = amount ÷ (1 + GST %) and tax = amount − taxable value.\nWithin the state the tax of each GST rate is halved into CGST and SGST (SGST takes any odd paisa); to another state it is all IGST. Cess = cess % × taxable value of each item. Freight is taxed at its own rate.\nGrand total = taxable value + GST + cess + freight + GST on freight, optionally rounded to the nearest rupee with the round-off shown.',
    note: 'Every rate is the one you type: check the current GST rate for each item. Item classification (HSN), place-of-supply rules, reverse charge and e-invoicing are not covered. A billing aid, not tax advice.',
  },
  {
    id: 'earned-value-management', name: 'Earned value management (EVM)', type: 'calc', group: PROJECT,
    desc: 'CPI, SPI, CV, SV, EAC, ETC, VAC and TCPI from budget at completion, planned value, earned value and actual cost.',
    keywords: ['earned value management', 'evm calculator', 'cpi spi', 'cost variance schedule variance', 'estimate at completion eac', 'tcpi', 'pmp formulas', 'budget at completion', 'earned value analysis', 'project cost control'],
    inputs: [
      N('bac', 'Budget at completion (BAC)', 500000, { unit: '₹', gt: 0, max: 1e13 }),
      N('pv', 'Planned value (PV)', 200000, { unit: '₹', gt: 0, max: 1e13, help: 'Budgeted cost of the work scheduled to date' }),
      N('ev', 'Earned value (EV)', 180000, { unit: '₹', min: 0, max: 1e13, help: 'Budgeted cost of the work actually done to date' }),
      N('ac', 'Actual cost (AC)', 210000, { unit: '₹', gt: 0, max: 1e13, help: 'What the work done to date actually cost' }),
      S('eacMethod', 'Estimate at completion (EAC) method', Object.entries(EAC_METHODS)),
      N('etcBottom', 'Bottom-up estimate to complete (ETC)', null, { unit: '₹', optional: true, min: 0, max: 1e13, help: 'Only for the last method' }),
    ],
    compute: evmOutput,
    formula: 'CV = EV − AC; SV = EV − PV; CPI = EV ÷ AC; SPI = EV ÷ PV.\nEAC = BAC ÷ CPI, or AC + (BAC − EV), or AC + (BAC − EV) ÷ (CPI × SPI), or AC + bottom-up ETC. ETC = EAC − AC; VAC = BAC − EAC.\nTCPI = (BAC − EV) ÷ (BAC − AC) to finish within the budget, or (BAC − EV) ÷ (EAC − AC) to finish within the EAC.',
    note: 'The method names and formulas follow the PMI PMBOK Guide. Values in any one currency work; the ₹ sign is only a label.',
  },
];

