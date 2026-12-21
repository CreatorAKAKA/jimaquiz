import argparse
import hashlib
import sqlite3
import time
from collections import Counter
from pathlib import Path

import ahocorasick
import jamdict_data
from datasets import load_dataset
from huggingface_hub import HfApi

parser = argparse.ArgumentParser()
parser.add_argument("--limit", type=int, default=100_000)
args = parser.parse_args()

REPO = "HuggingFaceFW/fineweb-2"
SUBSET = "jpn_Jpan"
CHECKPOINT = 10_000

OUTPUT = Path("data/fineweb/train_frequency.db")
OUTPUT.parent.mkdir(parents=True, exist_ok=True)

JMDICT = Path(jamdict_data.__file__).parent / "jamdict.db"

with sqlite3.connect(JMDICT) as source:
    words = [
        row[0]
        for row in source.execute(
            "SELECT DISTINCT text FROM Kanji ORDER BY text"
        )
        if row[0]
    ]

vocab_hash = hashlib.sha256(
    "\n".join(words).encode("utf-8")
).hexdigest()

matcher = ahocorasick.Automaton()

for word in words:
    matcher.add_word(word, word)

matcher.make_automaton()

db = sqlite3.connect(OUTPUT)
db.execute("PRAGMA journal_mode=WAL")

db.execute("""
    CREATE TABLE IF NOT EXISTS frequency (
        word TEXT PRIMARY KEY,
        occurrences INTEGER NOT NULL,
        documents INTEGER NOT NULL
    )
""")

db.execute("""
    CREATE TABLE IF NOT EXISTS metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )
""")

metadata = dict(db.execute(
    "SELECT key, value FROM metadata"
))

revision = metadata.get("revision")

if not revision:
    revision = HfApi().dataset_info(REPO).sha

settings = {
    "dataset": REPO,
    "subset": SUBSET,
    "split": "train",
    "revision": revision,
    "vocab_hash": vocab_hash,
    "counting_method": "raw_substring",
}

for key, value in settings.items():
    if key in metadata and metadata[key] != value:
        raise RuntimeError(f"Metadata mismatch: {key}")

db.executemany(
    "INSERT OR IGNORE INTO metadata VALUES (?, ?)",
    settings.items(),
)
db.commit()

processed = int(metadata.get("total_documents", 0))
characters = int(metadata.get("total_characters", 0))

print(f"Vocabulary: {len(words):,}")
print(f"Previously processed: {processed:,}")
print(f"Target: {args.limit:,}")
print(f"Dataset revision: {revision}")

if processed >= args.limit:
    print("Target already reached.")
    db.close()
    raise SystemExit

dataset = load_dataset(
    REPO,
    name=SUBSET,
    split="train",
    revision=revision,
    streaming=True,
)

dataset = dataset.skip(processed).take(
    args.limit - processed
)

occurrences = Counter()
documents = Counter()

initial = processed
start = time.monotonic()


def save_checkpoint():
    with db:
        db.executemany("""
            INSERT INTO frequency VALUES (?, ?, ?)
            ON CONFLICT(word) DO UPDATE SET
                occurrences = occurrences + excluded.occurrences,
                documents = documents + excluded.documents
        """, [
            (word, count, documents[word])
            for word, count in occurrences.items()
        ])

        db.executemany("""
            INSERT OR REPLACE INTO metadata VALUES (?, ?)
        """, [
            ("total_documents", str(processed)),
            ("total_characters", str(characters)),
        ])

    occurrences.clear()
    documents.clear()

    coverage = db.execute(
        "SELECT COUNT(*) FROM frequency"
    ).fetchone()[0]

    elapsed = max(time.monotonic() - start, 0.001)
    speed = (processed - initial) / elapsed

    print(
        f"SAVED | {processed:,}/{args.limit:,} docs | "
        f"{coverage:,} forms | "
        f"{coverage / len(words):.2%} coverage | "
        f"{speed:.1f} docs/sec",
        flush=True,
    )


for row in dataset:
    text = row["text"]

    matches = Counter(
        word for _, word in matcher.iter(text)
    )

    occurrences.update(matches)
    documents.update(matches.keys())

    processed += 1
    characters += len(text)

    if processed % CHECKPOINT == 0:
        save_checkpoint()

save_checkpoint()

print("SCAN COMPLETE")
db.close()
