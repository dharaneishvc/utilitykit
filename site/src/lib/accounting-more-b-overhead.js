// Reapportionment of service department overheads: direct, step, repeated and simultaneous (reciprocal) methods. Pure: no DOM access.

import { UserError, fail, round, sum } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { parseRows } from './finance-core.js';

const MAX_DEPARTMENTS = 10;
export const MAX_ROUNDS = 100;
export const METHODS = [
  ['direct', 'Direct'],
  ['step', 'Step'],
  ['repeated', 'Repeated distribution'],
  ['simultaneous', 'Simultaneous equations'],
];

const same = (a, b) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');
const indexOf = (depts, name) => depts.findIndex((d) => same(d.name, name));

/** "department, P or S, primary overhead" lines → [{ name, service, primary }]. */
export function parseDepartments(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  if (lines.length < 3 || lines.length > MAX_DEPARTMENTS) fail(`Enter 3 to ${MAX_DEPARTMENTS} departments, one per line`);
  const depts = lines.map((line, i) => {
    const [name, type, amount, ...extra] = line.split(/\s*[,\t;|]\s*/);
    if (!name || type == null || amount == null || extra.length) fail(`Department ${i + 1}: expected "name, P or S, primary overhead" ("${line.slice(0, 40)}")`);
    const kind = type.trim().toUpperCase()[0];
    if (kind !== 'P' && kind !== 'S') fail(`Department ${i + 1}: the type must be P (production) or S (service)`);
    const primary = parseNumber(amount.replace(/₹/g, ''));
    if (!(primary >= 0)) fail(`Department ${i + 1}: the primary overhead must be a number, zero or more`);
    return { name: name.slice(0, 60), service: kind === 'S', primary };
  });
  if (depts.some((d, i) => indexOf(depts, d.name) !== i)) fail('Every department needs its own name');
  if (!depts.some((d) => d.service)) fail('Mark at least one department as S (service)');
  if (!depts.some((d) => !d.service)) fail('Mark at least one department as P (production)');
  return depts;
}

/**
 * One row per service department: "name, % to department 1, % to department 2, …", the columns following the department list.
 * Returns share[i][j], the fraction of service department i that goes to department j (null for production departments).
 */
export function parseShares(text, depts) {
  const share = depts.map(() => null);
  for (const { name, nums } of parseRows(text, { label: 'Share row', cols: depts.length, max: MAX_DEPARTMENTS })) {
    const i = indexOf(depts, name);
    if (i < 0) fail(`Share rows: "${name}" is not in the department list`);
    if (!depts[i].service) fail(`Share rows: ${name} is a production department; only service departments need a row`);
    if (share[i]) fail(`Share rows: ${name} appears twice`);
    if (nums.some((x) => x < 0 || x > 100)) fail(`${name}: every percentage must be between 0 and 100`);
    if (nums[i] !== 0) fail(`${name}: its share to itself (column ${i + 1}) must be 0`);
    const total = sum(nums);
    if (Math.abs(total - 100) > 0.01 + 1e-9) fail(`${name}: the shares add up to ${round(total, 4)}%, not 100%`);
    share[i] = nums.map((x) => x / total);
  }
  depts.forEach((d, i) => { if (d.service && !share[i]) fail(`Share rows: add a row for ${d.name}`); });
  return share;
}

/** Order for the step method: the names given first, then any service departments left out in their listed order. */
export function closingOrder(depts, text) {
  const order = [];
  for (const name of String(text ?? '').split(/\s*[,;|]\s*/).filter(Boolean)) {
    const i = indexOf(depts, name);
    if (i < 0 || !depts[i].service) fail(`Closing order: "${name.slice(0, 40)}" is not a service department`);
    if (order.includes(i)) fail(`Closing order: ${depts[i].name} is listed twice`);
    order.push(i);
  }
  depts.forEach((d, i) => { if (d.service && !order.includes(i)) order.push(i); });
  return order;
}

/** Move the balance of department `from` to the departments that `open` accepts, in proportion to its shares. */
function spread(bal, from, shares, open, where, name) {
  const weights = shares.map((s, j) => (j !== from && open(j) ? s : 0));
  const total = sum(weights);
  const amount = bal[from];
  if (!(total > 0) && amount !== 0) fail(`${name} gives no share to ${where}, so its cost cannot be spread this way`);
  if (total > 0) weights.forEach((w, j) => { bal[j] += (amount * w) / total; });
  bal[from] = 0;
  return amount;
}

const primaries = (depts) => depts.map((d) => d.primary);
const serviceIndexes = (depts) => depts.flatMap((d, i) => (d.service ? [i] : []));

/** Direct method: each service department's cost goes to the production departments only, in their relative shares. */
export function direct(depts, share) {
  const bal = primaries(depts);
  for (const i of serviceIndexes(depts)) spread(bal, i, share[i], (j) => !depts[j].service, 'any production department', depts[i].name);
  return { totals: bal };
}

/** Step method: close the service departments one at a time in `order`, each spreading over the departments not yet closed. */
export function step(depts, share, order) {
  const bal = primaries(depts);
  const closed = new Set();
  for (const i of order) {
    spread(bal, i, share[i], (j) => !closed.has(j), 'any department that is still open', depts[i].name);
    closed.add(i);
  }
  return { totals: bal };
}

/**
 * Repeated distribution: pass over the service departments in their listed order, each handing on its whole balance by its shares,
 * until every service balance is under ₹1 (or MAX_ROUNDS passes). What is left is spread directly over the production departments.
 */
export function repeated(depts, share) {
  const bal = primaries(depts);
  const services = serviceIndexes(depts);
  let rounds = 0;
  while (rounds < MAX_ROUNDS) {
    rounds++;
    for (const i of services) {
      const amount = bal[i];
      bal[i] = 0;
      share[i].forEach((s, j) => { bal[j] += amount * s; });
    }
    if (services.every((i) => bal[i] < 1)) break;
  }
  const capped = !services.every((i) => bal[i] < 1);
  const leftover = sum(services.map((i) => spread(bal, i, share[i], (j) => !depts[j].service, 'any production department', depts[i].name)));
  return { totals: bal, rounds, leftover, capped };
}

/** Solve a·x = b (a is n × n, b is the last column) by Gaussian elimination with partial pivoting. */
function solve(a) {
  const n = a.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) fail('The service departments only serve each other in a closed loop, so no cost reaches a production department: give one of them a share to a production department');
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = c + 1; r < n; r++) {
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = a[r][n];
    for (let k = r + 1; k < n; k++) s -= a[r][k] * x[k];
    x[r] = s / a[r][r];
  }
  return x;
}

/**
 * Simultaneous equations (reciprocal services): each service department's total cost is its primary overhead plus its share
 * of the other service departments' totals; production departments then take their shares of those totals.
 */
export function simultaneous(depts, share) {
  const services = serviceIndexes(depts);
  const cost = solve(services.map((i, r) => [...services.map((j, c) => (r === c ? 1 : 0) - share[j][i]), depts[i].primary]));
  const totals = depts.map((d, k) => (d.service ? 0 : d.primary + sum(services.map((j, c) => cost[c] * share[j][k]))));
  return { totals, serviceCosts: services.map((i, c) => ({ name: depts[i].name, total: cost[c] })) };
}

/** Run the chosen methods; a method that cannot work for these shares comes back with its `error` instead of totals. */
export function reapportion(ids, depts, share, order) {
  const run = { direct: () => direct(depts, share), step: () => step(depts, share, order), repeated: () => repeated(depts, share), simultaneous: () => simultaneous(depts, share) };
  return METHODS.filter(([id]) => ids.includes(id)).map(([id, label]) => {
    try {
      return { id, label, ...run[id]() };
    } catch (e) {
      if (e instanceof UserError) return { id, label, error: e.message };
      throw e;
    }
  });
}
