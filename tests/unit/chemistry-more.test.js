import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/chemistry-more.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { parseFormula } from '../../site/src/lib/chemistry-formula.js';
import { CATIONS, ANIONS, CATION_BY_ID, ANION_BY_ID, crissCross, formulaMass, ionRows, pretty } from '../../site/src/lib/chemistry-ions.js';
import { shellCounts, ionShells, atomInfo } from '../../site/src/lib/chemistry-shells.js';
import { SERIES, ALKANE_ISOMERS, member } from '../../site/src/lib/chemistry-organic.js';
import { METALS, displacement, seriesRows } from '../../site/src/lib/chemistry-reactivity.js';
import { ionConcentrations, mixStrong } from '../../site/src/lib/chemistry-mixing.js';
import { parseRows, initialRates, concentrationTime, halfLives, kUnit, rateLaw } from '../../site/src/lib/chemistry-order.js';
import { NAMED_REACTIONS } from '../../site/src/lib/chemistry-named-reactions.js';
import { SALT_ANALYSIS } from '../../site/src/lib/chemistry-salt-analysis.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, label) => {
  const r = out(id, v).rows.find((x) => x.label === label);
  assert.ok(r, `${id}: no row "${label}"`);
  return r;
};
const val = (id, v, label) => row(id, v, label).value;
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);

const EXPECTED_IDS = [
  'ionic-formula-builder', 'atomic-structure-shells-valency', 'homologous-series-builder', 'reactivity-series-displacement',
  'ph-strong-acid-base-mixing', 'reaction-order-from-data', 'organic-named-reactions-table', 'salt-analysis-chart',
];

test('every tool sits in a chemistry topic and has tidy metadata', () => {
  const topics = CATEGORY_BY_ID.chemistry.topics;
  assert.deepEqual(tools.map((t) => t.id).sort(), EXPECTED_IDS.slice().sort());
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a chemistry topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.equal(t.name, t.name.charAt(0).toUpperCase() + t.name.slice(1));
  }
});

// ---------- ionic-formula-builder ----------

test('criss-cross gives the textbook formulas, names and masses', () => {
  const make = (c, a) => crissCross(CATION_BY_ID[c], ANION_BY_ID[a]);
  const cases = [
    ['Al', 'SO4', 'Al₂(SO₄)₃', 'aluminium sulphate', 342], ['Mg', 'OH', 'Mg(OH)₂', 'magnesium hydroxide', 58],
    ['NH4', 'SO4', '(NH₄)₂SO₄', 'ammonium sulphate', 132], ['Ca', 'PO4', 'Ca₃(PO₄)₂', 'calcium phosphate', 310],
    ['Na', 'Cl', 'NaCl', 'sodium chloride', 58.5], ['Fe3', 'SO4', 'Fe₂(SO₄)₃', 'iron(III) sulphate', 400],
    ['Fe2', 'SO4', 'FeSO₄', 'iron(II) sulphate', 152], ['Cu1', 'O', 'Cu₂O', 'copper(I) oxide', 143],
    ['K', 'Cr2O7', 'K₂Cr₂O₇', 'potassium dichromate', 294], ['Mg', 'N', 'Mg₃N₂', 'magnesium nitride', 100],
    ['Al', 'O', 'Al₂O₃', 'aluminium oxide', 102], ['Ca', 'CO3', 'CaCO₃', 'calcium carbonate', 100],
    ['Na', 'HCO3', 'NaHCO₃', 'sodium hydrogencarbonate', 84], ['Ca', 'NO3', 'Ca(NO₃)₂', 'calcium nitrate', 164],
    ['Na', 'CH3COO', 'CH₃COONa', 'sodium acetate', 82], ['Ca', 'CH3COO', '(CH₃COO)₂Ca', 'calcium acetate', 158],
    ['Pb', 'NO3', 'Pb(NO₃)₂', 'lead(II) nitrate', 331], ['Ag', 'Cl', 'AgCl', 'silver chloride', 143.5],
  ];
  for (const [c, a, text, name, mass] of cases) {
    const x = make(c, a);
    assert.equal(x.text, text, `${c}+${a}`);
    assert.equal(x.name, name);
    close(x.mass, mass, 1e-9);
  }
  const mg = make('Mg', 'SO4');
  assert.equal(mg.text, 'MgSO₄');
  assert.equal(mg.g, 2);
  assert.match(mg.working, /Mg²⁺ and SO₄²⁻ become Mg₂ and \(SO₄\)₂; divide by 2 to get Mg and SO₄/);
  assert.equal(make('Al', 'SO4').working, 'Al³⁺ and SO₄²⁻ become Al₂ and (SO₄)₃');
  assert.equal(make('Al', 'SO4').check, '2 × (+3) + 3 × (−2) = 0');
});

test('hydrogen compounds are written and named as acids, water and ammonia', () => {
  const make = (a) => crissCross(CATION_BY_ID.H, ANION_BY_ID[a]);
  const cases = {
    Cl: ['HCl', 'hydrogen chloride (hydrochloric acid)'], SO4: ['H₂SO₄', 'sulphuric acid'], NO3: ['HNO₃', 'nitric acid'],
    PO4: ['H₃PO₄', 'phosphoric acid'], CO3: ['H₂CO₃', 'carbonic acid'], HCO3: ['H₂CO₃', 'carbonic acid'], HSO4: ['H₂SO₄', 'sulphuric acid'],
    OH: ['H₂O', 'water (hydrogen oxide)'], O: ['H₂O', 'water (hydrogen oxide)'], N: ['NH₃', 'ammonia (hydrogen nitride)'],
    S: ['H₂S', 'hydrogen sulphide'], CH3COO: ['CH₃COOH', 'acetic acid (ethanoic acid)'], CN: ['HCN', 'hydrogen cyanide (hydrocyanic acid)'],
  };
  for (const [a, [text, name]] of Object.entries(cases)) {
    assert.equal(make(a).text, text, a);
    assert.equal(make(a).name, name, a);
  }
  assert.match(make('OH').working, /written as H₂O$/);
  close(make('SO4').mass, 98, 1e-9);
});

test('every cation and anion pair is neutral, reduced and has the right atom counts', () => {
  assert.equal(CATIONS.length, 20);
  assert.equal(ANIONS.length, 21);
  const counts = (ion) => parseFormula(ion.f).counts;
  for (const c of CATIONS) {
    for (const a of ANIONS) {
      const x = crissCross(c, a);
      assert.equal(x.nc * c.z, x.na * a.z, `${c.id}+${a.id} charge`);
      assert.equal(x.g, c.z / x.na, `${c.id}+${a.id} reduced`);
      const want = new Map();
      for (const [el, n] of counts(c)) want.set(el, (want.get(el) || 0) + n * x.nc);
      for (const [el, n] of counts(a)) want.set(el, (want.get(el) || 0) + n * x.na);
      assert.deepEqual([...parseFormula(x.formula).counts].sort(), [...want].sort(), `${c.id}+${a.id} atoms in ${x.formula}`);
      assert.ok(Number.isFinite(x.mass) && x.mass > 0);
    }
  }
});

test('ionic-formula-builder tool: defaults, table and every selectable ion', () => {
  const o = out('ionic-formula-builder');
  assert.deepEqual(o.rows.map((r) => r.label), ['Formula', 'Name', 'Criss-cross working', 'Charge check', 'Ion ratio', 'Formula unit mass']);
  assert.equal(o.rows[0].value, 'Al₂(SO₄)₃');
  assert.equal(o.rows[4].value, '2 : 3');
  assert.equal(o.rows[5].value, 342);
  assert.equal(o.table.rows.length, 41);
  assert.deepEqual(o.table.rows.find((r) => r[0] === 'Al³⁺'), ['Al³⁺', 'aluminium', '+3', 3, 'Al₂O₃ (aluminium oxide)']);
  assert.deepEqual(o.table.rows.find((r) => r[0] === 'SO₄²⁻'), ['SO₄²⁻', 'sulphate', '−2', 2, 'Na₂SO₄ (sodium sulphate)']);
  for (const r of ionRows()) assert.equal(r[3], Math.abs(parseInt(r[2].replace('−', '-'), 10)));
  assert.equal(val('ionic-formula-builder', { cation: 'NH4', anion: 'OH' }, 'Name'), 'ammonium hydroxide');
  assert.equal(val('ionic-formula-builder', { cation: 'nope', anion: 'nope' }, 'Formula'), 'Al₂(SO₄)₃');
  assert.equal(formulaMass('Al2(SO4)3'), 342);
  assert.equal(pretty('Ca3(PO4)2'), 'Ca₃(PO₄)₂');
});

// ---------- atomic-structure-shells-valency ----------

const NCERT_SHELLS = [[1], [2], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8], [2, 8, 1], [2, 8, 2], [2, 8, 3], [2, 8, 4], [2, 8, 5], [2, 8, 6], [2, 8, 7], [2, 8, 8], [2, 8, 8, 1], [2, 8, 8, 2]];

test('shell counts for Z = 1 to 20 match the NCERT table and the Bohr–Bury rule', () => {
  NCERT_SHELLS.forEach((shells, i) => assert.deepEqual(shellCounts(i + 1), shells, `Z = ${i + 1}`));
  for (let z = 1; z <= 20; z++) assert.deepEqual(shellCounts(z), [Math.min(z, 2), Math.min(Math.max(z - 2, 0), 8), Math.min(Math.max(z - 10, 0), 8), Math.max(z - 18, 0)].filter((n, k) => n || k === 0));
  assert.deepEqual(shellCounts(21), [2, 8, 9, 2]);
  assert.deepEqual(shellCounts(24), [2, 8, 13, 1]);
  assert.deepEqual(shellCounts(29), [2, 8, 18, 1]);
  assert.deepEqual(shellCounts(36), [2, 8, 18, 8]);
  for (let z = 1; z <= 36; z++) assert.equal(shellCounts(z).reduce((a, b) => a + b, 0), z);
});

test('ions lose electrons from the outermost shell and gain them up to an octet', () => {
  assert.deepEqual(ionShells(shellCounts(11), 1), [2, 8]);
  assert.deepEqual(ionShells(shellCounts(13), 3), [2, 8]);
  assert.deepEqual(ionShells(shellCounts(20), 2), [2, 8, 8]);
  assert.deepEqual(ionShells(shellCounts(26), 3), [2, 8, 13]);
  assert.deepEqual(ionShells(shellCounts(17), -1), [2, 8, 8]);
  assert.deepEqual(ionShells(shellCounts(8), -2), [2, 8]);
  assert.deepEqual(ionShells(shellCounts(7), -3), [2, 8]);
  assert.deepEqual(ionShells(shellCounts(1), -1), [2]);
  assert.deepEqual(ionShells(shellCounts(1), 1), []);
  assert.deepEqual(ionShells(shellCounts(18), -1), [2, 8, 8, 1]);
});

test('valency, type, ion formed and notation follow the Class 9-10 rules', () => {
  const valency = { H: 1, He: 0, Li: 1, Be: 2, B: 3, C: 4, N: 3, O: 2, F: 1, Ne: 0, Na: 1, Mg: 2, Al: 3, Si: 4, P: 3, S: 2, Cl: 1, Ar: 0, K: 1, Ca: 2 };
  for (let z = 1; z <= 20; z++) {
    const x = atomInfo(z, null, 0);
    assert.equal(x.valency, valency[x.symbol], x.symbol);
  }
  assert.equal(atomInfo(17, null, 0).ion, 'Cl⁻ by gaining 1 electron');
  assert.equal(atomInfo(12, null, 0).ion, 'Mg²⁺ by losing 2 electrons');
  assert.equal(atomInfo(8, null, 0).ion, 'O²⁻ by gaining 2 electrons');
  assert.equal(atomInfo(7, null, 0).ion, 'N³⁻ by gaining 3 electrons');
  assert.match(atomInfo(6, null, 0).ion, /covalent/);
  assert.match(atomInfo(18, null, 0).ion, /^None/);
  assert.equal(atomInfo(17, null, 0).notation, '³⁵₁₇Cl');
  assert.equal(atomInfo(17, 37, -1).notation, '³⁷₁₇Cl⁻');
  assert.equal(atomInfo(11, null, 1).notation, '²³₁₁Na⁺');
  assert.deepEqual([5, 14, 32, 33, 2, 1, 11, 26].map((z) => atomInfo(z, null, 0).kind), ['metalloid', 'metalloid', 'metalloid', 'metalloid', 'noble gas', 'non-metal', 'metal', 'metal']);
  assert.match(String(atomInfo(26, null, 0).valency), /^variable \(common: 2, 3\)$/);
  assert.equal(atomInfo(35, null, 0).valency, 1);
  assert.equal(atomInfo(31, null, 0).valency, 3);
});

test('atomic-structure tool: chlorine defaults, isotopes, ions and checks', () => {
  const lab = (l, v = {}) => val('atomic-structure-shells-valency', v, l);
  assert.equal(lab('Element'), 'Chlorine (Cl)');
  assert.equal(lab('Protons'), 17);
  assert.equal(lab('Neutrons'), 18);
  assert.equal(lab('Electrons'), 17);
  assert.equal(lab('Electron distribution'), '2, 8, 7');
  assert.equal(lab('Valence electrons'), 7);
  assert.equal(lab('Valency'), 1);
  assert.equal(lab('Group and period'), 'Group 17, period 3');
  assert.equal(lab('Type'), 'non-metal');
  assert.equal(lab('Isotope notation'), '³⁵₁₇Cl');
  const o = out('atomic-structure-shells-valency');
  assert.deepEqual(o.table.rows, [['K (n = 1)', 2, 2], ['L (n = 2)', 8, 8], ['M (n = 3)', 18, 7]]);
  assert.equal(lab('Neutrons', { a: '37' }), 20);
  const anion = { z: '17', q: '-1' };
  assert.equal(lab('Electrons', anion), 18);
  assert.equal(lab('Electron distribution of the ion', anion), '2, 8, 8');
  assert.equal(lab('Outer shell', anion), '8 of 8: octet complete (stable)');
  assert.equal(lab('Electrons', { z: '11', q: '1' }), 10);
  assert.equal(lab('Electron distribution of the ion', { z: '20', q: '2' }), '2, 8, 8');
  assert.equal(lab('Electron distribution of the ion', { z: '1', q: '1' }), 'no electrons');
  assert.equal(out('atomic-structure-shells-valency', { z: '1', q: '1' }).table.rows.length, 1);
  assert.equal(lab('Valence electrons', { z: '20' }), 2);
  assert.equal(lab('Outer shell', { z: '2' }), '2 of 2: duplet complete');
  assert.match(lab('Valency', { z: '26' }), /variable/);
  fails('atomic-structure-shells-valency', { z: '17', a: '10' }, /cannot be less than the atomic number \(17\)/);
  fails('atomic-structure-shells-valency', { z: '3', q: '4' }, /has only 3/);
  fails('atomic-structure-shells-valency', { z: '37' }, /at most 36/);
  assert.equal(lab('Neutrons', { z: '1', a: '1' }), 0);
});

// ---------- homologous-series-builder ----------

test('alkane isomer counts agree with an independent count of trees (centroid method)', () => {
  const choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
  // Multisets of at most `branches` rooted trees, each of at most `maxSize` nodes, with `total` nodes in all.
  const multisets = (rooted, total, branches, maxSize) => {
    let dp = Array.from({ length: branches + 1 }, (_, b) => Array.from({ length: total + 1 }, (_, s) => (b === 0 && s === 0 ? 1 : 0)));
    for (let size = 1; size <= maxSize; size++) {
      const next = dp.map((r) => r.map(() => 0));
      for (let b = 0; b <= branches; b++) {
        for (let s = 0; s <= total; s++) {
          for (let c = 0; b + c <= branches && s + c * size <= total; c++) next[b + c][s + c * size] += dp[b][s] * choose(rooted[size] + c - 1, c);
        }
      }
      dp = next;
    }
    return dp.reduce((a, r) => a + r[total], 0);
  };
  const rooted = [0, 1];
  for (let k = 2; k <= 20; k++) rooted[k] = multisets(rooted, k - 1, 3, k - 1);
  const alkanes = (n) => multisets(rooted, n - 1, 4, Math.ceil(n / 2) - 1) + (n % 2 === 0 ? (rooted[n / 2] * (rooted[n / 2] + 1)) / 2 : 0);
  for (let n = 1; n <= 20; n++) assert.equal(ALKANE_ISOMERS[n - 1], alkanes(n), `C${n}H${2 * n + 2}`);
  assert.deepEqual(ALKANE_ISOMERS.slice(0, 12), [1, 1, 1, 2, 3, 5, 9, 18, 35, 75, 159, 355]);
});

test('series members: names, formulas, masses and condensed formulas for textbook cases', () => {
  const by = Object.fromEntries(SERIES.map((s) => [s.id, s]));
  const cases = [
    ['alkane', 4, 'butane', 'C₄H₁₀', 'CH₃CH₂CH₂CH₃', 58], ['alkane', 1, 'methane', 'CH₄', 'CH₄', 16], ['alkane', 6, 'hexane', 'C₆H₁₄', 'CH₃CH₂CH₂CH₂CH₂CH₃', 86],
    ['alkane', 8, 'octane', 'C₈H₁₈', 'CH₃(CH₂)₆CH₃', 114], ['alkane', 20, 'icosane', 'C₂₀H₄₂', 'CH₃(CH₂)₁₈CH₃', 282],
    ['alkene', 2, 'ethene', 'C₂H₄', 'CH₂=CH₂', 28], ['alkene', 3, 'propene', 'C₃H₆', 'CH₂=CHCH₃', 42], ['alkene', 4, 'butene', 'C₄H₈', 'CH₂=CHCH₂CH₃', 56],
    ['alkyne', 2, 'ethyne', 'C₂H₂', 'CH≡CH', 26], ['alkyne', 3, 'propyne', 'C₃H₄', 'CH≡CCH₃', 40],
    ['alcohol', 1, 'methanol', 'CH₄O', 'CH₃OH', 32], ['alcohol', 2, 'ethanol', 'C₂H₆O', 'CH₃CH₂OH', 46], ['alcohol', 3, 'propanol', 'C₃H₈O', 'CH₃CH₂CH₂OH', 60],
    ['aldehyde', 1, 'methanal', 'CH₂O', 'HCHO', 30], ['aldehyde', 2, 'ethanal', 'C₂H₄O', 'CH₃CHO', 44],
    ['ketone', 3, 'propanone', 'C₃H₆O', 'CH₃COCH₃', 58], ['ketone', 4, 'butanone', 'C₄H₈O', 'CH₃COCH₂CH₃', 72],
    ['acid', 1, 'methanoic acid', 'CH₂O₂', 'HCOOH', 46], ['acid', 2, 'ethanoic acid', 'C₂H₄O₂', 'CH₃COOH', 60],
    ['chloroalkane', 1, 'chloromethane', 'CH₃Cl', 'CH₃Cl', 50.5], ['chloroalkane', 2, 'chloroethane', 'C₂H₅Cl', 'CH₃CH₂Cl', 64.5], ['chloroalkane', 3, '1-chloropropane', 'C₃H₇Cl', 'CH₃CH₂CH₂Cl', 78.5],
    ['alkyl', 1, 'methyl', 'CH₃', 'CH₃–', 15], ['alkyl', 2, 'ethyl', 'C₂H₅', 'CH₃CH₂–', 29],
  ];
  for (const [id, n, name, formula, condensed, mass] of cases) {
    const m = member(by[id], n);
    assert.deepEqual([m.name, m.formula, m.condensed, m.mass], [name, formula, condensed, mass], `${id} ${n}`);
  }
  assert.equal(member(by.alkene, 5).full, 'pent-1-ene');
  assert.equal(member(by.ketone, 5).full, 'pentan-2-one');
  assert.equal(member(by.alcohol, 4).full, 'butan-1-ol');
});

test('every series: the condensed formula has the molecular formula and members differ by CH₂ = 14 u', () => {
  for (const s of SERIES) {
    let prev;
    for (let n = s.min; n <= 20; n++) {
      const m = member(s, n);
      const atoms = parseFormula(m.condensed.replace(/[=≡–]/g, '')).counts;
      assert.deepEqual([...atoms].sort(), [...parseFormula(m.formula).counts].sort(), `${s.id} ${n}: ${m.condensed} vs ${m.formula}`);
      assert.equal(atoms.get('C'), n);
      if (prev !== undefined) close(m.mass - prev, 14, 1e-9);
      prev = m.mass;
    }
  }
});

test('homologous-series-builder tool: defaults, states, isomers and limits', () => {
  const lab = (l, v = {}) => val('homologous-series-builder', v, l);
  assert.equal(lab('Name'), 'butane');
  assert.equal(lab('General formula'), 'CₙH₂ₙ₊₂');
  assert.equal(lab('Molecular formula'), 'C₄H₁₀');
  assert.equal(lab('Condensed formula'), 'CH₃CH₂CH₂CH₃');
  assert.equal(lab('Molar mass'), 58);
  assert.equal(lab('Structural isomers'), 2);
  assert.equal(lab('Difference between members'), 'CH₂ = 14 u');
  assert.equal(lab('Structural isomers', { n: '12' }), 355);
  assert.equal(lab('Structural isomers', { n: '20' }), 366319);
  assert.deepEqual([1, 4, 5, 17, 18].map((n) => lab('State at room temperature', { n: String(n) })), ['Gas', 'Gas', 'Liquid', 'Liquid', 'Waxy solid']);
  assert.match(lab('State at room temperature', { series: 'aldehyde', n: '2' }), /^Volatile liquid/);
  assert.equal(lab('State at room temperature', { series: 'aldehyde', n: '1' }), 'Gas');
  assert.equal(lab('State at room temperature', { series: 'acid', n: '10' }), 'Waxy solid');
  assert.match(lab('State at room temperature', { series: 'alkyl' }), /^Not a stable compound/);
  assert.equal(row('homologous-series-builder', { series: 'alkene', n: '4' }, 'Condensed formula').hint, 'straight chain, as but-1-ene');
  assert.ok(!out('homologous-series-builder', { series: 'alcohol' }).rows.some((r) => r.label === 'Structural isomers'));
  const t = out('homologous-series-builder').table;
  assert.equal(t.rows.length, 10);
  assert.deepEqual(t.rows[3], [4, 'butane', 'C₄H₁₀', 'CH₃CH₂CH₂CH₃', 58]);
  assert.deepEqual(out('homologous-series-builder', { series: 'ketone', n: '3' }).table.rows.map((r) => r[0]), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(out('homologous-series-builder', { n: '15' }).table.rows.length, 15);
  fails('homologous-series-builder', { series: 'alkene', n: '1' }, /Alkene needs at least 2 carbon atoms/);
  fails('homologous-series-builder', { series: 'alkyne', n: '1' }, /at least 2/);
  fails('homologous-series-builder', { series: 'ketone', n: '2' }, /at least 3/);
  fails('homologous-series-builder', { n: '21' }, /at most 20/);
  fails('homologous-series-builder', { n: '0' }, /at least 1/);
});

// ---------- reactivity-series-displacement ----------

const plain = (s) => s.replace(/[₀-₉]/g, (c) => c.charCodeAt(0) - 0x2080);
// Atom totals of one side of an equation written as "2Na + 2H₂O".
const atoms = (side) => {
  const total = new Map();
  for (const term of side.split(' + ')) {
    const [, k, formula] = /^(\d*)(.+)$/.exec(term);
    for (const [el, n] of parseFormula(plain(formula)).counts) total.set(el, (total.get(el) || 0) + (k ? Number(k) : 1) * n);
  }
  return [...total].sort();
};
const SYMBOLS = METALS.map((m) => m.symbol);
const ANIONS_USED = ['SO4', 'Cl', 'NO3'];

test('the reactivity series is in the NCERT order with hydrogen between lead and copper', () => {
  assert.deepEqual(SYMBOLS, ['K', 'Na', 'Ca', 'Mg', 'Al', 'Zn', 'Fe', 'Pb', 'Cu', 'Hg', 'Ag', 'Au']);
  const rows = seriesRows();
  assert.deepEqual(rows.map((r) => r[2]), ['K', 'Na', 'Ca', 'Mg', 'Al', 'Zn', 'Fe', 'Pb', '(H)', 'Cu', 'Hg', 'Ag', 'Au']);
  assert.deepEqual(rows.filter((r) => r[0] !== '').map((r) => r[0]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(rows.find((r) => r[2] === 'Zn')[5], 'Moderate: ZnCl₂ + H₂');
  assert.match(rows.find((r) => r[2] === 'Mg')[3], /^No reaction in cold water; reacts with hot water/);
  assert.match(rows.find((r) => r[2] === 'Fe')[4], /Fe₃O₄/);
  assert.match(rows.find((r) => r[2] === 'Au')[6], /free/);
});

test('displacement: textbook activities (NCERT 3.9 to 3.12) give the right equation and observation', () => {
  const eq = (a, b, anion = 'SO4') => displacement(a, b, anion).equation;
  assert.equal(eq('Zn', 'Cu'), 'Zn + CuSO₄ → ZnSO₄ + Cu');
  assert.equal(eq('Fe', 'Cu'), 'Fe + CuSO₄ → FeSO₄ + Cu');
  assert.equal(eq('Zn', 'Fe'), 'Zn + FeSO₄ → ZnSO₄ + Fe');
  assert.equal(eq('Al', 'Cu', 'Cl'), '2Al + 3CuCl₂ → 2AlCl₃ + 3Cu');
  assert.equal(eq('Cu', 'Ag', 'NO3'), 'Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag');
  assert.equal(eq('Zn', 'Pb', 'NO3'), 'Zn + Pb(NO₃)₂ → Zn(NO₃)₂ + Pb');
  assert.equal(eq('Mg', 'Al'), '3Mg + Al₂(SO₄)₃ → 3MgSO₄ + 2Al');
  assert.equal(eq('Cu', 'Zn'), 'Cu + ZnSO₄ → no reaction');
  assert.equal(eq('Ag', 'Cu', 'NO3'), 'Ag + Cu(NO₃)₂ → no reaction');
  const zn = displacement('Zn', 'Cu', 'SO4');
  assert.equal(zn.verdict, 'Yes');
  assert.equal(zn.word, 'zinc + copper(II) sulphate → zinc sulphate + copper');
  assert.equal(zn.observation, 'The blue solution fades to colourless; a deposit of reddish-brown copper forms on the zinc');
  assert.equal(displacement('Fe', 'Cu', 'SO4').observation, 'The blue solution turns pale green; a deposit of reddish-brown copper forms on the iron');
  assert.equal(displacement('Cu', 'Ag', 'NO3').observation, 'The colourless solution turns blue; a deposit of shiny silver crystals forms on the copper');
  assert.equal(displacement('Zn', 'Pb', 'NO3').observation, 'The solution stays colourless; a deposit of grey lead (feathery crystals) forms on the zinc');
  assert.equal(displacement('Cu', 'Zn', 'SO4').verdict, 'No');
  assert.match(displacement('Cu', 'Zn', 'SO4').reason, /below Zinc/);
});

test('displacement: every pair is a balanced equation exactly when the metal is above the other', () => {
  for (const a of SYMBOLS) {
    for (const b of SYMBOLS) {
      for (const anion of ANIONS_USED) {
        const d = displacement(a, b, anion);
        const label = `${a} + ${b} (${anion})`;
        assert.equal(d.reacts, SYMBOLS.indexOf(a) < SYMBOLS.indexOf(b), label);
        assert.doesNotMatch(JSON.stringify(d), /\bNaN\b|undefined|\bnull\b/, label);
        if (d.reacts) {
          const [left, right] = d.equation.split(' → ');
          assert.deepEqual(atoms(left), atoms(right), `${label}: ${d.equation}`);
        } else assert.match(d.equation, / → no reaction$/, label);
      }
    }
  }
  assert.match(displacement('Zn', 'Zn', 'SO4').reason, /same metal/);
  assert.equal(displacement('Zn', 'Zn', 'SO4').order, 'Zn is 6th of 12 (K is the most reactive)');
});

test('displacement: K, Na and Ca react with the water first; insoluble salts are flagged', () => {
  const na = displacement('Na', 'Cu', 'SO4');
  assert.equal(na.verdict, 'Yes, but the metal reacts with water first');
  assert.equal(na.water, '2Na + 2H₂O → 2NaOH + H₂');
  assert.equal(displacement('K', 'Zn', 'Cl').water, '2K + 2H₂O → 2KOH + H₂');
  assert.equal(displacement('Ca', 'Cu', 'Cl').water, 'Ca + 2H₂O → Ca(OH)₂ + H₂');
  assert.match(na.observation, /fizzes in the water/);
  assert.equal(displacement('Mg', 'Cu', 'SO4').water, undefined);
  assert.deepEqual(displacement('Ca', 'K', 'SO4').cautions, ['Calcium would still react with the water of the solution']);
  assert.deepEqual(displacement('Pb', 'Cu', 'SO4').cautions, ['PbSO₄ is insoluble in water: it coats the metal and slows the reaction']);
  assert.match(displacement('Zn', 'Ag', 'Cl').cautions[0], /^AgCl is insoluble in water, so a useful solution cannot be made; use the nitrate$/);
  assert.match(displacement('Zn', 'Au', 'SO4').cautions[0], /Gold\(III\) sulphate/);
  assert.deepEqual(displacement('Zn', 'Cu', 'SO4').cautions, []);
});

test('reactivity-series-displacement tool: defaults, table and the select lists', () => {
  const lab = (l, v = {}) => val('reactivity-series-displacement', v, l);
  assert.equal(lab('Reaction occurs?'), 'Yes');
  assert.equal(lab('Symbol equation'), 'Zn + CuSO₄ → ZnSO₄ + Cu');
  assert.equal(lab('Word equation'), 'zinc + copper(II) sulphate → zinc sulphate + copper');
  assert.equal(lab('Position in the series'), 'Zn is 6th and Cu is 9th of 12 (K is the most reactive)');
  assert.equal(lab('Symbol equation', { metal: 'Cu', salt: 'Zn' }), 'Cu + ZnSO₄ → no reaction');
  assert.equal(lab('Symbol equation', { metal: 'Mg', salt: 'Fe', anion: 'Cl' }), 'Mg + FeCl₂ → MgCl₂ + Fe');
  assert.equal(lab('Reaction with water', { metal: 'Na' }), '2Na + 2H₂O → 2NaOH + H₂');
  assert.equal(lab('Caution', { metal: 'Pb' }), 'PbSO₄ is insoluble in water: it coats the metal and slows the reaction');
  assert.equal(lab('Symbol equation', { metal: 'nope', salt: 'nope', anion: 'nope' }), 'Zn + CuSO₄ → ZnSO₄ + Cu');
  assert.ok(!out('reactivity-series-displacement').rows.some((r) => r.label === 'Caution' || r.label === 'Reaction with water'));
  const o = out('reactivity-series-displacement');
  assert.equal(o.table.rows.length, 13);
  assert.equal(o.table.rows[0].length, o.table.head.length);
  assert.deepEqual(tool('reactivity-series-displacement').inputs.map((i) => i.id), ['metal', 'salt', 'anion']);
});

// ---------- ph-strong-acid-base-mixing ----------

const MIX = 'ph-strong-acid-base-mixing';
const mixPh = (v) => val(MIX, v, 'pH');
const none = { c2: '0', v2: '0' };

test('strong acid and base pH: textbook dilutions and single solutions', () => {
  close(mixPh({ ...none, c1: '0.01' }), 2, 1e-6);
  close(mixPh({ ...none, c1: '0.005', n1: '2' }), 2, 1e-6);
  close(mixPh({ ...none, kind1: 'base', c1: '0.01' }), 12, 1e-6);
  close(mixPh({ ...none, kind1: 'base', c1: '0.005', n1: '2' }), 12, 1e-6);
  close(mixPh({ ...none, v1: '10', water: '90' }), 2, 1e-6);
  close(mixPh({ ...none, c1: '1', v1: '1', water: '999' }), 3, 1e-6);
  close(mixPh({ ...none, c1: '20' }), -Math.log10(20), 1e-9);
});

test('strong acid and base pH: very dilute solutions use the water balance (10⁻⁸ M HCl is 6.98, not 8)', () => {
  close(mixPh({ ...none, c1: '1e-8' }), 6.9783, 1e-3);
  close(mixPh({ ...none, kind1: 'base', c1: '1e-8' }), 7.0217, 1e-3);
  close(mixPh({ ...none, c1: '1e-7' }), 6.791, 1e-3);
  assert.match(out(MIX, { ...none, c1: '1e-8' }).note, /below 10⁻⁶ M/);
  assert.equal(out(MIX, { ...none, c1: '0.01' }).note, undefined);
  assert.equal(val(MIX, { ...none, c1: '1e-8' }, 'Nature'), 'Acidic');
  assert.equal(val(MIX, { ...none, kind1: 'base', c1: '1e-8' }, 'Nature'), 'Basic (alkaline)');
});

test('strong acid and base pH: neutralisation, excess and nature', () => {
  const lab = (l, v = {}) => val(MIX, v, l);
  close(mixPh(), 1.4771, 1e-4);
  assert.equal(lab('Excess H⁺'), 5);
  assert.equal(lab('H⁺ supplied'), 10);
  assert.equal(lab('OH⁻ supplied'), 5);
  assert.equal(lab('Total volume'), 150);
  assert.equal(lab('Nature'), 'Acidic');
  close(lab('Concentration of the excess'), 1 / 30, 1e-12);
  close(mixPh({ n1: '2', v2: '100' }), -Math.log10(0.05), 1e-9);
  close(mixPh({ v1: '25', v2: '75' }), 14 + Math.log10(0.05), 1e-9);
  assert.equal(lab('Excess OH⁻', { v1: '25', v2: '75' }), 5);
  assert.equal(lab('Nature', { v1: '25', v2: '75' }), 'Basic (alkaline)');
  close(mixPh({ v2: '100' }), 7, 1e-9);
  assert.equal(lab('Excess', { v2: '100' }), 'None: exactly neutralised');
  assert.equal(lab('Nature', { v2: '100' }), 'Neutral');
  assert.match(out(MIX, { v2: '100' }).note, /pKw ÷ 2 = 7/);
  assert.ok(!out(MIX, { v2: '100' }).rows.some((r) => r.label === 'Concentration of the excess'));
  close(mixPh({ kind2: 'acid', c2: '0.05', n2: '2', v2: '100' }), 1, 1e-9);
  close(mixPh({ kind1: 'base', kind2: 'base', c2: '0.05', n2: '2', v2: '100' }), 13, 1e-9);
  close(mixPh({ v2: '100', pkw: '13.6' }), 6.8, 1e-9);
  assert.equal(lab('Nature', { v2: '100', pkw: '13.6' }), 'Neutral');
  close(lab('pOH', { pkw: '13.6' }), 13.6 - mixPh({ pkw: '13.6' }), 1e-9);
});

test('strong acid and base pH: input limits and the exact water balance', () => {
  fails(MIX, { c1: '0' }, /greater than 0/);
  fails(MIX, { c1: '21' }, /at most 20/);
  fails(MIX, { v1: '0' }, /greater than 0/);
  fails(MIX, { n1: '4' }, /at most 3/);
  fails(MIX, { pkw: '16' }, /at most 15/);
  fails(MIX, { pkw: '11' }, /at least 12/);
  const { h, oh } = ionConcentrations(0, 1e-14);
  close(h, 1e-7, 1e-21);
  close(oh, 1e-7, 1e-21);
  close(ionConcentrations(-0.01, 1e-14).h, 1e-12, 1e-21);
  close(ionConcentrations(0.01, 1e-14).oh, 1e-12, 1e-21);
  for (const c of [1e-9, 1e-7, 1e-4, 0.1, 5, 20]) {
    for (const water of [0, 1e3, 1e6]) {
      for (const acid of [true, false]) {
        const m = mixStrong([{ acid, n: 2, c, v: 10 }, { acid: !acid, n: 1, c: c / 3, v: 40 }], water, 14);
        close(m.ph + m.poh, 14, 1e-9);
        assert.ok(Math.abs(m.h * m.oh - 1e-14) <= 1e-9 * 1e-14, `Kw at c=${c}, water=${water}`);
        assert.equal(m.ph < 7, m.net > 0);
      }
    }
  }
});

// ---------- reaction-order-from-data ----------

const ORDER = 'reaction-order-from-data';
const lines = (rows) => rows.map((r) => r.join(', ')).join('\n');
const rateTable = (k, orders, points) => points.map((p) => [...p, k * p.reduce((f, c, j) => f * c ** orders[j], 1)]);

test('units of k and the written rate law follow the order', () => {
  assert.equal(kUnit(0, 's'), 'mol L⁻¹ s⁻¹');
  assert.equal(kUnit(1, 's'), 's⁻¹');
  assert.equal(kUnit(2, 'min'), 'L mol⁻¹ min⁻¹');
  assert.equal(kUnit(3, 's'), 'L² mol⁻² s⁻¹');
  assert.equal(kUnit(0.5, 's'), 'mol^0.5 L^−0.5 s⁻¹');
  assert.equal(kUnit(2.5, 'h'), 'L^1.5 mol^−1.5 h⁻¹');
  assert.equal(rateLaw(['A', 'B'], [2, 1]), 'rate = k[A]²[B]');
  assert.equal(rateLaw(['A', 'B'], [0.5, 2]), 'rate = k[A]^0.5[B]²');
  assert.equal(rateLaw(['A', 'B'], [1, 0]), 'rate = k[A]');
  assert.equal(rateLaw(['A', 'B'], [-1, 1]), 'rate = k[A]⁻¹[B]');
  assert.equal(rateLaw(['A'], [0]), 'rate = k');
});

test('data lines accept commas, spaces, semicolons and a Unicode minus, and report the bad line', () => {
  assert.deepEqual(parseRows('1;2\n\n  3 4  \r\n−5\t6e-1', [2], 'x'), [[1, 2], [3, 4], [-5, 0.6]]);
  assert.throws(() => parseRows('1, 2\n3, 4, 5', [2, 3], 'x'), /Line 2 has 3 numbers but line 1 has 2/);
  assert.throws(() => parseRows('1, 2, 3', [2], 'two numbers'), /Each line needs two numbers/);
  assert.throws(() => parseRows('1, x', [2], 'x'), /Line 1: "x" is not a number/);
  assert.throws(() => parseRows(Array(51).fill('1, 2').join('\n'), [2], 'x'), /at most 50/);
  assert.equal(parseRows(Array(50).fill('1, 2').join('\n'), [2], 'x').length, 50);
});

test('initial rates: the textbook table gives rate = k[A][B]² and k = 6', () => {
  const x = initialRates([[0.1, 0.1, 6e-3], [0.3, 0.2, 7.2e-2], [0.3, 0.4, 2.88e-1], [0.4, 0.1, 2.4e-2]]);
  assert.deepEqual(x.orders, [1, 2]);
  assert.equal(x.overall, 3);
  close(x.k, 6, 1e-9);
  assert.equal(x.deviation, 0);
  assert.deepEqual(x.names, ['A', 'B']);
  const o = out(ORDER, { data: '0.1, 0.1, 6.0e-3\n0.3, 0.2, 7.2e-2\n0.3, 0.4, 2.88e-1\n0.4, 0.1, 2.40e-2', tunit: 'min' });
  assert.equal(o.rows[0].value, 'rate = k[A][B]²');
  assert.equal(o.rows.find((r) => r.label === 'Rate constant k').unit, 'L² mol⁻² min⁻¹');
  assert.equal(o.table.rows.length, 4);
});

test('initial rates: half orders, zero order, negative order and three reactants are recovered', () => {
  const half = initialRates(rateTable(0.25, [0.5, 2], [[1, 1], [4, 1], [1, 2], [4, 3]]));
  assert.deepEqual(half.orders, [0.5, 2]);
  assert.equal(half.overall, 2.5);
  close(half.k, 0.25, 1e-9);
  const zero = initialRates([[0.1, 0.1, 0.03], [0.2, 0.1, 0.06], [0.1, 0.4, 0.03]]);
  assert.deepEqual(zero.orders, [1, 0]);
  close(zero.k, 0.3, 1e-9);
  const inhibited = initialRates(rateTable(5, [1, -1], [[1, 1], [2, 1], [1, 2], [3, 4]]));
  assert.deepEqual(inhibited.orders, [1, -1]);
  assert.equal(rateLaw(inhibited.names, inhibited.orders), 'rate = k[A][B]⁻¹');
  const three = initialRates(rateTable(2, [1, 2, 0.5], [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 4], [3, 2, 5]]));
  assert.deepEqual(three.orders, [1, 2, 0.5]);
  assert.equal(three.overall, 3.5);
  close(three.k, 2, 1e-9);
  assert.deepEqual(three.names, ['A', 'B', 'C']);
  const single = initialRates([[0.1, 0.01], [0.2, 0.04]]);
  assert.deepEqual(single.orders, [2]);
  close(single.k, 1, 1e-9);
});

test('initial rates: experimental scatter is fitted, rounded to half-integers and reported as a deviation', () => {
  const wobble = [1.03, 0.97, 1.02, 0.98, 1.01];
  const noisy = rateTable(2, [1, 2], [[1, 1], [2, 1], [1, 2], [2, 2], [3, 1]]).map((r, i) => [...r.slice(0, 2), r[2] * wobble[i]]);
  const x = initialRates(noisy);
  assert.deepEqual(x.orders, [1, 2]);
  assert.ok(x.fitted.every((m, j) => Math.abs(m - x.orders[j]) < 0.1 && m !== x.orders[j]));
  assert.ok(x.deviation > 0.5 && x.deviation < 6, `deviation ${x.deviation}`);
  assert.equal(out(ORDER, { data: lines(noisy) }).note, undefined);
  assert.match(out(ORDER, { data: lines(rateTable(1, [1.25], [[1], [2], [4]])) }).note, /not close to a multiple of 0\.5/);
});

test('initial rates: unusable experiment sets are explained', () => {
  assert.throws(() => initialRates([[0.1, 0.1, 0.002], [0.2, 0.1, 0.008]]), /2 reactants need at least 3 experiments/);
  assert.throws(() => initialRates([[0.1, 0.002]]), /1 reactant needs at least 2 experiments/);
  assert.throws(() => initialRates([[0.1, 0.1, 0.002], [0.1, 0.1, 0.008], [0.1, 0.1, 0.004]]), /\[A\] is the same in every experiment/);
  assert.throws(() => initialRates([[0.1, 0.1, 0.002], [0.2, 0.1, 0.008], [0.3, 0.1, 0.01]]), /\[B\] is the same in every experiment/);
  assert.throws(() => initialRates([[1, 2, 1], [2, 4, 2], [3, 6, 3]]), /do not vary independently/);
  assert.throws(() => initialRates([[0.1, 0.1, 0], [0.2, 0.1, 0.008], [0.1, 0.2, 0.004]]), /greater than 0/);
  assert.throws(() => initialRates([[0.1, 0.1, 0.002], [-0.2, 0.1, 0.008], [0.1, 0.2, 0.004]]), /greater than 0/);
  fails(ORDER, { data: '0.1, 0.1, 0.002\n0.2, 0.1' }, /Line 2 has 2 numbers but line 1 has 3/);
  fails(ORDER, { data: '0.1\n0.2' }, /Each line needs the concentration of each reactant/);
  fails(ORDER, { data: '1, 1, 1, 1, 1\n2, 2, 2, 2, 2' }, /Each line needs/);
});

test('concentration vs time: the straightest of the three plots gives the order, k and the half-life', () => {
  const series = (ts, f) => ts.map((t) => [t, f(t)]);
  const first = concentrationTime(series([0, 10, 20, 30, 40], (t) => 0.8 * Math.exp(-0.05 * t)));
  assert.equal(first.best.order, 1);
  close(first.best.rate, 0.05, 1e-12);
  close(first.best.r2, 1, 1e-12);
  assert.ok(first.fits[0].r2 < 0.95 && first.fits[2].r2 < 0.95);
  close(first.halfLife, Math.LN2 / 0.05, 1e-9);
  assert.equal(first.a0, 0.8);
  const zero = concentrationTime(series([0, 10, 20, 30, 40], (t) => 1 - 0.02 * t));
  assert.equal(zero.best.order, 0);
  close(zero.best.rate, 0.02, 1e-12);
  close(zero.halfLife, 25, 1e-9);
  const second = concentrationTime(series([0, 1, 2, 3, 4, 6], (t) => 1 / (1 + 0.5 * t)));
  assert.equal(second.best.order, 2);
  close(second.best.rate, 0.5, 1e-12);
  close(second.halfLife, 2, 1e-9);
  assert.deepEqual(second.fits.map((f) => f.order), [0, 1, 2]);
  const scatter = [1.01, 0.99, 1.02, 0.985, 1.01];
  const noisy = concentrationTime(series([0, 5, 10, 15, 20], (t) => 0.5 * Math.exp(-0.1 * t)).map(([t, a], i) => [t, a * scatter[i]]));
  assert.equal(noisy.best.order, 1);
  assert.ok(noisy.best.r2 > 0.99 && noisy.best.r2 < 1);
  close(noisy.best.rate, 0.1, 0.01);
});

test('concentration vs time: rows that cannot show an order are explained', () => {
  assert.throws(() => concentrationTime([[0, 1], [10, 0.5]]), /at least 3 readings/);
  assert.throws(() => concentrationTime([[0, 1], [10, 1], [20, 1]]), /does not change with time/);
  assert.throws(() => concentrationTime([[5, 1], [5, 0.5], [5, 0.2]]), /times must not all be the same/);
  assert.throws(() => concentrationTime([[0, 0.2], [10, 0.5], [20, 0.9]]), /should fall as time passes/);
  assert.throws(() => concentrationTime([[0, 1], [10, 0.5], [20, 0]]), /greater than 0/);
});

test('half-lives: order from the change of t½ with [A]₀, rounded to 0.5, and k for that order', () => {
  const second = halfLives([[0.5, 50], [1, 25]]);
  assert.equal(second.order, 2);
  close(second.fitted, 2, 1e-12);
  close(second.k, 0.04, 1e-12);
  const first = halfLives([[0.1, 693], [0.2, 693], [0.4, 693]]);
  assert.equal(first.order, 1);
  close(first.k, Math.LN2 / 693, 1e-12);
  const zero = halfLives([[0.5, 25], [1, 50]]);
  assert.equal(zero.order, 0);
  close(zero.k, 0.01, 1e-12);
  const k = 0.1;
  const threeHalves = halfLives([1, 4, 9].map((a) => [a, (Math.SQRT2 - 1) / (0.5 * k * Math.sqrt(a))]));
  assert.equal(threeHalves.order, 1.5);
  close(threeHalves.k, k, 1e-12);
  assert.equal(threeHalves.deviation, 0);
  assert.throws(() => halfLives([[0.5, 50], [0.5, 25]]), /at least two different starting concentrations/);
  assert.throws(() => halfLives([[0.5, 50], [1, 0]]), /greater than 0/);
});

test('reaction-order-from-data tool: the three methods, units and defaults', () => {
  const lab = (l, v = {}) => val(ORDER, v, l);
  assert.equal(lab('Rate law'), 'rate = k[A]²[B]');
  assert.equal(lab('Order in [A]'), 2);
  assert.equal(lab('Order in [B]'), 1);
  assert.equal(lab('Overall order'), 3);
  close(lab('Rate constant k'), 2, 1e-9);
  assert.equal(row(ORDER, {}, 'Rate constant k').unit, 'L² mol⁻² s⁻¹');
  assert.equal(lab('Largest deviation from the data'), 0);
  const t = out(ORDER).table;
  assert.deepEqual(t.head, ['Expt', '[A]', '[B]', 'Rate', 'Rate from the law', 'k from this experiment']);
  assert.equal(t.rows.length, 3);
  assert.deepEqual(t.rows[1].slice(0, 4), [2, 0.2, 0.1, 0.008]);
  close(t.rows[1][4], 0.008, 1e-12);
  close(t.rows[1][5], 2, 1e-9);
  assert.equal(lab('Order in [A]', { data: '0.1, 0.01\n0.2, 0.04' }), 2);
  const time = { method: 'time', tunit: 'min', data: lines([0, 10, 20, 30].map((t) => [t, 1 - 0.01 * t])) };
  assert.equal(lab('Order of reaction (best fit)', time), 0);
  assert.equal(lab('Rate law', time), 'rate = k');
  close(lab('Rate constant k', time), 0.01, 1e-12);
  assert.equal(row(ORDER, time, 'Rate constant k').unit, 'mol L⁻¹ min⁻¹');
  assert.equal(row(ORDER, time, 'Half-life at the first [A]').unit, 'min');
  close(lab('Half-life at the first [A]', time), 50, 1e-9);
  close(lab('r² of [A] vs t', time), 1, 1e-12);
  assert.equal(out(ORDER, time).table.rows.length, 4);
  const half = { method: 'half', tunit: 'h', data: '0.5, 50\n1, 25' };
  assert.equal(lab('Order of reaction', half), 2);
  close(lab('Rate constant k', half), 0.04, 1e-12);
  assert.equal(row(ORDER, half, 'Rate constant k').unit, 'L mol⁻¹ h⁻¹');
  fails(ORDER, { method: 'time' }, /Each line needs two numbers/);
  fails(ORDER, { method: 'half' }, /Each line needs two numbers/);
  fails(ORDER, { data: 'abc' }, /not a number/);
  fails(ORDER, { data: ' ' }, /required/);
});

// ---------- reference tables: equations are atom- and charge-balanced where every species is a real formula ----------

const speciesTotals = (side) => {
  const atoms = new Map();
  let charge = 0;
  for (const part of side.split(' + ')) {
    // R and X stand for groups and halogens: swap in unused element symbols so the formula parser can count them
    const text = part.replace(/[↑↓–=≡]/g, '').replace(/R(?![a-z])/g, 'Rn').replace(/X(?![a-z])/g, 'Xe').trim();
    const [, k, formula] = /^(\d*)(.+)$/.exec(/⁺.*⁻/.test(text) ? text.replace(/[⁺⁻]/g, '') : text);
    const x = parseFormula(formula);
    for (const [el, n] of x.counts) atoms.set(el, (atoms.get(el) || 0) + n * (+k || 1));
    charge += x.charge * (+k || 1);
  }
  return { atoms: [...atoms].sort().join(), charge };
};

/** Equations written in a table's cells whose species all parse; each step of a chain A → B → C is checked. */
const checkEquations = (rows) => {
  let checked = 0;
  const bad = [];
  for (const cell of rows.flat().flatMap((text) => text.split(/;\s+|\.\s+|:\s+/))) {
    const piece = cell.replace(/\s\([^)]*[a-z]{3,}[^)]*\)$/, '');
    const sides = piece.split(/\s*(?:→|⇌)\s*/);
    if (sides.length < 2) continue;
    try {
      const totals = sides.map(speciesTotals);
      for (let i = 1; i < totals.length; i++) {
        checked++;
        if (totals[i - 1].atoms !== totals[i].atoms || totals[i - 1].charge !== totals[i].charge) bad.push(piece);
      }
    } catch {
      // prose such as "2-Bromobutane → but-2-ene" is not a formula equation
    }
  }
  return { checked, bad };
};

// ---------- organic-named-reactions-table ----------

const REACTIONS = 'organic-named-reactions-table';
const reactionRow = (name) => NAMED_REACTIONS.find((r) => r[0].toLowerCase().startsWith(name.toLowerCase()));

test('named reactions table has about 50 complete, unique rows with the five columns', () => {
  const t = tool(REACTIONS);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Reaction', 'Reactant', 'Reagent and conditions', 'Product', 'Type or note']);
  assert.equal(t.rows, NAMED_REACTIONS);
  assert.ok(NAMED_REACTIONS.length >= 45 && NAMED_REACTIONS.length <= 60, `${NAMED_REACTIONS.length} rows`);
  const names = NAMED_REACTIONS.map((r) => r[0].toLowerCase());
  assert.equal(new Set(names).size, names.length);
  for (const r of NAMED_REACTIONS) {
    assert.equal(r.length, 5, r[0]);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim() && cell.length <= 220, `${r[0]}: bad cell`);
  }
});

test('named reactions table covers every reaction and test in the syllabus list', () => {
  const must = ['wurtz reaction', 'fittig', 'wurtz-fittig', 'finkelstein', 'swarts', 'sandmeyer', 'gattermann reaction', 'azo coupling',
    'friedel-crafts alkylation', 'friedel-crafts acylation', 'kolbe electrolysis', 'kolbe-schmitt', 'reimer-tiemann', 'williamson', 'etard',
    'stephen', 'rosenmund', 'gattermann-koch', 'cannizzaro', 'aldol condensation', 'cross aldol', 'clemmensen', 'wolff-kishner',
    'hell-volhard-zelinsky', 'hofmann bromamide', 'gabriel', 'carbylamine', 'hinsberg', 'sabatier-senderens', 'markovnikov',
    'anti-markovnikov', 'saytzeff', 'hofmann elimination', 'haloform', 'fischer esterification', 'saponification', 'ozonolysis',
    'baeyer', 'dehydration of alcohols', 'lucas'];
  const names = NAMED_REACTIONS.map((r) => r[0].toLowerCase());
  for (const m of must) assert.ok(names.some((n) => n.includes(m)), `missing ${m}`);
});

test('named reactions table gives the textbook reagents and products', () => {
  const cases = [
    ['Wurtz reaction', ['Na metal', 'dry ether', 'alkane']], ['Finkelstein', ['NaI', 'dry acetone', 'R–I']], ['Swarts', ['AgF', 'Hg₂F₂', 'CoF₂', 'SbF₃']],
    ['Sandmeyer', ['CuCl/HCl', 'CuBr/HBr', 'CuCN/KCN']], ['Gattermann reaction', ['Cu powder']], ['Friedel-Crafts alkylation', ['AlCl₃', 'rearrange']],
    ['Friedel-Crafts acylation', ['R–COCl', 'AlCl₃', 'ketone']], ['Kolbe electrolysis', ['Electrolysis', 'even number of carbons']],
    ['Kolbe-Schmitt', ['CO₂', '400 K', 'Salicylic acid']], ['Reimer-Tiemann', ['CHCl₃', 'Salicylaldehyde', ':CCl₂']], ['Etard', ['CrO₂Cl₂', 'Benzaldehyde']],
    ['Stephen', ['SnCl₂', 'HCl', 'R–CHO']], ['Rosenmund', ['Pd', 'BaSO₄', 'R–CHO']], ['Gattermann-Koch', ['CO + HCl', 'AlCl₃', 'Benzaldehyde']],
    ['Cannizzaro', ['no α-hydrogen', 'Concentrated NaOH']], ['Aldol condensation', ['Dilute NaOH', 'β-Hydroxy aldehyde']], ['Clemmensen', ['Zn–Hg', 'conc. HCl']],
    ['Wolff-Kishner', ['N₂H₄', 'KOH', 'ethylene glycol']], ['Hell-Volhard-Zelinsky', ['red phosphorus', 'α-Halo acid']], ['Hofmann bromamide', ['Br₂', 'one carbon less']],
    ['Gabriel', ['Phthalimide', 'primary aliphatic amine']], ['Carbylamine', ['CHCl₃', 'alcoholic KOH', 'R–NC']], ['Hinsberg', ['C₆H₅SO₂Cl', '1°: clear solution']],
    ['Sabatier-Senderens', ['Ni', '473–573 K', 'Alkane']], ['Anti-Markovnikov', ['peroxide', 'HBr']], ['Saytzeff', ['Alcoholic KOH', 'more substituted']],
    ['Hofmann elimination', ['less substituted alkene']], ['Haloform', ['I₂ + NaOH', 'CHI₃']], ['Fischer esterification', ['H₂SO₄', 'Ester']],
    ['Saponification', ['NaOH', 'soap']], ['Ozonolysis', ['O₃', 'Zn/H₂O']], ['Baeyer', ['KMnO₄', 'diol']], ['Dehydration of alcohols', ['443 K', '413 K', 'ethoxyethane']],
    ['Lucas', ['ZnCl₂', 'turbid at once', 'no turbidity']], ['Williamson', ['alkoxide', 'SN2']], ['Dow process', ['623 K', 'Phenol']], ['Cumene process', ['Phenol + acetone']],
  ];
  for (const [name, parts] of cases) {
    const text = (reactionRow(name) || []).join(' | ');
    assert.ok(text, `no row for ${name}`);
    for (const p of parts) assert.ok(text.includes(p), `${name}: expected "${p}" in ${text}`);
  }
});

test('equations in the named reactions table are balanced', () => {
  const { checked, bad } = checkEquations(NAMED_REACTIONS);
  assert.deepEqual(bad, []);
  assert.ok(checked >= 25, `only ${checked} equations were checked`);
});

// ---------- salt-analysis-chart ----------

const CHART = 'salt-analysis-chart';
const chartRows = (species, test = '') => SALT_ANALYSIS.filter((r) => r[0].startsWith(species) && r[2].includes(test));
const chartText = (species, test) => chartRows(species, test).flat().join(' | ');

test('salt analysis chart has about 130 complete rows with the five columns', () => {
  const t = tool(CHART);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Species or group', 'Category', 'Test or reagent', 'Observation', 'Inference or reaction']);
  assert.equal(t.rows, SALT_ANALYSIS);
  assert.ok(SALT_ANALYSIS.length >= 120 && SALT_ANALYSIS.length <= 160, `${SALT_ANALYSIS.length} rows`);
  const keys = SALT_ANALYSIS.map((r) => r.join('|'));
  assert.equal(new Set(keys).size, keys.length);
  for (const r of SALT_ANALYSIS) {
    assert.equal(r.length, 5, r[0]);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim() && cell.length <= 260, `${r[0]}: bad cell`);
  }
});

test('salt analysis chart covers all twelve anions with a test and a confirmatory test', () => {
  const anions = ['CO₃²⁻', 'S²⁻', 'SO₃²⁻', 'NO₂⁻', 'CH₃COO⁻', 'Cl⁻', 'Br⁻', 'I⁻', 'NO₃⁻', 'C₂O₄²⁻', 'SO₄²⁻', 'PO₄³⁻'];
  for (const a of anions) {
    const rows = chartRows(a);
    assert.ok(rows.length >= 2, `${a}: ${rows.length} rows`);
    for (const r of rows) assert.match(r[1], /^Anion, /, a);
  }
  for (const a of ['CO₃²⁻', 'S²⁻', 'SO₃²⁻', 'NO₂⁻', 'CH₃COO⁻']) assert.ok(chartRows(a).every((r) => r[1] === 'Anion, dilute H₂SO₄ group'), a);
  for (const a of ['Cl⁻', 'Br⁻', 'I⁻', 'NO₃⁻', 'C₂O₄²⁻']) assert.ok(chartRows(a).every((r) => r[1] === 'Anion, conc. H₂SO₄ group'), a);
  for (const a of ['SO₄²⁻', 'PO₄³⁻']) assert.ok(chartRows(a).every((r) => r[1] === 'Anion, special tests'), a);
});

test('salt analysis chart gives the classical anion observations', () => {
  const cases = [
    ['CO₃²⁻', 'dilute H₂SO₄', ['effervescence', 'odourless']], ['CO₃²⁻', 'lime water', ['milky']], ['S²⁻', 'dilute H₂SO₄', ['rotten eggs', 'lead acetate paper black']],
    ['S²⁻', 'nitroprusside', ['Purple']], ['SO₃²⁻', 'dilute H₂SO₄', ['burning sulphur', 'K₂Cr₂O₇', 'green']], ['SO₃²⁻', 'BaCl₂', ['dissolves in dilute HCl']],
    ['NO₂⁻', 'dilute H₂SO₄', ['brown fumes of NO₂']], ['NO₂⁻', 'FeSO₄', ['Dark brown']], ['CH₃COO⁻', 'dilute H₂SO₄', ['vinegar']], ['CH₃COO⁻', 'ester', ['fruity', 'ethyl acetate']],
    ['CH₃COO⁻', 'FeCl₃', ['Deep red']], ['Cl⁻', 'conc. H₂SO₄', ['white fumes', 'NH₄OH']], ['Cl⁻', 'AgNO₃', ['White curdy', 'dissolves in dilute NH₄OH']],
    ['Cl⁻', 'K₂Cr₂O₇', ['CrO₂Cl₂', 'yellow']], ['Br⁻', 'conc. H₂SO₄', ['Reddish-brown vapours']], ['Br⁻', 'AgNO₃', ['Pale yellow', 'sparingly soluble']],
    ['I⁻', 'conc. H₂SO₄', ['Violet vapours']], ['I⁻', 'AgNO₃', ['Yellow curdy', 'insoluble']], ['NO₃⁻', 'copper turnings', ['Reddish-brown fumes', 'blue']],
    ['NO₃⁻', 'brown ring', ['Brown ring', '[Fe(H₂O)₅NO]²⁺']], ['C₂O₄²⁻', 'conc. H₂SO₄', ['CO', 'blue flame', 'lime water']], ['C₂O₄²⁻', 'KMnO₄', ['Pink colour is discharged']],
    ['SO₄²⁻', 'BaCl₂', ['White precipitate', 'insoluble in conc. HCl']], ['SO₄²⁻', 'lead acetate', ['ammonium acetate']], ['PO₄³⁻', 'ammonium molybdate', ['Canary-yellow']],
    ['PO₄³⁻', 'magnesia mixture', ['MgNH₄PO₄']],
  ];
  for (const [species, test, parts] of cases) {
    const text = chartText(species, test);
    assert.ok(text, `no row for ${species} / ${test}`);
    for (const p of parts) assert.ok(text.includes(p), `${species} ${test}: expected "${p}"`);
  }
});

test('salt analysis chart places each cation in the correct group with a confirmatory test', () => {
  const groups = { 'NH₄⁺': '0', 'Pb²⁺': 'I', 'Cu²⁺': 'II', 'Fe³⁺': 'III', 'Al³⁺': 'III', 'Zn²⁺': 'IV', 'Mn²⁺': 'IV', 'Co²⁺': 'IV', 'Ni²⁺': 'IV', 'Ba²⁺': 'V', 'Sr²⁺': 'V', 'Ca²⁺': 'V', 'Mg²⁺': 'VI' };
  for (const [ion, g] of Object.entries(groups)) {
    const rows = SALT_ANALYSIS.filter((r) => r[0].startsWith(ion) && r[1].startsWith('Cation'));
    assert.ok(rows.length >= 2, `${ion}: ${rows.length} rows`);
    for (const r of rows) assert.equal(r[1], `Cation, group ${g}`, ion);
    if (ion !== 'NH₄⁺' && ion !== 'Mg²⁺') assert.ok(rows.some((r) => r[2].includes('Confirmatory')), `${ion}: no confirmatory test`);
  }
  const reagents = SALT_ANALYSIS.filter((r) => r[1] === 'Group reagent').map((r) => r[0].slice(0, r[0].indexOf(' (')));
  assert.deepEqual(reagents, ['Group I', 'Group II', 'Group III', 'Group IV', 'Group V', 'Group VI']);
});

test('salt analysis chart gives the classical cation precipitates and colours', () => {
  const cases = [
    ['NH₄⁺', 'NaOH', ['pungent', 'red litmus blue']], ['NH₄⁺', 'Nessler', ['Brown']], ['Pb²⁺', 'dilute HCl', ['White precipitate', 'hot water']], ['Pb²⁺', 'K₂CrO₄', ['Yellow']],
    ['Pb²⁺', 'KI', ['golden spangles']], ['Cu²⁺', 'H₂S', ['Black precipitate of CuS']], ['Cu²⁺', 'NH₄OH', ['Pale blue', 'deep blue']], ['Cu²⁺', 'K₄[Fe(CN)₆]', ['Chocolate-brown']],
    ['Fe³⁺', 'NH₄Cl', ['Reddish-brown']], ['Fe³⁺', 'K₄[Fe(CN)₆]', ['Prussian blue']], ['Fe³⁺', 'SCN', ['Blood-red']], ['Al³⁺', 'NH₄Cl', ['White gelatinous', 'insoluble in excess']],
    ['Al³⁺', 'NaOH', ['dissolves in excess NaOH']], ['Al³⁺', 'lake', ['Blue floating mass']], ['Zn²⁺', 'H₂S', ['White precipitate of ZnS']], ['Zn²⁺', 'K₄[Fe(CN)₆]', ['White']],
    ['Mn²⁺', 'H₂S', ['Buff']], ['Mn²⁺', 'PbO₂', ['Purple-pink']], ['Co²⁺', 'H₂S', ['Black precipitate of CoS']], ['Co²⁺', 'KNO₂', ['Yellow crystalline', 'K₃[Co(NO₂)₆]']],
    ['Ni²⁺', 'H₂S', ['Black precipitate of NiS']], ['Ni²⁺', 'dimethylglyoxime', ['Rose-red']], ['Ba²⁺', 'K₂CrO₄', ['Yellow']], ['Ba²⁺', 'H₂SO₄', ['White', 'HNO₃']],
    ['Sr²⁺', '(NH₄)₂SO₄', ['White precipitate']], ['Ca²⁺', '(NH₄)₂C₂O₄', ['White precipitate', 'acetic acid']], ['Mg²⁺', 'HPO₄', ['White crystalline', 'MgNH₄PO₄']],
    ['Mg²⁺', 'magneson', ['Blue']],
  ];
  for (const [species, test, parts] of cases) {
    const text = chartText(species, test);
    assert.ok(text, `no row for ${species} / ${test}`);
    for (const p of parts) assert.ok(text.includes(p), `${species} ${test}: expected "${p}"`);
  }
});

test('salt analysis chart gives flame, borax bead and charcoal cavity results', () => {
  const flame = Object.fromEntries(SALT_ANALYSIS.filter((r) => r[1] === 'Flame test').map((r) => [r[0].slice(0, r[0].indexOf(' ')), r[3]]));
  assert.match(flame['Na⁺'], /golden yellow/i);
  assert.match(flame['K⁺'], /violet|lilac/i);
  assert.match(flame['Ca²⁺'], /brick red/i);
  assert.match(flame['Sr²⁺'], /crimson/i);
  assert.match(flame['Ba²⁺'], /apple green/i);
  assert.match(flame['Cu²⁺'], /green/i);
  const bead = Object.fromEntries(SALT_ANALYSIS.filter((r) => r[1] === 'Borax bead test').map((r) => [r[0].slice(0, r[0].indexOf(' ')), r[3]]));
  assert.deepEqual(Object.keys(bead), ['Cu²⁺', 'Fe²⁺', 'Cr³⁺', 'Mn²⁺', 'Co²⁺', 'Ni²⁺']);
  assert.match(bead['Cu²⁺'], /green when hot, blue when cold/);
  assert.match(bead['Mn²⁺'], /violet/);
  assert.match(bead['Co²⁺'], /Deep blue in both/);
  assert.match(bead['Cr³⁺'], /Green in both/);
  const cavity = SALT_ANALYSIS.filter((r) => r[1] === 'Charcoal cavity test');
  assert.ok(cavity.some((r) => r[0].startsWith('Al³⁺') && /Blue/.test(r[3])));
  assert.ok(cavity.some((r) => r[0].startsWith('Zn²⁺') && /Green/.test(r[3])));
  assert.ok(cavity.some((r) => r[0].startsWith('Mg²⁺') && /Pink/.test(r[3])));
});

test('salt analysis chart lists the organic group tests and biomolecule tests', () => {
  const groups = SALT_ANALYSIS.filter((r) => r[1] === 'Organic functional group').map((r) => r[0].toLowerCase());
  for (const g of ['unsaturation', 'alcohol', 'phenol', 'aldehyde', 'ketone', 'carboxylic acid', 'primary amine', 'amide', 'haloalkane']) assert.ok(groups.some((x) => x.includes(g)), g);
  const tests = SALT_ANALYSIS.filter((r) => r[1] === 'Biomolecule' || r[1] === 'Organic functional group').map((r) => r[2]).join(' | ');
  for (const t of ['Molisch', 'Benedict', 'Fehling', 'Iodine', 'Biuret', 'Xanthoproteic', 'Ninhydrin', 'Grease-spot', 'Sudan III', 'Tollens', 'Lucas', 'Carbylamine', 'Iodoform', '2,4-Dinitrophenylhydrazine', 'FeCl₃', 'NaHCO₃']) assert.ok(tests.includes(t), t);
  assert.match(chartText('Carbohydrates', 'Molisch'), /Purple \(violet\) ring/);
  assert.match(chartText('Proteins', 'Biuret'), /Violet/);
  assert.match(chartText('Starch', 'Iodine'), /Blue-black/);
  assert.match(chartText('Aldehyde (–CHO)', 'Tollens'), /Silver mirror/);
  assert.match(chartText('Nitrogen', 'Lassaigne'), /Prussian blue/);
});

test('equations in the salt analysis chart are balanced in atoms and charge', () => {
  const { checked, bad } = checkEquations(SALT_ANALYSIS);
  assert.deepEqual(bad, []);
  assert.ok(checked >= 90, `only ${checked} equations were checked`);
});

test('reference tables carry an accuracy or safety note and full-width rows', () => {
  for (const id of [REACTIONS, CHART]) {
    const t = tool(id);
    assert.ok(t.note.length > 40, id);
    assert.ok(t.rows.every((r) => r.length === t.head.length), id);
  }
  assert.match(tool(CHART).note, /safety/);
});
