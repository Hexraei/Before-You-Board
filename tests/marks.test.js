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
