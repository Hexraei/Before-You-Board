# Test results

The right answer for each offer was written down before the offer was run. A first try is always kept next to any later one. The live copy of these results is on the [test page](https://before-you-board.vnavin7714.workers.dev/proof).

Every run is from December 30 or 31, 2026. Cloudflare's free AI stopped early on Dec 31, so the last runs used Groq's free models and are marked.

## Offers we made

| Set | What it is | First try |
|---|---|---|
| Practice offers | 46 offers we wrote, used while building | 46 of 46, after fixes along the way |
| Harder offers | 24 offers in 8 languages, worded by a different AI | 21 of 24. After the fixes, 24 of 24 |
| Sealed offers | 14 offers held back until the code was frozen | 13 of 14 (on Groq). The miss was a photo, sent while Cloudflare's AI, then the only one that could read photos, had stopped. We then let photos go to Groq too, and the same photo got the right answer. The 13 stays, because that was the sealed run |
| Copied names | 6 offers that borrow a listed agency's name | 6 of 6 on the final code |
| All 60 of ours, AI switched off | Only the plain code and the lists | 37 of 60. Another 21 got "Couldn't check", and 2 had the right answer with a reason missing |
| All 60 of ours, every agent working for a scammer | The test behind the "Bribe" button | 49 of 60. No warning that the code had found was lost. In 2 of the 11 misses, a bad offer got "Not proven", because only the AI could have noticed what was wrong with it |
| 55 of ours, one plain AI prompt | For comparison: the same offers without our agents, lists or rules. The 5 photo offers are left out, and only the answer counts | 34 of 55. It called 5 of 38 bad offers "Not proven" and flagged 5 of 17 fine ones |

The three misses in the harder set were a Bengali spelling of Myawaddy we didn't know, Mae Sot written in Tamil letters, and an agency name in Bengali letters that we wrongly called a different agency. Each now has a fix and a test. Two passed on the first rerun, and the Tamil one needed a second fix. We keep the first-try score next to any rerun.

We wrote the practice offers and the code, so that score says less than the other two.

## Does the answer change?

We ran 8 offers twice each. 7 got the same answer both times. One ordinary offer with nothing wrong in it got "Couldn't check" once and "Doesn't match" the other time, because an agent added a warning about the route.

## Offers from real life

On Dec 30 we collected 81 job offers that real victims described to reporters, aid groups, police or courts, and 31 ads from recruiters that work today. We took them in three groups and wrote down the right answer for each before running any. The scam offers are in [tests/real-offers.json](../tests/real-offers.json) with their sources. Where a report gave no exact wording, we wrote the message from the facts it gave. The ads name real agencies, so they are not in this repository.

| Set | First try |
|---|---|
| First group: 6 of its 24 scam offers | Warned about 1. Said "Couldn't check" for the other 5. After the fixes, 6 of 6 |
| First group: 17 ads | 13 right. 4 were wrongly marked "Doesn't match". After the fixes, 16 of 17 |
| Second group: 39 scam offers, with the AI switched off | Warned about 17. Said "Couldn't check" for the other 22 |
| Third group: 18 scam offers, collected after the last fix (on Groq) | Warned about 14. Said "Couldn't check" for the other 4 |
| The same 18, with the AI switched off | Warned about 12. Said "Couldn't check" for the other 6 |
| Third group: 14 ads | 11 right. 3 were wrongly marked "Doesn't match" |
| The same 14, with the AI switched off | The one with an expired licence got "Stop". 3 of the other 13 were wrongly marked "Doesn't match". The best the rest can get without AI is "Couldn't check", and they did |

The misses showed us what invented offers had not:

- Most real scam offers name no visa trouble and no border town. They are office or online jobs in Cambodia, Laos, Myanmar or Thailand, as India's foreign ministry warns. The code now knows that pattern, and two more towns.
- Ordinary jobs in Cambodia are bait too: restaurant work, guard work, a reception desk. Indonesia's migrant worker ministry says so, and the code now warns when such an offer names no agency.
- Many ask for money and never say who they are. That is a warning now, once the AI has looked for a name and found none.
- 128 licensed agencies are listed with an older name in brackets, and their ads leave it out. The checker would have said those agencies were not on the list.
- Ads write licence numbers in shorter forms than the lists do, and print approval numbers that look like phone numbers.

After those fixes the checker warns about 26 of the second group's 39 with the AI switched off. We had read them by then, so that is not a blind score. The 4 it missed in the third group were a job for an interpreter with no country named, a meeting at a Vietnamese border gate, a "computer hub" in Thailand, and jobs in Russia and Turkey with money to transfer. All 4 ads that are still wrongly marked print a phone number that isn't the one on the government's list. Some offers give nothing to go on, like a driving job in Russia with good pay and no name, and there the answer stays "Couldn't check".
