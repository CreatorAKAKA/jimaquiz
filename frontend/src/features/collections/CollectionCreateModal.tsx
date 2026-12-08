import { useEffect, useState } from 'react'
import '../flashcards/FlashcardModal.css'
import './Collections.css'

type CollectionCreateModalProps = {
  type: 'set' | 'group'
  groupId?: number
  onClose: () => void
  onSuccess: (id: number, name: string) => void
}

function CollectionCreateModal({
  type,
  groupId,
  onClose,
  onSuccess,
}: CollectionCreateModalProps) {
  const [name, setName] = useState('')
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

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault()

    const trimmedName = name.trim()

    if (!trimmedName || busy) return

    if (isSet && groupId == null) {
      setError('Collection not found')
      return
    }

    setBusy(true)
    setError('')

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/${isSet ? 'sets' : 'groups'}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(
            isSet
              ? {
                  group_id: groupId,
                  title: trimmedName,
                  strict: true,
                }
              : {
                  name: trimmedName,
                  strict: true,
                }
          ),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || `Could not create ${itemType}`
        )
      }

      onSuccess(
        data.id,
        isSet ? data.title : data.name
      )
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : `Could not create ${itemType}`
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
        aria-labelledby="collection-create-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleCreate}
      >
        <div className="flashcard-modal-header">
          <h2 id="collection-create-title">
            New {itemType}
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

        <label className="collection-management-field">
          <span>{isSet ? 'Set name' : 'Collection name'}</span>

          <input
            autoFocus
            type="text"
            value={name}
            placeholder={`Enter ${itemType} name`}
            disabled={busy}
            onChange={(event) => {
              setName(event.target.value)
              setError('')
            }}
          />
        </label>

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
            disabled={busy || !name.trim()}
          >
            {busy ? 'Creating...' : `Create ${itemType}`}
          </button>
        </div>
      </form>
    </div>
  )
}

export default CollectionCreateModal