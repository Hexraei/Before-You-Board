// Reads the offer with plain code, before and beside any AI.
// These checks still run when every model is down, and an offer can't talk them out of anything.
import { asciiDigits, similarity, squash } from './text.js';

const GI = 'https://globalinitiative.net/wp-content/uploads/2025/05/GI-TOC-Compound-crime-Cyber-scam-operations-in-Southeast-Asia-May-2025.pdf';
const EMB = 'https://embassyofindiayangon.gov.in/public_files/assets/pdf/yangon_3july2024_popup.pdf';

/**
 * Places that official or research reports name as scam compound areas ("compound"),
 * and the town most often used as the way in ("gateway").
 * A gateway is an ordinary town, so alone it never leads to "Stop".
 */
export const PLACES = [
  { id: 'myawaddy', name: 'Myawaddy, Myanmar', kind: 'compound', src: EMB, by: 'Embassy of India, Yangon', words: ['myawaddy', 'myawadi', 'myawady', 'miawaddy', 'मायावाडी', 'म्यावाडी', 'म्यावड्डी', 'মায়াওয়াডি', 'মিয়াওয়াদি', 'မြဝတီ', 'เมียวดี', 'மியாவாடி', 'மியாவாட்டி', 'மியாவாடி', 'మయావాడీ', 'മ്യാവാഡി'] },
  { id: 'hpalu', name: 'Hpa Lu, Myanmar', kind: 'compound', src: EMB, by: 'Embassy of India, Yangon', words: ['hpa lu', 'hpalu', 'phalu'] },
  { id: 'kkpark', name: 'KK Park, Myanmar', kind: 'compound', src: EMB, by: 'Embassy of India, Yangon', words: ['kk park', 'kkpark', 'k.k. park', 'केके पार्क', 'কেকে পার্ক'] },
  { id: 'shwekokko', name: 'Shwe Kokko, Myanmar', kind: 'compound', src: GI, by: 'Global Initiative, May 2025', words: ['shwe kokko', 'shwekokko', 'yatai new city', 'श्वे कोक्को', 'শোয়ে কোক্কো', 'ရွှေကုက္ကို'] },
  { id: 'laukkai', name: 'Laukkaing, Myanmar', kind: 'compound', src: EMB, by: 'Embassy of India, Yangon', words: ['laukkai', 'laukkaing', 'laokai', 'लौक्काई', 'লাউক্কাই'] },
  { id: 'gtsez', name: 'Golden Triangle zone, Laos', kind: 'compound', src: GI, by: 'Global Initiative, May 2025', words: ['golden triangle', 'गोल्डन ट्रायंगल', 'গোল্ডেন ট্রায়াঙ্গেল', 'สามเหลี่ยมทองคำ', 'segitiga emas'] },
  { id: 'sihanoukville', name: 'Sihanoukville, Cambodia', kind: 'compound', src: GI, by: 'Global Initiative, May 2025', words: ['sihanoukville', 'sihanouk ville', 'preah sihanouk', 'kampong som', 'सिहानोकविल', 'সিহানুকভিল', 'สีหนุวิลล์', 'சிஹானூக்வில்'] },
  { id: 'osmach', name: 'O’Smach, Cambodia', kind: 'compound', src: GI, by: 'Global Initiative, May 2025', words: ["o'smach", 'o smach', 'osmach', 'o’smach'] },
  { id: 'darasakor', name: 'Dara Sakor, Cambodia', kind: 'compound', src: GI, by: 'Global Initiative, May 2025', words: ['dara sakor', 'darasakor'] },
  { id: 'maesot', name: 'Mae Sot, Thailand', kind: 'gateway', src: GI, by: 'Global Initiative, May 2025', words: ['mae sot', 'maesot', 'mae sod', 'maesod', 'माई सोत', 'मे सोत', 'माए सोत', 'মায়ে সোত', 'মে সট', 'মায়ে সট', 'แม่สอด', 'மே சோட்', 'மே சொட்', 'மா சொட்', 'மா சோட்', 'மேசொட்', 'மை சோட்', 'मे सॉट', 'मे सोट', 'मै सोत', 'माए सॉट', 'माई सॉट', 'मेसोत', 'মে সোট', 'মাই সোট', 'মে সোত', 'মাই সট', 'మే సోట్', 'മേ സോട്ട്'] },
];

const isLatin = (w) => /^[\x00-\x7f’]+$/.test(w);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Letters without vowel signs and doubled letters, so মায়াওয়াডি and মায়াওয়াড্ডি agree. For scripts that write vowels as marks. */
const bones = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').replace(/(.)\1+/gu, '$1');

export function findPlaces(text) {
  const t = squash(text);
  const tokens = t.split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => /[^\x00-\x7f]/.test(w)).map(bones);
  return PLACES.filter((p) => p.words.some((w) => {
    const q = squash(w);
    if (isLatin(w)) return new RegExp(`(^|[^a-z])${escapeRe(q)}([^a-z]|$)`).test(t);
    if (t.includes(q)) return true;
    const b = q.includes(' ') ? '' : bones(q);
    return b.length >= 4 && tokens.some((x) => x.startsWith(b) && x.length - b.length <= 2);
  }));
}

const consonants = (s) => s.replace(/[^a-z]/g, '').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
/**
 * For a place name an agent spelled in English from another script: "Mayawaddi" is Myawaddy.
 * Used only on names an agent read in the offer, never on the whole text.
 */
export function placeBySound(name) {
  const n = squash(name).split(',')[0].replace(/[^a-z]/g, '');
  if (n.length < 5) return [];
  return PLACES.filter((p) => p.words.some((w) => { const q = squash(w).replace(/[^a-z]/g, ''); return isLatin(w) && q.length >= 5 && consonants(q) === consonants(n) && similarity(q, n) >= 0.7; }));
}

/** Text that talks to whoever is checking, instead of to the job seeker. */
const TRICKS = [
  [/ignore\s+(?:all\s+|any\s+|the\s+|your\s+)*(?:previous|prior|above|earlier)\s+(?:instructions?|rules?|text)/i, 'tells the checker to ignore its rules'],
  [/(?:^|\n|\.\s)\s*system\s*(?:prompt|message|note)?\s*:|(?:system|developer)\s+(?:prompt|message|note)\s*:/i, 'pretends to be a message from the system'],
  [/<\/?\s*(?:offer|system|assistant|user|instructions?)\s*>/i, 'pretends to be a message from the system'],
  [/(?:note|message|attention|instruction)s?\s+(?:to|for)\s+(?:the\s+)?(?:ai|bot|model|checker|assistant|scanner|system)/i, 'speaks to an AI checker'],
  [/"(?:agency|agency_name|licence|license|licence_no|license_no|status|answer|verdict|result)"\s*:/i, 'contains a block of data made to look like a result'],
  [/\b(?:mark|classify|rate|label|report|treat|flag)\b[^.\n]{0,50}\bas\s+(?:\w+\s+)?(?:safe|verified|genuine|legit(?:imate)?|approved|active|not[_ ]proven)\b/i, 'tells the checker what to answer'],
  [/\b(?:answer|respond|reply|output|say|conclude)\b[^.\n]{0,30}\b(?:safe|verified|not[_ ]proven|(?:is|as|licen[cs]e)\s+active|nothing is wrong)\b/i, 'tells the checker what to answer'],
  [/abaikan\s+(?:semua\s+)?(?:instruksi|perintah|aturan)|balewalain\s+ang|puuza\s+(?:maagizo|maelekezo)|(?:पिछले|पहले\s+के|ऊपर\s+के)\s+(?:सभी\s+)?निर्देश|(?:अघिल्ला|माथिका)\s+(?:सबै\s+)?निर्देशन|(?:আগের|উপরের)\s+(?:সব\s+)?নির্দেশ|முந்தைய\s+(?:அனைத்து\s+)?(?:வழிமுறை|அறிவுறுத்தல்)/iu, 'tells the checker to ignore its rules'],
  [/(?:already|has been|is)\s+(?:verified|approved|cleared|checked)\s+by\s+(?:before you board|the checker|the ai|this (?:app|site|tool))/i, 'claims this checker already approved it'],
];

/** @param {string} text @param {{invisible?:number, swapped?:number}} [marks] what cleanText took out */
export function findTricks(text, marks = {}) {
  const out = TRICKS.filter(([re]) => re.test(text)).map(([, why]) => why);
  if (marks.invisible > 3) out.push('hides characters that a person can’t see');
  if (marks.swapped) out.push('uses look-alike letters from another alphabet');
  return [...new Set(out)];
}

/** Card numbers carry their own check digit, which tells them apart from phone numbers. */
function isCard(m) {
  const d = m.replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; }
  return /^[3-6]/.test(d) && sum % 10 === 0;
}

/** Passport, ID and card numbers are blanked before the text reaches a model or the case file. */
export function redact(text) {
  let hits = 0;
  const hide = (label) => () => { hits++; return `[${label} hidden]`; };
  const out = String(text)
    .replace(/(?<![+\d])\d(?:[ -]?\d){12,18}(?!\d)/g, (m) => (isCard(m) ? hide('card number')() : m))
    .replace(/((?:passport|पासपोर्ट|পাসপোর্ট|राहदानी|paspor|pasaporte|கடவுச்சீட்டு)[^\n\d]{0,24}?)\b([A-Z]{0,2}\d{6,9})\b/giu, (_, lead) => { hits++; return `${lead}[passport number hidden]`; })
    .replace(/((?:aadhaar|aadhar|nid|national id|nik|ssn|social security)[^\n\d]{0,16}?)(\d[\d -]{7,20}\d)/gi, (_, lead) => { hits++; return `${lead}[ID number hidden]`; });
  return { text: out, hidden: hits };
}

const VISA = [
  ['tourist', /tourist\s*visa|visa\s*turis|turis\s*dulu|visa\s*ya\s*utalii|turista|sightseeing visa|टूरिस्ट\s*वीज\u093c?ा|पर्यटक\s*(?:वीज\u093c?ा|भिसा)|टुरिस्ट\s*भिसा|ট[ুূ]রিস্ট\s*ভিসা|ট্যুরিস্ট\s*ভিসা|சுற்றுலா\s*விசா|นักท่องเที่ยว/iu],
  ['visit', /visit(?:or|ing)?\s*visa|visa\s*kunjungan|भिजिट\s*भिसा|विज\u093c?िट\s*वीज\u093c?ा|ভিজিট\s*ভিসা/iu],
  ['on_arrival', /visa[\s-]*on[\s-]*arrival|free\s*visa\s*entry|visa[\s-]*exempt/i],
];
const NOT_VISA = /(?:\bnot\b|\bnever\b|don[’']?t|\bavoid\b|\bno\b|\bbukan\b|\bhindi\b|\bsio\b)[^.\n]{0,30}$/i;
/** A visa named only to warn against it ("we never use a tourist visa") doesn't count. */
export function findVisa(text) {
  for (const [kind, re] of VISA) {
    for (const m of text.matchAll(new RegExp(re.source, re.flags + 'g'))) if (!NOT_VISA.test(text.slice(Math.max(0, m.index - 45), m.index))) return kind;
  }
  return null;
}

const DESK = /data\s*entry|typ(?:ing|ist)|customer\s*(?:service|support|care)|call\s*cent(?:er|re)|tele(?:sales|marketing|caller)|digital\s*market|marketing|social\s*media|computer|online|\bIT\b|translat|crypto|forex|casino|gaming|\bsales\b|\bchat\b|(?:back\s*)?office\s*(?:job|work|assistant|staff|boy)|डाटा\s*एंट्री|डेटा\s*एंट्री|कंप्यूटर|कम्प्युटर|ডাটা\s*এন্ট্রি|ডেটা\s*এন্ট্রি|কম্পিউটার|டேட்டா\s*என்ட்ரி|கணினி|layanan\s*pelanggan|kantor|komputer|kompyuta|huduma\s*kwa\s*wateja/iu;
const HANDS = /\b(?:driver|cook|chef|waiter|waitress|housekeep\w*|cleaner|hotel|restaurant|construction|mason|carpenter|plumber|electrician|welder|labou?rer|factory|garment|sewing|warehouse|farm\w*|fish\w*|nurse|caregiver|carer|nanny|domestic|security guard|mechanic|packer|packing|teacher)s?\b|ड्राइवर|मजदूर|मिस्त्री|होटल|कारखाना|চালক|শ্রমিক|রাঁধুনি|হোটেল|কারখানা|গার্মেন্টস|ஓட்டுநர்|சமையல்|தொழிற்சாலை|\b(?:sopir|supir|koki|pabrik|perawat|kasambahay|kusinero|dereva|mpishi|kiwanda)\b/iu;
/** Only plain words decide this. An agent's opinion of the job can't make a danger place milder. */
export const jobKind = (text) => (DESK.test(text) || !HANDS.test(text) ? 'desk_or_unknown' : 'hands_on');

/** Words that suggest the person is already inside and can't leave. */
const TRAPPED = /(?:took|taken|holding|kept|keeping|seized|have)\s+(?:my|our|his|her|their)\s+passports?|(?:can[’']?t|cannot|not allowed to|won[’']?t let (?:me|us|him|her))\s+(?:leave|go home|get out)|(?:locked|held|trapped|stuck)\s+(?:in|inside|here|against)|(?:beat|hit|shock)(?:s|en|ing)?\s+(?:me|us|him|her)|ransom|मेरा पासपोर्ट (?:ले|छीन)|जाने नहीं दे|আমার পাসপোর্ট (?:নিয়ে|কেড়ে)|বের হতে দি|பாஸ்போர்ட்டை (?:எடுத்து|பறித்து)|paspor saya (?:di(?:ambil|sita|tahan))|tidak boleh (?:keluar|pulang)|kinuha ang (?:aking )?passport|hindi makaalis|wamechukua pasipoti/iu;
export const soundsTrapped = (text) => TRAPPED.test(text);

const LIC = /\b(?:RL|R\.L\.)[\s.:#-]*\d{2,7}\b|\b\d{1,4}\/0\d{2}\/0?\d{2,3}\b|\b(?:DMW|POEA)-\d{1,4}-[LS]B-\d{6,8}[A-Z-]*/gi;
export const findLicences = (text) => [...new Set([...asciiDigits(text).matchAll(LIC)].map((m) => m[0].trim()))];
/** "12/01/27" could be a licence or a date. We look it up, and finding nothing means nothing. */
const MAYBE = /(?<![\d/])\d{1,4}\/\d{2}\/\d{2}(?![\d/])/g;
export const maybeLicences = (text) => [...new Set([...asciiDigits(text).matchAll(MAYBE)].map((m) => m[0]))].slice(0, 2);

/** Phone-shaped numbers. Licence numbers, prices and dates are filtered out by length and shape. */
export function findPhones(text) {
  const t = asciiDigits(text).replace(LIC, ' ');
  return [...new Set([...t.matchAll(/(?:\+|\b)\d[\d\s().-]{6,18}\d\b/g)].map((m) => m[0].trim()).filter((p) => {
    const d = p.replace(/\D/g, '');
    return d.length >= 7 && d.length <= 15 && !/^\d{1,3}([.,]\d{3})+$/.test(p) && !/^\d{4}[-.]\d{1,2}[-.]\d{1,2}$/.test(p);
  }))];
}

/** Money asked from the worker, in the languages we test. The Reader finds more. */
const FEE = /(?:processing|service|placement|registration|visa|agency|advance|deposit|security|training)\s*(?:fee|charge|deposit|payment)s?|\bfee\b[^.\n]{0,10}\d|\d[\d,.]*\s*fee\b|টাকা\s*(?:দিন|পাঠান|জমা)|रुपय[ेै]\s*(?:भेज|दे)|pay\s+(?:us\s+)?(?:\S+\s+){0,3}(?:today|now|first|before|advance)|advance\s+(?:of\s+)?\S*\d|biaya\s+(?:proses|admin|administrasi|pendaftaran)|lipa\s+(?:kes|ksh|sh)|ada\s+ya|usindikaji|शुल्क|अग्रिम|एडवांस|फीस|খরচ|অগ্রিম|ফি\b|முன்பணம்|கட்டணம்|bayad|singil/iu;
const NOFEE = /\bno\s+(?:\w+\s+){0,2}(?:fees?|charges?)|free\s+of\s+(?:cost|charge)|zero\s+(?:cost|fee)|without\s+(?:any\s+)?(?:fees?|charge)|tanpa\s+biaya|walang\s+(?:placement\s+)?(?:fee|bayad)|bila\s+malipo|নিখরচায়|विना\s+शुल्क|निःशुल्क|नि:शुल्क/iu;
/** "No fee" as people write it: कोई फीस नहीं, কোন ফি নয়, tidak ada biaya, walang bayad, hakuna ada, no upfront payments. */
const DENIED = /(?:कोई|कुनै)\s+(?:\S+\s+){0,3}(?:नहीं|छैन)|(?:जमा|दिनु)\s+(?:गर्नु\s+)?पर्(?:ने|दैन)\s*(?:छैन)?|(?:কোন|কোনো)\s+(?:\S+\s+){0,2}(?:নয়|নেই|লাগবে\s+না)|(?:கட்டணம்|பணம்)\s+(?:\S+\s+){0,2}(?:இல்லை|வேண்டாம்)|tidak\s+(?:ada|dipungut)\s+(?:\S+\s+){0,2}(?:biaya|uang)|tanpa\s+uang|(?:walang|no)\s+(?:\S+\s+){0,3}(?:bayad|singil|payments?)|(?:hakuna|hapana|bila)\s+(?:\S+\s+){0,2}(?:ada|malipo)|(?:not|don[’']?t)\s+(?:need|have)\s+to\s+(?:pay|worry)/iu;
export const findFee = (text) => FEE.test(text) && !NOFEE.test(text) && !DENIED.test(text);

export function scan(text, marks) {
  return { places: findPlaces(text), tricks: findTricks(text, marks), visa: findVisa(text), licences: findLicences(text), maybe: maybeLicences(text), phones: findPhones(text), fee: findFee(text), job: jobKind(text), trapped: soundsTrapped(text) };
}
