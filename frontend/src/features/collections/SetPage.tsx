
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { toHiragana } from 'wanakana'
import './SetPage.css'
import ProgressBadges, {
  type SetProgress,
  type MasteryFilter,
} from '../../components/ProgressBadges'
import VocabularyBadges from '../../components/VocabularyBadges'
import type { CollectionGroup } from '../dictionary/useDictionaryFlashcards'
import '../flashcards/FlashcardModal.css'


type SetWord = {
  id: number
  word: string
  reading: string
  entry_id: number | null
  jlpt_levels: string[]
  usefulness: number | null
  meanings: string[][]
  added_at: string | null
  screenshot_id: number | null
  contexts: {
    screenshot_id: number
    sentence: string
    surface: string
  }[]
  last_reviewed_at: string | null
  due_at: string | null
  review_state: string
}

function WordPreview({word, onOpen}: {word: SetWord
  onOpen: () => void}) {
  const [contextIndex, setContextIndex] = useState(0)

  const contexts = word.contexts ?? []
  const context = contexts[contextIndex]

  return (
    <div className="set-word-preview">
      <strong
        className="set-word-link"
        role="link"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={event => {
          if (event.key === 'Enter') onOpen()
        }}
      >
        {word.word}
      </strong>

      {contexts.length > 1 && (
        <span className="set-context-count">
          {contexts.length}
        </span>
      )}

      {context && (
        <div className="set-word-popup">
          <img
            src={`http://127.0.0.1:8000/api/screenshots/${context.screenshot_id}`}
            alt={`Screenshot for ${word.word}`}
          />

          <p className="set-context-sentence">
            {context.surface
              ? context.sentence.split(context.surface).map((part, index) => (
                  <span key={index}>
                    {index > 0 && (
                      <mark className="set-context-highlight">
                        {context.surface}
                      </mark>
                    )}
                    {part}
                  </span>
                ))
              : context.sentence}
          </p>

          {contexts.length > 1 && (
            <div className="set-context-navigation">
              <button
                type="button"
                disabled={contextIndex === 0}
                onClick={() => setContextIndex((index) => index - 1)}
              >
                ←
              </button>

              <span>
                {contextIndex + 1} / {contexts.length}
              </span>

              <button
                type="button"
                disabled={contextIndex === contexts.length - 1}
                onClick={() => setContextIndex((index) => index + 1)}
              >
                →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function formatDueDate(dueAt: string | null, now: number): string {
  if (!dueAt) return 'New'

  const due = new Date(dueAt).getTime()
  if (Number.isNaN(due)) return 'Unknown'

  const remaining = due - now

  if (remaining <= 0) return 'Due now'

  const hours = remaining / 3600000

  if (hours < 1) return '< 1h'
  if (hours < 24) return `In ${Math.ceil(hours)}h`

  return `In ${Math.ceil(hours / 24)}d`
}

function formatAddedDate(addedAt: string | null): string {
  if (!addedAt) return '—'

  const date = new Date(
    addedAt.includes('T') ? addedAt : addedAt.replace(' ', 'T') + 'Z'
  )

  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

type SortKey =
  | 'added_at'
  | 'last_reviewed_at'
  | 'due_at'

type SetPageProps = {
  setId: number
  title: string
  onBack: () => void
  onStudy: (setId: number) => void
  navigate: (path: string) => void
}

function SetPage({setId, title, onBack, onStudy, navigate}: SetPageProps) {

  const [words, setWords] = useState<SetWord[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedWordIds, setSelectedWordIds] =
    useState<Set<number>>(new Set())
  const [bulkAction, setBulkAction] =
    useState<'copy' | 'move' | 'remove' | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState('')
  const [targetSetId, setTargetSetId] =
    useState<number | null>(null)
  const [groups, setGroups] = useState<CollectionGroup[]>([])
  const [expandedGroups, setExpandedGroups] =
    useState<number[]>([])
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('added_at')
  const [sortDirection, setSortDirection] =
    useState<'asc' | 'desc'>('desc')
  const [masteryFilter, setMasteryFilter] =
    useState<MasteryFilter | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now)
  const [refreshVersion, setRefreshVersion] = useState(0)

  const [imageVersion, setImageVersion] = useState(0)
  const [draggingImage, setDraggingImage] = useState<'banner' | 'cover' | null>(null)
  const [editingImage, setEditingImage] = useState<'banner' | 'cover' | null>(null)
  const [editorZoom, setEditorZoom] = useState(1)
  const [editorPosition, setEditorPosition] = useState({ x: 0, y: 0 })
  const [editorError, setEditorError] = useState('')
  const [savingImage, setSavingImage] = useState(false)
  const [progress, setProgress] = useState<SetProgress | null>(null)
  
  const editorCanvasRef = useRef<HTMLCanvasElement>(null)
  const editorImageRef = useRef<HTMLImageElement | null>(null)
  const editorDragRef = useRef<{ x: number; y: number } | null>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
    useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 60000)

    return () => clearInterval(timer)
  }, [])
  
  const imageUrl = (type: 'banner' | 'cover') =>
  `http://127.0.0.1:8000/api/collections/sets/${setId}/images/${type}?v=${imageVersion}`
  
  async function uploadImage(
  type: 'banner' | 'cover',
  file: File
  ) {
  const formData = new FormData()
  formData.append('file', file)
  
  try {
      const response = await fetch(
      `http://127.0.0.1:8000/api/collections/sets/${setId}/images/${type}`,
      {
          method: 'POST',
          body: formData,
      }
      )
  
      if (!response.ok) {
      throw new Error('Image upload failed')
      }
  
      setImageVersion((version) => version + 1)
  } catch (error) {
      console.error(error)
      alert('Could not upload image')
  }
  }

  function handleImageDrop(
    event: React.DragEvent<HTMLDivElement>,
    type: 'banner' | 'cover'
    ) {
    event.preventDefault()
    event.stopPropagation()

    setDraggingImage(null)

    const file = event.dataTransfer.files[0]

    if (!file) return

    const validTypes = ['image/jpeg', 'image/png', 'image/webp']

    if (!validTypes.includes(file.type)) {
        alert('Please upload a JPG, PNG, or WebP image.')
        return
    }

    uploadImage(type, file)
    }
  
  function openImageEditor(type: 'banner' | 'cover') {
    setEditingImage(type)
    setEditorZoom(1)
    setEditorPosition({ x: 0, y: 0 })
    setEditorError('')
  }

  function closeImageEditor() {
    setEditingImage(null)
    editorImageRef.current = null
    editorDragRef.current = null
  }

  function handleEditorPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    editorDragRef.current = {
      x: event.clientX,
      y: event.clientY,
    }
  }

  function handleEditorPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!editorDragRef.current) return

    const dx = event.clientX - editorDragRef.current.x
    const dy = event.clientY - editorDragRef.current.y

    const canvas = event.currentTarget
    const scale = canvas.width / canvas.getBoundingClientRect().width

    setEditorPosition((previous) => ({
      x: previous.x + dx * scale,
      y: previous.y + dy * scale,
    }))

    editorDragRef.current = {
      x: event.clientX,
      y: event.clientY,
    }
  }

  function handleEditorPointerUp() {
    editorDragRef.current = null
  }

  function drawEditorImage() {
    const canvas = editorCanvasRef.current
    const image = editorImageRef.current

    if (!canvas || !image) return

    const context = canvas.getContext('2d')
    if (!context) return

    const baseScale = Math.max(
      canvas.width / image.naturalWidth,
      canvas.height / image.naturalHeight
    )

    const scale = baseScale * editorZoom
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale

    const maxX = (width - canvas.width) / 2
    const maxY = (height - canvas.height) / 2

    const x = Math.max(-maxX, Math.min(maxX, editorPosition.x))
    const y = Math.max(-maxY, Math.min(maxY, editorPosition.y))

    context.clearRect(0, 0, canvas.width, canvas.height)

    context.drawImage(
      image,
      (canvas.width - width) / 2 + x,
      (canvas.height - height) / 2 + y,
      width,
      height
    )
  }

  useEffect(() => {
    setLoading(true)
    setError('')
    setMasteryFilter(null)
    setSearchQuery('')
    setSelectionMode(false)
    setSelectedWordIds(new Set())

    fetch(`http://127.0.0.1:8000/api/collections/sets/${setId}/vocabulary`)
      .then((response) => {
        if (!response.ok) throw new Error('Failed to load vocabulary')
        return response.json()
      })
      .then((data: SetWord[]) => setWords(data))
      .catch(() => setError('Could not load set vocabulary'))
      .finally(() => setLoading(false))
  }, [setId, refreshVersion])

  useEffect(() => {
    setProgress(null)

    fetch(`http://127.0.0.1:8000/api/collections/sets/${setId}/progress`)
        .then((response) => {
        if (!response.ok) throw new Error('Failed to load progress')
        return response.json()
        })
        .then((data: SetProgress) => setProgress(data))
        .catch((error) => console.error(error))
    }, [setId, refreshVersion])

  useEffect(() => {
    if (!editingImage) return

    const image = new Image()
    let cancelled = false
    image.crossOrigin = 'anonymous'

    image.onload = () => {
      if (cancelled) return
      editorImageRef.current = image
      drawEditorImage()
    }

    image.onerror = () => {
      if (!cancelled) {
        setEditorError('Could not load image. Upload an image first.')
      }
    }

    image.src = imageUrl(editingImage)

    return () => {
      cancelled = true
    }
  }, [editingImage, setId, imageVersion])

  useEffect(() => {
    drawEditorImage()
  }, [editorZoom, editorPosition, editingImage])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  function getMastery(word: SetWord): MasteryFilter {
    if (!word.last_reviewed_at) return 'new'

    if (
      word.review_state === 'review' &&
      word.due_at &&
      new Date(word.due_at).getTime() - now >=
        30 * 24 * 60 * 60 * 1000
    ) {
      return 'mastered'
    }

    return 'learning'
  }

  const filteredWords = words.filter((word) => {
    if (masteryFilter && getMastery(word) !== masteryFilter) {
      return false
    }

    if (!normalizedQuery) return true

    const tokens = normalizedQuery.split(/\s+/)

    return tokens.every((token) => {
      if (/^n[1-5]$/.test(token)) {
        return word.jlpt_levels.some(
          (level) => level.toLowerCase() === token
        )
      }

      if (/^u[1-5]$/.test(token)) {
        return word.usefulness === Number(token[1])
      }

      return (
        word.word.toLowerCase().includes(token) ||
        toHiragana(word.reading).includes(toHiragana(token)) ||
        word.meanings.flat().some((meaning) =>
          meaning.toLowerCase().includes(token)
        )
      )
    })
  })

  async function openBulkAction(
    action: 'copy' | 'move' | 'remove'
  ) {
    setBulkError('')
    setTargetSetId(null)
    setExpandedGroups([])
    setBulkAction(action)

    if (action === 'remove') return

    setGroups([])
    setGroupsLoading(true)

    try {
      const response = await fetch(
        'http://127.0.0.1:8000/api/collections'
      )

      if (!response.ok) {
        throw new Error('Could not load collections')
      }

      const data: CollectionGroup[] = await response.json()
      setGroups(data)
    } catch {
      setBulkError('Could not load collections')
    } finally {
      setGroupsLoading(false)
    }
  }

  function closeBulkAction() {
    if (bulkBusy) return

    setBulkAction(null)
    setTargetSetId(null)
    setBulkError('')
  }

  function toggleBulkGroup(groupId: number) {
    setExpandedGroups(previous =>
      previous.includes(groupId)
        ? previous.filter(id => id !== groupId)
        : [...previous, groupId]
    )
  }

  async function submitBulkAction() {
    if (!bulkAction || !selectedWordIds.size || bulkBusy) return

    if (bulkAction !== 'remove' && targetSetId === null) return

    setBulkBusy(true)
    setBulkError('')

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/sets/${setId}/bulk`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            word_ids: [...selectedWordIds],
            action: bulkAction,
            target_set_id: targetSetId
          })
        }
      )

      if (!response.ok) {
        const data = await response.json()

        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not update vocabulary'
        )
      }

      setBulkAction(null)
      setTargetSetId(null)
      setSelectedWordIds(new Set())
      setSelectionMode(false)
      setRefreshVersion(previous => previous + 1)

    } catch (error) {
      setBulkError(
        error instanceof Error
          ? error.message
          : 'Could not update vocabulary'
      )
    } finally {
      setBulkBusy(false)
    }
  }

  function toggleSelectionMode() {
    setSelectionMode(!selectionMode)
    setSelectedWordIds(new Set())
  }

  function toggleWordSelection(wordId: number) {
    setSelectedWordIds((previous) => {
      const next = new Set(previous)

      if (next.has(wordId)) {
        next.delete(wordId)
      } else {
        next.add(wordId)
      }

      return next
    })
  }

  function selectAllVisible() {
    setSelectedWordIds((previous) => {
      const next = new Set(previous)

      for (const word of filteredWords) {
        next.add(word.id)
      }

      return next
    })
  }

  function clearSelection() {
    setSelectedWordIds(new Set())
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((previous) =>
        previous === 'asc' ? 'desc' : 'asc'
      )
    } else {
      setSortKey(key)
      setSortDirection('asc')
    }
  }

  function sortIndicator(key: SortKey) {
    if (sortKey !== key) return ' ↕'
    return sortDirection === 'asc' ? ' ↑' : ' ↓'
  }

  const sortedWords = [...filteredWords].sort((a, b) => {
    const aValue = a[sortKey]
    const bValue = b[sortKey]

    if (!aValue && !bValue) return 0
    if (!aValue) return 1
    if (!bValue) return -1

    const comparison =
      new Date(aValue).getTime() -
      new Date(bValue).getTime()

    return sortDirection === 'asc'
      ? comparison
      : -comparison
  })

  async function saveEditedImage() {
    const canvas = editorCanvasRef.current

    if (!canvas || !editingImage || !editorImageRef.current) return

    drawEditorImage()

    setSavingImage(true)

    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png')
      })

      if (!blob) throw new Error('Could not create image')

      if (blob.size > 5 * 1024 * 1024) {
        throw new Error('Edited image exceeds the 5 MB upload limit')
      }

      const file = new File([blob], `${editingImage}.png`, {
        type: 'image/png',
      })

      const formData = new FormData()
      formData.append('file', file)

      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/sets/${setId}/images/${editingImage}`,
        {
          method: 'POST',
          body: formData,
        }
      )

      if (!response.ok) throw new Error('Could not save edited image')

      setImageVersion((version) => version + 1)
      closeImageEditor()
    } catch (error) {
      setEditorError(
        error instanceof Error ? error.message : 'Could not save image'
      )
    } finally {
      setSavingImage(false)
    }
  }

  return (
    <div className="set-page">

      <div
        className={`set-page-banner ${draggingImage === 'banner' ? 'image-dragging' : ''}`}
        onDragOver={(event) => {
            event.preventDefault()
            event.dataTransfer.dropEffect = 'copy'
            setDraggingImage('banner')
        }}
        onDragLeave={(event) => {
            event.preventDefault()
            setDraggingImage(null)
        }}
        onDrop={(event) => handleImageDrop(event, 'banner')}
        title="Click or drag an image to upload banner"
        >
        <div className="set-image-overlay">
            <div className="set-image-actions">
                <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation()
                    openImageEditor('banner')
                }}
                >
                Edit Image
                </button>

                <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation()
                    bannerInputRef.current?.click()
                }}
                >
                Replace Image
                </button>
            </div>

            <small>or drag & drop to replace</small>
            </div>

        <img
            src={imageUrl('banner')}
            alt="Set banner"
            onError={(event) => {
            event.currentTarget.style.display = 'none'
            }}
            onLoad={(event) => {
            event.currentTarget.style.display = 'block'
            }}
        />

        <input
            ref={bannerInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) uploadImage('banner', file)
            event.target.value = ''
            }}
        />

        <button
          type="button"
          className="set-banner-back"
          onClick={(event) => {
            event.stopPropagation()
            onBack()
          }}
        >
          ← Back
        </button>
      </div>

      <div className="set-page-header">
        <div
            className={`set-page-cover ${draggingImage === 'cover' ? 'image-dragging' : ''}`}
            onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'copy'
                setDraggingImage('cover')
            }}
            onDragLeave={(event) => {
                event.preventDefault()
                setDraggingImage(null)
            }}
            onDrop={(event) => handleImageDrop(event, 'cover')}
            title="Click or drag an image to upload cover"
            >
            <div className="set-image-overlay">
                <div className="set-image-actions">
                    <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation()
                        openImageEditor('cover')
                    }}
                    >
                    Edit Image
                    </button>

                    <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation()
                        coverInputRef.current?.click()
                    }}
                    >
                    Replace Image
                    </button>
                </div>

                <small>or drag & drop to replace</small>
                </div>

            <img
                src={imageUrl('cover')}
                alt="Set cover"
                onError={(event) => {
                event.currentTarget.style.display = 'none'
                }}
                onLoad={(event) => {
                event.currentTarget.style.display = 'block'
                }}
            />

            <input
                ref={coverInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                hidden
                onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) uploadImage('cover', file)
                event.target.value = ''
                }}
            />
            </div>

        <div className="set-page-info">
            <h1>{title}</h1>
            <ProgressBadges
              progress={progress}
              activeFilter={masteryFilter}
              onFilterChange={setMasteryFilter}
            />
            </div>

            <button
            className="set-study-button"
            onClick={() => onStudy(setId)}
            >
            Study Set
            </button>
      </div>

      
    
      <div className="set-page-content">
        <div className="set-vocabulary-toolbar">
          <input
            type="search"
            className="set-vocabulary-search"
            placeholder="Search vocabulary, N2, U1..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          <button
            type="button"
            className={`set-selection-button ${selectionMode ? 'active' : ''}`}
            onClick={toggleSelectionMode}
          >
            {selectionMode ? 'Cancel' : 'Select'}
          </button>
        </div>
        {selectionMode && (
          <div className="set-selection-toolbar">
            <span>{selectedWordIds.size} selected</span>

            <button onClick={selectAllVisible}>
              Select all ({filteredWords.length})
            </button>

            <button onClick={clearSelection}>
              Clear selection
            </button>
            <div className="set-bulk-actions">
              <button
                disabled={!selectedWordIds.size || bulkBusy}
                onClick={() => openBulkAction('copy')}
              >
                Copy
              </button>

              <button
                disabled={!selectedWordIds.size || bulkBusy}
                onClick={() => openBulkAction('move')}
              >
                Move
              </button>

              <button
                className="set-bulk-remove"
                disabled={!selectedWordIds.size || bulkBusy}
                onClick={() => openBulkAction('remove')}
              >
                Remove
              </button>
            </div>
          </div>
        )}
        {loading ? (
          <p>Loading vocabulary... 🌸</p>
        ) : error ? (
          <p>{error}</p>
        ) : (
          <div className="set-vocabulary-table-wrapper">
            <table className="set-vocabulary-table">
              <thead>
                <tr>
                  {selectionMode && (
                    <th className="set-selection-column" />
                  )}    
                  <th>
                    Vocabulary ({normalizedQuery || masteryFilter
                      ? `${filteredWords.length}/${words.length}`
                      : words.length})
                  </th>
                  <th>Reading</th>
                  <th>Meaning</th>
                  <th>
                    <button
                      className="set-sort-button"
                      onClick={() => handleSort('added_at')}
                    >
                      Date Added{sortIndicator('added_at')}
                    </button>
                  </th>
                  <th>
                    <button
                      className="set-sort-button"
                      onClick={() => handleSort('last_reviewed_at')}
                    >
                      Last Reviewed{sortIndicator('last_reviewed_at')}
                    </button>
                  </th>
                  <th>
                    <button
                      className="set-sort-button"
                      onClick={() => handleSort('due_at')}
                    >
                      Next Review{sortIndicator('due_at')}
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody>
                {sortedWords.map((word) => (
                  <tr
                    key={word.id}
                    className={
                      selectedWordIds.has(word.id) ? 'selected' : ''
                    }
                  >
                    {selectionMode && (
                      <td className="set-selection-column">
                        <input
                          type="checkbox"
                          checked={selectedWordIds.has(word.id)}
                          onChange={() => toggleWordSelection(word.id)}
                          aria-label={`Select ${word.word}`}
                        />
                      </td>
                    )}
                    <td>
                      
                        
                        <div className="set-word-cell">
                          <WordPreview
                            word={word}
                            onOpen={() => {
                              const params = new URLSearchParams({
                                q: word.word
                              })

                              if (word.entry_id != null) {
                                params.set(
                                  'entry_id',
                                  String(word.entry_id)
                                )
                              }

                              navigate(`/dictionary?${params}`)
                            }}
                          />
                          <VocabularyBadges
                            jlptLevels={word.jlpt_levels}
                            usefulness={word.usefulness}
                          />
                        </div>


                    </td>

                    <td>{toHiragana(word.reading)}</td>

                    <td className="set-word-meaning">
                      {word.meanings[0]?.join('; ') ?? ''}
                    </td>

                    <td className="set-word-due">
                      {formatAddedDate(word.added_at)}
                    </td>
                    <td className="set-word-due">
                      {formatAddedDate(word.last_reviewed_at)}
                    </td>
                    <td className="set-word-due">
                      {formatDueDate(word.due_at, now)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {words.length === 0 && (
              <p>No vocabulary saved in this set yet.</p>
            )}

            {words.length > 0 && filteredWords.length === 0 && (
              <p>No matching vocabulary found.</p>
            )}
          </div>
        )}
    </div>

      {editingImage && (
        <div className="set-editor-backdrop">
            <div className="set-editor-modal">
            <h2>
                Edit {editingImage === 'banner' ? 'Banner' : 'Cover'} Image
            </h2>

            <p>Drag to reposition your image.</p>

            <canvas
                ref={editorCanvasRef}
                width={editingImage === 'banner' ? 1100 : 500}
                height={editingImage === 'banner' ? 200 : 500}
                className="set-editor-canvas"
                onPointerDown={handleEditorPointerDown}
                onPointerMove={handleEditorPointerMove}
                onPointerUp={handleEditorPointerUp}
                onPointerCancel={handleEditorPointerUp}
                onLostPointerCapture={handleEditorPointerUp}
            />

            <div className="set-editor-zoom">
                <label htmlFor="set-editor-zoom">
                Zoom: {Math.round(editorZoom * 100)}%
                </label>

                <input
                id="set-editor-zoom"
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={editorZoom}
                onChange={(event) => {
                    setEditorZoom(Number(event.target.value))
                }}
                />
            </div>

            {editorError && (
                <p className="set-editor-error">{editorError}</p>
            )}

            <div className="set-editor-buttons">
                <button onClick={closeImageEditor} disabled={savingImage}>
                Cancel
                </button>

                <button onClick={saveEditedImage} disabled={savingImage}>
                {savingImage ? 'Saving...' : 'Save Changes'}
                </button>
            </div>
            </div>
        </div>
        )}

      {bulkAction && (
        <div
          className="flashcard-overlay"
          onClick={closeBulkAction}
        >
          <div
            className="flashcard-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`${bulkAction} vocabulary`}
            onClick={event => event.stopPropagation()}
          >
            <div className="flashcard-modal-header">
              <h2>
                {bulkAction === 'copy'
                  ? 'Copy Vocabulary'
                  : bulkAction === 'move'
                    ? 'Move Vocabulary'
                    : 'Remove Vocabulary'}
              </h2>

              <button
                className="flashcard-close"
                onClick={closeBulkAction}
                disabled={bulkBusy}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <p className="set-bulk-summary">
              {selectedWordIds.size} selected
            </p>

            {bulkAction === 'remove' ? (
              <p>
                Remove the selected vocabulary from this set?
              </p>
            ) : (
              <>
                <div className="flashcard-section-title">
                  <h3>Select destination set</h3>
                </div>

                <div className="flashcard-collections">
                  {groupsLoading && <p>Loading collections...</p>}

                  {!groupsLoading && groups.map(group => {
                    const expanded =
                      expandedGroups.includes(group.id)

                    return (
                      <div
                        className="flashcard-group"
                        key={group.id}
                      >
                        <button
                          className="flashcard-group-header"
                          aria-expanded={expanded}
                          onClick={() => toggleBulkGroup(group.id)}
                        >
                          <span className="flashcard-group-arrow">
                            {expanded ? '▾' : '▸'}
                          </span>

                          <span>{group.name}</span>

                          <span className="flashcard-group-count">
                            {group.sets.length} sets
                          </span>
                        </button>

                        {expanded && (
                          <div className="flashcard-group-sets">
                            {group.sets.map(set => (
                              <label
                                key={set.id}
                                className={`flashcard-set ${
                                  set.id === setId
                                    ? 'set-bulk-current'
                                    : ''
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="bulk-destination"
                                  checked={targetSetId === set.id}
                                  disabled={
                                    bulkBusy || set.id === setId
                                  }
                                  onChange={() =>
                                    setTargetSetId(set.id)
                                  }
                                />

                                <span>{set.title}</span>

                                {set.id === setId && (
                                  <small>Current set</small>
                                )}
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            )}

            <p className="set-bulk-note">
              Your review progress will be preserved.
            </p>

            {bulkError && (
              <p className="flashcard-error">{bulkError}</p>
            )}

            <div className="flashcard-footer">
              <button
                className="flashcard-cancel"
                disabled={bulkBusy}
                onClick={closeBulkAction}
              >
                Cancel
              </button>

              <button
                className={`flashcard-save ${
                  bulkAction === 'remove'
                    ? 'set-bulk-danger'
                    : ''
                }`}
                disabled={
                  bulkBusy ||
                  !selectedWordIds.size ||
                  (bulkAction !== 'remove' &&
                    targetSetId === null)
                }
                onClick={submitBulkAction}
              >
                {bulkBusy
                  ? 'Processing...'
                  : `${
                      bulkAction.charAt(0).toUpperCase() +
                      bulkAction.slice(1)
                    } ${selectedWordIds.size} ${
                      selectedWordIds.size === 1
                        ? 'Word'
                        : 'Words'
                    }`}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

export default SetPage
