import sqlite3
import unicodedata

from collections import defaultdict
from contextlib import closing
from dataclasses import dataclass
from functools import lru_cache

if __package__:
    from .dictionary_config import JMDICT_PATH
else:
    from dictionary_config import JMDICT_PATH


def normalize_kana(text: str) -> str:
    text = unicodedata.normalize("NFKC", text.strip())

    return "".join(
        chr(ord(c) - 96) if "ァ" <= c <= "ヶ" else c
        for c in text
    )


SMALL_KANA = str.maketrans(
    "ぁぃぅぇぉゃゅょっゎ",
    "あいうえおやゆよつわ",
)

VOWEL_GROUPS = {
    "あ": "あかがさざただなはばぱまやらわ",
    "い": "いきぎしじちぢにひびぴみりゐ",
    "う": "うくぐすずつづぬふぶぷむゆるゔ",
    "え": "えけげせぜてでねへべぺめれゑ",
    "お": "おこごそぞとどのほぼぽもよろを",
}

KANA_VOWELS = {
    kana: vowel
    for vowel, group in VOWEL_GROUPS.items()
    for kana in group
}


def get_initial_kana(reading: str) -> str:
    return reading[0].translate(SMALL_KANA)


def get_final_kana(reading: str) -> str:
    base = reading.rstrip("ー")

    if not base:
        return ""

    last = base[-1].translate(SMALL_KANA)

    if reading.endswith("ー"):
        return KANA_VOWELS.get(last, last)

    return last


def is_playable_reading(reading: str) -> bool:
    return (
        bool(reading)
        and "ぁ" <= reading[0] <= "ゖ"
        and all(
            "ぁ" <= c <= "ゖ" or c == "ー"
            for c in reading
        )
    )


def extract_kanji(text: str) -> frozenset[str]:
    return frozenset(
        c for c in text
        if unicodedata.name(c, "").startswith(
            "CJK UNIFIED IDEOGRAPH"
        )
    )


@dataclass(frozen=True, slots=True)
class Vocabulary:
    entry_id: int
    word: str
    reading: str
    kanji: frozenset[str]

    @property
    def first_kana(self):
        return get_initial_kana(self.reading)

    @property
    def last_kana(self):
        return get_final_kana(self.reading)


class VocabularyIndex:
    def __init__(self):
        self.by_word = defaultdict(list)
        self.by_reading = defaultdict(list)
        self.by_initial = defaultdict(list)
        self.by_kanji = defaultdict(list)
        self.entries = []

    def add(self, entry: Vocabulary):
        self.entries.append(entry)
        self.by_word[entry.word].append(entry)
        self.by_reading[entry.reading].append(entry)
        self.by_initial[entry.first_kana].append(entry)

        for kanji in entry.kanji:
            self.by_kanji[kanji].append(entry)


@lru_cache(maxsize=1)
def get_vocabulary_index():
    index = VocabularyIndex()

    with closing(sqlite3.connect(
        JMDICT_PATH.resolve().as_uri() + "?mode=ro",
        uri=True,
    )) as db:

        rows = db.execute("""
            SELECT DISTINCT
                k.idseq,
                k.text,
                r.text
            FROM Kanji AS k
            JOIN Kana AS r
                ON k.idseq = r.idseq
            WHERE COALESCE(r.nokanji, 0) = 0
                AND (
                    NOT EXISTS (
                        SELECT 1 FROM KNR
                        WHERE KNR.kid = r.ID
                    )
                    OR EXISTS (
                        SELECT 1 FROM KNR
                        WHERE KNR.kid = r.ID
                        AND KNR.text = k.text
                    )
                )

            UNION

            SELECT DISTINCT
                idseq,
                text,
                text
            FROM Kana
        """).fetchall()

    for entry_id, word, reading in rows:
        reading = normalize_kana(reading)

        if not word or not is_playable_reading(reading):
            continue

        index.add(Vocabulary(
            entry_id=entry_id,
            word=word,
            reading=reading,
            kanji=extract_kanji(word),
        ))

    return index


def lookup_word(word: str):
    index = get_vocabulary_index()
    word = unicodedata.normalize("NFKC", word.strip())

    return index.by_word.get(word, [])

@dataclass(frozen=True, slots=True)
class Connection:
    route: str
    character: str


KANJI_ONLY_MODE = True


def get_connections(
    previous: Vocabulary,
    candidate: Vocabulary,
    banned_kanji: frozenset[str],
) -> list[Connection]:

    # Reject any word containing a permanently banned kanji.
    if candidate.kanji & banned_kanji:
        return []

    # Every answer must leave another kanji available.
    if len(candidate.kanji) < 2:
        return []

    connections = []

    # しりとり
    if not KANJI_ONLY_MODE:
        if (
            previous.last_kana != "ん"
            and previous.last_kana == candidate.first_kana
            and candidate.last_kana != "ん"
        ):
            connections.append(Connection(
                route="kana",
                character=previous.last_kana,
            ))

        # 魔字取り
    shared_kanji = (
        previous.kanji
        & candidate.kanji
    ) - banned_kanji

    for kanji in sorted(shared_kanji):
        connections.append(Connection(
            route="kanji",
            character=kanji,
        ))

    return connections

def vocabulary_key(entry: Vocabulary) -> tuple[str, str]:
    return (
        normalize_kana(entry.word),
        normalize_kana(entry.reading),
    )


class MatchState:
    def __init__(self, starting_word: Vocabulary):
        self.current_word = starting_word
        self.banned_kanji = set()
        self.pending_kanji = None
        self.used_entry_ids = {starting_word.entry_id}
        self.used_vocabulary_keys = {vocabulary_key(starting_word)}
        self.history = []
        self.turn = 0

    def get_available_connections(
        self,
        candidate: Vocabulary,
    ) -> list[Connection]:

        if (
            candidate.entry_id in self.used_entry_ids
            or vocabulary_key(candidate) in self.used_vocabulary_keys
        ):
            return []

        return get_connections(
            self.current_word,
            candidate,
            frozenset(self.banned_kanji),
        )

    def play(
        self,
        candidate: Vocabulary,
        connection: Connection,
    ) -> dict:

        if (
            candidate.entry_id in self.used_entry_ids
            or vocabulary_key(candidate) in self.used_vocabulary_keys
        ):
            return {
                "valid": False,
                "reason": "already_used",
            }

        available = self.get_available_connections(candidate)

        if connection not in available:
            return {
                "valid": False,
                "reason": "invalid_connection",
            }

        if connection.route == "kanji":
            self.banned_kanji.add(connection.character)

        self.pending_kanji = None

        self.history.append({
            "player": self.turn,
            "entry_id": candidate.entry_id,
            "word": candidate.word,
            "reading": candidate.reading,
            "route": connection.route,
            "character": connection.character,
        })

        self.used_entry_ids.add(candidate.entry_id)
        self.used_vocabulary_keys.add(vocabulary_key(candidate))
        self.current_word = candidate
        self.turn = 1 - self.turn

        return {
            "valid": True,
            "state": self.snapshot(),
        }

    def snapshot(self) -> dict:
        return {
            "current_word": self.current_word.word,
            "current_reading": self.current_word.reading,
            "banned_kanji": sorted(self.banned_kanji),
            "pending_kanji": self.pending_kanji,
            "used_entry_ids": sorted(self.used_entry_ids),
            "history": self.history.copy(),
            "turn": self.turn,
        }

@dataclass(frozen=True, slots=True)
class LegalMove:
    vocabulary: Vocabulary
    connection: Connection


def get_legal_moves(match: MatchState) -> list[LegalMove]:
    index = get_vocabulary_index()
    current = match.current_word

    candidates = set()

    # しりとり candidates
    if current.last_kana != "ん":
        candidates.update(
            index.by_initial.get(current.last_kana, [])
        )

    # 魔字取り candidates
    for kanji in current.kanji - match.banned_kanji:
        candidates.update(
            index.by_kanji.get(kanji, [])
        )

    moves = []

    for candidate in candidates:
        for connection in match.get_available_connections(candidate):
            moves.append(LegalMove(
                vocabulary=candidate,
                connection=connection,
            ))

    return moves


CPU_MIN_FREQUENCY = 0.1
CPU_MAX_WORD_LENGTH = 7


@lru_cache(maxsize=1)
def get_cpu_frequencies():
    path = (
        JMDICT_PATH.parent.parent
        / "fukanji"
        / "lexical_frequency.db"
    )

    with closing(sqlite3.connect(
        path.resolve().as_uri() + "?mode=ro",
        uri=True,
    )) as db:
        return dict(db.execute("""
            SELECT word, per_million
            FROM form_frequency
            WHERE per_million >= ?
        """, (CPU_MIN_FREQUENCY,)))


@lru_cache(maxsize=1)
def get_cpu_readings():
    index = get_vocabulary_index()

    priorities = set()
    excluded = set()

    with closing(sqlite3.connect(
        JMDICT_PATH.resolve().as_uri() + "?mode=ro",
        uri=True,
    )) as db:
        for entry_id, reading in db.execute("""
            SELECT DISTINCT r.idseq, r.text
            FROM Kana r
            JOIN KNP p ON p.kid = r.ID
        """):
            priorities.add(
                (entry_id, normalize_kana(reading))
            )

        for entry_id, reading in db.execute("""
            SELECT DISTINCT r.idseq, r.text
            FROM Kana r
            JOIN KNI i ON i.kid = r.ID
            WHERE lower(i.text) LIKE '%obsolete%'
               OR lower(i.text) LIKE '%out-dated%'
               OR lower(i.text) LIKE '%archaic%'
               OR lower(i.text) LIKE '%irregular%'
        """):
            excluded.add(
                (entry_id, normalize_kana(reading))
            )

    allowed = set()

    for word, entries in index.by_word.items():
        valid = [
            entry for entry in entries
            if (entry.entry_id, entry.reading) not in excluded
        ]

        preferred = [
            entry for entry in valid
            if (entry.entry_id, entry.reading) in priorities
        ]

        for entry in preferred or valid:
            allowed.add(
                (word, entry.entry_id, entry.reading)
            )

    return allowed


def choose_cpu_move(
    match: MatchState,
    penalty: int = 0,
) -> LegalMove | None:
    import random

    penalty = max(0, min(5, penalty))

    min_frequency = [0.1, 0.5, 2, 5, 15, 50][penalty]
    max_length = CPU_MAX_WORD_LENGTH - penalty

    frequencies = get_cpu_frequencies()
    allowed_readings = get_cpu_readings()
    candidates = defaultdict(list)

    for move in get_legal_moves(match):
        word = move.vocabulary.word

        if (
            word,
            move.vocabulary.entry_id,
            move.vocabulary.reading,
        ) not in allowed_readings:
            continue

        if len(word) > max_length:
            continue

        if frequencies.get(word, 0) < min_frequency:
            continue

        # Account for kanji that expire after this move.
        future_banned = set(match.banned_kanji)

        if move.connection.route == "kanji":
            future_banned.add(move.connection.character)

        # Leave at least one playable kanji for the player.
        if not move.vocabulary.kanji - future_banned:
            continue

        candidates[word].append(move)

    if not candidates:
        return None

    words = sorted(candidates)

    selected = random.choices(
        words,
        weights=[
            frequencies[word] ** 0.5
            for word in words
        ],
        k=1,
    )[0]

    return random.choice(candidates[selected])


@lru_cache(maxsize=1)
def get_starting_words():
    frequencies = get_cpu_frequencies()
    readings = get_cpu_readings()
    candidates = defaultdict(list)

    for entry in get_vocabulary_index().entries:
        if len(entry.word) != 2 or len(entry.kanji) != 2:
            continue

        if frequencies.get(entry.word, 0) < 10:
            continue

        if (entry.word, entry.entry_id, entry.reading) not in readings:
            continue

        candidates[entry.word].append(entry)

    return list(candidates.values())


def choose_starting_word():
    import random

    return random.choice(random.choice(get_starting_words()))


def get_surviving_answers(match: MatchState, limit: int = 5):
    frequencies = get_cpu_frequencies()
    preferred_readings = get_cpu_readings()

    answers = {}

    for move in get_legal_moves(match):
        vocab = move.vocabulary

        key = vocabulary_key(vocab)

        if key not in answers:
            answers[key] = {
                "entry_id": vocab.entry_id,
                "word": vocab.word,
                "reading": vocab.reading,
                "connections": [],
                "frequency": frequencies.get(vocab.word),
                "preferred_reading": (
                    vocab.word,
                    vocab.entry_id,
                    vocab.reading,
                ) in preferred_readings,
            }

        connections = answers[key]["connections"]

        if move.connection.character not in connections:
            connections.append(move.connection.character)

    ranked = sorted(
        answers.values(),
        key=lambda answer: (
            not answer["preferred_reading"],
            -(answer["frequency"] or 0),
            len(answer["word"]),
            answer["word"],
            answer["reading"],
        ),
    )

    return {
        "total": len(ranked),
        "answers": ranked,
    }


def analyze_match_history(starting_word: str, starting_reading: str, history: list):
    starting = next(
        entry for entry in lookup_word(starting_word)
        if entry.reading == starting_reading
    )

    replay = MatchState(starting)

    def count_escapes():
        return len({
            vocabulary_key(move.vocabulary)
            for move in get_legal_moves(replay)
        })

    counts = [count_escapes()]

    for move in history:
        candidate = next(
            entry for entry in lookup_word(move["word"])
            if entry.entry_id == move["entry_id"]
            and entry.reading == move["reading"]
        )

        result = replay.play(
            candidate,
            Connection(move["route"], move["character"]),
        )

        if not result["valid"]:
            raise ValueError("Invalid historical move")

        counts.append(count_escapes())

    return counts
