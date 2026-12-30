// Who really sent this? A name and a licence number can be copied by anyone, so they prove nothing.
// This file finds every way the offer asks to be reached or paid, and compares it with the government's record.
import { asciiDigits, phoneKey, samePhone } from './text.js';
import { findPhones } from './scan.js';

const WALLET = /(?:bkash|nagad|rocket|e-?sewa|khalti|gcash|maya|dana|ovo|gopay|m-?pesa|paytm|phonepe|g-?pay|google pay|upi|western union|bank account|account (?:no|number)|a\/c|বিকাশ|নগদ|রকেট|इसेवा|खल्ती|पेटीएम|यूपीआई|ஜிபே|rekening|(?:send|pay|transfer|deposit)[^.\n]{0,40}\bto\b)[^.\n\d+]{0,30}$/iu;

/** @returns {{kind:'phone'|'wallet'|'email'|'chat'|'link'|'account', value:string}[]} */
export function findContacts(text) {
  const t = asciiDigits(text);
  const out = [];
  const add = (kind, value) => { const v = value.replace(/[.,;:)\]]+$/, ''); if (v && !out.some((c) => c.value.toLowerCase() === v.toLowerCase())) out.push({ kind, value: v }); };
  for (const m of t.matchAll(/(?:wa\.me|api\.whatsapp\.com\/send\/?\?phone=)\/?\+?(\d{7,15})/gi)) add('phone', `+${m[1]}`);
  const rest = t.replace(/https?:\/\/\S+|(?:wa|t)\.me\/\S+/gi, ' ');
  for (const p of findPhones(rest)) {
    if (out.some((c) => c.kind === 'phone' && samePhone(phoneKey(c.value), phoneKey(p)))) continue;
    add(WALLET.test(rest.slice(Math.max(0, rest.indexOf(p) - 80), rest.indexOf(p))) ? 'wallet' : 'phone', p);
  }
  for (const m of t.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) add('email', m[0]);
  for (const m of t.matchAll(/(?<![\w.+-])[\w.-]{2,}@[a-z]{2,12}(?![\w.-]*\.\w)\b/gi)) add('account', m[0]); // a UPI name such as someone@bank
  for (const m of t.matchAll(/(?:t\.me|telegram\.me)\/\+?[\w-]+/gi)) add('chat', m[0]);
  for (const m of t.matchAll(/(?<![\w.@/])@[a-z_]\w{3,}/gi)) add('chat', m[0]);
  for (const m of t.matchAll(/(?:https?:\/\/|www\.)[^\s<>"']+/gi)) if (!/(?:wa\.me|t\.me|whatsapp\.com|telegram\.me)/i.test(m[0])) add('link', m[0]);
  return out.slice(0, 12);
}

/** Lists hold stand-ins too: 123 agencies on Bangladesh's list have "1234567890". Those are no number at all. */
const standIn = (n) => { const d = asciiDigits(n).replace(/\D/g, ''); return /^0*(?:1234567|9876543|7654321)/.test(d) || /^(\d)\1+$/.test(d.slice(-8)); };
/** The numbers on a list, as the government writes them, ready to be called. */
export const officialNumbers = (cell) => allNumbers(cell, false).slice(0, 4);
/** "5328 5330 to 40" is a row of lines and "local 21" is an extension. Every line in the row belongs to the agency. */
function lines(part, spread) {
  const m = /^(.*?)(\d+)\s*(?:to|-)\s*(\d{1,2})$/i.exec(part);
  const from = m && Number(m[2].slice(-m[3].length));
  if (!m || (m[1] + m[2]).replace(/\D/g, '').length < 7 || Number(m[3]) <= from) return [part.replace(/\s*\b(?:local|loc|ext)\b.*$/i, '')];
  const stem = m[1] + m[2].slice(0, -m[3].length);
  return Array.from({ length: spread ? Number(m[3]) - from + 1 : 1 }, (_, i) => stem + String(from + i).padStart(m[3].length, '0'));
}
const allNumbers = (cell, spread = true) => [...new Set(String(cell ?? '').split(/[,;/]|\bor\b/).flatMap((s) => lines(s.trim(), spread)).filter((s) => phoneKey(s) && !standIn(s)))];

const digits = (v) => asciiDigits(v).replace(/\D/g, '').replace(/^0+/, '');
/** One wrong digit, or two swapped. The kind of difference nobody notices on a phone screen. */
export function oneDigitOff(a, b) {
  const n = Math.min(digits(a).length, digits(b).length, 10);
  if (n < 7) return false;
  const x = digits(a).slice(-n);
  const y = digits(b).slice(-n);
  const diff = [...x].map((_, i) => i).filter((i) => x[i] !== y[i]);
  return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && x[diff[0]] === y[diff[1]] && x[diff[1]] === y[diff[0]]);
}

const CODE = { BD: '880', NP: '977', ID: '62', PH: '63' };
/** Written with another country's code, so it can't be the listed number, however its last digits read. */
const abroad = (v, country) => { const m = /^(?:\+|00)\s*(\d[\d\s().-]*)$/.exec(asciiDigits(v).trim()); return !!m && !!CODE[country] && !m[1].replace(/\D/g, '').startsWith(CODE[country]); };

const FREE_MAIL = /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|icloud|aol|proton|protonmail|mail|gmx|zoho|rocketmail)\./;
const mailHost = (m) => m.split('@')[1] ?? '';
/** Same address, or the same company domain as the listed address or website. A free mail domain proves nothing. */
function compareEmail(value, { email, website } = {}) {
  const listed = (String(email ?? '').toLowerCase().match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []);
  if (!listed.length) return 'unknown';
  const v = value.toLowerCase();
  if (listed.includes(v)) return 'listed';
  const site = /(?:https?:\/\/)?(?:www\.)?([\w-]+(?:\.[\w-]+)+)/.exec(String(website ?? '').toLowerCase())?.[1];
  const own = [...listed.map(mailHost), site].filter((h) => h && !FREE_MAIL.test(h));
  return own.includes(mailHost(v)) ? 'listed' : 'other';
}

/** Holds each contact in the offer against the government's record: listed, close or other. Emails only where the record has them. */
export function compareContacts(listCell, contacts, country, record) {
  const official = allNumbers(listCell);
  return contacts.map((c) => {
    if (c.kind === 'email' && record?.email) { const match = compareEmail(c.value, record); return { ...c, match: match === 'unknown' ? 'not_on_lists' : match }; }
    if (c.kind !== 'phone' && c.kind !== 'wallet') return { ...c, match: 'not_on_lists' };
    if (!official.length || !phoneKey(c.value)) return { ...c, match: 'unknown' };
    if (abroad(c.value, country)) return { ...c, match: 'other' };
    if (official.some((l) => samePhone(phoneKey(c.value), phoneKey(l)))) return { ...c, match: 'listed' };
    return { ...c, match: official.some((l) => oneDigitOff(c.value, l)) ? 'close' : 'other' };
  });
}
