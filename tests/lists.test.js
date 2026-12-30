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
