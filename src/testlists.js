// Our invented agencies live on a copy of each government list. The real lists never hold them.
import INVENTED from '../tests/test-agencies.json';

/**
 * Test runs use a copy of each real list with our invented agencies added under "BD-TEST" and so on.
 * The look-ups face the real crowd of names, and no real agency is ever paired with a made-up offer.
 */
export const testDb = (db) => ({ prepare: (sql) => ({ bind: (c, ...rest) => db.prepare(sql).bind(Object.hasOwn(INVENTED, c) ? `${c}-TEST` : c, ...rest) }) });
