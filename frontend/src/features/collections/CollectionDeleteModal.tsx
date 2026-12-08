import { useEffect, useState } from 'react'
import '../flashcards/FlashcardModal.css'
import './Collections.css'

type CollectionDeleteModalProps = {
  type: 'set' | 'group'
  id: number
  name: string
  setCount?: number
  onClose: () => void
  onSuccess: () => void
}

function CollectionDeleteModal({
  type,
  id,
  name,
  setCount = 0,
  onClose,
  onSuccess,
}: CollectionDeleteModalProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isSet = type === 'set'
  const itemType = isSet ? 'set' : 'collection'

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

  async function handleDelete() {
    if (busy) return

    setBusy(true)
    setError('')

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/${isSet ? 'sets' : 'groups'}/${id}`,
        {
          method: 'DELETE',
        }
      )

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Could not delete')
      }

      onSuccess()
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Could not delete'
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
      <div
        className="flashcard-modal collection-management-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="collection-delete-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flashcard-modal-header">
          <h2 id="collection-delete-title">
            Delete {itemType}
          </h2>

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

        <p className="collection-delete-message">
          Are you sure you want to delete <strong>{name}</strong>?
        </p>

        {!isSet && setCount > 0 && (
          <div className="collection-delete-warning">
            This will also delete all {setCount}{' '}
            {setCount === 1 ? 'set' : 'sets'} in this collection.
          </div>
        )}

        <p className="collection-management-note">
          Your vocabulary, screenshot contexts, and study
          progress will be preserved. This action cannot
          be undone.
        </p>

        {error && (
          <p className="flashcard-error" role="alert">
            {error}
          </p>
        )}

        <div className="collection-management-actions">
          <button
            type="button"
            autoFocus
            className="collection-management-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="button"
            className="collection-management-confirm"
            disabled={busy}
            onClick={handleDelete}
          >
            {busy ? 'Deleting...' : `Delete ${itemType}`}
          </button>
        </div>
      </div>
    </div>
  )
}

export default CollectionDeleteModal