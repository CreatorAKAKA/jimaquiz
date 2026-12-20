import { useState, useEffect, useRef } from 'react'
import { getMovement } from './movement'
import './SurfaceScene.css'

type Boat = {
  id: number
  row: number
  col: number
  duration: number
  bobDuration: number
  delay: number
  facing: string
  direction: string
}

export default function SurfaceScene() {
  const boatClicks = useRef(
    new Map<number, { count: number; lastClick: number }>()
  )

  const sinkingBoats = useRef(new Set<number>())
  const [boats, setBoats] = useState<Boat[]>(() =>
    Array.from({ length: 3 }, (_, index) => {
      const duration = 120 + Math.random() * 60

      return {
        id: index,
        row: Math.floor(Math.random() * 7),
        col: Math.floor(Math.random() * 7),
        duration,
        bobDuration: 1.8 + Math.random() * 1.4,
        delay: -duration * (0.15 + index * 0.3 + Math.random() * 0.1),
        ...getMovement('boat'),
      }
    })
  )

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>
    let nextId = 3

    function scheduleBoat() {
      const interval = 20000 + Math.random() * 20000

      timeout = setTimeout(() => {
        const boat: Boat = {
          id: nextId++,
          row: Math.floor(Math.random() * 7),
          col: Math.floor(Math.random() * 7),
          duration: 120 + Math.random() * 60,
          bobDuration: 1.8 + Math.random() * 1.4,
          delay: 0,
          ...getMovement('boat'),
        }

        setBoats(previous =>
          previous.length >= 5
            ? previous
            : [...previous, boat]
        )

        scheduleBoat()
      }, interval)
    }

    scheduleBoat()

    return () => clearTimeout(timeout)
  }, [])

  return (
    <div className="fukanji-surface">
      <div className="fukanji-sky" />

      <div className="fukanji-wave-line" />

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
          <div
            className="fukanji-boat-wobble"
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
              className={`fukanji-boat facing-${boat.facing}`}
              style={{
                backgroundPosition:
                  `${-boat.col * 144}px ${-boat.row * 72}px`,
                animationDuration: `${boat.bobDuration}s`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}