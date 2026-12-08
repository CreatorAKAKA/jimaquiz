import json
import sqlite3
import gzip
import xml.etree.ElementTree as ET
from pathlib import Path
from functools import lru_cache

from database import DB_PATH
from datetime import datetime, timezone



JOYO_PATH = (
    Path(__file__).resolve().parent.parent
    / "frontend"
    / "src"
    / "strokle"
    / "src"
    / "data"
    / "joyo.json"
)

KANJIDIC_PATH = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "kanjidic2.xml.gz"
)

DEFAULT_PROFILE = "local"

XP_SCALE = 10

STROKLE_USE_XP = 10
STROKLE_SOLVE_XP = 20
STROKLE_BLIND_XP = 30
STROKLE_WIN_XP = 50

FLASHCARD_REVIEW_XP = 1



@lru_cache(maxsize=1)
def load_joyo():
    with open(JOYO_PATH, encoding="utf-8") as file:
        return json.load(file)


def init_kanjidex():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS kanji_progress (
                profile_id TEXT NOT NULL,
                kanji TEXT NOT NULL,
                xp_units INTEGER NOT NULL DEFAULT 0,
                encounters INTEGER NOT NULL DEFAULT 0,
                uses INTEGER NOT NULL DEFAULT 0,
                solves INTEGER NOT NULL DEFAULT 0,
                blind_solves INTEGER NOT NULL DEFAULT 0,
                flashcard_reviews INTEGER NOT NULL DEFAULT 0,
                first_encountered_at TEXT,
                last_activity_at TEXT,

                PRIMARY KEY (profile_id, kanji)
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS kanji_events (
                profile_id TEXT NOT NULL,
                source TEXT NOT NULL,
                event_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                created_at TEXT NOT NULL,

                PRIMARY KEY (profile_id, source, event_id)
            )
        """)

@lru_cache(maxsize=1)
def load_supported_kanji():
    with gzip.open(KANJIDIC_PATH, "rb") as file:
        root = ET.parse(file).getroot()

    return frozenset(
        entry.findtext("literal")
        for entry in root.findall("character")
    ) | frozenset(load_joyo())


def is_kanji(character):
    return character in load_supported_kanji()

def update_kanji_progress(
    conn,
    profile_id,
    kanji,
    timestamp,
    xp_units=0,
    encounters=0,
    uses=0,
    solves=0,
    blind_solves=0,
    flashcard_reviews=0
):
    if not is_kanji(kanji):
        return

    conn.execute("""
        INSERT INTO kanji_progress (
            profile_id,
            kanji,
            xp_units,
            encounters,
            uses,
            solves,
            blind_solves,
            flashcard_reviews,
            first_encountered_at,
            last_activity_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

        ON CONFLICT(profile_id, kanji) DO UPDATE SET
            xp_units = xp_units + excluded.xp_units,
            encounters = encounters + excluded.encounters,
            uses = uses + excluded.uses,
            solves = solves + excluded.solves,
            blind_solves = blind_solves + excluded.blind_solves,
            flashcard_reviews =
                flashcard_reviews + excluded.flashcard_reviews,
            first_encountered_at = MIN(
                first_encountered_at,
                excluded.first_encountered_at
            ),
            last_activity_at = MAX(
                last_activity_at,
                excluded.last_activity_at
            )
    """, (
        profile_id,
        kanji,
        xp_units,
        encounters,
        uses,
        solves,
        blind_solves,
        flashcard_reviews,
        timestamp,
        timestamp
    ))

def import_strokle_history(
    games,
    profile_id=DEFAULT_PROFILE
):
    imported = 0

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("BEGIN IMMEDIATE")

        for game in games:
            timestamp = datetime.fromtimestamp(
                game["completedAt"] / 1000,
                tz=timezone.utc
            ).isoformat()

            cursor = conn.execute("""
                INSERT OR IGNORE INTO kanji_events (
                    profile_id,
                    source,
                    event_id,
                    payload,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?)
            """, (
                profile_id,
                "strokle",
                game["id"],
                json.dumps(game, ensure_ascii=False),
                timestamp
            ))

            if cursor.rowcount == 0:
                continue

            target = game["target"]

            update_kanji_progress(
                conn,
                profile_id,
                target,
                timestamp,
                encounters=1
            )

            for kanji in set(game.get("guessedKanji") or []):
                update_kanji_progress(
                    conn,
                    profile_id,
                    kanji,
                    timestamp,
                    xp_units=STROKLE_USE_XP,
                    uses=1
                )

            if game["won"]:
                blind = (
                    game["hintsUsed"] == 0
                    and not game.get("autoFilterUsed")
                    and not game.get("jlptFilterUsed")
                )

                xp = STROKLE_SOLVE_XP + STROKLE_WIN_XP

                if blind:
                    xp += STROKLE_BLIND_XP

                update_kanji_progress(
                    conn,
                    profile_id,
                    target,
                    timestamp,
                    xp_units=xp,
                    solves=1,
                    blind_solves=int(blind)
                )

            imported += 1

    return imported

def load_kanjidex(profile_id=DEFAULT_PROFILE):
    joyo = load_joyo()

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row

        rows = conn.execute("""
            SELECT *
            FROM kanji_progress
            WHERE profile_id = ?
        """, (profile_id,)).fetchall()

    progress = {}

    for row in rows:
        item = dict(row)
        kanji = item.pop("kanji")
        item.pop("profile_id")

        item["xp"] = item.pop("xp_units") / XP_SCALE

        item["state"] = (
            "discovered"
            if (
                item["uses"]
                or item["solves"]
                or item["flashcard_reviews"]
            )
            else "encountered"
        )

        progress[kanji] = item

    return {
        "joyo": list(joyo),
        "progress": progress,
        "total_joyo": len(joyo),
        "total_supported": len(load_supported_kanji()),
        "joyo_encountered": sum(
            kanji in joyo for kanji in progress
        ),
        "joyo_discovered": sum(
            kanji in joyo and item["state"] == "discovered"
            for kanji, item in progress.items()
        ),
        "extra_encountered": sum(
            kanji not in joyo for kanji in progress
        ),
        "extra_discovered": sum(
            kanji not in joyo and item["state"] == "discovered"
            for kanji, item in progress.items()
        )
    }