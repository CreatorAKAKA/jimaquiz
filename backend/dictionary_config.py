from pathlib import Path
from jamdict import Jamdict

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

JMDICT_PATH = DATA_DIR / "jmdict" / "jamdict_unified.db"
INDEX_PATH = DATA_DIR / "dictionary_index_updated.db"


def create_jamdict():
    if not JMDICT_PATH.is_file():
        raise FileNotFoundError(JMDICT_PATH)

    path = str(JMDICT_PATH)

    return Jamdict(
        db_file=path,
        kd2_file=path,
        jmnedict_file=path,
        auto_config=False
    )
