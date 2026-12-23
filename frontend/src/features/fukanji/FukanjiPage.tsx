import { spawnButtonBubbles } from './buttonBubbles'
import { useState, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import './FukanjiPage.css'
import { getNextTarget, getZone } from './targets'
import { getOceanColor } from './ocean'
import { useEnvironment } from './environment'
import SurfaceScene from './SurfaceScene'
import MarineLife from './MarineLife'
import FukanjiResults from './FukanjiResults'
import { DEPTH_SCALE } from './depthConfig'
import {
  DIVE_DURATION,
  TARGET_TIME_LIMIT
} from './depthConfig'
import { getRarity, isRare } from './rarity'
import type { GameMode, GuessResult } from './types'


export default function FukanjiPage() {
  const environment = useEnvironment()
  const [finished, setFinished] = useState(false)
  const [started, setStarted] = useState(false)
  const [timeLeft, setTimeLeft] = useState(TARGET_TIME_LIMIT)
  const [mode, setMode] = useState<GameMode>('original')
  const [target, setTarget] = useState('')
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
    if (started && !finished && !loading && !diving) {
      inputRef.current?.focus({ preventScroll: true })
    }
  }, [started, finished, loading, diving, target])

  const fukaCount = history.filter(
    guess => guess.rarity === 'fuka'
  ).length

  const multiplier = 1 + fukaCount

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
  
  function startDive() {
    setTarget(getNextTarget(0, '', mode))
    setTimeLeft(TARGET_TIME_LIMIT)
    setError('')
    setStarted(true)
  }

  useEffect(() => {
    if (!started || finished || loading || diving) return

    let previousTime = performance.now()

    const interval = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - previousTime
      previousTime = now

      setTimeLeft(previous =>
        Math.max(0, previous - elapsed)
      )
    }, 50)

    return () => window.clearInterval(interval)
  }, [started, finished, loading, diving, target])

  useEffect(() => {
    if (!started || finished || loading || diving) return
    if (timeLeft > 0) return

    setFinished(true)
  }, [timeLeft, started, finished, loading, diving])

  async function submitGuess(event: FormEvent) {
    event.preventDefault()

    const guess = word.trim()

    if (!started || finished || timeLeft <= 0) return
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
        const baseDepth = data.depth ?? 0
        const boostedDepth = Math.round(baseDepth * multiplier)

        const scoredGuess: GuessResult = {
          ...data,
          target,
          base_depth: baseDepth,
          multiplier,
          depth: boostedDepth
        }

        const nextDepth = totalDepth + boostedDepth
        const firstDive = atSurface

        setDiving(true)

        if (firstDive) {
          setLeavingSurface(true)
        }

        setHistory(previous => [
          scoredGuess,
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
        setTimeLeft(TARGET_TIME_LIMIT)
        setDiving(false)
        setSuspense(false)
        setResult(scoredGuess)
      }
      
    } catch {
      setError('Unable to evaluate guess.')
    } finally {
      setLoading(false)
    }
  }

  function restartDive() {
    setStarted(false)
    setTimeLeft(TARGET_TIME_LIMIT)
    setHistory([])
    setDisplayDepth(0)
    setTarget('')
    setWord('')
    setResult(null)
    setError('')
    setDiving(false)
    setSuspense(false)
    setAtSurface(true)
    setLeavingSurface(false)
    setFinished(false)
  }

  if (finished) {
    return (
      <FukanjiResults
        history={history}
        failedTarget={timeLeft <= 0 ? target : undefined}
        mode={mode}
        onRestart={restartDive}
      />
    )
  }

  return (
    <div
        className={`fukanji-page environment-${environment} ${atSurface ? 'at-surface' : ''} ${leavingSurface ? 'leaving-surface' : ''} ${diving ? 'is-diving' : ''} ${suspense ? 'is-suspense' : ''}`}
        style={{
            background: `linear-gradient(
            180deg,
            ${getOceanColor(displayDepth, environment)},
            ${getOceanColor(displayDepth + 350 * DEPTH_SCALE, environment)}
            )`,
        }}
    >
      <div className="fukanji-suspense-overlay" />
      {atSurface && <SurfaceScene environment={environment} />}
      <MarineLife depth={displayDepth} environment={environment} />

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

      {!started && (
      <div className="fukanji-mode-selector">
        <button
          type="button"
          className={mode === 'original' ? 'selected' : ''}
          disabled={started || loading || diving}
          onClick={() => {
            setMode('original')
            setTarget('')
            setResult(null)
            setWord('')
          }}
        >
          Original
        </button>

        <button
          type="button"
          className={mode === 'jlpt' ? 'selected' : ''}
          disabled={started || loading || diving}
          onClick={() => {
            setMode('jlpt')
            setTarget('')
            setResult(null)
            setWord('')
          }}
        >
          JLPT
        </button>
      </div>

      )}

      <div className="fukanji-depth">
        {displayDepth} m
      </div>
      {fukaCount > 0 && (
        <div className="fukanji-depth-multiplier">
          ×{multiplier.toFixed(1)}
        </div>
      )}

      <div className="fukanji-zone">
        {getZone(displayDepth).name}
      </div>
      <div className="fukanji-ocean">
        <div className={`fukanji-shark ${diving ? 'diving' : ''}`}>
            <div className="fukanji-shark-sprite" />
        </div>
      </div>
      {!started ? (
        <button
          type="button"
          className="fukanji-start-dive"
          onPointerEnter={event => {
            if (event.pointerType === 'mouse') {
              spawnButtonBubbles(event.currentTarget, 'hover')
            }
          }}
          onClick={event => {
            spawnButtonBubbles(event.currentTarget, 'press')
            startDive()
          }}
        >
          DIVE
        </button>
      ) : (
        <>
      <div className="fukanji-target">
        {target}
      </div>

      <div
        className={`fukanji-timer ${timeLeft <= 5000 ? 'urgent' : ''}`}
      >
        <div className="fukanji-timer-label">
          {Math.ceil(timeLeft / 1000)}s
        </div>
        <div className="fukanji-timer-track">
          <div
            className="fukanji-timer-fill"
            style={{
              width: `${timeLeft / TARGET_TIME_LIMIT * 100}%`
            }}
          />
        </div>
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

              <h2
                className={result.fuka ? 'fukanji-fuka' : ''}
                data-rarity={result.rarity}
              >
                {getRarity(result.rarity)}
                {result.fuka ? '！！' : ''}
              </h2>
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

        </>
      )}


    </div>
  )
}