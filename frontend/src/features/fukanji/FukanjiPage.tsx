import { useState, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import './FukanjiPage.css'
import { getNextTarget, getZone } from './targets'
import { getOceanColor } from './ocean'
import SurfaceScene from './SurfaceScene'
import MarineLife from './MarineLife'

type GuessResult = {
  valid: boolean
  reason?: string
  word?: string
  depth?: number
  frequency?: number | null
  frequency_source?: string
  rarity_percentile?: number | null
  fuka?: boolean
}

export default function FukanjiPage() {
  const [target, setTarget] = useState(
    () => getNextTarget(0)
  )
  const [word, setWord] = useState('')
  const [result, setResult] = useState<GuessResult | null>(null)
  const [history, setHistory] = useState<GuessResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [displayDepth, setDisplayDepth] = useState(0)
  const [diving, setDiving] = useState(false)
  const [particles] = useState(() =>
    Array.from({ length: 320 }, (_, index) => ({
      id: index,
      left: ((index % 20) + Math.random()) / 20 * 100,
      top: (Math.floor(index / 20) + Math.random()) / 16 * 100,
      visible: Math.random() < 0.55,
      size: 1 + Math.random() * 2,
      opacity: 0.25 + Math.random() * 0.4,
      duration: 30 + Math.random() * 60,
      delay: -Math.random() * 90,
    })).filter(particle => particle.visible)
  )
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  const totalDepth = history.reduce(
    (total, guess) => total + (guess.depth ?? 0),
    0
  )

  useEffect(() => {
    if (displayDepth === totalDepth) return

    const startDepth = displayDepth
    const startTime = performance.now()
    const duration = 1200

    let frameId: number

    function animate(now: number) {
      const progress = Math.min(
        (now - startTime) / duration,
        1
      )

      const eased = 1 - Math.pow(1 - progress, 3)

      setDisplayDepth(
        Math.round(
          startDepth + (totalDepth - startDepth) * eased
        )
      )

      if (progress < 1) {
        frameId = requestAnimationFrame(animate)
      }
    }

    frameId = requestAnimationFrame(animate)

    return () => cancelAnimationFrame(frameId)
  }, [totalDepth])
  
  async function submitGuess(event: FormEvent) {
    event.preventDefault()

    const guess = word.trim()

    if (!guess || loading || diving) return

    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        'http://127.0.0.1:8000/api/fukanji/guess',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            target,
            word: guess
          })
        }
      )

      if (!response.ok) {
        throw new Error('Request failed')
      }

      const data: GuessResult = await response.json()

      setResult(data)

      if (data.valid) {
        const nextDepth = totalDepth + (data.depth ?? 0)

        setDiving(true)
        setHistory(previous => [data, ...previous])
        setWord('')

        await new Promise(resolve =>
          setTimeout(resolve, 1200)
        )

        setTarget(getNextTarget(nextDepth, target))
        setDiving(false)
      }
      
    } catch {
      setError('Unable to evaluate guess.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
        className="fukanji-page"
        style={{
            background: `linear-gradient(
            180deg,
            ${getOceanColor(displayDepth)},
            ${getOceanColor(displayDepth + 350)}
            )`,
        }}
    >
      {totalDepth === 0 && <SurfaceScene />}
      <MarineLife />

      <div
        className="fukanji-water-particles"
        style={{
          transform: `translateY(${-displayDepth * 2 % 163}px)`,
        }}
      >
        {particles.map(particle => (
          <span
            key={particle.id}
            style={{
              left: `${particle.left}%`,
              top: `${particle.top}%`,
              width: particle.size,
              height: particle.size,
              opacity: particle.opacity,
              animationDuration: `${particle.duration}s`,
              animationDelay: `${particle.delay}s`,
            }}
          />
        ))}
      </div>

      <h1>FUKANJI</h1>

      <div className="fukanji-depth">
        {displayDepth} m
      </div>
      <div className="fukanji-zone">
        {getZone(totalDepth).name}
      </div>
      <div className="fukanji-ocean">
        <div className={`fukanji-shark ${diving ? 'diving' : ''}`}>
            <div className="fukanji-shark-sprite" />
        </div>
      </div>
      <div className="fukanji-target">
        {target}
      </div>

      <form
        className="fukanji-input"
        onSubmit={submitGuess}
      >
        <input
          value={word}
          onChange={event => setWord(event.target.value)}
          placeholder="潜ってみよう..."
          ref={inputRef}
        />

        <button disabled={loading || diving}>
          DIVE
        </button>
      </form>

      {error && <p>{error}</p>}

      {result && (
        <div className="fukanji-result">
          {result.valid ? (
            <>
              <h2>{result.word}</h2>
              <p>{result.depth} m</p>

              {result.fuka && (
                <h2 className="fukanji-fuka">
                  FUKA!!
                </h2>
              )}
            </>
          ) : (
            <p>
              {result.reason === 'missing_target'
                ? `Your answer must contain ${target}`
                : 'Word not found'}
            </p>
          )}
        </div>
      )}

      <div className="fukanji-history">
        {history.map((guess, index) => (
          <div
            key={index}
            className="fukanji-history-row"
          >
            <span>{guess.word}</span>
            <span>{guess.fuka ? 'FUKA!' : ''}</span>
            <span>{guess.depth} m</span>
          </div>
        ))}
      </div>
    </div>
  )
}