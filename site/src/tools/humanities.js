// Humanities and social sciences: electoral systems, law, history, logic and library research.
// The logic and the reference data live in lib/humanities-*.js; the tools here only declare inputs and wording.

import { N, I, T, TA, S } from '../lib/inputs.js';
import { MAX_PARTIES, seatOutput } from '../lib/humanities-seats.js';
import { MAX_CANDIDATES, MAX_LINES, votingReport } from '../lib/humanities-voting.js';
import { polityRows } from '../lib/humanities-polity.js';
import { deadlineOutput } from '../lib/humanities-law.js';
import { MAXIMS } from '../lib/humanities-maxims.js';
import { historyOutput } from '../lib/humanities-history.js';
import { MAX_PREMISES, MAX_VARS, logicOutput } from '../lib/humanities-logic.js';
import { LOGIC_ROWS } from '../lib/humanities-fallacies.js';
import { parseCounts, authorOutput, impactOutput, bradfordOutput } from '../lib/humanities-library.js';
import { rowsOf } from '../lib/humanities-text.js';

// Topics declared for the humanities subject in categories.js.
const POLITICS = 'Political science';
const LAW = 'Law';
const HISTORY = 'History';
const LOGIC = 'Logic and philosophy';
const LIBRARY = 'Library and research';

const table = (id, name, group, desc, keywords, head, rows, note) => ({ id, name, type: 'table', group, desc, keywords, head, rows, note });
const optionalText = (factory, id, label, value, o) => factory(id, label, value, { required: false, ...o });

export default [
  {
    id: 'seat-apportionment-calculator', name: 'Seat allocation calculator (D’Hondt, Sainte-Laguë, Hare, Droop)', type: 'calc', group: POLITICS,
    desc: 'Allocate seats from votes or populations by D’Hondt, Sainte-Laguë, largest remainder or Huntington–Hill, with Gallagher index.',
    keywords: ['seat allocation calculator', 'D’Hondt method', 'Sainte-Laguë method', 'largest remainder method', 'Hare quota', 'Droop quota', 'proportional representation', 'apportionment', 'Huntington–Hill', 'Gallagher index', 'effective number of parties', 'anupatik pratinidhitva'],
    inputs: [
      TA('parties', 'Parties and votes', 'A, 100000\nB, 80000\nC, 30000\nD, 20000', { maxLength: 4000, help: `One party per line as "name, votes" or "name, votes, actual seats". Up to ${MAX_PARTIES} lines. Populations work the same way.` }),
      I('seats', 'Seats to allocate', 8, { min: 1, max: 1000 }),
      S('method', 'Method', [['dhondt', 'D’Hondt (Jefferson)'], ['sainte-lague', 'Sainte-Laguë (Webster)'], ['modified-sl', 'Modified Sainte-Laguë (first divisor 1.4)'], ['hare', 'Hare quota, largest remainder (Hamilton)'], ['droop', 'Droop quota, largest remainder'], ['huntington-hill', 'Huntington–Hill']]),
      N('threshold', 'Threshold', 0, { unit: '% of valid votes', min: 0, max: 50, help: 'Parties below this share of the valid votes are removed first' }),
    ],
    compute: seatOutput,
    formula: 'Highest averages: each seat goes to the party with the largest quotient v ÷ d(s), where s is the seats it already holds and d(s) = s + 1 (D’Hondt), 2s + 1 (Sainte-Laguë), 1.4 then 3, 5, 7… (modified), or v ÷ √(s(s + 1)) after one seat for every qualifying party (Huntington–Hill).\nLargest remainder: quota Q = V ÷ S (Hare) or ⌊V ÷ (S + 1)⌋ + 1 (Droop); each party gets ⌊v ÷ Q⌋ seats and the rest go to the largest remainders.\nGallagher LSq = √(½ Σ(vᵢ% − sᵢ%)²); effective number of parties = 1 ÷ Σpᵢ² (Laakso–Taagepera).',
    note: 'Educational: real electoral laws differ in thresholds, tie-breaks, bonus seats and quotas, so these results are not official counts. The Gallagher index and the effective number of parties use all valid votes, including parties below the threshold. Sources: Gallagher and Mitchell (eds), The Politics of Electoral Systems; Balinski and Young, Fair Representation.',
  },

  {
    id: 'voting-methods-calculator', name: 'Voting methods calculator (plurality, runoff, IRV, Borda, Condorcet)', type: 'calc', group: POLITICS,
    desc: 'Find the winner under plurality, runoff, ranked-choice (IRV), Borda, Copeland and approval rules from ranked ballots.',
    keywords: ['voting methods', 'ranked choice voting', 'instant runoff voting', 'IRV', 'Borda count', 'Condorcet winner', 'Copeland method', 'plurality', 'runoff election', 'social choice theory', 'Arrow impossibility', 'preference ballot'],
    inputs: [
      TA('ballots', 'Ballots', '42: A > B > C > D\n26: B > C > D > A\n15: C > D > B > A\n17: D > C > B > A', { maxLength: 4000, help: `One group of identical ballots per line, as "voters: first > second > third". A ballot may rank only some candidates; unranked ones sit below all ranked ones. Up to ${MAX_CANDIDATES} candidates and ${MAX_LINES} lines.` }),
      I('approve', 'Choices each voter approves', 2, { min: 1, max: MAX_CANDIDATES - 1, help: 'For approval voting: each voter approves their top k choices' }),
    ],
    compute: ({ ballots, approve }) => votingReport(ballots, approve),
    formula: 'Plurality: most first preferences. Runoff: a first-round majority wins, otherwise the top two meet head to head. IRV: drop the candidate with the fewest first preferences and pass those ballots to their next listed choice, until one candidate has more than half of the live ballots.\nBorda: n − 1 … 0 points by rank (unranked candidates share the leftover points). Condorcet winner: beats every rival head to head; Copeland score = pairwise wins − losses. Approval: each voter approves their top k choices.',
    note: 'Educational: real elections follow their own statutes for ties and incomplete ballots. Ties are reported, not hidden; a tie for elimination in IRV is broken by earlier rounds, then by the order of first appearance. Sources: Taylor and Pacelli, Mathematics and Politics; Brams and Fishburn, Approval Voting; Arrow (1951).',
  },

  {
    id: 'indian-polity-numbers-calculator', name: 'Indian electoral college, STV quota and parliamentary majorities', type: 'calc', group: POLITICS,
    desc: 'Value of MLA and MP votes, electoral college total, STV quota for Rajya Sabha polls, and simple, absolute or special majorities.',
    keywords: ['value of MLA vote', 'value of MP vote', 'electoral college president election', 'STV quota', 'Droop quota', 'Rajya Sabha election quota', 'single transferable vote', 'absolute majority', 'special majority', 'effective majority', 'quorum Parliament', 'polity numericals'],
    inputs: [
      S('mode', 'What to find', [['mla', 'Value of an MLA’s vote'], ['mp', 'Value of an MP’s vote and the electoral college'], ['stv', 'STV quota (Rajya Sabha election)'], ['majority', 'Majorities in a House']]),
      I('pop', 'State population as prescribed', 66500000, { min: 1, max: 1e10, help: 'MLA vote: the population the rules prescribe for the election' }),
      I('mlas', 'Elected members of the Legislative Assembly', 200, { min: 1, max: 10000, help: 'MLA vote' }),
      I('divisor', 'Divisor', 1000, { min: 1, max: 1e6, help: 'MLA vote: the Constitution counts in multiples of one thousand' }),
      I('mlaTotal', 'Total value of all MLAs’ votes', 540000, { min: 1, max: 1e9, help: 'MP vote: the sum over all the States' }),
      I('mps', 'Elected MPs of both Houses', 776, { min: 1, max: 10000, help: 'MP vote' }),
      I('voters', 'Valid votes', 200, { min: 1, max: 1e7, help: 'STV quota: the number of voters whose votes are valid' }),
      I('seats', 'Seats to fill', 3, { min: 1, max: 1000, help: 'STV quota' }),
      I('weight', 'Value of one vote', 100, { min: 1, max: 1e6, help: 'STV quota: each vote is counted at this value' }),
      I('strength', 'Total strength of the House', 543, { min: 1, max: 100000, help: 'Majorities' }),
      I('vacant', 'Vacancies', 3, { min: 0, max: 100000, help: 'Majorities' }),
      I('present', 'Members present', 460, { min: 0, max: 100000, help: 'Majorities' }),
      I('abstain', 'Members present but not voting', 10, { min: 0, max: 100000, help: 'Majorities' }),
      I('specialNum', 'Special majority: numerator', 2, { min: 1, max: 100, help: 'Majorities: the fraction of those present and voting, 2/3 by default' }),
      I('specialDen', 'Special majority: denominator', 3, { min: 1, max: 100, help: 'Majorities' }),
      I('quorumDiv', 'Quorum: share of the strength', 10, { min: 1, max: 1000, help: 'Majorities: the quorum is 1 ÷ this number of the strength, rounded up' }),
    ],
    compute: (v) => ({ rows: polityRows(v) }),
    formula: 'MLA vote: whole multiples of 1000 in (state population ÷ elected members), plus 1 if the remainder is at least 500. MP vote: total value of the MLAs’ votes ÷ elected MPs; a fraction above one-half counts as one and other fractions are dropped. Electoral college = MLAs’ votes + MPs’ votes.\nSTV quota (Droop) = ⌊valid votes × value of a vote ÷ (seats + 1)⌋ + 1.\nSimple majority: more than half of those present and voting. Absolute: more than half of the total strength. Effective: more than half of the strength less vacancies. Special: the fraction (2/3) of those present and voting, and at least an absolute majority. Quorum: strength ÷ 10, rounded up.',
    note: 'Educational. Constitutional provisions, census figures and thresholds are amended from time to time, so every constant here is an input: check the current rule. These are study methods in the style of Articles 55, 80, 100 and 368; the Election Commission and the House rules govern real counts.',
  },

  table('legal-maxims-table', 'Legal maxims and Latin terms', LAW,
    'Legal maxims and Latin terms with plain meanings, the branch of law where each is used and a short example.',
    ['legal maxims', 'Latin maxims', 'law maxims list', 'res ipsa loquitur', 'mens rea actus reus', 'ex parte', 'sub judice', 'res judicata', 'CLAT legal terms', 'ab initio', 'obiter dicta', 'nyayik suktiyan'],
    ['Maxim', 'Meaning', 'Area', 'Plain example'], () => rowsOf(MAXIMS).sort((a, b) => a[0].localeCompare(b[0], 'en')),
    'Study reference in plain words, sorted A to Z; type an area (tort, contract, evidence …) in the filter. Meanings are general and not legal advice: how a maxim applies depends on the law and the court.'),

  {
    id: 'legal-deadline-calculator', name: 'Legal deadline and notice period calculator', type: 'calc', group: LAW,
    desc: 'Last date to reply, file or comply: count days, weeks or months, exclude day one, roll over weekends and holidays, chain periods.',
    keywords: ['limitation period calculator', 'last date to file', 'notice period last date', 'days from date', 'legal deadline', '30 days from receipt', 'exclude first day', 'next working day', '90 days notice', 'appeal period', 'due date', 'samay seema'],
    inputs: [
      { id: 'start', label: 'Event date', type: 'date', value: 'today', help: 'For example the day a notice was received or an order was passed' },
      TA('periods', 'Periods', '30 days\n15 days', { maxLength: 500, help: 'One per line: a number and a unit (days, weeks, months, years or working days). Each period starts when the previous one ends. Up to 8 lines.' }),
      S('first', 'First day', [['exclude', 'Exclude the first day'], ['include', 'Include the first day']]),
      S('offdays', 'Weekly off days', [['sat-sun', 'Saturday and Sunday'], ['sun', 'Sunday only'], ['fri-sat', 'Friday and Saturday'], ['none', 'None']]),
      S('roll', 'If the last day is an off day or holiday', [['next', 'Move to the next working day'], ['previous', 'Move to the previous working day'], ['none', 'No change']]),
      optionalText(TA, 'holidays', 'Holidays', '', { maxLength: 2000, help: 'Optional: dates as YYYY-MM-DD, one per line. Up to 100.' }),
    ],
    compute: deadlineOutput,
    formula: 'Days: last day = event date + n (first day excluded) or + n − 1 (first day included). Weeks: 7n days.\nMonths and years: the same day number in the target month, clamped to the month end (31 Jan + 1 month = 28 or 29 Feb), minus one day if the first day is included.\nWorking days: count only days that are not off days or listed holidays.\nA last day on an off day or holiday moves to the next (or previous) working day; the next period then starts after that adjusted day.',
    note: 'Educational estimate, not legal advice. The governing statute, court calendar, service rules and the meaning of "month" decide the real deadline, so check the current rule. Excluding the first day follows the idea in the General Clauses Act, 1897 (s. 9) and the Limitation Act, 1963 (s. 12); moving a closed last day to the next working day follows the Limitation Act (s. 4). No statutory period is built in: every period is typed.',
  },

  {
    id: 'historical-year-calculator', name: 'Historical year calculator (BCE and CE, centuries, eras)', type: 'calc', group: HISTORY,
    desc: 'Years between BCE and CE dates (no year zero), century and millennium of a year, and the same year in Kali Yuga, Saka and other eras.',
    keywords: ['BCE to CE calculator', 'years between BC and AD', 'century of a year', 'what century is', 'year zero', 'era converter', 'Kali Yuga year', 'Buddha Nirvana year', 'Gupta era', 'Bengali San', 'Buddhist era', 'itihas varsh ganana'],
    inputs: [
      S('mode', 'What to find', [['between', 'Years between two years'], ['add', 'Add or subtract years'], ['century', 'Century and millennium of a year'], ['era', 'The year in other eras']]),
      I('y1', 'Year', 326, { min: 1, max: 100000, help: 'The first year (every mode)' }),
      S('e1', 'Era of the year', ['BCE', 'CE']),
      I('y2', 'Second year', 1947, { min: 1, max: 100000, help: 'Years between two years' }),
      S('e2', 'Era of the second year', ['BCE', 'CE'], 'CE'),
      I('n', 'Years to add or subtract', 500, { min: 0, max: 100000, help: 'Add or subtract years' }),
      S('dir', 'Direction', [['later', 'Later (add)'], ['earlier', 'Earlier (subtract)']]),
      I('century', 'Century to look up', null, { optional: true, min: 1, max: 1000, help: 'Optional, in the century mode: shows the years that century covers, in the era chosen above' }),
    ],
    compute: historyOutput,
    formula: 'Astronomical numbering: CE year y → y; BCE year y → 1 − y, so 1 BCE = 0, and the years between two dates are the difference of the astronomical numbers.\nCentury = ⌈y ÷ 100⌉ and millennium = ⌈y ÷ 1000⌉ within the same era (BCE counts backwards). Decade: the 320s BCE are 329–320 BCE.\nEra year = astronomical year + offset, for example Kali Yuga + 3102 (after the era’s new year) or + 3101 (before it).',
    note: 'Everyday dating has no year 0: 1 BCE is followed by 1 CE. Era new years fall at different times of the year, so era values are year-level (±1). The dating of some epochs, such as the Buddha’s Nirvana, is debated. Sources: Sircar, Indian Epigraphy; Basham, The Wonder That Was India; Meeus, Astronomical Algorithms.',
  },

  {
    id: 'propositional-logic-checker', name: 'Propositional logic checker (truth table, validity, equivalence)', type: 'calc', group: LOGIC,
    desc: 'Truth table for statements using ¬ ∧ ∨ → ↔; classifies a statement, tests equivalence and checks argument validity with counterexamples.',
    keywords: ['truth table', 'propositional logic', 'tautology', 'contradiction', 'contingency', 'logical equivalence', 'argument validity', 'modus ponens', 'modus tollens', 'implication', 'biconditional', 'logic calculator'],
    inputs: [
      S('mode', 'What to check', [['validity', 'Validity of an argument'], ['equivalence', 'Equivalence of two statements'], ['classify', 'Classify one statement']]),
      optionalText(TA, 'premises', 'Premises', 'p -> q\nq -> r', { maxLength: 1500, help: `Argument mode: one premise per line, up to ${MAX_PREMISES}. Not: ~ ! ¬ · and: & ∧ · or: | ∨ · xor: ^ · implies: -> → · iff: <-> ↔ (words and, or, not, implies, iff also work; 1 and 0 are true and false). Up to ${MAX_VARS} letters.` }),
      optionalText(T, 'conclusion', 'Conclusion', 'p -> r', { maxLength: 300, help: 'Argument mode' }),
      optionalText(T, 'expr', 'Statement', '(p -> q) & (q -> r) -> (p -> r)', { maxLength: 300, help: 'Classify mode, or the first statement in equivalence mode' }),
      optionalText(T, 'expr2', 'Second statement', '~q -> ~p', { maxLength: 300, help: 'Equivalence mode' }),
    ],
    compute: logicOutput,
    formula: 'Evaluate all 2ⁿ assignments of the letters. An argument is valid when no row makes every premise true and the conclusion false. Two statements are equivalent when their columns match in every row. A statement is a tautology if every row is true, a contradiction if none is, and a contingency otherwise.\nStrongest to weakest: ¬, ∧, ⊕ (^), ∨, →, ↔; → is right-associative, so p → q → r means p → (q → r).',
    note: 'Educational. The named forms (modus ponens, modus tollens, hypothetical and disjunctive syllogism, and the fallacies affirming the consequent and denying the antecedent) are matched on the shape of the statements, whatever the order of the premises. Sources: Copi and Cohen, Introduction to Logic; Hurley, A Concise Introduction to Logic; Rosen, Discrete Mathematics.',
  },

  table('logic-forms-and-fallacies-table', 'Valid argument forms and logical fallacies', LOGIC,
    'Valid argument forms, logical equivalences, and formal and informal fallacies, each with a pattern or definition and an example.',
    ['logical fallacies', 'informal fallacies', 'formal fallacies', 'argument forms', 'rules of inference', 'modus ponens', 'ad hominem', 'straw man', 'slippery slope', 'De Morgan laws', 'critical thinking', 'tark dosh'],
    ['Type', 'Name', 'Pattern or definition', 'Example'], () => rowsOf(LOGIC_ROWS),
    'Study summary with examples written for teaching. P, Q, R, S stand for statements (in syllogisms S, P and M are classes); ∴ means “therefore”, ¬ “not”, ∧ “and”, ∨ “or”, → “if … then”, ↔ “if and only if”, ≡ “is equivalent to”. A fallacious argument can still have a true conclusion: the fault is that the premises do not establish it. Sources: Copi and Cohen, Introduction to Logic; Hurley, A Concise Introduction to Logic; Walton, Informal Logic.'),

  {
    id: 'bibliometrics-calculator', name: 'Bibliometrics: h-index, g-index, impact factor and Bradford zones', type: 'calc', group: LIBRARY,
    desc: 'h-index, g-index, i10 and m-quotient from citation counts, journal impact factor, and Bradford zones for journal yields.',
    keywords: ['h-index calculator', 'g-index', 'i10 index', 'impact factor calculator', 'citation metrics', 'm-quotient', 'Bradford’s law', 'bibliometrics', 'scientometrics', 'Google Scholar index', 'research metrics', 'UGC NET library science'],
    inputs: [
      S('mode', 'What to find', [['author', 'Author indices (h, g, i10, m)'], ['journal', 'Journal impact factor'], ['bradford', 'Bradford zones']]),
      optionalText(TA, 'cites', 'Citations per paper', '45, 32, 21, 18, 12, 9, 7, 5, 3, 2, 1, 0', { maxLength: 30000, help: 'Author mode: one number per paper, separated by commas, spaces or lines. Up to 2000 papers.' }),
      N('years', 'Years since the first paper', 8, { gt: 0, max: 100, help: 'Author mode: for the m-quotient' }),
      I('k', 'i-index threshold', 10, { min: 1, max: 1000, help: 'Author mode: papers with at least this many citations (10 gives the i10-index)' }),
      I('citations', 'Citations this year to items of the previous two years', 1200, { min: 0, max: 1e9, help: 'Journal mode' }),
      I('items', 'Citable items published in those two years', 400, { min: 1, max: 1e9, help: 'Journal mode' }),
      I('selfCites', 'Self-citations among those citations', null, { optional: true, min: 0, max: 1e9, help: 'Journal mode, optional: also gives the impact factor without them' }),
      optionalText(TA, 'yields', 'Articles per journal', '25, 15, 10, 8, 7, 6, 5, 4, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2', { maxLength: 30000, help: 'Bradford mode: the number of articles each journal published on the subject, separated by commas, spaces or lines' }),
      I('zones', 'Zones', 3, { min: 2, max: 5, help: 'Bradford mode' }),
    ],
    compute({ mode, cites, years, k, citations, items, selfCites, yields, zones }) {
      if (mode === 'journal') return impactOutput(citations, items, selfCites);
      if (mode === 'bradford') return bradfordOutput(parseCounts(yields, { label: 'Articles per journal', min: 1 }), zones);
      return authorOutput(parseCounts(cites, { label: 'Citations', min: 0 }), years, k);
    },
    formula: 'h = the largest h such that h papers have at least h citations each (Hirsch 2005). g = the largest g such that the top g papers have at least g² citations in total (Egghe 2006). i10 = papers with at least 10 citations. m = h ÷ years since the first paper. e = √(h-core citations − h²) (Zhang 2009).\nImpact factor = citations in year Y to items of Y−1 and Y−2 ÷ citable items of those two years.\nBradford (1934): rank journals by yield and cut where the cumulative articles are closest to each equal share; multiplier = journals in zone 2 ÷ journals in zone 1.',
    note: 'Indices depend on the database that supplies the counts (Scopus, Web of Science and Google Scholar differ). Educational use.',
  },
];
