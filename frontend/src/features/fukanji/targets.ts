import targetPools from './targetPools.json'
import { ZONE_DEPTHS } from './depthConfig'


const TARGET_POOLS = [
  {
    minDepth: ZONE_DEPTHS.shallow,
    name: '浅瀬',
    kanji: targetPools['浅瀬']
  },
  {
    minDepth: ZONE_DEPTHS.offshore,
    name: '沖合',
    kanji: targetPools['沖合']
  },
  {
    minDepth: ZONE_DEPTHS.deep,
    name: '深海',
    kanji: targetPools['深海']
  },
  {
    minDepth: ZONE_DEPTHS.abyss,
    name: '深淵',
    kanji: targetPools['深淵']
  }
]

export function getZone(depth: number) {
  return [...TARGET_POOLS]
    .reverse()
    .find(pool => depth >= pool.minDepth)!
}

export function getNextTarget(
  depth: number,
  currentTarget = ''
): string {
  const candidates = [...getZone(depth).kanji]
    .filter(kanji => kanji !== currentTarget)

  return candidates[
    Math.floor(Math.random() * candidates.length)
  ]
}