// Calendar arithmetic on Julian Day Numbers (JDN). Pure: no DOM access.
// Years use astronomical numbering; callers restrict input ranges.

import { fail } from '../core/kit.js';

const fl = Math.floor;
export const mod = (a, b) => ((a % b) + b) % b;
const div = (a, b) => Math.trunc(a / b);

export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInMonth = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

/** UTC Date for y-m-d (works for years 0–99, unlike Date.UTC). */
export function utc(y, m, d) {
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt;
}

const UNIX_JDN = 2440588; // JDN of 1970-01-01
export const dateToJdn = (dt) => fl(dt.getTime() / 864e5) + UNIX_JDN;
export const jdnToDate = (j) => new Date((j - UNIX_JDN) * 864e5);
/** Weekday 0 = Sunday … 6 = Saturday. */
export const jdnWeekday = (j) => mod(j + 1, 7);

export function gregToJdn(y, m, d) {
  const a = fl((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + fl((153 * mm + 2) / 5) + 365 * yy + fl(yy / 4) - fl(yy / 100) + fl(yy / 400) - 32045;
}
export function jdnToGreg(j) {
  const a = j + 32044, b = fl((4 * a + 3) / 146097), c = a - fl((146097 * b) / 4);
  const d = fl((4 * c + 3) / 1461), e = c - fl((1461 * d) / 4), m = fl((5 * e + 2) / 153);
  return [100 * b + d - 4800 + fl(m / 10), m + 3 - 12 * fl(m / 10), e - fl((153 * m + 2) / 5) + 1];
}

export const julLeap = (y) => mod(y, 4) === 0;
export const julDaysInMonth = (y, m) => (m === 2 ? (julLeap(y) ? 29 : 28) : daysInMonth(2001, m));
export function julToJdn(y, m, d) {
  const a = fl((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + fl((153 * mm + 2) / 5) + 365 * yy + fl(yy / 4) - 32083;
}
export function jdnToJul(j) {
  const c = j + 32082, d = fl((4 * c + 3) / 1461), e = c - fl((1461 * d) / 4), m = fl((5 * e + 2) / 153);
  return [d - 4800 + fl(m / 10), m + 3 - 12 * fl(m / 10), e - fl((153 * m + 2) / 5) + 1];
}

// ---- ISO 8601 week date ----
export function isoWeek(dt) {
  const dow = (dt.getUTCDay() + 6) % 7;
  const thu = new Date(dt.getTime() + (3 - dow) * 864e5);
  const year = thu.getUTCFullYear();
  const doy = Math.round((thu - utc(year, 1, 1)) / 864e5) + 1;
  return { year, week: Math.ceil(doy / 7), day: dow + 1 };
}
export const isoWeeksInYear = (y) => isoWeek(utc(y, 12, 28)).week;
export function isoWeekToDate(y, w, d) {
  const jan4 = utc(y, 1, 4);
  return new Date(jan4.getTime() + ((w - 1) * 7 + d - 1 - ((jan4.getUTCDay() + 6) % 7)) * 864e5);
}

// ---- Tabular Islamic calendar: epoch 16 July 622 (Julian), leap years 2,5,7,10,13,16,18,21,24,26,29 of 30 ----
const ISLAMIC_EPOCH = 1948440;
export const hijriLeap = (y) => mod(14 + 11 * y, 30) < 11;
export const hijriMonthDays = (y, m) => (m % 2 === 1 || (m === 12 && hijriLeap(y)) ? 30 : 29);
export const hijriToJdn = (y, m, d) => d + Math.ceil(29.5 * (m - 1)) + (y - 1) * 354 + fl((3 + 11 * y) / 30) + ISLAMIC_EPOCH - 1;
export function jdnToHijri(j) {
  const y = fl((30 * (j - ISLAMIC_EPOCH) + 10646) / 10631);
  const m = Math.min(12, Math.ceil((j - 29 - hijriToJdn(y, 1, 1)) / 29.5) + 1);
  return [y, m, j - hijriToJdn(y, m, 1) + 1];
}

// ---- Hebrew calendar (arithmetic rules with molad and dehiyyot). Months: 1 = Nisan … 7 = Tishrei … 13 = Adar II ----
const HEBREW_EPOCH = 347996;
export const hebrewLeap = (y) => mod(7 * y + 1, 19) < 7;
function hebDelay1(y) {
  const months = fl((235 * y - 234) / 19);
  const day = months * 29 + fl((12084 + 13753 * months) / 25920);
  return mod(3 * (day + 1), 7) < 3 ? day + 1 : day;
}
function hebDelay2(y) {
  const last = hebDelay1(y - 1), now = hebDelay1(y), next = hebDelay1(y + 1);
  return next - now === 356 ? 2 : now - last === 382 ? 1 : 0;
}
const hebYearDays = (y) => hebrewToJdn(y + 1, 7, 1) - hebrewToJdn(y, 7, 1);
export function hebrewMonthDays(y, m) {
  if ([2, 4, 6, 10, 13].includes(m) || (m === 12 && !hebrewLeap(y))) return 29;
  if (m === 8 && mod(hebYearDays(y), 10) !== 5) return 29;
  if (m === 9 && mod(hebYearDays(y), 10) === 3) return 29;
  return 30;
}
export function hebrewToJdn(y, m, d) {
  const last = hebrewLeap(y) ? 13 : 12;
  let j = HEBREW_EPOCH + hebDelay1(y) + hebDelay2(y) + d + 1;
  if (m < 7) {
    for (let i = 7; i <= last; i++) j += hebrewMonthDays(y, i);
    for (let i = 1; i < m; i++) j += hebrewMonthDays(y, i);
  } else for (let i = 7; i < m; i++) j += hebrewMonthDays(y, i);
  return j;
}
export function jdnToHebrew(j) {
  let y = fl(((j - HEBREW_EPOCH) * 98496) / 35975351) - 1;
  while (j >= hebrewToJdn(y + 1, 7, 1)) y++;
  let m = j < hebrewToJdn(y, 1, 1) ? 7 : 1;
  while (j > hebrewToJdn(y, m, hebrewMonthDays(y, m))) m++;
  return [y, m, j - hebrewToJdn(y, m, 1) + 1];
}

// ---- Persian (Solar Hijri) calendar: Borkowski's algorithm as used by jalaali-js (valid for years −61 … 3177) ----
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
export const PERSIAN_MAX_YEAR = 3177;
function jalCal(jy) {
  if (jy < BREAKS[0] || jy >= BREAKS[BREAKS.length - 1]) fail(`Persian year must be between 1 and ${PERSIAN_MAX_YEAR}`);
  const gy = jy + 621;
  let leapJ = -14, jp = BREAKS[0], jump = 0;
  for (let i = 1; i < BREAKS.length; i++) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}
export const persianLeap = (y) => jalCal(y).leap === 0;
export const persianMonthDays = (y, m) => (m <= 6 ? 31 : m <= 11 ? 30 : persianLeap(y) ? 30 : 29);
export function persianToJdn(y, m, d) {
  const r = jalCal(y);
  return gregToJdn(r.gy, 3, r.march) + (m - 1) * 31 - div(m, 7) * (m - 7) + d - 1;
}
export function jdnToPersian(j) {
  const gy = jdnToGreg(j)[0];
  let jy = gy - 621;
  const r = jalCal(jy);
  let k = j - gregToJdn(gy, 3, r.march);
  if (k >= 0) {
    if (k <= 185) return [jy, 1 + div(k, 31), mod(k, 31) + 1];
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return [jy, 7 + div(k, 30), mod(k, 30) + 1];
}

// ---- Indian national (Saka) calendar: 1 Chaitra = 22 March (21 March in Gregorian leap years) ----
export function jdnToSaka(j) {
  let [gy] = jdnToGreg(j);
  const start = (y) => gregToJdn(y, 3, isLeap(y) ? 21 : 22);
  if (j < start(gy)) gy--;
  const lens = [isLeap(gy) ? 31 : 30, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 30];
  let k = j - start(gy), m = 0;
  while (k >= lens[m]) k -= lens[m++];
  return [gy - 78, m + 1, k + 1];
}

// ---- Easter ----
/** Western (Gregorian) Easter: anonymous Gregorian algorithm (Meeus/Jones/Butcher). Returns [month, day]. */
export function easterGregorian(y) {
  const a = y % 19, b = fl(y / 100), c = y % 100, d = fl(b / 4), e = b % 4, f = fl((b + 8) / 25), g = fl((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = fl(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = fl((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [fl(n / 31), (n % 31) + 1];
}
/** Orthodox Easter on the Julian calendar (Meeus' Julian algorithm). Returns [month, day] in the Julian calendar. */
export function easterJulian(y) {
  const d = (19 * (y % 19) + 15) % 30, e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7;
  const n = d + e + 114;
  return [fl(n / 31), (n % 31) + 1];
}
