// The front door: the passcode gate, limits, and the routes the page uses.
import { CaseRoom } from './case.js';
import { Workbench } from './work.js';
import { LISTS } from './lists.js';
import { MAX_TEXT } from './engine.js';
import { MAX_FILE, TYPES } from './files.js';
import { FAILURES, PUBLISHED, STUDIES } from './failures.js';

export { CaseRoom, Workbench };

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const LIMITS = { aiPerHour: 15, perHour: 60 };
const SWITCHES = new Set(['ai', 'ai:reader', 'ai:planner', 'ai:challenger', 'ai:writer', 'hostile', ...Object.keys(LISTS).flatMap((c) => [`list:${c}`, `partial:${c}`, `old:${c}`])]);

const secure = (r) => { const h = new Headers(r.headers); h.set('content-security-policy', CSP); h.set('x-content-type-options', 'nosniff'); h.set('referrer-policy', 'no-referrer'); h.set('x-robots-tag', 'noindex'); return new Response(r.body, { status: r.status, headers: h }); };
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

/** Closed unless PUBLIC is "yes" or the visitor has the passcode. With no passcode set, nobody gets in. */
async function allowed(request, env) {
  if (env.PUBLIC === 'yes') return true;
  if (!env.PASSCODE) return false;
  const cookie = /(?:^|;\s*)byb=([0-9a-f]{64})/.exec(request.headers.get('cookie') ?? '')?.[1];
  return !!cookie && cookie === (await sha(`byb:${env.PASSCODE}`));
}

/** Counts checks per visitor per hour. The address is stored only as a hash that changes every day. */
async function count(request, env) {
  const hour = new Date().toISOString().slice(0, 13);
  const who = (await sha(`${hour.slice(0, 10)}:${env.PASSCODE ?? ''}:${request.headers.get('cf-connecting-ip') ?? ''}`)).slice(0, 24);
  const r = await env.DB.prepare('INSERT INTO meter(k, n) VALUES(?, 1) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(`${hour}:${who}`).first();
  return r?.n ?? 1;
}

/**
 * Build tools for the private test phase. They exist only while DEV_KEY is set, and that key is removed before launch.
 * /dev/<key> opens the page for the build checks. /dev/drop takes a build file and stores it. It never runs it.
 */
async function devRoute(request, env, url) {
  if (!env.DEV_KEY || !url.pathname.startsWith('/dev/')) return null;
  const cookie = await sha(`dev:${env.DEV_KEY}`);
  if (request.method === 'GET' && (await sha(url.pathname.slice(5))) === (await sha(env.DEV_KEY))) {
    const h = new Headers({ location: url.searchParams.get('to') === 'drop' ? '/dev/drop' : '/' });
    h.append('set-cookie', `bybdev=${cookie}; Path=/dev; HttpOnly; Secure; SameSite=Strict; Max-Age=86400`);
    h.append('set-cookie', `byb=${await sha(`byb:${env.PASSCODE}`)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`);
    return new Response(null, { status: 303, headers: h });
  }
  if (!(request.headers.get('cookie') ?? '').includes(`bybdev=${cookie}`)) return new Response('Not found', { status: 404 });
  if (url.pathname === '/dev/kick') { await env.WORK.get(env.WORK.idFromName('one')).kick(); return new Response('Started'); }
  if (request.method === 'POST') {
    const f = (await request.formData()).get('pack');
    const body = typeof f === 'string' ? f : await f.text();
    await env.DB.prepare('INSERT INTO drops(at, sha, body) VALUES(?,?,?)').bind(new Date().toISOString(), await sha(body), body).run();
    return new Response(`Stored ${body.length} characters, ${await sha(body)}`);
  }
  return new Response('<!doctype html><meta charset="utf-8"><title>Build drop</title><form method="post" enctype="multipart/form-data"><input type="file" name="pack" aria-label="Build file"><button>Store</button></form>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

const line = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);

async function readOffer(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE * 1.4) return { error: 'That file is too big. The limit is 4 MB.' };
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return { error: 'We couldn’t read that.' };
  const file = b.file && TYPES.includes(b.file.type) && typeof b.file.data === 'string' && b.file.data.length < MAX_FILE * 1.4 ? { type: b.file.type, data: b.file.data } : undefined;
  if (b.file && !file) return { error: 'We can read PNG, JPG, WebP and PDF files up to 4 MB.' };
  const text = line(b.text, MAX_TEXT + 1) ?? '';
  if (!text.trim() && !file) return { error: 'Paste the offer or add a picture of it.' };
  const home = /^[A-Z]{2}$/.test(b.home ?? '') ? b.home : 'XX';
  return { offer: { text, file, home, homeName: line(b.homeName, 40), language: line(b.language, 30) || undefined }, off: (Array.isArray(b.off) ? b.off : []).filter((x) => SWITCHES.has(x)) };
}

async function api(request, env, url) {
  const [, , kind, id, action] = url.pathname.split('/');
  if (kind === 'lists') {
    const { results } = await env.DB.prepare("SELECT * FROM lists WHERE country NOT LIKE '%-TEST' ORDER BY country").all();
    return json(results.map((r) => ({ code: r.country, country: LISTS[r.country]?.country, authority: r.authority, url: r.source_url, readAt: r.read_at, rows: r.rows, siteCount: r.site_count })));
  }
  if (kind === 'failures') return json({ failures: FAILURES, published: PUBLISHED, studies: STUDIES });
  if (kind === 'results') {
    const { results } = await env.DB.prepare("SELECT suite, case_id, version, at, expected, got, pass, ms, detail FROM runs WHERE suite LIKE '%:final%' ORDER BY id").all();
    return json(results.map((r) => ({ ...r, detail: JSON.parse(r.detail) })));
  }
  if (kind !== 'cases') return json({ error: 'Not found' }, 404);

  if (id && !/^[0-9a-f]{32}$/.test(id)) return json({ error: 'Not found' }, 404);
  const room = (key) => env.CASES.get(env.CASES.idFromName(key));
  if (id && request.method === 'GET') { const c = await room(id).read(); return c ? json(c) : json({ error: 'This case was deleted or never existed.' }, 404); }
  if (id && request.method === 'DELETE') { await room(id).erase(); return json({ deleted: true }); }
  if (request.method !== 'POST' || (id && action !== 'reply')) return json({ error: 'Not found' }, 404);
  if (request.headers.get('origin') && new URL(request.headers.get('origin')).host !== url.host) return json({ error: 'Not allowed' }, 403);

  const n = await count(request, env).catch(() => 1);
  if (n > LIMITS.perHour) return json({ error: 'That is a lot of checks. Please wait an hour.' }, 429);
  const { offer, off, error } = await readOffer(request);
  if (error) return json({ error }, 400);
  const key = id ?? hex(crypto.getRandomValues(new Uint8Array(16)));
  const r = await room(key).fetch('https://case/run', { method: 'POST', body: JSON.stringify({ offer, off, reply: !!id, codeOnly: n > LIMITS.aiPerHour }) });
  const h = new Headers(r.headers);
  h.set('x-case', key);
  return new Response(r.body, { status: r.status, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/unlock' && request.method === 'POST') {
        const n = await count(request, env).catch(() => 1);
        const code = String((await request.formData()).get('code') ?? '').trim();
        if (n > LIMITS.perHour || !env.PASSCODE || (await sha(code)) !== (await sha(env.PASSCODE))) return secure(new Response(null, { status: 303, headers: { location: '/?wrong=1' } }));
        return secure(new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `byb=${await sha(`byb:${env.PASSCODE}`)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800` } }));
      }
      const dev = await devRoute(request, env, url);
      if (dev) return secure(dev);
      if (!(await allowed(request, env))) {
        if (['/style.css', '/icon.svg'].includes(url.pathname)) return secure(await env.ASSETS.fetch(request));
        if (url.pathname.startsWith('/api/')) return secure(json({ error: 'This page is locked.' }, 401));
        return secure(await env.ASSETS.fetch(new Request(new URL('/locked', url))));
      }
      if (url.pathname.startsWith('/api/')) return secure(await api(request, env, url));
      return secure(await env.ASSETS.fetch(request));
    } catch (e) {
      console.error(e?.stack ?? e);
      return secure(json({ error: 'Something broke on our side. Nothing was decided. Please try again.' }, 500));
    }
  },

  /** Every two minutes: start any waiting job. Once a day: queue a fresh read of each list and clear old counters. */
  async scheduled(event, env) {
    if (event.cron === '40 20 * * *') {
      await env.DB.batch([...Object.keys(LISTS).map((c) => env.DB.prepare("INSERT INTO queue(kind,args,state,at) VALUES('load',?,'waiting',0)").bind(JSON.stringify({ country: c }))), env.DB.prepare('DELETE FROM meter WHERE k < ?').bind(new Date(Date.now() - 86400000).toISOString().slice(0, 13))]);
    }
    const waiting = await env.DB.prepare("SELECT 1 FROM queue WHERE state IN ('waiting','running') LIMIT 1").first();
    if (waiting) await env.WORK.get(env.WORK.idFromName('one')).kick();
  },
};
