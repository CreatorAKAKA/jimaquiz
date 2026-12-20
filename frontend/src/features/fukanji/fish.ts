const sprites = import.meta.glob<string>('./assets/fish*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const FISH_SPECIES = Object.entries(sprites).map(
  ([path, image]) => {
    const wide = path.includes('fish2-') || path.includes('fish3-')

    return {
      name: path.split('/').pop()!.replace('.png', ''),
      image,
      width: wide ? 96 : 48,
      height: 48,
      frames: 8,
      rows: 4,
      variant: 0,
      swimDuration: 1.2,
    }
  }
)

export function getRandomFish(
  size?: 'small' | 'large'
) {
  const candidates = FISH_SPECIES.filter(fish => {
    if (size === 'small') return fish.width === 48
    if (size === 'large') return fish.width === 96
    return true
  })

  const green = candidates.find(
    fish => fish.name === 'fish2-Green'
  )

  if (green && Math.random() < 0.02) {
    return green
  }

  const pool = candidates.filter(
    fish => fish.name !== 'fish2-Green'
  )

  return pool[Math.floor(Math.random() * pool.length)]
}