// The government recruiter lists: where each one lives, how to read it, and how to search the saved copy.
import { nameKey, strictKey, licenceKey, sameLicence, formerName, similarity } from './text.js';

/** @typedef {{name:string, licence:string|null, status:string, state:'active'|'inactive'|'unclear', validTo:string|null, phone:string|null}} Agency */

const clean = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&#x27;/gi, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const tableRows = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => clean(c[1])));

export const LISTS = {
  BD: {
    country: 'Bangladesh', authority: 'Overseas Employment Platform, Government of Bangladesh', url: 'https://www.oep.gov.bd/agencies', hasLicence: true, hasPhone: true,
    /** The page prints its own total, so we can tell whether we read all of it. */
    siteCount: (html) => Number(/Total Agent:?\s*(?:<[^>]+>\s*)*([\d,]+)/i.exec(html)?.[1]?.replace(/,/g, '')) || null,
    parse: (html) => tableRows(html).filter((r) => r.length >= 7 && /^RL/i.test(r[1])).map((r) => ({ name: r[2], licence: r[1], phone: r[4], status: r[5], validTo: r[6] })),
    state: { Active: 'active', Expired: 'inactive', Cancelled: 'inactive', Suspended: 'inactive', 'Server Locked': 'unclear' },
  },
  NP: {
    country: 'Nepal', authority: 'Department of Foreign Employment, Government of Nepal', url: 'https://foreignjob.dofe.gov.np/Home/RecruitmentAgency', hasLicence: true, hasPhone: true,
    siteCount: () => null,
    parse: (body) => { let list; try { list = JSON.parse(body); } catch { return []; } return (Array.isArray(list) ? list : []).filter((a) => a?.name && a.permissionNo).map((a) => ({ name: clean(String(a.name)), licence: String(a.permissionNo).trim(), phone: a.telephone ? String(a.telephone) : null, status: String(a.statusName ?? '').trim(), validTo: null })); },
    state: { Active: 'active', Blocked: 'inactive', Suspended: 'inactive', Inactive: 'inactive', 'Deactivated By System (Renewal Expired)': 'inactive' },
  },
  ID: {
    country: 'Indonesia', authority: 'SISKOP2MI, Ministry of Migrant Worker Protection, Indonesia', url: 'https://siskop2mi.bp2mi.go.id/profil/lembaga/list_lembaga/p3mi', hasLicence: false, hasPhone: false,
    siteCount: () => null,
    parse: (html) => tableRows(html).filter((r) => r.length >= 3 && /^\d+$/.test(r[0])).map((r) => ({ name: r[1], licence: null, phone: null, status: r[2], validTo: null })),
    state: { Aktif: 'active', 'Sanksi - Penghentian Sementara': 'inactive' },
  },
  PH: {
    country: 'Philippines', authority: 'Department of Migrant Workers, Philippines', url: 'https://portal.dmw.gov.ph/Public/RecruitmentDirectory/Directory.aspx', hasLicence: true, hasPhone: false, paged: true,
    siteCount: (html) => Number(/Agency directory\s*(?:<[^>]+>\s*)*([\d,]+)/i.exec(html)?.[1]?.replace(/,/g, '')) || null,
    parse: (html) => tableRows(html).filter((r) => r.length === 3 && r[2]).map((r) => ({ name: r[0].replace(/\s+(?:Land|Sea)-based$/i, ''), licence: /\d/.test(r[1]) ? r[1] : null, phone: null, status: r[2], validTo: null })),
    state: { 'Valid License': 'active', 'Valid License - Provisional': 'active', Expired: 'inactive', Cancelled: 'inactive', Delisted: 'inactive', Suspended: 'inactive', 'Ceased Operations': 'inactive', 'Denied Renewal': 'inactive', Revoked: 'inactive', Forfeited: 'inactive', Closed: 'inactive', Inactive: 'inactive', 'Forever Banned': 'inactive', 'Suspended (Document Processing)': 'inactive', 'Valid License - Full': 'active' },
  },
};

/** The agencies in a page of approved Philippine jobs: position, country, agency. */
export const jobAgencies = (html) => [...new Set(tableRows(html).filter((r) => r.length === 3 && r[2]).map((r) => r[2]))];

/** The agencies in a Philippine search result, with what the site needs to open each one. */
export const agencyLinks = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, r]) => ({ id: /name="agencyId" value="(\d+)"/.exec(r)?.[1], row: /name="row" value="(\d+)"/.exec(r)?.[1], name: clean(/<button[^>]*agency-link[^>]*>([\s\S]*?)<\/button>/.exec(r)?.[1] ?? ''), licence: tableRows(`<tr>${r}</tr>`)[0]?.[1] ?? '' })).filter((a) => a.id && a.name);

/** One Philippine agency's own page. The representative's name is left out on purpose. */
export function agencyRecord(html) {
  const f = Object.fromEntries([...html.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map((m) => [clean(m[1]).toLowerCase(), clean(m[2])]));
  const get = (k) => (f[k] && !/^not recorded$/i.test(f[k]) ? f[k] : null);
  return { name: clean(/class="profile"[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/.exec(html)?.[1] ?? ''), licence: get('license number'), status: get('license status'), phone: get('contact number'), email: get('email address'), website: /<dt>Website<\/dt>\s*<dd>[^<]*<a[^>]*href="([^"]+)"/i.exec(html)?.[1] ?? get('website'), validTo: get('license expiration date') };
}

export const COVERED = Object.keys(LISTS);
export const MAX_AGE_DAYS = 30;

/** A status word we have never seen is "unclear". It is never read as active. */
export const stateOf = (country, status) => LISTS[country]?.state[status] ?? 'unclear';

/** One saved row, with the search keys worked out once at load time. */
export function toRow(country, a) {
  const former = formerName(a.name);
  return [country, a.name, nameKey(a.name), a.licence || null, a.licence ? licenceKey(a.licence) : null, a.status, stateOf(country, a.status), a.validTo || null, a.phone || null, former ? nameKey(former) : null];
}

/** Invented agencies for tests and examples, added in memory. A real check has none. */
const extra = (db, country, keep) => (db.extra?.[country] ?? []).filter(keep);
const row = (r) => ({ name: r.name, licence: r.licence, status: r.status_raw, state: r.state, validTo: r.valid_to, phone: r.phone, former: r.former });

/** When the saved copy was read and whether it is still fresh enough to use. */
export async function listInfo(db, country, now = Date.now()) {
  const r = await db.prepare('SELECT * FROM lists WHERE country = ?').bind(country).first();
  if (!r) return null;
  if (db.extra?.[country]) Object.assign(r, { rows: r.rows + db.extra[country].length, site_count: null });
  const ageDays = (now - Date.parse(r.read_at)) / 86400000;
  return { country, authority: r.authority, url: r.source_url, readAt: r.read_at, rows: r.rows, siteCount: r.site_count, fresh: ageDays <= MAX_AGE_DAYS };
}

const cache = new Map();
/** Every name key on a saved list, used to spot agency names in an offer without AI, and to count what we hold. */
export async function listNames(db, country, info) {
  const id = `${country}:${info.readAt}`;
  const hit = cache.get(id);
  if (hit && hit.db === db) return hit.value;
  const { results: saved } = await db.prepare('SELECT name, norm, former FROM agencies WHERE country = ?').bind(country).all();
  const results = [...saved, ...extra(db, country, () => true)];
  const value = { names: new Set(results.flatMap((r) => [r.name.includes('(') ? nameKey(r.name) : r.norm, r.former]).filter(Boolean)), rows: results.length };
  cache.set(id, { db, value });
  return value;
}

/** Exact licence number, or nothing. Never a near miss. */
export async function findLicence(db, country, licence) {
  const key = licenceKey(licence);
  if (!key || !/\d/.test(key)) return { kind: 'none', rows: [] };
  const no = country === 'NP' ? /^\d+/.exec(key)?.[0] : null;
  const short = /^\d+[LS]B\d{6,8}$/.test(key);
  const keys = short ? [`DMW${key}`, `POEA${key}`] : [key, key];
  const { results } = no
    ? await db.prepare("SELECT * FROM agencies WHERE country = ? AND (lic_norm = ? OR lic_norm LIKE ?) LIMIT 5").bind(country, no, `${no}/%`).all()
    : await db.prepare('SELECT * FROM agencies WHERE country = ? AND lic_norm IN (?, ?) LIMIT 5').bind(country, ...keys).all();
  const rows = [...results.filter((r) => !no || sameLicence(r.licence, licence)), ...extra(db, country, (r) => (no ? sameLicence(r.licence, licence) : keys.includes(r.lic_norm)))].map(row);
  return { kind: rows.length === 1 ? 'one' : rows.length ? 'several' : 'none', rows };
}

/**
 * Exact name after cleaning. If two agencies share the name, no record is returned.
 * Names that only look alike come back as "similar", so the page can ask, and never carry a status.
 */
export async function findAgency(db, country, name) {
  const key = nameKey(name);
  if (key.length < 3) return { kind: 'none', rows: [], similar: [] };
  // A name saved with its older name still attached is cut again here, so an ad that gives only today's name finds it.
  const held = await db.prepare("SELECT * FROM agencies WHERE country = ? AND (norm = ? OR former = ? OR (norm LIKE ? AND name LIKE '%(%')) LIMIT 40").bind(country, key, key, `${key.replace(/[%_]/g, '')}%`).all();
  const results = held.results.filter((r) => r.norm === key || r.former === key || nameKey(r.name) === key);
  let rows = [...results, ...extra(db, country, (r) => r.norm === key || r.former === key)].map(row);
  // The legal ending settles it only when the offer writes one. Recruiters often leave it out.
  if (rows.length > 1 && strictKey(name) !== key) {
    const same = rows.filter((r) => strictKey(r.name) === strictKey(name));
    if (same.length === 1) rows = same;
  }
  if (rows.length === 1) return { kind: 'one', rows, exact: strictKey(rows[0].name) === strictKey(name), similar: [] };
  if (rows.length > 1) return { kind: 'several', rows: [], count: rows.length, similar: [] };
  const near = await db.prepare('SELECT name, norm FROM agencies WHERE country = ? AND norm LIKE ? LIMIT 400').bind(country, key.slice(0, 3).replace(/[%_]/g, '') + '%').all();
  const similar = [...near.results, ...extra(db, country, (r) => r.norm.startsWith(key.slice(0, 3)))].map((r) => ({ name: r.name, s: similarity(key, r.norm) })).filter((r) => r.s >= 0.8).sort((a, b) => b.s - a.s).slice(0, 3).map((r) => r.name);
  return { kind: 'none', rows: [], similar };
}
