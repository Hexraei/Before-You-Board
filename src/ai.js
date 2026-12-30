// One door to the models. Handles time limits, one retry on a second model, and answers that aren't JSON.

export const GEMMA = '@cf/google/gemma-4-26b-a4b-it';
export const OSS = '@cf/openai/gpt-oss-120b';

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
 * @param {{off?:Set<string>, meter?:(u:object)=>void, budgetMs?:()=>number}} [ctx]
 */
export function makeAi(binding, ctx = {}) {
  let spent = false;
  async function once(model, body, ms) {
    const r = await wait(binding.run(model, { ...options[model], ...body }), ms);
    const text = r?.response ?? r?.choices?.[0]?.message?.content ?? '';
    ctx.meter?.({ model, in: r?.usage?.prompt_tokens ?? 0, out: r?.usage?.completion_tokens ?? 0 });
    return text;
  }
  /** Asks for JSON. Tries the first model, then the second. Throws AiDown if neither gives usable JSON. */
  return async function ask(role, system, user, { models = [GEMMA, OSS], max = 900, ms = 14000 } = {}) {
    if (spent) throw new AiDown('the AI allowance is used up');
    if (ctx.off?.has('ai') || ctx.off?.has(`ai:${role}`)) throw new AiDown('switched off');
    let last = 'no answer';
    for (const model of models) {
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
        if (/4006|neurons|daily free allocation/i.test(why)) { spent = true; throw new AiDown('the AI allowance is used up'); }
      }
    }
    throw new AiDown(last);
  };
}
