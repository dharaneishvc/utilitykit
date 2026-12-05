import { N, I, TA, S } from '../lib/inputs.js';
import { sig } from '../lib/biology-lab.js';
import { microscope, stomatalIndex, percentChange, parsePoints, isotonic, potometer, MAX_POINTS } from '../lib/biology-practical.js';

function scope({ eyepiece, objective, imageSize }) {
  const m = microscope(eyepiece, objective, imageSize);
  return [
    { label: 'Total magnification', value: m.total, unit: '×', hint: `Eyepiece × objective = ${eyepiece} × ${objective}` },
    { label: 'Actual size of the specimen', value: m.um, unit: 'µm', hint: `Image size ÷ magnification = ${imageSize} mm ÷ ${m.total}` },
    { label: 'Actual size in millimetres', value: m.mm, unit: 'mm', hint: '1 mm = 1000 µm' },
  ];
}

function stomatal({ stomata, epidermal, fieldArea }) {
  const s = stomatalIndex(stomata, epidermal, fieldArea);
  return {
    rows: [
      { label: 'Stomatal index', value: s.index, fmt: 'pct', hint: `Stomata ÷ (stomata + epidermal cells) × 100 = ${stomata} ÷ ${s.cells} × 100` },
      { label: 'Cells counted in the field', value: s.cells, hint: 'Stomata plus the other epidermal cells' },
      s.frequency != null && { label: 'Stomatal frequency', value: s.frequency, unit: 'per mm²', hint: `Stomata ÷ field area = ${stomata} ÷ ${fieldArea}` },
      s.frequency != null && { label: 'Epidermal cell density', value: s.epidermalDensity, unit: 'per mm²', hint: 'Other epidermal cells ÷ field area' },
    ],
    note: s.frequency == null ? 'Enter the area of the field of view to get the stomatal frequency (stomata per mm²).' : undefined,
  };
}

const VERDICTS = [
  [(x) => x > 0, 'Gain: the tissue took up water, so the solution is hypotonic to its cells'],
  [(x) => x < 0, 'Loss: the tissue lost water, so the solution is hypertonic to its cells'],
  [() => true, 'No change: the solution is isotonic to the tissue'],
];

function osmosis({ m0, m1, series }) {
  const change = percentChange(m0, m1);
  const points = series.trim() ? parsePoints(series) : null;
  const iso = points && isotonic(points);
  return {
    rows: [
      { label: 'Change in mass', value: change, fmt: 'pct', hint: `(final − initial) ÷ initial × 100 = (${m1} − ${m0}) ÷ ${m0} × 100` },
      { label: 'Gain or loss', value: VERDICTS.find(([test]) => test(change))[1] },
      { label: 'Difference in mass', value: m1 - m0, unit: 'g' },
      points && (iso
        ? { label: 'Isotonic concentration', value: iso.conc, fmt: 3, hint: iso.from === iso.to ? 'The change in mass is exactly 0 at this concentration' : `The line from ${iso.from} to ${iso.to} crosses 0% change here` }
        : { label: 'Isotonic concentration', value: 'Not found', hint: 'The % change does not cross 0 within these concentrations: test a wider range' }),
    ],
    table: points && { head: ['Concentration', 'Mean change in mass (%)', 'Readings'], rows: points, fmt: ['num', 2, 'int'], caption: 'Readings used' },
  };
}

function transpiration({ radius, bubble, minutes, leafArea }) {
  const p = potometer(radius, bubble, minutes, leafArea);
  return [
    { label: 'Rate of water uptake', value: sig(p.rate, 4), unit: 'mm³/min', hint: `Volume ÷ time = ${p.volume.toFixed(2)} mm³ ÷ ${minutes} min` },
    { label: 'Water taken up', value: sig(p.volume, 4), unit: 'mm³', hint: `πr²d = π × ${radius}² × ${bubble}; 1 mm³ = 1 µL` },
    { label: 'Speed of the bubble', value: sig(p.speed, 4), unit: 'mm/min', hint: 'Distance ÷ time' },
    p.perLeaf != null && { label: 'Uptake per unit leaf area', value: sig(p.perLeaf, 4), unit: 'mm³/cm²/min', hint: 'Rate ÷ leaf area' },
  ];
}

const TOPICS = { scope, stomata: stomatal, osmosis, potometer: transpiration };

export default [
  {
    id: 'biology-practical-calculator', name: 'Biology practical calculators', type: 'calc', group: 'Laboratory methods',
    desc: 'Microscope magnification and size, stomatal index and density, potato osmosis (% change in mass) and potometer transpiration rate.',
    keywords: ['microscope magnification calculation', 'size of specimen under microscope', 'stomatal index', 'stomatal frequency', 'osmosis potato experiment percentage change', 'isotonic concentration', 'potometer transpiration rate', 'biology practical class 11', 'biology practical class 12', 'field of view', 'actual size of a cell', 'total magnification'],
    inputs: [
      S('topic', 'Calculate', [['scope', 'Microscope: magnification and size'], ['stomata', 'Stomatal index and frequency'], ['osmosis', 'Osmosis: % change in mass'], ['potometer', 'Potometer: transpiration rate']]),
      N('eyepiece', 'Eyepiece magnification', 10, { unit: '×', gt: 0, max: 1000, help: 'Microscope' }),
      N('objective', 'Objective magnification', 40, { unit: '×', gt: 0, max: 2000, help: 'Microscope' }),
      N('imageSize', 'Size of the image or drawing', 12, { unit: 'mm', gt: 0, max: 1e5, help: 'Microscope: measured with a ruler on the drawing' }),
      I('stomata', 'Stomata counted', 18, { min: 0, max: 1e6, help: 'Stomata' }),
      I('epidermal', 'Other epidermal cells counted', 62, { min: 0, max: 1e6, help: 'Stomata: ordinary epidermal cells in the same field, not counting the stomata' }),
      N('fieldArea', 'Area of the field of view', 0.16, { unit: 'mm²', gt: 0, max: 1e6, optional: true, help: 'Stomata, optional: π × (diameter ÷ 2)², gives the stomata per mm²' }),
      N('m0', 'Initial mass', 5, { unit: 'g', gt: 0, max: 1e6, help: 'Osmosis: mass of the potato pieces before' }),
      N('m1', 'Final mass', 5.6, { unit: 'g', gt: 0, max: 1e6, help: 'Osmosis: mass after soaking, blotted dry' }),
      TA('series', 'Concentration and % change, one pair per line', '0, 14.2\n0.2, 8.5\n0.4, 2.1\n0.6, -5.3\n0.8, -12\n1, -17.6', { required: false, maxLength: 3000, help: `Osmosis, optional (up to ${MAX_POINTS} lines): gives the isotonic concentration. Use the unit of your solutions, such as mol/L` }),
      N('bubble', 'Distance moved by the bubble', 24, { unit: 'mm', min: 0, max: 1e5, help: 'Potometer' }),
      N('radius', 'Radius of the capillary tube', 0.5, { unit: 'mm', gt: 0, max: 100, help: 'Potometer: half the bore diameter' }),
      N('minutes', 'Time', 10, { unit: 'min', gt: 0, max: 1e5, help: 'Potometer' }),
      N('leafArea', 'Leaf area of the shoot', 20, { unit: 'cm²', gt: 0, max: 1e6, optional: true, help: 'Potometer, optional: gives the uptake per cm² of leaf' }),
    ],
    compute: (v) => TOPICS[v.topic](v),
    formula: 'Total magnification = eyepiece × objective;  actual size = image size ÷ magnification\nStomatal index = stomata ÷ (stomata + other epidermal cells) × 100;  stomatal frequency = stomata ÷ field area\nChange in mass (%) = (final − initial) ÷ initial × 100;  the isotonic point is where the change is 0, found by linear interpolation between the two concentrations that bracket 0\nPotometer: volume = πr²d;  rate = volume ÷ time',
    note: 'Textbook formulae for school practicals; stage-micrometer calibration is not modelled. A potometer measures water uptake, which is close to but not the same as the water lost by transpiration. Readings at one concentration are averaged, and the first crossing of 0% change is used when the data cross it more than once.',
  },
];
