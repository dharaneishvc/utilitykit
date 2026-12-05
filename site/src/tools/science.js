import { fail, round } from '../core/kit.js';
import { solver, humanDuration, C, G, G0, R } from '../lib/physics-core.js';
import { BODIES } from '../lib/science-planets.js';
import { CPCB, CPCB_CATS, EPA, EPA_CATS, subIndex, category } from '../lib/science-aqi.js';
import { degreeLengths, waveDispersion, synodicPeriod, siderealPeriod, zToBeta, betaToZ, clockMinutes, clockText, minutesText } from '../lib/science-geo.js';

const pos = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, gt: 0, ...extra });
const num = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, ...extra });
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const r4 = (x) => +x.toPrecision(6);
const tempIn = (value = 30) => num('t', 'Air temperature', '°C', value, { min: -90, max: 60 });
const rhIn = (value = 60) => num('rh', 'Relative humidity', '%', value, { gt: 0, max: 100 });
const latIn = (id, label, value) => num(id, label, '°', value, { min: -90, max: 90 });
const lonIn = (id, label, value) => num(id, label, '°', value, { min: -180, max: 180 });
const speedOfSound = (t) => 331.3 * Math.sqrt(1 + t / 273.15);

// Magnus formula coefficients over water (Alduchov & Eskridge / WMO): b = 17.62, c = 243.12 °C.
const MB = 17.62;
const MC = 243.12;
const magnus = (t) => (MB * t) / (MC + t);

const cToF = (c) => (c * 9) / 5 + 32;
const fToC = (f) => ((f - 32) * 5) / 9;

/** NWS heat index (Rothfusz regression with adjustments). T in °F, RH in %. Returns °F. */
export function heatIndexF(T, RH) {
  const simple = 0.5 * (T + 61 + (T - 68) * 1.2 + RH * 0.094);
  if ((simple + T) / 2 < 80) return simple;
  let hi = -42.379 + 2.04901523 * T + 10.14333127 * RH - 0.22475541 * T * RH - 0.00683783 * T * T
    - 0.05481717 * RH * RH + 0.00122874 * T * T * RH + 0.00085282 * T * RH * RH - 0.00000199 * T * T * RH * RH;
  if (RH < 13 && T >= 80 && T <= 112) hi -= ((13 - RH) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
  else if (RH > 85 && T >= 80 && T <= 87) hi += ((RH - 85) / 10) * ((87 - T) / 5);
  return hi;
}

const heatCategory = (f) => (f < 80 ? 'No heat stress' : f < 90 ? 'Caution' : f < 103 ? 'Extreme caution' : f < 125 ? 'Danger' : 'Extreme danger');

/** Environment Canada / NWS wind chill (°C, km/h). */
export const windChill = (t, v) => 13.12 + 0.6215 * t - 11.37 * v ** 0.16 + 0.3965 * t * v ** 0.16;

const BEAUFORT = [
  [0, 'Calm', '< 1', 'Smoke rises vertically; sea like a mirror'],
  [1, 'Light air', '1–5', 'Smoke drift shows wind direction; ripples'],
  [6, 'Light breeze', '6–11', 'Wind felt on face; leaves rustle'],
  [12, 'Gentle breeze', '12–19', 'Leaves and twigs in constant motion'],
  [20, 'Moderate breeze', '20–28', 'Raises dust and loose paper; small branches move'],
  [29, 'Fresh breeze', '29–38', 'Small trees sway; crested wavelets on lakes'],
  [39, 'Strong breeze', '39–49', 'Large branches move; umbrellas hard to use'],
  [50, 'Near gale', '50–61', 'Whole trees move; walking against wind is hard'],
  [62, 'Gale', '62–74', 'Twigs break off trees'],
  [75, 'Strong gale', '75–88', 'Slight structural damage (roof tiles)'],
  [89, 'Storm', '89–102', 'Trees uprooted; considerable damage'],
  [103, 'Violent storm', '103–117', 'Widespread damage'],
  [118, 'Hurricane force', '≥ 118', 'Devastation'],
];

const R_EARTH = 6371.0088; // IUGG mean Earth radius, km

function geo({ lat1, lon1, lat2, lon2 }) {
  const [p1, p2, dl] = [rad(lat1), rad(lat2), rad(lon2 - lon1)];
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const d = 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
  const brg = (x1, y1, x2, dλ) => (deg(Math.atan2(Math.sin(dλ) * Math.cos(x2), Math.cos(x1) * Math.sin(x2) - Math.sin(x1) * Math.cos(x2) * Math.cos(dλ))) + 360) % 360;
  const initial = brg(p1, 0, p2, dl);
  const final = (brg(p2, 0, p1, -dl) + 180) % 360;
  const bx = Math.cos(p2) * Math.cos(dl);
  const by = Math.cos(p2) * Math.sin(dl);
  const midLat = deg(Math.atan2(Math.sin(p1) + Math.sin(p2), Math.hypot(Math.cos(p1) + bx, by)));
  const midLon = ((lon1 + deg(Math.atan2(by, Math.cos(p1) + bx)) + 540) % 360) - 180;
  return { d, initial, final, midLat, midLon };
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (b) => POINTS[Math.round(b / 22.5) % 16];

function toDms(x, axis) {
  const h = axis === 'lat' ? (x >= 0 ? 'N' : 'S') : (x >= 0 ? 'E' : 'W');
  let s = Math.round(Math.abs(x) * 360000) / 100;
  const d = Math.floor(s / 3600);
  s -= d * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  return `${d}° ${m}′ ${s.toFixed(2)}″ ${h}`;
}

const LIGHT_UNITS = { km: 1e3, mi: 1609.344, au: 149597870700, ly: 9460730472580800, pc: (648000 / Math.PI) * 149597870700 };

export default [
  // ---------- Weather math ----------
  {
    id: 'dew-point', name: 'Dew point calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Dew point temperature from air temperature and relative humidity (Magnus formula).',
    keywords: ['dew point', 'dewpoint', 'condensation', 'humidity', 'ososank', 'muggy', 'comfort'],
    inputs: [tempIn(30), rhIn(60)],
    compute({ t, rh }) {
      const g = Math.log(rh / 100) + magnus(t);
      const td = (MC * g) / (MB - g);
      const feel = td < 10 ? 'Dry / comfortable' : td < 16 ? 'Comfortable' : td < 18 ? 'Slightly humid' : td < 21 ? 'Humid' : td < 24 ? 'Very humid, oppressive' : 'Extremely oppressive';
      return [
        { label: 'Dew point', value: td, unit: '°C', fmt: 1 },
        { label: 'Dew point', value: cToF(td), unit: '°F', fmt: 1 },
        { label: 'Comfort', value: feel },
        { label: 'Dew-point depression', value: t - td, unit: '°C', fmt: 1 },
      ];
    },
    formula: 'γ = ln(RH/100) + bT/(c + T),  Td = c·γ / (b − γ),  b = 17.62, c = 243.12 °C',
    note: 'Magnus approximation, accurate to about ±0.1 °C for −40 to 50 °C.',
  },
  {
    id: 'relative-humidity', name: 'Relative humidity calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Relative humidity from air temperature and dew point (Magnus formula).',
    keywords: ['relative humidity', 'rh', 'humidity from dew point', 'aardrata', 'moisture'],
    inputs: [tempIn(30), num('td', 'Dew point', '°C', 21.4, { min: -90, max: 60 })],
    compute({ t, td }) {
      if (td > t) fail('Dew point cannot be higher than the air temperature');
      const rh = 100 * Math.exp(magnus(td) - magnus(t));
      const es = 6.112 * Math.exp(magnus(t));
      return [
        { label: 'Relative humidity', value: rh, fmt: 'pct' },
        { label: 'Saturation vapour pressure', value: es, unit: 'hPa' },
        { label: 'Actual vapour pressure', value: (es * rh) / 100, unit: 'hPa' },
      ];
    },
    formula: 'RH = 100·exp(b·Td/(c + Td) − b·T/(c + T)),  e_s = 6.112·exp(bT/(c + T)) hPa',
  },
  {
    id: 'heat-index', name: 'Heat index calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'How hot it feels from temperature and humidity using the US NWS heat-index formula, with danger level.',
    keywords: ['heat index', 'feels like', 'humidex', 'apparent temperature', 'heat stroke', 'garmi', 'loo'],
    inputs: [
      { id: 'unit', label: 'Unit', type: 'select', value: 'c', options: [['c', '°C'], ['f', '°F']] },
      num('t', 'Air temperature', '', 35, { min: -100, max: 200 }),
      rhIn(60),
    ],
    compute({ unit, t, rh }) {
      const f = unit === 'c' ? cToF(t) : t;
      if (f > 150) fail('Temperature is outside the range of the heat-index formula');
      const hi = heatIndexF(f, rh);
      return [
        { label: 'Heat index', value: fToC(hi), unit: '°C', fmt: 1 },
        { label: 'Heat index', value: hi, unit: '°F', fmt: 1 },
        { label: 'Risk level', value: heatCategory(hi) },
      ];
    },
    formula: 'NWS: simple Steadman form below 80 °F, otherwise Rothfusz regression\nHI = −42.379 + 2.049T + 10.143RH − 0.2248T·RH − … with low/high humidity adjustments (T in °F).',
    note: 'Valid in shade with light wind; direct sunlight can add up to 8 °C (15 °F).',
  },
  {
    id: 'wind-chill', name: 'Wind chill calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Wind chill temperature from air temperature and wind speed (NWS / Environment Canada formula).',
    keywords: ['wind chill', 'windchill', 'feels like cold', 'frostbite', 'cold weather', 'thand'],
    inputs: [num('t', 'Air temperature', '°C', -5, { min: -90, max: 60 }), num('v', 'Wind speed', 'km/h', 30, { min: 0, max: 400 })],
    compute({ t, v }) {
      const valid = t <= 10 && v > 4.8;
      const wc = valid ? windChill(t, v) : t;
      return [
        { label: 'Wind chill', value: wc, unit: '°C', fmt: 1 },
        { label: 'Wind chill', value: cToF(wc), unit: '°F', fmt: 1 },
        { label: 'Frostbite risk', value: wc > -10 ? 'Low' : wc > -28 ? 'Moderate (skin can freeze with long exposure)' : wc > -40 ? 'High (exposed skin freezes in 10–30 min)' : 'Very high (minutes)' },
        valid ? null : { label: 'Note', value: 'Wind chill is defined only at ≤ 10 °C and wind > 4.8 km/h; shown as air temperature' },
      ];
    },
    formula: 'WC = 13.12 + 0.6215T − 11.37V^0.16 + 0.3965T·V^0.16  (T in °C, V in km/h at 10 m)',
  },
  {
    id: 'feels-like-temperature', name: 'Feels-like temperature calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Apparent temperature combining heat index in hot humid air and wind chill in cold windy air.',
    keywords: ['feels like', 'real feel', 'apparent temperature', 'heat index', 'wind chill', 'mausam'],
    inputs: [tempIn(32), rhIn(70), num('v', 'Wind speed', 'km/h', 10, { min: 0, max: 400 })],
    compute({ t, rh, v }) {
      let fl = t;
      let how = 'Air temperature (no adjustment needed)';
      if (t <= 10 && v > 4.8) { fl = windChill(t, v); how = 'Wind chill'; }
      else if (cToF(t) >= 80) { fl = fToC(heatIndexF(cToF(t), rh)); how = 'Heat index'; }
      return [
        { label: 'Feels like', value: fl, unit: '°C', fmt: 1 },
        { label: 'Feels like', value: cToF(fl), unit: '°F', fmt: 1 },
        { label: 'Method', value: how },
      ];
    },
    formula: 'T ≤ 10 °C and wind > 4.8 km/h → wind chill; T ≥ 26.7 °C (80 °F) → NWS heat index; otherwise the air temperature.',
    note: 'Same approach as the US National Weather Service apparent temperature.',
  },
  {
    id: 'lightning-distance', name: 'Lightning distance calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'How far away lightning struck from the seconds between the flash and the thunder.',
    keywords: ['lightning distance', 'thunder', 'flash to bang', 'storm distance', 'bijli', 'thunderstorm'],
    inputs: [num('s', 'Seconds between flash and thunder', 's', 9, { min: 0, max: 600 }), num('t', 'Air temperature', '°C', 25, { min: -60, max: 60 })],
    compute({ s, t }) {
      const d = (s * speedOfSound(t)) / 1000;
      return [
        { label: 'Distance', value: d, unit: 'km', fmt: 2 },
        { label: 'Distance', value: d / 1.609344, unit: 'miles', fmt: 2 },
        { label: 'Safety', value: s <= 30 ? 'Within ~10 km: go indoors now (30/30 rule)' : 'Storm is distant, but keep watching' },
      ];
    },
    formula: 'distance = time × speed of sound (331.3·√(1 + T/273.15) m/s) ≈ 3 s per km',
    note: 'Wait 30 minutes after the last thunder before going back outside.',
  },
  {
    id: 'beaufort-scale', name: 'Beaufort wind scale', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Beaufort force number and description for any wind speed in km/h, m/s, knots or mph.',
    keywords: ['beaufort', 'wind force', 'wind scale', 'gale', 'storm', 'knots', 'hawa'],
    inputs: [
      num('v', 'Wind speed', '', 40, { min: 0, max: 1000 }),
      { id: 'unit', label: 'Unit', type: 'select', value: '1', options: [['1', 'km/h'], ['3.6', 'm/s'], ['1.852', 'knots'], ['1.609344', 'mph']] },
    ],
    compute({ v, unit }) {
      const kmh = Math.round(v * +unit);
      const b = BEAUFORT.reduce((acc, row, i) => (kmh >= row[0] ? i : acc), 0);
      return {
        rows: [
          { label: 'Beaufort force', value: b, fmt: 'int' },
          { label: 'Description', value: BEAUFORT[b][1] },
          { label: 'On land', value: BEAUFORT[b][3] },
          { label: 'Speed', value: v * +unit, unit: 'km/h' },
        ],
        table: { head: ['Force', 'Description', 'km/h', 'Effects'], rows: BEAUFORT.map((r, i) => [i, r[1], r[2], r[3]]) },
      };
    },
    formula: 'Speed rounded to the nearest km/h and matched to WMO Beaufort ranges.',
  },
  {
    id: 'richter-energy', name: 'Richter magnitude and energy calculator', type: 'calc', group: 'Seismology and ocean waves',
    desc: 'Energy released by an earthquake from its magnitude (or magnitude from energy), with TNT equivalent.',
    keywords: ['richter', 'earthquake', 'magnitude', 'seismic energy', 'bhukamp', 'moment magnitude', 'tnt'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'm', options: [['m', 'Energy from magnitude'], ['e', 'Magnitude from energy']] },
      num('m', 'Magnitude', '', 6, { min: -3, max: 10 }),
      pos('e', 'Energy', 'J', 6.3e13),
      num('m2', 'Compare with magnitude (optional)', '', 5, { optional: true, min: -3, max: 10 }),
    ],
    compute({ mode, m, e, m2 }) {
      const M = mode === 'm' ? m : (Math.log10(e) - 4.8) / 1.5;
      const E = 10 ** (1.5 * M + 4.8);
      return [
        mode === 'm' ? { label: 'Energy released', value: E, unit: 'J', fmt: 'sci' } : { label: 'Magnitude', value: M, fmt: 2 },
        { label: 'TNT equivalent', value: E / 4.184e9, unit: 'tonnes' },
        mode === 'e' ? { label: 'Energy', value: E, unit: 'J', fmt: 'sci' } : null,
        m2 != null ? { label: `Energy ratio vs M${m2}`, value: 10 ** (1.5 * (M - m2)), unit: '×' } : null,
        m2 != null ? { label: `Ground amplitude ratio vs M${m2}`, value: 10 ** (M - m2), unit: '×' } : null,
      ];
    },
    formula: 'log₁₀E = 1.5·M + 4.8 (E in joules, Gutenberg–Richter)\nEach whole magnitude step ≈ 31.6× energy and 10× amplitude.',
    note: '1 tonne TNT = 4.184 GJ. Magnitude scales are approximations of radiated seismic energy.',
  },

  // ---------- Location math ----------
  {
    id: 'haversine-distance', name: 'Latitude/longitude distance calculator', type: 'calc', group: 'Maps and coordinates',
    desc: 'Great-circle distance between two GPS coordinates using the haversine formula, with initial bearing.',
    keywords: ['haversine', 'distance between coordinates', 'lat long distance', 'gps distance', 'great circle', 'as the crow flies'],
    inputs: [latIn('lat1', 'Latitude 1', 28.6139), lonIn('lon1', 'Longitude 1', 77.209), latIn('lat2', 'Latitude 2', 19.076), lonIn('lon2', 'Longitude 2', 72.8777)],
    compute(v) {
      const { d, initial } = geo(v);
      return [
        { label: 'Distance', value: d, unit: 'km', fmt: 2 },
        { label: 'Distance', value: d / 1.609344, unit: 'miles', fmt: 2 },
        { label: 'Distance', value: d / 1.852, unit: 'nautical miles', fmt: 2 },
        { label: 'Initial bearing', value: initial, unit: `° (${compass(initial)})`, fmt: 1 },
      ];
    },
    formula: 'a = sin²(Δφ/2) + cosφ₁·cosφ₂·sin²(Δλ/2),  d = 2R·asin(√a),  R = 6371.0088 km',
    note: 'Spherical Earth: within about 0.5% of the true ellipsoidal distance. Default: New Delhi → Mumbai.',
  },
  {
    id: 'bearing-calculator', name: 'Bearing calculator', type: 'calc', group: 'Maps and coordinates',
    desc: 'Initial and final compass bearing between two coordinates, plus the great-circle midpoint.',
    keywords: ['bearing', 'azimuth', 'heading', 'compass direction', 'qibla direction', 'disha', 'midpoint'],
    inputs: [latIn('lat1', 'From latitude', 13.0827), lonIn('lon1', 'From longitude', 80.2707), latIn('lat2', 'To latitude', 21.4225), lonIn('lon2', 'To longitude', 39.8262)],
    compute(v) {
      if (v.lat1 === v.lat2 && v.lon1 === v.lon2) fail('The two points are the same');
      const g = geo(v);
      return [
        { label: 'Initial bearing', value: g.initial, unit: '°', fmt: 2 },
        { label: 'Compass direction', value: compass(g.initial) },
        { label: 'Final bearing', value: g.final, unit: '°', fmt: 2 },
        { label: 'Midpoint', value: `${g.midLat.toFixed(5)}, ${g.midLon.toFixed(5)}` },
        { label: 'Distance', value: g.d, unit: 'km', fmt: 2 },
      ];
    },
    formula: 'θ = atan2(sinΔλ·cosφ₂, cosφ₁·sinφ₂ − sinφ₁·cosφ₂·cosΔλ), measured clockwise from true north',
    note: 'True (not magnetic) north. Default: Chennai → Makkah.',
  },
  {
    id: 'dms-decimal', name: 'DMS ↔ decimal degrees converter', type: 'calc', group: 'Maps and coordinates',
    desc: 'Convert coordinates between decimal degrees and degrees-minutes-seconds (e.g. 28° 36′ 50″ N).',
    keywords: ['dms', 'decimal degrees', 'degrees minutes seconds', 'coordinates', 'gps format', 'latitude', 'longitude'],
    inputs: [
      { id: 'q', label: 'Coordinate (decimal or DMS)', type: 'text', value: '28° 36′ 50″ N', required: true, maxLength: 60, placeholder: '28.6139 or 28° 36′ 50″ N' },
      { id: 'axis', label: 'Type', type: 'select', value: 'lat', options: [['lat', 'Latitude'], ['lon', 'Longitude']] },
    ],
    compute({ q, axis }) {
      const s = q.trim().toUpperCase().replace(/[−–]/g, '-');
      const hemis = s.match(/[NSEW]/g) || [];
      if (/[^0-9NSEW.,\s°º'′"″:-]/.test(s) || hemis.length > 1) fail('Use a format like 28.6139, -77.2, 28° 36′ 50″ N or 28 36 50 N');
      const hemi = hemis[0];
      const nums = s.match(/\d+(?:\.\d+)?/g) || [];
      if (!nums.length || nums.length > 3) fail('Enter degrees, and optionally minutes and seconds');
      const [d, m = 0, sec = 0] = nums.map(Number);
      if (m >= 60 || sec >= 60) fail('Minutes and seconds must be less than 60');
      if (nums.length > 1 && nums.slice(0, -1).some((n) => n.includes('.'))) fail('Only the last part (degrees, minutes or seconds) may have decimals');
      const ax = hemi ? (hemi === 'N' || hemi === 'S' ? 'lat' : 'lon') : axis;
      const neg = s.startsWith('-') || hemi === 'S' || hemi === 'W';
      const x = (neg ? -1 : 1) * (d + m / 60 + sec / 3600);
      if (Math.abs(x) > (ax === 'lat' ? 90 : 180)) fail(ax === 'lat' ? 'Latitude must be within ±90°' : 'Longitude must be within ±180°');
      const am = Math.abs(x);
      return [
        { label: 'Decimal degrees', value: x, fmt: 6 },
        { label: 'Degrees minutes seconds', value: toDms(x, ax) },
        { label: 'Degrees decimal minutes', value: `${Math.floor(am)}° ${((am - Math.floor(am)) * 60).toFixed(4)}′ ${ax === 'lat' ? (x >= 0 ? 'N' : 'S') : (x >= 0 ? 'E' : 'W')}` },
      ];
    },
    formula: 'decimal = degrees + minutes/60 + seconds/3600 (negative for S and W)',
  },
  {
    id: 'map-scale', name: 'Map scale calculator', type: 'calc', group: 'Maps and coordinates',
    desc: 'Convert between map distance and real ground distance for a map scale such as 1:50,000.',
    keywords: ['map scale', 'scale distance', 'toposheet', '1:50000', 'representative fraction', 'naksha', 'survey of india'],
    inputs: [
      pos('n', 'Scale 1 :', '', 50000),
      { id: 'mode', label: 'Convert', type: 'select', value: 'map', options: [['map', 'Map distance (cm) → ground'], ['ground', 'Ground distance (km) → map']] },
      pos('x', 'Distance', 'cm or km', 4),
    ],
    compute({ n, mode, x }) {
      const groundM = mode === 'map' ? (x / 100) * n : x * 1000;
      const mapCm = (groundM * 100) / n;
      return [
        mode === 'map' ? { label: 'Ground distance', value: groundM / 1000, unit: 'km' } : { label: 'Map distance', value: mapCm, unit: 'cm' },
        mode === 'map' ? { label: 'Ground distance', value: groundM, unit: 'm' } : { label: 'Map distance', value: mapCm / 2.54, unit: 'in' },
        { label: '1 cm on the map equals', value: n / 100, unit: 'm' },
        { label: '1 km on the ground equals', value: 100000 / n, unit: 'cm on map' },
      ];
    },
    formula: 'ground = map distance × scale denominator',
  },
  {
    id: 'horizon-distance', name: 'Horizon distance calculator', type: 'calc', group: 'Maps and coordinates',
    desc: 'How far you can see to the horizon from a given eye height, and how far apart two heights can see each other.',
    keywords: ['horizon distance', 'line of sight', 'how far can i see', 'curvature', 'kshitij', 'visibility', 'antenna range'],
    inputs: [num('h', 'Eye height', 'm', 1.7, { min: 0, max: 1e6 }), num('h2', 'Target height (optional)', 'm', '', { optional: true, min: 0, max: 1e6 })],
    compute({ h, h2 }) {
      const geom = (x) => Math.sqrt(2 * R_EARTH * (x / 1000) + (x / 1000) ** 2);
      const refr = (x) => Math.sqrt(2 * ((7 / 6) * R_EARTH) * (x / 1000));
      return [
        { label: 'Distance to horizon (with refraction)', value: refr(h), unit: 'km', fmt: 2 },
        { label: 'Geometric distance (no refraction)', value: geom(h), unit: 'km', fmt: 2 },
        h2 != null ? { label: 'Max distance to see the target (with refraction)', value: refr(h) + refr(h2), unit: 'km', fmt: 2 } : null,
        { label: 'Horizon dip angle', value: deg(Math.acos(R_EARTH / (R_EARTH + h / 1000))), unit: '°', fmt: 3 },
      ];
    },
    formula: 'Geometric: d = √(2Rh + h²);  with standard refraction (k ≈ 0.14): d ≈ √(2·(7/6)R·h) ≈ 3.86·√h(m) km',
    note: 'Assumes a smooth sphere and standard atmosphere; terrain and weather change real visibility.',
  },
  {
    id: 'boiling-point-altitude', name: 'Boiling point at altitude calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Boiling point of water at any altitude from standard atmospheric pressure (for cooking at high altitude).',
    keywords: ['boiling point', 'altitude', 'high altitude cooking', 'pressure cooker', 'hill station', 'ubalne ka bindu', 'elevation'],
    inputs: [num('alt', 'Altitude above sea level', 'm', 2000, { min: -500, max: 11000 })],
    compute({ alt }) {
      const p = 101325 * (1 - 2.25577e-5 * alt) ** 5.25588;
      const antoine = 1730.63 / (8.07131 - Math.log10(p / 133.322368)) - 233.426;
      const cc = 1 / (1 / 373.15 - (R * Math.log(p / 101325)) / 40660) - 273.15;
      return [
        { label: 'Boiling point of water', value: antoine, unit: '°C', fmt: 1 },
        { label: 'Boiling point', value: cToF(antoine), unit: '°F', fmt: 1 },
        { label: 'Air pressure', value: p / 1000, unit: 'kPa' },
        { label: 'Air pressure', value: (p / 101325) * 100, unit: '% of sea level', fmt: 1 },
        { label: 'Clausius–Clapeyron estimate', value: cc, unit: '°C', fmt: 1 },
      ];
    },
    formula: 'ISA: P = 101 325·(1 − 2.25577×10⁻⁵·h)^5.25588 Pa\nAntoine (water): T = 1730.63 / (8.07131 − log₁₀P_mmHg) − 233.426 °C\nClausius–Clapeyron: 1/T = 1/373.15 − R·ln(P/P₀)/ΔH_vap, ΔH_vap = 40.66 kJ/mol',
    note: 'Approximation using the standard atmosphere; actual pressure varies with weather by a few percent.',
  },

  // ---------- Space ----------
  {
    id: 'age-weight-on-planets', name: 'Age and weight on other planets', type: 'calc', group: 'Solar system and orbits',
    desc: 'Your age in each planet’s years, scale reading and gravitational force on every planet and the Moon, or on one selected body.',
    keywords: ['age on mars', 'planet age', 'weight on planets', 'space age', 'jupiter years', 'grah', 'kids science' , 'Weight on other planets', 'planet weight', 'weight on mars', 'weight on moon', 'gravity', 'jupiter', 'vajan'],
    inputs: [
      pos('age', 'Your age', 'Earth years', 25, { max: 200 }),
      pos('kg', 'Your weight on Earth', 'kg', 60, { max: 1000 }),
      { id: 'mode', label: 'Show', type: 'select', value: 'all', options: [['all', 'All bodies'], ['one', 'One body']] },
      { id: 'body', label: 'Body', type: 'select', value: 'mars', options: BODIES.map((b) => [b.id, b.name]) },
    ],
    compute({ age, kg, mode, body }) {
      const rows = BODIES.map((b) => [b.name, b.year ? r4(age / b.year) : '—', r4((kg * b.g) / G0), r4(kg * b.g)]);
      if (mode === 'one') {
        const selected = BODIES.find((b) => b.id === body);
        const result = [
          selected.year && { label: `Age on ${selected.name}`, value: age / selected.year, unit: `${selected.name} years`, fmt: 2 },
          { label: `Scale reading on ${selected.name}`, value: (kg * selected.g) / G0, unit: 'kg', fmt: 2 },
          { label: `Weight force on ${selected.name}`, value: kg * selected.g, unit: 'N', fmt: 2 },
          { label: 'Surface gravity', value: selected.g, unit: 'm/s²' },
        ].filter(Boolean);
        return result;
      }
      const mars = BODIES.find((b) => b.id === 'mars');
      const jup = BODIES.find((b) => b.id === 'jupiter');
      return {
        rows: [
          { label: 'Age on Mars', value: age / mars.year, unit: 'Mars years', fmt: 2 },
          { label: 'Weight on Mars', value: (kg * mars.g) / G0, unit: 'kg', fmt: 1 },
          { label: 'Age on Jupiter', value: age / jup.year, unit: 'Jupiter years', fmt: 2 },
          { label: 'Weight on Jupiter', value: (kg * jup.g) / G0, unit: 'kg', fmt: 1 },
        ],
        table: { head: ['Body', 'Your age (local years)', 'Scale reading (kg)', 'Weight force (N)'], rows },
      };
    },
    formula: 'age = Earth age ÷ orbital period (Earth years); scale reading = Earth mass × g_body / 9.80665; weight force = Earth mass × g_body (N)',
    note: 'Orbital periods and surface gravity from NASA planetary fact sheets. The Moon and Sun have no "year" in this sense.',
  },
  {
    id: 'light-travel-time', name: 'Light travel time calculator', type: 'calc', group: 'Observational astronomy',
    desc: 'How long light (or a radio signal) takes to travel a distance in km, miles, AU, light-years or parsecs.',
    keywords: ['light travel time', 'speed of light', 'light year', 'signal delay', 'au', 'parsec', 'prakash'],
    inputs: [
      pos('d', 'Distance', '', 1),
      { id: 'unit', label: 'Unit', type: 'select', value: 'au', options: [['km', 'Kilometres'], ['mi', 'Miles'], ['au', 'Astronomical units (AU)'], ['ly', 'Light-years'], ['pc', 'Parsecs']] },
    ],
    compute({ d, unit }) {
      const m = d * LIGHT_UNITS[unit];
      const s = m / C;
      return {
        rows: [
          { label: 'Light travel time', value: humanDuration(s) },
          { label: 'Seconds', value: s, unit: 's' },
          { label: 'Distance', value: m / 1000, unit: 'km' },
          { label: 'Distance', value: m / LIGHT_UNITS.ly, unit: 'light-years' },
        ],
        table: {
          head: ['Reference', 'Light time'],
          rows: [['Earth → Moon (384 400 km)', humanDuration(384400e3 / C)], ['Sun → Earth (1 AU)', humanDuration(149597870700 / C)], ['Sun → Neptune (30.07 AU)', humanDuration((30.07 * 149597870700) / C)], ['Sun → Proxima Centauri (4.2465 ly)', '4.2465 years']],
        },
      };
    },
    formula: 't = d / c,  c = 299 792 458 m/s; 1 AU = 149 597 870 700 m; 1 ly = 9.4607304725808 × 10¹⁵ m; 1 pc = 648 000/π AU',
  },
  solver({
    id: 'star-magnitude', name: 'Star magnitude and distance calculator', group: 'Observational astronomy',
    desc: 'Distance modulus m − M = 5·log₁₀(d) − 5: solve for apparent magnitude, absolute magnitude or distance.',
    keywords: ['magnitude', 'apparent magnitude', 'absolute magnitude', 'distance modulus', 'star brightness', 'parsec', 'astronomy'],
    vars: [num('m', 'Apparent magnitude m', '', 1.25), num('big', 'Absolute magnitude M', '', -7.24), pos('d', 'Distance', 'parsecs', 500)],
    solve: {
      m: (x) => x.big + 5 * Math.log10(x.d) - 5,
      big: (x) => x.m - 5 * Math.log10(x.d) + 5,
      d: (x) => 10 ** ((x.m - x.big + 5) / 5),
    },
    extra: (x) => [
      { label: 'Distance', value: x.d * 3.261563777, unit: 'light-years' },
      { label: 'Distance modulus m − M', value: x.m - x.big, fmt: 3 },
      { label: 'Luminosity vs Sun (M☉ = 4.83)', value: 10 ** ((4.83 - x.big) / 2.5), unit: '×' },
    ],
    formula: 'm − M = 5·log₁₀(d / 10 pc);  brightness ratio = 100^(Δm/5) ≈ 2.512^Δm',
    note: 'Ignores interstellar extinction. Default: Deneb (approximate values).',
  }),
  {
    id: 'telescope-magnification', name: 'Telescope magnification calculator', type: 'calc', group: 'Observational astronomy',
    desc: 'Magnification, exit pupil, true field of view and resolving power of a telescope and eyepiece.',
    keywords: ['telescope', 'magnification', 'eyepiece', 'exit pupil', 'field of view', 'dawes limit', 'doorbeen', 'astronomy'],
    inputs: [
      pos('ft', 'Telescope focal length', 'mm', 1000),
      pos('fe', 'Eyepiece focal length', 'mm', 25),
      pos('d', 'Aperture (diameter)', 'mm', 114),
      num('afov', 'Eyepiece apparent field', '°', 52, { gt: 0, max: 120 }),
    ],
    compute({ ft, fe, d, afov }) {
      const mag = ft / fe;
      return [
        { label: 'Magnification', value: mag, unit: '×', fmt: 1 },
        { label: 'Exit pupil', value: d / mag, unit: 'mm', fmt: 2 },
        { label: 'True field of view', value: afov / mag, unit: '°', fmt: 3 },
        { label: 'Focal ratio', value: `f/${+(ft / d).toFixed(1)}` },
        { label: 'Maximum useful magnification (2× per mm)', value: 2 * d, unit: '×', fmt: 'int' },
        { label: 'Resolving power (Dawes limit)', value: 116 / d, unit: 'arcsec', fmt: 2 },
        { label: 'Limiting magnitude (approx.)', value: 2 + 5 * Math.log10(d), fmt: 1 },
      ];
    },
    formula: 'M = F_telescope / F_eyepiece,  exit pupil = D / M,  true FOV = AFOV / M,  Dawes = 116″ / D(mm)',
    note: 'Exit pupils above ~7 mm waste light; below ~0.5 mm images get dim and blurry.',
  },

  // ---------- Environment ----------
  {
    id: 'carbon-footprint', name: 'Carbon footprint calculator', type: 'calc', group: 'Environment and pollution',
    desc: 'Yearly CO₂ emissions from electricity, cooking gas, fuel and flights using emission factors you enter.',
    keywords: ['carbon footprint', 'co2 emissions', 'greenhouse gas', 'climate', 'emission factor', 'paryavaran', 'net zero'],
    inputs: [
      num('kwh', 'Electricity use', 'kWh/month', 250, { min: 0, max: 1e7 }),
      num('fkwh', 'Grid emission factor', 'kg CO₂/kWh', 0.71, { min: 0, max: 5, help: 'Use your grid’s published factor' }),
      num('lpg', 'LPG / cooking gas', 'kg/month', 10, { min: 0, max: 1e6 }),
      num('flpg', 'LPG factor', 'kg CO₂/kg', 2.98, { min: 0, max: 10 }),
      num('petrol', 'Petrol', 'L/month', 40, { min: 0, max: 1e6 }),
      num('fpetrol', 'Petrol factor', 'kg CO₂/L', 2.31, { min: 0, max: 10 }),
      num('diesel', 'Diesel', 'L/month', 0, { min: 0, max: 1e6 }),
      num('fdiesel', 'Diesel factor', 'kg CO₂/L', 2.68, { min: 0, max: 10 }),
      num('fly', 'Air travel', 'km/year', 3000, { min: 0, max: 1e8 }),
      num('ffly', 'Flight factor', 'kg CO₂/passenger-km', 0.15, { min: 0, max: 5 }),
      pos('people', 'People in household', '', 4, { max: 1000 }),
    ],
    compute(v) {
      const parts = [
        ['Electricity', v.kwh * v.fkwh * 12],
        ['Cooking gas (LPG)', v.lpg * v.flpg * 12],
        ['Petrol', v.petrol * v.fpetrol * 12],
        ['Diesel', v.diesel * v.fdiesel * 12],
        ['Flights', v.fly * v.ffly],
      ];
      const total = parts.reduce((a, p) => a + p[1], 0);
      return {
        rows: [
          { label: 'Total per year', value: total / 1000, unit: 't CO₂', fmt: 2 },
          { label: 'Per person per year', value: total / 1000 / v.people, unit: 't CO₂', fmt: 2 },
          { label: 'Per month', value: total / 12, unit: 'kg CO₂', fmt: 'int' },
          { label: 'Trees to absorb it (≈ 21 kg CO₂/tree/year)', value: total / 21, fmt: 'int' },
        ],
        table: { head: ['Source', 'kg CO₂ per year', 'Share %'], rows: parts.map(([n, x]) => [n, Math.round(x), total ? +((x * 100) / total).toFixed(1) : 0]) },
      };
    },
    formula: 'Emissions = activity × emission factor (monthly × 12)',
    note: 'Default factors are typical examples only — replace them with current published values for your grid and fuels.',
  },
  

  // ---------- Geography (v2) ----------
  {
    id: 'local-time-from-longitude', name: 'Local time from longitude calculator', type: 'calc', group: 'Maps and coordinates',
    desc: 'Local (solar) time at one longitude from the time at another, using 4 minutes per degree, with the time difference.',
    keywords: ['local time', 'longitude and time', '4 minutes per degree', 'time difference longitude', 'greenwich', 'class 6 geography', 'class 9', 'ncert', 'cbse', 'globe latitudes and longitudes', 'deshantar' , 'Local mean time vs IST (standard meridian)', 'local mean time ist', 'ist', 'standard meridian', '82.5', '82 30 e', 'mirzapur', 'indian standard time', 'local mean time', 'lmt', 'arunachal dwarka time difference', 'class 9 geography', 'time zone'],
    inputs: [
      { id: 't', label: 'Known local time', type: 'time', value: '12:00' },
      lonIn('lon1', 'Longitude of known place (E +, W −)', 0),
      lonIn('lon2', 'Longitude of the other place (E +, W −)', 77.2),
      { id: 'preset', label: 'Known-place longitude preset', type: 'select', value: 'custom', options: [['custom', 'Use longitude above'], ['ist', 'IST standard meridian (82°30′ E)']] },
    ],
    compute({ t, lon1, lon2, preset }) {
      const from = preset === 'ist' ? 82.5 : lon1;
      const dl = lon2 - from;
      const dm = 4 * dl;
      const res = clockText(clockMinutes(t) + dm);
      return {
        rows: [
          { label: 'Local time at the other place', value: res },
          { label: 'Time difference', value: dl === 0 ? 'Same local time' : `${minutesText(dm)} ${dm > 0 ? 'ahead (east)' : 'behind (west)'}` },
          { label: 'Longitude difference', value: Math.abs(dl), unit: '°' },
          { label: 'Difference in minutes', value: Math.abs(dm), unit: 'min' },
        ],
        table: { head: ['Step', 'Working'], rows: [
          ['Longitude difference', `|${lon2} − (${from})| = ${+Math.abs(dl).toFixed(6)}°`],
          ['Time difference', `${+Math.abs(dl).toFixed(6)}° × 4 min = ${+Math.abs(dm).toFixed(4)} min = ${minutesText(dm)}`],
          ['Direction', dl === 0 ? 'Same meridian' : dl > 0 ? 'East is ahead → add' : 'West is behind → subtract'],
          ['Result', `${t} ${dm >= 0 ? '+' : '−'} ${minutesText(dm)} = ${res}`],
        ] },
      };
    },
    formula: 'Earth turns 360° in 24 h → 1° = 4 minutes (15° = 1 hour).\nTime at B = time at A + 4 min × (λ_B − λ_A); places to the east are ahead.',
    note: 'This is local mean (solar) time; clocks follow the standard time of their time zone instead.',
  },
  
  {
    id: 'degree-length-at-latitude', name: 'Length of a degree of latitude and longitude', type: 'calc', group: 'Maps and coordinates',
    desc: 'How many kilometres one degree (and minute, second) of latitude and longitude spans at any latitude on the WGS-84 ellipsoid.',
    keywords: ['distance per degree', '1 degree longitude km', '111 km', 'length of degree', 'latitude longitude distance', 'meridian', 'parallel', 'class 6', 'ncert', 'gps precision'],
    inputs: [latIn('lat', 'Latitude', 28.6)],
    compute({ lat }) {
      const d = degreeLengths(lat);
      return {
        rows: [
          { label: '1° of longitude', value: d.lon, unit: 'km', fmt: 3 },
          { label: '1° of latitude', value: d.lat, unit: 'km', fmt: 3 },
          { label: '1′ of longitude', value: (d.lon / 60) * 1000, unit: 'm', fmt: 1 },
          { label: '1′ of latitude', value: (d.lat / 60) * 1000, unit: 'm', fmt: 1 },
          { label: '1″ of longitude', value: (d.lon / 3600) * 1000, unit: 'm', fmt: 2 },
          { label: '1″ of latitude', value: (d.lat / 3600) * 1000, unit: 'm', fmt: 2 },
          { label: '1° of longitude (sphere, 111.195·cos φ)', value: Math.max(0, 111.19508 * Math.cos(rad(lat))), unit: 'km', fmt: 3 },
        ],
        table: { head: ['Latitude', '1° latitude (km)', '1° longitude (km)'], rows: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((a) => { const x = degreeLengths(a); return [`${a}°`, +x.lat.toFixed(3), +x.lon.toFixed(3)]; }) },
      };
    },
    formula: '1° lat (m) = 111132.92 − 559.82·cos2φ + 1.175·cos4φ − 0.0023·cos6φ\n1° lon (m) = 111412.84·cosφ − 93.5·cos3φ + 0.118·cos5φ',
    note: 'Longitude degrees shrink to zero at the poles; latitude degrees grow slightly (110.57 km at the equator, 111.69 km at the poles).',
  },
  {
    id: 'population-density', name: 'Population density calculator', type: 'calc', group: 'Population and demography',
    desc: 'Persons per square kilometre (and per square mile) from population and area, as used in the Census of India.',
    keywords: ['population density', 'persons per sq km', 'jansankhya ghanatva', 'census 2011', 'class 8 geography', 'class 9', 'class 12', 'ncert', 'demography', 'human resources'],
    inputs: [pos('p', 'Population', 'persons', 1210854977, { max: 1e11 }), pos('a', 'Area', '', 3287469, { max: 1e9 }),
      { id: 'u', label: 'Area unit', type: 'select', value: 'km2', options: [['km2', 'km²'], ['ha', 'hectares'], ['mi2', 'square miles'], ['acre', 'acres']] }],
    compute({ p, a, u }) {
      const km2 = a * { km2: 1, ha: 0.01, mi2: 2.589988110336, acre: 0.0040468564224 }[u];
      const d = p / km2;
      return [
        { label: 'Population density', value: d, unit: 'persons/km²', fmt: 1 },
        { label: 'Per square mile', value: d * 2.589988110336, unit: 'persons/mi²', fmt: 1 },
        { label: 'Per hectare', value: d / 100, unit: 'persons/ha', fmt: 3 },
        { label: 'Land per person', value: 1e6 / d, unit: 'm²' },
      ];
    },
    formula: 'Density = population ÷ area (km²);  1 mi² = 2.589988 km²',
    note: 'Default: India, Census 2011 (1,21,08,54,977 people; 32,87,469 km² geographical area). The Census reports 382/km² using a smaller area.',
  },
  {
    id: 'sex-ratio', name: 'Sex ratio calculator', type: 'calc', group: 'Population and demography',
    desc: 'Sex ratio as females per 1000 males (Indian Census definition) and males per 100 females (international definition).',
    keywords: ['sex ratio', 'females per 1000 males', 'ling anupat', 'child sex ratio', 'census 2011', 'class 9 population', 'class 12 geography', 'ncert', 'gender ratio'],
    inputs: [pos('m', 'Males', '', 623270258, { max: 1e11 }), pos('f', 'Females', '', 587584719, { max: 1e11 })],
    compute({ m, f }) {
      return [
        { label: 'Sex ratio', value: (f / m) * 1000, unit: 'females per 1000 males', fmt: 'int' },
        { label: 'Exact', value: (f / m) * 1000, fmt: 2 },
        { label: 'Males per 100 females', value: (m / f) * 100, fmt: 2 },
        { label: 'Share of females', value: (f / (m + f)) * 100, fmt: 'pct' },
      ];
    },
    formula: 'Sex ratio (India) = females ÷ males × 1000;  international: males ÷ females × 100',
    note: 'Default: India, Census 2011 → 943. Use 0–6 year counts for the child sex ratio.',
  },
  
  {
    id: 'birth-death-growth-rate', name: 'Birth rate, death rate and natural growth calculator', type: 'calc', group: 'Population and demography',
    desc: 'Crude birth and death rates per 1000, natural growth rate, growth with migration and population doubling time.',
    keywords: ['crude birth rate', 'crude death rate', 'cbr', 'cdr', 'natural growth rate', 'natural increase', 'doubling time', 'rule of 70', 'janm dar', 'mrityu dar', 'class 12 geography', 'class 9 population', 'ncert', 'demography'],
    inputs: [pos('pop', 'Mid-year population', '', 1000000, { max: 1e11 }), num('b', 'Births in the year', '', 20000, { min: 0, max: 1e10 }),
      num('d', 'Deaths in the year', '', 7000, { min: 0, max: 1e10 }), num('mig', 'Net migration (optional)', '', '', { optional: true, min: -1e10, max: 1e10 })],
    compute({ pop, b, d, mig }) {
      const r = (b - d + (mig ?? 0)) / pop;
      if (r <= -1) fail('Deaths and emigration cannot exceed the population');
      const dbl = r > 0 ? Math.log(2) / Math.log(1 + r) : null;
      return [
        { label: 'Natural growth rate', value: ((b - d) / pop) * 100, fmt: 'pct' },
        { label: 'Crude birth rate', value: (b / pop) * 1000, unit: 'per 1000', fmt: 2 },
        { label: 'Crude death rate', value: (d / pop) * 1000, unit: 'per 1000', fmt: 2 },
        mig != null ? { label: 'Growth rate incl. migration', value: r * 100, fmt: 'pct' } : null,
        { label: 'Doubling time', value: dbl ? `${round(dbl, 1)} years` : 'Not growing (no doubling)' },
        r > 0 ? { label: 'Rule-of-70 estimate', value: 70 / (r * 100), unit: 'years', fmt: 1 } : null,
      ];
    },
    formula: 'CBR = births ÷ population × 1000;  CDR = deaths ÷ population × 1000\nNatural growth rate (%) = (CBR − CDR) ÷ 10;  doubling time = ln 2 ÷ ln(1 + r) ≈ 70 ÷ r%',
  },
  {
    id: 'dependency-ratio', name: 'Dependency ratio calculator', type: 'calc', group: 'Population and demography',
    desc: 'Total, child (young) and old-age dependency ratios per 100 working-age people (15–64), with the support ratio.',
    keywords: ['dependency ratio', 'age dependency', 'old age dependency', 'child dependency', 'working age population', 'demographic dividend', 'class 12 geography', 'ncert', 'population pyramid'],
    inputs: [num('y', 'Children (0–14)', '', 372, { min: 0, max: 1e11 }), pos('w', 'Working age (15–64)', '', 763, { max: 1e11 }), num('o', 'Elderly (65+)', '', 66, { min: 0, max: 1e11 })],
    compute({ y, w, o }) {
      return [
        { label: 'Total dependency ratio', value: ((y + o) / w) * 100, unit: 'per 100 working-age', fmt: 1 },
        { label: 'Child dependency ratio', value: (y / w) * 100, fmt: 1 },
        { label: 'Old-age dependency ratio', value: (o / w) * 100, fmt: 1 },
        { label: 'Potential support ratio', value: o > 0 ? `${round(w / o, 2)} workers per elderly person` : 'No elderly population' },
        { label: 'Working-age share', value: (w / (y + w + o)) * 100, fmt: 'pct' },
      ];
    },
    formula: 'Total = (0–14 + 65+) ÷ (15–64) × 100;  child = 0–14 ÷ 15–64 × 100;  old-age = 65+ ÷ 15–64 × 100',
    note: 'Any consistent unit works (persons, lakh, millions). Default ≈ India 2011 in millions.',
  },
  
  {
    id: 'temperature-lapse-rate', name: 'Temperature at altitude (lapse rate) calculator', type: 'calc', group: 'Weather and atmosphere',
    desc: 'Air temperature at a height from a known temperature using the normal lapse rate (6.5 °C/km) or dry/moist adiabatic rates.',
    keywords: ['lapse rate', 'normal lapse rate', '6.5 per km', 'temperature decreases with height', 'altitude temperature', 'hill station temperature', 'adiabatic', 'class 7', 'class 11 geography', 'ncert', 'atmosphere'],
    inputs: [
      num('t0', 'Known temperature', '°C', 32, { min: -90, max: 60 }),
      num('h0', 'Altitude of known point', 'm', 0, { min: -500, max: 20000 }),
      num('h', 'Target altitude', 'm', 2240, { min: -500, max: 20000 }),
      { id: 'lr', label: 'Lapse rate', type: 'select', value: '6.5', options: [['6.5', 'Normal / environmental (6.5 °C/km)'], ['9.8', 'Dry adiabatic (9.8 °C/km)'], ['5', 'Moist adiabatic (≈ 5 °C/km)'], ['c', 'Custom']] },
      num('cr', 'Custom lapse rate', '°C/km', 6, { min: -20, max: 20, help: 'Used only with Custom' }),
    ],
    compute({ t0, h0, h, lr, cr }) {
      const rate = lr === 'c' ? cr : +lr;
      const t = t0 - (rate * (h - h0)) / 1000;
      return [
        { label: 'Temperature at target altitude', value: t, unit: '°C', fmt: 1 },
        { label: 'In Fahrenheit', value: cToF(t), unit: '°F', fmt: 1 },
        { label: 'Change', value: t - t0, unit: '°C', fmt: 2 },
        rate > 0 && t0 > 0 ? { label: 'Freezing level (0 °C)', value: h0 + (t0 / rate) * 1000, unit: 'm', fmt: 'int' } : null,
      ];
    },
    formula: 'T = T₀ − Γ·(h − h₀)/1000,  Γ = lapse rate in °C per km',
    note: 'Default: 32 °C on the plains → Ooty (≈ 2240 m). Real temperatures vary with inversions, humidity and local winds.',
  },

  // ---------- Earth science (v2) ----------
  {
    id: 'earthquake-epicentre-distance', name: 'Earthquake epicentre distance (S–P time)', type: 'calc', group: 'Seismology and ocean waves',
    desc: 'Distance to an earthquake from the lag between P-wave and S-wave arrivals at a seismograph.',
    keywords: ['epicentre distance', 'epicenter', 's-p interval', 's minus p', 'seismograph', 'p wave s wave', 'bhukamp', 'triangulation', 'class 11 geography', 'interior of earth', 'ncert'],
    inputs: [pos('dt', 'S − P arrival lag', 's', 10, { max: 3600 }), pos('vp', 'P-wave speed', 'km/s', 6, { max: 20 }), pos('vs', 'S-wave speed', 'km/s', 3.5, { max: 20 })],
    compute({ dt, vp, vs }) {
      if (vs >= vp) fail('S waves are slower than P waves: S-wave speed must be less than P-wave speed');
      const d = (dt * vp * vs) / (vp - vs);
      return [
        { label: 'Distance to epicentre', value: d, unit: 'km', fmt: 1 },
        { label: 'P-wave travel time', value: d / vp, unit: 's', fmt: 2 },
        { label: 'S-wave travel time', value: d / vs, unit: 's', fmt: 2 },
        { label: 'km per second of lag', value: (vp * vs) / (vp - vs), unit: 'km/s', fmt: 2 },
      ];
    },
    formula: 'Δt = d/Vs − d/Vp  →  d = Δt · Vp·Vs / (Vp − Vs)',
    note: 'Assumes straight paths at constant crustal speeds (good for local quakes, within a few hundred km). Three stations locate the epicentre by triangulation.',
  },
  {
    id: 'moment-magnitude', name: 'Moment magnitude (Mw) calculator', type: 'calc', group: 'Seismology and ocean waves',
    desc: 'Convert between seismic moment and moment magnitude Mw, or find Mw from fault area, slip and rigidity, with radiated energy.',
    keywords: ['moment magnitude', 'mw', 'seismic moment', 'm0', 'hanks kanamori', 'fault slip', 'earthquake size', 'richter', 'bhukamp', 'seismology'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'm0', options: [['m0', 'Mw from seismic moment'], ['mw', 'Seismic moment from Mw'], ['fault', 'Mw from fault area and slip']] },
      pos('m0', 'Seismic moment M₀', 'N·m', 4e22, { max: 1e30 }),
      num('mw', 'Moment magnitude Mw', '', 7, { min: -3, max: 11 }),
      pos('area', 'Fault area (length × width)', 'km²', 2000, { max: 1e7 }),
      pos('slip', 'Average slip', 'm', 1, { max: 1000 }),
      pos('mu', 'Rigidity (shear modulus)', 'GPa', 30, { max: 200 }),
    ],
    compute({ mode, m0, mw, area, slip, mu }) {
      const M0 = mode === 'mw' ? 10 ** (1.5 * mw + 9.1) : mode === 'fault' ? mu * 1e9 * area * 1e6 * slip : m0;
      const Mw = (2 / 3) * (Math.log10(M0) - 9.1);
      const E = 10 ** (1.5 * Mw + 4.8);
      return [
        mode === 'mw' ? { label: 'Seismic moment M₀', value: M0, unit: 'N·m', fmt: 'sci' } : { label: 'Moment magnitude Mw', value: Mw, fmt: 2 },
        mode === 'mw' ? null : { label: 'Seismic moment M₀', value: M0, unit: 'N·m', fmt: 'sci' },
        { label: 'Seismic moment', value: M0 * 1e7, unit: 'dyne·cm', fmt: 'sci' },
        { label: 'Radiated energy (approx.)', value: E, unit: 'J', fmt: 'sci' },
        { label: 'TNT equivalent', value: E / 4.184e9, unit: 'tonnes', fmt: 'sci' },
      ];
    },
    formula: 'Mw = (2/3)·(log₁₀M₀ − 9.1), M₀ in N·m (IASPEI standard)\nM₀ = μ·A·D;  radiated energy: log₁₀E ≈ 1.5·Mw + 4.8',
    note: 'Default: M₀ = 4×10²² N·m ≈ 2011 Tōhoku (Mw 9.0). Typical crustal rigidity is 30 GPa.',
  },
  {
    id: 'ocean-wave-speed', name: 'Ocean wave speed and wavelength calculator', type: 'calc', group: 'Seismology and ocean waves',
    desc: 'Speed, wavelength and group velocity of water waves from period and depth (deep, intermediate or shallow water, tsunamis).',
    keywords: ['ocean wave speed', 'wave celerity', 'deep water wave', 'shallow water wave', 'tsunami speed', 'dispersion relation', 'wavelength', 'swell', 'oceanography', 'class 11 geography'],
    inputs: [num('T', 'Wave period', 's', 10, { min: 0.1, max: 7200 }), pos('h', 'Water depth', 'm', 50, { max: 11000 })],
    compute({ T, h }) {
      const w = waveDispersion(T, h, G0);
      const r = h / w.L;
      return [
        { label: 'Wave speed (phase)', value: w.c, unit: 'm/s', fmt: 2 },
        { label: 'Wave speed', value: w.c * 3.6, unit: 'km/h', fmt: 1 },
        { label: 'Wavelength', value: w.L, unit: 'm', fmt: 1 },
        { label: 'Group velocity (energy)', value: w.cg, unit: 'm/s', fmt: 2 },
        { label: 'Regime', value: r > 0.5 ? 'Deep water (h/L > 1/2)' : r < 0.05 ? 'Shallow water (h/L < 1/20)' : 'Intermediate depth' },
        { label: 'Deep-water formula gT/2π', value: (G0 * T) / (2 * Math.PI), unit: 'm/s', fmt: 2 },
        { label: 'Shallow-water formula √(gh)', value: Math.sqrt(G0 * h), unit: 'm/s', fmt: 2 },
      ];
    },
    formula: 'ω² = g·k·tanh(k·h) solved for k;  c = ω/k, L = 2π/k\nDeep: c = gT/2π, L = gT²/2π;  shallow: c = √(g·h)',
    note: 'Linear (Airy) wave theory. A tsunami in 4 km deep ocean travels at √(9.81×4000) ≈ 200 m/s ≈ 710 km/h.',
  },
  {
    id: 'water-hardness-converter', name: 'Water hardness converter', type: 'units', group: 'Environment and pollution',
    desc: 'Convert water hardness between ppm (mg/L as CaCO₃), German °dH, French °fH, grains per gallon, Clark degrees and mmol/L.',
    keywords: ['water hardness', 'ppm caco3', 'dh', 'german degrees', 'french degrees', 'gpg', 'grains per gallon', 'hard water', 'tds', 'water softener', 'kathor jal'],
    from: 'gpg', to: 'ppm', value: 10,
    units: [
      ['ppm', 'ppm / mg/L as CaCO₃', 1, ['mg/l', 'mg/l caco3', 'ppm caco3', 'parts per million']],
      ['mmol', 'mmol/L (Ca²⁺ + Mg²⁺)', 100.0869, ['mmol/l', 'millimolar']],
      ['meq', 'meq/L', 100.0869 / 2, ['meq/l', 'milliequivalents']],
      ['dh', 'German degree (°dH)', 1000.869 / 56.0774, ['°dh', 'dgh', 'german degrees', 'deutsche härte']],
      ['fh', 'French degree (°fH)', 10, ['°fh', '°f', 'french degrees']],
      ['gpg', 'Grains per US gallon (gpg)', 64.79891 / 3.785411784, ['grains per gallon', 'grains']],
      ['clark', 'Clark degree (°e, grains per imperial gallon)', 64.79891 / 4.54609, ['°e', 'english degrees', 'clark degrees']],
    ],
    formula: '1 mmol/L = 100.0869 mg/L CaCO₃;  1 °dH = 10 mg/L CaO = 17.848 ppm;  1 °fH = 10 ppm;  1 gpg = 64.79891 mg ÷ 3.785411784 L = 17.118 ppm',
    note: 'USGS classes (mg/L CaCO₃): soft 0–60, moderately hard 61–120, hard 121–180, very hard > 180. BIS IS 10500 acceptable limit: 200 mg/L.',
  },
  {
    id: 'india-aqi-calculator', name: 'India AQI calculator (CPCB National AQI)', type: 'calc', group: 'Environment and pollution',
    desc: 'National Air Quality Index from pollutant concentrations using CPCB breakpoints: sub-indices, overall AQI, category and main pollutant.',
    keywords: ['aqi', 'air quality index', 'cpcb', 'national aqi', 'naqi', 'pm2.5', 'pm10', 'air pollution', 'delhi aqi', 'sub index', 'vayu gunvatta', 'pradushan', 'smog'],
    inputs: Object.entries(CPCB).map(([id, [name, unit, avg]]) => num(id, `${name} (${avg} avg)`, unit, { pm25: 85, pm10: 160, no2: 45, o3: 40, co: 1.2, so2: 12, nh3: 30 }[id] ?? '', { optional: true, min: 0, max: 1e5 })),
    compute(v) {
      return aqiResult(v, CPCB, CPCB_CATS, (subs) => {
        const pm = subs.some(([id]) => id === 'pm25' || id === 'pm10');
        return subs.length >= 3 && pm ? 'Official AQI needs at least 3 pollutants including PM2.5 or PM10 — satisfied.'
          : 'Indicative only: CPCB requires at least 3 pollutants, one of them PM2.5 or PM10.';
      });
    },
    formula: 'Sub-index I = (I_hi − I_lo)/(B_hi − B_lo)·(C − B_lo) + I_lo for the band containing C\nAQI = highest sub-index; that pollutant is the "prominent pollutant".',
    note: 'Breakpoints: CPCB National Air Quality Index (2014). The open-ended Severe band is extended by the width of the Very poor band; values beyond show 500+.',
  },
  {
    id: 'us-epa-aqi-calculator', name: 'US EPA AQI calculator', type: 'calc', group: 'Environment and pollution',
    desc: 'US Air Quality Index from PM2.5, PM10, ozone, CO, SO₂ and NO₂ using the EPA breakpoint table (2024 PM2.5 update).',
    keywords: ['us aqi', 'epa aqi', 'airnow', 'air quality index', 'pm2.5 aqi', 'ozone aqi', 'nowcast', 'unhealthy for sensitive groups', 'air pollution'],
    inputs: Object.entries(EPA).map(([id, [name, unit, avg]]) => num(id, `${name}${id.startsWith('o3') ? '' : ` (${avg} avg)`}`, unit, { pm25: 35, o3: 0.06 }[id] ?? '', { optional: true, min: 0, max: 1e5 })),
    compute(v) {
      if (v.o3 != null && v.o3 > 0.2 && v.o31 == null) fail('8-hour ozone above 0.200 ppm: enter the 1-hour ozone value instead');
      return aqiResult(v.o3 > 0.2 ? { ...v, o3: null } : v, EPA, EPA_CATS, () => 'AQI = highest pollutant sub-index. Concentrations are truncated (PM2.5 and CO to 0.1, O₃ to 0.001 ppm, others to integers) before lookup.');
    },
    formula: 'I = (I_hi − I_lo)/(C_hi − C_lo)·(C − C_lo) + I_lo, rounded to the nearest integer; AQI = max of sub-indices',
    note: 'Breakpoints: US EPA, 40 CFR Part 58 Appendix G (PM2.5 revised Feb 2024). 1-hour O₃ applies only from 0.125 ppm; SO₂ above 304 ppb uses 24-hour averages.',
  },

  // ---------- Space (v2) ----------
  {
    id: 'stellar-parallax-distance', name: 'Stellar parallax distance calculator', type: 'calc', group: 'Observational astronomy',
    desc: 'Distance to a star from its parallax angle, in parsecs, light-years, AU and kilometres.',
    keywords: ['parallax', 'stellar parallax', 'parsec', 'arcsecond', 'milliarcsecond', 'gaia', 'distance to star', 'light year', 'class 12 physics', 'astronomy'],
    inputs: [pos('p', 'Parallax angle', '', 768.0665, { max: 1e6 }), { id: 'u', label: 'Unit', type: 'select', value: 'mas', options: [['as', 'arcseconds (″)'], ['mas', 'milliarcseconds (mas)']] }],
    compute({ p, u }) {
      const pc = 1 / (u === 'mas' ? p / 1000 : p);
      return [
        { label: 'Distance', value: pc, unit: 'parsecs', fmt: 4 },
        { label: 'Distance', value: pc * 3.261563777, unit: 'light-years', fmt: 4 },
        { label: 'Distance', value: pc * 206264.806, unit: 'AU' },
        { label: 'Distance', value: pc * 3.085677581491367e13, unit: 'km', fmt: 'sci' },
      ];
    },
    formula: 'd (pc) = 1 / p (arcsec);  1 pc = 206 264.806 AU = 3.261 563 777 ly',
    note: 'Default: Proxima Centauri (Gaia DR3, 768.07 mas → 1.302 pc).',
  },
  {
    id: 'hubble-law', name: "Hubble's law calculator", type: 'calc', group: 'Stars and cosmology',
    desc: "Recession velocity from distance (or distance from velocity) with Hubble's law v = H₀·d, plus Hubble time and distance.",
    keywords: ['hubble law', 'hubble constant', 'h0', 'recession velocity', 'expanding universe', 'galaxy distance', 'megaparsec', 'hubble time', 'age of universe', 'cosmology'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'd', options: [['d', 'Distance from velocity'], ['v', 'Velocity from distance']] },
      pos('v', 'Recession velocity', 'km/s', 7000, { max: 299792 }),
      pos('d', 'Distance', 'Mpc', 100, { max: 1e5 }),
      pos('h0', 'Hubble constant H₀', 'km/s/Mpc', 70, { max: 200 }),
    ],
    compute({ mode, v, d, h0 }) {
      const D = mode === 'd' ? v / h0 : d;
      const V = D * h0;
      return [
        mode === 'd' ? { label: 'Distance', value: D, unit: 'Mpc' } : { label: 'Recession velocity', value: V, unit: 'km/s' },
        { label: 'Distance', value: D * 3.261563777, unit: 'million light-years' },
        { label: 'Redshift z ≈ v/c (low z)', value: V / (C / 1000), fmt: 5 },
        { label: 'Hubble time 1/H₀', value: 977.792 / h0, unit: 'billion years', fmt: 2 },
        { label: 'Hubble distance c/H₀', value: C / 1000 / h0, unit: 'Mpc', fmt: 'int' },
        V > 0.1 * (C / 1000) ? { label: 'Caution', value: 'v > 0.1c: linear law and z ≈ v/c become inaccurate' } : null,
      ];
    },
    formula: 'v = H₀ · d;  Hubble time = 1/H₀ (977.792/H₀ Gyr for H₀ in km/s/Mpc)',
    note: 'H₀ measurements range from about 67 (Planck CMB) to 73 (Cepheid/supernova) km/s/Mpc.',
  },
  {
    id: 'redshift-velocity', name: 'Redshift ↔ velocity calculator', type: 'calc', group: 'Stars and cosmology',
    desc: 'Convert redshift z to radial velocity (and back) with the relativistic Doppler formula, and find the observed wavelength.',
    keywords: ['redshift', 'blueshift', 'doppler shift light', 'relativistic doppler', 'z to velocity', 'spectral lines', 'h alpha', 'quasar', 'astronomy', 'class 12 physics'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'z', options: [['z', 'Velocity from redshift z'], ['v', 'Redshift from velocity']] },
      num('z', 'Redshift z', '', 1, { gt: -1, max: 1e4 }),
      num('v', 'Radial velocity (+ away)', 'km/s', 30000, { gt: -299792.458, lt: 299792.458 }),
      num('lam', 'Rest wavelength (optional)', 'nm', 656.28, { optional: true, gt: 0, max: 1e9 }),
    ],
    compute({ mode, z, v, lam }) {
      const b = mode === 'z' ? zToBeta(z) : v / (C / 1000);
      const Z = mode === 'z' ? z : betaToZ(b);
      return [
        mode === 'z' ? { label: 'Radial velocity', value: b * (C / 1000), unit: 'km/s' } : { label: 'Redshift z', value: Z, fmt: 6 },
        { label: 'β = v/c', value: b, fmt: 6 },
        { label: 'Scale factor 1 + z', value: 1 + Z, fmt: 6 },
        { label: 'Classical estimate c·z', value: Z * (C / 1000), unit: 'km/s' },
        lam != null ? { label: 'Observed wavelength', value: lam * (1 + Z), unit: 'nm', fmt: 3 } : null,
      ];
    },
    formula: '1 + z = √((1 + β)/(1 − β));  β = ((1+z)² − 1)/((1+z)² + 1);  λ_obs = λ_rest·(1 + z)',
    note: 'Special-relativistic Doppler for motion along the line of sight. Cosmological redshift of distant galaxies is due to expansion, not true velocity.',
  },
  {
    id: 'schwarzschild-radius', name: 'Schwarzschild radius (black hole) calculator', type: 'calc', group: 'Stars and cosmology',
    desc: 'Event-horizon radius of a non-rotating black hole of any mass, with photon sphere, ISCO and mean density.',
    keywords: ['schwarzschild radius', 'event horizon', 'black hole size', 'photon sphere', 'isco', 'general relativity', 'solar mass', 'krishna vivar', 'astrophysics'],
    inputs: [pos('m', 'Mass', '', 1, { max: 1e40 }), { id: 'u', label: 'Mass unit', type: 'select', value: 'sun', options: [['sun', 'Solar masses (M☉)'], ['earth', 'Earth masses'], ['kg', 'kilograms']] }],
    compute({ m, u }) {
      // GM from IAU 2015 nominal values; kg uses CODATA G.
      const gm = m * { sun: 1.3271244e20, earth: 3.986004e14, kg: G }[u];
      const rs = (2 * gm) / C ** 2;
      const kg = gm / G;
      return [
        { label: 'Schwarzschild radius', value: rs < 1e3 ? rs : rs / 1000, unit: rs < 1e3 ? 'm' : 'km', fmt: rs < 1e-3 ? 'sci' : 4 },
        { label: 'Schwarzschild radius', value: rs, unit: 'm', fmt: 'sci' },
        { label: 'Photon sphere (1.5 rₛ)', value: 1.5 * rs, unit: 'm', fmt: 'sci' },
        { label: 'Innermost stable orbit (3 rₛ)', value: 3 * rs, unit: 'm', fmt: 'sci' },
        { label: 'Mass', value: kg, unit: 'kg', fmt: 'sci' },
        { label: 'Mean density inside horizon', value: kg / ((4 / 3) * Math.PI * rs ** 3), unit: 'kg/m³', fmt: 'sci' },
      ];
    },
    formula: 'rₛ = 2GM / c²  (≈ 2.953 km per solar mass)',
    note: 'Non-rotating, uncharged black hole. Earth squeezed into a black hole would have a radius of about 8.9 mm.',
  },
  {
    id: 'synodic-sidereal-period', name: 'Synodic ↔ sidereal period calculator', type: 'calc', group: 'Solar system and orbits',
    desc: 'Convert between sidereal (orbital) and synodic periods of planets or the Moon as seen from Earth.',
    keywords: ['synodic period', 'sidereal period', 'orbital period', 'opposition', 'conjunction', 'lunar month', 'synodic month', 'planet', 'astronomy', 'kepler'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'syn', options: [['syn', 'Synodic from sidereal'], ['sid', 'Sidereal from synodic']] },
      pos('p', 'Period of the body', 'days', 686.98, { max: 1e9 }),
      { id: 'pos', label: 'Body moves', type: 'select', value: 'outer', options: [['inner', 'Faster than the observer (inner planet, Moon)'], ['outer', 'Slower than the observer (outer planet)']] },
      pos('e', "Observer's sidereal period", 'days', 365.256363, { max: 1e9, help: 'Earth: 365.256363 days' }),
    ],
    compute({ mode, p, pos: where, e }) {
      const inner = where === 'inner';
      if (mode === 'syn') {
        if (p === e) fail('Equal periods: the body never changes position relative to the observer');
        if (inner !== p < e) fail(inner ? 'An inner (faster) body must have a shorter period than the observer' : 'An outer (slower) body must have a longer period than the observer');
        const s = synodicPeriod(p, e);
        return [{ label: 'Synodic period', value: s, unit: 'days', fmt: 3 }, { label: 'Synodic period', value: s / 365.25, unit: 'years', fmt: 4 }];
      }
      if (!inner && p <= e) fail('For an outer body the synodic period must be longer than the observer\'s period');
      const s = siderealPeriod(p, e, inner);
      return [{ label: 'Sidereal period', value: s, unit: 'days', fmt: 3 }, { label: 'Sidereal period', value: s / 365.25, unit: 'years', fmt: 4 }];
    },
    formula: 'Inner body: 1/S = 1/P − 1/E;  outer body: 1/S = 1/E − 1/P  (P sidereal, S synodic, E observer)',
    note: 'Default: Mars (686.98 days → about 780 days between oppositions). Moon: sidereal 27.32 d ↔ synodic 29.53 d.',
  },
  {
    id: 'angular-size-distance', name: 'Angular size, size and distance calculator', type: 'calc', group: 'Observational astronomy',
    desc: 'Solve the angular size formula for the angle, the true size or the distance of an object (Moon, planets, buildings).',
    keywords: ['angular size', 'angular diameter', 'small angle formula', 'arcminute', 'arcsecond', 'apparent size', 'moon size', 'field of view', 'astronomy', 'class 11 physics', 'parallax'],
    inputs: [
      { id: 'find', label: 'Solve for', type: 'select', value: 'a', options: [['a', 'Angular size'], ['s', 'Actual size'], ['d', 'Distance']] },
      pos('s', 'Actual size (diameter)', '', 3474.8, { max: 1e30, help: 'Any length unit; distance in the same unit' }),
      pos('d', 'Distance', '', 384400, { max: 1e30 }),
      pos('a', 'Angular size', '', 31, { max: 648000 }),
      { id: 'u', label: 'Angle unit', type: 'select', value: 'am', options: [['deg', 'degrees'], ['am', 'arcminutes'], ['as', 'arcseconds']] },
    ],
    compute({ find, s, d, a, u }) {
      const k = { deg: 1, am: 1 / 60, as: 1 / 3600 }[u];
      if (find !== 'a' && a * k >= 180) fail('Angular size must be less than 180°');
      const th = find === 'a' ? 2 * Math.atan(s / (2 * d)) : rad(a * k);
      const S = find === 's' ? 2 * d * Math.tan(th / 2) : s;
      const D = find === 'd' ? s / (2 * Math.tan(th / 2)) : d;
      const deg2 = deg(th);
      return [
        find === 'a' ? { label: 'Angular size', value: deg2, unit: '°', fmt: 5 } : find === 's' ? { label: 'Actual size', value: S } : { label: 'Distance', value: D },
        { label: 'Angular size', value: deg2 * 60, unit: 'arcmin', fmt: 3 },
        { label: 'Angular size', value: deg2 * 3600, unit: 'arcsec', fmt: 1 },
        { label: 'Distance ÷ size', value: D / S, fmt: 3 },
        { label: 'Small-angle estimate (size ÷ distance)', value: deg(S / D), unit: '°', fmt: 5 },
      ];
    },
    formula: 'θ = 2·atan(D / 2d);  small angles: θ (rad) ≈ D / d, θ″ ≈ 206 265·D/d',
    note: 'Default: the Moon (3474.8 km at 384 400 km ≈ 31′). Size and distance must use the same unit.',
  },
  solver({
    id: 'star-luminosity', name: 'Star luminosity, radius and temperature calculator', group: 'Stars and cosmology',
    desc: 'Stefan–Boltzmann law for stars in solar units: L = R²·(T/T☉)⁴. Solve for luminosity, radius or surface temperature.',
    keywords: ['luminosity', 'stefan boltzmann star', 'solar luminosity', 'star radius', 'effective temperature', 'hr diagram', 'bolometric magnitude', 'astrophysics', 'class 11 physics'],
    vars: [pos('L', 'Luminosity', 'L☉', 25.4), pos('R', 'Radius', 'R☉', 1.711), pos('T', 'Surface temperature', 'K', 9940, { max: 1e7 })],
    solve: {
      L: (x) => x.R ** 2 * (x.T / 5772) ** 4,
      R: (x) => Math.sqrt(x.L) * (5772 / x.T) ** 2,
      T: (x) => 5772 * (x.L / x.R ** 2) ** 0.25,
    },
    extra: (x) => [
      { label: 'Luminosity', value: x.L * 3.828e26, unit: 'W', fmt: 'sci' },
      { label: 'Absolute bolometric magnitude', value: 4.74 - 2.5 * Math.log10(x.L), fmt: 2 },
      { label: 'Radius', value: x.R * 695700, unit: 'km' },
      { label: 'Peak wavelength (Wien)', value: 2.897771955e6 / x.T, unit: 'nm', fmt: 1 },
    ],
    formula: 'L/L☉ = (R/R☉)²·(T/T☉)⁴;  T☉ = 5772 K, L☉ = 3.828×10²⁶ W, R☉ = 695 700 km (IAU 2015 nominal);  M_bol = 4.74 − 2.5·log₁₀(L/L☉)',
    note: 'Treats the star as a black body. Default: Sirius A (R ≈ 1.71 R☉, T ≈ 9940 K).',
  }),
  {
    id: 'roche-limit', name: 'Roche limit calculator', type: 'calc', group: 'Solar system and orbits',
    desc: 'Closest distance a moon can orbit before tides tear it apart, for rigid and fluid satellites.',
    keywords: ['roche limit', 'tidal disruption', 'planetary rings', 'saturn rings', 'moon breakup', 'tidal force', 'astronomy'],
    inputs: [pos('r', 'Radius of the planet', 'km', 6371, { max: 1e9 }), pos('rhoM', 'Density of the planet', 'kg/m³', 5514, { max: 1e18 }), pos('rhom', 'Density of the satellite', 'kg/m³', 3344, { max: 1e18 })],
    compute({ r, rhoM, rhom }) {
      const q = Math.cbrt(rhoM / rhom);
      return [
        { label: 'Roche limit (fluid satellite)', value: 2.44 * r * q, unit: 'km', fmt: 'int' },
        { label: 'Roche limit (rigid satellite)', value: Math.cbrt(2) * r * q, unit: 'km', fmt: 'int' },
        { label: 'Fluid limit in planet radii', value: 2.44 * q, fmt: 3 },
        { label: 'Rigid limit in planet radii', value: Math.cbrt(2) * q, fmt: 3 },
      ];
    },
    formula: 'Rigid: d = R·(2ρ_M/ρ_m)^(1/3) ≈ 1.26·R·(ρ_M/ρ_m)^(1/3);  fluid: d ≈ 2.44·R·(ρ_M/ρ_m)^(1/3)',
    note: 'Default: Earth and the Moon (Moon orbits at 384 400 km, far outside ≈ 18 400 km). Real bodies lie between the two limits.',
  },
  {
    id: 'planet-surface-gravity', name: 'Surface gravity of a planet calculator', type: 'calc', group: 'Solar system and orbits',
    desc: 'Surface gravity, escape velocity and low-orbit speed of a planet or moon from its mass and radius.',
    keywords: ['surface gravity', 'g on planet', 'acceleration due to gravity', 'gm/r2', 'exoplanet gravity', 'escape velocity', 'gurutvakarshan', 'class 9 gravitation', 'class 11', 'ncert'],
    inputs: [
      pos('m', 'Mass', '', 1, { max: 1e40 }),
      { id: 'mu', label: 'Mass unit', type: 'select', value: 'earth', options: [['earth', 'Earth masses'], ['jup', 'Jupiter masses'], ['kg', 'kilograms']] },
      pos('r', 'Radius', '', 6371, { max: 1e12 }),
      { id: 'ru', label: 'Radius unit', type: 'select', value: 'km', options: [['km', 'kilometres'], ['earth', 'Earth radii'], ['jup', 'Jupiter radii']] },
    ],
    compute({ m, mu, r, ru }) {
      // NASA fact sheet: Earth 5.9722e24 kg, 6371 km mean radius; Jupiter 1.89813e27 kg, 69911 km.
      const kg = m * { earth: 5.9722e24, jup: 1.89813e27, kg: 1 }[mu];
      const R = r * { km: 1e3, earth: 6.371e6, jup: 6.9911e7 }[ru];
      const g = (G * kg) / R ** 2;
      return [
        { label: 'Surface gravity', value: g, unit: 'm/s²', fmt: 3 },
        { label: 'Relative to Earth (g₀ = 9.80665)', value: g / G0, unit: '× g', fmt: 3 },
        { label: 'Escape velocity', value: Math.sqrt((2 * G * kg) / R) / 1000, unit: 'km/s', fmt: 3 },
        { label: 'Orbital speed at the surface', value: Math.sqrt((G * kg) / R) / 1000, unit: 'km/s', fmt: 3 },
        { label: 'Mean density', value: kg / ((4 / 3) * Math.PI * R ** 3), unit: 'kg/m³', fmt: 'int' },
      ];
    },
    formula: 'g = G·M / R²;  v_escape = √(2GM/R);  G = 6.6743×10⁻¹¹ N·m²/kg²',
    note: 'Assumes a non-rotating sphere; spin lowers apparent gravity slightly at the equator.',
  },
];

function aqiResult(v, table, cats, noteFn) {
  const subs = Object.entries(table).filter(([id]) => v[id] != null).map(([id, [name, unit, avg, bands, dp]]) => [id, name, unit, avg, v[id], subIndex(bands, v[id], dp)]);
  if (!subs.length) fail('Enter at least one pollutant concentration');
  const valid = subs.filter((s) => s[5]);
  if (!valid.length) fail('Concentration is below the range of this averaging period (1-hour ozone starts at 0.125 ppm)');
  const top = valid.reduce((a, s) => (s[5].index > a[5].index ? s : a));
  const aqi = top[5].index;
  const [, cat, health] = category(cats, aqi);
  const show = (r) => (r ? `${r.index}${r.beyond ? '+' : ''}` : '—');
  return {
    rows: [
      top[5].beyond ? { label: 'AQI', value: '500+ (beyond the scale)' } : { label: 'AQI', value: aqi, fmt: 'int' },
      { label: 'Category', value: cat },
      { label: 'Prominent pollutant', value: top[1] },
      { label: 'Health impact', value: health },
    ],
    table: { head: ['Pollutant', 'Concentration', 'Averaging', 'Sub-index', 'Category'], rows: subs.map(([, name, unit, avg, c, r]) => [name, `${c} ${unit}`, avg, show(r), r ? category(cats, r.index)[1] : 'Out of range']) },
    note: noteFn(valid),
  };
}
