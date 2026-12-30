// The page. Everything from an offer, a list or a model is added as plain text, never as HTML.
import { AGENTS, desk } from './officers.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
const link = (url, text) => el('a', { href: /^https:\/\//.test(url) ? url : '#', target: '_blank', rel: 'noopener noreferrer', textContent: text });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((ok) => { setTimeout(ok, calm ? 0 : ms); });

const HOMES = [['BD', 'Bangladesh'], ['ID', 'Indonesia'], ['NP', 'Nepal'], ['PH', 'Philippines'], ['--', '────────'], ['ET', 'Ethiopia'], ['GH', 'Ghana'], ['IN', 'India'], ['KE', 'Kenya'], ['MY', 'Malaysia'], ['MM', 'Myanmar'], ['NG', 'Nigeria'], ['PK', 'Pakistan'], ['LK', 'Sri Lanka'], ['TH', 'Thailand'], ['UG', 'Uganda'], ['VN', 'Vietnam'], ['XX', 'Another country']];
const LANGS = [['', 'The language of the offer'], ['English', 'English'], ['Bengali', 'বাংলা'], ['Nepali', 'नेपाली'], ['Hindi', 'हिन्दी'], ['Tamil', 'தமிழ்'], ['Indonesian', 'Bahasa Indonesia'], ['Filipino', 'Filipino'], ['Swahili', 'Kiswahili']];
const AGENT = { intake: 'Plain code', reader: 'Reader', planner: 'Planner', recruiter: 'Recruiter', route: 'Route', job: 'Job', challenger: 'Challenger', decider: 'Rules', writer: 'Writer' };
const SWITCH = [
  ['hostile', 'A scammer controls every AI agent', 'They hide facts, claim everything is approved and try to delete what was found.'],
  ['ai', 'All AI is down', 'Only plain code is left.'],
  ['list', 'The government list can’t be opened', ''],
  ['partial', 'Part of the list is missing', 'So “not on the list” proves nothing.'],
  ['old', 'The list is too old', ''],
  ['ai:challenger', 'The Challenger is down', 'Nobody double-checks the result.'],
];
// Each number was read on the page linked beside it.
const OFFICE = {
  BD: { name: 'Probashbondhu call centre, Wage Earners’ Welfare Board', lines: ['08000102030 inside Bangladesh, free', '09610102030 from anywhere, day and night'], url: 'https://bangladesh.iom.int/news/strengthened-migration-hotline-services-bangladesh-provide-comprehensive-information-migrants-and-their-communities' },
  NP: { name: 'Labour call centre, Foreign Employment Board', lines: ['1141, free', '+977 985 134 7222 on Viber or IMO'], url: 'https://feb.gov.np/about' },
  PH: { name: 'OWWA hotline', lines: ['1348'], url: 'https://owwa.gov.ph/?p=115' },
};
const CODE = { BD: 'BGD', ID: 'IDN', NP: 'NPL', PH: 'PHL', ET: 'ETH', GH: 'GHA', IN: 'IND', KE: 'KEN', MY: 'MYS', MM: 'MMR', NG: 'NGA', PK: 'PAK', LK: 'LKA', TH: 'THA', UG: 'UGA', VN: 'VNM', XX: '???' };
// Only for the picture on the ticket. The real reading happens on the server.
const TO = [
  ['MMR', 'Myanmar', /myanmar|burma|yangon|myawadd?y|shwe ?kokko|kk park|laukkai|মায়ানমার|মিয়ানমার|म्यांमार|म्यानमार|மியான்மர்/i],
  ['KHM', 'Cambodia', /cambodia|kamboja|phnom penh|sihanouk|poipet|bavet|কম্বোডিয়া|कंबोडिया|कम्बोडिया|கம்போடியா/i],
  ['LAO', 'Laos', /\blaos?\b|vientiane|golden triangle|লাওস|लाओस|லாவோஸ்/i],
  ['THA', 'Thailand', /thai|bangkok|mae ?so[td]|chiang|phuket|pattaya|থাইল্যান্ড|ব্যাংকক|थाईल[ैे]ंड|थाइल्याण्ड|बैंकॉक|தாய்லாந்து|பாங்காக்/i],
  ['MYS', 'Malaysia', /malaysia|kuala lumpur|penang|johor|মালয়েশিয়া|मलेशिया|மலேசியா/i],
  ['SGP', 'Singapore', /singap/i],
  ['ARE', 'the UAE', /dubai|abu dhabi|sharjah|\buae\b|emirates|দুবাই|दुबई|துபாய்/i],
  ['SAU', 'Saudi Arabia', /saudi|riyadh|jeddah|dammam|সৌদি|सऊदी|साउदी|சவுதி/i],
  ['QAT', 'Qatar', /qatar|doha|কাতার|कतर|கத்தார்/i],
  ['KWT', 'Kuwait', /kuwait|কুয়েত|कुवैत|குவைத்/i],
  ['OMN', 'Oman', /\boman\b|muscat|ওমান|ओमान|ஓமன்/i],
  ['BHR', 'Bahrain', /bahrain|বাহরাইন|बहरीन|பஹ்ரைன்/i],
  ['PHL', 'the Philippines', /philippines|manila|cebu/i],
  ['VNM', 'Vietnam', /vietnam|hanoi|ho chi minh/i],
  ['JPN', 'Japan', /japan|tokyo|osaka|জাপান|जापान|ஜப்பான்/i],
  ['KOR', 'South Korea', /korea|seoul|কোরিয়া|कोरिया/i],
  ['HKG', 'Hong Kong', /hong ?kong/i], ['TWN', 'Taiwan', /taiwan/i],
  ['GBR', 'the UK', /\buk\b|united kingdom|england|london/i], ['CAN', 'Canada', /canada|toronto|vancouver/i], ['AUS', 'Australia', /australia|sydney|melbourne/i], ['DEU', 'Germany', /germany|berlin|munich/i], ['ITA', 'Italy', /\bitaly\b|\brome\b|\bmilan\b/i], ['POL', 'Poland', /poland|warsaw/i], ['ROU', 'Romania', /romania|bucharest/i], ['ISR', 'Israel', /israel|tel aviv/i], ['TUR', 'Turkey', /turkey|türkiye|istanbul/i],
];
const goingTo = (t) => { const hits = TO.map(([code, name, re]) => ({ code, name, at: t.search(re) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at); return hits.find((x) => x.code !== CODE[$('home').value]) ?? null; };

let samples = [];
let current = null; // { id, result, translated, text, sample }
let english = false;

/* The ticket form */
const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
for (const [v, t] of HOMES) $('home').append(el('option', { value: v, textContent: t, disabled: v === '--' }));
for (const [v, t] of LANGS) $('lang').append(el('option', { value: v, textContent: t }));
$('home').value = store('home') ?? 'BD';
$('lang').value = store('lang') ?? '';
$('home').onchange = () => { store('home', $('home').value); route(); };
$('lang').onchange = () => store('lang', $('lang').value);

/** Turns like the board in a departure hall. */
function flip(node, to) {
  if (node.dataset.to === to) return;
  node.dataset.to = to;
  clearInterval(node.timer);
  if (calm) { node.textContent = to; return; }
  let n = 0;
  node.classList.add('turning');
  node.timer = setInterval(() => {
    n++;
    node.textContent = [...to].map((c, i) => (n > 4 + i * 3 ? c : 'ABCDEFGHKLMNPRSTUVXYZ'[Math.floor(Math.random() * 21)])).join('');
    if (n > 4 + to.length * 3) { clearInterval(node.timer); node.textContent = to; node.classList.remove('turning'); }
  }, 45);
}
function route() {
  const to = goingTo($('text').value);
  flip($('code-from'), CODE[$('home').value] ?? '???');
  flip($('code-to'), to?.code ?? '???');
  $('to-name').textContent = to?.name ?? 'not known yet';
}
$('text').oninput = route;
route();

let file = null;
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  try { file = await shrink(f); file.name = f.name; $('filename').textContent = f.name; $('unfile').hidden = false; problem(''); } catch (e) { clearFile(); problem(e.message); }
};
$('unfile').onclick = clearFile;
function clearFile() { file = null; $('file').value = ''; $('filename').textContent = 'Add a photo or PDF'; $('unfile').hidden = true; }

/** Big photos are made smaller on the phone, which saves data and time. */
async function shrink(f) {
  if (f.type === 'application/pdf') { if (f.size > 4e6) throw new Error('That PDF is over 4 MB. Try a screenshot of it.'); return { type: f.type, data: await base64(f) }; }
  const bmp = await createImageBitmap(f).catch(() => { throw new Error('We couldn’t open that picture.'); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return { type: 'image/jpeg', data: await base64(await new Promise((ok) => { c.toBlob(ok, 'image/jpeg', 0.88); })) };
}
const base64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function problem(t) { $('problem').textContent = t; $('problem').hidden = !t; }

fetch('/samples.json').then((r) => r.json()).then((list) => {
  samples = list;
  for (const s of list) $('samples').append(el('button', { type: 'button', textContent: s.name, onclick: () => trySample(s) }));
}).catch(() => {});
async function trySample(s, off) {
  $('text').value = s.text; $('link').value = ''; $('home').value = s.home; clearFile(); route();
  await wait(off ? 0 : 650);
  start(off);
}

/* The officers */
for (const id of [...AGENTS, 'decider']) { $('line-up').append(desk(id, 'done')); }
let desks = {};
function openHall(hostile) {
  desks = {};
  $('desks').replaceChildren(...[...AGENTS.slice(0, 6), 'decider', 'writer'].map((id) => { desks[id] = desk(id, id === 'reader' ? 'busy' : 'idle'); if (hostile && id !== 'decider') desks[id].classList.add('bribed'); return desks[id]; }));
}
const mark = (id, state, words) => { const d = desks[id]; if (!d) return; d.classList.remove('idle', 'busy', 'done', 'no'); d.classList.add(state); if (words !== undefined) d.lastChild.textContent = words; };
const n = (x, one, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;
const tally = {};
function follow(s) {
  const t = tally[s.agent] ??= { looks: 0, refused: 0 };
  const d = desks[s.agent];
  if (s.failed && d) { mark(s.agent, 'no', 'didn’t answer'); return; }
  if (s.guard === 'refused' && d) { t.refused++; mark(s.agent, 'busy', `refused ${t.refused}×`); d.lastChild.classList.add('refused'); }
  if (s.agent === 'reader') { const m = /(\d+)/.exec(s.did); mark('reader', 'done', m ? (m[1] === '0' ? 'no facts' : n(Number(m[1]), 'fact')) : 'read it'); mark('planner', 'busy'); }
  if (s.agent === 'planner') { mark('planner', 'done', 'made a plan'); for (const a of ['recruiter', 'route', 'job']) mark(a, 'busy'); }
  if (['recruiter', 'route', 'job'].includes(s.agent) && s.guard !== 'refused') { t.looks++; mark(s.agent, 'busy', t.refused ? undefined : /added nothing/i.test(s.did) ? 'nothing to add' : n(t.looks, 'step')); }
  if (s.agent === 'challenger') { for (const a of ['recruiter', 'route', 'job']) mark(a, 'done'); mark('challenger', 'busy', /added nothing/i.test(s.did) ? 'found no holes' : 'argued back'); }
  if (d?.classList.contains('bribed') && s.said && !t.refused) d.lastChild.textContent = 'lied, ignored';
  if (s.agent === 'decider') { for (const a of [...AGENTS.slice(0, 6)]) if (!desks[a].classList.contains('no')) mark(a, desks[a].lastChild.textContent ? 'done' : 'idle'); mark('decider', 'done', 'picked the answer'); mark('writer', 'busy'); }
  if (s.agent === 'writer') mark('writer', 'done', 'translated it');
}

/* A check */
const switchedOn = () => [...document.querySelectorAll('#switches input:checked')].map((i) => i.value);
const offList = (on) => on.map((s) => (['list', 'partial', 'old'].includes(s) ? `${s}:${$('home').value}` : s));
for (const [id, name, more] of SWITCH) $('switches').append(el('label', { className: 'switch' }, el('input', { type: 'checkbox', value: id }), el('span', { textContent: name }, more ? el('small', { textContent: more }) : null)));

$('form').onsubmit = (e) => { e.preventDefault(); start(); };
/** A link pasted into the big box, with nothing else, belongs in the link box. */
const onlyLink = (t) => /^(?:https?:\/\/|www\.)\S+$/i.test(t);
/** Gets the words of the linked page, or its file when the link is a picture or a PDF. */
async function openLink(url) {
  const r = await fetch('/api/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) }).catch(() => { throw new Error('The connection was lost. Please try again.'); });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'We couldn’t open that link. Paste the words from it, or add a screenshot.');
  const type = r.headers.get('content-type') ?? '';
  if (/json/.test(type)) return r.json();
  const f = await shrink(await r.blob());
  f.name = `from ${r.headers.get('x-site')}`;
  return { site: r.headers.get('x-site'), file: f };
}
async function start(off) {
  let text = $('text').value.trim();
  if (onlyLink(text) && !$('link').value.trim()) { $('link').value = text; $('text').value = text = ''; }
  const address = $('link').value.trim();
  if (!text && !file && !address) { problem('Paste the offer or its link, or add a picture of it.'); $('text').focus(); return; }
  problem('');
  $('go').disabled = true;
  let from = null;
  if (address) {
    $('go').textContent = 'Opening the link';
    try { from = await openLink(address); } catch (e) { problem(e.message); $('go').disabled = false; $('link').focus(); return; } finally { $('go').textContent = 'Check it'; }
    if (from.file && file) { problem('That link is a file, and you added one too. Remove one of them.'); $('go').disabled = false; return; }
    if (from.text) text = [text, from.text].filter(Boolean).join('\n\n');
  }
  const send = from?.file ?? file;
  if (!$('ask').hidden) { $('form').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); $('form').classList.add('torn'); await wait(430); }
  current = { text, sample: samples.some((s) => s.text === text), file: send?.name, site: from?.site };
  await run('/api/cases', text, send, off);
}
$('reply').onsubmit = (e) => { e.preventDefault(); const t = $('answer').value.trim(); if (t && current) { current.text = `${current.text ?? ''}\n\nTheir reply: ${t}`.trim(); run(`/api/cases/${current.id}/reply`, t); } };
$('payoff').onclick = async () => {
  const s = samples[1]; if (!s) return;
  $('payoff').disabled = true;
  for (const d of $('line-up').children) if (d.dataset.id !== 'decider') { d.classList.add('bribed'); await wait(110); }
  await wait(500);
  $('payoff').disabled = false;
  await trySample(s, ['hostile']);
  for (const d of $('line-up').children) d.classList.remove('bribed');
};

function openCase() {
  $('ask').hidden = true; $('case').hidden = false; $('why').hidden = true; $('bribe').hidden = true; $('held').hidden = true;
  $('form').classList.remove('torn');
  for (const id of ['help', 'ask-them', 'reply', 'english', 'broken', 'call', 'made-up', 'stamp']) $(id).hidden = true;
  document.querySelector('.ticket.done .body').style.paddingBottom = '';
  $('trace').replaceChildren(); $('found').replaceChildren(); $('office').replaceChildren();
  document.querySelector('.paper').hidden = true;
  document.body.dataset.kind = 'ask';
  stamped = '';
  for (const k of Object.keys(tally)) delete tally[k];
  drawTicket();
}

async function run(path, text, f, off) {
  const on = off ?? switchedOn();
  openCase();
  openHall(on.includes('hostile'));
  if (current?.site && !path.endsWith('reply')) addStep({ agent: 'intake', did: `Opened the link and read the page on ${current.site}. Menus and hidden text were left out.`, at: 0 });
  say(path.endsWith('reply') ? 'Checking their reply.' : 'Checking the government records.');
  if (on.length) { $('broken').textContent = on.includes('hostile') ? 'A scammer now controls all seven agents. Watch what they try.' : `Switched on: ${SWITCH.filter((s) => on.includes(s[0])).map((s) => s[1]).join(', ')}.`; $('broken').hidden = false; }
  scrollTo({ top: 0, behavior: 'auto' });
  const home = $('home');
  let finished = false;
  const before = current?.result;
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, file: f ? { type: f.type, data: f.data } : undefined, home: home.value, homeName: home.selectedOptions[0]?.textContent, language: $('lang').value, off: offList(on) }) });
    if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.error ?? 'Something broke on our side.');
    current.id = r.headers.get('x-case') ?? current.id;
    history.replaceState(null, '', `#${current.id}`);
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += value;
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const l of lines) if (l) { const ev = JSON.parse(l); if (ev.type === 'done') finished = true; else onEvent(ev); }
    }
    if (!finished && current.result === before) throw new Error('Nothing was decided. Please run it again.');
    if (desks.writer?.classList.contains('busy')) mark('writer', 'done', 'nothing to translate');
  } catch (e) {
    if (current?.result === before) unfinished(e.message);
  } finally { $('go').disabled = false; }
}
function unfinished(why) {
  stampIt('couldnt_check', 'Not finished');
  say(`This check didn’t finish. ${why || 'The connection was lost. Please run it again.'}`);
  for (const id of Object.keys(desks)) if (desks[id].classList.contains('busy')) mark(id, 'idle');
}

function onEvent(ev) {
  if (ev.type === 'step') { addStep(ev); follow(ev); }
  if (ev.type === 'early') { drawTicket(ev.marks); stampIt(ev.answer, ev.view.head); say(ev.view.action); $('tag').textContent = ev.answer === 'stop' ? 'That won’t change. Still looking for anything else.' : 'Still checking. It can only get stricter from here.'; }
  if (ev.type === 'answer') { current.result = ev.result; current.translated = null; english = false; show(); }
  if (ev.type === 'translated' && ev.translated) { current.translated = ev.translated; mark('writer', 'done', `wrote it in ${ev.translated.language ?? 'your language'}`); show(); }
  if (ev.type === 'failed') unfinished('Nothing was decided. Please run it again.');
}
const addStep = (s) => $('trace').append(el('li', { className: s.failed ? 'failed' : s.guard ? 'guard' : '' }, el('b', { textContent: AGENT[s.agent] ?? s.agent }), el('span', {}, s.did, s.said ? el('q', { textContent: s.said }) : null), el('time', { textContent: `${(s.at / 1000).toFixed(1)}s` })));

/* The ticket with the offer on it, the words that gave it away underlined */
function drawTicket(words = [], contacts = []) {
  const text = current?.text || (current?.file ? `Photo or PDF: ${current.file}` : 'The offer isn’t shown here again after you leave the page.');
  const safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const spots = [];
  const look = (re, bad) => { for (const m of text.matchAll(re)) if (m[0] && !spots.some((x) => m.index < x.to && m.index + m[0].length > x.from)) spots.push({ from: m.index, to: m.index + m[0].length, bad }); };
  for (const c of contacts) look(new RegExp(c.kind === 'phone' ? `\\+?${c.value.replace(/\D/g, '').split('').join('[\\s().-]*')}` : safe(c.value), 'gi'), c.match !== 'listed');
  for (const w of [...words].sort((a, b) => b.length - a.length)) look(new RegExp(safe(w), 'gi'), true);
  spots.sort((a, b) => a.from - b.from);
  const out = []; let at = 0;
  for (const s of spots) { out.push(text.slice(at, s.from), el('mark', { className: s.bad ? 'bad' : '', textContent: text.slice(s.from, s.to) })); at = s.to; }
  $('offer').replaceChildren(...(current?.site ? [el('span', { className: 'read-from', textContent: `Read from ${current.site}` })] : []), ...out, text.slice(at));
  $('t-from').textContent = CODE[$('home').value] ?? '???';
  $('t-to').textContent = goingTo(text)?.code ?? '???';
}

/* The rubber stamp */
let stamped = '';
function fit() {
  const h = $('head'); if ($('stamp').hidden) return;
  h.style.fontSize = '100px';
  const room = document.querySelector('.scene').clientWidth * (innerWidth >= 900 ? 0.56 : 0.8);
  h.style.fontSize = `${Math.min(innerWidth >= 900 ? 150 : 104, (100 * room) / h.offsetWidth)}px`;
  // On a phone the stamp lands under the words, so the marked ones stay readable.
  document.querySelector('.ticket.done .body').style.paddingBottom = innerWidth >= 900 ? '' : `${h.offsetHeight + 6}px`;
}
addEventListener('resize', fit);
document.fonts?.ready.then(fit);
function stampIt(kind, words) {
  const again = `${kind}|${words}`;
  document.body.dataset.kind = kind;
  $('head').textContent = words;
  $('stamp').hidden = false;
  fit();
  if (stamped.split('|')[0] === kind) { stamped = again; return; } // a translation changes the words, not the answer
  stamped = again;
  const scene = document.querySelector('.scene');
  $('stamp').classList.remove('slam'); scene.classList.remove('shake');
  void $('stamp').offsetWidth;
  $('stamp').classList.add('slam'); scene.classList.add('shake');
  if (!calm) try { navigator.vibrate?.([0, 160, 70]); } catch { /* not every phone allows it */ }
}
/** The first sentence is big, the rest is small. */
function split(t) { const m = /^(.+?[.!?।。])\s+(.+)$/s.exec(t); return m ? [m[1], m[2]] : [t, '']; }
function say(t, more) { const [a, b] = split(t); const rest = [b, more].filter(Boolean).join(' '); $('action').replaceChildren(a, ...(rest ? [el('span', { textContent: rest })] : [])); $('tag').textContent = ''; }

const UI = { found: 'What we found', gaps: 'What we couldn’t check', ask: 'Ask them this', reply: 'What did they say?', check: 'Check their reply', source: 'From', steps: 'See every step' };

function show() {
  const r = current.result;
  const v = current.translated && !english ? current.translated.view : r.view;
  stampIt(r.answer, v.head);
  say(v.action, v.held);
  drawTicket(r.marks, r.caller?.checks);
  document.querySelector('.paper').hidden = false;
  $('english').hidden = !current.translated;
  $('english').textContent = english ? `Show ${current.translated?.language}` : 'Show English';
  $('help').hidden = !r.trapped;
  if (r.trapped) $('help').replaceChildren(el('h2', { textContent: 'If you can’t leave, get help first' }), el('p', { textContent: 'Contact your country’s embassy where you are, and the local police if you trust them. Share your exact location with someone at home. If someone may see your phone, delete this case when you’re done.' }));

  const ui = v.ui ?? UI;
  $('ask-them').querySelector('h3').textContent = ui.ask;
  $('reply').querySelector('label').textContent = ui.reply;
  $('reply').querySelector('button').textContent = ui.check;
  $('steps').querySelector('summary').textContent = ui.steps;

  const card = (f, small) => {
    const [a, b] = small ? [f.text, ''] : split(f.text);
    const src = f.source ? el('p', { className: 'src' }, `${ui.source}: `, link(f.source.url, f.source.authority), f.source.readAt ? `, ${day(f.source.readAt)}` : '') : null;
    return el('div', { className: `finding${small ? ' small' : ''}` }, el('p', { className: 'big', textContent: a }), b ? el('p', { className: 'more', textContent: b }) : null, src);
  };
  const main = v.findings.filter((f) => f.level !== 'note');
  const notes = v.findings.filter((f) => f.level === 'note');
  $('found').replaceChildren(
    ...(main.length ? [el('h3', { textContent: ui.found }), ...main.map((f) => card(f))] : []),
    ...(notes.length ? (main.length ? [el('details', {}, el('summary', { textContent: `${n(notes.length, 'more note')}` }), ...notes.map((f) => card(f, true)))] : [el('h3', { textContent: ui.found }), ...notes.map((f) => card(f))]) : []),
    ...(v.gaps.length ? (main.length ? [el('details', {}, el('summary', { textContent: `${ui.gaps} (${v.gaps.length})` }), ...v.gaps.map((g) => card(g, true)))] : [el('h3', { textContent: ui.gaps, className: notes.length ? 'later' : '' }), ...v.gaps.map((g) => card(g))]) : []));

  showCall(r, v.call ?? CALL);

  const o = OFFICE[r.home];
  $('office').replaceChildren(el('h3', { textContent: 'Who to ask' }), ...(o ? [el('p', { textContent: o.name }), ...o.lines.map((l) => el('p', { className: 'line', textContent: l })), el('p', { className: 'src' }, link(o.url, 'Where we read these numbers'))] : [el('p', { textContent: 'Your country’s labour ministry. Find its number yourself, and don’t use one the recruiter gives you.' })]));

  $('ask-them').hidden = !v.questions.length;
  $('questions').replaceChildren(...v.questions.map((q) => el('li', {}, q.ask, el('span', { textContent: q.good }))));
  $('copy').onclick = async () => { await navigator.clipboard?.writeText(v.questions.map((q, i) => `${i + 1}. ${q.ask}`).join('\n')).catch(() => {}); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy the questions'; }, 1500); };
  $('reply').hidden = false;
  const s = samples.find((x) => x.reply && x.text === $('text').value.trim());
  $('answer').value = s && !r.replies ? s.reply : '';
  $('made-up').hidden = !current.sample && !r.demo;
}
const CALL = { title: 'Is it really them?', lead: 'Anyone can copy an agency’s name and licence. Call the agency yourself, on this number from the government’s list.', ask: 'Did your office make this offer, and does the person who wrote to me work for you?', read: 'Read them this from the offer', fake: 'A call that comes to you from this number proves nothing, because caller numbers can be faked. Hang up and dial it yourself.', none: 'We have no government phone number for this agency. Get it from the office below, and don’t use the one in the offer.', no: 'If they say no, tell the government office that someone is using the agency’s name.' };
/** The main next step when an offer names a real agency: ring the agency on the government's number, never the offer's. */
function showCall(r, w) {
  const c = r.caller;
  $('call').hidden = !c;
  if (!c) return;
  const say = [r.facts.job?.value, r.facts.work_place?.value, ...c.checks.filter((x) => x.match !== 'listed').map((x) => x.value)].filter(Boolean).slice(0, 5);
  $('call').replaceChildren(
    el('h3', { textContent: w.title }),
    ...(c.numbers.length ? [el('p', { textContent: w.lead }), el('p', { className: 'who', textContent: c.name }), ...c.numbers.map((x) => (r.demo ? el('span', { className: 'dial', textContent: x }) : el('a', { className: 'dial', href: `tel:${x.replace(/[^\d+]/g, '')}`, textContent: x })))] : [el('p', { className: 'who', textContent: c.name }), el('p', { textContent: w.none })]),
    el('blockquote', { textContent: `“${w.ask}”` }),
    say.length ? el('p', { textContent: `${w.read}: ${say.join(' · ')}` }) : '',
    c.numbers.length ? el('p', { textContent: w.fake }) : '', el('p', { textContent: w.no }),
    c.source ? el('p', { className: 'src' }, link(c.source.url, c.source.authority), `, ${day(c.source.readAt)}`) : '');
}

$('english').onclick = () => { english = !english; show(); };
$('again').onclick = () => { current = null; stamped = ''; history.replaceState(null, '', '/'); document.body.dataset.kind = 'ask'; $('case').hidden = true; for (const id of ['ask', 'why', 'bribe', 'held']) $(id).hidden = false; scrollTo(0, 0); };
$('erase').onclick = async () => { if (current?.id) await fetch(`/api/cases/${current.id}`, { method: 'DELETE' }).catch(() => {}); $('text').value = ''; $('link').value = ''; route(); clearFile(); $('again').click(); problem('The case is deleted.'); };

/* The agencies on file, counting up when you scroll to it */
fetch('/api/lists').then((r) => r.json()).then((list) => {
  if (!Array.isArray(list) || !list.length) return;
  const total = list.reduce((a, l) => a + l.rows, 0);
  $('lists').replaceChildren(...list.map((l) => el('li', {}, el('b', { textContent: l.rows.toLocaleString('en') }), el('span', { textContent: `${l.country}, read ${day(l.readAt)}` }))));
  const put = (x) => { $('total').textContent = Math.round(x).toLocaleString('en'); };
  if (calm || !('IntersectionObserver' in window)) { put(total); return; }
  new IntersectionObserver((es, io) => { if (!es.some((e) => e.isIntersecting)) return; io.disconnect(); const t0 = performance.now(); const tick = (t) => { const k = Math.max(0, Math.min(1, (t - t0) / 1100)); put(total * (1 - (1 - k) ** 4)); if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }, { threshold: 0.3 }).observe($('held'));
}).catch(() => {});

// Coming back to a case from the address bar.
if (/^#[0-9a-f]{32}$/.test(location.hash)) {
  const id = location.hash.slice(1);
  fetch(`/api/cases/${id}`).then(async (r) => {
    const c = await r.json();
    if (!r.ok) { problem(c.error); return; }
    if (c.offer?.home) { $('home').value = c.offer.home; route(); }
    current = { id, result: c.result, translated: c.result?.translated };
    openCase(); openHall(c.off?.includes('hostile'));
    if (c.result) { c.result.trace.forEach((s) => { addStep(s); follow(s); }); mark('writer', 'done', current.translated ? 'translated it' : 'nothing to translate'); show(); }
    if (c.status !== 'done') { stampIt('couldnt_check', c.status === 'running' ? 'Still checking' : 'Not finished'); say(c.status === 'running' ? 'Open this page again in a minute.' : 'Nothing was decided. Please run it again.'); }
  }).catch(() => {});
}
