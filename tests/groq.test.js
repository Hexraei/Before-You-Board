// Groq is a second place to run the same model. It can be missing, full or broken, and a check must not notice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AiDown, GEMMA, GROQ, OSS, groqReset, makeAi } from '../src/ai.js';

const cf = (log, fail) => ({ run: async (m) => { log.push(m); if (fail) throw new Error('4006: you have used up your daily free allocation of neurons'); return { response: '{"cf":1}' }; } });
const groq = (log, status = 200, headers = {}) => async (url, init) => { log.push([url, init]); return status === 200 ? Response.json({ choices: [{ message: { content: '{"groq":1}' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }) : new Response('{"error":"the offer text"}', { status, headers }); };
const go = (ask, role) => ask(role, 's', 'u', role === 'challenger' ? { models: [OSS, GEMMA] } : {});

test('ai-down: only the Challenger goes to Groq, and only when there is a key', async () => {
  groqReset();
  const [c, g] = [[], []];
  const ask = makeAi(cf(c), { groq: 'k', fetch: groq(g) });
  assert.equal((await go(ask, 'challenger')).model, GROQ);
  assert.equal((await go(ask, 'reader')).model, GEMMA);
  assert.equal(g.length, 1);
  const sent = JSON.parse(g[0][1].body);
  assert.equal(new URL(g[0][0]).host, 'api.groq.com');
  assert.equal(sent.model, 'openai/gpt-oss-120b');
  assert.deepEqual(sent.response_format, { type: 'json_object' });
  assert.equal((await go(makeAi(cf([]), { fetch: groq(g) }), 'challenger')).model, OSS);
  assert.equal(g.length, 1);
});

test('ai-down: when Groq is full or the key is wrong, Cloudflare does the work and Groq is left alone for a while', async () => {
  for (const status of [429, 401, 500]) {
    groqReset();
    const [c, g, said] = [[], [], []];
    let t = 1e12;
    const ask = makeAi(cf(c), { groq: 'secret-key', fetch: groq(g, status, { 'retry-after': '30' }), log: (...a) => said.push(a.join(' ')), now: () => t });
    assert.equal((await go(ask, 'challenger')).model, OSS);
    await go(ask, 'challenger');
    assert.equal(g.length, status === 500 ? 2 : 1);
    t += 31000;
    await go(ask, 'challenger');
    assert.equal(g.length, status === 500 ? 3 : 2);
    assert.ok(!said.join().includes('secret-key') && !said.join().includes('offer text'));
  }
  groqReset();
});

test('ai-down: when Cloudflare’s allowance is used up, all seven agents move to Groq, no model getting more than three of them', async () => {
  groqReset();
  const roles = ['reader', 'planner', 'recruiter', 'job', 'route', 'challenger', 'writer'];
  const [c, g] = [[], []];
  const ask = makeAi(cf(c, true), { groq: 'k', fetch: groq(g) });
  for (const r of roles) assert.match((await go(ask, r)).model, /^groq\//, r);
  assert.equal(c.length, 1); // Cloudflare is asked once and not again in this check
  const by = {};
  for (const [, init] of g) { const m = JSON.parse(init.body).model; by[m] = (by[m] ?? 0) + 1; }
  assert.equal(g.length, 7);
  assert.ok(Object.keys(by).length === 3 && Math.max(...Object.values(by)) <= 3, JSON.stringify(by));
  // A model that is full is left alone, and the next one answers.
  groqReset();
  const asked = [];
  const one = makeAi(cf([], true), { groq: 'k', fetch: async (u, init) => { const m = JSON.parse(init.body).model; asked.push(m); return m.includes('qwen') ? new Response('', { status: 429 }) : Response.json({ choices: [{ message: { content: '{"ok":1}' } }] }); } });
  assert.equal((await go(one, 'job')).model, 'groq/openai/gpt-oss-20b');
  assert.equal((await go(one, 'route')).model, 'groq/openai/gpt-oss-20b');
  assert.equal(asked.filter((m) => m.includes('qwen')).length, 1);
  // Both gone, or a test run that must stay on Cloudflare: it ends, and says so.
  groqReset();
  const none = makeAi(cf([], true), { groq: 'k', fetch: groq([], 500) });
  for (const r of ['reader', 'challenger', 'job']) await assert.rejects(go(none, r), AiDown);
  await assert.rejects(go(makeAi(cf([], true), { groq: 'k', spare: false, fetch: groq(g) }), 'reader'), /allowance is used up/);
  await assert.rejects(go(makeAi(cf([]), { groq: 'k', fetch: groq(g), off: new Set(['ai']) }), 'challenger'), /switched off/);
});

test('ai-down: a photo is read on Groq when Cloudflare can’t, and the offer text says why when neither can', async () => {
  const { readFile } = await import('../src/files.js');
  const file = { type: 'image/jpeg', data: 'AAAA' };
  const sent = [];
  const ok = async (u, init) => { sent.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: { content: ' Job in Bangkok ' } }] }); };
  assert.equal((await readFile(cf([], true), file, new Set(), { groq: 'k', call: ok })).text, 'Job in Bangkok');
  assert.equal(sent[0].model, 'qwen/qwen3.8-27b');
  assert.match(sent[0].messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,AAAA$/);
  assert.equal((await readFile({ run: async () => ({ response: 'Words' }) }, file, new Set(), { groq: 'k', call: ok })).text, 'Words');
  assert.equal(sent.length, 1);
  assert.match((await readFile(cf([], true), file)).said, /couldn’t read that file/);
  assert.match((await readFile(cf([], true), file, new Set(), { groq: 'k', call: async () => new Response('', { status: 429 }) })).said, /couldn’t read that file/);
  assert.match((await readFile(cf([]), file, new Set(['ai']), { groq: 'k', call: ok })).said, /switched off/);
});
