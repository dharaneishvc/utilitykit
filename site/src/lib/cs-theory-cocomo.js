// COCOMO 81 (Boehm, Software Engineering Economics, 1981): effort, development time and team size from project size. Pure.

// Effort E = a·KLOC^b (·EAF), time D = c·E^d. `basic` and `intermediate` are the two values of a; b, c and d are shared.
export const MODES = {
  organic: { name: 'Organic', basic: 2.4, intermediate: 3.2, b: 1.05, c: 2.5, d: 0.38 },
  semi: { name: 'Semi-detached', basic: 3.0, intermediate: 3.0, b: 1.12, c: 2.5, d: 0.35 },
  embedded: { name: 'Embedded', basic: 3.6, intermediate: 2.8, b: 1.2, c: 2.5, d: 0.32 },
};

/** Effort in person-months, time in months and average staff for `kloc` thousand lines. The EAF applies to the intermediate model only. */
export function cocomo(model, mode, kloc, eaf = 1) {
  const m = MODES[mode];
  const intermediate = model === 'intermediate';
  const effort = (intermediate ? m.intermediate : m.basic) * kloc ** m.b * (intermediate ? eaf : 1);
  const time = m.c * effort ** m.d;
  return { effort, time, staff: effort / time };
}
