// Drainage-basin morphometry after Horton (1932, 1945), Strahler (1952, 1953, 1964), Miller (1953), Schumm (1956), Gravelius (1914) and Melton (1957). Pure: no DOM access.
import { fail, mean, sum } from '../core/kit.js';

const MAX_ORDERS = 12;

/** Schumm's (1956) classes of the elongation ratio. */
export const elongationClass = (re) => (re > 0.9 ? 'circular' : re >= 0.8 ? 'oval' : re >= 0.7 ? 'less elongated' : 'elongated');

/**
 * Stream-order statistics from the number and the total length of the streams of each order (order 1 first):
 * bifurcation ratios Rb = N(u) ÷ N(u+1), their mean weighted by N(u) + N(u+1) (Strahler 1953), and stream-length ratios RL = mean length(u) ÷ mean length(u-1).
 */
export function streamOrders(counts, lengths) {
  if (counts.length < 2 || counts.length > MAX_ORDERS) fail(`Enter the streams of 2 to ${MAX_ORDERS} orders`);
  if (lengths.length !== counts.length) fail(`Give one total length for each of the ${counts.length} stream orders, not ${lengths.length}`);
  if (counts.some((n, i) => i && n > counts[i - 1])) fail('The number of streams must fall from one order to the next: list order 1 first');
  if (counts.some((n) => !Number.isInteger(n))) fail('Stream numbers must be whole numbers');
  const means = lengths.map((length, i) => length / counts[i]);
  const rb = counts.slice(0, -1).map((n, i) => n / counts[i + 1]);
  const weights = counts.slice(0, -1).map((n, i) => n + counts[i + 1]);
  const rl = means.slice(1).map((m, i) => m / means[i]);
  return { means, rb, rl, rbMean: mean(rb), rbWeighted: sum(rb.map((r, i) => r * weights[i])) / sum(weights), rlMean: mean(rl) };
}

/** Linear and areal aspects: drainage density, stream frequency, drainage texture T = N1 ÷ P, constant of channel maintenance and length of overland flow. */
export function drainage(counts, lengths, area, perimeter) {
  const density = sum(lengths) / area;
  return { streams: sum(counts), length: sum(lengths), density, frequency: sum(counts) / area, texture: counts[0] / perimeter, constant: 1 / density, overland: 1 / (2 * density) };
}

/** Shape indices from the basin area (km²), perimeter (km) and length (km): form and shape factors, circularity, elongation and compactness. */
export function basinShape(area, perimeter, length) {
  return {
    formFactor: area / length ** 2,
    shapeFactor: length ** 2 / area,
    circularity: (4 * Math.PI * area) / perimeter ** 2,
    elongation: (2 * Math.sqrt(area / Math.PI)) / length,
    compactness: perimeter / (2 * Math.sqrt(Math.PI * area)),
  };
}

/** Relief ratio (relief in m ÷ basin length in m) and Melton's ruggedness number (drainage density × relief in km). */
export const reliefIndices = (relief, length, density) => ({ ratio: relief / (length * 1000), ruggedness: density * (relief / 1000) });
