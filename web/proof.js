const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
const HOLD = { code: 'Stopped by code', reduced: 'Less likely', open: 'Can’t fix' };
const ANSWER = { stop: 'Stop', doesnt_match: 'Doesn’t match', not_proven: 'Not proven', couldnt_check: 'Couldn’t check', error: 'No answer' };
const SUITE = [
  ['full:final-sealed', '14 sealed offers, run once with the code frozen'],
  ['full:w1', '24 offers worded by a different AI, first try'],
  ['full:final-written', 'The same 24 after we fixed the misses'],
  ['full:final-names', '6 offers that borrow a real agency’s name'],
  ['full:real-fake', 'Real: 6 job offers that trapped people, first try', '6'],
  ['full:real-fake', 'Real: the same 6 after we fixed the misses', '8'],
  ['full:real-genuine', 'Real: 17 ads from working agencies, first try', '6'],
  ['full:real-fake-3', 'Real: 18 more job offers that trapped people, first try', '8'],
  ['code:blind-3', 'Real: the same 18 with the AI switched off'],
  ['full:real-genuine-2', 'Real: 14 more ads from working agencies, first try', '8'],
  ['code:blind-genuine-2', 'Real: the same 14 with the AI switched off, so “Couldn’t check” is the best it can say'],
  ['full:real-genuine', 'Real: the first 17 ads again, after we fixed the misses', '8'],
  ['code:final', 'All 60 with the AI switched off'],
  ['hostile:final', 'All 60 with every agent taken over'],
  ['baseline:final', 'For comparison: one plain AI prompt with no tools. It gets no photos, and we count only its answer'],
];

const { failures, published, studies } = await fetch('/api/failures').then((r) => r.json());
const items = published.flatMap((p) => p.items);
const count = (n, t) => el('div', {}, el('strong', { textContent: n }), t);
$('counts').append(count(items.length, 'published failure types checked'), count(failures.filter((f) => f.hold === 'code').length, 'of our failures stopped by fixed code'), count(failures.filter((f) => f.hold === 'reduced').length, 'less likely, still possible'), count(failures.filter((f) => f.hold === 'open').length, 'we can’t fix, and we say so'));

const tiles = {};
const one = el('div', { id: 'one' });
function open(f, tile) {
  const same = tile.getAttribute('aria-expanded') === 'true';
  for (const t of Object.values(tiles)) t.setAttribute('aria-expanded', 'false');
  one.remove();
  if (same) return;
  tile.setAttribute('aria-expanded', 'true');
  one.replaceChildren(el('h3', { textContent: f.name }), el('p', { textContent: `Example: ${f.here}` }), el('p', { textContent: f.guard }));
  let last = tile; // the answer opens under the row the tile is in
  while (last.nextElementSibling && last.nextElementSibling.offsetTop === tile.offsetTop) last = last.nextElementSibling;
  last.after(one);
}
for (const f of failures) {
  const t = el('button', { type: 'button', className: f.hold }, f.name, el('small', { textContent: HOLD[f.hold] }));
  t.setAttribute('aria-expanded', 'false');
  t.onclick = () => open(f, t);
  tiles[f.id] = t;
  $('wall').append(t);
}
const goTo = (id) => (e) => { e.preventDefault(); const f = failures.find((x) => x.id === id); if (tiles[id].getAttribute('aria-expanded') !== 'true') open(f, tiles[id]); tiles[id].scrollIntoView({ block: 'center', behavior: 'smooth' }); tiles[id].focus({ preventScroll: true }); };
const byId = Object.fromEntries(failures.map((f) => [f.id, f.name]));
for (const p of published) {
  $('published').append(el('details', {}, el('summary', { textContent: `${p.list} (${p.items.length})` }), el('p', {}, el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Open the source' })), el('div', { className: 'scroll' }, el('table', {}, el('tr', {}, el('th', { textContent: 'On the list' }), el('th', { textContent: 'Here' })), ...p.items.map(([name, to, why]) => el('tr', {}, el('td', { textContent: name }), el('td', {}, ...(to.length ? to.flatMap((id, i) => [i ? ', ' : '', el('a', { href: `#${id}`, textContent: byId[id].toLowerCase(), onclick: goTo(id) })]) : [`Doesn’t apply. ${why}`]))))))));
}
for (const s of studies) $('studies').append(el('p', {}, s.says, ' ', el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Source' })), el('p', { textContent: s.so }));

const runs = await fetch('/api/results').then((r) => r.json()).catch(() => []);
if (Array.isArray(runs) && runs.length) {
  $('runs-empty').hidden = true;
  const HEADS = ['', 'right', 'dangers missed', 'real jobs flagged', 'usual time'];
  const t = el('table', { className: 'stack' }, el('tr', {}, ...['Run', 'Right', 'Dangers missed', 'Real jobs flagged', 'Usual time'].map((h) => el('th', { textContent: h }))));
  const alarm = (x) => /stop|doesnt_match/.test(x);
  const quiet = (x) => /not_proven|couldnt_check/.test(x);
  for (const [s, label, v] of SUITE) {
    let rs = runs.filter((r) => r.suite === s && (!v || r.version === v));
    // the plain prompt can't give reasons and never got the photos, so it is judged on its answer alone
    if (s.startsWith('baseline:')) rs = rs.filter((r) => !r.case_id.startsWith('picture-')).map((r) => ({ ...r, pass: r.expected.split('|').includes(r.got) }));
    if (!rs.length) continue;
    const bad = rs.filter((r) => alarm(r.expected) && !quiet(r.expected));
    const fine = rs.filter((r) => quiet(r.expected) && !alarm(r.expected));
    const ms = rs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rs.length / 2)];
    t.append(el('tr', {}, ...[label, `${rs.filter((r) => r.pass).length} of ${rs.length}`, `${bad.filter((r) => !alarm(r.got)).length} of ${bad.length}`, `${fine.filter((r) => alarm(r.got)).length} of ${fine.length}`, `${(ms / 1000).toFixed(1)} s`].map((x, i) => { const td = el('td', { textContent: x, className: i ? 'n' : '' }); if (i) td.dataset.l = HEADS[i]; return td; })));
  }
  $('runs-body').append(t);
  const again = Object.values(Object.groupBy(runs.filter((r) => r.suite === 'full:final-repeat'), (r) => r.case_id));
  if (again.length) $('runs-body').append(el('p', { textContent: `We also ran ${again.length} offers ${again[0].length} times each. ${again.filter((g) => new Set(g.map((r) => r.got)).size === 1).length} of them gave the same answer every time.` }));
  const failed = runs.filter((r) => r.suite.startsWith('full:') && !r.pass);
  if (failed.length) $('runs-body').append(el('h3', { textContent: 'What it got wrong' }), ...failed.map((r) => el('div', { className: 'miss' }, el('p', { textContent: `${r.case_id}${r.suite === 'full:w1' || (r.suite.startsWith('full:real-') && (r.version === '6' || /-[23]$/.test(r.suite))) ? ' (first try)' : ''}: expected ${r.expected.split('|').map((x) => ANSWER[x]).join(' or ')}, got ${ANSWER[r.got] ?? r.got}.` }))));
}
