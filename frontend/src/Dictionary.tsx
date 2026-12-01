import { useState } from 'react'
import './Dictionary.css'
import { toHiragana, isKana } from 'wanakana'

type DictionarySense = {
  meanings: string[]
  parts_of_speech: string[]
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

export default function Dictionary() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DictionaryEntry[]>([])
  const [partialMatches, setPartialMatches] = useState<DictionaryEntry[]>([])
  const [kanjiResults, setKanjiResults] = useState<KanjiEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')
  const [expandedEntries, setExpandedEntries] = useState<number[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [morphologicalMatches, setMorphologicalMatches] = useState<DictionaryEntry[]>([])
  const [conjugationLabels, setConjugationLabels] = useState<string[]>([])
  const [conjugationSteps, setConjugationSteps] = useState<ConjugationStep[]>([])

  function toggleEntry(id: number) {
    setExpandedEntries(previous =>
        previous.includes(id)
        ? previous.filter(value => value !== id)
        : [...previous, id]
    )
  }

  async function search(
    requestedPage = 1,
    text = query.trim()
  ) {
    if (!text || loading) return
  
    setLoading(true)
    setError('')
    setExpandedEntries([])
  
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
  
      if (isRomaji) {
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
  
    } catch {
      setError('Unable to search dictionary.')
    } finally {
      setLoading(false)
    }
  }

  function renderEntries(entries: DictionaryEntry[]) {
    return (
        <div className="dictionary-results">
        {entries.map(entry => {
            const expanded = expandedEntries.includes(entry.id)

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

                {expanded && entry.reading_details.map(detail => (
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
                    <div className="dictionary-sense" key={index}>
                    <span className="dictionary-pos">
                        {sense.parts_of_speech.join(' · ')}
                    </span>
                    <div>
                        {index + 1}. {sense.meanings.join('; ')}
                    </div>
                    </div>
                ))}

                <span className="dictionary-expand">
                    {expanded
                    ? 'Show less ↑'
                    : 'Show details ↓'}
                </span>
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
                  <h2>Vocabulary</h2>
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
                <h2>
                  {conjugationLabels.length > 0
                    ? 'Conjugated words'
                    : 'Word breakdown'}
                </h2>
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
                <h2>Partial matches</h2>
                {renderEntries(partialMatches)}
            </>
            )}

            {kanjiResults.length > 0 && (
            <>
                <h2>Kanji</h2>

                <div className="dictionary-kanji-results">
                {kanjiResults.map(entry => (
                    <article
                    className="dictionary-kanji-entry"
                    key={entry.kanji}
                    >
                    <div className="dictionary-kanji-character">
                        {entry.kanji}
                    </div>

                    <div className="dictionary-kanji-info">
                        <strong>{entry.meanings.join('; ')}</strong>

                        <span className="dictionary-pos">
                        {entry.stroke_count} strokes
                        </span>

                        <div>音読み　{entry.onyomi.join('・')}</div>
                        <div>訓読み　{entry.kunyomi.join('・')}</div>
                    </div>
                    </article>
                ))}
                </div>
            </>
            )}
        </>
        )}
    </main>
  )
}