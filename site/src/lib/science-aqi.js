// Air Quality Index breakpoint tables. Each band: [C_low, C_high, I_low, I_high].

/**
 * India National AQI (CPCB, "National Air Quality Index", Control of Urban Pollution Series CUPS/82/2014-15).
 * The published Severe band is open-ended ("430+" etc.); like CPCB's calculator sheet we extend it by the width of
 * the Very poor band so it maps onto 401–500, and report "500+" beyond that.
 */
export const CPCB = {
  pm10: ['PM10', 'µg/m³', '24-hour', [[0, 50, 0, 50], [51, 100, 51, 100], [101, 250, 101, 200], [251, 350, 201, 300], [351, 430, 301, 400], [431, 510, 401, 500]]],
  pm25: ['PM2.5', 'µg/m³', '24-hour', [[0, 30, 0, 50], [31, 60, 51, 100], [61, 90, 101, 200], [91, 120, 201, 300], [121, 250, 301, 400], [251, 380, 401, 500]]],
  no2: ['NO₂', 'µg/m³', '24-hour', [[0, 40, 0, 50], [41, 80, 51, 100], [81, 180, 101, 200], [181, 280, 201, 300], [281, 400, 301, 400], [401, 520, 401, 500]]],
  o3: ['O₃', 'µg/m³', '8-hour', [[0, 50, 0, 50], [51, 100, 51, 100], [101, 168, 101, 200], [169, 208, 201, 300], [209, 748, 301, 400], [749, 1288, 401, 500]]],
  co: ['CO', 'mg/m³', '8-hour', [[0, 1, 0, 50], [1.1, 2, 51, 100], [2.1, 10, 101, 200], [10.1, 17, 201, 300], [17.1, 34, 301, 400], [34.1, 51, 401, 500]]],
  so2: ['SO₂', 'µg/m³', '24-hour', [[0, 40, 0, 50], [41, 80, 51, 100], [81, 380, 101, 200], [381, 800, 201, 300], [801, 1600, 301, 400], [1601, 2400, 401, 500]]],
  nh3: ['NH₃', 'µg/m³', '24-hour', [[0, 200, 0, 50], [201, 400, 51, 100], [401, 800, 101, 200], [801, 1200, 201, 300], [1201, 1800, 301, 400], [1801, 2400, 401, 500]]],
  pb: ['Pb (lead)', 'µg/m³', '24-hour', [[0, 0.5, 0, 50], [0.51, 1, 51, 100], [1.1, 2, 101, 200], [2.1, 3, 201, 300], [3.1, 3.5, 301, 400], [3.51, 4, 401, 500]]],
};

export const CPCB_CATS = [
  [50, 'Good', 'Minimal impact'],
  [100, 'Satisfactory', 'Minor breathing discomfort to sensitive people'],
  [200, 'Moderately polluted', 'Breathing discomfort to people with lung or heart disease, children and older adults'],
  [300, 'Poor', 'Breathing discomfort to most people on prolonged exposure'],
  [400, 'Very poor', 'Respiratory illness on prolonged exposure'],
  [Infinity, 'Severe', 'Affects healthy people and seriously impacts those with existing diseases'],
];

/**
 * US EPA AQI (40 CFR Part 58 Appendix G, Table 2, as revised 7 Feb 2024). The 4th element is the number of
 * decimals the concentration is truncated to before lookup.
 */
export const EPA = {
  pm25: ['PM2.5', 'µg/m³', '24-hour', [[0, 9, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]], 1],
  pm10: ['PM10', 'µg/m³', '24-hour', [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]], 0],
  o3: ['O₃ (8-hour)', 'ppm', '8-hour', [[0, 0.054, 0, 50], [0.055, 0.07, 51, 100], [0.071, 0.085, 101, 150], [0.086, 0.105, 151, 200], [0.106, 0.2, 201, 300]], 3],
  o31: ['O₃ (1-hour)', 'ppm', '1-hour', [[0.125, 0.164, 101, 150], [0.165, 0.204, 151, 200], [0.205, 0.404, 201, 300], [0.405, 0.604, 301, 500]], 3],
  co: ['CO', 'ppm', '8-hour', [[0, 4.4, 0, 50], [4.5, 9.4, 51, 100], [9.5, 12.4, 101, 150], [12.5, 15.4, 151, 200], [15.5, 30.4, 201, 300], [30.5, 50.4, 301, 500]], 1],
  so2: ['SO₂', 'ppb', '1-hour', [[0, 35, 0, 50], [36, 75, 51, 100], [76, 185, 101, 150], [186, 304, 151, 200], [305, 604, 201, 300], [605, 1004, 301, 500]], 0],
  no2: ['NO₂', 'ppb', '1-hour', [[0, 53, 0, 50], [54, 100, 51, 100], [101, 360, 101, 150], [361, 649, 151, 200], [650, 1249, 201, 300], [1250, 2049, 301, 500]], 0],
};

export const EPA_CATS = [
  [50, 'Good', 'Air quality is satisfactory'],
  [100, 'Moderate', 'Unusually sensitive people should limit prolonged exertion'],
  [150, 'Unhealthy for sensitive groups', 'Sensitive groups may experience health effects'],
  [200, 'Unhealthy', 'Everyone may begin to experience health effects'],
  [300, 'Very unhealthy', 'Health alert: increased risk for everyone'],
  [Infinity, 'Hazardous', 'Emergency conditions: everyone is likely to be affected'],
];

/**
 * Linear interpolation inside the matching band: I = (Ih − Il)/(Ch − Cl)·(C − Cl) + Il, rounded to an integer.
 * Returns null below the table (e.g. 1-hour ozone below 0.125 ppm) and { index: 500, beyond: true } above it.
 */
export function subIndex(bands, c, dp = null) {
  const x = dp == null ? c : Math.floor(c * 10 ** dp + 1e-9) / 10 ** dp;
  if (x < bands[0][0]) return null;
  const b = bands.find((r) => x <= r[1]);
  if (!b) return { index: 500, beyond: true };
  const [cl, ch, il, ih] = b;
  return { index: Math.max(il === 0 ? 0 : il - 1, Math.round(il + ((ih - il) / (ch - cl)) * (x - cl))), beyond: false };
}

export const category = (cats, i) => cats.find(([max]) => i <= max);
