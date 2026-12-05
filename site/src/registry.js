// Loads category modules and validates tool definitions. Pure: no DOM access.

import { CATEGORIES } from './categories.js';
import { INPUT_TYPES } from './core/engine.js';

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TYPES = new Set(['calc', 'units', 'table', 'custom']);
const TYPE_BY_CODE = { '': 'calc', u: 'units', t: 'table', c: 'custom' };

/** Decode the compact generated catalog (see scripts/gen.mjs) into tool metadata objects. */
export function expandCatalog(data) {
  const out = [];
  for (const [cat, groups] of Object.entries(data)) {
    for (const [group, rows] of groups) {
      for (const [id, name, desc, code] of rows) out.push({ id, cat, group, name, desc, type: TYPE_BY_CODE[code] });
    }
  }
  return out;
}

/** Add keywords and unit aliases from the generated search data (one row per catalog row, in catalog order). */
export function attachSearchData(tools, rows) {
  tools.forEach((t, i) => {
    const [keywords = [], us] = rows[i] || [];
    t.keywords = keywords;
    if (us) t.units = us.map(([uid, label, ...aliases]) => ({ id: uid, label, aliases }));
  });
  return tools;
}

/** Returns a list of problems with a tool definition (empty when valid). */
export function validateTool(t) {
  const p = [];
  if (!ID_RE.test(t.id || '')) p.push('id must be kebab-case');
  if (!t.name) p.push('name required');
  if (!t.desc) p.push('desc required');
  if (!t.group) p.push('group required');
  if (!TYPES.has(t.type)) p.push(`unknown type "${t.type}"`);
  if (t.type === 'calc') {
    if (typeof t.compute !== 'function') p.push('compute() required');
    const ids = new Set();
    for (const i of t.inputs || []) {
      if (!i.id || ids.has(i.id)) p.push(`duplicate/missing input id "${i.id}"`);
      ids.add(i.id);
      if (!INPUT_TYPES.has(i.type)) p.push(`input ${i.id}: unknown type "${i.type}"`);
      if (i.type === 'select' && !(i.options || []).length) p.push(`input ${i.id}: options required`);
    }
  }
  if (t.type === 'units') {
    if (!Array.isArray(t.units) || t.units.length < 2) p.push('units needs ≥ 2 units');
    const ids = new Set();
    for (const u of t.units || []) {
      const id = Array.isArray(u) ? u[0] : u.id;
      if (ids.has(id)) p.push(`duplicate unit "${id}"`);
      ids.add(id);
      if (Array.isArray(u) && !(u[2] > 0)) p.push(`unit ${id}: factor must be > 0`);
      if (!Array.isArray(u) && (typeof u.to !== 'function' || typeof u.from !== 'function')) p.push(`unit ${id}: to/from required`);
    }
  }
  if (t.type === 'table' && !t.head) p.push('head required');
  if (t.type === 'custom' && typeof t.render !== 'function') p.push('render() required');
  return p;
}

const loaders = {
  units: () => import('./tools/units.js'),
  sizes: () => import('./tools/sizes.js'),
  numbers: () => import('./tools/numbers.js'),
  math: () => import('./tools/math.js'),
  geometry: () => import('./tools/geometry.js'),
  engmath: () => import('./tools/engmath.js'),
  stats: () => import('./tools/stats.js'),
  finance: () => import('./tools/finance.js'),
  validators: () => import('./tools/validators.js'),
  datetime: () => import('./tools/datetime.js'),
  health: () => import('./tools/health.js'),
  education: () => import('./tools/education.js'),
  physics: () => import('./tools/physics.js'),
  chemistry: () => import('./tools/chemistry.js'),
  biology: () => import('./tools/biology.js'),
  electrical: () => import('./tools/electrical.js'),
  engineering: () => import('./tools/engineering.js'),
  cs: () => import('./tools/cs.js'),
  home: () => import('./tools/home.js'),
  vehicles: () => import('./tools/vehicles.js'),
  agriculture: () => import('./tools/agriculture.js'),
  economics: () => import('./tools/economics.js'),
  accounting: () => import('./tools/accounting.js'),
  business: () => import('./tools/business.js'),
  everyday: () => import('./tools/everyday.js'),
  science: () => import('./tools/science.js'),
  creative: () => import('./tools/creative.js'),
  clinical: () => import('./tools/clinical.js'),
  sports: () => import('./tools/sports.js'),
  languages: () => import('./tools/languages.js'),
  humanities: () => import('./tools/humanities.js'),
  text: () => import('./tools/text.js'),
};

// Large categories keep newer tools in extra modules ("packs", tools/<category>-<topic>.js) that load together with the category.
const packs = {
  math: ['math-aptitude', 'math-advanced', 'math-school', 'math-school-b', 'math-keypad', 'math-tables'],
  numbers: ['numbers-tables'],
  geometry: ['geometry-more', 'geometry-more-b'],
  engmath: ['engmath-special', 'engmath-signals', 'engmath-signals-b'],
  stats: ['stats-advanced', 'stats-more', 'stats-more-b'],
  datetime: ['datetime-careers'],
  physics: ['physics-advanced', 'physics-more', 'physics-more-b', 'physics-tables'],
  chemistry: ['chemistry-lab', 'chemistry-more', 'chemistry-more-b', 'chemistry-process', 'chemistry-process-b', 'chemistry-tables'],
  biology: ['biology-lab', 'biology-more', 'biology-more-b', 'biology-tables'],
  science: ['science-earth', 'science-more', 'science-more-b', 'science-tables'],
  cs: ['cs-theory', 'cs-theory-b', 'cs-systems', 'cs-systems-b', 'cs-tables', 'cs-ciphers'],
  electrical: ['electrical-design', 'electrical-design-b', 'electrical-power', 'electrical-power-b', 'electrical-tables'],
  engineering: ['engineering-structures', 'engineering-structures-b', 'engineering-water-soil', 'engineering-water-soil-b', 'engineering-thermal', 'engineering-thermal-b', 'engineering-tables'],
  finance: ['finance-pay', 'finance-more', 'finance-more-b'],
  accounting: ['accounting-more', 'accounting-more-b', 'accounting-partnership'],
  economics: ['economics-more', 'economics-more-b'],
  business: ['business-more', 'business-more-b'],
  health: ['health-more', 'health-tables'],
  clinical: ['clinical-dosing', 'clinical-dosing-b', 'clinical-lab', 'clinical-lab-b'],
  sports: ['sports-b'],
  humanities: ['humanities-b', 'humanities-tables'],
  languages: ['languages-b', 'languages-tables', 'languages-scripts'],
  agriculture: ['agriculture-more', 'agriculture-more-b'],
  education: ['education-aptitude', 'education-sheets', 'education-more', 'education-more-b'],
  home: ['home-crafts'],
  sizes: ['sizes-more', 'sizes-more-b'],
  everyday: ['everyday-more', 'everyday-more-b'],
  creative: ['creative-more', 'creative-more-b'],
};

const loadModules = (cat) => Promise.all([loaders[cat](), ...(packs[cat] ?? []).map((name) => import(`./tools/${name}.js`))]).then((mods) => mods.flatMap((m) => m.default));

const loaded = new Map(); // cat → Promise<tools[]>

/** Load (once) and validate one category; invalid tools are logged and skipped. */
export function loadCategory(cat) {
  if (!loaded.has(cat)) {
    if (!loaders[cat]) return Promise.reject(new Error(`unknown category "${cat}"`));
    const p = loadModules(cat).then((list) => collect([[cat, list]], false));
    p.catch(() => loaded.delete(cat)); // a failed import (offline, bad deploy) can be retried
    loaded.set(cat, p);
  }
  return loaded.get(cat);
}

function collect(mods, strict, errors = []) {
  const tools = [];
  const seen = new Set();
  for (const [cat, list] of mods) {
    for (const t of list || []) {
      const probs = validateTool(t);
      if (seen.has(t.id)) probs.push('duplicate tool id');
      if (probs.length) { errors.push(`${cat}/${t.id}: ${probs.join('; ')}`); continue; }
      seen.add(t.id);
      t.cat = cat;
      tools.push(t);
    }
  }
  if (errors.length) {
    if (strict) throw new Error(`Registry errors:\n${errors.join('\n')}`);
    console.error('UtilityKit registry errors:', errors);
  }
  return tools;
}

/**
 * Load tools for the given categories (default: all).
 * strict=true throws on any load/validation problem (tests); otherwise problems are logged and skipped.
 */
export async function loadTools({ cats = CATEGORIES.map((c) => c.id), strict = false } = {}) {
  const errors = [];
  const mods = await Promise.all(
    cats.map((cat) => loadModules(cat).then((list) => [cat, list], (e) => { errors.push(`${cat}: ${e.message}`); return [cat, []]; })),
  );
  return collect(mods, strict, errors);
}
