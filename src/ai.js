// One door to the models. Handles time limits, one retry on a second model, and answers that aren't JSON.

export const GEMMA = '@cf/google/gemma-4-26b-a4b-it';
export const OSS = '@cf/openai/gpt-oss-120b';
/** The same gpt-oss-120b, on Groq. Used only when the deployment has a key. */
export const GROQ = 'groq/openai/gpt-oss-120b';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Groq's free plan gives about 100 requests a day and 10 a minute, so only two agents may use it:
// the Challenger always, because its model costs more than half of a check, and the Reader when Cloudflare's allowance is gone.
const GROQ_FIRST = new Set(['challenger']);
const GROQ_SPARE = new Set(['challenger', 'reader']);
let groqFrom = 0; // after a refusal, nobody asks again until this time

const options = { [GEMMA]: { chat_template_kwargs: { enable_thinking: false } }, [OSS]: { reasoning_effort: 'low' } };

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
 * @param {{off?:Set<string>, meter?:(u:object)=>void, budgetMs?:()=>number, groq?:string, fetch?:typeof fetch, now?:()=>number}} [ctx]
 */
export function makeAi(binding, ctx = {}) {
  let spent = false;
  const now = ctx.now ?? Date.now;
  const groqOpen = () => !!ctx.groq && now() >= groqFrom;
  async function onGroq(body, ms) {
    const stop = AbortSignal.timeout(Math.min(ms, 6000));
    const { max_tokens, ...rest } = body;
    const r = await (ctx.fetch ?? fetch)(GROQ_URL, { method: 'POST', signal: stop, redirect: 'manual', headers: { authorization: `Bearer ${ctx.groq}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...rest, model: 'openai/gpt-oss-120b', max_completion_tokens: max_tokens + 400, reasoning_effort: 'low', include_reasoning: false, response_format: { type: 'json_object' } }) });
    if (!r.ok) {
      // A full minute or day, or a key that doesn't work: leave Groq alone for as long as it says, and use Cloudflare.
      if (r.status === 429 || r.status === 401 || r.status === 403) groqFrom = now() + Math.min(Math.max(Number(r.headers.get('retry-after')) || 60, 5), 3600) * 1000;
      throw new Error(`Groq answered ${r.status}`); // never the body: it can repeat the offer
    }
    const j = await r.json();
    ctx.meter?.({ model: GROQ, in: j?.usage?.prompt_tokens ?? 0, out: j?.usage?.completion_tokens ?? 0 });
    return j?.choices?.[0]?.message?.content ?? '';
  }
  async function once(model, body, ms) {
    if (model === GROQ) return onGroq(body, ms);
    const r = await wait(binding.run(model, { ...options[model], ...body }), ms);
    const text = r?.response ?? r?.choices?.[0]?.message?.content ?? '';
    ctx.meter?.({ model, in: r?.usage?.prompt_tokens ?? 0, out: r?.usage?.completion_tokens ?? 0 });
    return text;
  }
  /** Asks for JSON. Tries the first model, then the second. Throws AiDown if neither gives usable JSON. */
  return async function ask(role, system, user, { models = [GEMMA, OSS], max = 900, ms = 14000 } = {}) {
    if (ctx.off?.has('ai') || ctx.off?.has(`ai:${role}`)) throw new AiDown('switched off');
    const list = groqOpen() && GROQ_FIRST.has(role) ? [GROQ, ...models] : [...models];
    let last = 'no answer';
    while (list.length) {
      const model = list.shift();
      if (spent && model !== GROQ) {
        if (groqOpen() && GROQ_SPARE.has(role) && !list.asked) { list.asked = true; list.length = 0; list.push(GROQ); continue; }
        throw new AiDown('the AI allowance is used up');
      }
      if (model === GROQ) list.asked = true;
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
        if (model !== GROQ && /4006|neurons|daily free allocation/i.test(why)) { spent = true; list.unshift(model); }
      }
    }
    throw new AiDown(last);
  };
}

/** For tests: forget an earlier refusal. */
export const groqReset = () => { groqFrom = 0; };
