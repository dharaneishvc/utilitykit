// Index-number conversions for economics tools: base shifting, splicing, link relatives, chain indices and deflating. Pure.

import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

const MAX_VALUE = 1e12;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const find = (rows, label) => rows.find((r) => same(r.label, label));

/**
 * Lines "year, value" (or "year value") as [{ label, value }] in the order typed. A year can be any label, such as 2019-20,
 * and must be used once. Indices must be above zero; other values may be zero.
 */
export function parsePairs(text, { what, index = true, min = 2, max = 60 }) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  if (lines.length > max) fail(`${what}: enter at most ${max} lines`);
  if (lines.length < min) fail(`${what}: enter at least ${min} lines, one "year, value" pair on each`);
  const seen = new Set();
  return lines.map((line, k) => {
    const at = `${what}, line ${k + 1}`;
    let parts = line.split(/\s*[,\t;|]\s*/);
    if (parts.length === 1) parts = /^(.*\S)\s+(\S+)$/.exec(line)?.slice(1) ?? parts;
    if (parts.length !== 2 || !parts[0]) fail(`${at}: expected "year, value" ("${line.slice(0, 30)}")`);
    const value = parseNumber(parts[1].replace(/[₹$€£%]/g, ''));
    if (Number.isNaN(value)) fail(`${at}: "${parts[1].slice(0, 20)}" is not a number`);
    if (index ? !(value > 0) : !(value >= 0)) fail(`${at}: the ${index ? 'index must be more than zero' : 'value must be zero or more'}`);
    if (value > MAX_VALUE) fail(`${at}: the value is too large`);
    const label = parts[0].slice(0, 30);
    if (seen.has(label.toLowerCase())) fail(`${what}: ${label} appears twice`);
    seen.add(label.toLowerCase());
    return { label, value };
  });
}

/** The row of the base year; fails with the years available when the typed base is not among them. */
export function baseRow(rows, label) {
  if (!label.trim()) fail('Enter the base year: the year that becomes 100');
  return find(rows, label) ?? fail(`The base year "${label.trim().slice(0, 30)}" is not in the series. Years given: ${rows.slice(0, 8).map((r) => r.label).join(', ')}${rows.length > 8 ? ', …' : ''}`);
}

/** Base shifting: every index divided by the index of the new base year, times 100. */
export function shiftBase(rows, base) {
  const factor = 100 / base.value;
  return { factor, rows: rows.map((r) => ({ ...r, converted: r.value * factor })) };
}

/** Link relatives of a fixed-base series: each index over the previous one, times 100 (none for the first period). */
export const linkRelatives = (rows) => rows.map((r, k) => ({ ...r, link: k ? (r.value / rows[k - 1].value) * 100 : null }));

/** Chain index from link relatives, 100 in the base period; the first period's own link relative is not used. */
export function chainIndex(links, base) {
  const b = links.findIndex((r) => same(r.label, base.label));
  const chain = links.map(() => 100);
  for (let k = b + 1; k < links.length; k++) chain[k] = (links[k].value * chain[k - 1]) / 100;
  for (let k = b; k > 0; k--) chain[k - 1] = (chain[k] * 100) / links[k].value;
  return links.map((r, k) => ({ ...r, chain: chain[k] }));
}

/** Average growth per period (%) between two positive values over a number of periods, or null when it is not defined. */
export const averageGrowth = (first, last, periods) => (periods > 0 && first > 0 && last > 0 ? ((last / first) ** (1 / periods) - 1) * 100 : null);

/**
 * Splices an old series onto a new one at a year both have (the first shared year unless `link` names one). Onto the old base the new
 * series is multiplied by old ÷ new in that year; onto the new base the old series is multiplied by new ÷ old. The result uses the old
 * values up to the link year and the new values after it.
 */
export function splice(oldRows, newRows, { link, toNew }) {
  const shared = oldRows.filter((r) => find(newRows, r.label));
  if (!shared.length) fail('The two series have no year in common: they must overlap in at least one year to be spliced');
  const at = link ? find(shared, link) ?? fail(`The link year "${link.slice(0, 30)}" is not in both series`) : shared[0];
  const partner = find(newRows, at.label);
  const factor = toNew ? partner.value / at.value : at.value / partner.value;
  const before = oldRows.slice(0, oldRows.indexOf(at) + 1).map((r) => ({ label: r.label, old: r.value, new: find(newRows, r.label)?.value ?? null, value: toNew ? r.value * factor : r.value, from: r === at ? 'Link year' : 'Old series' }));
  const after = newRows.slice(newRows.indexOf(partner) + 1).map((r) => ({ label: r.label, old: find(oldRows, r.label)?.value ?? null, new: r.value, value: toNew ? r.value : r.value * factor, from: 'New series' }));
  return { at, factor, oldValue: at.value, newValue: partner.value, rows: [...before, ...after] };
}

/** Deflating: real value = nominal ÷ (index ÷ 100), with the index shifted so the base year is 100 (real values at that year's prices). */
export function deflate(values, index, base) {
  return values.map((v) => {
    const row = find(index, v.label) ?? fail(`There is no index for ${v.label}: add that year to the index series`);
    const rebased = (row.value / base.value) * 100;
    return { label: v.label, nominal: v.value, index: rebased, real: v.value / (rebased / 100) };
  });
}
