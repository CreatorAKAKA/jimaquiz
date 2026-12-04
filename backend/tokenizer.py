from sudachipy import dictionary, tokenizer
import re

analyzer = dictionary.Dictionary().tokenizer()

def extract_vocabulary(text):

    tokens = analyzer.tokenize(text, tokenizer.Tokenizer.SplitMode.C)
    tokens = list(tokens)
    
    vocabulary = []
    seen_words = {}

    consumed = set()
    for i, token in enumerate(tokens):
        if i in consumed:
            continue
        pos = token.part_of_speech()[0]

        if pos in ("名詞", "動詞", "形容詞", "形状詞", "代名詞", "副詞"):
            dictionary_form = token.dictionary_form()

            if token.surface() == dictionary_form:
                dictionary_reading = token.reading_form()
            else:
                new_tokens = analyzer.tokenize(dictionary_form)
                dictionary_reading = "".join(
                    t.reading_form() for t in new_tokens
                )

            key = (dictionary_form, dictionary_reading)

            if key not in seen_words:

                original = token.surface()
                if pos == "動詞":
                    j = i + 1

                    while j < len(tokens):
                        next_token = tokens[j]
                        next_pos = next_token.part_of_speech()[0]

                        if next_pos == "助動詞":
                            original += next_token.surface()

                        elif (
                            next_pos == "形容詞"
                            and next_token.dictionary_form() == "ない"
                            and original.endswith("たく")
                        ):
                            original += next_token.surface()

                        else:
                            break
                        consumed.add(j)
                        j += 1
                entry = {
                    "surface": original,
                    "dictionary": dictionary_form,
                    "reading": dictionary_reading
                }   
                seen_words[key] = entry
                vocabulary.append(entry)
    return vocabulary

def merge_example_tokens(text, furigana, tokens, forms, entry_readings):
    if not furigana:
        return tokens

    plain_text = re.sub(r"\{([^{}|]+)\|([^{}|]+)\}", r"\1", furigana)

    if plain_text != text:
        return tokens

    offset = 0
    parts = re.split(r"(\{[^{}]+\|[^{}]+\})", furigana)

    for part in parts:
        match = re.fullmatch(r"\{([^{}|]+)\|([^{}|]+)\}", part)

        if not match:
            offset += len(part)
            continue

        surface, reading = match.groups()
        start = offset
        end = start + len(surface)
        offset = end

        covered = [
            token for token in tokens
            if token["start"] < end and token["end"] > start
        ]

        if len(covered) < 2:
            continue

        if covered[0]["start"] != start or covered[-1]["end"] != end:
            continue

        candidates = {
            entry_id
            for entry_id in forms.get(surface, set())
            if reading in entry_readings.get(entry_id, set())
        }

        if len(candidates) != 1:
            continue

        merged = {
            "surface": surface,
            "dictionary": surface,
            "normalized": surface,
            "reading": reading,
            "start": start,
            "end": end,
            "pos": covered[0]["pos"],
            "clickable": True,
        }

        index = tokens.index(covered[0])
        tokens[index:index + len(covered)] = [merged]

    return tokens

def tokenize_example(text):
    tokens = analyzer.tokenize(
        text,
        tokenizer.Tokenizer.SplitMode.C
    )

    return [
        {
            "surface": token.surface(),
            "dictionary": token.dictionary_form(),
            "normalized": token.normalized_form(),
            "reading": token.reading_form(),
            "start": token.begin(),
            "end": token.end(),
            "pos": token.part_of_speech()[0],
            "clickable": token.part_of_speech()[0] in (
                "名詞",
                "動詞",
                "形容詞",
                "形状詞",
                "代名詞",
                "副詞",
                "連体詞",
                "接続詞",
                "感動詞",
            ),
        }
        for token in tokens
    ]

if __name__ == "__main__":
    # text = "頑張った。そしてまた頑張った。俺は、頑張ることをやめない。"
    # result = extract_vocabulary(text)
    # print(result)
    # text = "頑張った。食べなかった。行きませんでした。食べさせられなかった。"
    # for token in analyzer.tokenize(text):
    #     print(
    #         token.surface(),
    #         token.dictionary_form(),
    #         token.part_of_speech()[0]
    #     )
    if __name__ == "__main__":
        text = """昨日は全然眠れなかった。
            先生に怒られてしまいました。
            彼女は泣きながら走っていた。
            そんなこと言われたくなかった。
            明日も頑張ってみようと思います。
            食べさせられなかった。
            勉強しなければならない。
            もう帰っちゃった。"""
        # text = "言われたくなかった。食べたくなかった。頑張ってみよう。"
        print(extract_vocabulary(text))