import { fail, round, parseDate, isoDate, longDate, DAY_NAMES, MONTH_NAMES } from '../core/kit.js';
import {
  mod, isLeap, daysInMonth, utc, dateToJdn, jdnToDate, jdnWeekday, gregToJdn, jdnToGreg, julToJdn, jdnToJul, julDaysInMonth,
  isoWeek, isoWeeksInYear, isoWeekToDate, hijriLeap, hijriMonthDays, hijriToJdn, jdnToHijri,
  hebrewLeap, hebrewMonthDays, hebrewToJdn, jdnToHebrew, persianLeap, persianMonthDays, persianToJdn, jdnToPersian, PERSIAN_MAX_YEAR,
  jdnToSaka, easterGregorian, easterJulian,
} from '../lib/datetime-cal.js';
import { sunAltitudeTime, solarNoon, noonAltitude, moonPhase, SYNODIC } from '../lib/datetime-astro.js';
import { fmtElapsed, fmtRemaining, phaseAt, totalMs, pomodoroPhases, intervalPhases } from '../lib/datetime-timer.js';

// ---------- shared helpers ----------

const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');
const plural = (n, w) => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`;
const addDays = (dt, n) => new Date(dt.getTime() + n * DAY);
const diffDays = (a, b) => Math.round((b - a) / DAY);

function checkRange(dt, label = 'Result') {
  const y = dt.getUTCFullYear();
  if (!(y >= 1 && y <= 9999)) fail(`${label} falls outside the years 1–9999`);
  return dt;
}

/** Add calendar months, clamping to the month end (31 Jan + 1 month = 28/29 Feb). */
function addMonths(dt, n) {
  const m = dt.getUTCMonth() + n, y = dt.getUTCFullYear() + Math.floor(m / 12), mm = mod(m, 12) + 1;
  if (y < 1 || y > 9999) fail('Result falls outside the years 1–9999');
  return utc(y, mm, Math.min(dt.getUTCDate(), daysInMonth(y, mm)));
}

/** Exact difference a ≤ b as whole months + remaining days. */
function ymd(a, b) {
  let M = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  while (M > 0 && addMonths(a, M) > b) M--;
  return { y: Math.floor(M / 12), m: M % 12, d: diffDays(addMonths(a, M), b), months: M };
}
const ymdText = ({ y, m, d }) => `${plural(y, 'year')}, ${plural(m, 'month')}, ${plural(d, 'day')}`;
const weeksText = (days) => `${plural(Math.floor(days / 7), 'week')}, ${plural(days % 7, 'day')}`;

/** Weekdays (Mon–Fri) in the n days starting at `a`. */
function weekdays(a, n) {
  const full = Math.floor(n / 7);
  let c = full * 5;
  for (let i = full * 7; i < n; i++) {
    const w = (a.getUTCDay() + i) % 7;
    if (w !== 0 && w !== 6) c++;
  }
  return c;
}

/** Next anniversary of `dob` on or after `from` (29 Feb → 28 Feb in common years). Returns [date, age]. */
function nextBirthday(dob, from) {
  let k = Math.max(0, from.getUTCFullYear() - dob.getUTCFullYear());
  if (addMonths(dob, 12 * k) < from) k++;
  return [addMonths(dob, 12 * k), k];
}

function nextHalfBirthday(dob, from) {
  let k = Math.max(0, from.getUTCFullYear() - dob.getUTCFullYear() - 1);
  if (addMonths(dob, 6 + 12 * k) < from) k++;
  return addMonths(dob, 6 + 12 * k);
}

function isoWeekRange(year, week) {
  const mon = isoWeekToDate(year, week, 1), sun = isoWeekToDate(year, week, 7);
  return `${longDate(mon)} – ${longDate(sun)}`;
}

const dateIn = (id, label, value = 'today') => ({ id, label, type: 'date', value });
const shortDate = (dt) => `${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCFullYear()}`;

// Times
const toSec = (s) => {
  const [h, m, x = 0] = String(s).split(':').map(Number);
  return h * 3600 + m * 60 + x;
};
/** Time-of-day text from seconds (wraps at 24 h). */
function clock(sec, twelve = false, showSec = false) {
  const t = mod(Math.round(sec), 86400), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  const tail = s || showSec ? `:${pad(s)}` : '';
  return twelve ? `${h % 12 || 12}:${pad(m)}${tail} ${h < 12 ? 'AM' : 'PM'}` : `${pad(h)}:${pad(m)}${tail}`;
}
const both = (sec) => `${clock(sec)} (${clock(sec, true)})`;
/** Duration text like "8 h 30 min". */
function span(sec) {
  sec = Math.round(Math.abs(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  return [h && `${h.toLocaleString('en-IN')} h`, (m || !h) && `${m} min`, s && `${s} s`].filter(Boolean).join(' ');
}
const dayShift = (n) => (n ? ` (${n > 0 ? '+' : '−'}${plural(Math.abs(n), 'day')})` : '');
const timeAndShift = (sec) => `${both(sec)}${dayShift(Math.floor(Math.round(sec) / 86400))}`;

/** Parse a UTC offset such as "+05:30", "-4", "UTC+0530", "Z". Returns minutes east of UTC. */
function parseOffset(s, label = 'UTC offset') {
  const t = String(s ?? '').trim().replace(/[−–]/g, '-');
  if (/^(z|utc|gmt)$/i.test(t)) return 0;
  const m = /^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(t);
  if (!m) fail(`${label}: enter an offset like +05:30 or -04:00`);
  const mins = Number(m[2]) * 60 + Number(m[3] || 0);
  if (Number(m[3] || 0) >= 60 || mins > (m[1] === '-' ? 12 * 60 : 14 * 60)) fail(`${label} must be between -12:00 and +14:00`);
  return m[1] === '-' ? -mins : mins;
}
const offText = (min) => `UTC${min < 0 ? '−' : '+'}${pad(Math.floor(Math.abs(min) / 60))}:${pad(Math.abs(min) % 60)}`;
const isoOff = (min) => (min ? offText(min).slice(3).replace('−', '-') : 'Z');
const offsetIn = (id, label, value) => ({ id, label, type: 'text', value, placeholder: '+05:30', help: 'UTC offset such as +05:30 (IST), +00:00, -04:00' });

/** A moment (ms since epoch) shown as wall-clock date and time at a UTC offset. */
function wall(ms, off) {
  const d = checkRange(new Date(ms + off * 60000));
  return { date: d, text: `${longDate(d)}, ${clock(Math.round((ms + off * 60000) / 1000) % 86400, false, true)} (${clock(((ms + off * 60000) / 1000) % 86400, true)})` };
}
const isoAt = (ms, off) => {
  const d = new Date(ms + off * 60000);
  return `${isoDate(d)}T${clock(mod(Math.floor((ms + off * 60000) / 1000), 86400), false, true)}${isoOff(off)}`;
};

const ymdIn = (prefix, [y, m, d], monthOpts) => [
  { id: `${prefix}y`, label: 'Year', type: 'int', value: y, min: 1, max: 9999 },
  monthOpts
    ? { id: `${prefix}m`, label: 'Month', type: 'select', value: String(m), options: monthOpts }
    : { id: `${prefix}m`, label: 'Month', type: 'int', value: m, min: 1, max: 12 },
  { id: `${prefix}d`, label: 'Day', type: 'int', value: d, min: 1, max: 31 },
];
const monthOptions = (names) => names.map((n, i) => [String(i + 1), n]);
const gregText = ([y, m, d]) => `${d} ${MONTH_NAMES[m - 1]} ${y}`;
const weekdayOf = (j) => DAY_NAMES[jdnWeekday(j)];
const dirIn = (a, b) => ({ id: 'dir', label: 'Convert', type: 'select', options: [['to', `${a} → ${b}`], ['from', `${b} → ${a}`]] });
function gregJdn(s, label = 'Gregorian date') {
  const j = dateToJdn(parseDate(s, label));
  return j;
}

/** Builds a "Gregorian ↔ other calendar" tool from a compact spec. */
function calendarTool({ id, name, desc, keywords, other, months, toJdn, fromJdn, monthDays, leap, defaults, minJdn, maxYear, formula, note, extra }) {
  const label = ([y, m, d]) => `${d} ${months[m - 1]} ${y}`;
  return {
    id, name, type: 'calc', group: 'Calendars', desc, keywords, formula, note,
    inputs: [dirIn('Gregorian', other), dateIn('date', 'Gregorian date', '2026-03-20'), ...ymdIn('o', defaults, monthOptions(months))],
    compute({ dir, date, oy, om, od }) {
      if (dir === 'to') {
        const j = gregJdn(date);
        if (j < minJdn) fail(`Dates before ${gregText(jdnToGreg(minJdn))} are before the ${other} epoch`);
        const o = fromJdn(j);
        return [
          { label: `${other} date`, value: label(o) },
          { label: 'Weekday', value: weekdayOf(j) },
          { label: `${other} leap year?`, value: leap(o[0]) ? 'Yes' : 'No' },
          { label: 'Days in this month', value: monthDays(o[0], o[1]), fmt: 'int' },
          ...(extra ? extra(o) : []),
        ];
      }
      const m = Number(om);
      if (oy > maxYear) fail(`${other} year must be at most ${maxYear}`);
      if (monthDays(oy, m) === 0) fail(`${months[m - 1]} does not exist in ${other} year ${oy} (not a leap year)`);
      if (od > monthDays(oy, m)) fail(`${months[m - 1]} ${oy} has only ${monthDays(oy, m)} days`);
      const j = toJdn(oy, m, od), g = jdnToGreg(j);
      if (g[0] < 1 || g[0] > 9999) fail('The Gregorian date falls outside the years 1–9999');
      return [
        { label: 'Gregorian date', value: gregText(g) },
        { label: 'Weekday', value: weekdayOf(j) },
        { label: 'ISO date', value: `${String(g[0]).padStart(4, '0')}-${pad(g[1])}-${pad(g[2])}` },
        { label: `${other} leap year?`, value: leap(oy) ? 'Yes' : 'No' },
      ];
    },
  };
}

/** Local clock text for an event time in minutes after 00:00 UTC, shown at the user's offset. */
function sunTime(t, off) {
  if (typeof t === 'string') return t === 'up' ? 'Sun stays above' : 'Sun stays below';
  return `${clock((t + off) * 60)}${dayShift(Math.floor((t + off) / 1440))}`;
}
const solarInputs = [
  dateIn('date', 'Date'),
  { id: 'lat', label: 'Latitude', type: 'number', unit: '° (N +, S −)', value: 28.6139, min: -90, max: 90 },
  { id: 'lon', label: 'Longitude', type: 'number', unit: '° (E +, W −)', value: 77.209, min: -180, max: 180 },
  offsetIn('off', 'Your UTC offset', '+05:30'),
];
const sunEvent = (jdn, lat, lon, alt, rising) => sunAltitudeTime(jdn, clampLat(lat), lon, alt, rising);
const clampLat = (lat) => Math.max(-89.999, Math.min(89.999, lat));

// ---------- timers (custom) ----------

function beeper() {
  let ctx = null;
  return {
    unlock() {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!ctx && AC) ctx = new AC();
      if (ctx?.state === 'suspended') ctx.resume();
    },
    beep(times = 1, freq = 880) {
      if (!ctx) return;
      for (let i = 0; i < times; i++) {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.3;
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.25, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.25);
      }
    },
    close() { ctx?.close(); ctx = null; },
  };
}

/** Pausable clock based on performance.now(). */
function makeClock() {
  let acc = 0, t0 = null;
  return {
    get running() { return t0 != null; },
    elapsed: () => acc + (t0 == null ? 0 : performance.now() - t0),
    start() { if (t0 == null) t0 = performance.now(); },
    pause() { if (t0 != null) { acc += performance.now() - t0; t0 = null; } },
    reset() { acc = 0; t0 = null; },
  };
}

function numberField(h, label, value, min, max, onChange) {
  return h('label', { class: 'field' }, h('span', {}, label),
    h('input', { type: 'number', inputmode: 'decimal', value, min, max, step: 'any', required: true, oninput: (e) => {
      e.target.setAttribute('aria-invalid', String(!e.target.validity.valid));
      onChange(e.target.value);
    } }));
}

/**
 * Phase-based countdown (countdown, Pomodoro, interval, visual timers).
 * fields: [[key, label, default, min, max]]; plan(values) → phases [{ label, ms }].
 */
function phaseTimer({ fields, plan, loop = false, dial = false }) {
  return (root, { h }) => {
    const vals = Object.fromEntries(fields.map(([k, , v]) => [k, v]));
    const clockState = makeClock(), sound = beeper();
    let phases = [], lastIndex = 0, finished = false, offset = 0;
    let invalid = '';
    const elapsed = () => clockState.elapsed() + offset;
    const status = h('div', { class: 'muted', role: 'status' });
    const report = (text) => { if (status.textContent !== text) status.textContent = text; };
    const big = h('div', { class: 'big mono', role: 'timer', 'aria-live': 'off' });
    const canvas = dial ? h('canvas', { width: 280, height: 280, 'aria-hidden': 'true' }) : null;
    const startBtn = h('button', { class: 'btn primary', type: 'button', onclick: toggle }, 'Start');
    const soundBox = h('input', { type: 'checkbox', checked: true });
    const config = h('div', { class: 'grid-auto' }, fields.map(([k, label, v, min, max]) => numberField(h, label, v, min, max, (x) => {
      vals[k] = x;
      reset();
    })));
    const controls = config.querySelectorAll('input');
    const lockConfig = (locked) => { for (const input of controls) input.disabled = locked; };

    function rebuild() {
      const clean = {};
      invalid = '';
      for (const [k, label, , min, max] of fields) {
        const n = Number(vals[k]);
        if (vals[k] === '' || !Number.isFinite(n) || n < min || n > max) {
          invalid = `${label}: enter a value from ${min} to ${max}.`;
          phases = [];
          return;
        }
        clean[k] = n;
      }
      phases = plan(clean);
    }
    function draw(rem, total) {
      if (!canvas) return;
      const g = canvas.getContext('2d'), c = canvas.width / 2, r = c - 10;
      const color = getComputedStyle(canvas).color || '#e5484d';
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.beginPath(); g.arc(c, c, r, 0, 2 * Math.PI); g.globalAlpha = 0.12; g.fillStyle = color; g.fill(); g.globalAlpha = 1;
      if (rem > 0 && total > 0) {
        g.beginPath(); g.moveTo(c, c);
        g.arc(c, c, r, -Math.PI / 2, -Math.PI / 2 + (2 * Math.PI * rem) / total);
        g.closePath(); g.fillStyle = '#e5484d'; g.fill();
      }
    }
    function update() {
      const total = totalMs(phases);
      if (!total) { big.textContent = '00:00'; report(invalid || 'Set a duration above'); draw(0, 0); return; }
      let ms = elapsed();
      if (loop && ms >= total) ms %= total;
      const p = phaseAt(phases, ms);
      if (p.index !== lastIndex && clockState.running) {
        if (soundBox.checked) sound.beep(p.done ? 3 : 1, p.phase?.kind === 'rest' ? 660 : 880);
        lastIndex = p.index;
      }
      if (p.done && !finished) {
        finished = true;
        clockState.pause();
        startBtn.textContent = 'Start';
        lockConfig(false);
      }
      big.textContent = fmtRemaining(p.remaining);
      report(p.done ? 'Time’s up!' : `${p.phase.label}${phases.length > 1 ? ` · step ${p.index + 1} of ${phases.length}` : ''}`);
      draw(p.done ? 0 : p.remaining, p.phase?.ms || 0);
      if (typeof document !== 'undefined' && clockState.running) document.title = `${big.textContent} · ${p.phase.label}`;
    }
    function toggle() {
      if (clockState.running) { clockState.pause(); startBtn.textContent = 'Resume'; lockConfig(false); return; }
      sound.unlock();
      if (finished) reset();
      clockState.start();
      startBtn.textContent = 'Pause';
      lockConfig(true);
      update();
    }
    function reset() {
      clockState.reset();
      offset = 0;
      finished = false;
      lastIndex = 0;
      startBtn.textContent = 'Start';
      lockConfig(false);
      rebuild();
      startBtn.disabled = phases.length === 0;
      update();
    }
    const skip = h('button', {
      class: 'btn', type: 'button',
      onclick: () => {
        const total = totalMs(phases);
        if (!total) return;
        const raw = elapsed();
        const base = loop ? raw - (raw % total) : 0;
        const p = phaseAt(phases, raw - base);
        if (p.done) return;
        // Jump to the start of the next phase.
        offset += base + totalMs(phases.slice(0, p.index + 1)) - raw;
        update();
      },
    }, 'Skip');
    root.append(
      config,
      h('div', { class: 'card' }, canvas && h('div', { class: 'canvas-wrap' }, canvas), big, status),
      h('div', { class: 'toolbar' }, startBtn, h('button', { class: 'btn', type: 'button', onclick: reset }, 'Reset'), skip,
        h('label', {}, soundBox, ' Beep')),
    );
    reset();
    const id = setInterval(update, 100);
    return () => { clearInterval(id); sound.close(); };
  };
}

// ---------- tools ----------

const ZODIAC = [
  ['Capricorn', '♑', 'Earth', [12, 22], [1, 19]], ['Aquarius', '♒', 'Air', [1, 20], [2, 18]], ['Pisces', '♓', 'Water', [2, 19], [3, 20]],
  ['Aries', '♈', 'Fire', [3, 21], [4, 19]], ['Taurus', '♉', 'Earth', [4, 20], [5, 20]], ['Gemini', '♊', 'Air', [5, 21], [6, 20]],
  ['Cancer', '♋', 'Water', [6, 21], [7, 22]], ['Leo', '♌', 'Fire', [7, 23], [8, 22]], ['Virgo', '♍', 'Earth', [8, 23], [9, 22]],
  ['Libra', '♎', 'Air', [9, 23], [10, 22]], ['Scorpio', '♏', 'Water', [10, 23], [11, 21]], ['Sagittarius', '♐', 'Fire', [11, 22], [12, 21]],
];
const ANIMALS = ['Rat', 'Ox', 'Tiger', 'Rabbit', 'Dragon', 'Snake', 'Horse', 'Goat', 'Monkey', 'Rooster', 'Dog', 'Pig'];
const ELEMENTS = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
const HIJRI_MONTHS = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Awwal', 'Jumada al-Thani', 'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhu al-Qadah', 'Dhu al-Hijjah'];
const HEBREW_MONTHS = ['Nisan', 'Iyar', 'Sivan', 'Tammuz', 'Av', 'Elul', 'Tishrei', 'Cheshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar (Adar I in leap years)', 'Adar II'];
const PERSIAN_MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand'];
const SAKA_MONTHS = ['Chaitra', 'Vaishakha', 'Jyeshtha', 'Ashadha', 'Shravana', 'Bhadrapada', 'Ashvin', 'Kartika', 'Agrahayana', 'Pausha', 'Magha', 'Phalguna'];
const WEEKENDS = { '06': 'Saturday and Sunday', 0: 'Sunday only', 56: 'Friday and Saturday', 6: 'Saturday only', 5: 'Friday only', none: 'No weekly off' };

function calendarGrid(y, m, monStart) {
  const first = utc(y, m, 1), lead = (first.getUTCDay() - (monStart ? 1 : 0) + 7) % 7, n = daysInMonth(y, m);
  const rows = [];
  for (let start = 1 - lead; start <= n; start += 7) {
    const week = Array.from({ length: 7 }, (_, i) => (start + i >= 1 && start + i <= n ? start + i : ''));
    const monday = addDays(utc(y, m, 1), start - 1 + (monStart ? 0 : 1));
    rows.push([isoWeek(monday).week, ...week]);
  }
  return rows;
}
const dayHead = (monStart) => (monStart ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6]).map((d) => DAY_NAMES[d].slice(0, 2));
const weekStartIn = { id: 'start', label: 'Week starts on', type: 'select', options: [['mon', 'Monday'], ['sun', 'Sunday']] };

export default [
  // ===== Dates =====
  {
    id: 'age-calculator', name: 'Age calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'Exact age in years, months and days from a date of birth, plus total months, weeks, days and the next birthday.',
    keywords: ['age', 'how old am i', 'date of birth', 'dob', 'age in days', 'umar', 'aayu', 'vayas', 'birth date', 'age on date' , 'Birthday countdown', 'days until birthday', 'next birthday', 'janamdin', 'birthday weekday', 'bday', 'Half-birthday calculator', 'half birthday calculator', 'half birthday', 'half year birthday', '6 months after birthday', 'half bday', 'Baby age calculator', 'baby age', 'age in weeks', 'age in months', 'newborn age', 'infant age', 'baccha umar'],
    inputs: [dateIn('dob', 'Date of birth', '1995-08-15'), dateIn('asof', 'Age on')],
    compute({ dob, asof }) {
      const a = parseDate(dob, 'Date of birth'), b = parseDate(asof, 'Age on');
      if (a > b) fail('Date of birth must be on or before the "age on" date');
      const r = ymd(a, b), days = diffDays(a, b);
      const [nb, turning] = nextBirthday(a, b);
      const until = diffDays(b, nb);
      return [
        { label: 'Age', value: ymdText(r) },
        { label: 'Age in years', value: r.y, fmt: 'int' },
        { label: 'Total months', value: r.months, fmt: 'int', hint: `+ ${plural(r.d, 'day')}` },
        { label: 'Total weeks', value: weeksText(days) },
        { label: 'Total days', value: days, fmt: 'int' },
        { label: 'Total hours (approx.)', value: days * 24, fmt: 'int' },
        { label: 'Next birthday', value: until === 0 ? 'Today — happy birthday! 🎂' : `${longDate(nb)} (in ${plural(until, 'day')}, turning ${turning})` },
        { label: 'Next birthday weekday', value: DAY_NAMES[nb.getUTCDay()] },
        { label: 'Next half-birthday', value: longDate(nextHalfBirthday(a, b)) },
        { label: 'Born on a', value: DAY_NAMES[a.getUTCDay()] },
      ];
    },
    formula: 'Whole months are counted first (a month ends on the same day-number, or the month’s last day if shorter), then remaining days.',
    note: 'People born on 29 February are treated as having their birthday on 28 February in common years.',
  },
  {
    id: 'date-difference', name: 'Date difference calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'Days, weeks, months and years between two dates, with weekdays and an option to include the end date.',
    keywords: ['days between dates', 'date difference', 'date duration', 'how many days', 'date calculator', 'count days', 'din ginna', 'number of days' , 'Age difference calculator', 'age difference', 'age gap', 'how much older', 'age gap calculator', 'couple age difference', 'sibling age gap', 'umar ka antar'],
    inputs: [
      dateIn('start', 'Start date', '2026-01-26'),
      dateIn('end', 'End date', '2026-08-15'),
      { id: 'incl', label: 'Include the end date (+1 day)', type: 'checkbox', value: false },
    ],
    compute({ start, end, incl }) {
      let a = parseDate(start, 'Start date'), b = parseDate(end, 'End date');
      const swapped = a > b;
      if (swapped) [a, b] = [b, a];
      const days = diffDays(a, b) + (incl ? 1 : 0);
      const r = ymd(a, incl ? addDays(b, 1) : b);
      return {
        rows: [
          { label: 'Total days', value: days, fmt: 'int' },
          { label: 'Years, months, days', value: ymdText(r) },
          { label: 'Weeks', value: weeksText(days) },
          { label: 'Weekdays (Mon–Fri)', value: weekdays(a, days), fmt: 'int' },
          { label: 'Total months (approx.)', value: round(days / (365.2425 / 12), 2) },
          { label: 'Hours', value: days * 24, fmt: 'int' },
          { label: 'Minutes', value: days * 1440, fmt: 'int' },
        ],
        note: swapped ? 'The end date is before the start date; the difference is shown as a positive count.' : undefined,
      };
    },
    formula: 'Days = end − start (+1 if the end date is included)',
  },
  {
    id: 'add-subtract-date', name: 'Add or subtract days, weeks, months, years', type: 'calc', group: 'Date arithmetic',
    desc: 'Find the date a number of days, weeks, months and years before or after any date.',
    keywords: ['add days to date', 'subtract days', 'date plus days', 'date after', 'date before', '90 days from today', 'due date', 'add months'],
    inputs: [
      dateIn('date', 'Start date'),
      { id: 'op', label: 'Operation', type: 'select', options: [['add', 'Add (+)'], ['sub', 'Subtract (−)']] },
      { id: 'y', label: 'Years', type: 'int', value: 0, min: 0, max: 9999 },
      { id: 'mo', label: 'Months', type: 'int', value: 0, min: 0, max: 120000 },
      { id: 'w', label: 'Weeks', type: 'int', value: 0, min: 0, max: 530000 },
      { id: 'd', label: 'Days', type: 'int', value: 90, min: 0, max: 3700000 },
    ],
    compute({ date, op, y, mo, w, d }) {
      const s = op === 'add' ? 1 : -1, a = parseDate(date, 'Start date');
      const res = checkRange(addDays(addMonths(a, s * (12 * y + mo)), s * (7 * w + d)));
      const diff = diffDays(a, res);
      return [
        { label: 'Result', value: longDate(res) },
        { label: 'ISO date', value: isoDate(res) },
        { label: 'Total days apart', value: Math.abs(diff), fmt: 'int' },
      ];
    },
    formula: 'Years and months are applied first (clamping to the month end, e.g. 31 Jan + 1 month = 28/29 Feb), then weeks and days.',
  },
  {
    id: 'business-days-calculator', name: 'Business days calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'Count working days between two dates, or add working days to a date, skipping weekends and your own list of holidays.',
    keywords: ['business days', 'working days', 'workdays', 'networkdays', 'exclude weekends', 'holidays', 'karya divas', 'office days', 'tat'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', options: [['count', 'Working days between two dates'], ['add', 'Date after N working days']] },
      dateIn('start', 'Start date', '2026-03-02'),
      dateIn('end', 'End date', '2026-03-31'),
      { id: 'n', label: 'Working days to add', type: 'int', value: 10, min: 0, max: 100000 },
      { id: 'weekend', label: 'Weekly off', type: 'select', options: Object.entries(WEEKENDS) },
      { id: 'hol', label: 'Holidays (optional)', type: 'textarea', value: '2026-03-04\n2026-03-21', placeholder: 'YYYY-MM-DD, one per line', help: 'Dates in YYYY-MM-DD format, separated by new lines or commas' },
    ],
    compute({ mode, start, end, n, weekend, hol }) {
      const off = new Set(weekend === 'none' ? [] : weekend.split('').map(Number));
      const tokens = hol.split(/[\s,;]+/).filter(Boolean);
      if (tokens.length > 5000) fail('Holidays: at most 5,000 dates');
      const holidays = new Set(tokens.map((t) => parseDate(t, `Holiday "${t.slice(0, 20)}"`).getTime()));
      const kind = (dt) => (off.has(dt.getUTCDay()) ? 'weekend' : holidays.has(dt.getTime()) ? 'holiday' : 'work');
      const a = parseDate(start, 'Start date');
      if (mode === 'add') {
        let dt = a, left = n;
        while (left > 0) {
          dt = addDays(dt, 1);
          if (kind(dt) === 'work') left--;
        }
        checkRange(dt);
        return [
          { label: `${plural(n, 'working day')} after ${shortDate(a)}`, value: longDate(dt) },
          { label: 'Calendar days later', value: diffDays(a, dt), fmt: 'int' },
        ];
      }
      const b = parseDate(end, 'End date');
      if (b < a) fail('End date must be on or after the start date');
      const c = { work: 0, weekend: 0, holiday: 0 };
      for (let dt = a; dt <= b; dt = addDays(dt, 1)) c[kind(dt)]++;
      return [
        { label: 'Working days', value: c.work, fmt: 'int' },
        { label: 'Calendar days', value: diffDays(a, b) + 1, fmt: 'int' },
        { label: 'Weekend days', value: c.weekend, fmt: 'int' },
        { label: 'Holidays on working days', value: c.holiday, fmt: 'int' },
      ];
    },
    formula: 'Counts every date from start to end inclusive, excluding weekly-off days and listed holidays.\nAdd mode: the start date itself is not counted.',
  },
  {
    id: 'day-of-week-calculator', name: 'Day of the week calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'Which weekday any date falls on, past or future, plus its position in the month (e.g. 2nd Monday).',
    keywords: ['day of week', 'what day was', 'weekday', 'which day', 'vaar', 'din', 'day for date', 'birth day name'],
    inputs: [dateIn('date', 'Date', '1947-08-15')],
    compute({ date }) {
      const d = parseDate(date), dom = d.getUTCDate(), nth = Math.ceil(dom / 7);
      const last = dom + 7 > daysInMonth(d.getUTCFullYear(), d.getUTCMonth() + 1);
      const name = DAY_NAMES[d.getUTCDay()];
      return [
        { label: 'Day of the week', value: name },
        { label: 'Full date', value: longDate(d) },
        { label: 'Position in month', value: `${['1st', '2nd', '3rd', '4th', '5th'][nth - 1]}${last ? ' (last)' : ''} ${name} of ${MONTH_NAMES[d.getUTCMonth()]}` },
        { label: 'ISO weekday number (Mon = 1)', value: isoWeek(d).day, fmt: 'int' },
      ];
    },
  },
  
  {
    id: 'day-of-year-calculator', name: 'Day of the year calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'Day number of the year (1–366) for any date, days remaining and percentage of the year completed.',
    keywords: ['day of year', 'day number', 'julian date (day of year)', 'ordinal date', 'days left in year', 'year progress'],
    inputs: [dateIn('date', 'Date')],
    compute({ date }) {
      const d = parseDate(date), y = d.getUTCFullYear(), n = diffDays(utc(y, 1, 1), d) + 1, len = isLeap(y) ? 366 : 365;
      return [
        { label: 'Day of the year', value: n, fmt: 'int' },
        { label: 'Days remaining', value: len - n, fmt: 'int' },
        { label: 'Year completed', value: (n / len) * 100, fmt: 'pct' },
        { label: 'Ordinal date (ISO)', value: `${y}-${String(n).padStart(3, '0')}` },
      ];
    },
  },
  {
    id: 'leap-year-checker', name: 'Leap year checker', type: 'calc', group: 'Date arithmetic',
    desc: 'Check whether a year is a leap year under the Gregorian rules, with the previous and next leap years.',
    keywords: ['leap year', 'is it a leap year', '366 days', '29 february', 'adhik varsh', 'leap year list'],
    inputs: [{ id: 'y', label: 'Year', type: 'int', value: 2028, min: 1, max: 9999 }],
    compute({ y }) {
      const leap = isLeap(y);
      const reason = y % 400 === 0 ? 'divisible by 400' : y % 100 === 0 ? 'divisible by 100 but not by 400' : y % 4 === 0 ? 'divisible by 4 and not by 100' : 'not divisible by 4';
      let prev = y - 1, next = y + 1;
      while (prev > 0 && !isLeap(prev)) prev--;
      while (!isLeap(next)) next++;
      const list = [];
      for (let x = next; list.length < 10; x++) if (isLeap(x)) list.push(x);
      return {
        rows: [
          { label: 'Result', value: `${y} is ${leap ? '' : 'not '}a leap year` },
          { label: 'Reason', value: `${y} is ${reason}` },
          { label: 'Days in the year', value: leap ? 366 : 365, fmt: 'int' },
          prev > 0 && { label: 'Previous leap year', value: prev, fmt: 'raw' },
          { label: 'Next leap year', value: next, fmt: 'raw' },
        ],
        table: { head: ['Upcoming leap years'], rows: list.map((x) => [String(x)]) },
      };
    },
    formula: 'Leap if divisible by 4, except century years, which must be divisible by 400 (2000 yes, 1900 no).',
  },
  {
    id: 'days-until-since', name: 'Days until or since a date', type: 'calc', group: 'Date arithmetic',
    desc: 'Countdown in days to a future date, or days elapsed since a past date, with weeks and working days.',
    keywords: ['days until', 'days since', 'countdown', 'how many days until', 'days left', 'days to go', 'kitne din'],
    inputs: [dateIn('target', 'Target date', '2026-12-25'), dateIn('from', 'Counting from')],
    compute({ target, from }) {
      const t = parseDate(target, 'Target date'), f = parseDate(from, 'Counting from');
      const n = diffDays(f, t), abs = Math.abs(n), [a, b] = n >= 0 ? [f, t] : [t, f];
      return [
        { label: n > 0 ? `Days until ${shortDate(t)}` : n < 0 ? `Days since ${shortDate(t)}` : 'That’s today!', value: abs, fmt: 'int' },
        { label: 'Weeks', value: weeksText(abs) },
        { label: 'Years, months, days', value: ymdText(ymd(a, b)) },
        { label: 'Weekdays (Mon–Fri) in between', value: weekdays(addDays(a, 1), abs), fmt: 'int' },
        { label: 'Target falls on', value: DAY_NAMES[t.getUTCDay()] },
      ];
    },
  },
  
  
  {
    id: 'life-in-weeks', name: 'Life in weeks calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'How many weeks you have lived and how many remain for a chosen life expectancy.',
    keywords: ['life in weeks', 'weeks lived', 'memento mori', 'weeks left', 'life calendar', 'days alive'],
    inputs: [
      dateIn('dob', 'Date of birth', '1995-08-15'),
      { id: 'exp', label: 'Life expectancy', type: 'number', unit: 'years', value: 80, gt: 0, max: 150 },
      dateIn('asof', 'Today'),
    ],
    compute({ dob, exp, asof }) {
      const a = parseDate(dob, 'Date of birth'), b = parseDate(asof, 'Today');
      if (a > b) fail('Date of birth must be on or before today');
      const days = diffDays(a, b), lived = Math.floor(days / 7);
      const total = Math.round((exp * 365.2425) / 7), left = total - lived;
      const age = ymd(a, b);
      return [
        { label: 'Weeks lived', value: lived, fmt: 'int' },
        { label: 'Weeks remaining', value: Math.max(0, left), fmt: 'int' },
        { label: 'Life lived', value: Math.min(100, (lived / total) * 100), fmt: 'pct' },
        { label: 'Total weeks', value: total, fmt: 'int' },
        { label: 'Days lived', value: days, fmt: 'int' },
        { label: 'Current week of life', value: `Week ${Math.floor(diffDays(addMonths(a, 12 * age.y), b) / 7) + 1} of year ${age.y + 1}` },
      ];
    },
    formula: 'Weeks lived = days since birth ÷ 7;  total weeks = expectancy × 365.2425 ÷ 7',
    note: 'Life expectancy is your own assumption, not a prediction.',
  },
  {
    id: 'western-zodiac-sign', name: 'Zodiac sign calculator', type: 'calc', group: 'Calendars',
    desc: 'Western (tropical) sun sign for a birth date, with its symbol, element and date range.',
    keywords: ['zodiac sign', 'star sign', 'sun sign', 'horoscope sign', 'astrology', 'rashi', 'what is my sign'],
    inputs: [dateIn('date', 'Birth date', '1995-08-15')],
    compute({ date }) {
      const d = parseDate(date), m = d.getUTCMonth() + 1, day = d.getUTCDate();
      const z = ZODIAC.find(([, , , [sm, sd], [em, ed]]) => (sm === m && day >= sd) || (em === m && day <= ed));
      const range = ([, , , [sm, sd], [em, ed]]) => `${sd} ${MONTH_NAMES[sm - 1].slice(0, 3)} – ${ed} ${MONTH_NAMES[em - 1].slice(0, 3)}`;
      return {
        rows: [
          { label: 'Zodiac sign', value: `${z[1]} ${z[0]}` },
          { label: 'Element', value: z[2] },
          { label: 'Dates', value: range(z) },
        ],
        table: { head: ['Sign', 'Symbol', 'Element', 'Dates'], rows: ZODIAC.map((s) => [s[0], s[1], s[2], range(s)]) },
      };
    },
    note: 'Tropical (Western) dates; boundary days can shift by one day from year to year. Vedic (sidereal) rashi differs by about 24 days.',
  },
  {
    id: 'chinese-zodiac-year', name: 'Chinese zodiac calculator', type: 'calc', group: 'Calendars',
    desc: 'Chinese zodiac animal, element and yin/yang for any year in the 60-year cycle.',
    keywords: ['chinese zodiac', 'chinese new year animal', 'year of the dragon', 'lunar zodiac', 'chinese astrology', 'sheng xiao'],
    inputs: [{ id: 'y', label: 'Year', type: 'int', value: 2026, min: 1, max: 9999 }],
    compute({ y }) {
      const i = mod(y - 4, 12), stem = mod(y - 4, 10);
      return {
        rows: [
          { label: 'Animal', value: ANIMALS[i] },
          { label: 'Element', value: ELEMENTS[Math.floor(stem / 2)] },
          { label: 'Yin / Yang', value: stem % 2 ? 'Yin' : 'Yang' },
          { label: 'Full sign', value: `${ELEMENTS[Math.floor(stem / 2)]} ${ANIMALS[i]}` },
        ],
        table: { head: ['Animal', 'Years'], rows: ANIMALS.map((a, k) => [a, [-1, 0, 1].map((c) => y - i + k + 12 * c).filter((x) => x > 0).join(', ')]) },
      };
    },
    note: 'The zodiac year starts at Chinese New Year (between 21 January and 20 February), so January/early-February births belong to the previous year’s animal.',
  },

  // ===== Time =====
  {
    id: 'time-duration-calculator', name: 'Time duration calculator', type: 'calc', group: 'Time and time zones',
    desc: 'Hours and minutes between two clock times (overnight supported) or two date-times.',
    keywords: ['time duration', 'hours between times', 'time difference', 'elapsed time', 'how many hours', 'time between', 'ghante'],
    inputs: [
      { id: 'start', label: 'Start time', type: 'time', value: '09:00' },
      { id: 'end', label: 'End time', type: 'time', value: '17:30' },
      { id: 'sd', label: 'Start date (optional)', type: 'date', value: '', optional: true },
      { id: 'ed', label: 'End date (optional)', type: 'date', value: '', optional: true },
    ],
    compute({ start, end, sd, ed }) {
      let sec = toSec(end) - toSec(start), note;
      if (sd && ed) {
        sec += diffDays(parseDate(sd, 'Start date'), parseDate(ed, 'End date')) * 86400;
        if (sec < 0) fail('The end must be after the start');
      } else if (sd || ed) fail('Enter both dates, or leave both blank');
      else if (sec < 0) {
        sec += 86400;
        note = 'The end time is earlier than the start, so it is taken as the next day.';
      }
      return {
        rows: [
          { label: 'Duration', value: span(sec) },
          { label: 'Decimal hours', value: sec / 3600 },
          { label: 'Total minutes', value: sec / 60 },
          { label: 'Total seconds', value: sec, fmt: 'int' },
        ],
        note,
      };
    },
  },
  {
    id: 'add-subtract-time', name: 'Add or subtract time', type: 'calc', group: 'Time and time zones',
    desc: 'Add or subtract hours, minutes and seconds to a clock time and see the resulting time and day change.',
    keywords: ['add time', 'subtract time', 'time calculator', 'hours from now', 'time after', 'clock arithmetic', 'add hours'],
    inputs: [
      { id: 't', label: 'Start time', type: 'time', value: '09:30' },
      { id: 'op', label: 'Operation', type: 'select', options: [['add', 'Add (+)'], ['sub', 'Subtract (−)']] },
      { id: 'h', label: 'Hours', type: 'int', value: 10, min: 0, max: 1e6 },
      { id: 'm', label: 'Minutes', type: 'int', value: 45, min: 0, max: 1e7 },
      { id: 's', label: 'Seconds', type: 'int', value: 0, min: 0, max: 1e9 },
    ],
    compute({ t, op, h, m, s }) {
      const delta = h * 3600 + m * 60 + s, res = toSec(t) + (op === 'add' ? delta : -delta);
      return [
        { label: 'Result', value: timeAndShift(res) },
        { label: 'Time added/subtracted', value: span(delta) },
      ];
    },
  },
  {
    id: 'time-12h-24h-converter', name: '12-hour ↔ 24-hour time converter', type: 'calc', group: 'Time and time zones',
    desc: 'Convert between 12-hour AM/PM time and 24-hour (railway/military) time.',
    keywords: ['12 hour to 24 hour', '24 hour to 12 hour', 'am pm', 'military time', 'railway time', 'time format', 'hrs'],
    inputs: [{ id: 't', label: 'Time', type: 'text', value: '2:30 PM', placeholder: 'e.g. 2:30 PM or 14:30' }],
    compute({ t }) {
      const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?(?:[:.](\d{2}))?\s*(?:([ap])\.?\s*m?\.?)?\s*$/i.exec(t.replace(/hrs?|hours?/i, ''));
      if (!m || (!m[2] && !m[4])) fail('Enter a time like 2:30 PM, 9 am or 14:30');
      let h = Number(m[1]);
      const min = Number(m[2] || 0), sec = Number(m[3] || 0);
      if (min > 59 || sec > 59) fail('Minutes and seconds must be 0–59');
      if (m[4]) {
        if (h < 1 || h > 12) fail('12-hour times use hours 1–12');
        h = (h % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0);
      } else if (h > 23) fail('24-hour times use hours 0–23');
      const total = h * 3600 + min * 60 + sec;
      return [
        { label: '24-hour', value: clock(total) },
        { label: '12-hour', value: clock(total, true) },
        { label: 'Military / railway', value: `${pad(h)}${pad(min)} hrs` },
        { label: 'Minutes since midnight', value: total / 60 },
      ];
    },
    note: '12:00 AM is midnight (00:00) and 12:00 PM is noon (12:00).',
  },
  {
    id: 'decimal-hours-converter', name: 'Decimal hours ↔ hours and minutes', type: 'calc', group: 'Time and time zones',
    desc: 'Convert decimal hours (7.75) to hours and minutes (7:45) and back, for timesheets and payroll.',
    keywords: ['decimal hours', 'hours to decimal', 'minutes to decimal', 'timesheet conversion', 'hh:mm to decimal', 'payroll hours'],
    inputs: [
      { id: 'mode', label: 'Convert', type: 'select', options: [['dec', 'Decimal hours → h:mm'], ['hm', 'h:mm → decimal hours']] },
      { id: 'dec', label: 'Decimal hours', type: 'number', value: 7.75, min: 0, max: 1e6 },
      { id: 'hm', label: 'Hours and minutes', type: 'text', value: '7:45', placeholder: 'e.g. 7:45 or 7h 45m' },
    ],
    compute({ mode, dec, hm }) {
      let sec;
      if (mode === 'dec') sec = Math.round(dec * 3600);
      else {
        const m = /^\s*(\d{1,7})\s*(?:[:h]\s*(\d{1,2})\s*m?(?:\s*[:]?\s*(\d{1,2})\s*s?)?)?\s*$/i.exec(hm);
        if (!m) fail('Enter hours and minutes like 7:45 or 7h 45m');
        if (Number(m[2] || 0) > 59 || Number(m[3] || 0) > 59) fail('Minutes and seconds must be 0–59');
        sec = Number(m[1]) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
      }
      const h = Math.floor(sec / 3600), mm = Math.floor(sec / 60) % 60, s = sec % 60;
      return [
        mode === 'dec' ? { label: 'Hours:minutes', value: `${h}:${pad(mm)}${s ? `:${pad(s)}` : ''}` } : { label: 'Decimal hours', value: sec / 3600 },
        { label: 'In words', value: span(sec) },
        { label: 'Total minutes', value: sec / 60 },
        mode === 'hm' && { label: 'Hours:minutes', value: `${h}:${pad(mm)}${s ? `:${pad(s)}` : ''}` },
      ];
    },
    formula: 'Decimal hours = hours + minutes ÷ 60 (45 min = 0.75 h)',
  },
  {
    id: 'time-card-calculator', name: 'Time card calculator', type: 'calc', group: 'Work hours and timesheets',
    desc: 'Add up daily in/out times minus breaks into weekly hours and pay from a simple timesheet.',
    keywords: ['time card', 'timesheet', 'hours worked', 'punch in out', 'attendance hours', 'weekly hours', 'clock in', 'work hours calculator'],
    inputs: [
      {
        id: 'rows', label: 'Entries (one day per line)', type: 'textarea',
        value: 'Mon 09:00-17:30 30\nTue 09:15-18:00 45\nWed 08:45-17:15 30\nThu 09:00-17:00 30\nFri 09:00-16:30 30',
        help: 'Format: label start-end break-minutes, e.g. "Mon 09:00-17:30 30". Overnight shifts are allowed.',
      },
      { id: 'rate', label: 'Hourly rate (optional)', type: 'number', unit: '₹/h', value: 250, min: 0, optional: true },
    ],
    compute({ rows, rate }) {
      const lines = rows.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) fail('Enter at least one line like "Mon 09:00-17:30 30"');
      if (lines.length > 400) fail('At most 400 entries');
      const table = [];
      let total = 0;
      lines.forEach((l, i) => {
        const m = /^(.*?)\s*(\d{1,2})[:.](\d{2})\s*(?:-|–|to)?\s*(\d{1,2})[:.](\d{2})(?:\s+(\d{1,4}))?\s*(?:m|min|mins)?$/i.exec(l);
        if (!m) fail(`Line ${i + 1}: use the format "Mon 09:00-17:30 30"`);
        const [, label, h1, m1, h2, m2, br = '0'] = m;
        if (+h1 > 24 || +h2 > 24 || +m1 > 59 || +m2 > 59) fail(`Line ${i + 1}: invalid time`);
        let mins = +h2 * 60 + +m2 - (+h1 * 60 + +m1);
        if (mins <= 0) mins += 1440;
        if (+br >= mins) fail(`Line ${i + 1}: break is longer than the shift`);
        const net = mins - +br;
        total += net;
        table.push([label || `Day ${i + 1}`, `${pad(+h1)}:${m1}`, `${pad(+h2)}:${m2}`, +br, round(net / 60, 2), span(net * 60)]);
      });
      return {
        rows: [
          { label: 'Total hours', value: span(total * 60) },
          { label: 'Decimal hours', value: round(total / 60, 4) },
          rate != null && { label: 'Total pay', value: (total / 60) * rate, fmt: 'money' },
          { label: 'Days', value: lines.length, fmt: 'int' },
          { label: 'Average per day', value: span((total * 60) / lines.length) },
        ],
        table: { head: ['Day', 'In', 'Out', 'Break (min)', 'Hours', 'h:min'], rows: table },
      };
    },
  },
  {
    id: 'overtime-hours-calculator', name: 'Overtime hours calculator', type: 'calc', group: 'Work hours and timesheets',
    desc: 'Split hours worked into regular and overtime hours and work out overtime pay at your multiplier.',
    keywords: ['overtime', 'ot hours', 'overtime calculator', 'extra hours', 'double time', 'time and a half', 'factories act overtime'],
    inputs: [
      { id: 'worked', label: 'Hours worked in the period', type: 'number', value: 54, min: 0, max: 10000 },
      { id: 'limit', label: 'Regular hours limit', type: 'number', value: 48, min: 0, max: 10000, help: 'e.g. 48 h/week or 9 h/day (Factories Act, 1948)' },
      { id: 'rate', label: 'Ordinary hourly rate', type: 'number', unit: '₹/h', value: 200, min: 0 },
      { id: 'mult', label: 'Overtime multiplier', type: 'number', unit: '×', value: 2, min: 1, max: 10 },
    ],
    compute({ worked, limit, rate, mult }) {
      const ot = Math.max(0, worked - limit), reg = worked - ot;
      return [
        { label: 'Overtime hours', value: ot },
        { label: 'Regular hours', value: reg },
        { label: 'Regular pay', value: reg * rate, fmt: 'money' },
        { label: 'Overtime pay', value: ot * rate * mult, fmt: 'money' },
        { label: 'Total pay', value: reg * rate + ot * rate * mult, fmt: 'money' },
      ];
    },
    formula: 'Overtime = max(0, hours worked − limit); overtime pay = overtime × rate × multiplier',
    note: 'India’s Factories Act, 1948 (s. 59) sets overtime at twice the ordinary rate; the US FLSA uses 1.5×. Check your own contract or law.',
  },
  {
    id: 'shift-hours-calculator', name: 'Shift calculator', type: 'calc', group: 'Work hours and timesheets',
    desc: 'Length of a work shift, paid hours after breaks, night-time hours (22:00–06:00) and weekly totals.',
    keywords: ['shift calculator', 'shift hours', 'night shift', 'shift length', 'work schedule', 'night hours', 'duty hours'],
    inputs: [
      { id: 'start', label: 'Shift starts', type: 'time', value: '22:00' },
      { id: 'end', label: 'Shift ends', type: 'time', value: '06:00' },
      { id: 'br', label: 'Unpaid break', type: 'int', unit: 'min', value: 30, min: 0, max: 1440 },
      { id: 'per', label: 'Shifts per week', type: 'int', value: 5, min: 1, max: 21 },
    ],
    compute({ start, end, br, per }) {
      const s = Math.round(toSec(start) / 60);
      let len = Math.round(toSec(end) / 60) - s;
      if (len <= 0) len += 1440;
      if (br >= len) fail('Break must be shorter than the shift');
      let night = 0;
      for (let t = s; t < s + len; t++) {
        const x = mod(t, 1440);
        if (x >= 1320 || x < 360) night++;
      }
      const paid = len - br;
      return [
        { label: 'Paid hours per shift', value: span(paid * 60) },
        { label: 'Shift length', value: span(len * 60) },
        { label: 'Night hours (22:00–06:00)', value: span(night * 60) },
        { label: 'Ends', value: `${both(toSec(end))}${s + len >= 1440 ? ' next day' : ''}` },
        { label: 'Paid hours per week', value: round((paid * per) / 60, 2) },
        { label: 'Paid hours per month (avg.)', value: round(((paid * per) / 60) * (52 / 12), 2) },
      ];
    },
    formula: 'Monthly average = weekly hours × 52 ÷ 12',
  },
  
  
  {
    id: 'utc-offset-converter', name: 'Time zone converter (UTC offsets)', type: 'calc', group: 'Time and time zones',
    desc: 'Convert date and time between any UTC offsets; defaults to India Standard Time (UTC+05:30) → UTC, with editable offsets.',
    keywords: ['time zone converter', 'utc offset', 'gmt offset', 'convert time zones', 'world time', 'est to ist', 'pst to ist', 'timezone' , 'IST ↔ UTC converter', 'ist utc converter', 'ist to utc', 'utc to ist', 'ist to gmt', 'gmt to ist', 'indian standard time', 'india time', 'time conversion'],
    inputs: [
      dateIn('date', 'Date'),
      { id: 't', label: 'Time', type: 'time', value: '18:00' },
      offsetIn('from', 'From UTC offset', '+05:30'),
      offsetIn('to', 'To UTC offset', '+00:00'),
    ],
    compute({ date, t, from, to }) {
      const f = parseOffset(from, 'From offset'), g = parseOffset(to, 'To offset');
      const ms = parseDate(date).getTime() + toSec(t) * 1000 - f * 60000;
      const diff = g - f;
      return [
        { label: `Time at ${offText(g)}`, value: wall(ms, g).text },
        { label: 'UTC', value: wall(ms, 0).text },
        { label: 'ISO 8601', value: isoAt(ms, g) },
        { label: 'Difference', value: diff ? `${offText(g)} is ${span(diff * 60)} ${diff > 0 ? 'ahead of' : 'behind'} ${offText(f)}` : 'Same offset' },
      ];
    },
    note: 'Enter the offset in force on that date: places with daylight saving time change offset during the year (e.g. New York −05:00 in winter, −04:00 in summer).',
  },
  {
    id: 'meeting-planner', name: 'Meeting planner', type: 'calc', group: 'Time and time zones',
    desc: 'Find a meeting time that suits people in several places by comparing local times and working hours across UTC offsets.',
    keywords: ['meeting planner', 'time zone meeting', 'world clock planner', 'best time to meet', 'overlap hours', 'call scheduler', 'team time zones'],
    inputs: [
      { id: 'locs', label: 'Places and UTC offsets (one per line)', type: 'textarea', value: 'Bengaluru +05:30\nLondon +00:00\nNew York -05:00\nSingapore +08:00', help: 'First place is the reference. Format: name offset, e.g. "Dubai +04:00"' },
      dateIn('date', 'Date (in the first place)'),
      { id: 't', label: 'Proposed start (first place’s time)', type: 'time', value: '18:30' },
      { id: 'dur', label: 'Duration', type: 'int', unit: 'min', value: 60, min: 5, max: 1440 },
      { id: 'ws', label: 'Working day starts', type: 'time', value: '09:00' },
      { id: 'we', label: 'Working day ends', type: 'time', value: '18:00' },
    ],
    compute({ locs, date, t, dur, ws, we }) {
      const list = locs.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
        const m = /^(.*?)[\s,]*((?:utc|gmt)?\s*[+\-−–]\s*\d{1,2}(?::?\d{2})?|z|utc|gmt)$/i.exec(l);
        if (!m) fail(`Line ${i + 1}: add a UTC offset, e.g. "London +00:00"`);
        return { name: (m[1] || `Place ${i + 1}`).slice(0, 40), off: parseOffset(m[2], `Line ${i + 1}`) };
      });
      if (list.length < 2) fail('Enter at least 2 places, one per line');
      if (list.length > 12) fail('At most 12 places');
      const w0 = toSec(ws) / 60, w1 = toSec(we) / 60;
      if (w1 <= w0) fail('Working day must end after it starts');
      const start = parseDate(date).getTime() + toSec(t) * 1000 - list[0].off * 60000;
      const local = (ms, off) => mod(Math.round((ms / 60000 + off)), 1440);
      const inWork = (ms, off, len) => {
        const s = local(ms, off);
        return s >= w0 && s + len <= w1;
      };
      const ok = list.map((p) => inWork(start, p.off, dur));
      const grid = [];
      const good = [];
      for (let h = 0; h < 24; h++) {
        const ms = parseDate(date).getTime() + (h * 60 - list[0].off) * 60000;
        const all = list.every((p) => inWork(ms, p.off, 60));
        if (all) good.push(clock(h * 3600));
        grid.push(list.map((p) => `${clock(local(ms, p.off) * 60)}${inWork(ms, p.off, 60) ? ' ✓' : ''}`));
      }
      const dayOf = (off) => {
        const d = new Date(start + off * 60000);
        return `${DAY_NAMES[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()].slice(0, 3)}`;
      };
      return {
        rows: [
          { label: 'Everyone within working hours?', value: ok.every(Boolean) ? 'Yes ✓' : `No — ${list.filter((_, i) => !ok[i]).map((p) => p.name).join(', ')} outside working hours` },
          ...list.map((p, i) => ({
            label: `${p.name} (${offText(p.off)})`,
            value: `${dayOf(p.off)}, ${clock(local(start, p.off) * 60)}–${clock((local(start, p.off) + dur) * 60)}${ok[i] ? ' ✓' : ''}`,
          })),
          { label: 'Hours that suit everyone (first place’s time)', value: good.length ? good.join(', ') : 'None — no full hour overlaps everyone’s working day' },
        ],
        table: { head: list.map((p) => p.name), rows: grid, caption: `✓ = within ${ws}–${we} local working hours` },
      };
    },
    note: 'You supply each offset, so remember daylight saving time where it applies.',
  },

  // ===== Timestamps =====
  {
    id: 'unix-timestamp-converter', name: 'Unix timestamp converter', type: 'calc', group: 'Timestamps',
    desc: 'Convert Unix epoch time (seconds or milliseconds) to a readable date at any UTC offset, and dates back to timestamps.',
    keywords: ['unix timestamp', 'epoch time', 'epoch converter', 'posix time', 'timestamp to date', 'date to timestamp', 'milliseconds since 1970'],
    inputs: [
      { id: 'mode', label: 'Convert', type: 'select', options: [['ts', 'Timestamp → date'], ['date', 'Date → timestamp']] },
      { id: 'ts', label: 'Unix timestamp', type: 'number', value: 1700000000, min: -62135596800000, max: 253402300799999 },
      { id: 'unit', label: 'Timestamp unit', type: 'select', options: [['auto', 'Auto-detect'], ['s', 'Seconds'], ['ms', 'Milliseconds']] },
      dateIn('date', 'Date'),
      { id: 't', label: 'Time', type: 'time', value: '00:00' },
      offsetIn('off', 'UTC offset (for display / input)', '+05:30'),
    ],
    compute({ mode, ts, unit, date, t, off }) {
      const o = parseOffset(off);
      let ms;
      if (mode === 'ts') ms = unit === 'ms' || (unit === 'auto' && Math.abs(ts) >= 1e11) ? ts : ts * 1000;
      else ms = parseDate(date).getTime() + toSec(t) * 1000 - o * 60000;
      if (!(ms >= -62135596800000 && ms <= 253402300799999)) fail('Timestamp is outside the years 1–9999');
      return [
        mode === 'ts' ? { label: `Date at ${offText(o)}`, value: wall(ms, o).text } : { label: 'Unix timestamp (seconds)', value: Math.floor(ms / 1000), fmt: 'raw' },
        mode === 'ts' ? { label: 'UTC', value: wall(ms, 0).text } : { label: 'Milliseconds', value: ms, fmt: 'raw' },
        { label: 'ISO 8601 (UTC)', value: new Date(ms).toISOString() },
        { label: `ISO 8601 (${offText(o)})`, value: isoAt(ms, o) },
        mode === 'ts' && { label: 'Interpreted as', value: unit === 'ms' || (unit === 'auto' && Math.abs(ts) >= 1e11) ? 'milliseconds' : 'seconds' },
      ];
    },
    formula: 'Unix time = seconds since 1970-01-01 00:00:00 UTC (leap seconds are not counted)',
  },
  {
    id: 'julian-day-converter', name: 'Julian day number converter', type: 'calc', group: 'Timestamps',
    desc: 'Convert a date and UTC time to the astronomical Julian Date (JD) and Modified Julian Date, and back.',
    keywords: ['julian day', 'julian date', 'jd', 'mjd', 'modified julian date', 'astronomy date', 'jdn'],
    inputs: [
      { id: 'mode', label: 'Convert', type: 'select', options: [['date', 'Date → Julian Date'], ['jd', 'Julian Date → date']] },
      dateIn('date', 'Date (Gregorian)', '2000-01-01'),
      { id: 't', label: 'Time (UTC)', type: 'time', value: '12:00' },
      { id: 'jd', label: 'Julian Date', type: 'number', value: 2451545, min: 1721425.5, max: 5373484.4999 },
    ],
    compute({ mode, date, t, jd }) {
      if (mode === 'date') jd = dateToJdn(parseDate(date)) - 0.5 + toSec(t) / 86400;
      const jdn = Math.floor(jd + 0.5), sec = Math.round((jd + 0.5 - jdn) * 86400);
      const g = jdnToGreg(jdn), j = jdnToJul(jdn);
      return [
        mode === 'date' ? { label: 'Julian Date (JD)', value: round(jd, 6), fmt: 'raw' } : { label: 'Date and time (UTC)', value: `${gregText(g)}, ${clock(sec, false, true)}` },
        { label: 'Modified Julian Date (MJD)', value: round(jd - 2400000.5, 6), fmt: 'raw' },
        { label: 'Julian Day Number (JDN, noon-based)', value: jdn, fmt: 'raw' },
        { label: 'Weekday', value: weekdayOf(jdn) },
        { label: 'Same day in the Julian calendar', value: gregText(j) },
      ];
    },
    formula: 'JD counts days from noon UTC on 1 January 4713 BC (Julian calendar); MJD = JD − 2400000.5',
  },
  {
    id: 'iso-week-date-converter', name: 'ISO week date converter', type: 'calc', group: 'Timestamps',
    desc: 'Convert a calendar date to its ISO 8601 week date (YYYY-Www-D) and a week date back to the calendar date.',
    keywords: ['iso week date', 'week date', 'yyyy-www-d', 'iso 8601 week', 'week to date', 'date from week number' , 'ISO week number calculator', 'iso week number', 'week number', 'iso week', 'what week is it', 'calendar week', 'kw', 'week of year', 'saptah sankhya'],
    inputs: [
      { id: 'mode', label: 'Convert', type: 'select', options: [['date', 'Date → week date'], ['week', 'Week date → date']] },
      dateIn('date', 'Date'),
      { id: 'y', label: 'ISO year', type: 'int', value: 2026, min: 1, max: 9998 },
      { id: 'w', label: 'Week', type: 'int', value: 1, min: 1, max: 53 },
      { id: 'd', label: 'Weekday (1 = Mon … 7 = Sun)', type: 'int', value: 1, min: 1, max: 7 },
    ],
    compute({ mode, date, y, w, d }) {
      if (mode === 'date') {
        const x = isoWeek(parseDate(date));
        return [
          { label: 'ISO week date', value: `${x.year}-W${pad(x.week)}-${x.day}` },
          { label: 'Week', value: x.week, fmt: 'int' },
          { label: 'Weekday', value: DAY_NAMES[x.day % 7] },
          { label: 'Week range (Monday–Sunday)', value: isoWeekRange(x.year, x.week) },
        ];
      }
      if (w > isoWeeksInYear(y)) fail(`ISO year ${y} has only ${isoWeeksInYear(y)} weeks`);
      const dt = checkRange(isoWeekToDate(y, w, d));
      return [
        { label: 'Calendar date', value: longDate(dt) },
        { label: 'ISO date', value: isoDate(dt) },
        { label: 'Week date', value: `${y}-W${pad(w)}-${d}` },
        { label: 'Week range (Monday–Sunday)', value: isoWeekRange(y, w) },
      ];
    },
    formula: 'Week 1 is the Monday-to-Sunday week containing 4 January (the year’s first Thursday).',
  },

  // ===== Calendars =====
  {
    id: 'printable-year-calendar', name: 'Printable calendar for any year', type: 'calc', group: 'Calendars',
    desc: 'Full 12-month calendar for any year from 1 to 9999 with ISO week numbers, ready to print.',
    keywords: ['calendar', 'yearly calendar', 'printable calendar', 'calendar 2026', 'year planner', 'week numbers', 'calendar with weeks'],
    inputs: [{ id: 'y', label: 'Year', type: 'int', value: 2026, min: 1, max: 9999 }, weekStartIn],
    compute({ y, start }) {
      const mon = start === 'mon', rows = [];
      for (let m = 1; m <= 12; m++) calendarGrid(y, m, mon).forEach((r, i) => rows.push([i ? '' : MONTH_NAMES[m - 1], ...r]));
      return {
        rows: [
          { label: `Year ${y}`, value: `${isLeap(y) ? 366 : 365} days · starts on ${DAY_NAMES[utc(y, 1, 1).getUTCDay()]} · ${isoWeeksInYear(y)} ISO weeks` },
        ],
        table: { head: ['Month', 'Wk', ...dayHead(mon)], rows, caption: `Calendar ${y} (Gregorian). Use your browser’s Print to print it.` },
      };
    },
    note: 'Dates before 1582 use the proleptic Gregorian calendar.',
  },
  {
    id: 'perpetual-calendar', name: 'Perpetual calendar', type: 'calc', group: 'Calendars',
    desc: 'Month calendar for any month of any year 1–9999, with the years that share the same calendar.',
    keywords: ['perpetual calendar', 'month calendar', 'calendar for any year', 'old calendar', 'same calendar year', 'reuse calendar'],
    inputs: [
      { id: 'y', label: 'Year', type: 'int', value: 1947, min: 1, max: 9999 },
      { id: 'm', label: 'Month', type: 'select', value: '8', options: monthOptions(MONTH_NAMES) },
      weekStartIn,
    ],
    compute({ y, m, start }) {
      const mm = Number(m), mon = start === 'mon';
      const sig = (x) => `${utc(x, 1, 1).getUTCDay()}${isLeap(x)}`;
      const same = [];
      for (let d = 1; d <= 400 && same.length < 8; d++) for (const x of [y - d, y + d]) if (x >= 1 && x <= 9999 && sig(x) === sig(y)) same.push(x);
      return {
        rows: [
          { label: `1 ${MONTH_NAMES[mm - 1]} ${y} is a`, value: DAY_NAMES[utc(y, mm, 1).getUTCDay()] },
          { label: 'Days in month', value: daysInMonth(y, mm), fmt: 'int' },
          { label: 'Years with an identical calendar', value: same.sort((a, b) => a - b).join(', ') },
        ],
        table: { head: ['Wk', ...dayHead(mon)], rows: calendarGrid(y, mm, mon) },
      };
    },
    note: 'Uses the Gregorian calendar for all years (proleptic before 1582).',
  },
  {
    id: 'gregorian-julian-converter', name: 'Gregorian ↔ Julian calendar converter', type: 'calc', group: 'Calendars',
    desc: 'Convert dates between the Gregorian and the Julian (Old Style) calendar for historical research.',
    keywords: ['julian calendar', 'old style', 'new style', 'os ns date', 'gregorian to julian', 'julian to gregorian', 'historical date'],
    inputs: [dirIn('Gregorian', 'Julian'), ...ymdIn('', [1918, 2, 14])],
    compute({ dir, y, m, d }) {
      const src = dir === 'to' ? daysInMonth(y, m) : julDaysInMonth(y, m);
      if (d > src) fail(`${MONTH_NAMES[m - 1]} ${y} has only ${src} days in the ${dir === 'to' ? 'Gregorian' : 'Julian'} calendar`);
      const j = dir === 'to' ? gregToJdn(y, m, d) : julToJdn(y, m, d);
      const out = dir === 'to' ? jdnToJul(j) : jdnToGreg(j);
      if (out[0] < 1 || out[0] > 9999) fail('The converted date falls outside the years 1–9999');
      const gap = j - julToJdn(...jdnToGreg(j));
      return [
        { label: dir === 'to' ? 'Julian date' : 'Gregorian date', value: gregText(out) },
        { label: 'Weekday (same in both)', value: weekdayOf(j) },
        { label: 'Calendar difference', value: plural(-gap, 'day') },
        { label: 'Julian Day Number', value: j, fmt: 'raw' },
      ];
    },
    note: 'Countries switched on different dates (Catholic states in 1582, Britain and colonies in 1752, Russia in 1918), so check which calendar a historical source used.',
  },
  calendarTool({
    id: 'hijri-calendar-converter', name: 'Hijri (Islamic) calendar converter', other: 'Hijri',
    desc: 'Convert Gregorian dates to the tabular Islamic (Hijri) calendar and back.',
    keywords: ['hijri', 'islamic calendar', 'hijri date', 'ah date', 'ramadan date', 'muslim calendar', 'islamic date today', 'chand tarikh'],
    months: HIJRI_MONTHS, toJdn: hijriToJdn, fromJdn: jdnToHijri, monthDays: hijriMonthDays, leap: hijriLeap,
    defaults: [1447, 9, 1], minJdn: hijriToJdn(1, 1, 1), maxYear: 9666,
    formula: 'Tabular (arithmetical) Islamic calendar: epoch 1 Muharram 1 AH = 16 July 622 (Julian); 30-year cycle with leap years 2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29; months alternate 30/29 days, Dhu al-Hijjah has 30 days in leap years.',
    note: 'Religious dates follow actual moon sighting (or Umm al-Qura in Saudi Arabia), which can differ from this tabular calendar by 1–2 days.',
    extra: ([y]) => [{ label: 'Year', value: `${y} AH` }],
  }),
  calendarTool({
    id: 'hebrew-calendar-converter', name: 'Hebrew (Jewish) calendar converter', other: 'Hebrew',
    desc: 'Convert Gregorian dates to the Hebrew calendar and back using the fixed arithmetic rules.',
    keywords: ['hebrew calendar', 'jewish calendar', 'hebrew date', 'rosh hashanah', 'passover date', 'am year', 'luach'],
    months: HEBREW_MONTHS, toJdn: hebrewToJdn, fromJdn: jdnToHebrew,
    monthDays: (y, m) => (m === 13 && !hebrewLeap(y) ? 0 : hebrewMonthDays(y, m)), leap: hebrewLeap,
    defaults: [5786, 7, 1], minJdn: hebrewToJdn(3762, 7, 1), maxYear: 9999,
    formula: 'Arithmetic Hebrew calendar: 19-year Metonic cycle (leap years 3, 6, 8, 11, 14, 17, 19 add Adar II), molad of Tishrei with the four postponement rules (dehiyyot); months 1 = Nisan … 7 = Tishrei.',
    note: 'Hebrew days begin at sunset the evening before the Gregorian date shown.',
  }),
  calendarTool({
    id: 'persian-calendar-converter', name: 'Persian (Solar Hijri) calendar converter', other: 'Persian',
    desc: 'Convert Gregorian dates to the Persian (Jalali / Solar Hijri) calendar used in Iran and Afghanistan, and back.',
    keywords: ['persian calendar', 'jalali', 'shamsi', 'solar hijri', 'iranian calendar', 'nowruz', 'farsi date'],
    months: PERSIAN_MONTHS, toJdn: persianToJdn, fromJdn: jdnToPersian, monthDays: persianMonthDays, leap: persianLeap,
    defaults: [1405, 1, 1], minJdn: persianToJdn(1, 1, 1), maxYear: PERSIAN_MAX_YEAR,
    formula: 'Arithmetic approximation of the astronomical calendar (Borkowski’s break-year algorithm, as in jalaali-js): months 1–6 have 31 days, 7–11 have 30, Esfand 29 (30 in leap years).',
    note: 'The official calendar starts each year at the March equinox as observed in Tehran; this arithmetic rule matches it for roughly 1800–2256 CE but may differ by a day outside that range.',
  }),
  {
    id: 'vikram-samvat-shaka-converter', name: 'Vikram Samvat and Shaka year converter', type: 'calc', group: 'Calendars',
    desc: 'Find the Vikram Samvat and Shaka (Saka) years for a date, the Indian national calendar date, and convert Samvat years to Gregorian.',
    keywords: ['vikram samvat', 'shaka samvat', 'saka era', 'indian national calendar', 'hindu year', 'samvat 2082', 'vs year', 'vikrami', 'nav varsh'],
    inputs: [
      { id: 'mode', label: 'Convert', type: 'select', options: [['date', 'Gregorian date → Samvat years'], ['vs', 'Vikram Samvat year → Gregorian'], ['shaka', 'Shaka year → Gregorian']] },
      dateIn('date', 'Gregorian date'),
      { id: 'y', label: 'Samvat year', type: 'int', value: 2083, min: 1, max: 9999 },
    ],
    compute({ mode, date, y }) {
      if (mode === 'vs') {
        if (y - 57 < 1 || y - 56 > 9999) fail('Vikram Samvat year must be between 58 and 10055');
        return [
          { label: 'Gregorian years', value: `${y - 57}–${y - 56}` },
          { label: 'Chaitra-based (North India)', value: `Starts Mar/Apr ${y - 57} (Chaitra Shukla Pratipada), ends Mar/Apr ${y - 56}` },
          { label: 'Kartika-based (Gujarat)', value: `Starts Oct/Nov ${y - 57} (day after Diwali), ends Oct/Nov ${y - 56}` },
        ];
      }
      if (mode === 'shaka') {
        if (y + 79 > 9999) fail('Shaka year must be at most 9920');
        const s = jdnToDate(gregToJdn(y + 78, 3, isLeap(y + 78) ? 21 : 22)), e = jdnToDate(gregToJdn(y + 79, 3, isLeap(y + 79) ? 21 : 22) - 1);
        return [
          { label: 'Gregorian years', value: `${y + 78}–${y + 79}` },
          { label: 'Indian national calendar year runs', value: `${longDate(s)} – ${longDate(e)}` },
        ];
      }
      const dt = parseDate(date), gy = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1;
      const [sy, sm, sd] = jdnToSaka(dateToJdn(dt));
      const chaitra = m >= 5 ? `${gy + 57}` : m <= 2 ? `${gy + 56}` : `${gy + 56} until Chaitra Shukla Pratipada (late Mar/Apr), then ${gy + 57}`;
      const kartika = m <= 9 ? `${gy + 56}` : m === 12 ? `${gy + 57}` : `${gy + 56} until the day after Diwali (Oct/Nov), then ${gy + 57}`;
      return [
        { label: 'Indian national calendar (Saka)', value: `${sd} ${SAKA_MONTHS[sm - 1]} ${sy} Saka` },
        { label: 'Shaka year', value: String(sy) },
        { label: 'Vikram Samvat (Chaitra-based, North India)', value: chaitra },
        { label: 'Vikram Samvat (Kartika-based, Gujarat)', value: kartika },
      ];
    },
    formula: 'Vikram Samvat ≈ Gregorian + 57 (after the new year) or + 56 (before)\nShaka = Gregorian − 78 (from 1 Chaitra = 22 March, or 21 March in leap years) or − 79 (before)',
    note: 'Year arithmetic only: Vikram Samvat months and tithis are lunisolar and are not computed. The Saka date shown is the civil Indian national calendar.',
  },

  // ===== Astronomy math =====
  {
    id: 'moon-phase-calculator', name: 'Moon phase calculator', type: 'calc', group: 'Sun, moon and sky',
    desc: 'Moon phase, illumination and age for any date and time, plus the next new moon, full moon and quarters.',
    keywords: ['moon phase', 'full moon', 'new moon', 'amavasya', 'purnima', 'lunar phase', 'moon age', 'moon illumination', 'chandra'],
    inputs: [dateIn('date', 'Date'), { id: 't', label: 'Time', type: 'time', value: '21:00' }, offsetIn('off', 'Your UTC offset', '+05:30')],
    compute({ date, t, off }) {
      const o = parseOffset(off);
      const ms = parseDate(date).getTime() + toSec(t) * 1000 - o * 60000;
      const jd = ms / DAY + 2440587.5, p = moonPhase(jd);
      const when = (days) => {
        const w = new Date(ms + days * DAY + o * 60000);
        return `${longDate(checkRange(w))}, ~${clock(mod(Math.round((ms + days * DAY + o * 60000) / 1000), 86400))}`;
      };
      return {
        rows: [
          { label: 'Phase', value: p.name },
          { label: 'Illumination', value: p.illumination * 100, fmt: 1 },
          { label: 'Moon age', value: round(p.age, 2), unit: 'days' },
          { label: 'Next new moon (Amavasya)', value: when(p.next[0]) },
          { label: 'Next full moon (Purnima)', value: when(p.next[2]) },
        ],
        table: { head: ['Phase', `Next (approx., ${offText(o)})`], rows: [['New moon', when(p.next[0])], ['First quarter', when(p.next[1])], ['Full moon', when(p.next[2])], ['Last quarter', when(p.next[3])]] },
      };
    },
    formula: `Age = (JD − 2451550.09766) mod ${SYNODIC} days (mean synodic month); illumination = (1 − cos(2π·age/29.53)) / 2`,
    note: 'Uses the mean lunar cycle, so phase times can be off by up to about 15 hours; Hindu tithi dates may differ.',
  },
  {
    id: 'sunrise-sunset-calculator', name: 'Sunrise and sunset calculator', type: 'calc', group: 'Sun, moon and sky',
    desc: 'Sunrise, sunset, solar noon, day length and twilight times for any latitude, longitude, date and UTC offset.',
    keywords: ['sunrise', 'sunset', 'day length', 'daylight hours', 'solar noon', 'twilight', 'suryoday', 'suryast', 'dawn', 'dusk'],
    inputs: solarInputs,
    compute({ date, lat, lon, off }) {
      const o = parseOffset(off), j = dateToJdn(parseDate(date));
      const ev = (alt, rising) => sunEvent(j, lat, lon, alt, rising);
      const rise = ev(-0.833, true), set = ev(-0.833, false);
      const length = typeof rise === 'number' ? (set - rise) * 60 : rise === 'up' ? 86400 : 0;
      const tw = [['Astronomical dawn', -18, true], ['Nautical dawn', -12, true], ['Civil dawn', -6, true], ['Sunrise', -0.833, true],
        ['Sunset', -0.833, false], ['Civil dusk', -6, false], ['Nautical dusk', -12, false], ['Astronomical dusk', -18, false]];
      return {
        rows: [
          { label: 'Sunrise', value: sunTime(rise, o) },
          { label: 'Sunset', value: sunTime(set, o) },
          { label: 'Day length', value: typeof rise === 'number' ? span(length) : rise === 'up' ? '24 h (midnight sun)' : '0 h (polar night)' },
          { label: 'Solar noon', value: sunTime(solarNoon(j, lon), o) },
          { label: 'Sun’s highest elevation', value: round(noonAltitude(j, clampLat(lat), lon), 1), unit: '°' },
        ],
        table: { head: ['Event', `Time (${offText(o)})`], rows: tw.map(([n, a, r]) => [n, sunTime(ev(a, r), o)]) },
      };
    },
    formula: 'NOAA solar position equations (Meeus): declination and equation of time, hour angle for a solar altitude of −0.833° (refraction + solar radius) at sunrise/sunset, −6°/−12°/−18° for civil/nautical/astronomical twilight.',
    note: 'Accurate to about a minute for sea-level horizons between the polar circles; hills, buildings and elevation change the visible times.',
  },
  {
    id: 'golden-hour-calculator', name: 'Golden hour calculator', type: 'calc', group: 'Sun, moon and sky',
    desc: 'Morning and evening golden hour and blue hour times for photography at any location, date and UTC offset.',
    keywords: ['golden hour', 'blue hour', 'magic hour', 'photography light', 'sunset photo time', 'best light'],
    inputs: solarInputs,
    compute({ date, lat, lon, off }) {
      const o = parseOffset(off), j = dateToJdn(parseDate(date));
      const ev = (alt, rising) => sunEvent(j, lat, lon, alt, rising);
      const win = (a, b) => {
        if (typeof a !== 'number' && typeof b !== 'number') return a === 'down' ? 'Sun does not reach this light today' : a === b ? 'Sun stays above — no such light today' : 'Lasts all day';
        return `${sunTime(a, o)} – ${sunTime(b, o)}`;
      };
      // Golden hour: sun between −4° and +6°; blue hour: between −6° and −4°.
      const up6 = ev(6, true), dn6 = ev(6, false), up4 = ev(-4, true), dn4 = ev(-4, false), up6b = ev(-6, true), dn6b = ev(-6, false);
      const high = up6 === 'down';
      return [
        { label: 'Morning golden hour', value: high ? win(up4, dn4) : win(up4, up6) },
        { label: 'Evening golden hour', value: high ? 'Sun stays below 6° — golden light all day (see morning)' : win(dn6, dn4) },
        { label: 'Morning blue hour', value: win(up6b, up4) },
        { label: 'Evening blue hour', value: win(dn4, dn6b) },
        { label: 'Sunrise / sunset', value: `${sunTime(ev(-0.833, true), o)} / ${sunTime(ev(-0.833, false), o)}` },
      ];
    },
    formula: 'Golden hour: solar elevation between −4° and +6°. Blue hour: between −6° and −4°. Times from the NOAA solar position equations.',
    note: 'Definitions vary between photographers; local terrain and weather change the light.',
  },
  {
    id: 'easter-date-calculator', name: 'Easter date calculator', type: 'calc', group: 'Sun, moon and sky',
    desc: 'Western (Catholic/Protestant) and Orthodox Easter Sunday for any year, with Good Friday, Ash Wednesday and Pentecost.',
    keywords: ['easter date', 'easter sunday', 'good friday', 'orthodox easter', 'computus', 'ash wednesday', 'pentecost', 'lent'],
    inputs: [{ id: 'y', label: 'Year', type: 'int', value: 2026, min: 1583, max: 9999 }],
    compute({ y }) {
      const w = utc(y, ...easterGregorian(y));
      const o = jdnToDate(julToJdn(y, ...easterJulian(y)));
      const rel = [['Ash Wednesday', -46], ['Palm Sunday', -7], ['Maundy Thursday', -3], ['Good Friday', -2], ['Easter Sunday', 0], ['Easter Monday', 1], ['Ascension Day', 39], ['Pentecost', 49]];
      return {
        rows: [
          { label: 'Western Easter Sunday', value: longDate(w) },
          { label: 'Orthodox Easter Sunday', value: longDate(o) },
          { label: 'Good Friday (Western)', value: longDate(addDays(w, -2)) },
        ],
        table: { head: ['Day', 'Western', 'Orthodox'], rows: rel.map(([n, k]) => [n, shortDate(addDays(w, k)), shortDate(addDays(o, k))]) },
      };
    },
    formula: 'Western: anonymous Gregorian algorithm (Meeus/Jones/Butcher). Orthodox: Julian computus (Meeus), converted to the Gregorian calendar.',
  },

  // ===== Timers =====
  {
    id: 'stopwatch', name: 'Stopwatch', type: 'custom', group: 'Timers and stopwatches', keepAwake: true,
    desc: 'Online stopwatch with lap and split times, accurate to the hundredth of a second.',
    keywords: ['stopwatch', 'online stopwatch', 'lap timer', 'split timer', 'chronometer', 'timer', 'running timer'],
    render(root, { h, copy }) {
      const c = makeClock();
      let laps = [];
      const big = h('div', { class: 'big mono', role: 'timer' }, fmtElapsed(0));
      const startBtn = h('button', { class: 'btn primary', type: 'button', onclick: toggle }, 'Start');
      const lapBtn = h('button', { class: 'btn', type: 'button', onclick: lap }, 'Lap');
      const tbody = h('tbody');
      const table = h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Lap'), h('th', {}, 'Lap time'), h('th', {}, 'Total'))), tbody));
      function toggle() {
        if (c.running) { c.pause(); startBtn.textContent = 'Resume'; } else { c.start(); startBtn.textContent = 'Stop'; }
      }
      function lap() {
        const t = c.elapsed();
        if (!t) return;
        laps.push(t);
        renderLaps();
      }
      function renderLaps() {
        const deltas = laps.map((t, i) => t - (laps[i - 1] || 0));
        const best = Math.min(...deltas), worst = Math.max(...deltas);
        tbody.replaceChildren(...laps.map((t, i) => i).reverse().map((i) => h('tr', {},
          h('td', {}, String(i + 1)),
          h('td', { class: laps.length > 2 && deltas[i] === best ? 'mono good' : laps.length > 2 && deltas[i] === worst ? 'mono bad' : 'mono' }, fmtElapsed(deltas[i])),
          h('td', { class: 'mono' }, fmtElapsed(laps[i])))));
      }
      function reset() {
        c.reset();
        laps = [];
        startBtn.textContent = 'Start';
        tbody.replaceChildren();
        big.textContent = fmtElapsed(0);
      }
      const onKey = (e) => {
        if (e.target.closest?.('input, textarea, select, button')) return;
        if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.key === 'l' || e.key === 'L') lap();
      };
      root.append(
        h('div', { class: 'card' }, big),
        h('div', { class: 'toolbar' }, startBtn, lapBtn, h('button', { class: 'btn', type: 'button', onclick: reset }, 'Reset'),
          h('button', { class: 'btn', type: 'button', onclick: () => copy(laps.map((t, i) => `Lap ${i + 1}\t${fmtElapsed(t - (laps[i - 1] || 0))}\t${fmtElapsed(t)}`).join('\n')) }, 'Copy laps')),
        h('p', { class: 'muted' }, 'Keyboard: Space = start/stop, L = lap'),
        table,
      );
      document.addEventListener('keydown', onKey);
      const id = setInterval(() => { big.textContent = fmtElapsed(c.elapsed()); }, 31);
      return () => { clearInterval(id); document.removeEventListener('keydown', onKey); };
    },
  },
  {
    id: 'countdown-timer', name: 'Countdown timer', type: 'custom', group: 'Timers and stopwatches', keepAwake: true,
    desc: 'Set hours, minutes and seconds and count down with an optional beep when time is up.',
    keywords: ['countdown timer', 'timer', 'online timer', 'kitchen timer', 'alarm timer', 'set timer', '5 minute timer', '10 minute timer'],
    render: phaseTimer({
      fields: [['h', 'Hours', 0, 0, 99], ['m', 'Minutes', 5, 0, 59], ['s', 'Seconds', 0, 0, 59]],
      plan: ({ h, m, s }) => [{ label: 'Countdown', ms: (h * 3600 + m * 60 + s) * 1000 }].filter((p) => p.ms > 0),
    }),
  },
  {
    id: 'pomodoro-timer', name: 'Pomodoro timer', type: 'custom', group: 'Timers and stopwatches', keepAwake: true,
    desc: 'Focus timer using the Pomodoro technique: 25-minute work sessions with short and long breaks, repeating automatically.',
    keywords: ['pomodoro', 'focus timer', 'study timer', 'productivity timer', 'tomato timer', '25 minute timer', 'work break timer'],
    render: phaseTimer({
      fields: [['work', 'Focus (min)', 25, 1, 180], ['short', 'Short break (min)', 5, 0, 60], ['long', 'Long break (min)', 15, 0, 120], ['every', 'Sessions before long break', 4, 1, 12]],
      plan: pomodoroPhases,
      loop: true,
    }),
  },
  {
    id: 'interval-timer', name: 'Interval timer', type: 'custom', group: 'Timers and stopwatches', keepAwake: true,
    desc: 'HIIT and Tabata workout timer with warm-up, work and rest intervals for a set number of rounds, with beeps.',
    keywords: ['interval timer', 'hiit timer', 'tabata timer', 'workout timer', 'exercise timer', 'circuit timer', 'emom'],
    render: phaseTimer({
      fields: [['prep', 'Get ready (s)', 10, 0, 600], ['work', 'Work (s)', 20, 1, 3600], ['rest', 'Rest (s)', 10, 0, 3600], ['rounds', 'Rounds', 8, 1, 100]],
      plan: intervalPhases,
    }),
  },
  {
    id: 'visual-timer', name: 'Visual timer', type: 'custom', group: 'Timers and stopwatches', keepAwake: true,
    desc: 'A shrinking red disc shows the time left at a glance — great for classrooms, kids and presentations.',
    keywords: ['visual timer', 'time timer', 'classroom timer', 'kids timer', 'pie timer', 'presentation timer', 'red disc timer'],
    render: phaseTimer({
      fields: [['m', 'Minutes', 10, 0, 600], ['s', 'Seconds', 0, 0, 59]],
      plan: ({ m, s }) => [{ label: 'Time left', ms: (m * 60 + s) * 1000 }].filter((p) => p.ms > 0),
      dial: true,
    }),
  },
];
