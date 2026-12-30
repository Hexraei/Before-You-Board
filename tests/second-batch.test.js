// What the second batch of real scam offers showed: any job in Cambodia, money asked by nobody in particular, and a flight with a stop on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeAsk, makeDb } from './helpers.js';
import { findFee, findLure, findLureLand } from '../src/scan.js';
import { sameLand } from '../src/lands.js';
import { runCase } from '../src/engine.js';

const run = (text, home = 'KE', replies = {}) => runCase({ db: makeDb(), ask: fakeAsk(replies) }, { text, home, homeName: 'Kenya' });
const codes = (r) => r.findings.map((f) => f.code);

test('second batch: any job in Cambodia is a warning when nobody is named, and only then', async () => {
  const r = await run('Waiter in Phnom Penh, 600 dollars a month, food included.');
  assert.equal(r.answer, 'doesnt_match');
  assert.ok(codes(r).includes('LURE_LAND') && !codes(r).includes('LURE_JOB'));
  const named = await run('Testwing Overseas Ltd., RL9001, 01700000001. Cook for a school in Cambodia, work visa.', 'BD');
  assert.ok(codes(named).includes('LURE_LAND'));
  assert.notEqual(named.answer, 'doesnt_match');
  assert.equal(findLureLand('Waiter in Phnom Penh', 'KH'), null);
  assert.equal(findLureLand('Waiter in Hanoi', 'KE'), null);
});

test('second batch: money asked and no agency named is a warning, and a named agency with a fee is not', async () => {
  const r = await run('Welder in Poland. Processing fee 300,000 pesos.', 'PH');
  assert.equal(r.answer, 'doesnt_match');
  assert.match(r.view.findings.find((f) => f.code === 'FEE_ASKED').text, /which agency they are/);
  assert.notEqual((await run('Testwing Overseas Ltd., RL9001, 01700000001. Welder in Oman, work visa. Service charge 90,000 taka.', 'BD')).answer, 'doesnt_match');
  for (const t of ['Deposit 800,000 rupees for paperwork', 'Tk560,000 in total', 'Rs 2.5 lakh to be paid', 'The cost is Tk 400,000', 'It costs Rs800,000']) assert.ok(findFee(t), t);
  for (const t of ['Salary Tk 80,000 a month', 'Medical costs are paid by the company', 'No service charge', 'Free of cost. Salary 90,000 rupees']) assert.ok(!findFee(t), t);
});

test('second batch: office jobs are recognised in the words these offers used', () => {
  for (const t of ['Software engineer for a startup in Thailand', 'You are selected for the IT position in Cambodia', 'data-entry operator, ticket to Yangon', 'Sales officer in Thailand', 'Search engine optimization specialist at our office in Cambodia']) assert.ok(findLure(t, 'LK'), t);
  assert.equal(findLure('Is it nurse work in Bangkok?', 'LK'), null);
});

test('second batch: a stop on the way is not another country, and a real change still is', async () => {
  const job = 'Computer operator job in Cambodia';
  assert.ok(sameLand(job, 'You fly from Dhaka to Phnom Penh with a stop in Thailand'));
  assert.ok(sameLand('Warehouse job in Qatar', 'Kathmandu to Doha via Dubai'));
  for (const t of ['your ticket is to Yangon', 'fly to Bangkok, then a car takes you on', 'to Phnom Penh, then on to Laos', 'drive through Mae Sot']) assert.ok(!sameLand('Office job in Singapore', t), t);
  assert.ok(!sameLand('Office job in Thailand', 'fly to Bangkok, then a car to Mae Sot'));
  const text = `${job}. You fly from Dhaka to Phnom Penh with a stop in Thailand.`;
  const r = await run(text, 'BD', { route: { calls: [], route_elsewhere: { job, travel: 'You fly from Dhaka to Phnom Penh with a stop in Thailand' }, why: 'x' } });
  assert.ok(!codes(r).includes('ROUTE_ELSEWHERE'));
  const moved = await run('Office job in Singapore. Your ticket is to Phnom Penh.', 'IN', { route: { calls: [], route_elsewhere: { job: 'Office job in Singapore', travel: 'Your ticket is to Phnom Penh' }, why: 'x' } });
  assert.ok(codes(moved).includes('ROUTE_ELSEWHERE'));
});
