import { SCHEMA, makeDb } from './helpers.js';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LISTS } from '../src/lists.js';
import { inspect } from '../src/loader.js';

test('Bangladesh: rows and the site’s own total are read from the page', () => {
  const html = '<p>Total Agent: <b>2,868</b></p><table><tr><th>SL</th></tr><tr><td>1</td><td>RL0001</td><td>A &amp; B Overseas</td><td>Dhaka</td><td>017</td><td><span>Active</span></td><td>01/Jan/2030</td></tr></table>';
  assert.deepEqual(LISTS.BD.parse(html), [{ name: 'A & B Overseas', licence: 'RL0001', phone: '017', status: 'Active', validTo: '01/Jan/2030' }]);
  assert.equal(LISTS.BD.siteCount(html), 2868);
});
test('Nepal: the JSON answer is read, and anything else gives no rows', () => {
  assert.equal(LISTS.NP.parse('[{"permissionNo":"1/2","name":"X","telephone":"01","statusName":"Active"},{"name":null}]').length, 1);
  assert.deepEqual(LISTS.NP.parse('<html>login</html>'), []);
});
test('list-changed: a load that is cut short, shrunken or strange is refused', () => {
  const rows = (n, status = 'Active') => Array.from({ length: n }, (_, i) => ({ name: `A${i}`, licence: `RL${i}`, status }));
  assert.equal(inspect('BD', rows(2868), 2868, 2860), null);
  assert.match(inspect('BD', rows(1200), 2868), /only 1200/);
  assert.match(inspect('BD', rows(2500), 2868), /site says 2868/);
  assert.match(inspect('BD', rows(2100), null, 2868), /down from/);
  assert.match(inspect('BD', rows(2868, 'New word'), 2868), /don’t know/);
});

test('Philippines: name, licence and status come out clean, and a missing type letter still matches', async () => {
  const html = '<h3>Agency directory <span>3,803</span></h3><table><tbody><tr><td><form><button>PAPER BOAT INT`L. CORP</button></form><span>Land-based</span></td><td>DMW-001-LB-01012026-R</td><td><span>Valid License</span></td></tr><tr><td>OLD BOAT INC <span>Sea-based</span></td><td>Not recorded</td><td>Delisted</td></tr></tbody></table>';
  assert.equal(LISTS.PH.siteCount(html), 3803);
  assert.deepEqual(LISTS.PH.parse(html).map((r) => [r.name, r.licence, r.status]), [['PAPER BOAT INT`L. CORP', 'DMW-001-LB-01012026-R', 'Valid License'], ['OLD BOAT INC', null, 'Delisted']]);
  const { licenceKey, nameKey } = await import('../src/text.js');
  assert.equal(licenceKey('DMW-001-LB-01012026'), licenceKey('dmw 001 LB 01012026-R'));
  assert.equal(nameKey('PAPER BOAT INT`L. CORP'), nameKey('Paper Boat International Corporation'));
});

test('list-changed: the Philippine pages are walked one at a time, and a repeated page is never kept', async () => {
  const { phBlock, pace } = await import('../src/loader.js');
  pace.ms = 0;
  const real = globalThis.fetch;
  const pages = 20;
  let calls = 0;
  let stuck = false;
  const html = (p) => `<h3>Agency directory <span>${pages * 25}</span></h3><input name="context" value="p${p}"><table>${Array.from({ length: 25 }, (_, i) => `<tr><td>AGENCY ${p * 25 + i}</td><td>DMW-${p * 25 + i}-LB-01012026-R</td><td>Valid License</td></tr>`).join('')}</table>`;
  globalThis.fetch = async (_, o = {}) => {
    calls++;
    if (calls % 7 === 0) return new Response('', { status: 522 });
    const f = o.body ? new URLSearchParams(o.body) : null;
    // Like the real site: it turns one page from wherever the session is, whatever page number is asked for.
    const at = f?.get('action') === 'page' ? Number(f.get('context').slice(1)) + (stuck ? 0 : 1) : 0;
    return new Response(html(at));
  };
  try {
    let state = null;
    const rows = [];
    for (let i = 0; i < 40 && (!state || state.next < pages); i++) { try { const r = await phBlock(state); rows.push(...r.rows); state = r.state; } catch { /* the next step tries again */ } }
    assert.equal(new Set(rows.map((r) => r.licence)).size, pages * 25);
    assert.equal(rows.length, pages * 25);
    stuck = true;
    await assert.rejects(phBlock({ ...state, next: 5 }), /same page|522/);
  } finally { globalThis.fetch = real; }
});

test('one Philippine agency’s own page is read field by field, without the representative’s name', async () => {
  const { agencyLinks, agencyRecord } = await import('../src/lists.js');
  const list = '<table><tr><th>Agency</th></tr><tr> <td><form method="post"><input type="hidden" name="agencyId" value="77"><input type="hidden" name="row" value="0"> <button class="agency-link" name="action" value="detail" >PAPER BOAT INT`L</button></form><span class="cell-meta">Land-based</span></td> <td>DMW-1</td><td><span>Valid License</span></td></tr></table>';
  assert.deepEqual(agencyLinks(list), [{ id: '77', row: '0', name: 'PAPER BOAT INT`L', licence: 'DMW-1' }]);
  const page = '<div class="profile"><p>Agency details</p><h2 tabindex="-1" autofocus>PAPER BOAT INT`L</h2><dl> <div><dt>License number</dt><dd>DMW-1</dd></div> <div><dt>License status</dt><dd><span>Valid License</span></dd></div> <div><dt>Representative</dt><dd>A PERSON</dd></div> <div><dt>Contact number</dt><dd>(02) 55501234/09175550100</dd></div> <div><dt>Email address</dt><dd>a@b.test</dd></div> <div><dt>Website</dt><dd> Not recorded </dd></div></dl></div>';
  const r = agencyRecord(page);
  assert.equal(r.phone, '(02) 55501234/09175550100');
  assert.equal(r.website, null);
  assert.ok(!JSON.stringify(r).includes('PERSON'));
});

test('Philippine records are read one after another, and a failed one is reported so it’s tried again', async () => {
  const { phRecords } = await import('../src/loader.js');
  const real = globalThis.fetch;
  let fail = 1;
  globalThis.fetch = async (_, o = {}) => {
    const f = new URLSearchParams(o.body);
    const wrap = (h) => new Response(`<input name="context" value="c1">${h}`);
    if (f.get('action') === 'detail') { if (fail-- > 0) return new Response('', { status: 522 }); return wrap(`<div class="profile"><h2>AGENCY ${f.get('agencyId')}</h2><dl><div><dt>Contact number</dt><dd>0917555000${f.get('agencyId')}</dd></div></dl></div>`); }
    if (f.get('action') !== 'searchAgencies') return wrap('');
    const i = f.get('agencyQuery').split('-')[1];
    return wrap(`<table><tr><td><input name="agencyId" value="${i}"><input name="row" value="0"><button class="agency-link">AGENCY ${i}</button></td><td>DMW-${i}</td><td>Valid License</td></tr></table>`);
  };
  try {
    const a = (i) => ({ name: `AGENCY ${i}`, licence: `DMW-${i}` });
    const r = await phRecords([[a(1), a(2)], [a(3)]]);
    assert.equal(r.rows.length, 2);
    assert.equal(r.failed.length, 1);
    assert.equal(r.rows.find((x) => x.name === 'AGENCY 2').phone, '09175550002');
  } finally { globalThis.fetch = real; }
});

test('a daily load writes only the agencies that changed', async () => {
  const { save } = await import('../src/loader.js');
  const { LISTS } = await import('../src/lists.js');
  const raw = new DatabaseSync(':memory:');
  raw.exec(SCHEMA);
  let wrote = 0;
  const run = (sql, v) => ({ all: async () => ({ results: raw.prepare(sql).all(...v).map((r) => ({ ...r })) }), first: async () => raw.prepare(sql).get(...v) ?? null, run: async () => { const n = raw.prepare(sql).run(...v).changes; if (/agencies/.test(sql)) wrote += Number(n); } });
  const db = { prepare: (sql) => ({ bind: (...v) => run(sql, v) }), batch: async (l) => { for (const s of l) await s.run(); } };
  const status = Object.keys(LISTS.BD.state)[0];
  const list = Array.from({ length: 2100 }, (_, i) => ({ name: `Test ${i} Ltd`, licence: `RL${i}`, status, phone: null, validTo: null }));
  assert.equal((await save(db, 'BD', list, 2100)).ok, true);
  assert.equal(wrote, 2100);
  wrote = 0;
  const next = list.slice(1).map((r) => (r.licence === 'RL7' ? { ...r, status: 'Cancelled' } : r)).concat({ ...list[1], name: 'New One Ltd', licence: 'RL9999' });
  const r = await save(db, 'BD', next, 2100);
  assert.deepEqual([r.added, r.removed, wrote], [2, 2, 4]);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM agencies").get().n, 2100);
});

test('the invented agencies are added in memory, and the real list stays clean', async () => {
  const { testDb } = await import('../src/testlists.js');
  const { findAgency, findLicence, listInfo, listNames } = await import('../src/lists.js');
  const db = makeDb({ data: { BD: [{ name: 'Someone Else Ltd', licence: 'RL1', status: 'Active' }] } });
  const t = testDb(db);
  assert.equal((await findLicence(t, 'BD', 'RL9007')).kind, 'one');
  assert.equal((await findAgency(t, 'BD', 'Papercrane Overseas')).kind, 'one');
  assert.equal((await findAgency(db, 'BD', 'Papercrane Overseas')).kind, 'none');
  const info = await listInfo(t, 'BD');
  assert.equal((await listNames(t, 'BD', info)).rows, info.rows);
});
