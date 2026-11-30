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

target.commit()

count = target.execute("""
    SELECT COUNT(*) FROM english_search
""").fetchone()[0]

print(f"Indexed {count:,} English glosses")
print(f"Completed in {perf_counter() - start:.3f}s")
print(f"Index size: {INDEX_PATH.stat().st_size / 1024**2:.2f} MB")

source.close()
target.close()