import bz2
import re
import time
import sqlite3
import multiprocessing as mp
import xml.etree.ElementTree as ET

from pathlib import Path
from collections import Counter

import ahocorasick
import jamdict_data
import mwparserfromhell

DUMP = Path("data/wikipedia/jawiki-pages-articles.xml.bz2")
LIMIT = 5000
BATCH_SIZE = 50

REF_SINGLE = re.compile(
    r"<ref\b[^>]*/\s*>", re.IGNORECASE
)
REF_BLOCK = re.compile(
    r"<ref\b[^>]*?(?<!/)>.*?</ref\s*>",
    re.IGNORECASE | re.DOTALL,
)
GALLERY = re.compile(
    r"<gallery\b[^>]*>.*?</gallery\s*>",
    re.IGNORECASE | re.DOTALL,
)
REFERENCES = re.compile(
    r"<references\b[^>]*(?:/>|>.*?</references\s*>)",
    re.IGNORECASE | re.DOTALL,
)
MEDIA = re.compile(
    r"\[\[(?:file|image|ファイル|画像|category|カテゴリ):",
    re.IGNORECASE,
)
URL = re.compile(r"https?://[^\s<>]+")

MATCHER = None


def init_worker(words):
    global MATCHER

    MATCHER = ahocorasick.Automaton()

    for word in words:
        MATCHER.add_word(word, word)

    MATCHER.make_automaton()


def clean_text(text):
    text = REF_SINGLE.sub("\n", text)
    text = REF_BLOCK.sub("\n", text)
    text = GALLERY.sub("\n", text)
    text = REFERENCES.sub("\n", text)

    code = mwparserfromhell.parse(text)

    if MEDIA.search(text):
        for link in code.filter_wikilinks():
            title = str(link.title).strip().lower()

            if title.startswith((
                "file:", "image:", "ファイル:",
                "画像:", "category:", "カテゴリ:",
            )):
                try:
                    code.replace(link, "\n")
                except ValueError:
                    pass

    return URL.sub(" ", code.strip_code())


def read_articles():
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
            text = page.findtext(
                "{*}revision/{*}text", ""
            )

            if (
                namespace == "0"
                and redirect is None
                and text
                and "曖昧さ回避" not in title
            ):
                batch.append((title, text))
                count += 1

            page.clear()
            root.clear()

            if len(batch) >= BATCH_SIZE:
                yield batch
                batch = []

            if count >= LIMIT:
                break

        if batch:
            yield batch


def process_batch(batch):
    occurrences = Counter()
    documents = Counter()
    characters = 0

    for title, text in batch:
        clean = title + "\n" + clean_text(text)
        characters += len(clean)

        matches = Counter(
            word for _, word in MATCHER.iter(clean)
        )

        occurrences.update(matches)
        documents.update(matches.keys())

    return len(batch), characters, occurrences, documents


def benchmark(workers, words):
    print(f"\n=== {workers} WORKER(S) ===", flush=True)

    start = time.monotonic()
    processed = 0
    characters = 0
    occurrences = Counter()
    documents = Counter()

    with mp.Pool(
        processes=workers,
        initializer=init_worker,
        initargs=(words,),
    ) as pool:

        for result in pool.imap(
            process_batch, read_articles(), chunksize=1
        ):
            count, chars, occ, docs = result

            processed += count
            characters += chars
            occurrences.update(occ)
            documents.update(docs)

            if processed % 1000 == 0:
                elapsed = time.monotonic() - start

                print(
                    f"{processed:,} articles | "
                    f"{processed / elapsed:.1f} articles/sec",
                    flush=True,
                )

    elapsed = time.monotonic() - start

    print(f"Time: {elapsed:.2f}s")
    print(f"Speed: {processed / elapsed:.1f} articles/sec")
    print(f"Characters: {characters:,}")
    print(f"Unique forms: {len(occurrences):,}")
    print(f"Total matches: {sum(occurrences.values()):,}")

    return {
        "workers": workers,
        "seconds": elapsed,
        "speed": processed / elapsed,
        "characters": characters,
        "occurrences": occurrences,
        "documents": documents,
    }


def main():
    path = Path(jamdict_data.__file__).parent / "jamdict.db"

    with sqlite3.connect(path) as db:
        words = [
            row[0]
            for row in db.execute(
                "SELECT DISTINCT text FROM Kanji ORDER BY text"
            )
            if row[0]
        ]

    print(f"Vocabulary: {len(words):,} forms")
    print(f"CPU cores: {mp.cpu_count()}")

    results = []

    for workers in (1, 2, 4, 8):
        results.append(benchmark(workers, words))

    baseline = results[0]

    print("\n=== FINAL COMPARISON ===")

    for result in results:
        identical = (
            result["characters"] == baseline["characters"]
            and result["occurrences"] == baseline["occurrences"]
            and result["documents"] == baseline["documents"]
        )

        print(
            f'{result["workers"]} workers | '
            f'{result["speed"]:.1f} articles/sec | '
            f'{result["seconds"]:.2f}s | '
            f'{baseline["seconds"] / result["seconds"]:.2f}x | '
            f'Identical results: {identical}'
        )


if __name__ == "__main__":
    main()
