const PULSES = {
  maguro: {
    kanji: '鮪',
    color: '#709bdb',
    scale: 1,
    duration: 750,
  },
  shake: {
    kanji: '鮭',
    color: '#ff829e',
    scale: 1.15,
    duration: 850,
  },
  iruka: {
    kanji: '海豚',
    color: '#45ffe0',
    scale: 1.3,
    duration: 1000,
  },
  fugu: {
    kanji: '河豚',
    color: '#c9a7ff',
    scale: 1.5,
    duration: 1150,
  },
  fuka: {
    kanji: '鱶',
    color: '#ffd477',
    scale: 1.9,
    duration: 1400,
  },
} as const

export function spawnRarityPulse(
  shark: HTMLElement,
  rarity: string,
  reducedMotion: boolean
) {
  const config = PULSES[rarity as keyof typeof PULSES]
  if (!config) return

  const rect = shark.getBoundingClientRect()
  const pulse = document.createElement('span')

  pulse.className = 'fukanji-rarity-pulse'
  pulse.dataset.rarity = rarity
  pulse.textContent = config.kanji
  pulse.style.left = `${rect.left + rect.width / 2}px`
  pulse.style.top = `${rect.top + rect.height / 2}px`
  pulse.style.color = config.color
  pulse.style.translate = '-50% -50%'
  pulse.setAttribute('aria-hidden', 'true')

  document.body.appendChild(pulse)

  const animation = pulse.animate(
    reducedMotion
      ? [
          { opacity: 1 },
          { opacity: 1, offset: 0.7 },
          { opacity: 0 },
        ]
      : [
          {
            transform: 'scale(0.15)',
            opacity: 0,
          },
          {
            transform: `translateY(-25px) scale(${config.scale})`,
            opacity: 1,
            offset: 0.22,
          },
          {
            transform: `translateY(-45px) scale(${config.scale * 0.9})`,
            opacity: 1,
            offset: 0.55,
          },
          {
            transform: `translateY(-100px) scale(${config.scale * 1.5})`,
            opacity: 0,
          },
        ],
    {
      duration: config.duration,
      easing: 'ease-out',
      fill: 'forwards',
    }
  )

  animation.onfinish = () => pulse.remove()
  animation.oncancel = () => pulse.remove()
}
