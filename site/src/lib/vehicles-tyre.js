// Tyre size parsing and geometry. Pure helpers, no DOM.

/**
 * Parse a tyre size such as "205/55 R16", "P215/65R15 95H", "LT245/75R16", "195/80-15" or flotation "31x10.50R15".
 * Returns { text, width (mm), aspect (%), rim (in), sidewall (mm), diameter (mm), circumference (mm), revsPerKm } or null.
 */
export function parseTyre(s) {
  const t = String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  let m = t.match(/^(?:P|LT|ST|T)?\s*(\d{3})\s*\/\s*(\d{2,3})\s*(?:Z?R|-|D|B)?\s*(\d{2}(?:\.\d)?)\b/);
  let width; let aspect; let rim; let diameter;
  if (m) {
    [width, aspect, rim] = [+m[1], +m[2], +m[3]];
    if (width < 100 || width > 500 || aspect < 20 || aspect > 120 || rim < 8 || rim > 30) return null;
    diameter = rim * 25.4 + 2 * width * aspect / 100;
  } else {
    m = t.match(/^(\d{2}(?:\.\d+)?)\s*X\s*(\d{1,2}(?:\.\d+)?)\s*(?:Z?R|-)?\s*(\d{2}(?:\.\d)?)\b/);
    if (!m) return null;
    const [D, W, R] = [+m[1], +m[2], +m[3]];
    if (D <= R || D > 60 || W < 5 || W > 25 || R < 10 || R > 30) return null;
    width = W * 25.4; rim = R; diameter = D * 25.4; aspect = (diameter - rim * 25.4) / 2 / width * 100;
  }
  const sidewall = (diameter - rim * 25.4) / 2;
  const circumference = Math.PI * diameter;
  return { text: t, width, aspect, rim, sidewall, diameter, circumference, revsPerKm: 1e6 / circumference };
}

/** Speed in km/h at an engine rpm for a gear ratio, final drive and tyre circumference (mm). */
export const speedAt = (rpm, gear, finalDrive, circMm) => (rpm * circMm * 60) / (gear * finalDrive * 1e6);
/** Engine rpm at a road speed (km/h). */
export const rpmAt = (kmh, gear, finalDrive, circMm) => (kmh * gear * finalDrive * 1e6) / (circMm * 60);
