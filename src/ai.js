// One door to the models. Handles time limits, one retry on a second model, and answers that aren't JSON.

export const GEMMA = '@cf/google/gemma-4-26b-a4b-it';
export const OSS = '@cf/openai/gpt-oss-120b';
/** The same gpt-oss-120b, on Groq. Used only when the deployment has a key. */
export const GROQ = 'groq/openai/gpt-oss-120b';
const GROQ_SMALL = 'groq/openai/gpt-oss-20b';
const GROQ_QWEN = 'groq/qwen/qwen3.8-27b';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Groq's free plan gives each model about 100 requests a day and 10 a minute.
// The Challenger always asks Groq first, because its model costs more than half of a check on Cloudflare.
// When Cloudflare's allowance is gone, every agent moves over, and they are spread over three models so a day lasts for about 50 checks.
const GROQ_FIRST = new Set(['challenger']);
const SPARE = { reader: [GROQ, GROQ_SMALL], challenger: [GROQ, GROQ_SMALL], planner: [GROQ_SMALL, GROQ_QWEN], recruiter: [GROQ_SMALL, GROQ_QWEN], job: [GROQ_QWEN, GROQ_SMALL], route: [GROQ_QWEN, GROQ_SMALL], writer: [GROQ_QWEN, GROQ_SMALL] };
const onGroqs = (model) => model.startsWith('groq/');
const groqFrom = {}; // after a refusal, nobody asks that model again until this time

const options = { [GEMMA]: { chat_template_kwargs: { enable_thinking: false } }, [OSS]: { reasoning_effort: 'low' }, [GROQ]: { reasoning_effort: 'low', include_reasoning: false }, [GROQ_SMALL]: { reasoning_effort: 'low', include_reasoning: false }, [GROQ_QWEN]: { reasoning_effort: 'none' } };

export class AiDown extends Error {}

export function readJson(text) {
  if (text && typeof text === 'object') return text;
  const s = String(text ?? '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

const wait = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new AiDown('took too long')), ms); })]).finally(() => clearTimeout(t)); };

/**
 * @param {{run:(model:string, input:object)=>Promise<any>}} binding
 * @param {{off?:Set<string>, meter?:(u:object)=>void, budgetMs?:()=>number, groq?:string, spare?:boolean, fetch?:typeof fetch, now?:()=>number}} [ctx]
 */
export function makeAi(binding, ctx = {}) {
  let spent = false;
  const now = ctx.now ?? Date.now;
  const groqOpen = (model) => !!ctx.groq && now() >= (groqFrom[model] ?? 0);
  async function onGroq(model, body, ms) {
    const stop = AbortSignal.timeout(Math.min(ms, 6000));
    const { max_tokens, ...rest } = body;
    const r = await (ctx.fetch ?? fetch)(GROQ_URL, { method: 'POST', signal: stop, redirect: 'manual', headers: { authorization: `Bearer ${ctx.groq}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...rest, ...options[model], model: model.slice(5), max_completion_tokens: max_tokens + 400, response_format: { type: 'json_object' } }) });
    if (!r.ok) {
      // A full minute or day, or a key that doesn't work: leave Groq alone for as long as it says, and use Cloudflare.
      if (r.status === 429 || r.status === 401 || r.status === 403) groqFrom[model] = now() + Math.min(Math.max(Number(r.headers.get('retry-after')) || 60, 5), 3600) * 1000;
      throw new Error(`Groq answered ${r.status}`); // never the body: it can repeat the offer
    }
    const j = await r.json();
    ctx.meter?.({ model, in: j?.usage?.prompt_tokens ?? 0, out: j?.usage?.completion_tokens ?? 0 });
    return j?.choices?.[0]?.message?.content ?? '';
  }
  async function once(model, body, ms) {
    if (onGroqs(model)) return onGroq(model, body, ms);
    const r = await wait(binding.run(model, { ...options[model], ...body }), ms);
    const text = r?.response ?? r?.choices?.[0]?.message?.content ?? '';
    ctx.meter?.({ model, in: r?.usage?.prompt_tokens ?? 0, out: r?.usage?.completion_tokens ?? 0 });
    return text;
  }
  /** Asks for JSON. Tries the first model, then the second. Throws AiDown if neither gives usable JSON. */
  return async function ask(role, system, user, { models = [GEMMA, OSS], max = 900, ms = 14000 } = {}) {
    if (ctx.off?.has('ai') || ctx.off?.has(`ai:${role}`)) throw new AiDown('switched off');
    const list = groqOpen(GROQ) && GROQ_FIRST.has(role) ? [GROQ, ...models] : [...models];
    const asked = new Set();
    let last = 'no answer';
    while (list.length) {
      const model = list.shift();
      if (spent && !onGroqs(model)) {
        const spare = ctx.spare === false || asked.has('spare') ? [] : (SPARE[role] ?? []).filter((m) => groqOpen(m) && !asked.has(m));
        if (!spare.length) throw new AiDown('the AI allowance is used up');
        asked.add('spare');
        list.length = 0;
        list.push(...spare);
        continue;
      }
      if (asked.has(model)) continue;
      asked.add(model);
      const left = ctx.budgetMs ? ctx.budgetMs() : Infinity;
      if (left < 1500) throw new AiDown('out of time');
      try {
        const json = readJson(await once(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: max, temperature: 0 }, Math.min(ms, left)));
        if (json) return { json, model };
        last = 'the reply was not usable';
      } catch (e) {
        const why = e?.message ?? String(e);
        last = e instanceof AiDown ? why : 'the model gave an error';
        ctx.log?.(model, why);
        if (!onGroqs(model) && /4006|neurons|daily free allocation/i.test(why)) { spent = true; asked.delete(model); list.unshift(model); }
      }
    }
    throw new AiDown(last);
  };
}

/** For tests: forget an earlier refusal. */
export const groqReset = () => { for (const k of Object.keys(groqFrom)) delete groqFrom[k]; };

/** Reads a picture on Groq's Qwen, for when Cloudflare's allowance is gone. Returns the words. */
export async function groqLook(key, prompt, file, call = fetch) {
  const r = await call(GROQ_URL, { method: 'POST', signal: AbortSignal.timeout(20000), redirect: 'manual', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...options[GROQ_QWEN], model: GROQ_QWEN.slice(5), max_completion_tokens: 1500, temperature: 0, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${file.type};base64,${file.data}` } }] }] }) });
  if (!r.ok) throw new Error(`Groq answered ${r.status}`);
  return (await r.json())?.choices?.[0]?.message?.content ?? '';
}
