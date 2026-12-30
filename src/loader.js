// Reads the government lists and saves a clean copy. A load that looks wrong is refused and the old copy stays.
import { LISTS, agencyLinks, agencyRecord, jobAgencies, toRow } from './lists.js';
import { licenceKey, nameKey } from './text.js';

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
async function dmw(fields, jar = {}) {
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

/**
 * Live look-up of one Philippine agency. The saved list has no phone numbers, but each agency's own page does.
 * Returns null when the site has no agency with exactly this name and licence.
 */
export async function phAgency({ name, licence }, stopped = () => false) {
  const jar = {};
  const turn = (fields) => { if (stopped()) throw new Error('no longer needed'); return dmw(fields, jar); };
  await turn(null);
  await turn({ action: 'agencies' });
  const hit = agencyLinks(await turn({ action: 'searchAgencies', agencyQuery: String(licence || name).slice(0, 160) }))
    .find((a) => nameKey(a.name) === nameKey(name) && (!licence || licenceKey(a.licence) === licenceKey(licence)));
  if (!hit) return null;
  const r = agencyRecord(await turn({ action: 'detail', agencyId: hit.id, row: hit.row }));
  if (nameKey(r.name) !== nameKey(name)) throw new Error('the page shows another agency');
  return r;
}

const NP_JOBS = 'https://foreignjob.dofe.gov.np';
/**
 * Live look-up of Nepal's approved jobs, by recruiting agency. The public search page gives every visitor a short-lived
 * anonymous pass and its own script sends that pass with the search, so we ask for a fresh one each time, the same way.
 * Returns null when the search doesn't know the agency.
 */
export async function npJobs({ name }) {
  const signal = AbortSignal.timeout(20000);
  const html = await (await fetch(`${NP_JOBS}/Home/Index`, { headers: { 'user-agent': UA }, signal })).text();
  const pass = /accessToken\s*=\s*'([\w.-]+)'/.exec(html)?.[1];
  if (!pass) throw new Error('the search page has changed');
  const ask = async (path, init = {}) => {
    const r = await fetch(`${NP_JOBS}/api/LotSearch/${path}`, { ...init, headers: { 'user-agent': UA, authorization: `Bearer ${pass}`, referer: `${NP_JOBS}/Home/Index` }, signal });
    if (!r.ok) throw new Error(`the site answered ${r.status}`);
    const j = await r.json();
    if (!j.success || !Array.isArray(j.result)) throw new Error('the search gave no list');
    return j.result;
  };
  // The page suggests agency names as you type. The search only works with a name it suggested.
  const start = name.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)[0] ?? name;
  const known = (await ask(`GetRAName/${encodeURIComponent(start)}`)).map((x) => String(x.raName ?? '')).find((n) => nameKey(n) === nameKey(name));
  if (!known) return null;
  const search = (gender) => {
    const form = new FormData();
    form.append('postdata', JSON.stringify({ Offset: '1', Limit: '50', Country: '', SkillType: '', SkillName: '', CompanyName: '', SearchText: '', SalaryFrom: '0', SalaryTo: '0', Gender: gender, SortBy: 'Deadline', OrderBy: '0', RaName: known, InterviewVenue: '', InterviewDateFrom: '', InterviewDateTo: '', TodayOnly: 'false' }));
    form.append('isSearched', 'true');
    return ask('GetLotList', { method: 'POST', body: form });
  };
  const lots = [...new Map((await Promise.all(['Male', 'Female'].map(search))).flat().map((l) => [l.lotDetailID, l])).values()];
  return { count: lots.length, jobs: lots.slice(0, 50).map((l) => ({ title: String(l.skillName ?? ''), employer: String(l.companyName ?? ''), country: String(l.countryName ?? '') })) };
}

/** The Philippine site often leaves a visitor hanging. Start again after a pause, twice at most, and take whichever answers first. */
export const hedge = (fn, pause = 4000) => (a) => {
  let over = false;
  const tries = [0, 1, 2].map(async (i) => {
    await new Promise((ok) => setTimeout(ok, i * pause));
    if (over) throw new Error('no longer needed');
    return fn(a, () => over);
  });
  return Promise.any(tries).catch((e) => { throw e.errors?.[0] ?? e; }).finally(() => { over = true; });
};

/**
 * Reads the phone and email of every active Philippine agency, a few pages per step, over some hours.
 * The site can take half a minute to answer, so a person can't wait for it. One agency's page is opened from the
 * list page it was on, so a failed request costs nothing but another try.
 */
export async function phRecords(at) {
  const s = at ? structuredClone(at) : { next: 0, jar: {}, last: '', siteCount: 0, todo: [], skipped: 0 };
  const rows = [];
  if (!s.todo.length) {
    const jar = { ...s.jar };
    if (s.next === 0) await dmw(null, jar);
    const html = await dmw(s.next === 0 ? { action: 'agencies' } : { action: 'page', page: String(s.next) }, jar);
    const got = newPage(html, s.last);
    const status = new Map(got.map((r) => [`${r.name}|${r.licence ?? ''}`, LISTS.PH.state[r.status]]));
    Object.assign(s, { jar, last: JSON.stringify(got), next: s.next + 1, siteCount: s.siteCount || LISTS.PH.siteCount(html) || 0, todo: agencyLinks(html).filter((a) => status.get(`${a.name}|${a.licence}`) === 'active') });
  }
  const now = s.todo.splice(0, 6);
  for (let i = 0; i < now.length; i += 2) { // two at a time is as hard as we push it
    await Promise.all(now.slice(i, i + 2).map(async (a) => {
      try {
        const r = agencyRecord(await dmw({ action: 'detail', agencyId: a.id, row: a.row }, { ...s.jar }));
        if (nameKey(r.name) !== nameKey(a.name)) throw new Error('the page shows another agency');
        rows.push({ ...r, name: a.name, licence: a.licence });
      } catch (e) {
        s.why = e.message;
        if ((a.tries ?? 0) >= 5) s.skipped++; else s.todo.push({ ...a, tries: (a.tries ?? 0) + 1 });
      }
    }));
  }
  return { rows, pages: Math.ceil(s.siteCount / 25), state: s };
}
export const saveRecords = (db, country, rows, readAt = new Date().toISOString()) => rows.length ? db.batch(rows.map((r) => db.prepare('INSERT OR REPLACE INTO records(country,name,licence,body,read_at) VALUES(?,?,?,?,?)').bind(country, r.name, r.licence ?? '', JSON.stringify(r), readAt))) : null;

const KEEP_DAYS = 30;
/** Answers from the record we already read, with its date. Asks the site itself only when we have none. */
export const remember = (db, country, fn, ms = 13000) => async (a) => {
  const old = await db.prepare('SELECT body, read_at FROM records WHERE country = ? AND name = ? AND licence = ?').bind(country, a.name, a.licence ?? '').first();
  if (old && Date.now() - Date.parse(old.read_at) < KEEP_DAYS * 86400000) return { ...JSON.parse(old.body), readAt: old.read_at };
  let t;
  try {
    const got = await Promise.race([fn(a), new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]);
    const readAt = new Date().toISOString();
    if (got) await db.prepare('INSERT OR REPLACE INTO records(country,name,licence,body,read_at) VALUES(?,?,?,?,?)').bind(country, a.name, a.licence ?? '', JSON.stringify(got), readAt).run();
    return got && { ...got, readAt };
  } finally { clearTimeout(t); }
};

/** What we can ask a government site about one agency while the person waits. */
export const liveFor = (db) => ({ PH: remember(db, 'PH', hedge(phAgency)), NP: npJobs });
