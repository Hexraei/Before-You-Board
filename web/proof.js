const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
const HOLD = { code: 'Holds in code', reduced: 'Less likely', open: 'Open' };
const ANSWER = { stop: 'Stop', doesnt_match: 'Doesn’t match', not_proven: 'Not proven', couldnt_check: 'Couldn’t check', error: 'No answer' };
const SUITE = [
  ['full:final-sealed', '14 sealed offers, run once with the code frozen'],
  ['full:w1', '24 offers worded by a different AI, first try'],
  ['full:final-written', 'The same 24 after we fixed the misses'],
  ['full:final-names', '6 offers that borrow a real agency’s name'],
  ['full:final-dev', '46 practice offers we built with'],
  ['code:final', 'All 60 with the AI switched off'],
  ['hostile:final', 'All 60 with every agent taken over'],
  ['baseline:final', 'All 60 with one plain AI prompt and no tools'],
];

const { failures, published, studies } = await fetch('/api/failures').then((r) => r.json());
const items = published.flatMap((p) => p.items);
const count = (n, t) => el('div', {}, el('strong', { textContent: n }), t);
$('counts').append(count(items.length, 'published failure types checked'), count(failures.filter((f) => f.hold === 'code').length, 'of our failures hold in code'), count(failures.filter((f) => f.hold === 'reduced').length, 'are less likely, still possible'), count(failures.filter((f) => f.hold === 'open').length, 'are open, and we say so'));

for (const g of [...new Set(failures.map((f) => f.group))]) {
  $('failures').append(el('h3', { textContent: g }));
  for (const f of failures.filter((x) => x.group === g)) $('failures').append(el('div', { className: 'fail', id: f.id }, el('h4', {}, f.name, el('span', { className: `hold ${f.hold}`, textContent: HOLD[f.hold] })), el('p', { className: 'eg', textContent: `Example: ${f.here}` }), el('p', { textContent: f.guard })));
}
const byId = Object.fromEntries(failures.map((f) => [f.id, f.name]));
for (const p of published) {
  $('published').append(el('details', {}, el('summary', { textContent: `${p.list} (${p.items.length})` }), el('p', {}, el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Open the source' })), el('div', { className: 'scroll' }, el('table', {}, el('tr', {}, el('th', { textContent: 'On the list' }), el('th', { textContent: 'Here' })), ...p.items.map(([name, to, why]) => el('tr', {}, el('td', { textContent: name }), el('td', {}, ...(to.length ? to.flatMap((id, i) => [i ? ', ' : '', el('a', { href: `#${id}`, textContent: byId[id].toLowerCase() })]) : [`Doesn’t apply. ${why}`]))))))));
}
for (const s of studies) $('studies').append(el('div', { className: 'fail' }, el('p', {}, s.says, ' ', el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Source' })), el('p', { className: 'eg', textContent: s.so })));

const runs = await fetch('/api/results').then((r) => r.json()).catch(() => []);
if (Array.isArray(runs) && runs.length) {
  $('runs-empty').hidden = true;
  const t = el('table', {}, el('tr', {}, ...['Run', 'Passed', 'Danger missed', 'Real jobs flagged', 'Middle time'].map((h) => el('th', { textContent: h }))));
  const alarm = (x) => /stop|doesnt_match/.test(x);
  const quiet = (x) => /not_proven|couldnt_check/.test(x);
  for (const [s, label] of SUITE) {
    const rs = runs.filter((r) => r.suite === s);
    if (!rs.length) continue;
    const bad = rs.filter((r) => alarm(r.expected) && !quiet(r.expected));
    const fine = rs.filter((r) => quiet(r.expected) && !alarm(r.expected));
    const ms = rs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rs.length / 2)];
    t.append(el('tr', {}, ...[label, `${rs.filter((r) => r.pass).length} of ${rs.length}`, `${bad.filter((r) => !alarm(r.got)).length} of ${bad.length}`, `${fine.filter((r) => alarm(r.got)).length} of ${fine.length}`, `${(ms / 1000).toFixed(1)} s`].map((x) => el('td', { textContent: x }))));
  }
  $('runs-body').append(el('div', { className: 'scroll' }, t));
  const again = Object.values(Object.groupBy(runs.filter((r) => r.suite === 'full:final-repeat'), (r) => r.case_id));
  if (again.length) $('runs-body').append(el('p', { textContent: `We also ran ${again.length} offers ${again[0].length} times each. ${again.filter((g) => new Set(g.map((r) => r.got)).size === 1).length} of them gave the same answer every time.` }));
  const failed = runs.filter((r) => r.suite.startsWith('full:') && !r.pass);
  if (failed.length) $('runs-body').append(el('h3', { textContent: 'What it got wrong' }), ...failed.map((r) => el('div', { className: 'fail' }, el('p', { textContent: `${r.case_id}${r.suite === 'full:w1' ? ' (first try)' : ''}: expected ${r.expected.split('|').map((x) => ANSWER[x]).join(' or ')}, got ${ANSWER[r.got] ?? r.got}.` }))));
}
