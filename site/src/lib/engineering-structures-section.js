// Section properties of built-up shapes (rectangles, circles and triangles, with cut-outs) about the centroid. Pure: no DOM.

import { fail, sum } from '../core/kit.js';

export const MAX_PARTS = 50;
export const SHAPE_NAMES = { R: 'Rectangle', C: 'Circle', T: 'Triangle' };

// Own area, centroid and second moments (about its own centroidal axes) of a part whose bounding box starts at the origin.
const GEOMETRY = {
  R: ({ b, h }) => ({ area: b * h, cx: b / 2, cy: h / 2, ix: (b * h ** 3) / 12, iy: (h * b ** 3) / 12, w: b, ht: h }),
  C: ({ b }) => ({ area: (Math.PI * b * b) / 4, cx: b / 2, cy: b / 2, ix: (Math.PI * b ** 4) / 64, iy: (Math.PI * b ** 4) / 64, w: b, ht: b }),
  T: ({ b, h }) => ({ area: (b * h) / 2, cx: b / 2, cy: h / 3, ix: (b * h ** 3) / 36, iy: (h * b ** 3) / 48, w: b, ht: h }),
};

/** Parse one part per line: `type, b, h, x, y`. A minus before the type (-R, -C, -T) makes the part a hole. */
export function parseParts(text) {
  const parts = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const n = i + 1;
    const [first, ...nums] = raw.replace(/[−–]/g, '-').split(/[\s,;]+/).filter(Boolean);
    let head = first;
    if (head === '-' && nums.length) head += nums.shift();
    const type = head.replace(/^-/, '').toUpperCase();
    if (!SHAPE_NAMES[type]) fail(`Line ${n}: start with R (rectangle), C (circle) or T (triangle); put a minus before it (-R) for a hole`);
    if (type === 'C' && nums.length === 3) nums.splice(1, 0, nums[0]); // a circle needs no height: C, d, x, y
    const [b, h, x, y] = nums.map(Number);
    if (nums.length !== 4 || ![b, h, x, y].every(Number.isFinite)) fail(`Line ${n}: write the part as type, b, h, x, y (numbers only)`);
    if (!(b > 0) || (type !== 'C' && !(h > 0))) fail(`Line ${n}: the width and height must be greater than zero`);
    parts.push({ type, hole: head.startsWith('-'), b, h, x, y });
  });
  if (!parts.length) fail('Enter at least one part');
  if (parts.length > MAX_PARTS) fail(`Enter at most ${MAX_PARTS} parts`);
  return parts;
}

/** Area, centroid, second moments about the centroidal axes and extreme fibres of the parts (holes count as negative). */
export function sectionProps(parts) {
  const shapes = parts.map((p) => {
    const g = GEOMETRY[p.type](p);
    return { ...p, ...g, sign: p.hole ? -1 : 1, xc: p.x + g.cx, yc: p.y + g.cy };
  });
  const area = sum(shapes.map((s) => s.sign * s.area));
  if (!(area > 0)) fail('The cut-outs remove all of the section: the net area must be positive');
  const xc = sum(shapes.map((s) => s.sign * s.area * s.xc)) / area;
  const yc = sum(shapes.map((s) => s.sign * s.area * s.yc)) / area;
  const rows = shapes.map((s) => ({
    ...s, adx2: s.area * (s.xc - xc) ** 2, ady2: s.area * (s.yc - yc) ** 2,
  }));
  const ixx = sum(rows.map((s) => s.sign * (s.ix + s.ady2)));
  const iyy = sum(rows.map((s) => s.sign * (s.iy + s.adx2)));
  if (!(ixx > 0 && iyy > 0)) fail('The cut-outs do not lie inside the solid parts');
  const ixy = sum(rows.map((s) => s.sign * s.area * (s.xc - xc) * (s.yc - yc)));
  const solid = rows.filter((s) => s.sign > 0);
  const top = Math.max(...solid.map((s) => s.y + s.ht));
  const bottom = Math.min(...solid.map((s) => s.y));
  const right = Math.max(...solid.map((s) => s.x + s.w));
  const left = Math.min(...solid.map((s) => s.x));
  if (!(top > yc && yc > bottom && right > xc && xc > left)) fail('The cut-outs do not lie inside the solid parts');
  const mid = (ixx + iyy) / 2;
  const radius = Math.hypot((ixx - iyy) / 2, ixy);
  const symmetric = Math.abs(ixy) <= 1e-9 * Math.max(ixx, iyy);
  return {
    area, xc, yc, ixx, iyy, ixy, rows, top: top - yc, bottom: yc - bottom, right: right - xc, left: xc - left,
    rx: Math.sqrt(ixx / area), ry: Math.sqrt(iyy / area),
    i1: mid + radius, i2: mid - radius, symmetric,
    // Angle (degrees, counter-clockwise from the x-axis) of the axis about which the second moment is largest
    angle: symmetric ? (ixx >= iyy ? 0 : 90) : (Math.atan2(-2 * ixy, ixx - iyy) * 90) / Math.PI,
  };
}
