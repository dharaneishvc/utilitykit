// Hotel room KPIs for business tools: occupancy, ADR, RevPAR and related measures. Pure.

import { fail } from '../core/kit.js';

/**
 * Room-division KPIs for a period. Optional figures (null) give null measures. The competitor RevPAR is the typed one,
 * else competitor occupancy × competitor ADR. Break-even occupancy is null when the ADR does not cover the variable cost of a room.
 */
export function hotelKpis({ rooms, days, sold, revenue, total, gop, guests, cocc, cadr, crevpar, fixed, varc, rack }) {
  const available = rooms * days;
  if (sold > available) fail(`Room nights sold (${sold}) cannot be more than the room nights available (${rooms} rooms × ${days} days = ${available})`);
  if (guests != null && guests < sold) fail('Guest nights cannot be fewer than the room nights sold: every occupied room has at least one guest');
  if (total != null && total < revenue) fail('Total revenue cannot be less than the room revenue it includes');
  if (gop != null && total != null && gop > total) fail('Gross operating profit cannot be more than the total revenue');
  const occupancy = (sold / available) * 100;
  const adr = revenue / sold;
  const revpar = revenue / available;
  const compRevpar = crevpar ?? (cocc != null && cadr != null ? (cocc * cadr) / 100 : null);
  const contribution = adr - (varc ?? 0);
  return {
    available, occupancy, adr, revpar, compRevpar, contribution,
    trevpar: total == null ? null : total / available,
    goppar: gop == null ? null : gop / available,
    perRoom: guests == null ? null : guests / sold,
    doubleOccupancy: guests == null ? null : ((guests - sold) / sold) * 100,
    mpi: cocc == null ? null : (occupancy / cocc) * 100,
    ari: cadr == null ? null : (adr / cadr) * 100,
    rgi: compRevpar == null ? null : (revpar / compRevpar) * 100,
    breakEven: fixed == null || !(contribution > 0) ? null : (fixed / (contribution * available)) * 100,
    yieldPct: rack == null ? null : (revenue / (available * rack)) * 100,
  };
}
