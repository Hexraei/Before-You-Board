// Which country a place name is in, for the countries people are most often hired for or from.
// It is used for one thing: a flight with a stop in a third country is not a job that moved.
import { findPlaces } from './scan.js';
import { squash } from './text.js';

const LANDS = {
  AE: 'united arab emirates|uae|dubai|abu dhabi|sharjah', AU: 'australia|sydney|melbourne|perth', BD: 'bangladesh|dhaka|chittagong|chattogram|sylhet', BH: 'bahrain|manama', CA: 'canada|toronto|vancouver', CZ: 'czech|prague', DE: 'germany|berlin|frankfurt|munich', ET: 'ethiopia|addis ababa', GB: 'united kingdom|uk|england|london|manchester',
  HK: 'hong kong', HR: 'croatia|zagreb', HU: 'hungary|budapest', ID: 'indonesia|jakarta|bali|surabaya', IL: 'israel|tel aviv', IN: 'india|delhi|mumbai|kolkata|chennai|kochi|hyderabad|bengaluru|bangalore', IQ: 'iraq|baghdad|erbil', IT: 'italy|rome|milan', JO: 'jordan|amman', JP: 'japan|tokyo|osaka', KE: 'kenya|nairobi|mombasa',
  KH: 'cambodia|phnom penh|kampot|siem reap', KR: 'south korea|korea|seoul|incheon', KW: 'kuwait', LA: 'laos|vientiane|luang prabang', LK: 'sri lanka|colombo|katunayake', MM: 'myanmar|burma|yangon|mandalay', MT: 'malta', MV: 'maldives|male', MY: 'malaysia|kuala lumpur|penang|johor', NG: 'nigeria|lagos|abuja', NP: 'nepal|kathmandu|pokhara',
  OM: 'oman|muscat', PH: 'philippines|manila|cebu|clark', PK: 'pakistan|karachi|lahore|islamabad', PL: 'poland|warsaw', QA: 'qatar|doha', RO: 'romania|bucharest', RU: 'russia|moscow', SA: 'saudi arabia|saudi|riyadh|jeddah|dammam', SG: 'singapore', TH: 'thailand|bangkok|pattaya|phuket|chiang mai', TW: 'taiwan|taipei|kaohsiung', UG: 'uganda|kampala|entebbe', VN: 'vietnam|hanoi|ho chi minh|saigon',
};
const RE = Object.entries(LANDS).map(([c, w]) => [c, new RegExp(`(?:^|[^a-z])(?:${w})(?![a-z])`)]);
const NAMES = Object.values(LANDS).join('|');
/** "from Dhaka", "with a stop in Thailand", "via Doha", "transit in Kuala Lumpur": where the trip starts or changes planes, not where it ends. */
const PASSING = new RegExp(`\\b(?:from|via|through|(?:with\\s+)?(?:a\\s+|one\\s+)?(?:stop(?:over)?|transit|layover|change)(?:\\s+(?:in|at|through))?)\\s+(?:${NAMES})(?![a-z])|(?:${NAMES})\\s+to\\b`, 'g');

export const landsIn = (text) => RE.filter(([, re]) => re.test(squash(text))).map(([c]) => c);

/** True only when both name countries we know, the trip ends in the job's own country, and no reported scam area is on the way. */
export function sameLand(job, travel) {
  if (findPlaces(travel).length) return false;
  const work = landsIn(job);
  const end = landsIn(squash(travel).replace(PASSING, ' '));
  return work.length > 0 && end.length > 0 && end.every((c) => work.includes(c));
}
