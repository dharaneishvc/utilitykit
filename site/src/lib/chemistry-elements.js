// Periodic-table data for all 118 elements. Pure data + helpers, no DOM.
// Atomic weights: IUPAC abridged standard atomic weights (conventional values for ranged elements).
// Elements with no standard atomic weight use the mass number of the longest-lived isotope (isotopeMass: true).
// Electronegativity: Pauling scale (null where not established).

const RAW = `H Hydrogen 1.008 2.20|He Helium 4.0026 -|Li Lithium 6.94 0.98|Be Beryllium 9.0122 1.57|B Boron 10.81 2.04|C Carbon 12.011 2.55|N Nitrogen 14.007 3.04|O Oxygen 15.999 3.44|F Fluorine 18.998 3.98|Ne Neon 20.180 -|
Na Sodium 22.990 0.93|Mg Magnesium 24.305 1.31|Al Aluminium 26.982 1.61|Si Silicon 28.085 1.90|P Phosphorus 30.974 2.19|S Sulfur 32.06 2.58|Cl Chlorine 35.45 3.16|Ar Argon 39.95 -|
K Potassium 39.098 0.82|Ca Calcium 40.078 1.00|Sc Scandium 44.956 1.36|Ti Titanium 47.867 1.54|V Vanadium 50.942 1.63|Cr Chromium 51.996 1.66|Mn Manganese 54.938 1.55|Fe Iron 55.845 1.83|Co Cobalt 58.933 1.88|Ni Nickel 58.693 1.91|Cu Copper 63.546 1.90|Zn Zinc 65.38 1.65|Ga Gallium 69.723 1.81|Ge Germanium 72.630 2.01|As Arsenic 74.922 2.18|Se Selenium 78.971 2.55|Br Bromine 79.904 2.96|Kr Krypton 83.798 3.00|
Rb Rubidium 85.468 0.82|Sr Strontium 87.62 0.95|Y Yttrium 88.906 1.22|Zr Zirconium 91.224 1.33|Nb Niobium 92.906 1.6|Mo Molybdenum 95.95 2.16|Tc Technetium 98 1.9|Ru Ruthenium 101.07 2.2|Rh Rhodium 102.91 2.28|Pd Palladium 106.42 2.20|Ag Silver 107.87 1.93|Cd Cadmium 112.41 1.69|In Indium 114.82 1.78|Sn Tin 118.71 1.96|Sb Antimony 121.76 2.05|Te Tellurium 127.60 2.1|I Iodine 126.90 2.66|Xe Xenon 131.29 2.6|
Cs Caesium 132.91 0.79|Ba Barium 137.33 0.89|La Lanthanum 138.91 1.10|Ce Cerium 140.12 1.12|Pr Praseodymium 140.91 1.13|Nd Neodymium 144.24 1.14|Pm Promethium 145 1.13|Sm Samarium 150.36 1.17|Eu Europium 151.96 1.2|Gd Gadolinium 157.25 1.2|Tb Terbium 158.93 1.1|Dy Dysprosium 162.50 1.22|Ho Holmium 164.93 1.23|Er Erbium 167.26 1.24|Tm Thulium 168.93 1.25|Yb Ytterbium 173.05 1.1|Lu Lutetium 174.97 1.27|
Hf Hafnium 178.49 1.3|Ta Tantalum 180.95 1.5|W Tungsten 183.84 2.36|Re Rhenium 186.21 1.9|Os Osmium 190.23 2.2|Ir Iridium 192.22 2.20|Pt Platinum 195.08 2.28|Au Gold 196.97 2.54|Hg Mercury 200.59 2.00|Tl Thallium 204.38 1.62|Pb Lead 207.2 2.33|Bi Bismuth 208.98 2.02|Po Polonium 209 2.0|At Astatine 210 2.2|Rn Radon 222 2.2|
Fr Francium 223 0.7|Ra Radium 226 0.9|Ac Actinium 227 1.1|Th Thorium 232.04 1.3|Pa Protactinium 231.04 1.5|U Uranium 238.03 1.38|Np Neptunium 237 1.36|Pu Plutonium 244 1.28|Am Americium 243 1.3|Cm Curium 247 1.3|Bk Berkelium 247 1.3|Cf Californium 251 1.3|Es Einsteinium 252 1.3|Fm Fermium 257 1.3|Md Mendelevium 258 1.3|No Nobelium 259 1.3|Lr Lawrencium 262 1.3|
Rf Rutherfordium 267 -|Db Dubnium 268 -|Sg Seaborgium 269 -|Bh Bohrium 270 -|Hs Hassium 269 -|Mt Meitnerium 278 -|Ds Darmstadtium 281 -|Rg Roentgenium 282 -|Cn Copernicium 285 -|Nh Nihonium 286 -|Fl Flerovium 289 -|Mc Moscovium 290 -|Lv Livermorium 293 -|Ts Tennessine 294 -|Og Oganesson 294 -`;

// Elements without a standard atomic weight (all isotopes radioactive and no characteristic terrestrial composition).
const NO_STANDARD_WEIGHT = new Set([43, 61, 84, 85, 86, 87, 88, 89]);

/** Period and group (1–18; null for lanthanides/actinides) from atomic number. */
export function position(z) {
  const starts = [1, 3, 11, 19, 37, 55, 87, 119];
  const period = starts.findIndex((s, i) => z >= s && z < starts[i + 1]) + 1;
  const k = z - starts[period - 1]; // 0-based index within the period
  let group;
  if (period === 1) group = z === 1 ? 1 : 18;
  else if (period <= 3) group = k < 2 ? k + 1 : k + 11;
  else if (period <= 5) group = k + 1;
  else if (k < 2) group = k + 1;
  else if (k < 17) group = k === 2 ? 3 : null; // La/Ac sit in group 3; the other f-block elements have no group
  else group = k - 13;
  const block = group == null ? 'f' : group <= 2 || z === 2 ? 's' : group >= 13 ? 'p' : 'd';
  return { period, group, block };
}

export const ELEMENTS = RAW.split(/\|\s*/).map((s, i) => {
  const [symbol, name, w, en] = s.trim().split(' ');
  const z = i + 1;
  return { z, symbol, name, mass: +w, en: en === '-' ? null : +en, isotopeMass: NO_STANDARD_WEIGHT.has(z) || z >= 93, ...position(z) };
});

const bySymbol = new Map(ELEMENTS.map((e) => [e.symbol, e]));
const byName = new Map(ELEMENTS.map((e) => [e.name.toLowerCase(), e]));
byName.set('aluminum', bySymbol.get('Al')).set('cesium', bySymbol.get('Cs')).set('sulphur', bySymbol.get('S'));

export const elementBySymbol = (s) => bySymbol.get(s);

/** Find an element by symbol (case-insensitive), name or atomic number. */
export function findElement(q) {
  const s = String(q ?? '').trim();
  if (/^\d+$/.test(s)) return ELEMENTS[+s - 1];
  return bySymbol.get(s) || bySymbol.get(s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()) || byName.get(s.toLowerCase());
}
