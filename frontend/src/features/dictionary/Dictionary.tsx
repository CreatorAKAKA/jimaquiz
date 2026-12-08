import { useState, useEffect } from 'react'
import './Dictionary.css'
import { toHiragana, isKana } from 'wanakana'
import KanjiGlyph from '../../strokle/src/KanjiGlyph'
import VocabularyBadges from '../../components/VocabularyBadges'
import FlashcardModal from '../flashcards/FlashcardModal'
import { useDictionaryFlashcards } from './useDictionaryFlashcards'

type DictionarySense = {
  meanings: string[]
  parts_of_speech: string[]
  xref: string[]
  antonyms: string[]
  misc: string[]
  fields: string[]
  dialects: string[]
  info: string[]
}
type DictionaryEntry = {
  id: number
  word: string
  primary_reading: string | null
  reading_details: {
    reading: string
    spellings: string[]
    info: string[]
  }[]
  spellings: string[]
  readings: string[]
  senses: DictionarySense[]
  jlpt_levels: string[]
  usefulness: number | null
  examples: {
    japanese: string
    english: string
    furigana: string | null
    tatoeba_id: number | null
    source: string
    tokens: {
      surface: string
      dictionary: string
      normalized: string
      reading: string
      start: number
      end: number
      pos: string
      clickable: boolean
    }[]
  }[]
  reverse_xrefs: {
    id: number
    word: string
    source_sense: number
    target_sense: number | null
  }[]

  forward_xrefs: {
    source_sense: number
    reference: string
    target_id: number
    target_sense: number | null
    relation_type: 'xref' | 'antonym'
  }[]
}

type KanjiEntry = {
  kanji: string
  onyomi: string[]
  kunyomi: string[]
  meanings: string[]
  stroke_count: number
  grade: string | null
  frequency: string | null
  radical: string | null
}

type ConjugationStep = {
  form: string
  label: string | null
}

type DictionaryResponse = {
  words: DictionaryEntry[]
  partial_matches: DictionaryEntry[]
  kanji: KanjiEntry[]
  total: number
  page: number
  page_size: number
  total_pages: number
  morphological_matches: DictionaryEntry[]
  conjugation_labels: string[]
  conjugation_chain: string[]
  conjugation_steps: ConjugationStep[]
}

function renderExample(
  example: DictionaryEntry["examples"][number],
  entry: DictionaryEntry,
  onSearch: (word: string) => void
) {
  const forms = new Set([
    entry.word,
    ...entry.spellings,
    ...entry.readings
  ])

  const parts = (
    example.furigana || example.japanese
  ).split(/(\{[^{}]+\|[^{}]+\})/g)

  let offset = 0

  const segments = parts.flatMap(part => {
    const match = part.match(/^\{([^{}|]+)\|([^{}|]+)\}$/)

    if (match) {
      const start = offset
      offset += Array.from(match[1]).length

      return [{
        start,
        end: offset,
        content: (
          <ruby>
            {match[1]}
            <rt>{match[2]}</rt>
          </ruby>
        )
      }]
    }

    return Array.from(part).map(char => {
      const start = offset
      offset += 1

      return {
        start,
        end: offset,
        content: <>{char}</>
      }
    })
  })

  const groups: {
    token: typeof example.tokens[number] | undefined
    segments: typeof segments
  }[] = []

  for (const segment of segments) {
    const token = example.tokens.find(
      token =>
        token.start <= segment.start &&
        token.end >= segment.end
    )

    const previous = groups[groups.length - 1]

    if (previous && previous.token === token) {
      previous.segments.push(segment)
    } else {
      groups.push({ token, segments: [segment] })
    }
  }

  return groups.map(({ token, segments }, index) => {
    const isTarget = token?.clickable && (
      forms.has(token.dictionary) ||
      forms.has(token.normalized)
    )

    const clickable = token?.clickable && !isTarget

    return (
      <span
        key={index}
        className={
          isTarget
            ? "example-target"
            : clickable
              ? "example-clickable"
              : undefined
        }
        onClick={clickable ? e => {
          e.stopPropagation()
          onSearch(token.dictionary)
        } : undefined}
      >
        {segments.map((segment, i) => (
          <span key={i}>{segment.content}</span>
        ))}
      </span>
    )
  })
}

type DictionaryProps = {
  navigate: (path: string) => void
}

export default function Dictionary({ navigate }: DictionaryProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DictionaryEntry[]>([])
  const [partialMatches, setPartialMatches] = useState<DictionaryEntry[]>([])
  const [kanjiResults, setKanjiResults] = useState<KanjiEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')
  const [expandedEntries, setExpandedEntries] = useState<number[]>([])
  const [exampleIndices, setExampleIndices] = useState<Record<number, number>>({})
  const [highlightedSense, setHighlightedSense] = useState<{
    entryId: number
    sense: number
  } | null>(null)
  useEffect(() => {
    if (!highlightedSense) return

    const element = document.getElementById(
      `dictionary-sense-${highlightedSense.entryId}-${highlightedSense.sense}`
    )

    element?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    })
  }, [highlightedSense])

  useEffect(() => {
    if (!highlightedSense) return

    function clearHighlight() {
      setHighlightedSense(null)
    }

    document.addEventListener('pointerdown', clearHighlight)

    return () => {
      document.removeEventListener('pointerdown', clearHighlight)
    }
  }, [highlightedSense])

  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [morphologicalMatches, setMorphologicalMatches] = useState<DictionaryEntry[]>([])
  const [conjugationLabels, setConjugationLabels] = useState<string[]>([])
  const [conjugationSteps, setConjugationSteps] = useState<ConjugationStep[]>([])
  const [activeFlashcard, setActiveFlashcard] =
    useState<DictionaryEntry | null>(null)

  const flashcards = useDictionaryFlashcards([
    ...results.map(entry => entry.id),
    ...partialMatches.map(entry => entry.id),
    ...morphologicalMatches.map(entry => entry.id)
  ])

  function toggleEntry(id: number) {
    setExpandedEntries(previous =>
        previous.includes(id)
        ? previous.filter(value => value !== id)
        : [...previous, id]
    )
  }

  async function search(
    requestedPage = 1,
    text = query.trim(),
    entryId?: number,
    senseNumber?: number | null,
    restoreFromUrl = false
  ) {
    if (!text || loading) return

    if (!restoreFromUrl) {
      const params = new URLSearchParams({
        q: text
      })

      if (entryId != null) {
        params.set('entry_id', String(entryId))
      }

      if (senseNumber != null) {
        params.set('sense', String(senseNumber))
      }

      if (requestedPage > 1) {
        params.set('page', String(requestedPage))
      }

      const destination = `/dictionary?${params}`
      const current =
        window.location.pathname + window.location.search

      if (destination !== current) {
        navigate(destination)
        return
      }
    }
  
    setLoading(true)
    setError('')
    setExpandedEntries([])
    setHighlightedSense(null)
    setExampleIndices({})
  
    try {
      const converted = toHiragana(text)
  
      const isRomaji =
        /^[a-zA-Z]+$/.test(text) &&
        isKana(converted)
  
      const params = new URLSearchParams({
        q: text,
        page: String(requestedPage),
        page_size: '15'
      })
  
      if (entryId !== undefined) {
        params.set('entry_id', String(entryId))
      } else if (isRomaji) {
        params.set('romaji', converted)
      }
  
      const response = await fetch(
        `http://127.0.0.1:8000/api/dictionary?${params}`
      )
  
      if (!response.ok) {
        throw new Error('Search failed')
      }
  
      const data: DictionaryResponse = await response.json()
  
      setResults(data.words)
      setPartialMatches(data.partial_matches)
      setMorphologicalMatches(data.morphological_matches)
      setConjugationLabels(data.conjugation_labels)
      setConjugationSteps(data.conjugation_steps)
      setKanjiResults(data.kanji)
  
      setPage(data.page)
      setTotal(data.total)
      setTotalPages(data.total_pages)
      setSubmittedQuery(text)
      setSearched(true)
      if (entryId !== undefined && data.words.length > 0) {
        setExpandedEntries([entryId])
        setQuery(data.words[0].word)
        setSubmittedQuery(data.words[0].word)

        const targetSense =
          senseNumber ??
          (data.words[0].senses.length === 1 ? 1 : null)

        if (targetSense != null) {
          setHighlightedSense({
            entryId,
            sense: targetSense
          })
        }
      }
  
    } catch {
      setError('Unable to search dictionary.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)

    const text = params.get('q') ?? ''
    const entryId = params.get('entry_id')
    const sense = params.get('sense')
    const requestedPage = Number(params.get('page') ?? 1)

    if (!text) return

    setQuery(text)

    search(
      requestedPage,
      text,
      entryId !== null ? Number(entryId) : undefined,
      sense !== null ? Number(sense) : undefined,
      true
    )
  }, [])

  function renderEntries(entries: DictionaryEntry[]) {
    return (
        <div className="dictionary-results">
        {entries.map(entry => {
            const expanded = expandedEntries.includes(entry.id)
            const exampleIndex = exampleIndices[entry.id] ?? 0
            const example = entry.examples?.[exampleIndex]
            const status = flashcards.statuses[entry.id]

            const isSaved = (status?.set_ids.length ?? 0) > 0

            const isStarred =
              flashcards.quickSaveSet !== null &&
              (status?.set_ids.includes(
                flashcards.quickSaveSet
              ) ?? false)

            return (
            <article
                className="dictionary-entry"
                key={entry.id}
                onClick={() => toggleEntry(entry.id)}
            >
                <div className="dictionary-headword">
                <span className="dictionary-reading">
                    {entry.primary_reading}
                </span>

                <strong>{entry.word}</strong>

                {expanded && entry.spellings.length > 1 && (
                    <span className="dictionary-alternatives">
                    {entry.spellings.slice(1).join('・')}
                    </span>
                )}

                {expanded && entry.reading_details
                  .filter(detail =>
                      detail.reading !== entry.primary_reading
                      || detail.spellings.some(
                          spelling => spelling !== entry.word
                      )
                  )
                  .map(detail => (
                    <span
                    className="dictionary-alternatives"
                    key={detail.reading}
                    >
                    {detail.reading}
                    {detail.spellings.length > 0 &&
                        ` — ${detail.spellings.join('・')}`}
                    </span>
                ))}
                </div>

                <div className="dictionary-definitions">
                {(expanded
                    ? entry.senses
                    : entry.senses.slice(0, 2)
                ).map((sense, index) => (
                    <div
                        id={`dictionary-sense-${entry.id}-${index + 1}`}
                        className={`dictionary-sense ${
                            highlightedSense?.entryId === entry.id &&
                            highlightedSense?.sense === index + 1
                                ? 'dictionary-sense-highlighted'
                                : ''
                        }`}
                        key={index}
                    >
                        <span className="dictionary-pos">
                            {sense.parts_of_speech.join(' · ')}
                        </span>

                        {[...sense.misc, ...sense.fields, ...sense.dialects].length > 0 && (
                            <div className="dictionary-tags">
                                {[...sense.misc, ...sense.fields, ...sense.dialects].map((tag, i) => (
                                    <span className="dictionary-tag" key={i}>
                                        {tag}
                                    </span>
                                ))}
                            </div>
                        )}

                        <div>
                            {index + 1}. {sense.meanings.join('; ')}
                        </div>

                        {expanded && (
                            <div className="dictionary-sense-details">
                                {sense.xref.length > 0 && (
                                    <div>
                                        <span>See also: </span>
                                        {sense.xref.map((ref, i) => (
                                            <button
                                                key={i}
                                                onClick={e => {
                                                    e.stopPropagation()

                                                    const destination = entry.forward_xrefs?.find(
                                                        link =>
                                                            link.relation_type === 'xref' &&
                                                            link.source_sense === index + 1 &&
                                                            link.reference === ref
                                                    )

                                                    const word = ref.split('・')[0]


                                                    setQuery(word)

                                                    search(
                                                        1,
                                                        word,
                                                        destination?.target_id,
                                                        destination?.target_sense
                                                    )
                                                }}
                                            >
                                                {ref}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {sense.antonyms.length > 0 && (
                                    <div>
                                        <span>Antonyms: </span>
                                        {sense.antonyms.map((ref, i) => (
                                            <button
                                                key={i}
                                                onClick={e => {
                                                    e.stopPropagation()

                                                    const destination = entry.forward_xrefs?.find(
                                                        link =>
                                                            link.relation_type === 'antonym' &&
                                                            link.source_sense === index + 1 &&
                                                            link.reference === ref
                                                    )

                                                    const word = ref.split('・')[0]

                                                    setQuery(word)

                                                    search(
                                                        1,
                                                        word,
                                                        destination?.target_id,
                                                        destination?.target_sense
                                                    )
                                                }}
                                            >
                                                {ref}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {entry.reverse_xrefs?.some(
                                    ref =>
                                      ref.target_sense === index + 1 ||
                                      (ref.target_sense === null && entry.senses.length === 1)
                                ) && (
                                    <div>
                                        <span>Referenced by: </span>
                                        {entry.reverse_xrefs.filter(
                                            ref =>
                                              ref.target_sense === index + 1 ||
                                              (ref.target_sense === null && entry.senses.length === 1)
                                        ).map(ref => (
                                            <button
                                                key={`${ref.id}-${ref.source_sense}`}
                                                onClick={e => {
                                                    e.stopPropagation()
                                                    search(
                                                        1,
                                                        ref.word,
                                                        ref.id,
                                                        ref.source_sense
                                                    )
                                                }}
                                            >
                                                {ref.word}・{ref.source_sense}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {sense.info.map((info, i) => (
                                    <div key={i}>{info}</div>
                                ))}
                            </div>
                        )}
                    </div>
                ))}

                {expanded && entry.senses.length > 1 && entry.reverse_xrefs?.some(
                    ref => ref.target_sense === null
                ) && (
                    <div className="dictionary-sense-details">
                        <span>Referenced by: </span>
                        {entry.reverse_xrefs.filter(
                            ref => ref.target_sense === null
                        ).map(ref => (
                            <button
                                key={`${ref.id}-${ref.source_sense}`}
                                onClick={e => {
                                    e.stopPropagation()
                                    search(
                                        1,
                                        ref.word,
                                        ref.id,
                                        ref.source_sense
                                    )
                                }}
                            >
                                {ref.word}・{ref.source_sense}
                            </button>
                        ))}
                    </div>
                )}

                {expanded && example && (
                    <div className="dictionary-examples">
                        <div className="dictionary-examples-heading">
                            <span>Example sentences</span>

                            {entry.examples.length > 1 && (
                                <div className="dictionary-example-navigation">
                                    <button
                                        type="button"
                                        aria-label="Previous example"
                                        disabled={exampleIndex === 0}
                                        onClick={e => {
                                            e.stopPropagation()

                                            setExampleIndices(previous => ({
                                                ...previous,
                                                [entry.id]: Math.max(
                                                    0,
                                                    exampleIndex - 1
                                                )
                                            }))
                                        }}
                                    >
                                        ‹
                                    </button>

                                    <span className="dictionary-example-counter">
                                        {exampleIndex + 1} / {entry.examples.length}
                                    </span>

                                    <button
                                        type="button"
                                        aria-label="Next example"
                                        disabled={exampleIndex === entry.examples.length - 1}
                                        onClick={e => {
                                            e.stopPropagation()

                                            setExampleIndices(previous => ({
                                                ...previous,
                                                [entry.id]: Math.min(
                                                    entry.examples.length - 1,
                                                    exampleIndex + 1
                                                )
                                            }))
                                        }}
                                    >
                                        ›
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="dictionary-example">
                            <div className="dictionary-example-japanese">
                                {renderExample(
                                    example,
                                    entry,
                                    word => {
                                        setQuery(word)
                                        search(1, word)
                                    }
                                )}
                            </div>

                            <div className="dictionary-example-english">
                                {example.english}
                            </div>
                        </div>
                    </div>
                )}

                <span className="dictionary-expand">
                    {expanded
                    ? 'Show less ↑'
                    : 'Show details ↓'}
                </span>
                </div>

                <div className="dictionary-badges">
                    <VocabularyBadges
                        jlptLevels={entry.jlpt_levels}
                        usefulness={entry.usefulness}
                    />

                    <div className="dictionary-flashcard-actions">
                        <button
                            className={`dictionary-flashcard-button ${isSaved ? 'saved' : ''}`}
                            title="Manage flashcard"
                            aria-label="Manage flashcard"
                            onClick={event => {
                                event.stopPropagation()
                                setActiveFlashcard(entry)
                            }}
                        >
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <rect
                                    x="7" y="3"
                                    width="13" height="16"
                                    rx="2"
                                />
                                <path d="M4 7v12a2 2 0 0 0 2 2h10" />

                                {isSaved ? (
                                    <path d="m10 11 2 2 5-5" />
                                ) : (
                                    <>
                                        <path d="M10 8h7" />
                                        <path d="M10 12h5" />
                                    </>
                                )}
                            </svg>
                        </button>

                        <button
                            className={`dictionary-star-button ${isStarred ? 'starred' : ''}`}
                            title={
                                isStarred
                                    ? 'Remove from quick-save set'
                                    : 'Add to quick-save set'
                            }
                            aria-label="Toggle quick-save membership"
                            aria-pressed={isStarred}
                            disabled={
                                !status ||
                                flashcards.busyEntry !== null
                            }
                            onClick={event => {
                                event.stopPropagation()

                                if (flashcards.quickSaveSet === null) {
                                    setActiveFlashcard(entry)
                                    return
                                }

                                flashcards.toggleMembership(
                                    entry.id,
                                    flashcards.quickSaveSet
                                )
                            }}
                        >
                            <svg
                                viewBox="0 0 24 24"
                                fill={isStarred ? 'currentColor' : 'none'}
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinejoin="round"
                            >
                                <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3-6.2 3.3L7 14.2 2 9.3l6.9-1Z" />
                            </svg>
                        </button>
                    </div>
                </div>
            </article>
            )
        })}
        </div>
    )
    }

  function renderPagination(showCount = false) {
    if (totalPages <= 1 && !showCount) return null
  
    return (
      <div className="dictionary-pagination">
        {showCount && (
          <span className="dictionary-result-count">
            {total > 0
              ? `Showing ${(page - 1) * 15 + 1}–${Math.min(page * 15, total)} of ${total.toLocaleString()} results`
              : '0 results'}
          </span>
        )}
  
        {totalPages > 1 && (
          <div className="dictionary-page-buttons">
            <button
              disabled={page === 1 || loading}
              onClick={() => search(page - 1, submittedQuery)}
            >
              ‹
            </button>
  
            {Array.from(
              { length: totalPages },
              (_, i) => i + 1
            )
              .filter(p =>
                p === 1 ||
                p === totalPages ||
                Math.abs(p - page) <= 2
              )
              .map((p, i, pages) => (
                <span key={p}>
                  {i > 0 && p - pages[i - 1] > 1 && (
                    <span className="dictionary-page-ellipsis">
                      …
                    </span>
                  )}
  
                  <button
                    className={p === page ? 'active' : ''}
                    disabled={loading}
                    onClick={() => search(p, submittedQuery)}
                  >
                    {p}
                  </button>
                </span>
              ))}
  
            <button
              disabled={page === totalPages || loading}
              onClick={() => search(page + 1, submittedQuery)}
            >
              ›
            </button>
          </div>
        )}
      </div>
    )
  }
  return (
    <main className="dictionary-page">
      <h1>Dictionary</h1>

      <form
        className="dictionary-search"
        onSubmit={event => {
          event.preventDefault()
          search()
        }}
      >
        <input
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="日本語 or English..."
        />
        <button disabled={loading}>
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {error && <p>{error}</p>}

      {searched && (
        <>
            {results.length > 0 && (
              <>
                <div className="dictionary-section-header">
                  <h2>Dictionary matches</h2>
                  {renderPagination()}
                </div>

                {renderEntries(results)}
                {renderPagination(true)}
              </>
            )}

            {results.length === 0 &&
              morphologicalMatches.length === 0 &&
              partialMatches.length === 0 && (
                <p>No matching vocabulary found.</p>
              )}
            {morphologicalMatches.length > 0 && (
              <>
                <div className="dictionary-section-header">
                  <h2>
                    {conjugationLabels.length > 0
                      ? 'Conjugated words'
                      : 'Word breakdown'}
                  </h2>
                </div>
                {conjugationLabels.length > 0 && (
                  <div className="dictionary-conjugation">
                    <div className="dictionary-conjugation-chain">
                      {conjugationSteps.map((step, index) => (
                        <div
                          className="dictionary-conjugation-step"
                          key={index}
                        >
                          {index > 0 && (
                            <div className="dictionary-conjugation-transition">
                              <span>{step.label}</span>
                              <strong>⟶</strong>
                            </div>
                          )}

                          <button
                            onClick={() => {
                              setQuery(step.form)
                              search(1, step.form)
                            }}
                          >
                            {step.form}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {renderEntries(morphologicalMatches)}
              </>
            )}
            {partialMatches.length > 0 && (
            <>
                <div className="dictionary-section-header">
                  <h2>Partial matches</h2>
                </div>
                {renderEntries(partialMatches)}
            </>
            )}

            {kanjiResults.length > 0 && (
            <>
                <div className="dictionary-section-header">
                  <h2>Kanji</h2>
                </div>

                <div className="dictionary-kanji-results">
                {kanjiResults.map(entry => (
                    <article
                    className="dictionary-kanji-entry"
                    key={entry.kanji}
                    >
                    <div className="dictionary-kanji-character">
                      <KanjiGlyph kanji={entry.kanji} />
                    </div>

                    <div className="dictionary-kanji-info">
                        <strong>{entry.meanings.join('; ')}</strong>

                        <span className="dictionary-pos">
                        {entry.stroke_count} strokes
                        </span>

                        <div className="dictionary-kanji-reading">
                          <span className="dictionary-reading-label">音読み</span>
                          <strong>{entry.onyomi.join('・') || '—'}</strong>
                        </div>

                        <div className="dictionary-kanji-reading">
                          <span className="dictionary-reading-label">訓読み</span>
                          <strong>
                            {entry.kunyomi.length === 0 ? '—' :
                              entry.kunyomi.map((reading, index) => {
                                const [stem, okurigana] = reading.split('.')

                                return (
                                  <span key={index}>
                                    {index > 0 && '・'}
                                    {stem}
                                    <span className="dictionary-okurigana">
                                      {okurigana}
                                    </span>
                                  </span>
                                )
                              })}
                          </strong>
                        </div>
                    </div>
                    </article>
                ))}
                </div>
            </>
            )}
        </>
        )}

        {flashcards.error && !activeFlashcard && (
          <div className="dictionary-flashcard-error" role="alert">
            {flashcards.error}
          </div>
        )}

        {activeFlashcard && (
          <FlashcardModal
            word={activeFlashcard.word}
            reading={activeFlashcard.primary_reading}
            status={flashcards.statuses[activeFlashcard.id]}
            groups={flashcards.groups}
            quickSaveSet={flashcards.quickSaveSet}
            busy={flashcards.busyEntry !== null}
            error={flashcards.error}
            onSave={setIds =>
              flashcards.saveMemberships(
                activeFlashcard.id,
                setIds
              )
            }
            onQuickSaveChange={flashcards.changeQuickSaveSet}
            onClose={() => setActiveFlashcard(null)}
          />
        )}
    </main>
  )
}