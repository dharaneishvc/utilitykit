// Conduit fill and CCTV storage sizing for the wiring tools. Pure: no DOM access.
import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

const disc = (d) => (Math.PI * d * d) / 4;

/** Non-blank lines of `text` split into cells on commas, semicolons or spaces. */
function cellLines(text, label, max) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail(`${label}: enter at least one line`);
  if (lines.length > max) fail(`${label}: enter at most ${max} lines`);
  return lines.map((l) => l.split(/[\s,;]+/).filter(Boolean));
}

// ---- Conduit fill ----

/** Fill limit (%) by number of cables: NEC Chapter 9 Table 1 (53% for one, 31% for two, 40% for three or more). */
export const autoLimit = (count) => (count === 1 ? 53 : count === 2 ? 31 : 40);

/** Parse "overall diameter mm, number of cables" lines (the number defaults to 1). */
export function parseCables(text) {
  return cellLines(text, 'Cables', 20).map((cells, i) => {
    const [d, n = 1] = cells.map(parseNumber);
    const where = `Cables, line ${i + 1}`;
    if (cells.length > 2 || !Number.isFinite(d) || !Number.isFinite(n)) fail(`${where}: use "diameter in mm, number of cables", for example 3.6, 6`);
    if (!(d >= 0.1 && d <= 200)) fail(`${where}: the diameter must be from 0.1 to 200 mm`);
    if (!Number.isInteger(n) || n < 1 || n > 1000) fail(`${where}: the number of cables must be a whole number from 1 to 1000`);
    return { d, n };
  });
}

/** Parse "nominal size mm, inner diameter mm" lines into conduit sizes, smallest bore first. */
export function parseConduits(text) {
  return cellLines(text, 'Conduit sizes', 30)
    .map((cells, i) => {
      const [size, id] = cells.map(parseNumber);
      const where = `Conduit sizes, line ${i + 1}`;
      if (cells.length !== 2 || !Number.isFinite(size) || !Number.isFinite(id)) fail(`${where}: use "nominal size in mm, inner diameter in mm", for example 20, 17`);
      if (!(size > 0 && size <= 1000 && id > 0 && id <= 500)) fail(`${where}: the nominal size must be above 0 and the inner diameter from above 0 to 500 mm`);
      return { size, id };
    })
    .sort((a, b) => a.id - b.id);
}

/**
 * Fill of every conduit by `cables` ({ d, n }), the smallest conduit within the limit, and how many more cables of the
 * largest diameter still fit in that one. `limit` is a fixed percentage, or null for the limit that matches the cable count.
 */
export function conduitFill({ cables, conduits, limit }) {
  const count = cables.reduce((s, c) => s + c.n, 0);
  const area = cables.reduce((s, c) => s + c.n * disc(c.d), 0);
  const allowed = (n) => limit ?? autoLimit(n);
  const rows = conduits.map((c) => {
    const bore = disc(c.id);
    const fill = (100 * area) / bore;
    return { ...c, bore, fill, ok: fill <= allowed(count) + 1e-9 };
  });
  const pick = rows.find((r) => r.ok) ?? null;
  const biggest = Math.max(...cables.map((c) => c.d));
  let more = 0;
  if (pick) {
    const unit = disc(biggest);
    const fits = (n) => area + n * unit <= (allowed(count + n) / 100) * pick.bore + 1e-9;
    // The limit changes only for one and two cables, so 1 and 2 are checked on their own and the rest at the 3+ limit.
    const room = Math.floor(((allowed(3) / 100) * pick.bore - area) / unit + 1e-9);
    more = Math.max(0, ...[1, 2, room].filter((n) => n > 0 && fits(n)));
  }
  return { count, area, limit: allowed(count), rows, pick, biggest, more };
}

// ---- CCTV storage ----

/** Resolution presets: value, label and the H.264 bitrate (Mbps) of common vendor sizing guides at 15–25 fps. */
export const RESOLUTIONS = [['1', '1 MP (720p)', 1], ['2', '2 MP (1080p)', 2], ['4', '4 MP', 4], ['5', '5 MP', 5], ['8', '8 MP (4K)', 8]];
export const H265_FACTOR = 0.6; // H.265 needs about 40% less bitrate than H.264 for a similar picture

/** Stream bitrate (Mbps): the camera's own figure when given, otherwise the preset, reduced for H.265. */
export function streamBitrate({ res, own, codec }) {
  if (own != null) return own;
  const preset = RESOLUTIONS.find(([value]) => value === res)[2];
  return codec === 'h265' ? preset * H265_FACTOR : preset;
}

/** Storage and bandwidth for `cams` cameras at `mbps` each, recording `hours` a day (`share` = fraction of that time recorded). */
export function cctvStorage({ cams, mbps, hours, share, days, spare, diskTb }) {
  const gbPerDay = (mbps * 3600 * hours * share) / 8 / 1000;
  const margin = 1 + spare / 100;
  const totalTb = (gbPerDay * cams * days * margin) / 1000;
  return {
    gbPerDay,
    totalTb,
    disks: Math.max(1, Math.ceil(totalTb / diskTb - 1e-9)),
    bandwidth: cams * mbps,
    daysPerDisk: (diskTb * 1000) / (gbPerDay * cams * margin),
  };
}
