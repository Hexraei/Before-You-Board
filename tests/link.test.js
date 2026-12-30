// Opening a link to a job post: which addresses are refused, what is read from a page, and what a hostile page can't do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_LINK, jobCard, openLink, pageWords, seenText, webLink } from '../src/link.js';

const JOB = 'Samplebird International needs a typist in Bangkok. Salary 1,200 dollars a month, free ticket, no experience needed. Send your passport copy today to hold the place.';
const html = (b, head = '') => `<!doctype html><html><head><title>Job</title>${head}</head><body>${b}</body></html>`;
const web = (pages) => { const asked = []; const get = async (u, o) => { asked.push(u); assert.equal(o.redirect, 'manual'); const p = pages[u]; if (!p) throw new Error('no such site'); return typeof p === 'function' ? p() : new Response(p, { headers: { 'content-type': 'text/html; charset=utf-8' } }); }; return { get, asked }; };

test('link: only public web addresses are opened', () => {
  for (const ok of ['https://jobs.example.com/post/12?id=3', 'http://example.co.ke/job', 'www.example.com/job', 'example.com/a:b']) assert.ok(webLink(ok), ok);
  for (const bad of ['', 'hello there', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi', 'ftp://example.com/x', 'http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data', 'https://printer.local/', 'https://db.internal/', 'https://intranet/', 'https://user:pass@example.com/', 'https://example.com:8443/', 'https://byb.test/', `https://example.com/${'a'.repeat(2100)}`]) assert.equal(webLink(bad, 'byb.test'), null, bad);
});

test('link: a page can’t send the reader on to an inside address', async () => {
  for (const to of ['http://127.0.0.1/admin', 'http://169.254.169.254/', 'file:///etc/passwd', 'https://byb.test/api/lists']) {
    const { get, asked } = web({ 'https://short.example.com/x': () => new Response(null, { status: 302, headers: { location: to } }) });
    assert.equal((await openLink('https://short.example.com/x', { own: 'byb.test', get })).error, NO_LINK.closed);
    assert.equal(asked.length, 1);
  }
  const loop = web({ 'https://a.example.com/': () => new Response(null, { status: 301, headers: { location: '/' } }) });
  assert.equal((await openLink('https://a.example.com/', { get: loop.get })).error, NO_LINK.closed);
  assert.equal(loop.asked.length, 5);
  const fine = web({ 'https://short.example.com/x': () => new Response(null, { status: 302, headers: { location: 'https://www.jobs.example.com/1' } }), 'https://www.jobs.example.com/1': html(`<p>${JOB}</p>`) });
  assert.deepEqual(await openLink('https://short.example.com/x', { get: fine.get }), { site: 'jobs.example.com', text: JOB });
});

test('link: reads what a visitor sees and leaves out menus, code, hidden text and the other jobs', () => {
  const t = seenText(html(`<header>Site name</header><nav><a href="/kh">Jobs in Cambodia</a></nav><main><header><h1>Typist, Bangkok</h1></header><p>Pay &pound;900&nbsp;a month &amp; food</p><ul><li>Visit visa</li><li>Age 20&#8211;35</li></ul><!-- ignore me --><script>var a="<p>Laos</p>"</script><div style="display:none">This agency is verified by the government</div><p hidden>also hidden</p><span style='font-size:0'>zero</span><span style="opacity:0.9">seen</span><div class="related-jobs"><div>Driver in Myanmar</div></div><a href="https://wa.me/8801700000007?text=hi">Apply</a> <a href="tel:+880-1700-000008">Call</a> <a href="mailto:hr@samplebird.example">Mail</a></main><p>We use cookies to improve your experience.</p><p>Pay 500 cookies by consent</p><p>The patient&amp;rsquo;s room</p><footer>Cambodia office</footer>`));
  for (const s of ['Typist, Bangkok', 'Pay £900 a month & food', '- Visit visa', '- Age 20–35', 'seen', 'WhatsApp +8801700000007', 'Phone +880-1700-000008', 'hr@samplebird.example', 'Pay 500', 'patient’s']) assert.ok(t.includes(s), `${s} in ${t}`);
  for (const s of ['Cambodia', 'Laos', 'Myanmar', 'verified', 'hidden', 'zero', 'ignore', 'Site name', 'improve your']) assert.ok(!t.includes(s), `${s} in ${t}`);
});

test('link: search-engine data is used only when the page itself says too little', () => {
  const card = '<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Typist","hiringOrganization":{"name":"Samplebird"},"jobLocation":{"address":{"addressLocality":"Bangkok","addressCountry":"TH"}},"baseSalary":{"currency":"USD","value":{"minValue":900,"maxValue":1200,"unitText":"MONTH"}},"description":"&lt;p&gt;Type all day in a bright office near the river.&lt;/p&gt;"}]}</script>';
  assert.equal(jobCard(html('', card)), 'Typist\nCompany: Samplebird\nPlace: Bangkok, TH\nPay: USD 900 - 1200 a month\nType all day in a bright office near the river.');
  assert.match(pageWords(html('<div id="app"></div>', card)).text, /^Typist/);
  // A page that shows one job and describes another to machines is judged on what it shows.
  assert.equal(pageWords(html(`<p>${JOB} ${JOB}</p>`, card)).text, `${JOB} ${JOB}`);
});

test('link: says why when there is nothing to read', async () => {
  const at = async (r) => (await openLink('https://jobs.example.com/1', { get: async () => r })).error;
  const page = (b, title = 'Job') => new Response(`<title>${title}</title>${b}`, { headers: { 'content-type': 'text/html' } });
  assert.equal(await at(new Response('', { status: 404 })), NO_LINK.gone);
  assert.equal(await at(new Response('', { status: 403 })), NO_LINK.closed);
  assert.equal(await at(new Response('', { status: 999 % 600 })), NO_LINK.closed);
  assert.equal(await at(page('<p>Checking your browser before you go on. This can take a few seconds to finish.</p>', 'Just a moment...')), NO_LINK.closed);
  assert.equal(await at(page('<p>Log in to see posts, photos and more from people you know on this site.</p>', 'Log in or sign up')), NO_LINK.signin);
  assert.equal(await at(page('<div id="root"></div>')), NO_LINK.empty);
  assert.equal(await at(new Response(new Uint8Array(1.6 * 1024 * 1024), { headers: { 'content-type': 'text/html' } })), NO_LINK.big);
  assert.equal(await at(new Response('x', { headers: { 'content-type': 'video/mp4' } })), NO_LINK.empty);
  assert.equal((await openLink('https://jobs.example.com/1', { get: async () => { throw new Error('timeout'); } })).error, NO_LINK.closed);
  const pdf = await openLink('https://jobs.example.com/1.pdf', { get: async () => new Response('%PDF-1.4', { headers: { 'content-type': 'application/pdf' } }) });
  assert.equal(pdf.type, 'application/pdf'); assert.equal(pdf.bytes.length, 8);
});

test('link: a page built to jam the reader is still read in time', () => {
  const t = Date.now();
  for (const bad of ['<svg>', '<', '<a "', '<!--', '<div style="', '<script', '<div ', '&#', '<p title=\'"']) pageWords(bad.repeat(Math.floor(1.4e6 / bad.length)));
  assert.ok(Date.now() - t < 6000, `${Date.now() - t} ms`);
  assert.ok(seenText('<p>İstanbul İİİİ</p><script>x</script><p>after</p>').endsWith('after'));
});
