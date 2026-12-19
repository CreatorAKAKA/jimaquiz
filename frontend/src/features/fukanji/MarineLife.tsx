import { useState } from 'react'
import type { CSSProperties } from 'react'
import { getMovement } from './movement'
import { getRandomFish } from './fish'
import './MarineLife.css'

export default function MarineLife() {
  const [fish] = useState(() =>
    Array.from({ length: 10 }, (_, index) => {
      const movement = getMovement('fish')
      const species = getRandomFish()

      let duration: number

      if (movement.facing === 'left') {
        duration = 70 + Math.random() * 40
      } else if (movement.direction === 'right') {
        duration = 180 + Math.random() * 180
      } else {
        duration = 80 + Math.random() * 100
      }

      const groupRoll = Math.random()

      const isSchool = groupRoll < 0.30
      const isFamily = groupRoll >= 0.30 && groupRoll < 0.55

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
        swimDelay: -Math.random() * 1.2,
        bobDuration: 2 + Math.random() * 2,
      }))

      return {
        id: index,
        species,
        top: 10 + Math.random() * 75,
        duration,
        delay: -Math.random() * duration,
        members,
        ...movement,
      }
    })
  )

  const [bubbles] = useState(() =>
    Array.from({ length: 18 }, (_, index) => {
      const duration = 12 + Math.random() * 24

      return {
        id: index,
        left: Math.random() * 100,
        duration,
        delay: -Math.random() * duration,
        scale: 0.25 + Math.random() * 0.85,
        opacity: 0.15 + Math.random() * 0.35,
      }
    })
  )

  return (
    <div className="fukanji-marine-life">
      {bubbles.map(bubble => (
        <div
          key={bubble.id}
          className="fukanji-bubble-track"
          style={{
            left: `${bubble.left}%`,
            animationDuration: `${bubble.duration}s`,
            animationDelay: `${bubble.delay}s`,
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
          className={`fukanji-fish-track ${item.direction}`}
          style={{
            top: `${item.top}%`,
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
                        `${item.species.width * item.species.frames}px 192px`,
                      '--swim-distance':
                        `-${item.species.width * item.species.frames}px`,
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