// Test runs and the examples on the page see the real lists with our invented agencies added in memory.
// The saved lists never hold them, so no real agency is ever paired with a made-up offer.
import INVENTED from '../tests/test-agencies.json' with { type: 'json' };
import { toRow } from './lists.js';

const COLS = ['country', 'name', 'norm', 'licence', 'lic_norm', 'status_raw', 'state', 'valid_to', 'phone', 'former'];
const EXTRA = Object.fromEntries(Object.entries(INVENTED).map(([c, list]) => [c, list.map((a) => Object.fromEntries(toRow(c, a).map((v, i) => [COLS[i], v])))]));
export const testDb = (db) => ({ prepare: (sql) => db.prepare(sql), extra: EXTRA });
