import { useEffect, useState } from 'react'
import '../flashcards/FlashcardModal.css'
import './Collections.css'

type CollectionRenameModalProps = {
  type: 'set' | 'group'
  id: number
  currentName: string
  onClose: () => void
  onSuccess: (name: string) => void
}

function CollectionRenameModal({
  type,
  id,
  currentName,
  onClose,
  onSuccess,
}: CollectionRenameModalProps) {
  const [name, setName] = useState(currentName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isSet = type === 'set'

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

  async function handleRename() {
    const trimmedName = name.trim()

    if (!trimmedName || busy) return

    setBusy(true)
    setError('')

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/${isSet ? 'sets' : 'groups'}/${id}/rename`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(
            isSet
              ? { title: trimmedName }
              : { name: trimmedName }
          ),
        }
      )

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Could not rename')
      }

      onSuccess(trimmedName)
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Could not rename'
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
        aria-labelledby="collection-rename-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          handleRename()
        }}
      >
        <div className="flashcard-modal-header">
          <h2 id="collection-rename-title">
            Rename {isSet ? 'set' : 'collection'}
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
          {isSet ? 'Set name' : 'Collection name'}

          <input
            autoFocus
            value={name}
            disabled={busy}
            onChange={(event) => {
              setName(event.target.value)
              setError('')
            }}
            onFocus={(event) => event.target.select()}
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
            disabled={
              busy ||
              !name.trim() ||
              name.trim() === currentName
            }
          >
            {busy ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default CollectionRenameModal