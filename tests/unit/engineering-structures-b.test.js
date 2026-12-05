import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engineering-structures-b.js';
import { run } from '../../site/src/core/engine.js';
import * as est from '../../site/src/lib/engineering-structures-b-estimate.js';
import * as acoustics from '../../site/src/lib/engineering-structures-b-acoustics.js';
import * as scale from '../../site/src/lib/engineering-structures-b-scale.js';
import * as column from '../../site/src/lib/engineering-structures-b-column.js';
import * as beam from '../../site/src/lib/engineering-structures-b-beam.js';
import * as dims from '../../site/src/lib/engineering-structures-b-dimensions.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, label) => {
  const found = out(id, v).rows.find((x) => x.label === label);
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);

// ---------- Earthwork from cross-sections ----------

test('earthwork: the default run reproduces the textbook areas and volumes', () => {
  const o = out('earthwork-volume-sections');
  const sections = o.table.rows.slice(0, 5).map((r) => r[2]);
  assert.deepEqual(sections, [9.28, 14.88, 19.5, 13.42, 6.72]);
  close(row('earthwork-volume-sections', {}, 'Total fill volume, mean end-area method').value, 1116, 1e-9);
  close(row('earthwork-volume-sections', {}, 'Total fill volume, prismoidal method').value, 1111.6, 1e-9);
  close(row('earthwork-volume-sections', {}, 'Prismoidal correction').value, 4.4, 1e-9);
  close(row('earthwork-volume-sections', {}, 'Prismoidal volume per 100 m').value, (1111.6 / 80) * 100, 1e-9);
  assert.deepEqual(o.table.rows.at(-1).slice(0, 1), ['Total']);
  close(o.table.rows.at(-1)[5], 1111.6, 0.01);
});

test('earthwork: the prismoidal volume equals a fine numerical integral of the section area', () => {
  const [h1, h2, L, b, s] = [0.8, 2.6, 25, 7, 1.5];
  const steps = 20000;
  let v = 0;
  for (let i = 0; i < steps; i++) {
    const h = h1 + ((h2 - h1) * (i + 0.5)) / steps;
    v += (h * (b + s * h) * L) / steps;
  }
  const e = est.earthwork([{ ch: 100, h: h1 }, { ch: 100 + L, h: h2 }], b, s);
  close(e.prismoidal, v, 1e-6);
  assert.ok(e.endArea > e.prismoidal);
  close(e.endArea - e.prismoidal, e.correction, 1e-9);
});

test('earthwork: vertical sides need no correction, a cutting uses the same sections, stations may come in any order', () => {
  const vertical = out('earthwork-volume-sections', { side: '0' });
  close(vertical.rows[0].value, vertical.rows[1].value, 1e-9);
  assert.equal(vertical.rows[2].value, 0);
  const cut = out('earthwork-volume-sections', { type: 'cut' });
  assert.equal(cut.rows[0].label, 'Total cut volume, prismoidal method');
  close(cut.rows[0].value, 1111.6, 1e-9);
  const shuffled = out('earthwork-volume-sections', { stations: '60, 1.1\n0, 0.8\n80, 0.6\n20, 1.2\n40, 1.5' });
  close(shuffled.rows[0].value, 1111.6, 1e-9);
});

test('earthwork: unequal intervals and a zero-height end', () => {
  const e = est.earthwork(est.parseStations('0, 0\n10, 1\n40, 2'), 6, 1);
  close(e.sections[1].area, 7);
  close(e.sections[2].area, 16);
  close(e.intervals[0].endArea, (10 * (0 + 7)) / 2);
  close(e.intervals[1].endArea, (30 * (7 + 16)) / 2);
  close(e.intervals[0].correction, (1 * 10 * 1) / 6);
  close(e.intervals[1].correction, (1 * 30 * 1) / 6);
  close(e.prismoidal, 35 + 345 - 40 / 6);
});

test('earthwork: bad station lists are explained', () => {
  fails('earthwork-volume-sections', { stations: '0, 1' }, /between 2 and 200/);
  fails('earthwork-volume-sections', { stations: Array.from({ length: 201 }, (_, i) => `${i}, 1`).join('\n') }, /between 2 and 200/);
  fails('earthwork-volume-sections', { stations: '0, 1\n10' }, /Line 2/);
  fails('earthwork-volume-sections', { stations: '0, 1\n10, x' }, /Line 2/);
  fails('earthwork-volume-sections', { stations: '0, 1\n10, -2' }, /Line 2: the height/);
  fails('earthwork-volume-sections', { stations: '0, 1\n0, 2' }, /listed twice/);
  fails('earthwork-volume-sections', { stations: '0, 1, 5\n10, 2' }, /Line 1/);
  fails('earthwork-volume-sections', { stations: ', 1\n10, 2' }, /Line 1/);
  assert.equal(out('earthwork-volume-sections', { stations: Array.from({ length: 200 }, (_, i) => `${i * 10}, 1`).join('\n') }).table.rows.length, 201);
});

// ---------- Roofing sheets ----------

test('roofing: the default gable shed', () => {
  const v = {};
  assert.equal(row('roofing-sheet-calculator', v, 'Roof sheets to buy').value, 80);
  assert.equal(row('roofing-sheet-calculator', v, 'Sheets across the length').value, 19);
  assert.equal(row('roofing-sheet-calculator', v, 'Rows of sheets up the slope').value, 2);
  assert.equal(row('roofing-sheet-calculator', v, 'Sheets before wastage').value, 76);
  assert.equal(row('roofing-sheet-calculator', v, 'Ridge caps').value, 8);
  assert.equal(row('roofing-sheet-calculator', v, 'Fasteners').value, 480);
  close(row('roofing-sheet-calculator', v, 'Ridge length').value, 12.6);
  close(row('roofing-sheet-calculator', v, 'Effective cover width of one sheet').value, 0.662);
  close(row('roofing-sheet-calculator', v, 'Slope length per side').value, 3.4 / Math.cos((20 * Math.PI) / 180));
  close(row('roofing-sheet-calculator', v, 'Roof area').value, 2 * 12.6 * (3.4 / Math.cos((20 * Math.PI) / 180)), 1e-9);
  close(row('roofing-sheet-calculator', v, 'Roof area in square feet').value / row('roofing-sheet-calculator', v, 'Roof area').value, 10.7639104167, 1e-9);
});

test('roofing: a mono-pitch roof has one slope, a bigger run and no ridge', () => {
  const v = { kind: 'mono' };
  const o = out('roofing-sheet-calculator', v);
  assert.ok(!o.rows.some((r) => /Ridge/.test(r.label)));
  close(row('roofing-sheet-calculator', v, 'Slope length per side').value, 6.8 / Math.cos((20 * Math.PI) / 180));
  assert.equal(row('roofing-sheet-calculator', v, 'Rows of sheets up the slope').value, 3);
  assert.equal(row('roofing-sheet-calculator', v, 'Roof sheets to buy').value, 60);
});

test('roofing: laps use the exact cover rule and a long sheet needs one row', () => {
  assert.equal(est.pieces(6.1, 0.7, 0.1), 10);
  assert.equal(est.pieces(6.11, 0.7, 0.1), 11);
  assert.equal(est.pieces(0.7, 0.7, 0.1), 1);
  assert.equal(est.pieces(12.6, 0.762, 0.1), 19);
  assert.equal(row('roofing-sheet-calculator', { sl: '4' }, 'Rows of sheets up the slope').value, 1);
  assert.equal(row('roofing-sheet-calculator', { waste: '0' }, 'Roof sheets to buy').value, 76);
  assert.equal(row('roofing-sheet-calculator', { waste: '10', sl: '4', l: '6.1', gab: '0', sw: '0.7' }, 'Roof sheets to buy').value, Math.ceil(10 * 1 * 2 * 1.1));
  assert.equal(row('roofing-sheet-calculator', { l: '6.1', gab: '0', sw: '0.7' }, 'Ridge caps').value, 4);
});

test('roofing: impossible laps are rejected', () => {
  fails('roofing-sheet-calculator', { side: '0.7' }, /side lap/);
  fails('roofing-sheet-calculator', { sl: '0.5', end: '0.45' }, /end lap/);
  fails('roofing-sheet-calculator', { cap: '0.1' }, /Ridge cap length \(gable only\) must be at least 0\.5/);
  assert.equal(row('roofing-sheet-calculator', { cap: '0.5' }, 'Ridge caps').value, Math.ceil((12.6 - 0.15) / (0.5 - 0.15)));
});

// ---------- Reverberation time ----------

test('reverberation: the default room', () => {
  const v = {};
  close(row('reverberation-time-calculator', v, 'Room volume').value, 280);
  close(row('reverberation-time-calculator', v, 'Total surface area').value, 286);
  close(row('reverberation-time-calculator', v, 'Total absorption').value, 71.8);
  close(row('reverberation-time-calculator', v, 'Mean absorption coefficient').value, 71.8 / 286);
  close(row('reverberation-time-calculator', v, 'Reverberation time RT60 (Sabine)').value, 0.63, 0.005);
  close(row('reverberation-time-calculator', v, 'Reverberation time RT60 (Eyring)').value, 0.55, 0.005);
  close(row('reverberation-time-calculator', v, 'Extra absorption needed for the target').value, 3.3, 0.05);
});

test('reverberation: a 10 m cube with a mean coefficient of 1/6', () => {
  const v = { length: '10', width: '10', height: '10', aFloor: String(1 / 6), aWalls: String(1 / 6), aCeiling: String(1 / 6), people: '0', extra: '0' };
  close(row('reverberation-time-calculator', v, 'Reverberation time RT60 (Sabine)').value, 1.61, 1e-9);
  close(row('reverberation-time-calculator', v, 'Reverberation time RT60 (Eyring)').value, 161 / (-600 * Math.log(5 / 6)), 1e-9);
  const needed = row('reverberation-time-calculator', { ...v, target: '1.61' }, 'Extra absorption needed for the target');
  assert.equal(needed.value, 0);
  assert.match(needed.hint, /already at or below/);
  close(row('reverberation-time-calculator', { ...v, target: '0.805' }, 'Extra absorption needed for the target').value, 100, 1e-9);
});

test('reverberation: Eyring approaches Sabine when the room is dead-ish and diverges when it is nearly anechoic', () => {
  const r = acoustics.roomAcoustics({ length: 10, width: 10, height: 10, aFloor: 0.01, aWalls: 0.01, aCeiling: 0.01, people: 0, perPerson: 0.45, extra: 0, target: 1 });
  close(r.eyring / r.sabine, 1, 0.01);
  const dead = acoustics.roomAcoustics({ length: 10, width: 10, height: 10, aFloor: 1, aWalls: 1, aCeiling: 1, people: 10, perPerson: 0.45, extra: 0, target: 1 });
  assert.equal(dead.eyring, null);
  assert.equal(typeof row('reverberation-time-calculator', { aFloor: '1', aWalls: '1', aCeiling: '1' }, 'Reverberation time RT60 (Eyring)').value, 'string');
});

test('reverberation: a room with no absorption has no finite reverberation time', () => {
  fails('reverberation-time-calculator', { aFloor: '0', aWalls: '0', aCeiling: '0', people: '0' }, /no absorption/);
  assert.ok(run(tool('reverberation-time-calculator'), { aFloor: '0', aWalls: '0', aCeiling: '0', people: '3' }).ok);
});

// ---------- Drawing scale ----------

test('drawing scale: drawing to real and real to drawing at 1:100', () => {
  assert.equal(row('drawing-scale-calculator', {}, 'Real length').value, 4);
  assert.equal(row('drawing-scale-calculator', {}, 'Real length in millimetres').value, 4000);
  close(row('drawing-scale-calculator', {}, 'Real length in feet').value, 13.1233595800525, 1e-9);
  assert.equal(row('drawing-scale-calculator', {}, 'Real length in feet and inches').value, '13 ft 1.5 in');
  assert.equal(row('drawing-scale-calculator', { mode: 'r2d', length: '4', unit: 'm' }, 'Length on the drawing').value, 40);
  close(row('drawing-scale-calculator', { mode: 'r2d', length: '4', unit: 'm' }, 'Length on the drawing in inches').value, 40 / 25.4, 1e-12);
});

test('drawing scale: imperial scales carry their ratio and custom and enlargement scales work', () => {
  const quarter = { scale: '1/4" = 1\'-0"', unit: 'in', length: '1' };
  close(row('drawing-scale-calculator', quarter, 'Real length in feet').value, 4, 1e-12);
  assert.equal(row('drawing-scale-calculator', quarter, 'Scale ratio').value, '1 : 48');
  assert.match(row('drawing-scale-calculator', quarter, 'Real length').hint, /1\/4" = 1'-0" \(1 : 48\)/);
  assert.equal(row('drawing-scale-calculator', { scale: '1" = 20\'' }, 'Scale ratio').value, '1 : 240');
  assert.equal(row('drawing-scale-calculator', { scale: '1/8" = 1\'-0"' }, 'Scale ratio').value, '1 : 96');
  assert.equal(row('drawing-scale-calculator', { scale: 'custom', custom: '75' }, 'Real length').value, 3);
  assert.equal(row('drawing-scale-calculator', { scale: '2:1', length: '10' }, 'Real length in millimetres').value, 5);
  assert.equal(row('drawing-scale-calculator', { scale: '1:1', unit: 'ft', length: '2' }, 'Real length in millimetres').value, 609.6);
});

test('drawing scale: area and volume factors are n² and n³', () => {
  assert.equal(row('drawing-scale-calculator', { mode: 'av' }, 'Area scale').value, '1 : 10000');
  assert.equal(row('drawing-scale-calculator', { mode: 'av' }, 'Volume scale').value, '1 : 1000000');
  assert.equal(row('drawing-scale-calculator', { mode: 'av' }, '1 cm² on the drawing stands for').value, 1);
  assert.equal(row('drawing-scale-calculator', { mode: 'av', scale: '2:1' }, 'Area scale').value, '4 : 1');
  assert.equal(row('drawing-scale-calculator', { mode: 'av', scale: '1:50', length: '2', unit: 'cm' }, 'Real area of a square with that side').value, 1);
});

test('drawing scale: fit to sheet on A1 with 20 mm margins', () => {
  const v = { mode: 'fit' };
  const o = out('drawing-scale-calculator', v);
  assert.equal(o.rows[0].value, '1:50');
  assert.match(o.rows[0].hint, /600 × 360 mm on a landscape A1/);
  assert.equal(row('drawing-scale-calculator', v, 'Printable area on A1').value, '801 × 554');
  assert.equal(row('drawing-scale-calculator', v, 'Smaller metric scales that also fit').value, '1:100, 1:200, 1:500, 1:1000');
  assert.equal(row('drawing-scale-calculator', v, 'Largest imperial scale that fits').value, '1/4" = 1\'-0" (1 : 48)');
  assert.equal(row('drawing-scale-calculator', v, 'Tightest scale that fits (any ratio)').value, '1 : 37.5');
  assert.equal(o.table.rows.length, 22);
  assert.deepEqual(o.table.rows.map((r) => r[0]).slice(0, 4), ['10:1', '5:1', '2:1', '1:1']);
  assert.deepEqual(o.table.rows.find((r) => r[0] === '1:50'), ['1:50', '1 : 50', 600, 360, 'Yes, landscape']);
  assert.equal(o.table.rows.find((r) => r[0] === '1:25')[4], 'No');
});

test('drawing scale: other sheets, portrait fit, exact fit and no fit', () => {
  assert.equal(row('drawing-scale-calculator', { mode: 'fit', sheet: 'A3' }, 'Printable area on A3').value, '380 × 257');
  assert.equal(out('drawing-scale-calculator', { mode: 'fit', sheet: 'A3', objW: '18', objH: '30' }).rows[0].value, '1:100');
  assert.match(out('drawing-scale-calculator', { mode: 'fit', objW: '18', objH: '30' }).rows[0].hint, /portrait/);
  assert.equal(out('drawing-scale-calculator', { mode: 'fit', objW: '40.05', objH: '27.7' }).rows[0].value, '1:50');
  assert.equal(out('drawing-scale-calculator', { mode: 'fit', objW: '40.06', objH: '27.7' }).rows[0].value, '1:100');
  assert.equal(out('drawing-scale-calculator', { mode: 'fit', objW: '0.5', objH: '0.3' }).rows[0].value, '1:1');
  assert.equal(out('drawing-scale-calculator', { mode: 'fit', objW: '0.05', objH: '0.03' }).rows[0].value, '10:1');
  fails('drawing-scale-calculator', { mode: 'fit', objW: '5000', objH: '3000' }, /even at 1:1000/);
  fails('drawing-scale-calculator', { mode: 'fit', margin: '110', sheet: 'A4' }, /no drawing area/);
});

test('drawing scale helpers', () => {
  assert.equal(scale.ratioText(100), '1 : 100');
  assert.equal(scale.ratioText(0.2), '5 : 1');
  assert.equal(scale.feetInches(304.8), '1 ft 0 in');
  assert.equal(scale.feetInches(0), '0 ft 0 in');
  assert.equal(scale.feetInches(11.96 * 25.4), '1 ft 0 in');
  assert.deepEqual(scale.printable('A4', 10), [277, 190]);
  for (const [sheet, [short, long]] of [['A0', [841, 1189]], ['A1', [594, 841]], ['A2', [420, 594]], ['A3', [297, 420]], ['A4', [210, 297]]]) {
    assert.deepEqual(scale.printable(sheet, 0), [long, short]);
  }
  assert.ok(Math.abs((841 * 1189) / 1e6 - 1) < 1e-3);
  close(scale.tightestN(30000, 18000, [801, 554]), 37.5, 1e-12);
  assert.equal(scale.SCALE_LABELS.length, 22);
});

// ---------- RCC column (IS 456) ----------

const COL = 'rcc-column-design-is456';

test('rcc column: the default 400 × 600 column reproduces the hand calculation', () => {
  close(row(COL, {}, 'Steel required, Asc').value, 3385, 0.5); // (3500e3 − 0.4·25·240000) / (0.67·500 − 0.4·25) = 3384.6
  close(row(COL, {}, 'Steel percentage required').value, 1.41, 0.005);
  assert.equal(row(COL, {}, 'Bars adopted').value, '8 bars of 25 mm');
  assert.match(row(COL, {}, 'Bars adopted').hint, /^3927 mm² = 1\.64%/);
  assert.equal(row(COL, {}, 'Bar layout').value, '3 on each 400 mm face, 3 on each 600 mm face');
  close(row(COL, {}, 'Capacity with these bars').value, 3676.3, 0.05);
  assert.equal(row(COL, {}, 'Lateral ties').value, '8 mm at 300 mm c/c');
  close(row(COL, {}, 'Slenderness lex/D').value, 4.27, 0.005);
  close(row(COL, {}, 'Slenderness ley/b').value, 6.4, 1e-9);
  close(row(COL, {}, 'Minimum eccentricity ex, along D').value, 26.4, 1e-9);
  close(row(COL, {}, 'Minimum eccentricity ey, along b').value, 20, 1e-9);
  assert.match(row(COL, {}, 'Minimum eccentricity ey, along b').hint, /so it is within the limit/); // 20 mm is exactly 0.05 × 400
  assert.equal(out(COL).rows.some((r) => r.label.startsWith('Additional moment')), false);
});

test('rcc column: the Cl. 39.3 equation and its inverse', () => {
  const as = 4 * Math.PI * 100; // 4 bars of 20 mm in a 300 × 300 column, M20, Fe415
  close(column.axialCapacity(20, 415, 90000, as), 0.4 * 20 * (90000 - as) + 0.67 * 415 * as, 1e-6);
  close(column.axialCapacity(20, 415, 90000, as) / 1000, 1059.3, 0.1);
  close(column.requiredSteel(1000e3, 20, 415, 90000), 280000 / 270.05, 1e-9);
  assert.equal(column.requiredSteel(500e3, 20, 415, 90000), 0); // the concrete alone carries 720 kN
  for (const [pu, fck, fy] of [[2000e3, 25, 500], [3200e3, 30, 415], [5000e3, 40, 500]]) {
    close(column.axialCapacity(fck, fy, 160000, column.requiredSteel(pu, fck, fy, 160000)), pu, 1e-6);
  }
  // M30, Fe415, 8 bars of 20 mm in 400 × 600 under 3500 kN
  const r = run(tool(COL), { fck: '30', fy: '415', bar: '20' });
  assert.ok(r.ok);
  const asc = (3500e3 - 0.4 * 30 * 240000) / (0.67 * 415 - 0.4 * 30);
  close(r.out.rows[0].value, asc, 0.5);
  const provided = 8 * Math.PI * 100;
  close(row(COL, { fck: '30', fy: '415', bar: '20' }, 'Capacity with these bars').value, (0.4 * 30 * (240000 - provided) + 0.67 * 415 * provided) / 1000, 0.05);
  assert.equal(row(COL, { fck: '30', fy: '415', bar: '20' }, 'Bars adopted').value, '8 bars of 20 mm');
});

test('rcc column: minimum eccentricity, additional moment and lateral ties', () => {
  close(column.minEccentricity(3200, 600), 26.4, 1e-9);
  close(column.minEccentricity(3200, 400), 20, 1e-12); // 19.73 is raised to the 20 mm minimum
  close(column.minEccentricity(9000, 600), 38, 1e-9);
  close(column.additionalMoment(1000, 300, 15), 33.75, 1e-9); // 1000 kN × 300 mm / 2000 × 15² = 33 750 kN·mm
  assert.deepEqual(column.ties(25, 400), { dia: 8, limit: 300, pitch: 300 });
  assert.deepEqual(column.ties(16, 300), { dia: 6, limit: 256, pitch: 250 });
  assert.deepEqual(column.ties(32, 600), { dia: 8, limit: 300, pitch: 300 });
  assert.deepEqual(column.ties(20, 230), { dia: 6, limit: 230, pitch: 225 }); // a quarter of 20 mm is 5 mm: the 6 mm minimum
});

test('rcc column: bar layouts keep every gap within 300 mm and stay symmetrical', () => {
  assert.deepEqual(column.layout(279, 479, 7), { n: 8, kw: 2, kh: 2, gapW: 139.5, gapH: 239.5 });
  assert.equal(column.layout(279, 479, 4).n, 6); // the long faces need a middle bar
  assert.equal(column.layout(329, 329, 4).n, 8); // a 329 mm gap needs a middle bar on every face
  assert.equal(column.layout(100, 100, 2).n, 4);
  for (let w = 100; w <= 1500; w += 137) {
    for (let h = 100; h <= 1500; h += 211) {
      for (const count of [0, 5, 13]) {
        const l = column.layout(w, h, count);
        assert.ok(l.n % 2 === 0 && l.n >= 4 && l.n >= count);
        assert.equal(l.n, 2 * (l.kw + l.kh));
        assert.ok(l.gapW <= 300 + 1e-9 && l.gapH <= 300 + 1e-9);
      }
    }
  }
});

test('rcc column: when the steel needed is below the minimum, the 0.8% minimum and the 300 mm gap govern', () => {
  const v = { pu: '2000' }; // 0.4·25·240000 = 2400 kN: the concrete alone carries it
  assert.equal(row(COL, v, 'Steel required, Asc').value, 0);
  assert.match(row(COL, v, 'Steel required, Asc').hint, /concrete alone carries the load/);
  assert.equal(row(COL, v, 'Bars adopted').value, '6 bars of 25 mm'); // 4 bars meet 0.8% but leave a 479 mm gap
  assert.equal(row(COL, v, 'Bar layout').value, '2 on each 400 mm face, 3 on each 600 mm face');
  const as = 6 * Math.PI * 12.5 ** 2;
  close(row(COL, v, 'Capacity with these bars').value, (0.4 * 25 * (240000 - as) + 0.67 * 500 * as) / 1000, 0.05);
  assert.equal(row(COL, { ...v, bar: '16', pu: '1' }, 'Bars adopted').value, '10 bars of 16 mm'); // 0.8% = 1920 mm² is 9.55 bars of 16 mm
});

test('rcc column: a column under 400 mm always needs the chart, because e min of 20 mm exceeds 0.05 D', () => {
  const v = { b: '300', dd: '300', height: '3000', pu: '1000' };
  const o = out(COL, v);
  assert.equal(o.rows[0].label, 'Design route');
  assert.match(o.rows[0].hint, /^The minimum eccentricity is above 0\.05 of the dimension/);
  assert.equal(o.rows.some((r) => r.label.startsWith('Steel required') || r.label === 'Bars adopted'), false);
  close(row(COL, v, 'Pu ÷ (fck·b·D)').value, 1e6 / (25 * 90000), 5e-5);
  close(row(COL, v, 'Mux ÷ (fck·b·D²), moment in the plane of D').value, 20e6 / (25 * 300 ** 3), 5e-5); // Pu × 20 mm
  assert.match(row(COL, v, 'Mux ÷ (fck·b·D²), moment in the plane of D').hint, /use the chart for 0\.20/); // d' = 40 + 8 + 12.5 mm
  assert.match(row(COL, v, 'Lateral ties').value, /^8 mm at 300 mm/);
});

test('rcc column: slender columns get additional moments in the slender direction only', () => {
  const v = { b: '300', dd: '300', height: '4500', kx: '1', ky: '1', pu: '1000' };
  assert.equal(row(COL, v, 'Slenderness lex/D').value, 15);
  assert.match(row(COL, v, 'Slenderness lex/D').hint, /^slender, above 12/);
  close(row(COL, v, 'Additional moment Max').value, 33.75, 1e-9);
  close(row(COL, v, 'Additional moment May').value, 33.75, 1e-9);
  assert.match(out(COL, v).rows[0].hint, /^The column is slender/);
  close(row(COL, v, 'Mux ÷ (fck·b·D²), moment in the plane of D').value, (20e6 + 33.75e6) / (25 * 300 ** 3), 5e-5);
  const oneWay = { ky: '1.5', height: '5000' }; // lex/D = 6.7, ley/b = 18.75
  close(row(COL, oneWay, 'Additional moment May').value, (3500 * 400 * 18.75 ** 2) / 2e6, 0.005);
  assert.equal(out(COL, oneWay).rows.some((r) => r.label === 'Additional moment Max'), false);
  assert.match(row(COL, oneWay, 'Slenderness lex/D').hint, /^short, 12 or less/);
});

test('rcc column: a slenderness of exactly 12 is still short', () => {
  const at = (L) => column.columnDesign({ pu: 1000, b: 300, D: 300, fck: 25, fy: 500, L, kx: 1, ky: 1, bar: 20, cover: 40 });
  assert.equal(at(3600).addX, 0);
  assert.equal(at(3600).rx, 12);
  assert.ok(at(3606).addX > 0);
});

test('rcc column: loads and bars the section cannot take are explained', () => {
  fails(COL, { pu: '20000' }, /needs 22\.6% steel, above the 6% limit/);
  // 400 × 400, M25, Fe500, 4687.5 kN needs 9500 mm² (5.94%): bars rounded up to a symmetrical layout pass 6%
  for (const bar of ['16', '25', '32']) fails(COL, { b: '400', dd: '400', pu: '4687.5', bar }, /exceed the 6% limit/);
  fails(COL, { b: '400', dd: '400', pu: '3500', bar: '16' }, /30 bars of 16 mm are too crowded/);
  fails(COL, { b: '150', cover: '100' }, /too small for 100 mm cover/);
  fails(COL, { b: '149' }, /at least 150/);
  fails(COL, { pu: '0' }, /greater than 0/);
});

test('rcc column: the new pack tools sit in topics of the engineering category', () => {
  assert.equal(tool(COL).group, 'Reinforced concrete design');
  for (const id of [COL]) {
    assert.ok(CATEGORY_BY_ID.engineering.topics.includes(tool(id).group), id);
    assert.ok(tool(id).desc.length <= 140, id);
  }
});

// ---------- Continuous beam ----------

const CB = 'continuous-beam-moment-distribution';
const spansOf = (text) => beam.parseSpans(text);
const analysed = (text, left = 'ss', right = 'ss') => beam.analyse(spansOf(text), left, right);

// Independent check: Clapeyron's three-moment equation in sagging-positive support moments, a fixed end being a virtual span of infinite stiffness.
function threeMoment(spans, left, right) {
  const n = spans.length;
  const r = spans.map((s) => s.L / s.EI);
  const fromLeft = spans.map((s) => ((s.w * s.L ** 3) / 4 + (s.P * s.a * (s.L - s.a) * (s.L + s.a)) / s.L) / s.EI);
  const fromRight = spans.map((s) => ((s.w * s.L ** 3) / 4 + (s.P * s.a * (s.L - s.a) * (2 * s.L - s.a)) / s.L) / s.EI);
  const A = Array.from({ length: n + 1 }, () => new Array(n + 1).fill(0));
  const rhs = new Array(n + 1).fill(0);
  for (let j = 0; j <= n; j++) {
    if ((j === 0 && left === 'ss') || (j === n && right === 'ss')) {
      A[j][j] = 1;
      continue;
    }
    if (j > 0) {
      A[j][j - 1] += r[j - 1];
      A[j][j] += 2 * r[j - 1];
      rhs[j] -= fromLeft[j - 1];
    }
    if (j < n) {
      A[j][j] += 2 * r[j];
      A[j][j + 1] += r[j];
      rhs[j] -= fromRight[j];
    }
  }
  for (let c = 0; c <= n; c++) {
    for (let k = c + 1; k <= n; k++) {
      const f = A[k][c] / A[c][c];
      for (let m = c; m <= n; m++) A[k][m] -= f * A[c][m];
      rhs[k] -= f * rhs[c];
    }
  }
  const x = new Array(n + 1).fill(0);
  for (let k = n; k >= 0; k--) {
    let s = rhs[k];
    for (let m = k + 1; m <= n; m++) s -= A[k][m] * x[m];
    x[k] = s / A[k][k];
  }
  return x.map((m) => -m); // hogging moments
}

test('continuous beam: two equal spans under a UDL, the spec check (MB = wL²/8, reactions 45, 150, 45)', () => {
  assert.equal(row(CB, {}, 'Largest bending moment').value, 90);
  assert.equal(row(CB, {}, 'Largest bending moment').hint, 'Hogging at support B');
  close(row(CB, {}, 'Moment at support A (hogging)').value, 0, 1e-12);
  close(row(CB, {}, 'Moment at support B (hogging)').value, 90, 1e-9);
  close(row(CB, {}, 'Reaction at support A').value, 45, 1e-9);
  close(row(CB, {}, 'Reaction at support B').value, 150, 1e-9);
  close(row(CB, {}, 'Reaction at support C').value, 45, 1e-9);
  assert.equal(row(CB, {}, 'Reaction at support B').hint, 'Shear just left -75 kN, just right 75 kN');
  close(row(CB, {}, 'Maximum sagging moment, span 1 (A–B)').value, 50.63, 0.005); // 9wL²/128 at 3L/8 from the end support
  assert.equal(row(CB, {}, 'Maximum sagging moment, span 1 (A–B)').hint, '2.25 m from A');
  assert.equal(row(CB, {}, 'Maximum sagging moment, span 2 (B–C)').hint, '3.75 m from B');
  assert.equal(row(CB, {}, 'Span 1 (A–B): M at 0, L/4, L/2, 3L/4, L').value, '0, 45, 45, 0, -90');
  assert.match(row(CB, {}, 'Span 1 (A–B): M at 0, L/4, L/2, 3L/4, L').hint, /Shear V = 45, 15, -15, -45, -75 kN/);
  assert.equal(row(CB, {}, 'Span 2 (B–C): M at 0, L/4, L/2, 3L/4, L').value, '-90, 0, 45, 45, 0');
  assert.equal(row(CB, {}, 'Balancing rounds in the moment-distribution table').value, 0); // the released ends already balance joint B
});

test('continuous beam: three equal spans give wL²/10 at the inner supports, RA = 0.4wL and RB = 1.1wL', () => {
  const a = analysed('6,1,20\n6,1,20\n6,1,20');
  close(a.supports[1].moment, 72, 1e-9);
  close(a.supports[2].moment, 72, 1e-9);
  close(a.supports[0].reaction, 48, 1e-9);
  close(a.supports[1].reaction, 132, 1e-9);
  close(a.supports[3].reaction, 48, 1e-9);
  const sag = a.spans.map(beam.maxSagging);
  close(sag[0].m, 57.6, 1e-9); // 0.08wL² at 0.4L
  close(sag[0].x, 2.4, 1e-9);
  close(sag[1].m, 18, 1e-9); // 0.025wL² at midspan
  close(sag[1].x, 3, 1e-9);
});

test('continuous beam: single spans reproduce the standard cases', () => {
  const ssss = analysed('6,1,20');
  close(beam.maxSagging(ssss.spans[0]).m, 90, 1e-9); // wL²/8
  const ff = analysed('6,1,20', 'fixed', 'fixed');
  close(ff.supports[0].moment, 60, 1e-9); // wL²/12
  close(beam.maxSagging(ff.spans[0]).m, 30, 1e-9); // wL²/24
  const propped = analysed('6,1,20', 'ss', 'fixed');
  close(propped.supports[1].moment, 90, 1e-9); // wL²/8
  close(propped.supports[0].reaction, 45, 1e-9); // 3wL/8
  close(propped.supports[1].reaction, 75, 1e-9); // 5wL/8
  close(beam.maxSagging(propped.spans[0]).m, 50.625, 1e-9); // 9wL²/128 at 3L/8
  close(beam.maxSagging(propped.spans[0]).x, 2.25, 1e-9);
  const point = analysed('6,1,0,100,2', 'fixed', 'fixed'); // P = 100 kN at 2 m
  close(point.supports[0].moment, 88.889, 0.001); // Pab²/L²
  close(point.supports[1].moment, 44.444, 0.001); // Pa²b/L²
  close(point.supports[0].reaction, 74.074, 0.001); // Pb²(3a + b)/L³
  close(point.supports[1].reaction, 25.926, 0.001);
  const mid = analysed('6,1,0,100', 'fixed', 'fixed'); // a defaults to midspan: PL/8 at the ends and at the load
  close(mid.supports[0].moment, 75, 1e-9);
  close(beam.maxSagging(mid.spans[0]).m, 75, 1e-9);
});

test('continuous beam: the support moments agree with the three-moment equation for any spans, loads and end conditions', () => {
  const cases = [
    '4,1,25\n6,1,25',
    '4,1,25\n6,2,25',
    '5,1,15,40,2\n7,2,25\n4,1.5,10,60',
    '3,1,0,80,1\n8,3,12,30\n5,0.5,20\n6,2,0,45,4\n4,1,30',
    '6,1,0,100,2\n6,1,0,50,5\n6,1,0,75,3\n6,1,10\n6,1,0,20,1\n6,1,35',
  ];
  for (const text of cases) {
    for (const [left, right] of [['ss', 'ss'], ['fixed', 'ss'], ['ss', 'fixed'], ['fixed', 'fixed']]) {
      const spans = spansOf(text);
      const a = beam.analyse(spans, left, right);
      const expected = threeMoment(spans, left, right);
      a.supports.forEach((s, j) => close(s.moment, expected[j], 1e-6 * Math.max(1, Math.abs(expected[j]))));
    }
  }
});

test('continuous beam: reactions balance the load and the diagrams are continuous and consistent', () => {
  for (const [left, right] of [['ss', 'ss'], ['fixed', 'fixed']]) {
    const a = analysed('5,1,15,40,2\n7,2,25\n4,1.5,10,60', left, right);
    const total = 5 * 15 + 40 + 7 * 25 + 4 * 10 + 60;
    close(a.supports.reduce((sum, s) => sum + s.reaction, 0), total, 1e-9);
    a.spans.forEach((s, i) => {
      close(beam.momentAt(s, 0), -a.supports[i].moment, 1e-9);
      close(beam.momentAt(s, s.L), -a.supports[i + 1].moment, 1e-9);
      close(beam.shearAt(s, s.L), -s.vr, 1e-9);
      close(beam.shearAt(s, 0), s.vl, 1e-9);
      // M' = V away from the point load, and the largest sagging moment is the largest value on a fine grid
      const h = 1e-6;
      for (const x of [0.3 * s.L, 0.9 * s.L]) {
        if (Math.abs(x - s.a) > 0.01) close((beam.momentAt(s, x + h) - beam.momentAt(s, x - h)) / (2 * h), beam.shearAt(s, x), 1e-4);
      }
      let top = -Infinity;
      for (let k = 0; k <= 20000; k++) top = Math.max(top, beam.momentAt(s, (k * s.L) / 20000));
      close(beam.maxSagging(s).m, Math.max(0, top), 1e-6);
    });
    for (let j = 1; j < a.spans.length; j++) close(a.supports[j].right - a.supports[j].left, a.supports[j].reaction, 1e-9); // the reaction is the jump in shear
  }
});

test('continuous beam: an unloaded span between loaded ones is hogging all along', () => {
  const o = out(CB, { spans: '6,1,50\n2,1,0\n6,1,50' });
  assert.equal(row(CB, { spans: '6,1,50\n2,1,0\n6,1,50' }, 'Maximum sagging moment, span 2 (B–C)').value, 0);
  assert.equal(row(CB, { spans: '6,1,50\n2,1,0\n6,1,50' }, 'Maximum sagging moment, span 2 (B–C)').hint, 'The span is hogging along its whole length');
  assert.ok(o.rows[0].value > 0);
});

test('continuous beam: the Hardy Cross working converges to the exact answer', () => {
  const spans = spansOf('6,1,20\n6,1,20\n6,1,20');
  const hc = beam.distribution(spans, 'ss', 'ss');
  assert.deepEqual(hc.names, ['AB', 'BA', 'BC', 'CB', 'CD', 'DC']);
  assert.equal(hc.df[0], null);
  assert.equal(hc.df[5], null);
  close(hc.df[1], 3 / 7, 1e-12); // BA: 3EI/L against BC: 4EI/L
  close(hc.df[2], 4 / 7, 1e-12);
  close(hc.df[3], 4 / 7, 1e-12);
  close(hc.df[4], 3 / 7, 1e-12);
  assert.deepEqual(hc.steps.map((s) => s.label).slice(0, 4), ['Fixed-end moments', 'Release of the simply supported end', 'Balance 1', 'Carry-over 1']);
  assert.deepEqual(hc.steps[0].values, [-60, 60, -60, 60, -60, 60]);
  assert.deepEqual(hc.steps[1].values, [60, 30, 0, 0, -30, -60]);
  const b1 = hc.steps[2].values; // joint B is out of balance by 90 − 60 = 30 kN·m
  close(b1[1], -30 * (3 / 7), 1e-9);
  close(b1[2], -30 * (4 / 7), 1e-9);
  close(b1[3], 30 * (4 / 7), 1e-9);
  close(b1[4], 30 * (3 / 7), 1e-9);
  const c1 = hc.steps[3].values;
  close(c1[3], b1[2] / 2, 1e-9);
  close(c1[2], b1[3] / 2, 1e-9);
  assert.equal(c1[0], 0); // no carry-over to a simply supported end
  assert.ok(hc.converged && hc.unbalanced < beam.TOLERANCE);
  hc.final.forEach((m, i) => close(m, [0, 72, -72, 72, -72, 0][i], 0.02));
  const sum = hc.steps.reduce((acc, s) => acc.map((x, i) => x + s.values[i]), new Array(6).fill(0));
  hc.final.forEach((m, i) => close(m, sum[i], 1e-9));
});

test('continuous beam: Hardy Cross agrees with the exact end moments for every end condition', () => {
  const text = '5,1,15,40,2\n7,2,25\n4,1.5,10,60\n6,1,20';
  for (const [left, right] of [['ss', 'ss'], ['fixed', 'ss'], ['ss', 'fixed'], ['fixed', 'fixed']]) {
    const spans = spansOf(text);
    const hc = beam.distribution(spans, left, right);
    const exact = beam.analyse(spans, left, right).ends;
    assert.ok(hc.converged);
    hc.final.forEach((m, i) => close(m, exact[i], 0.03));
    for (let j = 1; j < spans.length; j++) close(hc.df[2 * j - 1] + hc.df[2 * j], 1, 1e-12);
    assert.equal(hc.df[0], left === 'fixed' ? 0 : null);
    assert.equal(hc.df[hc.df.length - 1], right === 'fixed' ? 0 : null);
    assert.ok(hc.steps.length === 1 + (left === 'ss' || right === 'ss' ? 1 : 0) + 2 * hc.rounds);
  }
  const one = beam.distribution(spansOf('6,1,20'), 'ss', 'ss'); // both ends released: nothing to balance
  assert.deepEqual(one.final, [0, 0]);
  const propped = beam.distribution(spansOf('6,1,20'), 'ss', 'fixed');
  assert.deepEqual(propped.final.map((x) => +x.toFixed(9)), [0, 90]);
});

test('continuous beam: the working table', () => {
  const o = out(CB, { spans: '6,1,20\n6,1,20\n6,1,20' });
  assert.deepEqual(o.table.head, ['Step', 'AB', 'BA', 'BC', 'CB', 'CD', 'DC']);
  assert.deepEqual(o.table.rows[0], ['Distribution factors', '—', '0.429', '0.571', '0.571', '0.429', '—']);
  assert.deepEqual(o.table.rows[1], ['Fixed-end moments', -60, 60, -60, 60, -60, 60]);
  assert.deepEqual(o.table.rows[2], ['Release of the simply supported end', 60, 30, '—', '—', -30, -60]);
  assert.deepEqual(o.table.rows.at(-2).slice(0, 1), ['Final end moments']);
  assert.deepEqual(o.table.rows.at(-1), ['Exact (slope-deflection)', 0, 72, -72, 72, -72, 0]);
  assert.equal(o.table.fmt.length, o.table.head.length);
  const fixed = out(CB, { spans: '6,1,20', left: 'fixed', right: 'fixed' });
  assert.deepEqual(fixed.table.rows.map((r) => r[0]), ['Distribution factors', 'Fixed-end moments', 'Final end moments', 'Exact (slope-deflection)']);
  assert.deepEqual(fixed.table.rows[0].slice(1), ['0.000', '0.000']);
  const rounds = row(CB, { spans: '6,1,20\n6,1,20\n6,1,20' }, 'Balancing rounds in the moment-distribution table');
  assert.ok(rounds.value > 3 && rounds.value < 15);
  assert.match(rounds.hint, /within 0\.01 kN·m of balance/);
});

test('continuous beam: spans are parsed with their optional point load and bad lines are explained', () => {
  assert.deepEqual(spansOf('6, 1, 20'), [{ L: 6, EI: 1, w: 20, P: 0, a: 0 }]);
  assert.deepEqual(spansOf('6 1 20 50 2\r\n\r\n4;2;10;30'), [{ L: 6, EI: 1, w: 20, P: 50, a: 2 }, { L: 4, EI: 2, w: 10, P: 30, a: 2 }]);
  assert.deepEqual(spansOf('6, 1, 0, 0, 3\n5, 1, 10')[0], { L: 6, EI: 1, w: 0, P: 0, a: 0 }); // a is ignored without a point load
  assert.equal(spansOf('6, 1, 0, 50')[0].a, 3); // midspan
});

test('continuous beam: bad spans, loads and counts are explained', () => {
  const bad = (spans, pattern) => fails(CB, { spans }, pattern);
  bad('', /required/);
  bad('6,1,20\n6,1,20\n6,1,20\n6,1,20\n6,1,20\n6,1,20\n6,1,20', /Enter 1 to 6 spans/);
  bad('6, 1', /Span 1: write the length, EI, w/);
  bad('6, 1, 20, 5, 2, 9', /Span 1: write the length/);
  bad('6, abc, 20', /Span 1: write the length/);
  bad('6,1,20\n6,1', /Span 2:/);
  bad('0, 1, 20', /length must be from 0\.1 to 500 m/);
  bad('501, 1, 20', /length must be from 0\.1 to 500 m/);
  bad('6, 0, 20', /EI is relative/);
  bad('6, −1.5, 20', /EI is relative/);
  bad('6, 1, -5', /w must be from 0/);
  bad('6, 1, 20, -5, 2', /P must be from 0/);
  bad('6, 1, 0, 50, 0', /point load must lie between the supports/);
  bad('6, 1, 0, 50, 6', /point load must lie between the supports/);
  bad('6, 1, 0, 0, 0', /Enter a load/);
  bad('x'.repeat(1001), /too long/);
});

test('continuous beam: extreme but valid spans stay finite and balanced', () => {
  const a = analysed('0.1,1000,100000\n500,0.001,1\n3,1,0,1000000,1', 'fixed', 'fixed');
  for (const s of a.supports) assert.ok(Number.isFinite(s.moment) && Number.isFinite(s.reaction));
  close(a.supports.reduce((sum, s) => sum + s.reaction, 0), 0.1 * 100000 + 500 + 1000000, 1e-3);
  for (const [left, right] of [['ss', 'ss'], ['ss', 'fixed'], ['fixed', 'ss'], ['fixed', 'fixed']]) assert.ok(run(tool(CB), { left, right }).ok);
});

test('continuous beam: the new tools sit in topics of the engineering category', () => {
  assert.equal(tool(CB).group, 'Structural analysis');
  assert.ok(CATEGORY_BY_ID.engineering.topics.includes(tool(CB).group));
  assert.ok(tool(CB).desc.length <= 140);
});

// ---------- Standard dimensions table ----------

const DIM = 'building-standard-dimensions-table';
const spot = (group, element) => {
  const found = dims.ROWS.find((r) => r[0] === group && r[1] === element);
  assert.ok(found, `no row ${group} / ${element}`);
  return found;
};
const nums = (text) => text.match(/\d+(?:\.\d+)?/g).map(Number);
const span = (group, element) => {
  const [lo, hi = lo] = nums(spot(group, element)[2]);
  return [lo, hi];
};

test('dimensions table: the head and every row are well formed', () => {
  const t = tool(DIM);
  assert.equal(t.type, 'table');
  assert.equal(t.group, 'Architecture and planning');
  assert.ok(CATEGORY_BY_ID.engineering.topics.includes(t.group));
  assert.ok(t.desc.length <= 140);
  assert.deepEqual(t.head, ['Group', 'Element', 'Typical size or range (mm)', 'Basis or note']);
  assert.ok(t.rows.length >= 100 && t.rows.length <= 150, `${t.rows.length} rows`);
  assert.match(t.note, /statutory minimums vary/);
  for (const r of t.rows) {
    assert.equal(r.length, 4);
    for (const cell of r) {
      assert.equal(typeof cell, 'string');
      assert.ok(cell && cell === cell.trim() && !/\s{2,}|undefined|NaN/.test(cell), JSON.stringify(r));
    }
    assert.match(r[2], /\d/);
    assert.ok(!/\d-\d|mm/.test(r[2]), `${r[1]}: write ranges with an en dash and leave the unit to the heading`);
  }
});

test('dimensions table: the twelve groups are in order, contiguous, and every element is listed once', () => {
  assert.deepEqual(dims.GROUPS, ['Doors', 'Windows', 'Stairs', 'Ramps', 'Kitchen', 'Bathroom', 'Bedroom', 'Living and dining', 'Office', 'Circulation', 'Parking', 'Railings']);
  const order = [];
  for (const r of dims.ROWS) if (order.at(-1) !== r[0]) order.push(r[0]);
  assert.deepEqual(order, dims.GROUPS);
  for (const g of dims.GROUPS) assert.ok(dims.ROWS.filter((r) => r[0] === g).length >= 6, g);
  assert.equal(new Set(dims.ROWS.map((r) => r[1])).size, dims.ROWS.length);
});

test('dimensions table: ranges run from low to high and every number is plausible', () => {
  for (const [group, element, size] of dims.ROWS) {
    for (const m of size.matchAll(/(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?)/g)) assert.ok(+m[1] < +m[2], `${element}: ${size}`);
    if (/\d:\d/.test(size)) continue; // a gradient
    for (const n of nums(size)) assert.ok(n >= 3 && n <= 8000, `${group} / ${element}: ${n}`);
  }
});

test('dimensions table: the headline values of the references', () => {
  assert.equal(spot('Doors', 'Internal room door (bedroom, living room)')[2], '900 × 2100');
  assert.equal(spot('Doors', 'Bathroom or toilet door')[2], '750 × 2100');
  assert.equal(spot('Kitchen', 'Counter (worktop) height')[2], '850–900');
  assert.equal(spot('Kitchen', 'Counter depth')[2], '600');
  assert.equal(spot('Living and dining', 'Dining table height')[2], '720–760');
  assert.match(spot('Living and dining', 'Dining table height')[3], /^750 is typical/);
  assert.equal(spot('Living and dining', 'Dining chair seat height')[2], '430–460');
  assert.match(spot('Living and dining', 'Dining chair seat height')[3], /^450 is typical/);
  assert.equal(spot('Stairs', 'Riser height')[2], '150–180');
  assert.equal(spot('Stairs', 'Tread (going)')[2], '250–300');
  assert.equal(spot('Railings', 'Stair handrail height')[2], '900–1000');
  assert.equal(spot('Ramps', 'Accessible ramp gradient')[2], '1:12');
  assert.equal(spot('Circulation', 'Corridor, house')[2], '1000–1200');
  assert.ok(spot('Parking', 'Car bay, 90°')[2].startsWith('2500 × 5000'));
  assert.equal(spot('Office', 'Desk height (fixed)')[2], '720–750');
});

test('dimensions table: related rows agree with each other', () => {
  const [riseLo, riseHi] = span('Stairs', 'Riser height');
  const [goLo, goHi] = span('Stairs', 'Tread (going)');
  const [ruleLo, ruleHi] = span('Stairs', 'Comfort rule, 2 × riser + tread');
  assert.ok(2 * riseLo + goLo <= ruleHi && 2 * riseHi + goHi >= ruleLo); // the stair ranges meet Blondel's 600–650
  assert.ok(2 * 175 + 280 >= ruleLo && 2 * 175 + 280 <= ruleHi); // a 175 × 280 step is 630
  const [counterLo, counterHi] = span('Kitchen', 'Counter (worktop) height');
  const [splashLo, splashHi] = span('Kitchen', 'Backsplash (dado) height');
  assert.deepEqual(span('Kitchen', 'Wall cabinet, bottom above the floor'), [counterLo + splashLo, counterHi + splashHi]);
  const [triLo, triHi] = span('Kitchen', 'Work triangle, sum of the three legs');
  assert.ok(triLo >= 3 * 1200 && triHi <= 3 * 2700);
  assert.match(spot('Kitchen', 'Work triangle, sum of the three legs')[3], /each leg 1200–2700/);
  assert.equal(span('Windows', 'Head height')[0], 2100);
  assert.ok(span('Stairs', 'Headroom')[0] >= span('Windows', 'Head height')[0]);
  const [clearLo, clearHi] = span('Circulation', 'Habitable room clear height');
  const [storeyLo, storeyHi] = span('Circulation', 'Floor-to-floor height, house');
  assert.ok(storeyLo - clearLo >= 150 && storeyHi - clearHi >= 150); // room for the slab and finishes
  const [tableLo, tableHi] = span('Living and dining', 'Dining table height');
  const [seatLo, seatHi] = span('Living and dining', 'Dining chair seat height');
  assert.ok(tableLo - seatHi >= 250 && tableHi - seatLo <= 350);
  const [bedLo, bedHi] = span('Bedroom', 'Bed height (top of the mattress)');
  const [sideLo, sideHi] = span('Bedroom', 'Bedside table height');
  assert.ok(sideLo <= bedHi + 100 && sideHi >= bedLo);
  assert.ok(span('Railings', 'Stair handrail height')[1] <= span('Railings', 'Balcony and terrace guard height')[0]);
  const bay = nums(spot('Parking', 'Car bay, 90°')[2]);
  assert.ok(bay[0] >= 1800 + 2 * 300); // a 1800 wide car and 300 each side
  assert.ok(nums(spot('Parking', 'Garage, one car (internal)')[2])[0] - bay[0] >= 500);
  assert.ok(nums(spot('Parking', 'Accessible car bay')[2])[0] - bay[0] >= 800); // the transfer strip
  assert.equal(nums(spot('Circulation', 'Wheelchair turning space')[2])[0], nums(spot('Ramps', 'Landing at the top, bottom and turns')[2])[0]);
  assert.match(spot('Ramps', 'Accessible ramp gradient')[3], new RegExp(`${(100 / 12).toFixed(1)}%`)); // 1:12 is 8.3%
  assert.match(spot('Bathroom', 'Floor slope to the drain')[3], new RegExp(`${1000 / 100}–${1000 / 50} mm per metre`)); // 1:100 to 1:50
});
