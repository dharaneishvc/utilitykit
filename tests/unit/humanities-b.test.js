import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/humanities-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { PSYCH_AREAS } from '../../site/src/lib/humanities-psychology.js';
import { MEDIA_TYPES } from '../../site/src/lib/humanities-media.js';
import { SCHEMES } from '../../site/src/lib/humanities-classification.js';
import { rowsOf } from '../../site/src/lib/humanities-text.js';

test('rowsOf splits pipe-separated lines into trimmed cells', () => {
  assert.deepEqual(rowsOf('\n a | b |c\nd|e| f \n'), [['a', 'b', 'c'], ['d', 'e', 'f']]);
});

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const tableRows = (id) => {
  const t = tool(id);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};

// Head, row width, clean cells and unique keys for a reference table; returns the rows.
const checkTable = (id, head, minRows, keyColumns) => {
  assert.deepEqual(tool(id).head, head);
  const rows = tableRows(id);
  assert.ok(rows.length >= minRows, `${id}: ${rows.length} rows`);
  const key = (r) => keyColumns.map((i) => r[i]).join(' / ').toLowerCase();
  for (const r of rows) {
    assert.equal(r.length, head.length, `${id}: ${key(r)} has ${r.length} cells`);
    for (const c of r) assert.ok(c.length >= 1 && !/undefined|NaN/.test(c), `${id}: bad cell in ${key(r)}`);
  }
  const keys = rows.map(key);
  assert.equal(new Set(keys).size, keys.length, `${id}: duplicate row ${keys.find((k, i) => keys.indexOf(k) !== i)}`);
  return rows;
};
const yearsIn = (text) => [...text.matchAll(/\b(1[5-9]\d\d|20[0-2]\d)\b/g)].map((m) => Number(m[1]));

const GROUPS = {
  'psychology-concepts-table': 'Psychology and sociology',
  'sociology-thinkers-concepts-table': 'Psychology and sociology',
  'communication-media-theories-table': 'Media and communication',
  'library-classification-reference': 'Library and research',
};

test('every humanities-b tool sits in a declared topic with clean metadata', () => {
  const topics = CATEGORY_BY_ID.humanities.topics;
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a humanities topic`);
    assert.equal(t.group, GROUPS[t.id], t.id);
    assert.equal(t.type, 'table', t.id);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.match(t.note, /\S/, `${t.id}: note`);
  }
  assert.deepEqual(tools.map((t) => t.id).sort(), Object.keys(GROUPS).sort());
});

// ---------- psychology ----------

test('psychology-concepts-table: shape, areas and named items', () => {
  const rows = checkTable('psychology-concepts-table', ['Area', 'Term or theory', 'Proponent', 'Key idea', 'Example'], 120, [1]);
  const areas = rows.map((r) => r[0]);
  assert.deepEqual([...new Set(areas)], PSYCH_AREAS, 'areas appear in order, each in one block');
  const count = (area) => areas.filter((a) => a === area).length;
  const minimum = { Schools: 7, Learning: 15, Memory: 12, Intelligence: 10, Personality: 12, Motivation: 8, Emotion: 6, Stress: 6, 'Social psychology': 25, 'Defence mechanisms': 12 };
  for (const [area, n] of Object.entries(minimum)) assert.ok(count(area) >= n, `${area}: ${count(area)} rows`);
  const has = (area, ...texts) => {
    for (const text of texts) assert.ok(rows.some((r) => r[0] === area && `${r[1]} ${r[2]}`.toLowerCase().includes(text.toLowerCase())), `${area}: ${text}`);
  };
  has('Schools', 'structuralism', 'functionalism', 'behaviourism', 'gestalt', 'psychoanalysis', 'humanistic', 'cognitive');
  has('Learning', 'classical conditioning', 'operant conditioning', 'fixed-ratio', 'variable-ratio', 'fixed-interval', 'variable-interval', 'thorndike', 'bandura', 'köhler', 'tolman');
  has('Memory', 'atkinson', 'baddeley', 'levels of processing', 'interference', 'ebbinghaus');
  has('Intelligence', 'spearman', 'thurstone', 'guilford', 'cattell', 'sternberg', 'goleman', 'gardner');
  has('Personality', 'freud', 'jung', 'adler', 'allport', 'cattell', 'eysenck', 'big five', 'rogers');
  has('Motivation', 'maslow', 'hull', 'mcclelland');
  has('Emotion', 'james–lange', 'cannon–bard', 'schachter–singer', 'lazarus', 'plutchik');
  has('Stress', 'selye', 'folkman');
  has('Social psychology', 'cognitive dissonance', 'asch', 'milgram', 'bystander', 'attribution', 'groupthink');
  has('Defence mechanisms', 'repression', 'denial', 'projection', 'displacement', 'reaction formation', 'regression', 'rationalisation', 'sublimation');
});

test('psychology-concepts-table: dates are plausible and developmental theories are left to the education table', () => {
  const rows = tableRows('psychology-concepts-table');
  for (const r of rows) for (const y of yearsIn(r[2])) assert.ok(y >= 1850 && y <= 2024, `${r[1]}: year ${y}`);
  for (const r of rows) assert.ok(!/piaget|vygotsky|kohlberg|erikson|zone of proximal|bloom/i.test(r[1]), `${r[1]} belongs in the educational psychology table`);
});

test('psychology-concepts-table: worked numbers in the examples are right', () => {
  const rows = tableRows('psychology-concepts-table');
  const ratio = rows.find((r) => r[1].startsWith('Intelligence quotient'));
  const [, mental, chronological, iq] = /Mental age (\d+) at age (\d+) gives an IQ of (\d+)/.exec(ratio[4]);
  assert.equal(Math.round((mental / chronological) * 100), Number(iq));
  assert.match(ratio[3], /mental age ÷ chronological age\) × 100/);
  const deviation = rows.find((r) => r[1] === 'Deviation IQ');
  assert.match(deviation[3], /mean 100 and standard deviation 15/);
  assert.match(deviation[4], /115.*84th percentile/);
  const wheel = rows.find((r) => r[1] === 'Wheel of emotions');
  assert.equal(wheel[3].match(/\w+–\w+/g).length, 4, 'four opposite pairs');
});

// ---------- sociology ----------

const INDIAN_THINKERS = ['G. S. Ghurye', 'Nirmal Kumar Bose', 'Verrier Elwin', 'M. N. Srinivas', 'Louis Dumont', 'A. R. Desai', 'D. P. Mukerji', 'Irawati Karve', 'André Béteille', 'Yogendra Singh', 'S. C. Dube', 'B. R. Ambedkar', 'McKim Marriott', 'Robert Redfield'];

test('sociology-thinkers-concepts-table: shape, thinkers and core terms', () => {
  const rows = checkTable('sociology-thinkers-concepts-table', ['Thinker', 'School or approach', 'Concept', 'Meaning', 'Key work and year'], 110, [0, 2]);
  const thinkers = rows.map((r) => r[0]);
  for (const name of ['Comte', 'Spencer', 'Marx', 'Durkheim', 'Weber', 'Tönnies', 'Simmel', 'Mead', 'Cooley', 'Parsons', 'Merton', 'Goffman', 'Garfinkel', 'Giddens', 'Bourdieu', 'Foucault', 'Habermas', 'Mills', 'Veblen', 'Ghurye', 'Srinivas', 'Dumont', 'Desai', 'Mukerji', 'Karve', 'Béteille', 'Yogendra Singh']) {
    assert.ok(thinkers.some((t) => t.includes(name)), name);
  }
  const concepts = rows.map((r) => r[2].toLowerCase());
  for (const term of ['socialisation', 'status and role', 'stratification', 'caste', 'class', 'culture', 'norms', 'institutions', 'social change']) {
    assert.ok(concepts.some((c) => c.includes(term)), `core term ${term}`);
  }
  const firstIndian = thinkers.findIndex((t) => INDIAN_THINKERS.includes(t));
  assert.deepEqual([...new Set(thinkers.slice(firstIndian))], INDIAN_THINKERS, 'Indian sociologists form the last block');
  assert.ok(thinkers.slice(0, firstIndian).every((t) => !INDIAN_THINKERS.includes(t)));
});

test('sociology-thinkers-concepts-table: every work carries one consistent, plausible year', () => {
  const dated = new Map();
  for (const r of tableRows('sociology-thinkers-concepts-table')) {
    for (const work of r[4].split('; ')) {
      const [, title, years] = /^(.*?) \((.*)\)$/.exec(work) ?? assert.fail(`${r[0]}: "${work}" needs a year`);
      assert.ok(yearsIn(years).length >= 1 && yearsIn(years).every((y) => y >= 1800 && y <= 2024), `${title}: ${years}`);
      assert.equal(dated.get(title) ?? years, years, `${title} is dated two ways`);
      dated.set(title, years);
    }
  }
  const known = {
    'The Division of Labour in Society': '1893', 'The Rules of Sociological Method': '1895', Suicide: '1897', 'The Elementary Forms of Religious Life': '1912',
    'The Protestant Ethic and the Spirit of Capitalism': '1904–05', 'Economy and Society': '1922', 'The Communist Manifesto': '1848, with Friedrich Engels', 'Capital, volume 1': '1867',
    'Course of Positive Philosophy': '1830–42', 'Gemeinschaft und Gesellschaft': '1887', 'Mind, Self and Society': '1934', 'Homo Hierarchicus': '1966', 'Caste and Race in India': '1932',
    'Social Change in Modern India': '1966', 'Caste, Class and Power': '1965', 'Modernization of Indian Tradition': '1973', 'Annihilation of Caste': '1936',
  };
  for (const [title, years] of Object.entries(known)) assert.equal(dated.get(title), years, title);
});

test('sociology-thinkers-concepts-table: classic classifications are complete', () => {
  const rows = tableRows('sociology-thinkers-concepts-table');
  const meaning = (thinker, concept) => rows.find((r) => r[0].includes(thinker) && r[2] === concept)?.[3] ?? assert.fail(`${thinker}: ${concept}`);
  const lists = [
    ['Comte', 'Law of three stages', ['theological', 'metaphysical', 'positive']],
    ['Durkheim', 'Types of suicide', ['Egoistic', 'altruistic', 'anomic', 'fatalistic']],
    ['Weber', 'Types of social action', ['Instrumentally rational', 'value-rational', 'affectual', 'traditional']],
    ['Weber', 'Types of authority', ['Traditional', 'charismatic', 'legal-rational']],
    ['Weber', 'Class, status and party', ['class', 'status', 'party']],
    ['Parsons', 'AGIL scheme', ['Adaptation', 'Goal attainment', 'Integration', 'Latency']],
    ['Merton', 'Strain theory of deviance', ['conformity', 'innovation', 'ritualism', 'retreatism', 'rebellion']],
    ['Ghurye', 'Features of caste', ['Segmental division', 'hierarchy', 'food and social contact', 'disabilities', 'occupation', 'marriage']],
    ['Karve', 'Kinship zones of India', ['northern', 'central', 'southern', 'eastern']],
    ['Wallerstein', 'World-system', ['core', 'semi-periphery', 'periphery']],
  ];
  for (const [thinker, concept, parts] of lists) {
    for (const part of parts) assert.ok(meaning(thinker, concept).toLowerCase().includes(part.toLowerCase()), `${thinker}: ${concept} lacks "${part}"`);
  }
  assert.match(meaning('Merton', 'Manifest and latent functions'), /intended.*unintended/);
});

// ---------- media and communication ----------

test('communication-media-theories-table: shape, types and named items', () => {
  const rows = checkTable('communication-media-theories-table', ['Name', 'Type', 'Proponent and year', 'Key idea', 'Example'], 70, [0]);
  for (const r of rows) assert.ok(MEDIA_TYPES.includes(r[1]), `${r[0]}: type "${r[1]}"`);
  for (const type of MEDIA_TYPES) assert.ok(rows.some((r) => r[1] === type), `no ${type}`);
  const named = (...names) => {
    for (const name of names) assert.ok(rows.some((r) => r[0].toLowerCase().includes(name.toLowerCase())), name);
  };
  named('Aristotle', 'Lasswell', 'Shannon–Weaver', 'Schramm', 'Osgood–Schramm', 'SMCR', 'Westley–MacLean', 'Dance', 'Newcomb', 'Hypodermic', 'Two-step', 'Agenda-setting', 'Cultivation',
    'Uses and gratifications', 'Spiral of silence', 'Gatekeeping', 'Framing', 'Priming', 'Knowledge gap', 'Diffusion of innovations', 'Media dependency', 'medium is the message', 'Culture industry',
    'Propaganda model', 'Public sphere', 'Hegemony', 'Encoding and decoding', 'Development communication');
  named('Intrapersonal', 'Interpersonal', 'Group communication', 'Public communication', 'Mass communication', 'Verbal and non-verbal', 'Noise', 'Physical barriers', 'Semantic barriers', 'Psychological barriers', 'Cultural barriers');
  const normative = rows.filter((r) => r[1] === 'Normative theory').map((r) => r[0]);
  for (const name of ['Authoritarian theory', 'Libertarian theory', 'Social responsibility theory', 'Soviet communist theory']) {
    assert.ok(normative.includes(name), name);
    assert.match(rows.find((r) => r[0] === name)[2], /Siebert, .*Peterson and .*Schramm, 1956/, name);
  }
});

test('communication-media-theories-table: dates are plausible and the adopter shares add up', () => {
  const rows = tableRows('communication-media-theories-table');
  for (const r of rows) for (const y of yearsIn(r[2])) assert.ok(y >= 1898 && y <= 2024, `${r[0]}: year ${y}`);
  const byName = (name) => rows.find((r) => r[0] === name) ?? assert.fail(name);
  assert.match(byName('Shannon–Weaver model')[2], /1948–49/);
  assert.match(byName('Agenda-setting')[2], /McCombs and Donald Shaw, 1972/);
  assert.match(byName('Diffusion of innovations')[2], /Rogers, 1962/);
  const shares = [...byName('Diffusion of innovations')[3].matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]));
  assert.equal(shares.length, 5);
  assert.equal(shares.reduce((a, b) => a + b, 0), 100);
});

// ---------- library classification ----------

const classification = () => checkTable('library-classification-reference', ['Scheme', 'Code', 'Class or term', 'Meaning or note'], 200, [0, 1, 2]);
const ofScheme = (rows, scheme) => rows.filter((r) => r[0] === scheme && r[1] !== 'Overview');

test('library-classification-reference: schemes appear in order, each in one block', () => {
  const rows = classification();
  assert.deepEqual([...new Set(rows.map((r) => r[0]))], SCHEMES);
  for (const scheme of SCHEMES) {
    const block = rows.filter((r) => r[0] === scheme);
    const overviews = block.filter((r) => r[1] === 'Overview');
    if (scheme.endsWith('terms')) assert.equal(overviews.length, 0, scheme);
    else assert.deepEqual(overviews, [block[0]], `${scheme}: one overview row, first in its block`);
  }
});

test('library-classification-reference: DDC has ten main classes and one hundred divisions', () => {
  const ddc = ofScheme(classification(), 'DDC');
  assert.deepEqual(ddc.map((r) => r[1]), Array.from({ length: 100 }, (_, i) => String(i * 10).padStart(3, '0')));
  for (const r of ddc.filter((x) => x[1].endsWith('00'))) assert.match(r[3], new RegExp(`^Main class ${r[1][0]}:`), r[1]);
  assert.equal(ddc.filter((r) => r[3].startsWith('Main class')).length, 10);
  const name = (code) => ddc.find((r) => r[1] === code)[2];
  const spot = {
    '000': 'Computer science, information and general works', '020': 'Library and information sciences', '040': 'Unassigned', 150: 'Psychology', 170: 'Ethics', 290: 'Other religions',
    300: 'Social sciences', 340: 'Law', 370: 'Education', 400: 'Language', 510: 'Mathematics', 540: 'Chemistry', 570: 'Biology', 610: 'Medicine and health', 630: 'Agriculture',
    780: 'Music', 800: 'Literature', 900: 'History and geography', 920: 'Biography and genealogy', 950: 'History of Asia',
  };
  for (const [code, expected] of Object.entries(spot)) assert.equal(name(code), expected, code);
  assert.match(ddc.find((r) => r[1] === '950')[3], /India.* 954/);
  assert.match(ddc.find((r) => r[1] === '510')[3], /algebra \(512\).*arithmetic \(513\).*geometry \(516\)/i);
});

test('library-classification-reference: UDC main classes 0 to 9 with class 4 vacant, and the auxiliary signs', () => {
  const udc = ofScheme(classification(), 'UDC');
  assert.deepEqual(udc.slice(0, 10).map((r) => r[1]), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.deepEqual(udc.filter((r) => r[2] === 'Vacant').map((r) => r[1]), ['4']);
  assert.match(udc[5][2], /^Mathematics\. Natural sciences/);
  assert.match(udc[9][2], /^Geography\. Biography\. History/);
  const signs = udc.slice(10).map((r) => r[1]);
  for (const sign of ['=…', '(0…)', '(1/9)', '+', '/', ':', '[ ]', '*', 'A/Z']) assert.ok(signs.includes(sign), sign);
  const note = (sign) => udc.find((r) => r[1] === sign)[3];
  assert.match(note('+'), /59\+636/);
  assert.match(note('/'), /592\/599/);
  assert.match(note(':'), /17:7/);
  assert.match(note('[ ]'), /311:\[622\+669\]\(485\)/);
  assert.match(note('=…'), /51\(075\)=111/);
});

test('library-classification-reference: Colon Classification main classes and PMEST', () => {
  const colon = ofScheme(classification(), 'Colon');
  const mainClasses = colon.slice(0, 32).map((r) => r[1]);
  assert.deepEqual(mainClasses, ['z', '1', '2', '3', '4', ...'ABCDEFGHIJKLM', 'Δ', ...'NOPQRSTUVWXYZ']);
  const name = (symbol) => colon.find((r) => r[1] === symbol)[2];
  assert.equal(name('z'), 'Generalia');
  assert.equal(name('Z'), 'Law');
  assert.equal(name('L'), 'Medicine');
  assert.equal(name('Y'), 'Sociology');
  const facets = colon.slice(32).filter((r) => r[1] !== 'PMEST');
  assert.deepEqual(facets.map((r) => [r[1], r[2]]), [[', (comma)', 'Personality (P)'], ['; (semicolon)', 'Matter (M)'], [': (colon)', 'Energy (E)'], ['. (full stop)', 'Space (S)'], ["' (apostrophe)", 'Time (T)']]);
  const example = colon.find((r) => r[1] === 'PMEST')[3];
  const at = [',', ';', ':', '.', "'"].map((mark) => example.indexOf(mark));
  assert.ok(at.every((i, k) => i > (at[k - 1] ?? -1)), `facet marks out of order in the example: ${at}`);
});

test('library-classification-reference: LC letters, laws and canons, cataloguing terms', () => {
  const rows = classification();
  const lcc = ofScheme(rows, 'LCC');
  const used = lcc.filter((r) => r[1].length === 1).map((r) => r[1]);
  const unused = lcc.find((r) => r[2] === 'Not used')[1].split(', ');
  assert.deepEqual(used, [...'ABCDEFGHJKLMNPQRSTUVZ']);
  assert.deepEqual([...used, ...unused].sort(), [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']);
  assert.match(rows.find((r) => r[0] === 'LCC' && r[1] === 'Overview')[3], new RegExp(`${used.length} main classes`));
  const name = (letter) => lcc.find((r) => r[1] === letter)[2];
  assert.equal(name('K'), 'Law');
  assert.equal(name('Z'), 'Bibliography, library science, information resources');
  assert.equal(name('Q'), 'Science');
  const laws = ofScheme(rows, 'Laws and canons');
  assert.deepEqual(laws.filter((r) => r[1].startsWith('Law ')).map((r) => r[2]), ['Books are for use', 'Every reader his or her book', 'Every book its reader', 'Save the time of the reader', 'The library is a growing organism']);
  const canons = (group) => laws.filter((r) => r[1] === group).length;
  assert.deepEqual([canons('Characteristics'), canons('Array'), canons('Chain'), canons('Cataloguing')], [5, 4, 2, 8]);
  assert.match(rows.find((r) => r[0] === 'Laws and canons' && r[1] === 'Overview')[3], /1931/);
  const terms = new Set(rows.filter((r) => r[0] === 'Cataloguing terms' || r[0] === 'Classification terms').map((r) => r[2]));
  for (const term of ['AACR2', 'RDA', 'MARC 21', 'ISBD', 'Dublin Core', 'FRBR', 'Call number', 'Accession register', 'Classified catalogue', 'Dictionary catalogue', 'Union catalogue', 'OPAC', 'Facet', 'Array', 'Chain', 'Notation']) assert.ok(terms.has(term), term);
  const note = (term) => rows.find((r) => r[2] === term)[3];
  assert.match(note('ISBD'), /eight areas/);
  assert.match(note('Dublin Core'), /fifteen elements/);
  assert.match(note('ISBN'), /13-digit.*10 digits before 2007/);
  assert.match(note('ISSN'), /eight-digit/);
  assert.match(note('FRBR'), /Work, Expression, Manifestation and Item/);
});
