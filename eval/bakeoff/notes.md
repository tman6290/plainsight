## 5. Limits

Read the tables with these in mind.

- **Public clips decide.** The proposed winner and the bar use public clips only. The team's clips (source `testset`) are two or three per language, and no native speaker has checked their references. That review: Not run. The team had no participants and recruits none before submission. The clips show how far read speech overstates the models, and they are too few to rank two close models.
- **Read speech, not reports.** FLEURS holds people reading encyclopaedia sentences in a quiet place. The Pidgin corpus holds a small group of young speakers reading news sentences. An observer speaks freely, under stress, outdoors, about queues and ballot boxes. Expect higher error rates in use.
- **English is American English here.** No Nigerian-accented English test set passed the licence rule. The English rows show that a model handles English. They overstate what a Nigerian speaker will get.
- **Possible overlap between training and test data.** The two Pidgin fine-tunes trained on the training split of the same corpus the test clips come from: same domain, same kind of speaker. Their lead over the general models is real on this corpus and may shrink on other Pidgin speech. Whisper and Omnilingual ASR may have seen FLEURS. Treat each number as an upper bound.
- **One hundred clips per language.** The intervals show the sampling error. This test does not separate two models whose intervals overlap.
- **The Opus copy tests the codec alone.** It re-encodes a clean clip at the app's bitrate. It adds no phone microphone, no street noise and no distance from the mouth.
- **Yorùbá tone marks.** The stricter score counts a missing or wrong tone mark as an error. The second score removes tone marks from both sides first. The gap between the two is the share of errors that are tone marks alone. Only a native speaker can judge how much a toneless transcript loses. Not run. The team had no participants and recruits none before submission.
- **Word error rates run high for Hausa, Yorùbá and Igbo.** A word counts as wrong if one letter differs. Character error rate is the fairer measure for these languages, and the winner rule uses it.
- **Numbers and names.** The scorer does not map "5" to "five". The FLEURS sentences hold many figures and foreign names, and both show up among the worst Hausa transcripts. Observer reports hold fewer of each.
- **Whisper repeats itself.** On some Hausa, Yorùbá and Igbo clips, Whisper large-v3-turbo fell into a loop and wrote one word or letter hundreds of times. That is why its error rates pass 100% and its intervals are wide. The runs used plain greedy decoding with no repetition guard, the same for each Whisper model.
- **No language hint for Omnilingual ASR.** The CTC models take none. The smaller one wrote part of a Pidgin clip with Igbo letters, and the larger one wrote one Hausa clip in Arabic script.
- **Speed is single-clip speed on this laptop.** No batching. Load time is from the local cache and includes reading the weights from disk.
- **Hausa hooked letters.** The stricter Hausa score counts ƙ against k as an error. The second score folds hooked letters, diacritics and apostrophes on both sides. The gap between the two is the share of errors that are spelling marks alone. The stricter score stays the main one.
- **Models not run.** `CANDIDATES.md` lists each one and the reason: licence, size, or time.

## 6. Proposed bar for "good enough for voice"

Tofa and Bunmi set the bar. This is a proposal.

A transcript in this system is a draft for a coordinator who has the audio beside it. It then feeds translation and a category suggestion. The bar asks whether the draft helps more than it misleads.

Proposed, per language, for the proposed model:

1. Character error rate at or below 15% on the clean clips.
2. The upper end of its 95% interval at or below 20%.
3. The Opus copy costs no more than 3 points of character error rate.
4. For Yorùbá, apply 1 and 2 to the score without tone marks, and show the stricter score beside it.
5. The same three tests on the team's own clips, with at least ten per language. Not run. The team had no participants and recruits none before submission. The set stays at two or three clips per language, so each pass below stays provisional.

A language that fails keeps typed reports and leaves the voice claims, as the risk table in `docs/SPRINT_PLAN.md` says. The table below applies tests 1 to 4 to the numbers above. Test 5 was not run for any language.
