import math
import sqlite3
from functools import lru_cache
from pathlib import Path

if __package__:
    from .frequency import get_lexical_frequency
    from .dictionary_config import JMDICT_PATH
else:
    from frequency import get_lexical_frequency
    from dictionary_config import JMDICT_PATH

DEPTH_SCALE = 100
FUKA_PERCENTILE = 0.90


@lru_cache(maxsize=256)
def get_vocabulary_pool(target: str) -> dict:
    with sqlite3.connect(
        JMDICT_PATH.resolve().as_uri() + "?mode=ro",
        uri=True,
    ) as db:
        rows = db.execute("""
            SELECT k.text, k.idseq, v.text
            FROM Kanji AS k
            JOIN Kanji AS v ON k.idseq = v.idseq
            WHERE instr(k.text, ?) > 0
        """, (target,)).fetchall()

    entry_forms = {}
    word_entries = {}

    for word, entry_id, variant in rows:
        entry_forms.setdefault(entry_id, set()).add(variant)
        word_entries.setdefault(word, set()).add(entry_id)

    entry_frequencies = {
        entry_id: get_lexical_frequency(tuple(sorted(forms)))
        for entry_id, forms in entry_forms.items()
    }

    pool = {}

    for word, entry_ids in word_entries.items():
        frequencies = [
            entry_frequencies[entry_id]
            for entry_id in entry_ids
            if entry_frequencies[entry_id]["per_million"] is not None
        ]

        frequency = max(
            frequencies,
            key=lambda item: item["per_million"],
            default={"per_million": None, "source": "unknown"},
        )

        pool[word] = {
            "entry_ids": sorted(entry_ids),
            **frequency,
        }

    return pool


def calculate_depth(per_million: float | None) -> int:
    if per_million is None:
        return 60

    return 60 + max(
        0,
        round(DEPTH_SCALE * (2 - math.log10(per_million)))
    ) * 3


def evaluate_guess(target: str, word: str) -> dict:
    word = word.strip()
    if word == target:
        return {
            "valid": False,
            "reason": "standalone_kanji",
        }

    if target not in word:
        return {
            "valid": False,
            "reason": "missing_target",
        }

    pool = get_vocabulary_pool(target)

    if word not in pool:
        return {
            "valid": False,
            "reason": "not_in_dictionary",
        }

    info = pool[word]
    frequency = info["per_million"]

    lexical_frequencies = {}

    for form, item in pool.items():
        if form == target:
            continue

        if item["per_million"] is None:
            continue

        key = tuple(item["entry_ids"])
        lexical_frequencies[key] = item["per_million"]

    known_frequencies = list(lexical_frequencies.values())

    percentile = None

    if frequency is not None and known_frequencies:
        percentile = sum(
            f > frequency for f in known_frequencies
        ) / len(known_frequencies)

    return {
        "valid": True,
        "word": word,
        "target": target,
        "entry_ids": info["entry_ids"],
        "frequency": frequency,
        "frequency_source": info["source"],
        "depth": calculate_depth(frequency),
        "rarity_percentile": percentile,
        "fuka": (
            percentile is not None
            and percentile >= FUKA_PERCENTILE
        ),
    }