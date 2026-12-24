import './buttonBubbles.css'
import kanjiCrumbs from './kanjiCrumbs.json'

const crumbs: Record<string, string[]> = kanjiCrumbs

export function spawnChompParticles(
  shark: HTMLElement,
  kanji: string,
  descentDuration = 1850
) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  const rect = shark.getBoundingClientRect()
  const scale = shark.classList.contains('fukatan') ? 0.75 : 1

  const x = rect.left + rect.width / 2 + 12 * scale
  const y = rect.top + rect.height / 2 + 46 * scale

  for (let i = 0; i < 16; i++) {
    const bubble = document.createElement('span')
    const size = 5 + Math.random() * 12
    const duration = 400 + Math.random() * 500

    bubble.className = 'fukanji-button-bubble'
    bubble.style.left = `${x}px`
    bubble.style.top = `${y}px`
    bubble.style.width = `${size}px`
    bubble.style.height = `${size}px`
    bubble.style.setProperty('--drift', `${(Math.random() - 0.5) * 160}px`)
    bubble.style.setProperty('--rise', `${-40 - Math.random() * 100}px`)
    bubble.style.animationDuration = `${duration}ms`

    document.body.appendChild(bubble)
    window.setTimeout(() => bubble.remove(), duration + 200)
  }

  const components = Array.from(kanji)
    .filter(character =>
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(character)
    )
    .flatMap(character => {
      const components = (crumbs[character] ?? [character])
        .filter(component =>
          /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u2E80-\u2FDFー]$/u.test(component)
        )

      return components.length ? components : [character]
    })

  components.forEach((component, index) => {
    const crumb = document.createElement('span')
    const angle = index / components.length * Math.PI * 2
      + Math.random() * 0.6
    const distance = 65 + Math.random() * 85
    const duration = 250 + Math.random() * 100

    crumb.className = 'fukanji-radical-crumb'
    crumb.textContent = component

    crumb.style.left = `${x}px`
    crumb.style.top = `${y}px`
    crumb.style.fontSize = `${36 + Math.random() * 16}px`
    crumb.style.setProperty('--dx', `${Math.cos(angle) * distance}px`)
    crumb.style.setProperty('--dy', `${Math.sin(angle) * distance}px`)
    crumb.style.setProperty('--spin', `${Math.random() * 360 - 180}deg`)
    crumb.style.setProperty(
      '--exit-y',
      `${-y - 120}px`
    )
    crumb.style.animationDuration = `${duration}ms`

    document.body.appendChild(crumb)
    window.setTimeout(() => crumb.remove(), descentDuration + 500)
  })

  for (let i = 0; i < (components.length ? 6 : 12); i++) {
    const fragment = document.createElement('span')

    const angle = Math.random() * Math.PI * 2
    const distance = 30 + Math.random() * 65
    const duration = 350 + Math.random() * 300

    fragment.className = 'fukanji-kanji-fragment'
    fragment.style.left = `${x}px`
    fragment.style.top = `${y}px`
    fragment.style.width = `${4 + Math.floor(Math.random() * 9)}px`
    fragment.style.height = `${4 + Math.floor(Math.random() * 12)}px`
    fragment.style.setProperty('--dx', `${Math.cos(angle) * distance}px`)
    fragment.style.setProperty('--dy', `${Math.sin(angle) * distance}px`)
    fragment.style.setProperty('--spin', `${Math.random() * 540 - 270}deg`)
    fragment.style.animationDuration = `${duration}ms`

    document.body.appendChild(fragment)
    window.setTimeout(() => fragment.remove(), duration + 200)
  }
}
