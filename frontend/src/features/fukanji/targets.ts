import targetPools from './targetPools.json'
import jlptTargetPools from './jlptTargetPools.json'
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
  encountered: ReadonlySet<string> = new Set<string>(),
  mode: 'original' | 'jlpt' = 'original'
): string | null {
  const zone = getZone(depth)

  const pool = mode === 'jlpt'
    ? jlptTargetPools[zone.name as keyof typeof jlptTargetPools]
    : zone.kanji

  const candidates = [...pool]
    .filter(kanji => !encountered.has(kanji))

  if (candidates.length === 0) return null

  return candidates[
    Math.floor(Math.random() * candidates.length)
  ]
}