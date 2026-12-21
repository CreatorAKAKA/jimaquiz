from functools import lru_cache
from wordfreq import get_frequency_dict, word_frequency


JA_FREQUENCIES = get_frequency_dict("ja")


@lru_cache(maxsize=50000)
def get_word_frequency(word: str) -> dict:
    exact = JA_FREQUENCIES.get(word, 0)

    if exact > 0:
        return {
            "per_million": exact * 1_000_000,
            "source": "exact",
        }

    estimated = word_frequency(word, "ja")

    if estimated > 0:
        return {
            "per_million": estimated * 1_000_000,
            "source": "estimated",
        }

    return {
        "per_million": None,
        "source": "unknown",
    }

@lru_cache(maxsize=50000)
def get_lexical_frequency(forms: tuple[str, ...]) -> dict:
    frequencies = [
        get_word_frequency(form)
        for form in set(forms)
    ]

    exact = [
        item["per_million"]
        for item in frequencies
        if item["source"] == "exact"
    ]

    if exact:
        return {
            "per_million": sum(exact),
            "source": "lexical_exact",
        }

    estimated = [
        item["per_million"]
        for item in frequencies
        if item["source"] == "estimated"
    ]

    if estimated:
        return {
            "per_million": max(estimated),
            "source": "lexical_estimated",
        }

    return {
        "per_million": None,
        "source": "unknown",
    }