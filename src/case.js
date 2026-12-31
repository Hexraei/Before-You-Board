// One separate store per case. Nothing here is shared with any other case, and it deletes itself after 24 hours.
import { DurableObject } from 'cloudflare:workers';
import { runCase } from './engine.js';
import { makeAi } from './ai.js';
import { hostileAsk } from './hostile.js';
import { readFile } from './files.js';
import { openLink } from './link.js';
import { liveFor, phJobs } from './loader.js';
import { testDb } from './testlists.js';

export const KEEP_MS = 24 * 3600 * 1000;
const STALE_MS = 90 * 1000;

export class CaseRoom extends DurableObject {
  /** What the person gets when they come back to a case. */
  async read() {
    const c = await this.ctx.storage.get('case');
    if (!c) return null;
    const status = c.status === 'running' && Date.now() - c.startedAt > STALE_MS ? 'unfinished' : c.status;
    return { ...c, status, deleteAt: await this.ctx.storage.getAlarm() };
  }

  /** Counts one visitor's requests in an hour. It lives here and not in the database, so a full database can't switch the limits off. */
  async hit(hour) {
    const old = await this.ctx.storage.get('hits');
    const n = old?.hour === hour ? old.n + 1 : 1;
    await this.ctx.storage.put('hits', { hour, n });
    if (n === 1) await this.ctx.storage.setAlarm(Date.now() + 2 * 3600 * 1000);
    return n;
  }

  /** Opens a linked page here and not at the front door, which has very little time per request. Nothing of it is stored. */
  async open(address, own) { return openLink(address, { own }); }

  async erase() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() { await this.ctx.storage.deleteAll(); }

  /** Streams each step as one line of JSON while the case runs. */
  async fetch(request) {
    const { offer, off, reply, codeOnly, sample } = await request.json();
    const old = await this.ctx.storage.get('case');
    if (reply && !old?.result) return Response.json({ error: 'This case is gone or didn’t finish. Start a new check.' }, { status: 404 });
    if (old?.status === 'running' && Date.now() - old.startedAt < STALE_MS) return Response.json({ error: 'This case is still running.' }, { status: 409 });

    const demo = reply ? !!old?.demo : !!sample;
    // Saved before the first step, so a crash leaves a case that says it didn't finish.
    const c = { status: 'running', demo, startedAt: Date.now(), offer: { home: offer.home, homeName: offer.homeName, language: offer.language }, off, result: old?.result ?? null, turns: old?.turns ?? [] };
    await this.ctx.storage.put('case', c);
    if (!old) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);

    const { readable, writable } = new TransformStream();
    const out = writable.getWriter();
    const enc = new TextEncoder();
    let open = true;
    const emit = (e) => { if (open) out.write(enc.encode(`${JSON.stringify(e)}\n`)).catch(() => { open = false; }); };

    const work = (async () => {
      const flags = new Set(off ?? []);
      if (codeOnly) flags.add('ai');
      const meter = { calls: 0, in: 0, out: 0 };
      const ask = flags.has('hostile') ? hostileAsk() : makeAi(this.env.AI, { off: flags, groq: this.env.GROQ_KEY, log: (m, why) => console.warn('model error', m, why), meter: (u) => { meter.calls++; meter.in += u.in; meter.out += u.out; if (u.model.startsWith('groq/')) meter.groq = (meter.groq ?? 0) + 1; } });
      try {
        let text = offer.text ?? '';
        if (offer.file) {
          const got = await readFile(this.env.AI, offer.file, flags, { groq: this.env.GROQ_KEY });
          emit({ type: 'step', at: Date.now() - c.startedAt, agent: 'intake', did: got.said });
          text = `${text}\n${got.text}`.trim();
        }
        const result = await runCase({ db: demo ? testDb(this.env.DB) : this.env.DB, jobs: phJobs, live: demo ? undefined : liveFor(this.env.DB), ask, off: flags, emit, demo }, { ...offer, file: undefined, text }, reply ? old.result : undefined);
        c.status = 'done';
        c.result = result;
        c.turns = [...c.turns, { answer: result.answer, at: Date.now() }].slice(-10);
        await this.ctx.storage.put('case', c);
        console.log('models used:', JSON.stringify(meter));
        emit({ type: 'done', used: meter });
      } catch (e) {
        c.status = 'unfinished';
        await this.ctx.storage.put('case', c);
        console.error('case failed', e?.stack ?? e);
        emit({ type: 'failed', error: 'This check didn’t finish. Nothing was decided. Please run it again.' });
      } finally {
        if (open) await out.close().catch(() => {});
      }
    })();
    this.ctx.waitUntil(work);
    return new Response(readable, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
  }
}
