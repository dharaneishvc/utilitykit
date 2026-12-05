// Echo, SONAR and the speed of sound for school problems. Pure: no DOM access.

export const PERSISTENCE = 0.1; // s: sounds closer together than this merge in the ear

// Typical speeds in m/s at about 25 °C (NCERT Class 9, table of speeds of sound); any other speed can be typed in.
export const MEDIA = { sea: ['Sea water', 1531], steel: ['Steel', 5960] };

/** Textbook rule for air: 331 m/s at 0 °C and about 0.6 m/s more for every °C. */
export const airSpeed = (celsius) => 331 + 0.6 * celsius;

export function soundSpeed({ medium, temp, custom }) {
  if (medium === 'air') return airSpeed(temp);
  return medium === 'custom' ? custom : MEDIA[medium][1];
}

/**
 * The sound travels to the reflector and back, so 2d = vt. `mode` says what is known: the time ('distance'), the
 * distance ('time'), or nothing ('minimum' and 'speed' use the persistence of hearing for the shortest distinct echo).
 */
export function echo({ mode, v, t, d }) {
  const time = mode === 'time' ? (2 * d) / v : mode === 'distance' ? t : PERSISTENCE;
  return { time, distance: (v * time) / 2, path: v * time, distinct: time >= PERSISTENCE * (1 - 1e-9) };
}
