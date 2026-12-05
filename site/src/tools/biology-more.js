import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, C, S } from '../lib/inputs.js';
import { GROUPS, GENOTYPES, pretty, abo, isRhPositive, antigens, antibodies, canDonate, inherit } from '../lib/biology-blood.js';
import { lungCapacities, ventilation, cardiac } from '../lib/biology-physiology.js';
import { NM_PER_BP, BP_PER_TURN, NM_PER_TURN, DA_PER_BP, helix, chargaff, hydrogenBonds, pcrCopies, fragments } from '../lib/biology-dna.js';
import { CLASSIFICATION_HEAD, CLASSIFICATION } from '../lib/biology-classification.js';

// ---------- Blood groups ----------
const GROUP_OPTIONS = GROUPS.map((g) => [g, `${pretty(g)} (${abo(g)} ${isRhPositive(g) ? 'positive' : 'negative'})`]);
const allele = (x) => (x === 'O' ? 'i' : `I${x}`);
const GENOTYPE_OPTIONS = GENOTYPES.map((g) => [g, `${g} (${[...g].map(allele).join('')})`]);
const list = (xs, none = 'None') => xs.join(', ') || none;

function donation(mode, group) {
  const giving = mode === 'recipients';
  const fits = (other) => (giving ? canDonate(group, other) : canDonate(other, group));
  const matches = GROUPS.filter(fits);
  return {
    rows: [
      { label: giving ? `Groups that can receive red cells from ${pretty(group)}` : `Groups that can donate red cells to ${pretty(group)}`, value: matches.map(pretty).join(', '), hint: `${matches.length} of 8 groups` },
      { label: `Antigens on ${pretty(group)} red cells`, value: list(antigens(group)), hint: 'Red cells with an antigen the other person lacks are attacked by that person\u2019s antibodies' },
      { label: `Antibodies in ${pretty(group)} plasma`, value: list(antibodies(group)), hint: 'Rh-negative people make anti-D only after exposure to Rh-positive blood' },
      { label: 'Universal donor and universal recipient', value: 'O− red cells suit every group; AB+ patients can receive every group' },
    ],
    table: {
      head: ['Blood group', 'Red-cell antigens', 'Plasma antibodies', giving ? `Can receive from ${pretty(group)}?` : `Can donate to ${pretty(group)}?`],
      rows: GROUPS.map((g) => [pretty(g), list(antigens(g)), list(antibodies(g)), fits(g) ? 'Yes' : 'No']),
      caption: 'Red-cell compatibility chart',
    },
  };
}

function offspring({ g1, g2, genotypes, geno1, geno2 }) {
  const r = inherit(g1, g2, genotypes ? geno1 : null, genotypes ? geno2 : null);
  const abos = Object.keys(r.abo);
  const parentRow = (name, group, given, options) => ({
    label: `${name} parent (${pretty(group)}): ABO genotype`,
    value: options.map(([g]) => g).join(' or '),
    hint: given ? 'As entered' : options.length > 1 ? 'Each genotype taken as equally likely' : 'The only genotype for this group',
  });
  return {
    rows: [
      { label: 'Possible ABO groups of a child', value: list(abos.filter((x) => r.abo[x] > 0)) },
      { label: 'ABO groups a child cannot have', value: list(abos.filter((x) => !r.abo[x]), 'None: all four are possible') },
      { label: 'Rh of a child', value: r.rhNegative === 1 ? 'Always Rh−' : 'Rh+ or Rh−', hint: 'Rh+ is dominant: only two d alleles (dd) give Rh−' },
      { label: 'Chance of an Rh− child', value: r.rhNegative * 100, fmt: 'pct', hint: 'An Rh+ parent is taken as DD or Dd with equal chance' },
      parentRow('First', g1, genotypes, r.parents[0]),
      parentRow('Second', g2, genotypes, r.parents[1]),
    ],
    table: {
      head: ['Child blood group', 'Chance (%)', 'ABO genotypes of such a child'],
      rows: r.groups.map(({ group, chance, genotypes: found }) => [pretty(group), chance * 100, list(found, 'Not possible')]),
      fmt: ['num', 2, 'num'],
      caption: 'Chance of each blood group in a child',
    },
  };
}

// ---------- Human physiology ----------
function lungs({ tv, irv, erv, rv }) {
  const c = lungCapacities({ tv, irv, erv, rv });
  const row = (label, value, hint) => ({ label, value, unit: 'mL', hint });
  return [
    row('Vital capacity (VC)', c.vc, `ERV + TV + IRV = ${erv} + ${tv} + ${irv}`),
    row('Total lung capacity (TLC)', c.tlc, `VC + RV = ${c.vc} + ${rv}`),
    row('Inspiratory capacity (IC)', c.ic, `TV + IRV = ${tv} + ${irv}`),
    row('Expiratory capacity (EC)', c.ec, `TV + ERV = ${tv} + ${erv}`),
    row('Functional residual capacity (FRC)', c.frc, `ERV + RV = ${erv} + ${rv}`),
  ];
}

function breathing({ rr, tv, dead }) {
  const v = ventilation(rr, tv, dead);
  return [
    { label: 'Minute ventilation', value: v.minute, unit: 'mL/min', hint: `RR × TV = ${rr} × ${tv}` },
    { label: 'Minute ventilation in litres', value: v.minute / 1000, unit: 'L/min' },
    { label: 'Alveolar ventilation', value: v.alveolar, unit: 'mL/min', hint: `RR × (TV − dead space) = ${rr} × (${tv} − ${dead})` },
    { label: 'Dead-space ventilation', value: v.deadSpace, unit: 'mL/min', hint: `RR × dead space = ${rr} × ${dead}` },
    { label: 'Alveolar share of each breath', value: round(v.fraction * 100, 2), fmt: 'pct', hint: '(TV − dead space) ÷ TV' },
  ];
}

function heart({ hr, sv, edv, esv }) {
  const c = cardiac(hr, sv, edv, esv);
  return {
    rows: [
      { label: 'Cardiac output', value: c.output, unit: 'mL/min', hint: `HR × SV = ${hr} × ${c.sv}` },
      { label: 'Cardiac output in litres', value: c.output / 1000, unit: 'L/min' },
      { label: 'Stroke volume', value: c.sv, unit: 'mL', hint: edv != null && esv != null ? `EDV − ESV = ${edv} − ${esv}` : 'As entered' },
      c.edv != null && { label: 'End-diastolic volume', value: c.edv, unit: 'mL', hint: edv == null ? 'SV + ESV' : undefined },
      c.esv != null && { label: 'End-systolic volume', value: c.esv, unit: 'mL', hint: esv == null ? 'EDV − SV' : undefined },
      c.ef != null && { label: 'Ejection fraction', value: round(c.ef * 100, 2), fmt: 'pct', hint: 'SV ÷ EDV × 100; a healthy adult at rest is typically about 55–70%' },
      { label: 'Cardiac cycle length', value: c.cycle, unit: 's', fmt: 3, hint: `60 ÷ HR = 60 ÷ ${hr}` },
    ],
    note: c.ef == null ? 'Enter the end-diastolic volume (EDV) to get the ejection fraction.' : undefined,
  };
}

const PHYSIOLOGY = { lungs, breathing, heart };

// ---------- DNA, PCR and restriction ----------
const LENGTH_UNITS = [['nm', 'nm'], ['um', 'µm'], ['mm', 'mm'], ['m', 'm']];

function dnaSize({ bp }) {
  const h = helix(bp);
  const [bestKey, bestUnit] = [...LENGTH_UNITS].reverse().find(([key]) => h[key] >= 1) ?? LENGTH_UNITS[0];
  return [
    { label: 'Length of the DNA', value: h[bestKey], unit: bestUnit, hint: `${fmt(bp)} base pairs × ${NM_PER_BP} nm per base pair` },
    ...LENGTH_UNITS.filter(([key]) => key !== bestKey).map(([key, unit]) => ({ label: `Length in ${unit}`, value: h[key], unit })),
    { label: 'Helical turns', value: h.turns, hint: `${BP_PER_TURN} base pairs per turn (${NM_PER_TURN} nm)` },
    { label: 'Nucleotides', value: h.nucleotides, hint: '2 per base pair, one on each strand' },
    { label: 'Approximate mass', value: h.daltons, unit: 'Da', fmt: 'sci', hint: `${DA_PER_BP} Da per base pair` },
    { label: 'Approximate mass in grams', value: h.grams, unit: 'g', fmt: 'sci' },
  ];
}

function composition({ pA }) {
  const c = chargaff(pA);
  const base = (label, value, hint) => ({ label, value, fmt: 'pct', hint });
  return [
    { label: 'Base composition', value: `A ${c.a}%, T ${c.t}%, G ${c.g}%, C ${c.c}%` },
    base('Adenine (A)', c.a, 'As entered'),
    base('Thymine (T)', c.t, 'T = A'),
    base('Guanine (G)', c.g, 'G = C, and A + G = 50%'),
    base('Cytosine (C)', c.c, 'C = G'),
    base('A + T', 2 * c.a),
    base('G + C', 2 * c.g),
    { label: 'Purines (A + G) : pyrimidines (T + C)', value: '1 : 1', hint: 'Always 1 : 1 in double-stranded DNA' },
    c.g > 0 && { label: 'A + T to G + C ratio', value: c.a / c.g, fmt: 3 },
  ];
}

function bonds({ atBp, gcBp }) {
  if (atBp + gcBp === 0) fail('Enter at least one base pair');
  const b = hydrogenBonds(atBp, gcBp);
  return [
    { label: 'Hydrogen bonds', value: b.total, hint: `2 × ${atBp} + 3 × ${gcBp}` },
    { label: 'Bonds from A–T pairs', value: b.at, hint: '2 per A–T pair' },
    { label: 'Bonds from G–C pairs', value: b.gc, hint: '3 per G–C pair' },
    { label: 'Base pairs', value: b.pairs },
    { label: 'G–C content', value: round(b.gcShare * 100, 2), fmt: 'pct', hint: 'G–C rich DNA has more bonds per base pair, so it melts at a higher temperature' },
  ];
}

function pcr({ cycles, copies0, eff }) {
  const per = 1 + eff / 100;
  return [
    { label: `Copies after ${cycles} cycle${cycles === 1 ? '' : 's'}`, value: pcrCopies(copies0, cycles, eff / 100), hint: 'N₀ × (1 + efficiency)ⁿ, n = number of cycles' },
    { label: 'Fold increase', value: per ** cycles },
    { label: 'Amplification per cycle', value: per, fmt: 3, hint: '2 means every molecule is copied in each cycle' },
  ];
}

function digest({ sites, shape }) {
  const circular = shape === 'circular';
  const hint = circular ? (sites ? `${sites} cuts in a circular molecule give ${sites} fragments` : 'No cut: the circle stays whole') : `${sites} cuts in a linear molecule give ${sites} + 1 fragments`;
  return [
    { label: 'DNA fragments', value: fragments(sites, circular), hint },
    { label: 'Restriction sites', value: sites },
    { label: 'DNA shape', value: circular ? 'Circular (plasmid)' : 'Linear' },
  ];
}

const DNA_TOPICS = { bp: dnaSize, chargaff: composition, bonds, pcr, digest };

export default [
  {
    id: 'blood-group-compatibility-inheritance', name: 'Blood groups: compatibility and inheritance', type: 'calc', group: 'Genetics',
    desc: 'ABO and Rh blood-group donor and recipient compatibility, and the blood groups a child can inherit from two parents.',
    keywords: ['blood group compatibility', 'who can donate blood', 'universal donor o negative', 'universal recipient ab positive', 'blood group inheritance', 'parents blood group child possible', 'abo and rh factor', 'blood group chart', 'khoon ka group', 'blood donation chart', 'class 10 heredity', 'neet genetics'],
    inputs: [
      S('mode', 'What do you want to know?', [['donors', 'Who can donate to this patient'], ['recipients', 'Who this donor can give to'], ['child', 'Possible blood groups of a child']]),
      S('g1', 'Blood group (patient, donor or first parent)', GROUP_OPTIONS, 'B+'),
      S('g2', 'Second parent blood group (children only)', GROUP_OPTIONS, 'O+'),
      C('genotypes', 'I know the ABO genotypes (children only)', false),
      S('geno1', 'First parent ABO genotype (used when ticked)', GENOTYPE_OPTIONS, 'BO'),
      S('geno2', 'Second parent ABO genotype (used when ticked)', GENOTYPE_OPTIONS, 'OO'),
    ],
    compute: (v) => (v.mode === 'child' ? offspring(v) : donation(v.mode, v.g1)),
    formula: 'Red-cell antigens: A, B and Rh (D). Red cells can be given to a patient only if they carry no antigen the patient lacks, because the patient plasma attacks it\nGenotypes: A = IAIA or IAi, B = IBIB or IBi, AB = IAIB, O = ii (IA and IB are co-dominant, i is recessive); Rh+ = DD or Dd, Rh− = dd\nChild: a Punnett square for every pair of parent genotypes, each pair weighted by its chance (equal chances unless the genotypes are given)',
    note: 'Educational chart for school genetics and red-cell compatibility. Never use it to choose blood for a transfusion or to test paternity: real transfusions need typing and cross-matching, and plasma and platelets follow different rules. Rare groups (such as Bombay) and other antigens are not covered. Chances assume every possible parent genotype is equally likely (AA or AO for group A, DD or Dd for Rh+); tick the genotypes for exact ABO odds.',
  },
  {
    id: 'human-physiology-numericals', name: 'Human physiology numericals', type: 'calc', group: 'Human physiology',
    desc: 'Lung volumes and capacities, minute and alveolar ventilation, and cardiac output with ejection fraction (NCERT Class 11 numericals).',
    keywords: ['lung volumes and capacities', 'vital capacity calculation', 'tidal volume', 'minute ventilation', 'alveolar ventilation', 'cardiac output', 'stroke volume', 'ejection fraction', 'neet human physiology numericals', 'tlc frc ic ec', 'class 11 breathing and exchange of gases'],
    inputs: [
      S('topic', 'Calculate', [['lungs', 'Lung volumes and capacities'], ['breathing', 'Minute and alveolar ventilation'], ['heart', 'Cardiac output and ejection fraction']]),
      N('tv', 'Tidal volume (TV)', 500, { unit: 'mL', gt: 0, max: 3000, help: 'Air moved in one normal breath' }),
      N('irv', 'Inspiratory reserve volume (IRV)', 3000, { unit: 'mL', min: 0, max: 6000, help: 'Lung volumes' }),
      N('erv', 'Expiratory reserve volume (ERV)', 1100, { unit: 'mL', min: 0, max: 3000, help: 'Lung volumes' }),
      N('rv', 'Residual volume (RV)', 1200, { unit: 'mL', min: 0, max: 3000, help: 'Lung volumes' }),
      N('rr', 'Breathing rate (RR)', 12, { unit: 'breaths/min', gt: 0, max: 80, help: 'Ventilation' }),
      N('dead', 'Dead-space volume', 150, { unit: 'mL', min: 0, max: 500, help: 'Ventilation: air that fills the airways and takes no part in gas exchange' }),
      N('hr', 'Heart rate (HR)', 72, { unit: 'beats/min', gt: 0, max: 300, help: 'Cardiac output' }),
      N('sv', 'Stroke volume (SV)', 70, { unit: 'mL', gt: 0, max: 300, help: 'Cardiac output; ignored when both EDV and ESV are given' }),
      N('edv', 'End-diastolic volume (EDV)', null, { unit: 'mL', gt: 0, max: 600, optional: true, help: 'Optional: gives the ejection fraction' }),
      N('esv', 'End-systolic volume (ESV)', null, { unit: 'mL', min: 0, max: 600, optional: true, help: 'Optional: with EDV it replaces the stroke volume' }),
    ],
    compute: (v) => PHYSIOLOGY[v.topic](v),
    formula: 'IC = TV + IRV;  EC = TV + ERV;  FRC = ERV + RV\nVC = ERV + TV + IRV;  TLC = VC + RV\nMinute ventilation = RR × TV;  alveolar ventilation = RR × (TV − dead space)\nCardiac output = HR × SV;  SV = EDV − ESV;  EF = SV / EDV × 100;  cycle length = 60 / HR seconds (NCERT rounds the 72 beats/min cycle to 0.8 s)',
    note: 'Textbook example values for study (NCERT Class 11: Breathing and Exchange of Gases; Body Fluids and Circulation). Not a diagnostic or clinical tool: real lung-function and heart tests are read by a doctor against reference values for age, sex and height.',
  },
  {
    id: 'biological-classification-table', name: 'Biological classification at a glance', type: 'table', group: 'Classification and diversity',
    desc: 'Five kingdoms, plant divisions and animal phyla with key features, symmetry, body plan and examples.',
    keywords: ['five kingdom classification', 'animal kingdom phyla', 'plant kingdom algae bryophytes', 'porifera cnidaria', 'chordata classes', 'symmetry coelom', 'taxonomy table', 'neet biology classification', 'jeev vargikaran', 'diversity of living world', 'class 11 biology', 'vertebrate classes heart chambers'],
    head: CLASSIFICATION_HEAD,
    rows: CLASSIFICATION,
    note: 'NCERT-level classification; modern phylogeny regroups several of these (Protista, Phycomycetes and Aschelminthes are not natural groups, and fishes are more than one line). Viruses, viroids and prions are not placed in any kingdom. Each kingdom is followed by its groups: type a level such as "Animal phylum" or "Vertebrate class" in the filter box to list one level.',
  },
  {
    id: 'dna-biotech-numericals', name: 'DNA, PCR and restriction numericals', type: 'calc', group: 'Molecular biology',
    desc: 'DNA length, turns and mass from base pairs, Chargaff composition, hydrogen bonds, PCR copies and restriction fragments.',
    keywords: ['dna length from base pairs', 'number of turns in dna', 'chargaff rule calculation', 'hydrogen bonds in dna', 'pcr copies after n cycles', 'restriction fragments', '2 power n pcr', 'neet molecular biology numericals', 'dna mass', 'genome size to length', 'class 12 molecular basis of inheritance'],
    inputs: [
      S('topic', 'Calculate', [['bp', 'DNA length, turns and mass from base pairs'], ['chargaff', 'Base composition (Chargaff)'], ['bonds', 'Hydrogen bonds'], ['pcr', 'PCR copies'], ['digest', 'Restriction fragments']]),
      N('bp', 'DNA size', 6.6e9, { unit: 'base pairs', gt: 0, max: 1e12, help: 'Length: the default is the NCERT human diploid genome' }),
      N('pA', 'Adenine content', 30, { unit: '%', min: 0, max: 50, help: 'Composition: % of A in double-stranded DNA' }),
      I('atBp', 'A–T base pairs', 12, { min: 0, max: 1e9, help: 'Hydrogen bonds' }),
      I('gcBp', 'G–C base pairs', 8, { min: 0, max: 1e9, help: 'Hydrogen bonds' }),
      I('cycles', 'PCR cycles', 30, { min: 1, max: 60, help: 'PCR' }),
      N('copies0', 'Starting copies of the target', 1, { gt: 0, max: 1e15, help: 'PCR' }),
      N('eff', 'PCR efficiency', 100, { unit: '%', min: 0, max: 100, help: 'PCR: 100% doubles the copies every cycle' }),
      I('sites', 'Restriction sites', 2, { min: 0, max: 50, help: 'Restriction: places where the enzyme cuts' }),
      S('shape', 'DNA shape', [['linear', 'Linear'], ['circular', 'Circular (plasmid)']]),
    ],
    compute: (v) => DNA_TOPICS[v.topic](v),
    formula: `Length = base pairs × ${NM_PER_BP} nm;  one helical turn = ${BP_PER_TURN} base pairs = ${NM_PER_TURN} nm;  nucleotides = 2 × base pairs;  mass ≈ ${DA_PER_BP} Da per base pair\nChargaff: A = T and G = C, so %A + %G = 50\nHydrogen bonds = 2 × (A–T pairs) + 3 × (G–C pairs)\nPCR copies = N₀ × (1 + efficiency)ⁿ, one doubling per cycle at 100% efficiency\nRestriction: k cuts give k + 1 fragments from a linear molecule and k from a circular one (one whole circle if k = 0)`,
    note: 'Idealised B-DNA values and ideal PCR doubling: real reactions level off, so enter the measured efficiency for a realistic count. Some labs use 660 Da per base pair for the mass. The restriction mode counts fragments only, not their sizes.',
  },
];
