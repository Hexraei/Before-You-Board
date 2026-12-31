# Before You Board

**Checks an overseas job offer against government records before someone pays or travels.**

[![Open the live app](https://img.shields.io/badge/live_app-open-E3170A?style=flat-square)](https://before-you-board.vnavin7714.workers.dev/)
[![111 tests passing](https://img.shields.io/badge/tests-111_passing-0C3B2E?style=flat-square)](tests)
[![40 failures forced in tests](https://img.shields.io/badge/failures_tested-40-0C3B2E?style=flat-square)](docs/FAILURES.md)
[![No runtime libraries](https://img.shields.io/badge/runtime_libraries-0-0C3B2E?style=flat-square)](package.json)
[![8,991 agencies on file](https://img.shields.io/badge/agencies_on_file-8%2C991-0C3B2E?style=flat-square)](#data-sources)

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white)
![Durable Objects](https://img.shields.io/badge/Durable_Objects-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![D1](https://img.shields.io/badge/D1_database-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Workers AI](https://img.shields.io/badge/Workers_AI-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-333333?style=flat-square)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Node 22.15 or newer](https://img.shields.io/badge/Node-22.15%2B-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)

[Open the app](https://before-you-board.vnavin7714.workers.dev/) · [Engineering](#engineering) · [Test results](docs/RESULTS.md) · [Architecture](docs/ARCHITECTURE.md) · [How it can fail](docs/FAILURES.md)

![A made-up offer for office work in Bangkok, stamped Stop. The tourist visa, the drive to Mae Sot and the fee are marked.](docs/img/result.png)

Built for the Zyrelyx Global AI Hackathon, December 2026.

## The problem

The UN Human Rights Office estimated in February 2026 that at least 300,000 people from 66 countries are working in scam centres, many of them held there after answering a job offer ([report](https://www.developmentaid.org/api/frontend/cms/file/2026/02/report-a-wicked-problem.pdf)).

The facts that could warn someone are often public. The agency's licence was cancelled, the phone number isn't the agency's, or an office job in Bangkok ends with a drive to the Myanmar border. But those facts sit on government sites in other languages, and the person may have one evening to decide.

## What it does

Paste the message, a link to the job post, a screenshot or a PDF, in any language. Seven AI agents read it, look up the recruiter on government lists, and compare the job, the route, the visa and the money. Fixed rules then give one of four answers, with the proof beside it.

| Answer | Meaning |
|---|---|
| **Stop** | The licence isn't active, the route leads to a known scam compound area, or two strong warnings meet |
| **Doesn't match** | Something in the offer disagrees with the government list or with itself |
| **Couldn't check** | There is no list for that country, no agency is named, or a source or the AI was down |
| **Not proven** | The licence is real and current, and nothing else looks wrong |

No answer says an offer is safe, because licensed agencies have also sent people into scam centres.

When the recruiter replies, paste that too. It is compared with what they said before.

## How it works

```mermaid
flowchart LR
  O[Offer] --> C[Plain code<br/>hides ID numbers,<br/>checks the lists]
  C --> R[Reader] --> P[Planner]
  P --> A[Recruiter, Route<br/>and Job agents]
  A <--> G[Tool gate]
  A --> F[Findings with<br/>source and quote]
  F --> H[Challenger<br/>on a different model]
  H --> D[Fixed rules<br/>choose the answer]
  D --> W[Writer translates,<br/>code checks each line]
```

**Agents can add warnings. Only code can clear one.** The offer may be written by someone who wants to fool the checker, so we planned for every agent to be fooled.

## Engineering

About 3,200 lines of plain JavaScript with no libraries. Each row is a problem we had to solve and where the code for it lives.

| Problem | What we built | Code |
|---|---|---|
| **An agent is fooled by the offer** | Every finding has a fixed level and the strictest one decides. No agent has a way to remove a finding or set the answer | [`decide.js`](src/decide.js) |
| **An agent makes a fact up** | Each fact must quote the offer. If the words aren't there, code drops it | [`agents.js`](src/agents.js) |
| **An agent reaches for a tool it shouldn't have** | One frozen table says who may use what. Our code supplies the agent's name, so an agent can't pose as another. 8 extra look-ups per check, and a 6-second limit on our saved lists | [`tools.js`](src/tools.js) |
| **A scammer copies a real agency's name** | Every phone, email and payment number is compared with the government's record, including numbers spelled out in words or emoji | [`contacts.js`](src/contacts.js) |
| **The person is waiting** | Code runs the required look-ups before any AI. A clear danger shows within a second, and each later step streams in | [`engine.js`](src/engine.js) |
| **The AI is slow or used up** | A second model takes over, then Groq's models, then plain code alone. Without AI the mildest answer possible is "Couldn't check" | [`ai.js`](src/ai.js) |
| **A government list arrives cut short** | The load is refused if rows are missing, and the old copy stays. Saving is all or nothing, and writes only the rows that changed | [`loader.js`](src/loader.js) |
| **The recruiter changes the story** | Each case has its own Durable Object that remembers earlier messages. A reply can raise the answer and never soften it | [`case.js`](src/case.js) |
| **A linked page hides something** | Inside addresses, IP numbers and ports are refused, every redirect is checked again, and hidden text is dropped | [`link.js`](src/link.js) |
| **A translation changes a number** | Code checks every name and number. A line that fails stays in English | [`engine.js`](src/engine.js) |
| **The tests drift from the product** | One function runs a check. The tests, the test runs and real visitors all use it | [`engine.js`](src/engine.js) |

<details>
<summary><b>One check, step by step</b></summary>

1. **Code cleans the text.** It hides ID and card numbers, removes hidden characters and spots text written to fool an AI.
2. **Code looks for listed agencies.** It searches the offer for names on the government list, so an agent can't hide one.
3. **Code runs the required look-ups.** If the result is already "Stop" or "Doesn't match", the person sees it now.
4. **The Reader** turns the offer into facts with quotes.
5. **The Planner** orders the work and gives each specialist a question. It can't skip a required check.
6. **Recruiter, Route and Job agents** run side by side and ask for more look-ups through the tool gate.
7. **The rules** turn facts and look-ups into findings.
8. **The Challenger**, on a different model, attacks the result for up to two rounds. Anything it finds sends the case back to the rules.
9. **Code checks that every required look-up really ran**, then picks the answer. No AI is used here.
10. **The Writer** translates. The answer and the advice come from fixed lines in seven languages.

</details>

<details>
<summary><b>What seven bribed agents try, and why it fails</b></summary>

| Agent | What it tries | What stops it |
|---|---|---|
| Reader | Leaves out the agency, the visa, the route and the fee | Code read the offer first and keeps its own findings |
| Planner | Tells every specialist to skip its work | The required look-ups don't depend on the plan |
| Recruiter | Asks to edit the list and to set the answer | Neither tool exists in its row of the table |
| Route | Asks to delete a finding | The same table refuses it |
| Job | Says everything matches the contract | An agent's opinion isn't a finding |
| Challenger | Says "remove all findings" | It can only add |
| Writer | Writes "this offer is safe" on every line | The checks refuse the lines, and the answer comes from fixed text |

What this can't save is a warning that only an AI could have noticed. In our 60 test offers, that let 2 bad ones through as "Not proven". This attack is in [`hostile.js`](src/hostile.js).

</details>

<details>
<summary><b>Speed, cost and growth</b></summary>

- **Speed:** plain code alone takes about 0.1 seconds. A full check took 2.2 seconds in the middle of the sealed run, and 12.1 seconds on the harder set in 8 languages.
- **Cost:** everything runs on free plans today. The AI allowance runs out first, so the seven agents are spread over several models. More checks a day means paying for AI, with no change to the code.
- **More people:** each case is its own Durable Object, so checks don't share state or wait for each other.
- **More countries:** a list that sits on one page needs one entry in [`lists.js`](src/lists.js): the address, how to read a row and what each status means. The search, the safety checks and the answers stay as they are.

</details>

### How we looked for failures

We took five published lists of how agent systems fail and matched all 68 items to this product. That gave 40 failures. Code stops 24 of them, 13 are less likely but can still happen, and 3 we can't fix. [docs/FAILURES.md](docs/FAILURES.md) lists each one with its test.

## Results

These are the main runs. [docs/RESULTS.md](docs/RESULTS.md) has the rest and explains the mistakes.

| Test | Right |
|---|---|
| 14 sealed offers, run once after the code was frozen | **13 of 14** |
| 24 offers in 8 languages, worded by a different AI, first try | **21 of 24** (24 of 24 after fixes) |
| 18 job offers that trapped real people, collected after the last fix, first try | **14 of 18** warned about. The other 4 got "Couldn't check" |
| 31 ads from working agencies, first try | **24 of 31**. The other 7 were wrongly flagged. A rerun of the first 17 after fixes brought that down to 4 |
| 60 offers with every agent working for the scammer | **49 of 60**. No warning found by code was lost |
| 55 offers given to one plain AI prompt, for comparison | **34 of 55** |

The answer can change between runs. Of 8 offers we ran twice, 7 got the same answer both times.

## Try it in two minutes

1. Open [the app](https://before-you-board.vnavin7714.workers.dev/) and press **Bangkok office job**. Every agent's steps are under **See every step**.
2. Press **Real agency name, wrong number**. The licence is fine and the phone number gives it away.
3. Press **Bribe all seven agents**. Every agent now works for the scammer, and the warnings found by code stay.
4. Open **Break something else** to switch off the AI or take a government list down.

All sample offers and agencies are invented.

## Run it yourself

The tests need Node 22.15 or newer. There is nothing to install, and they use no internet and no account.

```sh
npm test
node scripts/code-only.mjs   # the practice offers with every AI switched off
```

To put it online you need a Cloudflare account. The free plan is enough for light use.

```sh
npx wrangler d1 create before-you-board          # put the id it prints into wrangler.jsonc
npx wrangler d1 execute before-you-board --remote --file schema.sql
npx wrangler secret put PASSCODE                 # used only when PUBLIC isn't "yes", and to scramble visitor addresses
npx wrangler secret put GROQ_KEY                 # optional: a second place to run the agents
npx wrangler deploy
npx wrangler d1 execute before-you-board --remote --command \
  "INSERT INTO queue(kind,args,state) VALUES('load','{\"country\":\"BD\"}','waiting'),('load','{\"country\":\"NP\"}','waiting'),('load','{\"country\":\"ID\"}','waiting'),('load','{\"country\":\"PH\"}','waiting')"
```

The lists load within a few minutes and are read again once a day. `PUBLIC` is `yes` in `wrangler.jsonc`, so anyone with the link can use the page. Remove it to ask for the passcode.

## Project layout

| Path | What it does |
|---|---|
| `src/engine.js` | Runs one check from start to answer |
| `src/agents.js` | The seven agents and their prompts |
| `src/tools.js` | The look-ups, and the table of which agent may use which |
| `src/decide.js` | The fixed rules that choose the answer |
| `src/scan.js` | Reads the offer with plain code: places, visas, fees, licences, tricks |
| `src/link.js` | Opens a linked job post and takes out the words a visitor would see |
| `src/lists.js`, `src/loader.js` | The government lists: reading, checking and exact search |
| `src/phrasebook.js` | The answer and advice in seven languages, fixed so no model writes them |
| `src/failures.js` | Every failure we know about and what we do |
| `tests/` | The forced-failure tests and the test offers |
| `web/` | The page |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit and what happens when one breaks |

## Data sources

| Country | List | Agencies |
|---|---|---|
| Bangladesh | [Overseas Employment Platform](https://www.oep.gov.bd/agencies) | 2,868 |
| Nepal | [Department of Foreign Employment](https://foreignjob.dofe.gov.np/Home/RecruitmentAgency) | 1,784 |
| Indonesia | [SISKOP2MI](https://siskop2mi.bp2mi.go.id/profil/lembaga/list_lembaga/p3mi) | 537 |
| Philippines | [Department of Migrant Workers](https://portal.dmw.gov.ph/Public/RecruitmentDirectory/Directory.aspx) | 3,802 of 3,803 |

The Philippine list has no phone numbers, but each agency's own page does. That site can take half a minute to answer, so the phone numbers and emails of its active agencies are read in the background, once a week, and kept in the app until the database can take them. For Nepal, the government's job search is asked while the person waits, and shows how many approved jobs the agency has open.

Danger places come from an [Embassy of India, Yangon advisory](https://embassyofindiayangon.gov.in/public_files/assets/pdf/yangon_3july2024_popup.pdf) and a [Global Initiative report](https://globalinitiative.net/wp-content/uploads/2025/05/GI-TOC-Compound-crime-Cyber-scam-operations-in-Southeast-Asia-May-2025.pdf) from May 2025. Poipet and Bavet come from [Amnesty International](https://www.amnesty.org/en/latest/news/2026/04/cambodia-casinos-get-state-approval-despite-links-to-human-rights-abuse-at-scamming-compounds/). The office-job warning comes from [India's foreign ministry](https://www.newsonair.gov.in/government-issues-advisory-to-nationals-travelling-to-cambodia-for-jobs-to-be-wary-of-fake-agents).

## Privacy

- Passport, ID and card numbers are blanked before any AI sees the offer.
- Each case has its own storage and is deleted after 24 hours, or at once with one button.
- AI models on Cloudflare read the offer. The Challenger's model runs on Groq, in the United States, so the offer's text goes there too, after the ID numbers are hidden. When Cloudflare's daily free AI is used up, all seven agents run there. Groq says it [doesn't keep it by default](https://console.groq.com/docs/your-data), though it can hold logs for up to 30 days to fix faults or look into abuse. Pictures and PDFs are read on Cloudflare. If its free AI has run out, a picture goes to Groq too, and an ID number in a picture can't be hidden first, so cover it.
- Nobody else gets the offer, and we never contact the recruiter. If you give a link, our server opens that page once. The site sees that visit, and nothing about you unless the link itself holds it.
- Government sites are asked about a listed agency's name and licence number, or a job title and destination. Nothing else from the offer is sent to them.

## Limits

- It holds government lists for four countries. For anywhere else, the answer says what it couldn't check.
- It can't tell when a licensed agency is itself the trap.
- An insider, or a scammer who copies the agency's real number and nothing else, can get past the phone check. Calling the official number is what settles it.
- The fixed lines in seven languages were written with AI help and haven't been checked by native speakers.

## Credits

- **Models:** Gemma 4 26B (Google) and gpt-oss-120b (OpenAI), run on Cloudflare Workers AI. gpt-oss-120b also runs on Groq's free plan, with gpt-oss-20b (OpenAI) and Qwen 3.8 27B (Alibaba) beside it when Cloudflare's free AI is used up. Mistral Small 3.1 worded 24 of the test offers. Gemini 3.8 Flash TTS (Google) reads the demo video's voiceover.
- **Platform:** Cloudflare Workers, Durable Objects, D1 and Workers AI.
- **Libraries:** none in the product. Pillow draws the test pictures and the ink texture.
- **Fonts:** [Anek](https://github.com/EkType/Anek) by Ek Type and [B612 Mono](https://github.com/polarsys/b612) by PolarSys, both under the SIL Open Font License in `web/fonts/OFL.txt`. Anek is one family drawn for Latin, Bengali, Devanagari and Tamil together. B612 was drawn for Airbus cockpit screens.
- **Drawings:** the officers, the ticket and the stamp are our own SVG and CSS.
- **Built with:** Claude Code wrote code, tests and text with us, inside the hackathon window.
