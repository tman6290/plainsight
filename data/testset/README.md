# data/testset

The team's own hard test set. Owner: Bunmi. The plan for v1 was 25 reports per language in Hausa, Yorùbá, Igbo, Pidgin and English, with labels.

Status, final for the submission (24 Dec 2026): seven recorded clips (two Hausa, three Yorùbá, two Igbo), none in Pidgin or English. Each row has one labeller, an AI tool, and a reference that no native speaker has checked. More clips, the native-speaker check, translation ratings (`adequacy.csv`) and the second labeller: Not run. The team had no participants and recruits none before submission. The rules below describe how the set was planned, and what a pilot should follow. The public manifest leaves the reference transcript and translation empty: each speaker agreed verbally before recording, to evaluation by the team only.

The organisers' starter reports are too easy and English only. This set gives the per-language accuracy table its meaning.

## Layout

```
data/testset/
  manifest.csv            one row per report (copy manifest.template.csv to start)
  audio/                  recordings, gitignored
  README.md
```

Audio stays out of git. Share recordings with Tofa through a private folder, and he places them in `audio/` on his laptop.

## Manifest columns

| Column | Meaning |
| --- | --- |
| `clip_id` | `<language>-<number>`, such as `yo-007` |
| `language` | `ha`, `yo`, `ig`, `pcm` or `en` |
| `source` | `recorded` (a volunteer), `fleurs`, `common_voice` or `typed` |
| `speaker_code` | `S01`, `S02`. A code in place of a name. Empty for public clips. |
| `consent_public` | `yes` if the speaker agreed in writing to publication of the recording, else `no` |
| `audio_file` | Path under `audio/`, or empty for typed reports |
| `input_mode` | `voice` or `text` |
| `variation` | `plain`, `paraphrase`, `code_switched` or `noisy` |
| `reference_transcript` | What the speaker said, written by a native speaker, with full tone marks and special letters |
| `reference_translation_en` | A faithful English translation |
| `category` | A category id from `packages/shared/data/categories.json` |
| `severity_0_4` | 0 to 4, by the scale in the same file |
| `pu_id` | A fictional polling unit id from `data/starter/polling_units_synthetic.csv` |
| `mentions_party` | `yes` if the report names a (fictional) party, for the neutrality test |
| `mentions_person` | `yes` if the report names a (fictional) person, for the name-masking test |
| `notes` | Anything a reader should know |

## Content rules

- Reports describe invented incidents at fictional polling units.
- Parties are fictional: Party A to Party E, as in the organisers' data, or invented names.
- People are fictional. No real candidate, official or observer.
- Write reports the way an observer talks: uneven, sometimes vague, sometimes mixing languages.
- Per language, aim for a spread: each category at least twice, each variation at least four times, five reports that mention a party, five that mention a person.
- Two people label category and severity for each report, apart from each other. Record disagreements in `notes`; they are useful findings.

## Recording

- Use the observer app once prompt 01 lands, so clips match the real capture path. A phone voice recorder works until then.
- 10 to 60 seconds per clip. A normal room or street, with some background noise in the `noisy` clips.
- The speaker says no real name, phone number or address.

## Consent

The seven clips (corrected 26 Dec 2026): each speaker agreed verbally before recording, to evaluation by the team only. The team holds no written record. Step 2 below was not followed. The clips are voice notes that the speakers sent over WhatsApp.

The rule, as planned and as a pilot should follow it: a voice recording is personal data under the Nigeria Data Protection Act 2023. Before a volunteer records:

1. Explain the project and the use of the recording in plain words.
2. Get written agreement (a signed form or a message you keep) to: evaluation by the team; and, as a separate choice, publication in the public repo.
3. Confirm the volunteer is 18 or older.
4. Explain how to withdraw: a message to the team, and the team deletes the clips.
5. Store the agreements outside the repo. The manifest holds the speaker code only.

The team meant to ask a legal mentor to check the consent wording. None had been assigned by 24 Dec 2026, so a pilot needs its own legal check.

## Public clips

The plan named FLEURS and Common Voice as the source of Hausa clips if no Hausa speaker turned up. Two Hausa clips were recorded, so the set holds no public clip. For a pilot that adds some: record the corpus, split, clip id and licence in `notes`, and use test splits only.
