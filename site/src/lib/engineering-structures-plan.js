// Plot planning: floor area ratio (FSI), ground coverage, setbacks and the floors they allow. Pure: no DOM access.
// Definitions follow the National Building Code of India, Part 3; every limit is an input because local rules differ.

import { fail } from '../core/kit.js';

export const SQFT_PER_SQM = 10.763910416709722;
export const SQYD_PER_SQM = 1.1959900463010802;

/**
 * Areas are in the square of the input length unit. `far` is the permitted floor area ratio, `cov` the largest ground coverage in %,
 * `exempt` the % of the built-up area that does not count towards FAR (stairs, lifts, parking), `built` the counted area already used.
 */
export function plotPlan({ plotL, plotW, far, cov, front, rear, side1, side2, exempt = 0, built = null }) {
  const plot = plotL * plotW;
  const depth = plotL - front - rear;
  const width = plotW - side1 - side2;
  if (!(depth > 0)) fail(`The front and rear setbacks (${front + rear}) leave no depth on a plot ${plotL} long`);
  if (!(width > 0)) fail(`The side setbacks (${side1 + side2}) leave no width on a plot ${plotW} wide`);
  const envelope = depth * width;
  const byCoverage = (plot * cov) / 100;
  const footprint = Math.min(byCoverage, envelope);
  const counted = far * plot;
  const limit = counted / (1 - exempt / 100);
  const floors = limit / footprint;
  const full = Math.floor(floors + 1e-9);
  const partial = Math.max(0, limit - full * footprint);
  return {
    plot, depth, width, envelope, byCoverage, footprint, counted, limit, floors, full,
    partial: partial < 1e-9 * limit ? 0 : partial,
    governs: envelope < byCoverage ? 'setbacks' : 'coverage',
    coverageUsed: (footprint / plot) * 100,
    open: 100 - (footprint / plot) * 100,
    used: built == null ? null : built / plot,
    balance: built == null ? null : counted - built,
  };
}
