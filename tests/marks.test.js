import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markWords } from '../src/scan.js';

test('the page can underline the exact words behind a finding, and nothing in an ordinary offer', () => {
  const [bangkok, , bangla, trick] = JSON.parse(readFileSync(new URL('../web/samples.json', import.meta.url)));
  for (const s of [bangkok, bangla, trick]) { const m = markWords(s.text); assert.ok(m.length >= 1); for (const w of m) assert.ok(s.text.includes(w), w); }
  assert.ok(markWords(bangkok.text).includes('Mae Sot'));
  assert.deepEqual(markWords('Hotel cook in Doha. No fee. We never use a tourist visa.'), []);
});

test('a Reader that forgets to show the exact words is asked once more, and held to the same check', async () => {
  const { reader } = await import('../src/agents.js');
  const text = 'Office job in Bangkok on a tourist visa. Pay 40,000 taka today.';
  const bare = { job: 'office worker', visa: 'visit', fee: '40000 BDT' };
  let asked = 0;
  const r = await reader(async () => { asked++; return { model: 'm', json: asked === 1 ? bare : { visa: { value: 'tourist', quote: 'tourist visa' }, fee: { value: '40,000 taka', quote: 'Pay 40,000 taka' }, agency: { value: 'Invented Ltd', quote: 'Invented Ltd' } } }; }, text);
  assert.equal(asked, 2);
  assert.equal(r.facts.visa.value, 'tourist');
  assert.equal(r.facts.agency, null);
  asked = 0;
  const stubborn = await reader(async () => { asked++; if (asked > 1) throw new Error('down'); return { model: 'm', json: bare }; }, text);
  assert.equal(asked, 2);
  assert.ok(stubborn.dropped.length >= 2);
});

test('a visa is not a place: "tourist visa" can’t be read as somewhere the person is taken', async () => {
  const { route } = await import('../src/agents.js');
  const text = 'Office job in Bangkok on a tourist visa. A driver takes you to Mae Sot.';
  const say = (travel) => route(async () => ({ json: { calls: [], route_elsewhere: { job: 'Office job in Bangkok', travel } } }), text, {}, '');
  assert.equal((await say('tourist visa')).elsewhere, null);
  assert.equal((await say('takes you to Mae Sot')).elsewhere.travel, 'takes you to Mae Sot');
});
