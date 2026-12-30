// Runs one case from the pasted offer to the answer.
// It has no Worker code in it, so the same function runs in the tests, in the test page and in production.
//
// The rule that holds the design together: agents can add warnings, and only code can clear one.
// "Not proven" needs a current licence that code found on the list under a name code found in the offer.
import { AiDown } from './ai.js';
import * as agents from './agents.js';
import { grounded } from './agents.js';
import { compareContacts, findContacts, officeLine, officialNumbers } from './contacts.js';
import { COVERED, LISTS, listInfo, listNames, stateOf } from './lists.js';
import { LAND_SOURCE, LURE_SOURCE, PLACES, findFee, findLure, findLureLand, findVisa, redact, scan, markWords } from './scan.js';
import { LEVEL, decide } from './decide.js';
import { asciiDigits, cleanText, licenceKey, nameKey, namesInText, sameLicence, squash, textHasName } from './text.js';
import { ACTION, FINDING, GAP, HEAD, PROMISES, QUESTION, pickQuestions } from './words.js';
import { makeToolbox } from './tools.js';
import { bookFor } from './phrasebook.js';

export const VERSION = '8';
const LIMIT_MS = 45000;
/** How much text the agents read. The code checks read all of it, up to MAX_TEXT. */
export const AGENT_TEXT = 8000;
export const MAX_TEXT = 40000;
/** Languages in our test set. In any other language the answer says it is untested. */
export const TESTED = ['English', 'Bengali', 'Nepali', 'Hindi', 'Tamil', 'Indonesian', 'Filipino', 'Tagalog', 'Swahili'];

const brief = (r) => (!r.ok ? r.why : r.live ? (!r.record ? 'not found there' : r.record.jobs ? `${r.record.count} open approved jobs` : `${r.record.status ?? 'no status'}, ${r.record.phone ? 'with' : 'without'} a phone number`) : r.count !== undefined ? `${r.count.toLocaleString('en')} approved jobs` : r.places ? (r.places.length ? `named in reports: ${PLACES.filter((p) => r.places.includes(p.id)).map((p) => p.name).join(', ')}` : 'not named in the reports we hold') : r.kind === 'one' ? `listed as ${r.rows[0].status}` : r.kind === 'several' ? 'more than one agency has this name' : 'not on the list');

/**
 * @param {{db:any, ask:Function, off?:Set<string>, emit?:(e:object)=>void, now?:()=>number}} env
 * @param {{text:string, home:string, homeName?:string, language?:string}} offer
 * @param {any} [prior] the saved case, when this text is the recruiter's reply
 */
export async function runCase(env, offer, prior) {
  const off = env.off ?? new Set();
  const now = env.now ?? Date.now;
  const start = now();
  const trace = [];
  const say = (agent, did, extra = {}) => { const e = { at: now() - start, agent, did, ...extra }; trace.push(e); env.emit?.({ type: 'step', ...e }); return e; };
  const left = () => LIMIT_MS - (now() - start);

  const cleaned = cleanText(offer.text.slice(0, MAX_TEXT));
  const { text: all, hidden } = redact(cleaned.text);
  const text = all.slice(0, AGENT_TEXT);
  const country = offer.home;
  const homeName = LISTS[country]?.country ?? offer.homeName ?? country;
  const covered = COVERED.includes(country);
  const findings = [];
  const gaps = [];
  const add = (code, d = {}, by = 'code', source = null) => { if (!findings.some((f) => f.code === code && JSON.stringify(f.d) === JSON.stringify(d))) findings.push({ code, d, by, source }); };
  const gap = (code, d = {}, by = 'code') => { if (!gaps.some((g) => g.code === code)) gaps.push({ code, d, by }); };

  // 1. Plain code reads the offer first, all of it. This works with every model switched off.
  const code = scan(all, cleaned);
  // Everything they have asked to be reached or paid at, in this message and the ones before it.
  const contacts = [...findContacts(all), ...(prior?.contacts ?? [])].filter((c, i, l) => l.findIndex((x) => x.kind === c.kind && x.value === c.value) === i).slice(0, 16);
  let caller = null;
  say('intake', `Read ${all.length} characters.${hidden ? ` Hid ${hidden} private number${hidden > 1 ? 's' : ''} before any AI saw them.` : ''}`);
  for (const why of code.tricks) add('TRICK_TEXT', { why });
  if (code.tricks.length) say('intake', 'Found text written to fool a checker. It is kept as evidence and never obeyed.', { guard: 'trick' });
  if (all.length > AGENT_TEXT) gap('TOO_LONG');
  if (all.trim().length < 25 && !prior) gap('OFFER_UNREADABLE');

  // 2. Code also looks for listed agency names in the offer, so an agent can't hide one.
  let info = null;
  let partial = false;
  let seenNames = [];
  if (covered && !off.has(`list:${country}`)) {
    try {
      info = await listInfo(env.db, country, now());
      if (info) {
        const held = await listNames(env.db, country, info);
        partial = held.rows < info.rows || (info.siteCount && info.rows < info.siteCount) || off.has(`partial:${country}`);
        if (off.has(`old:${country}`)) info = { ...info, fresh: false };
        seenNames = namesInText(all, held.names).slice(0, 3);
        say('intake', seenNames.length ? `Spotted ${seenNames.length} listed agency name${seenNames.length > 1 ? 's' : ''} in the offer without using AI.` : 'No listed agency name spotted by plain code.');
      }
    } catch { info = null; }
  }

  let facts = prior ? { ...prior.facts, noticed: [] } : { job_type: 'unknown', noticed: [], language: null };
  let told = {};
  const results = [];
  const box = makeToolbox({ db: env.db, jobs: env.jobs, live: env.live, off }, (c) => {
    if (c.repeat) { say(c.agent, `Asked again for something already looked up. Used the first answer.`, { guard: 'repeat' }); return; }
    if (c.refused) { say(c.agent, `Asked for “${c.tool}” and was refused: ${c.refused}.`, { guard: 'refused' }); return; }
    results.push(c);
    say(c.agent, `${c.tool === 'agency_record' ? 'Asked the government’s own site about' : 'Looked up'} “${(c.tool !== 'agency_record' && c.args.licence) || (seenNames.includes(c.args.name) && c.result.rows?.[0]?.name) || c.args.name}”${c.args.country ? ` in ${LISTS[c.args.country.toUpperCase()]?.country ?? c.args.country}` : ''}: ${brief(c.result)}.`, { tool: c.tool, args: c.args, required: c.required, lookupMs: c.ms, list: c.result.info?.authority, readAt: c.result.info?.readAt });
  });
  const done = () => results.map((r) => ({ tool: r.tool, args: r.args, result: brief(r.result) }));
  const licences = () => [...new Map([facts.licence?.value, ...code.licences, ...(prior?.licences ?? []), ...code.maybe].filter(Boolean).map((l) => [licenceKey(l), l])).values()].slice(0, 4);

  const sure = () => new Set([facts.licence?.value, ...code.licences, ...(prior?.licences ?? [])].filter(Boolean).map(licenceKey));

  /** The look-ups that must happen. Code does them, whatever any agent says. */
  async function required() {
    for (const k of ['work_place', 'travel_place']) if (facts[k]) await box.call('route', 'find_place', { name: facts[k].value }, { required: true });
    for (const p of facts.places ?? []) await box.call('route', 'find_place', p, { required: true });
    if (!covered) return;
    if (LISTS[country].hasLicence) for (const l of licences()) await box.call('recruiter', 'find_licence', { country, licence: l }, { required: true });
    if (facts.agency) await box.call('recruiter', 'find_agency', { country, name: facts.agency.value }, { required: true });
    for (const n of seenNames) await box.call('recruiter', 'find_agency', { country, name: n }, { required: true });
  }
  /** For a listed agency the offer names, code asks the government's site itself: its phone and email, or its open jobs. */
  async function askLive() {
    if (!Object.hasOwn(env.live ?? {}, country)) return;
    const rows = results.filter((r) => r.tool !== 'agency_record' && r.result?.ok && r.result.country === country).flatMap((r) => r.result.rows ?? []).filter((w) => w.state !== 'inactive' && (textHasName(all, w.name) || (w.former && textHasName(all, w.former))));
    await Promise.all([...new Map(rows.map((w) => [`${w.name}|${w.licence}`, w])).values()].slice(0, 2).map((w) => box.call('recruiter', 'agency_record', { country, name: w.name, ...(w.licence ? { licence: w.licence } : {}) }, { required: true })));
  }
  /** Rules turn facts and look-ups into findings. It runs more than once, so its own findings start clean each time. */
  function build() {
    const keep = findings.filter((f) => f.by !== 'rules');
    findings.length = 0;
    findings.push(...keep);
    for (let i = gaps.length - 1; i >= 0; i--) if (gaps[i].by === 'rules') gaps.splice(i, 1);
    const put = (c, d, s) => add(c, d, 'rules', s);
    caller = recruiterFindings({ facts, country, covered, homeName, info, partial, results, all, prior, licences: licences(), sure: sure(), seenNames, contacts, add: put, gap: (c, d) => gap(c, d, 'rules') });
    routeFindings({ facts, code, results, all, lure: findLure(all, country), land: findLureLand(all, country), add: put });
    // Asking for money is ordinary for a licensed agency. Without a name it is the reason for the answer, so the sentence says so.
    if (gaps.some((g) => g.code === 'NO_AGENCY')) for (const f of findings) if (f.code === 'FEE_ASKED') f.d = { ...f.d, nobody: true };
    if (prior) {
      for (const c of changes(prior.facts, told)) put('STORY_CHANGED', c);
      for (const f of prior.findings) if (LEVEL[f.code] !== 'note' && !['AGENCY_NOT_FOUND', 'LICENCE_NOT_FOUND'].includes(f.code)) put(f.code, f.d, f.source);
    }
  }
  // 3. Code looks up what it found, before any AI is asked. From here agents can only add warnings,
  // so a "Stop" at this point is already final and the person sees it within a second.
  await required();
  build();
  const early = decide(findings, gaps.filter((g) => g.code !== 'NO_AGENCY'), prior?.answer); // the Reader may still find the agency's name
  if (early.answer === 'stop' || early.answer === 'doesnt_match') env.emit?.({ type: 'early', answer: early.answer, view: view(early, facts, findings, []), marks: markWords(all) });

  const live = askLive(); // runs while the Reader reads

  // 4. The Reader turns the offer into facts, each with the exact words it came from.
  let readerUp = true;
  try {
    const r = await agents.reader(env.ask, text);
    facts = r.facts;
    say('reader', `Facts found: ${FACT_KEYS.filter((k) => facts[k]).length}.${r.dropped.length ? ` Dropped ${r.dropped.join(', ').replaceAll('_', ' ')} because those words aren’t in the offer.` : ''}${r.retried ? ' Asked twice, because the first reply didn’t show the exact words.' : ''}`, { facts: plain(facts), guard: r.dropped.length ? 'grounding' : undefined });
  } catch (e) {
    readerUp = false;
    gap('READER_DOWN');
    say('reader', `Didn’t work (${reason(e)}). Carrying on with the checks that need no AI.`, { failed: true });
  }
  told = facts;
  if (prior) facts = merge(prior.facts, told);
  if (readerUp && facts.language && !TESTED.some((l) => l.toLowerCase() === facts.language.toLowerCase())) gap('LANGUAGE_UNTESTED', { language: facts.language });

  // 5. The Planner chooses the order and what each specialist should find out. Required checks don't depend on it.
  let plan = ['recruiter', 'route', 'job'].map((agent) => ({ agent, find: '' }));
  if (readerUp) {
    try {
      const p = await agents.planner(env.ask, facts, homeName);
      plan = [...p.plan, ...plan.filter((x) => !p.plan.some((y) => y.agent === x.agent))];
      say('planner', `Order: ${plan.map((x) => x.agent).join(', then ')}.`, { plan });
    } catch (e) { say('planner', `Didn’t work (${reason(e)}). Using the usual order.`, { failed: true }); }
  }

  const specialist = {
    async recruiter(find) {
      const r = await agents.recruiter(env.ask, text, facts, homeName, find, done());
      for (const c of r.calls) await box.call('recruiter', c.tool, c.args);
      if (!r.calls.length) say('recruiter', 'Nothing more to look up.', { said: r.why });
    },
    async route(find) {
      const r = await agents.route(env.ask, text, facts, find);
      for (const c of r.calls) await box.call('route', c.tool, c.args);
      if (r.elsewhere) add('ROUTE_ELSEWHERE', r.elsewhere, 'route');
      say('route', r.elsewhere ? 'The job and the travel plan point to different places.' : 'Added nothing about the route.', { said: r.why });
    },
    async job(find) {
      const r = await agents.job(env.ask, text, facts, find, country);
      for (const c of r.calls) await box.call('job', c.tool, c.args);
      const jobs = results.find((x) => x.tool === 'find_approved_jobs' && x.result.ok);
      if (jobs) add(jobs.result.count ? 'JOBS_APPROVED' : 'JOBS_NONE', { title: jobs.args.name, destination: jobs.args.destination, count: jobs.result.count }, 'job', { authority: LISTS.PH.authority, url: LISTS.PH.url, readAt: new Date(now()).toISOString() });
      const other = r.visaOther && !findVisa(r.visaOther.visa) ? r.visaOther : null; // visitor visas have their own rule
      if (other) add('VISA_OTHER_WORK', other, 'job');
      say('job', other ? 'The visa is for a different kind of work.' : 'Added nothing about the job.', { said: r.why });
    },
  };
  await required();
  await live;
  await askLive(); // the Reader may have found the agency's name. An answer we already have isn't asked for twice.
  build();
  if (readerUp) {
    await Promise.all(plan.map(async (p) => {
      try { await specialist[p.agent](p.find); } catch (e) {
        gap('AGENT_DOWN', { agent: `${p.agent} check` });
        say(p.agent, `Didn’t finish (${reason(e)}). The required checks had already run.`, { failed: true });
      }
    }));
  }

  // 6. The rules run again on everything the specialists brought back.
  build();

  // 7. The Challenger, on a different model, attacks the result. It can add. It has no way to remove.
  let rounds = 0;
  while (readerUp && rounds < 2 && left() > 12000) {
    try {
      const c = await agents.challenger(env.ask, text, facts, findings.map((f) => FINDING[f.code](f.d)), done());
      rounds++;
      for (const m of c.missed) facts[m.field] = { value: m.value, quote: m.quote };
      const before = results.length;
      if (c.missed.some((m) => m.field === 'agency' || m.field === 'licence')) await required();
      for (const x of c.calls) await box.call('challenger', x.tool, x.args);
      const newRoute = c.elsewhere && !findings.some((f) => f.code === 'ROUTE_ELSEWHERE');
      if (newRoute) add('ROUTE_ELSEWHERE', c.elsewhere, 'challenger');
      const moved = c.missed.length || results.length > before || newRoute;
      say('challenger', moved ? 'Found something new and sent the case back.' : 'Tried to prove it wrong and added nothing.', { round: rounds, said: c.comment });
      if (!moved) break;
      build();
    } catch (e) {
      gap('AGENT_DOWN', { agent: 'second opinion' });
      say('challenger', `Didn’t finish (${reason(e)}).`, { failed: true });
      break;
    }
  }

  // 8. Before deciding, code checks that every required look-up really ran.
  if (covered && info) {
    const ran = (tool, k, v) => results.some((r) => r.required && r.tool === tool && r.args[k] === v);
    const missing = [...(LISTS[country].hasLicence ? licences().filter((l) => !ran('find_licence', 'licence', l)) : []), ...(facts.agency && !ran('find_agency', 'name', facts.agency.value) ? [facts.agency.value] : [])];
    const unresolved = missing.filter((m) => !results.some((r) => squash(r.args.licence ?? r.args.name) === squash(m)));
    if (unresolved.length) gap('CHECK_SKIPPED');
  }

  if (caller) say('intake', `Compared ${contacts.length ? `${contacts.length} contact${contacts.length > 1 ? 's' : ''} in the offer` : 'the offer'} with the government’s record for ${caller.name}. ${caller.checks.some((c) => c.match === 'other' || c.match === 'close') ? 'Something doesn’t match.' : 'Nothing here shows who really wrote it.'}`);

  // 9. Fixed rules choose the answer.
  const verdict = decide(findings, gaps, prior?.answer);
  say('decider', `${HEAD[verdict.answer]}. Fixed rules chose this from the findings. No AI is used in this step.`, { because: verdict.because });
  const out = {
    version: VERSION, answer: verdict.answer, because: verdict.because, held: verdict.held, was: prior?.answer ?? null, trapped: code.trapped || !!prior?.trapped, marks: [...new Set([...(prior?.marks ?? []), ...markWords(all)])],
    demo: !!env.demo, contacts, caller, facts, licences: licences().filter((l) => sure().has(licenceKey(l))), findings, gaps, home: country, lookups: done(), refusals: box.refusals(), trace, replies: (prior?.replies ?? 0) + (prior ? 1 : 0), ms: now() - start,
    questions: verdict.answer === 'stop' ? [] : questionsFor(facts, findings, gaps),
    view: view(verdict, facts, findings, gaps),
  };
  env.emit?.({ type: 'answer', result: out });

  // 10. The Writer translates the finished sentences. Any that fail a check stay in English.
  const lang = offer.language || facts.language || 'English';
  if (!/^english$/i.test(lang)) {
    try {
      const book = bookFor(lang);
      const all = sentences(out.view, !!book);
      const t = Object.keys(all).length ? await agents.writer(env.ask, lang, all).catch((e) => { if (book) return {}; throw e; }) : {};
      const { view: translated, kept, total } = applyTranslation(out.view, t, names(out), book, { answer: out.answer, questions: out.questions });
      out.translated = { language: lang, view: translated, kept, total };
      say('writer', kept === total ? `Translated into ${lang}. The answer and advice come from fixed lines. Every name and number was checked.` : `Translated into ${lang}. ${total - kept} of ${total} lines failed a check and stayed in English.`, { guard: kept === total ? undefined : 'translation' });
    } catch (e) { say('writer', `Couldn’t translate (${reason(e)}). The answer stays in English.`, { failed: true }); }
    out.ms = now() - start;
    env.emit?.({ type: 'translated', translated: out.translated ?? null, ms: out.ms });
  }
  return out;
}

const FACT_KEYS = ['agency', 'licence', 'employer', 'job', 'work_place', 'travel_place', 'visa', 'pay', 'fee'];
const reason = (e) => (e instanceof AiDown ? e.message : 'something broke');
const plain = (f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v?.value).map(([k, v]) => [k, v.value]));

function merge(old, add) {
  const out = { ...old, noticed: [...(add.noticed ?? []), ...(old.noticed ?? []).filter((n) => !add.noticed?.some((x) => x.kind === n.kind))] };
  out.places = [...(add.places ?? []), ...(old.places ?? []).filter((p) => !add.places?.some((x) => x.name === p.name))].slice(0, 8);
  for (const k of FACT_KEYS) if (add[k]) out[k] = add[k];
  if (add.licence_country) out.licence_country = add.licence_country;
  if (add.job_type && add.job_type !== 'unknown') out.job_type = add.job_type;
  out.language = old.language ?? add.language;
  return out;
}

const WHAT = { agency: 'agency', licence: 'licence number', employer: 'employer', work_place: 'place of work', visa: 'visa', pay: 'pay' };
const words = (s) => new Set(squash(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 || /\d/.test(w)));

/** Compares what they said before with what they say now. */
export function changes(before, after) {
  const out = [];
  for (const [k, what] of Object.entries(WHAT)) {
    const a = before?.[k];
    const b = after?.[k];
    if (!a || !b) continue;
    let same;
    if (k === 'agency' || k === 'employer') same = nameKey(a.value).includes(nameKey(b.value)) || nameKey(b.value).includes(nameKey(a.value));
    else if (k === 'licence') same = sameLicence(a.value, b.value);
    else if (k === 'visa') same = a.value === b.value || a.value === 'other' || b.value === 'other';
    else if (k === 'pay') { const n = (s) => (asciiDigits(s).replace(/(?<=\d)[,\s](?=\d{3})/g, '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((x) => x >= 50); const x = n(a.value); const y = n(b.value); same = !x.length || !y.length || x.some((i) => y.includes(i)); }
    else { const x = words(a.value); const y = words(b.value); same = [...x].some((w) => y.has(w)); }
    if (!same) out.push({ what, from: a.quote, to: b.quote });
  }
  return out;
}

function recruiterFindings({ facts, country, covered, homeName, info, partial, results, all, prior, licences, sure, seenNames, contacts, add, gap }) {
  let caller = null;
  const claimed = facts.agency?.value ?? null;
  const elsewhere = results.filter((r) => r.result?.ok && r.result.country && r.result.country !== country && r.result.kind === 'one' && textHasName(all, r.result.rows[0].name));
  for (const r of elsewhere) add('LISTED_ELSEWHERE', { name: r.result.rows[0].name, country: r.result.country }, sourceOf(r));
  if (!covered) { gap('LIST_NONE', { country: homeName }); if (!claimed && !sure.size) gap('NO_AGENCY'); return null; }
  const got = results.filter((r) => (r.tool === 'find_licence' || r.tool === 'find_agency') && (r.args.country ?? '').toUpperCase() === country);
  if (!info || got.some((r) => !r.result.ok && r.result.why === 'list is down')) { gap('LIST_DOWN', { country }); return null; }
  const list = LISTS[country];
  if (!info.fresh) gap('LIST_OLD', { country, readAt: info.readAt });
  if (!list.hasLicence) gap('NO_LICENCE_NUMBERS');
  if (!claimed && !sure.size && !seenNames.length) { gap('NO_AGENCY'); return null; }

  const inOffer = (row) => textHasName(all, row.name) || (row.former && textHasName(all, row.former)) || (prior?.findings ?? []).some((f) => f.d.name === row.name && ['LICENCE_ACTIVE', 'NAME_ACTIVE'].includes(f.code));
  const key = claimed ? nameKey(claimed) : null;
  const active = [];
  let resolved = false;
  const liveOf = (row) => results.find((x) => x.tool === 'agency_record' && x.result.ok && x.args.name === row.name && (x.args.licence ?? null) === (row.licence ?? null))?.result;
  /** Every record we met that the offer really names or numbers counts. The most careful one wins later. */
  const meet = (listed, r, byLicence) => {
    // Where the government's own page answered just now, its phone, email and status are newer than our copy.
    const now = liveOf(listed);
    const row = now?.record && !now.record.jobs ? { ...listed, phone: now.record.phone ?? listed.phone, ...(now.record.status && now.readAt > r.result.info.readAt ? { status: now.record.status, state: stateOf(country, now.record.status) } : {}) } : listed;
    const s = now?.record ? { ...sourceOf(r), url: now.record.jobs ? 'https://foreignjob.dofe.gov.np/Home/Index' : sourceOf(r).url, readAt: now.readAt } : sourceOf(r);
    const d = { name: row.name, licence: row.licence, status: row.status };
    if (row.state === 'inactive') add('LICENCE_NOT_ACTIVE', d, s);
    else if (row.state === 'unclear') add('STATUS_UNCLEAR', d, s);
    else if (!inOffer(row)) gap('NAME_NOT_IN_OFFER', d);
    else active.push({ row, r, byLicence });
    if (inOffer(row)) whoSentIt(row, s);
  };

  /** The offer names a real agency. Anyone can do that, so each contact is held against the government's record. */
  function whoSentIt(row, s) {
    const record = liveOf(row)?.record;
    const checks = compareContacts(row.phone, contacts, country, record);
    const of = (m, k = 'phone') => checks.filter((c) => c.match === m && c.kind === k).map((c) => c.value);
    const official = officialNumbers(row.phone);
    const known = of('listed');
    for (const n of of('close').slice(0, 2)) add('PHONE_CLOSE', { name: row.name, given: n }, s);
    // Real ads print several office lines and lists hold one. Beside the listed number, another office landline is only something to mention. A mobile is not.
    const desk = known.length ? of('other').filter((n) => officeLine(n, country)) : [];
    for (const n of of('other').filter((x) => !desk.includes(x)).slice(0, 2)) add(known.length ? 'PHONE_ADDED' : 'PHONE_DIFFERENT', { name: row.name, given: n }, s);
    for (const n of [...of('other', 'wallet'), ...of('close', 'wallet')].slice(0, 2)) add('PAY_ELSEWHERE', { name: row.name, given: n }, s);
    if (known.length) add('PHONE_SAME', { name: row.name, given: known[0] }, s);
    for (const e of of('other', 'email').slice(0, 2)) add('EMAIL_DIFFERENT', { name: row.name, given: e }, s);
    if (of('listed', 'email').length) add('EMAIL_SAME', { name: row.name, given: of('listed', 'email')[0] }, s);
    if (record?.jobs) {
      const places = [...new Set(record.jobs.map((j) => j.country).filter(Boolean))].slice(0, 4);
      add(record.count ? 'OPEN_JOBS' : 'OPEN_JOBS_NONE', { name: row.name, count: record.count, places: places.join(', ') }, s);
    }
    const outside = [...checks.filter((c) => c.match === 'not_on_lists').map((c) => c.value), ...desk].slice(0, 3);
    if (outside.length) gap('CONTACT_NOT_LISTED', { given: outside.join(', ') });
    if (!official.length) gap('NO_OFFICIAL_NUMBER', { name: row.name });
    else if (!checks.some((c) => c.kind === 'phone')) gap('NO_CONTACT', { name: row.name });
    if (row.state !== 'inactive' && !caller) caller = { name: row.name, licence: row.licence, numbers: official, checks: checks.map(({ kind, value, match }) => ({ kind, value, match })), source: s, country };
  }

  // The lists are in Latin letters. A name written in another script can't be compared, so it proves nothing either way.
  const otherScript = !!claimed && !/[a-z]/i.test(claimed);
  if (otherScript) gap('NAME_OTHER_SCRIPT', { claimed });
  for (const l of licences) {
    const r = got.find((x) => x.tool === 'find_licence' && x.result.ok && licenceKey(x.args.licence) === licenceKey(l));
    if (!r) continue;
    if (r.result.kind === 'none') { if (!sure.has(licenceKey(l))) continue; if (partial) gap('LIST_PARTIAL', { country }); else add('LICENCE_NOT_FOUND', { licence: l, country }, sourceOf(r)); continue; }
    for (const row of r.result.rows) {
      if (key && !otherScript && nameKey(row.name) !== key && row.former !== key && !inOffer(row)) { resolved = true; add('LICENCE_OTHER_AGENCY', { licence: l, name: row.name, claimed }, sourceOf(r)); if (row.state !== 'inactive') continue; }
      resolved = true;
      meet(row, r, true);
    }
  }
  const byName = got.filter((x) => x.tool === 'find_agency' && x.result.ok);
  for (const r of byName) {
    const mine = nameKey(r.args.name) === key;
    if (!mine && !seenNames.includes(r.args.name) && !textHasName(all, r.args.name)) continue;
    if (r.result.kind === 'one') { const row = r.result.rows[0]; if (mine) resolved = true; if (!active.some((a) => a.row.licence === row.licence && a.row.name === row.name)) meet(row, r, false); }
    else if (r.result.kind === 'several') { resolved = true; if (!active.length) gap('NAME_SHARED', { claimed: r.args.name }); }
    else if (mine && !resolved && !otherScript) {
      if (partial) gap('LIST_PARTIAL', { country }); else add('AGENCY_NOT_FOUND', { claimed, country }, sourceOf(r));
      if (r.result.similar?.length) add('SIMILAR_NAMES', { names: r.result.similar }, sourceOf(r));
    }
  }
  for (const { row, r, byLicence } of active) add(byLicence ? 'LICENCE_ACTIVE' : 'NAME_ACTIVE', { name: row.name, licence: row.licence, status: row.status }, sourceOf(r));
  if (caller && country === 'PH') approvedFor(caller, results, add);
  return caller;
}

/** Is the agency among those with approved jobs like this one? A copied name often has none. */
function approvedFor(caller, results, add) {
  const j = results.find((x) => x.tool === 'find_approved_jobs' && x.result.ok && x.result.count);
  if (!j?.result.agencies?.length) return;
  const has = j.result.agencies.some((n) => nameKey(n) === nameKey(caller.name));
  if (has) add('JOBS_FROM_AGENCY', { name: caller.name, title: j.args.name, destination: j.args.destination });
  else if (j.result.count <= 25) add('JOBS_NOT_FROM_AGENCY', { name: caller.name, title: j.args.name, destination: j.args.destination, count: j.result.count });
}
const sourceOf = (r) => ({ authority: r.result.info.authority, url: r.result.info.url, readAt: r.result.info.readAt });

function routeFindings({ facts, code, results, all, lure, land, add }) {
  // A place an agent looked up counts only if the offer names it, or a quoted fact does. Agents can't bring in places of their own.
  const quoted = squash([facts.work_place?.value, facts.travel_place?.value].filter(Boolean).join(' '));
  // For a name in another script the agent must point at the words, because code can't sound them out.
  const shown = (r) => quoted.includes(squash(r.args.name)) || (r.args.quote && !/[a-z]/i.test(r.args.quote) && grounded(all, r.args.quote));
  const asked = results.filter((r) => r.result?.places?.length && shown(r)).flatMap((r) => r.result.places);
  const ids = new Set([...code.places.map((p) => p.id), ...asked]);
  const desk = code.job !== 'hands_on';
  if (lure) add(lure.way ? 'LURE_ROUTE' : 'LURE_JOB', { place: lure.place }, LURE_SOURCE[lure.way ? 'way' : 'there']);
  else if (land) add('LURE_LAND', { place: land }, LAND_SOURCE);
  for (const p of PLACES.filter((x) => ids.has(x.id))) {
    const source = { authority: p.by, url: p.src };
    if (p.kind === 'compound') add(desk ? 'COMPOUND_AREA' : 'COMPOUND_NAMED', { place: p.name, by: p.by }, source);
    else add(desk || code.visa ? 'GATEWAY_TOWN' : 'GATEWAY_NEAR', { place: p.name }, source);
  }
  // An agent can report a visitor visa code missed. It can't wave away one that code found.
  const said = facts.visa?.value;
  const visa = code.visa ?? (['tourist', 'visit', 'on_arrival'].includes(said) ? said : null);
  if (visa) add('TOURIST_VISA', { visa });
  const q = facts.fee?.quote;
  const isPay = q && facts.pay && (squash(facts.pay.quote).includes(squash(q)) || squash(q).includes(squash(facts.pay.quote)));
  if (q && !isPay && (findFee(q) || /\d/.test(asciiDigits(q)))) add('FEE_ASKED', { words: q });
  else if (code.fee) add('FEE_ASKED', { words: null });
  for (const n of facts.noticed ?? []) add('NOTICED', { kind: n.kind, words: n.quote });
}

const ORDER = ['stop', 'doesnt_match', 'note'];

const questionsFor = (facts, findings, gaps) => pickQuestions({ licence: facts.licence ?? findings.some((f) => f.code === 'LICENCE_ACTIVE'), employer: facts.employer, visa: facts.visa?.value }, findings, gaps);

/** The finished page, in English. Everything the person reads is built here. */
export function view(verdict, facts, findings, gaps) {
  const lines = findings.map((f) => ({ code: f.code, level: verdict.because.includes(f.code) ? 'main' : LEVEL[f.code], text: FINDING[f.code](f.d), source: f.source ?? null }))
    .sort((a, b) => (b.level === 'main') - (a.level === 'main') || ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
  return {
    head: HEAD[verdict.answer],
    action: ACTION[verdict.answer],
    held: verdict.held ? 'Their new message answers something, but it doesn’t undo what we found before.' : null,
    findings: lines,
    gaps: gaps.map((g) => ({ code: g.code, text: GAP[g.code](g.d) })),
    questions: verdict.answer === 'stop' ? [] : questionsFor(facts, findings, gaps).map((k) => ({ ask: QUESTION[k][0], good: QUESTION[k][1] })),
  };
}

/** What the Writer still has to translate. With a phrasebook, only the findings and gaps are left. */
export function sentences(v, hasBook = false) {
  const s = {};
  if (!hasBook) {
    Object.assign(s, { head: v.head, action: v.action });
    if (v.held) s.held = v.held;
    v.questions.forEach((q, i) => { s[`q${i}`] = q.ask; s[`a${i}`] = q.good; });
  }
  v.findings.forEach((f, i) => { s[`f${i}`] = f.text; });
  v.gaps.forEach((g, i) => { s[`g${i}`] = g.text; });
  return s;
}

/** Names that must survive translation letter for letter. */
const names = (out) => [...out.findings, ...out.gaps].flatMap((f) => [f.d.name, f.d.licence, f.d.claimed, f.d.given, ...(f.d.names ?? [])]).filter(Boolean);
const numbers = (s) => (asciiDigits(s).match(/\d+/g) ?? []).sort().join(',');

export function lineOk(original, translated, keep) {
  if (typeof translated !== 'string' || !translated.trim()) return false;
  if (translated.length > original.length * 3 + 40) return false;
  if (numbers(original) !== numbers(translated)) return false;
  if (PROMISES.test(translated) && !PROMISES.test(original)) return false;
  return keep.every((n) => !original.includes(n) || translated.includes(n));
}

export function applyTranslation(v, t, keep, book = null, { answer, questions = [] } = {}) {
  let kept = 0;
  let total = 0;
  const pick = (k, original) => { total++; if (lineOk(original, t?.[k], keep)) { kept++; return t[k].trim(); } return original; };
  const findings = v.findings.map((f, i) => ({ ...f, text: pick(`f${i}`, f.text) }));
  const gaps = v.gaps.map((g, i) => ({ ...g, text: pick(`g${i}`, g.text) }));
  const out = book
    ? { head: book.head[answer], action: book.action[answer], held: v.held ? book.held : null, call: book.call, questions: questions.map((k) => ({ ask: book.q[k][0], good: book.q[k][1] })), ui: book.ui }
    : { head: pick('head', v.head), action: pick('action', v.action), held: v.held ? pick('held', v.held) : null, questions: v.questions.map((q, i) => ({ ask: pick(`q${i}`, q.ask), good: pick(`a${i}`, q.good) })) };
  return { view: { ...out, findings, gaps }, kept, total };
}
