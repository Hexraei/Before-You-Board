// The job most real victims were offered: an office or online job in Cambodia, Laos, Myanmar or Thailand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeAsk, makeDb, q } from './helpers.js';
import { findLure } from '../src/scan.js';
import { decide } from '../src/decide.js';
import { runCase } from '../src/engine.js';

const run = (text, home = 'BD', replies = {}, prior) => runCase({ db: makeDb(), ask: fakeAsk(replies) }, { text, home, homeName: 'Kenya' }, prior);
const codes = (r) => r.findings.map((f) => f.code);

test('lure: a computer job in Cambodia is a warning, even with a work visa and a listed agency', async () => {
  const r = await run('Testwing Overseas Ltd., RL9001, 01700000001. Computer operator in Cambodia, 80,000 taka, work visa.');
  assert.equal(r.answer, 'doesnt_match');
  assert.ok(codes(r).includes('LURE_JOB') && codes(r).includes('LICENCE_ACTIVE'));
  assert.match(r.view.findings.find((f) => f.code === 'LURE_JOB').text, /Cambodia/);
});

test('lure: in Thailand it is a warning only when nobody is named, and the first answer never goes back', async () => {
  const seen = [];
  const go = (text, replies) => runCase({ db: makeDb(), ask: fakeAsk(replies), emit: (e) => e.type === 'early' && seen.push(e.answer) }, { text, home: 'KE', homeName: 'Kenya' });
  assert.equal((await go('Customer care job in Bangkok, salary 180,000 shillings.')).answer, 'doesnt_match');
  const named = await go('Customer care job in Bangkok with Paper Moon Hotels Ltd, work permit first.', { reader: { agency: q('Paper Moon Hotels Ltd') } });
  assert.equal(named.answer, 'couldnt_check');
  assert.deepEqual(seen, []);
});

test('lure: other work there, office work elsewhere, and jobs at home are left alone', () => {
  for (const [t, home] of [['Nurse for a clinic in Bangkok. Apply online.', 'NP'], ['Hotel housekeeping staff in Phnom Penh', 'BD'], ['Customer service in Dubai', 'IN'], ['Admin job in Bangkok', 'TH']]) assert.equal(findLure(t, home), null, t);
  for (const t of ['थाइल्याण्डमा डाटा इन्ट्री काम', 'কম্বোডিয়ায় কম্পিউটার অপারেটর', 'Lowongan admin di Kamboja', 'கம்போடியா டேட்டா என்ட்ரி வேலை', 'Kazi ya huduma kwa wateja nchini Thailand']) assert.ok(findLure(t, 'XX'), t);
});

test('lure: Poipet and Bavet count as places named in reports', async () => {
  assert.equal((await run('Admin officer in Poipet, 19,000 baht, free food.', 'TH')).answer, 'stop');
  assert.equal(decide([{ code: 'LURE_ROUTE' }], [{ code: 'NO_AGENCY' }]).answer, 'doesnt_match');
  assert.equal(decide([{ code: 'LURE_ROUTE' }, { code: 'LICENCE_ACTIVE' }], []).answer, 'not_proven');
});
