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
    }
  }
)

export function getRandomFish() {
  const pool = FISH_SPECIES.filter(
    fish => fish.name !== 'fish2-Green'
  )

  if (Math.random() < 0.02) {
    return FISH_SPECIES.find(
      fish => fish.name === 'fish2-Green'
    )!
  }

  return pool[Math.floor(Math.random() * pool.length)]
}