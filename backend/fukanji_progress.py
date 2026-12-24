import sqlite3
from datetime import datetime, timezone

from database import DB_PATH
from kanjidex import DEFAULT_PROFILE


def init_fukanji_progress():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS fukanji_records (
                profile_id TEXT NOT NULL,
                mode TEXT NOT NULL
                    CHECK (mode IN ('original', 'jlpt')),
                depth INTEGER NOT NULL CHECK (depth >= 0),
                word_count INTEGER NOT NULL,
                fuka_count INTEGER NOT NULL,
                achieved_at TEXT NOT NULL,

                PRIMARY KEY (profile_id, mode)
            )
        """)


def load_fukanji_records(profile_id=DEFAULT_PROFILE):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row

        rows = conn.execute("""
            SELECT mode, depth, word_count,
                   fuka_count, achieved_at
            FROM fukanji_records
            WHERE profile_id = ?
        """, (profile_id,)).fetchall()

    records = {
        "original": None,
        "jlpt": None,
    }

    for row in rows:
        records[row["mode"]] = dict(row)

    return records


def save_fukanji_record(
    mode,
    depth,
    word_count,
    fuka_count,
    profile_id=DEFAULT_PROFILE,
):
    timestamp = datetime.now(timezone.utc).isoformat()

    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute("""
            INSERT INTO fukanji_records (
                profile_id, mode, depth,
                word_count, fuka_count, achieved_at
            )
            VALUES (?, ?, ?, ?, ?, ?)

            ON CONFLICT(profile_id, mode)
            DO UPDATE SET
                depth = excluded.depth,
                word_count = excluded.word_count,
                fuka_count = excluded.fuka_count,
                achieved_at = excluded.achieved_at

            WHERE excluded.depth > fukanji_records.depth
        """, (
            profile_id, mode, depth,
            word_count, fuka_count, timestamp,
        ))

        new_record = cursor.rowcount > 0

    return {
        "new_record": new_record,
        "record": load_fukanji_records(profile_id)[mode],
    }


FUKANJI_XP_UNITS = {
    "fuka": 20,
    "fugu": 15,
    "iruka": 12,
    "shake": 10,
    "maguro": 10,
}


def fibonacci_xp_bonus(answer_count):
    bonus = 0
    a, b = 1, 2

    while a <= answer_count:
        bonus += 1
        a, b = b, a + b

    return bonus


def calculate_fukanji_xp(answers):
    from kanjidex import is_kanji

    bonus_units = fibonacci_xp_bonus(len(answers)) * 10
    rewards = {}

    for answer in answers:
        xp_units = (
            bonus_units
            + FUKANJI_XP_UNITS[answer["rarity"]]
        )

        if answer.get("first_use", False):
            xp_units += 10

        for kanji in set(answer["word"]):
            if not is_kanji(kanji):
                continue

            rewards[kanji] = (
                rewards.get(kanji, 0) + xp_units
            )

    return rewards


def init_fukanji_word_history():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS fukanji_word_history (
                profile_id TEXT NOT NULL,
                entry_id INTEGER NOT NULL,
                first_word TEXT NOT NULL,
                first_used_at TEXT NOT NULL,
                PRIMARY KEY (profile_id, entry_id)
            )
        """)


def register_fukanji_word(
    conn,
    profile_id,
    entry_id,
    word,
    timestamp,
):
    cursor = conn.execute("""
        INSERT OR IGNORE INTO fukanji_word_history (
            profile_id,
            entry_id,
            first_word,
            first_used_at
        )
        VALUES (?, ?, ?, ?)
    """, (profile_id, entry_id, word, timestamp))

    return cursor.rowcount == 1


def complete_fukanji_dive(
    dive_id,
    mode,
    answers,
    depth,
    fuka_count,
    failed_target=None,
    profile_id=DEFAULT_PROFILE,
    rejected_guesses=None,
):
    import json
    from collections import Counter
    from kanjidex import (
        is_kanji,
        update_kanji_progress,
        award_account_bonus_xp,
        XP_SCALE,
    )

    timestamp = datetime.now(timezone.utc).isoformat()

    request = {
        "mode": mode,
        "answers": [
            {"target": a["target"], "word": a["word"]}
            for a in answers
        ],
        "failed_target": failed_target,
        "rejected_guesses": rejected_guesses or [],
    }

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("BEGIN IMMEDIATE")

        existing = conn.execute("""
            SELECT payload
            FROM kanji_events
            WHERE profile_id = ?
              AND source = 'fukanji'
              AND event_id = ?
        """, (profile_id, dive_id)).fetchone()

        if existing:
            saved = json.loads(existing["payload"])

            saved_request = saved["request"]
            saved_request.setdefault("rejected_guesses", [])

            if saved_request != request:
                raise ValueError("Conflicting dive ID")

            return saved["response"]

        usage = Counter()
        first_use_count = 0
        scored_answers = []

        for answer in answers:
            first_use = register_fukanji_word(
                conn,
                profile_id,
                answer["scoring_entry_id"],
                answer["word"],
                timestamp,
            )

            first_use_count += int(first_use)

            scored_answers.append({
                **answer,
                "first_use": first_use,
            })

            usage.update(
                kanji
                for kanji in set(answer["word"])
                if is_kanji(kanji)
            )

        rewards = calculate_fukanji_xp(scored_answers)

        for kanji, xp_units in rewards.items():
            update_kanji_progress(
                conn,
                profile_id,
                kanji,
                timestamp,
                xp_units=xp_units,
                encounters=usage[kanji],
                uses=usage[kanji],
            )

        if failed_target:
            update_kanji_progress(
                conn,
                profile_id,
                failed_target,
                timestamp,
                encounters=1,
            )

        depth_xp_units = depth * XP_SCALE // 100

        if depth_xp_units > 0:
            award_account_bonus_xp(
                conn,
                profile_id,
                depth_xp_units,
            )

        new_record = False

        if answers:
            cursor = conn.execute("""
                INSERT INTO fukanji_records (
                    profile_id, mode, depth,
                    word_count, fuka_count, achieved_at
                )
                VALUES (?, ?, ?, ?, ?, ?)

                ON CONFLICT(profile_id, mode)
                DO UPDATE SET
                    depth = excluded.depth,
                    word_count = excluded.word_count,
                    fuka_count = excluded.fuka_count,
                    achieved_at = excluded.achieved_at

                WHERE excluded.depth > fukanji_records.depth
            """, (
                profile_id, mode, depth,
                len(answers), fuka_count, timestamp,
            ))

            new_record = cursor.rowcount > 0

        record = conn.execute("""
            SELECT mode, depth, word_count,
                   fuka_count, achieved_at
            FROM fukanji_records
            WHERE profile_id = ? AND mode = ?
        """, (profile_id, mode)).fetchone()

        response = {
            "new_record": new_record,
            "record": dict(record) if record else None,
            "total_xp": sum(rewards.values()) / XP_SCALE,
            "depth_xp": depth_xp_units / XP_SCALE,
            "kanji_xp": {
                kanji: units / XP_SCALE
                for kanji, units in sorted(rewards.items())
            },
            "first_use_count": first_use_count,
        }

        conn.execute("""
            INSERT INTO kanji_events (
                profile_id, source, event_id,
                payload, created_at
            )
            VALUES (?, 'fukanji', ?, ?, ?)
        """, (
            profile_id,
            dive_id,
            json.dumps({
                "request": request,
                "response": response,
            }, ensure_ascii=False),
            timestamp,
        ))

        return response
