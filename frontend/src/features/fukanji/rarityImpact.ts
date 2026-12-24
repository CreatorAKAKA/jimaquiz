export function spawnRarityImpact(
  shark: HTMLElement,
  stage: number,
  reducedMotion: boolean,
  multiplier: number
) {
  if (reducedMotion) return

  const rect = shark.getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2

  // Brief impact silhouette.
  const flash = document.createElement('div')
  flash.className = 'fukanji-impact-flash'
  flash.style.left = `${x}px`
  flash.style.top = `${y}px`

  document.body.appendChild(flash)

  const impact = flash.animate(
    [
      { transform: 'scale(0.4)', opacity: 0 },
      { transform: 'scale(1)', opacity: 0.9, offset: 0.12 },
      { transform: 'scale(1.8)', opacity: 0 },
    ],
    {
      duration: 220,
      easing: 'ease-out',
    }
  )

  impact.onfinish = () => flash.remove()
  impact.oncancel = () => flash.remove()

  // Physical recoil.
  shark.animate(
    [
      { scale: '0.9' },
      { scale: '1.22', offset: 0.25 },
      { scale: '0.97', offset: 0.65 },
      { scale: '1' },
    ],
    {
      duration: 280,
      easing: 'ease-out',
    }
  )

  // Identical preliminary sparkle bursts.
  const count = stage === 1 ? 24 : 40

  for (let i = 0; i < count; i++) {
    const spark = document.createElement('span')
    const angle = i / count * Math.PI * 2
    const distance = 65 + Math.random() * 125
    const sizeScale = Math.min(
      2.5, 1 + Math.max(0, multiplier - 1) * 0.375
    )
    const size = (8 + Math.random() * 10) * sizeScale

    spark.className = 'fukanji-awakening-spark'
    spark.style.left = `${x}px`
    spark.style.top = `${y}px`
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
      multiplier >= 5
        ? colors[Math.floor(Math.random() * colors.length)]
        : '#ffffff'

    document.body.appendChild(spark)

    const animation = spark.animate(
      [
        {
          transform: 'scale(0)',
          opacity: 1,
        },
        {
          transform: `translate(
            ${Math.cos(angle) * distance}px,
            ${Math.sin(angle) * distance}px
          ) scale(1)`,
          opacity: 1,
          offset: 0.3,
        },
        {
          transform: `translate(
            ${Math.cos(angle) * distance * 1.5}px,
            ${Math.sin(angle) * distance * 1.5 - 80}px
          ) rotate(90deg) scale(0.2)`,
          opacity: 0,
        },
      ],
      {
        duration: 500 + Math.random() * 200,
        easing: 'ease-out',
      }
    )

    animation.onfinish = () => spark.remove()
    animation.oncancel = () => spark.remove()
  }
}
