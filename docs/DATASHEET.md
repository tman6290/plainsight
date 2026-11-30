# Datasheet: Plain Sight multilingual observer report test set

Organisers' template (`docs/05_templates/DATASHEET.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Bunmi. Final by Fri 11 Dec 2026. Status: template with notes. The rules ask for one datasheet per dataset the team creates or uses. Copy this file for each further dataset (the organisers' starter pack, each public speech corpus).

1. **Motivation:** why created, by whom, funded by.
2. **Composition:** what each record is, counts, fields (attach data dictionary), label definitions, class balance, missing data. Is it synthetic, public, or authorised? Any personal or sensitive data? (Answer must be no or explain lawful basis and safeguards.)
3. **Collection process:** sources, sampling, tools, time frame, consent, permissions and licences.
4. **Preprocessing:** cleaning, anonymisation, aggregation, suppression thresholds, tools used.
5. **Uses:** intended tasks; tasks it must not be used for.
6. **Distribution:** licence, access, hosting, versioning, checksums.
7. **Maintenance:** owner, update schedule, how to report errors, retention/deletion.
8. **Known limitations and biases:** coverage by language, region, gender, disability; synthetic-data artefacts.

## Notes so far (28 Nov 2026)

- **Our test set:** 25 reports per language (Hausa, Yorùbá, Igbo, Pidgin, English), paraphrased and code-switched, with labels for category and severity. Volunteer recordings plus public clips for Hausa.
- **Consent:** each volunteer agrees in writing before recording. `data/testset/README.md` lists the fields to capture. A voice recording is personal data under the NDPA 2023.
- **Content rules:** fictional parties, fictional polling units (`SIM-#####`), no real person's name.
- **Held out:** the test set trains nothing. The harness checks for leakage.
- **Publication:** audio stays out of the public repo unless the speaker agreed to publication. Transcripts and labels can ship without audio.
- **Starter pack:** the organisers' dictionary sits at `data/starter/DATA_DICTIONARY.md`. All of it is fictional.
