import { useState, useEffect, useRef } from 'react'

const API = 'http://127.0.0.1:8000'
const QUICK_SAVE_KEY = 'jimaquiz-quick-save-set'

export type CollectionGroup = {
  id: number
  name: string
  sets: {
    id: number
    title: string
  }[]
}

export type FlashcardStatus = {
  word_id: number | null
  set_ids: number[]
  review: {
    due_at: string
    last_reviewed_at: string
    review_count: number
    lapses: number
    state: string
  } | null
}

export function useDictionaryFlashcards(entryIds: number[]) {
  const [groups, setGroups] = useState<CollectionGroup[]>([])
  const [statuses, setStatuses] = useState<
    Record<number, FlashcardStatus>
  >({})
  const [busyEntry, setBusyEntry] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [quickSaveSet, setQuickSaveSet] = useState<number | null>(() => {
    const saved = localStorage.getItem(QUICK_SAVE_KEY)
    return saved ? Number(saved) : null
  })

  const pending = useRef(false)

  const entryKey = [...new Set(entryIds)]
    .sort((a, b) => a - b)
    .join(',')

  useEffect(() => {
    const controller = new AbortController()

    async function loadCollections() {
      try {
        const response = await fetch(
          `${API}/api/collections`,
          { signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error('Could not load collections')
        }

        const data: CollectionGroup[] = await response.json()
        setGroups(data)

        const saved = Number(
          localStorage.getItem(QUICK_SAVE_KEY)
        )

        const exists = data.some(group =>
          group.sets.some(set => set.id === saved)
        )

        if (!exists) {
          localStorage.removeItem(QUICK_SAVE_KEY)
          setQuickSaveSet(null)
        }
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not load collections')
        }
      }
    }

    loadCollections()

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!entryKey) return

    const controller = new AbortController()

    async function loadStatuses() {
      try {
        const response = await fetch(
          `${API}/api/dictionary/status/batch`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              entry_ids: entryKey.split(',').map(Number)
            }),
            signal: controller.signal
          }
        )

        if (!response.ok) {
          throw new Error('Could not load flashcard status')
        }

        const data = await response.json()
        setStatuses(data)
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not load flashcard status')
        }
      }
    }

    loadStatuses()

    return () => controller.abort()
  }, [entryKey])

  function changeQuickSaveSet(setId: number | null) {
    setQuickSaveSet(setId)

    if (setId === null) {
      localStorage.removeItem(QUICK_SAVE_KEY)
    } else {
      localStorage.setItem(
        QUICK_SAVE_KEY,
        String(setId)
      )
    }
  }

  async function toggleMembership(
    entryId: number,
    setId: number
  ) {
    if (pending.current || !statuses[entryId]) return

    pending.current = true
    setBusyEntry(entryId)
    setError('')

    try {
      const alreadySaved =
        statuses[entryId].set_ids.includes(setId)

      const action = alreadySaved ? 'remove' : 'save'

      const response = await fetch(
        `${API}/api/dictionary/${action}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            entry_id: entryId,
            set_id: setId
          })
        }
      )

      if (!response.ok) {
        throw new Error('Could not update flashcard')
      }

      const statusResponse = await fetch(
        `${API}/api/dictionary/status?entry_id=${entryId}`
      )

      if (!statusResponse.ok) {
        throw new Error('Could not refresh flashcard status')
      }

      const updated: FlashcardStatus =
        await statusResponse.json()

      setStatuses(previous => ({
        ...previous,
        [entryId]: updated
      }))
    } catch {
      setError('Could not update flashcard. Refresh to verify its status.')
    } finally {
      pending.current = false
      setBusyEntry(null)
    }
  }

  async function saveMemberships(
    entryId: number,
    setIds: number[]
  ): Promise<boolean> {
    if (pending.current) return false

    pending.current = true
    setBusyEntry(entryId)
    setError('')

    try {
      const response = await fetch(
        `${API}/api/dictionary/memberships`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            entry_id: entryId,
            set_ids: setIds
          })
        }
      )

      if (!response.ok) {
        throw new Error('Could not save memberships')
      }

      const data: { status: FlashcardStatus } =
        await response.json()

      setStatuses(previous => ({
        ...previous,
        [entryId]: data.status
      }))

      return true
    } catch {
      setError('Could not save collection changes.')
      return false
    } finally {
      pending.current = false
      setBusyEntry(null)
    }
  }

  return {
    groups,
    statuses,
    quickSaveSet,
    changeQuickSaveSet,
    toggleMembership,
    saveMemberships,
    busyEntry,
    error
  }
}