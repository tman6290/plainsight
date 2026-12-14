# Problem statement

Owner: Bunmi. Draft by Sun 6 Dec, final by Wed 9 Dec 2026. Limit: one page. The rules ask for three things: which brief, which user, which pain.

Status: outline. The notes below come from the team's project brief. Replace them with final prose and cite a source for each factual claim about election-day practice.

## Which brief

Track 5, Election Observation and Citizen Accountability. Problem statements 5A (offline-first, multilingual, structured, timestamped reports), 5B (incident triage), 5C (evidence hygiene: timestamps and hashes without exposing identities) and 5E (feedback loop: the reporter sees that a report was received and handled).

## Which user

- **Observer:** an accredited observer deployed to a polling unit by an observer group.
- **Coordinator:** the person at the observer group who receives and reviews reports.

## Which pain

Notes to develop:

- Observers send reports in different languages, formats and levels of detail.
- Coordinators decide under time pressure which reports are complete, which repeat the same incident and which need follow-up.
- Observers who prefer Hausa, Yorùbá, Igbo or Pidgin, or who have low literacy, struggle to file detailed written reports.
- Networks drop at many polling units. Find a real source for this claim. The organisers' synthetic set models it (166 of 900 fictional units with no coverage, 210 with 2G only) and proves nothing about real units.
- A report that anyone could alter after the fact carries little weight as evidence.

## What the prototype does about it

One paragraph. Voice or text in five languages, offline filing, AI-prepared transcript, translation and category, a signed and logged record, a coordinator's decision on each report.

## What it leaves alone

It declares no results, rules on no fraud, publishes nothing and collects no reports from the public.

## Draft prose with sources

**DRAFT FOR BUNMI, 14 Dec 2026.** The Claude app wrote this section from the notes above and from two public sources it opened on 14 Dec. Nothing above it was changed. It needs Bunmi's judgement, wording and sign-off before it counts as the team's statement. Once she has made the text her own, delete the outline above, this note and the status line.

**Which brief.** Track 5, Election Observation and Citizen Accountability: problem statements 5A, 5B, 5C and 5E.

**Which user.** An accredited observer whom an observer group deploys to a polling unit, and the coordinator at that group who receives and reviews reports. Citizen observation in Nigeria runs at scale: for the presidential election of 25 February 2023, one group, Yiaga Africa, deployed 3,836 observers across all 774 local government areas, among them roving observers whose task was to capture critical incidents in and around polling units [1].

**Which pain.** Structured checklists already travel well. In 2019 the same group's observers sent 33,000 coded text messages on election day [2]. An incident is harder: it does not fit a code, it arrives in the observer's own words, and it matters most when it is urgent. The 2023 observers reported late officials, delayed openings and shortages of materials [1]. Each such report asks three things of a coordinator under time pressure: is it complete, does it repeat another report, and does it need follow-up.

Three assumptions shape the prototype. The team could not interview an observer group, so no source backs them yet, and the team states them as assumptions:

- An observer who prefers Hausa, Yorùbá, Igbo or Pidgin files a fuller report by voice than in written English.
- The network drops at many polling units, so a report must wait on the phone and send later. The organisers' synthetic data models this (166 of 900 fictional units with no coverage, 210 with 2G only). That is a model, not a measurement.
- A report that anyone could alter afterwards carries little weight as evidence.

**What the prototype does about it.** An observer speaks or types a report in one of five languages, with or without signal. The system prepares a transcript, an English translation, a category and a severity, each with a confidence score. The phone signs the report, the server logs it in a hash-chained audit log, and the observer gets a receipt that anyone can verify. A human coordinator confirms, corrects, merges or rejects each report, and the observer sees the outcome.

**What it leaves alone.** It declares no results, rules on no fraud, publishes nothing and takes no reports from the public.

Sources:

1. Yiaga Africa, Watching The Vote, statement on the 25 February 2023 presidential election: https://yiaga.org/?p=9470
2. National Democratic Institute, "Watching the Vote in Nigeria Answered Questions around Election Credibility" (2019 election): https://ndi.org/our-stories/watching-vote-nigeria-answered-questions-around-election-credibility
