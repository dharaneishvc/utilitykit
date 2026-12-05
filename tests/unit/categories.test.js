import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AREAS, CATEGORIES } from '../../site/src/categories.js';
import CATALOG from '../../site/src/catalog.js';
import { loadTools } from '../../site/src/registry.js';

const tools = await loadTools({ strict: true });

// Subjects and topics say what a tool is about, never who it is for or what it is vague about.
const NOT_A_SUBJECT = [
  /\bclass(es)?\b/i, /\bschool\b/i, /\bprimary\b/i, /\bsecondary\b/i, /\bjee\b/i, /\bneet\b/i, /\bGATE\b/, /\bncert\b/i, /\bcbse\b/i, /\bicse\b/i,
  /\bb\.?tech\b/i, /\bb\.?sc\b/i, /\bm\.?sc\b/i, /\bb\.?com\b/i, /\bmba\b/i, /\bbba\b/i, /\bUG\b/, /\bPG\b/, /\bundergraduate\b/i, /\bpostgraduate\b/i,
  /\bextras?\b/i, /\bmisc(ellaneous)?\b/i, /\bother\b/i, /\bgeneral\b(?! relativity| knowledge)/i, /\bcalculators?\b/i,
];

test('subjects belong to a known area and are listed area by area', () => {
  assert.equal(new Set(CATEGORIES.map((c) => c.id)).size, CATEGORIES.length);
  assert.equal(new Set(AREAS).size, AREAS.length);
  const rank = CATEGORIES.map((c) => AREAS.indexOf(c.area));
  assert.ok(rank.every((r) => r >= 0), 'every subject needs an area from AREAS');
  assert.deepEqual(rank, [...rank].sort((a, b) => a - b), 'CATEGORIES must follow the order of AREAS');
  for (const area of AREAS) assert.ok(CATEGORIES.some((c) => c.area === area), `area "${area}" has no subject`);
});

test('subject and topic names describe content, never a class, exam, degree or audience', () => {
  for (const c of CATEGORIES) {
    for (const text of [c.name, c.desc, ...c.topics]) {
      for (const re of NOT_A_SUBJECT) assert.ok(!re.test(text), `${c.id}: "${text}" matches ${re}`);
    }
    assert.ok(c.desc.length <= 120, `${c.id}: description is ${c.desc.length} characters`);
    assert.equal(new Set(c.topics).size, c.topics.length, `${c.id}: duplicate topic`);
    for (const topic of c.topics) assert.ok(topic.length <= 40 && /^[A-Z0-9]/.test(topic), `${c.id}: bad topic name "${topic}"`);
  }
});

test('every tool sits in one of its subject topics, and every topic has a tool', () => {
  for (const c of CATEGORIES) {
    const mine = tools.filter((t) => t.cat === c.id);
    for (const t of mine) assert.ok(c.topics.includes(t.group), `${t.id}: "${t.group}" is not a topic of ${c.id}`);
    for (const topic of c.topics) assert.ok(mine.some((t) => t.group === topic), `${c.id}: topic "${topic}" has no tool`);
  }
});

test('the generated catalogue lists topics in the declared order', () => {
  for (const c of CATEGORIES) {
    const listed = CATALOG[c.id].map(([group]) => group);
    assert.deepEqual(listed, c.topics.filter((topic) => listed.includes(topic)), `${c.id}: run npm run gen`);
  }
});
