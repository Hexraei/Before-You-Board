// Writes docs/FAILURES.md from src/failures.js, so the document and the product can't disagree.
import { readFileSync, writeFileSync } from 'node:fs';
import { FAILURES, PUBLISHED, STUDIES } from '../src/failures.js';
const tests = ['guards', 'takeover', 'lists', 'worker', 'groq'].flatMap((f) => [...readFileSync(`tests/${f}.test.js`, 'utf8').matchAll(/^test\('([a-z-]+): ([^']+)'/gm)].map((m) => ({ id: m[1], name: m[2], file: `tests/${f}.test.js` })));
const HOLD = { code: 'Holds in code', reduced: 'Less likely', open: 'Open' };
const items = PUBLISHED.flatMap((p) => p.items);
const n = (h) => FAILURES.filter((f) => f.hold === h).length;
const out = ['# How agent systems fail, and what happens here', '', `We matched ${items.length} published failure types to this product. They became ${FAILURES.length} failures we can describe for someone checking a job offer.`, '', `- **Holds in code (${n('code')}):** fixed code keeps the promise whatever the AI says.`, `- **Less likely (${n('reduced')}):** we lowered the chance. It can still happen.`, `- **Open (${n('open')}):** we can’t fix it. The last column says what happens instead.`, '', 'This covers every item on the five lists below. It can’t cover failures nobody has written down yet.', ''];
for (const g of [...new Set(FAILURES.map((f) => f.group))]) {
  out.push(`## ${g}`, '', '| Failure | What it looks like here | What we do | How sure | Forced in a test |', '|---|---|---|---|---|');
  for (const f of FAILURES.filter((x) => x.group === g)) { const t = tests.filter((x) => x.id === f.id); out.push(`| ${f.name} | ${f.here} | ${f.guard} | ${HOLD[f.hold]} | ${t.length ? t.map((x) => x.name).join('; ') : 'Not by an automatic test'} |`); }
  out.push('');
}
out.push('## The published lists', '');
for (const p of PUBLISHED) { out.push(`### [${p.list}](${p.url})`, '', '| On the list | Here |', '|---|---|', ...p.items.map(([name, to, why]) => `| ${name} | ${to.length ? to.map((id) => FAILURES.find((f) => f.id === id).name).join('; ') : `Doesn’t apply. ${why}`} |`), ''); }
out.push('## Research that shaped the design', '', ...STUDIES.map((s) => `- ${s.says} ${s.so} ([source](${s.url}))`), '');
writeFileSync('docs/FAILURES.md', out.join('\n'));
console.log(items.length, FAILURES.length, 'untested:', FAILURES.filter((f) => !tests.some((t) => t.id === f.id)).map((f) => f.id).join(', '), '| tests with no id:', tests.filter((t) => !FAILURES.some((f) => f.id === t.id)).map((t) => t.id).join(', '));
