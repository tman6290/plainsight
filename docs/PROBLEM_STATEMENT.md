# Problem statement

Owner: Bunmi. One page, as the rules ask: which brief, which user, which pain.

## Which brief

Track 5, Election Observation and Citizen Accountability: problem statements 5A (offline-first, multilingual, structured, timestamped reports), 5B (incident triage), 5C (evidence hygiene: timestamps and hashes without exposing identities) and 5E (feedback loop: the reporter sees that a report was received and handled).

## Which user

An accredited observer whom an observer group deploys to a polling unit, and the coordinator at that group who receives and reviews reports. Citizen observation in Nigeria runs at scale. For the presidential election of 25 February 2023, one group, Yiaga Africa, deployed 3,836 observers across all 774 local government areas [1], among them 822 roving observers [4], and ran a critical incident desk to receive urgent messages from them [3].

## Which pain

Structured checklists already travel well. In 2019 the same group's observers sent 33,000 coded text messages on election day [2]. An incident is harder: it does not fit a code, it arrives in the observer's own words, and it matters most when it is urgent. In 2023 observers reported late officials, delayed openings and shortages of materials [1]. Each such report asks three things of a coordinator under time pressure: is it complete, does it repeat another report, and does it need follow-up.

Three assumptions shape the prototype. The team could not interview an observer group, so no source backs them yet, and we state them as assumptions:

- An observer who prefers Hausa, Yorùbá, Igbo or Pidgin files a fuller report by voice than in written English.
- The network drops at many polling units, so a report must wait on the phone and send later. The organisers' synthetic data models this (166 of 900 fictional units with no coverage, 210 with 2G only). That is a model, not a measurement.
- A report that anyone could alter afterwards carries little weight as evidence.

## What the prototype does about it

An observer speaks or types a report in one of five languages, with or without signal. The system prepares a transcript, an English translation, a category and a severity, each with a confidence score. The phone signs the report, the server logs it in a hash-chained audit log, and the observer gets a receipt that anyone can verify. A human coordinator confirms, corrects, merges or rejects each report, and the observer sees the outcome.

## What it leaves alone

It declares no results, rules on no fraud, publishes nothing and takes no reports from the public.

## Sources

1. Yiaga Africa, Watching The Vote, mid-day situational statement on the 25 February 2023 presidential election: https://yiaga.org/?p=9470
2. National Democratic Institute, "Watching the Vote in Nigeria Answered Questions around Election Credibility" (2019 election): https://ndi.org/our-stories/watching-vote-nigeria-answered-questions-around-election-credibility
3. Yiaga Africa, Watching The Vote, preliminary statement on the 2023 presidential election (26 February 2023): https://yiaga.org/wp-content/uploads/2023/05/Preliminary-Statement-2023-Presidential-Election.pdf
4. Blueprint, "2023: Yiaga Africa deploys 3,836 observers" (report of Yiaga Africa's pre-election briefing): https://blueprint.ng/2023-yiaga-africa-deploys-3836-observers/
