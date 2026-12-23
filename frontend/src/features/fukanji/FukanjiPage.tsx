import { useState, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import './FukanjiPage.css'
import { getNextTarget, getZone } from './targets'
import { getOceanColor } from './ocean'
import SurfaceScene from './SurfaceScene'
import MarineLife from './MarineLife'
import { DEPTH_SCALE } from './depthConfig'
import { DIVE_DURATION } from './depthConfig'
import { getRarity, isRare } from './rarity'
import type { Rarity } from './rarity'


type GameMode = 'original' | 'jlpt'

type GuessResult = {
  mode?: GameMode
  jlpt_level?: string | null
  rarity_source?: 'corpus' | 'jlpt'
  valid: boolean
  reason?: string
  word?: string
  depth?: number
  frequency?: number | null
  frequency_source?: string
  rarity_percentile?: number | null
  rarity?: Rarity
  fuka?: boolean
  target?: string
}

export default function FukanjiPage() {
  const [mode, setMode] = useState<GameMode>('original')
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
  const [suspense, setSuspense] = useState(false)
  const [atSurface, setAtSurface] = useState(true)
  const [leavingSurface, setLeavingSurface] = useState(false)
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
    const duration = DIVE_DURATION
    

    let frameId: number

    function animate(now: number) {
      const progress = Math.min(
        (now - startTime) / duration,
        1
      )

      let eased: number

      if (progress < 1 / 3) {
        // Rapid acceleration: 0–70%
        const t = progress * 3
        eased = 0.7 * t ** 2
      } else if (progress < 2 / 3) {
        // Braking: 70–95%
        const t = (progress - 1 / 3) * 3
        eased = 0.7 + 0.25 * (1 - (1 - t) ** 2)
      } else {
        // Slow final approach: 95–100%
        const t = (progress - 2 / 3) * 3
        eased = 0.95 + 0.05 * (1 - (1 - t) ** 2)
      }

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
            word: guess,
            mode
          })
        }
      )

      if (!response.ok) {
        throw new Error('Request failed')
      }

      const data: GuessResult = await response.json()

      if (!data.valid) setResult(data)

      if (data.valid) {
        setResult(null)

        if (isRare(data.rarity)) {
          setSuspense(true)

          await new Promise(resolve =>
            setTimeout(resolve, 400)
          )
        }
        const nextDepth = totalDepth + (data.depth ?? 0)
        const firstDive = atSurface

        setDiving(true)

        if (firstDive) {
          setLeavingSurface(true)
        }

        setHistory(previous => [
          { ...data, target },
          ...previous
        ])
        setWord('')

        await new Promise(resolve =>
          setTimeout(resolve, DIVE_DURATION)
        )

        if (firstDive) {
          setAtSurface(false)
          setLeavingSurface(false)
        }

        setTarget(getNextTarget(nextDepth, target, mode))
        setDiving(false)
        setSuspense(false)
        setResult(data)
      }
      
    } catch {
      setError('Unable to evaluate guess.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
        className={`fukanji-page ${atSurface ? 'at-surface' : ''} ${leavingSurface ? 'leaving-surface' : ''} ${diving ? 'is-diving' : ''} ${suspense ? 'is-suspense' : ''}`}
        style={{
            background: `linear-gradient(
            180deg,
            ${getOceanColor(displayDepth)},
            ${getOceanColor(displayDepth + 350 * DEPTH_SCALE)}
            )`,
        }}
    >
      <div className="fukanji-suspense-overlay" />
      {atSurface && <SurfaceScene />}
      <MarineLife depth={displayDepth} />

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

      <div className="fukanji-mode-selector">
        <button
          type="button"
          className={mode === 'original' ? 'selected' : ''}
          disabled={loading || diving || history.length > 0}
          onClick={() => {
            setMode('original')
            setTarget(getNextTarget(0, target, 'original'))
            setResult(null)
            setWord('')
          }}
        >
          Original
        </button>

        <button
          type="button"
          className={mode === 'jlpt' ? 'selected' : ''}
          disabled={loading || diving || history.length > 0}
          onClick={() => {
            setMode('jlpt')
            setTarget(getNextTarget(0, target, 'jlpt'))
            setResult(null)
            setWord('')
          }}
        >
          JLPT
        </button>
      </div>

      <div className="fukanji-depth">
        {displayDepth} m
      </div>
      <div className="fukanji-zone">
        {getZone(displayDepth).name}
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

              {mode === 'jlpt' && result.jlpt_level && (
                <span className="fukanji-jlpt-badge">
                  {result.jlpt_level}
                </span>
              )}
              <p>{result.depth} m</p>

              {result.fuka && (
                <h2 className="fukanji-fuka">
                  鱶！！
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
        {history.slice(diving ? 1 : 0).map((guess, index) => (
          <div
            key={index}
            className="fukanji-history-row"
          >
            <span>{guess.target}</span>
            <span>{guess.word}</span>
            <span>{getRarity(guess.rarity)}</span>
            <span>{guess.depth} m</span>
          </div>
        ))}
      </div>
    </div>
  )
}