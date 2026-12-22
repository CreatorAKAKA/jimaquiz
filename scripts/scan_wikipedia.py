import argparse
import bz2
import hashlib
import multiprocessing as mp
import sqlite3
import time
import xml.etree.ElementTree as ET

from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import jamdict_data
import mwparserfromhell

from benchmark_wikipedia import init_worker, process_batch

DUMP = Path("data/wikipedia/jawiki-pages-articles.xml.bz2")
OUTPUT = Path("data/wikipedia/frequency.db")

BATCH_SIZE = 50
CHECKPOINT = 5000


def read_batches(skip):
    count = 0
    batch = []

    with bz2.open(DUMP, "rb") as file:
        parser = ET.iterparse(
            file, events=("start", "end")
        )
        _, root = next(parser)

        for event, page in parser:
            if event != "end" or not page.tag.endswith("}page"):
                continue

            title = page.findtext("{*}title", "")
            namespace = page.findtext("{*}ns", "")
            redirect = page.find("{*}redirect")
            text = page.findtext("{*}revision/{*}text", "")

            if (
                namespace == "0"
                and redirect is None
                and text
                and "曖昧さ回避" not in title
            ):
                count += 1

                if count > skip:
                    batch.append((title, text))

            page.clear()
            root.clear()

            if count == skip and skip:
                print("Resume position reached.", flush=True)

            if len(batch) >= BATCH_SIZE:
                yield batch
                batch = []

        if batch:
            yield batch


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()

    if args.workers < 1:
        parser.error("--workers must be positive")

    path = Path(jamdict_data.__file__).parent / "jamdict.db"

    with sqlite3.connect(path) as db:
        words = [
            row[0]
            for row in db.execute(
                "SELECT DISTINCT text FROM Kanji ORDER BY text"
            )
            if row[0]
        ]

    vocab_hash = hashlib.sha256(
        "\n".join(words).encode("utf-8")
    ).hexdigest()

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)

    db = sqlite3.connect(OUTPUT)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=FULL")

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
    """)

    settings = {
        "dataset": "jawiki",
        "dump_date": "20261201",
        "dump_bytes": str(DUMP.stat().st_size),
        "dump_mtime_ns": str(DUMP.stat().st_mtime_ns),
        "vocab_hash": vocab_hash,
        "counting_method": "raw_substring",
        "cleaning_method": "optimized_wikitext_v1",
        "parser_version": mwparserfromhell.__version__,
        "include_title": "true",
    }

    metadata = dict(
        db.execute("SELECT key, value FROM metadata")
    )

    for key, value in settings.items():
        if key in metadata and metadata[key] != value:
            raise RuntimeError(
                f"Metadata mismatch: {key}"
            )

    with db:
        db.executemany(
            "INSERT OR IGNORE INTO metadata VALUES (?, ?)",
            settings.items(),
        )

    processed = int(metadata.get("total_documents", 0))
    characters = int(metadata.get("total_characters", 0))

    if metadata.get("complete") == "true":
        print("Wikipedia scan already complete.")
        db.close()
        return

    initial = processed
    saved = processed

    occurrences = Counter()
    documents = Counter()

    start = time.monotonic()

    def checkpoint(complete=False):
        nonlocal saved

        with db:
            db.executemany("""
                INSERT INTO frequency
                    (word, occurrences, documents)
                VALUES (?, ?, ?)
                ON CONFLICT(word) DO UPDATE SET
                    occurrences =
                        frequency.occurrences
                        + excluded.occurrences,
                    documents =
                        frequency.documents
                        + excluded.documents
            """, (
                (word, count, documents[word])
                for word, count in occurrences.items()
            ))

            db.executemany("""
                INSERT INTO metadata VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET
                    value = excluded.value
            """, [
                ("total_documents", str(processed)),
                ("total_characters", str(characters)),
                ("complete", str(complete).lower()),
            ])

        occurrences.clear()
        documents.clear()
        saved = processed

        elapsed = time.monotonic() - start
        speed = (processed - initial) / max(elapsed, 0.001)

        unique = db.execute(
            "SELECT COUNT(*) FROM frequency"
        ).fetchone()[0]

        print(
            f"SAVED | {processed:,} articles | "
            f"{speed:.1f} articles/sec | "
            f"{unique:,}/{len(words):,} forms "
            f"({unique / len(words):.2%}) | "
            f"{characters:,} characters",
            flush=True,
        )

    print(f"Vocabulary: {len(words):,} forms")
    print(f"Workers: {args.workers}")
    print(f"Previously scanned: {processed:,}")
    print(f"Output: {OUTPUT}", flush=True)

    if processed:
        print(
            "Replaying compressed XML to resume position...",
            flush=True,
        )

    executor = ProcessPoolExecutor(
        max_workers=args.workers,
        mp_context=mp.get_context("spawn"),
        initializer=init_worker,
        initargs=(words,),
    )

    pending = []
    batches = read_batches(processed)

    try:
        for batch in batches:
            pending.append(
                executor.submit(process_batch, batch)
            )

            if len(pending) >= args.workers * 2:
                count, chars, occ, docs = pending.pop(0).result()

                processed += count
                characters += chars
                occurrences.update(occ)
                documents.update(docs)

                if processed - saved >= CHECKPOINT:
                    checkpoint()

        for future in pending:
            count, chars, occ, docs = future.result()

            processed += count
            characters += chars
            occurrences.update(occ)
            documents.update(docs)

            if processed - saved >= CHECKPOINT:
                checkpoint()

        checkpoint(complete=True)

        print("\n=== WIKIPEDIA SCAN COMPLETE ===")
        print(f"Articles: {processed:,}")
        print(f"Characters: {characters:,}")

    except KeyboardInterrupt:
        print(
            "\nInterrupted. Last committed checkpoint "
            "is preserved.",
            flush=True,
        )
        raise

    finally:
        batches.close()
        executor.shutdown(
            wait=True,
            cancel_futures=True,
        )
        db.close()


if __name__ == "__main__":
    main()
