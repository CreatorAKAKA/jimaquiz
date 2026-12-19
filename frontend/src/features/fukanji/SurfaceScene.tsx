import { useState, useEffect } from 'react'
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
            className={`fukanji-boat facing-${boat.facing}`}
            style={{
              backgroundPosition:
                `${-boat.col * 144}px ${-boat.row * 72}px`,
              animationDuration: `${boat.bobDuration}s`,
            }}
          />
        </div>
      ))}
    </div>
  )
}