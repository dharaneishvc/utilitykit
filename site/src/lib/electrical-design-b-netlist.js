// DC circuit solver: a SPICE-style netlist of resistors and independent sources, solved by modified nodal analysis,
// with a power balance and a Thevenin/Norton equivalent. Pure: no DOM access.
import { fail, UserError } from '../core/kit.js';
import { solve } from './engmath-num.js';
import { parseSI } from './electrical-si.js';

const MAX_ELEMENTS = 40;
const MAX_NODES = 20;
const KINDS = { R: [1e-6, 1e12], V: [-1e9, 1e9], I: [-1e9, 1e9] };
const GROUND = '0';

const nodeName = (token, where) => {
  const name = token.toLowerCase();
  if (!/^[a-z0-9_]{1,12}$/.test(name)) fail(`${where}: node names use letters, digits and underscore (up to 12 characters); 0 is ground`);
  return name === 'gnd' ? GROUND : name;
};

/** Parse "name node+ node− value" lines (R, V and I elements; node 0 or gnd is ground; * or # starts a comment line, ; a comment). */
export function parseNetlist(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.replace(/;.*$/, '').trim()).filter((l) => l && !/^[*#]/.test(l));
  if (!lines.length) fail('Netlist: enter at least one element, for example R1 1 0 1k');
  if (lines.length > MAX_ELEMENTS) fail(`Netlist: at most ${MAX_ELEMENTS} elements`);
  const names = new Set();
  const nodes = [];
  const index = (name) => {
    if (name === GROUND) return -1;
    if (!nodes.includes(name)) nodes.push(name);
    return nodes.indexOf(name);
  };
  const elements = lines.map((line, i) => {
    const where = `Netlist line ${i + 1}`;
    const t = line.split(/\s+/);
    if (t.length === 5 && /^dc$/i.test(t[3])) t.splice(3, 1);
    const kind = t[0][0].toUpperCase();
    const name = t[0].slice(0, 12);
    if (!KINDS[kind] || !/^\w{1,12}$/.test(t[0])) fail(`${where}: the name "${name}" must start with R, V or I (resistor, voltage source, current source) and have up to 12 letters or digits`);
    if (t.length !== 4) fail(`${where}: use name, first node, second node and value, for example ${kind}1 1 0 ${kind === 'R' ? '1k' : '5'}`);
    if (names.has(name.toLowerCase())) fail(`${where}: the name ${name} is used twice`);
    names.add(name.toLowerCase());
    const [a, b] = [nodeName(t[1], where), nodeName(t[2], where)];
    if (a === b) fail(`${where}: both ends of ${name} are on node ${a}`);
    const value = parseSI(t[3].replace(/meg$/i, 'M'));
    if (!Number.isFinite(value)) fail(`${where}: "${t[3].slice(0, 12)}" is not a value (use 1k, 2m, 4k7, 1e3 or 1meg)`);
    const [lo, hi] = KINDS[kind];
    if (value < lo || value > hi) fail(`${where}: the value of ${name} must be from ${kind === 'R' ? '1e-6 to 1e12 ohms' : '-1e9 to 1e9'}`);
    return { name, kind, a: index(a), b: index(b), value };
  });
  if (nodes.length > MAX_NODES) fail(`Netlist: at most ${MAX_NODES} nodes besides ground (it has ${nodes.length})`);
  if (!elements.some((e) => e.a < 0 || e.b < 0)) fail('Netlist: connect at least one element to node 0, the ground reference');
  return { elements, nodes };
}

/** Node indices of a "2 0" style port: two different nodes of the circuit, ground allowed. */
export function parsePort(text, nodes) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (!tokens.length) return null;
  if (tokens.length !== 2) fail('Port: enter two node names, for example 2 0');
  const port = tokens.map((token) => {
    const name = nodeName(token, 'Port');
    if (name === GROUND) return -1;
    const i = nodes.indexOf(name);
    if (i < 0) fail(`Port: node "${name}" is not in the netlist`);
    return i;
  });
  if (port[0] === port[1]) fail('Port: the two nodes must be different');
  return port;
}

const sets = (size) => {
  const parent = Array.from({ length: size }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  return { find, join: (a, b) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent[x] = y; return x !== y; } };
};

// Without a DC path to ground, or with a loop of ideal voltage sources, the equations have no unique solution.
function checkTopology(elements, nodes) {
  const ground = nodes.length;
  const slot = (i) => (i < 0 ? ground : i);
  const paths = sets(ground + 1);
  const volts = sets(ground + 1);
  for (const e of elements) {
    const [a, b] = [slot(e.a), slot(e.b)];
    if (e.kind === 'V' && !volts.join(a, b)) fail(`${e.name} closes a loop of ideal voltage sources, so the currents in it cannot be found: put a resistor in the loop`);
    if (e.kind !== 'I') paths.join(a, b);
  }
  const floating = nodes.find((_, i) => paths.find(i) !== paths.find(ground));
  if (floating !== undefined) fail(`Node ${floating} has no path to ground through resistors or voltage sources, so its voltage is undefined: connect it with a resistor`);
}

const trySolve = (A, b) => {
  try {
    return solve(A, b);
  } catch (e) {
    if (e instanceof UserError) fail('The circuit could not be solved: check for floating nodes, loops of ideal voltage sources and extreme resistor values');
    throw e;
  }
};

/**
 * Node voltages, element voltage, current (first node to second) and power (positive = absorbed), the power balance and,
 * for a `port` of two node indices, the Thevenin voltage and resistance and the Norton current.
 */
export function analyse({ elements, nodes }, port = null) {
  checkTopology(elements, nodes);
  const sources = elements.filter((e) => e.kind === 'V');
  const n = nodes.length;
  const size = n + sources.length;
  const A = Array.from({ length: size }, () => new Array(size).fill(0));
  const rhs = new Array(size).fill(0);
  const add = (i, j, v) => { if (i >= 0 && j >= 0) A[i][j] += v; };
  for (const e of elements) {
    if (e.kind === 'R') {
      const g = 1 / e.value;
      add(e.a, e.a, g);
      add(e.b, e.b, g);
      add(e.a, e.b, -g);
      add(e.b, e.a, -g);
    } else if (e.kind === 'I') {
      if (e.a >= 0) rhs[e.a] -= e.value;
      if (e.b >= 0) rhs[e.b] += e.value;
    }
  }
  sources.forEach((e, k) => {
    add(e.a, n + k, 1);
    add(n + k, e.a, 1);
    add(e.b, n + k, -1);
    add(n + k, e.b, -1);
    rhs[n + k] = e.value;
  });
  const x = trySolve(A, rhs);
  const at = (v, i) => (i < 0 ? 0 : v[i]);
  const results = elements.map((e) => {
    const volt = e.kind === 'V' ? e.value : at(x, e.a) - at(x, e.b);
    const current = e.kind === 'R' ? volt / e.value : e.kind === 'I' ? e.value : x[n + sources.indexOf(e)];
    return { ...e, volt, current, power: volt * current };
  });
  const clean = (values) => {
    const tiny = 1e-12 * Math.max(0, ...values.map(Math.abs));
    return (v) => (Math.abs(v) <= tiny ? 0 : v);
  };
  const [cleanV, cleanI, cleanP] = [
    clean([...x.slice(0, n), ...elements.map((e) => (e.kind === 'V' ? e.value : 0))]),
    clean(results.map((r) => r.current)),
    clean(results.map((r) => r.power)),
  ];
  const name = (i) => (i < 0 ? GROUND : nodes[i]);
  const supplied = results.reduce((s, r) => s + Math.max(0, -cleanP(r.power)), 0);
  const absorbed = results.reduce((s, r) => s + Math.max(0, cleanP(r.power)), 0);
  const out = {
    nodes: nodes.map((label, i) => ({ name: label, volt: cleanV(x[i]) })),
    elements: results.map((r) => ({ name: r.name, kind: r.kind, from: name(r.a), to: name(r.b), value: r.value, volt: cleanV(r.volt), current: cleanI(r.current), power: cleanP(r.power) })),
    supplied,
    absorbed,
    balanced: Math.abs(supplied - absorbed) <= 1e-9 * Math.max(supplied, absorbed),
    thevenin: null,
  };
  if (port) {
    const [a, b] = port;
    const probe = new Array(size).fill(0);
    if (a >= 0) probe[a] += 1;
    if (b >= 0) probe[b] -= 1;
    const y = trySolve(A, probe);
    const rth = at(y, a) - at(y, b);
    const vth = cleanV(at(x, a) - at(x, b));
    out.thevenin = { from: name(a), to: name(b), vth, rth: rth < 1e-9 ? 0 : rth, norton: rth < 1e-9 ? null : vth / rth };
  }
  return out;
}
