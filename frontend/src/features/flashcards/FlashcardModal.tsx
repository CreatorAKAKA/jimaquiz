import { useEffect, useState, useRef } from 'react'
import type {
  CollectionGroup,
  FlashcardStatus
} from '../dictionary/useDictionaryFlashcards'
import './FlashcardModal.css'

type FlashcardModalProps = {
  word: string
  reading: string | null
  status: FlashcardStatus | undefined
  groups: CollectionGroup[]
  quickSaveSet: number | null
  busy: boolean
  error: string
  onSave: (setIds: number[]) => Promise<boolean>
  onQuickSaveChange: (setId: number | null) => void
  onClose: () => void
}

export default function FlashcardModal({
  word,
  reading,
  status,
  groups,
  quickSaveSet,
  busy,
  error,
  onSave,
  onQuickSaveChange,
  onClose
}: FlashcardModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose()
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, busy])

  const savedSets = status?.set_ids ?? []
  const review = status?.review

  const [draftSets, setDraftSets] = useState<number[]>([])
  const [expandedGroups, setExpandedGroups] = useState<number[]>([])

  const initialized = useRef(false)

  useEffect(() => {
    if (status && !initialized.current) {
      setDraftSets([...status.set_ids])
      initialized.current = true
    }
  }, [status])

  const changeCount =
    draftSets.filter(id => !savedSets.includes(id)).length +
    savedSets.filter(id => !draftSets.includes(id)).length

  function toggleGroup(groupId: number) {
    setExpandedGroups(previous =>
      previous.includes(groupId)
        ? previous.filter(id => id !== groupId)
        : [...previous, groupId]
    )
  }

  function toggleDraftSet(setId: number) {
    setDraftSets(previous =>
      previous.includes(setId)
        ? previous.filter(id => id !== setId)
        : [...previous, setId]
    )
  }

  async function handleSave() {
    const success = await onSave(draftSets)

    if (success) {
      onClose()
    }
  }

  function formatDate(value: string) {
    return new Date(value).toLocaleDateString()
  }

  return (
    <div
      className="flashcard-overlay"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        className="flashcard-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Manage flashcard"
        onClick={event => event.stopPropagation()}
      >
        <div className="flashcard-modal-header">
          <h2>Manage Flashcard</h2>

          <button
            className="flashcard-close"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="flashcard-headword">
          <span>{reading}</span>
          <strong>{word}</strong>
        </div>

        <div className="flashcard-review">
          <strong>
            {!status
              ? 'Loading...'
              : review
                ? 'Review progress'
                : 'Not yet reviewed'}
          </strong>

          {review && (
            <>
              <span>
                Reviews: {review.review_count}
              </span>
              <span>
                Last reviewed: {formatDate(review.last_reviewed_at)}
              </span>
              <span>
                Next review: {formatDate(review.due_at)}
              </span>
            </>
          )}
        </div>

        <div className="flashcard-section-title">
          <h3>Collections</h3>
          <span>Saved in {savedSets.length} sets</span>
        </div>

        <div className="flashcard-collections">
          {groups.map(group => {
            const expanded = expandedGroups.includes(group.id)

            const selectedCount = group.sets.filter(
              set => draftSets.includes(set.id)
            ).length

            return (
              <div
                className="flashcard-group"
                key={group.id}
              >
                <button
                  className="flashcard-group-header"
                  aria-expanded={expanded}
                  onClick={() => toggleGroup(group.id)}
                >
                  <span className="flashcard-group-arrow">
                    {expanded ? '▾' : '▸'}
                  </span>

                  <span>{group.name}</span>

                  <span className="flashcard-group-count">
                    {selectedCount}/{group.sets.length}
                  </span>
                </button>

                {expanded && (
                  <div className="flashcard-group-sets">
                    {group.sets.map(set => (
                      <label
                        className="flashcard-set"
                        key={set.id}
                      >
                        <input
                          type="checkbox"
                          checked={draftSets.includes(set.id)}
                          disabled={busy || !status}
                          onChange={() => toggleDraftSet(set.id)}
                        />

                        <span>{set.title}</span>

                        {quickSaveSet === set.id && (
                          <span className="flashcard-favorite">
                            ★
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div className="flashcard-quick-save">
          <h3>★ Quick-save set</h3>

          <select
            value={quickSaveSet ?? ''}
            onChange={event =>
              onQuickSaveChange(
                event.target.value
                  ? Number(event.target.value)
                  : null
              )
            }
          >
            <option value="">Select a default set</option>

            {groups.map(group => (
              <optgroup
                key={group.id}
                label={group.name}
              >
                {group.sets.map(set => (
                  <option key={set.id} value={set.id}>
                    {set.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <p>
            Use the star in the dictionary to quickly add
            or remove vocabulary from this set.
          </p>
        </div>

        {error && (
          <p className="flashcard-error">{error}</p>
        )}
        <div className="flashcard-footer">
          <span className="flashcard-pending">
            {changeCount === 0
              ? 'No unsaved changes'
              : `${changeCount} pending ${changeCount === 1 ? 'change' : 'changes'}`}
          </span>

          <button
            className="flashcard-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            className="flashcard-save"
            disabled={busy || !status || changeCount === 0}
            onClick={handleSave}
          >
            {busy ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}