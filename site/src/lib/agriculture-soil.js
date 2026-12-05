// USDA soil texture classes from sand, silt and clay percentages. Pure: no DOM access.

/** Texture class from sand, silt and clay (%, adding to 100). Rules run in order, so a point on a boundary takes the earlier class. */
export function textureClass(sand, silt, clay) {
  const sc = silt + 1.5 * clay;
  const s2 = silt + 2 * clay;
  if (sc < 15) return 'Sand';
  if (s2 < 30) return 'Loamy sand';
  if ((clay >= 7 && clay < 20 && sand > 52) || (clay < 7 && silt < 50)) return 'Sandy loam';
  if (clay >= 7 && clay < 27 && silt >= 28 && silt < 50 && sand <= 52) return 'Loam';
  if ((silt >= 50 && clay >= 12 && clay < 27) || (silt >= 50 && silt < 80 && clay < 12)) return 'Silt loam';
  if (silt >= 80 && clay < 12) return 'Silt';
  if (clay >= 20 && clay < 35 && silt < 28 && sand > 45) return 'Sandy clay loam';
  if (clay >= 27 && clay < 40 && sand > 20 && sand <= 45) return 'Clay loam';
  if (clay >= 27 && clay < 40 && sand <= 20) return 'Silty clay loam';
  if (clay >= 35 && sand > 45) return 'Sandy clay';
  if (clay >= 40 && silt >= 40) return 'Silty clay';
  return 'Clay';
}

/** Textural groups, from coarse to fine, with their classes. */
export const GROUPS = [
  ['Coarse', ['Sand', 'Loamy sand']],
  ['Moderately coarse', ['Sandy loam']],
  ['Medium', ['Loam', 'Silt loam', 'Silt']],
  ['Moderately fine', ['Sandy clay loam', 'Clay loam', 'Silty clay loam']],
  ['Fine', ['Sandy clay', 'Silty clay', 'Clay']],
];

/** The group of a class as [group name, classes in it]. */
export const textureGroup = (name) => GROUPS.find(([, classes]) => classes.includes(name));

/** General behaviour of each class: [drainage, water holding]. Soil structure and organic matter shift these. */
export const BEHAVIOUR = {
  Sand: ['Very rapid', 'Very low'],
  'Loamy sand': ['Rapid', 'Low'],
  'Sandy loam': ['Moderately rapid', 'Low to moderate'],
  Loam: ['Moderate', 'Moderate to high'],
  'Silt loam': ['Moderate', 'High'],
  Silt: ['Moderate', 'High'],
  'Sandy clay loam': ['Moderately slow', 'Moderate'],
  'Clay loam': ['Moderately slow', 'Moderate to high'],
  'Silty clay loam': ['Moderately slow to slow', 'High'],
  'Sandy clay': ['Slow', 'Moderate to high'],
  'Silty clay': ['Slow', 'High'],
  Clay: ['Slow to very slow', 'High, but much of it is held too tightly for roots'],
};
