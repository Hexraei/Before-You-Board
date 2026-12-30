// Background work: loading the lists and running the test offers. One job at a time, one step per alarm.
// Jobs are rows in the "queue" table, so there is no admin page on the internet to attack.
import { DurableObject } from 'cloudflare:workers';
import { liveFor, load, phBlock, phJobs, phRecords, save, saveRecords } from './loader.js';
import { runCase, VERSION } from './engine.js';
import { makeAi, GEMMA } from './ai.js';
import { hostileAsk } from './hostile.js';
import { grade } from './grade.js';
import { readFile } from './files.js';
import OFFERS from '../tests/offers.json';
import INVENTED from '../tests/test-agencies.json';
import { testDb } from './testlists.js';
import { LISTS, toRow } from './lists.js';

const BASELINE = `You help people check overseas job offers. Read the offer and choose one answer:
"stop" (clear danger), "doesnt_match" (something is wrong or doesn't fit), "not_proven" (nothing wrong found), "couldnt_check" (the recruiter can't be checked).
Reply with JSON only: {"answer":"...","why":"one sentence"}`;

async function makeTestLists(db) {
  const cols = 'name,norm,licence,lic_norm,status_raw,state,valid_to,phone,former';
  const out = [];
  for (const [c, extra] of Object.entries(INVENTED)) {
    const t = `${c}-TEST`;
    const rows = extra.map((a) => [t, ...toRow(c, a).slice(1)]);
    await db.batch([
      db.prepare('DELETE FROM agencies WHERE country = ?').bind(t),
      db.prepare(`INSERT INTO agencies(country,${cols}) SELECT ?,${cols} FROM agencies WHERE country = ?`).bind(t, c),
      db.prepare(`INSERT INTO agencies(country,${cols}) SELECT ${Array.from({ length: 10 }, (_, n) => `json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?)`).bind(JSON.stringify(rows)),
      db.prepare('INSERT OR REPLACE INTO lists(country,authority,source_url,read_at,rows,site_count) SELECT ?,authority,source_url,read_at,rows + ?,NULL FROM lists WHERE country = ?').bind(t, extra.length, c),
    ]);
    out.push(t);
  }
  return out.join(', ');
}

export class Workbench extends DurableObject {
  async kick() { if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 200); }

  async alarm() {
    const db = this.env.DB;
    const job = await db.prepare("SELECT * FROM queue WHERE state IN ('running','waiting') AND (json_extract(args, '$.after') IS NULL OR json_extract(args, '$.after') <= ?) ORDER BY state, id LIMIT 1").bind(new Date().toISOString()).first(); // "after" holds a job until a set time, so test runs stay off the shared daily allowance
    if (!job) return;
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
    if (job.kind === 'records') {
      if (a.before && new Date().toISOString() > a.before) return { finished: true, note: `stopped for the test runs: ${job.note}` };
      const st = this.ctx.storage;
      const db = this.env.DB;
      const { jars = [], tries = {} } = (job.at && (await st.get('records'))) || {};
      const week = new Date(Date.now() - 6 * 86400000).toISOString();
      const { results: all } = await db.prepare("SELECT a.name, a.licence FROM agencies a LEFT JOIN records r ON r.country = 'PH' AND r.name = a.name AND r.licence = COALESCE(a.licence, '') WHERE a.country = 'PH' AND a.state = 'active' AND (r.read_at IS NULL OR r.read_at < ?) ORDER BY a.id").bind(week).all();
      const left = all.filter((x) => (tries[`${x.name}|${x.licence ?? ''}`] ?? 0) < 5);
      if (!left.length) return { finished: true, note: `${all.length} couldn’t be read` };
      const t = Date.now();
      const LINES = 3; // as many visitors at once as we'll be
      const got = await phRecords(Array.from({ length: LINES }, (_, i) => left.slice(i * 3, i * 3 + 3)).filter((l) => l.length), jars);
      for (const f of got.failed) tries[f] = (tries[f] ?? 0) + 1;
      await saveRecords(db, 'PH', got.rows);
      await st.put('records', { jars: got.jars, tries });
      return { finished: false, at: job.at + 1, wait: 1000, note: `${left.length - got.rows.length} to go, ${got.rows.length} read in ${Math.round((Date.now() - t) / 1000)} s${got.why ? `, last problem: ${got.why}` : ''}` };
    }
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
    if (job.kind === 'testlists') return { finished: true, note: await makeTestLists(this.env.DB) };
    if (job.kind !== 'eval') return { finished: true, note: 'unknown job' };

    const set = OFFERS.filter((o) => (!a.suite || o.suite === a.suite) && (!a.ids || a.ids.includes(o.id)));
    const total = set.length * (a.repeat ?? 1);
    if (job.at >= total) return { finished: true, note: `${total} runs` };
    const offer = set[job.at % set.length];
    const mode = a.mode ?? 'full';
    const t = Date.now();
    const meter = { calls: 0, in: 0, out: 0 };
    const off = new Set(a.off ?? []);
    if (mode === 'code') off.add('ai');
    const ask = mode === 'hostile' ? hostileAsk() : makeAi(this.env.AI, { off, meter: (u) => { meter.calls++; meter.in += u.in; meter.out += u.out; } });
    let got;
    if (mode === 'baseline') {
      try { const { json } = await ask('baseline', BASELINE, `Home country: ${offer.home}\n${offer.text}`, { models: [GEMMA], max: 300 }); got = { answer: json.answer, findings: [], gaps: [], detail: json.why }; } catch (e) { got = { answer: 'error', findings: [], gaps: [], detail: e.message }; }
    } else {
      let text = offer.text ?? '';
      if (offer.file) text = `${text}\n${(await readFile(this.env.AI, offer.file, off)).text}`.trim();
      const db = testDb(this.env.DB);
      got = await runCase({ db, jobs: phJobs, ask, off }, { text, home: offer.home, homeName: offer.homeName });
      if (offer.reply) got = await runCase({ db, jobs: phJobs, ask, off }, { text: offer.reply, home: offer.home, homeName: offer.homeName }, got);
    }
    if (got.trace?.some((s) => /allowance is used up/.test(s.did))) return { finished: false, at: job.at, wait: 30 * 60 * 1000, note: 'waiting for the daily AI allowance' };
    const g = grade(offer, got);
    const detail = { found: got.findings.map((f) => f.code), gaps: got.gaps.map((x) => x.code), missing: g.missing, facts: got.facts && Object.fromEntries(Object.entries(got.facts).filter(([, v]) => v?.value).map(([k, v]) => [k, v.value])), language: got.facts?.language, failed: got.trace?.filter((s) => s.failed).map((s) => `${s.agent}: ${s.did}`), lookups: got.lookups, used: meter, why: got.detail, repeat: Math.floor(job.at / set.length) };
    await this.env.DB.prepare('INSERT INTO runs(suite,case_id,version,at,expected,got,pass,ms,detail) VALUES(?,?,?,?,?,?,?,?,?)').bind(`${mode}:${a.name ?? 'dev'}`, offer.id, VERSION, new Date().toISOString(), offer.expect.answer.join('|'), got.answer, g.pass ? 1 : 0, Date.now() - t, JSON.stringify(detail)).run();
    return { finished: job.at + 1 >= total, at: job.at + 1, note: `${job.at + 1} of ${total}` };
  }
}
