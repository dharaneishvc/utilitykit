// Period-on-period growth of a pasted series. Pure: no DOM access.
import { fail } from '../core/kit.js';
import { lines, clip } from './stats-summary.js';
import { labelValue } from './stats-entry.js';

export const MAX_PERIODS = 60;

/** Lines "period, value" as [{ label, value }]; a line with only a number is labelled "Period i". */
export function parseSeries(text) {
  const rows = lines(text);
  if (rows.length < 2) fail('Enter at least 2 periods, one "period, value" pair per line');
  if (rows.length > MAX_PERIODS) fail(`At most ${MAX_PERIODS} periods`);
  return rows.map((line, i) => {
    const point = labelValue(line);
    if (!point) fail(`Line ${i + 1} ("${clip(line)}"): enter a period and a value, for example "2024, 143"`);
    return { label: point.label || `Period ${i + 1}`, value: point.value };
  });
}

/** Change from the previous period (null for the first) and the percentage change (null where the previous value is not above 0). */
export function periodChanges(values) {
  return {
    change: values.map((v, i) => (i ? v - values[i - 1] : null)),
    pct: values.map((v, i) => (i && values[i - 1] > 0 ? (100 * (v - values[i - 1])) / values[i - 1] : null)),
  };
}

/** Index (first = 100), cumulative % change, total % change and compound growth per period; every value must be above 0. */
export function compound(values) {
  const index = values.map((v) => (100 * v) / values[0]);
  return {
    index,
    cumulative: index.map((x) => x - 100),
    total: index.at(-1) - 100,
    cagr: 100 * ((values.at(-1) / values[0]) ** (1 / (values.length - 1)) - 1),
  };
}
