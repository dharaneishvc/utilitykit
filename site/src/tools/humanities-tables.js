// Humanities reference tables: the Constitution of India at a glance.

import { CONSTITUTION } from '../lib/reference-tables-constitution.js';

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });

export default [
  table('constitution-of-india-at-a-glance', 'Constitution of India at a glance', 'Political science',
    'Parts, Schedules, Fundamental Rights and Duties and key Articles of the Indian Constitution in one table.',
    ['constitution of india', 'parts of the constitution', 'schedules of the constitution', 'fundamental rights articles', 'fundamental duties 51a', 'dpsp articles 36 to 51', 'important articles', 'samvidhan', 'upsc polity', 'emergency provisions article 352', 'article 21 article 32', 'indian polity table'],
    ['Part', 'Schedule or Article', 'Subject', 'Group'], CONSTITUTION,
    { note: 'Legal reference for study, not legal advice. Headings follow the official text (Legislative Department, India Code), shortened in places, with no amendment counts, dates or office-holders. The Constitution is amended from time to time, so confirm the wording in the official text. As adopted it had 395 Articles in 22 Parts and 8 Schedules; later amendments added Parts IVA, IXA, IXB and XIVA and Schedules Nine to Twelve, and Part VII was repealed.' }),
];
