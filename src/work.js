// Background work: loading the lists and running the test offers. One job at a time, one step per alarm.
// Jobs are rows in the "queue" table, so there is no admin page on the internet to attack.
import { DurableObject } from 'cloudflare:workers';
import { liveFor, load, phBlock, phJobs, save } from './loader.js';
import { runCase, VERSION } from './engine.js';
import { makeAi, GEMMA } from './ai.js';
import { hostileAsk } from './hostile.js';
import { grade } from './grade.js';
import { readFile } from './files.js';
import WRITTEN from '../tests/offers.json';
import REPORTED from '../tests/real-offers.json'; // what real victims were offered, as told in news, court and police reports
import { testDb } from './testlists.js';
import { LISTS } from './lists.js';
import { readOn } from './reader.js';

const OFFERS = [...WRITTEN, ...REPORTED];
const BASELINE = `You help people check overseas job offers. Read the offer and choose one answer:
"stop" (clear danger), "doesnt_match" (something is wrong or doesn't fit), "not_proven" (nothing wrong found), "couldnt_check" (the recruiter can't be checked).
Reply with JSON only: {"answer":"...","why":"one sentence"}`;

const ADD_RUN = 'INSERT INTO runs(suite,case_id,version,at,expected,got,pass,ms,detail) VALUES(?,?,?,?,?,?,?,?,?)';

/** The offers a test job runs. Genuine ads name real agencies, so a job carries them itself: they stay in the private database and out of this repository. */
function offersFor(a) {
  const set = (a.offers ?? OFFERS).filter((o) => (!a.suite || o.suite === a.suite) && (!a.ids || a.ids.includes(o.id)));
  return { set, total: set.length * Math.min(a.repeat ?? 1, 2) }; // twice is enough to see a different answer
}

const RUN_FROM = Date.parse('2026-12-31T00:10:00Z');
/** Offers from real life took the place of this run. Both would not fit in one day of free AI. */
const DROPPED = new Set(['full:final-dev']);

/** The other 18 offers of the first group were read before the fixes, so running them says little. The third group, which nobody has run, takes their place. */
const SWAPPED = { 69: { name: 'real-fake-3', suite: 'real-fake-3', spare: true } };
/** Cloudflare stopped giving free AI at 00:10 on the day of the final run. A job marked "spare" may run on Groq's free models instead, slowly enough for their limit per minute. */
const SPARE_GAP = 40000;

/** Jobs whose name starts with "real-" have a room of their own, which needs no database writes until the next day. */
const REAL = "json_extract(args, '$.name') LIKE 'real-%'";

export class Workbench extends DurableObject {
  async kick() { if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 200); }

  /** The Philippine phone numbers are read in a room of their own, beside the queue. */
  async tend() { if (!(await this.ctx.storage.get('reader'))) await this.ctx.storage.put('reader', true); if (Date.now() - ((await this.ctx.storage.get('over')) ?? 0) > 6 * 86400000) await this.kick(); }

  /**
   * Offers from real life run here, one at a time. Results stay in this room until the database takes writes again.
   * Each version of the engine runs them once, so a first try stays on record beside the run after a fix.
   */
  async real() { if (!(await this.ctx.storage.get('real'))) await this.ctx.storage.put('real', true); await this.kick(); }

  async realStep() {
    const st = this.ctx.storage;
    const kept = await st.list({ prefix: 'run:', limit: 60 });
    if (kept.size && Date.now() >= RUN_FROM) {
      try { await this.env.DB.batch([...kept.values()].map((r) => this.env.DB.prepare(ADD_RUN).bind(...r))); await st.delete([...kept.keys()]); } catch { /* the day's writes are used up; the next visit tries again */ }
    }
    if (Date.now() < RUN_FROM) return null; // today's AI allowance is spent
    const jobs = (await this.env.DB.prepare(`SELECT * FROM queue WHERE state = 'waiting' AND ${REAL} AND json_extract(args, '$.after') <= ? ORDER BY id`).bind(new Date().toISOString()).all()).results;
    for (const job of jobs) {
      const a = SWAPPED[job.id] ?? JSON.parse(job.args);
      const { set, total } = offersFor(a);
      const key = `${VERSION}:${job.id}`;
      const at = (await st.get(`at:${key}`)) ?? 0;
      if (at < total) {
        const o = set[at % set.length];
        const tried = ((await st.get(`tried:${key}:${at}`)) ?? 0) + 1;
        await st.put(`tried:${key}:${at}`, tried);
        const row = tried > 3 ? [`full:${a.name}`, o.id, VERSION, new Date().toISOString(), o.expect.answer.join('|'), 'error', 0, 0, '{"found":[],"gaps":[]}'] : await this.runOffer(a, o, Math.floor(at / set.length)); // a run that keeps breaking counts as a miss
        if (!row) { await st.delete(`tried:${key}:${at}`); return 30 * 60000; }
        await st.put({ [`run:${key}:${String(at).padStart(3, '0')}`]: row, [`at:${key}`]: at + 1 });
        const d = JSON.parse(row[8]);
        console.log('real offer:', JSON.stringify([row[1], `want ${row[4]}`, `got ${row[5]}`, row[7], d.found.join(' '), d.gaps.join(' '), (d.failed ?? []).join('; ')]));
        return a.spare ? SPARE_GAP : 500;
      }
      await this.env.DB.prepare("UPDATE queue SET state = 'done', at = ? WHERE id = ?").bind(total, job.id).run().catch(() => {});
    }
    return null;
  }

  async alarm() {
    if (await this.ctx.storage.get('real')) {
      let next = null;
      try { next = await this.realStep(); } catch (e) { console.warn('real offer:', e?.message ?? e); }
      if (next) await this.ctx.storage.setAlarm(Date.now() + next);
      return;
    }
    if (await this.ctx.storage.get('reader')) {
      let next = 60000;
      try { const r = await readOn({ db: this.env.DB, st: this.ctx.storage }); console.log('philippine numbers:', r.note); next = r.wait; } catch (e) { console.warn('philippine numbers:', e?.message ?? e); }
      if (next) await this.ctx.storage.setAlarm(Date.now() + next);
      return;
    }
    const db = this.env.DB;
    const job = await db.prepare(`SELECT * FROM queue WHERE state IN ('running','waiting') AND NOT COALESCE(${REAL}, 0) AND (json_extract(args, '$.after') IS NULL OR json_extract(args, '$.after') <= ?) ORDER BY state, id LIMIT 1`).bind(new Date().toISOString()).first(); // "after" holds a job until a set time, so test runs stay off the shared daily allowance
    if (!job) return;
    // One small write first. If the day's writes are used up it fails here, before any AI or government site is asked.
    try { await db.prepare("UPDATE queue SET state = 'running' WHERE id = ?").bind(job.id).run(); } catch { return; }
    let next = 500;
    try {
      const done = await this.step(job);
      await db.prepare('UPDATE queue SET state = ?, at = ?, tries = 0, note = ? WHERE id = ?').bind(done.finished ? 'done' : 'running', done.at ?? job.at, String(done.note ?? '').slice(0, 900), job.id).run();
      next = done.wait ?? 500;
    } catch (e) {
      const tries = (job.tries ?? 0) + 1;
      await db.prepare('UPDATE queue SET state = ?, tries = ?, note = ? WHERE id = ?').bind(tries >= (job.kind === 'load' ? 12 : 3) ? 'failed' : 'running', tries, String(e?.stack ?? e).slice(0, 900), job.id).run();
      next = Math.min(5000 * tries, 60000); // wait longer each time, so a struggling site gets a rest
    }
    await this.ctx.storage.setAlarm(Date.now() + next);
  }

  async step(job) {
    const a = JSON.parse(job.args || '{}');
    if (job.kind === 'live') return { finished: true, note: `${await (async (t) => { const r = await liveFor(this.env.DB)[a.country](a); return `${Date.now() - t} ms ${JSON.stringify(r)}`; })(Date.now())}`.slice(0, 880) };
    if (job.kind === 'jobs') return { finished: true, note: JSON.stringify({ ...a, ...(await phJobs(a.position, a.destination)) }) };
    if (job.kind === 'load' && LISTS[a.country]?.paged) {
      const st = this.ctx.storage;
      if (job.at === 0) { for (const k of (await st.list({ prefix: 'block:' })).keys()) await st.delete(k); await st.delete('walk'); }
      const { rows, pages, state } = await phBlock((await st.get('walk')) ?? null);
      await st.put({ [`block:${String(job.at).padStart(5, '0')}`]: rows, walk: state });
      if (state.next < pages) return { at: state.next, wait: 2000, note: `${state.next} of ${pages} pages` };
      const done = await save(this.env.DB, a.country, [...(await st.list({ prefix: 'block:' })).values()].flat(), state.siteCount);
      return { finished: true, note: JSON.stringify(done) };
    }
    if (job.kind === 'load') return { finished: true, note: JSON.stringify(await load(this.env.DB, a.country)) };
    if (job.kind !== 'eval') return { finished: true, note: 'unknown job' };

    if (DROPPED.has(`${a.mode ?? 'full'}:${a.name}`)) return { finished: true, note: 'not run: the real offers run instead' };
    const { set, total } = offersFor(a);
    if (job.at >= total) return { finished: true, note: `${total} runs` };
    const row = await this.runOffer(a, set[job.at % set.length], Math.floor(job.at / set.length));
    if (!row) return { finished: false, at: job.at, wait: 30 * 60 * 1000, note: 'waiting for the daily AI allowance' };
    await this.env.DB.prepare(ADD_RUN).bind(...row).run();
    return { finished: job.at + 1 >= total, at: job.at + 1, wait: a.spare ? SPARE_GAP : 500, note: `${job.at + 1} of ${total}` };
  }

  /** One test offer through the whole check. Returns the row for the "runs" table, or nothing when the day's AI is used up. */
  async runOffer(a, offer, repeat) {
    const mode = a.mode ?? 'full';
    const t = Date.now();
    const meter = { calls: 0, in: 0, out: 0 };
    const off = new Set(a.off ?? []);
    if (mode === 'code') off.add('ai');
    // The offers from real life may use Groq as a visitor's check does. The other test runs stay on Cloudflare, so most of Groq's 100 requests a day are left for people using the page.
    const groq = a.name?.startsWith('real-') || a.spare ? this.env.GROQ_KEY : undefined;
    const ask = mode === 'hostile' ? hostileAsk() : makeAi(this.env.AI, { off, groq, spare: !!a.spare, log: (m, why) => console.warn('model error', m, why), meter: (u) => { meter.calls++; meter.in += u.in; meter.out += u.out; } });
    let got;
    if (mode === 'baseline') {
      try { const { json } = await ask('baseline', BASELINE, `Home country: ${offer.home}\n${offer.text}`, { models: [GEMMA], max: 300 }); got = { answer: json.answer, findings: [], gaps: [], detail: json.why }; } catch (e) { got = { answer: 'error', findings: [], gaps: [], detail: e.message }; }
    } else {
      let text = offer.text ?? '';
      if (offer.file) text = `${text}\n${(await readFile(this.env.AI, offer.file, off, { groq: a.spare ? groq : undefined })).text}`.trim();
      const db = testDb(this.env.DB);
      got = await runCase({ db, jobs: phJobs, ask, off }, { text, home: offer.home, homeName: offer.homeName });
      if (offer.reply) got = await runCase({ db, jobs: phJobs, ask, off }, { text: offer.reply, home: offer.home, homeName: offer.homeName }, got);
    }
    if (got.trace?.some((s) => /allowance is used up/.test(s.did))) return null;
    const g = grade(offer, got);
    const detail = { found: got.findings.map((f) => f.code), gaps: got.gaps.map((x) => x.code), missing: g.missing, facts: got.facts && Object.fromEntries(Object.entries(got.facts).filter(([, v]) => v?.value).map(([k, v]) => [k, v.value])), language: got.facts?.language, failed: got.trace?.filter((s) => s.failed).map((s) => `${s.agent}: ${s.did}`), lookups: got.lookups, used: meter, why: got.detail, repeat };
    return [`${mode}:${a.name ?? 'dev'}`, offer.id, VERSION, new Date().toISOString(), offer.expect.answer.join('|'), got.answer, g.pass ? 1 : 0, Date.now() - t, JSON.stringify(detail)];
  }
}
