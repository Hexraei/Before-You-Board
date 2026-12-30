// The page. Everything from an offer, a list or a model is added as plain text, never as HTML.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };

const HOMES = [['BD', 'Bangladesh'], ['ID', 'Indonesia'], ['NP', 'Nepal'], ['PH', 'Philippines'], ['--', '────────'], ['ET', 'Ethiopia'], ['GH', 'Ghana'], ['IN', 'India'], ['KE', 'Kenya'], ['MY', 'Malaysia'], ['MM', 'Myanmar'], ['NG', 'Nigeria'], ['PK', 'Pakistan'], ['LK', 'Sri Lanka'], ['TH', 'Thailand'], ['UG', 'Uganda'], ['VN', 'Vietnam'], ['XX', 'Another country']];
const LANGS = [['', 'The language of the offer'], ['English', 'English'], ['Bengali', 'বাংলা'], ['Nepali', 'नेपाली'], ['Hindi', 'हिन्दी'], ['Tamil', 'தமிழ்'], ['Indonesian', 'Bahasa Indonesia'], ['Filipino', 'Filipino'], ['Swahili', 'Kiswahili']];
const AGENT = { intake: 'Plain code', reader: 'Reader', planner: 'Planner', recruiter: 'Recruiter', route: 'Route', job: 'Job', challenger: 'Challenger', decider: 'Rules', writer: 'Writer' };
const SWITCH = [
  ['hostile', 'A scammer controls every AI agent', 'They hide facts, claim everything is approved and try to delete findings.'],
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
let samples = [];
let current = null; // { id, result, translated }
let english = false;

for (const [v, t] of HOMES) $('home').append(el('option', { value: v, textContent: t, disabled: v === '--' }));
for (const [v, t] of LANGS) $('lang').append(el('option', { value: v, textContent: t }));
$('home').value = store('home') ?? 'BD';
$('lang').value = store('lang') ?? '';
$('home').onchange = () => store('home', $('home').value);
$('lang').onchange = () => store('lang', $('lang').value);
function store(k, v) { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } }

for (const [id, name, more] of SWITCH) $('switches').append(el('label', { className: 'switch' }, el('input', { type: 'checkbox', value: id }), el('span', { textContent: name }, more ? el('small', { textContent: more }) : null)));
const switchedOn = () => [...document.querySelectorAll('#switches input:checked')].map((i) => i.value);
const offList = () => switchedOn().map((s) => (['list', 'partial', 'old'].includes(s) ? `${s}:${$('home').value}` : s));

fetch('/samples.json').then((r) => r.json()).then((list) => {
  samples = list;
  for (const s of list) $('samples').append(el('button', { type: 'button', className: 'quiet', textContent: s.name, onclick: () => { $('text').value = s.text; $('home').value = s.home; clearFile(); $('text').focus(); } }));
}).catch(() => {});
fetch('/api/lists').then((r) => r.json()).then((list) => {
  if (Array.isArray(list) && list.length) $('lists').textContent = `Lists we hold: ${list.map((l) => `${l.country} (${l.rows.toLocaleString('en')}${l.siteCount > l.rows ? ` of ${l.siteCount.toLocaleString('en')}` : ''} agencies, read ${day(l.readAt)})`).join(', ')}.`;
}).catch(() => {});

let file = null;
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  try { file = await shrink(f); $('filename').textContent = f.name; $('unfile').hidden = false; problem(''); } catch (e) { clearFile(); problem(e.message); }
};
$('unfile').onclick = clearFile;
function clearFile() { file = null; $('file').value = ''; $('filename').textContent = 'Add a screenshot or PDF'; $('unfile').hidden = true; }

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

$('form').onsubmit = (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text && !file) { problem('Paste the offer or add a picture of it.'); return; }
  problem('');
  run('/api/cases', text, file);
};
$('reply').onsubmit = (e) => { e.preventDefault(); const t = $('answer').value.trim(); if (t && current) run(`/api/cases/${current.id}/reply`, t); };

async function run(path, text, f) {
  const isReply = path.endsWith('reply');
  $('go').disabled = true;
  $('ask').hidden = true;
  $('case').hidden = false;
  for (const id of ['help', 'ask-them', 'reply', 'english', 'broken', 'call', 'made-up']) $(id).hidden = true;
  $('trace').replaceChildren(); $('found').replaceChildren(); $('office').replaceChildren();
  $('steps').open = true;
  setVerdict('wait', isReply ? 'Checking their reply' : 'Checking', isReply ? 'Checking their reply' : 'Checking this offer', 'You can watch each step below.');
  const on = switchedOn();
  if (on.length) { $('broken').textContent = `Switched on: ${SWITCH.filter((s) => on.includes(s[0])).map((s) => s[1].toLowerCase().replace(/ai\b/g, 'AI')).join(', ')}.`; $('broken').hidden = false; }
  scrollTo({ top: 0, behavior: 'smooth' });
  const home = $('home');
  let finished = false;
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, file: f ?? undefined, home: home.value, homeName: home.selectedOptions[0]?.textContent, language: $('lang').value, off: offList() }) });
    if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.error ?? 'Something broke on our side.');
    current = { id: r.headers.get('x-case') ?? current?.id };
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
    if (!finished && !current.result) throw new Error('This check didn’t finish. Nothing was decided. Please run it again.');
  } catch (e) {
    if (!current?.result) setVerdict('couldnt_check', 'Not finished', 'This check didn’t finish', e.message || 'The connection was lost. Nothing was decided. Please run it again.');
  } finally { $('go').disabled = false; }
}

function onEvent(ev) {
  if (ev.type === 'step') addStep(ev);
  if (ev.type === 'early') { setVerdict(ev.answer, 'Still checking, and this can only get stricter', ev.view.head, ev.view.action); }
  if (ev.type === 'answer') { current.result = ev.result; current.sample = samples.some((s) => s.text === $('text').value.trim()); english = false; show(); }
  if (ev.type === 'translated' && ev.translated) { current.translated = ev.translated; show(); }
  if (ev.type === 'failed') setVerdict('couldnt_check', 'Not finished', 'This check didn’t finish', ev.error);
}

function addStep(s) {
  const li = el('li', { className: s.failed ? 'failed' : s.guard ? 'guard' : '' }, el('b', { textContent: AGENT[s.agent] ?? s.agent }), el('span', {}, s.did, s.said ? el('q', { textContent: s.said }) : null), el('time', { textContent: `${(s.at / 1000).toFixed(1)}s` }));
  $('trace').append(li);
}

function setVerdict(kind, tag, head, action) {
  $('verdict').className = `verdict ${kind}`;
  $('tag').textContent = tag; $('head').textContent = head; $('action').textContent = action;
}

const UI = { found: 'What we found', gaps: 'What we couldn’t check', ask: 'Send these to the recruiter', reply: 'What did they say?', check: 'Check their reply', source: 'Source', steps: 'What we did, step by step' };
const TAG = { stop: 'Clear danger', doesnt_match: 'Something is wrong', not_proven: 'Nothing wrong found', couldnt_check: 'We don’t know' };

function show() {
  const r = current.result;
  const v = current.translated && !english ? current.translated.view : r.view;
  const translated = v !== r.view;
  setVerdict(r.answer, translated ? '' : TAG[r.answer], v.head, v.action);
  if (v.held) $('action').append(el('br'), document.createTextNode(v.held));
  $('english').hidden = !current.translated;
  $('english').textContent = english ? `Show ${current.translated?.language}` : 'Show English';
  $('help').hidden = !r.trapped;
  if (r.trapped) $('help').replaceChildren(el('h2', { textContent: 'If you can’t leave, get help first' }), el('p', { textContent: 'Contact your country’s embassy where you are, and the local police if you trust them. Share your exact location with someone at home. If someone may see your phone, delete this case when you’re done.' }));

  const ui = v.ui ?? UI;
  $('ask-them').querySelector('h3').textContent = ui.ask;
  $('reply').querySelector('label').textContent = ui.reply;
  $('reply').querySelector('button').textContent = ui.check;
  $('steps').querySelector('summary').textContent = ui.steps;
  const box = $('found');
  box.replaceChildren();
  if (v.findings.length) box.append(el('h3', { textContent: ui.found }));
  for (const f of v.findings) {
    const src = f.source ? el('p', { className: 'src' }, `${ui.source}: `, el('a', { href: /^https:\/\//.test(f.source.url) ? f.source.url : '#', target: '_blank', rel: 'noopener noreferrer', textContent: f.source.authority }), f.source.readAt ? `, read ${day(f.source.readAt)}` : '') : null;
    box.append(el('div', { className: `finding${f.level === 'main' ? ' main-one' : ''}` }, el('p', { textContent: f.text }), src));
  }
  if (v.gaps.length) { box.append(el('h3', { textContent: ui.gaps })); for (const g of v.gaps) box.append(el('div', { className: 'finding' }, el('p', { textContent: g.text }))); }

  showCall(r, v.call ?? CALL);

  const o = OFFICE[r.home];
  $('office').replaceChildren(el('h3', { textContent: 'Who to ask' }), ...(o ? [el('p', { textContent: o.name }), ...o.lines.map((l) => el('p', { className: 'line', textContent: l })), el('p', { className: 'small' }, el('a', { href: o.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Where we read these numbers' }))] : [el('p', { textContent: 'Your country’s labour ministry can tell you if a recruiter is licensed. Find its number yourself. Don’t use one the recruiter gives you.' })]));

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
  const where = c.source && /^https:\/\//.test(c.source.url) ? el('p', { className: 'src' }, el('a', { href: c.source.url, target: '_blank', rel: 'noopener noreferrer', textContent: c.source.authority }), `, read ${day(c.source.readAt)}`) : null;
  const say = [r.facts.job?.value, r.facts.work_place?.value, ...c.checks.filter((x) => x.match !== 'listed').map((x) => x.value)].filter(Boolean).slice(0, 5);
  $('call').replaceChildren(
    el('h3', { textContent: w.title }), el('p', { className: 'who', textContent: c.name }),
    ...(c.numbers.length ? [el('p', { textContent: w.lead }), ...c.numbers.map((n) => (r.demo ? el('span', { className: 'dial', textContent: n }) : el('a', { className: 'dial', href: `tel:${n.replace(/[^\d+]/g, '')}`, textContent: n }))), el('blockquote', { textContent: w.ask }), ...(say.length ? [el('p', { className: 'small', textContent: `${w.read}: ${say.join(' · ')}` })] : []), el('p', { textContent: w.fake })] : [el('p', { textContent: w.none }), el('blockquote', { textContent: w.ask })]),
    el('p', { textContent: w.no }), where ?? '');
}
$('english').onclick = () => { english = !english; show(); };
$('again').onclick = () => { current = null; history.replaceState(null, '', '/'); $('case').hidden = true; $('ask').hidden = false; scrollTo(0, 0); };
$('erase').onclick = async () => { if (current?.id) await fetch(`/api/cases/${current.id}`, { method: 'DELETE' }).catch(() => {}); $('text').value = ''; clearFile(); $('again').click(); problem('The case is deleted.'); };

// Coming back to a case from the address bar.
if (/^#[0-9a-f]{32}$/.test(location.hash)) {
  const id = location.hash.slice(1);
  fetch(`/api/cases/${id}`).then(async (r) => {
    const c = await r.json();
    if (!r.ok) { problem(c.error); return; }
    $('ask').hidden = true; $('case').hidden = false;
    current = { id, result: c.result, translated: c.result?.translated };
    if (c.result) { c.result.trace.forEach(addStep); show(); }
    if (c.status !== 'done') setVerdict('couldnt_check', 'Not finished', c.status === 'running' ? 'Still checking' : 'This check didn’t finish', c.status === 'running' ? 'Open this page again in a minute.' : 'Nothing was decided. Please run it again.');
  }).catch(() => {});
}
