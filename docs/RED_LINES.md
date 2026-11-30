# Red lines

Rules the prototype must hold. The organisers state that critical security, privacy, safety or legal concerns can exclude a project regardless of score.

Sources: the organisers' repo at commit `47ea94a` (`docs/01_technical_briefs/00_general_challenge_rules.md`, `track5_election_observation_accountability.md`, `docs/03_onboarding/onboarding_guide.md`) and the hackathon concept document. Checked on 28 Nov 2026. Re-check the repo and Slack before submission.

## General rules (all tracks)

| # | Rule | How the build holds it |
| --- | --- | --- |
| 1 | Nonpartisan. No campaign tech, voter persuasion, microtargeting or manipulation of participation. | Categories describe process events. Test data uses fictional parties. A party-swap test checks that a party name leaves the triage output unchanged. |
| 2 | No live systems. No testing of, or access to, live electoral systems or institutional infrastructure. Disqualifying. | The app calls our own API and our own model service. No INEC endpoint, portal or dataset appears in code, tests or docs. |
| 3 | Data: synthetic, public or expressly authorised only. Prefer anonymised or aggregated. No scraping of personal data. | Polling units come from the organisers' fictional set. Speech data comes from public corpora and from consenting volunteers. |
| 4 | Human oversight. Tools flag, assist or inform. They do not declare results, decide eligibility or auto-sanction people. | AI output is a suggestion with a confidence score. A coordinator confirms, corrects, merges or rejects each report. |
| 5 | Working prototype required. | The stack runs from the README with Docker Compose. |
| 6 | Document limits and safeguards. | `docs/SAFETY_AND_LIMITATIONS.md` and `docs/MODEL_CARD.md`. |
| 7 | Winning is not approval for operational deployment. | The README and the safety statement say so. |

## Track 5 red lines

| Rule | How the build holds it |
| --- | --- |
| No publishing unverified accusations naming individuals. | The app publishes nothing. Exports mask personal names by default. An export marks each report's review status. |
| No collection of reporter identity by default. | No name, phone number, email or IP address for observers. Enrolment uses a single-use invite and a device key. |
| No location precision that endangers observers. | The observer picks a polling unit from a list. The app requests no GPS position and stores no coordinates. |
| No partisan use. | See general rule 1. |

## Concept document rules

- **Privacy:** comply with the Nigeria Data Protection Act 2023. Collect the minimum personal data, store it securely, set retention and deletion rules. A voice recording is personal data: delete audio after review and record the deletion.
- **Human oversight:** name the human roles that review outputs, handle errors and respond to complaints.
- **Transparency:** document data sources, assumptions, model limits and how users should read each output.
- **Language:** submit everything in English.
- **Deployment:** any pilot needs separate written authorisation.

## Code of conduct

- Credit others' work and follow open-source licences.
- Disclose AI-tool assistance in the docs: `docs/AI_ASSISTANCE_LOG.md` records it from day 1.

## The tool does not

- declare or predict results;
- rule on fraud or name a wrongdoer;
- publish a report or an observer's identity;
- collect reports from the public (accredited observers only, by invite);
- delete a report.

## Checks before each merge

1. Does the change add a field that could identify an observer? Remove it.
2. Does the change send data to a third party? Ask Tofa, then document it.
3. Does the change let software act without a coordinator's decision? Redesign it.
4. Does new test data name a real person, a real party or a real polling unit? Replace it.
5. Does a new model or dataset carry a non-commercial or unclear licence? Drop it.
