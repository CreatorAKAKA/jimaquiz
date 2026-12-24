import { spawnButtonBubbles } from './buttonBubbles'
import { useState } from 'react'
import { getRarity } from './rarity'
import type { Rarity } from './rarity'
import type { GameMode, GuessResult } from './types'

type Alternative = {
  word: string
  depth: number
  jlpt_level: string | null
  entry_id: number
}

type Groups = Record<Rarity, {
  total: number
  words: Alternative[]
}>

const RARITIES: Rarity[] = [
  'fuka', 'fugu', 'iruka', 'shake', 'maguro'
]

const DEFAULT_LIMIT = 10

function dictionaryUrl(word: string, entryId?: number) {
  const params = new URLSearchParams({ q: word })

  if (entryId !== undefined) {
    params.set('entry_id', String(entryId))
  }

  return `/dictionary?${params}`
}

export default function VocabularyDiscovery({
  guess,
  mode,
}: {
  guess: GuessResult
  mode: GameMode
}) {
  const [open, setOpen] = useState(false)
  const [groups, setGroups] = useState<Groups | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)

  async function fetchGroups(limit: number): Promise<Groups> {
    const params = new URLSearchParams({
      exclude: guess.word ?? '',
      mode,
      limit: String(limit),
    })

    const response = await fetch(
      `http://localhost:8000/api/fukanji/alternatives/${encodeURIComponent(guess.target ?? '')}?${params}`
    )

    if (!response.ok) throw new Error('Request failed')

    const data = await response.json()
    return data.alternatives
  }

  async function toggle() {
    setOpen(!open)

    if (open || groups || loading) return

    setLoading(true)
    setError(false)

    try {
      setGroups(await fetchGroups(DEFAULT_LIMIT))
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }


  return (
    <div
      className="fukanji-discovery"
      onPointerOver={event => {
        if (event.pointerType !== 'mouse') return
        if (!(event.target instanceof Element)) return

        const element = event.target.closest<HTMLElement>(
          'a, button'
        )

        if (!element || element.matches(':disabled')) return

        const previous = event.relatedTarget instanceof Element
          ? event.relatedTarget.closest(
              'a, button'
            )
          : null

        if (previous === element) return

        spawnButtonBubbles(element, 'hover')
      }}
      onClickCapture={event => {
        if (!(event.target instanceof Element)) return

        const element = event.target.closest<HTMLElement>(
          'a, button'
        )

        if (!element || element.matches(':disabled')) return

        spawnButtonBubbles(element, 'press')
      }}
    >
      <div
        className="fukanji-results-row"
        data-rarity={guess.valid ? guess.rarity : "failed"}
        data-expanded={open}
        onClick={toggle}
      >
        <button
          type="button"
          className="fukanji-row-chevron"
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} recommendations for ${guess.word ?? guess.target}`}
          onClick={event => {
            event.stopPropagation()
            toggle()
          }}
        >
          {open ? '⌄' : '›'}
        </button>

        <span>{guess.target}</span>

        {guess.valid ? (
          <a
            className="fukanji-submitted-word"
            href={dictionaryUrl(
              guess.word ?? '',
              guess.scoring_entry_id
            )}
            target="_blank"
            rel="noopener noreferrer"
            onClick={event => event.stopPropagation()}
          >
            <strong>{guess.word}</strong>
          </a>
        ) : (
          <strong>—</strong>
        )}

        <span>{guess.jlpt_level ?? '—'}</span>
        <span>{guess.valid ? getRarity(guess.rarity) : 'Time out'}</span>
        <span>{(guess.depth ?? 0).toLocaleString()} m</span>
      </div>

      {open && (
        <div className="fukanji-discovery-content">
          {loading && <p>Discovering vocabulary...</p>}
          {error && <p>Unable to load. Close and reopen to retry.</p>}

          {groups && RARITIES.map(rarity => {
            const group = groups[rarity]
            const words = group.words

            const label = `${group.total} ${guess.valid ? "other " : ""}possible ${
              group.total === 1 ? 'answer' : 'answers'
            }`

            return (
              <div
                key={rarity}
                className="fukanji-discovery-group"
                data-rarity={rarity}
              >
                <div className="fukanji-discovery-heading">
                  <strong>{getRarity(rarity)}</strong>

                  <small>
                    {group.total > words.length
                      ? `Showing ${words.length} of ${label}`
                      : label}
                  </small>
                </div>

                <div className="fukanji-discovery-words">
                  {words.map(word => (
                    <a
                      key={word.word}
                      className="fukanji-discovery-word"
                      href={dictionaryUrl(word.word, word.entry_id)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <strong>{word.word}</strong>
                      <small>
                        {word.jlpt_level && `${word.jlpt_level} · `}
                        {word.depth} m
                      </small>
                    </a>
                  ))}

                  {group.total === 0 && (
                    <small>No other answers</small>
                  )}
                </div>


              </div>
            )
          })}

        </div>
      )}
    </div>
  )
}
