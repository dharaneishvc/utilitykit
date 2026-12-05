// Language reference tables: English grammar and vocabulary charts and the Greek alphabet.

import { IRREGULAR_VERBS, TENSES, SPEECH_RULES } from '../lib/reference-english.js';
import { ABBREVIATIONS } from '../lib/reference-tables-abbreviations.js';
import { ANIMAL_HEAD, ANIMALS } from '../lib/reference-tables-b-animals.js';

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });



const split = (text) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()));

export default [
  table('irregular-verbs-table', 'Irregular verbs table (V1, V2, V3)', 'English grammar',
    'Common irregular English verbs with past simple, past participle, Hindi meanings and UK/US variants.',
    ['irregular verbs', 'v1 v2 v3', 'three forms of verb', 'verb forms list', 'past participle list', 'past tense table', 'kriya ke roop', 'iregular verbs', 'english grammar class 6', 'ssc english', 'irregular verbs with hindi meaning'],
    ['Base (V1)', 'Past (V2)', 'Past participle (V3)', 'Hindi meaning · notes'], IRREGULAR_VERBS,
    { note: 'Checked against the Oxford and Cambridge irregular-verb lists. Where two forms are shown, both are correct; UK and US in the notes say where usage differs.' }),

  table('tenses-chart-with-passive-voice', 'Tenses chart with passive voice', 'English grammar',
    'All 12 tenses with structure, use, example and passive form, plus modal passives.',
    ['tenses chart', '12 tenses', 'tense formula', 'present perfect continuous', 'active and passive voice', 'passive voice rules', 'passive voice chart', 'english grammar', 'ssc english', 'kaal', 'vachya'],
    ['Tense or form', 'Structure', 'Use', 'Active example', 'Passive (structure · example)'], TENSES,
    { note: 'S = subject, V1 = base verb, V2 = past simple, V3 = past participle. The object of the active sentence becomes the subject of the passive; add by + doer only when the doer matters. Modals: can, could, may, might, must, should, would, ought to. Passives of the perfect continuous and future continuous tenses are rarely used.' }),

  table('direct-indirect-speech-rules', 'Direct and indirect speech rules', 'English grammar',
    'Rules for changing direct to indirect speech: tense, pronoun, time and place words and reporting verbs.',
    ['direct and indirect speech', 'reported speech', 'narration rules', 'direct indirect narration', 'reporting verb', 'tense change rules', 'ssc english', 'class 10 english grammar', 'pratyaksh apratyaksh kathan', 'narration change'],
    ['Category', 'Direct speech', 'Indirect speech', 'Example'], SPEECH_RULES,
    { note: 'Tense and time-word changes apply when the reporting verb is in the past. Pronoun changes follow the sense, and time and place words may stay as they are if the reporter is at the same time and place.' }),

  table('abbreviations-and-full-forms', 'Abbreviations and full forms', 'English vocabulary',
    'Computer, banking, finance and general-awareness abbreviations with full forms in A to Z order.',
    ['full forms', 'abbreviations', 'computer abbreviations', 'banking full forms', 'neft rtgs imps', 'computer awareness', 'bank exam gk', 'sankshepakshar', 'upi full form', 'ibps general awareness', 'ssc full forms', 'banking and finance terms'],
    ['Abbreviation', 'Full form', 'Area'], ABBREVIATIONS,
    { note: 'Static expansions as used in computer, banking and general-awareness syllabi: no rates, dates or office-holders. Where one abbreviation has two meanings (NIC, BIS, RRB) each appears under its own area. Each body keeps its own spelling (Organization or Organisation). Names change over time, so check the body\'s own website for its current official name.' }),

  table('animal-names-young-sounds-table', 'Animals: male, female, young one, sound, home and group', 'English vocabulary',
    'Animals with male, female, young one, sound, home and group names, plus Hindi names, for quizzes and early learning.',
    ['animal young ones names', 'sounds of animals', 'homes of animals', 'collective nouns for animals', 'male and female animal names', 'baby animals names', 'animals and their homes', 'animal sounds chart', 'pashu pakshi ke naam', 'evs animals'],
    ANIMAL_HEAD, ANIMALS,
    { note: 'Everyday vocabulary lists. A dash means there is no standard word, and a second word in brackets is another accepted one. Group names such as a pride of lions or a murder of crows are traditional terms for fun and quizzes, not scientific ones.' }),

  {
    id: 'greek-alphabet', name: 'Greek alphabet', type: 'table', group: 'Scripts and codes',
    desc: 'All 24 Greek letters, upper and lower case, with names, transliteration and common uses in maths and science.',
    keywords: ['greek alphabet', 'greek letters', 'alpha beta gamma', 'math symbols', 'sigma', 'omega', 'lambda'],
    head: ['Upper', 'Lower', 'Name', 'Latin', 'Common use'],
    rows: split(`Α|α|Alpha|a|angles, alpha particles, significance level
Β|β|Beta|b|angles, beta particles, regression coefficients
Γ|γ|Gamma|g|gamma rays, Lorentz factor, gamma function
Δ|δ|Delta|d|change (Δ), small change (δ), discriminant
Ε|ε|Epsilon|e|small quantity, permittivity, strain
Ζ|ζ|Zeta|z|damping ratio, Riemann zeta function
Η|η|Eta|ē|efficiency, viscosity
Θ|θ|Theta|th|angles, temperature
Ι|ι|Iota|i|unit vector (rare)
Κ|κ|Kappa|k|thermal conductivity, curvature
Λ|λ|Lambda|l|wavelength, eigenvalues, decay constant
Μ|μ|Mu|m|micro-, mean, friction coefficient
Ν|ν|Nu|n|frequency, kinematic viscosity, Poisson's ratio
Ξ|ξ|Xi|x|random variable, damping ratio
Ο|ο|Omicron|o|big-O notation (O)
Π|π|Pi|p|3.14159…, product (Π)
Ρ|ρ|Rho|r|density, resistivity, correlation
Σ|σ / ς|Sigma|s|sum (Σ), standard deviation, stress
Τ|τ|Tau|t|time constant, torque, shear stress
Υ|υ|Upsilon|u / y|velocity (rare)
Φ|φ|Phi|ph|golden ratio, magnetic flux, angles
Χ|χ|Chi|ch|chi-squared test, susceptibility
Ψ|ψ|Psi|ps|wave function, stream function
Ω|ω|Omega|ō|ohm (Ω), angular velocity (ω)`),
  },
];
