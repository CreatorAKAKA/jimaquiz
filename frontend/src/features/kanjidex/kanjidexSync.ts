import { getGameHistory } from '../../strokle/src/strokleStats'

const API_URL = 'http://127.0.0.1:8000'

export async function syncStrokleHistory() {
  const games = getGameHistory()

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
      body: JSON.stringify({ games })
    }
  )

  if (!response.ok) {
    throw new Error('Failed to synchronize Strokle history')
  }

  return response.json()
}