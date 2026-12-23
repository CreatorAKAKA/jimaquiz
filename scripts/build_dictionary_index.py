import sqlite3
from pathlib import Path
from time import perf_counter
import json
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.tokenizer import tokenize_example, merge_example_tokens
import argparse

parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, required=True)
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()

JMDICT_PATH = args.source.resolve()
INDEX_PATH = args.output.resolve()

if not JMDICT_PATH.is_file():
    raise FileNotFoundError(JMDICT_PATH)

if INDEX_PATH.exists():
    raise FileExistsError(INDEX_PATH)

INDEX_PATH.parent.mkdir(parents=True, exist_ok=True)

source = sqlite3.connect(
    JMDICT_PATH.as_uri() + "?mode=ro",
    uri=True
)

target = sqlite3.connect(INDEX_PATH)

start = perf_counter()

target.execute("DROP TABLE IF EXISTS english_search")

target.execute("""
    CREATE VIRTUAL TABLE english_search USING fts5(
        entry_id UNINDEXED,
        gloss,
        tokenize='unicode61'
    )
""")

rows = source.execute("""
    SELECT Sense.idseq, SenseGloss.text
    FROM SenseGloss
    JOIN Sense ON Sense.ID = SenseGloss.sid
    WHERE SenseGloss.lang = 'eng'
""")

target.executemany("""
    INSERT INTO english_search (entry_id, gloss)
    VALUES (?, ?)
""", rows)


# Build cross-reference index

target.execute("DROP TABLE IF EXISTS reverse_xrefs")

target.execute("""
    CREATE TABLE reverse_xrefs (
        target_id INTEGER NOT NULL,
        target_sense INTEGER,
        source_id INTEGER NOT NULL,
        source_sense_id INTEGER NOT NULL,
        source_sense INTEGER NOT NULL,
        reference TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        UNIQUE(target_id, source_sense_id, reference, relation_type)
    )
""")

# Map written forms and readings to entry IDs
forms = {}

for entry_id, text in source.execute("""
    SELECT idseq, text FROM Kanji
    UNION
    SELECT idseq, text FROM Kana
"""):
    forms.setdefault(text, set()).add(entry_id)

def to_hiragana(text):
    return "".join(
        chr(ord(char) - 0x60)
        if "ァ" <= char <= "ヶ"
        else char
        for char in text
    )

# Map entry IDs to their valid readings
entry_readings = {}

for entry_id, reading in source.execute("""
    SELECT idseq, text FROM Kana
"""):
    entry_readings.setdefault(entry_id, set()).add(
        to_hiragana(reading)
    )


# Map internal sense IDs to numbered definitions
sense_numbers = {}
sense_counts = {}

for sense_id, entry_id in source.execute("""
    SELECT ID, idseq
    FROM Sense
    ORDER BY idseq, ID
"""):
    sense_counts[entry_id] = sense_counts.get(entry_id, 0) + 1
    sense_numbers[sense_id] = sense_counts[entry_id]

reverse_rows = []
ambiguous = 0
unresolved = 0

for source_id, sense_id, reference, relation_type in source.execute("""
    SELECT Sense.idseq, Sense.ID, xref.text, 'xref'
    FROM xref
    JOIN Sense ON Sense.ID = xref.sid

    UNION ALL

    SELECT Sense.idseq, Sense.ID, antonym.text, 'antonym'
    FROM antonym
    JOIN Sense ON Sense.ID = antonym.sid
"""):
    parts = reference.split("・")
    target_sense = None

    if len(parts) > 1 and parts[-1].isdigit():
        target_sense = int(parts.pop())

    candidates = forms.get("・".join(parts), set())

    if not candidates and len(parts) == 2:
        candidates = (
            forms.get(parts[0], set())
            & forms.get(parts[1], set())
        )

    if not candidates:
        unresolved += 1
        continue

    if len(candidates) > 1:
        ambiguous += 1
        continue

    target_id = next(iter(candidates))

    if target_sense is not None:
        if not 1 <= target_sense <= sense_counts[target_id]:
            unresolved += 1
            continue

    reverse_rows.append((
        target_id,
        target_sense,
        source_id,
        sense_id,
        sense_numbers[sense_id],
        reference,
        relation_type,
    ))

target.executemany("""
    INSERT OR IGNORE INTO reverse_xrefs
    VALUES (?, ?, ?, ?, ?, ?, ?)
""", reverse_rows)

target.execute("""
    CREATE INDEX reverse_xrefs_target_idx
    ON reverse_xrefs(target_id)
""")

target.execute("""
    CREATE INDEX reverse_xrefs_source_idx
    ON reverse_xrefs(source_id, source_sense)
""")

print(f"Indexed {len(reverse_rows):,} cross-references")
print(f"Skipped {ambiguous:,} ambiguous references")
print(f"Skipped {unresolved:,} unresolved references")


# OpenJLPT vocabulary and example sentences

target.execute("DROP TABLE IF EXISTS jlpt_vocab")
target.execute("DROP TABLE IF EXISTS example_sentences")

target.execute("""
    CREATE TABLE jlpt_vocab (
        entry_id INTEGER NOT NULL,
        word TEXT NOT NULL,
        reading TEXT NOT NULL,
        level TEXT NOT NULL,
        UNIQUE(entry_id, word, reading, level)
    )
""")

target.execute("""
    CREATE TABLE example_sentences (
        entry_id INTEGER NOT NULL,
        japanese TEXT NOT NULL,
        english TEXT NOT NULL,
        furigana TEXT,
        tatoeba_id INTEGER,
        source TEXT NOT NULL,
        tokens TEXT NOT NULL,
        UNIQUE(entry_id, japanese, english)
    )
""")

target.executemany("""
    INSERT OR IGNORE INTO reverse_xrefs
    VALUES (?, ?, ?, ?, ?, ?, ?)
""", reverse_rows)

valid_ids = {
    row[0] for row in source.execute(
        "SELECT DISTINCT idseq FROM Sense"
    )
}

jlpt_rows = []
example_rows = []
skipped = 0

for path in sorted((ROOT / "data/openjlpt").glob("*.json")):
    entries = json.loads(path.read_text())

    for entry in entries:
        entry_id = entry.get("jmdict_id")

        if entry_id not in valid_ids:
            skipped += 1
            continue

        jlpt_rows.append((
            entry_id,
            entry["word"],
            entry.get("reading") or "",
            entry["level"],
        ))

        for example in entry.get("examples", []):
            if not example.get("ja") or not example.get("en"):
                continue

            if len(example_rows) % 1000 == 0:
                print(
                    f"Processed {len(example_rows):,} examples...",
                    flush=True
                )

            example_rows.append((
                entry_id,
                example["ja"],
                example["en"],
                example.get("furigana"),
                example.get("tatoeba_id"),
                "OpenJLPT / Tatoeba",
                json.dumps(
                    merge_example_tokens(
                        example["ja"],
                        example.get("furigana"),
                        tokenize_example(example["ja"]),
                        forms,
                        entry_readings
                    ),
                    ensure_ascii=False
                ),
            ))

target.executemany("""
    INSERT OR IGNORE INTO jlpt_vocab
    VALUES (?, ?, ?, ?)
""", jlpt_rows)

target.executemany("""
    INSERT OR IGNORE INTO example_sentences
    VALUES (?, ?, ?, ?, ?, ?, ?)
""", example_rows)

target.execute("""
    CREATE INDEX jlpt_vocab_entry_idx
    ON jlpt_vocab(entry_id)
""")

target.execute("""
    CREATE INDEX example_sentences_entry_idx
    ON example_sentences(entry_id)
""")

print(f"Indexed {len(jlpt_rows):,} JLPT vocabulary records")
print(f"Collected {len(example_rows):,} example sentence records")
print(f"Skipped {skipped:,} unmatched JLPT entries")

# Reverse example sentence index

target.execute("DROP TABLE IF EXISTS example_links")

target.execute("""
    CREATE TABLE example_links (
        entry_id INTEGER NOT NULL,
        example_id INTEGER NOT NULL,
        UNIQUE(entry_id, example_id)
    )
""")


example_links = set()
ambiguous_examples = 0
unresolved_examples = 0

for example_id, original_entry_id, tokens_json in target.execute("""
    SELECT rowid, entry_id, tokens
    FROM example_sentences
"""):
    for token in json.loads(tokens_json):
        if not token["clickable"]:
            continue

        candidates = (
            forms.get(token["dictionary"], set())
            | forms.get(token["normalized"], set())
        )

        if not candidates:
            unresolved_examples += 1
            continue

        reading = to_hiragana(token["reading"])

        if token["surface"] == token["dictionary"]:
            candidates = {
                candidate for candidate in candidates
                if reading in entry_readings.get(candidate, set())
            }

        if not candidates:
            unresolved_examples += 1
            continue

        if len(candidates) > 1:
            ambiguous_examples += 1
            continue

        entry_id = next(iter(candidates))

        if entry_id != original_entry_id:
            example_links.add((entry_id, example_id))

target.executemany("""
    INSERT OR IGNORE INTO example_links
    VALUES (?, ?)
""", sorted(example_links))

target.execute("""
    CREATE INDEX example_links_entry_idx
    ON example_links(entry_id)
""")

original_coverage = target.execute("""
    SELECT COUNT(DISTINCT entry_id)
    FROM example_sentences
""").fetchone()[0]

total_coverage = target.execute("""
    SELECT COUNT(*) FROM (
        SELECT entry_id FROM example_sentences
        UNION
        SELECT entry_id FROM example_links
    )
""").fetchone()[0]

print(f"Indexed {len(example_links):,} reverse example links")
print(f"Skipped {ambiguous_examples:,} ambiguous token matches")
print(f"Skipped {unresolved_examples:,} unresolved token matches")
print(f"Original example coverage: {original_coverage:,} entries")
print(f"Expanded example coverage: {total_coverage:,} entries")
print(f"Newly covered entries: {total_coverage - original_coverage:,}")

target.commit()

count = target.execute("""
    SELECT COUNT(*) FROM english_search
""").fetchone()[0]

print(f"Indexed {count:,} English glosses")
print(f"Completed in {perf_counter() - start:.3f}s")
print(f"Index size: {INDEX_PATH.stat().st_size / 1024**2:.2f} MB")

source.close()
target.close()