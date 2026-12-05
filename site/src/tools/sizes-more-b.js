// Size charts for the home (beds and furniture) and for knitting and crochet. Data lives in lib/sizes-more-b-*.js.

import { bedRows, FURNITURE } from '../lib/sizes-more-b-home.js';
import { craftRows } from '../lib/sizes-more-b-crafts.js';

export default [
  {
    id: 'mattress-bed-size-chart', name: 'Mattress and bed size chart', type: 'table', group: 'Home and furniture',
    desc: 'Mattress and bed sizes in inches and cm for India, UK, US and Australia: single, double, queen, king, plus cot sizes.',
    keywords: ['mattress size chart', 'bed size in feet', 'single double queen king size bed', 'king size bed size in cm', 'queen size mattress size india', 'bedsheet size chart', 'uk king size bed', 'us twin full size', 'cot mattress size', 'bed dimensions', 'palang ka size', 'gadda size'],
    head: ['Region', 'Name', 'Size (in)', 'Size (cm)', 'Area (sq ft)', 'Note'],
    rows: bedRows,
    fmt: ['num', 'num', 'num', 'num', 2],
    formula: 'Size (cm) = size (in) × 2.54 (exact)\nArea (sq ft) = width (in) × length (in) ÷ 144\nUK and Australian sizes are quoted in cm, so their inch sizes and areas are converted from cm.',
    note: 'Sizes are width × length. Indian shops often quote length × width, so a 72 × 78 in king is listed as 78 × 72. Makers vary by about 1–2 inches, so confirm the exact size on the product. Sheets and covers must allow for the mattress thickness and a tuck-in on each side.',
  },
  {
    id: 'furniture-and-fixture-dimensions-table', name: 'Standard furniture and fixture dimensions', type: 'table', group: 'Home and furniture',
    desc: 'Typical sizes and clearances for beds, tables, chairs, sofas, wardrobes, kitchen counters, doors, windows, stairs and switch heights.',
    keywords: ['standard furniture dimensions', 'dining table height', 'kitchen counter height', 'wardrobe depth', 'door standard size india', 'window sill height', 'sofa seat height', 'desk height', 'bed height', 'switchboard height from floor', 'stair riser tread', 'furniture ka standard size'],
    head: ['Item', 'Width (mm)', 'Depth (mm)', 'Height (mm)', 'Clearance or note'],
    rows: FURNITURE,
    note: 'Typical ranges for planning, not rules. Building codes, the product itself and your own body measurements decide the final design, and stairs, railings and doors must meet the local building rules. Depth is the front-to-back size (head-to-foot for beds). Based on Neufert, Architects’ Data, the National Building Code of India for stairs, and common carpentry and modular-kitchen practice.',
  },
  {
    id: 'knitting-needle-hook-size-chart', name: 'Knitting needle and crochet hook size chart', type: 'table', group: 'Sewing and crafts',
    desc: 'Knitting needle and crochet hook sizes in mm, US and UK or Indian numbers, with yarn weights and matching needle sizes.',
    keywords: ['knitting needle size chart', 'needle size conversion', 'us to mm needle size', 'uk needle size chart', 'indian needle number', 'crochet hook size chart', 'crochet hook mm to us', 'yarn weight chart', 'dk worsted needle size', 'salai ka number', 'needle number to mm', 'wool needle size'],
    head: ['Type', 'Size (mm)', 'US size', 'UK or Indian (old) number', 'Note'],
    rows: craftRows,
    formula: 'Yarn weight rows give the recommended needle range (mm, US size, old UK or Indian number), the knit gauge in stocking stitch and the matching crochet hook range.\nThe old UK numbers, still used by Indian wool shops (number 8 = 4 mm, number 10 = 3.25 mm), follow the British wire gauge: the higher the number, the thinner the needle.',
    note: 'Charts differ slightly between makers, so go by the mm size when buying. US sizes and yarn weights follow the Craft Yarn Council standards. Old numbers for crochet hooks vary between makers, so they are not listed.',
  },
];
