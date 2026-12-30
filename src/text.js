// Shared text helpers. Every comparison in the product goes through this file,
// so an agency name is cleaned the same way when it is stored and when it is searched.

const ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0be6, 0x0e50, 0x1040, 0x17e0];

/** Digits people type in other scripts (Arabic, Hindi, Bengali, Tamil, Thai, Burmese, Khmer) as 0-9. */
export function asciiDigits(s) {
  return String(s ?? '').replace(/[^\x00-\x7f]/g, (c) => {
    const n = c.charCodeAt(0);
    const zero = ZEROS.find((z) => n >= z && n <= z + 9);
    return zero === undefined ? c : String(n - zero);
  });
}

const LEGAL = new Set(['pvt', 'private', 'ltd', 'limited', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'opc', 'pt', 'llp', 'llc', 'plc', 'p']);

/** Lower-case letters and digits only. Two names that agree here are written the same. */
export function strictKey(name) {
  return String(name ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '');
}

const PLACE = /^(?:bd|bangladesh|nepal|phils?|philippines|indonesia|manila|asia|overseas|international|int[`'’]?l)\.?$/i;
const LEGAL_ONLY = /^(?:p|pvt|private|ltd|limited|inc|corp|co)[\s.]*(?:ltd|limited)?[\s.]*$/i;

/**
 * Governments print an agency's older or other name after the one it uses now: "ABC INC (FORMERLY XYZ INC)",
 * "ABC PVT. LTD.(XYZ PVT. LTD.)", "ABC INC.( FOR:XYZ INC.)", "ABC LTD (ABCL)". Its own ads write only the first.
 */
export function splitName(name) {
  const s = String(name ?? '').trim();
  const said = /^(.*?)\(?\s*\b(?:formerly|former)\b[.:]?\s*(.*)$/i.exec(s) ?? /^(.*?\S)\s*(?:\(\s*for\b[.:]?|\bfor\s*:)\s*(.*)$/i.exec(s);
  const last = said ?? /^(.*[^\s(])\s*\(([^()]*(?:\([^()]*\)[^()]*)?)\)?[\s.]*$/.exec(s);
  if (!last || !last[1].trim() || (!said && (PLACE.test(last[2].trim()) || LEGAL_ONLY.test(last[2].trim())))) return { now: s, other: null };
  return { now: last[1].trim(), other: last[2].replace(/^[\s(:]+|[\s)]+$/g, '') || null };
}
/** The other name, when it is long enough to be a name and not only initials. */
export function formerName(name) {
  const { other } = splitName(name);
  return other && keyWords(other).join('').length >= 6 && /\s/.test(other) ? other : null;
}

/** Cleans words the same way for a listed name and for a whole offer. */
function keyWords(text) {
  let s = String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  s = s.replace(/\bint[`'’]?l\b\.?/g, ' international ').replace(/&/g, ' and ').replace(/\(p\)/g, ' ').replace(/[`'’]/g, '');
  const out = [];
  let initials = '';
  for (const w of s.replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim().split(' ')) {
    if (!w || LEGAL.has(w)) continue;
    if (w.length === 1) { initials += w; continue; }
    if (initials) { out.push(initials); initials = ''; }
    out.push(w);
  }
  if (initials) out.push(initials);
  return out;
}

/** The name without its legal ending, for finding "X Pvt. Ltd." when the offer says "X". */
export function nameKey(name) {
  return keyWords(splitName(name).now).join('');
}

/** Finds listed agency names inside an offer with no AI. "names" is a Set of name keys. */
export function namesInText(text, names) {
  const w = keyWords(text).slice(0, 4000);
  const hits = new Set();
  for (let i = 0; i < w.length; i++) {
    let k = w[i];
    for (let j = i + 1; j < Math.min(w.length, i + 9); j++) {
      k += w[j];
      if (k.length >= 8 && names.has(k)) hits.add(k);
    }
  }
  // "Alpha Beta Overseas" also contains "Beta Overseas". Keep the longest.
  return [...hits].filter((h) => ![...hits].some((o) => o !== h && o.includes(h)));
}

/** Does the offer itself write this name? */
export const textHasName = (text, name) => { const k = nameKey(name); return k.length >= 3 && keyWords(text).join('').includes(k); };

const LOOKALIKE = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', ј: 'j', А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', І: 'I', Ѕ: 'S', ο: 'o', α: 'a', ν: 'v', Α: 'A', Β: 'B', Ε: 'E', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Χ: 'X' };
const INVISIBLE = /[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u00ad\u{fe00}-\u{fe0e}\u{e0000}-\u{e01ef}]/gu;

/** Letters and digits drawn in another style: 𝐓𝐨𝐮𝐫𝐢𝐬𝐭, Ｖｉｓａ, ⑧⑤⑤, 8️⃣. People read them as normal text, so code must too. */
const STYLED = /[\uff01-\uff5e\u2460-\u2473\u24b6-\u24ea\u{1d400}-\u{1d7ff}\u{1fbf0}-\u{1fbf9}]/gu;
const DISC = /[\u2776-\u2793]/g; // ❶ ➀ ➊
const unstyle = (s) => s.replace(/(\d)\ufe0f?\u20e3/g, '$1').replace(STYLED, (c) => c.normalize('NFKC')).replace(DISC, (c) => String(((c.charCodeAt(0) - 0x2776) % 10) + 1));

/**
 * Removes characters a person can't see and swaps look-alike letters inside Latin words.
 * Joiners used by Hindi, Bengali and Tamil (U+200C, U+200D) are kept.
 */
export function cleanText(input) {
  let invisible = 0;
  let swapped = 0;
  const seen = String(input ?? '').normalize('NFC').replace(INVISIBLE, () => { invisible++; return ''; });
  const text = unstyle(seen).replace(/[\p{L}\p{N}]+/gu, (w) => (/[A-Za-z]/.test(w) && /[\u0370-\u04ff]/.test(w) ? w.replace(/[\u0370-\u04ff]/g, (c) => { if (!LOOKALIKE[c]) return c; swapped++; return LOOKALIKE[c]; }) : w));
  return { text, invisible, swapped };
}

/** Licence numbers without spaces, dots or slashes. "RL-0345" and "rl 345" both become RL345. */
export function licenceKey(licence) {
  const s = asciiDigits(licence).toUpperCase().replace(/[^A-Z0-9/]+/g, '');
  // Philippine numbers end in a type letter that offers often leave out: DMW-661-LB-10162025-R.
  // Ads often write "DMW License No. 661-LB-10162025-R", without the office's letters in the number itself.
  const ph = /^(DMW|POEA|)0*(\d+?)([LS]B)(\d{6,8})/.exec(s);
  if (ph) return ph.slice(1).join('');
  const m = /^([A-Z]*)0*(\d+)((?:\/\d+)*)$/.exec(s);
  if (!m) return s.replace(/\//g, '');
  return m[1] + m[2] + m[3];
}

/** Nepal writes the same licence as 821/066/67 on its list and 821/066/067 in ads: a running number, then two year ends. */
export function sameLicence(a, b) {
  const parts = (l) => { const p = asciiDigits(l).trim().replace(/\|/g, '/').match(/^0*(\d+)(?:\/(\d{2,3})\/?(\d{2,3}))?$/); return p && { no: p[1], years: p[2] ? [p[2], p[3]].map((y) => y.slice(-2)).join('/') : null }; };
  const x = parts(a); const y = parts(b);
  if (!x || !y) return licenceKey(a) === licenceKey(b);
  return x.no === y.no && (!x.years || !y.years || x.years === y.years); // the running number is never used twice, so an ad may give it alone
}

/** The last 8 digits of a phone number, enough to compare numbers with and without a country code. */
export function phoneKey(phone) {
  const d = asciiDigits(phone).replace(/\D+/g, '');
  return d.length >= 7 ? d.slice(-8) : null;
}

/** A list cell may hold several numbers: "4000027, 4411382" or "01-5524006/5527196". */
export function phoneKeys(cell) {
  return [...new Set(String(cell ?? '').split(/[,;/]|\bor\b/).map(phoneKey).filter(Boolean))];
}

/** Two phone keys agree when one ends with the other. Lists often drop the area code. */
export function samePhone(a, b) {
  if (!a || !b) return false;
  const n = Math.min(a.length, b.length);
  return n >= 7 && a.slice(-n) === b.slice(-n);
}

/** Levenshtein similarity from 0 to 1. Only ever used to ask "did you mean", never to match. */
export function similarity(a, b) {
  if (!a || !b) return 0;
  if (Math.min(a.length, b.length) / Math.max(a.length, b.length) < 0.7) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/** Collapses white space so a quote can be looked for in the offer it came from. */
export function squash(s) {
  return asciiDigits(String(s ?? '').normalize('NFKC')).toLowerCase().replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, ' ').trim();
}
