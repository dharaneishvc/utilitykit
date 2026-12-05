// Solar System and geologic time scale tables. Pure data, no DOM.

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

/** 5.97e24 → "5.97 × 10²⁴" (3 significant figures). */
const sci3 = (x) => {
  const [m, e] = x.toExponential(2).split('e');
  return `${m} × 10${String(Number(e)).replace(/./g, (c) => SUP[c])}`;
};

// NASA planetary fact sheets (NSSDCA). Name | mass kg | mean radius km | density g/cm³ | surface gravity m/s² | escape velocity km/s |
// semi-major axis AU | sidereal orbital period yr | sidereal rotation period h (negative = retrograde) | axial tilt °.
// The Moon's orbit is around Earth and its tilt is to its own orbit. Gravity of the gas giants is GM/R² at the 1-bar level.
const BODIES = [
  ['Sun', 1.99e30, 695700, 1.41, 274, 617.6, null, null, 609.1, 7.25],
  ['Mercury', 3.30e23, 2440, 5.43, 3.70, 4.3, 0.387, 0.2408, 1407.6, 0.034],
  ['Venus', 4.87e24, 6052, 5.24, 8.87, 10.4, 0.723, 0.6152, -5832.5, 177.4],
  ['Earth', 5.97e24, 6371, 5.51, 9.81, 11.2, 1, 1, 23.9, 23.4],
  ['Moon', 7.35e22, 1737, 3.34, 1.62, 2.4, 0.00257, 0.0748, 655.7, 6.7],
  ['Mars', 6.42e23, 3390, 3.93, 3.71, 5.0, 1.524, 1.881, 24.6, 25.2],
  ['Jupiter', 1.90e27, 69911, 1.33, 24.79, 59.5, 5.203, 11.86, 9.9, 3.1],
  ['Saturn', 5.68e26, 58232, 0.69, 10.44, 35.5, 9.537, 29.45, 10.7, 26.7],
  ['Uranus', 8.68e25, 25362, 1.27, 8.87, 21.3, 19.19, 84.02, -17.2, 97.8],
  ['Neptune', 1.02e26, 24622, 1.64, 11.15, 23.5, 30.07, 164.8, 16.1, 28.3],
  ['Pluto (dwarf planet)', 1.30e22, 1188, 1.85, 0.62, 1.2, 39.48, 247.9, -153.3, 119.5],
];

/** One row per body; "—" where an orbit around the Sun does not apply. */
export const solarRows = () => BODIES.map(([name, mass, ...rest]) => [name, sci3(mass), ...rest.map((x) => x ?? '—')]);

// Eon | era | period | epoch | start (Ma) | key events. Youngest first; each unit ends where the one above it starts.
// Boundary ages are rounded from the ICS International Chronostratigraphic Chart (v2024/12): 0.01 Ma for the Quaternary, whole Ma older than 10 Ma.
const TIME_SCALE = [
  ['Phanerozoic', 'Cenozoic', 'Quaternary', 'Holocene', 0.01, 'Farming, cities and writing; the last ice age ended about 11,700 years ago'],
  ['Phanerozoic', 'Cenozoic', 'Quaternary', 'Pleistocene', 2.58, 'Ice ages; woolly mammoths; Homo sapiens appears about 0.3 Ma'],
  ['Phanerozoic', 'Cenozoic', 'Neogene', 'Pliocene', 5.33, 'Early hominins such as Australopithecus; Panama land bridge forms'],
  ['Phanerozoic', 'Cenozoic', 'Neogene', 'Miocene', 23, 'Grasslands spread; apes diversify; mountain building continues in the Himalaya'],
  ['Phanerozoic', 'Cenozoic', 'Paleogene', 'Oligocene', 34, 'Climate cools; Antarctic ice sheet begins to form'],
  ['Phanerozoic', 'Cenozoic', 'Paleogene', 'Eocene', 56, 'Warm climate; first whales and horses; India collides with Asia'],
  ['Phanerozoic', 'Cenozoic', 'Paleogene', 'Paleocene', 66, 'Mammals diversify after the dinosaurs; ends with sharp global warming'],
  ['Phanerozoic', 'Mesozoic', 'Cretaceous', '—', 143, 'Flowering plants; ends with an asteroid impact, Deccan volcanism and mass extinction'],
  ['Phanerozoic', 'Mesozoic', 'Jurassic', '—', 201, 'Dinosaurs dominate; first birds; Pangaea breaks apart'],
  ['Phanerozoic', 'Mesozoic', 'Triassic', '—', 252, 'First dinosaurs and mammals; ends with a mass extinction'],
  ['Phanerozoic', 'Paleozoic', 'Permian', '—', 299, 'Pangaea forms; ends with the largest mass extinction (about 90% of marine species)'],
  ['Phanerozoic', 'Paleozoic', 'Carboniferous', '—', 359, 'Coal-forming swamp forests; first reptiles; giant insects'],
  ['Phanerozoic', 'Paleozoic', 'Devonian', '—', 420, 'Age of fishes; first forests and four-legged animals'],
  ['Phanerozoic', 'Paleozoic', 'Silurian', '—', 443, 'Jawed fishes diversify; first vascular plants on land'],
  ['Phanerozoic', 'Paleozoic', 'Ordovician', '—', 487, 'Marine life diversifies; first land plants; ends with an ice age and mass extinction'],
  ['Phanerozoic', 'Paleozoic', 'Cambrian', '—', 539, 'Cambrian explosion: most animal groups appear; trilobites'],
  ['Proterozoic', 'Neoproterozoic', 'Ediacaran', '—', 635, 'Ediacaran biota: first large soft-bodied animals'],
  ['Proterozoic', 'Neoproterozoic', 'Cryogenian', '—', 720, 'Snowball Earth glaciations'],
  ['Proterozoic', 'Neoproterozoic', 'Tonian', '—', 1000, 'Supercontinent Rodinia begins to break up; algae diversify'],
  ['Proterozoic', 'Mesoproterozoic', '—', '—', 1600, 'Complex (eukaryotic) cells diversify; Rodinia assembles'],
  ['Proterozoic', 'Paleoproterozoic', '—', '—', 2500, 'Great Oxidation Event (about 2.4 Ga): oxygen builds up in the air'],
  ['Archean', 'Neoarchean', '—', '—', 2800, 'Large continents assemble; oxygen-producing bacteria likely spread'],
  ['Archean', 'Mesoarchean', '—', '—', 3200, 'Cratons (ancient continental cores) grow'],
  ['Archean', 'Paleoarchean', '—', '—', 3600, 'Oldest widely accepted fossils: stromatolites about 3.5 Ga'],
  ['Archean', 'Eoarchean', '—', '—', 4000, 'Oldest known intact rocks (about 4.0 Ga)'],
  ['Hadean', '—', '—', '—', 4540, 'Earth forms; Moon-forming impact; oldest minerals (zircons) about 4.4 Ga'],
];

/** Rows [eon, era, period, epoch, start Ma, end Ma, key events]; the end of each unit is the start of the next younger one. */
export const geologicRows = () => TIME_SCALE.map(([eon, era, period, epoch, start, events], i) => [eon, era, period, epoch, start, i ? TIME_SCALE[i - 1][4] : 0, events]);
