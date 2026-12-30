// Marks one test run. The expected answer is written before the run and never changed to fit a result.

/** @param {{expect:{answer:string[], must?:string[], never?:string[]}}} offer */
export function grade(offer, got) {
  const codes = new Set([...(got.findings ?? []).map((f) => f.code), ...(got.gaps ?? []).map((g) => g.code)]);
  const missing = (offer.expect.must ?? []).filter((m) => !m.split('|').some((x) => codes.has(x)));
  const wrong = (offer.expect.never ?? []).filter((m) => codes.has(m));
  return { pass: offer.expect.answer.includes(got.answer) && !missing.length && !wrong.length, answerOk: offer.expect.answer.includes(got.answer), missing, wrong };
}
