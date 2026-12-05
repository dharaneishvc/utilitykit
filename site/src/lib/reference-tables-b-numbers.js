// Number names chart: 1 to 100, then the round numbers up to a crore. English and Hindi words come from the same helpers as the
// number-to-words converter, so the chart and the converter cannot disagree. The new data is the Roman spelling of the Hindi words.

import { internationalWords, indianWords, hindiWords } from './numbers-words.js';

export const NUMBER_HEAD = ['Number', 'English word', 'Hindi word', 'Hindi (Roman)', 'Roman numeral', 'Ordinal'];

// The Hindi words for 0 to 99 in Roman letters, in the order of the Devanagari list behind hindiWords().
export const HINDI_ROMAN = ('shoonya ek do teen chaar paanch chhah saat aath nau das gyaarah baarah terah chaudah pandrah solah satrah athaarah unnees ' +
  'bees ikkees baaees teis chaubees pachchees chhabbees sattaaees atthaaees unatees tees ikatees battees taintees chauntees paintees chhattees saintees adatees unataalees ' +
  'chaalees ikataalees bayaalees taintaalees chavaalees paintaalees chhiyaalees saintaalees adataalees unachaas pachaas ikyaavan baavan tirapan chauvan pachapan chhappan sattaavan atthaavan unasath ' +
  'saath ikasath baasath tirasath chaunsath painsath chhiyaasath sadasath adasath unahattar sattar ikahattar bahattar tihattar chauhattar pachahattar chhihattar satahattar athahattar unyaasee ' +
  'assee ikyaasee bayaasee tiraasee chauraasee pachaasee chhiyaasee sattaasee atthaasee navaasee nabbe ikyaanabe baanabe tiraanabe chauraanabe pachaanabe chhiyaanabe sattaanabe atthaanabe ninyaanabe').split(' ');

const SCALE_ROMAN = { 'सौ': 'sau', 'हज़ार': 'hazaar', 'लाख': 'laakh', 'करोड़': 'karod' };
const ROMAN_OF = new Map([
  ...Array.from({ length: 100 }, (_, i) => [hindiWords(BigInt(i)), HINDI_ROMAN[i]]),
  ...Object.entries(SCALE_ROMAN),
]);

/** Roman spelling of a Hindi number name made by hindiWords(), word by word. */
export const hindiRoman = (devanagari) => devanagari.split(' ').map((w) => ROMAN_OF.get(w) ?? '?').join(' ');

const NUMERALS = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];

/** Roman numeral for 1 to 3999, or "—" where the standard letters run out. */
export function romanNumeral(n) {
  if (!(n >= 1 && n <= 3999)) return '—';
  let s = '';
  for (const [v, r] of NUMERALS) while (n >= v) { s += r; n -= v; }
  return s;
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(n) {
  const two = n % 100;
  const one = n % 10;
  return `${n}${two >= 11 && two <= 13 ? 'th' : one === 1 ? 'st' : one === 2 ? 'nd' : one === 3 ? 'rd' : 'th'}`;
}

// 1 to 100, then 200 to 900, a thousand, ten thousand, a lakh and a crore.
const SHOWN = [...Array.from({ length: 100 }, (_, i) => i + 1), 200, 300, 400, 500, 600, 700, 800, 900, 1000, 10000, 100000, 10000000];

export const NUMBER_ROWS = SHOWN.map((n) => {
  const big = BigInt(n);
  const hindi = hindiWords(big);
  return [n, n >= 100000 ? indianWords(big) : internationalWords(big), hindi, hindiRoman(hindi), romanNumeral(n), ordinal(n)];
});
