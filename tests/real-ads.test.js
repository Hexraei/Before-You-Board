// Ways real licensed agencies write their own ads that once made us say "Doesn't match". Found with real ads; the names here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './helpers.js';
import { formerName, nameKey, sameLicence, splitName } from '../src/text.js';
import { findAgency, findLicence, listInfo, listNames } from '../src/lists.js';
import { findLicences, findPhones } from '../src/scan.js';
import { runCase } from '../src/engine.js';
import { deadAsk } from './helpers.js';

const DATA = {
  PH: [{ name: 'PAPER KITE GLOBAL SERVICES ,INC.( FOR:OLD KITE RESOURCES INC.)', licence: 'DMW-998-LB-02202026-R', phone: null, status: 'Valid License' }, { name: 'TIN DRUM CONTRACTOR INCORPORATED', licence: 'DMW-997-LB-03082024-R', phone: null, status: 'Valid License' }],
  NP: [
    { name: 'PAPER LANTERN PLACEMENT PVT.LTD.(BRASS LANTERN OVERSEAS PVT. LTD.)', licence: '9821/066/67', phone: '+97714000001', status: 'Active' },
    { name: 'CLOSED LANTERN OVERSEAS PVT. LTD.', licence: '9822/066/67', phone: '4000002', status: 'Blocked' },
  ],
};
const codes = (r) => r.findings.map((f) => f.code);

test('real ads: today’s name is found when the list prints an older name after it', async () => {
  for (const [listed, ad, other] of [
    ['PAPER KITE GLOBAL SERVICES ,INC.( FOR:OLD KITE RESOURCES INC.)', 'Paper Kite Global Services, Inc.', 'OLD KITE RESOURCES INC.'],
    ['PAPER LANTERN PVT. LTD.(BRASS LANTERN PVT. LTD.)', 'Paper Lantern Pvt. Ltd.', 'BRASS LANTERN PVT. LTD.'],
    ['PAPER KITE INC (FORMERLY OLD KITE INC)', 'Paper Kite', 'OLD KITE INC'],
    ['PAPER KITE SERVICES CORP. FOR:(OLD KITE INT`L INC)', 'Paper Kite Services Corp.', 'OLD KITE INT`L INC'],
    ['PAPER KITE TRAVELS LTD (PKTL)', 'Paper Kite Travels Ltd', null],
    ['MC PAPER (PHILS) & PLACEMENT AGENCY INC(MC PAPER (PHILS) & PLACEMENT)', 'MC Paper (Phils) & Placement Agency Inc', 'MC PAPER (PHILS) & PLACEMENT'],
  ]) { assert.equal(nameKey(listed), nameKey(ad), listed); assert.equal(formerName(listed), other, listed); }
  for (const whole of ['PAPER KITE (BD) LTD', 'PAPER KITE OVERSEAS (P) LTD.', 'PAPER KITE (PVT.) LIMITED', 'PAPER KITE CORPORATION (INTERNATIONAL)', 'PAPER KITE OVERSEAS (P.) LTD.', 'Paper Kite Manpower for Overseas Work Ltd']) assert.equal(splitName(whole).other, null, whole);
  assert.notEqual(nameKey('PAPER KITE CORPORATION (INTERNATIONAL)'), nameKey('PAPER KITE CORPORATION'));
});

test('real ads: names saved before this change are found too, by name and in the text', async () => {
  const db = makeDb({ data: DATA });
  db.raw.exec("UPDATE agencies SET norm = 'paperlanternplacementbrasslanternoverseas', former = NULL WHERE licence = '9821/066/67'");
  assert.equal((await findAgency(db, 'NP', 'Paper Lantern Placement Pvt. Ltd.')).kind, 'one');
  assert.equal((await findAgency(db, 'NP', 'Paper Lantern Place')).kind, 'none');
  assert.ok((await listNames(db, 'NP', await listInfo(db, 'NP'))).names.has('paperlanternplacement'));
});

test('real ads: a licence number written the way ads write it is the same number', async () => {
  const db = makeDb({ data: DATA });
  assert.ok(findLicences('DMW License No. 997-LB-03082024-R').length);
  assert.equal((await findLicence(db, 'PH', '997-LB-03082024-R')).rows[0]?.name, DATA.PH[1].name);
  for (const l of ['9821/066/067', '9821/066/67', '9821/66/67', '9821']) assert.equal((await findLicence(db, 'NP', l)).kind, 'one', l);
  for (const l of ['9821/067/68', '821/066/67', '98210/066/67']) assert.equal((await findLicence(db, 'NP', l)).kind, 'none', l);
  assert.ok(sameLicence('RL-0345', 'rl 345') && !sameLicence('997-LB-03082024', '997-LB-03082025'));
});

test('real ads: a second office line beside the listed number is mentioned, and a mobile is still a warning', async () => {
  const ad = 'Paper Lantern Placement Pvt. Ltd., Lic. No. 9821/066/067, Kathmandu. Cleaner, Qatar, work visa, contract 2 years. ';
  const run = (text) => runCase({ db: makeDb({ data: DATA }), ask: deadAsk }, { text, home: 'NP' });
  const two = await run(`${ad}+977-1-4000001, 01-4300009`);
  assert.ok(codes(two).includes('PHONE_SAME') && codes(two).includes('LICENCE_ACTIVE') && !codes(two).includes('PHONE_ADDED'));
  assert.ok(two.gaps.some((g) => g.code === 'CONTACT_NOT_LISTED'));
  assert.ok(codes(await run(`${ad}+977-1-4000001, WhatsApp 9800000009`)).includes('PHONE_ADDED'));
  assert.ok(codes(await run(`${ad}01-4300009`)).includes('PHONE_DIFFERENT')); // without the listed number, nothing ties the line to the agency
  assert.ok(codes(await run(ad.replace('Paper', 'Closed').replace('9821', '9822').replace(' Placement', ' Overseas'))).includes('LICENCE_NOT_ACTIVE'));
});

test('real ads: the number of an approval paper is not a phone number', () => {
  assert.deepEqual(findPhones('LT No. 347822, Chalani No. 60000982, call 01-4000001'), ['01-4000001']);
  assert.deepEqual(findPhones('चलानी नं. 60000982'), []);
  assert.deepEqual(findPhones('Reference: 9800000009'), ['9800000009']);
  assert.deepEqual(findPhones('WhatsApp 60000982'), ['60000982']);
});
