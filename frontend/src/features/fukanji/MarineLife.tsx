import type { Environment } from './environment'
import { useState, useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { getMovement } from './movement'
import { getMarineSpecies } from './ecosystem'
import './MarineLife.css'
import { PIXELS_PER_METER } from './depthConfig'


const FISH_GROUP_COUNT = 10
const SPAWN_BUFFER = 160

function createFish(
  id: number,
  depth: number,
  initial = false,
  worldY = 0
) {
  const movement = getMovement('fish')
  const species = getMarineSpecies(depth)
  const isOrdinaryFish = species.name.startsWith('fish')

  let duration: number

  if (movement.facing === 'left') {
    duration = 70 + Math.random() * 40
  } else if (movement.direction === 'right') {
    duration = 180 + Math.random() * 180
  } else {
    duration = 80 + Math.random() * 100
  }

  const groupRoll = Math.random()

  const isSchool = isOrdinaryFish && groupRoll < 0.12
  const isFamily = isOrdinaryFish && groupRoll >= 0.12 && groupRoll < 0.37

  const count = isSchool
    ? 3 + Math.floor(Math.random() * 3)
    : isFamily ? 2 : 1

  const members = Array.from({ length: count }, (_, i) => ({
    id: i,
    x: isSchool
      ? -i * 20 + Math.random() * 6
      : isFamily ? -i * 55 : 0,
    y: isSchool
      ? (i % 2) * 14 + Math.random() * 6
      : isFamily ? i * 22 : 0,
    scale: isSchool
      ? (0.35 + Math.random() * 0.15) * (48 / species.width)
      : isFamily
        ? i === 0 ? 1 : 0.5
        : 0.7 + Math.random() * 0.5,
    swimDelay: -Math.random() * species.swimDuration,
    bobDuration: 2 + Math.random() * 2,
  }))

  return {
    id,
    species,
    worldY,
    duration,
    delay: initial ? -Math.random() * duration : 0,
    members,
    ...movement,
  }
}

export default function MarineLife({
  depth,
  cameraY,
  environment,
}: {
  depth: number
  cameraY: number
  environment: Environment
}) {
  const groupCount = environment === 'night'
    ? FISH_GROUP_COUNT / 2
    : FISH_GROUP_COUNT
  const marineRef = useRef<HTMLDivElement>(null)
  const nextId = useRef(FISH_GROUP_COUNT)
  const fishClicks = useRef(
    new Map<number, { count: number; lastClick: number }>()
  )

  const fleeingFish = useRef(new Set<number>())
  const [viewportHeight, setViewportHeight] = useState(800)



  const [fish, setFish] = useState(() =>
    Array.from({ length: groupCount }, (_, index) =>
      createFish(
        index,
        depth,
        true,
        cameraY + 80 + index * 65 + Math.random() * 40
      )
    )
  )

  useEffect(() => {
    const element = marineRef.current
    if (!element) return

    const observer = new ResizeObserver(() => {
      setViewportHeight(element.clientHeight)
    })

    observer.observe(element)

    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!fish.some(item =>
      item.worldY < cameraY - SPAWN_BUFFER
    )) return

    setFish(previous =>
      previous.map(item => {
        if (item.worldY >= cameraY - SPAWN_BUFFER) {
          return item
        }

        const offset =
          viewportHeight + Math.random() * SPAWN_BUFFER

        return createFish(
          nextId.current++,
          depth + offset / PIXELS_PER_METER,
          true,
          cameraY + offset
        )
      })
    )
  }, [cameraY, depth, viewportHeight, fish])

  useEffect(() => {
    setFish(previous => {
      if (previous.length === groupCount) return previous

      if (previous.length > groupCount) {
        return previous.slice(0, groupCount)
      }

      return [
        ...previous,
        ...Array.from(
          { length: groupCount - previous.length },
          () => createFish(
            nextId.current++,
            depth,
            false,
            cameraY + 80 + Math.random() * viewportHeight
          )
        ),
      ]
    })
  }, [groupCount, depth, cameraY, viewportHeight])

  const nextBubbleId = useRef(18)

  function createBubble(id: number, worldY: number) {
    return {
      id,
      worldY,
      left: Math.random() * 100,
      speed: 20 + Math.random() * 35,
      scale: 0.25 + Math.random() * 0.85,
      opacity: 0.15 + Math.random() * 0.35,
    }
  }

  const [bubbles, setBubbles] = useState(() =>
    Array.from({ length: 18 }, (_, index) =>
      createBubble(
        index,
        cameraY + Math.random() * 800
      )
    )
  )

  const bubbleCamera = useRef(cameraY)
  bubbleCamera.current = cameraY

  useEffect(() => {
    let previousTime = performance.now()
    let previousCamera = bubbleCamera.current

    const interval = window.setInterval(() => {
      const now = performance.now()
      const dt = Math.min((now - previousTime) / 1000, 0.1)
      const camera = bubbleCamera.current
      const reset = camera < previousCamera

      previousTime = now
      previousCamera = camera

      setBubbles(previous =>
        previous.map(bubble => {
          const worldY = bubble.worldY - bubble.speed * dt

          if (reset) {
            return createBubble(
              nextBubbleId.current++,
              camera + Math.random() * viewportHeight
            )
          }

          if (worldY < camera - 40) {
            return createBubble(
              nextBubbleId.current++,
              camera + viewportHeight + Math.random() * 160
            )
          }

          return { ...bubble, worldY }
        })
      )
    }, 32)

    return () => window.clearInterval(interval)
  }, [viewportHeight])

  return (
    <div
      className="fukanji-marine-life"
      ref={marineRef}
    >
      {bubbles.map(bubble => (
        <div
          key={bubble.id}
          className="fukanji-bubble-track"
          style={{
            left: `${bubble.left}%`,
            top: `${bubble.worldY - cameraY}px`,
            opacity: bubble.opacity,
          }}
        >
          <div
            className="fukanji-bubble"
            style={{
              transform: `scale(${bubble.scale})`,
            }}
          />
        </div>
      ))}

      {fish.map(item => (
        <div
          key={item.id}
          onAnimationEnd={event => {
            if (event.target !== event.currentTarget) return

            const id = nextId.current++

            setFish(previous =>
              previous.map(fish =>
                fish.id === item.id
                  ? createFish(
                      id,
                      Math.max(
                        0,
                        depth +
                          (fish.worldY - cameraY) /
                          PIXELS_PER_METER
                      ),
                      false,
                      fish.worldY
                    )
                  : fish
              )
            )
          }}
          onPointerDown={event => {
            if (event.button !== 0) return
            if (fleeingFish.current.has(item.id)) return

            const element = event.currentTarget
            const now = Date.now()
            const previous = fishClicks.current.get(item.id)

            const decay = previous
              ? Math.floor((now - previous.lastClick) / 1000)
              : 0

            const count = Math.max(
              0,
              (previous?.count ?? 0) - decay
            ) + 1

            fishClicks.current.set(item.id, {
              count,
              lastClick: now,
            })

            if (count >= 10) {
              fleeingFish.current.add(item.id)
              element.classList.add('is-fleeing')

              const currentLeft = element.offsetLeft

              const destination = item.facing === 'right'
                ? (marineRef.current?.clientWidth ?? window.innerWidth) + 280
                : -280

              element.getAnimations().forEach(animation => {
                animation.cancel()
              })

              const escape = element.animate(
                [
                  { left: `${currentLeft}px` },
                  { left: `${destination}px` },
                ],
                {
                  duration: 1500,
                  easing: 'ease-in',
                  fill: 'forwards',
                }
              )

              escape.onfinish = () => {
                fishClicks.current.delete(item.id)
                fleeingFish.current.delete(item.id)

                setFish(previous =>
                  previous.map(fish =>
                    fish.id === item.id
                      ? createFish(
                          nextId.current++,
                          Math.max(
                            0,
                            fish.worldY / PIXELS_PER_METER
                          ),
                          false,
                          fish.worldY
                        )
                      : fish
                  )
                )
              }

              return
            }

            const distance = count >= 5 ? 8 : 4

            element.animate(
              [
                { transform: 'translateY(0)' },
                { transform: `translateY(-${distance}px)` },
                { transform: `translateY(${distance}px)` },
                { transform: `translateY(-${distance}px)` },
                { transform: 'translateY(0)' },
              ],
              {
                duration: 400,
                easing: 'linear',
              }
            )
          }}
          className={`fukanji-fish-track ${item.direction}`}
          style={{
            top: `${item.worldY - cameraY}px`,
            animationDuration: `${item.duration}s`,
            animationDelay: `${item.delay}s`,
          }}
        >
          {item.members.map(member => (
            <div
              key={member.id}
              className="fukanji-fish-member"
              style={{
                left: item.facing === 'right'
                  ? member.x
                  : -member.x,
                top: member.y,
              }}
            >
              <div
                className="fukanji-fish-bob"
                style={{
                  animationDuration: `${member.bobDuration}s`,
                  animationDelay: `${member.swimDelay}s`,
                }}
              >
                <div
                  style={{
                    transform: `scale(${member.scale})`,
                  }}
                >
                  <div
                    className={`fukanji-fish facing-${item.facing}`}
                    style={{
                      width: item.species.width,
                      height: item.species.height,
                      backgroundImage: `url("${item.species.image}")`,
                      backgroundSize:
                        `${item.species.width * item.species.frames}px ${item.species.height * item.species.rows}px`,
                      '--swim-distance':
                        `-${item.species.width * item.species.frames}px`,
                      '--sprite-row':
                        `-${item.species.variant * item.species.height}px`,
                      animationTimingFunction:
                        `steps(${item.species.frames})`,
                      animationDuration:
                        `${item.species.swimDuration}s`,
                      animationDelay: `${member.swimDelay}s`,
                    } as CSSProperties}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
