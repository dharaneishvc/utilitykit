// Earth and space reference tables: solar system data, geologic time and minerals.

import { solarRows, geologicRows } from '../lib/reference-earth.js';
import { MINERAL_HEAD, MINERALS } from '../lib/reference-tables-b-minerals.js';

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });


export default [
  table('solar-system-data-table', 'Solar system data table', 'Solar system and orbits',
    'Mass, radius, density, gravity, escape velocity, orbit and rotation of the planets, the Sun and the Moon.',
    ['planets table', 'solar system data', 'planet mass and radius', 'orbital period of planets', 'gravity of planets', 'distance from sun', 'dwarf planet pluto', 'saur mandal', 'ncert class 6 science', 'escape velocity of planets', 'sun and moon data'],
    ['Body', 'Mass (kg)', 'Mean radius (km)', 'Density (g/cm³)', 'Gravity (m/s²)', 'Escape velocity (km/s)', 'Semi-major axis (AU)', 'Orbital period (yr)', 'Rotation period (h)', 'Axial tilt (°)'], solarRows,
    { fmt: ['num', 'num', 'num', 2, 2, 1, 'raw', 'raw', 'raw', 'raw'],
      note: 'NASA planetary fact sheets (NSSDCA); masses to 3 significant figures, periods are sidereal and a negative rotation period means retrograde. Gravity is at the equator, and for the gas giants GM/R² at the 1-bar level; NASA\'s metric table lists lower values that include rotation. The Moon\'s orbit is around Earth and its tilt is to its own orbit; the Sun\'s tilt is to the ecliptic.' }),

  table('geologic-time-scale', 'Geologic time scale', 'Rocks, minerals and geologic time',
    'Eons, eras, periods and epochs with start ages in millions of years and key life and Earth events.',
    ['geological time scale', 'eras and periods', 'paleozoic mesozoic cenozoic', 'precambrian', 'cambrian explosion', 'dinosaur extinction', 'holocene', 'ics chart', 'million years ago', 'ncert class 11 geography', 'bhuvaigyanik samay sarani'],
    ['Eon', 'Era', 'Period', 'Epoch', 'Start (Ma)', 'End (Ma)', 'Key events'], geologicRows,
    { fmt: ['num', 'num', 'num', 'num', 'raw', 'raw', 'num'],
      note: 'Approximate boundary ages in millions of years ago (Ma), rounded from the ICS International Chronostratigraphic Chart (v2024/12): 0.01 Ma for the Quaternary, whole Ma for older units. The ICS revises boundary ages from time to time, so older books show slightly different values (for example 145 Ma for the base of the Cretaceous and 541 Ma for the Cambrian). The Hadean is an informal unit.' }),

  table('mohs-mineral-table', 'Mohs scale and common mineral properties', 'Rocks, minerals and geologic time',
    'Mohs scale plus hardness, density, lustre, streak, cleavage and crystal system of 40 common minerals.',
    ['mohs hardness scale', 'mineral properties', 'quartz calcite feldspar', 'streak and lustre', 'cleavage', 'specific gravity of minerals', 'rock forming minerals', 'khanij', 'geology practical'],
    MINERAL_HEAD, MINERALS,
    { note: 'The first ten rows are the Mohs scale, from 1 (talc) to 10 (diamond). Hardness is a rank, not a measurement: diamond is not ten times harder than talc. In a scratch test a fingernail is about 2.5, a copper coin about 3, a knife blade or window glass about 5.5 and a steel file about 6.5. Ranges show how composition and impurities change a mineral. Specific gravity is the density relative to water. Source: Klein and Dutrow, Manual of Mineral Science.' }),
];
