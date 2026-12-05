// Languages and grammar: English grammar and vocabulary tables, Hindi grammar, varnamala and verse metre. Data and logic live in lib/languages-*.js.

import { CONFUSED, CONFUSED_HEAD } from '../lib/languages-confused.js';
import { GRAMMAR, GRAMMAR_HEAD } from '../lib/languages-grammar.js';
import { IDIOMS, IDIOMS_HEAD } from '../lib/languages-idioms.js';
import { PHRASAL, PHRASAL_HEAD } from '../lib/languages-phrasal.js';
import { VYAKARAN, VYAKARAN_HEAD } from '../lib/languages-vyakaran.js';

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });

// Topics declared for the languages subject in categories.js.
const ENGLISH_GRAMMAR = 'English grammar';
const VOCAB = 'English vocabulary';
const HINDI = 'Hindi and Sanskrit';

export default [
  table('english-grammar-rules-sheet', 'English grammar rules cheat sheet', ENGLISH_GRAMMAR,
    'Grammar rules with examples and common mistakes: articles, prepositions, modals, agreement, conditionals, question tags and punctuation.',
    ['english grammar rules', 'articles a an the rules', 'prepositions in on at', 'modal verbs rules', 'subject verb agreement rules', 'conditional sentences types', 'question tags rules', 'punctuation rules', 'english grammar class 10', 'determiners rules', 'grammar cheat sheet', 'common grammar mistakes'],
    GRAMMAR_HEAD, GRAMMAR,
    { formula: 'Each row gives a rule, a correct example and a common mistake written as wrong → right.\nType a topic (articles, modal verbs, conditionals …) or any word in the filter box.',
      note: 'Standard British-style rules as taught for CBSE, ICSE and state boards and tested in SSC and bank exams (Wren and Martin, NCERT English). Everyday and American English relax some of them, for example who for whom, less for fewer and will for shall. Tenses, passive voice, reported speech and irregular verbs have their own tables.' }),

  table('phrasal-verbs-table', 'Phrasal verbs with meanings and examples', VOCAB,
    'Common phrasal verbs with meanings, example sentences, separable or inseparable type and Hindi meanings for exams and speaking.',
    ['phrasal verbs', 'phrasal verbs list', 'phrasal verbs with meaning', 'give up look after', 'put off turn down', 'separable phrasal verbs', 'ssc english', 'bank exam english', 'spoken english', 'english grammar', 'vocabulary', 'phrasal verbs hindi meaning'],
    PHRASAL_HEAD, PHRASAL,
    { formula: 'Separable: turn off the fan = turn the fan off = turn it off (a pronoun always goes in the middle)\nInseparable: look after the baby = look after her\nIntransitive: the car broke down (no object)',
      note: 'Each row gives the most common sense of the verb; many phrasal verbs have more than one meaning. Meanings and sentences are written fresh for learners. Some separable verbs also work without an object (give up = stop trying).' }),

  table('idioms-and-phrases-table', 'Idioms and phrases with meanings', VOCAB,
    'Common English idioms and phrases with meanings, example sentences and Hindi equivalents or muhavare, for exams and speaking.',
    ['idioms and phrases', 'english idioms with meaning', 'idioms list', 'ssc idioms', 'bank exam idioms', 'muhavare', 'idioms for competitive exams', 'phrases meaning', 'idioms in hindi', 'vocabulary', 'idioms and phrases with hindi meaning', 'ctet english'],
    IDIOMS_HEAD, IDIOMS,
    { formula: 'Sorted A to Z; a, an and the are ignored when sorting.\nWhere Hindi has a matching muhavara it is given; otherwise the meaning is explained in Hindi.',
      note: 'Meanings and sentences are written fresh for learners. An idiom has a fixed form: change only the tense of its verb (kicked the bucket), never its words. Hindi equivalents give the closest muhavara, which is not always word for word.' }),

  table('commonly-confused-words-table', 'Commonly confused words and homophones', VOCAB,
    'Commonly confused word pairs such as affect/effect, accept/except and stationary/stationery, with meanings and examples.',
    ['confused words', 'commonly confused words', 'homophones', 'paronyms', 'affect vs effect', 'principal vs principle', 'stationary vs stationery', 'accept vs except', 'spelling confusion', 'easily confused words', 'vocabulary', 'ssc english'],
    CONFUSED_HEAD, CONFUSED,
    { formula: 'Homophone: sounds the same, spelled differently (principal, principle)\nParonym: sounds or looks similar, meaning differs (affect, effect)\nUsage: different words that are often swapped (fewer, less)',
      note: 'Sounds and spellings follow British English (practise as a verb, cheque, sceptic); a few pairs such as root and route are homophones in British but not always in American English. Meanings and sentences are written fresh for learners.' }),

  table('hindi-vyakaran-reference', 'Hindi grammar quick reference (vyakaran)', HINDI,
    'Hindi grammar in one searchable table: varnamala, sandhi, samas, karak, ras, alankar, chhand and upsarg with Devanagari examples.',
    ['hindi grammar', 'hindi vyakaran', 'हिंदी व्याकरण', 'sandhi samas', 'alankar ras chhand', 'karak vibhakti', 'upsarg pratyay', 'varnamala', 'class 10 hindi grammar', 'ctet hindi', 'ras ke bhed', 'vyakaran sankshipt'],
    VYAKARAN_HEAD, VYAKARAN,
    { formula: 'Columns: विषय = topic, भेद या शब्द = type or term, परिचय = definition, उदाहरण = example, टिप्पणी = note.\nType a topic (संधि, समास, रस, छंद …) or any word in the filter box.',
      note: 'Follows school-board (NCERT/CBSE) Hindi grammar: 52 varna, 8 karak, 6 samas, 9 ras plus vatsalya and bhakti. Boards and universities differ in a few conventions (for example 9 or 11 ras, 11 or 13 swar, karak labels), so check your own textbook. Verse examples are the usual textbook quotations; the spelling of old Hindi verse varies between editions. Conventions follow Kamta Prasad Guru, Hindi Vyakaran, and the NCERT Hindi grammar texts.' }),
];
