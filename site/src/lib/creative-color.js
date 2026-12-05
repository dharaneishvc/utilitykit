// Colour-space conversions, parsing, WCAG contrast and palettes. Pure: no DOM.

import { fail } from '../core/kit.js';

const clamp255 = (x) => Math.min(255, Math.max(0, Math.round(x)));

export const rgbToHex = ({ r, g, b }) => '#' + [r, g, b].map((x) => clamp255(x).toString(16).padStart(2, '0')).join('');

export function hexToRgb(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (/^[0-9a-f]{3,4}$/i.test(h)) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) fail('Enter a hex colour like #3366cc or #36c');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

/** RGB (0–255) → HSL (h 0–360, s/l 0–100). */
export function rgbToHsl({ r, g, b }) {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: hue(r, g, b, max, d), s: s * 100, l: l * 100 };
}

function hue(r, g, b, max, d) {
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function fromChroma(h, c, x, m) {
  const k = Math.floor((((h % 360) + 360) % 360) / 60);
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export function hslToRgb({ h, s, l }) {
  [s, l] = [s / 100, l / 100];
  const c = (1 - Math.abs(2 * l - 1)) * s;
  return fromChroma(h, c, c * (1 - Math.abs(((h / 60) % 2) - 1)), l - c / 2);
}

export function rgbToHsv({ r, g, b }) {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  return { h: hue(r, g, b, max, d), s: max === 0 ? 0 : (d / max) * 100, v: max * 100 };
}

export function hsvToRgb({ h, s, v }) {
  [s, v] = [s / 100, v / 100];
  const c = v * s;
  return fromChroma(h, c, c * (1 - Math.abs(((h / 60) % 2) - 1)), v - c);
}

/** Naive (device-independent) CMYK in percent. */
export function rgbToCmyk({ r, g, b }) {
  const k = 1 - Math.max(r, g, b) / 255;
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  const f = (x) => ((1 - x / 255 - k) / (1 - k)) * 100;
  return { c: f(r), m: f(g), y: f(b), k: k * 100 };
}

export const cmykToRgb = ({ c, m, y, k }) => ({ r: 255 * (1 - c / 100) * (1 - k / 100), g: 255 * (1 - m / 100) * (1 - k / 100), b: 255 * (1 - y / 100) * (1 - k / 100) });

const round = (x, dp = 0) => +x.toFixed(dp);
export const fmtRgb = ({ r, g, b }) => `rgb(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)})`;
export const fmtHsl = ({ h, s, l }) => `hsl(${round(h)}, ${round(s)}%, ${round(l)}%)`;
export const fmtHsv = ({ h, s, v }) => `hsv(${round(h)}, ${round(s)}%, ${round(v)}%)`;
export const fmtCmyk = ({ c, m, y, k }) => `cmyk(${round(c)}%, ${round(m)}%, ${round(y)}%, ${round(k)}%)`;

/** Parse #hex, rgb(), hsl(), hsv()/hsb(), cmyk() or "r, g, b" into integer RGB. */
export function parseColor(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (!s) fail('Enter a colour');
  const m = /^(rgba?|hsla?|hsv|hsb|cmyk)?\s*\(?\s*([^)]*?)\s*\)?$/.exec(s);
  const fn = m?.[1];
  if (!fn && /^#?[0-9a-f]{3,8}$/.test(s) && !/^\d{1,3}$/.test(s)) return hexToRgb(s);
  const parts = (m?.[2] ?? '').split(/[\s,/]+/).filter(Boolean).map((p) => {
    const n = parseFloat(p);
    if (!/^-?\d*\.?\d+(?:deg|%)?$/.test(p) || !Number.isFinite(n)) fail(`Could not read "${p.slice(0, 20)}" in the colour`);
    return n;
  });
  const need = fn === 'cmyk' ? 4 : 3;
  if (parts.length < need) fail('Use #3366cc, rgb(51, 102, 204), hsl(220, 60%, 50%), hsv(220, 75%, 80%) or cmyk(75%, 50%, 0%, 20%)');
  const [a, b, c, d] = parts;
  const pct = (x) => x >= 0 && x <= 100;
  let rgb;
  if (!fn || fn.startsWith('rgb')) {
    if (![a, b, c].every((x) => x >= 0 && x <= 255)) fail('RGB values must be 0–255');
    rgb = { r: a, g: b, b: c };
  } else if (fn === 'cmyk') {
    if (![a, b, c, d].every(pct)) fail('CMYK values must be 0–100%');
    rgb = cmykToRgb({ c: a, m: b, y: c, k: d });
  } else {
    if (![b, c].every(pct)) fail('Saturation and lightness/value must be 0–100%');
    rgb = fn.startsWith('hsl') ? hslToRgb({ h: a, s: b, l: c }) : hsvToRgb({ h: a, s: b, v: c });
  }
  return { r: clamp255(rgb.r), g: clamp255(rgb.g), b: clamp255(rgb.b) };
}

/** WCAG 2.x relative luminance (0–1). */
export function luminance({ r, g, b }) {
  const lin = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Palette of hex colours for a scheme. */
export function palette(rgb, scheme) {
  const { h, s, l } = rgbToHsl(rgb);
  const rot = (deg) => rgbToHex(hslToRgb({ h: (h + deg + 360) % 360, s, l }));
  switch (scheme) {
    case 'complementary': return [rgbToHex(rgb), rot(180)];
    case 'analogous': return [rot(-30), rgbToHex(rgb), rot(30)];
    case 'split': return [rgbToHex(rgb), rot(150), rot(210)];
    case 'triadic': return [rgbToHex(rgb), rot(120), rot(240)];
    case 'tetradic': return [rgbToHex(rgb), rot(90), rot(180), rot(270)];
    case 'monochrome': return [20, 35, 50, 65, 80].map((x) => rgbToHex(hslToRgb({ h, s, l: x })));
    case 'tints': return [0, 0.2, 0.4, 0.6, 0.8].map((t) => rgbToHex({ r: rgb.r + (255 - rgb.r) * t, g: rgb.g + (255 - rgb.g) * t, b: rgb.b + (255 - rgb.b) * t }));
    default: return [0, 0.2, 0.4, 0.6, 0.8].map((t) => rgbToHex({ r: rgb.r * (1 - t), g: rgb.g * (1 - t), b: rgb.b * (1 - t) }));
  }
}
