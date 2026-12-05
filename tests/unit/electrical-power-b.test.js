import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/electrical-power-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { validateTool } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { C, cabs, cdiv } from '../../site/src/lib/math-num.js';
import { lineConstants, lineOperation, lineProfile, lineCharacteristics, polar, rect } from '../../site/src/lib/electrical-power-b-line.js';
import { autoLimit, parseCables, parseConduits, conduitFill, streamBitrate, cctvStorage, RESOLUTIONS } from '../../site/src/lib/electrical-power-b-wiring.js';
import { COLOUR_HEAD, COLOUR_ROWS } from '../../site/src/lib/electrical-power-b-colours.js';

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
const row = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found;
};
const value = (id, values, label) => row(id, values, label).value;
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};
const within = (actual, expected, abs) => {
  assert.ok(Math.abs(actual - expected) <= abs, `${actual} not within ${abs} of ${expected}`);
};

test('every electrical-power-b tool is valid and sits in a topic of the electrical subject', () => {
  assert.deepEqual(tools.map((t) => t.id), ['transmission-line-abcd-performance', 'conduit-fill-calculator', 'wiring-colour-codes-table', 'cctv-storage-calculator']);
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.ok(CATEGORY_BY_ID.electrical.topics.includes(t.group), `${t.id}: "${t.group}" is not an electrical topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
  assert.equal(tool('transmission-line-abcd-performance').group, 'Power systems');
  for (const id of ['conduit-fill-calculator', 'wiring-colour-codes-table', 'cctv-storage-calculator']) assert.equal(tool(id).group, 'Wiring and installation');
});

// ---- Transmission line ----

const LINE = { r: 0.1, x: 0.4, g: 0, b: 2.8e-6 };
const TL = 'transmission-line-abcd-performance';

// Independent complex arithmetic on [re, im] pairs and 2 × 2 ABCD matrices.
const cmul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const cadd = ([a, b], [c, d]) => [a + c, b + d];
const mmul = (X, Y) => [0, 1].map((i) => [0, 1].map((j) => cadd(cmul(X[i][0], Y[0][j]), cmul(X[i][1], Y[1][j]))));
const series = (z) => [[[1, 0], z], [[0, 0], [1, 0]]];
const shunt = (y) => [[[1, 0], [0, 0]], [y, [1, 0]]];
const half = ([a, b]) => [a / 2, b / 2];
const pair = (z) => [z.re, z.im];
const matrixOf = (k) => [[pair(k.a), pair(k.b)], [pair(k.c), pair(k.d)]];
const sameMatrix = (X, Y, rel) => X.flat().forEach(([re, im], i) => {
  const [re2, im2] = Y.flat()[i];
  const scale = Math.max(Math.hypot(re2, im2), 1e-12);
  assert.ok(Math.hypot(re - re2, im - im2) <= rel * scale, `entry ${i}: ${re}, ${im} vs ${re2}, ${im2}`);
});

test('the nominal π and T constants equal the cascade of their series and shunt elements', () => {
  const Z = [20, 80];
  const Y = [0, 5.6e-4];
  const pi = lineConstants('pi', LINE, 200);
  sameMatrix(matrixOf(pi), mmul(mmul(shunt(half(Y)), series(Z)), shunt(half(Y))), 1e-12);
  const t = lineConstants('t', LINE, 200);
  sameMatrix(matrixOf(t), mmul(mmul(series(half(Z)), shunt(Y)), series(half(Z))), 1e-12);
  assert.deepEqual([pi.zt, pi.yt].map(pair), [Z, Y]);
});

test('the long-line constants match a cascade of 4000 short π sections and satisfy AD − BC = 1', () => {
  const l = 200;
  const n = 4000;
  const z = [LINE.r * (l / n), LINE.x * (l / n)];
  const y = [LINE.g * (l / n), LINE.b * (l / n)];
  const section = mmul(mmul(shunt(half(y)), series(z)), shunt(half(y)));
  let total = [[[1, 0], [0, 0]], [[0, 0], [1, 0]]];
  for (let i = 0; i < n; i++) total = mmul(total, section);
  const long = lineConstants('long', LINE, l);
  sameMatrix(matrixOf(long), total, 1e-6);
  for (const model of ['short', 'pi', 't', 'long']) {
    const k = lineConstants(model, LINE, 120);
    const [ad, bc] = [cmul(pair(k.a), pair(k.d)), cmul(pair(k.b), pair(k.c))];
    within(ad[0] - bc[0], 1, 1e-12);
    within(ad[1] - bc[1], 0, 1e-12);
  }
});

test('the short line is A = D = 1, B = Z, C = 0 and the medium models approach the long one for a short line', () => {
  const k = lineConstants('short', LINE, 100);
  assert.deepEqual([k.a, k.d, k.c], [C(1), C(1), C(0)]);
  assert.deepEqual(pair(k.b), [10, 40]);
  const [pi, t, long] = ['pi', 't', 'long'].map((m) => lineConstants(m, LINE, 20));
  sameMatrix(matrixOf(pi), matrixOf(long), 1e-4);
  sameMatrix(matrixOf(t), matrixOf(long), 1e-4);
});

test('default nominal π line reproduces the textbook figures', () => {
  const k = lineConstants('pi', LINE, 200);
  const [zMag, zAng] = polar(k.zt);
  near(zMag, 82.462, 1e-5);
  within(zAng, 75.964, 1e-3);
  const [aMag, aAng] = polar(k.a);
  within(aMag, 0.97761, 1e-5);
  within(aAng, 0.3282, 1e-4);
  near(k.c.im, 5.5373e-4, 1e-4);
  assert.equal(value(TL, {}, 'Sending-end line voltage'), 244.04);
  within(value(TL, {}, 'Voltage regulation'), 13.468, 1e-3);
  within(value(TL, {}, 'Efficiency'), 95.57, 1e-2);
  within(value(TL, {}, 'Sending-end current'), 262.36, 1e-2);
  within(value(TL, {}, 'Line loss'), 4.635, 1e-3);
  within(value(TL, {}, 'Receiving-end current'), 291.59, 1e-2);
  within(value(TL, {}, 'Surge impedance loading'), 126.13, 1e-2);
  within(value(TL, {}, 'Characteristic impedance'), 383.74, 1e-2);
  within(value(TL, {}, 'Sending-end power factor'), 0.9435, 1e-4);
  within(value(TL, {}, 'No-load receiving-end voltage'), 249.63, 1e-2);
  const out = calc(TL);
  assert.deepEqual(out.table.rows.map((r) => r[0]), ['Z (Ω)', 'Y (S)', 'A', 'B (Ω)', 'C (S)', 'D']);
  assert.equal(out.table.rows[0][3], '20 + j80');
});

test('operation of the line matches a direct phasor calculation', () => {
  const k = lineConstants('short', LINE, 200);
  const vr = 220000 / Math.sqrt(3);
  const ir = 100e6 / (3 * vr * 0.9);
  const phi = Math.acos(0.9);
  const vs = cadd([vr, 0], cmul([20, 80], [ir * Math.cos(phi), -ir * Math.sin(phi)]));
  const op = lineOperation(k, { vr: 220, pr: 100, pf: 0.9, leading: false });
  near(op.vsKv, (Math.hypot(...vs) * Math.sqrt(3)) / 1000, 1e-12);
  near(op.regulation, (Math.hypot(...vs) - vr) / vr, 1e-12);
  near(op.lossMw, 3 * ir * ir * 20 / 1e6, 1e-9);
  near(op.efficiency, 100 / (100 + op.lossMw), 1e-12);
});

test('a lossless long line loaded at its surge impedance has a flat voltage profile', () => {
  const lossless = { r: 0, x: 0.4, g: 0, b: 2.8e-6 };
  const zc = Math.sqrt(0.4 / 2.8e-6);
  const sil = (220 * 220) / zc;
  const ch = lineCharacteristics(lossless);
  near(ch.zc.re, zc, 1e-12);
  assert.ok(Math.abs(ch.zc.im) < 1e-9);
  near(ch.gamma.im, Math.sqrt(0.4 * 2.8e-6), 1e-12);
  assert.equal(ch.gamma.re, 0);
  const op = lineOperation(lineConstants('long', lossless, 300), { vr: 220, pr: sil, pf: 1, leading: false });
  near(op.vsKv, 220, 1e-9);
  near(op.efficiency, 1, 1e-9);
  near(op.regulation, 1 / Math.cos(Math.sqrt(0.4 * 2.8e-6) * 300) - 1, 1e-9);
  const profile = lineProfile(lossless, { vr: 220, freq: 50 });
  near(profile.silMw, sil, 1e-12);
  near(profile.wavelength, (2 * Math.PI) / Math.sqrt(0.4 * 2.8e-6), 1e-12);
  near(profile.velocity, 50 * profile.wavelength, 1e-12);
  near(value(TL, { model: 'long', r: '0', len: '300', pr: String(sil), pf: '1' }, 'Surge impedance loading'), sil, 1e-4);
});

test('a leading load gives negative regulation and a no-load voltage above the sending end (Ferranti)', () => {
  const regulation = value(TL, { pfType: 'leading' }, 'Voltage regulation');
  assert.ok(regulation < 0 && regulation > -3, `${regulation}`);
  assert.match(row(TL, { pfType: 'leading' }, 'Voltage regulation').hint, /voltage rises/);
  assert.match(row(TL, {}, 'No-load receiving-end voltage').hint, /2\.29% above the sending-end voltage/);
  assert.equal(row(TL, { pfType: 'leading' }, 'Sending-end power factor').hint, 'leading');
  assert.equal(row(TL, {}, 'Sending-end power factor').hint, 'lagging');
});

test('transmission line input checks', () => {
  fails(TL, { model: 'long', b: '0', g: '0' }, /shunt susceptance or conductance above 0/);
  fails(TL, { model: 'long', r: '100', x: '100', b: '1000', len: '3000' }, /far too long/);
  assert.throws(() => lineOperation({ a: C(0), b: C(1), c: C(0), d: C(0), yt: C(0) }, { vr: 220, pr: 100, pf: 0.9, leading: false }), /quarter-wave/);
  fails(TL, { pf: '1.5' }, /at most 1/);
  fails(TL, { pr: '0' }, /greater than 0/);
  const noShunt = calc(TL, { b: '0', g: '0' });
  assert.match(noShunt.rows.find((r) => r.label.startsWith('Characteristic impedance')).value, /^Not defined/);
  assert.ok(!noShunt.rows.some((r) => r.label === 'Surge impedance loading'));
  assert.equal(lineProfile({ r: 0.1, x: 0.4, g: 0, b: 0 }, { vr: 220, freq: 50 }), null);
  within(value(TL, { model: 'short', b: '0', g: '0' }, 'Efficiency'), 100 * (100 / (100 + 3 * ((100e6 / (3 * (220000 / Math.sqrt(3)) * 0.9)) ** 2) * 20 / 1e6)), 1e-3);
});

test('rect and polar format phasors', () => {
  assert.equal(rect(C(20, 80)), '20 + j80');
  assert.equal(rect(C(-1.5, -2)), '−1.5 − j2');
  assert.deepEqual(polar(C(0, 2)), [2, 90]);
  near(cabs(cdiv(C(1), C(0, 1))), 1);
});

// ---- Conduit fill ----

const CF = 'conduit-fill-calculator';
const disc = (d) => (Math.PI * d * d) / 4;

test('automatic fill limits follow NEC Chapter 9 Table 1', () => {
  assert.deepEqual([1, 2, 3, 4, 20].map(autoLimit), [53, 31, 40, 40, 40]);
});

test('default cables need a 20 mm conduit at 39.7% fill', () => {
  const area = 6 * disc(3.6) + 2 * disc(4.3);
  near(value(CF, {}, 'Total cable area'), Number(area.toPrecision(5)), 1e-9);
  assert.equal(value(CF, {}, 'Smallest conduit that fits'), '20 mm');
  within(value(CF, {}, 'Fill at this size'), (100 * area) / disc(17), 5e-3);
  assert.equal(value(CF, {}, 'Permitted fill'), 40);
  assert.equal(value(CF, {}, 'More cables'), 0);
  const { table } = calc(CF);
  assert.equal(table.rows.length, 6);
  assert.deepEqual(table.rows.map((r) => r[4]), ['OK', 'OK', 'OK', 'OK', 'OK', 'OK']);
  assert.deepEqual(table.rows.map((r) => r[0]), [20, 25, 32, 40, 50, 63]);
});

test('how many more cables of the largest diameter fit', () => {
  const values = { cables: '3.6, 3' };
  assert.equal(value(CF, values, 'Smallest conduit that fits'), '20 mm');
  assert.equal(value(CF, values, 'More cables'), 5);
  const result = conduitFill({ cables: parseCables('3.6, 3'), conduits: parseConduits('20, 17'), limit: null });
  const used = result.area + 5 * disc(3.6);
  assert.ok(used / disc(17) <= 0.4 && (used + disc(3.6)) / disc(17) > 0.4);
});

test('one cable may fill 53% and two cables 31%', () => {
  assert.equal(value(CF, { cables: '12, 1' }, 'Smallest conduit that fits'), '20 mm');
  assert.equal(value(CF, { cables: '12, 1' }, 'Permitted fill'), 53);
  const two = { cables: '8.5, 2' };
  assert.equal(value(CF, two, 'Permitted fill'), 31);
  assert.equal(value(CF, two, 'Smallest conduit that fits'), '25 mm');
  assert.deepEqual(calc(CF, two).table.rows.map((r) => r[4]), ['Too full', 'OK', 'OK', 'OK', 'OK', 'OK']);
});

test('custom limit, no conduit large enough and a user-defined size list', () => {
  const custom = { rule: 'custom', lim: '30' };
  assert.equal(value(CF, custom, 'Smallest conduit that fits'), '25 mm');
  assert.equal(value(CF, custom, 'Permitted fill'), 30);
  assert.equal(row(CF, custom, 'Permitted fill').hint, 'your limit');
  const big = calc(CF, { cables: '20, 5' });
  assert.match(big.rows[0].value, /^None of the listed sizes/);
  assert.ok(!big.rows.some((r) => r.label.startsWith('Fill at this size') || r.label.startsWith('More cables')));
  assert.ok(big.table.rows.every((r) => r[4] === 'Too full'));
  assert.equal(value(CF, { sizes: '63 58\n16, 13.5' }, 'Smallest conduit that fits'), '63 mm');
});

test('cable and conduit lines are parsed leniently and rejected clearly', () => {
  assert.deepEqual(parseCables('3.6, 6\n4.3 2\n\n5; 1\n6'), [{ d: 3.6, n: 6 }, { d: 4.3, n: 2 }, { d: 5, n: 1 }, { d: 6, n: 1 }]);
  assert.deepEqual(parseConduits('25, 22\n20, 17,'), [{ size: 20, id: 17 }, { size: 25, id: 22 }]);
  fails(CF, { cables: '' }, /Cables is required/);
  assert.throws(() => parseCables(' \n '), /Cables: enter at least one line/);
  fails(CF, { cables: 'abc' }, /Cables, line 1/);
  fails(CF, { cables: '3.6, 0' }, /whole number from 1 to 1000/);
  fails(CF, { cables: '3.6, 1.5' }, /whole number/);
  fails(CF, { cables: '0, 2' }, /diameter must be from 0.1 to 200 mm/);
  fails(CF, { cables: '3.6, 2, 3' }, /use "diameter in mm/);
  fails(CF, { cables: Array.from({ length: 21 }, () => '3.6, 1').join('\n') }, /at most 20 lines/);
  fails(CF, { sizes: '20' }, /Conduit sizes, line 1/);
  fails(CF, { sizes: '20, 0' }, /inner diameter from above 0/);
});

// ---- CCTV storage ----

const CCTV = 'cctv-storage-calculator';

test('storage per camera follows 1 Mbps = 10.8 GB per day', () => {
  near(cctvStorage({ cams: 1, mbps: 1, hours: 24, share: 1, days: 1, spare: 0, diskTb: 1 }).gbPerDay, 10.8, 1e-12);
  const s = cctvStorage({ cams: 16, mbps: 4, hours: 24, share: 1, days: 30, spare: 10, diskTb: 8 });
  near(s.gbPerDay, 43.2, 1e-12);
  near(s.totalTb, 22.8096, 1e-12);
  assert.equal(s.disks, 3);
  assert.equal(s.bandwidth, 64);
  near(s.daysPerDisk, 8000 / (43.2 * 16 * 1.1), 1e-12);
  assert.equal(cctvStorage({ cams: 1, mbps: 8, hours: 10, share: 1, days: 10, spare: 0, diskTb: 0.36 }).disks, 1);
  assert.equal(cctvStorage({ cams: 1, mbps: 0.1, hours: 1, share: 0.01, days: 1, spare: 0, diskTb: 20 }).disks, 1);
});

test('default 8-camera H.265 system', () => {
  near(value(CCTV, {}, 'Storage per camera per day'), 12.96, 1e-9);
  near(value(CCTV, {}, 'Storage needed'), 3.421, 1e-3);
  assert.equal(value(CCTV, {}, 'Hard disks needed'), 1);
  near(value(CCTV, {}, 'Bandwidth into the recorder'), 9.6, 1e-12);
  near(value(CCTV, {}, 'Retention from one disk'), 70.15, 1e-3);
  assert.ok(!calc(CCTV).rows.some((r) => r.label === 'Network warning'));
});

test('codec, bitrate override, motion recording and recording hours', () => {
  const h264 = { codec: 'h264' };
  near(value(CCTV, h264, 'Storage per camera per day'), 21.6, 1e-9);
  assert.equal(value(CCTV, { codec: 'h265', res: '8' }, 'Bitrate per camera'), 4.8);
  assert.equal(value(CCTV, { res: '1' }, 'Bitrate per camera'), 0.6);
  assert.equal(streamBitrate({ res: '5', own: null, codec: 'h264' }), 5);
  assert.equal(streamBitrate({ res: '5', own: 3, codec: 'h265' }), 3);
  assert.equal(value(CCTV, { br: '3', codec: 'h265' }, 'Bitrate per camera'), 3);
  assert.equal(row(CCTV, { br: '3' }, 'Bitrate per camera').hint, 'your figure');
  near(value(CCTV, { ...h264, mode: 'motion', motion: '25' }, 'Storage per camera per day'), 21.6 * 0.25, 1e-9);
  near(value(CCTV, { ...h264, mode: 'continuous', motion: '25' }, 'Storage per camera per day'), 21.6, 1e-9);
  near(value(CCTV, { ...h264, hrs: '12' }, 'Storage per camera per day'), 10.8, 1e-9);
  assert.deepEqual(RESOLUTIONS.map(([value]) => value), ['1', '2', '4', '5', '8']);
});

test('disks are rounded up and a busy recorder link is flagged', () => {
  assert.equal(value(CCTV, { cams: '16', res: '4', codec: 'h264', hdd: '8' }, 'Hard disks needed'), 3);
  assert.equal(value(CCTV, { cams: '16', res: '4', codec: 'h264', hdd: '10' }, 'Hard disks needed'), 3);
  assert.equal(value(CCTV, { cams: '16', res: '4', codec: 'h264', hdd: '12' }, 'Hard disks needed'), 2);
  assert.match(row(CCTV, { cams: '64', codec: 'h264' }, 'Network warning').value, /above 80% of a 100 Mbps link/);
  assert.ok(!calc(CCTV, { cams: '40', codec: 'h264' }).rows.some((r) => r.label === 'Network warning'));
  assert.ok(calc(CCTV, { cams: '41', codec: 'h264' }).rows.some((r) => r.label === 'Network warning'));
  fails(CCTV, { cams: '0' }, /at least 1/);
  fails(CCTV, { br: '0.05' }, /at least 0.1/);
  fails(CCTV, { hrs: '25' }, /at most 24/);
});

// ---- Wire colour codes ----

test('the colour table is complete and its key rows are right', () => {
  const t = tool('wiring-colour-codes-table');
  assert.deepEqual(t.head, ['System or region', 'Phase 1', 'Phase 2', 'Phase 3', 'Neutral', 'Earth', 'Note']);
  assert.equal(t.head, COLOUR_HEAD);
  assert.ok(COLOUR_ROWS.length >= 10 && COLOUR_ROWS.length <= 14);
  assert.equal(new Set(COLOUR_ROWS.map((r) => r[0])).size, COLOUR_ROWS.length);
  for (const r of COLOUR_ROWS) {
    assert.equal(r.length, COLOUR_HEAD.length, r[0]);
    assert.ok(r.every((cell) => typeof cell === 'string' && cell.trim()), r[0]);
  }
  const by = (start) => COLOUR_ROWS.find((r) => r[0].startsWith(start)).slice(1, 6);
  assert.deepEqual(by('India'), ['Red', 'Yellow', 'Blue', 'Black', 'Green or green-yellow']);
  assert.deepEqual(by('IEC and EU, three-phase'), ['Brown', 'Black', 'Grey', 'Blue', 'Green-yellow']);
  assert.deepEqual(by('UK and EU, single-phase'), ['Brown (live)', '—', '—', 'Blue', 'Green-yellow']);
  assert.deepEqual(by('UK before 2004'), ['Red', 'Yellow', 'Blue', 'Black', 'Green-yellow']);
  assert.deepEqual(by('United States, 120/208'), ['Black', 'Red', 'Blue', 'White', 'Green or bare']);
  assert.deepEqual(by('United States, 277/480'), ['Brown', 'Orange', 'Yellow', 'Grey', 'Green or bare']);
  assert.deepEqual(by('Canada'), ['Red', 'Black', 'Blue', 'White or grey', 'Green or bare']);
  assert.deepEqual(by('Flexible cords and plug wiring, current'), ['Brown (live)', '—', '—', 'Blue', 'Green-yellow']);
  assert.deepEqual(by('Flexible cords and plug wiring, older'), ['Red (live)', '—', '—', 'Black', 'Green']);
  assert.deepEqual(by('DC power circuits, IEC'), ['Positive (L+): brown', 'Negative (L−): grey', '—', 'Mid-wire or earthed pole (M): blue', 'Green-yellow']);
  assert.deepEqual(by('DC, common practice'), ['Positive: red', 'Negative: black', '—', '—', 'Green-yellow or green']);
  assert.match(t.note, /old and new colours often coexist/i);
  assert.match(t.note, /switch off/i);
});
