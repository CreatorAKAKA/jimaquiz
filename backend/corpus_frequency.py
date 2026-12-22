import math
import sqlite3
from functools import lru_cache
from pathlib import Path

from wordfreq import get_frequency_dict, word_frequency


DATA_DIR = Path(__file__).resolve().parent.parent / "data"

JA_FREQUENCIES = get_frequency_dict("ja")

FINEWEB_DB = DATA_DIR / "fineweb" / "train_frequency.db"
NWJC_DB = DATA_DIR / "nwjc" / "frequency.db"

FINEWEB_TOTAL_CHARACTERS = 1_458_676_705
NWJC_TOTAL_TOKENS = 22_658_573_924


def query_database(path, sql, parameters):
    if not path.exists():
        return None

    with sqlite3.connect(
        path.resolve().as_uri() + "?mode=ro",
        uri=True,
    ) as db:
        return db.execute(sql, parameters).fetchone()


@lru_cache(maxsize=50000)
def get_corpus_frequency(word: str) -> dict:
    sources = {}
    counts = {}

    exact = JA_FREQUENCIES.get(word, 0)

    if exact > 0:
        sources["wordfreq"] = exact * 1_000_000

    fineweb = query_database(
        FINEWEB_DB,
        "SELECT occurrences, documents FROM frequency WHERE word = ?",
        (word,),
    )

    if fineweb and fineweb[0] > 0:
        factor = 0.5 if len(word) == 1 else 1.6

        sources["fineweb"] = (
            fineweb[0]
            / FINEWEB_TOTAL_CHARACTERS
            * 1_000_000
            * factor
        )

        counts["fineweb_occurrences"] = fineweb[0]
        counts["fineweb_documents"] = fineweb[1]

    nwjc = query_database(
        NWJC_DB,
        "SELECT count FROM surface_frequency WHERE word = ?",
        (word,),
    )

    if nwjc and nwjc[0] > 0:
        factor = 1.3 if len(word) == 1 else 1.0

        sources["nwjc"] = (
            nwjc[0]
            / NWJC_TOTAL_TOKENS
            * 1_000_000
            * factor
        )

        counts["nwjc_occurrences"] = nwjc[0]

    if sources:
        combined = math.exp(
            sum(math.log(value) for value in sources.values())
            / len(sources)
        )

        return {
            "per_million": combined,
            "source": "corpus_observed",
            "sources": sources,
            "counts": counts,
        }

    estimated = word_frequency(word, "ja")

    return {
        "per_million": estimated * 1_000_000 if estimated > 0 else None,
        "source": "estimated" if estimated > 0 else "unknown",
        "sources": {},
        "counts": {},
    }
