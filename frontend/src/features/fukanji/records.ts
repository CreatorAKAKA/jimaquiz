import type { GameMode, GuessResult, RejectedGuess } from './types'

const API = 'http://localhost:8000/api/fukanji'

export type DiveRecord = {
  mode: GameMode
  depth: number
  word_count: number
  fuka_count: number
  achieved_at: string
}

export type DiveRecords = Record<GameMode, DiveRecord | null>

export type CompletionResult = {
  new_record: boolean
  record: DiveRecord | null
  total_xp: number
  depth_xp: number
  kanji_xp: Record<string, number>
  first_use_count: number
}

export async function loadDiveRecords(): Promise<DiveRecords> {
  const response = await fetch(`${API}/records`)

  if (!response.ok) {
    throw new Error('Unable to load dive records')
  }

  return response.json()
}

export async function completeDive(
  diveId: string,
  mode: GameMode,
  history: GuessResult[],
  failedTarget?: string,
  rejectedGuesses: RejectedGuess[] = []
): Promise<CompletionResult> {
  const response = await fetch(`${API}/complete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      dive_id: diveId,
      failed_target: failedTarget,
      rejected_guesses: rejectedGuesses,
      mode,
      answers: [...history].reverse().map(guess => ({
        target: guess.target,
        word: guess.word,
      })),
    }),
  })

  if (!response.ok) {
    throw new Error('Unable to save dive record')
  }

  return response.json()
}
