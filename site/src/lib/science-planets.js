// Solar-system body data (NASA planetary fact sheets). Pure data, no DOM.
// mass kg, radius km (mean), g surface gravity m/s², year = sidereal orbital period in Earth years.

export const BODIES = [
  { id: 'mercury', name: 'Mercury', mass: 3.3011e23, radius: 2439.7, g: 3.7, year: 0.2408467 },
  { id: 'venus', name: 'Venus', mass: 4.8675e24, radius: 6051.8, g: 8.87, year: 0.61519726 },
  { id: 'earth', name: 'Earth', mass: 5.9722e24, radius: 6371.0, g: 9.80665, year: 1 },
  { id: 'moon', name: 'Moon', mass: 7.342e22, radius: 1737.4, g: 1.62, year: null },
  { id: 'mars', name: 'Mars', mass: 6.4171e23, radius: 3389.5, g: 3.71, year: 1.8808158 },
  { id: 'jupiter', name: 'Jupiter', mass: 1.8982e27, radius: 69911, g: 24.79, year: 11.862615 },
  { id: 'saturn', name: 'Saturn', mass: 5.6834e26, radius: 58232, g: 10.44, year: 29.447498 },
  { id: 'uranus', name: 'Uranus', mass: 8.681e25, radius: 25362, g: 8.87, year: 84.016846 },
  { id: 'neptune', name: 'Neptune', mass: 1.02413e26, radius: 24622, g: 11.15, year: 164.79132 },
  { id: 'pluto', name: 'Pluto (dwarf)', mass: 1.303e22, radius: 1188.3, g: 0.62, year: 247.94 },
  { id: 'sun', name: 'Sun', mass: 1.9885e30, radius: 695700, g: 274, year: null },
];

export const bodyById = (id) => BODIES.find((b) => b.id === id);
