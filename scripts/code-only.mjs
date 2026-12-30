// Runs the dev offers with every AI switched off. Shows what plain code finds alone.
import { readFileSync } from 'node:fs';
import { runCase } from '../src/engine.js';
import { deadAsk, makeDb } from '../tests/helpers.js';
import { grade } from '../src/grade.js';
const db = makeDb();
let ok = 0; let n = 0;
for (const o of JSON.parse(readFileSync(new URL('../tests/offers.json', import.meta.url)))) {
  if (o.suite !== 'dev') continue;
  const text = o.text || (o.picture ?? []).join('\n');
  let r = await runCase({ db, ask: deadAsk }, { text, home: o.home, homeName: o.homeName });
  if (o.reply) r = await runCase({ db, ask: deadAsk }, { text: o.reply, home: o.home, homeName: o.homeName }, r);
  const g = grade(o, r); n++; if (g.answerOk) ok++;
  console.log(g.answerOk ? '  ' : 'X ', o.id.padEnd(12), r.answer.padEnd(14), `want ${o.expect.answer}`.padEnd(24), r.findings.filter((f) => f.code !== 'NOTICED').map((f) => f.code).join(' '), g.wrong.length ? `WRONG ${g.wrong}` : '');
}
console.log(`${ok} of ${n} right with no AI`);
