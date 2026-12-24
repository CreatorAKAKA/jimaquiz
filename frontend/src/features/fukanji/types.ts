import type { Rarity } from './rarity'

export type GameMode = 'original' | 'jlpt'

export type GuessResult = {
  mode?: GameMode
  jlpt_level?: string | null
  rarity_source?: 'corpus' | 'jlpt' | 'outside_jlpt'
  valid: boolean
  reason?: string
  word?: string
  scoring_entry_id?: number
  depth?: number
  base_depth?: number
  multiplier?: number
  frequency?: number | null
  frequency_source?: string
  rarity_percentile?: number | null
  rarity?: Rarity
  fuka?: boolean
  target?: string
}


export type RejectedGuess = {
  target: string
  word: string
  reason: string
}
