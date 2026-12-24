import argparse
import json
import sys
from collections import defaultdict, Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from fukanji import (
    get_preferred_spellings,
    evaluate_guess,
)

parser = argparse.ArgumentParser()
parser.add_argument("--write", action="store_true")
args = parser.parse_args()

BASE = ROOT / "frontend/src/features/fukanji"
ZONES = ["浅瀬", "沖合", "深海", "深淵"]

old_original = json.loads(
    (BASE / "targetPools.json").read_text()
)
old_jlpt = json.loads(
    (BASE / "jlptTargetPools.json").read_text()
)

from kanjidex import load_joyo

targets = set(load_joyo())
assert len(targets) == 2136, "Unexpected Joyo kanji count"
preferred = get_preferred_spellings()

# Index preferred forms by target.
bank = defaultdict(set)

for word in preferred.values():
    if len(word) <= 1:
        continue

    for target in set(word) & targets:
        bank[target].add(word)

original = {zone: [] for zone in ZONES}
jlpt = {zone: [] for zone in ZONES}

for i, target in enumerate(sorted(targets), 1):
    original_counts = Counter()
    jlpt_counts = Counter()

    for word in bank[target]:
        result = evaluate_guess(target, word, "original")

        if (
            result["valid"]
            and preferred.get(result["scoring_entry_id"]) == word
        ):
            original_counts[result["rarity"]] += 1

        result = evaluate_guess(target, word, "jlpt")

        if (
            result["valid"]
            and result.get("jlpt_level")
            and preferred.get(result["scoring_entry_id"]) == word
        ):
            jlpt_counts[result["jlpt_level"]] += 1

    total = sum(original_counts.values())
    accessible = total - original_counts["fuka"]

    if total >= 8:
        if accessible >= 150:
            zone = "浅瀬"
        elif accessible >= 50:
            zone = "沖合"
        elif accessible >= 15:
            zone = "深海"
        else:
            zone = "深淵"

        original[zone].append(target)

    cumulative = 0

    for zone, levels in [
        ("浅瀬", ["N5", "N4"]),
        ("沖合", ["N3"]),
        ("深海", ["N2"]),
        ("深淵", ["N1"]),
    ]:
        cumulative += sum(jlpt_counts[l] for l in levels)

        if cumulative >= 3:
            jlpt[zone].append(target)
            break

    if i % 100 == 0:
        print(f"Processed {i}/{len(targets)}", flush=True)


def report(name, old, new):
    print(f"\n=== {name} ===")

    for zone in ZONES:
        before = len(old[zone])
        after = len(new[zone])
        print(f"{zone}: {before} -> {after} ({after-before:+})")

    old_map = {
        k: zone for zone, chars in old.items()
        for k in chars
    }

    new_map = {
        k: zone for zone, chars in new.items()
        for k in chars
    }

    removed = sorted(old_map.keys() - new_map.keys())
    added = sorted(new_map.keys() - old_map.keys())

    print("Total:", len(old_map), "->", len(new_map))
    print("Removed:", len(removed), "".join(removed))
    print("Added:", len(added), "".join(added))

    migrations = Counter(
        (old_map[k], new_map[k])
        for k in old_map.keys() & new_map.keys()
        if old_map[k] != new_map[k]
    )

    print("Zone migrations:")
    for (a, b), count in sorted(migrations.items()):
        print(f"  {a} -> {b}: {count}")

    for k in "巧深海学愛魔語剝頰𠮟":
        print(k, old_map.get(k), "->", new_map.get(k))


report("Original", old_original, original)
report("JLPT", old_jlpt, jlpt)

if args.write:
    for name, pools in [
        ("targetPools.json", original),
        ("jlptTargetPools.json", jlpt),
    ]:
        (BASE / name).write_text(
            json.dumps(pools, ensure_ascii=False, indent=2) + "\n"
        )

    print("\nBoth target pools regenerated.")
else:
    print("\nDry run complete. Pool files unchanged.")
