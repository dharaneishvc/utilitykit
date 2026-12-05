// Fluid arithmetic: maintenance (Holliday–Segar), dehydration deficit, newborn fluids and the Parkland burns formula. Pure: no DOM access.

// Holliday and Segar (1957): kg in the band, mL/kg/day and mL/kg/h.
const BANDS = [[10, 100, 4], [10, 50, 2], [Infinity, 20, 1]];

/** Maintenance by weight: the weight bands, mL/day (100-50-20) and mL/h (4-2-1), each limited by an adult ceiling in mL/day when given. */
export function maintenance(wt, ceiling = null) {
  let left = wt;
  const bands = [];
  for (const [size, day, hour] of BANDS) {
    const kg = Math.min(left, size);
    left -= kg;
    if (kg > 0) bands.push({ kg, day: kg * day, hour: kg * hour });
  }
  const rawDay = bands.reduce((s, b) => s + b.day, 0);
  const rawHour = bands.reduce((s, b) => s + b.hour, 0);
  const limit = ceiling ?? Infinity;
  const [day, hour] = [Math.min(rawDay, limit), Math.min(rawHour, limit / 24)];
  return { bands, rawDay, rawHour, day, hour, capped: day < rawDay || hour < rawHour };
}

export const ORS = { perKg: 75, hours: 4 }; // WHO plan B for some dehydration

/** A deficit (1 % of body weight is 10 mL/kg) given half in 8 h and half in 16 h, on top of maintenance spread evenly over 24 h. */
export function deficitPlan(wt, pct, maintDay) {
  const deficit = wt * pct * 10;
  const phase = (hours) => {
    const [share, maint] = [deficit / 2, (maintDay / 24) * hours];
    return { hours, deficit: share, maint, vol: share + maint, rate: (share + maint) / hours };
  };
  return { deficit, total: deficit + maintDay, phases: [phase(8), phase(16)], ors: wt * ORS.perKg };
}

// Usual term-baby schedule, mL/kg/day, for day of life 1, 2, 3, 4 and 5 onwards.
export const NEWBORN_ML_PER_KG = [60, 80, 100, 120, 150];

export function newbornFluid(wt, dol) {
  const perKg = NEWBORN_ML_PER_KG[Math.min(dol, NEWBORN_ML_PER_KG.length) - 1];
  return { perKg, day: perKg * wt, hour: (perKg * wt) / 24 };
}

export const CHILD_MAX_KG = 30; // up to this weight a burned child also gets maintenance fluid and a higher urine target

/** Parkland: factor × kg × %TBSA over 24 h from the burn, half in the first 8 h and half in the next 16 h; `hrs` hours have already passed. */
export function burns({ wt, tbsa, factor, hrs }) {
  const total = factor * wt * tbsa;
  const half = total / 2;
  const child = wt <= CHILD_MAX_KG;
  const left = 8 - hrs;
  return {
    total, half, child,
    first: left > 0 ? { hours: left, rate: half / left, late: hrs > 0 } : null,
    second: half / 16,
    urine: (child ? 1 : 0.5) * wt,
  };
}
