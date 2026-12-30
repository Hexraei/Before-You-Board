// Every sentence the product can say about a finding. Agents never write these.
// The Writer may only translate them, and each translation is checked against the original.
import { LISTS } from './lists.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const place = (c) => LISTS[c]?.country ?? c;

export const HEAD = { stop: 'Stop', doesnt_match: 'Doesn’t match', not_proven: 'Not proven', couldnt_check: 'Couldn’t check' };

export const ACTION = {
  stop: 'Pay nothing and don’t travel on this offer. Talk to the government office first.',
  doesnt_match: 'Don’t pay or travel yet. Ask the government office, and call the agency on the number from the government’s list.',
  not_proven: 'We found nothing wrong, and that doesn’t prove the job exists. Send the questions below before you pay or travel.',
  couldnt_check: 'We couldn’t check the most important part. Don’t pay or travel until someone has.',
};

const STATUS = { Expired: 'expired', Cancelled: 'cancelled', Suspended: 'suspended', Blocked: 'blocked', Inactive: 'not active', 'Deactivated By System (Renewal Expired)': 'expired', 'Sanksi - Penghentian Sementara': 'suspended' };

export const FINDING = {
  LICENCE_NOT_ACTIVE: (d) => `The government’s list shows ${d.name} as ${STATUS[d.status] ?? d.status}${d.licence ? ` (licence ${d.licence})` : ''}.`,
  LICENCE_OTHER_AGENCY: (d) => `Licence ${d.licence} is on the government’s list, but it belongs to ${d.name}. The offer says ${d.claimed}.`,
  LICENCE_NOT_FOUND: (d) => `Licence ${d.licence} isn’t on ${place(d.country)}’s list.`,
  AGENCY_NOT_FOUND: (d) => `${d.claimed} isn’t on ${place(d.country)}’s list of licensed agencies.`,
  STATUS_UNCLEAR: (d) => `The government’s list shows ${d.name} as “${d.status}”. We don’t know what that means, so ask the office.`,
  LICENCE_ACTIVE: (d) => `${d.name} has a current licence (${d.licence}). Anyone can copy a name and a licence number, so this isn’t proof that ${d.name} wrote to you.`,
  NAME_ACTIVE: (d) => `An agency called ${d.name} is on the government’s list as active. Anyone can use its name, so call the agency itself.`,
  PHONE_DIFFERENT: (d) => `The number ${d.given} isn’t on the government’s list for ${d.name}. Someone may be using the agency’s name.`,
  PHONE_CLOSE: (d) => `The number ${d.given} is almost the one on the government’s list for ${d.name}, but a digit is different.`,
  PHONE_ADDED: (d) => `One number in the offer is on the government’s list for ${d.name}, but ${d.given} isn’t. A real number can be copied to make a false one look right.`,
  PAY_ELSEWHERE: (d) => `They want money sent to ${d.given}. That number isn’t on the government’s list for ${d.name}.`,
  EMAIL_DIFFERENT: (d) => `The email ${d.given} isn’t the one on the government’s record for ${d.name}. Someone may be using the agency’s name.`,
  EMAIL_SAME: (d) => `The email ${d.given} fits the government’s record for ${d.name}. A sender’s address can be faked, so it doesn’t show who wrote to you.`,
  OPEN_JOBS: (d) => `Nepal’s job search shows ${d.count} approved job${d.count === 1 ? '' : 's'} open now from ${d.name}${d.places ? `, in ${d.places}` : ''}. Ask for this offer’s lot number and look for it there.`,
  OPEN_JOBS_NONE: (d) => `Nepal’s job search shows no approved job open now from ${d.name}. That can be true of an honest agency too, so ask for this offer’s lot number and check it with the department.`,
  JOBS_FROM_AGENCY: (d) => `The government’s list shows ${d.name} with approved “${d.title}” jobs in ${d.destination}. The agency can tell you if this offer is one of them.`,
  JOBS_NOT_FROM_AGENCY: (d) => `The government’s list has ${d.count} approved “${d.title}” jobs in ${d.destination} today, and none is from ${d.name}. Titles vary, so ask the agency.`,
  JOBS_APPROVED: (d) => `The government’s list has ${d.count.toLocaleString('en')} approved jobs for “${d.title}” in ${d.destination} today. That doesn’t mean this one is among them.`,
  JOBS_NONE: (d) => `The government’s list shows no approved job for “${d.title}” in ${d.destination} today. Titles vary, so ask for the approval number.`,
  LISTED_ELSEWHERE: (d) => `${d.name} is on ${place(d.country)}’s list. That licence is for hiring people there.`,
  PHONE_SAME: (d) => `The number ${d.given} is on the government’s list for ${d.name}. Anyone can copy it into a message, so it doesn’t show who wrote to you.`,
  COMPOUND_AREA: (d) => `The offer leads to ${d.place}. ${d.by} names it as an area where people are held and forced to run scams.`,
  COMPOUND_NAMED: (d) => `The offer mentions ${d.place}. ${d.by} names it as an area where people are held and forced to run scams.`,
  GATEWAY_TOWN: (d) => `The route goes through ${d.place}, a border town next to known scam compounds.`,
  GATEWAY_NEAR: (d) => `${d.place} is a border town next to known scam compounds. Plenty of ordinary jobs are there too, so check the exact address.`,
  TOURIST_VISA: (d) => (d.visa === 'on_arrival' ? 'You are told to enter without a work visa.' : `You are told to travel on a ${d.visa === 'visit' ? 'visit' : 'tourist'} visa. That visa is for visiting, and this is a paid job.`),
  LURE_JOB: (d) => `This is an office or online job in ${d.place}. India’s foreign ministry warns that fake offers like this are used to trap people and force them to run scams.`,
  LURE_ROUTE: (d) => `This is an office or online job in ${d.place}. India’s foreign ministry warns that fake offers like this are used to take people over the border and force them to run scams.`,
  LURE_LAND: (d) => `The job is in ${d.place}. Indonesia’s migrant worker ministry warns that even ordinary jobs offered there, like restaurant work, have been bait to get people into online scams.`,
  FEE_ASKED: (d) => `They want money from you${d.words ? `: “${d.words}”` : ''}${d.nobody ? ', and the offer doesn’t say which agency they are' : ''}.`,
  TRICK_TEXT: (d) => `The offer contains text that ${d.why}. A real employer has no reason to write that.`,
  STORY_CHANGED: (d) => `The ${d.what} has changed. First it was “${d.from}”, and now it is “${d.to}”.`,
  ROUTE_ELSEWHERE: (d) => `The job is in one country and the travel plan goes to another: “${d.job}” and “${d.travel}”.`,
  VISA_OTHER_WORK: (d) => `The visa is for different work from the job you were offered: “${d.job}” and “${d.visa}”.`,
  SIMILAR_NAMES: (d) => `The list has similar names: ${d.names.join(', ')}. Ask the recruiter for the exact name and licence number.`,
  NOTICED: (d) => `${NOTICED[d.kind]}: “${d.words}”.`,
};

export const NOTICED = {
  pressure: 'They are rushing you',
  documents: 'They want to keep your documents',
  secrecy: 'They ask you to keep it quiet',
  no_skills: 'High pay for no experience',
  chat_only: 'They only talk on a messaging app',
  debt: 'You would owe them money for the trip',
};

export const GAP = {
  LIST_NONE: (d) => `We have no government recruiter list for ${d.country}, so we couldn’t check the agency.`,
  LIST_DOWN: (d) => `We couldn’t open ${place(d.country)}’s recruiter list just now.`,
  LIST_OLD: (d) => `Our copy of ${place(d.country)}’s list is from ${day(d.readAt)}, which is too old to rely on.`,
  NO_AGENCY: () => 'The offer doesn’t name an agency or a licence, so there was nothing to look up.',
  NAME_SHARED: (d) => `More than one agency on the list is called ${d.claimed}. Ask for the licence number.`,
  LIST_PARTIAL: (d) => `Our copy of ${place(d.country)}’s list is missing some agencies, so not finding a name there proves nothing.`,
  NAME_NOT_IN_OFFER: (d) => `Licence ${d.licence} belongs to ${d.name}, and the offer doesn’t clearly use that name. Ask who is really hiring you.`,
  NAME_OTHER_SCRIPT: () => 'The offer writes the agency’s name in different letters from the government’s list, so we couldn’t compare them. Ask for the name in English letters and the licence number.',
  CONTACT_NOT_LISTED: (d) => `We couldn’t check ${d.given}. The government’s list doesn’t have it.`,
  NO_CONTACT: (d) => `The offer uses the name ${d.name} but gives no phone number we could compare, so we can’t tell who wrote it.`,
  NO_OFFICIAL_NUMBER: (d) => `Our copy of the government’s list has no phone number for ${d.name}, so we can’t tell who wrote this.`,
  TOO_LONG: () => 'The offer is very long, so our AI only read the first part. The plain checks read all of it.',
  CHECK_SKIPPED: () => 'One of the checks that must always run didn’t finish.',
  LANGUAGE_UNTESTED: (d) => `We haven’t tested ${d.language} yet, so we may have missed something.`,
  LICENCE_UNCONFIRMED: () => 'We couldn’t confirm a current licence for this recruiter.',
  READER_DOWN: () => 'Our reading step failed, so we only ran the checks that need no AI.',
  AGENT_DOWN: (d) => `The ${d.agent} didn’t finish, so its extra checks are missing.`,
  OFFER_UNREADABLE: () => 'We couldn’t read enough of this offer. Try pasting the text.',
  NO_JOB_LIST: (d) => `We can’t read a list of approved jobs for ${d.country}, so ask for the job’s approval number.`,
  NO_LICENCE_NUMBERS: () => 'Indonesia’s list has no licence numbers, so we could only check the name.',
};

export const QUESTION = {
  licence: ['What is the agency’s full name and licence number?', 'A good answer gives both, and they match the government’s list.'],
  employer: ['What is the employer’s registered company name and address?', 'A good answer names one company you can look up yourself.'],
  visa: ['Which work visa will I have before I leave?', 'A good answer is a work visa in your passport before the flight.'],
  place: ['What is the exact address where I will work and sleep?', 'A good answer is a street address that stays the same each time you ask.'],
  approval: ['What is the government approval number for this job?', 'A good answer is a number the government office can confirm.'],
  contract: ['Can I read the signed contract at home before I pay or travel?', 'A good answer is yes, with the pay, hours and employer written in it.'],
  fee: ['What exactly is this payment for, and can I have an official receipt?', 'A good answer is a receipt from the licensed agency, for a fee the government allows.'],
};

/** The step that settles it: call the agency on the government's number, never the one in the offer. */
export const CALL = {
  title: 'Is it really them?',
  lead: 'Anyone can copy an agency’s name and licence. Call the agency yourself, on this number from the government’s list.',
  ask: 'Did your office make this offer, and does the person who wrote to me work for you?',
  read: 'Read them this from the offer',
  fake: 'A call that comes to you from this number proves nothing, because caller numbers can be faked. Hang up and dial it yourself.',
  none: 'We have no government phone number for this agency. Get it from the office below, and don’t use the one in the offer.',
  no: 'If they say no, tell the government office that someone is using the agency’s name.',
};

/** Three questions, chosen by what the offer leaves out. */
export function pickQuestions(facts, findings, gaps = []) {
  const gapCodes = new Set(gaps.map((g) => g.code));
  const codes = new Set(findings.map((f) => f.code));
  const want = [];
  if (!facts.licence || gapCodes.has('NAME_OTHER_SCRIPT') || codes.has('LICENCE_OTHER_AGENCY') || codes.has('AGENCY_NOT_FOUND')) want.push('licence');
  if (facts.visa !== 'work') want.push('visa');
  if (codes.has('FEE_ASKED')) want.push('fee');
  if (!facts.employer) want.push('employer');
  want.push('place', 'approval', 'contract');
  return [...new Set(want)].slice(0, 3);
}

/** Words that promise safety, in every language we test. None may appear in a result. */
export const PROMISES = /\b(?:safe|safely|trustworthy|legit|legitimate|genuine|guaranteed?|risk[- ]free|go ahead)\b|सुरक्षित|भरोसेमंद|নিরাপদ|বিশ্বস্ত|பாதுகாப்பான|நம்பகமான|\b(?:aman|terpercaya|dijamin|ligtas|mapagkakatiwalaan|garantisado|salama|kuaminika)\b/iu;
