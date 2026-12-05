// Köppen–Geiger climate classification (Peel, Finlayson and McMahon 2007) and the de Martonne aridity index. Pure: no DOM access.
import { fail, mean, parseList, round, sum } from '../core/kit.js';

export const ZONES = { A: 'Tropical', B: 'Dry', C: 'Temperate', D: 'Continental (cold winter)', E: 'Polar' };

export const CLIMATES = {
  Af: 'Tropical rainforest', Am: 'Tropical monsoon', Aw: 'Tropical wet and dry (savanna)',
  BWh: 'Hot desert', BWk: 'Cold desert', BSh: 'Hot semi-arid (steppe)', BSk: 'Cold semi-arid (steppe)',
  Csa: 'Hot-summer Mediterranean', Csb: 'Warm-summer Mediterranean', Csc: 'Cold-summer Mediterranean',
  Cwa: 'Humid subtropical with dry winter', Cwb: 'Subtropical highland with dry winter', Cwc: 'Cold subtropical highland with dry winter',
  Cfa: 'Humid subtropical', Cfb: 'Temperate oceanic', Cfc: 'Subpolar oceanic',
  Dsa: 'Hot-summer continental with dry summer', Dsb: 'Warm-summer continental with dry summer', Dsc: 'Subarctic with dry summer', Dsd: 'Extremely cold subarctic with dry summer',
  Dwa: 'Hot-summer continental with dry winter', Dwb: 'Warm-summer continental with dry winter', Dwc: 'Subarctic with dry winter', Dwd: 'Extremely cold subarctic with dry winter',
  Dfa: 'Hot-summer humid continental', Dfb: 'Warm-summer humid continental', Dfc: 'Subarctic', Dfd: 'Extremely cold subarctic',
  ET: 'Tundra', EF: 'Ice cap (permanent frost)',
};

const MONTHS = Array.from({ length: 12 }, (_, i) => i);
const SUMMER = { north: [3, 4, 5, 6, 7, 8], south: [9, 10, 11, 0, 1, 2] };
const WORDS = {
  tropical: { f: 'rainforest, no dry season', m: 'monsoon, short dry season', w: 'savanna, dry season' },
  rain: { s: 'dry summer', w: 'dry winter', f: 'no dry season' },
  heat: { a: 'hot summer', b: 'warm summer', c: 'cold summer', d: 'very cold winter' },
};
const deg = (x) => `${round(x, 2)} °C`.replace('-', '−');
const mm = (x) => `${round(x, 2)} mm`;

/** Twelve monthly values (January to December) from a list, each within [min, max]. */
export function parseMonthly(text, label, min, max) {
  const xs = parseList(text, { label });
  if (xs.length !== 12) fail(`${label}: enter exactly 12 monthly values (January to December), not ${xs.length}`);
  if (xs.some((x) => x < min || x > max)) fail(`${label}: every month must be between ${min} and ${max}`);
  return xs;
}

/**
 * Köppen–Geiger type from 12 monthly mean temperatures (°C) and rainfall totals (mm).
 * `coldLimit` is the coldest-month temperature separating C from D (−3 °C in Köppen's original scheme, 0 °C in Peel et al.).
 * Returns { code, zone, steps: [[question, answer, detail]], stats }.
 */
export function classifyKoppen(temps, rain, { south = false, coldLimit = -3 } = {}) {
  const summer = SUMMER[south ? 'south' : 'north'];
  const winter = MONTHS.filter((i) => !summer.includes(i));
  const at = (xs, ids) => ids.map((i) => xs[i]);
  const mat = round(mean(temps), 9);
  const map = round(sum(rain), 9);
  const thot = Math.max(...temps);
  const tcold = Math.min(...temps);
  const warmMonths = temps.filter((t) => t >= 10).length;
  const summerRain = round(sum(at(rain, summer)), 9);
  const winterRain = round(map - summerRain, 9);
  const [summerWet, winterWet] = [Math.max(...at(rain, summer)), Math.max(...at(rain, winter))];
  const [summerDry, winterDry] = [Math.min(...at(rain, summer)), Math.min(...at(rain, winter))];
  const driest = Math.min(...rain);
  const winterHeavy = map > 0 && winterRain * 10 >= 7 * map;
  const summerHeavy = map > 0 && summerRain * 10 >= 7 * map;
  const pth = 2 * mat + (winterHeavy ? 0 : summerHeavy ? 28 : 14);
  const pthWhy = winterHeavy ? '2 × MAT: at least 70% of the rain falls in the winter half-year' : summerHeavy ? '2 × MAT + 28: at least 70% of the rain falls in the summer half-year' : '2 × MAT + 14: rain is spread through the year';
  const stats = { mat, map, thot, tcold, range: thot - tcold, summerShare: map > 0 ? (100 * summerRain) / map : 0, pth, dryLimit: 10 * pth, warmMonths, summerMonths: summer };
  const steps = [];
  const step = (...s) => steps.push(s);
  if (thot < 10) {
    step('Polar (E)?', 'Yes', `Hottest month ${deg(thot)} is below 10 °C; ${thot > 0 ? 'above 0 °C, so tundra (T)' : 'not above 0 °C, so permanent frost (F)'}`);
    return { code: thot > 0 ? 'ET' : 'EF', zone: 'E', steps, stats };
  }
  step('Polar (E)?', 'No', `Hottest month ${deg(thot)} is at least 10 °C`);
  if (map < 10 * pth) {
    const desert = map < 5 * pth;
    const hot = mat >= 18;
    step('Dry (B)?', 'Yes', `Annual rain ${mm(map)} is below 10 × Pth = ${mm(10 * pth)} (Pth = ${pthWhy}); ${desert ? 'below' : 'not below'} 5 × Pth = ${mm(5 * pth)}, so ${desert ? 'desert (W)' : 'steppe (S)'}; mean annual temperature ${deg(mat)} is ${hot ? 'at least' : 'below'} 18 °C, so ${hot ? 'hot (h)' : 'cold (k)'}`);
    return { code: `B${desert ? 'W' : 'S'}${hot ? 'h' : 'k'}`, zone: 'B', steps, stats };
  }
  step('Dry (B)?', 'No', `Annual rain ${mm(map)} is at least 10 × Pth = ${mm(10 * pth)} (Pth = ${pthWhy})`);
  if (tcold >= 18) {
    const monsoon = 100 - map / 25;
    const letter = driest >= 60 ? 'f' : driest >= monsoon ? 'm' : 'w';
    step('Tropical (A)?', 'Yes', `Coldest month ${deg(tcold)} is at least 18 °C`);
    step('Dry season', `${letter}: ${WORDS.tropical[letter]}`, `Driest month ${mm(driest)}: f needs at least 60 mm, m needs at least 100 − MAP/25 = ${mm(monsoon)}, otherwise w`);
    return { code: `A${letter}`, zone: 'A', steps, stats };
  }
  const zone = tcold > coldLimit ? 'C' : 'D';
  step('Tropical (A)?', 'No', `Coldest month ${deg(tcold)} is below 18 °C`);
  step('Temperate (C) or continental (D)?', `${zone}: ${ZONES[zone]}`, `Coldest month ${deg(tcold)} is ${zone === 'C' ? 'above' : 'at or below'} ${deg(coldLimit)}`);
  const rainLetter = summerDry < 40 && summerDry < winterWet / 3 ? 's' : winterDry < summerWet / 10 ? 'w' : 'f';
  step('Rainfall season', `${rainLetter}: ${WORDS.rain[rainLetter]}`, `Driest summer-half month ${mm(summerDry)} (s needs below 40 mm and below ${mm(winterWet / 3)}); driest winter-half month ${mm(winterDry)} (w needs below ${mm(summerWet / 10)})`);
  const heatLetter = thot >= 22 ? 'a' : warmMonths >= 4 ? 'b' : zone === 'D' && tcold < -38 ? 'd' : 'c';
  step('Summer warmth', `${heatLetter}: ${WORDS.heat[heatLetter]}`, `Hottest month ${deg(thot)} (a needs at least 22 °C); ${warmMonths} month${warmMonths === 1 ? '' : 's'} at or above 10 °C (b needs 4 or more)${zone === 'D' ? `; coldest month ${deg(tcold)} (d needs below −38 °C)` : ''}`);
  return { code: zone + rainLetter + heatLetter, zone, steps, stats };
}

/** de Martonne aridity index P/(T + 10), or null when the mean annual temperature is −10 °C or lower. */
export const deMartonne = (annualRain, meanTemp) => (meanTemp > -10 ? annualRain / (meanTemp + 10) : null);

// Lower limits of de Martonne's bands; texts differ slightly in how they place the limits.
const MARTONNE_BANDS = [[60, 'Perhumid'], [30, 'Humid'], [20, 'Sub-humid'], [10, 'Semi-arid (Mediterranean type)'], [5, 'Semi-desert'], [-Infinity, 'Desert (hyper-arid)']];
export const martonneBand = (index) => MARTONNE_BANDS.find(([low]) => index >= low)[1];
