import { fail, round, parseList } from '../core/kit.js';
import { N, S, TA } from '../lib/inputs.js';
import { sig } from '../lib/engineering-water-soil-numeric.js';
import {
  parseSieves, gradation, sizeAt, finerAt, finenessModulus, FM_SIEVES, sandZone, gradingVerdict,
  earthPressureCoefficients, pressureAt, activeThrust, passiveThrust, atRestThrust, gravityWall,
  consolidationSettlement, degreeOfConsolidation, timeFactor, cvFromLab, compressionIndexFromLL,
} from '../lib/engineering-water-soil-geotech.js';
import {
  SOIL_GROUPS, LAND_USES, adjustForMoisture, scsRunoff,
  section, hydraulicRadius, manningFlow, specificEnergy, froude, normalDepth, criticalDepth, criticalSlope, alternateDepth, bestSection, fullPipe,
} from '../lib/engineering-water-soil-hydro.js';
import { sedimentationTank, rapidSandFilter, mixingBasin, chemicalDoses } from '../lib/engineering-water-soil-treatment.js';
import {
  temperatureRatio, pressureRatio, densityRatio, areaRatio, machAngle, prandtlMeyer, machFromPressureRatio, machFromAreaRatio,
  chokedFlow, normalShock, obliqueAngles, obliqueShock,
} from '../lib/engineering-water-soil-gasdyn.js';

// ---------- Shared row builders ----------
const fixed = (label, v, unit, hint) => ({ label, value: round(v, 2), unit, hint });
const perMetre = (label, v, hint) => fixed(label, v, 'kN/m', hint);

// ---------- Sieve analysis ----------
const ZONE_LIMITS = { I: '15 to 34', II: '35 to 59', III: '60 to 79', IV: '80 to 100' };
const dRow = (p, d) => ({ label: `D${p} (${p}% finer)`, value: d == null ? 'Outside the sieve range' : sig(d, 4), unit: d == null ? undefined : 'mm' });
const percent = (label, v) => fixed(label, v, '%');

// ---------- Earth pressure and retaining walls ----------
const fosRow = (label, fos, limit) => ({
  label,
  value: Number.isFinite(fos) ? round(fos, 2) : 'No thrust acts on the wall',
  fmt: 2,
  hint: Number.isFinite(fos) ? `${fos >= limit ? 'Safe' : 'Unsafe'}: at least ${limit.toFixed(1)} is needed` : undefined,
});

function earthPressureRows({ h, phi, c, gamma, beta, q }, active) {
  const { ka, kp, k0 } = earthPressureCoefficients(phi, beta);
  const soil = { h, phi, c, gamma, beta, q };
  return {
    rows: [
      perMetre('Active thrust Pa', active.p),
      { label: 'Height of Pa above the base', value: round(active.arm, 3), unit: 'm', hint: beta > 0 ? `Acts parallel to the ${beta}° backfill slope` : 'Acts horizontally' },
      { label: 'Active coefficient Ka', value: sig(ka, 4), hint: beta > 0 ? 'Sloping backfill' : 'tan²(45° − φ/2)' },
      { label: 'Passive coefficient Kp', value: sig(kp, 4), hint: 'tan²(45° + φ/2), level ground' },
      { label: 'At-rest coefficient K0', value: sig(k0, 4), hint: '1 − sin φ' },
      perMetre('Passive thrust Pp over the same height', passiveThrust(soil), 'Level ground, full passive resistance'),
      perMetre('At-rest thrust P0', atRestThrust(soil)),
      c > 0 && { label: 'Depth of tension crack zc', value: round(active.crack, 3), unit: 'm', hint: active.crack >= h ? 'Cohesion alone carries the whole height: no active thrust' : '2c/(γ√Ka) − q/γ' },
    ],
    table: {
      head: ['Depth z (m)', 'Active (kPa)', 'At rest (kPa)', 'Passive (kPa)'],
      rows: [0, 0.25, 0.5, 0.75, 1].map((f) => {
        const p = pressureAt(f * h, soil);
        return [round(f * h, 3), round(p.active, 2), round(p.atRest, 2), round(p.passive, 2)];
      }),
      caption: 'Lateral pressure on the wall (a negative active value is tension)',
    },
  };
}

function wallStabilityRows({ bw, qa, c, beta }, active, w) {
  const third = round(bw / 6, 3);
  const bearing = w.qmax == null
    ? { label: 'Maximum base pressure', value: 'The resultant falls outside the base: the wall overturns' }
    : { label: 'Maximum base pressure', value: round(w.qmax, 2), unit: 'kPa', hint: `${w.qmax <= qa ? 'Within' : 'Above'} the allowable ${qa} kPa, at the ${w.e >= 0 ? 'toe' : 'heel'}` };
  return {
    rows: [
      fosRow('Factor of safety against overturning', w.fosOverturning, 2),
      fosRow('Factor of safety against sliding', w.fosSliding, 1.5),
      { label: 'Eccentricity e of the resultant from the base centre', value: round(w.e, 3), unit: 'm', hint: `${w.inside ? 'Inside' : 'Outside'} the middle third (B/6 = ${third} m)` },
      bearing,
      w.qmin != null && { label: 'Minimum base pressure', value: round(w.qmin, 2), unit: 'kPa', hint: w.inside ? 'No tension at the base' : `The base lifts: it bears over ${round(w.contact, 2)} m only` },
      perMetre('Active thrust Pa', active.p, `Acts ${round(active.arm, 3)} m above the base`),
      { label: 'Active coefficient Ka', value: sig(active.ka, 4), hint: beta > 0 ? 'Sloping backfill' : 'tan²(45° − φ/2)' },
      perMetre('Wall weight W', w.weight, `Acts ${round(w.weightArm, 3)} m from the toe`),
      fixed('Overturning moment about the toe', w.overturning, 'kN·m/m'),
      fixed('Resisting moment about the toe', w.resisting, 'kN·m/m'),
      perMetre('Total vertical force ΣV', w.v),
      perMetre('Total horizontal force ΣH', w.ph),
      c > 0 && { label: 'Depth of tension crack zc', value: round(active.crack, 3), unit: 'm' },
    ],
    table: {
      head: ['Item', 'Force (kN/m)', 'Arm from the toe (m)', 'Moment about the toe (kN·m/m)'],
      rows: [
        ...w.parts.map((p) => [p.name, round(p.force, 2), round(p.arm, 3), round(p.force * p.arm, 2)]),
        ['Total vertical force and resisting moment', round(w.v, 2), '', round(w.resisting, 2)],
        ['Horizontal thrust and overturning moment', round(w.ph, 2), round(active.arm, 3), round(w.overturning, 2)],
      ],
      caption: 'Forces and moments per metre run of wall',
    },
  };
}

// ---------- Consolidation ----------
const BRANCHES = {
  nc: 'Normally consolidated: virgin compression (Cc) throughout',
  oc: 'Overconsolidated: stays on the recompression curve (Cs)',
  cross: 'Overconsolidated: Cs up to σc′, then Cc beyond it',
};
const MIN_PER_YEAR = 525600;
const SCHEDULE = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99];
const duration = (years) => (years < 1 ? `${round(years * 365, 0)} days` : `${round(years * 12, 1)} months`);

function layerSettlement(v) {
  const r = consolidationSettlement(v);
  const e0 = v.e0;
  const e1 = e0 - (r.s * (1 + e0)) / v.h;
  if (e1 <= 0) fail('The settlement would use up all the voids: check Cc, e₀ and the stress increase');
  return { ...r, e1 };
}

function settlementRows(v, r) {
  const mv = r.s / v.h / v.dsig;
  return [
    { label: 'Primary consolidation settlement Sc', value: round(r.s * 1000, 1), unit: 'mm', hint: BRANCHES[r.branch] },
    r.ocr > 1 && { label: 'Overconsolidation ratio OCR = σc′/σ0′', value: round(r.ocr, 2) },
    { label: 'Final effective stress σ0′ + Δσ', value: round(v.sig0 + v.dsig, 2), unit: 'kPa' },
    { label: 'Vertical strain ΔH/H', value: round((r.s / v.h) * 100, 3), unit: '%' },
    { label: 'Void ratio after consolidation e₁', value: round(r.e1, 4), hint: `e₀ − Δe, with Δe = ${round(v.e0 - r.e1, 4)}` },
    v.dsig > 0 && { label: 'Coefficient of volume compressibility mv', value: sig(mv * 1000, 4), unit: 'm²/MN', hint: 'Average over the stress increase' },
    v.dsig > 0 && { label: 'Coefficient of compressibility av', value: sig(mv * (1 + v.e0) * 1000, 4), unit: 'm²/MN', hint: 'av = mv (1 + e₀)' },
  ];
}

function consolidationTime(v, r) {
  const hdr = v.drainage === 'double' ? v.h / 2 : v.h;
  const tv = (v.cv * v.t) / (hdr * hdr);
  const frac = degreeOfConsolidation(tv);
  const target = timeFactor(v.u / 100);
  const yearsFor = (tvU) => (tvU * hdr * hdr) / v.cv;
  return {
    rows: [
      { label: 'Degree of consolidation U at time t', value: round(frac * 100, 2), unit: '%' },
      { label: 'Time factor Tv = cv·t/Hdr²', value: sig(tv, 4) },
      { label: 'Settlement at time t', value: round(r.s * frac * 1000, 1), unit: 'mm' },
      { label: 'Settlement still to come', value: round(r.s * (1 - frac) * 1000, 1), unit: 'mm' },
      { label: 'Final settlement Sc', value: round(r.s * 1000, 1), unit: 'mm', hint: BRANCHES[r.branch] },
      { label: `Time to reach U = ${v.u}%`, value: sig(yearsFor(target), 4), unit: 'years', hint: `Tv = ${sig(target, 4)}, about ${duration(yearsFor(target))}` },
      { label: 'Drainage path Hdr', value: hdr, unit: 'm', hint: v.drainage === 'double' ? 'H/2: water escapes at the top and the bottom' : 'H: water escapes at one face only' },
    ],
    table: {
      head: ['U (%)', 'Tv', 'Time (years)', 'Settlement (mm)'],
      rows: SCHEDULE.map((pct) => {
        const tvU = timeFactor(pct / 100);
        return [pct, sig(tvU, 3), sig(yearsFor(tvU), 3), round(r.s * (pct / 100) * 1000, 1)];
      }),
      caption: 'Settlement schedule for this layer',
    },
  };
}

// ---------- SCS curve number ----------
const LAND_USE = Object.fromEntries(LAND_USES.map(([id, label, cns]) => [id, { label, cns }]));
const MAX_DAILY_RAIN = 5000;
const MAX_DAYS = 366;

function dailySeries(text) {
  const days = parseList(text, { label: 'Daily rainfall' });
  if (days.length > MAX_DAYS) fail(`Enter at most ${MAX_DAYS} daily values`);
  if (days.some((d) => d < 0 || d > MAX_DAILY_RAIN)) fail(`Each daily rainfall must be between 0 and ${MAX_DAILY_RAIN} mm`);
  return days;
}

function seriesRows(days, cn, lambda, area) {
  let [sumP, sumQ] = [0, 0];
  const rows = days.map((p, i) => {
    const { q } = scsRunoff(p, cn, lambda);
    sumP += p;
    sumQ += q;
    return [i + 1, round(p, 2), round(q, 2), round(sumP, 2), round(sumQ, 2)];
  });
  return {
    sumP, sumQ,
    wet: rows.filter((r) => r[2] > 0).length,
    table: { head: ['Day', 'Rainfall (mm)', 'Runoff (mm)', 'Cumulative rainfall (mm)', 'Cumulative runoff (mm)'], rows, caption: `Daily runoff, each day treated as a separate storm on a ${round(area, 2)} ha catchment` },
  };
}

// ---------- Water treatment ----------
function sedimentationRows(v) {
  const s = sedimentationTank(v);
  return [
    fixed('Plan area adopted', s.area, 'm²', `Governed by the ${s.governs}`),
    fixed('Area for the surface overflow rate', s.byOverflow, 'm²', 'A = Q/SOR'),
    fixed('Area for the detention time', s.byDetention, 'm²', 'A = Q × detention / depth'),
    s.circular
      ? fixed('Diameter of the circular tank', s.diameter, 'm', `Side water depth ${v.depth} m`)
      : { label: 'Rectangular tank, breadth × length', value: `${round(s.width, 2)} m × ${round(s.length, 2)} m`, hint: `L : B = ${v.ratio} : 1, side water depth ${v.depth} m` },
    fixed('Weir length needed', s.weir, 'm', s.circular ? `The tank periphery π·D = ${round(s.periphery, 1)} m ${s.periphery >= s.weir ? 'is enough' : 'is too short: add launders'}` : 'Q / weir loading'),
    fixed('Tank volume', s.volume, 'm³'),
    fixed('Surface overflow rate provided', s.overflowRate, 'm³/m²·d'),
    fixed('Detention time provided', s.detention, 'h'),
    { label: 'Smallest particle removed (Stokes’ law)', value: sig(s.stokes * 1e6, 3), unit: 'µm', hint: s.reynolds < 1 ? `Settling velocity ${sig(s.velocity * 1000, 3)} mm/s; particle Re = ${sig(s.reynolds, 2)}, so Stokes’ law holds` : `Particle Re = ${sig(s.reynolds, 2)} is above 1: Stokes’ law is only approximate` },
  ];
}

function filterRows(v) {
  const f = rapidSandFilter({ ...v, ratio: v.fRatio });
  return [
    fixed('Total filter area', f.area, 'm²', 'A = Q / filtration rate'),
    { label: 'Number of filter units', value: f.units, hint: 'N = 1.22√Q (Q in MLD), at least 2' },
    fixed('Area of each unit', f.each, 'm²'),
    { label: 'Plan size of each unit, breadth × length', value: `${round(f.width, 2)} m × ${round(f.length, 2)} m`, hint: `L : B = ${v.fRatio} : 1` },
    fixed('Backwash water per cycle', f.backwash, 'm³', `${v.bwRate} m/h for ${v.bwTime} min on one unit`),
    fixed('Backwash flow rate', f.backwashRate, 'm³/min'),
    fixed('Filtration rate with one unit out for washing', f.rateOneOut, 'm/h'),
  ];
}

function mixerRows(v) {
  const flash = mixingBasin({ q: v.q, g: v.gFlash, t: v.tFlash, temp: v.temp });
  const floc = mixingBasin({ q: v.q, g: v.gFloc, t: v.tFloc * 60, temp: v.temp });
  return [
    fixed('Flash mixer volume', flash.volume, 'm³', `Detention ${v.tFlash} s`),
    fixed('Flash mixer power P = G²μV', flash.power / 1000, 'kW'),
    { label: 'Flash mixer G·t', value: round(flash.gt, 0), hint: `G = ${v.gFlash} s⁻¹` },
    fixed('Flocculator volume', floc.volume, 'm³', `Detention ${v.tFloc} min`),
    fixed('Flocculator power P = G²μV', floc.power / 1000, 'kW'),
    { label: 'Flocculator G·t', value: round(floc.gt, 0), hint: `G = ${v.gFloc} s⁻¹` },
  ];
}

function chemicalRows(v) {
  const c = chemicalDoses(v);
  return [
    fixed('Chlorine required', c.chlorine, 'kg/day', `Dose ${round(c.dose, 2)} mg/L = demand + residual`),
    fixed('Bleaching powder required', c.bleaching, 'kg/day', `${v.avail}% available chlorine`),
    fixed('Alum required', c.alum, 'kg/day', `Dose ${v.alum} mg/L`),
    fixed('Alkalinity consumed by the alum', c.alkalinity, 'mg/L as CaCO₃', 'About 0.5 mg/L per mg/L of alum'),
    fixed('Alkalinity consumed per day', c.alkalinity * v.q, 'kg/day as CaCO₃'),
  ];
}

// ---------- Open-channel flow ----------
const flowState = (fr) => (Math.abs(fr - 1) < 1e-3 ? 'Critical flow' : fr < 1 ? 'Subcritical flow' : 'Supercritical flow');
const sectionRows = (sec) => [
  { label: 'Flow area A', value: sig(sec.a, 4), unit: 'm²' },
  { label: 'Wetted perimeter P', value: sig(sec.p, 4), unit: 'm' },
  { label: 'Hydraulic radius R = A/P', value: sig(hydraulicRadius(sec), 4), unit: 'm' },
  { label: 'Top width T', value: sig(sec.t, 4), unit: 'm' },
  { label: 'Hydraulic depth A/T', value: sig(sec.a / sec.t, 4), unit: 'm' },
];

function normalFlowRows(ch, yc) {
  const { y: yn, capacity } = normalDepth(ch);
  if (yn == null) {
    fail(ch.shape === 'circ'
      ? `At this slope the pipe carries at most ${sig(capacity, 4)} m³/s with a free surface: use a larger diameter or a steeper slope`
      : 'The normal depth is unrealistically large for this discharge, slope and roughness');
  }
  const sec = section(ch.shape, ch.b, ch.z, yn);
  const crit = section(ch.shape, ch.b, ch.z, yc);
  const fr = froude(sec, ch.q);
  const slope = Math.abs(yn - yc) <= 1e-4 * yc ? 'Critical slope' : yn > yc ? 'Mild slope (yn above yc)' : 'Steep slope (yn below yc)';
  const full = ch.shape === 'circ' ? fullPipe(ch.b, ch.n, ch.s0) : null;
  return [
    { label: 'Normal depth yn', value: sig(yn, 4), unit: 'm' },
    { label: 'Flow velocity V', value: sig(ch.q / sec.a, 4), unit: 'm/s' },
    ...sectionRows(sec),
    { label: 'Froude number Fr', value: sig(fr, 3), hint: `${flowState(fr)} at normal depth` },
    { label: 'Critical depth yc', value: sig(yc, 4), unit: 'm', hint: 'From A³/T = Q²/g' },
    { label: 'Critical velocity Vc', value: sig(ch.q / crit.a, 4), unit: 'm/s' },
    { label: 'Critical slope Sc', value: sig(criticalSlope(ch, yc), 4), hint: `${slope}: the bed slope is ${ch.s0}` },
    { label: 'Specific energy at yn', value: sig(specificEnergy(sec, ch.q, yn), 4), unit: 'm' },
    { label: 'Minimum specific energy Emin', value: sig(specificEnergy(crit, ch.q, yc), 4), unit: 'm', hint: 'At the critical depth' },
    ...(full ? [
      { label: 'Depth ratio yn/D', value: sig(yn / ch.b, 3) },
      { label: 'Discharge ratio Q/Qfull', value: sig(ch.q / full.q, 3), hint: `Qfull = ${sig(full.q, 4)} m³/s` },
      { label: 'Velocity ratio V/Vfull', value: sig(ch.q / sec.a / full.v, 3), hint: `Vfull = ${sig(full.v, 4)} m/s` },
    ] : []),
  ];
}

function depthRows(ch, y, yc) {
  const sec = section(ch.shape, ch.b, ch.z, y);
  const fr = froude(sec, ch.q);
  return [
    { label: 'Froude number Fr', value: sig(fr, 3), hint: `${flowState(fr)}: the depth is ${y > yc ? 'above' : y < yc ? 'below' : 'equal to'} the critical depth` },
    { label: 'Flow velocity V = Q/A', value: sig(ch.q / sec.a, 4), unit: 'm/s' },
    ...sectionRows(sec),
    { label: 'Specific energy E = y + V²/2g', value: sig(specificEnergy(sec, ch.q, y), 4), unit: 'm' },
    { label: 'Critical depth yc', value: sig(yc, 4), unit: 'm' },
    { label: 'Uniform-flow discharge at this depth', value: sig(manningFlow(sec, ch.n, ch.s0), 4), unit: 'm³/s', hint: `Manning, bed slope ${ch.s0}; compare with Q = ${ch.q} m³/s` },
  ];
}

function energyRows(ch, y, yc) {
  const sec = section(ch.shape, ch.b, ch.z, y);
  const crit = section(ch.shape, ch.b, ch.z, yc);
  const alt = alternateDepth(ch, y, yc);
  const altSec = alt == null ? null : section(ch.shape, ch.b, ch.z, alt);
  const energy = (s, d) => specificEnergy(s, ch.q, d);
  const curve = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((f) => f * yc).filter((d) => ch.shape !== 'circ' || d < ch.b);
  return {
    rows: [
      { label: 'Specific energy E at the given depth', value: sig(energy(sec, y), 4), unit: 'm' },
      altSec
        ? { label: 'Alternate depth', value: sig(alt, 4), unit: 'm', hint: `${flowState(froude(altSec, ch.q))}, V = ${sig(ch.q / altSec.a, 4)} m/s, same energy` }
        : { label: 'Alternate depth', value: 'None inside the pipe', hint: 'The energy is more than the full pipe can have at this discharge' },
      { label: 'Critical depth yc', value: sig(yc, 4), unit: 'm' },
      { label: 'Minimum specific energy Emin', value: sig(energy(crit, yc), 4), unit: 'm' },
      { label: 'Flow velocity at the given depth', value: sig(ch.q / sec.a, 4), unit: 'm/s', hint: `Fr = ${sig(froude(sec, ch.q), 3)}, ${flowState(froude(sec, ch.q)).toLowerCase()}` },
    ],
    table: {
      head: ['Depth y (m)', 'Area A (m²)', 'Velocity V (m/s)', 'Froude number', 'Specific energy E (m)'],
      rows: curve.map((d) => {
        const s = section(ch.shape, ch.b, ch.z, d);
        return [sig(d, 4), sig(s.a, 4), sig(ch.q / s.a, 4), sig(froude(s, ch.q), 3), sig(energy(s, d), 4)];
      }),
      caption: 'Specific-energy curve for this discharge',
    },
  };
}

function bestSectionRows(ch) {
  const best = bestSection(ch);
  const sec = section(ch.shape, best.b, best.z, best.y);
  const width = {
    rect: { label: 'Bottom width b', value: sig(best.b, 4), unit: 'm', hint: 'b = 2y' },
    trap: { label: 'Bottom width b', value: sig(best.b, 4), unit: 'm', hint: `b = 2y(√(1 + z²) − z), z = ${best.z}` },
    tri: { label: 'Side slope z', value: best.z, hint: 'Each side at 45°, z = 1' },
    circ: { label: 'Pipe diameter D', value: sig(best.b, 4), unit: 'm', hint: 'Half full: y = D/2' },
  }[ch.shape];
  return [
    { label: 'Depth y', value: sig(best.y, 4), unit: 'm' },
    width,
    ...sectionRows(sec),
    { label: 'Flow velocity V', value: sig(ch.q / sec.a, 4), unit: 'm/s' },
    { label: 'Froude number Fr', value: sig(froude(sec, ch.q), 3), hint: flowState(froude(sec, ch.q)) },
  ];
}

// ---------- Compressible flow ----------
const stagnationRows = (M, g, { t0, p0, r, aStar }) => {
  const T = t0 == null ? null : t0 * temperatureRatio(M, g);
  const p = p0 == null ? null : p0 * pressureRatio(M, g);
  const a = T == null ? null : Math.sqrt(g * r * T);
  return [
    T != null && { label: 'Static temperature T', value: sig(T), unit: 'K' },
    p != null && { label: 'Static pressure p', value: sig(p), unit: 'kPa' },
    T != null && p != null && { label: 'Density ρ', value: sig((p * 1000) / (r * T)), unit: 'kg/m³' },
    a != null && { label: 'Speed of sound a', value: sig(a), unit: 'm/s' },
    a != null && { label: 'Flow velocity V = M·a', value: sig(M * a), unit: 'm/s' },
    t0 != null && p0 != null && aStar != null && { label: 'Choked mass flow', value: sig(chokedFlow(p0 * 1000, t0, aStar * 1e-4, g, r)), unit: 'kg/s', hint: 'Through a throat of area A*' },
    aStar != null && M > 0 && { label: 'Flow area A at this Mach number', value: sig(areaRatio(M, g) * aStar), unit: 'cm²' },
  ];
};
const isentropicRows = (M, g, extra) => [
  { label: 'Pressure ratio p/p₀', value: sig(pressureRatio(M, g)) },
  { label: 'Density ratio ρ/ρ₀', value: sig(densityRatio(M, g)) },
  { label: 'Area ratio A/A*', value: M > 0 ? sig(areaRatio(M, g)) : 'Infinite at M = 0' },
  M > 1 && { label: 'Mach angle μ', value: sig(machAngle(M)), unit: '°' },
  M > 1 && { label: 'Prandtl–Meyer angle ν', value: sig(prandtlMeyer(M, g)), unit: '°' },
  ...stagnationRows(M, g, extra),
];
const regime = (M) => (M < 1 ? 'Subsonic' : M > 1 ? 'Supersonic' : 'Sonic');
const isentropicTable = (g) => ({
  head: ['M', 'T/T₀', 'p/p₀', 'ρ/ρ₀', 'A/A*'],
  rows: Array.from({ length: 30 }, (_, i) => {
    const M = (i + 1) / 10;
    return [M, sig(temperatureRatio(M, g)), sig(pressureRatio(M, g)), sig(densityRatio(M, g)), sig(areaRatio(M, g))];
  }),
  caption: `Isentropic flow functions, γ = ${g}`,
});
const shockTable = (g, caption) => ({
  head: ['M₁', 'M₂', 'p₂/p₁', 'ρ₂/ρ₁', 'T₂/T₁', 'p₀₂/p₀₁'],
  rows: Array.from({ length: 21 }, (_, i) => {
    const M1 = round(1 + i / 10, 1);
    const s = normalShock(M1, g);
    return [M1, sig(s.M2), sig(s.p), sig(s.rho), sig(s.T), sig(s.p0)];
  }),
  caption,
});

export default [
  // ---------- Soil and aggregate tests ----------
  {
    id: 'sieve-analysis-grain-size', name: 'Sieve analysis: D10, D30, D60, Cu, Cc and fineness modulus', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Percent retained and passing, D10/D30/D60, Cu, Cc and fineness modulus from sieve weights for soil or aggregate.',
    keywords: ['sieve analysis', 'seive analysis', 'grain size analysis', 'particle size distribution', 'D10 D30 D60', 'uniformity coefficient', 'coefficient of curvature', 'fineness modulus', 'sand zone IS 383', 'gradation of aggregate', 'soil mechanics lab', 'gate civil'],
    inputs: [
      TA('data', 'Sieves: size (mm), mass retained (g)', '4.75, 20\n2.36, 35\n1.18, 60\n0.6, 120\n0.3, 150\n0.15, 80\n0.075, 30\npan, 5', { rows: 9, maxLength: 3000, help: 'One sieve per line in any order; a "pan, g" line is optional' }),
      S('material', 'Material', [['soil', 'Soil'], ['sand', 'Fine aggregate (sand)'], ['coarse', 'Coarse aggregate']]),
      N('total', 'Total dry mass sieved (optional)', '', { optional: true, unit: 'g', gt: 0, max: 1e9, help: 'Leave blank to use the sum of the retained masses' }),
      N('tol', 'Mass loss or gain allowed', 2, { unit: '%', min: 0, max: 100, help: 'Check the limit in your test standard' }),
    ],
    compute({ data, material, total, tol }) {
      const { sieves, pan } = parseSieves(data);
      const g = gradation({ sieves, pan, total, tol });
      const [d10, d30, d60] = [10, 30, 60].map((p) => sizeAt(g.pts, p));
      const graded = [d10, d30, d60].every((d) => d != null);
      const cu = graded ? round(d60 / d10, 2) : null;
      const cc = graded ? round(d30 ** 2 / (d10 * d60), 2) : null;

      const finer475 = finerAt(g.pts, 4.75);
      const fines = finerAt(g.pts, 0.075);
      const parts = material === 'soil' && finer475 != null && fines != null ? { gravel: 100 - finer475, sand: finer475 - fines, fines } : null;
      let verdict;
      if (material === 'soil' && !parts) verdict = 'Needs sieves at 4.75 mm and 0.075 mm (or finer) to split gravel, sand and fines';
      else if (parts && parts.fines > 50) verdict = 'Fine-grained soil (over 50% passes 0.075 mm): classify it by its Atterberg limits, as Cu and Cc do not apply';
      else if (!graded) verdict = 'D10, D30 and D60 must lie inside the sieve range to judge the grading';
      else verdict = gradingVerdict(material === 'coarse' || (parts && parts.gravel > parts.sand) ? 'gravel' : 'sand', cu, cc);

      const aggregate = material === 'soil' ? null : finenessModulus(g.pts, FM_SIEVES[material]);
      const pass600 = material === 'sand' ? finerAt(g.pts, 0.6) : null;
      const zone = pass600 == null ? null : sandZone(pass600);
      const gradingRow = { label: 'Grading', value: verdict };
      const primary = aggregate
        ? { label: 'Fineness modulus', value: round(aggregate.fm, 2), fmt: 2, hint: zone ? `Grading Zone ${zone} (IS 383)` : undefined }
        : graded ? { label: 'Uniformity coefficient Cu', value: cu, fmt: 2, hint: verdict } : gradingRow;

      return {
        rows: [
          primary,
          { label: 'Mass lost during sieving (negative: gained)', value: round(g.loss, 2), unit: '%', hint: g.flagged ? `Above the ${tol}% allowed: repeat the test` : `Within the ${tol}% allowed` },
          { label: 'Mass retained in total', value: round(g.sum, 2), unit: 'g' },
          dRow(10, d10), dRow(30, d30), dRow(60, d60),
          graded && { label: 'Uniformity coefficient Cu = D60/D10', value: cu, fmt: 2 },
          graded && { label: 'Coefficient of curvature Cc = D30²/(D10·D60)', value: cc, fmt: 2 },
          primary !== gradingRow && gradingRow,
          parts && percent('Gravel (coarser than 4.75 mm)', parts.gravel),
          parts && percent('Sand (4.75 to 0.075 mm)', parts.sand),
          parts && percent('Fines (finer than 0.075 mm)', parts.fines),
          material === 'sand' && { label: 'IS 383 sand grading zone', value: pass600 == null ? 'Needs a 600 µm sieve or finer' : zone ? `Zone ${zone}` : 'Coarser than Zone I', hint: pass600 == null ? undefined : `${round(pass600, 1)}% passes 600 µm${zone ? ` (Zone ${zone}: ${ZONE_LIMITS[zone]}%)` : ' (Zone I needs 15 to 34%)'}` },
          aggregate?.missing.length > 0 && { label: 'Fineness-modulus sieves not in the list', value: `${aggregate.missing.join(', ')} mm`, hint: 'Read off the grading curve between the sieves; counted as 0% retained above the top sieve and 100% below the lowest one' },
        ],
        table: {
          head: ['Sieve (mm)', 'Retained (g)', 'Retained (%)', 'Cumulative retained (%)', 'Finer (%)'],
          rows: [
            ...g.rows.map((r) => [r.size, r.mass, round(r.pct, 2), round(r.cum, 2), round(r.finer, 2)]),
            ...(g.pan.mass > 0 ? [['Pan', g.pan.mass, round(g.pan.pct, 2), round(g.pan.cum, 2), round(g.pan.finer, 2)]] : []),
          ],
          caption: 'Sieve analysis',
        },
      };
    },
    formula: '% retained = mass / total mass × 100;  cumulative % retained = running sum;  % finer = 100 − cumulative % retained\nDp: linear interpolation of % finer against log10(size) between the two sieves that bracket p\nCu = D60/D10;  Cc = D30² / (D10 × D60), both rounded to two decimals\nWell graded: Cu ≥ 4 (gravel) or ≥ 6 (sand) and 1 ≤ Cc ≤ 3 (IS 1498, USCS)\nFineness modulus = Σ cumulative % retained on 4.75, 2.36, 1.18, 0.6, 0.3 and 0.15 mm / 100 (coarse aggregate also counts 80, 40, 20 and 10 mm)\nIS 383 sand zone from % passing 600 µm: I 15–34, II 35–59, III 60–79, IV 80–100',
    note: 'Plot % finer against sieve size on semi-log paper (size on the log axis) to draw the grading curve. Educational estimate: follow IS 2720 (Part 4), IS 2386 and IS 383 for test reports and acceptance.',
  },

  // ---------- Soil mechanics and foundations ----------
  {
    id: 'earth-pressure-retaining-wall', name: 'Rankine earth pressure and retaining wall stability', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Rankine earth pressure coefficients, thrust and stability (overturning, sliding, base pressure) of a gravity retaining wall.',
    keywords: ['retaining wall design', 'rankine earth pressure', 'active earth pressure', 'passive earth pressure', 'factor of safety overturning sliding', 'gravity retaining wall', 'earth pressure coefficient', 'lateral earth pressure', 'ka kp', 'foundation engineering', 'gate civil'],
    inputs: [
      S('mode', 'Calculation', [['stability', 'Gravity wall stability'], ['pressure', 'Earth pressure and thrust only']]),
      N('h', 'Retained height h', 4, { unit: 'm', gt: 0, max: 50 }),
      N('phi', 'Friction angle of the backfill φ', 30, { unit: '°', min: 0, max: 50 }),
      N('c', 'Cohesion of the backfill c', 0, { unit: 'kPa', min: 0, max: 1000, help: 'Needs a level backfill (β = 0)' }),
      N('gamma', 'Unit weight of the backfill γ', 18, { unit: 'kN/m³', gt: 0, max: 30 }),
      N('beta', 'Backfill slope β', 0, { unit: '°', min: 0, max: 50, help: 'At most φ, and only when c = 0' }),
      N('q', 'Surcharge on the backfill q', 10, { unit: 'kPa', min: 0, max: 1000 }),
      N('t', 'Wall top width t', 0.6, { unit: 'm', gt: 0, max: 50, help: 'Stability mode: the rest of the base is a triangle at the front' }),
      N('bw', 'Wall base width B', 2.8, { unit: 'm', gt: 0, max: 100, help: 'Stability mode: at least t' }),
      N('gw', 'Unit weight of the wall γw', 24, { unit: 'kN/m³', gt: 0, max: 30, help: 'Stability mode' }),
      N('mu', 'Base friction coefficient μ', 0.6, { gt: 0, max: 1.5, help: 'Stability mode' }),
      N('qa', 'Allowable bearing pressure qa', 200, { unit: 'kPa', gt: 0, max: 1e5, help: 'Stability mode' }),
    ],
    compute(v) {
      const { mode, h, phi, c, beta, t, bw } = v;
      if (beta > phi) fail('The backfill slope β cannot be steeper than the friction angle φ');
      if (c > 0 && beta > 0) fail('Cohesion is handled for a level backfill only: set β = 0 or c = 0');
      const active = activeThrust(v);
      if (mode === 'pressure') return earthPressureRows(v, active);
      if (t > bw) fail('The top width t cannot be more than the base width B');
      return wallStabilityRows(v, active, gravityWall({ h, t, bw, gw: v.gw, mu: v.mu, thrust: active.p, arm: active.arm, beta }));
    },
    formula: 'Ka = tan²(45° − φ/2); on a backfill sloping at β: Ka = cosβ(cosβ − √(cos²β − cos²φ)) / (cosβ + √(cos²β − cos²φ)); Kp = tan²(45° + φ/2); K0 = 1 − sin φ\nPressure σa = Ka(γz + q) − 2c√Ka; tension crack zc = 2c/(γ√Ka) − q/γ; Pa is the area of the pressure diagram below zc, acting parallel to the backfill slope (h/3 for the soil, h/2 for the surcharge)\nWall = rectangle t × h at the back + triangle (B − t) × h in front, each with unit weight γw; moments about the toe\nFOS overturning = ΣMr/ΣMo (at least 2.0); FOS sliding = μΣV/ΣH (at least 1.5); e = B/2 − (ΣMr − ΣMo)/ΣV ≤ B/6; qmax,min = (ΣV/B)(1 ± 6e/B)',
    note: 'Dry, uniform backfill and a vertical wall back. The water table, wall friction, passive resistance at the toe and earthquake loads are not included. Educational estimate: design real walls to IS 14458, IS 456 and the site investigation report.',
  },
  {
    id: 'consolidation-settlement', name: 'Consolidation settlement and rate of settlement', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Primary consolidation settlement, time rate of settlement, Cv from oedometer data and Cc estimate for clay layers.',
    keywords: ['consolidation settlement', 'primary consolidation', 'time rate of consolidation', 'degree of consolidation', 'coefficient of consolidation cv', 'compression index cc', 'oedometer test', 'preconsolidation pressure', 'terzaghi', 'geotechnical engineering', 'gate civil'],
    inputs: [
      S('mode', 'Calculation', [['final', 'Final settlement'], ['time', 'Time rate of settlement'], ['cv', 'Cv from oedometer t50 or t90'], ['cc', 'Estimate Cc from liquid limit']]),
      N('h', 'Clay layer thickness H', 4, { unit: 'm', gt: 0, max: 1000, help: 'Settlement and time modes' }),
      N('e0', 'Initial void ratio e₀', 0.9, { gt: 0, max: 10 }),
      N('cc', 'Compression index Cc', 0.3, { gt: 0, max: 5 }),
      N('cs', 'Recompression index Cs', 0.05, { min: 0, max: 5, help: 'Used for an overconsolidated clay' }),
      N('sig0', 'Effective stress at mid-layer σ0′', 80, { unit: 'kPa', gt: 0, max: 1e5 }),
      N('dsig', 'Stress increase at mid-layer Δσ', 50, { unit: 'kPa', min: 0, max: 1e5 }),
      N('sigc', 'Preconsolidation pressure σc′ (optional)', 80, { optional: true, unit: 'kPa', gt: 0, max: 1e5, help: 'Blank or equal to σ0′: normally consolidated' }),
      S('drainage', 'Drainage of the layer', [['double', 'Double (drains at the top and bottom)'], ['single', 'Single (drains at one face)']]),
      N('cv', 'Coefficient of consolidation cv', 2, { unit: 'm²/year', gt: 0, max: 1e6, help: 'Time mode' }),
      N('t', 'Time since loading t', 1, { unit: 'years', min: 0, max: 1e6, help: 'Time mode' }),
      N('u', 'Degree of consolidation wanted U', 90, { unit: '%', gt: 0, lt: 100, help: 'Time mode' }),
      N('hLab', 'Oedometer specimen height', 20, { unit: 'mm', gt: 0, max: 1000, help: 'Cv mode: drained on both faces' }),
      N('t90', 'Lab time for 90% consolidation t90 (optional)', 12, { optional: true, unit: 'min', gt: 0, max: 1e9, help: 'Cv mode' }),
      N('t50', 'Lab time for 50% consolidation t50 (optional)', 3, { optional: true, unit: 'min', gt: 0, max: 1e9, help: 'Cv mode' }),
      N('ll', 'Liquid limit LL', 55, { unit: '%', min: 0, max: 1000, help: 'Cc mode' }),
    ],
    compute(v) {
      if (v.mode === 'cc') {
        if (!(v.ll > 10)) fail('The liquid limit must be above 10% for these correlations');
        const cc = compressionIndexFromLL(v.ll);
        return [
          { label: 'Cc of undisturbed clay (Terzaghi and Peck)', value: round(cc.undisturbed, 3), hint: '0.009 (LL − 10)' },
          { label: 'Cc of remoulded clay (Skempton)', value: round(cc.remoulded, 3), hint: '0.007 (LL − 10)' },
          { label: 'Typical recompression index Cs', value: `${round(cc.undisturbed / 10, 3)} to ${round(cc.undisturbed / 5, 3)}`, hint: 'About one-tenth to one-fifth of Cc' },
        ];
      }
      if (v.mode === 'cv') {
        const lab = cvFromLab(v);
        if (lab.t90 == null && lab.t50 == null) fail('Enter t90, t50 or both');
        const row = (label, mm2PerMin, hint) => mm2PerMin != null && { label, value: sig(mm2PerMin * MIN_PER_YEAR * 1e-6, 4), unit: 'm²/year', hint: `${hint}; ${sig(mm2PerMin / 6000, 3)} cm²/s` };
        return [
          row('Cv from t90 (square-root-of-time fitting)', lab.t90, '0.848·Hdr²/t90'),
          row('Cv from t50 (log-time fitting)', lab.t50, '0.197·Hdr²/t50'),
          { label: 'Drainage path of the specimen Hdr', value: v.hLab / 2, unit: 'mm', hint: 'Half the specimen height' },
        ];
      }
      const r = layerSettlement(v);
      return v.mode === 'time' ? consolidationTime(v, r) : settlementRows(v, r);
    },
    formula: 'Normally consolidated: Sc = Cc·H/(1 + e₀)·log10((σ0′ + Δσ)/σ0′)\nOverconsolidated: Cs·H/(1 + e₀)·log10((σ0′ + Δσ)/σ0′) if σ0′ + Δσ ≤ σc′; otherwise Cs·H/(1 + e₀)·log10(σc′/σ0′) + Cc·H/(1 + e₀)·log10((σ0′ + Δσ)/σc′)\nTv = cv·t/Hdr² with Hdr = H (single drainage) or H/2 (double); U = 1 − Σ (2/M²)·exp(−M²·Tv), M = (2m + 1)π/2\nLab: cv = 0.848·Hdr²/t90 or 0.197·Hdr²/t50, Hdr = specimen height/2\nCc = 0.009(LL − 10) undisturbed, 0.007(LL − 10) remoulded; mv = (ΔH/H)/Δσ, av = mv(1 + e₀)',
    note: 'One-dimensional primary consolidation of a single clay layer, with 365 days to the year. Secondary compression is not included. Educational estimate; see IS 2720 (Part 15) and IS 8009 for tests and foundation settlement.',
  },

  // ---------- Hydrology ----------
  {
    id: 'scs-curve-number-runoff', name: 'SCS curve number runoff', type: 'calc', group: 'Hydrology',
    desc: 'Direct runoff depth and volume by the SCS curve number method with AMC adjustment and a land-use CN table.',
    keywords: ['scs curve number', 'cn method runoff', 'direct runoff', 'curve number table', 'amc condition', 'initial abstraction', 'runoff volume', 'watershed', 'soil and water conservation', 'hydrology', 'gate civil', 'gate agricultural engineering'],
    inputs: [
      S('mode', 'Rainfall', [['single', 'Single storm'], ['series', 'Daily rainfall series']]),
      N('p', 'Storm rainfall P', 100, { unit: 'mm', min: 0, max: MAX_DAILY_RAIN, help: 'Single-storm mode' }),
      S('landUse', 'Land use and cover', [['typed', 'Typed CN (enter it below)'], ...LAND_USES.map(([id, label]) => [id, label])]),
      S('soil', 'Hydrologic soil group', [['A', 'A: sand, gravel (high infiltration)'], ['B', 'B: loam, silt (moderate)'], ['C', 'C: sandy clay loam (slow)'], ['D', 'D: clay (very slow)']], 'B'),
      N('cn', 'Curve number CN for normal moisture (AMC II)', 75, { min: 1, max: 100, help: 'Used only when the land use is "Typed CN"' }),
      S('amc', 'Antecedent moisture condition', [['I', 'I: dry'], ['II', 'II: normal'], ['III', 'III: wet']], 'II'),
      N('lambda', 'Initial abstraction ratio λ', 0.2, { min: 0, max: 0.5, help: 'Ia = λS; 0.2 is the standard value' }),
      N('area', 'Catchment area', 25, { unit: 'ha', gt: 0, max: 1e7 }),
      TA('series', 'Daily rainfall (mm), one value per line', '5\n12\n0\n48\n95\n30\n0\n8', { required: false, maxLength: 4000, help: 'Series mode: up to 366 days' }),
    ],
    compute({ mode, p, landUse, soil, cn, amc, lambda, area, series }) {
      const land = LAND_USE[landUse];
      const cn2 = land ? land.cns[SOIL_GROUPS.indexOf(soil)] : cn;
      const used = adjustForMoisture(cn2, amc);
      const { s, ia } = scsRunoff(0, used, lambda);
      const setup = [
        { label: 'Curve number used', value: round(used, 2), hint: land ? `${land.label}, soil group ${soil}: CN ${cn2} for AMC II${amc === 'II' ? '' : `, converted to AMC ${amc}`}` : amc === 'II' ? 'Typed CN for AMC II' : `Typed CN ${cn2} for AMC II, converted to AMC ${amc}` },
        { label: 'Potential maximum retention S', value: round(s, 2), unit: 'mm', hint: 'S = 25400/CN − 254' },
        { label: 'Initial abstraction Ia', value: round(ia, 2), unit: 'mm', hint: `λ·S with λ = ${lambda}` },
      ];
      if (mode === 'series') {
        const days = dailySeries(series);
        const r = seriesRows(days, used, lambda, area);
        return {
          rows: [
            { label: 'Total direct runoff', value: round(r.sumQ, 2), unit: 'mm', hint: `${r.wet} of ${days.length} days produce runoff` },
            { label: 'Total runoff volume', value: round(r.sumQ * area * 10, 1), unit: 'm³', hint: `${round((r.sumQ * area) / 1000, 4)} ha·m over ${area} ha` },
            { label: 'Total rainfall', value: round(r.sumP, 2), unit: 'mm' },
            { label: 'Runoff coefficient', value: r.sumP > 0 ? round(r.sumQ / r.sumP, 3) : 0, hint: 'Total runoff / total rainfall' },
            ...setup,
          ],
          table: r.table,
        };
      }
      const { q } = scsRunoff(p, used, lambda);
      return [
        { label: 'Direct runoff depth Q', value: round(q, 2), unit: 'mm', hint: p > ia ? 'Q = (P − Ia)² / (P − Ia + S)' : 'The rainfall does not exceed Ia: no runoff' },
        { label: 'Runoff volume', value: round(q * area * 10, 1), unit: 'm³', hint: `1 mm over 1 ha = 10 m³; ${area} ha catchment` },
        { label: 'Runoff volume', value: round((q * area) / 1000, 4), unit: 'ha·m' },
        { label: 'Runoff coefficient Q/P', value: p > 0 ? round(q / p, 3) : 0 },
        ...setup,
        { label: 'Rainfall retained P − Q', value: round(p - q, 2), unit: 'mm', hint: p > ia ? `Ia ${round(ia, 2)} mm, then F = ${round(p - ia - q, 2)} mm after runoff begins` : 'All of it is abstraction' },
      ];
    },
    formula: 'CN(I) = 4.2·CN(II)/(10 − 0.058·CN(II));  CN(III) = 23·CN(II)/(10 + 0.13·CN(II))\nS = 25400/CN − 254 (mm);  Ia = λ·S\nQ = (P − Ia)²/(P − Ia + S) for P > Ia, else 0\nVolume = Q (mm) × area (ha) × 10 m³',
    note: 'Check the CN table against the NEH-4 or TR-55 edition that your syllabus follows, and note that some Indian texts use λ = 0.3. CN values are for the standard λ = 0.2. Each day of a series is treated as a separate storm, with no carry-over of soil moisture.',
  },

  // ---------- Environmental engineering ----------
  {
    id: 'water-treatment-unit-sizing', name: 'Water treatment unit sizing and chemical doses', type: 'calc', group: 'Environmental engineering',
    desc: 'Size sedimentation tanks, rapid sand filters, flash mixers and flocculators, and compute chlorine and alum doses.',
    keywords: ['sedimentation tank design', 'rapid sand filter design', 'flocculator design', 'flash mixer', 'g value velocity gradient', 'chlorine dose', 'bleaching powder', 'alum dose', 'surface overflow rate', 'detention time', 'water treatment plant', 'environmental engineering'],
    inputs: [
      S('mode', 'Unit', [['sed', 'Sedimentation tank'], ['filter', 'Rapid sand filter'], ['mix', 'Flash mixer and flocculator'], ['chem', 'Chlorine and alum dose']]),
      N('q', 'Plant flow Q', 10, { unit: 'MLD', gt: 0, max: 10000, help: 'Million litres per day' }),
      N('sor', 'Surface overflow rate', 40, { unit: 'm³/m²·d', gt: 0, max: 1000, help: 'Sedimentation mode' }),
      N('det', 'Detention time', 3, { unit: 'h', gt: 0, max: 48, help: 'Sedimentation mode' }),
      S('shape', 'Tank shape', [['rect', 'Rectangular'], ['circ', 'Circular']]),
      N('depth', 'Side water depth', 3.5, { unit: 'm', gt: 0, max: 20, help: 'Sedimentation mode' }),
      N('ratio', 'Tank length : breadth', 4, { gt: 0, max: 20, help: 'Rectangular tank' }),
      N('weirLoad', 'Weir loading', 300, { unit: 'm³/m·d', gt: 0, max: 10000, help: 'Sedimentation mode' }),
      N('rate', 'Filtration rate', 5, { unit: 'm/h', gt: 0, max: 50, help: 'Filter mode' }),
      N('fRatio', 'Filter length : breadth', 1.25, { gt: 0, max: 10, help: 'Filter mode' }),
      N('bwRate', 'Backwash rate', 36, { unit: 'm/h', gt: 0, max: 200, help: 'Filter mode' }),
      N('bwTime', 'Backwash time', 10, { unit: 'min', gt: 0, max: 120, help: 'Filter mode' }),
      N('temp', 'Water temperature', 20, { unit: '°C', min: 0, max: 40, help: 'Sets the viscosity for settling and mixing' }),
      N('gFlash', 'Flash mixer velocity gradient G', 700, { unit: 's⁻¹', gt: 0, max: 5000, help: 'Mixer mode' }),
      N('tFlash', 'Flash mixer detention', 30, { unit: 's', gt: 0, max: 600, help: 'Mixer mode' }),
      N('gFloc', 'Flocculator velocity gradient G', 50, { unit: 's⁻¹', gt: 0, max: 500, help: 'Mixer mode' }),
      N('tFloc', 'Flocculator detention', 20, { unit: 'min', gt: 0, max: 120, help: 'Mixer mode' }),
      N('demand', 'Chlorine demand', 1.2, { unit: 'mg/L', min: 0, max: 100, help: 'Dose mode' }),
      N('residual', 'Residual chlorine wanted', 0.5, { unit: 'mg/L', min: 0, max: 20, help: 'Dose mode' }),
      N('avail', 'Available chlorine in the bleaching powder', 30, { unit: '%', gt: 0, max: 100, help: 'Dose mode' }),
      N('alum', 'Alum dose', 30, { unit: 'mg/L', min: 0, max: 500, help: 'Dose mode' }),
    ],
    compute(v) {
      return { sed: sedimentationRows, filter: filterRows, mix: mixerRows, chem: chemicalRows }[v.mode](v);
    },
    formula: 'Sedimentation: A = Q/SOR and A = Q·detention/depth, adopt the larger; B = √(A/ratio), L = ratio·B, D = √(4A/π); weir length = Q/weir loading\nStokes: d = √(18μ·vs/(g(ρs − ρ))), vs = Q/A, ρs = 2650 kg/m³\nRapid sand filter: A = Q/rate, N = 1.22√Q (Q in MLD, at least 2 units); backwash volume = backwash rate × A/N × time\nMixers: V = Q·t, P = G²μV, GT = G·t, with μ = 2.414×10⁻⁵ × 10^(247.8/(T + 133.15)) Pa·s\nChlorine dose = demand + residual; kg/day = Q (m³/d) × dose/1000; bleaching powder = chlorine/(available fraction); alum kg/day = Q × dose/1000, alkalinity used ≈ 0.5 mg/L per mg/L of alum',
    note: 'Typical values are only starting points: the design criteria depend on the raw water and the governing manual (see the CPHEEO Manual on Water Supply and Treatment). Treat the results as preliminary sizing for study.',
  },

  // ---------- Open-channel flow ----------
  {
    id: 'open-channel-critical-normal-depth', name: 'Open channel: normal depth, critical depth and specific energy', type: 'calc', group: 'Open-channel flow',
    desc: 'Normal and critical depth, Froude number, specific energy and best section for rectangular, trapezoidal, triangular and circular channels.',
    keywords: ['normal depth calculator', 'critical depth', 'manning equation', 'froude number', 'specific energy', 'alternate depth', 'most economical section', 'best hydraulic section', 'open channel flow', 'canal design', 'hydraulics', 'gate civil'],
    inputs: [
      S('mode', 'Calculation', [['normal', 'Normal and critical depth from Q'], ['depth', 'Properties at a given depth'], ['best', 'Best hydraulic section for Q'], ['energy', 'Specific energy and alternate depth']]),
      S('shape', 'Channel shape', [['rect', 'Rectangular'], ['trap', 'Trapezoidal'], ['tri', 'Triangular'], ['circ', 'Circular pipe']], 'trap'),
      N('b', 'Bottom width b (pipe diameter D if circular)', 3, { unit: 'm', gt: 0, max: 1e4, help: 'Not used for a triangular channel or the best section' }),
      N('z', 'Side slope z (horizontal to 1 vertical)', 1.5, { min: 0, max: 20, help: 'Trapezoidal and triangular channels' }),
      N('q', 'Discharge Q', 10, { unit: 'm³/s', gt: 0, max: 1e5 }),
      N('s0', 'Bed slope S₀ (m/m)', 0.0004, { gt: 0, max: 1 }),
      N('n', 'Manning’s n', 0.015, { gt: 0, max: 0.2 }),
      N('y', 'Flow depth y', 1.2, { unit: 'm', gt: 0, max: 1e4, help: 'Given-depth and energy modes' }),
    ],
    compute({ mode, shape, b, z, q, s0, n, y }) {
      if (shape === 'tri' && !(z > 0)) fail('A triangular channel needs a side slope z above 0');
      const ch = { shape, b, z: shape === 'rect' ? 0 : z, q, s0, n };
      if (mode === 'best') return bestSectionRows(ch);
      if (shape === 'circ' && mode !== 'normal' && y >= b) fail('The depth must be less than the pipe diameter');
      const yc = criticalDepth(ch);
      if (yc == null) fail('This pipe is too small to carry the discharge with a free surface');
      if (mode === 'depth') return depthRows(ch, y, yc);
      if (mode === 'energy') return energyRows(ch, y, yc);
      return normalFlowRows(ch, yc);
    },
    formula: 'Manning: Q = (1/n)·A·R^(2/3)·S₀^(1/2), solved for the normal depth yn\nCritical depth: A³/T = Q²/g;  Fr = V/√(gA/T);  E = y + V²/2g (the alternate depth has the same E)\nRectangle A = by, P = b + 2y;  trapezoid A = (b + zy)y, T = b + 2zy, P = b + 2y√(1 + z²);  triangle A = zy², P = 2y√(1 + z²)\nCircle (θ = 2·acos(1 − 2y/D)): A = D²(θ − sin θ)/8, P = Dθ/2, T = D·sin(θ/2)\nBest section: rectangle b = 2y; trapezoid b = 2y(√(1 + z²) − z), both with R = y/2; triangle z = 1 (R = y/(2√2)); pipe half full (R = D/4)',
    note: 'Uniform flow in a prismatic channel with SI Manning’s n. A pipe is solved for free-surface flow only (the larger depth is not used when the pipe could carry the same flow at two depths).',
  },

  // ---------- Gas dynamics ----------
  {
    id: 'compressible-flow-isentropic-shock', name: 'Compressible flow: isentropic, normal and oblique shock', type: 'calc', group: 'Gas dynamics and aerospace',
    desc: 'Isentropic flow ratios, area ratio, choked mass flow and normal or oblique shock relations for any Mach number and γ.',
    keywords: ['isentropic flow calculator', 'mach number calculator', 'normal shock calculator', 'oblique shock', 'gas dynamics', 'area ratio', 'choked flow', 'nozzle flow', 'stagnation temperature', 'compressible flow', 'aerodynamics', 'gate ae'],
    inputs: [
      S('mode', 'Calculation', [['m', 'Isentropic from Mach number'], ['area', 'Isentropic from area ratio A/A*'], ['p', 'Isentropic from p/p₀'], ['normal', 'Normal shock from upstream Mach'], ['oblique', 'Oblique shock from M₁ and deflection angle']]),
      N('gamma', 'Ratio of specific heats γ', 1.4, { gt: 1, max: 1.7, help: 'Air 1.4; monatomic gases 1.67' }),
      N('M', 'Mach number M (upstream M₁ for shocks)', 2, { min: 0, max: 10, help: 'Mach, normal-shock and oblique-shock modes; a shock needs M above 1' }),
      N('aRatio', 'Area ratio A/A*', 1.6875, { min: 1, max: 1e4, help: 'Area-ratio mode' }),
      S('branch', 'Branch for A/A*', [['sup', 'Supersonic'], ['sub', 'Subsonic']]),
      N('pRatio', 'Pressure ratio p/p₀', 0.1278, { min: 0.0001, max: 1, help: 'p/p₀ mode' }),
      N('theta', 'Flow deflection angle θ', 10, { unit: '°', min: 0, max: 45, help: 'Oblique-shock mode' }),
      S('shockType', 'Oblique shock solution', [['weak', 'Weak'], ['strong', 'Strong']]),
      N('t0', 'Stagnation temperature T₀ (optional)', 300, { optional: true, unit: 'K', gt: 0, max: 1e5, help: 'Gives static T, speed of sound and velocity' }),
      N('p0', 'Stagnation pressure p₀ (optional)', 101.325, { optional: true, unit: 'kPa', gt: 0, max: 1e9, help: 'Gives static pressure and density' }),
      N('r', 'Gas constant R', 287, { unit: 'J/(kg·K)', gt: 0, max: 1e5, help: 'Air 287' }),
      N('aStar', 'Throat area A* (optional)', 10, { optional: true, unit: 'cm²', gt: 0, max: 1e9, help: 'With T₀ and p₀ gives the choked mass flow' }),
    ],
    compute({ mode, gamma: g, M, aRatio, branch, pRatio, theta, shockType, t0, p0, r, aStar }) {
      if (mode === 'normal' || mode === 'oblique') {
        if (!(M > 1)) fail('The upstream Mach number must be greater than 1 for a shock');
        let s = normalShock(M, g);
        const extra = [];
        if (mode === 'oblique') {
          const angles = obliqueAngles(M, theta, g);
          if (angles.detached) fail(`A deflection of ${theta}° is above the largest an attached shock can turn at M = ${M} (θmax = ${sig(angles.thetaMax, 4)}°): the shock detaches into a bow shock`);
          const beta = shockType === 'strong' ? angles.strong : angles.weak;
          s = obliqueShock(M, beta, theta, g);
          extra.push(
            { label: 'Shock angle β (weak solution)', value: sig(angles.weak), unit: '°' },
            { label: 'Shock angle β (strong solution)', value: sig(angles.strong), unit: '°' },
            { label: 'Largest deflection θmax at this Mach number', value: sig(angles.thetaMax), unit: '°' },
            { label: `Upstream normal Mach number M₁ₙ = M₁ sin β (${shockType} shock)`, value: sig(s.M1n) },
          );
        }
        return {
          rows: [
            { label: 'Downstream Mach number M₂', value: sig(s.M2), hint: `${regime(s.M2)} flow` },
            ...extra,
            { label: 'Static pressure ratio p₂/p₁', value: sig(s.p) },
            { label: 'Density ratio ρ₂/ρ₁', value: sig(s.rho) },
            { label: 'Temperature ratio T₂/T₁', value: sig(s.T) },
            { label: 'Stagnation pressure ratio p₀₂/p₀₁', value: sig(s.p0) },
            { label: 'Entropy rise Δs = −R ln(p₀₂/p₀₁)', value: sig(-r * Math.log(s.p0)), unit: 'J/(kg·K)' },
          ],
          table: shockTable(g, mode === 'oblique' ? `Normal-shock relations, γ = ${g} (use M₁ₙ for an oblique shock)` : `Normal-shock relations, γ = ${g}`),
        };
      }
      const Mach = mode === 'm' ? M : mode === 'p' ? machFromPressureRatio(pRatio, g) : machFromAreaRatio(aRatio, g, branch === 'sup');
      return {
        rows: [
          ...(mode === 'm' ? [] : [{ label: 'Mach number M', value: sig(Mach), hint: `${regime(Mach)} flow` }]),
          { label: 'Temperature ratio T/T₀', value: sig(temperatureRatio(Mach, g)) },
          ...isentropicRows(Mach, g, { t0, p0, r, aStar }),
        ],
        table: isentropicTable(g),
      };
    },
    formula: 'T₀/T = 1 + (γ−1)M²/2;  p₀/p = (T₀/T)^(γ/(γ−1));  ρ₀/ρ = (T₀/T)^(1/(γ−1))\nA/A* = (1/M)·[(2/(γ+1))(1 + (γ−1)M²/2)]^((γ+1)/(2(γ−1)));  Mach angle μ = asin(1/M)\nPrandtl–Meyer ν = √((γ+1)/(γ−1))·atan√((γ−1)(M²−1)/(γ+1)) − atan√(M²−1)\nChoked flow ṁ = (p₀A*/√T₀)·√(γ/R)·(2/(γ+1))^((γ+1)/(2(γ−1)))\nNormal shock: M₂² = (1 + (γ−1)M₁²/2)/(γM₁² − (γ−1)/2);  p₂/p₁ = 1 + 2γ(M₁²−1)/(γ+1);  ρ₂/ρ₁ = (γ+1)M₁²/((γ−1)M₁²+2);  T₂/T₁ = (p₂/p₁)/(ρ₂/ρ₁)\nOblique shock: tan θ = 2 cot β (M₁² sin²β − 1)/(M₁²(γ + cos 2β) + 2), solved for β; then M₁ₙ = M₁ sin β and M₂ = M₂ₙ/sin(β − θ)',
    note: 'Perfect gas with constant γ. The inverse area-ratio and oblique-shock problems are solved numerically. Educational calculator, not for design.',
  },
];
