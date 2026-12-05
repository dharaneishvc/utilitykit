import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { convert } from '../../site/src/core/units.js';
import { buildIndex, conversionAnswer } from '../../site/src/core/search.js';
import { autoAliases, pluralPhrase } from '../../site/src/lib/units-helpers.js';

const tools = await loadTools({ cats: ['units'], strict: true });
const byId = Object.fromEntries(tools.map((t) => [t.id, t]));
const close = (a, b, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const cv = (id, x, from, to) => convert(byId[id], x, from, to);

test('legal and exact definitions', () => {
  close(cv('length-converter', 5, 'ft', 'cm'), 152.4);
  close(cv('length-converter', 1, 'mi', 'km'), 1.609344);
  close(cv('weight-converter', 1, 'lb', 'kg'), 0.45359237);
  close(cv('weight-converter', 1, 'tola', 'g'), 11.6638038);
  close(cv('volume-converter', 1, 'gal', 'L'), 3.785411784);
  close(cv('energy-converter', 1, 'cal', 'J'), 4.184);
  close(cv('area-converter', 1, 'ac', 'ft²'), 43560);
  close(cv('area-converter', 1, 'guntha', 'm²'), 101.17141056);
  close(cv('data-storage-converter', 1, 'kB', 'KiB'), 0.9765625);
});

test('factors of the most-used converters match their exact definitions', () => {
  // Independent reference values in SI base units (NIST/BIPM/ISO). A wrong factor still round-trips, so check it directly.
  const LB = 0.45359237, IN = 0.0254, FT = 0.3048, GAL = 0.003785411784, UKGAL = 0.00454609, G0 = 9.80665, BTU = 1055.05585262, E = 1.602176634e-19;
  const LBF = LB * G0;
  const table = {
    'length-converter': { m: 1, km: 1e3, cm: 0.01, mm: 1e-3, '\u00b5m': 1e-6, nm: 1e-9, '\u00c5': 1e-10, in: IN, ft: FT, yd: 0.9144, mi: 1609.344, nmi: 1852, mil: 2.54e-5, hand: 0.1016, ch: 20.1168, fur: 201.168, lea: 4828.032, ftm: 1.8288, 'ft-us': 1200 / 3937, au: 149597870700, ly: 9460730472580800, pc: (648000 / Math.PI) * 149597870700 },
    'weight-converter': { kg: 1, t: 1e3, q: 100, g: 1e-3, mg: 1e-6, ct: 2e-4, lb: LB, oz: LB / 16, gr: 6.479891e-5, st: 14 * LB, LT: 2240 * LB, ozt: 0.0311034768, lbt: 0.3732417216 },
    'volume-converter': { L: 1, mL: 1e-3, gal: GAL * 1e3, qt: GAL * 250, pt: GAL * 125, cup: GAL * 62.5, floz: GAL * 1e3 / 128, tbsp: GAL * 1e3 / 256, tsp: GAL * 1e3 / 768, impgal: UKGAL * 1e3, impqt: UKGAL * 250, imppt: UKGAL * 125, impfloz: UKGAL * 1e3 / 160, bbl: 42 * GAL * 1e3 },
    'area-converter': { ha: 1, a: 0.01, ac: 4046.8564224 / 1e4, rood: 1011.7141056 / 1e4, guntha: 101.17141056 / 1e4, cent: 40.468564224 / 1e4 },
    'time-unit-converter': { s: 1, ms: 1e-3, min: 60, h: 3600, d: 86400, wk: 604800, fortnight: 1209600, 'yr-j': 31557600, 'yr-365': 31536000, ghati: 1440 },
    'speed-converter': { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 1852 / 3600, 'ft/s': FT, c: 299792458 },
    'pressure-converter': { Pa: 1, hPa: 100, kPa: 1e3, MPa: 1e6, bar: 1e5, atm: 101325, at: G0 * 1e4, Torr: 101325 / 760, psi: LBF / (IN * IN), mmHg: [133.322387415, 1e-9] },
    'energy-converter': { J: 1, kJ: 1e3, Wh: 3600, kWh: 3.6e6, cal: 4.184, kcal: 4184, 'cal-IT': 4.1868, BTU, eV: E, erg: 1e-7, 'ft\u00b7lbf': LBF * FT, 'hp\u00b7h': 550 * LBF * FT * 3600 },
    'power-converter': { W: 1, kW: 1e3, hp: 550 * LBF * FT, PS: 735.49875, 'BTU/h': BTU / 3600, TR: 12000 * BTU / 3600 },
    'force-converter': { N: 1, kN: 1e3, dyn: 1e-5, kgf: G0, lbf: LBF, kip: 1000 * LBF, ozf: LBF / 16 },
    'data-storage-converter': { B: 1, bit: 1 / 8, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4, kbit: 125, Mibit: 2 ** 17 },
  };
  for (const [id, scale] of Object.entries(table)) {
    const [[baseId, baseValue]] = Object.entries(scale);
    for (const [unit, spec] of Object.entries(scale)) {
      const [value, tol = 1e-9] = [].concat(spec);
      const want = value / baseValue;
      const got = cv(id, 1, unit, baseId);
      assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${id}: 1 ${unit} = ${got} ${baseId}, expected ${want}`);
    }
  }
});

test('affine and inverse scales', () => {
  close(cv('temperature-converter', 100, 'f', 'c'), 37.77777777777778);
  close(cv('temperature-converter', -40, 'c', 'f'), -40);
  close(cv('temperature-interval-converter', 10, 'k', 'f'), 18);
  close(cv('fuel-consumption-converter', 15, 'km/L', 'L/100km'), 100 / 15);
  close(cv('oven-temperature-converter', 350, 'f', 'gas'), 4);
  close(cv('oven-temperature-converter', 1, 'gas', 'f'), 275);
  close(cv('oven-temperature-converter', 0.5, 'gas', 'f'), 250);
  close(cv('oven-temperature-converter', 160, 'fan', 'c'), 180);
  close(cv('yarn-count-converter', 40, 'Ne', 'tex'), 14.7635, 1e-4);
  close(cv('yarn-count-converter', 9, 'den', 'tex'), 1);
  close(cv('photon-energy-converter', 1239.84198, 'nm', 'eV'), 1, 1e-8);
  close(cv('frequency-wavelength-converter', 100, 'MHz', 'm'), 2.99792458);
  close(cv('sound-level-converter', 94, 'dB', 'Pa'), 1.0024, 1e-4);
  close(cv('voltage-converter', 0, 'dBu', 'V'), Math.sqrt(0.6));
});

test('domain conversions', () => {
  close(cv('typography-converter', 16, 'px', 'pt'), 12);
  close(cv('typography-converter', 1, 'pc', 'pt'), 12);
  close(cv('board-feet-converter', 12, 'BF', 'ft³'), 1);
  close(cv('cooking-volume-converter', 1, 'cup', 'tbsp'), 16);
  close(cv('fabric-gsm-converter', 1, 'oz/yd²', 'gsm'), 33.905747, 1e-6);
  close(cv('indian-weight-converter', 1, 'tola', 'ratti'), 96);
  close(cv('indian-weight-converter', 1, 'maund', 'kg'), 37.32417216);
  close(cv('indian-land-converter', 1, 'acre', 'ha'), 0.40468564224);
  close(cv('indian-land-converter', 1, 'acre', 'cent'), 100);
  close(cv('indian-land-converter', 1, 'guntha', 'gaj'), 121);
  close(cv('magnetic-flux-density-converter', 1, 'T', 'G'), 1e4);
  close(cv('radioactivity-converter', 1, 'Ci', 'GBq'), 37);
  close(cv('equivalent-dose-converter', 1, 'rem', 'mSv'), 10);
  close(cv('electric-charge-converter', 1000, 'mAh', 'C'), 3600);
  close(cv('image-resolution-converter', 300, 'dpi', 'dpcm'), 118.11023622047244);
  close(cv('illuminance-converter', 1, 'fc', 'lx'), 10.763910416709722);
  close(cv('angle-unit-converter', 1, 'rad', 'π rad'), 1 / Math.PI);
  close(cv('torque-converter', 1, 'tf·m', 'N·m'), 9806.65, 1e-5);
  close(cv('momentum-converter', 1, 'kgf·s', 'kg·m/s'), 9.80665, 1e-5);
  close(cv('momentum-converter', 1, 'lbf·s', 'kg·m/s'), 4.4482216152605, 1e-9);
  close(cv('momentum-converter', 1, 'dyn·s', 'kg·m/s'), 1e-5);
});

test('search answers for common queries', () => {
  const index = buildIndex(tools);
  const cases = [
    ['5 ft to cm', 152.4],
    ['100 f to c', 37.77777777777778],
    ['1 acre to sq ft', 43560],
    ['1 tola to grams', 11.6638038],
    ['1 kb to kib', 0.9765625],
    ['2 litres to gallons', 2 / 3.785411784],
    ['1 hectare to acres', 1 / 0.40468564224],
    ['16 px to pt', 12],
  ];
  for (const [q, y] of cases) {
    const a = conversionAnswer(index, q);
    assert.ok(a, `no answer for "${q}"`);
    close(a.y, y);
  }
});

test('cups to grams', () => {
  const t = byId['cups-to-grams'];
  const r = run(t, { ing: 'water', amt: '1', unit: 'cup' });
  assert.equal(r.ok, true);
  close(r.out.rows[0].value, 236.5882365);
  const stick = run(t, { ing: 'butter', amt: '1', unit: 'butter-stick' });
  assert.equal(stick.ok, true);
  close(stick.out.rows[0].value, 113.4);
  const flour = run(t, { ing: 'maida', amt: '2', unit: 'tbsp' });
  close(flour.out.rows[0].value, 2 * 14.78676478125 * 0.53);
  const back = run(t, { ing: 'sugar', amt: '200', unit: 'g' });
  close(back.out.rows[1].value, 200 / 0.85 / 236.5882365);
  assert.equal(run(t, { ing: 'sugar', amt: '-1', unit: 'g' }).ok, false);
});

test('alias helpers', () => {
  assert.equal(pluralPhrase('square foot per hour'), 'square feet per hour');
  const a = autoAliases('µm', 'Micrometre');
  for (const x of ['um', 'μm', 'micrometre', 'micrometer', 'micrometres', 'micrometers']) assert.ok(a.includes(x), x);
});
