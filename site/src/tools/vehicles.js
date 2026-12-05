import { fail, round, parseDate, isoDate, longDate } from '../core/kit.js';
import { parseTyre, speedAt, rpmAt } from '../lib/vehicles-tyre.js';

const num = (id, label, value, unit, o = {}) => ({ id, label, type: 'number', value, unit, ...o });
const int = (id, label, value, unit, o = {}) => ({ id, label, type: 'int', value, unit, ...o });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const isNum = (s) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s);
const MI = 1.609344;
const UKGAL = 4.54609;
const USGAL = 3.785411784;
const G = 9.80665;
const DAY = 864e5;
const price = (id, label, value, unit = '₹/L') => num(id, label, value, unit, { gt: 0, max: 1e5 });
const mileage = (id = 'kmpl', value = 15, label = 'Mileage') => num(id, label, value, 'km/L', { gt: 0, max: 500 });
const money = (label, v) => ({ label, value: Math.round(v), fmt: 'money' });
const tyreIn = (id, label, value) => ({ id, label, type: 'text', value, placeholder: '205/55 R16', maxLength: 40, help: 'Metric (205/55 R16) or flotation (31x10.50R15)' });
function tyre(s, label) {
  const t = parseTyre(s);
  if (!t) fail(`${label}: enter a size like 205/55 R16`);
  return t;
}
/** "h:mm", "h:mm:ss" or decimal hours → hours. */
function hours(s, label) {
  const t = String(s).trim();
  if (isNum(t)) return +t;
  const m = t.match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
  if (!m) fail(`${label}: use hours like 2.5 or 2:30`);
  return +m[1] + m[2] / 60 + (m[3] ? m[3] / 3600 : 0);
}
const p2 = (n) => String(n).padStart(2, '0');
const hm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${p2(m % 60)} min`; };
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const clock = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${p2(Math.floor(x / 60))}:${p2(x % 60)}`; };

const running = [
  { id: 'trip-fuel-cost', name: 'Trip fuel cost calculator', type: 'calc', group: 'Fuel economy and running costs',
    desc: 'Fuel needed and cost for a road trip, with tolls and per-person share.',
    keywords: ['trip cost', 'fuel cost calculator', 'petrol cost for trip', 'diesel cost', 'road trip budget', 'travel cost'],
    inputs: [num('km', 'Distance (one way)', 350, 'km', { gt: 0, max: 1e6 }), { id: 'rt', label: 'Round trip', type: 'checkbox', value: true },
      mileage(), price('fp', 'Fuel price', 103), num('toll', 'Tolls and parking', 600, '₹', { min: 0, max: 1e7 }), int('ppl', 'People sharing', 4, null, { min: 1, max: 100 })],
    compute({ km, rt, kmpl, fp, toll, ppl }) {
      const d = km * (rt ? 2 : 1); const L = d / kmpl; const cost = L * fp + toll;
      return [{ label: 'Total distance', value: round(d, 1), unit: 'km' }, { label: 'Fuel needed', value: round(L, 1), unit: 'L' },
        money('Fuel cost', L * fp), money('Total trip cost', cost), money('Per person', cost / ppl), { label: 'Cost per km', value: round(cost / d, 2), fmt: 'money' }];
    },
    formula: 'Fuel = distance ÷ mileage; cost = fuel × price + tolls' },

  { id: 'fuel-mileage', name: 'Mileage calculator (km/L)', type: 'calc', group: 'Fuel economy and running costs',
    desc: 'Real fuel efficiency from odometer readings and fuel filled (tank-to-tank), in km/L, L/100 km and mpg.',
    keywords: ['mileage calculator', 'km per litre', 'fuel average', 'bike mileage', 'car mileage', 'l/100km', 'mpg', 'average nikalna'],
    inputs: [num('o1', 'Odometer at last full tank', 12000, 'km', { min: 0, max: 1e7 }), num('o2', 'Odometer now', 12450, 'km', { min: 0, max: 1e7 }),
      num('L', 'Fuel filled to full', 30, 'L', { gt: 0, max: 1e5 }), num('fp', 'Fuel price (optional)', '', '₹/L', { optional: true, gt: 0, max: 1e5 })],
    compute({ o1, o2, L, fp }) {
      if (o2 <= o1) fail('Current odometer must be more than the previous reading');
      const k = (o2 - o1) / L;
      return [{ label: 'Mileage', value: round(k, 2), unit: 'km/L' }, { label: 'Consumption', value: round(100 / k, 2), unit: 'L/100 km' },
        { label: 'US mpg', value: round(k * USGAL / MI, 1) }, { label: 'UK mpg', value: round(k * UKGAL / MI, 1) }, { label: 'Distance', value: o2 - o1, unit: 'km' },
        fp != null ? { label: 'Fuel cost per km', value: round(fp / k, 2), fmt: 'money' } : null];
    },
    note: 'Fill to full both times at the same pump for best accuracy.' },

  { id: 'cost-per-km', name: 'Vehicle cost per km', type: 'calc', group: 'Fuel economy and running costs',
    desc: 'True running cost per km including fuel, service, insurance, tyres and parking.',
    keywords: ['cost per km', 'running cost', 'per km cost car', 'bike running cost', 'vehicle expense'],
    inputs: [num('kmm', 'Distance per month', 1200, 'km', { gt: 0, max: 1e6 }), mileage(), price('fp', 'Fuel price', 103),
      num('ins', 'Insurance', 15000, '₹/year', { min: 0, max: 1e8 }), num('svc', 'Service and repairs', 12000, '₹/year', { min: 0, max: 1e8 }),
      num('tyres', 'Tyres', 5000, '₹/year', { min: 0, max: 1e8 }), num('park', 'Parking, tolls, wash', 1500, '₹/month', { min: 0, max: 1e8 })],
    compute({ kmm, kmpl, fp, ins, svc, tyres, park }) {
      const fuel = kmm * 12 / kmpl * fp; const fixed = ins + svc + tyres + park * 12; const yr = fuel + fixed;
      const k = kmm * 12;
      return { rows: [{ label: 'Cost per km', value: round(yr / k, 2), fmt: 'money' }, { label: 'Fuel only per km', value: round(fp / kmpl, 2), fmt: 'money' },
        money('Per month', yr / 12), money('Per year', yr)],
      table: { head: ['Item', '₹/year', '₹/km'], rows: [['Fuel', Math.round(fuel), round(fuel / k, 2)], ['Insurance', ins, round(ins / k, 2)], ['Service', svc, round(svc / k, 2)], ['Tyres', tyres, round(tyres / k, 2)], ['Parking etc.', park * 12, round(park * 12 / k, 2)]] } };
    },
    note: 'Excludes depreciation and loan interest; see the ownership cost calculator for those.' },

  { id: 'ev-charging-cost', name: 'EV charging cost and time', type: 'calc', group: 'Electric vehicles',
    desc: 'Electricity used, cost and time to charge an electric car or scooter from one battery level to another.',
    keywords: ['ev charging cost', 'electric car charging', 'charging time', 'ev per km cost', 'scooter charging', 'kwh cost'],
    inputs: [num('kwh', 'Usable battery', 30, 'kWh', { gt: 0, max: 500 }), num('from', 'From', 20, '%', { min: 0, max: 100 }), num('to', 'To', 80, '%', { min: 0, max: 100 }),
      num('tariff', 'Electricity tariff', 8, '₹/kWh', { min: 0, max: 1000 }), num('kw', 'Charger power', 7.2, 'kW', { gt: 0, max: 1000 }),
      num('eff', 'Charging efficiency', 90, '%', { gt: 0, max: 100 }), num('kmkwh', 'Efficiency (optional)', 7, 'km/kWh', { optional: true, gt: 0, max: 100 })],
    compute({ kwh, from, to, tariff, kw, eff, kmkwh }) {
      if (to <= from) fail('Target charge must be higher than the starting charge');
      const into = kwh * (to - from) / 100; const grid = into / (eff / 100);
      return [{ label: 'Energy from the grid', value: round(grid, 2), unit: 'kWh' }, money('Charging cost', grid * tariff), { label: 'Charging time (approx.)', value: hm(grid / kw) },
        kmkwh != null ? { label: 'Range added', value: Math.round(into * kmkwh), unit: 'km', fmt: 'int' } : null,
        kmkwh != null ? { label: 'Cost per km', value: round(grid * tariff / (into * kmkwh), 2), fmt: 'money' } : null];
    },
    note: 'DC fast charging slows down above ~80%, so real time is longer near full.' },

  { id: 'ev-range', name: 'EV range calculator', type: 'calc', group: 'Electric vehicles',
    desc: 'Estimated driving range from battery size, consumption and charge level, with a reserve.',
    keywords: ['ev range', 'electric car range', 'range anxiety', 'wh per km', 'km per charge'],
    inputs: [num('kwh', 'Usable battery', 30, 'kWh', { gt: 0, max: 500 }), num('soc', 'Current charge', 90, '%', { min: 0, max: 100 }),
      num('wh', 'Consumption', 140, 'Wh/km', { gt: 0, max: 2000, help: 'Car ~120–180, scooter ~25–40' }), num('adj', 'Conditions adjustment', 0, '%', { min: -50, max: 200, help: 'e.g. +15% for highway with AC' }),
      num('res', 'Keep in reserve', 10, '%', { min: 0, max: 100 })],
    compute({ kwh, soc, wh, adj, res }) {
      const use = wh * (1 + adj / 100);
      const usable = kwh * Math.max(0, soc - res) / 100;
      return [{ label: 'Range', value: Math.round(usable * 1000 / use), unit: 'km', fmt: 'int' }, { label: 'Full-charge range (0–100%)', value: Math.round(kwh * 1000 / use), unit: 'km', fmt: 'int' },
        { label: 'Efficiency', value: round(1000 / use, 2), unit: 'km/kWh' }];
    },
    formula: 'Range = battery × (charge − reserve) ÷ consumption' },

  { id: 'ev-vs-petrol-cng', name: 'EV vs petrol vs CNG cost comparison', type: 'calc', group: 'Electric vehicles',
    desc: 'Compare monthly running cost of petrol, CNG and electric vehicles and the break-even time for the higher price.',
    keywords: ['ev vs petrol', 'cng vs petrol', 'electric vs petrol cost', 'which car to buy', 'cng savings', 'ev savings'],
    inputs: [num('kmm', 'Distance per month', 1500, 'km', { gt: 0, max: 1e6 }),
      price('pp', 'Petrol price', 103), mileage('pk', 15, 'Petrol mileage'),
      price('cp', 'CNG price', 80, '₹/kg'), num('ck', 'CNG mileage', 22, 'km/kg', { gt: 0, max: 500 }),
      num('ep', 'Electricity tariff', 8, '₹/kWh', { min: 0, max: 1000 }), num('ek', 'EV efficiency', 7, 'km/kWh', { gt: 0, max: 100 }),
      num('cx', 'CNG model costs more by', 90000, '₹', { min: 0, max: 1e8 }), num('ex', 'EV costs more by', 400000, '₹', { min: 0, max: 1e8 })],
    compute({ kmm, pp, pk, cp, ck, ep, ek, cx, ex }) {
      const p = kmm / pk * pp; const c = kmm / ck * cp; const e = kmm / ek * ep;
      const be = (extra, save) => (extra === 0 ? 'Immediately' : save <= 0 ? 'Never (no savings)' : `${round(extra / save, 1)} months (${Math.round(extra / save * kmm).toLocaleString('en-IN')} km)`);
      return { rows: [money('Petrol per month', p), money('CNG per month', c), money('EV per month', e),
        { label: 'CNG break-even', value: be(cx, p - c) }, { label: 'EV break-even', value: be(ex, p - e) }],
      table: { head: ['Fuel', '₹/km', '₹/month', '₹/year'], rows: [['Petrol', round(pp / pk, 2), Math.round(p), Math.round(p * 12)], ['CNG', round(cp / ck, 2), Math.round(c), Math.round(c * 12)], ['Electric', round(ep / ek, 2), Math.round(e), Math.round(e * 12)]] } };
    },
    note: 'Running cost only; insurance, service and resale differ between fuel types.' },

  { id: 'ownership-cost', name: 'Vehicle total cost of ownership', type: 'calc', group: 'Fuel economy and running costs',
    desc: 'Total cost of owning a car or bike over several years: depreciation, loan interest, fuel, insurance and service.',
    keywords: ['total cost of ownership', 'car ownership cost', 'tco', 'vehicle cost over 5 years', 'depreciation'],
    inputs: [num('price', 'On-road price', 1000000, '₹', { gt: 0, max: 1e10 }), int('yrs', 'Years of ownership', 5, null, { min: 1, max: 30 }),
      num('resale', 'Resale value at the end', 45, '% of price', { min: 0, max: 100 }), num('kmy', 'Distance per year', 12000, 'km', { min: 0, max: 1e6 }),
      mileage(), price('fp', 'Fuel price', 103), num('ins', 'Insurance (average)', 20000, '₹/year', { min: 0, max: 1e8 }),
      num('svc', 'Service and repairs (average)', 15000, '₹/year', { min: 0, max: 1e8 }), num('int', 'Total loan interest (optional)', 0, '₹', { min: 0, max: 1e10 })],
    compute({ price: pr, yrs, resale, kmy, kmpl, fp, ins, svc, int: li }) {
      const dep = pr * (1 - resale / 100); const fuel = kmy * yrs / kmpl * fp;
      const tot = dep + fuel + ins * yrs + svc * yrs + li; const km = kmy * yrs;
      return { rows: [money('Total cost of ownership', tot), money('Per year', tot / yrs), money('Per month', tot / yrs / 12),
        km > 0 ? { label: 'Per km', value: round(tot / km, 2), fmt: 'money' } : null],
      table: { head: ['Item', '₹', 'Share %'], rows: [['Depreciation', Math.round(dep)], ['Fuel', Math.round(fuel)], ['Insurance', Math.round(ins * yrs)], ['Service', Math.round(svc * yrs)], ['Loan interest', Math.round(li)]]
        .map(([k, v]) => [k, v, tot ? round(v / tot * 100, 1) : 0]) } };
    } },
];

const SURFACE = [['0.7', 'Dry asphalt (μ 0.7)'], ['0.5', 'Wet asphalt (μ 0.5)'], ['0.35', 'Gravel / dirt (μ 0.35)'], ['0.2', 'Snow (μ 0.2)'], ['0.1', 'Ice (μ 0.1)']];
const spdU = sel('su', 'Speed unit', [['kmh', 'km/h'], ['mph', 'mph']], 'kmh');
const toKmh = (v, su) => (su === 'mph' ? v * MI : v);

const vmath = [
  { id: 'tyre-size-comparison', name: 'Tyre size comparison', type: 'calc', group: 'Vehicle dynamics',
    desc: 'Compare two tyre sizes: diameter, sidewall, circumference, revolutions per km and the speedometer change.',
    keywords: ['tyre size calculator', 'tire size comparison', 'tyre upsize', '205/55 r16', 'wheel size', 'tyre diameter'],
    inputs: [tyreIn('a', 'Current tyre', '185/65 R15'), tyreIn('b', 'New tyre', '195/55 R16')],
    compute({ a, b }) {
      const x = tyre(a, 'Current tyre'); const y = tyre(b, 'New tyre');
      const d = (y.diameter / x.diameter - 1) * 100;
      const row = (n, k, dp = 1) => [n, round(x[k], dp), round(y[k], dp), round(y[k] - x[k], dp), round((y[k] / x[k] - 1) * 100, 2)];
      return { rows: [{ label: 'Diameter difference', value: round(d, 2), fmt: 'pct' },
        { label: 'Speedometer shows 100 km/h, actual', value: round(100 * y.diameter / x.diameter, 1), unit: 'km/h' },
        { label: 'Verdict', value: Math.abs(d) <= 3 ? 'Within ±3% (generally acceptable)' : 'Over ±3%: check fitment and speedometer' }],
      table: { head: ['Measure', 'Current', 'New', 'Difference', '%'], rows: [row('Width (mm)', 'width'), row('Sidewall (mm)', 'sidewall'), row('Diameter (mm)', 'diameter'),
        row('Circumference (mm)', 'circumference'), row('Revs per km', 'revsPerKm'), row('Rim (in)', 'rim')] } };
    },
    formula: 'Diameter = rim × 25.4 + 2 × width × aspect ÷ 100' },

  { id: 'speedometer-error', name: 'Speedometer error calculator', type: 'calc', group: 'Vehicle dynamics',
    desc: 'Speedometer error from a GPS reading, with a correction table of true speeds.',
    keywords: ['speedometer error', 'gps speed vs speedometer', 'speedo accuracy', 'actual speed', 'odometer error'],
    inputs: [num('ind', 'Speedometer reading', 100, null, { gt: 0, max: 1000 }), num('gps', 'GPS speed', 95, null, { gt: 0, max: 1000 }), spdU],
    compute({ ind, gps, su }) {
      const r = gps / ind;
      return { rows: [{ label: 'Speedometer error', value: round((ind / gps - 1) * 100, 2), fmt: 'pct' }, { label: 'Reads', value: ind > gps ? 'High (over-reads)' : ind < gps ? 'Low (under-reads)' : 'Exact' },
        { label: 'Odometer: 100 shown is actually', value: round(100 * r, 1), unit: su === 'mph' ? 'mi' : 'km' }],
      table: { head: ['Shown', 'Actual'], rows: [20, 40, 60, 80, 100, 120, 140].map((s) => [s, round(s * r, 1)]) } };
    },
    note: 'Most rules (e.g. UN R39) allow the speedometer to read high but never low.' },

  { id: 'gear-speed-rpm', name: 'Gear speed and RPM calculator', type: 'calc', group: 'Engines and drivetrain',
    desc: 'Road speed in each gear at a given engine RPM, and engine RPM at a cruising speed, from gear ratios and tyre size.',
    keywords: ['gear ratio calculator', 'rpm to speed', 'speed in each gear', 'final drive', 'cruising rpm'],
    inputs: [{ id: 'gears', label: 'Gear ratios', type: 'text', value: '3.545, 1.904, 1.233, 0.885, 0.725', maxLength: 200 }, num('fd', 'Final drive ratio', 4.07, null, { gt: 0, max: 50 }),
      tyreIn('t', 'Tyre size', '185/65 R15'), int('rpm', 'Engine RPM', 6000, 'rpm', { gt: 0, max: 30000 }), num('cruise', 'Cruising speed', 100, 'km/h', { gt: 0, max: 600 })],
    compute({ gears, fd, t, rpm, cruise }) {
      const g = String(gears).split(/[\s,;]+/).filter(Boolean);
      if (!g.length || g.length > 12 || !g.every(isNum) || g.some((x) => +x <= 0)) fail('Enter 1–12 positive gear ratios separated by commas');
      const c = tyre(t, 'Tyre size').circumference;
      const rows = g.map((x, i) => [i + 1, +x, round(speedAt(rpm, +x, fd, c), 1), Math.round(rpmAt(cruise, +x, fd, c))]);
      return { rows: [{ label: `Top speed at ${rpm} rpm`, value: Math.max(...rows.map((r) => r[2])), unit: 'km/h' }, { label: `RPM at ${cruise} km/h in top gear`, value: rows[rows.length - 1][3], fmt: 'int' }],
        table: { head: ['Gear', 'Ratio', `km/h at ${rpm} rpm`, `rpm at ${cruise} km/h`], rows } };
    },
    formula: 'Speed (km/h) = rpm × tyre circumference (m) × 60 ÷ (gear × final drive × 1000)' },

  { id: 'acceleration-0-100', name: '0–100 km/h acceleration calculator', type: 'calc', group: 'Vehicle dynamics',
    desc: 'Average acceleration, g-force and distance covered from a 0–100 km/h (or any speed range) time.',
    keywords: ['0-100 acceleration', '0 to 60', 'acceleration calculator', 'g force', 'car acceleration'],
    inputs: [num('v0', 'Start speed', 0, null, { min: 0, max: 1000 }), num('v1', 'End speed', 100, null, { gt: 0, max: 1000 }), spdU, num('t', 'Time', 10.5, 's', { gt: 0, max: 1000 })],
    compute({ v0, v1, su, t }) {
      if (v1 <= v0) fail('End speed must be higher than start speed');
      const a = (toKmh(v1, su) - toKmh(v0, su)) / 3.6 / t;
      return [{ label: 'Average acceleration', value: round(a, 2), unit: 'm/s²' }, { label: 'g-force', value: round(a / G, 3), unit: 'g' },
        { label: 'Distance covered', value: round((toKmh(v0, su) + toKmh(v1, su)) / 3.6 / 2 * t, 1), unit: 'm' },
        { label: su === 'kmh' ? 'Equivalent 0–60 mph (approx.)' : 'Equivalent 0–100 km/h (approx.)', value: round(su === 'kmh' ? 60 * MI / 3.6 / a : 100 / 3.6 / a, 2), unit: 's' }];
    },
    formula: 'a = Δv ÷ t; distance = average speed × t (constant acceleration)' },

  { id: 'quarter-mile-hp', name: 'Horsepower from quarter-mile time', type: 'calc', group: 'Engines and drivetrain',
    desc: 'Estimate wheel or engine horsepower from quarter-mile elapsed time or trap speed and vehicle weight.',
    keywords: ['quarter mile horsepower', 'et to hp', 'trap speed hp', 'drag race calculator', 'hp from 1/4 mile'],
    inputs: [num('kg', 'Weight with driver', 1400, 'kg', { gt: 0, max: 1e5 }), num('et', 'Elapsed time (optional)', 14.5, 's', { optional: true, gt: 0, max: 100 }),
      num('trap', 'Trap speed (optional)', 155, 'km/h', { optional: true, gt: 0, max: 1000 })],
    compute({ kg, et, trap }) {
      if (et == null && trap == null) fail('Enter the elapsed time or the trap speed');
      const lb = kg / 0.45359237;
      const a = et != null ? lb / (et / 5.825) ** 3 : null; const b = trap != null ? lb * (trap / MI / 234) ** 3 : null;
      return [a != null ? { label: 'HP from ET', value: Math.round(a), unit: 'hp', fmt: 'int' } : null, b != null ? { label: 'HP from trap speed', value: Math.round(b), unit: 'hp', fmt: 'int' } : null,
        { label: 'In kW', value: round((b ?? a) * 0.745699872, 1), unit: 'kW' }, { label: 'Power-to-weight', value: round((b ?? a) / kg * 1000, 1), unit: 'hp per tonne' }];
    },
    note: 'Empirical drag-strip formulas; trap speed is the more reliable estimate.', formula: 'HP = lb ÷ (ET ÷ 5.825)³; HP = lb × (mph ÷ 234)³' },

  { id: 'engine-displacement', name: 'Engine displacement (cc) calculator', type: 'calc', group: 'Engines and drivetrain',
    desc: 'Engine capacity in cc, litres and cubic inches from bore, stroke and number of cylinders.',
    keywords: ['engine cc', 'displacement calculator', 'bore stroke', 'engine capacity', 'cubic capacity'],
    inputs: [num('bore', 'Bore', 73, 'mm', { gt: 0, max: 1000 }), num('stroke', 'Stroke', 74.5, 'mm', { gt: 0, max: 1000 }), int('cyl', 'Cylinders', 4, null, { min: 1, max: 32 })],
    compute({ bore, stroke, cyl }) {
      const cc = Math.PI / 4 * bore ** 2 * stroke * cyl / 1000;
      return [{ label: 'Displacement', value: round(cc, 1), unit: 'cc' }, { label: 'Litres', value: round(cc / 1000, 2), unit: 'L' }, { label: 'Cubic inches', value: round(cc / 16.387064, 1), unit: 'cu in' },
        { label: 'Per cylinder', value: round(cc / cyl, 1), unit: 'cc' }, { label: 'Bore/stroke ratio', value: round(bore / stroke, 3) },
        { label: 'Type', value: bore > stroke ? 'Oversquare (short stroke)' : bore < stroke ? 'Undersquare (long stroke)' : 'Square' }];
    },
    formula: 'cc = π/4 × bore² × stroke × cylinders ÷ 1000 (mm)' },

  { id: 'compression-ratio', name: 'Compression ratio calculator', type: 'calc', group: 'Engines and drivetrain',
    desc: 'Static compression ratio from bore, stroke, chamber volume, gasket, deck clearance and piston dome or dish.',
    keywords: ['compression ratio', 'static compression', 'head gasket', 'combustion chamber', 'engine building'],
    inputs: [num('bore', 'Bore', 86, 'mm', { gt: 0, max: 500 }), num('stroke', 'Stroke', 86, 'mm', { gt: 0, max: 500 }), num('ch', 'Combustion chamber', 40, 'cc', { min: 0, max: 5000 }),
      num('gth', 'Gasket thickness', 1, 'mm', { min: 0, max: 20 }), num('gb', 'Gasket bore', 88, 'mm', { gt: 0, max: 500 }), num('deck', 'Deck clearance', 0.2, 'mm', { min: -5, max: 20 }),
      num('dish', 'Piston dish (+) or dome (−)', 5, 'cc', { min: -500, max: 500 })],
    compute({ bore, stroke, ch, gth, gb, deck, dish }) {
      const swept = Math.PI / 4 * bore ** 2 * stroke / 1000;
      const clear = ch + Math.PI / 4 * gb ** 2 * gth / 1000 + Math.PI / 4 * bore ** 2 * deck / 1000 + dish;
      if (clear <= 0) fail('Clearance volume must be positive; check dome and chamber volumes');
      return [{ label: 'Compression ratio', value: `${round((swept + clear) / clear, 2)} : 1` }, { label: 'Swept volume per cylinder', value: round(swept, 1), unit: 'cc' }, { label: 'Clearance volume', value: round(clear, 2), unit: 'cc' }];
    },
    formula: 'CR = (swept + clearance) ÷ clearance; clearance = chamber + gasket + deck + dish' },

  { id: 'stopping-distance', name: 'Stopping distance calculator', type: 'calc', group: 'Vehicle dynamics',
    desc: 'Reaction, braking and total stopping distance for a speed, road surface and slope.',
    keywords: ['stopping distance', 'braking distance', 'reaction distance', 'safe distance', 'road safety'],
    inputs: [num('v', 'Speed', 80, 'km/h', { gt: 0, max: 500 }), num('rt', 'Reaction time', 1.5, 's', { min: 0, max: 10 }), sel('mu', 'Road surface', SURFACE, '0.7'),
      num('grade', 'Slope (+ uphill, − downhill)', 0, '%', { min: -30, max: 30 })],
    compute({ v, rt, mu, grade }) {
      const k = (+mu + grade / 100) * G;
      if (k <= 0) fail('On this slope and surface the vehicle cannot stop by braking alone');
      const d = (s) => { const ms = s / 3.6; return [ms * rt, ms * ms / (2 * k)]; };
      const [r, b] = d(v);
      return { rows: [{ label: 'Total stopping distance', value: round(r + b, 1), unit: 'm' }, { label: 'Reaction distance', value: round(r, 1), unit: 'm' }, { label: 'Braking distance', value: round(b, 1), unit: 'm' },
        { label: 'Two-second gap', value: round(v / 3.6 * 2, 1), unit: 'm' }],
      table: { head: ['Speed km/h', 'Reaction m', 'Braking m', 'Total m'], rows: [20, 40, 60, 80, 100, 120].map((s) => { const [x, y] = d(s); return [s, round(x, 1), round(y, 1), round(x + y, 1)]; }) } };
    },
    formula: 'Braking = v² ÷ (2g(μ + grade)); reaction = v × reaction time' },
];

const trips = [
  { id: 'travel-time', name: 'Travel time and arrival calculator', type: 'calc', group: 'Trip planning',
    desc: 'Driving time and arrival time from distance, average speed and breaks.',
    keywords: ['travel time', 'arrival time', 'how long to drive', 'journey time', 'eta calculator', 'road trip time'],
    inputs: [num('km', 'Distance', 550, 'km', { gt: 0, max: 1e6 }), num('v', 'Average speed', 60, 'km/h', { gt: 0, max: 2000 }),
      int('stops', 'Breaks', 2, null, { min: 0, max: 100 }), int('mins', 'Minutes per break', 20, 'min', { min: 0, max: 600 }),
      { id: 'dep', label: 'Departure date', type: 'date', value: 'today' }, { id: 't', label: 'Departure time', type: 'time', value: '06:00' }],
    compute({ km, v, stops, mins, dep, t }) {
      const h = km / v + stops * mins / 60;
      if (h > 24 * 365) fail('Trip is longer than a year; check the speed');
      const start = parseDate(dep).getTime() + toMin(t) * 6e4;
      const end = new Date(start + h * 36e5);
      const days = Math.floor((end - parseDate(dep)) / DAY);
      return [{ label: 'Total time', value: hm(h) }, { label: 'Driving time', value: hm(km / v) },
        { label: 'Arrival', value: `${clock(end.getUTCHours() * 60 + end.getUTCMinutes())}${days ? ` (+${days} day${days > 1 ? 's' : ''})` : ''}` }, { label: 'Arrival date', value: longDate(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()))) }];
    } },

  { id: 'average-speed', name: 'Average speed calculator (multi-leg)', type: 'calc', group: 'Trip planning',
    desc: 'Overall average speed across several legs of a journey (distance-weighted, not the average of speeds).',
    keywords: ['average speed', 'average speed of journey', 'trip average speed', 'distance time speed'],
    inputs: [{ id: 'legs', label: 'Legs (distance km, time)', type: 'textarea', value: '120, 2:00\n80, 1:15\n200, 3', help: 'Time as hours (2.5) or h:mm', maxLength: 5000 }],
    compute({ legs }) {
      const L = String(legs).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!L.length) fail('Enter at least one leg');
      if (L.length > 50) fail('At most 50 legs');
      let D = 0; let H = 0;
      const rows = L.map((l, i) => {
        const p = l.split(/\s*[,;\t]\s*/);
        if (p.length !== 2 || !isNum(p[0])) fail(`Line ${i + 1}: enter distance, time`);
        const d = +p[0]; const h = hours(p[1], `Line ${i + 1}`);
        if (d < 0 || h <= 0) fail(`Line ${i + 1}: distance must be 0 or more and time positive`);
        D += d; H += h;
        return [i + 1, d, hm(h), round(d / h, 1)];
      });
      return { rows: [{ label: 'Average speed', value: round(D / H, 2), unit: 'km/h' }, { label: 'Total distance', value: round(D, 2), unit: 'km' }, { label: 'Total time', value: hm(H) }],
        table: { head: ['Leg', 'km', 'Time', 'km/h'], rows } };
    },
    formula: 'Average speed = total distance ÷ total time' },

  

  { id: 'jet-lag-planner', name: 'Jet lag planner', type: 'calc', group: 'Trip planning',
    desc: 'Recovery time and a day-by-day sleep shift plan for flying across time zones.',
    keywords: ['jet lag', 'time zone travel', 'jet lag calculator', 'sleep schedule travel', 'flight time difference'],
    inputs: [num('off', 'Destination is ahead by', 5.5, 'hours', { min: -14, max: 14, help: 'Negative if the destination is behind (flying west)' }),
      { id: 'bed', label: 'Usual bedtime', type: 'time', value: '23:00' }, { id: 'wake', label: 'Usual wake time', type: 'time', value: '07:00' },
      { id: 'fly', label: 'Travel date', type: 'date', value: 'today' }, int('pre', 'Days to adjust before flying', 3, null, { min: 0, max: 7 })],
    compute({ off, bed, wake, fly, pre }) {
      const east = off > 0; const h = Math.abs(off);
      // Typical recovery: ~1 day per hour flying east, ~1 day per 1.5 hours flying west.
      const days = h === 0 ? 0 : Math.ceil(east ? h : h / 1.5);
      const shift = Math.min(pre, Math.ceil(h));
      const d0 = parseDate(fly);
      const rows = [];
      for (let i = shift; i >= 1; i--) {
        const s = (east ? -1 : 1) * Math.min(h, shift - i + 1) * 60;
        rows.push([isoDate(new Date(d0.getTime() - i * DAY)), clock(toMin(bed) + s), clock(toMin(wake) + s), east ? 'Get bright light soon after waking' : 'Get bright light in the evening']);
      }
      rows.push([isoDate(d0), 'Destination bedtime', 'Destination wake time', 'Set your watch to destination time; hydrate, avoid alcohol']);
      for (let i = 1; i <= Math.min(days, 7); i++) rows.push([isoDate(new Date(d0.getTime() + i * DAY)), clock(toMin(bed)), clock(toMin(wake)), east ? 'Morning light, avoid late naps' : 'Afternoon light, stay up until local bedtime']);
      return { rows: [{ label: 'Direction', value: h === 0 ? 'No time change' : east ? 'Eastward (harder)' : 'Westward (easier)' }, { label: 'Estimated recovery', value: days, unit: 'days', fmt: 'int' },
        { label: 'Pre-flight shift', value: `${shift} h ${east ? 'earlier' : 'later'} over ${shift} day${shift === 1 ? '' : 's'}` }],
      table: { head: ['Date', 'Bedtime', 'Wake', 'Tip'], rows } };
    },
    note: 'Times before the flight are on your home clock; after arrival they are on local destination time.' },
];

export default [...running, ...vmath, ...trips];
