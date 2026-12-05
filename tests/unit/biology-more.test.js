import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/biology-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { GROUPS, GENOTYPES, pretty, canDonate, antigens, antibodies, inherit } from '../../site/src/lib/biology-blood.js';
import { lungCapacities, ventilation, cardiac } from '../../site/src/lib/biology-physiology.js';
import { helix, chargaff, hydrogenBonds, pcrCopies, fragments } from '../../site/src/lib/biology-dna.js';
import { CLASSIFICATION, CLASSIFICATION_HEAD } from '../../site/src/lib/biology-classification.js';

const BLOOD = 'blood-group-compatibility-inheritance';
const PHYSIOLOGY = 'human-physiology-numericals';
const CLASSIFY = 'biological-classification-table';
const DNA = 'dna-biotech-numericals';

const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const value = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};
const chances = (g1, g2, extra = {}) => Object.fromEntries(calc(BLOOD, { mode: 'child', g1, g2, ...extra }).table.rows.map(([group, pct]) => [group, pct]));

test('every tool uses a biology topic, the topic the spec names, and a description of 140 characters or fewer', () => {
  const topics = CATEGORY_BY_ID.biology.topics;
  const expected = { [BLOOD]: 'Genetics', [PHYSIOLOGY]: 'Human physiology', [CLASSIFY]: 'Classification and diversity', [DNA]: 'Molecular biology' };
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a biology topic`);
    assert.equal(t.group, expected[t.id]);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
});

// ---- Blood groups ----

test('red-cell compatibility: O− gives to all eight groups, AB+ receives from all eight, and 27 of the 64 pairs are compatible', () => {
  for (const g of GROUPS) {
    assert.equal(canDonate('O-', g), true);
    assert.equal(canDonate(g, 'AB+'), true);
  }
  assert.equal(GROUPS.flatMap((d) => GROUPS.filter((p) => canDonate(d, p))).length, 27);
  assert.deepEqual(GROUPS.filter((p) => canDonate('A+', p)), ['A+', 'AB+']);
  assert.deepEqual(GROUPS.filter((d) => canDonate(d, 'O-')), ['O-']);
  assert.deepEqual(GROUPS.filter((p) => canDonate('B-', p)), ['B+', 'B-', 'AB+', 'AB-']);
});

test('compatibility never crosses an antigen: Rh+ cells never go to Rh− and A or B cells never go to a patient without that antigen', () => {
  for (const d of GROUPS) {
    for (const p of GROUPS) {
      if (!canDonate(d, p)) continue;
      assert.ok(antigens(d).every((a) => antigens(p).includes(a)));
      assert.ok(!(d.endsWith('+') && p.endsWith('-')));
    }
  }
  assert.deepEqual(antigens('AB+'), ['A', 'B', 'Rh (D)']);
  assert.deepEqual(antibodies('O-'), ['anti-A', 'anti-B']);
  assert.deepEqual(antibodies('AB-'), []);
  assert.equal(pretty('AB-'), 'AB−');
});

test('donor mode lists who can give to the patient, recipient mode who can receive from the donor', () => {
  assert.equal(value(BLOOD, { mode: 'donors', g1: 'B+' }, 'Groups that can donate'), 'B+, B−, O+, O−');
  assert.equal(value(BLOOD, { mode: 'donors', g1: 'AB+' }, 'Groups that can donate'), 'A+, A−, B+, B−, AB+, AB−, O+, O−');
  assert.equal(value(BLOOD, { mode: 'donors', g1: 'O-' }, 'Groups that can donate'), 'O−');
  assert.equal(value(BLOOD, { mode: 'recipients', g1: 'O-' }, 'Groups that can receive'), 'A+, A−, B+, B−, AB+, AB−, O+, O−');
  assert.equal(value(BLOOD, { mode: 'recipients', g1: 'A+' }, 'Groups that can receive'), 'A+, AB+');
  assert.equal(value(BLOOD, { mode: 'recipients', g1: 'AB+' }, 'Groups that can receive'), 'AB+');
  assert.equal(value(BLOOD, { mode: 'donors', g1: 'A-' }, 'Antibodies in A− plasma'), 'anti-B');
  const { table } = calc(BLOOD, { mode: 'donors', g1: 'B+' });
  assert.equal(table.rows.length, 8);
  assert.deepEqual(table.rows.filter((r) => r[3] === 'Yes').map((r) => r[0]), ['B+', 'B−', 'O+', 'O−']);
});

test('child groups from unknown genotypes: A × B gives AB 56.25%, A and B 18.75% each and O 6.25%', () => {
  const r = inherit('A+', 'B+');
  near(r.abo.AB, 0.5625);
  near(r.abo.A, 0.1875);
  near(r.abo.B, 0.1875);
  near(r.abo.O, 0.0625);
  assert.equal(value(BLOOD, { mode: 'child', g1: 'A+', g2: 'B+' }, 'Possible ABO groups'), 'A, B, AB, O');
  assert.equal(value(BLOOD, { mode: 'child', g1: 'A+', g2: 'B+' }, 'ABO groups a child cannot have'), 'None: all four are possible');
});

test('child groups: the textbook impossible cases (AB × O gives neither AB nor O, O × O gives only O)', () => {
  const abo = inherit('AB+', 'O+').abo;
  near(abo.A, 0.5);
  near(abo.B, 0.5);
  assert.equal(abo.AB, 0);
  assert.equal(abo.O, 0);
  assert.equal(value(BLOOD, { mode: 'child', g1: 'AB+', g2: 'O+' }, 'ABO groups a child cannot have'), 'AB, O');
  const c = chances('O+', 'O-');
  near(c['O+'], 75);
  near(c['O−'], 25);
  assert.equal(c['A+'] + c['B+'] + c['AB+'], 0);
  assert.equal(value(BLOOD, { mode: 'child', g1: 'AB-', g2: 'AB-' }, 'Possible ABO groups'), 'A, B, AB');
});

test('child groups with known genotypes: AO × BO gives a quarter each, BO × OO half B and half O', () => {
  const a = inherit('A+', 'B+', 'AO', 'BO').abo;
  for (const g of ['A', 'B', 'AB', 'O']) near(a[g], 0.25);
  const c = chances('B+', 'O+', { genotypes: '1', geno1: 'BO', geno2: 'OO' });
  near(c['B+'], 46.875);
  near(c['B−'], 3.125);
  near(c['O+'], 46.875);
  near(c['O−'], 3.125);
  assert.equal(value(BLOOD, { mode: 'child', g1: 'B+', g2: 'O+', genotypes: '1', geno1: 'BB', geno2: 'OO' }, 'Possible ABO groups'), 'B');
  const ignored = chances('B+', 'O+', { genotypes: '', geno1: 'BB', geno2: 'OO' });
  near(ignored['O+'], 23.4375);
});

test('Rh of a child: Rh− × Rh− is always Rh−, Rh+ × Rh− is 25% Rh−, Rh+ × Rh+ is 6.25% Rh−', () => {
  near(inherit('A-', 'O-').rhNegative, 1);
  near(inherit('A+', 'O-').rhNegative, 0.25);
  near(inherit('A+', 'O+').rhNegative, 0.0625);
  assert.equal(value(BLOOD, { mode: 'child', g1: 'A-', g2: 'B-' }, 'Rh of a child'), 'Always Rh−');
  assert.equal(value(BLOOD, { mode: 'child', g1: 'A+', g2: 'B-' }, 'Rh of a child'), 'Rh+ or Rh−');
  near(value(BLOOD, { mode: 'child', g1: 'A+', g2: 'B-' }, 'Chance of an Rh− child'), 25);
});

test('child chances always add to 100% across the eight groups, for every pair of parents', () => {
  for (const g1 of GROUPS) {
    for (const g2 of GROUPS) {
      const total = inherit(g1, g2).groups.reduce((s, x) => s + x.chance, 0);
      near(total, 1, 1e-12);
    }
  }
  const { table } = calc(BLOOD, { mode: 'child' });
  assert.equal(table.rows.length, 8);
  near(table.rows.reduce((s, r) => s + r[1], 0), 100);
});

test('a genotype that does not give the parent blood group is rejected, and an unticked box ignores the genotypes', () => {
  fails(BLOOD, { mode: 'child', g1: 'A+', g2: 'O+', genotypes: '1', geno1: 'BO' }, /First parent: genotype BO gives blood group B, not A/);
  fails(BLOOD, { mode: 'child', g1: 'A+', g2: 'O+', genotypes: '1', geno1: 'AO', geno2: 'AA' }, /Second parent: genotype AA gives blood group A, not O/);
  assert.ok(run(tool(BLOOD), { mode: 'child', g1: 'A+', g2: 'O+', genotypes: '', geno1: 'BO' }).ok);
  assert.deepEqual(GENOTYPES, ['AA', 'AO', 'BB', 'BO', 'AB', 'OO']);
});

// ---- Human physiology ----

test('lung capacities: the NCERT values give VC 4600 mL and TLC 5800 mL', () => {
  const c = lungCapacities({ tv: 500, irv: 3000, erv: 1100, rv: 1200 });
  assert.deepEqual(c, { ic: 3500, ec: 1600, frc: 2300, vc: 4600, tlc: 5800 });
  assert.equal(c.tlc, c.ic + c.frc);
  assert.equal(c.vc, c.ic + 1100);
  const v = (label) => value(PHYSIOLOGY, {}, label);
  assert.equal(v('Vital capacity'), 4600);
  assert.equal(v('Total lung capacity'), 5800);
  assert.equal(v('Inspiratory capacity'), 3500);
  assert.equal(v('Expiratory capacity'), 1600);
  assert.equal(v('Functional residual capacity'), 2300);
  assert.equal(calc(PHYSIOLOGY).rows[0].label, 'Vital capacity (VC)');
});

test('lung capacities: zero reserve volumes are allowed and a custom set adds up', () => {
  const v = (label) => value(PHYSIOLOGY, { tv: '450', irv: '2500', erv: '1000', rv: '0' }, label);
  assert.equal(v('Vital capacity'), 3950);
  assert.equal(v('Total lung capacity'), 3950);
  assert.equal(v('Functional residual capacity'), 1000);
  fails(PHYSIOLOGY, { tv: '0' }, /greater than 0/);
  fails(PHYSIOLOGY, { irv: '-1' }, /at least 0/);
});

test('ventilation: 12 breaths of 500 mL with 150 mL dead space give 6 L/min, 4200 mL/min alveolar and 70% alveolar share', () => {
  const v = (label, extra = {}) => value(PHYSIOLOGY, { topic: 'breathing', ...extra }, label);
  assert.equal(v('Minute ventilation'), 6000);
  assert.equal(v('Minute ventilation in litres'), 6);
  assert.equal(v('Alveolar ventilation'), 4200);
  assert.equal(v('Dead-space ventilation'), 1800);
  assert.equal(v('Alveolar share'), 70);
  assert.equal(v('Alveolar ventilation', { rr: '20', tv: '400', dead: '200' }), 4000);
  const x = ventilation(15, 600, 100);
  assert.equal(x.minute, x.alveolar + x.deadSpace);
  near(ventilation(12, 300, 100).fraction, 2 / 3);
  assert.equal(v('Alveolar share', { tv: '300', dead: '100' }), 66.67);
});

test('ventilation: dead space as large as the tidal volume is rejected', () => {
  fails(PHYSIOLOGY, { topic: 'breathing', tv: '500', dead: '500' }, /smaller than the tidal volume/);
  fails(PHYSIOLOGY, { topic: 'breathing', tv: '150', dead: '200' }, /smaller than the tidal volume/);
  assert.ok(run(tool(PHYSIOLOGY), { topic: 'lungs', tv: '150', dead: '200' }).ok);
});

test('cardiac output: 72 beats/min at 70 mL gives 5040 mL/min (5.04 L/min) and a cycle of 0.833 s', () => {
  const v = (label, extra = {}) => value(PHYSIOLOGY, { topic: 'heart', ...extra }, label);
  assert.equal(v('Cardiac output'), 5040);
  assert.equal(v('Cardiac output in litres'), 5.04);
  near(v('Cardiac cycle length'), 60 / 72);
  assert.equal(v('Stroke volume'), 70);
  assert.equal(calc(PHYSIOLOGY, { topic: 'heart' }).rows.some((r) => r.label === 'Ejection fraction'), false);
  assert.match(calc(PHYSIOLOGY, { topic: 'heart' }).note, /end-diastolic volume/);
});

test('stroke volume and ejection fraction: EDV − ESV, then SV ÷ EDV', () => {
  const v = (label, extra) => value(PHYSIOLOGY, { topic: 'heart', ...extra }, label);
  const both = { edv: '120', esv: '50' };
  assert.equal(v('Stroke volume', both), 70);
  assert.equal(v('Ejection fraction', both), 58.33);
  assert.equal(v('Cardiac output', { edv: '130', esv: '60', hr: '75' }), 5250);
  assert.equal(v('Ejection fraction', { edv: '130', esv: '60' }), 53.85);
  assert.equal(v('Stroke volume', { edv: '150', esv: '60', sv: '10' }), 90);
  assert.equal(v('End-systolic volume', { edv: '120' }), 50);
  assert.equal(v('Ejection fraction', { edv: '120' }), 58.33);
  assert.equal(v('End-diastolic volume', { esv: '50' }), 120);
  assert.equal(v('Ejection fraction', { esv: '50' }), 58.33);
  assert.equal(v('Ejection fraction', { edv: '70', esv: '0' }), 100);
  assert.deepEqual(cardiac(60, 70, 140, 70), { output: 4200, sv: 70, edv: 140, esv: 70, ef: 0.5, cycle: 1 });
});

test('stroke volume and ejection fraction: impossible volumes are rejected', () => {
  fails(PHYSIOLOGY, { topic: 'heart', edv: '50', esv: '60' }, /greater than end-systolic/);
  fails(PHYSIOLOGY, { topic: 'heart', edv: '60', esv: '60' }, /greater than end-systolic/);
  fails(PHYSIOLOGY, { topic: 'heart', edv: '60' }, /Stroke volume cannot be larger/);
  fails(PHYSIOLOGY, { topic: 'heart', hr: '0' }, /greater than 0/);
});

// ---- DNA, PCR and restriction ----

test('DNA size: 6.6 × 10⁹ base pairs is 2.244 m long with 6.6 × 10⁸ turns, 1.32 × 10¹⁰ nucleotides and 4.29 × 10¹² Da', () => {
  const h = helix(6.6e9);
  near(h.m, 2.244);
  near(h.mm, 2244);
  near(h.turns, 6.6e8);
  near(h.nucleotides, 1.32e10);
  near(h.daltons, 4.29e12);
  near(h.grams, 7.1237e-12, 1e-4);
  const first = calc(DNA).rows[0];
  assert.equal(first.label, 'Length of the DNA');
  near(first.value, 2.244);
  assert.equal(first.unit, 'm');
  assert.match(first.hint, /6,60,00,00,000 base pairs × 0\.34 nm/);
  assert.match(calc(DNA).rows.find((r) => r.label === 'Helical turns').hint, /\(3\.4 nm\)/);
  assert.match(tool(DNA).formula, /= 3\.4 nm/);
});

test('DNA size: textbook lengths (100 bp = 34 nm, E. coli 4.6 Mbp = 1.56 mm, lambda phage 48,502 bp = 16.5 µm)', () => {
  near(helix(100).nm, 34);
  near(helix(100).turns, 10);
  near(helix(4.6e6).mm, 1.564);
  near(helix(48502).um, 16.49068, 1e-6);
  near(helix(1000).daltons, 650000);
  near(helix(1000).grams, 1.0793e-18, 1e-4);
  const row = (label, bp) => calc(DNA, { bp }).rows.find((r) => r.label === label);
  assert.equal(row('Length of the DNA', '100').unit, 'nm');
  assert.equal(row('Length of the DNA', '48502').unit, 'µm');
  assert.equal(row('Length of the DNA', '4.6e6').unit, 'mm');
  assert.equal(row('Length of the DNA', '1e12').unit, 'm');
  assert.equal(row('Length in nm', '48502').value, 48502 * 0.34);
});

test('Chargaff: 30% A means 30% T, 20% G and 20% C, with purines equal to pyrimidines', () => {
  assert.deepEqual(chargaff(30), { a: 30, t: 30, g: 20, c: 20 });
  assert.deepEqual(chargaff(0), { a: 0, t: 0, g: 50, c: 50 });
  assert.deepEqual(chargaff(50), { a: 50, t: 50, g: 0, c: 0 });
  const v = (label, pA = '30') => value(DNA, { topic: 'chargaff', pA }, label);
  assert.equal(v('Base composition'), 'A 30%, T 30%, G 20%, C 20%');
  assert.equal(v('Guanine'), 20);
  assert.equal(v('Cytosine'), 20);
  assert.equal(v('A + T'), 60);
  assert.equal(v('G + C'), 40);
  assert.equal(v('A + T to G + C'), 1.5);
  assert.equal(v('Purines (A + G) : pyrimidines (T + C)'), '1 : 1');
  assert.equal(v('Guanine', '27.5'), 22.5);
  const noGc = calc(DNA, { topic: 'chargaff', pA: '50' }).rows;
  assert.equal(noGc.some((r) => r.label.startsWith('A + T to G + C')), false);
  fails(DNA, { topic: 'chargaff', pA: '51' }, /at most 50/);
});

test('hydrogen bonds: 2 per A–T pair and 3 per G–C pair (400 A–T and 600 G–C pairs give 2600)', () => {
  assert.deepEqual(hydrogenBonds(400, 600), { at: 800, gc: 1800, total: 2600, pairs: 1000, gcShare: 0.6 });
  const v = (label, extra = {}) => value(DNA, { topic: 'bonds', ...extra }, label);
  assert.equal(v('Hydrogen bonds'), 48);
  assert.equal(v('Hydrogen bonds', { atBp: '400', gcBp: '600' }), 2600);
  assert.equal(v('G–C content'), 40);
  assert.equal(v('G–C content', { atBp: '1', gcBp: '2' }), 66.67);
  assert.equal(v('Hydrogen bonds', { atBp: '0', gcBp: '5' }), 15);
  fails(DNA, { topic: 'bonds', atBp: '0', gcBp: '0' }, /at least one base pair/);
  fails(DNA, { topic: 'bonds', atBp: '2.5' }, /whole number/);
});

test('PCR: 30 doublings give 2³⁰ copies, 90% efficiency gives 1.9ⁿ, and no efficiency leaves the count unchanged', () => {
  assert.equal(pcrCopies(1, 30, 1), 2 ** 30);
  assert.equal(pcrCopies(5, 3, 1), 40);
  near(pcrCopies(100, 10, 0.9), 100 * 1.9 ** 10);
  const v = (label, extra = {}) => value(DNA, { topic: 'pcr', ...extra }, label);
  assert.equal(v('Copies after 30 cycles'), 1073741824);
  assert.equal(v('Fold increase'), 1073741824);
  assert.equal(v('Amplification per cycle'), 2);
  assert.equal(v('Copies after 10 cycles', { cycles: '10', copies0: '100' }), 102400);
  near(v('Copies after 10 cycles', { cycles: '10', copies0: '100', eff: '90' }), 61310.66, 1e-6);
  assert.equal(v('Copies after 5 cycles', { cycles: '5', copies0: '7', eff: '0' }), 7);
  assert.equal(v('Copies after 1 cycle', { cycles: '1', copies0: '3' }), 6);
  fails(DNA, { topic: 'pcr', eff: '101' }, /at most 100/);
  fails(DNA, { topic: 'pcr', cycles: '0' }, /at least 1/);
});

test('restriction fragments: k cuts give k + 1 pieces from a linear molecule and k from a circular one', () => {
  assert.equal(fragments(2, false), 3);
  assert.equal(fragments(0, false), 1);
  assert.equal(fragments(3, true), 3);
  assert.equal(fragments(1, true), 1);
  assert.equal(fragments(0, true), 1);
  const v = (extra) => value(DNA, { topic: 'digest', ...extra }, 'DNA fragments');
  assert.equal(v({}), 3);
  assert.equal(v({ shape: 'circular' }), 2);
  assert.equal(v({ sites: '1', shape: 'circular' }), 1);
  assert.equal(v({ sites: '0', shape: 'circular' }), 1);
  assert.equal(v({ sites: '50' }), 51);
  fails(DNA, { topic: 'digest', sites: '51' }, /at most 50/);
  const hint = calc(DNA, { topic: 'digest', sites: '0', shape: 'circular' }).rows[0].hint;
  assert.match(hint, /stays whole/);
});

// ---- Classification table ----

const LEVELS = ['Kingdom', 'Bacterial group', 'Protist group', 'Fungal class', 'Plant group', 'Algal class', 'Bryophyte class', 'Angiosperm class', 'Animal phylum', 'Annelid class', 'Arthropod class', 'Mollusc class', 'Chordate subphylum', 'Vertebrate class', 'Mammal subclass', 'Non-cellular agent', 'Symbiotic association'];
const rowsAt = (level) => CLASSIFICATION.filter((r) => r[1] === level).map((r) => r[0]);
const row = (name) => {
  const found = CLASSIFICATION.find((r) => r[0].startsWith(name));
  assert.ok(found, `no row for ${name}`);
  return found;
};

test('classification table: head, row width, non-empty cells, unique groups and known levels', () => {
  const t = tool(CLASSIFY);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, CLASSIFICATION_HEAD);
  assert.equal(t.head.length, 5);
  assert.equal(t.rows.length, CLASSIFICATION.length);
  assert.ok(t.rows.length >= 60 && t.rows.length <= 90);
  for (const r of t.rows) {
    assert.equal(r.length, 5);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim().length > 2, JSON.stringify(r));
    assert.ok(LEVELS.includes(r[1]), `${r[0]}: unknown level ${r[1]}`);
  }
  const names = t.rows.map((r) => r[0]);
  assert.equal(new Set(names).size, names.length);
});

test('classification table: five kingdoms in order, each followed by its own groups', () => {
  assert.deepEqual(rowsAt('Kingdom'), ['Monera', 'Protista', 'Fungi', 'Plantae', 'Animalia']);
  const at = (name) => CLASSIFICATION.findIndex((r) => r[0] === name);
  const order = ['Monera', 'Protista', 'Fungi', 'Plantae', 'Animalia', 'Viruses'].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(order.every((i) => i >= 0));
  assert.equal(at('Archaebacteria'), at('Monera') + 1);
  assert.ok(at('Euglenoids') > at('Protista') && at('Euglenoids') < at('Fungi'));
  assert.ok(at('Chondrichthyes') > at('Vertebrata') && at('Chondrichthyes') < at('Viruses'));
  assert.equal(rowsAt('Non-cellular agent').length, 3);
});

test('classification table: the eleven animal phyla and seven vertebrate classes of NCERT, in textbook order', () => {
  assert.deepEqual(rowsAt('Animal phylum').map((n) => n.split(' ')[0]), ['Porifera', 'Cnidaria', 'Ctenophora', 'Platyhelminthes', 'Aschelminthes', 'Annelida', 'Arthropoda', 'Mollusca', 'Echinodermata', 'Hemichordata', 'Chordata']);
  assert.deepEqual(rowsAt('Vertebrate class'), ['Cyclostomata', 'Chondrichthyes', 'Osteichthyes', 'Amphibia', 'Reptilia', 'Aves', 'Mammalia']);
  assert.deepEqual(rowsAt('Chordate subphylum').map((n) => n.split(' ')[0]), ['Urochordata', 'Cephalochordata', 'Vertebrata']);
  assert.deepEqual(rowsAt('Plant group').map((n) => n.split(' ')[0]), ['Algae', 'Bryophytes', 'Pteridophytes', 'Gymnosperms', 'Angiosperms']);
  assert.deepEqual(rowsAt('Algal class').map((n) => n.split(' ')[0]), ['Green', 'Brown', 'Red']);
  assert.deepEqual(rowsAt('Bryophyte class'), ['Liverworts', 'Mosses']);
  assert.deepEqual(rowsAt('Angiosperm class'), ['Monocotyledons', 'Dicotyledons']);
});

test('classification table: spot values for symmetry, coelom, heart chambers and examples', () => {
  const body = (name) => row(name)[3];
  const features = (name) => row(name)[2];
  const examples = (name) => row(name)[4];
  assert.match(body('Porifera'), /Asymmetrical.*no true tissues/);
  assert.match(body('Cnidaria'), /Radial symmetry; diploblastic/);
  assert.match(body('Ctenophora'), /Radial symmetry; diploblastic/);
  assert.match(body('Platyhelminthes'), /Bilateral; triploblastic; acoelomate/);
  assert.match(body('Aschelminthes'), /pseudocoelomate/);
  assert.match(body('Annelida'), /true coelom; metamerically segmented/);
  assert.match(body('Arthropoda'), /coelomate/);
  assert.match(body('Echinodermata'), /Adults radial, larvae bilateral/);
  assert.match(features('Cyclostomata'), /heart two-chambered/);
  assert.match(features('Chondrichthyes'), /heart two-chambered/);
  assert.match(features('Osteichthyes'), /heart two-chambered/);
  assert.match(features('Amphibia'), /heart three-chambered/);
  assert.match(features('Reptilia'), /three-chambered but four-chambered in crocodiles/);
  assert.match(features('Aves'), /heart four-chambered/);
  assert.match(features('Mammalia'), /heart four-chambered/);
  assert.match(features('Cnidaria'), /cnidoblasts/);
  assert.match(features('Fungi'), /chitin/);
  assert.match(features('Gymnosperms'), /Naked seeds/);
  assert.match(features('Mycoplasma'), /Lack a cell wall/);
  assert.match(features('Viroids'), /no protein coat/);
  assert.match(examples('Porifera'), /Sycon/);
  assert.match(examples('Pteridophytes'), /Selaginella/);
  assert.match(examples('Monocotyledons'), /Wheat/);
  assert.match(examples('Mammalia'), /Ornithorhynchus/);
  assert.match(examples('Chondrichthyes'), /Scoliodon/);
});

test('classification table: the note explains the filter and the limits of NCERT-level grouping', () => {
  assert.match(tool(CLASSIFY).note, /modern phylogeny/);
  assert.match(tool(CLASSIFY).note, /filter box/);
});
