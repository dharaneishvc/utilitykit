// Everyday planners. Logic lives in lib/everyday-more-b-*.js.

import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, S } from '../lib/inputs.js';
import { SQFT_PER_SQM, LAYOUTS, areaNeeded, capacityOf, planEvent } from '../lib/everyday-more-b-event.js';

export default [
  {
    id: 'event-space-seating-planner', name: 'Event space and seating planner', type: 'calc', group: 'Food and party planning',
    desc: 'Hall capacity or floor area needed by layout (theatre, classroom, banquet, cocktail), with round tables, chairs and buffet counters.',
    keywords: ['event space calculator', 'hall capacity calculator', 'how many guests fit in a hall', 'banquet hall seating', 'round tables for guests', 'wedding hall size', 'area per guest', 'seating plan calculator', 'theatre style seating', 'party hall capacity', 'shaadi hall kitna bada chahiye', 'tent area per person'],
    inputs: [
      S('dir', 'Calculate', [['need', 'Floor area needed for my guests'], ['fit', 'Guests that fit in my floor area']]),
      I('guests', 'Guests', 250, { min: 1, max: 20000, help: 'Used for the floor area needed and for the comfort check' }),
      N('area', 'Floor area of the hall', 4000, { gt: 0, max: 1e6, help: 'In the unit below. Used for the guests that fit and for the comfort check' }),
      S('unit', 'Area unit', [['sqft', 'sq ft'], ['sqm', 'sq m']]),
      S('layout', 'Layout', Object.entries(LAYOUTS).map(([id, l]) => [id, l.name]), 'banquet'),
      I('seats', 'Seats per round table', 10, { min: 4, max: 14 }),
      N('stage', 'Stage and dance floor', 8, { min: 0, max: 40, unit: '% of the floor' }),
      N('per', 'Area per guest (optional)', '', { optional: true, gt: 0, max: 1000, help: 'In the unit above. Leave blank for the usual allowance for the layout' }),
      I('buf', 'Guests per buffet counter', 75, { min: 20, max: 300 }),
      N('spare', 'Spare chairs', 5, { min: 0, max: 25, unit: '%' }),
    ],
    compute({ dir, guests, area, unit, layout, seats, stage, per, buf, spare }) {
      const sqm = unit === 'sqm';
      const k = sqm ? SQFT_PER_SQM : 1; // sq ft in one chosen unit
      const u = sqm ? 'sq m' : 'sq ft';
      const p = planEvent({ mode: dir, layout, guests, areaFt: area * k, perFt: per === null ? null : per * k, stagePct: stage, seats, perCounter: buf, sparePct: spare });
      const perU = p.per / k;
      if (dir === 'fit' && p.capacity < 1) fail(`${fmt(area)} ${u} is too small: even one guest needs ${fmt(round(perU, 2))} ${u} of usable floor`);
      const inUnit = (ft) => (sqm ? round(ft / k, 1) : round(ft));
      const inOther = (ft) => (sqm ? round(ft) : round(ft / SQFT_PER_SQM, 1));
      const own = (label, ft, hint) => ({ label, value: inUnit(ft), fmt: sqm ? 1 : 'int', unit: u, hint });
      const other = (label, ft) => ({ label: `Same ${label} in ${sqm ? 'sq ft' : 'sq m'}`, value: inOther(ft), fmt: sqm ? 'int' : 1, unit: sqm ? 'sq ft' : 'sq m' });
      const usable = 100 - stage;
      const needed = dir === 'need';
      return {
        rows: [
          needed
            ? own('Floor area needed', p.needFt, `${fmt(guests)} guests × ${fmt(round(perU, 2))} ${u} ÷ ${fmt(usable / 100)} usable floor`)
            : { label: 'Guests that fit', value: p.capacity, fmt: 'int', hint: `${fmt(area)} ${u} × ${fmt(usable)}% usable floor ÷ ${fmt(round(perU, 2))} ${u} per guest` },
          other(needed ? 'floor area needed' : 'floor area', p.floorFt),
          { label: 'Usable area per guest', value: round(perU, 2), unit: u, hint: per === null ? `Usual allowance for ${LAYOUTS[layout].name.toLowerCase()}` : 'Your own figure' },
          stage > 0 && own('Stage and dance floor', p.stageFt, `${fmt(stage)}% of the floor`),
          p.tables > 0 && { label: 'Round tables', value: p.tables, fmt: 'int', hint: `${seats} seats each` },
          p.chairs > 0 && { label: 'Chairs with spares', value: p.chairs, fmt: 'int', hint: `${fmt(p.count)} guests + ${fmt(spare)}% spare` },
          p.counters > 0 && { label: 'Buffet counters', value: p.counters, fmt: 'int', hint: `One per ${buf} guests` },
          { label: 'Comfort level', value: p.band, hint: `${fmt(area)} ${u} for ${fmt(guests)} guests gives ${fmt(round(p.availPer / k, 1))} ${u} each against ${fmt(round(perU, 1))} planned` },
        ],
        table: {
          caption: needed ? `Floor area needed for ${fmt(guests)} guests, by layout` : `Guests that fit in ${fmt(area)} ${u}, by layout`,
          head: ['Layout', `Area per guest (${u})`, needed ? `Floor area needed (${u})` : 'Guests that fit'],
          rows: Object.values(LAYOUTS).map((l) => [l.name, round(l.per / k, 2), needed ? inUnit(areaNeeded(guests, l.per, stage)) : capacityOf(area * k, l.per, stage)]),
        },
      };
    },
    formula: 'Floor area needed = guests × area per guest ÷ (1 − stage share)\nGuests that fit = floor(floor area × (1 − stage share) ÷ area per guest)\nRound tables = ⌈guests ÷ seats per table⌉; chairs = ⌈guests × (1 + spare share)⌉; buffet counters = ⌈guests ÷ guests per counter⌉\nPlanning allowance per guest (sq ft): theatre 7, classroom 15, banquet rounds 12, cocktail standing 7, dinner with buffet 14\nComfort level compares the floor you have with the floor planned: tight below 1×, comfortable up to 1.35×, spacious beyond that.\n1 sq m = 10.7639 sq ft',
    note: 'Rules of thumb only. Fire-safety and local building rules set the legal occupancy limit, so check them with the venue.',
  },
];
