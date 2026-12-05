// Event space planning rules of thumb: floor area per guest by layout, hall capacity, tables, chairs and buffet counters.

export const SQFT_PER_SQM = 1 / 0.09290304; // 1 ft = 0.3048 m exactly, so 1 m² is about 10.7639 sq ft
const EPS = 1e-9;

// per: usable floor in sq ft per guest, before the stage and dance-floor share (hospitality rules of thumb)
export const LAYOUTS = {
  theatre: { name: 'Theatre (rows of chairs)', per: 7, chairs: true },
  classroom: { name: 'Classroom (tables and chairs)', per: 15, chairs: true },
  banquet: { name: 'Banquet (round tables)', per: 12, chairs: true, rounds: true },
  cocktail: { name: 'Cocktail (standing)', per: 7 },
  buffet: { name: 'Dinner with buffet', per: 14, chairs: true, rounds: true, counters: true },
};

export const areaNeeded = (guests, perFt, stagePct) => (guests * perFt) / (1 - stagePct / 100);
export const capacityOf = (areaFt, perFt, stagePct) => Math.floor((areaFt * (1 - stagePct / 100)) / perFt + EPS);

/** Ratio of the floor you have to the floor planned: tight below 1, spacious beyond a third more than planned. */
export function comfortBand(ratio) {
  if (ratio < 1 - EPS) return 'Tight';
  return ratio <= 1.35 + EPS ? 'Comfortable' : 'Spacious';
}

/**
 * Plan for `guests` ('need': the floor area they need) or for the guests that fit in `areaFt` ('fit').
 * Both answers are always worked out so that the hall and the guest list can be compared. Areas are in sq ft.
 */
export function planEvent({ mode, layout, guests, areaFt, perFt, stagePct, seats, perCounter, sparePct }) {
  const l = LAYOUTS[layout];
  const per = perFt ?? l.per;
  const needFt = areaNeeded(guests, per, stagePct);
  const capacity = capacityOf(areaFt, per, stagePct);
  const count = mode === 'need' ? guests : capacity;
  const floorFt = mode === 'need' ? needFt : areaFt;
  return {
    per, needFt, capacity, count, floorFt,
    stageFt: (floorFt * stagePct) / 100,
    availPer: (areaFt * (1 - stagePct / 100)) / guests,
    band: comfortBand(areaFt / needFt),
    tables: l.rounds ? Math.ceil(count / seats - EPS) : 0,
    chairs: l.chairs ? Math.ceil(count * (1 + sparePct / 100) - EPS) : 0,
    counters: l.counters ? Math.ceil(count / perCounter - EPS) : 0,
  };
}
