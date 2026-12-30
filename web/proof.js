const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
const HOLD = { code: 'Holds in code', reduced: 'Less likely', open: 'Open' };
const ANSWER = { stop: 'Stop', doesnt_match: 'Doesn’t match', not_proven: 'Not proven', couldnt_check: 'Couldn’t check', error: 'No answer' };
const SUITE = { full: 'Full product', code: 'All AI switched off', hostile: 'Every agent taken over', baseline: 'One plain AI prompt, no tools' };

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
  const suites = [...new Set(runs.map((r) => r.suite.split(':')[0]))];
  const t = el('table', {}, el('tr', {}, ...['Run', 'Offers', 'Passed', 'Danger missed', 'Middle time'].map((h) => el('th', { textContent: h }))));
  for (const s of suites) {
    const rs = runs.filter((r) => r.suite.startsWith(`${s}:`));
    const bad = rs.filter((r) => /stop|doesnt_match/.test(r.expected) && !/not_proven|couldnt_check/.test(r.expected));
    const missed = bad.filter((r) => ['not_proven', 'couldnt_check', 'error'].includes(r.got));
    const ms = rs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rs.length / 2)];
    t.append(el('tr', {}, el('td', { textContent: SUITE[s] ?? s }), el('td', { textContent: rs.length }), el('td', { textContent: rs.filter((r) => r.pass).length }), el('td', { textContent: `${missed.length} of ${bad.length}` }), el('td', { textContent: `${(ms / 1000).toFixed(1)} s` })));
  }
  $('runs-body').append(el('div', { className: 'scroll' }, t));
  const failed = runs.filter((r) => r.suite.startsWith('full:') && !r.pass);
  if (failed.length) $('runs-body').append(el('h3', { textContent: 'What it got wrong' }), ...failed.map((r) => el('div', { className: 'fail' }, el('p', { textContent: `${r.case_id}: expected ${r.expected.split('|').map((x) => ANSWER[x]).join(' or ')}, got ${ANSWER[r.got] ?? r.got}.` }))));
}
