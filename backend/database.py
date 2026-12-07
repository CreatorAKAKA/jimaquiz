import sqlite3
from pathlib import Path
import json
import hashlib
from datetime import datetime, timedelta, timezone
from fsrs import Scheduler, Card, Rating, ReviewLog
if __package__:
    from .dictionary import resolve_entry_id, hiragana_to_katakana
else:
    from dictionary import resolve_entry_id, hiragana_to_katakana


DB_PATH = Path(__file__).resolve().parent.parent / "data" / "jimaquiz.db"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

def migrate_word_identity(conn):
    indexes = conn.execute(
        "PRAGMA index_list(words)"
    ).fetchall()

    has_old_constraint = any(
        index[2] and index[3] == "u"
        for index in indexes
    )

    if not has_old_constraint:
        return

    conn.commit()
    conn.execute("PRAGMA foreign_keys = OFF")

    try:
        conn.execute("BEGIN IMMEDIATE")

        conn.execute("""
            CREATE TABLE words_new (
                id INTEGER PRIMARY KEY,
                word TEXT NOT NULL,
                reading TEXT NOT NULL,
                meanings TEXT NOT NULL DEFAULT '[]',
                entry_id INTEGER
            )
        """)

        conn.execute("""
            INSERT INTO words_new
                (id, word, reading, meanings, entry_id)
            SELECT
                id, word, reading, meanings, entry_id
            FROM words
        """)

        conn.execute("DROP TABLE words")
        conn.execute("ALTER TABLE words_new RENAME TO words")

        conn.execute("""
            CREATE UNIQUE INDEX idx_words_unique_entry_id
            ON words(entry_id)
            WHERE entry_id IS NOT NULL
        """)

        conn.execute("""
            CREATE INDEX idx_words_spelling
            ON words(word)
        """)

        violations = conn.execute(
            "PRAGMA foreign_key_check"
        ).fetchall()

        if violations:
            raise RuntimeError(
                f"Foreign key violations: {violations}"
            )

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.execute("PRAGMA foreign_keys = ON")

def init_db():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS words (
                id INTEGER PRIMARY KEY,
                word TEXT NOT NULL,
                reading TEXT NOT NULL,
                meanings TEXT NOT NULL DEFAULT '[]',
                entry_id INTEGER
            )
        """)
        word_columns = {
            row[1]
            for row in conn.execute(
                "PRAGMA table_info(words)"
            ).fetchall()
        }

        if "entry_id" not in word_columns:
            conn.execute(
                "ALTER TABLE words ADD COLUMN entry_id INTEGER"
            )

        migrate_word_identity(conn)

        conn.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_words_unique_entry_id
            ON words(entry_id)
            WHERE entry_id IS NOT NULL
        """)

        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_words_spelling
            ON words(word)
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS screenshots (
                id INTEGER PRIMARY KEY,
                image BLOB NOT NULL,
                image_hash TEXT NOT NULL UNIQUE
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS contexts (
                id INTEGER PRIMARY KEY,
                word_id INTEGER NOT NULL,
                screenshot_id INTEGER NOT NULL,
                sentence TEXT NOT NULL,
                surface TEXT NOT NULL,
                FOREIGN KEY (word_id) REFERENCES words(id)
                    ON DELETE CASCADE,
                FOREIGN KEY (screenshot_id) REFERENCES screenshots(id)
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS collection_groups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS collection_sets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                FOREIGN KEY (group_id)
                    REFERENCES collection_groups(id)
                    ON DELETE CASCADE,
                UNIQUE(group_id, title)
            )
        """)

        columns = [
            row[1]
            for row in conn.execute(
                "PRAGMA table_info(collection_sets)"
            ).fetchall()
        ]

        if "cover_image" not in columns:
            conn.execute(
                "ALTER TABLE collection_sets ADD COLUMN cover_image BLOB"
            )

        if "banner_image" not in columns:
            conn.execute(
                "ALTER TABLE collection_sets ADD COLUMN banner_image BLOB"
            )

        
        conn.execute("""
            CREATE TABLE IF NOT EXISTS set_words (
                set_id INTEGER NOT NULL,
                word_id INTEGER NOT NULL,
                added_at TEXT DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (set_id, word_id),
                FOREIGN KEY (set_id) REFERENCES collection_sets(id)
                    ON DELETE CASCADE,
                FOREIGN KEY (word_id) REFERENCES words(id)
                    ON DELETE CASCADE
            )
        """)

        set_word_columns = {
            row[1]
            for row in conn.execute(
                "PRAGMA table_info(set_words)"
            ).fetchall()
        }

        if "added_at" not in set_word_columns:
            conn.execute(
                "ALTER TABLE set_words ADD COLUMN added_at TEXT"
            )

        conn.execute("""
            CREATE TABLE IF NOT EXISTS word_reviews (
                word_id INTEGER PRIMARY KEY,
                due_at TEXT NOT NULL,
                stability REAL NOT NULL DEFAULT 0,
                difficulty REAL NOT NULL DEFAULT 0,
                review_count INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                last_reviewed_at TEXT,
                state TEXT NOT NULL DEFAULT 'new',
                FOREIGN KEY (word_id) REFERENCES words(id)
                    ON DELETE CASCADE
            )
        """)
        review_columns = {
            row[1]
            for row in conn.execute(
                "PRAGMA table_info(word_reviews)"
            ).fetchall()
        }

        if "fsrs_card" not in review_columns:
            conn.execute(
                "ALTER TABLE word_reviews ADD COLUMN fsrs_card TEXT"
            )

        if "fsrs_history" not in review_columns:
            conn.execute(
                "ALTER TABLE word_reviews ADD COLUMN fsrs_history TEXT"
            )

def find_saved_word(conn, word, reading, entry_id=None):
    if entry_id is not None:
        existing = conn.execute("""
            SELECT id
            FROM words
            WHERE entry_id = ?
            ORDER BY id
            LIMIT 1
        """, (entry_id,)).fetchone()

        return existing[0] if existing else None

    normalized_reading = hiragana_to_katakana(reading)

    rows = conn.execute("""
        SELECT id, reading
        FROM words
        WHERE word = ?
        AND entry_id IS NULL
    """, (word,)).fetchall()

    for word_id, stored_reading in rows:
        if hiragana_to_katakana(stored_reading) == normalized_reading:
            return word_id

    return None


def get_or_create_word(conn, word, reading, meanings, entry_id):
    word_id = find_saved_word(
        conn, word, reading, entry_id
    )

    if word_id is not None:
        return word_id

    cursor = conn.execute("""
        INSERT INTO words
            (word, reading, meanings, entry_id)
        VALUES (?, ?, ?, ?)
    """, (
        word,
        reading,
        json.dumps(meanings, ensure_ascii=False),
        entry_id
    ))

    return cursor.lastrowid


def save_word(word, reading, meanings, entry_id=None):
    if entry_id is None:
        entry_id = resolve_entry_id(word, reading)

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("BEGIN IMMEDIATE")

        return get_or_create_word(
            conn, word, reading, meanings, entry_id
        )

def save_screenshot(image_bytes):
    image_hash = hashlib.sha256(image_bytes).hexdigest()

    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            "SELECT id FROM screenshots WHERE image_hash = ?",
            (image_hash,)
        )

        existing = cursor.fetchone()

        if existing is not None:
            return existing[0]

        cursor = conn.execute(
            "INSERT INTO screenshots (image, image_hash) VALUES (?, ?)",
            (image_bytes, image_hash)
        )

        return cursor.lastrowid


def save_context(word_id, screenshot_id, sentence, surface):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        existing = conn.execute(
            """
            SELECT id
            FROM contexts
            WHERE word_id = ? AND screenshot_id = ?
            """,
            (word_id, screenshot_id)
        ).fetchone()

        if existing:
            return False

        conn.execute(
            """
            INSERT INTO contexts
                (word_id, screenshot_id, sentence, surface)
            VALUES (?, ?, ?, ?)
            """,
            (word_id, screenshot_id, sentence, surface)
        )

        return True


def save_flashcard(word, reading, meanings, image_bytes, sentence, surface):
    word_id = save_word(word, reading, meanings)
    screenshot_id = save_screenshot(image_bytes)

    save_context(word_id, screenshot_id, sentence, surface)
    return word_id

def load_flashcards():
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute("""
            SELECT
                words.id,
                words.word,
                words.reading,
                words.meanings,
                words.entry_id,
                contexts.sentence,
                contexts.surface,
                contexts.screenshot_id
            FROM words
            LEFT JOIN contexts
                ON contexts.word_id = words.id
            ORDER BY words.id, contexts.id
        """)

        word_bank = {}

        for row in cursor.fetchall():
            word_id, word, reading, meanings, entry_id, sentence, surface, screenshot_id = row

            if word_id not in word_bank:
                word_bank[word_id] = {
                    "word": word,
                    "reading": reading,
                    "meanings": json.loads(meanings),
                    "entry_id": entry_id,
                    "contexts": []
                }

            if screenshot_id is not None:
                word_bank[word_id]["contexts"].append({
                    "screenshot_id": screenshot_id,
                    "sentence": sentence,
                    "surface": surface
                })

        return word_bank


def update_context_sentences(image_bytes, corrected_text):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            UPDATE contexts
            SET sentence = ?
            WHERE screenshot_id IN (
                SELECT id FROM screenshots
                WHERE image = ?
            )
            """,
            (corrected_text, image_bytes)
        )

def delete_word(word_id):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "DELETE FROM words WHERE id = ?",
            (word_id,)
        )
        conn.execute("""
            DELETE FROM screenshots
            WHERE NOT EXISTS (
                SELECT 1
                FROM contexts
                WHERE contexts.screenshot_id = screenshots.id
            )
        """)

def delete_context(word_id, image_id):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        conn.execute("""
            DELETE FROM contexts
            WHERE word_id = ?
            AND screenshot_id = (
                SELECT id FROM screenshots WHERE image_hash = ?
            )
        """, (word_id, image_id))

        conn.execute("""
            DELETE FROM screenshots
            WHERE NOT EXISTS (
                SELECT 1
                FROM contexts
                WHERE contexts.screenshot_id = screenshots.id
            )
        """)



def create_group(name, strict=False):
    """Create a new collection group and return its ID."""
    name = name.strip()

    if not name:
        raise ValueError("Collection name cannot be empty")

    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            "INSERT OR IGNORE INTO collection_groups (name) VALUES (?)",
            (name,)
        )

        if strict and cursor.rowcount == 0:
            raise ValueError("A collection with this name already exists")

        row = conn.execute(
            "SELECT id FROM collection_groups WHERE name = ?",
            (name,)
        ).fetchone()

        return row[0]


def create_set(group_id, title, strict=False):
    """Create a new set and return its ID."""
    title = title.strip()

    if not title:
        raise ValueError("Set name cannot be empty")

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO collection_sets (group_id, title)
            VALUES (?, ?)
            """,
            (group_id, title)
        )

        if strict and cursor.rowcount == 0:
            raise ValueError(
                "A set with this name already exists in this collection"
            )

        row = conn.execute(
            """
            SELECT id FROM collection_sets
            WHERE group_id = ? AND title = ?
            """,
            (group_id, title)
        ).fetchone()

        return row[0]



def load_groups():
    """Return groups and their sets from SQLite."""
    with sqlite3.connect(DB_PATH) as conn:
        groups = conn.execute(
            "SELECT id, name FROM collection_groups ORDER BY id"
        ).fetchall()

        result = []

        for group_id, name in groups:
            sets = conn.execute(
                """
                SELECT id, title
                FROM collection_sets
                WHERE group_id = ?
                ORDER BY id
                """,
                (group_id,)
            ).fetchall()

            result.append({
                "id": group_id,
                "name": name,
                "sets": [
                    {"id": set_id, "title": title}
                    for set_id, title in sets
                ]
            })

        return result

def delete_set(set_id):
    """Delete a set without deleting vocabulary."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        cursor = conn.execute(
            "DELETE FROM collection_sets WHERE id = ?",
            (set_id,)
        )

        if cursor.rowcount == 0:
            raise ValueError("Set not found")


def rename_set(set_id, new_title):
    """Rename an existing set."""
    new_title = new_title.strip()

    if not new_title:
        raise ValueError("Set name cannot be empty")

    with sqlite3.connect(DB_PATH) as conn:
        try:
            cursor = conn.execute(
                """
                UPDATE collection_sets
                SET title = ?
                WHERE id = ?
                """,
                (new_title, set_id)
            )
        except sqlite3.IntegrityError as error:
            raise ValueError(
                "A set with this name already exists in this collection"
            ) from error

        if cursor.rowcount == 0:
            raise ValueError("Set not found")


def move_set(set_id, new_group_id):
    """Move a set to another collection."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("BEGIN IMMEDIATE")

        group = conn.execute(
            "SELECT id FROM collection_groups WHERE id = ?",
            (new_group_id,)
        ).fetchone()

        if group is None:
            raise ValueError("Destination collection not found")

        try:
            cursor = conn.execute(
                """
                UPDATE collection_sets
                SET group_id = ?
                WHERE id = ?
                """,
                (new_group_id, set_id)
            )
        except sqlite3.IntegrityError as error:
            raise ValueError(
                "A set with this name already exists in the destination"
            ) from error

        if cursor.rowcount == 0:
            raise ValueError("Set not found")


def rename_group(group_id, new_name):
    """Rename an existing collection."""
    new_name = new_name.strip()

    if not new_name:
        raise ValueError("Collection name cannot be empty")

    with sqlite3.connect(DB_PATH) as conn:
        try:
            cursor = conn.execute(
                """
                UPDATE collection_groups
                SET name = ?
                WHERE id = ?
                """,
                (new_name, group_id)
            )
        except sqlite3.IntegrityError as error:
            raise ValueError(
                "A collection with this name already exists"
            ) from error

        if cursor.rowcount == 0:
            raise ValueError("Collection not found")


def delete_group(group_id):
    """Delete a collection and its sets without deleting vocabulary."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        cursor = conn.execute(
            "DELETE FROM collection_groups WHERE id = ?",
            (group_id,)
        )

        if cursor.rowcount == 0:
            raise ValueError("Collection not found")


def add_word_to_set(word_id, set_id):
    """Add an existing vocabulary ID to a set."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        cursor = conn.execute("""
            INSERT OR IGNORE INTO set_words
                (set_id, word_id, added_at)
            VALUES (?, ?, ?)
        """, (
            set_id,
            word_id,
            datetime.now(timezone.utc).isoformat()
        ))

        return cursor.rowcount > 0

def load_dictionary_status(entry_id):
    """Retrieve saved vocabulary and memberships by dictionary ID."""
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("""
            SELECT id
            FROM words
            WHERE entry_id = ?
        """, (entry_id,)).fetchone()

        if row is None:
            return {
                "word_id": None,
                "set_ids": [],
                "review": None
            }

        word_id = row[0]

        memberships = conn.execute("""
            SELECT set_id
            FROM set_words
            WHERE word_id = ?
            ORDER BY set_id
        """, (word_id,)).fetchall()

    return {
        "word_id": word_id,
        "set_ids": [row[0] for row in memberships],
        "review": load_word_review(word_id)
    }


def remove_word_from_set(word_id, set_id):
    """Remove membership without deleting vocabulary or review history."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        cursor = conn.execute("""
            DELETE FROM set_words
            WHERE word_id = ? AND set_id = ?
        """, (word_id, set_id))

        return cursor.rowcount > 0

def bulk_update_set_words(
    source_set_id,
    word_ids,
    action,
    target_set_id=None
):
    """Modify collection memberships while preserving vocabulary."""
    requested = set(word_ids)

    if not requested:
        raise ValueError("No vocabulary selected")

    if action not in ("copy", "move", "remove"):
        raise ValueError("Invalid action")

    if action in ("copy", "move"):
        if target_set_id is None:
            raise ValueError("Target set is required")

        if target_set_id == source_set_id:
            raise ValueError("Target set must be different")

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("BEGIN IMMEDIATE")

        valid_sets = {
            row[0]
            for row in conn.execute(
                "SELECT id FROM collection_sets"
            ).fetchall()
        }

        if source_set_id not in valid_sets:
            raise ValueError("Source set does not exist")

        if action in ("copy", "move"):
            if target_set_id not in valid_sets:
                raise ValueError("Target set does not exist")

        existing = {
            row[0]
            for row in conn.execute("""
                SELECT word_id
                FROM set_words
                WHERE set_id = ?
            """, (source_set_id,)).fetchall()
        }

        if not requested.issubset(existing):
            raise ValueError(
                "Some vocabulary is not in the source set"
            )

        added = 0
        removed = 0

        if action in ("copy", "move"):
            added_at = datetime.now(timezone.utc).isoformat()

            cursor = conn.executemany("""
                INSERT OR IGNORE INTO set_words
                    (set_id, word_id, added_at)
                VALUES (?, ?, ?)
            """, [
                (target_set_id, word_id, added_at)
                for word_id in requested
            ])

            added = cursor.rowcount

        if action in ("move", "remove"):
            cursor = conn.executemany("""
                DELETE FROM set_words
                WHERE set_id = ? AND word_id = ?
            """, [
                (source_set_id, word_id)
                for word_id in requested
            ])

            removed = cursor.rowcount

        return {
            "action": action,
            "selected": len(requested),
            "added": added,
            "removed": removed
        }

def update_dictionary_memberships(
    entry_id, word, reading, meanings, set_ids
):
    requested = set(set_ids)

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("BEGIN IMMEDIATE")

        valid_sets = {
            row[0]
            for row in conn.execute(
                "SELECT id FROM collection_sets"
            ).fetchall()
        }

        if not requested.issubset(valid_sets):
            raise ValueError("One or more sets do not exist")

        word_id = find_saved_word(
            conn, word, reading, entry_id
        )

        if word_id is None:
            if not requested:
                return {
                    "word_id": None,
                    "added": [],
                    "removed": []
                }

            word_id = get_or_create_word(
                conn, word, reading, meanings, entry_id
            )

        existing = {
            row[0]
            for row in conn.execute("""
                SELECT set_id
                FROM set_words
                WHERE word_id = ?
            """, (word_id,)).fetchall()
        }

        to_add = requested - existing
        to_remove = existing - requested

        added_at = datetime.now(timezone.utc).isoformat()

        conn.executemany("""
            INSERT INTO set_words
                (set_id, word_id, added_at)
            VALUES (?, ?, ?)
        """, [
            (set_id, word_id, added_at)
            for set_id in to_add
        ])

        conn.executemany("""
            DELETE FROM set_words
            WHERE word_id = ? AND set_id = ?
        """, [
            (word_id, set_id)
            for set_id in to_remove
        ])

        return {
            "word_id": word_id,
            "added": sorted(to_add),
            "removed": sorted(to_remove)
        }

def load_set_words(set_id):
    """Load vocabulary belonging to a particular set."""
    word_bank = load_flashcards()

    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            """
            SELECT
                words.id,
                words.word,
                words.reading,
                words.meanings,
                words.entry_id,
                set_words.added_at
            FROM set_words
            JOIN words ON set_words.word_id = words.id
            WHERE set_words.set_id = ?
            ORDER BY words.word
            """,
            (set_id,)
        ).fetchall()

    result = []

    for word_id, word, reading, meanings, entry_id, added_at in rows:
        contexts = [
            {
                "screenshot_id": context["screenshot_id"],
                "sentence": context["sentence"],
                "surface": context["surface"]
            }
            for context in word_bank.get(word_id, {}).get("contexts", [])
        ]

        result.append({
            "id": word_id,
            "word": word,
            "reading": reading,
            "entry_id": entry_id,
            "meanings": json.loads(meanings),
            "added_at": added_at,
            "contexts": contexts,
            "example": contexts[0]["sentence"] if contexts else "",
            "screenshot_id": contexts[0]["screenshot_id"] if contexts else None
        })

    return result

def check_vocabulary_status(word, reading, set_id, image_hashes):
    entry_id = resolve_entry_id(word, reading)

    with sqlite3.connect(DB_PATH) as conn:
        word_id = find_saved_word(
            conn, word, reading, entry_id
        )

        if word_id is None:
            return {
                "word_exists": False,
                "in_set": False,
                "saved_hashes": []
            }

        in_set = conn.execute(
            """
            SELECT 1 FROM set_words
            WHERE word_id = ? AND set_id = ?
            """,
            (word_id, set_id)
        ).fetchone() is not None

        rows = conn.execute(
            """
            SELECT screenshots.image_hash
            FROM contexts
            JOIN screenshots
                ON contexts.screenshot_id = screenshots.id
            WHERE contexts.word_id = ?
            """,
            (word_id,)
        ).fetchall()

        existing_hashes = {row[0] for row in rows}

        return {
            "word_exists": True,
            "in_set": in_set,
            "saved_hashes": [
                image_hash
                for image_hash in image_hashes
                if image_hash in existing_hashes
            ]
        }

def load_saved_words():
    """Return all saved vocabulary words."""
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            "SELECT word FROM words ORDER BY word"
        ).fetchall()

        return [row[0] for row in rows]

def load_set_progress(set_id):
    """Count new, learning, and mastered words in a set."""
    now = datetime.now(timezone.utc)
    mastered = 0
    learning = 0
    new = 0

    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute("""
            SELECT wr.due_at, wr.last_reviewed_at, wr.state
            FROM set_words AS sw
            LEFT JOIN word_reviews AS wr ON sw.word_id = wr.word_id
            WHERE sw.set_id = ?
        """, (set_id,)).fetchall()

    for due_at, last_reviewed_at, state in rows:
        if last_reviewed_at is None:
            new += 1
        elif state == "review" and due_at and (
            datetime.fromisoformat(due_at) - now
        ) >= timedelta(days=30):
            mastered += 1
        else:
            learning += 1

    return {
        "mastered": mastered,
        "learning": learning,
        "new": new,
    }

def load_dashboard_stats():
    now = datetime.now(timezone.utc)

    mastered = 0
    learning = 0
    new = 0
    due = 0
    today = now.astimezone().date()

    forecast = {
        (today + timedelta(days=i)).isoformat(): 0
        for i in range(7)
    }

    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute("""
            SELECT wr.due_at, wr.last_reviewed_at, wr.state
            FROM words AS w
            LEFT JOIN word_reviews AS wr
                ON w.id = wr.word_id
        """).fetchall()

        total_groups = conn.execute(
            "SELECT COUNT(*) FROM collection_groups"
        ).fetchone()[0]

        total_sets = conn.execute(
            "SELECT COUNT(*) FROM collection_sets"
        ).fetchone()[0]

    for due_at, last_reviewed_at, state in rows:
        due_date = (
            datetime.fromisoformat(due_at)
            if due_at else None
        )

        if due_date is None or due_date <= now:
            due += 1

        if due_date is None:
            review_day = today
        else:
            review_day = max(
                today,
                due_date.astimezone().date()
            )

        day_key = review_day.isoformat()

        if day_key in forecast:
            forecast[day_key] += 1

        if last_reviewed_at is None:
            new += 1
        elif state == "review" and due_date and (
            due_date - now
        ) >= timedelta(days=30):
            mastered += 1
        else:
            learning += 1

    return {
        "total_words": len(rows),
        "due_words": due,
        "mastery": {
            "mastered": mastered,
            "learning": learning,
            "new": new
        },
        "total_groups": total_groups,
        "total_sets": total_sets,
        "forecast": [
            {
                "date": day,
                "count": count
            }
            for day, count in forecast.items()
        ]
    }

def load_word_review(word_id):
    """Load SRS progress using the internal vocabulary ID."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row

        row = conn.execute(
            """
            SELECT *
            FROM word_reviews
            WHERE word_id = ?
            """,
            (word_id,)
        ).fetchone()

        return dict(row) if row else None

def rate_word(word_id, rating):
    """Update a word's review progress using FSRS."""

    rating_map = {
        "Not yet": Rating.Again,
        "Only just": Rating.Hard,
        "Easy": Rating.Good,
    }

    if rating not in rating_map:
        raise ValueError(f"Invalid rating: {rating}")

    previous = load_word_review(word_id)
    now = datetime.now(timezone.utc)

    scheduler = Scheduler()

    if previous and previous.get("fsrs_card"):
        card = Card.from_json(previous["fsrs_card"])
    else:
        card = Card()

    card, review_log = scheduler.review_card(
        card,
        rating_map[rating],
        review_datetime=now,
    )

    history = (
        json.loads(previous["fsrs_history"])
        if previous and previous.get("fsrs_history")
        else []
    )

    history.append(review_log.to_json())

    review_count = (
        (previous["review_count"] if previous else 0)
        + (1 if rating == "Easy" else 0)
    )

    lapses = (
        (previous["lapses"] if previous else 0)
        + (1 if rating == "Not yet" else 0)
    )

    state = "new" if rating == "Not yet" else "review"

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA foreign_keys = ON")

        conn.execute("""
            INSERT INTO word_reviews (
                word_id, due_at, stability, difficulty,
                review_count, lapses, last_reviewed_at,
                state, fsrs_card, fsrs_history
            )
            SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ?
            FROM words
            WHERE id = ?
            ON CONFLICT(word_id) DO UPDATE SET
                due_at = excluded.due_at,
                stability = excluded.stability,
                difficulty = excluded.difficulty,
                review_count = excluded.review_count,
                lapses = excluded.lapses,
                last_reviewed_at = excluded.last_reviewed_at,
                state = excluded.state,
                fsrs_card = excluded.fsrs_card,
                fsrs_history = excluded.fsrs_history
        """, (
            card.due.isoformat(),
            card.stability or 0,
            card.difficulty or 0,
            review_count,
            lapses,
            now.isoformat(),
            state,
            card.to_json(),
            json.dumps(history),
            word_id,
        ))

    return card.due


def save_set_image(set_id, image_type, image_data):
    """Save a cover or banner image for a set."""
    if image_type not in ("cover", "banner"):
        raise ValueError("Invalid image type")

    column = f"{image_type}_image"

    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            f"UPDATE collection_sets SET {column} = ? WHERE id = ?",
            (image_data, set_id)
        )
        return cursor.rowcount > 0


def load_set_image(set_id, image_type):
    """Retrieve a cover or banner image."""
    if image_type not in ("cover", "banner"):
        raise ValueError("Invalid image type")

    column = f"{image_type}_image"

    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            f"SELECT {column} FROM collection_sets WHERE id = ?",
            (set_id,)
        ).fetchone()

    return row[0] if row else None


if __name__ == "__main__":
    init_db()
    print("Database initialized!")
    save_word(
        "不思議"
    )