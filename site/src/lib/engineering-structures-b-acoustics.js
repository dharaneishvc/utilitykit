// Room acoustics: Sabine and Eyring reverberation times (diffuse-field estimates). Pure: no DOM.

import { fail } from '../core/kit.js';

export const SABINE_K = 0.161; // s/m = 24·ln(10)/c for c ≈ 343 m/s

/** Volume, surfaces, total absorption (m² sabins), RT60 by both formulas and the absorption missing for the target time. */
export function roomAcoustics({ length, width, height, aFloor, aWalls, aCeiling, people, perPerson, extra, target }) {
  const floor = length * width;
  const walls = 2 * (length + width) * height;
  const volume = floor * height;
  const surface = 2 * floor + walls;
  const absorption = (aFloor + aCeiling) * floor + aWalls * walls + people * perPerson + extra;
  if (!(absorption > 0)) fail('The room has no absorption, so its reverberation time is infinite: enter a coefficient above 0, some occupants or extra absorption');
  const mean = absorption / surface;
  const needed = (SABINE_K * volume) / target - absorption;
  return {
    floor, walls, volume, surface, absorption, mean,
    sabine: (SABINE_K * volume) / absorption,
    eyring: mean < 1 ? (SABINE_K * volume) / (-surface * Math.log(1 - mean)) : null,
    needed: needed > 1e-9 ? needed : 0,
  };
}
