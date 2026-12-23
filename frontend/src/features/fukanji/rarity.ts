export type Rarity =
  | 'fuka'
  | 'fugu'
  | 'iruka'
  | 'shake'
  | 'maguro'

const RARITY_LABELS: Record<Rarity, string> = {
  fuka: '鱶',
  fugu: 'フグ',
  iruka: 'イルカ',
  shake: 'シャケ',
  maguro: 'マグロ',
}

export function getRarity(rarity?: Rarity) {
  return rarity ? RARITY_LABELS[rarity] : '—'
}

export function isRare(rarity?: Rarity) {
  return (
    rarity === 'fuka' ||
    rarity === 'fugu' ||
    rarity === 'iruka'
  )
}
