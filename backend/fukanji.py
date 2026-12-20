import math
import sqlite3
from functools import lru_cache
from pathlib import Path

import jamdict_data

if __package__:
    from .frequency import get_word_frequency
else:
    from frequency import get_word_frequency


JMDICT_PATH = Path(jamdict_data.__file__).parent / "jamdict.db"

DEPTH_SCALE = 100
FUKA_PERCENTILE = 0.90


@lru_cache(maxsize=256)
def get_vocabulary_pool(target: str) -> dict:
    with sqlite3.connect(
        JMDICT_PATH.resolve().as_uri() + "?mode=ro",
        uri=True,
    ) as db:
        rows = db.execute("""
            SELECT text, idseq
            FROM Kanji
            WHERE instr(text, ?) > 0
        """, (target,)).fetchall()

    pool = {}

    for word, entry_id in rows:
        if word not in pool:
            pool[word] = {
                "entry_ids": [],
                **get_word_frequency(word),
            }

        pool[word]["entry_ids"].append(entry_id)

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

    known_frequencies = [
        item["per_million"]
        for item in pool.values()
        if item["per_million"] is not None
    ]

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