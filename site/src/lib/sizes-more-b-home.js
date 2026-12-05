// Mattress and bed sizes (India, US, UK, Australia) and typical furniture dimensions: static reference data.

import { round } from '../core/kit.js';

const CM_PER_IN = 2.54; // exact by definition
const SQIN_PER_SQFT = 144;

const INDIA_WIDTHS = [['Single', 36], ['Double', 48], ['Queen', 60], ['King', 72]];
const INDIA_LENGTHS = [72, 75, 78, 84];

// [region, name, width, length, unit the size is quoted in, note]
export const BEDS = [
  ...INDIA_WIDTHS.flatMap(([name, w]) => INDIA_LENGTHS.map((l) => ['India', name, w, l, 'in', ''])),
  ['US', 'Twin', 38, 75, 'in', 'Also called single; used in bunk beds'],
  ['US', 'Twin XL', 38, 80, 'in', 'Common in college dorms'],
  ['US', 'Full', 54, 75, 'in', 'Also called double'],
  ['US', 'Queen', 60, 80, 'in', ''],
  ['US', 'King', 76, 80, 'in', 'Same size as two Twin XL mattresses side by side'],
  ['US', 'California king', 72, 84, 'in', 'Narrower and longer than a King'],
  ['US', 'Crib', 27.5, 52, 'in', 'Full-size crib mattress'],
  ['UK', 'Small single', 75, 190, 'cm', '2 ft 6 in × 6 ft 3 in'],
  ['UK', 'Single', 90, 190, 'cm', '3 ft × 6 ft 3 in; also used in bunk beds'],
  ['UK', 'Small double', 120, 190, 'cm', '4 ft × 6 ft 3 in'],
  ['UK', 'Double', 135, 190, 'cm', '4 ft 6 in × 6 ft 3 in'],
  ['UK', 'King', 150, 200, 'cm', '5 ft × 6 ft 6 in'],
  ['UK', 'Super king', 180, 200, 'cm', '6 ft × 6 ft 6 in'],
  ['UK', 'Cot', 60, 120, 'cm', 'Standard cot mattress'],
  ['UK', 'Cot bed', 70, 140, 'cm', 'Converts to a toddler bed'],
  ['Australia', 'Single', 92, 188, 'cm', ''],
  ['Australia', 'Long single', 92, 203, 'cm', 'Extra length for tall sleepers'],
  ['Australia', 'King single', 107, 203, 'cm', 'Wider than a single'],
  ['Australia', 'Double', 138, 188, 'cm', ''],
  ['Australia', 'Queen', 153, 203, 'cm', ''],
  ['Australia', 'King', 183, 203, 'cm', ''],
];

const pair = (a, b) => `${a} × ${b}`;

/** Rows for the bed chart: both unit columns and the area come from the size as quoted (1 in = 2.54 cm exactly). */
export function bedRows() {
  return BEDS.map(([region, name, w, l, unit, note]) => {
    const inch = unit === 'in';
    const wIn = inch ? w : w / CM_PER_IN;
    const lIn = inch ? l : l / CM_PER_IN;
    return [
      region, name,
      inch ? pair(w, l) : pair(round(wIn, 1), round(lIn, 1)),
      inch ? pair(round(w * CM_PER_IN, 1), round(l * CM_PER_IN, 1)) : pair(w, l),
      round((wIn * lIn) / SQIN_PER_SQFT, 2),
      note,
    ];
  });
}

const BED_H = '450–600 (top of mattress)';
const NA = '—';

// [item, width (mm), depth (mm), height (mm), clearance or note]
export const FURNITURE = [
  ['Single bed', '900–1000', '1850–2100', BED_H, 'Depth is the head-to-foot length; exact mattress sizes are in the bed size chart'],
  ['Double bed', '1200–1400', '1850–2100', BED_H, ''],
  ['Queen bed', '1500–1650', '1850–2100', BED_H, ''],
  ['King bed', '1800–2000', '1850–2100', BED_H, ''],
  ['Bedside table', '400–600', '350–450', '450–650', 'Top about level with the mattress'],
  ['Dressing table', '900–1200', '400–500', '720–780', 'Stool seat 430–470 high'],
  ['Space beside a bed', NA, NA, NA, '600 minimum to walk and make the bed; 900 comfortable; 1500 turning space for a wheelchair'],
  ['Dining chair', '450–550', '450–600', '430–460 (seat)', 'Table top is 250–300 above the seat'],
  ['Study or office chair', NA, NA, '420–520 (adjustable seat)', ''],
  ['Armchair or single sofa', '750–900', '800–900', '400–450 (seat)', ''],
  ['Two-seat sofa', '1400–1700', '800–950', '400–450 (seat)', ''],
  ['Three-seat sofa', '1800–2200', '850–950', '400–450 (seat)', 'Overall height with the back about 750–900'],
  ['Coffee table', '900–1200', '500–700', '350–450', 'About level with or just below the sofa seat'],
  ['Gap between sofa and coffee table', NA, NA, NA, '400–450'],
  ['Dining table, 4 seats', '900–1200', '800–900', '720–760', 'Allow 600–650 of table edge per person'],
  ['Dining table, 6 seats', '1500–1800', '850–950', '720–760', ''],
  ['Dining table, 8 seats', '1800–2400', '900–1000', '720–760', ''],
  ['Space behind a dining chair', NA, NA, NA, '900 minimum from table edge to wall to pull out a chair; 1100–1200 to walk behind a seated diner'],
  ['Desk', '1200–1500', '600–750', '720–760', 'Compact desks start at about 1000 wide'],
  ['Wardrobe, hinged doors', '450–600 per leaf', '550–600', '2100–2400', 'Depth 600 is standard; 550 is the least that fits hangers'],
  ['Wardrobe, sliding doors', NA, '600–700', '2100–2400', 'The sliding track takes extra depth'],
  ['Long-hanging rail (gowns, coats, sarees)', NA, NA, '1700–1800 (rail above the floor)', 'Needs 1400–1600 clear below the rail'],
  ['Short-hanging rails (shirts, kurtas, trousers)', NA, NA, '1000–1200 (lower rail); 1800–2000 (upper rail)', 'Each rail needs about 800–1000 of hanging space'],
  ['Bookshelf', '600–900 per bay', '250–350', '1800–2100', 'Shelves 300–350 apart suit most books'],
  ['Kitchen base cabinet and counter', '300–900 per unit (600 typical)', '550–600', '850–900 (counter top)', 'Plinth 100–150; counter about 100–150 below elbow height'],
  ['Kitchen wall cabinet', '300–900 per unit', '300–350', '700–900 tall; bottom edge at 1350–1500', 'Bottom edge 450–600 above the counter'],
  ['Chimney (cooker hood)', '600–900', NA, '650–750 above the hob', 'Check the maker’s manual for the exact clearance'],
  ['Aisle between kitchen counters', NA, NA, NA, '1000 for one cook; 1200 for two cooks'],
  ['Main entrance door', '1000 (900–1200)', NA, '2100 (2100–2400)', ''],
  ['Room door (bedroom, living room)', '900 (800–900)', NA, '2100 (2000–2100)', ''],
  ['Bathroom or WC door', '700–800', NA, '2000–2100', ''],
  ['Door handle', NA, NA, '900–1050 above the floor', 'About 1000 is typical'],
  ['Window sill', NA, NA, '900–1000 above the floor', ''],
  ['Window (bedroom, living room)', '900–1800', NA, '1200–1500', 'Top of the window at about 2100, level with the door top'],
  ['Stair riser (step height)', NA, NA, '150–190', 'NBC India: 190 at most for residential; 150–175 is the comfortable range'],
  ['Stair tread (going)', NA, '250–300', NA, 'NBC India: 250 at least for residential'],
  ['Stair comfort rule', NA, NA, NA, '2 × riser + tread = 600–650'],
  ['Stair width', '1000–1200', NA, NA, 'About 1000 is the residential minimum (NBC India); wider helps when moving furniture'],
  ['Stair headroom', NA, NA, '2200 minimum', 'Measured straight up from the line of the stair nosings to the ceiling or beam'],
  ['Stair handrail', NA, NA, '900–1000 above the nosings', 'Keep gaps between balusters to 100 or less for children'],
  ['Washbasin (rim)', NA, NA, '800–900 above the floor', 'About 850 suits most adults'],
  ['WC seat', NA, NA, '400–480 above the floor', ''],
  ['Switchboard (switches)', NA, NA, '1200–1400 above the floor', 'Keep all switches in a room at one height'],
  ['Power sockets (general)', NA, NA, '300–450 above the floor', 'Raise to 900–1100 over desks and kitchen counters'],
  ['Main walkway or passage', NA, NA, NA, '900 minimum; 1200 or more for main routes and wheelchair use'],
];
