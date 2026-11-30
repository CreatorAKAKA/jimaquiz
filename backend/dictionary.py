from jamdict import Jamdict
from wordfreq import get_frequency_dict
import math
import sqlite3
from pathlib import Path

JA_FREQUENCIES = get_frequency_dict("ja")


def format_pos(pos):
    labels = {
        "transitive verb": "Transitive",
        "intransitive verb": "Intransitive",
        "noun (common) (futsuumeishi)": "Noun",
        "noun or participle which takes the aux. verb suru": "Suru verb",
        "adjective (keiyoushi)": "I-adjective",
        "adjectival nouns or quasi-adjectives (keiyodoshi)": "Na-adjective",
        "adverb (fukushi)": "Adverb",
        "adverb taking the 'to' particle": "To-adverb",
    }

    godan_endings = {
        "u": "う",
        "ku": "く",
        "gu": "ぐ",
        "su": "す",
        "tsu": "つ",
        "nu": "ぬ",
        "bu": "ぶ",
        "mu": "む",
        "ru": "る",
    }

    for romaji, kana in godan_endings.items():
        if pos == f"Godan verb with '{romaji}' ending":
            return f"Godan verb (-{kana})"

    return labels.get(pos, pos)

def get_word_info(word, reading):
    jam = Jamdict()
    result = jam.lookup(word)
    meanings = []
    parts_of_speech = []

    for entry in result.entries:
        if not any(
            hiragana_to_katakana(kana.text) == reading
            for kana in entry.kana_forms
        ):
            continue

        for sense in entry.senses:
            definitions = []

            for gloss in sense.gloss:
                definitions.append(gloss.text)

            meanings.append(definitions)

            for pos in sense.pos:
                label = format_pos(pos)

                if label not in parts_of_speech:
                    parts_of_speech.append(label)

    return {
        "meanings": meanings,
        "parts_of_speech": parts_of_speech
    }


def get_definitions(word, reading):
    return get_word_info(word, reading)["meanings"]

def hiragana_to_katakana(text):
    result = ""

    for char in text:
        if "ぁ" <= char <= "ゖ":
            result += chr(ord(char) + 96)
        else:
            result += char

    return result

INDEX_PATH = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "dictionary_index.db"
)


def search_english_entries(query, jam):
    phrase = '"' + query.replace('"', '""') + '"'

    with sqlite3.connect(INDEX_PATH) as conn:
        rows = conn.execute("""
            SELECT DISTINCT entry_id
            FROM english_search
            WHERE english_search MATCH ?
        """, (phrase,)).fetchall()

    entries = []

    for (entry_id,) in rows:
        entry = jam.get_entry(int(entry_id))

        if entry is not None:
            entries.append(entry)

    return entries

def search_dictionary(query, limit=30, exact=False):
    query = query.strip()

    if not query:
        return []

    jam = Jamdict()
    is_english = query.isascii() and any(
        char.isalpha() for char in query
    )

    if is_english and not exact:
        raw_entries = search_english_entries(query, jam)
    else:
        result = jam.lookup(
            query if exact else f"%{query}%",
            lookup_chars=False,
            lookup_ne=False
        )
        raw_entries = result.entries

    entries = []

    for entry in raw_entries:
        spellings = [k.text for k in entry.kanji_forms]
        readings = [k.text for k in entry.kana_forms]

        reading_details = [
            {
                "reading": k.text,
                "spellings": (
                    []
                    if k.nokanji
                    else k.restr or spellings
                ),
                "info": k.info
            }
            for k in entry.kana_forms
        ]

        primary_word = spellings[0] if spellings else readings[0]

        valid_readings = [
            k.text
            for k in entry.kana_forms
            if not spellings or (
                not k.nokanji
                and (not k.restr or primary_word in k.restr)
            )
        ]

        senses = []

        for sense in entry.senses:
            senses.append({
                "meanings": [g.text for g in sense.gloss],
                "parts_of_speech": [
                    format_pos(pos) for pos in sense.pos
                ]
            })

        entries.append({
            "id": entry.idseq,
            "word": primary_word,
            "primary_reading": valid_readings[0] if valid_readings else None,
            "reading_details": reading_details,
            "spellings": spellings,
            "readings": readings,
            "senses": senses
        })

    def rank(entry):
        word = entry["word"]
        forms = entry["spellings"] + entry["readings"]

        exact_frequency = JA_FREQUENCIES.get(word, 0)

        frequency = (
            max(0, math.log10(exact_frequency) + 9)
            if exact_frequency > 0
            else 0
        )

        if query == word:
            match_score = 100
        elif query in entry["readings"]:
            match_score = 95
        elif query in entry["spellings"]:
            match_score = 80
        elif any(query in form for form in forms):
            match_score = 50
        else:
            english_query = query.lower()
            match_score = 0

            for index, sense in enumerate(entry["senses"]):
                for meaning in sense["meanings"]:
                    gloss = meaning.lower()

                    if english_query == gloss:
                        score = 100
                    elif gloss == f"to {english_query}":
                        score = 100
                    elif english_query in gloss.split():
                        score = 65
                    elif english_query in gloss:
                        score = 15
                    else:
                        continue

                    score -= min(index * 8, 40)

                    match_score = max(match_score, score)

        return match_score + frequency * 5

    entries.sort(key=rank, reverse=True)

    return entries if limit is None else entries[:limit]

def search_kanji(query):
    jam = Jamdict()
    results = []
    seen = set()

    for char in query:
        if not ("\u3400" <= char <= "\u9fff"):
            continue

        if char in seen:
            continue

        seen.add(char)

        for kanji in jam.lookup(char).chars:
            if kanji.literal != char:
                continue

            onyomi = []
            kunyomi = []
            meanings = []

            for group in kanji.rm_groups:
                for reading in group.readings:
                    if reading.r_type == "ja_on":
                        onyomi.append(reading.value)

                    elif reading.r_type == "ja_kun":
                        kunyomi.append(reading.value)

                for meaning in group.meanings:
                    if meaning.m_lang in ("", "en"):
                        meanings.append(meaning.value)

            results.append({
                "kanji": char,
                "onyomi": onyomi,
                "kunyomi": kunyomi,
                "meanings": meanings,
                "stroke_count": kanji.stroke_count,
                "grade": kanji.grade,
                "frequency": kanji.freq,
                "radical": next(
                    (
                        r.value for r in kanji.radicals
                        if r.rad_type == "classical"
                    ),
                    None
                )
            })

            break

    return results

def search_partial_words(query):
    results = []
    seen = set()

    for length in range(len(query) - 1, 0, -1):
        for start in range(len(query) - length + 1):
            fragment = query[start:start + length]

            if not any("\u3400" <= c <= "\u9fff" for c in fragment):
                continue

            for entry in search_dictionary(fragment, limit=10, exact=True):
                if fragment not in entry["spellings"] and fragment != entry["word"]:
                    continue

                if entry["id"] in seen:
                    continue

                seen.add(entry["id"])
                results.append(entry)

    return results[:30]

if __name__ == "__main__":
    print(get_word_info("聞き流す", "キキナガス"))
    print(get_word_info("食べる", "タベル"))
    print(get_word_info("勉強", "ベンキョウ"))
    print(get_word_info("危ない", "アブナイ"))