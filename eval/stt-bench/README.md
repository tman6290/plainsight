# eval/stt-bench

A small benchmark for the transcription providers in `apps/api/src/services/stt`. It runs your own clips through each configured provider and prints word error rate (WER), character error rate (CER) and time, per provider and language.

It shows whether a provider beats the local models on our recordings, and by how much.

## Lay out the clips

Put clips in `eval/stt-bench/clips/`. Git ignores that folder: no recording and no reference text enters the repository.

```
eval/stt-bench/clips/
  yo/
    queue-01.webm
    queue-01.txt
  ha/
    late-opening.mp4
    late-opening.txt
```

- One folder per language code: `ha`, `yo`, `ig`, `pcm`, `en`.
- Beside each recording, a `.txt` file of the same name with the reference transcript: what the speaker said, in the language they said it, UTF-8.
- Recordings: `.webm`, `.mp4`, `.m4a`, `.ogg`, `.opus`, `.wav`, `.mp3` or `.flac`, at most 120 seconds. The local provider takes each. Azure gets `.webm`, `.mp4` and `.m4a` only; the run counts the rest as skipped.
- The run skips and counts a recording with no reference file.

Use clips the team may use: synthetic, public or recorded with the speaker's agreement (`docs/RED_LINES.md`, `data/testset/README.md`).

## Run it

From the repo root, in PowerShell or bash:

```
npm run dev:ai       # in a second terminal: the model service, for the local provider
npm run stt:bench
npm run stt:bench -- --clips path/to/another/folder
npm run stt:bench -- --counts counts.json   # also save edit counts per clip: clip names, no text
```

Needs no database and no running API.

- With no Azure key the run uses the local provider only and says so.
- With `AZURE_SPEECH_KEY` and `AZURE_SPEECH_ENDPOINT` set in `.env`, each supported clip also goes to Azure LLM Speech. The recording then leaves this machine for a Microsoft region in Europe, and the call may cost money. Pidgin never goes. Read `docs/SAFETY_AND_LIMITATIONS.md` before you set the key.
- `STT_PROVIDER` does not change what the benchmark runs. The run prints which provider the app would pick per language with today's settings.

## Read the output

```
Provider  Language                Clips  Failed  WER    CER    Time
local     ha                      2      0       52.7%  17.9%  1.7 s
local     yo                      3      0       84.5%  43.8%  1.7 s
local     ig                      3      0       76.4%  34.0%  1.3 s
local     yo, tone marks removed  3      0       74.8%  33.1%  1.7 s
local     all                     8      0       76.3%  36.5%  1.6 s
```

This is the run of 6 Dec 2026: the team's first eight clips, local models, GPU mode, references not checked by a native speaker.

- WER and CER are corpus-level: total edits over total reference length.
- The scorer normalises the text first, by the same rules as the speech bake-off. `apps/api/src/services/stt/score.ts` is a port of `eval/bakeoff/normalise.py` and `eval/bakeoff/metrics.py`, and `apps/api/test/stt.score.test.ts` pins it to the Python results.
- Yorùbá gets a second row with tone marks removed, as in the bake-off.
- Hausa gets a second row with all marks folded: hooked letters become plain letters, and diacritics and apostrophes go, on both sides. The sample above predates that row.
- Time is the mean per clip, as the provider reports it. For the local provider it is the speech model's own time, without translation and triage. For Azure it is the whole HTTP call, network included. Do not compare the two as like for like.
- A failed clip shows as a count and an error code. The run prints no transcript, no reference and no file name.

## Limits

- No confidence interval. With a handful of clips a difference of a few points means little.
- Digits count as written: "5" and "five" are different words.
- In the main Hausa row, hooked letters count as written. The scorer compares a reference typed without them against a model that writes them, and the other way round. The marks-folded row shows how much of the error that is.
- A reference that no native speaker has checked puts its own errors into the score. The check: Not run. The team had no participants and recruits none before submission.
- Azure LLM Speech ran once, on 22 Dec 2026: the 300 public FLEURS clips of the bake-off as WebM/Opus, from a test resource in North Europe that was deleted the same day. WER: Hausa 31.9%, Yorùbá 83.4% (40.5% with tone marks removed), Igbo 54.7% (99 clips; one call failed with a server error). Mean call: 0.8 to 1.6 s. `results/azure-fleurs-opus-2026-12-22.json` holds the edit counts per clip. None of the team's clips went to Azure.
