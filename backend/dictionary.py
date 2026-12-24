if __package__:
    from .dictionary_config import create_jamdict, INDEX_PATH
else:
    from dictionary_config import create_jamdict, INDEX_PATH
from wordfreq import get_frequency_dict
import math
import sqlite3
from pathlib import Path
from sudachipy import dictionary, tokenizer
import json

JA_FREQUENCIES = get_frequency_dict("ja")


def format_pos(pos):
    labels = {
        "transitive verb": "transitive",
        "intransitive verb": "intransitive",
        "noun (common) (futsuumeishi)": "noun",
        "noun or participle which takes the aux. verb suru": "suru verb",
        "adjective (keiyoushi)": "'i' adjective",
        "adjectival nouns or quasi-adjectives (keiyodoshi)": "'na' adjective",
        "adverb (fukushi)": "adverb",
        "adverb taking the 'to' particle": "'to' adverb",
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
    jam = create_jamdict()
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

def resolve_entry_id(word, reading, jam=None):
    if jam is None:
        jam = create_jamdict()

    result = jam.lookup(
        word,
        lookup_chars=False,
        lookup_ne=False
    )

    candidates = set()
    normalized_reading = hiragana_to_katakana(reading)

    for entry in result.entries:
        spellings = [k.text for k in entry.kanji_forms]

        for kana in entry.kana_forms:
            if hiragana_to_katakana(kana.text) != normalized_reading:
                continue

            if word == kana.text or (
                word in spellings
                and not kana.nokanji
                and (not kana.restr or word in kana.restr)
            ):
                candidates.add(int(entry.idseq))
                break

    if len(candidates) == 1:
        return next(iter(candidates))

    return None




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

def get_reverse_xrefs(entry_id):
    jam = create_jamdict()

    with sqlite3.connect(INDEX_PATH) as db:
        rows = db.execute("""
            SELECT DISTINCT source_id, source_sense, target_sense
            FROM reverse_xrefs
            WHERE target_id = ?
            AND relation_type = 'xref'
            ORDER BY target_sense, source_id, source_sense
        """, (entry_id,)).fetchall()

    references = []

    for source_id, source_sense, target_sense in rows:
        entry = jam.get_entry(source_id)

        if not entry:
            continue

        usually_kana = any(
            "word usually written using kana alone" in sense.misc
            for sense in entry.senses[:1]
        )

        if entry.kanji_forms and not usually_kana:
            word = entry.kanji_forms[0].text
        elif entry.kana_forms:
            word = entry.kana_forms[0].text
        else:
            continue

        references.append({
            "id": source_id,
            "word": word,
            "source_sense": source_sense,
            "target_sense": target_sense,
        })

    return references

def get_forward_xrefs(entry_id):
    with sqlite3.connect(INDEX_PATH) as db:
        rows = db.execute("""
            SELECT source_sense, reference,
                   target_id, target_sense, relation_type
            FROM reverse_xrefs
            WHERE source_id = ?
        """, (entry_id,)).fetchall()

    return [
        {
            "source_sense": source_sense,
            "reference": reference,
            "target_id": target_id,
            "target_sense": target_sense,
            "relation_type": relation_type,
        }
        for source_sense, reference, target_id, target_sense, relation_type in rows
    ]

def get_word_usefulness(word):
    frequency = JA_FREQUENCIES.get(word, 0)

    if frequency <= 0:
        return None

    per_million = frequency * 1_000_000

    if per_million >= 50:
        return 1
    elif per_million >= 10:
        return 2
    elif per_million >= 1:
        return 3
    elif per_million >= 0.1:
        return 4
    else:
        return 5

def get_jlpt_levels(entry_id, db):
    return [
        row[0]
        for row in db.execute("""
            SELECT DISTINCT level
            FROM jlpt_vocab
            WHERE entry_id = ?
              AND level IN ('N1', 'N2', 'N3', 'N4', 'N5')
            ORDER BY level DESC
            LIMIT 1
        """, (entry_id,))
    ]

def get_learning_metadata(entry_id, db):
    levels = get_jlpt_levels(entry_id, db)

    examples = [
        {
            "japanese": row[0],
            "english": row[1],
            "furigana": row[2],
            "tatoeba_id": row[3],
            "source": row[4],
            "tokens": json.loads(row[5]),
        }
        for row in db.execute("""
            WITH candidates AS (
                SELECT rowid AS example_id, 0 AS priority
                FROM example_sentences
                WHERE entry_id = ?

                UNION ALL

                SELECT example_id, 1 AS priority
                FROM example_links
                WHERE entry_id = ?
            ),
            ranked AS (
                SELECT
                    e.*,
                    e.rowid AS example_rowid,
                    c.priority,
                    ROW_NUMBER() OVER (
                        PARTITION BY e.japanese
                        ORDER BY c.priority, e.rowid
                    ) AS duplicate_rank
                FROM candidates c
                JOIN example_sentences e
                    ON e.rowid = c.example_id
            )
            SELECT japanese, english, furigana,
                   tatoeba_id, source, tokens
            FROM ranked
            WHERE duplicate_rank = 1
            ORDER BY priority, LENGTH(japanese), example_rowid
            LIMIT 5
        """, (entry_id, entry_id))
    ]

    return {
        "jlpt_levels": levels,
        "examples": examples,
    }

def search_dictionary(query="", limit=30, exact=False, entry_id=None):
    query = query.strip()

    if not query and entry_id is None:
        return []

    jam = create_jamdict()
    is_english = query.isascii() and any(
        char.isalpha() for char in query
    )

    if entry_id is not None:
        entry = jam.get_entry(entry_id)
        raw_entries = [entry] if entry else []

    elif is_english and not exact:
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

        usually_kana = bool(entry.senses) and (
            "word usually written using kana alone"
            in entry.senses[0].misc
        )

        primary_word = (
            readings[0]
            if usually_kana or not spellings
            else spellings[0]
        )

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
                ],
                "xref": sense.xref,
                "antonyms": sense.antonym,
                "misc": sense.misc,
                "fields": sense.field,
                "dialects": sense.dialect,
                "info": sense.info,
            })

        forms = entry.kanji_forms + entry.kana_forms

        priority_tags = {
            tag
            for form in forms
            for tag in form.pri
        }

        matched_forms = [
            form for form in forms
            if query in form.text
        ]

        outdated_match = bool(matched_forms) and all(
            any(
                "out-dated" in info or "obsolete" in info
                for info in form.info
            )
            for form in matched_forms
        )

        uncommon_match = (
            bool(matched_forms)
            and query not in primary_word
            and all(not form.pri for form in matched_forms)
        )

        entries.append({
            "id": entry.idseq,
            "word": primary_word,
            "primary_reading": valid_readings[0] if valid_readings else None,
            "reading_details": reading_details,
            "spellings": spellings,
            "readings": readings,
            "senses": senses,
            "priority_tags": sorted(priority_tags),
            "outdated_match": outdated_match,
            "usually_kana": usually_kana,
            "uncommon_match": uncommon_match,
            "usefulness": get_word_usefulness(primary_word),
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

        priority_bonus = 0

        for tag in entry["priority_tags"]:
            if tag in ("ichi1", "news1", "spec1", "gai1"):
                priority_bonus += 10
            elif tag in ("ichi2", "news2", "spec2", "gai2"):
                priority_bonus += 4

        priority_bonus = min(priority_bonus, 20)

        outdated_penalty = (
            60 if entry["outdated_match"] else 0
        )

        uncommon_penalty = (
            40 if entry["uncommon_match"] else 0
        )

        return (
            match_score
            + frequency * 5
            + priority_bonus
            - outdated_penalty
            - uncommon_penalty
        )

    entries.sort(key=rank, reverse=True)

    results = entries if limit is None else entries[:limit]

    db = sqlite3.connect(INDEX_PATH)

    try:
        for entry in results:
            entry["reverse_xrefs"] = get_reverse_xrefs(entry["id"])
            entry["forward_xrefs"] = get_forward_xrefs(entry["id"])

            entry.update(
                get_learning_metadata(entry["id"], db)
            )
    finally:
        db.close()

    return results

def search_kanji(query):
    jam = create_jamdict()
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

def get_potential_base(token):
    lemma = token.dictionary_form()
    normalized = token.normalized_form()
    pos = token.part_of_speech()

    potential_endings = {
        "ける": "く",
        "げる": "ぐ",
        "せる": "す",
        "てる": "つ",
        "ねる": "ぬ",
        "べる": "ぶ",
        "める": "む",
        "れる": "る",
        "える": "う",
    }

    if pos[0] != "動詞" or "下一段" not in pos[4]:
        return None

    for ending, base_ending in potential_endings.items():
        if lemma.endswith(ending):
            candidate = lemma[:-len(ending)] + base_ending

            if candidate == normalized:
                return candidate

    return None

def recover_unknown_verb(tokens):
    tokens = list(tokens)

    if len(tokens) < 2:
        return None

    first = tokens[0]

    if not first.is_oov():
        return None

    stem = first.surface()
    remaining = "".join(
        token.surface() for token in tokens[1:]
    )

    rules = {
        "って": ("う", "つ", "る"),
        "った": ("う", "つ", "る"),
        "いて": ("く",),
        "いた": ("く",),
        "いで": ("ぐ",),
        "いだ": ("ぐ",),
        "んで": ("ぬ", "ぶ", "む"),
        "んだ": ("ぬ", "ぶ", "む"),
        "して": ("す",),
        "した": ("す",),
    }

    for ending, candidates in rules.items():
        if not remaining.startswith(ending):
            continue

        for candidate in candidates:
            word = stem + candidate

            for entry in search_dictionary(
                word, limit=None, exact=True
            ):
                if word not in (
                    entry["spellings"] + entry["readings"]
                ):
                    continue

                expected_pos = f"Godan verb (-{candidate})"

                if any(
                    expected_pos in sense["parts_of_speech"]
                    for sense in entry["senses"]
                ):
                    return word

    return None

def build_conjugation_steps(query):
    tokenizer_obj = dictionary.Dictionary().tokenizer()
    tokens = tokenizer_obj.tokenize(
        query,
        tokenizer.Tokenizer.SplitMode.C
    )

    steps = []
    prefix = ""
    recovered_verb = recover_unknown_verb(tokens)

    if recovered_verb:
        stem = tokens[0].surface()
        remaining = query[len(stem):]

        # Use a recognized Godan verb with the same ending.
        proxy_verbs = {
            "う": "買う",
            "つ": "待つ",
            "る": "取る",
            "く": "書く",
            "ぐ": "泳ぐ",
            "ぬ": "死ぬ",
            "ぶ": "遊ぶ",
            "む": "読む",
            "す": "話す",
        }

        proxy = proxy_verbs[recovered_verb[-1]]
        proxy_stem = proxy[:-1]

        proxy_steps = build_conjugation_steps(
            proxy_stem + remaining
        )

        if proxy_steps and all(
            step["form"].startswith(proxy_stem)
            for step in proxy_steps
        ):
            return [
                {
                    "form": stem + step["form"][len(proxy_stem):],
                    "label": step["label"]
                }
                for step in proxy_steps
            ]

    auxiliary_labels = {
        "ない": "Negative",
        "ぬ": "Negative",
        "た": "Past",
        "だ": "Past",
        "たい": "Desiderative",
        "ます": "Polite",
        "れる": "Passive",
        "られる": "Potential / Passive",
        "せる": "Causative",
        "させる": "Causative",
    }

    te_form_labels = {
        "いる": "Progressive / Resultative",
        "しまう": "Completion",
        "おく": "Preparation",
        "みる": "Attempt",
        "ある": "Resultative",
    }

    def add_step(form, label=None):
        if not steps or steps[-1]["form"] != form:
            steps.append({
                "form": form,
                "label": label
            })

    for index, token in enumerate(tokens):
        lemma = token.dictionary_form()
        surface = token.surface()
        pos = token.part_of_speech()

        previous = tokens[index - 1] if index > 0 else None

        after_te = (
            previous is not None
            and previous.surface() in ("て", "で")
            and previous.part_of_speech()[1] == "接続助詞"
        )

        label = None

        if (
            lemma == "だ"
            and surface == "に"
            and previous is not None
            and previous.surface() == "よう"
            and index + 1 < len(tokens)
            and tokens[index + 1].dictionary_form() in ("なる", "する")
        ):
            prefix += surface
            continue

        if pos[0] == "助動詞":
            label = auxiliary_labels.get(lemma)

            if lemma == "だ" and pos[4] != "助動詞-タ":
                label = None

            if lemma == "られる" and steps:
                if steps[-1]["label"] == "Causative":
                    label = "Passive"

        elif pos[0] == "動詞":
            if (
                lemma in ("なる", "する")
                and prefix.endswith("ように")
            ):
                label = (
                    "Change of state"
                    if lemma == "なる"
                    else "Intentional action"
                )

            elif (
                lemma == "なる"
                and previous is not None
                and previous.dictionary_form() in ("ない", "たい")
                and previous.surface() in ("なく", "たく")
            ):
                label = "Change of state"

            elif after_te:
                label = te_form_labels.get(lemma)

            elif (
                previous is not None
                and previous.part_of_speech()[0] == "動詞"
                and "連用形" in previous.part_of_speech()[5]
            ):
                label = "Compound verb"

        if surface == "ください" and lemma == "くださる":
            add_step(prefix + surface, "Polite request")

        elif surface == "なさい" and lemma == "なさる":
            add_step(prefix + surface, "Command")

        elif (
            surface == "な"
            and pos[1] == "終助詞"
            and previous is not None
            and previous.part_of_speech()[0] == "動詞"
        ):
            add_step(prefix + surface, "Prohibitive")

        elif pos[0] in ("動詞", "助動詞", "形容詞"):
            if lemma == "ぬ" and surface == "ん":
                lemma = "ん"

            if lemma == "です" and prefix.endswith("ません"):
                prefix += surface
                continue

            potential_base = get_potential_base(token)

            if potential_base:
                add_step(prefix + potential_base, label)
                add_step(prefix + lemma, "Potential")
            else:
                add_step(prefix + lemma, label)

            if "命令形" in pos[5]:
                add_step(prefix + surface, "Imperative")

            elif "意志推量形" in pos[5]:
                add_step(
                    prefix + surface,
                    "Polite volitional"
                    if lemma == "ます"
                    else "Volitional"
                )

        prefix += surface

    if steps:
        add_step(query)

    return steps


def analyze_conjugation(query):
    return [
        step["label"]
        for step in build_conjugation_steps(query)
        if step["label"]
    ]


def build_conjugation_chain(query):
    return [
        step["form"]
        for step in build_conjugation_steps(query)
    ]

def search_morphological_words(query):
    tokenizer_obj = dictionary.Dictionary().tokenizer()

    tokens = tokenizer_obj.tokenize(
        query,
        tokenizer.Tokenizer.SplitMode.C
    )

    results = []
    seen = set()

    recovered_verb = recover_unknown_verb(tokens)

    if recovered_verb:
        return [
            entry
            for entry in search_dictionary(
                recovered_verb, limit=None, exact=True
            )
            if recovered_verb in (
                entry["spellings"] + entry["readings"]
            )
            and any(
                f"Godan verb (-{recovered_verb[-1]})"
                in sense["parts_of_speech"]
                for sense in entry["senses"]
            )
        ]

    for index in range(len(tokens) - 1):
        first = tokens[index]
        second = tokens[index + 1]

        if (
            first.part_of_speech()[0] == "動詞"
            and second.part_of_speech()[0] == "動詞"
            and "連用形" in first.part_of_speech()[5]
        ):
            compound = (
                first.surface()
                + second.dictionary_form()
            )

            for entry in search_dictionary(
                compound, limit=3, exact=True
            ):
                if compound not in (
                    entry["spellings"] + entry["readings"]
                ):
                    continue

                if entry["id"] in seen:
                    continue

                seen.add(entry["id"])
                results.append(entry)

    for index, token in enumerate(tokens):
        if index > 0 and token.surface() in (
            "ください", "なさい"
        ):
            continue
        if (
            token.dictionary_form() == "いる"
            and index > 0
            and tokens[index - 1].surface() in ("て", "で")
            and tokens[index - 1].part_of_speech()[1] == "接続助詞"
        ):
            continue
        if token.part_of_speech()[0] not in (
            "名詞", "動詞", "形容詞", "形状詞",
            "副詞", "代名詞", "連体詞", "感動詞",
            "接続詞"
        ):
            continue

        word = token.dictionary_form()

        pos_mapping = {
            "副詞": ("Adverb", "To-adverb"),
            "代名詞": ("pronoun",),
            "連体詞": ("pre-noun adjectival (rentaishi)",),
            "感動詞": ("interjection (kandoushi)",),
            "接続詞": ("conjunction",),
        }

        expected_pos = pos_mapping.get(
            token.part_of_speech()[0]
        )

        for entry in search_dictionary(word, limit=None, exact=True):
            token_reading = token.reading_form()

            if (
                token.surface() == word
                and token_reading
                and not token.is_oov()
                and not any(
                    hiragana_to_katakana(reading) == token_reading
                    for reading in entry["readings"]
                )
            ):
                continue

            if expected_pos and not any(
                pos in expected_pos
                for sense in entry["senses"]
                for pos in sense["parts_of_speech"]
            ):
                continue
            if entry["id"] in seen:
                continue

            seen.add(entry["id"])
            results.append(entry)


    for form in build_conjugation_chain(query)[:-1]:
        for entry in search_dictionary(
            form, limit=3, exact=True
        ):
            if form not in (
                entry["spellings"] + entry["readings"]
            ):
                continue

            if entry["id"] in seen:
                continue

            seen.add(entry["id"])
            results.append(entry)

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