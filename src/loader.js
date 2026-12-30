// Reads the government lists and saves a clean copy. A load that looks wrong is refused and the old copy stays.
import { LISTS, toRow, jobAgencies } from './lists.js';

export const UA = 'BeforeYouBoard/1.0 (reads public recruiter lists once a day)';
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
  // A list read page by page can lose a row or two when pages shift. It's kept, and "not found" on it stops counting as evidence.
  if (siteCount && rows.length < siteCount * (LISTS[country].paged ? 0.98 : 1)) return `${rows.length} rows, and the site says ${siteCount}`;
  if (previous && rows.length < previous * 0.8) return `${rows.length} rows, down from ${previous}`;
  const known = rows.filter((r) => Object.hasOwn(LISTS[country].state, r.status)).length;
  if (known < rows.length * 0.8) return `${rows.length - known} rows have a status we don’t know`;
  if (LISTS[country].hasLicence) {
    // Agencies struck off long ago may have no number on record. One that is active today must have one.
    const live = rows.filter((r) => LISTS[country].state[r.status] === 'active');
    const bare = live.filter((r) => !/\d/.test(r.licence ?? '')).length;
    if (!live.length || bare > live.length * 0.05) return `${bare} of ${live.length} active agencies have no licence number`;
  }
  return null;
}

export async function save(db, country, read, siteCount, now = new Date()) {
  // Pages can shift while we read them, so the same agency may arrive twice.
  const rows = [...new Map(read.map((r) => [JSON.stringify([r.name, r.licence, r.status]), r])).values()];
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
export async function dmw(fields, jar = {}) {
  const r = await fetch(DMW, fields ? { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', referer: DMW, ...(jar.cookie ? { cookie: jar.cookie } : {}) }, body: new URLSearchParams({ context: jar.context, ...fields }), signal: AbortSignal.timeout(40000) } : { signal: AbortSignal.timeout(40000), headers: { 'user-agent': UA } });
  if (r.status !== 200) throw new Error(`the site answered ${r.status}`);
  const set = r.headers.getSetCookie?.().map((c) => c.split(';')[0]) ?? [];
  if (set.length) jar.cookie = set.join('; ');
  const html = await r.text();
  jar.context = /name="context" value="([^"]+)"/.exec(html)?.[1] ?? jar.context;
  return html;
}

const PAGES_PER_STEP = 8;
/** The wait between pages. Tests set it to nothing. */
export const pace = { ms: 800 };
const newPage = (html, last) => { const got = LISTS.PH.parse(html); if (!got.length) throw new Error('a page had no rows'); if (JSON.stringify(got) === last) throw new Error('the same page came twice'); return got; };
/**
 * Reads the next few pages. The site only turns one page at a time, so `at` carries its session from step to step.
 * Slow on purpose, so the site isn't strained.
 * @param {{next:number, jar:object, last:string, siteCount:number}|null} at
 */
export async function phBlock(at) {
  const rows = [];
  const s = at ? { ...at, jar: { ...at.jar } } : { next: 0, jar: {}, last: '', siteCount: 0 };
  if (!at) {
    await dmw(null, s.jar);
    const html = await dmw({ action: 'agencies' }, s.jar);
    s.siteCount = LISTS.PH.siteCount(html);
    if (!s.siteCount) throw new Error('the first page had no count');
    const got = newPage(html, '');
    rows.push(...got);
    s.last = JSON.stringify(got);
    s.next = 1;
  }
  const pages = Math.ceil(s.siteCount / 25);
  const first = s.next;
  try {
    while (s.next < Math.min(first + PAGES_PER_STEP, pages)) {
      const jar = { ...s.jar };
      const got = newPage(await dmw({ action: 'page', page: String(s.next) }, jar), s.last);
      rows.push(...got);
      Object.assign(s, { jar, last: JSON.stringify(got), next: s.next + 1 });
      await new Promise((ok) => setTimeout(ok, pace.ms));
    }
  } catch (e) { if (!rows.length) throw e; } // keep the pages that did arrive and go on from there
  return { rows, pages, state: s };
}

/** Live look-up of approved overseas jobs: how many match, and the agencies behind the first 25. */
export async function phJobs(position, country) {
  const jar = {};
  await dmw(null, jar);
  const html = await dmw({ action: 'searchJobs', position, country, sector: '' }, jar);
  const count = /Available positions\s*(?:<[^>]+>\s*)*([\d,]+)/i.exec(html)?.[1];
  const agencies = jobAgencies(html);
  if (count === undefined) return { count: /no (?:positions|results|records)/i.test(html) ? 0 : null, agencies };
  return { count: Number(count.replace(/,/g, '')), agencies };
}

const NP_JOBS = 'https://foreignjob.dofe.gov.np';
/**
 * Live look-up of Nepal's approved jobs, by recruiting agency. The public search page gives every visitor a short-lived
 * anonymous pass and its own script sends that pass with the search, so we ask for a fresh one each time, the same way.
 */
export async function npJobs(agency, country = '') {
  const opt = { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) };
  const html = await (await fetch(`${NP_JOBS}/Home/Index`, opt)).text();
  const pass = /accessToken\s*=\s*'([\w.-]+)'/.exec(html)?.[1];
  if (!pass) throw new Error('the search page has changed');
  const form = new FormData();
  form.append('postdata', JSON.stringify({ Offset: '1', Limit: '50', Country: country, SkillType: '', SkillName: '', CompanyName: '', SearchText: '', SalaryFrom: '0', SalaryTo: '0', Gender: 'Male', SortBy: 'Deadline', OrderBy: '0', RaName: agency, InterviewVenue: '', InterviewDateFrom: '', InterviewDateTo: '', TodayOnly: 'false' }));
  form.append('isSearched', 'true');
  const r = await fetch(`${NP_JOBS}/api/LotSearch/GetLotList`, { method: 'POST', body: form, headers: { 'user-agent': UA, authorization: `Bearer ${pass}`, referer: `${NP_JOBS}/Home/Index` }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`the site answered ${r.status}`);
  return r.json();
}
