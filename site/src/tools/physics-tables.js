// Physics reference tables: SI units, prefixes, physical constants and specific heats.

import { round } from '../core/kit.js';

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const pow10 = (n) => `10${String(n).replace(/./g, (c) => SUP[c])}`;
const split = (text) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()));
const parse = (text, numCols = []) => split(text).map((r) => r.map((c, i) => (numCols.includes(i) ? Number(c) : c)));

export default [
  {
    id: 'si-units', name: 'SI base and derived units', type: 'table', group: 'Units, measurement and errors',
    desc: 'The 7 SI base units and 22 named derived units with symbols, quantities and definitions in base units.',
    keywords: ['si units', 'base units', 'derived units', 'metric system', 'newton', 'joule', 'pascal', 'units of measurement', 'mks'],
    head: ['Kind', 'Unit', 'Symbol', 'Quantity', 'In other SI units'],
    rows: parse(`Base|second|s|time|defined by the caesium-133 hyperfine frequency
Base|metre|m|length|defined by the speed of light
Base|kilogram|kg|mass|defined by the Planck constant
Base|ampere|A|electric current|defined by the elementary charge
Base|kelvin|K|thermodynamic temperature|defined by the Boltzmann constant
Base|mole|mol|amount of substance|6.022 140 76 × 10²³ entities
Base|candela|cd|luminous intensity|defined by the luminous efficacy of 540 THz light
Derived|radian|rad|plane angle|m/m
Derived|steradian|sr|solid angle|m²/m²
Derived|hertz|Hz|frequency|s⁻¹
Derived|newton|N|force|kg·m·s⁻²
Derived|pascal|Pa|pressure, stress|N/m²
Derived|joule|J|energy, work, heat|N·m
Derived|watt|W|power|J/s
Derived|coulomb|C|electric charge|A·s
Derived|volt|V|electric potential|W/A
Derived|farad|F|capacitance|C/V
Derived|ohm|Ω|resistance|V/A
Derived|siemens|S|conductance|A/V
Derived|weber|Wb|magnetic flux|V·s
Derived|tesla|T|magnetic flux density|Wb/m²
Derived|henry|H|inductance|Wb/A
Derived|degree Celsius|°C|Celsius temperature|K − 273.15
Derived|lumen|lm|luminous flux|cd·sr
Derived|lux|lx|illuminance|lm/m²
Derived|becquerel|Bq|radioactivity|s⁻¹
Derived|gray|Gy|absorbed dose|J/kg
Derived|sievert|Sv|equivalent dose|J/kg
Derived|katal|kat|catalytic activity|mol/s`),
  },

  {
    id: 'si-prefixes', name: 'SI prefixes', type: 'table', group: 'Units, measurement and errors',
    desc: 'All 24 SI prefixes from quecto (10⁻³⁰) to quetta (10³⁰) with symbols, powers of ten and number names.',
    keywords: ['si prefixes', 'metric prefixes', 'kilo', 'mega', 'giga', 'micro', 'nano', 'pico', 'quetta', 'ronna', 'powers of ten'],
    head: ['Prefix', 'Symbol', 'Factor', 'Power', 'Short-scale name'],
    rows: () => parse(`quetta|Q|30|nonillion
ronna|R|27|octillion
yotta|Y|24|septillion
zetta|Z|21|sextillion
exa|E|18|quintillion
peta|P|15|quadrillion
tera|T|12|trillion
giga|G|9|billion
mega|M|6|million
kilo|k|3|thousand
hecto|h|2|hundred
deca|da|1|ten
deci|d|-1|tenth
centi|c|-2|hundredth
milli|m|-3|thousandth
micro|µ|-6|millionth
nano|n|-9|billionth
pico|p|-12|trillionth
femto|f|-15|quadrillionth
atto|a|-18|quintillionth
zepto|z|-21|sextillionth
yocto|y|-24|septillionth
ronto|r|-27|octillionth
quecto|q|-30|nonillionth`, [2]).map(([p, s, e, n]) => [p, s, pow10(e), e, n]),
    note: 'ronna, quetta, ronto and quecto were added in 2022.',
  },

  {
    id: 'physical-constants', name: 'Physical constants (CODATA 2018)', type: 'table', group: 'Units, measurement and errors',
    desc: 'Fundamental physical constants with symbols, CODATA 2018 recommended values and units; exact values marked.',
    keywords: ['physical constants', 'codata', 'speed of light', 'planck constant', 'avogadro', 'boltzmann', 'gravitational constant', 'elementary charge'],
    head: ['Constant', 'Symbol', 'Value', 'Unit', 'Status'],
    rows: parse(`Speed of light in vacuum|c|299 792 458|m/s|exact
Planck constant|h|6.626 070 15 × 10⁻³⁴|J·s|exact
Reduced Planck constant|ħ|1.054 571 817… × 10⁻³⁴|J·s|exact
Elementary charge|e|1.602 176 634 × 10⁻¹⁹|C|exact
Boltzmann constant|k|1.380 649 × 10⁻²³|J/K|exact
Avogadro constant|N_A|6.022 140 76 × 10²³|mol⁻¹|exact
Molar gas constant|R|8.314 462 618…|J/(mol·K)|exact
Faraday constant|F|96 485.332 12…|C/mol|exact
Stefan–Boltzmann constant|σ|5.670 374 419… × 10⁻⁸|W/(m²·K⁴)|exact
Wien displacement constant|b|2.897 771 955… × 10⁻³|m·K|exact
Electron volt|eV|1.602 176 634 × 10⁻¹⁹|J|exact
Josephson constant|K_J|483 597.848 4… × 10⁹|Hz/V|exact
von Klitzing constant|R_K|25 812.807 45…|Ω|exact
Molar volume of ideal gas (273.15 K, 101.325 kPa)|V_m|22.413 969 54… × 10⁻³|m³/mol|exact
Newtonian constant of gravitation|G|6.674 30(15) × 10⁻¹¹|m³/(kg·s²)|measured
Vacuum electric permittivity|ε₀|8.854 187 8128(13) × 10⁻¹²|F/m|measured
Vacuum magnetic permeability|μ₀|1.256 637 062 12(19) × 10⁻⁶|N/A²|measured
Coulomb constant|k_e = 1/4πε₀|8.987 551 7923(14) × 10⁹|N·m²/C²|measured
Fine-structure constant|α|7.297 352 5693(11) × 10⁻³|—|measured
Inverse fine-structure constant|1/α|137.035 999 084(21)|—|measured
Electron mass|m_e|9.109 383 7015(28) × 10⁻³¹|kg|measured
Proton mass|m_p|1.672 621 923 69(51) × 10⁻²⁷|kg|measured
Neutron mass|m_n|1.674 927 498 04(95) × 10⁻²⁷|kg|measured
Atomic mass constant|u|1.660 539 066 60(50) × 10⁻²⁷|kg|measured
Rydberg constant|R∞|10 973 731.568 160(21)|m⁻¹|measured
Bohr radius|a₀|5.291 772 109 03(80) × 10⁻¹¹|m|measured
Bohr magneton|μ_B|9.274 010 0783(28) × 10⁻²⁴|J/T|measured
Classical electron radius|r_e|2.817 940 3262(13) × 10⁻¹⁵|m|measured
Planck length|l_P|1.616 255(18) × 10⁻³⁵|m|measured
Standard acceleration of gravity|g_n|9.806 65|m/s²|exact (conventional)
Standard atmosphere|atm|101 325|Pa|exact (conventional)
Absolute zero|0 K|−273.15|°C|exact`),
    note: 'CODATA 2018 recommended values. Digits in parentheses are the standard uncertainty in the last digits.',
  },

  {
    id: 'specific-heat-table', name: 'Specific heat capacity table', type: 'table', group: 'Heat and thermodynamics',
    desc: 'Specific heat capacity of common solids, liquids and gases in J/(kg·K) and cal/(g·°C).',
    keywords: ['specific heat', 'heat capacity', 'cp', 'j/kg k', 'thermal', 'water specific heat', 'calorimetry'],
    head: ['Substance', 'Specific heat (J/kg·K)', 'cal/(g·°C)', 'State'],
    rows: () => parse(`Water (liquid, 25 °C)|4181|Liquid
Ice (−10 °C)|2050|Solid
Steam (100 °C)|2080|Gas
Seawater|3990|Liquid
Ethanol|2440|Liquid
Methanol|2510|Liquid
Glycerol|2430|Liquid
Olive oil|1970|Liquid
Engine oil|1900|Liquid
Kerosene|2010|Liquid
Mercury|140|Liquid
Air (constant pressure)|1005|Gas
Nitrogen|1040|Gas
Oxygen|918|Gas
Carbon dioxide|844|Gas
Hydrogen|14300|Gas
Helium|5193|Gas
Aluminium|897|Solid
Copper|385|Solid
Iron|449|Solid
Steel|490|Solid
Stainless steel|500|Solid
Brass|380|Solid
Lead|129|Solid
Gold|129|Solid
Silver|235|Solid
Zinc|388|Solid
Tin|228|Solid
Nickel|444|Solid
Titanium|523|Solid
Glass|840|Solid
Concrete|880|Solid
Brick|840|Solid
Granite|790|Solid
Marble|880|Solid
Sand (dry)|830|Solid
Wood (typical)|1700|Solid
Human body (average)|3470|Solid`, [1]).map(([s, c, st]) => [s, c, round(c / 4184, 4), st]),
    note: 'Approximate values at about 25 °C and 1 atm unless stated. 1 cal = 4.184 J.',
  },
];
