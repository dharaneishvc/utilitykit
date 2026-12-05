import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { parseColor, rgbToHex, hexToRgb, rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb, rgbToCmyk, cmykToRgb, contrastRatio, palette } from '../../site/src/lib/creative-color.js';
import { parseNote, midiToFreq, freqToNote, transposeChord, transposeText, diatonicTriads, SCALES, bpmFromTaps } from '../../site/src/lib/creative-music.js';

const tools = await loadTools({ cats: ['creative'], strict: true });
const tool = (id) => tools.find((t) => t.id === id);
const rows = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return (r.out.rows ?? r.out).filter(Boolean);
};
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('colour conversions round-trip', () => {
  const c = { r: 51, g: 102, b: 204 };
  assert.equal(rgbToHex(c), '#3366cc');
  assert.deepEqual(hexToRgb('#36c'), c);
  const hsl = rgbToHsl(c);
  close(hsl.h, 220, 1e-9);
  close(hsl.s, 60, 1e-9);
  close(hsl.l, 50, 1e-9);
  assert.equal(rgbToHex(hslToRgb(rgbToHsl(c))), '#3366cc');
  assert.equal(rgbToHex(hsvToRgb(rgbToHsv(c))), '#3366cc');
  assert.equal(rgbToHex(cmykToRgb(rgbToCmyk(c))), '#3366cc');
  assert.deepEqual(rgbToCmyk({ r: 0, g: 0, b: 0 }), { c: 0, m: 0, y: 0, k: 100 });
  assert.equal(rgbToHex(parseColor('hsl(120, 100%, 25%)')), '#008000');
  assert.equal(rgbToHex(parseColor('cmyk(0, 100, 100, 0)')), '#ff0000');
  assert.equal(rgbToHex(parseColor('255, 136, 0')), '#ff8800');
  assert.throws(() => parseColor('not a colour'));
});

test('WCAG contrast', () => {
  close(contrastRatio(parseColor('#000'), parseColor('#fff')), 21, 1e-9);
  close(contrastRatio(parseColor('#767676'), parseColor('#fff')), 4.54, 0.01);
  const r = rows('wcag-contrast-checker', { fg: '#777777', bg: '#ffffff' });
  assert.equal(r[0].value, '4.47 : 1');
  assert.equal(r[1].value, 'Fail');
  assert.equal(r[2].value, 'Pass');
});

test('palettes', () => {
  assert.deepEqual(palette(parseColor('#ff0000'), 'complementary'), ['#ff0000', '#00ffff']);
  assert.deepEqual(palette(parseColor('#ff0000'), 'triadic'), ['#ff0000', '#00ff00', '#0000ff']);
  assert.equal(palette(parseColor('#ff0000'), 'tetradic').length, 4);
});

test('notes and frequencies (12-TET)', () => {
  assert.equal(parseNote('A4'), 69);
  assert.equal(parseNote('C4'), 60);
  assert.equal(parseNote('Bb3'), 58);
  assert.equal(parseNote('C♯5'), 73);
  assert.equal(parseNote('B#3'), 60);
  assert.equal(parseNote('Cb4'), 59);
  close(midiToFreq(60), 261.6256, 1e-4);
  close(midiToFreq(69, 432), 432, 1e-12);
  assert.deepEqual(freqToNote(440), { midi: 69, cents: 0 });
  close(freqToNote(445).cents, 19.56, 0.01);
  assert.throws(() => parseNote('H2'));
  assert.equal(rows('note-frequency', { mode: 'freq', f: '261.63' })[0].value, 'C4');
});

test('chord transposer', () => {
  assert.equal(transposeChord('D/F#', 2), 'E/G#');
  assert.equal(transposeChord('Bbm7', 2), 'Cm7');
  assert.equal(transposeChord('Bbm7', 1), 'Bm7');
  assert.equal(transposeChord('A', 1, 'flat'), 'Bb');
  assert.equal(transposeChord('Gmaj7', -12), 'Gmaj7');
  // A lyric line is untouched except for bracketed chords.
  assert.equal(transposeText('A day in the life', 2), 'A day in the life');
  assert.equal(transposeText('G  C  D7', 2), 'A  D  E7');
  assert.equal(transposeText('Amazing [G]grace', 2), 'Amazing [A]grace');
});

test('scales and diatonic chords', () => {
  const triads = diatonicTriads(0, SCALES.major[1], false).map((t) => t.chord);
  assert.deepEqual(triads, ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
  assert.equal(rows('scale-chord-finder', { root: '9', kind: 'minor' })[0].value, 'A – B – C – D – E – F – G');
  assert.equal(rows('scale-chord-finder', { root: '5', kind: 'major' })[0].value, 'F – G – A – Bb – C – D – E');
});

test('tap tempo and delay', () => {
  assert.equal(bpmFromTaps([0]), null);
  close(bpmFromTaps([0, 500, 1000, 1500]), 120, 1e-9);
  close(rows('bpm-delay-calculator', { bpm: '120' })[0].value, 500, 1e-9);
});

test('guitar fretboard', () => {
  const r = run(tool('guitar-fret-positions'), { mode: 'spacing', scale: '648', frets: '12' });
  close(r.out.rows[0].value, 324, 1e-9);
  close(r.out.table.rows[0][1], 36.37, 0.01);
});

test('photography', () => {
  const dof = rows('depth-of-field', { f: '50', n: '2.8', s: '3', sensor: 'ff' });
  close(dof[1].value, 2.729, 0.001);
  close(dof[5].value, 29.81, 0.01);
  assert.equal(rows('depth-of-field', { f: '50', n: '8', s: '20', sensor: 'ff' })[2].value, 'Infinity');
  assert.equal(run(tool('depth-of-field'), { f: '50', s: '0.01' }).ok, false);
  close(rows('exposure-value', { n: '1', t: '1', iso: '100' })[0].value, 0, 1e-12);
  close(rows('exposure-value', { n: '16', t: '1/100', iso: '100' })[0].value, Math.log2(25600), 1e-9);
  close(rows('exposure-value', { n: '8', t: '1/125', iso: '400' })[0].value, Math.log2(8000) - 2, 1e-9);
  assert.equal(rows('nd-filter', { t: '1/60', stops: '10' })[0].value, '17.0667 s');
  close(rows('crop-factor', { sensor: 'mft', f: '25' })[0].value, 2, 0.01);
  close(rows('field-of-view', { f: '50', sensor: 'ff' })[0].value, 39.6, 0.05);
  close(rows('astro-500-npf-rule', { f: '20', n: '2', sensor: 'ff', p: '4' })[1].value, 25, 1e-9);
});

test('print size and golden ratio', () => {
  assert.equal(rows('print-size-dpi', { mode: 'size', w: '6000', h: '4000', dpi: '300' })[0].value, '20 × 13.3333 in');
  assert.equal(rows('print-size-dpi', { mode: 'pixels', pw: '6', ph: '4', unit: 'in', dpi: '300' })[0].value, '1800 × 1200 px');
  close(rows('golden-ratio-layout', { w: '1000' })[0].value, 618.034, 1e-3);
});
