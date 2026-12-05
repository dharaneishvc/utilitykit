const rad = (d) => (d * Math.PI) / 180;

/** Length of one degree of latitude and longitude (km) on the WGS-84 ellipsoid at latitude φ (series expansion). */
export function degreeLengths(lat) {
  const p = rad(lat);
  const latM = 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p) - 0.0023 * Math.cos(6 * p);
  const lonM = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
  return { lat: latM / 1000, lon: Math.max(0, lonM / 1000) };
}

/** Linear water-wave dispersion ω² = g·k·tanh(k·h), solved for k by Newton's method. Returns SI values. */
export function waveDispersion(T, h, g = 9.80665) {
  const w = (2 * Math.PI) / T;
  let k = (w * w) / (g * Math.sqrt(Math.tanh((w * w * h) / g)));
  for (let i = 0; i < 60; i++) {
    const th = Math.tanh(k * h);
    const f = g * k * th - w * w;
    const df = g * th + g * k * h * (1 - th * th);
    const step = f / df;
    k -= step;
    if (Math.abs(step) < 1e-14 * k) break;
  }
  const L = (2 * Math.PI) / k;
  const c = w / k;
  const kh2 = 2 * k * h;
  const n = kh2 > 700 ? 0.5 : 0.5 * (1 + kh2 / Math.sinh(kh2));
  return { k, L, c, cg: n * c };
}

/** 'HH:MM[:SS]' → minutes after midnight. */
export const clockMinutes = (s) => s.split(':').reduce((a, x, i) => a + +x * 60 ** (1 - i), 0);

/** Minutes after midnight (any value) → 'HH:MM:SS' plus a day-shift suffix such as ' (previous day)'. */
export function clockText(min) {
  const s = Math.round(min * 60);
  const day = Math.floor(s / 86400);
  const r = s - day * 86400;
  const p = (n) => String(n).padStart(2, '0');
  const shift = day === 0 ? '' : day === 1 ? ' (next day)' : day === -1 ? ' (previous day)' : ` (${day > 0 ? '+' : ''}${day} days)`;
  return `${p(Math.floor(r / 3600))}:${p(Math.floor((r % 3600) / 60))}:${p(r % 60)}${shift}`;
}

/** Signed minutes → '1 h 23 min 12 s'. */
export function minutesText(min) {
  const s = Math.round(Math.abs(min) * 60);
  const parts = [[Math.floor(s / 3600), 'h'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 's']].filter(([n]) => n);
  return parts.length ? parts.map(([n, u]) => `${n} ${u}`).join(' ') : '0 min';
}

/** Synodic period from two sidereal periods (same units): 1/S = |1/P₁ − 1/P₂|. */
export const synodicPeriod = (p1, p2) => 1 / Math.abs(1 / p1 - 1 / p2);

/** Sidereal period of a body from its synodic period S and the observer's sidereal period E. */
export const siderealPeriod = (S, E, inner) => 1 / (inner ? 1 / E + 1 / S : 1 / E - 1 / S);

/** Relativistic Doppler: β = v/c from redshift z, and back. */
export const zToBeta = (z) => ((1 + z) ** 2 - 1) / ((1 + z) ** 2 + 1);
export const betaToZ = (b) => Math.sqrt((1 + b) / (1 - b)) - 1;
