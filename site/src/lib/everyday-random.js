// Randomness and password helpers. All randomness comes from crypto.getRandomValues (CSPRNG) with
// rejection sampling, so every choice is exactly uniform (no modulo bias).

const buf = new Uint32Array(64);
let pos = buf.length;
function u32() {
  if (pos >= buf.length) { globalThis.crypto.getRandomValues(buf); pos = 0; }
  return buf[pos++];
}

/** Uniform integer in [0, n). */
export function randomInt(n) {
  if (!(n >= 1) || n > 2 ** 32) throw new RangeError('randomInt: n must be 1 … 2^32');
  if (n === 1) return 0;
  const limit = 2 ** 32 - (2 ** 32 % n);
  for (;;) {
    const x = u32();
    if (x < limit) return x % n;
  }
}
export const pick = (arr) => arr[randomInt(arr.length)];

export const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/~',
};
export const AMBIGUOUS = 'Il1O0o';

/** log2 of a positive BigInt. */
export function log2Big(b) {
  const bits = b.toString(2);
  const head = Number.parseInt(bits.slice(0, 53), 2);
  return Math.log2(head) + Math.max(0, bits.length - 53);
}

/** Character sets in use after removing ambiguous characters if requested. */
export function charsets({ lower = true, upper = true, digits = true, symbols = true, noAmbiguous = false }) {
  const use = { lower, upper, digits, symbols };
  return Object.keys(SETS).filter((k) => use[k]).map((k) => (noAmbiguous ? [...SETS[k]].filter((c) => !AMBIGUOUS.includes(c)).join('') : SETS[k]));
}

/** Exact entropy (bits) of a uniformly random password of `length` that must contain ≥1 char from each set. */
export function passwordEntropy(sets, length, requireEach) {
  const pool = sets.reduce((a, s) => a + s.length, 0);
  if (!requireEach) return length * Math.log2(pool);
  // Inclusion–exclusion over the sets that are missing.
  let count = 0n;
  for (let mask = 0; mask < 1 << sets.length; mask++) {
    let missing = 0;
    let k = 0;
    for (let i = 0; i < sets.length; i++) if (mask & (1 << i)) { missing += sets[i].length; k++; }
    const term = BigInt(pool - missing) ** BigInt(length);
    count += k % 2 ? -term : term;
  }
  return count > 0n ? log2Big(count) : 0;
}

/** Random password; with requireEach, whole passwords are redrawn until every set appears (keeps it uniform). */
export function generatePassword(sets, length, requireEach = true) {
  const pool = sets.join('');
  for (;;) {
    let s = '';
    for (let i = 0; i < length; i++) s += pool[randomInt(pool.length)];
    if (!requireEach || sets.every((set) => [...s].some((c) => set.includes(c)))) return s;
  }
}

// Short, common, easy-to-spell English words (no duplicates; checked in tests). Entropy uses the real length.
export const WORDS = (
  'able acid acre actor adult advice aerial afraid agent agree ahead aim air alarm album alert alley alpha amber ample '
  + 'angle animal ankle answer apple april apron arch arena arm army arrow art ash aunt autumn award axis baby bacon '
  + 'badge bagel bakery ball bamboo banana band bank barn basil basket bath beach beam bean bear beauty bed bee beetle '
  + 'bell belt bench berry bike bird biscuit blade blanket blaze blend blink block bloom blue board boat body bolt bone '
  + 'bonus book boot border bottle bounce bowl box brain branch brass bread breeze brick bride bridge brook broom brush '
  + 'bubble bucket buddy budget buffalo bulb bundle bunny burger butter button cabin cable cactus cage cake camel camera '
  + 'camp canal candle candy canoe canvas canyon cape captain car card cargo carpet carrot cart castle cat cattle cave '
  + 'cedar celery cell cement cereal chain chair chalk champ chapter charm chart cheese chef cherry chess chest chick '
  + 'chief chili chip chorus cider cinema circle circus city clam clay clever cliff climb clock cloud clover club coach '
  + 'coast coat cobra cocoa coconut code coffee coin collar colony comet comic coral cork corn cotton couch country '
  + 'cousin cover cowboy crab cradle craft crane crater crayon cream credit creek crew cricket crisp crop crowd crown '
  + 'cruise crumb crystal cube cup curry curtain cushion cycle daisy dance dawn deer delta denim desert desk detail dial '
  + 'diary diesel dinner disco dish diver dock doctor dog doll dolphin domain donkey door dove dragon drama drawer dream '
  + 'dress drift drill drum duck dune dust eagle earth easel echo eclipse edge eel egg elbow elder elephant elm ember '
  + 'empire engine envoy era escape essay ethics event exam exit fabric face factor fairy falcon family fan farm feast '
  + 'feather fence ferry festival fiber fiddle field fig film finger fire fish flag flame flash fleet flock flower flute '
  + 'foam focus fog folk forest fork fossil fox frame fridge frog frost fruit fudge galaxy garage garden garlic gate gecko '
  + 'gem ginger giraffe glass globe glove glue goat gold golf goose gorilla grain grape graph grass gravel gravy grid '
  + 'grill guitar gulf habit hammer hamster hand harbor harp hat hawk hazel heart helmet herb hero hill hinge hippo hobby '
  + 'honey hook horizon horn horse hotel house humor hut ice icon idea igloo image inch index ink insect island ivory '
  + 'jacket jaguar jam jar jazz jeans jelly jet jewel jigsaw jockey joke journey judge juice jungle kayak kettle key '
  + 'kidney king kiosk kite kitten kiwi knee knife koala label ladder lagoon lake lamb lamp lane laptop lava lawn layer '
  + 'leaf legend lemon lens leopard letter lettuce level library lily lime linen lion liquid lizard llama lobster lock '
  + 'locust lodge logic lotus lunar lunch lyric magnet maize mango manor map maple marble market mask meadow medal melon '
  + 'memory menu metal meteor mile milk mill mint mirror mission mobile model monkey moon moose morning mosaic moss motor '
  + 'mountain mouse movie mud muffin mule museum music mustard myth nail napkin nation nature navy nectar needle nest '
  + 'net nickel night noodle north notebook novel nugget number nurse nut oak oasis ocean octopus office olive omelet '
  + 'onion opera orange orbit orchid otter oven owl oyster paddle page paint palace palm panda panel paper parade parrot '
  + 'party pasta pastry path peach peanut pear pebble pencil penguin pepper piano picnic pigeon pillow pilot pine pipe '
  + 'pirate pizza planet plant plate plaza plum pocket poem polar pond pony poppy portal potato pottery powder prism '
  + 'puffin pulse pumpkin puppet puzzle pyramid quartz queen quest quilt rabbit radar radio radish raft rain rainbow '
  + 'raisin ranch raven razor reef relay rhino ribbon rice riddle ridge ring river road robin robot rocket rodeo roof '
  + 'rope rose rover ruby rug ruler saddle safari sail salad salmon salt sand sandal satin sauce scarf school scooter '
  + 'season secret seed shadow shark sheep shelf shell shield ship shirt shoe shore shrimp signal silk silver singer '
  + 'siren sketch skate ski sky sled slipper smile snail snake snow soap soccer sock sofa soil solar soup spark sparrow '
  + 'spice spider spinach sponge spoon spring sprout square squid stable stadium stage stamp star statue steam stem '
  + 'stone storm story stove straw stream street sugar suit summer summit sun sunset swan sweater swing sword syrup '
  + 'table tablet taco tail talent tango tank tea teacher temple tennis tent thread throne thunder ticket tiger timber '
  + 'toast tomato tongue tool topaz torch tortoise tower toy track tractor trail train treasure tree trophy truck '
  + 'trumpet tulip tuna tunnel turkey turtle tutor twig umbrella uncle unicorn valley vanilla vase velvet violin '
  + 'visitor volcano voyage waffle wagon walnut walrus wand water wave wax whale wheat wheel whistle willow window wing '
  + 'winter wizard wolf wood wool world yacht yak yard yarn yoga yogurt zebra zero zipper zone'
).split(' ');

export function generatePassphrase({ words = 5, sep = '-', capitalize = false, digit = false }) {
  const list = Array.from({ length: words }, () => pick(WORDS));
  const out = capitalize ? list.map((w) => w[0].toUpperCase() + w.slice(1)) : list;
  if (digit) { const i = randomInt(words); out[i] += String(randomInt(10)); }
  return out.join(sep);
}
export const passphraseEntropy = (words, digit) => words * Math.log2(WORDS.length) + (digit ? Math.log2(10 * words) : 0);

// ---- strength estimate ----------------------------------------------------------------------
const COMMON = new Set(('password passw0rd p@ssword p@ssw0rd 123456 1234567 12345678 123456789 1234567890 12345 1234 111111 000000 '
  + '123123 654321 666666 121212 112233 qwerty qwertyuiop asdfgh asdfghjkl zxcvbnm abc123 iloveyou admin administrator '
  + 'welcome letmein monkey dragon football cricket baseball sunshine princess master shadow superman batman michael '
  + 'india india123 bharat hello hello123 secret login guest changeme trustno1 starwars whatever freedom computer '
  + 'internet killer charlie jordan pokemon naruto samsung google apple pass test test123 default root toor love '
  + 'lovely sachin ganesh krishna sairam omsairam').split(' '));
const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc'];

export function poolSize(pw) {
  let n = 0;
  if (/[a-z]/.test(pw)) n += 26;
  if (/[A-Z]/.test(pw)) n += 26;
  if (/\d/.test(pw)) n += 10;
  if (/[\x20-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(pw)) n += 33;
  if (/[^\x20-\x7e]/.test(pw)) n += 100;
  return n;
}

/** Rough entropy estimate (bits) with penalties for common passwords, repeats, sequences and years. */
export function estimateStrength(pw) {
  const chars = [...pw];
  const pool = poolSize(pw);
  const warnings = [];
  const lower = pw.toLowerCase();
  const stem = lower.replace(/[\d\W_]+$/u, '');
  if (COMMON.has(lower) || COMMON.has(stem)) {
    warnings.push('This is one of the most common passwords');
    const bits = Math.log2(COMMON.size) + (lower === stem ? 0 : Math.log2(1 + 10 ** Math.min(4, lower.length - stem.length)));
    return { pool, bits, raw: chars.length * Math.log2(pool || 1), warnings };
  }
  let eff = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i].toLowerCase();
    const p = chars[i - 1]?.toLowerCase();
    if (i > 0 && c === p) { eff += 0.15; continue; }
    if (i > 0 && ROWS.some((r) => r.includes(p + c) || r.includes(c + p))) { eff += 0.3; continue; }
    eff += 1;
  }
  if (/(.)\1{2,}/u.test(pw)) warnings.push('Repeated characters (aaa) add little');
  if (ROWS.some((r) => { for (let i = 0; i + 4 <= r.length; i++) { const s = r.slice(i, i + 4); if (lower.includes(s) || lower.includes([...s].reverse().join(''))) return true; } return false; })) {
    warnings.push('Keyboard or alphabet sequences (abcd, 1234, qwerty) are guessed early');
  }
  if (/(19|20)\d\d/.test(pw)) { warnings.push('Years and dates are easy to guess'); eff -= 2; }
  if (chars.length < 8) warnings.push('Shorter than 8 characters');
  if (pool && pool <= 26 && chars.length < 16) warnings.push('Uses only one type of character');
  const bits = Math.max(0, eff) * Math.log2(pool || 1);
  return { pool, bits, raw: chars.length * Math.log2(pool || 1), warnings };
}

export function strengthLabel(bits) {
  if (bits < 28) return 'Very weak';
  if (bits < 36) return 'Weak';
  if (bits < 60) return 'Fair';
  if (bits < 80) return 'Strong';
  return 'Very strong';
}

/** Human duration for `seconds` (average time = half the search space). */
export function humanDuration(seconds) {
  if (!(seconds >= 1)) return 'less than a second';
  const units = [['year', 31557600], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  for (const [name, s] of units) {
    if (seconds >= s) {
      const n = seconds / s;
      if (name === 'year' && n >= 1e9) return n >= 1e15 ? 'far longer than the age of the universe' : `${Math.round(n / 1e9)} billion years`;
      if (name === 'year' && n >= 1e6) return `${Math.round(n / 1e6)} million years`;
      if (name === 'year' && n >= 1000) return `${Math.round(n / 1000)} thousand years`;
      const r = Math.round(n);
      return `${r} ${name}${r === 1 ? '' : 's'}`;
    }
  }
  return 'less than a second';
}

/** Parse wheel options: one per line (or comma-separated on a single line), trimmed, max 100. */
export function parseOptions(text) {
  const raw = String(text);
  const parts = (raw.includes('\n') ? raw.split(/\r?\n/) : raw.split(',')).map((s) => s.trim()).filter(Boolean);
  return parts.slice(0, 100).map((s) => s.slice(0, 80));
}
