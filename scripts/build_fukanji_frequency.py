import json
import math
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.corpus_frequency import (
    SOURCE_WEIGHTS,
    CALIBRATION,
    JA_FREQUENCIES,
    NWJC_TOTAL_TOKENS,
    NWJC_DB,
    load_corpus_data,
    connect,
)
from backend.dictionary_config import JMDICT_PATH


OUTPUT = ROOT / "data/fukanji/lexical_frequency.db"

UNKNOWN_BASE_DEPTH = 1000
UNKNOWN_LENGTH_SCALE = 500


def main():
    if OUTPUT.exists():
        raise FileExistsError(OUTPUT)

    entries = defaultdict(set)

    print("Loading JMdict...")

    with connect(JMDICT_PATH) as db:
        for entry_id, word in db.execute(
            "SELECT idseq, text FROM Kanji"
        ):
            entries[entry_id].add(word)

    forms = set().union(*entries.values())

    print(f"Entries: {len(entries):,}")
    print(f"Written forms: {len(forms):,}")

    print("Loading FineWeb and Wikipedia...")
    corpora = load_corpus_data()

    print("Loading NWJC...")

    with connect(NWJC_DB) as db:
        nwjc = {
            word: count
            for word, count in db.execute(
                "SELECT word, count FROM surface_frequency"
            )
            if word in forms and count > 0
        }

    print(f"NWJC matching forms: {len(nwjc):,}")
    print("Calculating calibrated frequencies...")

    form_results = {}

    for word in sorted(forms):
        sources = {}
        counts = {}
        length_index = min(max(len(word), 1), 6) - 1

        exact = JA_FREQUENCIES.get(word, 0)

        if exact > 0:
            sources["wordfreq"] = exact * 1_000_000

        for name, corpus in corpora.items():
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

        count = nwjc.get(word, 0)

        if count > 0:
            sources["nwjc"] = (
                count / NWJC_TOTAL_TOKENS
                * 1_000_000
                * CALIBRATION["nwjc"][length_index]
            )

            counts["nwjc_occurrences"] = count

        frequency = None

        if sources:
            total_weight = sum(
                SOURCE_WEIGHTS[name] for name in sources
            )

            frequency = math.exp(
                sum(
                    SOURCE_WEIGHTS[name] * math.log(value)
                    for name, value in sources.items()
                ) / total_weight
            )

        form_results[word] = (
            frequency,
            sources,
            counts,
        )

    print("Aggregating lexical entries...")

    lexical_rows = []
    mapping_rows = []
    unknown_count = 0

    for entry_id, words in sorted(entries.items()):
        observed = [
            form_results[word][0]
            for word in sorted(words)
            if form_results[word][0] is not None
        ]

        shortest = min(len(word) for word in words)

        if observed:
            frequency = sum(observed)
            unknown_fuka = 0
            unknown_depth = None
        else:
            frequency = None
            unknown_fuka = 1
            unknown_depth = round(
                UNKNOWN_BASE_DEPTH
                + UNKNOWN_LENGTH_SCALE * math.log2(shortest)
            )
            unknown_count += 1

        lexical_rows.append((
            entry_id,
            frequency,
            len(words),
            len(observed),
            shortest,
            unknown_fuka,
            unknown_depth,
        ))

        mapping_rows.extend(
            (word, entry_id) for word in sorted(words)
        )

    print("Writing frequency database...")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix(".tmp.db")

    if temporary.exists():
        raise FileExistsError(temporary)

    with sqlite3.connect(temporary) as db:
        db.executescript("""
            CREATE TABLE form_frequency (
                word TEXT PRIMARY KEY,
                per_million REAL,
                sources TEXT NOT NULL,
                counts TEXT NOT NULL
            ) WITHOUT ROWID;

            CREATE TABLE lexical_frequency (
                entry_id INTEGER PRIMARY KEY,
                per_million REAL,
                form_count INTEGER NOT NULL,
                observed_forms INTEGER NOT NULL,
                shortest_length INTEGER NOT NULL,
                unknown_fuka INTEGER NOT NULL,
                unknown_depth INTEGER
            );

            CREATE TABLE form_entries (
                word TEXT NOT NULL,
                entry_id INTEGER NOT NULL,
                PRIMARY KEY (word, entry_id)
            ) WITHOUT ROWID;

            CREATE TABLE metadata (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            ) WITHOUT ROWID;
        """)

        db.executemany(
            "INSERT INTO form_frequency VALUES (?, ?, ?, ?)",
            (
                (
                    word,
                    frequency,
                    json.dumps(sources),
                    json.dumps(counts),
                )
                for word, (frequency, sources, counts)
                in form_results.items()
            )
        )

        db.executemany(
            "INSERT INTO lexical_frequency VALUES (?, ?, ?, ?, ?, ?, ?)",
            lexical_rows
        )

        db.executemany(
            "INSERT INTO form_entries VALUES (?, ?)",
            mapping_rows
        )

        metadata = {
            "scoring_version": "experimental_v1",
            "source_weights": SOURCE_WEIGHTS,
            "calibration": CALIBRATION,
            "unknown_base_depth": UNKNOWN_BASE_DEPTH,
            "unknown_length_scale": UNKNOWN_LENGTH_SCALE,
            "unknown_policy": "automatic_fuka",
            "lexical_aggregation": "sum_observed_written_forms",
            "nwjc_total_tokens": NWJC_TOTAL_TOKENS,
            "corpus_totals": {
                name: corpus["total"]
                for name, corpus in corpora.items()
            },
            "entry_count": len(entries),
            "form_count": len(forms),
            "unknown_count": unknown_count,
        }

        db.executemany(
            "INSERT INTO metadata VALUES (?, ?)",
            (
                (key, json.dumps(value))
                for key, value in metadata.items()
            )
        )

        assert db.execute(
            "PRAGMA integrity_check"
        ).fetchone()[0] == "ok"

    temporary.rename(OUTPUT)

    print("\nBuild complete!")
    print(f"Written forms: {len(forms):,}")
    print(f"Lexical entries: {len(entries):,}")
    print(f"Observed entries: {len(entries) - unknown_count:,}")
    print(f"Unknown FUKA entries: {unknown_count:,}")
    print(f"Database size: {OUTPUT.stat().st_size / 1024**2:.2f} MiB")
    print(f"Output: {OUTPUT}")


if __name__ == "__main__":
    main()
