import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/home-crafts.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { METRES, landAreas, heron, quadrilateral, parseTriangles, parseOffsets, offsetAreas } from '../../site/src/lib/home-crafts-plot.js';
import { parseCuts, minStock, planCuts, groupPlan, rangeText, cutsText } from '../../site/src/lib/home-crafts-cutting.js';
import { freeGas, usableGas, duration, tdsFromEc, ecFromTds, taste, irrigationHazard, limitCheck } from '../../site/src/lib/home-crafts-utilities.js';
import { roundToRepeats, castOn, rowsFor, spreadChanges, changeRows, yarnFor, convertPattern } from '../../site/src/lib/home-crafts-yarn.js';
import { parsePieces, layout } from '../../site/src/lib/home-crafts-fabric.js';
import { nitrateAfter, changesNeeded, salinityPpt, heaterPlan, restingEnergy, petFeeding } from '../../site/src/lib/home-crafts-pets.js';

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
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const row = (out, label) => {
  const found = out.rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `no row starting "${label}" in ${out.rows.map((r) => r.label).join(' | ')}`);
  return found;
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

test('every home-crafts tool has a topic of the home category', () => {
  const topics = CATEGORY_BY_ID.home.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a home topic`);
});

// ---- Plot and field area ----

test('plot: Heron areas for classic triangles, and needle triangles stay accurate', () => {
  near(heron(3, 4, 5), 6);
  near(heron(13, 14, 15), 84);
  near(heron(5, 5, 6), 12);
  near(heron(1e8, 1e8, 1e-8), 0.5, 1e-9);
  assert.equal(heron(1, 2, 3), null, 'a degenerate triangle has no area');
  assert.equal(heron(1, 2, 10), null);
});

test('plot: a four-sided plot is the sum of two triangles that share the diagonal', () => {
  near(quadrilateral(10, 10, 10, 10, 10 * Math.SQRT2).area, 100, 1e-12);
  const q = quadrilateral(30, 40, 35, 28, 45);
  near(q.triangles[0].area, 588.1313097429859);
  near(q.triangles[1].area, 489.98367319738315);
  near(q.area, 1078.114982940369);
  assert.equal(q.perimeter, 133);
  assert.throws(() => quadrilateral(30, 40, 35, 28, 100), /Sides a, b and diagonal e \(30, 40, 100\)/);
  assert.throws(() => quadrilateral(30, 40, 35, 28, 65), /Sides c, d and diagonal e \(35, 28, 65\)/);
});

test('plot: land units follow their fixed definitions', () => {
  const acre = landAreas(4046.8564224);
  near(acre.acre, 1);
  near(acre.cent, 100);
  near(acre.guntha, 40);
  near(acre.sqft, 43560);
  near(acre.gaj, 4840);
  near(acre.hectare, 0.40468564224);
  near(landAreas(0.83612736).gaj, 1);
  assert.equal(METRES.foot, 0.3048);
  assert.equal(METRES.yard, 0.9144);
});

test('plot: chain-survey offsets by the trapezoidal and Simpson rules', () => {
  const o = offsetAreas(parseOffsets('0, 0\n10, 6\n20, 9\n30, 8\n40, 5\n50, 3\n60, 0'));
  near(o.trapezoid, 310);
  near(o.simpson, 320);
  assert.equal(o.length, 60);
  assert.equal(o.spacing, 10);
  assert.deepEqual(o.strips.map((s) => s.area), [30, 75, 85, 65, 40, 15]);
  // Simpson's rule is exact for a parabolic boundary: base 60, height 15 gives 2/3 × 60 × 15 = 600
  const parabola = [0, 10, 20, 30, 40, 50, 60].map((x) => `${x}, ${(x * (60 - x)) / 60}`).join('\n');
  const p = offsetAreas(parseOffsets(parabola));
  near(p.simpson, 600);
  near(p.trapezoid, 583.3333333333334);
});

test('plot: Simpson needs equal spacing and an odd number of offsets', () => {
  assert.equal(offsetAreas(parseOffsets('0, 1\n10, 2\n20, 3\n30, 2')).simpson, null);
  assert.equal(offsetAreas(parseOffsets('0, 1\n10, 2\n25, 3')).simpson, null);
  assert.equal(offsetAreas(parseOffsets('0, 1\n10, 2')).simpson, null);
  near(offsetAreas(parseOffsets('0, 1\n0.1, 2\n0.2, 3')).simpson, (0.1 / 3) * (1 + 8 + 3), 1e-12);
});

test('plot: defaults give the four-sided plot in square metres and every land unit', () => {
  const out = calc('plot-area-calculator');
  assert.equal(out.rows[0].label, 'Area');
  assert.equal(out.rows[0].unit, 'm²');
  near(out.rows[0].value, 1078.11, 1e-5);
  near(row(out, 'Square feet').value, 11604.73, 1e-6);
  near(row(out, 'Gaj').value, 1289.41, 1e-5);
  near(row(out, 'Gunthas').value, 10.6563, 1e-5);
  near(row(out, 'Cents').value, 26.6408, 1e-5);
  near(row(out, 'Acres').value, 0.2664, 1e-3);
  near(row(out, 'Hectares').value, 0.107811, 1e-5);
  assert.equal(row(out, 'Perimeter').value, 133);
  assert.equal(out.table.rows.length, 2);
});

test('plot: a 30-40-50 ft triangle is 600 sq ft, in the unit measured first', () => {
  const out = calc('plot-area-calculator', { mode: 'tri', unit: 'foot', a: '30', b: '40', c: '50' });
  assert.equal(out.rows[0].value, 600);
  assert.equal(out.rows[0].unit, 'sq ft');
  near(row(out, 'Square metres').value, 55.74, 1e-4);
  near(row(out, 'Gaj').value, 66.67, 1e-4);
  near(row(out, 'Gunthas').value, 0.551, 1e-3);
  near(row(out, 'Cents').value, 1.3774, 1e-4);
  near(row(out, 'Semi-perimeter').value, 60);
  const yards = calc('plot-area-calculator', { mode: 'tri', unit: 'yard', a: '10', b: '10', c: '12' });
  assert.equal(yards.rows[0].value, 48);
  assert.equal(yards.rows[0].unit, 'gaj');
  near(row(yards, 'Square metres').value, 40.13, 1e-4);
});

test('plot: several triangles add up and the table lists each one', () => {
  const out = calc('plot-area-calculator', { mode: 'tris' });
  assert.equal(out.rows[0].label, 'Total area');
  near(out.rows[0].value, 1108.33, 1e-5);
  assert.equal(row(out, 'Triangles counted').value, 2);
  assert.deepEqual(out.table.rows.map((r) => r[3]), [600, 508.33]);
  const lines = parseTriangles('3, 4, 5\n6; 8; 10\n5 12 13');
  assert.deepEqual(lines.map((t) => t.area), [6, 24, 30]);
});

test('plot: offsets mode shows both rules and the baseline length', () => {
  const out = calc('plot-area-calculator', { mode: 'off' });
  assert.equal(out.rows[0].label, 'Area (trapezoidal rule)');
  assert.equal(out.rows[0].value, 310);
  assert.equal(row(out, 'Area (Simpson').value, 320);
  assert.equal(row(out, 'Baseline length').value, 60);
  assert.equal(out.table.rows.length, 6);
  const even = calc('plot-area-calculator', { mode: 'off', offs: '0, 0\n10, 5\n20, 5\n30, 0' });
  assert.equal(even.rows.some((r) => r.label.startsWith('Area (Simpson')), false);
  assert.match(even.note, /odd number/);
  assert.equal(even.rows[0].value, 100);
});

test('plot: bad measurements give clear errors', () => {
  fails('plot-area-calculator', { mode: 'tri', a: '1', b: '2', c: '10' }, /do not form a triangle/);
  fails('plot-area-calculator', { mode: 'quad', e: '100' }, /diagonal e \(30, 40, 100\) do not form a triangle/);
  fails('plot-area-calculator', { mode: 'tris', tris: '30, 40' }, /line 1: enter the 3 sides/);
  fails('plot-area-calculator', { mode: 'tris', tris: '3, 4, 5\n3, x, 5' }, /line 2: "x" is not a usable number/);
  fails('plot-area-calculator', { mode: 'tris', tris: '3, 4, -5' }, /greater than 0/);
  fails('plot-area-calculator', { mode: 'tris', tris: Array(41).fill('3, 4, 5').join('\n') }, /at most 40 lines/);
  fails('plot-area-calculator', { mode: 'off', offs: '0, 0' }, /at least 2 lines/);
  fails('plot-area-calculator', { mode: 'off', offs: '0, 0\n10, 4\n10, 5' }, /line 3: the distance must be larger/);
  fails('plot-area-calculator', { mode: 'off', offs: '0, 0\n10, -4' }, /cannot be negative/);
  fails('plot-area-calculator', { mode: 'off', offs: Array.from({ length: 61 }, (_, i) => `${i}, 1`).join('\n') }, /at most 60 lines/);
  fails('plot-area-calculator', { a: '0' }, /Side a must be greater than 0/);
});

// ---- Cut list optimizer ----

// Smallest number of stock pieces by dynamic programming over subsets (exact, for tiny lists).
function optimum(pieces, stock, kerf) {
  const n = pieces.length;
  const fits = Array.from({ length: 1 << n }, (_, mask) => {
    let load = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) load += pieces[i] + kerf;
    return load <= stock + kerf;
  });
  const best = new Array(1 << n).fill(Infinity);
  best[0] = 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    for (let sub = mask; sub; sub = (sub - 1) & mask) if (fits[sub]) best[mask] = Math.min(best[mask], best[mask ^ sub] + 1);
  }
  return best[(1 << n) - 1];
}

test('cut list: the list accepts x, ×, *, comma and space separators and a bare length', () => {
  const pieces = parseCuts('800 x 2\n650×1\n300*3\n500, 2\n450 1\n250');
  assert.deepEqual(pieces, [800, 800, 650, 300, 300, 300, 500, 500, 450, 250]);
  assert.deepEqual(parseCuts('1.5 x 2\n.5'), [1.5, 1.5, 0.5]);
});

test('cut list: a piece plus one kerf must fit, and the last cut needs no kerf', () => {
  assert.equal(planCuts([60, 40], 100, 0).length, 1);
  assert.equal(planCuts([60, 40], 100, 1).length, 2, '60 + 1 + 40 = 101 does not fit 100');
  const exact = planCuts([59, 40], 100, 1);
  assert.equal(exact.length, 1);
  assert.equal(exact[0].free, 0);
  assert.equal(exact[0].offcut, 0);
  const three = planCuts([30, 30, 30], 100, 2)[0];
  assert.equal(three.pieceTotal, 90);
  assert.equal(three.free, 6, '100 − 90 − 2 kerfs between the pieces');
  assert.equal(three.offcut, 4, 'the final cut takes another kerf');
  assert.equal(planCuts([2400], 2400, 3)[0].offcut, 0, 'a piece as long as the stock fits');
  assert.equal(planCuts([0.8, 0.8, 0.8], 2.4, 0).length, 1, 'decimal sums are compared with a tolerance');
  assert.throws(() => planCuts([2401], 2400, 3), /longer than the stock length 2400/);
});

test('cut list: first-fit decreasing is a valid plan within its 11/9 × optimum + 6/9 bound', () => {
  let seed = 12345;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return 1 + (seed % n);
  };
  for (let trial = 0; trial < 120; trial++) {
    const stock = 100;
    const kerf = rand(4) - 1;
    const pieces = Array.from({ length: 4 + rand(5) }, () => rand(70));
    const bins = planCuts(pieces, stock, kerf);
    const used = bins.flatMap((b) => b.cuts);
    assert.deepEqual([...used].sort((a, b) => a - b), [...pieces].sort((a, b) => a - b), 'every piece is placed once');
    for (const b of bins) assert.ok(b.pieceTotal + (b.cuts.length - 1) * kerf <= stock, 'no stock piece is overfilled');
    const best = optimum(pieces, stock, kerf);
    assert.ok(bins.length >= best && bins.length >= minStock(pieces, stock, kerf));
    assert.ok(minStock(pieces, stock, kerf) <= best, 'the lower bound never exceeds the optimum');
    assert.ok(bins.length <= (11 / 9) * best + 6 / 9 + 1e-9, `${pieces} used ${bins.length}, optimum ${best}`);
  }
});

test('cut list: identical stock pieces are grouped and numbered compactly', () => {
  assert.equal(rangeText([1, 2, 3, 5]), '1–3, 5');
  assert.equal(rangeText([1, 2]), '1, 2');
  assert.equal(rangeText([4]), '4');
  assert.equal(rangeText([1, 3, 5, 6, 7]), '1, 3, 5–7');
  assert.equal(cutsText([800, 800, 650]), '800 × 2 + 650');
  assert.equal(cutsText([450, 300, 300]), '450 + 300 × 2');
  const groups = groupPlan(planCuts([50, 50, 50, 50, 30, 30], 100, 0));
  assert.deepEqual(groups.map((g) => g.numbers), [[1, 2], [3]]);
});

test('cut list: default plan matches an independent first-fit decreasing run', () => {
  const out = calc('cut-list-optimizer');
  assert.equal(out.rows[0].value, 7);
  assert.equal(row(out, 'Theoretical minimum').value, 7);
  assert.equal(row(out, 'Waste').value, 13.1, '2200 of 16800 mm');
  assert.equal(row(out, 'Longest offcut').value, 1341);
  assert.equal(row(out, 'Pieces to cut').value, 25);
  assert.match(row(out, 'Waste').hint, /2125 mm in offcuts and 75 mm lost to the saw kerf/);
  assert.deepEqual(out.table.rows.map((r) => [r[0], r[1], r[2], r[3], r[4]]), [
    ['1, 2', 2, '1200 + 800 + 300', 2300, 91],
    ['3', 1, '800 × 2 + 650', 2250, 141],
    ['4', 1, '650 × 3 + 300', 2250, 138],
    ['5', 1, '650 × 2 + 450 × 2', 2200, 188],
    ['6', 1, '450 × 5', 2250, 135],
    ['7', 1, '450 + 300 × 2', 1050, 1341],
  ]);
});

test('cut list: stock length in feet is reported in metres too', () => {
  const out = calc('cut-list-optimizer', { stock: '8', unit: 'ft', kerf: '0', cuts: '8 x 3' });
  assert.equal(out.rows[0].value, 3);
  assert.match(out.rows[0].hint, /3 × 8 ft = 7\.32 m of stock/);
  assert.equal(row(out, 'Waste').value, 0);
});

test('cut list: bad lists and oversize pieces give clear errors', () => {
  fails('cut-list-optimizer', { cuts: '2500 x 1' }, /longer than the stock length 2400/);
  fails('cut-list-optimizer', { cuts: '800 x 4 x 2' }, /line 1: write the length and the quantity/);
  fails('cut-list-optimizer', { cuts: '800 x 0' }, /quantity must be a whole number/);
  fails('cut-list-optimizer', { cuts: '800 x 1.5' }, /quantity must be a whole number/);
  fails('cut-list-optimizer', { cuts: '0 x 3' }, /length must be greater than 0/);
  fails('cut-list-optimizer', { cuts: '800 x 4\nabc' }, /line 2: "abc" is not a usable number/);
  fails('cut-list-optimizer', { cuts: '100 x 401' }, /at most 400 pieces/);
  fails('cut-list-optimizer', { cuts: Array(61).fill('100').join('\n') }, /at most 60 lines/);
});

// ---- Gas cylinder duration ----

const GAS = 'gas-cylinder-duration-calculator';
const PSI = 0.0689476; // bar
const ATM_PSI = 14.6959; // psi in one atmosphere

test('gas: respiratory-care tank-factor examples (minutes = psi × tank factor ÷ flow)', () => {
  // E cylinder, tank factor 0.28 L/psi, 2000 psi at 5 L/min: 2000 × 0.28 ÷ 5 = 112 min
  const e = calc(GAS, { cap: String(0.28 * ATM_PSI), fill: '200', now: String(2000 * PSI), res: '0', flow: '5' });
  assert.equal(row(e, 'Time left').value, '1 h 52 min');
  // H cylinder, tank factor 3.14 L/psi, 2200 psi at 10 L/min with the usual 500 psi residual: 1700 × 3.14 ÷ 10 = 533.8 min
  const h = calc(GAS, { cap: String(3.14 * ATM_PSI), fill: '200', now: String(2200 * PSI), res: String(500 * PSI), flow: '10' });
  assert.equal(row(h, 'Time left').value, '8 h 54 min');
  assert.match(row(h, 'Time left').hint, /^534 minutes at 10 L\/min/);
});

test('gas: a 47 L cylinder at 150 bar holds 7005 L of free gas, and Z divides it', () => {
  const out = calc(GAS);
  assert.equal(row(out, 'Free gas in a full cylinder').value, 7005);
  assert.equal(row(out, 'Usable oxygen').value, 4639);
  assert.equal(row(out, 'Time left').value, '15 h 28 min');
  assert.equal(row(out, 'Time on a full cylinder').value, '20 h 6 min');
  assert.equal(row(out, 'Share of usable gas left').value, 76.9);
  assert.equal(row(out, 'Flow').value, 0.3);
  near(row(calc(GAS, { z: '0.95' }), 'Free gas in a full cylinder').value, 7004.809 / 0.95, 1e-4);
  assert.ok(calc(GAS, { gas: 'argon' }).rows.some((r) => r.label === 'Usable argon'));
  assert.ok(calc(GAS, { gas: 'other' }).rows.some((r) => r.label === 'Usable gas'));
});

test('gas: free gas and usable gas follow the ideal-gas law, and the atmosphere cancels', () => {
  near(freeGas(47, 150), (47 * 151.01325) / 1.01325);
  near(usableGas(47, 120, 20), freeGas(47, 120) - freeGas(47, 20));
  near(usableGas(10, 200, 0, 0.9), freeGas(10, 200, 0.9) - freeGas(10, 0, 0.9));
});

test('gas: the gauge, reserve and full pressure must agree', () => {
  fails(GAS, { fill: '50', res: '60', now: '40' }, /reserve pressure \(60 bar\) must be below the full pressure \(50 bar\)/);
  fails(GAS, { now: '160' }, /above the full pressure of 150 bar/);
  fails(GAS, { now: '20' }, /at or below the 20 bar reserve/);
  fails(GAS, { now: '10' }, /at or below the 20 bar reserve/);
  fails(GAS, { cap: '0' }, /at least 1/);
  fails(GAS, { flow: '0' }, /at least 0\.1/);
});

test('gas: durations read as hours and minutes, and as days beyond two days', () => {
  assert.equal(duration(341), '5 h 41 min');
  assert.equal(duration(60), '1 h');
  assert.equal(duration(45), '45 min');
  assert.equal(duration(59.6), '1 h');
  assert.equal(duration(0.4), 'under a minute');
  assert.equal(duration(48 * 60), '2 d 0 h');
  assert.equal(duration(50 * 60 + 30), '2 d 2 h');
});

// ---- TDS and EC ----

const TDS = 'tds-ec-converter';

test('tds: 1000 µS/cm is 500, 640 or 700 ppm on the three meter scales, and back', () => {
  for (const [k, ppm] of [['0.5', 500], ['0.64', 640], ['0.7', 700]]) {
    near(row(calc(TDS, { val: '1000', k }), 'TDS').value, ppm);
    near(row(calc(TDS, { dir: 'tds', val: String(ppm), k }), 'EC').value, 1000);
  }
  assert.equal(tdsFromEc(1000, 0.55), 550);
  near(ecFromTds(550, 0.55), 1000);
});

test('tds: EC units differ by 1000 and dS/m equals mS/cm', () => {
  for (const [val, unit] of [['1500', 'us'], ['1.5', 'ms'], ['1.5', 'ds']]) near(row(calc(TDS, { val, unit }), 'TDS').value, 750);
  const pair = (unit) => calc(TDS, { dir: 'tds', val: '750', unit }).rows.slice(0, 2).map((r) => [r.value, r.unit]);
  assert.deepEqual(pair('us'), [[1500, 'µS/cm'], [1.5, 'mS/cm = dS/m']]);
  assert.deepEqual(pair('ms'), [[1.5, 'mS/cm'], [1500, 'µS/cm']]);
  assert.deepEqual(pair('ds'), [[1.5, 'dS/m'], [1500, 'µS/cm']]);
});

test('tds: WHO taste bands, FAO irrigation bands and the typed BIS limits', () => {
  assert.deepEqual([150, 299, 300, 450, 600, 750, 900, 1200, 1201].map(taste), ['Excellent', 'Excellent', 'Good', 'Good', 'Fair', 'Fair', 'Poor', 'Poor', 'Unacceptable']);
  assert.deepEqual([0.3, 0.69, 0.7, 3, 3.01, 8].map(irrigationHazard), ['No restriction', 'No restriction', 'Slight to moderate restriction', 'Slight to moderate restriction', 'Severe restriction', 'Severe restriction']);
  assert.deepEqual([500, 501, 2000, 2001].map((t) => limitCheck(t, 500, 2000)), [
    'Within the acceptable limit', 'Above the acceptable limit, within the permissible limit', 'Above the acceptable limit, within the permissible limit', 'Above the permissible limit',
  ]);
  const out = calc(TDS, { val: '2500', unit: 'us' });
  assert.equal(row(out, 'TDS').value, 1250);
  assert.equal(row(out, 'Drinking-water taste').value, 'Unacceptable');
  assert.equal(row(out, 'Irrigation').value, 'Slight to moderate restriction');
  assert.equal(row(out, 'Against your TDS limits').value, 'Above the acceptable limit, within the permissible limit');
  assert.equal(row(calc(TDS, { val: '2500', unit: 'us', lim: '1000', limMax: '1200' }), 'Against').value, 'Above the permissible limit');
});

test('tds: a custom factor, and clear errors', () => {
  near(row(calc(TDS, { val: '1000', k: 'custom', kc: '0.55' }), 'TDS').value, 550);
  fails(TDS, { k: 'custom' }, /Enter your custom factor/);
  fails(TDS, { k: 'custom', kc: '0.2' }, /at least 0\.3/);
  fails(TDS, { lim: '3000' }, /acceptable limit \(3000 mg\/L\) cannot be above the permissible limit \(2000 mg\/L\)/);
  fails(TDS, { val: '0' }, /greater than 0/);
});

// ---- Knitting and crochet ----

const KNIT = 'knitting-crochet-calculator';
const change = (have, want) => calc(KNIT, { mode: 'change', have: String(have), want: String(want) });

test('knit: cast-on and rows follow the gauge', () => {
  // 22 stitches and 30 rows per 10 cm: 50 cm wide is 110 stitches, 60 cm long is 180 rows, plus 2 edge stitches
  const out = calc(KNIT);
  assert.equal(row(out, 'Cast on').value, 112);
  assert.equal(row(out, 'Width at that count').value, 50);
  assert.equal(row(out, 'Rows to work').value, 180);
  assert.equal(row(out, 'Length at that count').value, 60);
  assert.equal(row(calc(KNIT, { edge: '0' }), 'Cast on').value, 110);
  assert.equal(row(calc(KNIT, { height: '1', rows: '5' }), 'Rows to work').value, 1, 'at least one row');
});

test('knit: stitch multiples round to the nearest repeat and the edge stitches come after', () => {
  assert.equal(roundToRepeats(110, 4), 112, '27.5 repeats rounds up');
  assert.equal(roundToRepeats(109.9, 4), 108);
  assert.equal(roundToRepeats(1, 4), 4, 'at least one repeat');
  const cast = castOn(50, 22, 4, 2);
  assert.deepEqual([cast.exact, cast.body, cast.total], [110, 112, 114]);
  near(cast.width, 50.909090909, 1e-9);
  assert.equal(rowsFor(25, 30), 75);
  assert.equal(row(calc(KNIT, { rep: '4' }), 'Cast on').value, 114);
  assert.match(row(calc(KNIT, { rep: '4' }), 'Cast on').hint, /rounded to 28 repeats of 4/);
});

test('knit: evenly spaced increases and decreases, as in the standard worked examples', () => {
  const work = (have, want) => row(change(have, want), 'Work across').value;
  assert.equal(work(100, 110), '*k9, inc; repeat from * 10 times');
  assert.equal(work(100, 120), '*k4, inc; repeat from * 20 times');
  assert.equal(work(100, 80), '*k3, k2tog; repeat from * 20 times');
  assert.equal(work(100, 115), '*k5, inc, k6, inc, k6, inc; repeat from * 5 times');
  assert.equal(work(100, 60), '*k2tog, k1, k2tog; repeat from * 20 times');
  assert.equal(work(10, 20), '*inc; repeat from * 10 times', 'every stitch increased');
  assert.equal(work(2, 1), 'k2tog');
  assert.equal(work(1, 2), 'inc');
  assert.equal(row(change(100, 115), 'Increases').value, 15);
  assert.equal(row(change(100, 60), 'Decreases').value, 40);
  assert.match(row(change(100, 110), 'Work across').hint, /two stitches worked into one.*crochet/);
});

test('knit: a long uneven spread lists the two gap sizes and every change in a table', () => {
  const out = change(100, 137);
  assert.equal(row(out, 'Work across').value, '11 × (k1, inc) and 26 × (k2, inc), alternating as evenly as possible');
  assert.equal(out.table.rows.length, 37);
  assert.deepEqual(out.table.rows[0], [1, 'k1, inc', 2]);
  assert.equal(out.table.rows.at(-1)[2], 100, 'the row ends exactly after the last change');
  assert.equal(change(100, 115).table, undefined, 'a short repeat needs no table');
});

test('knit: the spread uses every stitch and its gaps differ by at most one', () => {
  for (const kind of ['inc', 'dec']) {
    const used = kind === 'inc' ? 1 : 2;
    for (let have = 1; have <= 60; have++) {
      for (let m = 1; m <= Math.floor(have / used); m++) {
        const s = spreadChanges(have, m, kind);
        const ctx = `${kind} ${m} over ${have}`;
        assert.equal(s.gaps.length, m, ctx);
        assert.equal(s.gaps.reduce((a, b) => a + b, 0) + used * m, have, ctx);
        assert.ok(Math.max(...s.gaps) - Math.min(...s.gaps) <= 1, ctx);
        assert.deepEqual(Array.from({ length: s.repeats }, () => s.unit).flat(), s.gaps, ctx);
        assert.equal(changeRows(s, kind).at(-1)[2], have, ctx);
      }
    }
  }
});

test('knit: yarn from a weighed swatch', () => {
  // 4 g in a 10 × 10 cm swatch: 0.04 g per cm², so 3000 cm² takes 120 g, and 10% spare makes 132 g
  const out = calc(KNIT, { mode: 'yarn' });
  assert.equal(row(out, 'Yarn needed').value, 132);
  assert.equal(row(out, 'Balls to buy').value, 3);
  assert.match(row(out, 'Balls to buy').hint, /3 × 50 g = 150 g, so 18 g is left over/);
  assert.equal(row(out, 'Spare yarn included').value, 12);
  assert.equal(row(out, 'Swatch density').value, 4);
  const exact = yarnFor({ sw: 7.2, sa: 100, area: 2500, extra: 0, skein: 20 });
  assert.equal(exact.balls, 9, '180 g is exactly nine 20 g balls, not ten');
  assert.equal(row(calc(KNIT, { mode: 'yarn', sw: '7.2', area: '2500', extra: '0', skein: '20' }), 'Balls to buy').value, 9);
});

test('knit: converting a pattern to my gauge', () => {
  // Pattern: 100 stitches at 20 per 10 cm (50 cm). My gauge is 22 per 10 cm, so 110 stitches give the same width
  const out = calc(KNIT, { mode: 'convert' });
  assert.equal(row(out, 'Cast on for your gauge').value, 110);
  assert.equal(row(out, 'Change in stitch count').value, 10);
  assert.equal(row(out, 'Pattern count').value, '9.1% smaller');
  assert.match(row(out, 'Pattern count').hint, /45\.5 cm wide instead of 50 cm/);
  assert.equal(row(calc(KNIT, { mode: 'convert', sts: '18' }), 'Cast on for your gauge').value, 90);
  assert.equal(row(calc(KNIT, { mode: 'convert', sts: '18' }), 'Pattern count').value, '11.1% larger');
  assert.equal(row(calc(KNIT, { mode: 'convert', sts: '20' }), 'Pattern count').value, 'About the same size');
  assert.equal(row(calc(KNIT, { mode: 'convert', rep: '4' }), 'Cast on for your gauge').value, 112);
  const pattern = convertPattern(100, 20, 22, 1);
  assert.deepEqual([pattern.exact, pattern.stitches], [110, 110]);
  near(pattern.change, 10);
  near(pattern.asWritten, -9.090909091, 1e-9);
});

test('knit: more changes than a row can take, and no change at all, are rejected', () => {
  fails(KNIT, { mode: 'change', have: '10', want: '25' }, /A row of 10 stitches takes at most 10 increases \(one per stitch\)/);
  fails(KNIT, { mode: 'change', have: '10', want: '4' }, /takes at most 5 decreases \(each uses two stitches\)/);
  fails(KNIT, { mode: 'change', have: '3', want: '1' }, /takes at most 1 decrease \(each uses two stitches\): spread the decrease/);
  fails(KNIT, { mode: 'change', have: '10', want: '10' }, /does not change/);
  assert.throws(() => spreadChanges(1, 1, 'dec'), /A row of 1 stitch takes at most 0 decreases/);
  fails(KNIT, { sts: '4' }, /at least 5/);
  fails(KNIT, { rep: '0' }, /at least 1/);
});

// ---- Fabric requirement ----

const FABRIC = 'fabric-requirement-calculator';

function lcg(seed) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

test('fabric: the default garment lays out in three rows of 112 cm cloth', () => {
  // With 1.5 cm seams and a 3 cm hem the pieces are Back and Front 55 × 76, Sleeve 33 × 61, Collar 43 × 16
  const out = calc(FABRIC);
  assert.equal(row(out, 'Fabric to buy').value, 2.24);
  assert.match(row(out, 'Fabric to buy').hint, /^213 cm of layout plus 5% extra/);
  assert.equal(row(out, 'In yards').value, 2.45);
  assert.equal(row(out, 'Layout rows').value, 3);
  assert.equal(row(out, 'Fabric used').value, 68.9);
  assert.deepEqual(out.table.rows, [['1', 1, 'Back, Front', 110, 76], ['2', 1, 'Front, Sleeve', 88, 76], ['3', 1, 'Sleeve, Collar', 76, 61]]);
  assert.ok(!out.rows.some((r) => r.label === 'Cost'), 'no price, no cost');
});

test('fabric: cushion covers sit side by side and identical rows are grouped, with the cost', () => {
  const out = calc(FABRIC, { pieces: 'Cover, 40, 40, 2', hem: '0', price: '250' });
  assert.equal(row(out, 'Fabric to buy').value, 0.46);
  assert.equal(row(out, 'Cost').value, 115);
  assert.equal(row(out, 'Layout rows').value, 1);
  const eight = calc(FABRIC, { pieces: 'Cover, 40, 40, 8', hem: '0' });
  assert.equal(row(eight, 'Fabric to buy').value, 1.81);
  assert.deepEqual(eight.table.rows, [['1–4', 4, 'Cover × 2', 86, 43]]);
});

test('fabric: a piece goes into the first row that still has room across', () => {
  const plan = layout(parsePieces('A, 60, 100, 1\nB, 60, 90, 1\nC, 50, 80, 1\nD, 50, 70, 1'), { width: 112, seam: 0, hem: 0, turn: false, unit: 'cm' });
  assert.deepEqual(plan.rows.map((r) => r.items.map((u) => u.name)), [['A', 'C'], ['B', 'D']]);
  assert.equal(plan.height, 190);
  assert.equal(plan.area, 6000 + 5400 + 4000 + 3500);
});

test('fabric: turning a piece can save cloth, and a one-way print cannot be turned', () => {
  // Three 40 × 100 cm strips on 112 cm cloth: two side by side leave one alone (200 cm); turned, each takes 40 cm (120 cm)
  const strips = { pieces: 'Strip, 40, 100, 3', seam: '0', hem: '0' };
  const turned = calc(FABRIC, strips);
  assert.equal(row(turned, 'Fabric to buy').value, 1.26);
  assert.equal(turned.table.rows[0][2], 'Strip (turned)');
  assert.equal(row(calc(FABRIC, { ...strips, nap: '1' }), 'Fabric to buy').value, 2.1);
  assert.equal(row(calc(FABRIC, { ...strips, rot: '' }), 'Fabric to buy').value, 2.1);
  // A 150 cm wide panel fits 112 cm cloth only when turned
  const panel = { pieces: 'Panel, 150, 90, 1' };
  assert.equal(row(calc(FABRIC, panel), 'Fabric to buy').value, 1.61);
  fails(FABRIC, { ...panel, rot: '' }, /Panel measures 153 × 96 cm with allowances and does not fit across 112 cm of fabric, and turning is off/);
  fails(FABRIC, { ...panel, nap: '1' }, /turning is off/);
  fails(FABRIC, { pieces: 'Panel, 150, 130, 1' }, /even turned/);
});

test('fabric: inches are converted to metres and yards', () => {
  // 24 × 36 in panels with 0.5 in seams and a 1 in hem are 25 × 38 in; turned they take 25 in of 44 in cloth each
  const v = { pieces: 'Panel, 24, 36, 2', unit: 'in', fw: '44', seam: '0.5', hem: '1' };
  const out = calc(FABRIC, v);
  assert.equal(row(out, 'Fabric to buy').value, 1.34);
  assert.equal(row(out, 'In yards').value, 1.47);
  assert.equal(row(calc(FABRIC, { ...v, nap: '1' }), 'Fabric to buy').value, 2.03);
});

test('fabric: random layouts are valid, and turning never needs more cloth', () => {
  const rand = lcg(7);
  const whole = (lo, span) => lo + Math.floor(rand() * span);
  for (let trial = 0; trial < 200; trial++) {
    const width = whole(60, 90);
    const lines = Array.from({ length: whole(1, 8) }, (_, i) => `P${i}, ${whole(5, width - 10)}, ${whole(5, 120)}, ${whole(1, 4)}`);
    const pieces = parsePieces(lines.join('\n'));
    const opts = { width, seam: 1, hem: 2, unit: 'cm' };
    const plan = layout(pieces, { ...opts, turn: true });
    const placed = plan.rows.flatMap((r) => r.items.map((u) => u.index)).sort((a, b) => a - b);
    assert.deepEqual(placed, [...Array(plan.count).keys()], 'every piece is placed exactly once');
    for (const r of plan.rows) {
      assert.ok(r.used <= width + 1e-9, `a row of ${r.used} does not fit ${width}`);
      near(r.used, r.items.reduce((s, u) => s + u.across, 0), 1e-12);
      assert.equal(r.height, Math.max(...r.items.map((u) => u.along)));
    }
    near(plan.height, plan.rows.reduce((s, r) => s + r.height, 0), 1e-12);
    assert.ok(plan.height * width >= plan.area - 1e-6, 'a layout cannot beat the area of its pieces');
    assert.ok(plan.height <= layout(pieces, { ...opts, turn: false }).height + 1e-9);
  }
});

test('fabric: piece lines may omit the name or the quantity', () => {
  assert.deepEqual(parsePieces('Back, 52, 70, 2\n40; 30\n20, 15, 3\nHood\t30\t25'), [
    { name: 'Back', w: 52, l: 70, qty: 2 },
    { name: 'Piece 2', w: 40, l: 30, qty: 1 },
    { name: 'Piece 3', w: 20, l: 15, qty: 3 },
    { name: 'Hood', w: 30, l: 25, qty: 1 },
  ]);
});

test('fabric: bad piece lists and fabric widths give clear errors', () => {
  fails(FABRIC, { pieces: 'Back, 52' }, /line 1: write the name, width, length and quantity like Back, 52, 70, 1/);
  fails(FABRIC, { pieces: 'Back, 52, 70, 1, 9' }, /line 1: write the name, width, length and quantity/);
  fails(FABRIC, { pieces: 'Back, 52, 70, 0' }, /quantity must be a whole number/);
  fails(FABRIC, { pieces: 'Back, 52, 70, 1.5' }, /quantity must be a whole number/);
  fails(FABRIC, { pieces: 'Back, 0, 70, 1' }, /width and length must be greater than 0/);
  fails(FABRIC, { pieces: 'Back, 52, x, 1' }, /line 1: "x" is not a usable number/);
  fails(FABRIC, { pieces: 'Back, 52, 70, 1\nFront, 52, 70, 400' }, /at most 400 pieces/);
  fails(FABRIC, { pieces: Array(41).fill('A, 10, 10, 1').join('\n') }, /at most 40 lines/);
  fails(FABRIC, { fw: '0' }, /greater than 0/);
  fails(FABRIC, { seam: '11' }, /at most 10/);
});

// ---- Aquarium water care ----

const AQUA = 'aquarium-water-care-calculator';
const heat = (values) => calc(AQUA, { mode: 'heat', ...values });

test('aquarium: nitrate after water changes tends to the tap-water level', () => {
  near(nitrateAfter(40, 5, 0.25, 1), 31.25);
  near(nitrateAfter(40, 5, 0.25, 3), 19.765625);
  assert.equal(nitrateAfter(40, 0, 0.5, 1), 20, 'half the water changed halves the nitrate when tap water has none');
  assert.equal(nitrateAfter(40, 5, 1, 1), 5);
  assert.equal(changesNeeded(40, 5, 20, 0.25), 3, 'ln(15/35) ÷ ln(0.75) = 2.95');
  assert.equal(changesNeeded(40, 0, 20, 0.5), 1, 'exactly the goal after one change');
  assert.equal(changesNeeded(40, 0, 10, 0.5), 2);
  assert.equal(changesNeeded(20, 5, 20, 0.25), 0, 'already at the goal');
  assert.equal(changesNeeded(40, 5, 5, 1), 1, 'a full change reaches the tap level');
  assert.throws(() => changesNeeded(40, 5, 5, 0.5), /only bring nitrate down towards the tap-water level \(5 mg\/L\)/);
  assert.throws(() => changesNeeded(40, 5, 2, 0.5), /tap-water level/);
});

test('aquarium: a 25% change of a 100 L tank at 40 mg/L nitrate', () => {
  const out = calc(AQUA);
  assert.equal(row(out, 'Water to change').value, 25);
  assert.equal(row(out, 'Nitrate after one change').value, 31.3);
  assert.equal(row(out, 'Changes to reach the goal').value, 3);
  assert.match(row(out, 'Changes to reach the goal').hint, /3 × 25 L = 75 L of new water in all/);
  assert.deepEqual(out.table.rows, [[1, 31.3, 25], [2, 24.7, 50], [3, 19.8, 75]]);
  const fine = calc(AQUA, { pct: '1', no3: '1000' });
  assert.equal(row(fine, 'Changes to reach the goal').value, 418);
  assert.equal(fine.table.rows.length, 30, 'the table stops at 30 changes');
  const done = calc(AQUA, { goal: '50' });
  assert.equal(row(done, 'Changes to reach the goal').value, 0);
  assert.equal(done.table, undefined);
  fails(AQUA, { goal: '2' }, /only bring nitrate down towards the tap-water level \(5 mg\/L\)/);
  fails(AQUA, { pct: '0' }, /at least 1/);
  fails(AQUA, { vol: '0' }, /at least 1/);
});

test('aquarium: additive doses scale with the volume', () => {
  const out = calc(AQUA, { mode: 'dose', vol: '250', dose: '5', pct: '20' });
  assert.equal(row(out, 'Dose for the whole tank').value, 12.5);
  assert.equal(row(out, 'Dose for the water changed').value, 2.5);
  fails(AQUA, { mode: 'dose', dose: '0' }, /greater than 0/);
});

test('aquarium: salinity from specific gravity, and the salt for a marine mix', () => {
  near(salinityPpt(1.0264), 35, 1e-3);
  near(salinityPpt(1.025), 33.15, 1e-12);
  const out = calc(AQUA, { mode: 'salt' });
  assert.equal(row(out, 'Salt for the whole tank').value, 3315);
  assert.equal(row(out, 'Target salinity').value, 33.15);
  assert.equal(row(out, 'Salt for the water changed').value, 829);
  assert.equal(row(calc(AQUA, { mode: 'salt', sg: '1.0264' }), 'Target salinity').value, 35.01);
  fails(AQUA, { mode: 'salt', sg: '1' }, /fresh water/);
  fails(AQUA, { mode: 'salt', sg: '1.05' }, /at most 1\.04/);
});

test('aquarium: heater power, standard sizes and filter flow', () => {
  // 100 L, hooded, 18 to 26 °C: 0.1 × 100 × 8 = 80 W, the "1 W per litre for an 8 °C rise" rule of thumb
  const base = heat();
  assert.equal(row(base, 'Heater to buy').value, '100 W');
  assert.match(row(base, 'Heater to buy').hint, /two 50 W heaters/);
  assert.equal(row(base, 'Heater power needed').value, 80);
  assert.equal(row(base, 'Filter flow needed').value, 500);
  assert.equal(row(base, 'Filter rating to buy').value, 750);
  assert.equal(row(heat({ lid: 'open' }), 'Heater power needed').value, 120);
  assert.equal(row(heat({ lid: 'open' }), 'Heater to buy').value, '150 W');
  assert.equal(row(heat({ lid: 'open', vol: '300', room: '15', want: '28' }), 'Heater to buy').value, '2 × 300 W');
  assert.equal(row(heat({ vol: '33', turn: '5' }), 'Filter rating to buy').value, 250);
  const small = heat({ vol: '10', room: '24' });
  assert.equal(row(small, 'Heater to buy').value, '25 W');
  assert.equal(row(small, 'Heater to buy').hint, undefined);
  const warm = heat({ room: '30' });
  assert.equal(row(warm, 'Heater to buy').value, 'None needed');
  assert.ok(!warm.rows.some((r) => r.label === 'Heater power needed'));
});

test('aquarium: heaters come in standard sizes, several when one is not enough', () => {
  const plan = (watts) => {
    const { count, size, pair } = heaterPlan(watts);
    return [count, size, pair];
  };
  assert.deepEqual(plan(20), [1, 25, 25]);
  assert.deepEqual(plan(26), [1, 50, 25]);
  assert.deepEqual(plan(80), [1, 100, 50]);
  assert.deepEqual(plan(400), [1, 400, 200]);
  assert.deepEqual(plan(401), [2, 250, null]);
  assert.deepEqual(plan(585), [2, 300, null]);
  assert.deepEqual(plan(800), [2, 400, null]);
  assert.deepEqual(plan(801), [3, 300, null]);
});

// ---- Pet calories ----

const PET = 'pet-calorie-calculator';

test('pet: resting energy is 70 × kg^0.75, so a 10 kg dog needs about 394 kcal', () => {
  near(restingEnergy(10), 393.6389276, 1e-9);
  near(restingEnergy(4), 197.9898987, 1e-9);
  assert.equal(restingEnergy(1), 70);
});

test('pet: a 12 kg neutered dog on 380 kcal per 100 g food with 10% treats', () => {
  const out = calc(PET);
  assert.equal(row(out, 'Resting energy').value, 451);
  assert.equal(row(out, 'Daily energy').value, 722);
  assert.equal(row(out, 'Treat allowance').value, 72);
  assert.equal(row(out, 'Calories left').value, 650);
  assert.equal(row(out, 'Food per day').value, 171);
  assert.equal(row(out, 'Food per meal').value, 85.5);
  assert.match(row(out, 'Daily energy').hint, /451 kcal × 1\.6/);
});

test('pet: the daily energy multiple of each species and life stage', () => {
  const rer = restingEnergy(10);
  const cases = [
    ['dog', 'puppy4', 3], ['dog', 'puppy12', 2], ['dog', 'neutered', 1.6], ['dog', 'intact', 1.8], ['dog', 'inactive', 1.3], ['dog', 'loss', 1], ['dog', 'senior', 1.4],
    ['cat', 'kitten', 2.5], ['cat', 'neutered', 1.2], ['cat', 'intact', 1.4], ['cat', 'loss', 0.8], ['cat', 'senior', 1.1],
  ];
  for (const [sp, stage, factor] of cases) {
    const out = calc(PET, { sp, stage, wt: '10', treat: '0' });
    assert.equal(row(out, 'Daily energy').value, Math.round(rer * factor), `${sp} ${stage}`);
  }
});

test('pet: treats take their share, and a life stage of the other species is rejected', () => {
  const r = petFeeding({ sp: 'dog', wt: 10, stage: 'neutered', food: 400, meals: 2, treat: 30 });
  near(r.treats, 0.3 * r.mer);
  near(r.grams, ((0.7 * r.mer) / 400) * 100);
  near(r.perMeal, r.grams / 2);
  const cat = calc(PET, { sp: 'cat', wt: '4', food: '400', meals: '3', treat: '0' });
  assert.equal(row(cat, 'Daily energy').value, 238);
  assert.equal(row(cat, 'Food per day').value, 59);
  assert.equal(row(cat, 'Food per meal').value, 19.8);
  fails(PET, { sp: 'cat', stage: 'puppy4' }, /puppy under 4 months does not apply to a cat: choose kitten, adult neutered, adult not neutered, weight loss, senior/);
  fails(PET, { sp: 'dog', stage: 'kitten' }, /kitten does not apply to a dog/);
  fails(PET, { sp: 'cat', stage: 'inactive' }, /inactive or obesity-prone does not apply to a cat/);
  fails(PET, { wt: '0.1' }, /at least 0\.2/);
  fails(PET, { food: '0' }, /at least 10/);
  fails(PET, { treat: '31' }, /at most 30/);
  fails(PET, { meals: '0' }, /at least 1/);
});
