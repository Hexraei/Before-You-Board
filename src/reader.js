// Reads the phone number and email of every active Philippine agency, a few at a time, in the background.
// What it reads is kept in this room first and copied to the database after, just after the next daily reset (midnight UTC).
// The free plan's daily writes are shared with other apps, so the copying never uses up what is left of a day.
import { phRecords, saveRecords } from './loader.js';

const LINES = 3; // as many visitors at once as we'll be
const TRIES = 5;
const WEEK = 6 * 86400000; // phone numbers change slowly
const id = (a) => `${a.name}|${a.licence ?? ''}`;

/** @param {{db:any, st:any, read?:Function, now?:()=>number}} env  @returns {Promise<{wait:number|null, note:string}>} no wait means it is finished */
export async function readOn({ db, st, read = phRecords, now = Date.now }) {
  if (now() - ((await st.get('over')) ?? 0) < WEEK) return { wait: null, note: 'read this week' };
  let s = await st.get('todo');
  if (!s) {
    const { results } = await db.prepare("SELECT a.name, a.licence FROM agencies a LEFT JOIN records r ON r.country = 'PH' AND r.name = a.name AND r.licence = COALESCE(a.licence, '') WHERE a.country = 'PH' AND a.state = 'active' AND (r.read_at IS NULL OR r.read_at < ?) ORDER BY a.id").bind(new Date(now() - WEEK).toISOString()).all();
    s = { left: results.map((a) => ({ name: a.name, licence: a.licence })), jars: [], tries: {}, gaveUp: 0, hold: 0 };
  }
  // Midnight UTC after the start is when a new day of database writes begins.
  s.from ??= (Math.floor(now() / 86400000) + 1) * 86400000 + 60000;
  // The test runs ask the same site about jobs, so stay out of their way.
  const busy = await db.prepare("SELECT 1 FROM queue WHERE kind = 'eval' AND state = 'running' LIMIT 1").first();
  let read1 = 0;
  let why = null;
  if (s.left.length && !busy) {
    const batch = s.left.splice(0, LINES * 3);
    const got = await read(Array.from({ length: LINES }, (_, i) => batch.slice(i * 3, i * 3 + 3)).filter((l) => l.length), s.jars);
    s.jars = got.jars;
    why = got.why;
    const have = new Set(got.rows.map(id));
    const readAt = new Date(now()).toISOString();
    if (got.rows.length) await st.put(Object.fromEntries(got.rows.map((r) => [`row:${id(r)}`, { ...r, readAt }])));
    read1 = got.rows.length;
    for (const a of batch) if (!have.has(id(a))) { s.tries[id(a)] = (s.tries[id(a)] ?? 0) + 1; if (s.tries[id(a)] < TRIES) s.left.push(a); else s.gaveUp++; }
  }
  if (now() >= Math.max(s.hold, s.from)) {
    const kept = await st.list({ prefix: 'row:', limit: 50 });
    if (kept.size) try { await saveRecords(db, 'PH', [...kept.values()]); await st.delete([...kept.keys()]); } catch (e) { why ??= e.message; s.hold = now() + 10 * 60000; }
  }
  const waiting = (await st.list({ prefix: 'row:' })).size;
  const note = `${s.left.length} left to read, ${read1} read now, ${waiting} waiting for the database, ${s.gaveUp} given up${why ? `, last problem: ${why}` : ''}`;
  if (!s.left.length && !waiting) { await st.put('over', now()); await st.delete('todo'); return { wait: null, note }; }
  await st.put('todo', s);
  if (s.left.length && !busy) return { wait: 1000, note };
  return { wait: waiting && now() >= Math.max(s.hold, s.from) ? 1000 : 5 * 60000, note };
}
