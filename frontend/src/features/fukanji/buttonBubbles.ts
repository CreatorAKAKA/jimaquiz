import './buttonBubbles.css'

export function spawnButtonBubbles(
  button: HTMLElement,
  kind: 'hover' | 'press'
) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  const rect = button.getBoundingClientRect()
  const count = 3 + Math.floor(Math.random() * 3)

  for (let i = 0; i < count; i++) {
    const bubble = document.createElement('span')

    const size = 4 + Math.random() * 9
    const x = rect.left + Math.random() * rect.width
    const y = rect.top + rect.height * Math.random()

    const drift = (Math.random() - 0.5) *
      (kind === 'press' ? 100 : 40)

    const rise = kind === 'press'
      ? 60 + Math.random() * 60
      : 30 + Math.random() * 40

    const duration = kind === 'press'
      ? 450 + Math.random() * 350
      : 700 + Math.random() * 400

    bubble.className = 'fukanji-button-bubble'

    bubble.style.left = `${x}px`
    bubble.style.top = `${y}px`
    bubble.style.width = `${size}px`
    bubble.style.height = `${size}px`
    bubble.style.setProperty('--drift', `${drift}px`)
    bubble.style.setProperty('--rise', `${-rise}px`)
    bubble.style.animationDuration = `${duration}ms`

    document.body.appendChild(bubble)

    bubble.addEventListener(
      'animationend',
      () => bubble.remove(),
      { once: true }
    )

    window.setTimeout(() => bubble.remove(), duration + 200)
  }
}
