import { fail, parseDate, parseList } from '../core/kit.js';
import { N, I, S, TA } from '../lib/inputs.js';
import { molarMass } from '../lib/chemistry-formula.js';
import { dateToJdn } from '../lib/datetime-cal.js';
import { noonAltitude } from '../lib/datetime-astro.js';
import { fnum } from '../lib/math-num.js';
import { sunPosition, compassPoint, sunStatus } from '../lib/science-sun.js';
import { exceedanceRisk, periodForRisk, reducedVariate, gumbelFit, plottingPositions } from '../lib/science-hydrology.js';
import { GASES, molarVolume, ppmToMgPerM3, mgPerM3ToPpm } from '../lib/science-gas.js';

const pct = (p) => Number((100 * p).toPrecision(6));
const LIVES = [1, 5, 10, 25, 50, 75, 100, 200];
// Illustrative record: 20 years of annual maximum one-day rainfall at a station, in mm.
const RAINFALL = '98 112 85 140 120 105 160 92 130 118 175 101 88 145 125 110 95 152 135 108';

export default [
  {
    id: 'sun-position', name: 'Sun position (altitude and azimuth)', type: 'calc', group: 'Observational astronomy',
    desc: 'Solar elevation, azimuth, declination and equation of time for any place, date and local time.',
    keywords: ['sun position', 'solar elevation', 'solar azimuth', 'sun angle', 'solar zenith', 'sun altitude', 'solar declination', 'equation of time', 'shadow length', 'solar panel angle', 'suryoday', 'b.sc physics'],
    inputs: [
      N('lat', 'Latitude', 28.61, { unit: '°', min: -90, max: 90, help: 'North positive' }),
      N('lon', 'Longitude', 77.21, { unit: '°', min: -180, max: 180, help: 'East positive' }),
      { id: 'date', label: 'Date', type: 'date', value: 'today' },
      { id: 'time', label: 'Local clock time', type: 'time', value: '12:00' },
      N('tz', 'UTC offset', 5.5, { unit: 'hours', min: -12, max: 14, help: 'India is +5.5' }),
    ],
    compute({ lat, lon, date, time, tz }) {
      const jdn = dateToJdn(parseDate(date));
      const [h, m, s = 0] = time.split(':').map(Number);
      const sun = sunPosition(lat, lon, jdn, h * 60 + m + s / 60, tz);
      const shadow = sun.elevation > 0.05 ? 1 / Math.tan((sun.elevation * Math.PI) / 180) : null;
      return [
        { label: 'Solar elevation', value: sun.elevation, unit: '°', fmt: 3 },
        { label: 'Sun status', value: sunStatus(sun.elevation) },
        { label: 'Zenith angle', value: 90 - sun.elevation, unit: '°', fmt: 3 },
        { label: 'Azimuth (clockwise from north)', value: sun.azimuth, unit: '°', fmt: 2, hint: `Towards ${compassPoint(sun.azimuth)}` },
        { label: 'Solar declination', value: sun.declination, unit: '°', fmt: 3 },
        { label: 'Equation of time', value: sun.eot, unit: 'min', fmt: 2 },
        { label: 'Hour angle (negative before solar noon)', value: sun.hourAngle, unit: '°', fmt: 2 },
        { label: 'Shadow length of a 1 m pole', value: shadow ?? 'No shadow: the Sun is on or below the horizon', unit: shadow == null ? undefined : 'm', fmt: 2 },
        { label: 'Highest elevation today (solar noon)', value: noonAltitude(jdn, lat, lon), unit: '°', fmt: 2 },
      ];
    },
    formula: 'Declination δ and equation of time E from the NOAA/Meeus solar series\nTrue solar time = clock time + E + 4·longitude − 60·UTC offset (minutes);  hour angle H = solar time/4 − 180°\nsin(elevation) = sin φ sin δ + cos φ cos δ cos H\nAzimuth from north = 180° + atan2(sin H, cos H sin φ − tan δ cos φ);  shadow = 1 / tan(elevation)',
    note: 'Geometric position without atmospheric refraction (which lifts the Sun by up to about 0.6° near the horizon), typically within 0.1°. Twilight limits use the usual −0.833°, −6°, −12° and −18° elevations.',
  },
  {
    id: 'return-period-gumbel', name: 'Return period and Gumbel flood/rainfall frequency', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Return period, exceedance risk, Weibull plotting positions and the Gumbel design value from annual maxima.',
    keywords: ['return period', 'recurrence interval', 'gumbel distribution', 'gumble distribution', 'flood frequency', 'exceedance probability', '100 year flood', 'plotting position', 'hydrology', 'rainfall frequency', 'btech civil', 'gate civil'],
    inputs: [
      S('mode', 'What to calculate', [['gumbel', 'Annual maxima analysis (Gumbel design value)'], ['rp', 'Return period, probability and risk only']]),
      TA('data', 'Annual maximum values', RAINFALL, { required: false, maxLength: 3000, help: 'One value per year (rainfall depth or flood peak), at least 5, separated by spaces, commas or new lines. The example is illustrative.' }),
      N('t', 'Return period T', 100, { unit: 'years', gt: 1, max: 1e6 }),
      I('years', 'Design life n', 50, { unit: 'years', min: 1, max: 1000, help: 'For the risk of at least one exceedance' }),
      S('method', 'Frequency factor', [['chow', 'Large sample (Chow): K = −(√6/π)[0.5772 + ln ln(T/(T − 1))]'], ['sample', 'Sample-size corrected (Gumbel’s ȳₙ and Sₙ)']]),
      N('risk', 'Acceptable risk (optional)', '', { optional: true, unit: '%', gt: 0, lt: 100, help: 'Gives the return period to design for over the design life n' }),
    ],
    compute({ mode, data, t, years, method, risk }) {
      const risky = exceedanceRisk(t, years);
      const needed = risk == null ? null : periodForRisk(risk / 100, years);
      const probability = { label: 'Annual exceedance probability P = 1/T', value: pct(1 / t), unit: '%' };
      const atRisk = { label: `Risk of at least one exceedance in ${years} years`, value: pct(risky), unit: '%' };
      const design = { label: `Return period for ${fnum(risk)} % risk in ${years} years`, value: needed, unit: 'years' };
      if (mode === 'rp') {
        return {
          rows: [
            probability,
            { label: 'Probability of no exceedance in a year', value: pct(1 - 1 / t), unit: '%' },
            atRisk,
            { label: `Probability of no exceedance in ${years} years`, value: pct(1 - risky), unit: '%' },
            { label: `Expected number of exceedances in ${years} years`, value: years / t },
            needed != null && design,
          ],
          table: {
            head: ['Design life n (years)', 'Risk of at least one exceedance (%)', 'Probability of none (%)'],
            rows: LIVES.map((n) => { const r = exceedanceRisk(t, n); return [n, pct(r), pct(1 - r)]; }),
            caption: `Risk for the ${fnum(t)}-year event`,
          },
        };
      }
      const values = parseList(data, { min: 5, label: 'Annual maxima' });
      if (values.length > 200) fail('Annual maxima: enter at most 200 values');
      const fit = gumbelFit(values, method === 'sample');
      if (!(fit.sd > 0) || !Number.isFinite(fit.sd)) fail('The annual maxima need some variation (a finite, non-zero standard deviation) for a Gumbel fit');
      return {
        rows: [
          { label: `Design value x_T for T = ${fnum(t)} years`, value: fit.quantile(t) },
          probability,
          atRisk,
          { label: 'Frequency factor K', value: fit.factor(t), fmt: 4 },
          { label: 'Reduced variate y_T = −ln ln(T/(T − 1))', value: reducedVariate(t), fmt: 4 },
          { label: 'Mean x̄', value: fit.mean },
          { label: 'Standard deviation s (n − 1)', value: fit.sd },
          { label: 'Years of record N', value: fit.n, fmt: 'int' },
          { label: 'Reduced mean ȳₙ used', value: fit.yBar, fmt: 4 },
          { label: 'Reduced standard deviation Sₙ used', value: fit.sN, fmt: 4 },
          { label: 'Gumbel location u = x̄ − ȳₙ·s/Sₙ', value: fit.location },
          { label: 'Gumbel scale β = s/Sₙ', value: fit.scale },
          needed != null && design,
          needed != null && { label: 'Design value for that return period', value: fit.quantile(needed) },
        ],
        table: {
          head: ['Rank m', 'Annual maximum', 'P = m/(N + 1) (%)', 'T = (N + 1)/m (years)', 'Gumbel fit at this T'],
          rows: plottingPositions(values).map(({ rank, value, p, T }) => [rank, value, pct(p), T, fit.quantile(T)]),
          caption: 'Weibull plotting positions, largest value first',
        },
      };
    },
    formula: 'Return period T = 1/P;  risk in n years = 1 − (1 − 1/T)ⁿ;  T for risk R: 1 / (1 − (1 − R)^(1/n))\nWeibull plotting position: T = (N + 1)/m for the m-th largest of N values\nGumbel (EV-I): x_T = x̄ + K·s, with y_T = −ln ln(T/(T − 1)) and K = (y_T − ȳₙ)/Sₙ\nLarge sample (Chow 1951): ȳₙ = 0.5772, Sₙ = π/√6, so K = −(√6/π)[0.5772 + ln ln(T/(T − 1))]\nSample-size corrected (Gumbel): ȳₙ and Sₙ are the mean and standard deviation of −ln(−ln(i/(N + 1))), i = 1…N',
    note: 'A short record gives very uncertain design values. Real design needs confidence limits and regional guidance; this is an educational estimate.',
  },
  {
    id: 'ppm-mg-m3-gas', name: 'Gas concentration converter (ppm ↔ mg/m³)', type: 'calc', group: 'Environment and pollution',
    desc: 'Convert gas concentrations between ppm or ppb and mg/m³ or µg/m³ at a given temperature and pressure.',
    keywords: ['ppm to mg/m3', 'ppb to ug/m3', 'gas concentration conversion', 'air pollutant units', 'co ppm', 'so2 ppm', 'molar volume 24.45', 'naaqs units', 'ppmv', 'industrial hygiene', 'environmental science', 'b.sc chemistry'],
    inputs: [
      S('direction', 'Convert', [['ppm', 'ppm → mg/m³'], ['mg', 'mg/m³ → ppm']]),
      N('value', 'Concentration to convert', 10, { gt: 0, max: 1e9, help: 'In ppm for the first option, in mg/m³ for the second. For ppb or µg/m³ divide by 1000 first.' }),
      S('gas', 'Gas', [...GASES, ['custom', 'Custom gas (enter its molar mass)']]),
      N('mw', 'Molar mass of a custom gas', '', { optional: true, unit: 'g/mol', gt: 0, max: 1e4, help: 'Used only when the gas is “Custom gas”' }),
      N('t', 'Temperature', 25, { unit: '°C', min: -50, max: 100 }),
      N('p', 'Pressure', 101.325, { unit: 'kPa', min: 10, max: 200 }),
    ],
    compute({ direction, value, gas, mw, t, p }) {
      if (gas === 'custom' && mw == null) fail('Enter the molar mass of the custom gas');
      const M = gas === 'custom' ? mw : molarMass(gas);
      const Vm = molarVolume(t, p);
      const toMass = direction === 'ppm';
      const ppm = toMass ? value : mgPerM3ToPpm(value, M, Vm);
      const mg = toMass ? ppmToMgPerM3(value, M, Vm) : value;
      return [
        toMass ? { label: 'Concentration in mg/m³', value: mg, unit: 'mg/m³' } : { label: 'Concentration in ppm', value: ppm, unit: 'ppm' },
        toMass ? { label: 'Concentration in µg/m³', value: mg * 1000, unit: 'µg/m³' } : { label: 'Concentration in ppb', value: ppm * 1000, unit: 'ppb' },
        toMass ? { label: 'Concentration in ppb', value: ppm * 1000, unit: 'ppb' } : { label: 'Concentration in µg/m³', value: mg * 1000, unit: 'µg/m³' },
        { label: 'Molar volume at this temperature and pressure', value: Vm, unit: 'L/mol' },
        { label: 'Molar mass used', value: M, unit: 'g/mol' },
      ];
    },
    formula: 'mg/m³ = ppm × M / Vm  and  ppm = mg/m³ × Vm / M, with M in g/mol\nVm = R·T / p (24.465 L/mol at 25 °C and 101.325 kPa; 22.414 L/mol at 0 °C)\n1 ppm = 1000 ppb; 1 mg/m³ = 1000 µg/m³',
    note: 'ppm means parts per million by volume. Always state the reference conditions when comparing with a standard (25 °C and 101.325 kPa is common; 0 °C and 20 °C are also used).',
  },
];
