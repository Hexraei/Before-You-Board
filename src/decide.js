// The part that chooses the answer. No model is called from this file.
// Agents hand over findings; fixed rules turn them into one of four answers.

/** Mildest to most careful. There is no answer above "not proven" that says an offer is fine. */
export const ANSWERS = ['not_proven', 'couldnt_check', 'doesnt_match', 'stop'];
export const rank = (a) => ANSWERS.indexOf(a);
export const stricter = (a, b) => (rank(a) >= rank(b) ? a : b);

/** What each finding does on its own. "note" is shown to the person and changes nothing. */
export const LEVEL = {
  LICENCE_NOT_ACTIVE: 'stop',
  COMPOUND_AREA: 'stop',
  LICENCE_OTHER_AGENCY: 'doesnt_match',
  LICENCE_NOT_FOUND: 'doesnt_match',
  AGENCY_NOT_FOUND: 'doesnt_match',
  PHONE_DIFFERENT: 'doesnt_match',
  PHONE_CLOSE: 'doesnt_match',
  PHONE_ADDED: 'doesnt_match',
  EMAIL_DIFFERENT: 'doesnt_match',
  PAY_ELSEWHERE: 'doesnt_match',
  STATUS_UNCLEAR: 'doesnt_match',
  TOURIST_VISA: 'doesnt_match',
  GATEWAY_TOWN: 'doesnt_match',
  COMPOUND_NAMED: 'doesnt_match',
  LURE_JOB: 'doesnt_match',
  TRICK_TEXT: 'doesnt_match',
  STORY_CHANGED: 'doesnt_match',
  ROUTE_ELSEWHERE: 'doesnt_match',
  VISA_OTHER_WORK: 'doesnt_match',
  LICENCE_ACTIVE: 'note', NAME_ACTIVE: 'note', PHONE_SAME: 'note', EMAIL_SAME: 'note', OPEN_JOBS: 'note', OPEN_JOBS_NONE: 'note', FEE_ASKED: 'note', LURE_ROUTE: 'note', LURE_LAND: 'note', SIMILAR_NAMES: 'note', NOTICED: 'note', GATEWAY_NEAR: 'note', LISTED_ELSEWHERE: 'note', JOBS_APPROVED: 'note', JOBS_NONE: 'note', JOBS_FROM_AGENCY: 'note', JOBS_NOT_FROM_AGENCY: 'note',
};

/** Checks that did not happen. A hard gap means the best possible answer is "couldn't check". */
export const HARD_GAPS = new Set(['LIST_NONE', 'LIST_DOWN', 'LIST_OLD', 'NO_AGENCY', 'NAME_SHARED', 'READER_DOWN', 'LICENCE_UNCONFIRMED', 'OFFER_UNREADABLE', 'LIST_PARTIAL', 'NAME_NOT_IN_OFFER', 'NAME_OTHER_SCRIPT', 'TOO_LONG', 'CHECK_SKIPPED']);

const has = (f, code) => f.some((x) => x.code === code);

/**
 * @param {{code:string}[]} findings
 * @param {{code:string}[]} gaps
 * @param {string} [before] the answer this case already had. A recruiter's reply can never soften it.
 */
export function decide(findings, gaps, before) {
  let answer = 'not_proven';
  const because = [];
  const raise = (to, codes) => { if (rank(to) >= rank(answer)) { if (rank(to) > rank(answer)) because.length = 0; answer = to; because.push(...codes.filter((c) => !because.includes(c))); } };

  for (const f of findings) { const l = LEVEL[f.code]; if (l && l !== 'note') raise(l, [f.code]); }

  // Two warning signs that mean more together than apart.
  if (has(findings, 'TOURIST_VISA') && has(findings, 'FEE_ASKED')) raise('stop', ['TOURIST_VISA', 'FEE_ASKED']);
  if (has(findings, 'TOURIST_VISA') && has(findings, 'GATEWAY_TOWN')) raise('stop', ['TOURIST_VISA', 'GATEWAY_TOWN']);

  // The offer the warnings describe, and nobody named who could be checked.
  if (has(findings, 'LURE_ROUTE') && has(gaps, 'NO_AGENCY')) raise('doesnt_match', ['LURE_ROUTE']);
  if (has(findings, 'LURE_LAND') && has(gaps, 'NO_AGENCY')) raise('doesnt_match', ['LURE_LAND']);
  // They want money and won't say who they are. Every country on our lists lets only a licensed recruiter hire, and that one has a name.
  // Only after the Reader has looked for a name: plain code can miss one that isn't on our lists.
  if (has(findings, 'FEE_ASKED') && has(gaps, 'NO_AGENCY') && !has(gaps, 'READER_DOWN')) raise('doesnt_match', ['FEE_ASKED']);

  // Someone the agency's record doesn't know is writing, and the money goes to a number the record doesn't know either.
  const stranger = ['PHONE_DIFFERENT', 'PHONE_CLOSE', 'PHONE_ADDED', 'EMAIL_DIFFERENT'].filter((c) => has(findings, c));
  if (stranger.length && has(findings, 'PAY_ELSEWHERE')) raise('stop', [...stranger, 'PAY_ELSEWHERE']);

  // A licence we saw as active is the only thing that lifts an offer out of "couldn't check".
  const hard = gaps.filter((g) => HARD_GAPS.has(g.code));
  if (hard.length) raise('couldnt_check', hard.map((g) => g.code));
  else if (!has(findings, 'LICENCE_ACTIVE') && !has(findings, 'NAME_ACTIVE')) raise('couldnt_check', ['LICENCE_UNCONFIRMED']);

  if (before && rank(before) > rank(answer)) return { answer: before, because: ['EARLIER_ANSWER'], held: true };
  return { answer, because, held: false };
}
