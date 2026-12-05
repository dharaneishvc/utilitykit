// Prints tool counts per category and type: `npm run stats`.
import { loadTools } from '../site/src/registry.js';
import { CATEGORIES } from '../site/src/categories.js';

const tools = await loadTools({ strict: true });
const rows = CATEGORIES.map((c) => {
  const list = tools.filter((t) => t.cat === c.id);
  const by = (type) => list.filter((t) => t.type === type).length;
  return { category: c.name, tools: list.length, calc: by('calc'), units: by('units'), table: by('table'), custom: by('custom') };
});
console.table(rows);
console.log(`Total: ${tools.length} tools in ${CATEGORIES.length} categories`);
