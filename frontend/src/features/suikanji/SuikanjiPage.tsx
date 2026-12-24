import { useEffect, useRef, useState } from 'react'
import Matter from 'matter-js'
import { targets } from './targets'
import { customGlyphs } from './customGlyphs'
import './SuikanjiPage.css'

const W = 360
const JAR_TOP = 76
const DROP_Y = 34
const H = 460 + JAR_TOP

export default function SuikanjiPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dropRef = useRef<(x: number) => void>(() => {})
  const aimRef = useRef(W / 2)

  const [targetIndex, setTargetIndex] = useState(0)
  const target = targets[targetIndex]
  const recipes = target.recipes
  const DROPPABLE = target.droppable

  const [round, setRound] = useState(0)
  const nextIndexRef = useRef(0)
  const [nextIndex, setNextIndex] = useState(0)
  const [won, setWon] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const engine = Matter.Engine.create()
    const world = engine.world

    engine.gravity.y = 1
    engine.enableSleeping = true
    engine.positionIterations = 10
    engine.velocityIterations = 8

    const pieces = new Map<number, Matter.Body>()
    const pending: [number, number][] = []

    let finished = false
    let lastDrop = -Infinity
    let animation = 0

    Matter.Composite.add(world, [
      Matter.Bodies.rectangle(-10, H / 2, 20, H * 2, {
        isStatic: true,
      }),
      Matter.Bodies.rectangle(W + 10, H / 2, 20, H * 2, {
        isStatic: true,
      }),
      Matter.Bodies.rectangle(W / 2, H + 10, W, 20, {
        isStatic: true,
      }),
    ])

    function spawn(label: string, x: number, y: number) {
      const radius = target.radii[label] ?? 22

      const body = Matter.Bodies.polygon(
        Math.max(radius, Math.min(W - radius, x)),
        Math.min(H - radius, y),
        40,
        radius,
        {
          label,
          restitution: 0,
          friction: 0.04,
          frictionStatic: 0.08,
          frictionAir: 0.006,
        }
      )

      pieces.set(body.id, body)
      Matter.Composite.add(world, body)

      return body
    }

    function merge(a: Matter.Body, b: Matter.Body) {
      const rule = recipes.find(({ components: [x, y] }) =>
        (a.label === x && b.label === y) ||
        (a.label === y && b.label === x)
      )

      if (!rule) return

      const x = (a.position.x + b.position.x) / 2
      const y = (a.position.y + b.position.y) / 2

      pieces.delete(a.id)
      pieces.delete(b.id)

      Matter.Composite.remove(world, a)
      Matter.Composite.remove(world, b)

      const merged = spawn(rule.result, x, y)

      Matter.Body.setVelocity(merged, {
        x: (a.velocity.x + b.velocity.x) * 0.4,
        y: Math.min(0, (a.velocity.y + b.velocity.y) * 0.4) - 1.5,
      })

      if (rule.result === target.word) {
        finished = true
        setWon(true)
      }
    }

    function collision(event: Matter.IEventCollision<Matter.Engine>) {
      for (const pair of event.pairs) {
        if (event.name === 'collisionStart') {
          const bothPieces =
            pieces.has(pair.bodyA.id) &&
            pieces.has(pair.bodyB.id)

          pair.restitution = bothPieces ? 0.65 : 0
        }

        pending.push([pair.bodyA.id, pair.bodyB.id])
      }
    }

    Matter.Events.on(engine, 'collisionStart', collision)
    Matter.Events.on(engine, 'collisionActive', collision)

    dropRef.current = (x) => {
      const now = performance.now()

      if (finished || now - lastDrop < 400) {
        return
      }

      lastDrop = now
      const label = DROPPABLE[nextIndexRef.current]

      const body = spawn(label, x, DROP_Y)
      Matter.Body.setVelocity(body, { x: 0, y: 0 })

      nextIndexRef.current =
        (nextIndexRef.current + 1) % DROPPABLE.length

      setNextIndex(nextIndexRef.current)
    }

    const glyphCache = new Map<
      string,
      { path: Path2D; bounds: DOMRect }
    >()

    function getGlyph(label: string) {
      if (glyphCache.has(label)) {
        return glyphCache.get(label)
      }

      const strokes = customGlyphs[label]
      if (!strokes) return

      const ns = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(ns, 'svg')
      const group = document.createElementNS(ns, 'g')

      svg.style.cssText =
        'position:fixed;left:-1000px;visibility:hidden'

      svg.appendChild(group)
      document.body.appendChild(svg)

      const combined = new Path2D()

      for (const stroke of strokes) {
        const path = document.createElementNS(ns, 'path')
        path.setAttribute('d', stroke)
        group.appendChild(path)

        combined.addPath(new Path2D(stroke))
      }

      const bounds = group.getBBox()
      svg.remove()

      const glyph = { path: combined, bounds }
      glyphCache.set(label, glyph)

      return glyph
    }

    function drawGlyph(
      label: string,
      x: number,
      y: number,
      width: number,
      height: number
    ) {
      const glyph = getGlyph(label)

      if (glyph) {
        const { path, bounds } = glyph
        const scale = Math.min(
          width / Math.max(bounds.width, 1),
          height / Math.max(bounds.height, 1)
        ) * 0.9

        ctx!.save()
        ctx!.translate(x, y)
        ctx!.scale(scale, scale)
        ctx!.translate(
          -bounds.x - bounds.width / 2,
          -bounds.y - bounds.height / 2
        )

        ctx!.strokeStyle = '#65451f'
        const strokeCount = customGlyphs[label].length

        const strokeWeight = Math.max(
          0.9,
          Math.min(2, Math.min(width, height) * 0.045)
          / (1 + Math.max(0, strokeCount - 6) * 0.035)
        )

        ctx!.lineWidth = strokeWeight / scale
        ctx!.lineCap = 'round'
        ctx!.lineJoin = 'round'
        ctx!.stroke(path)
        ctx!.restore()
        return
      }

      const fragment = target.fragments?.[label]

      if (!fragment && Array.from(label).length > 1) {
        const characters = Array.from(label)
        const cellWidth = width / characters.length

        characters.forEach((character, index) => {
          drawGlyph(
            character,
            x - width / 2 + cellWidth * (index + 0.5),
            y,
            cellWidth * 0.9,
            height
          )
        })

        return
      }

      if (!fragment) {
        const size = Math.min(
          height,
          width / Array.from(label).length
        )

        ctx!.font = `bold ${size}px sans-serif`
        ctx!.textAlign = 'center'
        ctx!.textBaseline = 'middle'
        ctx!.fillText(label, x, y, width)
        return
      }

      const horizontal =
        fragment.operator === '⿰' ||
        fragment.operator === '⿲'

      const count = fragment.components.length

      fragment.components.forEach((child, index) => {
        if (horizontal) {
          const childWidth = width / count

          drawGlyph(
            child,
            x - width / 2 + childWidth * (index + 0.5),
            y,
            childWidth,
            height
          )
        } else {
          const childHeight = height / count

          drawGlyph(
            child,
            x,
            y - height / 2 + childHeight * (index + 0.5),
            width,
            childHeight
          )
        }
      })
    }

    function draw() {
      ctx!.clearRect(0, 0, W, H)

      // Drop guide and held component
      if (!finished && performance.now() - lastDrop >= 400) {
        const label = DROPPABLE[nextIndexRef.current]
        const radius = target.radii[label] ?? 22

        const x = Math.max(
          radius,
          Math.min(W - radius, aimRef.current)
        )

        ctx!.strokeStyle = '#c5a46b'
        ctx!.lineWidth = 1.5
        ctx!.setLineDash([5, 7])
        ctx!.beginPath()
        ctx!.moveTo(x, DROP_Y + radius)
        ctx!.lineTo(x, H)
        ctx!.stroke()
        ctx!.setLineDash([])

        ctx!.beginPath()
        ctx!.arc(x, DROP_Y, radius, 0, Math.PI * 2)
        ctx!.fillStyle = '#f8dfa1'
        ctx!.fill()
        ctx!.strokeStyle = '#b38b53'
        ctx!.lineWidth = 2
        ctx!.stroke()

        ctx!.fillStyle = '#65451f'
        ctx!.font = `bold ${radius * 1.15}px sans-serif`
        ctx!.textAlign = 'center'
        ctx!.textBaseline = 'middle'
        drawGlyph(label, x, DROP_Y, radius * 1.7, radius * 1.5)
      }

      // Kanji pieces
      for (const body of pieces.values()) {
        const { x, y } = body.position
        const radius = target.radii[body.label] ?? 22

        ctx!.beginPath()
        ctx!.arc(x, y, radius, 0, Math.PI * 2)
        ctx!.fillStyle = body.label === target.word
          ? '#f1cd71'
          : radius >= 40
            ? '#c7d89b'
            : radius >= 30
              ? '#efbd6c'
              : '#f8dfa1'
        ctx!.fill()
        ctx!.strokeStyle = '#b38b53'
        ctx!.lineWidth = 2
        ctx!.stroke()

        ctx!.fillStyle = '#65451f'
        ctx!.font = `bold ${radius * 1.15}px sans-serif`
        ctx!.textAlign = 'center'
        ctx!.textBaseline = 'middle'
        drawGlyph(body.label, x, y, radius * 1.7, radius * 1.5)
      }
    }

    let previous = performance.now()
    let accumulator = 0
    const STEP = 1000 / 60

    function tick(now: number) {
      accumulator += Math.min(now - previous, 50)
      previous = now

      while (accumulator >= STEP) {
        Matter.Engine.update(engine, STEP)
        accumulator -= STEP
      }

      for (const [aId, bId] of pending.splice(0)) {
        const a = pieces.get(aId)
        const b = pieces.get(bId)

        if (a && b && !finished) {
          merge(a, b)
        }
      }

      draw()
      animation = requestAnimationFrame(tick)
    }

    animation = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(animation)

      Matter.Events.off(engine, 'collisionStart', collision)
      Matter.Events.off(engine, 'collisionActive', collision)
      Matter.Composite.clear(world, false)
      Matter.Engine.clear(engine)

      dropRef.current = () => {}
    }
  }, [round, target])

  function restart() {
    setWon(false)
    nextIndexRef.current = 0
    setNextIndex(0)
    setRound(value => value + 1)
  }

  return (
    <main className="suikanji-page">
      <header className="suikanji-header">
        <h1>Suikanji</h1>
      </header>

      <div className="suikanji-layout">
        <section className="suikanji-playfield">
          <div className="suikanji-jar-stage">
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            onPointerMove={event => {
              const rect = event.currentTarget.getBoundingClientRect()
              aimRef.current =
                (event.clientX - rect.left) * W / rect.width
            }}
            onPointerDown={event => {
              if (event.button !== 0) return

              event.currentTarget.setPointerCapture(event.pointerId)
              const rect = event.currentTarget.getBoundingClientRect()

              aimRef.current =
                (event.clientX - rect.left) * W / rect.width
            }}
            onPointerUp={event => {
              if (event.button !== 0) return

              const rect = event.currentTarget.getBoundingClientRect()
              const x =
                (event.clientX - rect.left) * W / rect.width

              aimRef.current = x
              dropRef.current(x)
            }}
          />
          </div>

          <div className="suikanji-game-message">
            {won
              ? `完成！ ${target.word}`
              : 'Click or tap to drop a component'}
          </div>
        </section>

        <aside className="suikanji-sidebar">
          <section className="suikanji-card suikanji-target">
            <span className="suikanji-label">Target</span>
            <strong>{target.word}</strong>
            <span>{target.reading}</span>
            <span>{target.meaning}</span>

            <select
              value={targetIndex}
              onChange={event => {
                setTargetIndex(Number(event.target.value))
                restart()
              }}
            >
              {targets.map((item, index) => (
                <option key={item.word} value={index}>
                  {item.word} — {item.reading}
                </option>
              ))}
            </select>
          </section>

          <section className="suikanji-card">
            <span className="suikanji-label">Next piece</span>

            <div className="suikanji-next-piece">
              {customGlyphs[DROPPABLE[nextIndex]] ? (
                <svg
                  width="44"
                  height="44"
                  viewBox="0 0 109 109"
                  aria-hidden="true"
                >
                  <g
                    ref={node => {
                      if (!node) return
                      const b = node.getBBox()
                      node.ownerSVGElement?.setAttribute(
                        'viewBox',
                        `${b.x - 5} ${b.y - 5} ${b.width + 10} ${b.height + 10}`
                      )
                    }}
                    stroke="#65451f"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {customGlyphs[DROPPABLE[nextIndex]].map((d, i) => (
                      <path
                        key={i}
                        d={d}
                        strokeWidth="1.7"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </g>
                </svg>
              ) : DROPPABLE[nextIndex]}
            </div>

            <button
              disabled={DROPPABLE.length < 2}
              onClick={() => {
                nextIndexRef.current =
                  (nextIndexRef.current + 1) % DROPPABLE.length
                setNextIndex(nextIndexRef.current)
              }}
            >
              Cycle component
            </button>

            <span className="suikanji-label">
              Unlimited drops
            </span>
          </section>

          <button
            className="suikanji-restart"
            onClick={restart}
          >
            Restart
          </button>
        </aside>
      </div>
    </main>
  )
}
