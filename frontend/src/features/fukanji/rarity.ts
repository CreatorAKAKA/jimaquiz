export function getRarity(
  percentile?: number | null,
  fuka?: boolean
) {
  if (fuka) return '鱶'
  if ((percentile ?? 0) >= 0.70) return 'フグ'
  if ((percentile ?? 0) >= 0.45) return 'イルカ'
  if ((percentile ?? 0) >= 0.20) return 'シャケ'
  return 'マグロ'
}

export function isRare(
  percentile?: number | null,
  fuka?: boolean
) {
  return !!fuka || (percentile ?? 0) >= 0.45
}