// Engineering reference tables: material densities and properties, and ISO metric threads.

import { round } from '../core/kit.js';
import { MATERIALS } from '../lib/reference-tables-materials.js';

const split = (text) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()));
const parse = (text, numCols = []) => split(text).map((r) => r.map((c, i) => (numCols.includes(i) ? Number(c) : c)));
const THREADS = `1|0.25|0.2
1.2|0.25|0.2
1.4|0.3|0.2
1.6|0.35|0.2
2|0.4|0.25
2.5|0.45|0.35
3|0.5|0.35
3.5|0.6|0.35
4|0.7|0.5
5|0.8|0.5
6|1|0.75
7|1|0.75
8|1.25|1, 0.75
10|1.5|1.25, 1, 0.75
12|1.75|1.5, 1.25, 1
14|2|1.5, 1.25, 1
16|2|1.5, 1
18|2.5|2, 1.5, 1
20|2.5|2, 1.5, 1
22|2.5|2, 1.5, 1
24|3|2, 1.5, 1
27|3|2, 1.5, 1
30|3.5|3, 2, 1.5, 1
33|3.5|3, 2, 1.5
36|4|3, 2, 1.5
39|4|3, 2, 1.5
42|4.5|4, 3, 2, 1.5
45|4.5|4, 3, 2, 1.5
48|5|4, 3, 2, 1.5
52|5|4, 3, 2, 1.5
56|5.5|4, 3, 2, 1.5
60|5.5|4, 3, 2, 1.5
64|6|4, 3, 2, 1.5`;

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });

export default [
  {
    id: 'material-densities', name: 'Density of common materials', type: 'table', group: 'Materials science',
    desc: 'Typical densities of metals, building materials, plastics, woods, liquids and gases in kg/m³ and g/cm³.',
    keywords: ['density table', 'density of materials', 'kg/m3', 'specific gravity', 'unit weight', 'steel density', 'concrete density', 'water density'],
    head: ['Material', 'Density (kg/m³)', 'g/cm³', 'Category'],
    rows: () => parse(`Water (4 °C)|1000|Liquid
Seawater|1025|Liquid
Ice|917|Solid
Air (15 °C, sea level)|1.225|Gas
Petrol (gasoline)|740|Liquid
Diesel|840|Liquid
Kerosene|810|Liquid
Ethanol|789|Liquid
Milk|1030|Liquid
Olive oil|920|Liquid
Honey|1420|Liquid
Glycerol|1260|Liquid
Mercury|13534|Liquid metal
Aluminium|2700|Metal
Copper|8960|Metal
Iron|7874|Metal
Steel (mild/carbon)|7850|Metal
Stainless steel|8000|Metal
Cast iron|7200|Metal
Brass|8500|Metal
Bronze|8800|Metal
Lead|11340|Metal
Zinc|7140|Metal
Tin|7265|Metal
Nickel|8908|Metal
Titanium|4506|Metal
Magnesium|1738|Metal
Silver|10490|Metal
Gold|19300|Metal
Platinum|21450|Metal
Tungsten|19250|Metal
Plain concrete|2400|Building
Reinforced concrete|2500|Building
Brick (burnt clay)|1920|Building
Cement (loose)|1440|Building
Sand (dry, loose)|1600|Building
Gravel / aggregate|1600|Building
Granite|2700|Stone
Marble|2700|Stone
Glass|2500|Building
Teak|650|Wood
Oak|750|Wood
Pine|500|Wood
Plywood|600|Wood
Rubber (natural)|1100|Polymer
PVC (rigid)|1380|Polymer
HDPE|950|Polymer
Polypropylene|905|Polymer
Polystyrene|1050|Polymer
Nylon 6/6|1140|Polymer
Acrylic (PMMA)|1180|Polymer`, [1]).map(([m, d, c]) => [m, d, round(d / 1000, 4), c]),
    note: 'Typical values near room temperature; actual densities vary with grade, moisture and compaction.',
  },

  {
    id: 'metric-thread-table', name: 'ISO metric thread table', type: 'table', group: 'Machine design',
    desc: 'ISO metric screw threads M1 to M64 with coarse and fine pitches, tap drill sizes and minor diameters.',
    keywords: ['metric thread', 'thread pitch chart', 'tap drill chart', 'm6 pitch', 'm8 tap drill', 'iso 261', 'coarse thread', 'fine thread'],
    head: ['Size', 'Coarse pitch (mm)', 'Tap drill, coarse (mm)', 'Fine pitches (mm)', 'Tap drill, first fine (mm)', 'Pitch dia. d₂ (mm)', 'Minor dia. d₃ (mm)'],
    rows: () => split(THREADS).map(([d, p, f]) => {
      const D = Number(d);
      const P = Number(p);
      const pf = Number(f.split(',')[0]);
      return [`M${d}`, P, round(D - P, 2), f, round(D - pf, 2), round(D - 0.649519 * P, 3), round(D - 1.226869 * P, 3)];
    }),
    note: 'Pitches per ISO 261; tap drill ≈ d − p (about 75–80% thread engagement). Diameters per ISO 68-1 basic profile.',
  },

  table('material-properties-table', 'Engineering materials properties table', 'Materials science',
    'Typical density, modulus, yield and tensile strength, Poisson\'s ratio, expansion and conductivity of common engineering materials.',
    ['material properties table', 'young\'s modulus of steel', 'density of aluminium', 'poisson\'s ratio', 'yield strength', 'ultimate tensile strength', 'thermal conductivity of materials', 'coefficient of thermal expansion', 'engineering materials data', 'properties of steel aluminium copper', 'strength of materials gate', 'is 2062 e250'],
    ['Material', 'Class', 'Density (kg/m³)', 'E (GPa)', 'G (GPa)', 'ν', 'Yield (MPa)', 'UTS (MPa)', 'α (10⁻⁶/K)', 'k (W/m·K)', 'cp (J/kg·K)', 'Condition'], MATERIALS,
    { fmt: ['num', 'num', 'num', 'num', 'num', 2, 'num', 'num', 'num', 'num', 'num', 'num'],
      formula: 'For an isotropic material G = E / (2(1 + ν)); use it to check or fill in a missing modulus. The tabulated values agree with it to within a few per cent; composites along the fibres are not isotropic.',
      note: 'Typical room-temperature values only. Properties vary with grade, temper, processing and temperature; use the supplier data sheet or the governing IS code for design. E and G are the Young\'s and shear moduli, ν is Poisson\'s ratio, α the linear expansion coefficient, k the thermal conductivity and cp the specific heat. — means not defined (cast iron has no yield point) or too variable to give one value.' }),
];
