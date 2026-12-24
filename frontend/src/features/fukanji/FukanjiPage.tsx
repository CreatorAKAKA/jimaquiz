import { spawnRarityImpact } from './rarityImpact'
import { spawnRarityPulse } from './rarityPulse'
import { getMultiplierState } from './multiplier'
import { getDiveSpeed } from './depthConfig'
import { spawnButtonBubbles } from './buttonBubbles'
import { useState, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import './FukanjiPage.css'
import { getNextTarget, getZone } from './targets'
import { getOceanColor } from './ocean'
import { useEnvironment } from './environment'
import type { EnvironmentPreference } from './environment'
import SurfaceScene from './SurfaceScene'
import MarineLife from './MarineLife'
import FukanjiResults from './FukanjiResults'
import { loadDiveRecords, completeDive } from './records'
import { spawnChompParticles } from './chompParticles'
import type { RejectedGuess } from './types'
import type { DiveRecords } from './records'
import { DEPTH_SCALE } from './depthConfig'
import {
  DIVE_DURATION,
  CHOMP_TIME,
  getDiveDuration,
  TARGET_TIME_LIMIT,
  getTargetTimeLimit
} from './depthConfig'
import { isRare } from './rarity'
import type { GameMode, GuessResult } from './types'


export default function FukanjiPage() {
  const [environmentPreference, setEnvironmentPreference] =
    useState<EnvironmentPreference>(() => {
      const saved = localStorage.getItem('fukanji-environment')
      return saved === 'day' || saved === 'night'
        ? saved
        : 'auto'
    })

  const environment = useEnvironment(environmentPreference)

  useEffect(() => {
    localStorage.setItem(
      'fukanji-environment',
      environmentPreference
    )
  }, [environmentPreference])
  const [finished, setFinished] = useState(false)
  const [records, setRecords] = useState<DiveRecords>({
    original: null,
    jlpt: null,
  })
  const [newRecord, setNewRecord] = useState(false)
  const [recordSaving, setRecordSaving] = useState(false)
  const [recordError, setRecordError] = useState(false)
  const [xpRewards, setXpRewards] = useState<{
    total_xp: number
    depth_xp: number
    kanji_xp: Record<string, number>
    first_use_count: number
  } | null>(null)

  const completionSubmitted = useRef(false)
  const diveId = useRef('')
  const rejectedGuesses = useRef<RejectedGuess[]>([])
  const [started, setStarted] = useState(false)
  const [timeLeft, setTimeLeft] = useState(TARGET_TIME_LIMIT)
  const [targetTimeLimit, setTargetTimeLimit] =
    useState(TARGET_TIME_LIMIT)
  const [mode, setMode] = useState<GameMode>(() =>
    localStorage.getItem('fukanji-mode') === 'jlpt'
      ? 'jlpt'
      : 'original'
  )

  useEffect(() => {
    localStorage.setItem('fukanji-mode', mode)
  }, [mode])
  const [target, setTarget] = useState('')
  const encounteredTargets = useRef(new Set<string>())
  const [word, setWord] = useState('')
  const [result, setResult] = useState<GuessResult | null>(null)
  const [history, setHistory] = useState<GuessResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [displayDepth, setDisplayDepth] = useState(0)
  const [visualTravel, setVisualTravel] = useState(0)

  const [diving, setDiving] = useState(false)
  const [diveDuration, setDiveDuration] = useState(DIVE_DURATION)
  const [diveSpeed, setDiveSpeed] = useState(3)
  const diveRarity = useRef<string | null>(null)
  const [goldAwakened, setGoldAwakened] = useState(false)



  const [atSurface, setAtSurface] = useState(true)

  useEffect(() => {
    if (diving) return

    const shark = document.querySelector<HTMLElement>(
      '.fukanji-shark'
    )

    if (!shark) return

    if (atSurface) {
      shark.style.setProperty('--swim-x', '0px')
      shark.style.setProperty('--swim-y', '0px')
      shark.style.setProperty('--swim-angle', '0deg')
      return
    }

    let timeout: number

    function wander() {
      if (!shark) return

      const x = Math.random() * 16 - 8
      const y = Math.random() * 10 - 5
      const rotation = Math.random() * 6 - 3
      const duration = 3000 + Math.random() * 2000

      shark.style.setProperty('--swim-x', `${x}px`)
      shark.style.setProperty('--swim-y', `${y}px`)
      shark.style.setProperty('--swim-angle', `${rotation}deg`)
      shark.style.setProperty('--swim-duration', `${duration}ms`)

      timeout = window.setTimeout(wander, duration)
    }

    wander()

    return () => window.clearTimeout(timeout)
  }, [diving, finished, atSurface])

  const [eating, setEating] = useState(false)
  const [consumedWord, setConsumedWord] = useState('')

  const [suspense, setSuspense] = useState(false)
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

  useEffect(() => {
    loadDiveRecords()
      .then(setRecords)
      .catch(() => setRecordError(true))
  }, [])

  useEffect(() => {
    if (!finished || completionSubmitted.current) return

    completionSubmitted.current = true
    setRecordSaving(true)
    setRecordError(false)

    completeDive(
      diveId.current,
      mode,
      history,
      timeLeft <= 0 ? target : undefined,
      rejectedGuesses.current
    )
      .then(data => {
        setRecords(previous => ({
          ...previous,
          [mode]: data.record,
        }))
        setNewRecord(data.new_record)
        setXpRewards(data)
        window.dispatchEvent(
          new Event('fukanji:dive-completed')
        )
      })
      .catch(() => setRecordError(true))
      .finally(() => setRecordSaving(false))
  }, [finished, mode, history, timeLeft, target])

  const fukaCount = history.filter(
    guess => guess.rarity === 'fuka'
  ).length

  const { multiplier, nonFukaCount } = getMultiplierState(history)

  const previousMultiplier =
    getMultiplierState(history.slice(1)).multiplier

  const multiplierDecayed = multiplier < previousMultiplier

  useEffect(() => {
    if (multiplier === 1) {
      setGoldAwakened(false)
    }
  }, [multiplier])

  const totalDepth = history.reduce(
    (total, guess) => total + (guess.depth ?? 0),
    0
  )

  useEffect(() => {
    if (displayDepth === totalDepth) return

    const startDepth = displayDepth
    const startTravel = visualTravel
    const startTime = performance.now()

    const chompTime = CHOMP_TIME
    const travelDuration = diveDuration - chompTime
    const earnedDepth = totalDepth - startDepth

    const travelDistance = travelDuration * diveSpeed

    let frameId: number
    let awakeningTriggered = false
    let impactStage = 0
    let rarityPulseTriggered = false
    const awakeningLevel = Math.min(5, Math.max(1, fukaCount))


    function animate(now: number) {
      const elapsed = now - startTime

      const progress = Math.max(
        0,
        Math.min((elapsed - chompTime) / travelDuration, 1)
      )

      // Bell-shaped velocity curve.
      // Smooth acceleration, peak speed, smooth deceleration.
      const eased =
        progress - Math.sin(2 * Math.PI * progress) / (2 * Math.PI)

      setDisplayDepth(
        Math.round(startDepth + earnedDepth * eased)
      )

      const cameraTravel = travelDistance * eased

      setVisualTravel(startTravel + cameraTravel)

      // Cinematic rarity suspense.
      const scene = document.querySelector<HTMLElement>(
        '.fukanji-page'
      )

      if (scene) {
        const rarity = diveRarity.current

        const intensity =
          rarity === 'fuka' ? 12 + awakeningLevel * 2 :
          rarity === 'fugu' ? 8 :
          rarity === 'iruka' ? 4 : 0

        const shakeEnd =
          rarity === 'fuka' ? 0.90 :
          rarity === 'fugu' ? 0.75 : 0.60

        const phase = Math.min(progress / shakeEnd, 1)

        const envelope =
          Math.sin(Math.PI * phase) ** 2

        const strength = intensity * envelope

        const reducedMotion = window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches

        const shake = reducedMotion ? 0 : strength

        const x = Math.sin(elapsed * 0.085) * shake
        const y = Math.cos(elapsed * 0.113) * shake * 0.75

        const glow = intensity
          ? Math.min(progress / 0.62, 1) *
            (1 - Math.max(0, (progress - 0.5) / 0.5))
          : 0

        // Gold is revealed during the FUKA descent.
        const gold = rarity === 'fuka' && progress >= 0.52
          ? 1 : 0

        // Reveal rarity text just before rotating upright.
        const revealAt =
          rarity === 'fuka' ? 0.72 :
          rarity === 'fugu' ? 0.52 :
          rarity === 'iruka' ? 0.32 : 0.12
        if (
          rarity &&
          progress >= revealAt &&
          !rarityPulseTriggered
        ) {
          rarityPulseTriggered = true

          const shark = scene.querySelector<HTMLElement>(
            '.fukanji-shark'
          )

          if (shark) {
            spawnRarityPulse(shark, rarity, reducedMotion)
          }
        }

        // Progressive rarity suspense.
        const maxImpactStage =
          rarity === 'fuka' || rarity === 'fugu' ? 2 :
          rarity === 'iruka' ? 1 : 0

        const reachedStage =
          progress >= 0.32 ? 2 :
          progress >= 0.12 ? 1 : 0

        const nextImpactStage = Math.min(
          maxImpactStage, reachedStage
        )

        if (nextImpactStage > impactStage) {
          impactStage = nextImpactStage

          const shark = scene.querySelector<HTMLElement>(
            '.fukanji-shark'
          )

          if (shark) {
            spawnRarityImpact(
              shark,
              impactStage,
              reducedMotion,
              multiplier
            )
          }
        }

        if (gold >= 1 && !awakeningTriggered) {
          awakeningTriggered = true

          const shark = scene.querySelector<HTMLElement>(
            '.fukanji-shark'
          )

          if (shark && !reducedMotion) {
            shark.animate(
              [
                { scale: '0.85', offset: 0 },
                {
                  scale: String(1.3 + awakeningLevel * 0.1),
                  offset: 0.25
                },
                { scale: '0.95', offset: 0.6 },
                { scale: '1', offset: 1 },
              ],
              {
                duration: 380,
                easing: 'ease-out',
              }
            )

            const rect = shark.getBoundingClientRect()
            const count = 48 + awakeningLevel * 12

            for (let i = 0; i < count; i++) {
              const spark = document.createElement('span')
              const angle = Math.random() * Math.PI * 2
              const distance = 60 + Math.random() * 130
              const sizeScale = Math.min(
                2.5, 1 + Math.max(0, multiplier - 1) * 0.375
              )
              const size = (6 + Math.random() * 10) * sizeScale

              spark.className = 'fukanji-awakening-spark'
              spark.style.left = `${rect.left + rect.width / 2}px`
              spark.style.top = `${rect.top + rect.height / 2}px`
              spark.style.translate = '-50% -50%'
              spark.style.width = `${size}px`
              spark.style.height = `${size}px`
              const colors = [
                '#ff496c',
                '#ff83da',
                '#45ffe0',
                '#b68cff',
                '#8ebaff',
                '#ffd477',
                '#ffffff',
              ]

              spark.style.backgroundColor =
                multiplier >= 5 && Math.random() < 0.65
                  ? colors[Math.floor(Math.random() * colors.length)]
                  : Math.random() < 0.5
                    ? '#ffffff'
                    : '#ffe66d'

              document.body.appendChild(spark)

              const animation = spark.animate(
                [
                  {
                    transform: 'scale(0)',
                    opacity: 1
                  },
                  {
                    transform: `translate(
                      ${Math.cos(angle) * distance}px,
                      ${Math.sin(angle) * distance}px
                    ) rotate(90deg) scale(1)`,
                    opacity: 1,
                    offset: 0.35
                  },
                  {
                    transform: `translate(
                      ${Math.cos(angle) * distance * 1.4}px,
                      ${Math.sin(angle) * distance * 1.4 - 160}px
                    ) rotate(180deg) scale(0.2)`,
                    opacity: 0
                  }
                ],
                {
                  duration: 450 + Math.random() * 250,
                  easing: 'ease-out'
                }
              )

              animation.onfinish = () => spark.remove()
              animation.oncancel = () => spark.remove()
            }
          }

          setGoldAwakened(true)
        }

        scene.style.setProperty('--shake-x', `${x}px`)
        scene.style.setProperty('--shake-y', `${y}px`)

        scene.style.setProperty(
          '--suspense-glow',
          `${glow * 22 * (1 - gold)}px`
        )

        scene.style.setProperty(
          '--gold-glow',
          `${gold * 28}px`
        )

        scene.style.setProperty(
          '--gold-strength',
          `${gold}`
        )
      }


      document.querySelectorAll<HTMLElement>(
        '.fukanji-radical-crumb'
      ).forEach(crumb => {
        crumb.style.setProperty(
          '--camera-offset',
          `${-cameraTravel}px`
        )

        if (crumb.getBoundingClientRect().bottom < -100) {
          crumb.remove()
        }
      })

      if (progress < 1) {
        frameId = requestAnimationFrame(animate)
      }
    }

    frameId = requestAnimationFrame(animate)

    return () => cancelAnimationFrame(frameId)
  }, [totalDepth])
  
  function startDive() {
    setGoldAwakened(false)

    diveId.current = crypto.randomUUID()
    rejectedGuesses.current = []
    encounteredTargets.current.clear()

    const firstTarget = getNextTarget(
      0, encounteredTargets.current, mode
    )

    if (!firstTarget) return

    encounteredTargets.current.add(firstTarget)
    setTarget(firstTarget)
    setTargetTimeLimit(TARGET_TIME_LIMIT)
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

      if (!data.valid) {
        rejectedGuesses.current.push({
          target,
          word: guess,
          reason: data.reason ?? 'unknown'
        })

        setResult(data)
      }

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

        const duration = getDiveDuration(data.rarity)
        diveRarity.current = data.rarity ?? null
        setDiveDuration(duration)
        setDiveSpeed(getDiveSpeed(data.rarity))

        setConsumedWord(guess)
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
          setTimeout(resolve, 500)
        )

        setEating(true)

        await new Promise(resolve =>
          setTimeout(resolve, 450)
        )

        const sharkSprite = document.querySelector<HTMLElement>(
          '.fukanji-shark-sprite'
        )

        if (sharkSprite) {
          spawnChompParticles(sharkSprite, guess, duration - CHOMP_TIME)
        }

        await new Promise(resolve =>
          setTimeout(resolve, 150)
        )

        setEating(false)

        await new Promise(resolve =>
          setTimeout(resolve, duration - 1100)
        )

        if (firstDive) {
          setAtSurface(false)
          setLeavingSurface(false)
        }

        const nextTarget = getNextTarget(
          nextDepth, encounteredTargets.current, mode
        )

        if (!nextTarget) {
          setDiving(false)
          setSuspense(false)
          setResult(scoredGuess)
          setFinished(true)
          return
        }

        encounteredTargets.current.add(nextTarget)
        setTarget(nextTarget)
        const nextTimeLimit = getTargetTimeLimit(nextDepth)
        setTargetTimeLimit(nextTimeLimit)
        setTimeLeft(nextTimeLimit)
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
    completionSubmitted.current = false
    setXpRewards(null)
    setNewRecord(false)
    setRecordError(false)
    encounteredTargets.current.clear()
    setStarted(false)
    setTargetTimeLimit(TARGET_TIME_LIMIT)
    setTimeLeft(TARGET_TIME_LIMIT)
    setHistory([])
    setEating(false)
    rejectedGuesses.current = []
    setDisplayDepth(0)
    setVisualTravel(0)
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
        diveId={diveId.current}
        history={history}
        failedTarget={timeLeft <= 0 ? target : undefined}
        mode={mode}
        onRestart={restartDive}
        personalBest={records[mode]?.depth ?? null}
        newRecord={newRecord}
        recordSaving={recordSaving}
        recordError={recordError}
        xpRewards={xpRewards}
      />
    )
  }

  return (
    <div
        className={`fukanji-page environment-${environment} ${atSurface ? 'at-surface' : ''} ${leavingSurface ? 'leaving-surface' : ''} ${diving ? 'is-diving' : ''} ${goldAwakened && multiplier > 1 && (!atSurface || diving) ? 'gold-awakened' : ''} ${multiplier > 1 && nonFukaCount === 1 && !diving ? 'gold-unstable' : ''} ${multiplierDecayed && !diving ? 'multiplier-decayed' : ''} ${suspense ? 'is-suspense' : ''}`}
        style={{
            ...{
              '--descent-duration': `${diveDuration - CHOMP_TIME}ms`
            },
            background: `linear-gradient(
            180deg,
            ${getOceanColor(displayDepth, environment)},
            ${getOceanColor(displayDepth + 350 * DEPTH_SCALE, environment)}
            )`,
        }}
    >
      <div className="fukanji-suspense-overlay" />
      {atSurface && <SurfaceScene environment={environment} />}
      <MarineLife
        depth={displayDepth}
        cameraY={visualTravel}
        environment={environment}
      />

      <div
        className="fukanji-water-particles"
        style={{
          transform: `translateY(${-visualTravel % 163}px)`,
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

      {!started && (
        <div className="fukanji-environment-toggle">
          {(['auto', 'day', 'night'] as const).map(option => (
            <button
              key={option}
              type="button"
              className={environmentPreference === option ? 'selected' : ''}
              aria-pressed={environmentPreference === option}
              onClick={event => {
                spawnButtonBubbles(event.currentTarget, 'press')
                setEnvironmentPreference(option)
              }}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') {
                  spawnButtonBubbles(event.currentTarget, 'hover')
                }
              }}
            >
              {option === 'auto' ? 'AUTO' : option === 'day' ? '☀' : '☾'}
            </button>
          ))}
        </div>
      )}

      <h1>FUKANJI</h1>

      {!started && (
      <div className="fukanji-mode-selector">
        <button
          type="button"
          className={mode === 'original' ? 'selected' : ''}
          disabled={started || loading || diving}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse') {
              spawnButtonBubbles(event.currentTarget, 'hover')
            }
          }}
          onClick={event => {
            spawnButtonBubbles(event.currentTarget, 'press')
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
          onPointerEnter={event => {
            if (event.pointerType === 'mouse') {
              spawnButtonBubbles(event.currentTarget, 'hover')
            }
          }}
          onClick={event => {
            spawnButtonBubbles(event.currentTarget, 'press')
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

      {!started && (
        <div className="fukanji-personal-best">
          Personal best · {
            records[mode]
              ? `${records[mode].depth.toLocaleString()} m`
              : '—'
          }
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
            <div className={`fukanji-shark-sprite ${mode === 'jlpt' ? 'fukatan' : ''} ${eating ? 'eating' : ''}`} />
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
      <div className={`fukanji-target ${diving ? 'being-eaten' : ''} ${mode === 'jlpt' ? 'fukatan-target' : ''}`}>
        <span
          style={diving ? {
            fontSize: `min(110px, ${85 / Math.max(1, Array.from(consumedWord).length)}vw)`
          } : undefined}
        >
          {diving ? consumedWord : target}
        </span>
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
              width: `${timeLeft / targetTimeLimit * 100}%`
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

      {error && <p className="fukanji-error">{error}</p>}

      {result && !result.valid && (
        <div className="fukanji-result">
          <p>
            {result.reason === 'missing_target'
              ? `Your answer must contain ${target}`
              : 'Word not found'}
          </p>
        </div>
      )}

        </>
      )}


    </div>
  )
}