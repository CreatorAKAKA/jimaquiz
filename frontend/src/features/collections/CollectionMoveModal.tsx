import { useEffect, useState } from 'react'
import '../flashcards/FlashcardModal.css'
import './Collections.css'

type CollectionGroup = {
  id: number
  name: string
  sets: { id: number; title: string }[]
}

type CollectionMoveModalProps = {
  setId: number
  title: string
  currentGroupId: number
  groups: CollectionGroup[]
  onClose: () => void
  onSuccess: (groupId: number) => void
}

function CollectionMoveModal({
  setId,
  title,
  currentGroupId,
  groups,
  onClose,
  onSuccess,
}: CollectionMoveModalProps) {
  const [targetGroupId, setTargetGroupId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [busy, onClose])

  async function handleMove() {
    if (
      targetGroupId === null ||
      targetGroupId === currentGroupId ||
      busy
    ) return

    setBusy(true)
    setError('')

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/sets/${setId}/move`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            group_id: targetGroupId,
          }),
        }
      )

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Could not move set')
      }

      onSuccess(targetGroupId)
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Could not move set'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="flashcard-overlay"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <form
        className="flashcard-modal collection-management-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="collection-move-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          handleMove()
        }}
      >
        <div className="flashcard-modal-header">
          <h2 id="collection-move-title">Move set</h2>

          <button
            type="button"
            className="flashcard-close"
            aria-label="Close"
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="collection-move-heading">
          <span>Moving</span>
          <strong>{title}</strong>
        </div>

        <div className="collection-move-label">
          Destination collection
        </div>

        <div className="collection-move-options">
          {groups.map((group) => {
            const isCurrent = group.id === currentGroupId

            const hasConflict = group.sets.some(
              (set) => set.title === title && set.id !== setId
            )

            return (
              <label
                key={group.id}
                className={`collection-move-option ${
                  isCurrent || hasConflict ? 'is-disabled' : ''
                } ${
                  targetGroupId === group.id ? 'is-selected' : ''
                }`}
              >
                <input
                  type="radio"
                  name="destination-collection"
                  checked={targetGroupId === group.id}
                  disabled={busy || isCurrent || hasConflict}
                  onChange={() => {
                    setTargetGroupId(group.id)
                    setError('')
                  }}
                />

                <span className="collection-move-name">
                  {group.name}
                </span>

                {isCurrent ? (
                  <small>Current collection</small>
                ) : hasConflict ? (
                  <small>Duplicate name</small>
                ) : (
                  <small>{group.sets.length} sets</small>
                )}
              </label>
            )
          })}
        </div>

        <p className="collection-management-note">
          Vocabulary, images, and study progress will be preserved.
        </p>

        {error && (
          <p className="flashcard-error" role="alert">
            {error}
          </p>
        )}

        <div className="collection-management-actions">
          <button
            type="button"
            className="collection-management-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="collection-management-confirm"
            disabled={busy || targetGroupId === null}
          >
            {busy ? 'Moving...' : 'Move set'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default CollectionMoveModal