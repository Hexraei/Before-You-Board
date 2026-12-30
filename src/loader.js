// Reads the government lists and saves a clean copy. A load that looks wrong is refused and the old copy stays.
import { LISTS, toRow } from './lists.js';

const UA = 'BeforeYouBoard/1.0 (reads public recruiter lists once a day)';
/** Fewer rows than this means the page changed or was cut short. */
const LEAST = { BD: 2000, NP: 1200, ID: 350, PH: 3000 };

async function page(country) {
  const list = LISTS[country];
  if (country === 'NP') {
    // The page asks its own server for this as JSON, so we do the same.
    const r = await fetch('https://foreignjob.dofe.gov.np/Home/Get_RecruitmentAgency?PermissionNo=&Name=&StatusID=', { headers: { 'user-agent': UA, 'x-requested-with': 'XMLHttpRequest', referer: list.url } });
    return { status: r.status, body: await r.text() };
  }
  const r = await fetch(list.url, { headers: { 'user-agent': UA } });
  return { status: r.status, body: await r.text() };
}

/** Refuses a load that is too small, misses the site's own total, or has mostly unknown statuses. */
export function inspect(country, rows, siteCount, previous) {
  if (rows.length < LEAST[country]) return `only ${rows.length} rows`;
  if (siteCount && rows.length < siteCount) return `${rows.length} rows, and the site says ${siteCount}`;
  if (previous && rows.length < previous * 0.8) return `${rows.length} rows, down from ${previous}`;
  const known = rows.filter((r) => Object.hasOwn(LISTS[country].state, r.status)).length;
  if (known < rows.length * 0.8) return `${rows.length - known} rows have a status we don’t know`;
  if (LISTS[country].hasLicence && rows.filter((r) => /\d/.test(r.licence ?? '')).length < rows.length * (country === 'PH' ? 0.7 : 0.95)) return 'licence numbers are missing';
  return null;
}

export async function save(db, country, rows, siteCount, now = new Date()) {
  const old = await db.prepare('SELECT rows FROM lists WHERE country = ?').bind(country).first();
  const bad = inspect(country, rows, siteCount, old?.rows);
  if (bad) return { ok: false, why: bad };
  const stmts = [db.prepare('DELETE FROM agencies WHERE country = ?').bind(country)];
  for (let i = 0; i < rows.length; i += 200) {
    stmts.push(db.prepare(`INSERT INTO agencies(country,name,norm,licence,lic_norm,status_raw,state,valid_to,phone,former) SELECT ${Array.from({ length: 10 }, (_, n) => `json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?)`).bind(JSON.stringify(rows.slice(i, i + 200).map((r) => toRow(country, r)))));
  }
  const l = LISTS[country];
  stmts.push(db.prepare('INSERT INTO lists(country,authority,source_url,read_at,rows,site_count) VALUES(?,?,?,?,?,?) ON CONFLICT(country) DO UPDATE SET authority=excluded.authority, source_url=excluded.source_url, read_at=excluded.read_at, rows=excluded.rows, site_count=excluded.site_count').bind(country, l.authority, l.url, now.toISOString(), rows.length, siteCount));
  await db.batch(stmts); // all or nothing
  return { ok: true, rows: rows.length, siteCount };
}

export async function load(db, country) {
  const { status, body } = await page(country);
  if (status !== 200) return { ok: false, why: `the site answered ${status}` };
  const list = LISTS[country];
  return save(db, country, list.parse(body), list.siteCount(body));
}

const DMW = LISTS.PH.url;
/** The Philippine directory has no download, only pages of 25 behind a form. The form's token comes with each page. */
async function dmw(fields, jar = {}) {
  const r = await fetch(DMW, fields ? { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', referer: DMW, ...(jar.cookie ? { cookie: jar.cookie } : {}) }, body: new URLSearchParams({ context: jar.context, ...fields }), signal: AbortSignal.timeout(40000) } : { signal: AbortSignal.timeout(40000), headers: { 'user-agent': UA } });
  if (r.status !== 200) throw new Error(`the site answered ${r.status}`);
  const set = r.headers.getSetCookie?.().map((c) => c.split(';')[0]) ?? [];
  if (set.length) jar.cookie = set.join('; ');
  const html = await r.text();
  jar.context = /name="context" value="([^"]+)"/.exec(html)?.[1] ?? jar.context;
  return html;
}

export const PAGES_PER_STEP = 8;
/** Reads one block of pages. Slow on purpose, so the site isn't strained. */
export async function phBlock(from) {
  const jar = {};
  await dmw(null, jar);
  let html = await dmw({ action: 'agencies' }, jar);
  const siteCount = LISTS.PH.siteCount(html);
  if (!siteCount) throw new Error('the first page had no count');
  const last = Math.ceil(siteCount / 25);
  const rows = [];
  let p = from;
  try {
    for (; p < Math.min(from + PAGES_PER_STEP, last); p++) {
      if (p > 0) { html = await dmw({ action: 'page', page: String(p) }, jar); await new Promise((ok) => setTimeout(ok, 800)); }
      const got = LISTS.PH.parse(html);
      if (!got.length) throw new Error(`page ${p + 1} had no rows`);
      rows.push(...got);
    }
  } catch (e) { if (p === from) throw e; } // keep the pages that did arrive and go on from there
  return { rows, siteCount, last, next: p };
}

/** Live look-up of approved overseas jobs. Returns how many match and the first few agencies. */
export async function phJobs(position, country) {
  const jar = {};
  await dmw(null, jar);
  const html = await dmw({ action: 'searchJobs', position, country, sector: '' }, jar);
  const count = /Available positions\s*(?:<[^>]+>\s*)*([\d,]+)/i.exec(html)?.[1];
  return count === undefined ? (/no (?:positions|results|records)/i.test(html) ? 0 : null) : Number(count.replace(/,/g, ''));
}
