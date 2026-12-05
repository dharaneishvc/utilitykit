// Chemistry reference tables: the periodic table, melting and boiling points and spectroscopy correlations.

import { ELEMENTS } from '../lib/reference-elements.js';
import { POINT_HEAD, POINTS } from '../lib/reference-tables-b-points.js';
import { SPECTRA } from '../lib/reference-spectra.js';

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });


export default [
  {
    id: 'periodic-table', name: 'Periodic table of elements', type: 'table', group: 'Inorganic chemistry',
    desc: 'All 118 chemical elements with atomic number, symbol, standard atomic weight, group, period, block and category.',
    keywords: ['periodic table', 'elements', 'atomic weight', 'atomic mass', 'atomic number', 'element symbols', 'avart sarani', 'chemistry' , 'Periodic table for students', 'student periodic table', 'elements list'],
    head: ['Z', 'Symbol', 'Name', 'Atomic weight', 'Group', 'Period', 'Block', 'Category'],
    rows: () => ELEMENTS.map((e) => [e.z, e.symbol, e.name, e.radioactive ? e.weightText : e.weight, e.group ?? '—', e.period, e.block, e.category]),
    note: 'IUPAC abridged standard atomic weights; [n] is the mass number of the longest-lived isotope. Lanthanides and actinides are shown without a group.',
  },

  table('melting-boiling-points-table', 'Melting and boiling points table', 'States of matter',
    'Melting point, boiling point and state at room temperature of common elements, compounds and materials in °C and kelvin.',
    ['melting point and boiling point table', 'boiling point of water in kelvin', 'melting point of iron', 'boiling point of alcohol', 'states of matter at room temperature', 'melting point of common metals', 'matter in our surroundings', 'class 9 melting point table', 'galan bindu', 'kwathanank'],
    POINT_HEAD, POINTS,
    { formula: 'K = °C + 273.15',
      note: 'Rounded handbook values at 1 atm. A dash means there is no melting or boiling point at that pressure; the note says why (a substance that sublimes or decomposes is marked instead of being given a false point). The state at 25 °C follows from the points. Both points change with pressure and purity.' }),

  table('spectroscopy-correlation-tables', 'IR and NMR correlation tables', 'Analytical chemistry',
    'Typical IR absorption bands and ¹H and ¹³C NMR chemical shifts by functional group, with search.',
    ['ir absorption table', 'infrared frequencies', 'nmr chemical shift table', '1h nmr ppm', '13c nmr shifts', 'functional group frequencies', 'carbonyl stretch', 'ir peaks', 'wavenumber table', 'csir net chemistry', 'bsc organic chemistry spectroscopy'],
    ['Technique', 'Functional group or environment', 'Range (cm⁻¹ or ppm)', 'Intensity or note'], SPECTRA,
    { note: 'Typical ranges after Silverstein et al. (Spectrometric Identification of Organic Compounds) and Pavia et al. (Introduction to Spectroscopy): IR in cm⁻¹, NMR shifts in ppm from TMS. Real peaks move with solvent, conjugation, hydrogen bonding and substituents.' }),
];
