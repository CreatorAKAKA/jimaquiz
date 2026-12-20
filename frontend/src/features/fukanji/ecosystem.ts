import { getRandomFish } from './fish'
import { getRandomCreature } from './creatures'
import { DEPTH_SCALE } from './depthConfig'



export const HABITATS = [
  { name: 'small-fish', start: 0, peak: 0, end: 1200, weight: 10 },
  { name: 'large-fish', start: 100, peak: 500, end: 1800, weight: 6 },
  { name: 'swordfish', start: 200, peak: 600, end: 1800, weight: 3 },
  { name: 'jellyfish', start: 300, peak: 1000, end: 3500, weight: 5 },
  { name: 'shrimp', start: 500, peak: 1200, end: 4000, weight: 3 },
  { name: 'squid', start: 800, peak: 1800, end: 5000, weight: 5 },
  { name: 'sawshark', start: 1200, peak: 2500, end: 5000, weight: 3 },
  { name: 'anglerfish', start: 2000, peak: 4000, end: Infinity, weight: 5 },
].map(habitat => ({
  ...habitat,
  start: habitat.start * DEPTH_SCALE,
  peak: habitat.peak * DEPTH_SCALE,
  end: habitat.end * DEPTH_SCALE,
}))

export function getHabitatWeight(
  habitat: typeof HABITATS[number],
  depth: number
): number {
  const { start, peak, end, weight } = habitat

  if (depth < start || depth >= end) return 0

  if (depth < peak) {
    return weight * (depth - start) / (peak - start)
  }

  if (end === Infinity) return weight

  return weight * (end - depth) / (end - peak)
}

export function getRandomHabitat(depth: number) {
  const weights = HABITATS.map(habitat =>
    getHabitatWeight(habitat, depth)
  )

  let roll = Math.random() *
    weights.reduce((sum, weight) => sum + weight, 0)

  for (let i = 0; i < HABITATS.length; i++) {
    if (weights[i] === 0) continue

    roll -= weights[i]

    if (roll <= 0) return HABITATS[i].name
  }

  return 'anglerfish'
}

export function getMarineSpecies(depth: number) {
  const habitat = getRandomHabitat(depth)

  if (habitat === 'small-fish') {
    return getRandomFish('small')
  }

  if (habitat === 'large-fish') {
    return getRandomFish('large')
  }

  return getRandomCreature(habitat)
}