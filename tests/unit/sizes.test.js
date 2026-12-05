import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { isoSize, ratioText } from '../../site/src/tools/sizes.js';
import { awgDiameter, parseAwg, parseDrill, decodeTyre } from '../../site/src/lib/sizes-hardware.js';

const tools = await loadTools({ cats: ['sizes'], strict: true });
const byId = Object.fromEntries(tools.map((t) => [t.id, t]));
const out = (id, raw) => {
  const r = run(byId[id], raw);
  assert.equal(r.ok, true, r.error);
  return Object.fromEntries(r.out.rows.map((x) => [x.label, x.value]));
};
const bad = (id, raw) => assert.equal(run(byId[id], raw).ok, false);
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('ISO paper series', () => {
  assert.deepEqual(isoSize('A', 4), [210, 297]);
  assert.deepEqual(isoSize('A', 0), [841, 1189]);
  assert.deepEqual(isoSize('A', 10), [26, 37]);
  assert.deepEqual(isoSize('B', 5), [176, 250]);
  assert.deepEqual(isoSize('C', 4), [229, 324]);
  assert.deepEqual(isoSize('C', 5), [162, 229]);
  const a4 = out('paper-size', { size: 'A4', dpi: '300' });
  assert.equal(a4['Pixels at 300 DPI'], '2480 × 3508 px');
  assert.equal(out('paper-size', { size: 'letter', orient: 'landscape' })['US Letter (mm)'], '279.4 × 215.9 mm');
});

test('photo, screen and aspect ratio', () => {
  const p = out('photo-print-size', { size: '4x6', dpi: '300', pw: '', ph: '' });
  assert.equal(p['Pixels needed at 300 DPI'], '1200 × 1800 px');
  assert.equal(out('photo-print-size', { size: '8x10', dpi: '300', pw: '1200', ph: '1500' })['Effective DPI of your image'], 150);
  const s = out('screen-size', { mode: 'diag', d: '27', rx: '3840', ry: '2160' });
  close(s['Pixel density'], 163.18, 0.01);
  const wh = out('screen-size', { mode: 'wh', unit: 'cm', w: '30', h: '40', rx: '1000', ry: '1000' });
  assert.equal(wh.Diagonal, '19.69 in (50 cm)');
  assert.equal(ratioText(1920, 1080), '16:9');
  assert.equal(ratioText(2.35, 1), '47:20');
  assert.equal(ratioText(Math.PI, 1), '3.1416:1');
  const a = out('aspect-ratio-calculator', { w: '1920', h: '1080', nw: '1280', nh: '' });
  assert.equal(a['Height for width 1280'], 720);
  assert.equal(out('aspect-ratio-calculator', { w: '4', h: '3', nw: '', nh: '600' })['Width for height 600'], 800);
});

test('shoe, clothing and bra sizes', () => {
  const s = out('shoe-size', { sys: 'uk', size: '8' });
  assert.equal(s['EU (Paris points)'], 42);
  assert.equal(s['US men'], 9);
  assert.equal(s['US women'], 10.5);
  assert.equal(out('shoe-size', { sys: 'eu', size: '42' })['UK (adult)'], 8);
  assert.equal(out('shoe-size', { sys: 'uk-kids', size: '10' })['UK (adult)'], '—');
  bad('shoe-size', { sys: 'eu', size: '0' });
  assert.equal(out('clothing-size', { cat: 'men-tops', m: '96' }).International, 'M');
  assert.equal(out('clothing-size', { cat: 'women', m: '89' })['UK / Australia'], 10);
  assert.equal(out('clothing-size', { cat: 'women', m: '89' })['EU / Germany'], 38);
  assert.equal(out('clothing-size', { cat: 'men-trousers', m: '32', unit: 'in' })['Waist size (W, inches)'], 32);
  assert.equal(out('clothing-size', { cat: 'kids', m: '115' })['EU size (height cm)'], 116);
  bad('clothing-size', { cat: 'women', m: '200' });
  const b = out('bra-size', { under: '75', bust: '89' });
  assert.equal(b['EU / International'], '75B');
  assert.equal(b.UK, '34B');
  assert.equal(out('bra-size', { under: '80', bust: '100' }).UK, '36DD');
  bad('bra-size', { under: '80', bust: '80' });
});

test('ring, hat, glove and watch sizes', () => {
  const r = out('ring-size', { sys: 'us', size: '7' });
  close(r['Inner diameter'], 17.3196);
  assert.equal(r['UK / Australia'], 'N½');
  close(out('ring-size', { sys: 'uk', size: 'N½' })['US / Canada'], 7, 0.25);
  assert.equal(out('ring-size', { sys: 'd', size: '17.32' })['US / Canada'], 7);
  bad('ring-size', { sys: 'uk', size: '7' });
  bad('ring-size', { sys: 'us', size: 'abc' });
  bad('ring-size', { sys: 'us', size: '40' });
  const h = out('hat-size', { c: '57' });
  assert.equal(h['US hat size'], '7 1/8');
  assert.equal(h['UK hat size'], '7');
  assert.equal(out('glove-size', { c: '8', unit: 'in' })['Glove size'], 8);
  assert.equal(out('watch-band-size', { wrist: '17', fit: '1.5', lug: '45' })['Strap length around the wrist (excluding case)'], 140);
});

test('sports gear', () => {
  close(out('bicycle-frame-size', { inseam: '80', type: 'road' })['Frame size'], 56);
  close(out('bicycle-frame-size', { inseam: '80', type: 'mtb' })['Frame size (inches)'], 18.08);
  assert.equal(out('ski-length', { h: '170', level: 'beginner' })['Recommended ski length'], '150–160 cm');
  assert.equal(out('snowboard-length', { h: '170', style: 'all' })['Middle of range'], 150);
});

test('wire gauges', () => {
  close(awgDiameter(10), 2.588, 0.001);
  close(awgDiameter(-3), 11.684, 0.001);
  assert.equal(parseAwg('4/0'), -3);
  assert.equal(parseAwg('000'), -2);
  assert.equal(parseAwg('41'), null);
  const w = out('wire-gauge', { sys: 'awg', v: '10' });
  close(w['Cross-section'], 5.26, 0.01);
  assert.equal(out('wire-gauge', { sys: 'mm2', v: '2.5' })['Nearest AWG'], '13');
  close(out('wire-gauge', { sys: 'swg', v: '7/0' })['Diameter'], 12.7);
  bad('wire-gauge', { sys: 'awg', v: '5/0' });
  bad('wire-gauge', { sys: 'mm', v: '-1' });
});

test('screws, drills, pipes, sheet metal, nails and grit', () => {
  const m = out('screw-bolt-size', { size: 'M10' });
  assert.equal(m['Tap drill (coarse)'], 8.5);
  assert.equal(m['Hex nut / bolt head (across flats)'], 16);
  assert.match(out('screw-bolt-size', { size: '1/2"' })['UNC (coarse)'], /^13 TPI/);
  assert.match(out('screw-bolt-size', { size: '1/2"' })['Hex head (across flats)'], /^3\/4"/);
  close(parseDrill('#29'), 0.136);
  close(parseDrill('F'), 0.257);
  close(parseDrill('3/8'), 0.375);
  close(parseDrill('6.5mm'), 6.5 / 25.4);
  assert.equal(parseDrill('#81'), null);
  assert.equal(out('drill-bit-size', { size: '#7' })['Nearest fractional drill'], '13/64" (0.2031")');
  bad('drill-bit-size', { size: 'hello' });
  const p = out('pipe-size', { nps: '2', sch: '40' });
  assert.equal(p['Inside diameter'], '52.5 mm (2.067")');
  close(out('sheet-metal-gauge', { mat: 'steel', g: '16' }).Thickness, 1.519, 0.001);
  close(out('sheet-metal-gauge', { mat: 'aluminium', g: '10' }).Thickness, 2.588, 0.001);
  bad('sheet-metal-gauge', { mat: 'galvanized', g: '3' });
  assert.equal(out('nail-size', { d: '16d' }).Length, '3.5" (88.9 mm)');
  assert.equal(out('sandpaper-grit', { sys: 'fepa', grit: '400' })['CAMI equivalent'], '320');
  assert.equal(out('sandpaper-grit', { sys: 'cami', grit: '125' })['Nearest standard grade'], '120');
});

test('tyre size decoder', () => {
  const t = decodeTyre('205/55 R16 91V');
  close(t.dia, 631.9, 0.01);
  assert.equal(t.loadKg, 615);
  assert.equal(t.speedKmh, 240);
  assert.equal(decodeTyre('P225/45ZR17 94(Y)').speedParen, true);
  assert.equal(decodeTyre('31x10.50R15'), null);
  const r = out('tyre-size-decoder', { code: '185/65R15 88H' });
  assert.equal(r['Load index'], '88 — 560 kg per tyre');
  assert.equal(r['Speed rating'], 'H — up to 210 km/h (130 mph)');
  bad('tyre-size-decoder', { code: '' });
});
