import json
import math
import sqlite3
from bisect import bisect_right
from contextlib import closing
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FREQUENCY_DB = ROOT / "data/fukanji/lexical_frequency.db"
CONFIG_PATH = ROOT / "backend/config/fukanji_rarity.json"
JLPT_DB = ROOT / "data/dictionary_index_updated.db"

JLPT_RARITIES = {
    "N5": ("maguro", 50, 99),
    "N4": ("shake", 100, 399),
    "N3": ("iruka", 400, 699),
    "N2": ("fugu", 700, 999),
    "N1": ("fuka", 1000, None),
}

CONFIG = json.loads(CONFIG_PATH.read_text())
THRESHOLDS = CONFIG["frequency_thresholds"]
DEPTH_CONFIG = CONFIG["known_depth"]


def connect():
    return sqlite3.connect(
        FREQUENCY_DB.resolve().as_uri() + "?mode=ro",
        uri=True,
    )


@lru_cache(maxsize=1)
def get_manual_overrides():
    words = CONFIG["manual_fuka_overrides"]
    placeholders = ",".join("?" for _ in words)

    with closing(connect()) as db:
        rows = db.execute(
            f"""
            SELECT DISTINCT entry_id
            FROM form_entries
            WHERE word IN ({placeholders})
            """,
            words,
        ).fetchall()

    return frozenset(row[0] for row in rows)


@lru_cache(maxsize=1)
def get_global_frequencies():
    with closing(connect()) as db:
        rows = db.execute("""
            SELECT l.per_million
            FROM lexical_frequency AS l
            JOIN (
                SELECT DISTINCT entry_id
                FROM form_entries
                WHERE length(word) > 1
                  AND (
                      word GLOB '*[㐀-䶿]*'
                      OR word GLOB '*[一-鿿]*'
                  )
            ) AS eligible
                ON eligible.entry_id = l.entry_id
            WHERE l.per_million IS NOT NULL
            ORDER BY l.per_million
        """).fetchall()

    return tuple(row[0] for row in rows)


def get_rarity(frequency, promoted=False):
    if promoted or frequency is None:
        return "fuka"

    for tier in ("fuka", "fugu", "iruka", "shake"):
        if frequency <= THRESHOLDS[tier]:
            return tier

    return "maguro"


def calculate_depth(
    per_million: float | None,
    shortest_length: int = 2,
    promoted: bool = False,
) -> int:
    if per_million is None:
        return round(
            CONFIG["unknown_base_depth"]
            + CONFIG["unknown_length_scale"]
            * math.log2(max(1, shortest_length))
        )

    if per_million <= 0:
        return DEPTH_CONFIG["maximum"]

    depth = round(
        DEPTH_CONFIG["fuka_base"]
        + DEPTH_CONFIG["log10_scale"]
        * math.log10(
            THRESHOLDS["fuka"] / per_million
        )
    )

    if promoted:
        depth = max(
            depth,
            CONFIG["promoted_fuka_minimum_depth"],
        )

    return max(
        DEPTH_CONFIG["minimum"],
        min(DEPTH_CONFIG["maximum"], depth),
    )


@lru_cache(maxsize=1)
def get_preferred_spellings():
    dictionary_path = ROOT / "data/jmdict/jamdict_unified.db"

    with closing(sqlite3.connect(
        dictionary_path.resolve().as_uri() + "?mode=ro",
        uri=True,
    )) as db:
        spelling_order = {
            (entry_id, word): order
            for entry_id, word, order in db.execute("""
                SELECT idseq, text, MIN(ID)
                FROM Kanji
                GROUP BY idseq, text
            """)
        }

    with closing(connect()) as db:
        rows = db.execute("""
            SELECT e.entry_id, e.word, f.per_million
            FROM form_entries e
            LEFT JOIN form_frequency f
                ON f.word = e.word
        """).fetchall()

    preferred = {}
    priorities = {}

    for entry_id, word, frequency in rows:
        priority = (
            frequency is None,
            -(frequency or 0),
            spelling_order.get((entry_id, word), float("inf")),
            word,
        )

        if entry_id not in priorities or priority < priorities[entry_id]:
            priorities[entry_id] = priority
            preferred[entry_id] = word

    return preferred


@lru_cache(maxsize=256)
def get_vocabulary_pool(target: str) -> dict:
    with closing(connect()) as db:
        rows = db.execute("""
            SELECT
                f.word,
                f.entry_id,
                l.per_million,
                l.shortest_length
            FROM form_entries AS f
            JOIN lexical_frequency AS l
                ON f.entry_id = l.entry_id
            WHERE instr(f.word, ?) > 0
        """, (target,)).fetchall()

    grouped = {}

    for word, entry_id, frequency, shortest_length in rows:
        if word == target:
            continue

        grouped.setdefault(word, []).append({
            "entry_id": entry_id,
            "per_million": frequency,
            "shortest_length": shortest_length,
        })

    overrides = get_manual_overrides()
    pool = {}

    for word, entries in grouped.items():
        known = [
            entry for entry in entries
            if entry["per_million"] is not None
        ]

        if known:
            selected = max(
                known,
                key=lambda e: (
                    e["per_million"],
                    -e["entry_id"],
                ),
            )
        else:
            selected = min(
                entries,
                key=lambda e: (
                    e["shortest_length"],
                    e["entry_id"],
                ),
            )

        frequency = selected["per_million"]
        promoted = selected["entry_id"] in overrides

        pool[word] = {
            "candidates": entries,
            "entry_ids": sorted({
                e["entry_id"] for e in entries
            }),
            "scoring_entry_id": selected["entry_id"],
            "per_million": frequency,
            "shortest_length": selected["shortest_length"],
            "source": (
                "corpus_lexical"
                if frequency is not None
                else "unknown"
            ),
            "promoted": promoted,
            "rarity": get_rarity(frequency, promoted),
        }

    return pool


@lru_cache(maxsize=1)
def get_jlpt_levels():
    with closing(sqlite3.connect(
        JLPT_DB.resolve().as_uri() + "?mode=ro",
        uri=True,
    )) as db:
        rows = db.execute("""
            SELECT entry_id, word, level
            FROM jlpt_vocab
        """).fetchall()

    exact = {}
    entries = {}

    for entry_id, word, level in rows:
        if level not in JLPT_RARITIES:
            continue

        exact.setdefault((entry_id, word), set()).add(level)
        entries.setdefault(entry_id, set()).add(level)

    return exact, entries


def get_jlpt_level(word, entry_id):
    _, entries = get_jlpt_levels()
    levels = entries.get(entry_id)

    return max(levels) if levels else None


def evaluate_guess(
    target: str,
    word: str,
    mode: str = "original",
) -> dict:
    word = word.strip()

    if word == target:
        return {
            "valid": False,
            "reason": "standalone_kanji",
        }

    if target not in word:
        return {
            "valid": False,
            "reason": "missing_target",
        }

    pool = get_vocabulary_pool(target)

    if word not in pool:
        return {
            "valid": False,
            "reason": "not_in_dictionary",
        }

    info = pool[word]

    if mode == "jlpt":
        exact_jlpt, entry_jlpt = get_jlpt_levels()

        exact_candidates = [
            entry for entry in info["candidates"]
            if (entry["entry_id"], word) in exact_jlpt
        ]

        if exact_candidates:
            selected = max(
                exact_candidates,
                key=lambda entry: (
                    max(
                        int(level[1:])
                        for level in entry_jlpt[
                            entry["entry_id"]
                        ]
                    ),
                    entry["per_million"] or 0,
                    -entry["entry_id"],
                ),
            )

            frequency = selected["per_million"]
            promoted = selected["entry_id"] in get_manual_overrides()

            info = {
                **info,
                "scoring_entry_id": selected["entry_id"],
                "per_million": frequency,
                "shortest_length": selected["shortest_length"],
                "source": (
                    "corpus_lexical"
                    if frequency is not None
                    else "unknown"
                ),
                "promoted": promoted,
                "rarity": get_rarity(frequency, promoted),
            }

    frequency = info["per_million"]
    rarity = info["rarity"]

    depth = calculate_depth(
        frequency,
        info["shortest_length"],
        info["promoted"],
    )

    jlpt_level = None
    rarity_source = "corpus"

    if mode == "jlpt":
        jlpt_level = get_jlpt_level(
            word,
            info["scoring_entry_id"],
        )

        if jlpt_level:
            rarity, minimum, maximum = JLPT_RARITIES[jlpt_level]

            if jlpt_level == "N1":
                depth = max(
                    depth,
                    minimum + round(depth * 0.5),
                )
            else:
                depth = max(minimum, depth)

                if maximum is not None:
                    depth = min(maximum, depth)

            rarity_source = "jlpt"
        else:
            rarity = "fuka"
            depth = 1000 + round(depth * 0.5)
            rarity_source = "outside_jlpt"

    percentile = None

    if frequency is not None:
        frequencies = get_global_frequencies()

        if frequencies:
            percentile = (
                len(frequencies)
                - bisect_right(frequencies, frequency)
            ) / len(frequencies)

    return {
        "valid": True,
        "word": word,
        "target": target,
        "entry_ids": info["entry_ids"],
        "scoring_entry_id": info["scoring_entry_id"],
        "frequency": frequency,
        "frequency_source": info["source"],
        "depth": depth,
        "mode": mode,
        "jlpt_level": jlpt_level,
        "rarity_source": rarity_source,
        "rarity_percentile": percentile,
        "rarity": rarity,
        "promoted": info["promoted"],
        "fuka": rarity == "fuka",
    }


def get_alternative_words(
    target: str,
    excluded_word: str = "",
    mode: str = "original",
    limit: int = 10,
    dive_id: str = "",
) -> dict:
    import hashlib

    limit = 10 if limit is None or limit == 0 else max(1, min(limit, 10))

    pool = get_vocabulary_pool(target)
    preferred = get_preferred_spellings()

    excluded_ids = set(
        pool.get(excluded_word, {}).get("entry_ids", [])
    )

    groups = {
        "fuka": {},
        "fugu": {},
        "iruka": {},
        "shake": {},
        "maguro": {},
    }

    for word in pool:
        if word == excluded_word:
            continue

        result = evaluate_guess(target, word, mode)

        if not result["valid"]:
            continue

        if mode == "jlpt" and not result["jlpt_level"]:
            continue

        entry_id = result["scoring_entry_id"]

        if entry_id in excluded_ids:
            continue

        if preferred.get(entry_id) != word:
            continue

        item = {
            "word": word,
            "depth": result["depth"],
            "frequency": result["frequency"],
            "jlpt_level": result["jlpt_level"],
            "entry_id": entry_id,
        }

        group = groups[result["rarity"]]
        group[entry_id] = item

    response = {}

    for rarity, entries in groups.items():
        words = list(entries.values())

        words.sort(key=lambda item: (
            item["frequency"] is None,
            -(item["frequency"] or 0),
            item["word"],
        ))

        if rarity == "fuka":
            # Stable randomized ranking, independent of excluded words.
            seed = f"{dive_id}:{target}:{mode}:fuka"

            words.sort(key=lambda item: hashlib.sha256(
                f'{seed}:{item["entry_id"]}'.encode()
            ).digest())

        response[rarity] = {
            "words": words[:limit],
        }

        if rarity != "fuka" or len(words) <= 10:
            response[rarity]["total"] = len(words)

    return response
