# How it works

One idea holds the design together: **agents can add warnings, and only code can clear one.**

An offer is written by a stranger who may want to fool the checker. So we assume any agent can be fooled, and we arranged the work so that a fooled agent can't make the answer milder.

```mermaid
flowchart TD
  O[Offer: text, link, picture or PDF] --> I[Plain code<br/>hides ID numbers, removes hidden letters,<br/>finds agencies, licences, visas, fees, places, tricks]
  I --> L1[Required look-ups on the government list]
  L1 --> E{Danger already?}
  E -- yes --> S[Shown to the person within a second]
  L1 --> R[Reader<br/>facts with exact quotes]
  R --> P[Planner<br/>order and questions]
  P --> A1[Recruiter agent]
  P --> A2[Route agent]
  P --> A3[Job agent]
  A1 --> G[Tool gate<br/>who may use what, 8 extra look-ups]
  A2 --> G
  A3 --> G
  G --> C[Case file<br/>findings with source, date and quote]
  C --> CH[Challenger, on a different model<br/>up to 2 rounds, can only add]
  CH -- something missed --> G
  CH --> D[Fixed rules choose the answer<br/>no AI]
  D --> W[Writer translates findings<br/>code checks every line]
```

## The agents

| Agent | Job | Tools it may use | What it can't do |
|---|---|---|---|
| Reader | Turns the offer into facts, each with the exact words | None | Report a fact whose words aren't in the offer |
| Planner | Chooses the order and gives each specialist a question | None | Skip a required check |
| Recruiter | Searches licence lists, tries other spellings and second companies | Licence search, agency search | Decide what a record means |
| Route | Looks at where the person is really taken | Place search | Bring in a place the offer doesn't name |
| Job | Compares the job, employer and visa | Approved-jobs search (Philippines, live) | Lift an answer |
| Challenger | Attacks the result, on a different model | Licence, agency and place search | Remove a finding |
| Writer | Translates findings | None | Change a name, a number, the answer or the advice |

The permission table is one frozen object in `src/tools.js`. The agent's name is passed by our code, never read from what a model wrote.

## The answers

| Answer | When |
|---|---|
| Stop | The licence isn't active, the route leads to an area named in reports as a scam compound, or two strong warnings meet |
| Doesn't match | Something in the offer disagrees with the list, with itself, or with what they said before |
| Couldn't check | No list, list down, list too old or incomplete, no agency named, or the AI was down |
| Not proven | A current licence was found under a name that is in the offer, and nothing else is wrong |

There is no answer that says an offer is safe. The rules are in `src/decide.js`, about 70 lines with no model in them.

"Not proven" needs three things that code checks itself: a fresh and complete list, an active record on it, and that record's name in the offer.

## When the agency's name is real

A name and a licence number can be copied by anyone, so they never count in an offer's favour. `src/contacts.js` finds every phone, WhatsApp link, payment number, email and chat name in the offer. No AI is involved. It also reads numbers written to slip past a filter, such as "eight five five one…", 8️⃣5️⃣5️⃣ or 855\*12\*345\*678, and leaves out pay ranges, working hours and dates.

| In the offer | What the person is told |
|---|---|
| A number that isn't on the government's list for that agency | Doesn't match. Someone may be using the name |
| The listed number with one digit changed or two swapped | Doesn't match, and which number to compare |
| The real number, plus another one | Doesn't match. A real number can be copied to make a false one look right |
| Money sent to a number that isn't the agency's | Doesn't match |
| An unlisted contact, and money sent to an unlisted number | Stop |
| Only the listed number | Nothing changes. Anyone can copy it |
| An email that isn't on the agency's record or at its own domain (Philippines) | Doesn't match |
| A chat name, or an email where the list has none | We couldn't check it |
| No number on the government's list, or a stand-in such as 1234567890 | We say so, and point to the office |

The page then shows the agency's official number, what to ask, and a warning that an incoming call from that number proves nothing. For the Philippines it also checks whether the agency has any approved job like the one offered. For Nepal it shows how many approved jobs the agency has open.

Philippine phone numbers and emails are read in the background, because that site can take half a minute to answer, and each is shown with the day we read it. Nepal's jobs are asked for live, only for a listed agency the offer names. Only our own code can start these look-ups. If a site is down, the rest of the check carries on.

## When something breaks

| What breaks | What happens |
|---|---|
| A model is slow, blank or returns broken text | The second model tries once, then the step is marked as not done |
| Cloudflare's daily allowance is used up | All seven agents move to Groq's models, and photos are read there too. PDFs wait |
| Every model is down | The plain checks still run. The best possible answer is "Couldn't check" |
| A government list can't be opened, is too old or has rows missing | "Not found" is no longer used as evidence, and the answer says why |
| A daily list load looks wrong | It is refused and the old copy stays |
| A look-up hangs | It stops after 6 seconds and counts as not checked |
| The phone or server drops out | The case was saved first. It says it didn't finish and can be run again |
| An agent loops or asks for a tool it doesn't have | Limits and the permission table stop it, and the steps show it |

The full list, with the test that forces each one, is in [FAILURES.md](FAILURES.md).

## Where things run

- **Cloudflare Worker** (`src/index.js`): the front door, limits and passcode.
- **Durable Object per case** (`src/case.js`): each case has its own storage and deletes itself after 24 hours.
- **Durable Object for background work** (`src/work.js`): loads lists and runs test offers, one step at a time.
- **D1 database**: the government lists and our test results. No visitor's offer is stored there.
- **Workers AI**: Gemma 4 26B for reading and translating, gpt-oss-120b for the Challenger and as the backup.
- **Groq** (optional): runs the Challenger's gpt-oss-120b, which costs more than half of a check on Cloudflare. When Cloudflare's daily allowance is used up, all seven agents move there, spread over gpt-oss-120b, gpt-oss-20b and Qwen 3.8 27B, because each model has its own small daily limit. If Groq refuses, is slow or has no key, Cloudflare does the work. Test runs use Cloudflare only, except where the results say otherwise.
- **The page** (`web/`): plain HTML, CSS and JavaScript with no libraries.

`src/engine.js` has no Cloudflare code in it. The same function runs in the tests, in the test runs and for real visitors.

## When the offer is a link

Code opens the page, once, with no cookies and no sign-in. It refuses inside addresses, IP numbers and ports, and checks every redirect again. It keeps the words a visitor would see and drops menus, code, hidden text and the site's other jobs. The person sees those words on the ticket, and they go through the same checks as a pasted message. If the page needs a sign-in or won't open, nothing is checked, and the page asks for the words or a screenshot.

## Limits we know about

- We hold lists for four countries. For everyone else the answer says so.
- The list of danger places comes from an embassy warning, a May 2025 report and Amnesty International. New places won't be on it.
- A licensed agency can still send someone into a trap. No list can show that in advance.
- A linked page can show our reader something other than what it shows a person. The ticket prints the words we read, so they can be compared.
- We can't prove who is typing. We compare every phone and payment number with the government's record and give the agency's official number to call. An insider, an out-of-date number, or a scammer who copies the real number and nothing else gets past that check, so the call is the step that settles it.
- The fixed lines in seven languages were written with AI help and not yet checked by native speakers.
