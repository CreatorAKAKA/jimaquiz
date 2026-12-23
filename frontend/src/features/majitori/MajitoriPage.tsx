import { useState, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import './MajitoriPage.css'

const API = 'http://127.0.0.1:8000/api/majitori'

type Move = {
  entry_id: number
  word: string
  reading: string
  route: 'kana' | 'kanji'
  character: string
}

type HistoryMove = Move & {
  player: number
}

type SurvivingAnswer = {
  entry_id: number
  word: string
  reading: string
  connections: string[]
  frequency: number | null
}

type Match = {
  escape_history: number[] | null
  surviving_answers: {
    total: number
    answers: SurvivingAnswer[]
  } | null
  match_id: string
  starting_word: string
  starting_reading: string
  current_word: string
  current_reading: string
  banned_kanji: string[]
  pending_kanji: string | null
  player_attack: number
  cpu_attack: number
  available_kanji: string[]
  last_kana: string
  history: HistoryMove[]
  remaining_ms: number
  switch_bonus: boolean
  turn_seconds: number
  last_player_route: 'kana' | 'kanji' | null
  winner: 'player' | 'cpu' | null
  reason: string | null
}

type GuessResponse = {
  status: 'accepted' | 'invalid' | 'choose' | 'finished'
  state: Match
  options?: Move[]
  reason?: string
}

export default function MajitoriPage() {
  const [match, setMatch] = useState<Match | null>(null)
  const [word, setWord] = useState('')
  const [escapePage, setEscapePage] = useState(0)
  const escapePageSize = 28
  const escapePageCount = Math.max(
    1,
    Math.ceil(
      (match?.surviving_answers?.answers.length ?? 0)
      / escapePageSize
    )
  )

  const [selectedKanji, setSelectedKanji] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState(15000)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const deadline = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  const requestPending = useRef(false)

  function applyState(state: Match) {
    deadline.current = performance.now() + state.remaining_ms
    setTimeLeft(state.remaining_ms)
    setMatch(state)
  }

  async function startGame() {
    setEscapePage(0)

    if (requestPending.current) return
    requestPending.current = true
    setBusy(true)
    setError('')
    setWord('')
    setSelectedKanji(null)

    try {
      const response = await fetch(`${API}/start`, {
        method: 'POST',
      })

      if (!response.ok) throw new Error()

      applyState(await response.json())
    } catch {
      setError('Could not start match.')
    } finally {
      requestPending.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!match || match.winner) return

    const interval = window.setInterval(() => {
      setTimeLeft(
        Math.max(0, deadline.current - performance.now())
      )
    }, 30)

    return () => window.clearInterval(interval)
  }, [match])

  useEffect(() => {
    if (!match || match.winner || timeLeft > 0 || busy) return

    let cancelled = false

    fetch(`${API}/state/${match.match_id}`)
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(state => {
        if (!cancelled) applyState(state)
      })
      .catch(() => {
        if (!cancelled) setError('Could not synchronize timer.')
      })

    return () => { cancelled = true }
  }, [match, timeLeft, busy])

  useEffect(() => {
    if (match && !match.winner && !busy) {
      inputRef.current?.focus()
    }
  }, [match, busy])

  async function submitGuess() {
    if (
      !match ||
      match.winner ||
      requestPending.current ||
      timeLeft <= 0 ||
      !word.trim()
    ) return

    requestPending.current = true
    setBusy(true)
    setError('')

    try {
      const response = await fetch(`${API}/guess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          match_id: match.match_id,
          word: word.trim(),
          ...(selectedKanji ? {
            route: 'kanji',
            character: selectedKanji,
          } : {}),
        }),
      })

      if (!response.ok) throw new Error()

      const data: GuessResponse = await response.json()

      applyState(data.state)

      if (data.status === 'invalid') {
        setError(data.reason ?? 'Invalid word')
      } else {
        setSelectedKanji(null)
        setWord('')
      }
    } catch {
      setError('Could not submit guess.')
    } finally {
      requestPending.current = false
      setBusy(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()

    if (!composing.current) {
      void submitGuess()
    }
  }

  return (
    <main className="majitori-page">
      <header className="mj-header">
        <h1>マジとり</h1>
        <span>PLAYER VS CPU</span>
      </header>

      {!match ? (
        <section className="mj-panel mj-start">
          <h2>魔字取り</h2>
          <p>Connect words through shared kanji.</p>
          <button onClick={startGame} disabled={busy}>
            {busy ? 'Loading...' : '対戦開始'}
          </button>
        </section>
      ) : (
        <div className="mj-layout">
          <div className="mj-main-column">
          <section className="mj-panel">
            <div className="mj-label">BANNED KANJI</div>

            <div className="mj-bank">
              {match.banned_kanji.length === 0 && !match.pending_kanji && (
                <span className="mj-muted">None yet</span>
              )}

              {match.pending_kanji && (
                <span
                  className="mj-pending"
                  title="Banned after the next answer"
                >
                  {match.pending_kanji}
                </span>
              )}

              {match.banned_kanji.map(kanji => (
                <span className="mj-banned" key={kanji}>
                  {kanji}
                </span>
              ))}
            </div>
          </section>

          <section className="mj-panel mj-arena">
            <div className="mj-label">
              {match.history.length ? 'CPU' : 'STARTING WORD'}
            </div>

            <div className="mj-reading">
              {match.current_reading}
            </div>

            <div className="mj-word">
              {Array.from(match.current_word).map((char, i) => (
                <span
                  key={i}
                  onClick={() => {
                    if (
                      !match.winner &&
                      !busy &&
                      timeLeft > 0 &&
                      match.available_kanji.includes(char)
                    ) {
                      setSelectedKanji(previous =>
                        previous === char ? null : char
                      )
                      inputRef.current?.focus()
                    }
                  }}
                  className={
                    match.available_kanji.includes(char)
                      ? `mj-available ${selectedKanji === char ? 'mj-selected-kanji' : ''}`
                      : match.banned_kanji.includes(char)
                        ? 'mj-unavailable'
                        : ''
                  }
                >
                  {char}
                </span>
              ))}
            </div>

            <div className="mj-routes">
              

              <span className="mj-kanji-route">
                魔字取り：
                {match.available_kanji.join('・') || '不可'}
              </span>
            </div>

            {!match.winner && (
              <div className="mj-combo-effects">
                {match.player_attack > 0 && (
                  <span className="mj-attack">
                    漢字コンボ CPU −{match.player_attack}秒
                  </span>
                )}

                {match.cpu_attack > 0 && (
                  <span className="mj-damage">
                    漢字コンボ YOU −{match.cpu_attack}秒
                  </span>
                )}
              </div>
            )}

            {match.switch_bonus && !match.winner && (
              <div className="mj-switch-bonus">
                切替ボーナス +5秒
              </div>
            )}

            <div className={
              `mj-timer ${timeLeft <= 3000 ? 'mj-urgent' : ''}`
            }>
              {(timeLeft / 1000).toFixed(2)}
            </div>

            <div className="mj-timer-track">
              <div
                className={
                  `mj-timer-fill ${timeLeft <= 3000 ? 'mj-danger' : ''}`
                }
                style={{
                  width: `${Math.min(100, timeLeft / (match.turn_seconds * 10))}%`,
                }}
              />
            </div>

            {match.winner ? (
              <div className="mj-result">
                <h2>
                  {match.winner === 'player' ? '勝利！' : '敗北！'}
                </h2>

                <button onClick={startGame} disabled={busy}>
                  もう一度
                </button>
              </div>
            ) : (
              <form className="mj-form" onSubmit={handleSubmit}>
                <input
                  ref={inputRef}
                  value={word}
                  placeholder="単語を入力..."
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy || timeLeft <= 0}
                  onCompositionStart={() => {
                    composing.current = true
                  }}
                  onCompositionEnd={() => {
                    composing.current = false
                  }}
                  onKeyDown={event => {
                    if (
                      event.key === 'Enter' &&
                      (event.nativeEvent.isComposing || composing.current)
                    ) {
                      event.preventDefault()
                    }
                  }}
                  onChange={event => {
                    setWord(event.target.value)
                  }}
                />

                <button
                  type="submit"
                  disabled={busy || timeLeft <= 0}
                >
                  回答
                </button>
              </form>
            )}

          </section>

          </div>
          <div className="mj-side-column">
          <section className="mj-panel">


            {match.winner && match.surviving_answers && (
              <div className="mj-survival">
                <h2>逃げ道：{match.surviving_answers.total}</h2>

                <div className="mj-survival-grid">
                  {match.surviving_answers.answers
                    .slice(
                      escapePage * escapePageSize,
                      (escapePage + 1) * escapePageSize
                    )
                    .map(answer => (
                      <a
                        className="mj-survival-answer"
                        key={`${answer.entry_id}-${answer.word}-${answer.reading}`}
                        href={`/dictionary?q=${encodeURIComponent(answer.word)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <strong>{answer.word}</strong>
                        <small>{answer.reading}</small>
                      </a>
                    ))}
                </div>

                {escapePageCount > 1 && (
                  <div className="mj-survival-pagination">
                    <button
                      disabled={escapePage === 0}
                      onClick={() => setEscapePage(p => p - 1)}
                    >
                      〈 前へ
                    </button>

                    <span>
                      {escapePage + 1} / {escapePageCount}
                    </span>

                    <button
                      disabled={escapePage >= escapePageCount - 1}
                      onClick={() => setEscapePage(p => p + 1)}
                    >
                      次へ 〉
                    </button>
                  </div>
                )}
              </div>
            )}

          </section>
          </div>

          <section className="mj-panel mj-trail-panel">
            <div className="mj-label">
              MATCH BREAKDOWN · {match.history.length + 1} moves
            </div>
            <div className="mj-trail">
              {[
                {
                  word: match.starting_word,
                  reading: match.starting_reading,
                  player: -1,
                },
                ...match.history,
              ].map((move, i, moves) => {
                const row = Math.floor(i / 5)
                const position = i % 5
                const column = row % 2 === 0
                  ? position + 1
                  : 5 - position

                const count = match.winner
                  ? match.escape_history?.[i]
                  : undefined

                const direction = i === moves.length - 1
                  ? 'end'
                  : position === 4
                    ? 'down'
                    : row % 2 === 0
                      ? 'right'
                      : 'left'

                return (
                  <div
                    key={i}
                    className={`mj-trail-cell mj-trail-${direction}`}
                    style={{
                      gridRow: row + 1,
                      gridColumn: column,
                    }}
                  >
                    <a
                      className={[
                        'mj-trail-node',
                        move.player === -1
                          ? 'mj-trail-start'
                          : move.player === 0
                            ? 'mj-trail-you'
                            : 'mj-trail-cpu',
                        count !== undefined && count < 10
                          ? 'mj-trail-danger'
                          : count !== undefined && count < 100
                            ? 'mj-trail-strong'
                            : '',
                      ].join(' ')}
                      href={`/dictionary?q=${encodeURIComponent(move.word)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={move.reading}
                    >

                      <strong>{move.word}</strong>
                      

                      {count !== undefined && (
                        <span className="mj-trail-count">
                          逃げ道：{count}
                        </span>
                      )}
                    </a>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      )}

      {error && <p className="mj-error">{error}</p>}
    </main>
  )
}
