// Position of the Sun in the sky for a place, date and clock time. Pure: no DOM access.

import { sunParams } from './datetime-astro.js';

const RAD = Math.PI / 180;
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** Elevation and azimuth (degrees, azimuth clockwise from north) from latitude, declination and hour angle (degrees). */
export function altAz(lat, decl, hourAngle) {
  const [phi, d, h] = [lat, decl, hourAngle].map((v) => v * RAD);
  const elevation = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h));
  // Measured from the south towards the west, then turned into a bearing from north.
  const fromSouth = Math.atan2(Math.sin(h) * Math.cos(d), Math.cos(h) * Math.sin(phi) * Math.cos(d) - Math.sin(d) * Math.cos(phi));
  return { elevation: elevation / RAD, azimuth: (((fromSouth / RAD + 180) % 360) + 360) % 360 };
}

/**
 * Sun position for latitude and longitude (degrees, east positive), the Julian day number of the local date,
 * minutes after local midnight, and the UTC offset in hours. Declination and equation of time come from the NOAA/Meeus series.
 */
export function sunPosition(lat, lon, jdn, minutes, tz) {
  const { decl, eot } = sunParams(jdn - 0.5 + (minutes - tz * 60) / 1440);
  const solarTime = minutes + eot + 4 * lon - 60 * tz; // true solar time in minutes
  const hourAngle = ((((solarTime / 4) % 360) + 360) % 360) - 180;
  const declination = decl / RAD;
  return { declination, eot, hourAngle, ...altAz(lat, declination, hourAngle) };
}

/** 16-point compass name for an azimuth in degrees. */
export const compassPoint = (azimuth) => COMPASS[Math.round(azimuth / 22.5) % 16];

/** What the Sun is doing at a given geometric elevation; sunrise and sunset are at −0.833° (refraction and the solar disc). */
export const sunStatus = (elevation) =>
  (elevation > -0.833 ? 'Day: the Sun is above the horizon' : elevation > -6 ? 'Civil twilight' : elevation > -12 ? 'Nautical twilight' : elevation > -18 ? 'Astronomical twilight' : 'Night');
