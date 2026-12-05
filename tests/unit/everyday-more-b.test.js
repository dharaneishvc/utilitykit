import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/everyday-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { SQFT_PER_SQM, LAYOUTS, areaNeeded, capacityOf, comfortBand, planEvent } from '../../site/src/lib/everyday-more-b-event.js';

const byId = Object.fromEntries(tools.map((t) => [t.id, t]));
const ID = 'event-space-seating-planner';

function calc(over = {}) {
  const t = byId[ID];
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
const out = (over) => {
  const r = calc(over);
  assert.ok(r.ok, r.error);
  return r.out;
};
const rows = (over) => Object.fromEntries(out(over).rows.map((r) => [r.label, r.value]));
const fails = (over, pattern) => {
  const r = calc(over);
  assert.equal(r.ok, false, `should reject ${JSON.stringify(over)}`);
  if (pattern) assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test('event planner is in its topic with a short description and inputs per the specification', () => {
  const t = byId[ID];
  assert.equal(tools.length, 1);
  assert.equal(t.group, 'Food and party planning');
  assert.ok(CATEGORY_BY_ID.everyday.topics.includes(t.group));
  assert.equal(t.type, 'calc');
  assert.ok(t.desc.length <= 140);
  assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12);
  assert.deepEqual(t.inputs.map((i) => i.id), ['dir', 'guests', 'area', 'unit', 'layout', 'seats', 'stage', 'per', 'buf', 'spare']);
  assert.match(t.note, /Fire-safety and local building rules/);
  assert.deepEqual(defaults(t), { dir: 'need', guests: '250', area: '4000', unit: 'sqft', layout: 'banquet', seats: '10', stage: '8', per: '', buf: '75', spare: '5' });
});

test('layout allowances and what each layout needs', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(LAYOUTS).map(([id, l]) => [id, l.per])), { theatre: 7, classroom: 15, banquet: 12, cocktail: 7, buffet: 14 });
  assert.deepEqual(Object.keys(LAYOUTS).filter((id) => LAYOUTS[id].rounds), ['banquet', 'buffet']);
  assert.deepEqual(Object.keys(LAYOUTS).filter((id) => LAYOUTS[id].counters), ['buffet']);
  assert.deepEqual(Object.keys(LAYOUTS).filter((id) => !LAYOUTS[id].chairs), ['cocktail']);
  near(SQFT_PER_SQM, 10.7639, 1e-5);
});

// ---------------------------------------------------------------- floor area needed

test('guests to floor area: 250 guests at banquet rounds with an 8% stage', () => {
  const r = rows();
  near(r['Floor area needed'], Math.round((250 * 12) / 0.92), 0); // 3261 sq ft
  near(r['Same floor area needed in sq m'], 302.9, 1e-3);
  assert.equal(r['Usable area per guest'], 12);
  assert.equal(r['Stage and dance floor'], 261);
  assert.equal(r['Round tables'], 25);
  assert.equal(r['Chairs with spares'], 263); // 262.5 rounds up
  assert.equal(r['Buffet counters'], undefined);
  assert.equal(r['Comfort level'], 'Comfortable'); // 4000 sq ft against 3261 needed
});

test('theatre layout with no stage needs exactly guests × 7 sq ft and only chairs', () => {
  const r = rows({ layout: 'theatre', guests: 500, stage: 0 });
  assert.equal(r['Floor area needed'], 3500);
  assert.equal(r['Chairs with spares'], 525);
  assert.equal(r['Stage and dance floor'], undefined);
  assert.equal(r['Round tables'], undefined);
  assert.equal(r['Buffet counters'], undefined);
});

test('stage share enlarges the floor: area = guests × allowance ÷ (1 − share)', () => {
  assert.equal(rows({ guests: 100, stage: 0 })['Floor area needed'], 1200);
  assert.equal(rows({ guests: 100, stage: 40 })['Floor area needed'], 2000);
  assert.equal(rows({ guests: 100, stage: 40 })['Stage and dance floor'], 800);
  assert.equal(rows({ guests: 100, stage: 25 })['Floor area needed'], 1600);
});

test('dinner with buffet adds counters and the 14 sq ft allowance', () => {
  const r = rows({ layout: 'buffet', guests: 225, stage: 0 });
  assert.equal(r['Floor area needed'], 3150);
  assert.equal(r['Buffet counters'], 3); // exactly 225 ÷ 75
  assert.equal(r['Round tables'], 23);
  assert.equal(rows({ layout: 'buffet', guests: 226, stage: 0 })['Buffet counters'], 4);
  assert.equal(rows({ layout: 'buffet', guests: 250, buf: 100 })['Buffet counters'], 3);
});

test('cocktail has no tables, chairs or counters; classroom has chairs but no round tables', () => {
  const c = rows({ layout: 'cocktail' });
  for (const label of ['Round tables', 'Chairs with spares', 'Buffet counters']) assert.equal(c[label], undefined, label);
  const k = rows({ layout: 'classroom', guests: 40, stage: 0 });
  assert.equal(k['Floor area needed'], 600);
  assert.equal(k['Chairs with spares'], 42);
  assert.equal(k['Round tables'], undefined);
});

test('tables and chairs round up, exact multiples stay exact', () => {
  assert.equal(rows({ guests: 100, seats: 8 })['Round tables'], 13);
  assert.equal(rows({ guests: 96, seats: 8 })['Round tables'], 12);
  assert.equal(rows({ guests: 200, spare: 5 })['Chairs with spares'], 210);
  assert.equal(rows({ guests: 200, spare: 0 })['Chairs with spares'], 200);
  assert.equal(rows({ guests: 1, seats: 14 })['Round tables'], 1);
});

// ---------------------------------------------------------------- guests that fit

test('floor area to capacity: 4000 sq ft of banquet rounds holds 306 guests', () => {
  const o = out({ dir: 'fit' });
  assert.equal(o.rows[0].label, 'Guests that fit');
  assert.equal(o.rows[0].value, 306); // floor of 4000 × 0.92 ÷ 12
  const r = rows({ dir: 'fit' });
  assert.equal(r['Round tables'], 31);
  assert.equal(r['Chairs with spares'], 322);
  assert.equal(r['Stage and dance floor'], 320);
  near(r['Same floor area in sq m'], 371.6, 1e-3);
});

test('capacity table lists every layout for the same floor', () => {
  const t = out({ dir: 'fit' }).table;
  assert.deepEqual(t.head, ['Layout', 'Area per guest (sq ft)', 'Guests that fit']);
  assert.deepEqual(t.rows.map((r) => r[2]), [525, 245, 306, 525, 262]);
  assert.deepEqual(t.rows.map((r) => r[1]), [7, 15, 12, 7, 14]);
});

test('area table lists the floor needed for every layout', () => {
  const t = out().table;
  assert.deepEqual(t.head, ['Layout', 'Area per guest (sq ft)', 'Floor area needed (sq ft)']);
  assert.deepEqual(t.rows.map((r) => r[2]), [1902, 4076, 3261, 1902, 3804]);
});

test('square metres: area in, area per guest and results in the same unit', () => {
  const r = rows({ dir: 'fit', unit: 'sqm', area: 400 });
  assert.equal(r['Guests that fit'], 330); // 400 × 10.7639 × 0.92 ÷ 12
  assert.equal(r['Stage and dance floor'], 32);
  near(r['Same floor area in sq ft'], 4306, 1e-3);
  assert.equal(r['Usable area per guest'], 1.11);
  const t = out({ dir: 'fit', unit: 'sqm', area: 400 }).table;
  assert.equal(t.head[1], 'Area per guest (sq m)');
  assert.deepEqual(t.rows.map((x) => x[2]), [565, 264, 330, 565, 282]);
});

test('own area per guest in the chosen unit overrides the allowance', () => {
  const need = rows({ unit: 'sqm', per: 1.5, guests: 100, stage: 0 });
  assert.equal(need['Floor area needed'], 150);
  near(need['Same floor area needed in sq ft'], 1615, 1e-3);
  assert.equal(need['Usable area per guest'], 1.5);
  assert.equal(rows({ dir: 'fit', per: 10, area: 1000, stage: 0 })['Guests that fit'], 100);
});

test('very small halls are rejected with a clear message', () => {
  fails({ dir: 'fit', area: 5 }, /5 sq ft is too small: even one guest needs 12 sq ft/);
  fails({ dir: 'fit', area: 10, layout: 'theatre', stage: 40 }, /too small/);
  assert.ok(calc({ dir: 'fit', area: 14 }).ok); // 14 × 0.92 ÷ 12 is just over one guest
  assert.equal(calc({ dir: 'fit', area: 13 }).ok, false);
});

test('input limits are enforced', () => {
  fails({ guests: 0 }, /Guests must be at least 1/);
  fails({ guests: 20001 }, /at most 20000/);
  fails({ seats: 3 }, /at least 4/);
  fails({ stage: 41 }, /at most 40/);
  fails({ stage: -1 }, /at least 0/);
  fails({ area: 0 }, /greater than 0/);
  fails({ per: 0 }, /greater than 0/);
  fails({ buf: 10 }, /at least 20/);
  fails({ spare: 26 }, /at most 25/);
});

// ---------------------------------------------------------------- comfort level and the pure functions

test('comfort level compares the hall with the floor planned', () => {
  assert.equal(rows({ area: 3000 })['Comfort level'], 'Tight');
  assert.equal(rows({ area: 3261 })['Comfort level'], 'Comfortable');
  assert.equal(rows({ area: 4000 })['Comfort level'], 'Comfortable');
  assert.equal(rows({ area: 4400 })['Comfort level'], 'Comfortable'); // 1.35 × 3260.9 = 4402
  assert.equal(rows({ area: 4500 })['Comfort level'], 'Spacious');
  assert.equal(rows({ area: 4000, per: 9 })['Comfort level'], 'Spacious'); // 9 sq ft each is planned, so 4000 is ample
  assert.equal(rows({ area: 4000, per: 20 })['Comfort level'], 'Tight');
  assert.match(out({ area: 3000 }).rows.at(-1).hint, /^3,000 sq ft for 250 guests gives 11 sq ft each against 12 planned$/);
});

test('comfortBand thresholds', () => {
  assert.equal(comfortBand(0.5), 'Tight');
  assert.equal(comfortBand(0.99), 'Tight');
  assert.equal(comfortBand(1), 'Comfortable');
  assert.equal(comfortBand(1.35), 'Comfortable');
  assert.equal(comfortBand(1.36), 'Spacious');
  assert.equal(comfortBand(3), 'Spacious');
});

test('capacity and area needed are inverses for whole guests (no off-by-one from rounding)', () => {
  for (const per of [7, 12, 14, 15]) {
    for (const stage of [0, 8, 25, 40]) {
      for (let guests = 1; guests <= 600; guests += 7) {
        assert.equal(capacityOf(areaNeeded(guests, per, stage), per, stage), guests, `${guests} guests, ${per} sq ft, ${stage}%`);
      }
    }
  }
  near(areaNeeded(250, 12, 8), 3260.8695652, 1e-9);
  assert.equal(capacityOf(4000, 12, 8), 306);
});

test('planEvent works out both answers and the fit ratio', () => {
  const p = planEvent({ mode: 'need', layout: 'buffet', guests: 300, areaFt: 5000, perFt: null, stagePct: 10, seats: 10, perCounter: 75, sparePct: 5 });
  near(p.needFt, (300 * 14) / 0.9);
  assert.equal(p.capacity, Math.floor((5000 * 0.9) / 14));
  assert.equal(p.count, 300);
  assert.equal(p.tables, 30);
  assert.equal(p.chairs, 315);
  assert.equal(p.counters, 4);
  assert.equal(p.band, 'Comfortable'); // 5000 sq ft against 4667 needed is a ratio of 1.07
});
