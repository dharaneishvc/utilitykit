// Sun and Moon position approximations. Pure: no DOM access.

import { mod } from './datetime-cal.js';

const RAD = Math.PI / 180;

/** Solar declination (radians) and equation of time (minutes) — NOAA solar calculator equations (Meeus). */
export function sunParams(jd) {
  const T = (jd - 2451545) / 36525;
  const L0 = mod(280.46646 + T * (36000.76983 + T * 0.0003032), 360) * RAD;
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * RAD;
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289;
  const omega = (125.04 - 1934.136 * T) * RAD;
  const lambda = (L0 / RAD + C - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * RAD;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const y = Math.tan(eps / 2) ** 2;
  const eot = (4 / RAD) * (y * Math.sin(2 * L0) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(2 * L0)
    - 0.5 * y * y * Math.sin(4 * L0) - 1.25 * e * e * Math.sin(2 * M));
  return { decl, eot };
}

/** Solar noon in minutes after 00:00 UTC of the day with Julian Day Number `jdn` (longitude east positive). */
export function solarNoon(jdn, lon) {
  let t = 720 - 4 * lon;
  for (let i = 0; i < 3; i++) t = 720 - 4 * lon - sunParams(jdn - 0.5 + t / 1440).eot;
  return t;
}

/**
 * Minutes after 00:00 UTC of day `jdn` when the Sun's centre reaches altitude `alt` (degrees), rising or setting.
 * Returns 'up' if the Sun stays above that altitude all day, 'down' if it stays below.
 */
export function sunAltitudeTime(jdn, lat, lon, alt, rising) {
  let t = solarNoon(jdn, lon);
  for (let i = 0; i < 4; i++) {
    const { decl, eot } = sunParams(jdn - 0.5 + t / 1440);
    const c = (Math.sin(alt * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
    if (c > 1) return 'down';
    if (c < -1) return 'up';
    const ha = Math.acos(c) / RAD;
    t = 720 - 4 * (lon + (rising ? ha : -ha)) - eot;
  }
  return t;
}

/** Maximum solar altitude (degrees) at solar noon. */
export function noonAltitude(jdn, lat, lon) {
  const { decl } = sunParams(jdn - 0.5 + solarNoon(jdn, lon) / 1440);
  return 90 - Math.abs(lat - decl / RAD);
}

// ---- Moon ----
export const SYNODIC = 29.530588853; // mean synodic month, days (Meeus)
const NEW_MOON_JD = 2451550.09766; // mean new moon of 6 Jan 2000 (Meeus, Astronomical Algorithms ch. 49)
const PHASES = [
  'New moon 🌑', 'Waxing crescent 🌒', 'First quarter 🌓', 'Waxing gibbous 🌔',
  'Full moon 🌕', 'Waning gibbous 🌖', 'Last quarter 🌗', 'Waning crescent 🌘',
];

/** Moon age (days since mean new moon), illuminated fraction and phase name for a Julian Date. */
export function moonPhase(jd) {
  const age = mod(jd - NEW_MOON_JD, SYNODIC);
  const frac = age / SYNODIC;
  return {
    age,
    illumination: (1 - Math.cos(2 * Math.PI * frac)) / 2,
    name: PHASES[Math.floor(mod(frac * 8 + 0.5, 8))],
    /** Days until the next mean new moon / first quarter / full moon / last quarter. */
    next: [0, 0.25, 0.5, 0.75].map((q) => mod(q * SYNODIC - age, SYNODIC) || SYNODIC),
  };
}
