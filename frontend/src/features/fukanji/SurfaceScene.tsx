import { useState, useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { getMovement } from './movement'
import './SurfaceScene.css'
import moonSprite from './assets/moon_phase_1.png'
import { ENVIRONMENTS } from './environment'
import type { Environment } from './environment'

const YAKATABUNE_PALETTES = [
  'cedar',
  'walnut',
  'weathered',
  'vermilion',
  'indigo',
  'forest',
] as const

type YakatabunePalette = typeof YAKATABUNE_PALETTES[number]

const yakatabuneSprites = import.meta.glob<string>(
  './assets/yakatabune_*.png',
  { eager: true, query: '?url', import: 'default' }
)

function randomBoatPalette(): YakatabunePalette {
  return YAKATABUNE_PALETTES[
    Math.floor(Math.random() * YAKATABUNE_PALETTES.length)
  ]
}

function getBoatSprite(
  palette: YakatabunePalette,
  suffix = ''
) {
  return yakatabuneSprites[
    `./assets/yakatabune_${palette}${suffix}.png`
  ]
}

type BoatLighting = 'full' | 'lanterns' | 'unlit'

function randomBoatLighting(): BoatLighting {
  const roll = Math.random()

  if (roll < 0.7) return 'full'
  if (roll < 0.9) return 'lanterns'
  return 'unlit'
}

function getLightingSuffix(lighting: BoatLighting) {
  return lighting === 'full' ? '' : `_${lighting}`
}

type Boat = {
  kind: 'ordinary' | 'yakatabune'
  palette: YakatabunePalette
  lighting: BoatLighting
  id: number
  row: number
  col: number
  duration: number
  bobDuration: number
  delay: number
  facing: string
  direction: string
}

export default function SurfaceScene({
  environment
}: {
  environment: Environment
}) {
  const palette = ENVIRONMENTS[environment]

  const moonReflectionRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (environment !== 'night') return

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return
    }

    let frame: number
    const startTime = performance.now()
    const phase = Math.random() * Math.PI * 2

    function animate(now: number) {
      const t = (now - startTime) / 1000
      const reflection = moonReflectionRef.current

      if (reflection) {
        const x = Math.sin(t * 0.71 + phase) * 1.2
        const y = Math.sin(t * 0.43 + phase) * 1.2

        reflection.style.transform = `translate(${x}px, ${y}px)`

        const bands = reflection.querySelectorAll<HTMLElement>(
          '.moon-reflection-band'
        )

        bands.forEach((band, index) => {
          const offset =
            Math.sin(index * 0.32 - t * 1.1 + phase) * 1.8 +
            Math.sin(index * 0.51 + t * 0.67) * 0.8

          band.style.transform = `translateX(${offset}px)`
        })
      }

      frame = requestAnimationFrame(animate)
    }

    frame = requestAnimationFrame(animate)

    return () => cancelAnimationFrame(frame)
  }, [environment])


  const [meteors, setMeteors] = useState<{
    id: number
    left: number
    top: number
    duration: number
    travelX: number
    travelY: number
    horizonBound: boolean
  }[]>([])

  const meteorId = useRef(0)

  useEffect(() => {
    setMeteors([])

    if (environment !== 'night') return

    let nextSpawn = Date.now() + 12000
    const removalTimers = new Set<ReturnType<typeof setTimeout>>()

    function spawnMeteor() {
      const sky = document.querySelector('.fukanji-sky')
      const moon = document.querySelector('.fukanji-moon')

      if (!sky) return

      const bounds = sky.getBoundingClientRect()
      const moonBounds = moon?.getBoundingClientRect()

      let left = 0
      let top = 0
      let safe = false
      let travelX = 0
      let travelY = 0
      let duration = 0

      const roll = Math.random()
      const horizonBound = roll < 0.20

      for (let attempt = 0; attempt < 30; attempt++) {
        left = 5 + Math.random() * 75
        top = 5 + Math.random() * 35

        travelY = horizonBound
          ? bounds.height * (1 - top / 100) + 45
          : roll < 0.45
            ? 30 + Math.random() * 35
            : 65 + Math.random() * 65

        travelX = travelY * 240 / 87

        duration = horizonBound
          ? 1800 + Math.random() * 1700
          : roll < 0.45
            ? 400 + Math.random() * 400
            : 800 + Math.random() * 1000

        if (!moonBounds) {
          safe = true
          break
        }

        const x = bounds.left + bounds.width * left / 100
        const y = bounds.top + bounds.height * top / 100

        const mx = moonBounds.left + moonBounds.width / 2
        const my = moonBounds.top + moonBounds.height / 2

        // Include the meteor's trailing streak.
        const ax = x - 100
        const ay = y - 36
        const bx = x + travelX
        const by = y + travelY

        const dx = bx - ax
        const dy = by - ay

        const t = Math.max(0, Math.min(1,
          ((mx - ax) * dx + (my - ay) * dy) /
          (dx * dx + dy * dy)
        ))

        const distance = Math.hypot(
          mx - (ax + t * dx),
          my - (ay + t * dy)
        )

        if (distance > 34) {
          safe = true
          break
        }
      }

      if (!safe) return

      const meteor = {
        id: meteorId.current++,
        left,
        top,
        duration,
        travelX,
        travelY,
        horizonBound,
      }

      setMeteors(previous => [...previous, meteor])

      const timer = setTimeout(() => {
        setMeteors(previous =>
          previous.filter(item => item.id !== meteor.id)
        )

        removalTimers.delete(timer)
      }, meteor.duration + 100)

      removalTimers.add(timer)
    }

    const interval = window.setInterval(() => {
      const date = new Date()
      const now = date.getTime()
      const shower = date.getMinutes() % 30 === 0

      if (shower) {
        nextSpawn = Math.min(nextSpawn, now + 1500)
      }

      if (now < nextSpawn) return

      spawnMeteor()



      nextSpawn = now + (
        shower
          ? 100 + Math.random() * 400
          : 12000 + Math.random() * 28000
      )
    }, 50)

    return () => {
      window.clearInterval(interval)
      removalTimers.forEach(timer => clearTimeout(timer))
    }
  }, [environment])

  const [stars] = useState(() =>
    Array.from({ length: 42 }, (_, id) => ({
      id,
      left: Math.random() * 100,
      top: 5 + Math.random() * 85,
      size: Math.random() < 0.12 ? 3 : 2,
      opacity: 0.2 + Math.random() * 0.7,
      duration: 0.4 + Math.random() * 2.6,
      delay: -Math.random() * 8,
    }))
  )
  const boatClicks = useRef(
    new Map<number, { count: number; lastClick: number }>()
  )

  const sinkingBoats = useRef(new Set<number>())
  const [boats, setBoats] = useState<Boat[]>(() =>
    Array.from({ length: environment === 'night' ? 2 : 3 }, (_, index) => {
      const duration = 120 + Math.random() * 60

      const kind = (environment === 'night' || Math.random() < 0.10)

        ? 'yakatabune' : 'ordinary'

      return {
        id: index,
        kind: kind,
        palette: randomBoatPalette(),
        lighting: randomBoatLighting(),
        row: Math.floor(Math.random() * 7),
        col: Math.floor(Math.random() * 7),
        duration,
        bobDuration: 1.8 + Math.random() * 1.4,
        delay: -duration * (0.15 + index * 0.3 + Math.random() * 0.1),
        ...getMovement(kind === 'yakatabune' ? 'yakatabune' : 'boat'),
      }
    })
  )

  const nextBoatId = useRef(3)

  useEffect(() => {
    if (boats.length > 0) return

    const kind = (environment === 'night' || Math.random() < 0.10)

      ? 'yakatabune' : 'ordinary'

    setBoats([{
      id: nextBoatId.current++,
      kind: kind,
      palette: randomBoatPalette(),
      lighting: randomBoatLighting(),
      row: Math.floor(Math.random() * 7),
      col: Math.floor(Math.random() * 7),
      duration: 120 + Math.random() * 60,
      bobDuration: 1.8 + Math.random() * 1.4,
      delay: 0,
      ...getMovement(kind === 'yakatabune' ? 'yakatabune' : 'boat'),
    }])
  }, [boats.length, environment])

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>

    function scheduleBoat() {
      const interval = 20000 + Math.random() * 20000

      timeout = setTimeout(() => {
        const kind = (environment === 'night' || Math.random() < 0.10)
          ? 'yakatabune' : 'ordinary'
        const boat: Boat = {
          id: nextBoatId.current++,
          kind: kind,
          palette: randomBoatPalette(),
          lighting: randomBoatLighting(),
          row: Math.floor(Math.random() * 7),
          col: Math.floor(Math.random() * 7),
          duration: 120 + Math.random() * 60,
          bobDuration: 1.8 + Math.random() * 1.4,
          delay: 0,
          ...getMovement(kind === 'yakatabune' ? 'yakatabune' : 'boat'),
        }

        setBoats(previous =>
          previous.length >= (environment === 'night' ? 3 : 5)
            ? previous
            : [...previous, boat]
        )

        scheduleBoat()
      }, interval)
    }

    scheduleBoat()

    return () => clearTimeout(timeout)
  }, [environment])

  return (
    <div className="fukanji-surface">
      <div
        className="fukanji-sky"
        style={{ background: palette.sky }}
      >
        {environment === 'night' && (
          <img
            className="fukanji-moon"
            src={moonSprite}
            alt=""
          />
        )}

        {environment === 'night' && meteors.map(meteor => (
          <div
            key={meteor.id}
            className={`fukanji-shooting-star${meteor.horizonBound ? ' horizon-bound' : ''}`}
            style={{
              left: `${meteor.left}%`,
              top: `${meteor.top}%`,
              animationDuration: `${meteor.duration}ms`,
              '--meteor-x': `${meteor.travelX}px`,
              '--meteor-y': `${meteor.travelY}px`,
            } as CSSProperties}
          />
        ))}

        {environment === 'night' && stars.map(star => (
          <span
            key={star.id}
            className="fukanji-star"
            style={{
              left: `${star.left}%`,
              top: `${star.top}%`,
              width: star.size,
              height: star.size,
              opacity: star.opacity,
              animationDuration: `${star.duration}s`,
              animationDelay: `${star.delay}s`,
            }}
          />
        ))}
      </div>

      <div
        className="fukanji-wave-line"
        style={{ background: palette.wave }}
      />

      {environment === 'night' && (
        <div className="fukanji-moon-reflection" ref={moonReflectionRef}>
          {Array.from({ length: 14 }, (_, index) => (
            <div
              key={index}
              className="moon-reflection-band"
              style={{
                top: `${index * 2}px`,
                animationDelay: `${-index * 0.24}s`,
              }}
            >
              <img
                src={moonSprite}
                alt=""
                style={{ top: `${-index * 2}px` }}
              />
            </div>
          ))}
        </div>
      )}

      {environment === 'night' && (
        <div className="fukanji-meteor-reflection-layer">
          {meteors.map(meteor => (
            <div
              key={`reflection-${meteor.id}`}
              className={`fukanji-meteor-reflection${meteor.horizonBound ? ' horizon-bound' : ''}`}
              style={{
                left: `${meteor.left}%`,
                top: `${200 - meteor.top * 2}px`,
                animationDuration: `${meteor.duration}ms`,
                '--meteor-x': `${meteor.travelX}px`,
                '--meteor-y': `${-meteor.travelY}px`,
              } as CSSProperties}
            />
          ))}
        </div>
      )}

      {boats.map(boat => (
        <div
          key={boat.id}
          className={`fukanji-boat-track moving-${boat.direction}`}
          style={{
            animationDuration: `${boat.duration}s`,
            animationDelay: `${boat.delay}s`,
          }}
          onAnimationEnd={event => {
            if (event.target !== event.currentTarget) return

            setBoats(previous =>
              previous.filter(item => item.id !== boat.id)
            )
          }}
        >
          {environment === 'night' &&
            boat.kind === 'yakatabune' &&
            boat.lighting !== 'unlit' && (
              <div className="yakatabune-reflection">
                <div
                  className={`yakatabune-reflection-light facing-${boat.facing}`}
                  style={{
                    animationDuration: `${boat.bobDuration}s`,
                    backgroundImage: `url("${getBoatSprite(
                      boat.palette,
                      `_lights${getLightingSuffix(boat.lighting)}`
                    )}")`,
                  }}
                />
              </div>
            )}

          <div
            className={`fukanji-boat-wobble ${boat.kind}`}
            onClick={event => {
              if (sinkingBoats.current.has(boat.id)) return

              const element = event.currentTarget
              const now = Date.now()
              const previous = boatClicks.current.get(boat.id)

              const decay = previous
                ? Math.floor((now - previous.lastClick) / 1000)
                : 0

              const count = Math.max(
                0,
                (previous?.count ?? 0) - decay
              ) + 1

              boatClicks.current.set(boat.id, {
                count,
                lastClick: now,
              })

              element.getAnimations().forEach(animation => {
                animation.cancel()
              })

              if (count >= 10) {
                sinkingBoats.current.add(boat.id)
                element.classList.add('is-sinking')
                const sinkDistance = Math.max(
                  220,
                  window.innerHeight -
                    element.getBoundingClientRect().bottom
                )

                for (let i = 0; i < 18; i++) {
                  const bubble = document.createElement('span')

                  bubble.className = 'fukanji-sinking-bubble'

                  bubble.style.left = `${20 + Math.random() * 60}%`
                  bubble.style.animationDelay = `${1 + i * 0.5}s`

                  const size = 4 + Math.random() * 8

                  bubble.style.width = `${size}px`
                  bubble.style.height = `${size}px`

                  element.appendChild(bubble)
                }

                const sinking = element.animate(
                  [
                    {
                      transform: 'translateY(0) rotate(0deg)',
                      opacity: 1,
                      offset: 0,
                    },
                    {
                      transform: 'translateY(25px) rotate(180deg)',
                      opacity: 1,
                      offset: 0.08,
                    },
                    {
                      transform: `translateY(${sinkDistance * 0.85}px) rotate(180deg)`,
                      opacity: 1,
                      offset: 0.85,
                    },
                    {
                      transform: `translateY(${sinkDistance}px) rotate(180deg)`,
                      opacity: 0,
                      offset: 1,
                    },
                  ],
                  {
                    duration: 12000,
                    easing: 'linear',
                    fill: 'forwards',
                  }
                )

                sinking.onfinish = () => {
                  setBoats(previous =>
                    previous.filter(item => item.id !== boat.id)
                  )

                  boatClicks.current.delete(boat.id)
                  sinkingBoats.current.delete(boat.id)
                }

                return
              }

              const angle = count >= 5 ? 12 : 8

              element.animate(
                [
                  { transform: 'rotate(0deg)' },
                  { transform: `rotate(-${angle}deg)` },
                  { transform: `rotate(${angle}deg)` },
                  { transform: `rotate(-${angle}deg)` },
                  { transform: `rotate(${angle}deg)` },
                  { transform: 'rotate(0deg)' },
                ],
                {
                  duration: 700,
                  easing: 'linear',
                }
              )
            }}
          >
            <div
              className={`fukanji-boat ${boat.kind} facing-${boat.facing} ${environment}`}
              style={{
                animationDuration: `${boat.bobDuration}s`,
                backgroundImage: boat.kind === 'yakatabune'
                  ? `url("${getBoatSprite(
                      boat.palette,
                      environment === 'night'
                        ? `_night${getLightingSuffix(boat.lighting)}`
                        : ''
                    )}")`
                  : undefined,
                backgroundPosition: boat.kind === 'ordinary'
                  ? `${-boat.col * 144}px ${-boat.row * 72}px`
                  : '0 0',
              }}
            >
              {environment === 'night' &&
                boat.kind === 'yakatabune' &&
                boat.lighting !== 'unlit' && (
                <div
                  className="yakatabune-lights"
                  style={{
                    backgroundImage: `url("${getBoatSprite(
                      boat.palette,
                      `_lights${getLightingSuffix(boat.lighting)}`
                    )}")`,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}