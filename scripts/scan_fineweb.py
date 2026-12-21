import sqlite3
import time
from collections import Counter
from pathlib import Path

import ahocorasick
import jamdict_data
from datasets import load_dataset

JMDICT_PATH = Path(jamdict_data.__file__).parent / "jamdict.db"
OUTPUT_PATH = Path("data/fineweb/test_frequency.db")

print("Loading JMdict vocabulary...")

with sqlite3.connect(JMDICT_PATH) as db:
    words = [
        row[0]
        for row in db.execute(
            "SELECT DISTINCT text FROM Kanji"
        )
        if row[0]
    ]

matcher = ahocorasick.Automaton()

for word in words:
    matcher.add_word(word, word)

matcher.make_automaton()

print(f"Vocabulary loaded: {len(words):,}")

dataset = load_dataset(
    "HuggingFaceFW/fineweb-2",
    name="jpn_Jpan",
    split="test",
    streaming=True,
)

occurrences = Counter()
documents = Counter()
total_documents = 0
total_characters = 0
start = time.monotonic()

for row in dataset:
    text = row["text"]
    matches = Counter(
        word for _, word in matcher.iter(text)
    )

    occurrences.update(matches)
    documents.update(matches.keys())

    total_documents += 1
    total_characters += len(text)

    if total_documents % 1000 == 0:
        elapsed = time.monotonic() - start

        print(
            f"{total_documents:,} documents | "
            f"{len(occurrences):,} matched forms | "
            f"{total_documents / elapsed:.1f} docs/sec",
            flush=True,
        )

with sqlite3.connect(OUTPUT_PATH) as db:
    db.execute("""
        CREATE TABLE IF NOT EXISTS frequency (
            word TEXT PRIMARY KEY,
            occurrences INTEGER NOT NULL,
            documents INTEGER NOT NULL
        )
    """)

    db.execute("DELETE FROM frequency")

    db.executemany(
        "INSERT INTO frequency VALUES (?, ?, ?)",
        [
            (word, count, documents[word])
            for word, count in occurrences.items()
        ],
    )

    db.execute("""
        CREATE TABLE IF NOT EXISTS metadata (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
    """)

    db.executemany(
        "INSERT OR REPLACE INTO metadata VALUES (?, ?)",
        [
            ("total_documents", str(total_documents)),
            ("total_characters", str(total_characters)),
            ("dataset", "HuggingFaceFW/fineweb-2"),
            ("subset", "jpn_Jpan"),
            ("split", "test"),
            ("counting_method", "raw_substring"),
        ],
    )

print("\nSCAN COMPLETE")
print(f"Documents: {total_documents:,}")
print(f"Characters: {total_characters:,}")
print(f"Matched forms: {len(occurrences):,}")
print(f"Coverage: {len(occurrences) / len(words):.2%}")

for word in [
    "馬鹿騒ぎ",
    "隔世遺伝",
    "俺俺詐欺",
    "当てにならない",
    "深海",
    "深謀遠慮",
    "隔てる",
    "従僕",
]:
    print(
        f"{word}: "
        f"{occurrences[word]:,} occurrences, "
        f"{documents[word]:,} documents"
    )
