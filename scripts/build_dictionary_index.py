import sqlite3
from pathlib import Path
from time import perf_counter
from jamdict import Jamdict

ROOT = Path(__file__).resolve().parent.parent
INDEX_PATH = ROOT / "data" / "dictionary_index.db"

INDEX_PATH.parent.mkdir(parents=True, exist_ok=True)

jam = Jamdict()
source = sqlite3.connect(
    f"file:{jam._Jamdict__db_file}?mode=ro",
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
        UNIQUE(target_id, source_sense_id, reference)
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

for source_id, sense_id, reference in source.execute("""
    SELECT Sense.idseq, Sense.ID, xref.text
    FROM xref
    JOIN Sense ON Sense.ID = xref.sid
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
    ))

target.executemany("""
    INSERT OR IGNORE INTO reverse_xrefs
    VALUES (?, ?, ?, ?, ?, ?)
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

target.commit()

count = target.execute("""
    SELECT COUNT(*) FROM english_search
""").fetchone()[0]

print(f"Indexed {count:,} English glosses")
print(f"Completed in {perf_counter() - start:.3f}s")
print(f"Index size: {INDEX_PATH.stat().st_size / 1024**2:.2f} MB")

source.close()
target.close()