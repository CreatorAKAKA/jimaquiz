import type { GuessResult } from './types'

export function getMultiplierState(
  history: readonly GuessResult[]
) {
  let multiplier = 1
  let peakMultiplier = 1
  let nonFukaCount = 0

  // History is stored newest-first.
  for (const guess of [...history].reverse()) {
    if (!guess.valid) continue

    if (guess.rarity === 'fuka') {
      multiplier += 1
      peakMultiplier = Math.max(peakMultiplier, multiplier)
      nonFukaCount = 0
    } else {
      nonFukaCount += 1

      if (nonFukaCount >= 2) {
        multiplier = Math.max(1, multiplier - 1)
        nonFukaCount = 0
      }
    }
  }

  return { multiplier, nonFukaCount, peakMultiplier }
}
