// Opens the page a person linked to and takes out the words they would see on it. What comes back is treated exactly like pasted text.
import { MAX_FILE, TYPES } from './files.js';

const MAX_PAGE = 1.5 * 1024 * 1024;
const MAX_WORDS = 12000;
const HOPS = 4;
const WAIT_MS = 9000;

export const NO_LINK = {
  bad: 'That doesn’t look like a web link. Copy the whole address, starting with https://',
  closed: 'That site didn’t let us open the page. Paste the words from it, or add a screenshot.',
  signin: 'That page can only be seen after signing in. Paste the words from it, or add a screenshot.',
  gone: 'That page is gone. If you still have the offer, paste the words or add a screenshot.',
  empty: 'We opened the page but found no job offer in its text. Paste the words from it, or add a screenshot.',
  big: 'That page is too big for us to read. Paste the words from it, or add a screenshot.',
};
const no = (why) => ({ error: NO_LINK[why], why });

/** A public web address and nothing else: no bare numbers, no inside names, no ports, no passwords. Null when it isn't one. */
export function webLink(input, own) {
  const s = String(input ?? '').trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  let u;
  try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[\w.-]+\.[a-z]{2,}:\d/i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/\.$/, '');
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
  if (!/^(?:[a-z\d_-]+\.)+(?:[a-z]{2,}|xn--[a-z\d-]+)$/.test(host)) return null; // also refuses every way of writing an IP address
  if (/(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|test|invalid|onion|arpa)$/.test(host) || host === own) return null;
  u.hash = '';
  return u;
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', middot: '·', euro: '€', pound: '£', yen: '¥', copy: '©', reg: '®', trade: '™' };
const plain = (s) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (m, d, x, n) => {
  if (n) return ENTITY[n.toLowerCase()] ?? m;
  const c = d ? Number(d) : parseInt(x, 16);
  return c > 8 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : ' ';
});
/** Lower-cases A to Z only, so every position still lines up with the original. */
const lower = (s) => s.replace(/[A-Z]+/g, (x) => x.toLowerCase());
const tidy = (s) => s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
/** The site's own line about cookies. A line with a number in it stays, since a price or a phone number could be there. */
const notCookies = (s) => s.split('\n').filter((l) => l.length > 600 || /\d/.test(l) || !(/^cookies? (?:policy|settings|preferences|notice)$/i.test(l) || (/\bcookies?\b/i.test(l) && /\b(?:accept|consent|analytics|browser|experience)\b/i.test(l)))).join('\n');

const RAW = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object', 'textarea', 'title', 'select', 'button']);
const SIDE = new Set(['nav', 'footer', 'aside', 'header', 'dialog']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track', 'param']);
const INLINE = new Set(['a', 'span', 'b', 'strong', 'i', 'em', 'u', 'small', 'font', 'mark', 'sub', 'sup', 'abbr', 'time', 'code', 'label', 'bdi', 'wbr']);
const HIDDEN = /\s(?:hidden(?=[\s=>/]|$)|style\s*=\s*(?:"[^"]*|'[^']*)(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d]*[1-9])|opacity\s*:\s*0(?![.\d]*[1-9])))/i;
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? plain(m[1] ?? m[2] ?? m[3] ?? '') : ''; };
/** The other jobs a site lists beside this one. Their countries and prices aren't this offer's. */
const OTHERS = /\b(?:related|similar|recommended|suggested|more)[-_ ]?(?:jobs?|posts?|vacanc|listing|article|opening)|cookie|breadcrumb/i;
/** Ways to reach the recruiter that sit behind a button and not in the words. */
function reach(href) {
  let m = /^(?:https?:\/\/)?(?:wa\.me\/|(?:api|web)\.whatsapp\.com\/send\/?\?(?:[^#]*&)?phone=)(?:\+|%2b)?(\d{7,15})/i.exec(href);
  if (m) return `WhatsApp +${m[1]}`;
  m = /^tel:([+\d][\d\s().-]{5,20})/i.exec(decode(href));
  if (m) return `Phone ${m[1].trim()}`;
  m = /^mailto:([^?\s]{1,80}@[^?\s]{3,80})/i.exec(decode(href));
  if (m) return m[1];
  m = /^(?:https?:\/\/)?(t\.me\/[\w+/-]{3,60})/i.exec(href);
  return m ? m[1] : '';
}
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Walks the page once, start to end. Leaves out code, menus, and anything a visitor can't see. */
export function seenText(html, { sides = false } = {}) {
  const low = lower(html);
  const out = [];
  const doors = new Set();
  const never = new Set(); // tags with no closing tag left on the page, so we don't search for one again
  let at = 0;
  let skip = null; // { tag, depth }
  let main = 0;
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    if (lt < 0) { if (!skip) out.push(html.slice(at)); break; }
    if (lt > at && !skip) out.push(html.slice(at, lt));
    if (low.startsWith('<!--', lt)) { const e = low.indexOf('-->', lt + 4); if (e < 0) break; at = e + 3; continue; }
    const m = /^<(\/?)([a-z][a-z\d-]*)/.exec(low.slice(lt, lt + 40));
    if (!m) { const e = /^<[!?/]/.test(low.slice(lt, lt + 2)) ? low.indexOf('>', lt) : lt; if (e < 0) break; if (e === lt && !skip) out.push('<'); at = e + 1; continue; }
    const [, shut, name] = m;
    const end = tagEnd(html, lt + m[0].length);
    if (end < 0) break;
    const tag = html.slice(lt, Math.min(end, lt + 3000)) + (html[end - 1] === '/' && end - lt > 3000 ? '/' : '');
    at = end + 1;
    if (RAW.has(name) && !shut && !tag.endsWith('/') && !never.has(name)) { const e = low.indexOf(`</${name}`, at); if (e < 0) { never.add(name); if (name === 'script' || name === 'style') break; continue; } const g = low.indexOf('>', e); if (g < 0) break; at = g + 1; if (!skip) out.push(' '); continue; }
    if (skip) { if (name === skip.tag && !tag.endsWith('/')) { skip.depth += shut ? -1 : 1; if (!skip.depth) skip = null; } continue; }
    if (name === 'main' || name === 'article') main += shut ? -1 : 1;
    if (!shut && !VOID.has(name) && !tag.endsWith('/') && (HIDDEN.test(tag) || (!sides && ((SIDE.has(name) && !(name === 'header' && main > 0)) || (tag.length < 600 && OTHERS.test(`${attr(tag, 'class')} ${attr(tag, 'id')}`)))))) { skip = { tag: name, depth: 1 }; continue; }
    if (name === 'a' && !shut) { const r = reach(attr(tag, 'href')); if (r) doors.add(r); }
    if (name === 'td' || name === 'th') out.push(' ');
    else if (name === 'li' && !shut) out.push('\n- ');
    else if (!INLINE.has(name)) out.push('\n');
  }
  const text = notCookies(tidy(plain(plain(out.join(''))))); // twice, because some sites escape their text twice
  const digits = text.replace(/\D/g, '');
  const more = [...doors].filter((d) => (/^(?:WhatsApp|Phone)/.test(d) ? !digits.includes(d.replace(/\D/g, '').slice(-9)) : !text.includes(d))).slice(0, 6);
  return tidy([text, ...more].join('\n'));
}
/** The ">" that closes a tag, skipping any inside quotes. */
function tagEnd(s, from) {
  let q = '';
  for (let i = from; i < s.length && i < from + 20000; i++) {
    const c = s[i];
    if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') return i;
  }
  return s.indexOf('>', from);
}

/** Job boards describe each job for search engines in a fixed form. Used only when the page has too few words of its own, because a visitor never sees it. */
export function jobCard(html) {
  const found = [];
  const walk = (x, d = 0) => { if (!x || typeof x !== 'object' || d > 6) return; if (Array.isArray(x)) { x.slice(0, 50).forEach((y) => walk(y, d + 1)); return; } if ([x['@type']].flat().includes('JobPosting')) found.push(x); else if (x['@graph']) walk(x['@graph'], d + 1); };
  const low = lower(html);
  for (let at = low.indexOf('application/ld+json'), n = 0; at >= 0 && n < 20; at = low.indexOf('application/ld+json', at + 10), n++) {
    const a = low.indexOf('>', at); const b = low.indexOf('</script', a);
    if (a < 0 || b < 0) break;
    try { walk(JSON.parse(html.slice(a + 1, b))); } catch { /* not ours to fix */ }
  }
  if (found.length !== 1) return '';
  const j = found[0];
  const s = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
  const places = [j.jobLocation].flat().map((p) => { const a = p?.address; return typeof a === 'string' ? a : [a?.addressLocality, a?.addressRegion, s(a?.addressCountry) || s(a?.addressCountry?.name)].map(s).filter(Boolean).join(', '); }).filter(Boolean).slice(0, 4);
  const v = j.baseSalary?.value;
  const pay = j.baseSalary ? [s(j.baseSalary.currency), [s(v?.minValue), s(v?.maxValue)].filter(Boolean).join(' - ') || s(v?.value) || s(v), s(v?.unitText).toLowerCase() && `a ${s(v.unitText).toLowerCase()}`].filter(Boolean).join(' ') : '';
  return tidy([s(j.title), s(j.hiringOrganization?.name ?? j.hiringOrganization) && `Company: ${s(j.hiringOrganization?.name ?? j.hiringOrganization)}`, places.length && `Place: ${places.join('; ')}`, pay && `Pay: ${pay}`, seenText(plain(s(j.description)), { sides: true })].filter(Boolean).join('\n'));
}

const meta = (html, name) => { const m = new RegExp(`<meta\\s[^>]{0,400}?(?:property|name)\\s*=\\s*["']${name}["'][^>]{0,3000}>`, 'i').exec(html.slice(0, 400000)); return m ? tidy(attr(m[0], 'content')) : ''; };
const WALL = /^(?:just a moment|attention required|access denied|are you (?:a )?(?:human|robot)|security check|verify(?:ing)? (?:that )?you are|robot check|pardon our interruption)/i;
const SIGNIN = /\/(?:log[-_]?in|sign[-_]?in|authwall|checkpoint|accounts?\/login|uas)(?:[/?.]|$)/i;

/** @returns {{text:string}|{error:string, why:string}} */
export function pageWords(html, url = 'https://x.example/') {
  const title = tidy(plain(/<title[^>]*>([^<]{0,400})/i.exec(html.slice(0, 400000))?.[1] ?? ''));
  if (WALL.test(title)) return no('closed');
  let text = seenText(html);
  if (text.length < 200) { const all = seenText(html, { sides: true }); if (all.length > text.length * 1.5) text = all; }
  const signin = SIGNIN.test(new URL(url).pathname) || /^(?:log ?in|sign ?in)\b/i.test(title);
  if (signin || text.length < 200) {
    const card = jobCard(html);
    const about = meta(html, 'og:description') || meta(html, 'description');
    const better = card.length >= 60 ? card : about.length >= 60 && !signin ? [meta(html, 'og:title'), about].filter(Boolean).join('\n') : '';
    if (better) text = text && !signin && !better.includes(text) ? `${better}\n\n${text}` : better;
    else if (signin) return no('signin');
    else if (text.length < 60) return no('empty');
  }
  return { text: text.slice(0, MAX_WORDS) };
}

async function body(res, max) {
  if (Number(res.headers.get('content-length') ?? 0) > max) { await res.body?.cancel(); return null; }
  const parts = []; let size = 0;
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
function letters(bytes, type) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const set = /charset\s*=\s*["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]{0,200}charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try { return new TextDecoder(set).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

/** One page, opened once, with no cookies and no sign-in. Every step of a redirect is checked again. */
export async function openLink(input, { own, get = fetch } = {}) {
  let url = webLink(input, own);
  if (!url) return no('bad');
  const signal = AbortSignal.timeout(WAIT_MS);
  try {
    for (let hop = 0; hop <= HOPS; hop++) {
      const res = await get(url.href, { redirect: 'manual', signal, headers: { accept: 'text/html,application/pdf,image/*;q=0.8,text/plain;q=0.8', 'accept-language': 'en;q=0.8,*;q=0.5', 'user-agent': 'Mozilla/5.0 (compatible; BeforeYouBoard/1.0; opens one page when a person asks)' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        await res.body?.cancel();
        let to; try { to = new URL(res.headers.get('location'), url).href; } catch { return no('closed'); }
        url = webLink(to, own);
        if (!url) return no('closed');
        continue;
      }
      if (res.status === 404 || res.status === 410) { await res.body?.cancel(); return no('gone'); }
      if (res.status === 401) { await res.body?.cancel(); return no('signin'); }
      if (!res.ok) { await res.body?.cancel(); return no('closed'); }
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      const kind = type.split(';')[0].trim();
      const site = url.hostname.replace(/^www\./, '');
      if (TYPES.includes(kind)) { const bytes = await body(res, MAX_FILE); return bytes ? { site, type: kind, bytes } : no('big'); }
      if (!/^(?:text\/(?:html|plain)|application\/xhtml\+xml)$/.test(kind)) { await res.body?.cancel(); return no('empty'); }
      const bytes = await body(res, MAX_PAGE);
      if (!bytes) return no('big');
      const words = letters(bytes, type);
      const got = kind === 'text/plain' ? (words.trim().length < 60 ? no('empty') : { text: tidy(words).slice(0, MAX_WORDS) }) : pageWords(words, url.href);
      return got.error ? got : { site, text: got.text };
    }
    return no('closed');
  } catch (e) { return no('closed'); }
}
