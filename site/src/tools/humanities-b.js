// Humanities, continued: reference tables for psychology and sociology, media and communication, library classification.
// The reference data lives in lib/humanities-*.js; the tools here only declare wording.

import { rowsOf } from '../lib/humanities-text.js';
import { PSYCHOLOGY } from '../lib/humanities-psychology.js';
import { SOCIOLOGY } from '../lib/humanities-sociology.js';
import { MEDIA } from '../lib/humanities-media.js';
import { CLASSIFICATION } from '../lib/humanities-classification.js';

// Topics declared for the humanities subject in categories.js.
const PSYCHOLOGY_SOCIOLOGY = 'Psychology and sociology';
const MEDIA_COMMUNICATION = 'Media and communication';
const LIBRARY_RESEARCH = 'Library and research';

export default [
  {
    id: 'psychology-concepts-table', name: 'Psychology concepts and theories', type: 'table', group: PSYCHOLOGY_SOCIOLOGY,
    desc: 'Schools, learning, memory, intelligence, personality, motivation, emotion, social psychology and defence mechanisms in one table.',
    keywords: ['psychology theories', 'defence mechanisms', 'classical conditioning', 'operant conditioning', 'schedules of reinforcement', 'Big Five personality', 'intelligence theories', 'emotion theories', 'schools of psychology', 'NCERT psychology', 'UGC NET psychology', 'manovigyan'],
    head: ['Area', 'Term or theory', 'Proponent', 'Key idea', 'Example'],
    rows: () => rowsOf(PSYCHOLOGY),
    note: 'Simplified summaries for study, not for diagnosis or counselling. Years are those of the best-known publication or experiment, and several classic studies have been criticised or only partly replicated. Developmental and educational theories (Piaget, Erikson, Kohlberg, Vygotsky) are in the educational psychology table. Sources: NCERT Psychology Class XI and XII; Baron and Byrne, Social Psychology; Ciccarelli and White, Psychology.',
  },

  {
    id: 'sociology-thinkers-concepts-table', name: 'Sociology thinkers and concepts', type: 'table', group: PSYCHOLOGY_SOCIOLOGY,
    desc: 'Key thinkers, concepts and works in sociology (Marx, Durkheim, Weber, Merton, Srinivas, Ghurye) with one-line meanings.',
    keywords: ['sociology thinkers', 'Durkheim anomie', 'Weber ideal type', 'Marx alienation', 'Sanskritisation', 'Srinivas dominant caste', 'Ghurye caste', 'Merton manifest latent functions', 'sociological theories', 'UPSC sociology optional', 'NCERT sociology', 'samajshastri'],
    head: ['Thinker', 'School or approach', 'Concept', 'Meaning', 'Key work and year'],
    rows: () => rowsOf(SOCIOLOGY),
    note: 'One-line study summaries: each thinker wrote far more than a row can show, and the years are those of the first publication or the best-known edition. Indian sociologists are listed last. Sources: Giddens, Sociology; Ritzer, Classical Sociological Theory; NCERT Sociology Class XI and XII; Srinivas, Social Change in Modern India; Singh, Modernization of Indian Tradition.',
  },

  {
    id: 'communication-media-theories-table', name: 'Communication models and media theories', type: 'table', group: MEDIA_COMMUNICATION,
    desc: 'Communication models and mass-media theories (Shannon–Weaver, Lasswell, agenda-setting, cultivation) with proponent and key idea.',
    keywords: ['communication models', 'Shannon Weaver model', 'Lasswell formula', 'SMCR model', 'agenda setting', 'cultivation theory', 'two step flow', 'mass communication theories', 'four theories of the press', 'UGC NET communication', 'uses and gratifications', 'journalism theories'],
    head: ['Name', 'Type', 'Proponent and year', 'Key idea', 'Example'],
    rows: () => rowsOf(MEDIA),
    note: 'Study summaries of the standard textbook versions; years are those of the best-known publication. Many of these ideas are contested or have been revised, and the hypodermic needle theory is mostly a label for early fears that few scholars defended in full. Sources: McQuail’s Mass Communication Theory; Baran and Davis, Mass Communication Theory; Kumar, Mass Communication in India; Rogers, Diffusion of Innovations.',
  },

  {
    id: 'library-classification-reference', name: 'Library classification and cataloguing reference (DDC, UDC, Colon, LC)', type: 'table', group: LIBRARY_RESEARCH,
    desc: 'Dewey, UDC, Colon and Library of Congress main classes, Ranganathan’s five laws and PMEST, plus cataloguing terms.',
    keywords: ['Dewey Decimal classification', 'DDC classes', 'UDC', 'colon classification', 'PMEST', 'five laws of library science', 'Ranganathan', 'library classification', 'LC classification', 'cataloguing rules', 'MARC 21', 'UGC NET library science'],
    head: ['Scheme', 'Code', 'Class or term', 'Meaning or note'],
    rows: () => rowsOf(CLASSIFICATION),
    note: 'A study outline of the stable parts: main classes, divisions and basic terms. Editions revise the detailed schedules, so use the current edition of a scheme for real classing and check the current rules of your library or examination. Wording is paraphrased. Sources: DDC summaries (OCLC); Ranganathan, Prolegomena to Library Classification and Colon Classification; Library of Congress Classification Outline; UDC Consortium summary.',
  },
];
