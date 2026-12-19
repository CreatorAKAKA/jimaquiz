const TARGET_POOLS = [
  {
    minDepth: 0,
    name: '浅瀬',
    kanji: '日月人水火木山川食学心生大手目言'
  },
  {
    minDepth: 500,
    name: '沖合',
    kanji: '深夢影舞星花雪風光夜海恋空音旅'
  },
  {
    minDepth: 1500,
    name: '深海',
    kanji: '憂幻霧魂鬼幽闇涙刃暁翼誓滅'
  },
  {
    minDepth: 3000,
    name: '深淵',
    kanji: '鬱璧朕璽爾遡曖憬慄彙'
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