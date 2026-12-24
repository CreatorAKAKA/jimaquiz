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

STROKLE_USE_XP = 30
STROKLE_COMPONENT_XP = 10
STROKLE_SOLVE_XP = 20
STROKLE_BLIND_XP = 30
STROKLE_WIN_XP = 50

HOTBAR_MAX_SLOTS = 5
HOTBAR_UNLOCK_GAMES = 10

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

        conn.execute("""
            CREATE TABLE IF NOT EXISTS account_bonus_xp (
                profile_id TEXT PRIMARY KEY,
                xp_units INTEGER NOT NULL DEFAULT 0
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS kanji_hotbar (
                profile_id TEXT NOT NULL,
                slot INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 4),
                kanji TEXT NOT NULL,
                PRIMARY KEY (profile_id, slot),
                UNIQUE (profile_id, kanji)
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

def award_strokle_component_xp(
    conn,
    profile_id,
    game,
    timestamp
):
    counts = game.get("componentMatchCounts") or {}
    eligible = set(game.get("guessedKanji") or [])

    if game.get("sutegoma"):
        eligible.add(game["sutegoma"])

    for kanji in eligible:
        if kanji not in counts:
            continue

        count = counts[kanji]

        if not isinstance(count, int) or count < 0:
            continue

        cursor = conn.execute("""
            INSERT OR IGNORE INTO kanji_events (
                profile_id, source, event_id,
                payload, created_at
            )
            VALUES (?, ?, ?, ?, ?)
        """, (
            profile_id,
            "strokle_component",
            f'{game["id"]}:{kanji}',
            json.dumps({
                "kanji": kanji,
                "matches": count
            }, ensure_ascii=False),
            timestamp
        ))

        if cursor.rowcount and count > 0:
            update_kanji_progress(
                conn,
                profile_id,
                kanji,
                timestamp,
                xp_units=count * STROKLE_COMPONENT_XP
            )

def award_strokle_sutegoma_xp(
    conn,
    profile_id,
    game,
    timestamp
):
    kanji = game.get("sutegoma")

    if not kanji or kanji in (game.get("guessedKanji") or []):
        return

    cursor = conn.execute("""
        INSERT OR IGNORE INTO kanji_events (
            profile_id, source, event_id,
            payload, created_at
        )
        VALUES (?, ?, ?, ?, ?)
    """, (
        profile_id,
        "strokle_sutegoma",
        game["id"],
        json.dumps({
            "kanji": kanji
        }, ensure_ascii=False),
        timestamp
    ))

    if cursor.rowcount:
        update_kanji_progress(
            conn,
            profile_id,
            kanji,
            timestamp,
            xp_units=STROKLE_USE_XP
        )

def award_strokle_blind_multiplier(
    conn,
    profile_id,
    game,
    timestamp
):
    if not (
        game["won"]
        and game["hintsUsed"] == 0
        and not game.get("autoFilterUsed")
        and not game.get("jlptFilterUsed")
    ):
        return

    def award_bonus(event_id, kanji, xp):
        cursor = conn.execute("""
            INSERT OR IGNORE INTO kanji_events (
                profile_id, source, event_id,
                payload, created_at
            )
            VALUES (?, ?, ?, ?, ?)
        """, (
            profile_id,
            "strokle_blind_multiplier",
            event_id,
            json.dumps({
                "kanji": kanji,
                "xp_units": xp
            }, ensure_ascii=False),
            timestamp
        ))

        if cursor.rowcount and xp > 0:
            update_kanji_progress(
                conn,
                profile_id,
                kanji,
                timestamp,
                xp_units=xp
            )

    eligible = set(game.get("guessedKanji") or [])

    if game.get("sutegoma"):
        eligible.add(game["sutegoma"])

    for kanji in eligible:
        award_bonus(
            f'{game["id"]}:usage:{kanji}',
            kanji,
            STROKLE_USE_XP
        )

    award_bonus(
        f'{game["id"]}:victory',
        game["target"],
        STROKLE_SOLVE_XP
        + STROKLE_WIN_XP
        - STROKLE_BLIND_XP
    )

    components = conn.execute("""
        SELECT payload
        FROM kanji_events
        WHERE profile_id = ?
          AND source = 'strokle_component'
          AND substr(event_id, 1, ?) = ?
    """, (
        profile_id,
        len(game["id"]) + 1,
        game["id"] + ":"
    )).fetchall()

    for (payload,) in components:
        component = json.loads(payload)
        kanji = component["kanji"]

        award_bonus(
            f'{game["id"]}:component:{kanji}',
            kanji,
            component["matches"] * STROKLE_COMPONENT_XP
        )

def migrate_strokle_use_xp():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("BEGIN IMMEDIATE")

        profiles = conn.execute("""
            SELECT DISTINCT profile_id
            FROM kanji_events
            WHERE source = 'strokle'
        """).fetchall()

        for (profile_id,) in profiles:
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
                "migration",
                "strokle_use_xp_v2",
                "{}",
                datetime.now(timezone.utc).isoformat()
            ))

            if cursor.rowcount == 0:
                continue

            conn.execute("""
                UPDATE kanji_progress
                SET xp_units = xp_units + uses * 20
                WHERE profile_id = ?
            """, (profile_id,))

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

            award_strokle_component_xp(
                conn,
                profile_id,
                game,
                timestamp
            )

            award_strokle_sutegoma_xp(
                conn,
                profile_id,
                game,
                timestamp
            )

            award_strokle_blind_multiplier(
                conn,
                profile_id,
                game,
                timestamp
            )

            if cursor.rowcount == 0:
                row = conn.execute(
                    """
                    SELECT payload
                    FROM kanji_events
                    WHERE profile_id = ?
                      AND source = 'strokle'
                      AND event_id = ?
                    """,
                    (profile_id, game["id"])
                ).fetchone()

                if row:
                    existing = json.loads(row[0])

                    for key, value in game.items():
                        if value is not None and existing.get(key) is None:
                            existing[key] = value

                    conn.execute(
                        """
                        UPDATE kanji_events
                        SET payload = ?
                        WHERE profile_id = ?
                          AND source = 'strokle'
                          AND event_id = ?
                        """,
                        (
                            json.dumps(existing, ensure_ascii=False),
                            profile_id,
                            game["id"]
                        )
                    )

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

def get_hotbar_capacity(conn, profile_id):
    completed_games = conn.execute("""
        SELECT COUNT(*)
        FROM kanji_events
        WHERE profile_id = ?
          AND source = 'strokle'
    """, (profile_id,)).fetchone()[0]

    unlocked_slots = (
        HOTBAR_MAX_SLOTS
        if completed_games >= HOTBAR_UNLOCK_GAMES
        else 0
    )

    return completed_games, unlocked_slots

def load_hotbar(profile_id=DEFAULT_PROFILE):
    with sqlite3.connect(DB_PATH) as conn:
        completed_games, unlocked_slots = get_hotbar_capacity(
            conn, profile_id
        )

        rows = conn.execute("""
            SELECT slot, kanji
            FROM kanji_hotbar
            WHERE profile_id = ?
        """, (profile_id,)).fetchall()

        progress_rows = conn.execute("""
            SELECT kanji, xp_units
            FROM kanji_progress
            WHERE profile_id = ?
              AND xp_units > 0
        """, (profile_id,)).fetchall()

        bonus_row = conn.execute(
            "SELECT xp_units FROM account_bonus_xp "
            "WHERE profile_id = ?",
            (profile_id,),
        ).fetchone()

        bonus_units = bonus_row[0] if bonus_row else 0

    slots = [None] * HOTBAR_MAX_SLOTS

    for slot, kanji in rows:
        slots[slot] = kanji

    return {
        "slots": slots,
        "completed_games": completed_games,
        "unlocked_slots": unlocked_slots,
        "max_slots": HOTBAR_MAX_SLOTS,
        "account_bonus_xp": bonus_units / XP_SCALE,
        "xp_by_kanji": {
            kanji: xp_units / XP_SCALE
            for kanji, xp_units in progress_rows
        }
    }

def save_hotbar(slots, profile_id=DEFAULT_PROFILE):
    if len(slots) != HOTBAR_MAX_SLOTS:
        raise ValueError("Invalid number of hotbar slots")

    equipped = [kanji for kanji in slots if kanji is not None]

    if len(equipped) != len(set(equipped)):
        raise ValueError("Duplicate kanji are not allowed")

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("BEGIN IMMEDIATE")

        _, unlocked_slots = get_hotbar_capacity(
            conn, profile_id
        )

        for slot, kanji in enumerate(slots):
            if kanji is None:
                continue

            if slot >= unlocked_slots:
                raise ValueError("Hotbar is locked")

            discovered = conn.execute("""
                SELECT 1
                FROM kanji_progress
                WHERE profile_id = ?
                  AND kanji = ?
                  AND (
                    uses > 0
                    OR solves > 0
                    OR flashcard_reviews > 0
                  )
            """, (profile_id, kanji)).fetchone()

            if not discovered:
                raise ValueError(f"{kanji} is not discovered")

        conn.execute("""
            DELETE FROM kanji_hotbar
            WHERE profile_id = ?
        """, (profile_id,))

        conn.executemany("""
            INSERT INTO kanji_hotbar (
                profile_id, slot, kanji
            )
            VALUES (?, ?, ?)
        """, [
            (profile_id, slot, kanji)
            for slot, kanji in enumerate(slots)
            if kanji is not None
        ])

    return load_hotbar(profile_id)

def award_account_bonus_xp(conn, profile_id, xp_units):
    if xp_units < 0:
        raise ValueError("Negative XP bonus")

    conn.execute("""
        INSERT INTO account_bonus_xp (
            profile_id, xp_units
        )
        VALUES (?, ?)

        ON CONFLICT(profile_id)
        DO UPDATE SET
            xp_units = xp_units + excluded.xp_units
    """, (profile_id, xp_units))
