import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/sizes-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { BEDS, bedRows } from '../../site/src/lib/sizes-more-b-home.js';
import { NEEDLES, HOOKS, YARNS, craftRows, oldNumbers, yarnsFor } from '../../site/src/lib/sizes-more-b-crafts.js';

const byId = Object.fromEntries(tools.map((t) => [t.id, t]));
const rowsOf = (id) => (typeof byId[id].rows === 'function' ? byId[id].rows() : byId[id].rows);
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const cells = (text) => text.split(' × ').map(Number);

test('sizes-more-b tools have the agreed ids, topics and short descriptions', () => {
  const topics = CATEGORY_BY_ID.sizes.topics;
  const expected = {
    'mattress-bed-size-chart': 'Home and furniture',
    'furniture-and-fixture-dimensions-table': 'Home and furniture',
    'knitting-needle-hook-size-chart': 'Sewing and crafts',
  };
  assert.deepEqual(tools.map((t) => t.id), Object.keys(expected));
  for (const t of tools) {
    assert.equal(t.group, expected[t.id], t.id);
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a sizes topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: keywords`);
    assert.equal(t.type, 'table');
    for (const r of rowsOf(t.id)) assert.equal(r.length, t.head.length, `${t.id}: ${JSON.stringify(r)}`);
  }
});

// ---------------------------------------------------------------- mattress-bed-size-chart

const beds = bedRows();
const bed = (region, name, size) => beds.find((r) => r[0] === region && r[1] === name && (!size || r[2] === size || r[3] === size));

test('bed chart: the Indian retail grid covers every width and length', () => {
  const india = beds.filter((r) => r[0] === 'India');
  assert.equal(india.length, 16);
  const widths = { Single: 36, Double: 48, Queen: 60, King: 72 };
  for (const [name, w] of Object.entries(widths)) {
    assert.deepEqual(india.filter((r) => r[1] === name).map((r) => r[2]), [72, 75, 78, 84].map((l) => `${w} × ${l}`));
  }
});

test('bed chart: inch sizes convert to cm exactly (1 in = 2.54 cm) and give the area in sq ft', () => {
  assert.deepEqual(bed('India', 'Single', '36 × 72').slice(2), ['36 × 72', '91.4 × 182.9', 18, '']);
  assert.equal(bed('India', 'King', '72 × 84')[4], 42);
  assert.equal(bed('India', 'King', '72 × 78')[3], '182.9 × 198.1');
  const queen = bed('US', 'Queen');
  assert.equal(queen[2], '60 × 80');
  assert.equal(queen[3], '152.4 × 203.2');
  near(queen[4], 33.33, 0.005);
  assert.equal(bed('US', 'King')[2], '76 × 80');
  assert.equal(bed('US', 'California king')[2], '72 × 84');
  assert.equal(bed('US', 'Twin XL')[2], '38 × 80');
});

test('bed chart: sizes quoted in cm convert back to inches and area', () => {
  const double = bed('UK', 'Double');
  assert.deepEqual(double.slice(2, 4), ['53.1 × 74.8', '135 × 190']);
  near(double[4], (135 * 190) / 929.0304, 0.005);
  near(bed('UK', 'Super king')[4], (180 * 200) / 929.0304, 0.005);
  assert.equal(bed('Australia', 'Queen')[3], '153 × 203');
  near(bed('Australia', 'Queen')[4], 33.43, 0.005);
  assert.match(bed('UK', 'Cot')[3], /^60 × 120$/);
  assert.match(bed('UK', 'Cot bed')[3], /^70 × 140$/);
});

test('bed chart: every row is internally consistent', () => {
  assert.equal(beds.length, BEDS.length);
  const keys = new Set(beds.map((r) => `${r[0]}|${r[1]}|${r[2]}`));
  assert.equal(keys.size, beds.length, 'duplicate rows');
  for (const r of beds) {
    const [w, l] = cells(r[3]);
    near(r[4], (w * l) / 929.0304, 0.02); // the cm column is rounded to 0.1 cm
    const [wi, li] = cells(r[2]);
    near(wi * 2.54, w, 0.13); // the inch column is rounded to 0.1 in
    near(li * 2.54, l, 0.13);
    assert.ok(w <= l, `${r[0]} ${r[1]}: width must not exceed length`);
  }
  assert.deepEqual([...new Set(beds.map((r) => r[0]))], ['India', 'US', 'UK', 'Australia']);
});

// ---------------------------------------------------------------- furniture-and-fixture-dimensions-table

const furniture = rowsOf('furniture-and-fixture-dimensions-table');
const item = (name) => {
  const r = furniture.find((x) => x[0] === name);
  assert.ok(r, `missing ${name}`);
  return r;
};

test('furniture table: spot values for the common design dimensions', () => {
  assert.deepEqual(item('Dining table, 4 seats').slice(1, 4), ['900–1200', '800–900', '720–760']);
  assert.equal(item('Dining table, 6 seats')[1], '1500–1800');
  assert.equal(item('Dining chair')[3], '430–460 (seat)');
  assert.deepEqual(item('Desk').slice(1, 4), ['1200–1500', '600–750', '720–760']);
  assert.equal(item('Three-seat sofa')[3], '400–450 (seat)');
  assert.equal(item('Wardrobe, hinged doors')[2], '550–600');
  assert.match(item('Long-hanging rail (gowns, coats, sarees)')[3], /^1700–1800/);
  assert.match(item('Short-hanging rails (shirts, kurtas, trousers)')[3], /^1000–1200/);
  assert.deepEqual(item('Kitchen base cabinet and counter').slice(2, 4), ['550–600', '850–900 (counter top)']);
  assert.equal(item('Kitchen wall cabinet')[2], '300–350');
  assert.match(item('Kitchen wall cabinet')[3], /1350–1500/);
  assert.equal(item('Chimney (cooker hood)')[3], '650–750 above the hob');
  assert.match(item('Aisle between kitchen counters')[4], /^1000 for one cook; 1200 for two/);
  assert.equal(item('Main entrance door')[1], '1000 (900–1200)');
  assert.equal(item('Room door (bedroom, living room)')[1], '900 (800–900)');
  assert.equal(item('Window sill')[3], '900–1000 above the floor');
  assert.equal(item('Stair riser (step height)')[3], '150–190');
  assert.equal(item('Stair tread (going)')[2], '250–300');
  assert.equal(item('Stair headroom')[3], '2200 minimum');
  assert.equal(item('Stair handrail')[3], '900–1000 above the nosings');
  assert.equal(item('Switchboard (switches)')[3], '1200–1400 above the floor');
  assert.equal(item('Power sockets (general)')[3], '300–450 above the floor');
  assert.match(item('Gap between sofa and coffee table')[4], /^400–450$/);
  assert.match(item('Space behind a dining chair')[4], /^900 minimum/);
});

test('furniture table: every range runs low to high and rows are unique and complete', () => {
  assert.ok(furniture.length >= 40 && furniture.length <= 60);
  assert.equal(new Set(furniture.map((r) => r[0])).size, furniture.length, 'duplicate items');
  for (const r of furniture) {
    assert.ok(r[0].trim());
    assert.ok(r.slice(1, 4).every((c) => c.trim()), `${r[0]}: empty dimension cell`);
    for (const c of r) for (const m of c.matchAll(/(\d+)–(\d+)/g)) assert.ok(+m[1] < +m[2], `${r[0]}: range ${m[0]}`);
    assert.ok(r.slice(1, 4).some((c) => c !== '—') || r[4], `${r[0]}: no information`);
  }
});

test('furniture table: the stair comfort rule fits the riser and tread ranges', () => {
  const [rLo, rHi] = item('Stair riser (step height)')[3].match(/\d+/g).map(Number);
  const [tLo, tHi] = item('Stair tread (going)')[2].match(/\d+/g).map(Number);
  const [cLo, cHi] = item('Stair comfort rule')[4].match(/\d+/g).slice(-2).map(Number);
  assert.deepEqual([cLo, cHi], [600, 650]);
  assert.ok(2 * rLo + tLo <= cHi && 2 * rHi + tHi >= cLo, 'some riser and tread in range must satisfy 2R + T');
  assert.ok(2 * 175 + 275 >= cLo && 2 * 175 + 275 <= cHi, 'a 175 riser with a 275 tread is comfortable');
});

// ---------------------------------------------------------------- knitting-needle-hook-size-chart

const UK_ORDER = { '00': -1, '000': -2 };
const ukValue = (uk) => UK_ORDER[uk] ?? Number(uk);
const usValue = (us) => (UK_ORDER[us] ?? parseFloat(us)) + (us.includes('½') ? 0.5 : 0);
// Standard wire gauge diameters (mm): the old British needle numbers are SWG numbers.
const SWG = { 17: 1.422, 15: 1.829, 14: 2.032, 13: 2.337, 12: 2.642, 11: 2.946, 10: 3.251, 9: 3.658, 8: 4.064, 7: 4.47, 6: 4.877, 5: 5.385, 4: 5.893, 3: 6.401, 2: 7.01, 1: 7.62, 0: 8.23, '00': 8.839, '000': 9.449 };

const craft = craftRows();
const needleRow = (mm) => craft.find((r) => r[0] === 'Knitting needle' && r[1] === mm);
const hookRow = (mm) => craft.find((r) => r[0] === 'Crochet hook' && r[1] === mm);

test('needle chart: Craft Yarn Council mm to US conversions', () => {
  const us = { 1.5: '000', 2: '0', 2.25: '1', 2.75: '2', 3.25: '3', 3.5: '4', 3.75: '5', 4: '6', 4.5: '7', 5: '8', 5.5: '9', 6: '10', 6.5: '10½', 8: '11', 9: '13', 10: '15', 12.75: '17', 15: '19', 19: '35', 25: '50' };
  for (const [mm, size] of Object.entries(us)) assert.equal(needleRow(Number(mm))[2], size, `${mm} mm`);
  assert.equal(needleRow(7)[2], '—');
  assert.equal(needleRow(3)[2], '2½');
});

test('needle chart: old UK and Indian numbers', () => {
  const uk = { 2: '14', 2.25: '13', 2.75: '12', 3: '11', 3.25: '10', 3.75: '9', 4: '8', 4.5: '7', 5: '6', 5.5: '5', 6: '4', 6.5: '3', 7: '2', 7.5: '1', 8: '0', 9: '00', 10: '000' };
  for (const [mm, n] of Object.entries(uk)) assert.equal(needleRow(Number(mm))[3], n, `${mm} mm`);
  assert.equal(needleRow(3.5)[3], '—');
  assert.equal(needleRow(25)[3], '—');
});

test('needle chart: sizes ascend, old numbers fall and match the wire gauge', () => {
  assert.equal(NEEDLES.length, 25);
  for (let i = 1; i < NEEDLES.length; i++) assert.ok(NEEDLES[i][0] > NEEDLES[i - 1][0], `row ${i}`);
  const numbered = NEEDLES.filter(([, , uk]) => uk !== '—');
  for (let i = 1; i < numbered.length; i++) assert.ok(ukValue(numbered[i][2]) < ukValue(numbered[i - 1][2]), `${numbered[i][0]} mm`);
  for (const [mm, , uk] of numbered) near(mm, SWG[uk], 0.6);
  const us = NEEDLES.map(([, s]) => s).filter((s) => s !== '—').map(usValue);
  for (let i = 1; i < us.length; i++) assert.ok(us[i] > us[i - 1], `US ${us[i]}`);
});

test('hook chart: letter-number sizes', () => {
  assert.equal(HOOKS.length, 17);
  const codes = { 2.25: 'B-1', 2.75: 'C-2', 3.25: 'D-3', 3.5: 'E-4', 3.75: 'F-5', 4: 'G-6', 4.5: '7', 5: 'H-8', 5.5: 'I-9', 6: 'J-10', 6.5: 'K-10½', 8: 'L-11', 9: 'M/N-13', 10: 'N/P-15', 15: 'P/Q', 16: 'Q', 19: 'S' };
  for (const [mm, code] of Object.entries(codes)) assert.equal(hookRow(Number(mm))[2], code, `${mm} mm`);
  for (let i = 1; i < HOOKS.length; i++) assert.ok(HOOKS[i][0] > HOOKS[i - 1][0]);
  assert.match(hookRow(4)[4], /4\.25 mm in some brands/);
});

test('yarn weights: eight Craft Yarn Council categories with contiguous needle and hook ranges', () => {
  assert.equal(YARNS.length, 8);
  for (let i = 1; i < YARNS.length; i++) {
    assert.equal(YARNS[i][4][0], YARNS[i - 1][4][1], `needle range of ${YARNS[i][1]}`);
    if (i > 1) assert.equal(YARNS[i][6][0], YARNS[i - 1][6][1], `hook range of ${YARNS[i][1]}`);
  }
  const yarn = craft.filter((r) => r[0].startsWith('Yarn weight'));
  assert.equal(yarn.length, 8);
  assert.deepEqual(yarn.map((r) => r[1]), ['1.5–2.25', '2.25–3.25', '3.25–3.75', '3.75–4.5', '4.5–5.5', '5.5–8', '8–12.75', '12.75 and larger']);
  assert.deepEqual(yarn.map((r) => r[2]), ['000–1', '1–3', '3–5', '5–7', '7–9', '9–11', '11–17', '17 and larger']);
  assert.deepEqual(yarn.map((r) => r[3]), ['17–13', '13–10', '10–9', '9–7', '7–5', '5–0', '0–000', '—']);
  assert.match(yarn[3][4], /^Light \(3\): DK, light worsted · 21–24 stitches per 4 in \(10 cm\) · hook 4\.5–5\.5 mm \(7 to I-9\)/);
  assert.match(yarn[7][4], /hook 15 mm and larger/);
});

test('craft chart helpers and notes', () => {
  assert.equal(oldNumbers([4.5, 5.5]), '7–5');
  assert.equal(oldNumbers([12.75, Infinity]), '—');
  assert.equal(oldNumbers([4, 4]), '8');
  assert.deepEqual(yarnsFor(4), ['DK']);
  assert.deepEqual(yarnsFor(4.5), ['DK', 'worsted']);
  assert.deepEqual(yarnsFor(3.25), ['fingering', 'sport']);
  assert.deepEqual(yarnsFor(5, 6), ['DK']);
  assert.equal(needleRow(4)[4], 'Typical yarn: DK');
  assert.match(needleRow(12.75)[4], /Some makers sell US 17 as 12\.5 mm/);
  assert.equal(craft.length, 25 + 17 + 8);
});
