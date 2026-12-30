import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './helpers.js';
import { readOn } from '../src/reader.js';

function room() { const m = new Map(); return { m, get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { for (const [a, b] of typeof k === 'string' ? [[k, v]] : Object.entries(k)) m.set(a, structuredClone(b)); }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix, limit = Infinity }) => new Map([...m].filter(([k]) => k.startsWith(prefix)).slice(0, limit)) }; }
function world() {
  const db = makeDb();
  db.raw.exec("DELETE FROM agencies WHERE country = 'PH'; CREATE TABLE IF NOT EXISTS records(country TEXT, name TEXT, licence TEXT, body TEXT, read_at TEXT, PRIMARY KEY(country, name, licence)); CREATE TABLE IF NOT EXISTS queue(id INTEGER PRIMARY KEY, kind TEXT, state TEXT)");
  for (let i = 0; i < 20; i++) db.raw.exec(`INSERT INTO agencies(country,name,norm,licence,lic_norm,status_raw,state) VALUES('PH','Testwing ${i}','testwing${i}','L-${i}','l${i}','Active','active')`);
  return db;
}
const read = async (lines) => ({ rows: lines.flat().filter((a) => a.name !== 'Testwing 7').map((a) => ({ ...a, phones: ['1'] })), failed: [], why: 'slow', jars: [] });

test('Philippine numbers read on a day with no database writes left are kept, and copied when writing works again', async () => {
  const db = world(); const st = room(); let full = true; let writes = 0; let clock = Date.parse('2026-12-30T15:00:00Z');
  const lent = { prepare: (q) => db.prepare(q), batch: (x) => { writes++; if (full) throw new Error('daily row write limit'); return Promise.all(x.map((y) => y.run())); } };
  const env = { db: lent, st, read, now: () => clock };
  let r;
  for (let i = 0; i < 12; i++) { r = await readOn(env); clock += r.wait ?? 0; }
  assert.equal([...st.m.keys()].filter((k) => k.startsWith('row:')).length, 19);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM records').get().n, 0);
  assert.ok(r.wait >= 60000, 'waits instead of trying all night');
  assert.equal(writes, 0, 'nothing is written before the daily reset');
  clock = Date.parse('2026-12-31T00:02:00Z');
  r = await readOn(env);
  assert.equal(writes, 1);
  assert.ok(r.wait >= 60000, 'a refused write is tried again later');
  full = false; clock += 11 * 60000;
  r = await readOn(env);
  assert.equal(r.wait, null, r.note);
  const rows = db.raw.prepare('SELECT read_at FROM records').all();
  assert.equal(rows.length, 19, 'one agency never answered and is given up');
  assert.ok(rows.every((x) => x.read_at.startsWith('2026-12-30T15:0')), 'dated when it was read, not when it was copied');
  assert.equal((await readOn(env)).note, 'read this week');
});

test('the Philippine reader stays off the site while a test run is going', async () => {
  const db = world(); let asked = 0;
  db.raw.exec("INSERT INTO queue(kind,state) VALUES('eval','running')");
  const r = await readOn({ db, st: room(), read: async (l) => { asked++; return read(l); }, now: () => Date.parse('2026-12-31T00:10:00Z') });
  assert.equal(asked, 0);
  assert.equal(r.wait, 5 * 60000);
});
