import argparse
import hashlib
import random
import sqlite3
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
from pathlib import Path

import ahocorasick
import jamdict_data
import pyarrow.parquet as pq
from huggingface_hub import HfApi, HfFileSystem

parser = argparse.ArgumentParser()
parser.add_argument("--workers", type=int, default=4)
args = parser.parse_args()

REPO = "HuggingFaceFW/fineweb-2"
REVISION = "af9c13333eb981300149d5ca60a8e9d659b276b9"
SUBSET = "jpn_Jpan"
SEED = 43
TARGET = 1_000_000

OUTPUT = Path("data/fineweb/expansion_frequency.db")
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

db.executescript("""
    CREATE TABLE IF NOT EXISTS frequency (
        word TEXT PRIMARY KEY,
        occurrences INTEGER NOT NULL,
        documents INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS completed (
        shard TEXT NOT NULL,
        row_group INTEGER NOT NULL,
        documents INTEGER NOT NULL,
        characters INTEGER NOT NULL,
        PRIMARY KEY (shard, row_group)
    );

    CREATE TABLE IF NOT EXISTS plan (
        shard TEXT NOT NULL,
        row_group INTEGER NOT NULL,
        PRIMARY KEY (shard, row_group)
    );
""")

settings = {
    "dataset": REPO,
    "subset": SUBSET,
    "split": "train",
    "revision": REVISION,
    "vocab_hash": vocab_hash,
    "counting_method": "raw_substring",
    "sampling_seed": str(SEED),
    "target": str(TARGET),
    "excluded_shard": "000_00000.parquet",
}

metadata = dict(db.execute(
    "SELECT key, value FROM metadata"
))

for key, value in settings.items():
    if key in metadata and metadata[key] != value:
        raise RuntimeError(f"Metadata mismatch: {key}")

with db:
    db.executemany(
        "INSERT OR IGNORE INTO metadata VALUES (?, ?)",
        settings.items(),
    )


def remote_path(shard):
    return f"datasets/{REPO}@{REVISION}/{shard}"


def inspect_shard(shard):
    for attempt in range(5):
        try:
            fs = HfFileSystem()

            with fs.open(
                remote_path(shard), "rb",
                block_size=1024 * 1024
            ) as f:
                meta = pq.ParquetFile(f).metadata

                return shard, [
                    i for i in range(meta.num_row_groups)
                    if meta.row_group(i).num_rows == 1000
                ]
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)


with sqlite3.connect(
    Path("data/fineweb/parallel_frequency.db").resolve().as_uri()
    + "?mode=ro",
    uri=True,
) as previous:
    previous_metadata = dict(
        previous.execute("SELECT key, value FROM metadata")
    )

    for key in (
        "dataset", "subset", "split", "revision",
        "vocab_hash", "counting_method", "excluded_shard",
    ):
        if previous_metadata.get(key) != settings[key]:
            raise RuntimeError(f"Previous corpus mismatch: {key}")

    excluded = set(previous.execute(
        "SELECT shard, row_group FROM plan"
    ))

    completed_previous = set(previous.execute(
        "SELECT shard, row_group FROM completed"
    ))

    if len(excluded) != 9000 or excluded != completed_previous:
        raise RuntimeError("Previous sampling plan is incomplete")

print(f"Excluding {len(excluded):,} previous row groups", flush=True)

existing_plan = set(db.execute(
    "SELECT shard, row_group FROM plan"
))

if existing_plan & excluded:
    raise RuntimeError("Expansion overlaps previous sampling plan")

if not existing_plan:
    print("Building reproducible sampling plan...", flush=True)

    shards = sorted(
        f.path for f in HfApi().list_repo_tree(
            repo_id=REPO,
            repo_type="dataset",
            revision=REVISION,
            path_in_repo=f"data/{SUBSET}/train",
            recursive=True,
        )
        if f.path.endswith(".parquet")
        and not f.path.endswith("/000_00000.parquet")
    )

    rng = random.Random(SEED)
    candidates = []

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for i, (shard, groups) in enumerate(
            pool.map(inspect_shard, shards), 1
        ):
            # Sample consecutive blocks of ten full row groups.
            available = set(groups)

            for start in range(0, len(groups), 10):
                block = list(range(start, start + 10))

                if all(
                    g in available and (shard, g) not in excluded
                    for g in block
                ):
                    candidates.append((shard, block))

            print(
                f"Inspected {i}/{len(shards)} shards",
                flush=True,
            )

    selected = rng.sample(candidates, TARGET // 10_000)

    with db:
        db.executemany(
            "INSERT INTO plan VALUES (?, ?)",
            [
                (shard, group)
                for shard, block in selected
                for group in block
            ],
        )

    print("Sampling plan saved.", flush=True)


def scan(task):
    shard, groups = task

    for attempt in range(5):
        try:
            fs = HfFileSystem()
            results = []

            with fs.open(
                remote_path(shard), "rb",
                block_size=1024 * 1024
            ) as f:
                parquet = pq.ParquetFile(f)

                for group in groups:
                    texts = parquet.read_row_group(
                        group, columns=["text"]
                    )["text"].to_pylist()

                    occurrences = Counter()
                    documents = Counter()
                    characters = 0

                    for text in texts:
                        matches = Counter(
                            word for _, word in matcher.iter(text)
                        )

                        occurrences.update(matches)
                        documents.update(matches.keys())
                        characters += len(text)

                    results.append((
                        shard, group, len(texts), characters,
                        occurrences, documents,
                    ))

            return results

        except Exception as exc:
            print(
                f"Retry {attempt + 1}/5: {shard}: {exc}",
                flush=True,
            )

            if attempt == 4:
                raise

            time.sleep(2 ** attempt)


plan = set(db.execute(
    "SELECT shard, row_group FROM plan"
))

if len(plan) != TARGET // 1000:
    raise RuntimeError("Incorrect expansion plan size")

if plan & excluded:
    raise RuntimeError("Duplicate row groups detected")

if any(shard.endswith("/000_00000.parquet") for shard, _ in plan):
    raise RuntimeError("Original shard included in expansion")

print(f"Verified {len(plan):,} new row groups", flush=True)
print("Overlap with previous plan: 0", flush=True)

pending = db.execute("""
    SELECT p.shard, p.row_group
    FROM plan p
    LEFT JOIN completed c
        ON p.shard = c.shard
        AND p.row_group = c.row_group
    WHERE c.shard IS NULL
    ORDER BY p.shard, p.row_group
""").fetchall()

tasks = []

for shard, group in pending:
    if (
        tasks
        and tasks[-1][0] == shard
        and len(tasks[-1][1]) < 10
        and tasks[-1][1][-1] + 1 == group
    ):
        tasks[-1][1].append(group)
    else:
        tasks.append((shard, [group]))

random.Random(SEED).shuffle(tasks)

processed, characters = db.execute("""
    SELECT COALESCE(SUM(documents), 0),
           COALESCE(SUM(characters), 0)
    FROM completed
""").fetchone()

initial = processed
start = time.monotonic()

print(f"Workers: {args.workers}", flush=True)
print(f"Previously processed: {processed:,}", flush=True)
print(f"Remaining batches: {len(tasks):,}", flush=True)

with ThreadPoolExecutor(max_workers=args.workers) as pool:
    task_iter = iter(tasks)
    futures = set()

    def submit_next():
        task = next(task_iter, None)
        if task is not None:
            futures.add(pool.submit(scan, task))

    for _ in range(args.workers * 2):
        submit_next()

    while futures:
        done, _ = wait(futures, return_when=FIRST_COMPLETED)
        future = done.pop()
        futures.remove(future)
        results = future.result()
        submit_next()

        with db:
            for (
                shard, group, count, chars,
                occurrences, documents
            ) in results:

                inserted = db.execute("""
                    INSERT OR IGNORE INTO completed
                    VALUES (?, ?, ?, ?)
                """, (shard, group, count, chars))

                if inserted.rowcount == 0:
                    continue

                db.executemany("""
                    INSERT INTO frequency VALUES (?, ?, ?)
                    ON CONFLICT(word) DO UPDATE SET
                        occurrences = occurrences
                            + excluded.occurrences,
                        documents = documents
                            + excluded.documents
                """, [
                    (word, n, documents[word])
                    for word, n in occurrences.items()
                ])

                processed += count
                characters += chars

            db.executemany("""
                INSERT OR REPLACE INTO metadata VALUES (?, ?)
            """, [
                ("total_documents", str(processed)),
                ("total_characters", str(characters)),
            ])

        elapsed = max(time.monotonic() - start, 0.001)
        speed = (processed - initial) / elapsed
        remaining = (TARGET - processed) / max(speed, 0.001)

        print(
            f"SAVED | {processed + 10_000_000:,}/11,000,000 "
            f"combined docs | {speed:.1f} docs/sec | "
            f"ETA {remaining / 60:.1f} min",
            flush=True,
        )

if processed != TARGET:
    raise RuntimeError(f"Unexpected final document count: {processed}")

print("EXPANSION COMPLETE", flush=True)
db.close()
