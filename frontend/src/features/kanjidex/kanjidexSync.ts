import {
  getGameHistory,
} from '../../strokle/src/strokleStats'

const API_URL = 'http://127.0.0.1:8000'
const STORAGE_KEY = 'strokle-game-history'

function getComponentRewardKanji(
  game: ReturnType<typeof getGameHistory>[number]
) {
  const kanji = [...(game.guessedKanji ?? [])]

  if (game.boardSnapshot?.hasSutegoma) {
    const inherited = game.boardSnapshot.guesses[0]

    if (inherited) {
      kanji.push(inherited)
    }
  }

  return [...new Set(kanji)]
}

async function backfillComponentMatches() {
  const games = getGameHistory()

  const needsBackfill = games.some(game =>
    getComponentRewardKanji(game).some(
      kanji => game.componentMatchCounts?.[kanji] === undefined
    )
  )

  if (!needsBackfill) return games

  const {
    matchVGKanji,
    countMatchedComponents,
  } = await import('../../strokle/src/strokleMatcher')

  for (const game of games) {
    const counts = { ...game.componentMatchCounts }

    for (const kanji of getComponentRewardKanji(game)) {
      if (counts[kanji] !== undefined) continue

      try {
        const matches = await matchVGKanji(
          kanji,
          game.target
        )

        counts[kanji] = countMatchedComponents(matches)
      } catch {
        // Leave missing counts eligible for a future retry.
      }
    }

    game.componentMatchCounts = counts
  }

  const latestHistory = getGameHistory()
  const updatedGames = new Map(
    games.map(game => [game.id, game])
  )

  const mergedHistory = latestHistory.map(game => ({
    ...game,
    componentMatchCounts: {
      ...updatedGames.get(game.id)?.componentMatchCounts,
      ...game.componentMatchCounts,
    },
  }))

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(mergedHistory)
  )

  window.dispatchEvent(
    new CustomEvent('strokle:history-updated')
  )

  return mergedHistory
}

let pendingSync: Promise<any> | null = null

async function performSync() {
  const games = await backfillComponentMatches()

  if (!games.length) {
    return { imported: 0, received: 0 }
  }

  const response = await fetch(
    `${API_URL}/api/kanjidex/strokle/import`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        games: games.map(game => ({
          ...game,
          sutegoma: game.boardSnapshot?.hasSutegoma
            ? game.boardSnapshot.guesses[0] ?? null
            : null,
        }))
      })
    }
  )

  if (!response.ok) {
    throw new Error('Failed to synchronize Strokle history')
  }

  return response.json()
}

export async function syncStrokleHistory() {
  while (pendingSync) {
    await pendingSync
  }

  pendingSync = performSync()

  try {
    return await pendingSync
  } finally {
    pendingSync = null
  }
}