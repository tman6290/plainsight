"""Normalisation and metric rules. Example sentences are invented and name no one."""

from __future__ import annotations

import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from metrics import bootstrap, clip_counts, edit_distance
from normalise import normalise, normalise_folded, normalise_toneless, strip_tone_marks


def test_lower_case_and_punctuation() -> None:
    assert normalise("The queue is LONG, very long!") == "the queue is long very long"


def test_whitespace_and_hyphen_split_words() -> None:
    assert normalise("  ballot-box\tarrived \n late ") == "ballot box arrived late"


def test_output_is_nfc() -> None:
    decomposed = unicodedata.normalize("NFD", "Àwọn òṣìṣẹ́ ti dé")
    assert normalise(decomposed) == unicodedata.normalize("NFC", "àwọn òṣìṣẹ́ ti dé")
    assert unicodedata.is_normalized("NFC", normalise(decomposed))


# Hausa


def test_hausa_hooked_letters_survive() -> None:
    assert normalise("Ɗan ƙasa ya zo da ɓarawo, Ƴar uwa!") == "ɗan ƙasa ya zo da ɓarawo ƴar uwa"


def test_hausa_glottal_apostrophe_survives() -> None:
    assert normalise("Sana'a ce mai kyau.") == "sana'a ce mai kyau"
    assert normalise("Ma’aikata sun iso") == "ma'aikata sun iso"
    assert normalise("ʼyan sanda sun zo") == "'yan sanda sun zo"


def test_quote_marks_around_a_word_go() -> None:
    assert normalise("ya ce 'akwati' ya ɓace") == "ya ce akwati ya ɓace"
    assert normalise("“Rumfar zaɓe” a buɗe take") == "rumfar zaɓe a buɗe take"


def test_hausa_folded_drops_hooks_marks_and_apostrophes() -> None:
    assert normalise_folded("Ɗan ƙasa, ɓarawo, Ƴar uwa!") == "dan kasa barawo yar uwa"
    assert normalise_folded("Sana’a da ʼyan sanda") == "sanaa da yan sanda"
    assert normalise_folded("bàbbá sâ") == "babba sa"


def test_hausa_folded_treats_both_spellings_of_the_glottal_y_alike() -> None:
    assert normalise_folded("ƴan sanda") == normalise_folded("'yan sanda") == "yan sanda"


def test_hausa_strict_score_still_counts_hooked_letters() -> None:
    ref, hyp = "ƙofar ɗakin", "kofar dakin"
    assert clip_counts(normalise(ref), normalise(hyp)).word_edits == 2
    assert clip_counts(normalise_folded(ref), normalise_folded(hyp)).word_edits == 0


# Yorùbá


def test_yoruba_tone_marks_stay_by_default() -> None:
    assert normalise("Àwọn Òṣìṣẹ́ ìdìbò dé ní aago mẹ́jọ.") == "àwọn òṣìṣẹ́ ìdìbò dé ní aago mẹ́jọ"


def test_yoruba_toneless_keeps_underdots() -> None:
    assert normalise_toneless("Àwọn Òṣìṣẹ́ ìdìbò dé ní aago mẹ́jọ.") == (
        "awọn oṣiṣẹ idibo de ni aago mẹjọ"
    )


def test_strip_tone_marks_handles_syllabic_nasals() -> None:
    assert strip_tone_marks("ń ǹ ḿ") == "n n m"


def test_toned_and_toneless_scores_differ() -> None:
    ref = normalise("ọkọ̀ náà dé")
    hyp = normalise("ọkọ naa de")
    assert clip_counts(ref, hyp).word_edits == 3
    assert clip_counts(normalise_toneless(ref), normalise_toneless(hyp)).word_edits == 0


# Igbo


def test_igbo_dotted_letters_survive() -> None:
    assert normalise("Ndị ọrụ ahụ bịara n'oge; Ṅụọ mmiri.") == "ndị ọrụ ahụ bịara n'oge ṅụọ mmiri"


# Metrics


def test_edit_distance() -> None:
    assert edit_distance("kitten", "sitting") == 3
    assert edit_distance(["a", "b", "c"], ["a", "c"]) == 1
    assert edit_distance([], ["a", "b"]) == 2


def test_clip_counts() -> None:
    counts = clip_counts("the box is late", "the box late")
    assert (counts.word_edits, counts.word_ref) == (1, 4)
    assert (counts.char_edits, counts.char_ref) == (3, 15)


def test_bootstrap_is_deterministic_and_brackets_the_value() -> None:
    pairs = [(1, 10), (0, 8), (4, 12), (2, 9), (0, 11)] * 4
    first = bootstrap(pairs)
    second = bootstrap(pairs)
    assert first == second
    assert first.low <= first.value <= first.high
    assert abs(first.value - 7 / 50) < 1e-12


def test_bootstrap_of_perfect_output_is_zero() -> None:
    assert bootstrap([(0, 5), (0, 7)]).high == 0.0
