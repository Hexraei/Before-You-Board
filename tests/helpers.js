// A stand-in for the database and for the models, so every guard can be tested without the internet.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { toRow } from '../src/lists.js';
import { AiDown } from '../src/ai.js';

export const SCHEMA = `CREATE TABLE agencies(id INTEGER PRIMARY KEY,country TEXT,name TEXT,norm TEXT,licence TEXT,lic_norm TEXT,status_raw TEXT,state TEXT,valid_to TEXT,phone TEXT,former TEXT);
CREATE TABLE lists(country TEXT PRIMARY KEY,authority TEXT,source_url TEXT,read_at TEXT,rows INTEGER,site_count INTEGER);`;

/** Invented agencies. No real company is named in a test. */
export const AGENCIES = JSON.parse(readFileSync(new URL('./test-agencies.json', import.meta.url), 'utf8'));

export function makeDb({ readAt = new Date().toISOString(), rows, siteCount, data = AGENCIES } = {}) {
  const raw = new DatabaseSync(':memory:');
  raw.exec(SCHEMA);
  const ins = raw.prepare('INSERT INTO agencies(country,name,norm,licence,lic_norm,status_raw,state,valid_to,phone,former) VALUES(?,?,?,?,?,?,?,?,?,?)');
  for (const [c, list] of Object.entries(data)) {
    for (const a of list) ins.run(...toRow(c, a));
    raw.prepare('INSERT INTO lists VALUES(?,?,?,?,?,?)').run(c, `${c} office`, `https://example.test/${c}`, readAt, rows?.[c] ?? list.length, siteCount?.[c] ?? null);
  }
  const run = (sql, v) => ({ all: async () => ({ results: raw.prepare(sql).all(...v) }), first: async () => raw.prepare(sql).get(...v) ?? null, run: async () => raw.prepare(sql).run(...v) });
  return { raw, prepare: (sql) => ({ ...run(sql, []), bind: (...v) => run(sql, v) }) };
}

const empty = { reader: {}, planner: { plan: [] }, recruiter: { calls: [], why: '' }, job: { visa_other_work: null }, route: { calls: [], route_elsewhere: null }, challenger: { missed: [], calls: [], comment: '' }, writer: {} };
/** Models that return what the test gives them. A function gets the prompt text. */
export function fakeAsk(replies = {}, log = []) {
  return async (role, system, user) => {
    log.push({ role, system, user });
    const r = Object.hasOwn(replies, role) ? replies[role] : empty[role];
    const v = typeof r === 'function' ? r(user, log.filter((l) => l.role === role).length) : r;
    if (v instanceof Error) throw v;
    return { json: structuredClone(v), model: 'fake' };
  };
}
export const deadAsk = async () => { throw new AiDown('no answer'); };
export const q = (value, quote = value) => ({ value, quote });

/** Repeatable random numbers. */
export function seeded(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
