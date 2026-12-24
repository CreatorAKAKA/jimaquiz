
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import sqlite3
from fastapi import Response
from database import DB_PATH, save_set_image, load_set_image
from database import save_flashcard, add_word_to_set, save_word
from database import init_db, load_flashcards, rate_word, load_word_review, load_groups, load_set_words, load_set_progress
from database import create_group, create_set, check_vocabulary_status
from database import load_dashboard_stats
from kanjidex import (
    init_kanjidex,
    load_kanjidex,
    import_strokle_history,
    load_hotbar,
    save_hotbar,
    migrate_strokle_use_xp,
)
from database import load_dictionary_status, remove_word_from_set
from database import update_dictionary_memberships
from database import bulk_update_set_words
from database import (
    rename_set,
    move_set,
    delete_set,
    rename_group,
    delete_group
)
from typing import Literal
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from datetime import datetime, timezone
from pydantic import BaseModel


import io
import numpy as np
import easyocr
from PIL import Image, ImageEnhance
from functools import lru_cache

from tokenizer import extract_vocabulary
from dictionary import get_definitions, get_word_info
from dictionary import search_dictionary
from dictionary import search_kanji, search_partial_words, search_morphological_words, analyze_conjugation, build_conjugation_chain, build_conjugation_steps
from dictionary import INDEX_PATH, get_jlpt_levels, get_word_usefulness

from fukanji import evaluate_guess, get_vocabulary_pool
from uuid import UUID

from fukanji_progress import (
    complete_fukanji_dive,
    init_fukanji_word_history,
    init_fukanji_progress,
    load_fukanji_records,
    save_fukanji_record,
)



app = FastAPI(title="JimaQuiz API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)

init_db()
init_kanjidex()
init_fukanji_progress()
init_fukanji_word_history()
migrate_strokle_use_xp()


@lru_cache(maxsize=1)
def get_ocr_reader():
    return easyocr.Reader(["ja"], gpu=False)


@app.get("/api/words")
def get_words():
    word_bank = load_flashcards()
    now = datetime.now(timezone.utc)
    due_words = []

    for word_id, info in word_bank.items():
        review = load_word_review(word_id)

        if review and review["due_at"]:
            due_at = datetime.fromisoformat(review["due_at"])

            if due_at > now:
                continue

        due_words.append({
            "id": word_id,
            "word": info["word"],
            "entry_id": info["entry_id"],
            "reading": info["reading"],
            "meanings": info["meanings"],
            "contexts": [
                {
                    "screenshot_id": context["screenshot_id"],
                    "sentence": context["sentence"],
                    "surface": context.get("surface", "")
                }
                for context in info["contexts"]
            ],
            "example": (
                info["contexts"][0]["sentence"]
                if info.get("contexts") else ""
            ),
            "screenshot_id": (
                info["contexts"][0]["screenshot_id"]
                if info.get("contexts") else None
            )

        })


    return due_words

@app.get("/api/dictionary")
def dictionary_search(
    q: str = "",
    page: int = 1,
    page_size: int = 15,
    romaji: str = "",
    entry_id: int | None = None
):
    page_size = max(1, min(page_size, 100))

    if entry_id is not None:
        words = search_dictionary(entry_id=entry_id)

        return {
            "words": words,
            "total": len(words),
            "page": 1,
            "page_size": page_size,
            "total_pages": 1,
            "partial_matches": [],
            "kanji": search_kanji(words[0]["word"]) if words else [],
            "morphological_matches": [],
            "conjugation_labels": [],
            "conjugation_chain": [],
            "conjugation_steps": [],
        }

    words = search_dictionary(
        romaji or q,
        limit=None
    )

    if romaji:
        words += search_dictionary(q, limit=None)

    unique_words = {}

    for entry in words:
        if entry["id"] not in unique_words:
            unique_words[entry["id"]] = entry

    words = list(unique_words.values())

    total = len(words)
    total_pages = max(1, (total + page_size - 1) // page_size)

    page = max(1, min(page, total_pages))
    start = (page - 1) * page_size

    has_exact_match = any(
        q in entry["spellings"] + entry["readings"]
        for entry in words
    )

    morphological_matches = (
        search_morphological_words(q)
        if not has_exact_match and not q.isascii()
        else []
    )

    dictionary_ids = {
        entry["id"] for entry in words
    }

    morphological_matches = [
        entry for entry in morphological_matches
        if entry["id"] not in dictionary_ids
    ]

    return {
        "words": words[start:start + page_size],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "partial_matches": (
            search_partial_words(q)
            if not words and not morphological_matches
            else []
        ),
        "kanji": search_kanji(q),
        "morphological_matches": morphological_matches,
        "conjugation_labels": (
            analyze_conjugation(q)
            if morphological_matches else []
        ),
        "conjugation_chain": (
            build_conjugation_chain(q)
            if morphological_matches else []
        ),
         "conjugation_steps": (
            build_conjugation_steps(q)
            if morphological_matches else []
        ),
    }


@app.get("/api/dashboard")
def get_dashboard():
    return load_dashboard_stats()

class RatingRequest(BaseModel):
    word_id: int
    rating: str


@app.post("/api/rate")
def submit_rating(request: RatingRequest):
    if request.rating not in ("Not yet", "Only just", "Easy"):
        return {"error": "Invalid rating"}

    rate_word(request.word_id, request.rating)

    return {"success": True}

@app.get("/api/collections")
def get_collections():
    return load_groups()

@app.get("/api/collections/sets/{set_id}/progress")
def get_set_progress(set_id: int):
    groups = load_groups()

    set_exists = any(
        collection_set["id"] == set_id
        for group in groups
        for collection_set in group["sets"]
    )

    if not set_exists:
        raise HTTPException(status_code=404, detail="Set not found")

    return load_set_progress(set_id)

@app.post("/api/collections/sets/{set_id}/images/{image_type}")
async def upload_set_image(
    set_id: int,
    image_type: str,
    file: UploadFile = File(...)
):
    if image_type not in ("cover", "banner"):
        raise HTTPException(status_code=400, detail="Invalid image type")

    if file.content_type not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(status_code=400, detail="Unsupported image format")

    image_data = await file.read(5 * 1024 * 1024 + 1)

    if len(image_data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image must be under 5 MB")

    if not image_data:
        raise HTTPException(status_code=400, detail="Empty image")

    saved = save_set_image(set_id, image_type, image_data)

    if not saved:
        raise HTTPException(status_code=404, detail="Set not found")

    return {"success": True}

@app.get("/api/collections/sets/{set_id}/images/{image_type}")
def get_set_image(set_id: int, image_type: str):
    if image_type not in ("cover", "banner"):
        raise HTTPException(status_code=400, detail="Invalid image type")

    image_data = load_set_image(set_id, image_type)

    if image_data is None:
        raise HTTPException(status_code=404, detail="Image not found")

    if image_data.startswith(b"\x89PNG\r\n\x1a\n"):
        media_type = "image/png"
    elif image_data.startswith(b"\xff\xd8\xff"):
        media_type = "image/jpeg"
    elif image_data.startswith(b"RIFF") and image_data[8:12] == b"WEBP":
        media_type = "image/webp"
    else:
        raise HTTPException(status_code=415, detail="Unsupported stored image")

    return Response(content=image_data, media_type=media_type)

@app.get("/api/collections/sets/{set_id}/vocabulary")
def get_set_vocabulary(set_id: int):
    groups = load_groups()

    set_exists = any(
        collection_set["id"] == set_id
        for group in groups
        for collection_set in group["sets"]
    )

    if not set_exists:
        raise HTTPException(status_code=404, detail="Set not found")

    words = load_set_words(set_id)

    with sqlite3.connect(INDEX_PATH) as db:
        for word in words:
            review = load_word_review(word["id"])

            word["due_at"] = review["due_at"] if review else None
            word["last_reviewed_at"] = review["last_reviewed_at"] if review else None
            word["review_state"] = review["state"] if review else "new"

            entry_id = word["entry_id"]

            word["jlpt_levels"] = (
                get_jlpt_levels(entry_id, db)
                if entry_id is not None
                else []
            )

            word["usefulness"] = get_word_usefulness(word["word"])

    return words



@app.get("/api/collections/sets/{set_id}/words")
def get_collection_set_words(set_id: int):
    groups = load_groups()

    set_exists = any(
        collection_set["id"] == set_id
        for group in groups
        for collection_set in group["sets"]
    )

    if not set_exists:
        raise HTTPException(status_code=404, detail="Set not found")

    words = load_set_words(set_id)
    now = datetime.now(timezone.utc)
    due_words = []

    for word in words:
        review = load_word_review(word["id"])

        if review and review["due_at"]:
            due_at = datetime.fromisoformat(review["due_at"])

            if due_at > now:
                continue

        due_words.append(word)

    return due_words


@app.get("/api/screenshots/{screenshot_id}")
def get_screenshot(screenshot_id: int):
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT image FROM screenshots WHERE id = ?",
            (screenshot_id,)
        ).fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Screenshot not found"
        )

    return Response(
        content=row[0],
        media_type="image/png"
    )


@app.post("/api/create/ocr")
async def recognize_screenshot(
    file: UploadFile = File(...),
    subtitle_percentage: int = 30
):
    if not 10 <= subtitle_percentage <= 60:
        raise HTTPException(
            status_code=400,
            detail="Subtitle percentage must be between 10 and 60"
        )

    if file.content_type not in ("image/png", "image/jpeg", "image/webp"):
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format"
        )

    image_bytes = await file.read(10 * 1024 * 1024 + 1)

    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Image must be under 10 MB"
        )

    try:
        image = Image.open(io.BytesIO(image_bytes))
        image.load()
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid image"
        )

    width, height = image.size

    subtitle_region = image.crop((
        0,
        int(height * (1 - subtitle_percentage / 100)),
        width,
        height
    ))

    grayscale = subtitle_region.convert("L")
    processed = ImageEnhance.Contrast(grayscale).enhance(2.0)

    results = get_ocr_reader().readtext(
        np.array(processed),
        detail=0
    )

    return {
        "text": "".join(results),
        "subtitle_percentage": subtitle_percentage
    }


class VocabularyRequest(BaseModel):
    text: str


@app.post("/api/create/vocabulary")
def extract_screenshot_vocabulary(request: VocabularyRequest):
    if not request.text.strip():
        return {"vocabulary": []}

    entries = extract_vocabulary(request.text)
    vocabulary = []
    seen_words = set()

    for entry in entries:
        word = entry["dictionary"]

        if word in seen_words:
            continue

        seen_words.add(word)

        info = get_word_info(word, entry["reading"])

        vocabulary.append({
            "word": word,
            "reading": entry["reading"],
            "surface": entry["surface"],
            "meanings": info["meanings"],
            "parts_of_speech": info["parts_of_speech"]
        })

    return {"vocabulary": vocabulary}



class SaveVocabularyRequest(BaseModel):
    set_id: int
    word: str
    reading: str
    meanings: list[list[str]]
    sentence: str
    surface: str


@app.post("/api/create/save")
async def save_created_vocabulary(
    file: UploadFile = File(...),
    data: str = Form(...)
):
    import json

    try:
        request = SaveVocabularyRequest.model_validate_json(data)
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid vocabulary data"
        )

    groups = load_groups()

    set_exists = any(
        collection_set["id"] == request.set_id
        for group in groups
        for collection_set in group["sets"]
    )

    if not set_exists:
        raise HTTPException(
            status_code=404,
            detail="Set not found"
        )

    
    if file.content_type not in ("image/png", "image/jpeg", "image/webp"):
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format"
        )

    image_bytes = await file.read(10 * 1024 * 1024 + 1)

    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Screenshot must be under 10 MB"
        )


    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="Empty screenshot"
        )

    word_id = save_flashcard(
        request.word,
        request.reading,
        request.meanings,
        image_bytes,
        request.sentence,
        request.surface
    )

    add_word_to_set(word_id, request.set_id)

    return {
        "success": True,
        "word": request.word,
        "set_id": request.set_id
    }

class SaveDictionaryRequest(BaseModel):
    entry_id: int
    set_id: int


@app.post("/api/dictionary/save")
def save_dictionary_vocabulary(request: SaveDictionaryRequest):
    groups = load_groups()

    set_exists = any(
        collection_set["id"] == request.set_id
        for group in groups
        for collection_set in group["sets"]
    )

    if not set_exists:
        raise HTTPException(
            status_code=404,
            detail="Set not found"
        )

    entries = search_dictionary(entry_id=request.entry_id)

    if not entries:
        raise HTTPException(
            status_code=404,
            detail="Dictionary entry not found"
        )

    entry = entries[0]
    word = entry["word"]

    reading = (
        word if word in entry["readings"]
        else entry["primary_reading"]
    )

    if not reading:
        raise HTTPException(
            status_code=422,
            detail="No valid reading found"
        )

    meanings = [
        sense["meanings"]
        for sense in entry["senses"]
        if sense["meanings"]
    ]

    word_id = save_word(
        word,
        reading,
        meanings,
        entry_id=request.entry_id
    )

    added = add_word_to_set(word_id, request.set_id)

    return {
        "success": True,
        "word_id": word_id,
        "entry_id": request.entry_id,
        "word": word,
        "set_id": request.set_id,
        "added": added
    }

@app.get("/api/dictionary/status")
def dictionary_status(entry_id: int):
    return load_dictionary_status(entry_id)

class DictionaryStatusRequest(BaseModel):
    entry_ids: list[int]


@app.post("/api/dictionary/status/batch")
def dictionary_status_batch(request: DictionaryStatusRequest):
    return {
        entry_id: load_dictionary_status(entry_id)
        for entry_id in set(request.entry_ids)
    }

@app.post("/api/dictionary/remove")
def remove_dictionary_vocabulary(request: SaveDictionaryRequest):
    status = load_dictionary_status(request.entry_id)

    removed = False

    if status["word_id"] is not None:
        removed = remove_word_from_set(
            status["word_id"],
            request.set_id
        )

    return {
        "success": True,
        "entry_id": request.entry_id,
        "set_id": request.set_id,
        "removed": removed
    }

class DictionaryMembershipRequest(BaseModel):
    entry_id: int
    set_ids: list[int]


@app.post("/api/dictionary/memberships")
def save_dictionary_memberships(
    request: DictionaryMembershipRequest
):
    entries = search_dictionary(
        entry_id=request.entry_id
    )

    if not entries:
        raise HTTPException(
            status_code=404,
            detail="Dictionary entry not found"
        )

    entry = entries[0]
    word = entry["word"]

    reading = (
        word if word in entry["readings"]
        else entry["primary_reading"]
    )

    if not reading:
        raise HTTPException(
            status_code=422,
            detail="No valid reading found"
        )

    meanings = [
        sense["meanings"]
        for sense in entry["senses"]
        if sense["meanings"]
    ]

    try:
        result = update_dictionary_memberships(
            request.entry_id,
            word,
            reading,
            meanings,
            request.set_ids
        )
    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error)
        )

    return {
        "success": True,
        **result,
        "status": load_dictionary_status(request.entry_id)
    }

class CreateGroupRequest(BaseModel):
    name: str
    strict: bool = False

class CreateSetRequest(BaseModel):
    group_id: int
    title: str
    strict: bool = False


@app.post("/api/collections/groups")
def create_collection_group(request: CreateGroupRequest):
    name = request.name.strip()

    if not name:
        raise HTTPException(
            status_code=400,
            detail="Collection name cannot be empty"
        )

    try:
        group_id = create_group(name, strict=request.strict)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    return {
        "success": True,
        "id": group_id,
        "name": name
    }


@app.post("/api/collections/sets")
def create_collection_set(request: CreateSetRequest):
    title = request.title.strip()

    if not title:
        raise HTTPException(
            status_code=400,
            detail="Set name cannot be empty"
        )

    groups = load_groups()

    if not any(group["id"] == request.group_id for group in groups):
        raise HTTPException(
            status_code=404,
            detail="Collection not found"
        )

    try:
        set_id = create_set(
            request.group_id,
            title,
            strict=request.strict
        )
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    return {
        "success": True,
        "id": set_id,
        "group_id": request.group_id,
        "title": title
    }


class VocabularyStatusItem(BaseModel):
    key: str
    word: str
    reading: str
    image_hashes: list[str]


class VocabularyStatusRequest(BaseModel):
    set_id: int
    items: list[VocabularyStatusItem]


@app.post("/api/create/status")
def get_vocabulary_status(request: VocabularyStatusRequest):
    groups = load_groups()

    set_exists = any(
        collection_set["id"] == request.set_id
        for group in groups
        for collection_set in group["sets"]
    )

    if not set_exists:
        raise HTTPException(
            status_code=404,
            detail="Set not found"
        )

    statuses = {}

    for item in request.items:
        statuses[item.key] = check_vocabulary_status(
            item.word,
            item.reading,
            request.set_id,
            item.image_hashes
        )

    return {"statuses": statuses}

class BulkVocabularyRequest(BaseModel):
    word_ids: list[int]
    action: Literal["copy", "move", "remove"]
    target_set_id: int | None = None


@app.post("/api/collections/sets/{set_id}/bulk")
def bulk_vocabulary_update(
    set_id: int,
    request: BulkVocabularyRequest
):
    try:
        return bulk_update_set_words(
            source_set_id=set_id,
            word_ids=request.word_ids,
            action=request.action,
            target_set_id=request.target_set_id
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error


class RenameSetRequest(BaseModel):
    title: str

class MoveSetRequest(BaseModel):
    group_id: int

class RenameGroupRequest(BaseModel):
    name: str


@app.patch("/api/collections/sets/{set_id}/rename")
def rename_collection_set(set_id: int, request: RenameSetRequest):
    try:
        rename_set(set_id, request.title)
        return {"success": True}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.patch("/api/collections/sets/{set_id}/move")
def move_collection_set(set_id: int, request: MoveSetRequest):
    try:
        move_set(set_id, request.group_id)
        return {"success": True}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.delete("/api/collections/sets/{set_id}")
def delete_collection_set(set_id: int):
    try:
        delete_set(set_id)
        return {"success": True}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.patch("/api/collections/groups/{group_id}/rename")
def rename_collection_group(group_id: int, request: RenameGroupRequest):
    try:
        rename_group(group_id, request.name)
        return {"success": True}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.delete("/api/collections/groups/{group_id}")
def delete_collection_group(group_id: int):
    try:
        delete_group(group_id)
        return {"success": True}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

class StrokleGameRecord(BaseModel):
    id: str
    target: str
    won: bool
    difficulty: str | None = None
    guesses: int | None = None
    boardSnapshot: dict | None = None
    guessedKanji: list[str] | None = None
    sutegoma: str | None = None
    componentMatchCounts: dict[str, int] | None = None
    hintsUsed: int
    autoFilterUsed: bool = False
    jlptFilterUsed: bool = False
    completedAt: int


class StrokleImportRequest(BaseModel):
    games: list[StrokleGameRecord]


@app.get("/api/kanjidex")
def get_kanjidex():
    return load_kanjidex()


@app.post("/api/kanjidex/strokle/import")
def import_strokle(request: StrokleImportRequest):
    imported = import_strokle_history([
        game.model_dump()
        for game in request.games
    ])

    return {
        "imported": imported,
        "received": len(request.games)
    }

class HotbarUpdateRequest(BaseModel):
    slots: list[str | None]


@app.get("/api/kanjidex/hotbar")
def get_hotbar():
    return load_hotbar()


@app.post("/api/kanjidex/hotbar")
def update_hotbar(request: HotbarUpdateRequest):
    try:
        return save_hotbar(request.slots)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


class FukanjiGuess(BaseModel):
    target: str
    word: str
    mode: str = "original"


@app.post("/api/fukanji/guess")
def fukanji_guess(payload: FukanjiGuess):
    if len(payload.target) != 1:
        raise HTTPException(
            status_code=400,
            detail="Target must be one character"
        )

    if payload.mode not in ("original", "jlpt"):
        raise HTTPException(
            status_code=400,
            detail="Invalid Fukanji mode",
        )

    return evaluate_guess(
        payload.target,
        payload.word,
        mode=payload.mode,
    )


@app.get("/api/fukanji/pool/{target}")
def fukanji_pool(target: str):
    if len(target) != 1:
        raise HTTPException(
            status_code=400,
            detail="Target must be one character"
        )

    pool = get_vocabulary_pool(target)

    return {
        "target": target,
        "total_words": len(pool),
        "scored_words": sum(
            info["per_million"] is not None
            for info in pool.values()
        ),
    }

@app.get("/api/fukanji/alternatives/{target}")
def fukanji_alternatives(
    target: str,
    exclude: str = "",
    mode: str = "original",
    limit: int = 10,
    dive_id: str = "",
):
    from fukanji import get_alternative_words

    if len(target) != 1:
        raise HTTPException(
            status_code=400,
            detail="Target must be one character",
        )

    if mode not in ("original", "jlpt"):
        raise HTTPException(
            status_code=400,
            detail="Invalid game mode",
        )

    return {
        "target": target,
        "mode": mode,
        "alternatives": get_alternative_words(
            target,
            excluded_word=exclude,
            mode=mode,
            limit=10 if limit == 0 else max(1, min(limit, 10)),
            dive_id=dive_id,
        ),
    }


# マジとり
from uuid import uuid4
from threading import RLock
from time import monotonic
from majitori import (
    MatchState,
    Connection,
    lookup_word,
    choose_cpu_move,
)

MAJITORI_TURN_SECONDS = 15
MAJITORI_SWITCH_BONUS = 5
MAJITORI_MAX_KANJI_PENALTY = 5


def majitori_kanji_penalty(word):
    import unicodedata

    count = sum(
        unicodedata.name(char, "").startswith("CJK UNIFIED IDEOGRAPH")
        for char in word
    )

    return min(
        MAJITORI_MAX_KANJI_PENALTY,
        max(0, count - 2),
    )
majitori_matches = {}
majitori_lock = RLock()


class MajitoriGuess(BaseModel):
    match_id: str
    word: str
    entry_id: int | None = None
    reading: str | None = None
    route: str | None = None
    character: str | None = None


def majitori_snapshot(game):
    match = game["match"]

    from majitori import get_surviving_answers

    if game["winner"] is not None:
        if "surviving_answers" not in game:
            game["surviving_answers"] = get_surviving_answers(match)


    if game["winner"] is not None and "escape_history" not in game:
        from majitori import analyze_match_history

        game["escape_history"] = analyze_match_history(
            game["starting_word"],
            game["starting_reading"],
            match.history,
        )

    return {
        **match.snapshot(),
        "match_id": game["id"],
        "starting_word": game["starting_word"],
        "starting_reading": game["starting_reading"],
        "available_kanji": sorted(
            match.current_word.kanji - match.banned_kanji
        ),
        "last_kana": match.current_word.last_kana,
        "winner": game["winner"],
        "surviving_answers": game.get("surviving_answers"),
        "escape_history": game.get("escape_history"),
        "switch_bonus": game["switch_bonus"],
        "player_attack": game["player_attack"],
        "cpu_attack": game["cpu_attack"],
        "turn_seconds": game["turn_seconds"],
        "last_player_route": game["last_player_route"],
        "reason": game["reason"],
        "remaining_ms": max(
            0, round((game["deadline"] - monotonic()) * 1000)
        ),
    }


def majitori_expire(game):
    if game["winner"] is None and monotonic() >= game["deadline"]:
        game["winner"] = "cpu"
        game["reason"] = "timeout"


@app.post("/api/majitori/start")
def majitori_start():
    from majitori import choose_starting_word

    starting = choose_starting_word()

    with majitori_lock:
        game = {
            "id": uuid4().hex,
            "match": MatchState(starting),
            "starting_word": starting.word,
            "last_player_route": None,
            "switch_bonus": False,
            "player_attack": 0,
            "cpu_attack": 0,
            "turn_seconds": MAJITORI_TURN_SECONDS,
            "starting_reading": starting.reading,
            "winner": None,
            "reason": None,
            "deadline": monotonic() + MAJITORI_TURN_SECONDS,
        }

        majitori_matches[game["id"]] = game

        return majitori_snapshot(game)


@app.get("/api/majitori/state/{match_id}")
def majitori_state(match_id: str):
    with majitori_lock:
        game = majitori_matches.get(match_id)

        if game is None:
            raise HTTPException(404, "Match not found")

        majitori_expire(game)
        return majitori_snapshot(game)


@app.post("/api/majitori/guess")
def majitori_guess(payload: MajitoriGuess):
    with majitori_lock:
        game = majitori_matches.get(payload.match_id)

        if game is None:
            raise HTTPException(404, "Match not found")

        majitori_expire(game)

        if game["winner"] is not None:
            return {
                "status": "finished",
                "state": majitori_snapshot(game),
            }

        match = game["match"]
        candidates = lookup_word(payload.word)

        options = []

        for candidate in candidates:
            for connection in match.get_available_connections(candidate):
                options.append({
                    "entry_id": candidate.entry_id,
                    "word": candidate.word,
                    "reading": candidate.reading,
                    "route": connection.route,
                    "character": connection.character,
                })

        if not options:
            return {
                "status": "invalid",
                "reason": "No valid connection",
                "state": majitori_snapshot(game),
            }

        if payload.route is not None:
            options = [
                option for option in options
                if option["route"] == payload.route
                and (
                    payload.character is None
                    or option["character"] == payload.character
                )
            ]

        if not options:
            return {
                "status": "invalid",
                "reason": "Invalid selected connection",
                "state": majitori_snapshot(game),
            }

        previous_route = game["last_player_route"]

        options.sort(key=lambda option: (
            not (
                previous_route is not None
                and option["route"] != previous_route
            ),
            option["route"] != "kana",
            option["character"],
            option["entry_id"],
            option["reading"],
        ))

        selected = options[0]

        candidate = next(
            entry for entry in candidates
            if entry.entry_id == selected["entry_id"]
            and entry.reading == selected["reading"]
        )

        majitori_expire(game)

        if game["winner"] is not None:
            return {
                "status": "finished",
                "state": majitori_snapshot(game),
            }

        match.play(
            candidate,
            Connection(
                selected["route"],
                selected["character"],
            ),
        )

        previous_route = game["last_player_route"]
        current_route = selected["route"]

        game["switch_bonus"] = (
            previous_route is not None
            and previous_route != current_route
        )

        game["last_player_route"] = current_route

        game["turn_seconds"] = (
            MAJITORI_TURN_SECONDS
            + (MAJITORI_SWITCH_BONUS if game["switch_bonus"] else 0)
        )

        game["player_attack"] = majitori_kanji_penalty(
            candidate.word
        )
        game["cpu_attack"] = 0

        cpu_move = choose_cpu_move(match, game["player_attack"])

        if cpu_move is None:
            game["winner"] = "player"
            game["reason"] = "no_legal_moves"
        else:
            match.play(
                cpu_move.vocabulary,
                cpu_move.connection,
            )

        if cpu_move is not None:
            game["cpu_attack"] = majitori_kanji_penalty(
                cpu_move.vocabulary.word
            )

            game["turn_seconds"] -= game["cpu_attack"]

        game["deadline"] = monotonic() + game["turn_seconds"]

        return {
            "status": "accepted",
            "state": majitori_snapshot(game),
        }


class FukanjiCompletedAnswer(BaseModel):
    target: str
    word: str


class FukanjiRejectedGuess(BaseModel):
    target: str
    word: str
    reason: str


class FukanjiCompletedDive(BaseModel):
    dive_id: UUID
    mode: Literal["original", "jlpt"]
    answers: list[FukanjiCompletedAnswer]
    rejected_guesses: list[FukanjiRejectedGuess] = []
    failed_target: str | None = None


@app.get("/api/fukanji/records")
def fukanji_records():
    return load_fukanji_records()


@app.post("/api/fukanji/complete")
def fukanji_complete(payload: FukanjiCompletedDive):
    from kanjidex import is_kanji

    depth = 0
    fuka_count = 0
    multiplier = 1
    non_fuka_count = 0
    encountered = set()
    validated_answers = []

    for answer in payload.answers:
        if len(answer.target) != 1 or not is_kanji(answer.target):
            raise HTTPException(400, "Invalid target")

        if answer.target in encountered:
            raise HTTPException(400, "Repeated target")

        encountered.add(answer.target)

        result = evaluate_guess(
            answer.target,
            answer.word,
            payload.mode,
        )

        if not result["valid"]:
            raise HTTPException(400, "Invalid answer")

        validated_answers.append({
            **result,
            "target": answer.target,
            "word": answer.word.strip(),
        })

        depth += round(result["depth"] * multiplier)

        if result["rarity"] == "fuka":
            fuka_count += 1
            multiplier += 1
            non_fuka_count = 0
        else:
            non_fuka_count += 1

            if non_fuka_count >= 2:
                multiplier = max(1, multiplier - 1)
                non_fuka_count = 0

    if payload.failed_target is not None:
        if (
            len(payload.failed_target) != 1
            or not is_kanji(payload.failed_target)
            or payload.failed_target in encountered
        ):
            raise HTTPException(400, "Invalid failed target")

    allowed_targets = encountered.copy()

    if payload.failed_target:
        allowed_targets.add(payload.failed_target)

    rejected_guesses = []

    for guess in payload.rejected_guesses:
        if guess.target not in allowed_targets:
            raise HTTPException(400, "Invalid rejected guess target")

        rejected_guesses.append(guess.model_dump())

    try:
        return complete_fukanji_dive(
            dive_id=str(payload.dive_id),
            mode=payload.mode,
            answers=validated_answers,
            depth=depth,
            fuka_count=fuka_count,
            failed_target=payload.failed_target,
            rejected_guesses=rejected_guesses,
        )
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
