export const DEPTH_SCALE = 5
export const PIXELS_PER_METER = 4
export const DIVE_DURATION = 3000

export const CHOMP_TIME = 950

export function getDiveDuration(rarity?: string | null) {
  switch (rarity) {
    case 'maguro': return 3000
    case 'shake': return 3450
    case 'iruka': return 4500
    case 'fugu': return 5250
    case 'fuka': return 6000
    default: return DIVE_DURATION
  }
}


export const ZONE_DEPTHS = {
  shallow: 0,
  offshore: 5000,
  deep: 10000,
  abyss: 20000,
}

export function getGaugeRange(depth: number) {
  const boundaries = [
    ZONE_DEPTHS.shallow,
    ZONE_DEPTHS.offshore,
    ZONE_DEPTHS.deep,
    ZONE_DEPTHS.abyss,
    50000,
    100000,
  ]

  for (let i = 1; i < boundaries.length; i++) {
    if (depth < boundaries[i]) {
      return {
        min: boundaries[i - 1],
        max: boundaries[i],
      }
    }
  }

  const min = Math.floor(depth / 100000) * 100000
  return { min, max: min + 100000 }
}

export const TARGET_TIME_LIMIT = 20000
export const MIN_TARGET_TIME_LIMIT = 5000
export const PRESSURE_DEPTH_INTERVAL = 10000

export function getTargetTimeLimit(depth: number) {
  return Math.max(
    MIN_TARGET_TIME_LIMIT,
    TARGET_TIME_LIMIT
      - Math.floor(Math.max(0, depth) / PRESSURE_DEPTH_INTERVAL) * 1000
  )
}

// Average camera speed in pixels per millisecond.
export function getDiveSpeed(rarity?: string | null) {
  switch (rarity) {
    case 'maguro': return 0.6
    case 'shake': return 1
    case 'iruka': return 7000 / (4500 - CHOMP_TIME)
    case 'fugu': return 10000 / (5250 - CHOMP_TIME)
    case 'fuka': return 17000 / (6000 - CHOMP_TIME)
    default: return 3
  }
}
