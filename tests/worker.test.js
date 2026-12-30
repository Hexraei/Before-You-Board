// The front door and the case store, run in Node with small stand-ins for Cloudflare's own parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { makeDb } from './helpers.js';

registerHooks({
  resolve: (s, c, next) => (s === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.endsWith('.json') ? { format: 'module', source: `export default ${readFileSync(fileURLToPath(u), 'utf8')}`, shortCircuit: true } : next(u, c)),
});
const { default: worker, CaseRoom } = await import('../src/index.js');

function makeEnv(more = {}) {
  const db = makeDb();
  const rooms = new Map();
  const env = { DB: db, PASSCODE: 'test-only', ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname) }, AI: { run: async () => { env.aiCalls++; throw new Error('down'); } }, aiCalls: 0, ...more };
  env.CASES = { idFromName: (n) => n, get: (n) => { if (!rooms.has(n)) { const m = new Map(); let alarm = null; rooms.set(n, new CaseRoom({ waitUntil() {}, storage: { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, deleteAll: async () => m.clear(), getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; }, deleteAlarm: async () => { alarm = null; } } }, env)); } const r = rooms.get(n); return { hit: (h) => r.hit(h), open: (a, o) => r.open(a, o), read: () => r.read(), erase: () => r.erase(), fetch: (u, i) => r.fetch(new Request(u, i)), room: r }; } };
  return env;
}
const call = (env, path, init = {}) => worker.fetch(new Request(`https://byb.test${path}`, init), env);
async function unlock(env) { const f = new FormData(); f.set('code', env.PASSCODE); return (await call(env, '/unlock', { method: 'POST', body: f })).headers.get('set-cookie').split(';')[0]; }
const check = (env, cookie, body, path = '/api/cases') => call(env, path, { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4' }, body: JSON.stringify({ home: 'BD', ...body }) });

test('gate: with no passcode set, a wrong one, or no cookie, nobody gets in', async () => {
  const env = makeEnv();
  assert.equal(await (await call(env, '/')).text(), '/locked');
  assert.equal((await call(env, '/api/lists')).status, 401);
  assert.equal((await call(env, '/api/lists', { headers: { cookie: `byb=${'0'.repeat(64)}` } })).status, 401);
  assert.equal((await call(makeEnv({ PASSCODE: undefined }), '/api/lists')).status, 401);
  assert.equal((await call(env, '/api/lists', { headers: { cookie: await unlock(env) } })).status, 200);
});

test('crash: a case that stopped halfway says so, and a finished one can be read again', async () => {
  const env = makeEnv();
  const cookie = await unlock(env);
  const r = await check(env, cookie, { text: 'Samplebird International needs a typist' });
  const id = r.headers.get('x-case');
  await r.text();
  assert.equal((await (await call(env, `/api/cases/${id}`, { headers: { cookie } })).json()).result.answer, 'stop');
  const other = 'a'.repeat(32);
  const room = env.CASES.get(other).room;
  await room.ctx.storage.put('case', { status: 'running', startedAt: Date.now() - 10 * 60000 });
  const c = await (await call(env, `/api/cases/${other}`, { headers: { cookie } })).json();
  assert.equal(c.status, 'unfinished');
  assert.equal(c.result, undefined);
});

test('mix-up: a case can only be opened with its own address, and it is gone after delete', async () => {
  const env = makeEnv();
  const cookie = await unlock(env);
  const r = await check(env, cookie, { text: 'Samplebird International needs a typist' });
  const id = r.headers.get('x-case');
  await r.text();
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal((await call(env, `/api/cases/${'b'.repeat(32)}`, { headers: { cookie } })).status, 404);
  assert.ok(await env.CASES.get(id).room.ctx.storage.getAlarm(), 'deletes itself later');
  await call(env, `/api/cases/${id}`, { method: 'DELETE', headers: { cookie } });
  assert.equal((await call(env, `/api/cases/${id}`, { headers: { cookie } })).status, 404);
});

test('overuse: after the hourly limit the AI is skipped, plain checks still run, and then checks stop', async () => {
  const env = makeEnv();
  const cookie = await unlock(env);
  let r;
  for (let i = 0; i < 15; i++) { r = await check(env, cookie, { text: 'Samplebird International needs a typist' }); await r.text(); }
  const before = env.aiCalls;
  r = await check(env, cookie, { text: 'Samplebird International needs a typist' });
  assert.match(await r.text(), /"answer":"stop"/);
  assert.equal(env.aiCalls, before);
  for (let i = 0; i < 46; i++) r = await check(env, cookie, { text: 'x' });
  assert.equal(r.status, 429);
});

test('page-code: the page never turns text into code, and the browser is told to refuse other scripts', async () => {
  for (const f of ['app.js', 'proof.js']) assert.doesNotMatch(readFileSync(`web/${f}`, 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
  const csp = (await call(makeEnv(), '/')).headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'; script-src 'self'/);
  assert.doesNotMatch(csp, /unsafe|\*/);
});

test('bad-parts: nothing from outside is installed, imported or loaded', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.dependencies, undefined);
  for (const f of readdirSync('src')) for (const [, from] of readFileSync(`src/${f}`, 'utf8').matchAll(/^import .* from '([^']+)'/gm)) assert.match(from, /^(\.\.?\/|cloudflare:workers$)/, `${f}: ${from}`);
  for (const f of readdirSync('web').filter((x) => x.endsWith('.html'))) for (const [, src] of readFileSync(`web/${f}`, 'utf8').matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)) assert.match(src, /^\//, `${f}: ${src}`);
});

test('gate: open to everyone when PUBLIC is yes, with no passcode page and no back door', async () => {
  const env = makeEnv({ PUBLIC: 'yes', DEV_KEY: 'k'.repeat(32) });
  assert.equal(await (await call(env, '/')).text(), '/');
  assert.equal((await call(env, '/api/lists')).status, 200);
  for (const p of ['/locked', '/locked.html', '/unlock']) assert.equal((await call(env, p)).headers.get('location'), '/', p);
  assert.equal((await call(env, `/dev/${'k'.repeat(32)}`)).headers.get('set-cookie'), null);
  assert.equal(await (await call(makeEnv({ DEV_KEY: 'k'.repeat(32) }), `/dev/${'k'.repeat(32)}`)).text(), '/locked');
});

test('link: the page’s words come back to the person, other sites can’t use it, and there is an hourly limit', async () => {
  const env = makeEnv();
  const cookie = await unlock(env);
  const real = globalThis.fetch;
  const words = 'Samplebird International needs a typist in Bangkok. Salary 1,200 dollars a month.';
  globalThis.fetch = async () => new Response(`<p>${words}</p>`, { headers: { 'content-type': 'text/html' } });
  try {
    const ask = (url, headers = {}) => call(env, '/api/link', { method: 'POST', headers: { cookie, 'cf-connecting-ip': '9.9.9.9', ...headers }, body: JSON.stringify({ url }) });
    assert.deepEqual(await (await ask('https://jobs.example.com/1')).json(), { site: 'jobs.example.com', text: words });
    assert.equal((await ask('http://127.0.0.1/')).status, 422);
    assert.equal((await ask('https://byb.test/')).status, 422);
    assert.equal((await ask('https://jobs.example.com/1', { origin: 'https://other.example' })).status, 403);
    let r;
    for (let i = 0; i < 28; i++) r = await ask('https://jobs.example.com/1');
    assert.equal(r.status, 429);
    assert.equal(env.aiCalls, 0);
  } finally { globalThis.fetch = real; }
});
