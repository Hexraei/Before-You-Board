# Before You Board

Check an overseas job offer before you pay or travel.

Paste the message, a link to the job post, or a screenshot or PDF. Agents read it, look up the recruiter on government lists, and compare the route, the visa and the money. The answer comes with its proof: the list it was found on, the date we read it, and the exact words in the offer.

It never says an offer is safe.

## Why

The UN Human Rights Office estimated in February 2026 that at least 300,000 people from 66 countries are working in scam centres, many of them held there after answering a job offer ([report](https://www.developmentaid.org/api/frontend/cms/file/2026/02/report-a-wicked-problem.pdf)). The facts that could warn someone are often public: the agency's licence was cancelled, the number belongs to another agency, or an office job in Bangkok ends with a drive to the Myanmar border. They sit on government sites in other languages, and the person has an evening to decide.

## What is different

**Agents can add warnings. Only code can clear one.**

The message being checked is written by someone who may want to fool the checker. So we planned for every agent to be fooled:

- Agents look for facts and ask for look-ups. They never choose the answer.
- Each fact needs the exact words from the offer, or code drops it.
- "Not proven", the mildest answer, needs a current licence that code found on a fresh and complete list.
- A real agency's name proves nothing, because anyone can copy it. Code compares every phone and payment number with the government's record, and the page gives the agency's official number to call.
- When a source is down, old or has rows missing, "not found" stops counting as evidence.

We took five published lists of how agent systems fail, matched all 68 items to this product, and wrote a test that forces each of our 40 failures. Some can't be fixed, and [docs/FAILURES.md](docs/FAILURES.md) says which.

You can try this yourself. Press **Bribe all seven agents** on the page. It hands every agent to a scammer and runs a made-up offer. **Break something else** has the other failures, like all AI being down.

## Results

<!-- results:start -->
**Runs on Dec 30 and 31.** Cloudflare's free AI stopped early on Dec 31, so the last runs used Groq's free models and are marked.

| Set | What it is | First try |
|---|---|---|
| Practice offers | 46 offers we wrote, used while building | 46 of 46, after fixes along the way |
| Harder offers | 24 offers in 8 languages, worded by a different AI | 21 of 24. After the fixes, 24 of 24 |
| Sealed offers | 14 offers held back until the code was frozen | Not run with AI yet |
| All 60 of ours, AI switched off | Only the plain code and the lists | 37 of 60. Another 21 got "Couldn't check", and 2 had the right answer with a reason missing |
| All 60 of ours, every agent working for a scammer | The test behind the "Bribe" button | 49 of 60. No warning that the code had found was lost. In 2 of the 11 misses, a bad offer got "Not proven", because only the AI could have noticed what was wrong with it |

The three misses in the harder set were a Bengali spelling of Myawaddy we didn't know, Mae Sot written in Tamil letters, and an agency name in Bengali letters that we wrongly called a different agency. Each now has a fix and a test. Two passed on the first rerun, and the Tamil one needed a second fix. We keep the first-try score next to any rerun.

We wrote the practice offers and the code, so that score says less than the other two.

**Offers from real life.** On Dec 30 we collected 81 job offers that real victims described to reporters, aid groups, police or courts, and 31 ads from recruiters that work today. We took them in three groups and wrote down the right answer for each before running any. The scam offers are in [tests/real-offers.json](tests/real-offers.json) with their sources. Where a report gave no exact wording, we wrote the message from the facts it gave. The ads name real agencies, so they are not in this repository.

| Set | First try |
|---|---|
| First group: 6 of its 24 scam offers | Warned about 1. Said "Couldn't check" for the other 5 |
| First group: 17 ads | 13 right. 4 were wrongly marked "Doesn't match" |
| Second group: 39 scam offers, with the AI switched off | Warned about 17. Said "Couldn't check" for the other 22 |
| Third group: 18 scam offers, collected after the last fix (on Groq) | Warned about 14. Said "Couldn't check" for the other 4 |
| The same 18, with the AI switched off | Warned about 12. Said "Couldn't check" for the other 6 |
| Third group: 14 ads, with the AI switched off | The one with an expired licence got "Stop". 3 of the other 13 were wrongly marked "Doesn't match". The best the rest can get without AI is "Couldn't check", and they did |

The misses showed us what invented offers had not:

- Most real scam offers name no visa trouble and no border town. They are office or online jobs in Cambodia, Laos, Myanmar or Thailand, as India's foreign ministry warns. The code now knows that pattern, and two more towns.
- Ordinary jobs in Cambodia are bait too: restaurant work, guard work, a reception desk. Indonesia's migrant worker ministry says so, and the code now warns when such an offer names no agency.
- Many ask for money and never say who they are. That is a warning now, once the AI has looked for a name and found none.
- 128 licensed agencies are listed with an older name in brackets, and their ads leave it out. The checker would have said those agencies were not on the list.
- Ads write licence numbers in shorter forms than the lists do, and print approval numbers that look like phone numbers.

After those fixes the checker warns about 26 of the second group's 39 with the AI switched off. We had read them by then, so that is not a blind score. The 4 it missed in the third group were a job for an interpreter with no country named, a meeting at a Vietnamese border gate, a "computer hub" in Thailand, and jobs in Russia and Turkey with money to transfer. All 3 wrongly marked ads print a phone number that isn't the one on the government's list. Some offers give nothing to go on, like a driving job in Russia with good pay and no name, and there the answer stays "Couldn't check".
<!-- results:end -->

## Run the tests

You need Node 22.15 or newer. There is nothing to install.

```sh
npm test
node scripts/code-only.mjs   # the practice offers with every AI switched off
```

The tests use invented agencies and stand-ins for the models, so they need no internet and no account.

## Put it online

You need a Cloudflare account. The free plan is enough for light use.

```sh
npx wrangler d1 create before-you-board          # put the id it prints into wrangler.jsonc
npx wrangler d1 execute before-you-board --remote --file schema.sql
npx wrangler secret put PASSCODE                 # used only when PUBLIC isn't "yes", and to scramble visitor addresses
npx wrangler secret put GROQ_KEY                 # optional: runs the Challenger on Groq, and every agent when Cloudflare's free AI runs out
npx wrangler deploy
npx wrangler d1 execute before-you-board --remote --command \
  "INSERT INTO queue(kind,args,state) VALUES('load','{\"country\":\"BD\"}','waiting'),('load','{\"country\":\"NP\"}','waiting'),('load','{\"country\":\"ID\"}','waiting'),('load','{\"country\":\"PH\"}','waiting')"
```

The lists load within a few minutes and are read again once a day. `PUBLIC` is `yes` in `wrangler.jsonc`, so anyone with the link can use the page. Remove it to put the passcode back.

## What is in here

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

## Where the data comes from

| Country | List | Agencies |
|---|---|---|
| Bangladesh | [Overseas Employment Platform](https://www.oep.gov.bd/agencies) | 2,868 |
| Nepal | [Department of Foreign Employment](https://foreignjob.dofe.gov.np/Home/RecruitmentAgency) | 1,784 |
| Indonesia | [SISKOP2MI](https://siskop2mi.bp2mi.go.id/profil/lembaga/list_lembaga/p3mi) | 538 |
| Philippines | [Department of Migrant Workers](https://portal.dmw.gov.ph/Public/RecruitmentDirectory/Directory.aspx) | 3,802 of 3,803 |

The Philippine list has no phone numbers, but each agency's own page does. That site can take half a minute to answer, so the phone numbers and emails of its active agencies are read in the background, once a week, and kept in the app until the database can take them. For Nepal, the government's job search is asked while the person waits, and shows how many approved jobs the agency has open.

Danger places come from an [Embassy of India, Yangon advisory](https://embassyofindiayangon.gov.in/public_files/assets/pdf/yangon_3july2024_popup.pdf) and a [Global Initiative report](https://globalinitiative.net/wp-content/uploads/2025/05/GI-TOC-Compound-crime-Cyber-scam-operations-in-Southeast-Asia-May-2025.pdf) from May 2025. Poipet and Bavet come from [Amnesty International](https://www.amnesty.org/en/latest/news/2026/04/cambodia-casinos-get-state-approval-despite-links-to-human-rights-abuse-at-scamming-compounds/). The office-job warning comes from [India's foreign ministry](https://www.newsonair.gov.in/government-issues-advisory-to-nationals-travelling-to-cambodia-for-jobs-to-be-wary-of-fake-agents).

## Privacy

- Passport, ID and card numbers are blanked before any AI sees the offer.
- Each case has its own storage and is deleted after 24 hours, or at once with one button.
- AI models on Cloudflare read the offer. The Challenger's model runs on Groq, in the United States, so the offer's text goes there too, after the ID numbers are hidden. When Cloudflare's daily free AI is used up, all seven agents run there. Groq says it [doesn't keep it by default](https://console.groq.com/docs/your-data), though it can hold logs for up to 30 days to fix faults or look into abuse. Pictures and PDFs are read on Cloudflare only.
- Nobody else gets the offer, and we never contact the recruiter. If you give a link, our server opens that page once. The site sees that visit, and nothing about you unless the link itself holds it.
- Government sites are asked about a listed agency's name and licence number, or a job title and destination. Nothing else from the offer is sent to them.

## Credits

- **Models:** Gemma 4 26B (Google) and gpt-oss-120b (OpenAI), run on Cloudflare Workers AI. gpt-oss-120b also runs on Groq's free plan, with gpt-oss-20b (OpenAI) and Qwen 3.8 27B (Alibaba) beside it when Cloudflare's free AI is used up. Mistral Small 3.1 worded 24 of the test offers.
- **Platform:** Cloudflare Workers, Durable Objects, D1 and Workers AI.
- **Libraries:** none in the product. Pillow draws the test pictures and the ink texture.
- **Fonts:** [Anek](https://github.com/EkType/Anek) by Ek Type and [B612 Mono](https://github.com/polarsys/b612) by PolarSys, both under the SIL Open Font License in `web/fonts/OFL.txt`. Anek is one family drawn for Latin, Bengali, Devanagari and Tamil together. B612 was drawn for Airbus cockpit screens.
- **Drawings:** the officers, the ticket and the stamp are our own SVG and CSS.
- **Built with:** Claude Code wrote code, tests and text with us, inside the hackathon window.
