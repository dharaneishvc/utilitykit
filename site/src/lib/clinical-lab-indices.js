// Derived lab indices: lipids, insulin resistance, liver fibrosis scores, INR and transferrin saturation. Pure helpers: no DOM access.

// mg/dL per mmol/L (cholesterol 386.65 g/mol; triglycerides as triolein, 885.4 g/mol)
const CHOLESTEROL_MGDL = 38.67;
const TRIGLYCERIDE_MGDL = 88.57;

export const friedewald = (tc, hdl, tg) => tc - hdl - tg / 5;

/** A warning when an LDL estimate is outside the triglyceride range its equation was validated for, or is negative. */
export const ldlNote = (ldl, tg, limit) => (tg > limit ? `Not valid above triglycerides of ${limit} mg/dL` : ldl < 0 ? 'Negative, so not valid' : undefined);

/** Sampson (NIH) equation, all in mg/dL; validated up to triglycerides of 800 mg/dL. */
export const sampson = (tc, hdl, tg) => tc / 0.948 - hdl / 0.971 - (tg / 8.56 + (tg * (tc - hdl)) / 2140 - (tg * tg) / 16100) - 9.44;

/** Atherogenic index of plasma: log₁₀ of the molar triglyceride ÷ HDL ratio. */
export const aip = (tg, hdl) => Math.log10(tg / TRIGLYCERIDE_MGDL / (hdl / CHOLESTEROL_MGDL));

export const aipClass = (v) => (v < 0.11 ? 'Low cardiovascular risk (below 0.11)' : v <= 0.21 ? 'Intermediate risk (0.11–0.21)' : 'High risk (above 0.21)');

export const homaIr = (glucose, insulin) => (glucose * insulin) / 405;
/** HOMA-β in %, defined only for a fasting glucose above 63 mg/dL. */
export const homaBeta = (glucose, insulin) => (360 * insulin) / (glucose - 63);
export const quicki = (glucose, insulin) => 1 / (Math.log10(insulin) + Math.log10(glucose));

export const fib4 = (age, ast, alt, platelets) => (age * ast) / (platelets * Math.sqrt(alt));

/** The lower cut-off is 2.0 from the age of 65. */
export function fib4Class(v, age) {
  const low = age >= 65 ? 2 : 1.3;
  return v < low ? `Low risk of advanced fibrosis (below ${low})` : v > 2.67 ? 'High risk of advanced fibrosis (above 2.67)' : `Indeterminate (${low}–2.67): needs elastography or another test`;
}

export const apri = (ast, uln, platelets) => (ast / uln / platelets) * 100;

export const apriClass = (v) => (v < 0.5 ? 'Significant fibrosis unlikely (below 0.5)'
  : v > 2 ? 'Cirrhosis likely (above 2)' : v > 1.5 ? 'Significant fibrosis likely (above 1.5)' : 'Indeterminate (0.5–1.5)');

export const deRitisClass = (v) => (v < 1 ? 'Below 1: typical of viral hepatitis and fatty liver'
  : v > 2 ? 'Above 2: suggests alcohol-related liver disease' : '1–2: not specific');

export const inr = (pt, normalPt, isi) => (pt / normalPt) ** isi;

export const transferrinSaturation = (iron, tibc) => (iron / tibc) * 100;

export const tsatClass = (v) => (v < 20 ? 'Below 20%: suggests iron deficiency' : v > 45 ? 'Above 45%: iron overload is possible' : 'Usual range (20–45%)');
