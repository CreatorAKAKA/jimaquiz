import math
import sqlite3
from functools import lru_cache
from pathlib import Path

from wordfreq import get_frequency_dict


DATA_DIR = Path(__file__).resolve().parent.parent / "data"

JA_FREQUENCIES = get_frequency_dict("ja")

FINEWEB_DB = DATA_DIR / "fineweb" / "combined_11m_frequency.db"
WIKIPEDIA_DB = DATA_DIR / "wikipedia" / "frequency.db"
NWJC_DB = DATA_DIR / "nwjc" / "frequency.db"

NWJC_TOTAL_TOKENS = 22_658_573_924

SOURCE_WEIGHTS = {
    "fineweb": 0.35,
    "nwjc": 0.30,
    "wordfreq": 0.20,
    "wikipedia": 0.15,
}

CALIBRATION = {
    "fineweb": (0.467, 1.572, 1.545, 1.625, 1.608, 1.376),
    "wikipedia": (0.2530, 1.0313, 1.9545, 2.3998, 2.3886, 1.6250),
    "nwjc": (1.337, 0.916, 0.832, 0.843, 1.019, 1.178),
}


def connect(path):
    return sqlite3.connect(
        path.resolve().as_uri() + "?mode=ro",
        uri=True,
    )


@lru_cache(maxsize=1)
def load_corpus_data():
    corpora = {}

    for name, path in [
        ("fineweb", FINEWEB_DB),
        ("wikipedia", WIKIPEDIA_DB),
    ]:
        with connect(path) as db:
            metadata = dict(db.execute(
                "SELECT key, value FROM metadata"
            ))

            rows = {
                word: (occurrences, documents)
                for word, occurrences, documents in db.execute(
                    "SELECT word, occurrences, documents FROM frequency"
                )
            }

        corpora[name] = {
            "total": int(metadata["total_characters"]),
            "rows": rows,
        }

    return corpora


@lru_cache(maxsize=50000)
def get_corpus_frequency(word: str) -> dict:
    sources = {}
    counts = {}

    length_index = min(max(len(word), 1), 6) - 1

    exact = JA_FREQUENCIES.get(word, 0)

    if exact > 0:
        sources["wordfreq"] = exact * 1_000_000

    for name, corpus in load_corpus_data().items():
        observed = corpus["rows"].get(word)

        if observed and observed[0] > 0:
            occurrences, documents = observed

            sources[name] = (
                occurrences / corpus["total"]
                * 1_000_000
                * CALIBRATION[name][length_index]
            )

            counts[f"{name}_occurrences"] = occurrences
            counts[f"{name}_documents"] = documents

    with connect(NWJC_DB) as db:
        nwjc = db.execute(
            "SELECT count FROM surface_frequency WHERE word = ?",
            (word,),
        ).fetchone()

    if nwjc and nwjc[0] > 0:
        sources["nwjc"] = (
            nwjc[0] / NWJC_TOTAL_TOKENS
            * 1_000_000
            * CALIBRATION["nwjc"][length_index]
        )

        counts["nwjc_occurrences"] = nwjc[0]

    if not sources:
        return {
            "per_million": None,
            "source": "unknown",
            "sources": {},
            "counts": {},
            "source_count": 0,
        }

    total_weight = sum(
        SOURCE_WEIGHTS[name] for name in sources
    )

    combined = math.exp(
        sum(
            SOURCE_WEIGHTS[name] * math.log(value)
            for name, value in sources.items()
        ) / total_weight
    )

    return {
        "per_million": combined,
        "source": "corpus_observed",
        "sources": sources,
        "counts": counts,
        "source_count": len(sources),
    }
