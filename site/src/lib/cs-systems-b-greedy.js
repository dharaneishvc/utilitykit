// Greedy algorithms traced step by step: fractional knapsack, job sequencing, activity selection, optimal merge. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { lines, checkName } from './cs-parse.js';

function num(token, where, label, { min = 0, max = 1e9, gt = null, int = false } = {}) {
  const x = Number(token.replace(/[−–]/g, '-'));
  if (!Number.isFinite(x) || x > max || (gt === null ? x < min : x <= gt) || (int && !Number.isInteger(x))) {
    fail(`${where}: ${label} must be ${int ? 'a whole number' : 'a number'} ${gt === null ? `from ${min}` : `above ${gt}`} to ${max}`);
  }
  return x;
}

/** One record per line; each must hold exactly `fields` values separated by spaces or commas. */
function records(text, { what, usage, fields, max }) {
  const ls = lines(text);
  if (!ls.length) fail(`Enter ${what}, one per line, as ${usage}`);
  if (ls.length > max) fail(`Enter at most ${max} ${what}`);
  return ls.map((line, i) => {
    const t = line.split(/[\s,;]+/).filter(Boolean);
    if (t.length !== fields) fail(`Line ${i + 1}: enter ${usage}`);
    return t;
  });
}

function uniqueName(token, i, seen) {
  checkName(token, `Line ${i + 1}`);
  if (seen.has(token)) fail(`Line ${i + 1}: the name "${token}" is used twice`);
  seen.add(token);
  return token;
}

export function parseItems(text) {
  return records(text, { what: 'items', usage: 'weight and value, e.g. 10 60', fields: 2, max: 30 }).map(([w, v], i) => ({
    id: i + 1,
    w: num(w, `Line ${i + 1}`, 'weight', { gt: 0 }),
    v: num(v, `Line ${i + 1}`, 'value'),
  }));
}

export function parseJobs(text) {
  const seen = new Set();
  return records(text, { what: 'jobs', usage: 'name, deadline and profit, e.g. J1 2 100', fields: 3, max: 30 }).map(([name, d, p], i) => ({
    index: i,
    name: uniqueName(name, i, seen),
    deadline: num(d, `Line ${i + 1}`, 'deadline', { min: 1, max: 1000, int: true }),
    profit: num(p, `Line ${i + 1}`, 'profit'),
  }));
}

export function parseActivities(text) {
  const seen = new Set();
  return records(text, { what: 'activities', usage: 'name, start and finish, e.g. A1 1 4', fields: 3, max: 40 }).map(([name, s, f], i) => {
    const act = { index: i, name: uniqueName(name, i, seen), start: num(s, `Line ${i + 1}`, 'start'), finish: num(f, `Line ${i + 1}`, 'finish') };
    if (act.finish <= act.start) fail(`Line ${i + 1}: finish must be after start`);
    return act;
  });
}

export function parseSizes(text) {
  const t = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (t.length < 2) fail('Enter at least two file sizes, e.g. 20, 30, 10, 5, 30');
  if (t.length > 30) fail('Enter at most 30 file sizes');
  return t.map((x) => num(x, 'File sizes', `"${x.slice(0, 12)}"`, { min: 1, int: true }));
}

const sameRatio = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(a, b);

/** Items in order of value ÷ weight (ties keep input order); whole items while they fit, then a fraction of the next. */
export function fractionalKnapsack(items, capacity) {
  const ranked = items
    .map((it) => ({ ...it, ratio: it.v / it.w }))
    .sort((a, b) => (sameRatio(a.ratio, b.ratio) ? a.id - b.id : b.ratio - a.ratio));
  let left = capacity;
  let total = 0;
  const steps = ranked.map((it) => {
    const taken = Math.min(it.w, left);
    const gain = taken === it.w ? it.v : (it.v * taken) / it.w;
    left -= taken;
    total += gain;
    return { ...it, taken, gain, left };
  });
  return { steps, total, used: capacity - left, left };
}

/** Jobs by profit (largest first), each into the latest free unit slot at or before its deadline. */
export function jobSequencing(jobs) {
  const slots = [];
  const steps = [...jobs].sort((a, b) => b.profit - a.profit || a.index - b.index).map((job) => {
    let t = job.deadline;
    while (t >= 1 && slots[t]) t--;
    if (t >= 1) slots[t] = job;
    return { job, slot: t >= 1 ? t : null, filled: slots.map((j, s) => `${s}: ${j.name}`).filter(Boolean) };
  });
  const placed = steps.filter((s) => s.slot).map((s) => ({ slot: s.slot, job: s.job })).sort((a, b) => a.slot - b.slot);
  return { steps, placed, profit: placed.reduce((sum, p) => sum + p.job.profit, 0), rejected: steps.filter((s) => !s.slot).map((s) => s.job) };
}

/** Activities by finish time; an activity is kept when it starts at or after the last chosen finish. */
export function activitySelection(acts) {
  let last = -Infinity;
  const steps = [...acts].sort((a, b) => a.finish - b.finish || a.index - b.index).map((act) => {
    const lastFinish = last;
    const chosen = act.start >= last;
    if (chosen) last = act.finish;
    return { act, lastFinish, chosen };
  });
  return { steps, chosen: steps.filter((s) => s.chosen).map((s) => s.act) };
}

/** Repeatedly merge the two smallest files; each merge costs the size of the merged file. */
export function optimalMerge(sizes) {
  let files = [...sizes].sort((a, b) => a - b);
  const steps = [];
  let total = 0;
  while (files.length > 1) {
    const [a, b, ...rest] = files;
    const merged = a + b;
    total += merged;
    const at = rest.findIndex((x) => x > merged);
    rest.splice(at < 0 ? rest.length : at, 0, merged);
    steps.push({ a, b, merged, total, left: rest });
    files = rest;
  }
  return { steps, total };
}
