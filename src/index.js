// The front door: the passcode gate, limits, and the routes the page uses.
import { CaseRoom } from './case.js';
import { Workbench } from './work.js';
import { LISTS } from './lists.js';
import { MAX_TEXT } from './engine.js';
import { MAX_FILE, TYPES } from './files.js';
import SAMPLES from '../web/samples.json';
import { FAILURES, PUBLISHED, STUDIES } from './failures.js';

export { CaseRoom, Workbench };

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const LIMITS = { aiPerHour: 15, perHour: 60, linksPerHour: 30 };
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

/** One small store per visitor. Their address is kept only as a hash that changes every day. */
async function meter(request, env, what = 'meter') {
  const hour = new Date().toISOString().slice(0, 13);
  const who = (await sha(`${hour.slice(0, 10)}:${env.PASSCODE ?? ''}:${request.headers.get('cf-connecting-ip') ?? ''}`)).slice(0, 24);
  return { hour, room: env.CASES.get(env.CASES.idFromName(`${what}:${who}`)) };
}
/** Counts checks per visitor per hour. */
const count = async (request, env) => { const { hour, room } = await meter(request, env); return room.hit(hour); };

/** Opens the page someone linked to and hands its words back to them, so they see what we read before it is checked. */
async function link(request, env, url) {
  const b = Number(request.headers.get('content-length') ?? 0) > 5000 ? null : await request.json().catch(() => null);
  const { hour, room } = await meter(request, env, 'links');
  if ((await room.hit(hour)) > LIMITS.linksPerHour) return json({ error: 'That is a lot of links. Please wait an hour, or paste the words.' }, 429);
  const got = await room.open(line(b?.url, 2001) ?? '', url.hostname);
  if (got.error) return json({ error: got.error }, 422);
  if (got.bytes) return new Response(got.bytes, { headers: { 'content-type': got.type, 'content-disposition': 'attachment', 'cache-control': 'no-store', 'x-site': got.site } });
  return json({ site: got.site, text: got.text });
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
    const { results } = await env.DB.prepare("SELECT suite, case_id, version, at, expected, got, pass, ms, detail FROM runs WHERE suite LIKE '%:final%' OR suite LIKE 'full:real-%' OR suite LIKE 'code:blind-%' OR suite = 'full:w1' ORDER BY id").all();
    return json(results.map((r) => ({ ...r, detail: /^(?:full:real-|code:blind-)/.test(r.suite) ? {} : JSON.parse(r.detail) }))); // real ads name real agencies, and those names stay here
  }
  const outside = request.headers.get('origin') && new URL(request.headers.get('origin')).host !== url.host;
  if (kind === 'link' && request.method === 'POST') return outside ? json({ error: 'Not allowed' }, 403) : link(request, env, url);
  if (kind !== 'cases') return json({ error: 'Not found' }, 404);

  if (id && !/^[0-9a-f]{32}$/.test(id)) return json({ error: 'Not found' }, 404);
  const room = (key) => env.CASES.get(env.CASES.idFromName(key));
  if (id && request.method === 'GET') { const c = await room(id).read(); return c ? json(c) : json({ error: 'This case was deleted or never existed.' }, 404); }
  if (id && request.method === 'DELETE') { await room(id).erase(); return json({ deleted: true }); }
  if (request.method !== 'POST' || (id && action !== 'reply')) return json({ error: 'Not found' }, 404);
  if (outside) return json({ error: 'Not allowed' }, 403);

  const n = await count(request, env).catch(() => LIMITS.aiPerHour + 1); // if we can't count, the AI stays off
  if (n > LIMITS.perHour) return json({ error: 'That is a lot of checks. Please wait an hour.' }, 429);
  const { offer, off, error } = await readOffer(request);
  if (error) return json({ error }, 400);
  const key = id ?? hex(crypto.getRandomValues(new Uint8Array(16)));
  const r = await room(key).fetch('https://case/run', { method: 'POST', body: JSON.stringify({ offer, off, reply: !!id, codeOnly: n > LIMITS.aiPerHour, sample: !id && !offer.file && SAMPLES.some((s) => s.text === offer.text.trim() && s.home === offer.home) }) });
  const h = new Headers(r.headers);
  h.set('x-case', key);
  return new Response(r.body, { status: r.status, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (env.PUBLIC !== 'yes' && url.pathname === '/unlock' && request.method === 'POST') {
        const n = await count(request, env).catch(() => Infinity);
        const code = String((await request.formData()).get('code') ?? '').trim();
        if (n > LIMITS.perHour || !env.PASSCODE || (await sha(code)) !== (await sha(env.PASSCODE))) return secure(new Response(null, { status: 303, headers: { location: '/?wrong=1' } }));
        return secure(new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `byb=${await sha(`byb:${env.PASSCODE}`)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800` } }));
      }
      if (env.PUBLIC === 'yes' && /^\/(?:locked(?:\.html)?|unlock)$/.test(url.pathname)) return secure(new Response(null, { status: 303, headers: { location: '/' } })); // no passcode page while the checker is open
      if (!(await allowed(request, env))) {
        if ((['/style.css', '/icon.svg'].includes(url.pathname) || url.pathname.startsWith('/fonts/'))) return secure(await env.ASSETS.fetch(request));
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

  /** Every two minutes: start any waiting job. Once a day: queue a fresh read of each list. */
  async scheduled(event, env) {
    if (event.cron === '40 2 * * *') {
      await env.DB.batch([...Object.keys(LISTS).map((c) => env.DB.prepare("INSERT INTO queue(kind,args,state,at) VALUES('load',?,'waiting',0)").bind(JSON.stringify({ country: c })))]);
    }
    if (event.cron !== '40 2 * * *') await env.WORK.get(env.WORK.idFromName('philippines')).tend().catch(() => {}); // does nothing once the week's numbers are in
    const real = await env.DB.prepare("SELECT 1 FROM queue WHERE state = 'waiting' AND json_extract(args, '$.name') LIKE 'real-%' AND json_extract(args, '$.after') <= ? LIMIT 1").bind(new Date().toISOString()).first();
    if (real) await env.WORK.get(env.WORK.idFromName('real')).real();
    const waiting = await env.DB.prepare("SELECT 1 FROM queue WHERE state IN ('waiting','running') LIMIT 1").first();
    if (waiting) await env.WORK.get(env.WORK.idFromName('one')).kick();
  },
};
