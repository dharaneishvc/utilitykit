// Commerce maths for business tools: marketplace seller economics, parcel weight, container loading, import landed cost and GST invoices. Pure.

import { fail, round } from '../core/kit.js';
import { parseRows } from './finance-core.js';

const EPS = 1e-9;

/** Root of a function that is linear in the price, or null when it never rises (the target cannot be reached at any price). */
function linearRoot(f) {
  const f0 = f(0);
  const slope = f(1) - f0;
  return slope > EPS ? Math.max(0, -f0 / slope) : null;
}

/**
 * Economics of one marketplace order. Everything is linear in the customer price, so the break-even price and the
 * price for a target margin are exact. `registered` makes the GST paid on fees a credit rather than a cost.
 */
export function marketplaceOrder(v) {
  const returned = v.returnPct / 100;
  const at = (price) => {
    const taxable = price / (1 + v.gst / 100);
    const commission = (v.commission / 100) * (v.commBase === 'incl' ? price : taxable);
    const fees = commission + v.fixedFee + v.shipFee + v.otherFee;
    const feeGst = (fees * v.feeGst) / 100;
    const tcs = (v.tcs / 100) * taxable;
    const tds = (v.tds / 100) * taxable;
    const kept = taxable - fees - (v.registered ? 0 : feeGst) - v.cost - v.pack;
    const returnLoss = returned * (kept + v.returnLoss);
    return { price, taxable, commission, fees, feeGst, tcs, tds, kept, returnLoss, gstCollected: price - taxable, payout: price - fees - feeGst - tcs - tds, profit: kept - returnLoss - v.ads };
  };
  const o = at(v.price);
  const credits = o.tcs + o.tds + (v.registered ? o.feeGst : 0);
  return {
    ...o,
    margin: (o.profit / o.taxable) * 100,
    roi: v.cost + v.pack > 0 ? (o.profit / (v.cost + v.pack)) * 100 : null,
    breakEven: linearRoot((p) => at(p).profit),
    forMargin: linearRoot((p) => at(p).profit - (v.targetMargin / 100) * at(p).taxable),
    // Each step is [label, signed amount]; the cash view ends at the payout and the profit view at the profit per order sold.
    steps: [
      ['Customer pays (incl. GST)', v.price],
      ['Commission', -o.commission],
      ['Fixed fee', -v.fixedFee],
      ['Shipping and handling fee', -v.shipFee],
      ['Other fees', -v.otherFee],
      ['GST on fees', -o.feeGst],
      ['TCS withheld', -o.tcs],
      ['TDS withheld', -o.tds],
      ['Net payout from the marketplace', o.payout],
      ['GST collected on the sale, to remit', -o.gstCollected],
      [`Credits back: TCS, TDS${v.registered ? ' and GST on fees' : ''}`, credits],
      ['Product cost', -v.cost],
      ['Packaging', -v.pack],
      ['Profit on a delivered order', o.kept],
      ['Expected loss from returns', -o.returnLoss],
      ['Ad spend', -v.ads],
      ['Profit per order sold', o.profit],
    ],
  };
}

const CM = { cm: 1, mm: 0.1, m: 100, in: 2.54, ft: 30.48 };
/** Nominal internal volumes (m³) of ISO freight containers. */
export const CONTAINER_CBM = { 20: 33.2, 40: 67.7, '40hc': 76.3 };

/** Volumetric and chargeable weight of one piece; the chargeable weight is the larger of actual and volumetric, rounded up to the carrier's slab. */
export function parcelWeight({ l, w, h, unit, actual, divisor, roundTo }) {
  const k = CM[unit];
  const volume = l * k * (w * k) * (h * k);
  const volumetric = volume / divisor;
  const bigger = Math.max(volumetric, actual);
  const slab = (x) => (roundTo > 0 ? Math.ceil(x / roundTo - EPS) * roundTo : x);
  return { volume, volumetric, governs: volumetric > actual ? 'volumetric' : 'actual', chargeable: slab(bigger), onActual: slab(actual) };
}

/** Cartons that fit a container by volume and by payload, and the containers needed for the whole consignment. */
export function containerLoad({ l, w, h, unit, qty, actual, nominal, efficiency, maxPayload }) {
  const k = CM[unit];
  const cbm = (l * k * (w * k) * (h * k)) / 1e6;
  const byVolume = Math.floor((nominal * efficiency) / 100 / cbm + EPS);
  const byWeight = actual > 0 ? Math.floor(maxPayload / actual + EPS) : Infinity;
  const perContainer = Math.min(byVolume, byWeight);
  if (perContainer < 1) fail('One carton does not fit in this container by volume or by payload: check the carton size, weight and container.');
  const containers = Math.ceil(qty / perContainer);
  return { cbm, byVolume, byWeight, perContainer, limit: byWeight < byVolume ? 'weight' : 'volume', containers, lastFill: ((qty - (containers - 1) * perContainer) / perContainer) * 100 };
}

/**
 * Import landed cost. Customs values the goods at CIF plus landing charges (the assessable value); BCD is charged on that value,
 * SWS on the BCD, other duties on the assessable value and IGST on the value plus all of them. Rates are percentages, invoice
 * amounts are in the invoice currency and `fx` converts them to rupees. IGST is left out of the landed cost when it can be claimed back.
 */
export function landedCost({ goods, fx, freight, insurance, landing, bcd, sws, otherDuty, igst, clearing, qty, igstCredit }) {
  const part = (rate, base) => (rate / 100) * base;
  const fob = goods * fx;
  const insuranceInr = part(insurance, fob);
  const cif = fob + freight * fx + insuranceInr;
  const landingInr = part(landing, cif);
  const av = cif + landingInr;
  const bcdInr = part(bcd, av);
  const swsInr = part(sws, bcdInr);
  const other = part(otherDuty, av);
  const igstInr = part(igst, av + bcdInr + swsInr + other);
  const landed = av + bcdInr + swsInr + other + clearing + (igstCredit ? 0 : igstInr);
  return { fob, freight: freight * fx, insurance: insuranceInr, cif, landing: landingInr, av, bcd: bcdInr, sws: swsInr, other, igst: igstInr, duty: bcdInr + swsInr + other + igstInr, landed, perUnit: landed / qty };
}

const MAX_LINE = 1e11;

/** Invoice lines "item, qty, rate, GST %, discount %" (the discount is optional). */
export function parseInvoiceLines(text) {
  return parseRows(text, { label: 'Line', cols: 4, minCols: 3, max: 100 }).map(({ name, nums: [qty, rate, gst, discount = 0] }, k) => {
    const at = `Line ${k + 1}`;
    if (!(qty > 0)) fail(`${at}: the quantity must be more than zero`);
    if (!(rate >= 0)) fail(`${at}: the rate must be zero or more`);
    if (!(gst >= 0 && gst <= 100)) fail(`${at}: GST must be between 0 and 100%`);
    if (!(discount >= 0 && discount <= 100)) fail(`${at}: the discount must be between 0 and 100%`);
    if (qty * rate > MAX_LINE) fail(`${at}: the amount is too large`);
    return { name, qty, rate, gst, discount };
  });
}

const paise = (rupees) => Math.round(round(rupees, 2) * 100);

/**
 * Multi-rate GST invoice. Every line is rounded to the paisa; when rates include GST the tax is what is left of the amount after the
 * taxable value. The tax of each GST rate is split into CGST and SGST for supply within the state (SGST takes an odd paisa), or is all
 * IGST. Cess is added on the taxable value of each line, freight is taxed at its own rate, and the grand total may be rounded to the rupee.
 * Amounts are returned in rupees.
 */
export function gstInvoice(lines, { inter, inclusive, cess, freight, freightGst, rounding }) {
  const items = lines.map(({ name, qty, rate, gst, discount }) => {
    const amount = paise(qty * rate * (1 - discount / 100));
    const taxable = inclusive ? paise(amount / 100 / (1 + gst / 100)) : amount;
    const tax = inclusive ? amount - taxable : paise((taxable / 100) * (gst / 100));
    const cessAmount = paise((taxable / 100) * (cess / 100));
    return { name, qty, gst, taxable, tax, cess: cessAmount, total: taxable + tax + cessAmount };
  });
  const carriage = paise(freight);
  const carriageTax = paise((carriage / 100) * (freightGst / 100));
  const groups = new Map();
  const add = (rate, taxable, tax) => {
    const g = groups.get(rate) ?? { rate, taxable: 0, tax: 0 };
    groups.set(rate, { rate, taxable: g.taxable + taxable, tax: g.tax + tax });
  };
  items.forEach((x) => add(x.gst, x.taxable, x.tax));
  if (carriage) add(freightGst, carriage, carriageTax);
  const byRate = [...groups.values()].sort((a, b) => a.rate - b.rate).map((g) => {
    const cgst = inter ? 0 : Math.floor(g.tax / 2);
    return { ...g, cgst, sgst: inter ? 0 : g.tax - cgst, igst: inter ? g.tax : 0 };
  });
  const total = (key) => byRate.reduce((s, g) => s + g[key], 0);
  const cessTotal = items.reduce((s, x) => s + x.cess, 0);
  const subtotal = items.reduce((s, x) => s + x.total, 0) + carriage + carriageTax;
  const grand = rounding === 'rupee' ? Math.round(subtotal / 100) * 100 : subtotal;
  const rupees = (p) => p / 100;
  return {
    items: items.map((x) => ({ ...x, taxable: rupees(x.taxable), tax: rupees(x.tax), cess: rupees(x.cess), total: rupees(x.total) })),
    byRate: byRate.map((g) => ({ ...g, taxable: rupees(g.taxable), tax: rupees(g.tax), cgst: rupees(g.cgst), sgst: rupees(g.sgst), igst: rupees(g.igst) })),
    taxableItems: rupees(items.reduce((s, x) => s + x.taxable, 0)),
    freight: rupees(carriage),
    freightTax: rupees(carriageTax),
    cgst: rupees(total('cgst')),
    sgst: rupees(total('sgst')),
    igst: rupees(total('igst')),
    tax: rupees(total('tax')),
    cess: rupees(cessTotal),
    subtotal: rupees(subtotal),
    roundOff: rupees(grand - subtotal),
    grand: rupees(grand),
  };
}
