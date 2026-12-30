// The tools agents may call, and which agent may call which.
import { COVERED, LISTS, findAgency, findLicence, listInfo } from './lists.js';
import { findPlaces, placeBySound } from './scan.js';

/** The whole permission table. An agent that asks for anything else gets a refusal, and the trace shows it. */
export const ALLOWED = {
  reader: [],
  planner: [],
  recruiter: ['find_licence', 'find_agency', 'agency_record'],
  job: ['find_approved_jobs'],
  route: ['find_place'],
  challenger: ['find_licence', 'find_agency', 'find_place'],
  writer: [],
};

Object.values(ALLOWED).forEach(Object.freeze);
Object.freeze(ALLOWED);

/** Extra look-ups all agents may ask for together. Required checks don't use this up. */
export const MAX_LOOKUPS = 8;
const TOOL_MS = 6000;
const inTime = (p, ms = TOOL_MS) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };

export const TOOLS = {
  find_licence: {
    about: 'find_licence {"country":"BD","licence":"RL123"}: exact licence number on that country’s list',
    async run({ db, off }, a) {
      const c = String(a.country ?? '').toUpperCase();
      if (!COVERED.includes(c)) return { ok: false, why: 'no list for that country' };
      if (off.has(`list:${c}`)) return { ok: false, why: 'list is down' };
      if (!LISTS[c].hasLicence) return { ok: false, why: 'that list has no licence numbers' };
      const info = await listInfo(db, c);
      if (!info) return { ok: false, why: 'list is down' };
      return { ok: true, country: c, asked: String(a.licence ?? ''), info, ...(await findLicence(db, c, a.licence)) };
    },
  },
  find_agency: {
    about: 'find_agency {"country":"NP","name":"Example Overseas"}: exact agency name on that country’s list',
    async run({ db, off }, a) {
      const c = String(a.country ?? '').toUpperCase();
      if (!COVERED.includes(c)) return { ok: false, why: 'no list for that country' };
      if (off.has(`list:${c}`)) return { ok: false, why: 'list is down' };
      const info = await listInfo(db, c);
      if (!info) return { ok: false, why: 'list is down' };
      return { ok: true, country: c, asked: String(a.name ?? ''), info, ...(await findAgency(db, c, a.name)) };
    },
  },
  find_approved_jobs: {
    ms: 12000, // asked live, and that site is often slow
    about: 'find_approved_jobs {"country":"PH","name":"WELDER","destination":"QATAR"}: how many approved jobs with that title exist in that destination today. Philippines only',
    async run({ jobs, off }, a) {
      if (String(a.country ?? '').toUpperCase() !== 'PH' || !jobs) return { ok: false, why: 'no approved job list for that country' };
      if (off.has('list:PH')) return { ok: false, why: 'list is down' };
      const got = await jobs(String(a.name).slice(0, 60), String(a.destination ?? '').toUpperCase().slice(0, 40));
      const { count, agencies = [] } = typeof got === 'object' && got ? got : { count: got };
      return count === null || count === undefined ? { ok: false, why: 'list is down' } : { ok: true, count, agencies, title: a.name, destination: a.destination };
    },
  },
  agency_record: {
    codeOnly: true, // no agent can ask for this one; code runs it for a listed agency the offer names
    ms: 15000,
    async run({ live, off }, a) {
      const c = String(a.country ?? '').toUpperCase();
      if (!Object.hasOwn(live ?? {}, c)) return { ok: false, why: 'no live record for that country' };
      if (off.has(`list:${c}`) || off.has('live')) return { ok: false, why: 'site is down' };
      const record = await live[c]({ name: a.name, licence: a.licence });
      return { ok: true, live: true, country: c, record, readAt: record?.readAt ?? new Date().toISOString() };
    },
  },
  find_place: {
    about: 'find_place {"name":"English spelling of the place","quote":"the exact words for it in the offer"}: is this place named in reports about scam compounds',
    async run(_, a) {
      const name = String(a.name ?? '');
      const exact = findPlaces(name);
      const p = exact.length ? exact : placeBySound(name);
      return { ok: true, asked: String(a.name ?? ''), places: p.map((x) => x.id) };
    },
  },
};

const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 160) : '');

/**
 * The only way to a tool. The agent's name comes from our code, never from anything a model wrote,
 * so an agent can't claim to be another one. Arguments are plain short text; anything else is dropped.
 */
export function makeToolbox(ctx, onCall) {
  let used = 0;
  let refusals = 0;
  let hung = false;
  const seen = new Map();
  return {
    used: () => used,
    refusals: () => refusals,
    async call(agent, tool, raw, { required = false } = {}) {
      const args = Object.fromEntries(['country', 'licence', 'name', 'destination', 'quote'].filter((k) => raw?.[k] !== undefined && raw[k] !== null).map((k) => [k, str(raw[k])]));
      if (!Object.hasOwn(ALLOWED, agent) || !ALLOWED[agent].includes(tool)) { refusals++; onCall?.({ agent, tool: str(tool).slice(0, 40), args, refused: 'not one of its tools' }); return { ok: false, why: 'this agent may not use that tool' }; }
      if (TOOLS[tool].codeOnly && !required) { refusals++; onCall?.({ agent, tool, args, refused: 'only our own code may run it' }); return { ok: false, why: 'this agent may not use that tool' }; }
      if (!args.licence && !args.name) { refusals++; onCall?.({ agent, tool, args, refused: 'nothing to look up' }); return { ok: false, why: 'nothing to look up' }; }
      const key = JSON.stringify([tool, args.country?.toUpperCase(), args.licence?.toUpperCase(), args.name?.toLowerCase(), args.destination?.toLowerCase()]);
      if (seen.has(key)) { if (!required) onCall?.({ agent, tool, args, repeat: true }); return seen.get(key); }
      if (!required) {
        if (used >= MAX_LOOKUPS) { refusals++; onCall?.({ agent, tool, args, refused: 'look-up limit reached' }); return { ok: false, why: 'look-up limit reached' }; }
        used++;
      }
      const t = Date.now();
      let result;
      const slow = TOOLS[tool].ms; // a slow government site mustn't stop the look-ups in our own copy
      if (hung && !slow) result = { ok: false, why: 'list is down' };
      else try { result = await inTime(TOOLS[tool].run(ctx, args), slow); } catch (e) { if (!slow) hung = e?.message === 'timeout'; result = { ok: false, why: slow ? 'site is down' : 'list is down' }; }
      seen.set(key, result);
      onCall?.({ agent, tool, args, result, required, ms: Date.now() - t });
      return result;
    },
  };
}
