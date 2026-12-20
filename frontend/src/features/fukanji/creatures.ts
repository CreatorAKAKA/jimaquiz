const sprites = import.meta.glob<string>(
  './assets/creature-*.png',
  { eager: true, query: '?url', import: 'default' }
)

function sprite(name: string) {
  return sprites[`./assets/creature-${name}.png`]
}

export const CREATURE_SPECIES = [
  {
    name: 'swordfish',
    image: sprite('swordfish'),
    width: 48,
    height: 32,
    frames: 8,
    rows: 1,
    variants: 1,
    swimDuration: 1.4,
  },
  {
    name: 'jellyfish',
    image: sprite('jellyfish'),
    width: 32,
    height: 16,
    frames: 4,
    rows: 2,
    variants: 2,
    swimDuration: 2.4,
  },
  {
    name: 'shrimp',
    image: sprite('shrimp'),
    width: 16,
    height: 32,
    frames: 4,
    rows: 1,
    variants: 1,
    swimDuration: 1.2,
  },
  {
    name: 'squid',
    image: sprite('squid'),
    width: 32,
    height: 16,
    frames: 4,
    rows: 2,
    variants: 2,
    swimDuration: 1.6,
  },
  {
    name: 'sawshark',
    image: sprite('sawshark'),
    width: 48,
    height: 32,
    frames: 8,
    rows: 2,
    variants: 1,
    swimDuration: 3.2,
  },
  {
    name: 'anglerfish',
    image: sprite('anglerfish'),
    width: 32,
    height: 32,
    frames: 8,
    rows: 2,
    variants: 1,
    swimDuration: 3.6,
  },
]

export function getRandomCreature(name?: string) {
  const pool = CREATURE_SPECIES.filter(
    species => !name || species.name === name
  )

  const species = pool[
    Math.floor(Math.random() * pool.length)
  ]

  return {
    ...species,
    width: species.width * 3,
    height: species.height * 3,
    variant: Math.floor(Math.random() * species.variants),
  }
}