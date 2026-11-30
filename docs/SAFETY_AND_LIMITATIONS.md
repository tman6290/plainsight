# Safety, Privacy and Limitations Statement

Organisers' template (`docs/05_templates/SAFETY_AND_LIMITATIONS.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Bunmi, with Tofa on the technical rows. Final by Fri 11 Dec 2026. Status: template with notes. Tick a compliance box only after someone checked it.

Required for submission. Be candid: honest limits score better than hidden ones.

## 1. Compliance with hackathon rules
- [ ] No live/institutional system accessed or tested
- [ ] Only synthetic, public or authorised data
- [ ] Nonpartisan; no persuasion or microtargeting
- [ ] Human oversight for consequential decisions

## 2. Risk register
| Risk | Who could be harmed | Likelihood | Impact | Mitigation | Residual |
|---|---|---|---|---|---|
| False positive (e.g. legitimate content flagged) | | | | | |
| False negative | | | | | |
| Bias against language/group | | | | | |
| Privacy breach / re-identification | | | | | |
| Misuse by bad actors | | | | | |
| Adversarial manipulation | | | | | |
| Over-reliance by users | | | | | |

## 3. Privacy and data protection
Personal data collected (if any), lawful basis, consent, minimisation, retention, deletion, access controls, anonymisation methods.

## 4. Known limitations
What the system cannot do; conditions where it fails; performance gaps by language/region.

## 5. Conditions for further testing
Approvals needed, independent security review, user research, legal review, partner sign-off, sample size for validation.

## 6. Statement
"This prototype is not approved for operational electoral deployment." Signed: <team rep>, <date>

## Notes so far (28 Nov 2026)

Limits the team already knows. Move each into the right section above and keep the wording plain.

- A signature proves which device sent a report and that nobody changed it since. It says nothing about the truth of the report.
- The app makes tampering visible and costly. People choose how to act on the evidence.
- A browser-held key is weaker than a phone's hardware keystore. Roadmap: a native wrapper with hardware-backed keys.
- iPhones lack background upload. The app sends its queue each time it opens.
- A voice recording identifies its speaker until deletion. Audio goes after review.
- The coordinator knows who received each invite. Anonymity holds towards outsiders and in exports, and stops at the observer group's own coordinator.
- Accuracy differs by language. Publish the per-language table, the weakest language included.
- The tamper check detects an edit and cannot prevent one.
- A rewrite of the log before the first published checkpoint goes unseen.
- No accredited observer has used the prototype in the field. No independent security review has taken place.
