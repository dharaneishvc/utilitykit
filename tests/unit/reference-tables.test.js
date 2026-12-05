import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { NUTRIENTS } from '../../site/src/lib/reference-tables-nutrition.js';
import { HORMONES } from '../../site/src/lib/reference-tables-endocrine.js';
import { MATERIALS } from '../../site/src/lib/reference-tables-materials.js';
import { ABBREVIATIONS } from '../../site/src/lib/reference-tables-abbreviations.js';
import { CONSTITUTION } from '../../site/src/lib/reference-tables-constitution.js';

const tools = await loadTools({ cats: ['math', 'numbers', 'physics', 'chemistry', 'biology', 'science', 'engineering', 'electrical', 'health', 'languages', 'humanities', 'cs'], strict: true });
const reference = tools;
const GROUPS = {
  'vitamins-minerals-deficiency-table': 'health/Nutrition',
  'hormones-and-glands-table': 'biology/Human physiology',
  'material-properties-table': 'engineering/Materials science',
  'abbreviations-and-full-forms': 'languages/English vocabulary',
  'constitution-of-india-at-a-glance': 'humanities/Political science',
};
const tool = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing ${id}`);
  return t;
};
const rowsOf = (id) => {
  const t = tool(id);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};
const rel = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} vs ${b} (${(Math.abs(a / b - 1) * 100).toFixed(1)}% apart)`);

test('every table sits in its declared topic and has clean metadata and rows', () => {
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = tool(id);
    assert.equal(t.type, 'table');
    assert.equal(`${t.cat}/${t.group}`, group);
    assert.ok(CATEGORY_BY_ID[t.cat].topics.includes(t.group), `${t.group} is not a topic of ${t.cat}`);
    assert.ok(t.desc.length > 40 && t.desc.length <= 140, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
    assert.equal(new Set(t.keywords).size, t.keywords.length, `${id}: duplicate keyword`);
    assert.ok(t.note.length > 80, `${id}: note`);
    if (t.fmt) assert.equal(t.fmt.length, t.head.length, `${id}: fmt per column`);
    for (const r of rowsOf(id)) {
      assert.equal(r.length, t.head.length, `${id}: ${r}`);
      for (const c of r) {
        if (typeof c === 'number') assert.ok(Number.isFinite(c), `${id}: bad number in ${r[0]}`);
        else assert.ok(typeof c === 'string' && c === c.trim() && c && !/\s{2}|undefined|NaN|â€|Ã|Â/.test(c), `${id}: bad cell "${c}"`);
      }
    }
  }
});

test('health, materials and legal tables carry an educational disclaimer', () => {
  assert.match(tool('vitamins-minerals-deficiency-table').note, /not dietary or medical advice/);
  assert.match(tool('hormones-and-glands-table').note, /not medical advice/);
  assert.match(tool('material-properties-table').note, /supplier data sheet or the governing IS code/);
  assert.match(tool('constitution-of-india-at-a-glance').note, /not legal advice/);
});

test('vitamins and minerals: classes, counts and the classic deficiency diseases', () => {
  const rows = rowsOf('vitamins-minerals-deficiency-table');
  assert.equal(rows, NUTRIENTS);
  assert.equal(rows.length, 30);
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  const names = (type) => rows.filter((r) => r[1] === type).map((r) => r[0]);
  assert.deepEqual(names('Fat-soluble vitamin'), ['Vitamin A', 'Vitamin D', 'Vitamin E', 'Vitamin K']);
  assert.deepEqual(names('Water-soluble vitamin'), ['Vitamin B1', 'Vitamin B2', 'Vitamin B3', 'Vitamin B5', 'Vitamin B6', 'Vitamin B7', 'Vitamin B9', 'Vitamin B12', 'Vitamin C']);
  assert.deepEqual(names('Macro mineral'), ['Calcium', 'Phosphorus', 'Magnesium', 'Sodium', 'Potassium', 'Chloride', 'Sulphur']);
  assert.equal(names('Trace mineral').length, 10);
  const deficiency = (name) => rows.find((r) => r[0] === name)[5];
  const classic = [
    ['Vitamin A', /night blindness/i], ['Vitamin B1', /beriberi/i], ['Vitamin B2', /angular stomatitis|cheilosis/i], ['Vitamin B3', /pellagra/i],
    ['Vitamin B9', /neural tube/i], ['Vitamin B12', /pernicious anaemia/i], ['Vitamin C', /scurvy/i], ['Vitamin D', /rickets/i],
    ['Vitamin K', /clotting/i], ['Calcium', /osteoporosis/i], ['Iron', /anaemia/i], ['Iodine', /goitre.*cretinism/i],
    ['Fluorine', /caries/i], ['Selenium', /Keshan/i],
  ];
  for (const [name, disease] of classic) assert.match(deficiency(name), disease, name);
  assert.match(rows.find((r) => r[0] === 'Vitamin B12')[3], /absent from plant foods/);
  assert.match(rows.find((r) => r[0] === 'Fluorine')[6], /fluorosis/i);
  for (const r of rows) assert.ok(!/\d\s*(mg|µg|mcg|IU)\b/i.test(r.join(' ')), `${r[0]}: no dosage figures`);
});

test('hormones: coverage, chemical classes and textbook disorders', () => {
  const rows = rowsOf('hormones-and-glands-table');
  assert.equal(rows, HORMONES);
  assert.ok(rows.length >= 40 && rows.length <= 50, `${rows.length} rows`);
  assert.equal(new Set(rows.map((r) => `${r[0]}|${r[1]}`)).size, rows.length);
  for (const r of rows) assert.match(r[2], /^(Peptide|Steroid|Amine)\b/, r[1]);
  const glands = new Set(rows.map((r) => r[0].split(' (')[0]));
  for (const g of ['Hypothalamus', 'Anterior pituitary', 'Posterior pituitary', 'Thyroid', 'Parathyroid', 'Pancreas', 'Adrenal cortex', 'Adrenal medulla', 'Pineal gland', 'Thymus', 'Kidney', 'Heart', 'Placenta', 'Fat tissue']) assert.ok(glands.has(g), g);
  const required = ['TRH', 'GnRH', 'CRH', 'GHRH', 'Somatostatin', 'Growth hormone (GH', 'TSH', 'ACTH', 'FSH', 'LH', 'Prolactin', 'ADH', 'Oxytocin', 'T3', 'T4', 'Calcitonin', 'PTH', 'Insulin', 'Glucagon', 'Cortisol', 'Aldosterone', 'Adrenaline', 'Noradrenaline', 'Testosterone', 'Oestrogen', 'Progesterone', 'Melatonin', 'Thymosin', 'Gastrin', 'Secretin', 'CCK', 'Erythropoietin', 'Renin', 'ANP', 'hCG', 'Leptin'];
  for (const name of required) assert.ok(rows.some((r) => r[1].includes(name)), name);
  const named = (cls) => rows.filter((r) => r[2].startsWith(cls)).map((r) => r[1].split(' (')[0]);
  assert.deepEqual(named('Steroid'), ['Cortisol', 'Aldosterone', 'Adrenal androgens', 'Testosterone', 'Oestrogen', 'Progesterone', 'Calcitriol']);
  assert.deepEqual(named('Amine'), ['Dopamine', 'Thyroxine', 'Triiodothyronine', 'Adrenaline', 'Noradrenaline', 'Melatonin']);
  const row = (start) => rows.find((r) => r[1].startsWith(start));
  assert.match(row('Insulin')[5], /Diabetes mellitus/);
  assert.match(row('Antidiuretic')[5], /Diabetes insipidus/);
  assert.match(row('Growth hormone (GH')[5], /dwarfism/i);
  assert.match(row('Growth hormone (GH')[6], /Gigantism.*acromegaly/);
  assert.match(row('Thyroxine')[5], /Cretinism.*myxoedema/);
  assert.match(row('Thyroxine')[6], /Graves/);
  assert.match(row('Cortisol')[5], /Addison/);
  assert.match(row('Cortisol')[6], /Cushing/);
  assert.match(row('Aldosterone')[6], /Conn/);
  assert.match(row('Parathyroid')[5], /tetany/);
  assert.match(row('Prolactin')[6], /galactorrhoea/);
  assert.equal(row('Insulin')[0], 'Pancreas (beta cells)');
  assert.equal(row('Glucagon')[0], 'Pancreas (alpha cells)');
});

const [NAME, RHO, E, YIELD, UTS, ALPHA, CP] = [0, 2, 3, 6, 7, 8, 10];
const material = (re) => {
  const r = MATERIALS.find((x) => re.test(x[NAME]));
  assert.ok(r, `no material matches ${re}`);
  return r;
};

test('materials: spot values from the standard data sheets', () => {
  assert.equal(rowsOf('material-properties-table'), MATERIALS);
  assert.ok(MATERIALS.length >= 35 && MATERIALS.length <= 45, `${MATERIALS.length} rows`);
  assert.equal(new Set(MATERIALS.map((r) => r[NAME])).size, MATERIALS.length);
  // density, E, G, nu, yield, UTS, alpha, k, cp
  const spot = [
    [/E250/, [7850, 200, 77, 0.30, 250, 410, 11.7, 50, 490]],
    [/^Stainless steel 304/, [8000, 193, 75, 0.29, 215, 505, 17.3, 16.2, 500]],
    [/6061-T6/, [2700, 69, 26, 0.33, 276, 310, 23.6, 167, 896]],
    [/6063-T6/, [2700, 69, 26, 0.33, 214, 241, 23.4, 201, 900]],
    [/^Copper/, [8960, 117, 44, 0.34, 70, 220, 16.5, 401, 385]],
    [/Ti-6Al-4V/, [4430, 114, 44, 0.34, 880, 950, 8.6, 6.7, 526]],
    [/Concrete, M25/, [2400, 25, 10, 0.20, '—', '—', 10, 1.4, 880]],
  ];
  for (const [re, values] of spot) assert.deepEqual(material(re).slice(RHO, CP + 1), values, String(re));
  assert.equal(material(/Grey cast iron/)[YIELD], '—');
  assert.equal(material(/CFRP/)[ALPHA], '—');
});

test('materials: the properties are physically consistent', () => {
  for (const r of MATERIALS) {
    const [name, cls, rho, e, g, nu, yieldStress, uts, alpha, k, cp] = r;
    const what = name;
    assert.ok(['Metal', 'Alloy', 'Ceramic', 'Polymer', 'Composite'].includes(cls), `${what}: class ${cls}`);
    for (const v of [rho, e, g, nu]) assert.equal(typeof v, 'number', `${what}: density, E, G and nu are always given`);
    assert.ok(nu > 0 && nu <= 0.5, `${what}: nu ${nu}`);
    assert.ok(rho > 500 && rho < 20000 && cp !== 0, what);
    if (typeof yieldStress === 'number' && typeof uts === 'number') assert.ok(yieldStress <= uts, `${what}: yield above UTS`);
    if (cls !== 'Composite') rel(g, e / (2 * (1 + nu)), 0.05, `${what}: G against E/(2(1+nu))`);
    if (typeof cp === 'number') assert.ok(cp > 100 && cp < 2000, `${what}: cp ${cp}`);
    if (cls === 'Polymer') {
      assert.ok(e <= 5 && k < 1 && alpha >= 40, `${what}: polymer ranges`);
    }
    if (cls === 'Metal' || cls === 'Alloy') {
      assert.ok(e >= 10 && rho >= 1700 && k >= 5 && alpha <= 35, `${what}: metal ranges`);
    }
  }
  // IS 456: E = 5000 sqrt(fck) MPa for M25; IS 1786: Fe 500D has UTS at least 1.08 times the yield stress
  rel(material(/Concrete, M25/)[E], 5000 * Math.sqrt(25) / 1000, 0.01, 'M25 modulus');
  const fe500 = material(/Fe 500D/);
  assert.ok(fe500[YIELD] === 500 && fe500[UTS] >= 565 && fe500[UTS] >= 1.08 * fe500[YIELD]);
  assert.equal(material(/E350/)[YIELD], 350);
});

test('materials: densities and specific heats agree with the other reference tables', () => {
  const table = (id) => reference.find((t) => t.id === id).rows();
  const densities = new Map(table('material-densities').map((r) => [r[0], r[1]]));
  const heats = new Map(table('specific-heat-table').map((r) => [r[0], r[1]]));
  const sameDensity = [
    [/E250/, 'Steel (mild/carbon)'], [/^Stainless steel 304/, 'Stainless steel'], [/Grey cast iron/, 'Cast iron'], [/6061/, 'Aluminium'],
    [/^Copper/, 'Copper'], [/Brass/, 'Brass'], [/Phosphor bronze/, 'Bronze'], [/^Lead/, 'Lead'], [/^Zinc/, 'Zinc'], [/Tungsten/, 'Tungsten'],
    [/Nickel/, 'Nickel'], [/Ti-6Al-4V/, 'Titanium'], [/Magnesium/, 'Magnesium'], [/Granite/, 'Granite'], [/Soda-lime/, 'Glass'],
    [/Concrete, M25/, 'Plain concrete'], [/HDPE/, 'HDPE'], [/PVC/, 'PVC (rigid)'], [/Nylon/, 'Nylon 6/6'],
  ];
  for (const [re, other] of sameDensity) {
    assert.ok(densities.has(other), other);
    rel(material(re)[RHO], densities.get(other), 0.03, `density of ${other}`);
  }
  const sameHeat = [
    [/E250/, 'Steel'], [/^Stainless steel 304/, 'Stainless steel'], [/6061/, 'Aluminium'], [/^Copper/, 'Copper'], [/Brass/, 'Brass'],
    [/^Lead/, 'Lead'], [/^Zinc/, 'Zinc'], [/Nickel/, 'Nickel'], [/Ti-6Al-4V/, 'Titanium'], [/Granite/, 'Granite'],
    [/Soda-lime/, 'Glass'], [/Concrete, M25/, 'Concrete'],
  ];
  for (const [re, other] of sameHeat) {
    assert.ok(heats.has(other), other);
    rel(material(re)[CP], heats.get(other), 0.03, `specific heat of ${other}`);
  }
});

const abbreviations = rowsOf('abbreviations-and-full-forms');
// Letters taken from inside words (HTML, DBMS), a contraction or a foreign name (UTC, XML) cannot be checked against word initials
const IRREGULAR = new Set(['ASEAN', 'BHIM', 'Bit', 'CIBIL', 'COBOL', 'DBMS', 'DNA', 'EXIM Bank', 'FORTRAN', 'HTML', 'HTTP', 'HTTPS', 'IMPS', 'ISO', 'Modem', 'MP3', 'NABARD', 'NITI Aayog', 'OD', 'QR code', 'RADAR', 'RFID', 'RNA', 'SONAR', 'UIDAI', 'UNICEF', 'UNIVAC', 'UTC', 'Wi-Fi', 'XML']);

test('abbreviations: areas, A to Z order and no duplicates', () => {
  assert.equal(abbreviations, ABBREVIATIONS);
  assert.ok(abbreviations.length >= 150 && abbreviations.length <= 260, `${abbreviations.length} rows`);
  const count = {};
  for (const r of abbreviations) count[r[2]] = (count[r[2]] || 0) + 1;
  assert.deepEqual(Object.keys(count).sort(), ['Banking and finance', 'Computer', 'General']);
  for (const [area, n] of Object.entries(count)) assert.ok(n >= 50, `${area}: ${n} rows`);
  const keys = abbreviations.map((r) => r[0].toUpperCase());
  assert.deepEqual(keys, [...keys].sort());
  const pairs = new Set(abbreviations.map((r) => `${r[0]}|${r[2]}`));
  assert.equal(pairs.size, abbreviations.length, 'an abbreviation appears twice in one area');
  for (const ab of ['NIC', 'BIS', 'RRB']) assert.equal(abbreviations.filter((r) => r[0] === ab).length, 2, `${ab} has two meanings`);
  for (const [ab, full] of abbreviations) assert.notEqual(full.toUpperCase(), ab.toUpperCase(), ab);
});

test('abbreviations: well-known expansions', () => {
  const full = (ab, area) => abbreviations.find((r) => r[0] === ab && r[2] === area)?.[1];
  const known = {
    Computer: { CPU: 'Central Processing Unit', RAM: 'Random Access Memory', ROM: 'Read-Only Memory', BIOS: 'Basic Input/Output System', HTTP: 'HyperText Transfer Protocol', URL: 'Uniform Resource Locator', USB: 'Universal Serial Bus', ASCII: 'American Standard Code for Information Interchange', LAN: 'Local Area Network', DNS: 'Domain Name System', SMTP: 'Simple Mail Transfer Protocol', SQL: 'Structured Query Language' },
    'Banking and finance': { NEFT: 'National Electronic Funds Transfer', RTGS: 'Real Time Gross Settlement', IMPS: 'Immediate Payment Service', UPI: 'Unified Payments Interface', KYC: 'Know Your Customer', IFSC: 'Indian Financial System Code', MICR: 'Magnetic Ink Character Recognition', CRR: 'Cash Reserve Ratio', SLR: 'Statutory Liquidity Ratio', NPA: 'Non-Performing Asset', SEBI: 'Securities and Exchange Board of India', NABARD: 'National Bank for Agriculture and Rural Development', GST: 'Goods and Services Tax', PAN: 'Permanent Account Number' },
    General: { ISRO: 'Indian Space Research Organisation', DRDO: 'Defence Research and Development Organisation', UNESCO: 'United Nations Educational, Scientific and Cultural Organization',     WHO: 'World Health Organization', NASA: 'National Aeronautics and Space Administration', DNA: 'Deoxyribonucleic Acid', UPSC: 'Union Public Service Commission' },
  };
  for (const [area, list] of Object.entries(known)) {
        for (const [ab, expansion] of Object.entries(list)) assert.equal(full(ab, area), expansion, ab);
  }
  assert.equal(full('NITI Aayog', 'General'), 'National Institution for Transforming India');
  assert.match(full('Wi-Fi', 'Computer'), /not officially an abbreviation/);
});

test('abbreviations: letters are the initials of the full form', () => {
  for (const [ab, full] of abbreviations) {
    if (IRREGULAR.has(ab)) continue;
    const letters = ab.replace(/[^A-Za-z]/g, '').toUpperCase();
    const initials = full.replace(/\(.*?\)/g, ' ').split(/[\s/-]+/).filter(Boolean).map((w) => w[0].toUpperCase());
    let matched = 0;
    for (const c of initials) if (c === letters[matched]) matched++;
    assert.equal(matched, letters.length, `${ab}: ${full}`);
  }
});

const constitution = rowsOf('constitution-of-india-at-a-glance');
const inGroup = (group) => constitution.filter((r) => r[3] === group);
const base = (ref) => parseInt(/\d+/.exec(ref)[0], 10);
const span = (ref) => ref.replace(/^Articles? /, '').split('–');
const PARTS = ['I', 'II', 'III', 'IV', 'IVA', 'V', 'VI', 'VII', 'VIII', 'IX', 'IXA', 'IXB', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XIVA', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII'].map((p) => `Part ${p}`);

test('constitution: groups, sizes and unique entries', () => {
  assert.equal(constitution, CONSTITUTION);
  const sizes = {};
  for (const r of constitution) sizes[r[3]] = (sizes[r[3]] || 0) + 1;
  assert.deepEqual(sizes, { Parts: 26, Schedules: 12, 'Fundamental Rights': 26, DPSP: 20, 'Fundamental Duties': 11, Emergency: 9, Amendment: 4, 'Key Articles': 34 });
  assert.equal(new Set(constitution.map((r) => `${r[3]}|${r[1]}`)).size, constitution.length, 'a reference repeats within a group');
  assert.ok(constitution.length >= 100 && constitution.length <= 160);
});

test('constitution: the Parts run without gaps from Article 1 to Article 395', () => {
  const parts = inGroup('Parts');
  assert.deepEqual(parts.map((r) => r[0]), PARTS);
  let last = 0;
  for (const [, ref] of parts) {
    const [from, to = from] = span(ref);
    assert.equal(base(from), /[A-Z]$/.test(from) ? last : last + 1, `${ref} does not follow Article ${last}`);
    last = base(to);
  }
  assert.equal(last, 395);
});

test('constitution: every Article is listed under the Part that contains it', () => {
  const ranges = inGroup('Parts').map(([part, ref]) => {
    const [from, to = from] = span(ref);
    return { part, from: base(from), to: base(to) };
  });
  let checked = 0;
  for (const [part, ref, , group] of constitution) {
    if (group === 'Parts' || group === 'Schedules' || part.startsWith('Parts ')) continue;
    const n = base(ref);
    assert.ok(ranges.some((p) => p.part === part && p.from <= n && n <= p.to), `${ref} is not in ${part}`);
    checked++;
  }
  assert.ok(checked > 100);
  // the one row that spans two Parts: Article 4 (Part I) and Article 169 (Part VI)
  assert.deepEqual(inGroup('Amendment').find((r) => r[0].startsWith('Parts '))?.slice(0, 2), ['Parts I and VI', 'Articles 4 and 169']);
});

test('constitution: Part III, Part IV, Article 51A and Part XVIII are complete', () => {
  const numbers = (group) => new Set(inGroup(group).map((r) => base(r[1])));
  for (let n = 12; n <= 35; n++) assert.ok(numbers('Fundamental Rights').has(n), `Article ${n}`);
  for (let n = 36; n <= 51; n++) assert.ok(numbers('DPSP').has(n), `Article ${n}`);
  for (let n = 352; n <= 360; n++) assert.ok(numbers('Emergency').has(n), `Article ${n}`);
  const refs = (group) => inGroup(group).map((r) => r[1]);
  for (const ref of ['Article 21A', 'Articles 31A–31C']) assert.ok(refs('Fundamental Rights').includes(ref), ref);
  for (const ref of ['Article 39A', 'Article 43A', 'Article 43B', 'Article 48A']) assert.ok(refs('DPSP').includes(ref), ref);
  assert.deepEqual(refs('Fundamental Duties'), 'abcdefghijk'.split('').map((c) => `Article 51A(${c})`));
  assert.ok(inGroup('Fundamental Rights').every((r) => r[0] === 'Part III'));
  assert.ok(inGroup('DPSP').every((r) => r[0] === 'Part IV'));
  assert.ok(inGroup('Fundamental Duties').every((r) => r[0] === 'Part IVA'));
  assert.ok(inGroup('Emergency').every((r) => r[0] === 'Part XVIII'));
});

test('constitution: schedules and spot headings', () => {
  const schedules = inGroup('Schedules');
  const ordinals = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
  assert.deepEqual(schedules.map((r) => r[1]), ordinals.map((o) => `${o} Schedule`));
  assert.ok(schedules.every((r) => r[0] === '—'));
  const subject = (group, ref) => inGroup(group).find((r) => r[1] === ref)[2];
  assert.match(subject('Schedules', 'Seventh Schedule'), /Union List, State List and Concurrent List/);
  assert.match(subject('Schedules', 'Tenth Schedule'), /defection/);
  assert.match(subject('Schedules', 'Eleventh Schedule'), /Panchayats/);
  assert.match(subject('Schedules', 'Twelfth Schedule'), /Municipalities/);
  assert.match(subject('Fundamental Rights', 'Article 14'), /^Equality before law/);
  assert.match(subject('Fundamental Rights', 'Article 17'), /untouchability/);
  assert.match(subject('Fundamental Rights', 'Article 21'), /life and personal liberty/);
  assert.match(subject('Fundamental Rights', 'Article 21A'), /six to fourteen/);
  assert.match(subject('Fundamental Rights', 'Article 32'), /habeas corpus.*mandamus.*prohibition.*certiorari.*quo warranto/);
  assert.match(subject('DPSP', 'Article 44'), /Uniform civil code/);
  assert.match(subject('Fundamental Duties', 'Article 51A(k)'), /six and fourteen/);
  assert.match(subject('Emergency', 'Article 352'), /war, external aggression or armed rebellion/);
  assert.match(subject('Emergency', 'Article 356'), /President's Rule/);
  assert.match(subject('Emergency', 'Article 360'), /financial emergency/);
  assert.match(subject('Amendment', 'Article 368(2)'), /two-thirds/);
  assert.match(subject('Key Articles', 'Article 226'), /High Courts.*writs/);
});

test('constitution: lists headings only, with no amendment counts or recent dates', () => {
  for (const [, ref, subject] of constitution) {
    const text = `${ref} ${subject}`;
    assert.ok(!/\b(19[6-9]\d|20\d\d)\b/.test(text.replace('repealed in 1956', '')), text);
    assert.ok(!/\d+(st|nd|rd|th) Amendment/i.test(text), text);
  }
});
