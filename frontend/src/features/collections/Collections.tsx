import { useEffect, useState } from 'react'
import './Collections.css'
import SetPage from './SetPage'
import ProgressBadges, { type SetProgress } from '../../components/ProgressBadges'
import CollectionPage from './CollectionPage'
import CollectionContextMenu from './CollectionContextMenu'
import CollectionRenameModal from './CollectionRenameModal'
import CollectionMoveModal from './CollectionMoveModal'
import CollectionDeleteModal from './CollectionDeleteModal'
import CollectionCreateModal from './CollectionCreateModal'


type CollectionSet = {
  id: number
  title: string
}

type CollectionGroup = {
  id: number
  name: string
  sets: CollectionSet[]
}

type CollectionsProps = {
  onStudySet?: (setId: number) => void
  pathname: string
  navigate: (path: string) => void
}

function Collections({ onStudySet, pathname, navigate }: CollectionsProps) {
  const [groups, setGroups] = useState<CollectionGroup[]>([])
  const [positions, setPositions] = useState<Record<number, number>>({})
  const [animating, setAnimating] = useState<Record<number, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [setProgress, setSetProgress] = useState<Record<number, SetProgress>>({})
  const [renameTarget, setRenameTarget] = useState<{
    type: 'set' | 'group'
    id: number
    name: string
  } | null>(null)
  const [moveTarget, setMoveTarget] = useState<{
    id: number
    title: string
    groupId: number
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'set' | 'group'
    id: number
    name: string
    groupId: number
    setCount?: number
  } | null>(null)
  const [createTarget, setCreateTarget] = useState<{
    type: 'set' | 'group'
    groupId?: number
  } | null>(null)

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/collections')
      .then((response) => {
        if (!response.ok) throw new Error('Failed to load collections')
        return response.json()
      })
      .then((data: CollectionGroup[]) => setGroups(data))
      .catch(() => setError('Could not load collections'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (groups.length === 0) return

    const sets = groups.flatMap((group) => group.sets)

    Promise.all(
        sets.map(async (set) => {
        const response = await fetch(
            `http://127.0.0.1:8000/api/collections/sets/${set.id}/progress`
        )

        if (!response.ok) {
            throw new Error(`Failed to load progress for set ${set.id}`)
        }

        const progress: SetProgress = await response.json()

        return [set.id, progress] as const
        })
    )
        .then((results) => {
        setSetProgress(Object.fromEntries(results))
        })
        .catch((error) => {
        console.error('Could not load collection progress:', error)
        })
    }, [groups, pathname])


  function handleRenameSuccess(name: string) {
    if (!renameTarget) return

    setGroups((previous) =>
      previous.map((group) => {
        if (renameTarget.type === 'group') {
          return group.id === renameTarget.id
            ? { ...group, name }
            : group
        }

        return {
          ...group,
          sets: group.sets.map((set) =>
            set.id === renameTarget.id
              ? { ...set, title: name }
              : set
          ),
        }
      })
    )

    setRenameTarget(null)
  }

  const renameModal = renameTarget && (
    <CollectionRenameModal
      type={renameTarget.type}
      id={renameTarget.id}
      currentName={renameTarget.name}
      onClose={() => setRenameTarget(null)}
      onSuccess={handleRenameSuccess}
    />
  )
  
  function handleMoveSuccess(targetGroupId: number) {
    if (!moveTarget) return

    const sourceGroupId = moveTarget.groupId

    const movedSet = {
      id: moveTarget.id,
      title: moveTarget.title,
    }

    setGroups((previous) =>
      previous.map((group) => {
        if (group.id === sourceGroupId) {
          return {
            ...group,
            sets: group.sets.filter(
              (set) => set.id !== movedSet.id
            ),
          }
        }

        if (group.id === targetGroupId) {
          return {
            ...group,
            sets: [...group.sets, movedSet].sort(
              (a, b) => a.id - b.id
            ),
          }
        }

        return group
      })
    )

    setPositions((previous) => ({
      ...previous,
      [sourceGroupId]: 0,
      [targetGroupId]: 0,
    }))

    setAnimating((previous) => ({
      ...previous,
      [sourceGroupId]: false,
      [targetGroupId]: false,
    }))

    setMoveTarget(null)
  }

  const moveModal = moveTarget && (
    <CollectionMoveModal
      setId={moveTarget.id}
      title={moveTarget.title}
      currentGroupId={moveTarget.groupId}
      groups={groups}
      onClose={() => setMoveTarget(null)}
      onSuccess={handleMoveSuccess}
    />
  )

  function handleDeleteSuccess() {
    if (!deleteTarget) return

    const target = deleteTarget

    setGroups((previous) => {
      if (target.type === 'group') {
        return previous.filter(
          (group) => group.id !== target.id
        )
      }

      return previous.map((group) =>
        group.id === target.groupId
          ? {
              ...group,
              sets: group.sets.filter(
                (set) => set.id !== target.id
              ),
            }
          : group
      )
    })

    setPositions((previous) => {
      const updated = { ...previous }

      if (target.type === 'group') {
        delete updated[target.groupId]
      } else {
        updated[target.groupId] = 0
      }

      return updated
    })

    setAnimating((previous) => {
      const updated = { ...previous }
      delete updated[target.groupId]
      return updated
    })

    setSetProgress((previous) => {
      const updated = { ...previous }

      if (target.type === 'set') {
        delete updated[target.id]
      } else {
        const group = groups.find(
          (group) => group.id === target.id
        )

        group?.sets.forEach((set) => {
          delete updated[set.id]
        })
      }

      return updated
    })

    setDeleteTarget(null)
  }

  const deleteModal = deleteTarget && (
    <CollectionDeleteModal
      type={deleteTarget.type}
      id={deleteTarget.id}
      name={deleteTarget.name}
      setCount={deleteTarget.setCount}
      onClose={() => setDeleteTarget(null)}
      onSuccess={handleDeleteSuccess}
    />
  )

  function handleCreateSuccess(id: number, name: string) {
    if (!createTarget) return

    if (createTarget.type === 'group') {
      setGroups((previous) => [
        ...previous,
        {
          id,
          name,
          sets: [],
        },
      ])
    } else {
      setGroups((previous) =>
        previous.map((group) =>
          group.id === createTarget.groupId
            ? {
                ...group,
                sets: [
                  ...group.sets,
                  {
                    id,
                    title: name,
                  },
                ],
              }
            : group
        )
      )
    }

    setCreateTarget(null)
  }

  const createModal = createTarget && (
    <CollectionCreateModal
      type={createTarget.type}
      groupId={createTarget.groupId}
      onClose={() => setCreateTarget(null)}
      onSuccess={handleCreateSuccess}
    />
  )
  
  function shuffleDeck(groupId: number, setCount: number) {
    console.log('Deck clicked:', groupId, 'Sets:', setCount, 'Animating:', animating[groupId])
    if (setCount <= 1 || animating[groupId]) return

    setAnimating((previous) => ({
        ...previous,
        [groupId]: true,
    }))
  }



  if (loading) return <p>Loading collections... 🌸</p>
  if (error) return <p>{error}</p>

  
  const setMatch = pathname.match(/^\/sets\/(\d+)$/)
  const groupMatch = pathname.match(/^\/collections\/(\d+)$/)

  if (setMatch) {
    const setId = Number(setMatch[1])
    const group = groups.find((group) =>
      group.sets.some((set) => set.id === setId)
    )
    const selectedSet = group?.sets.find((set) => set.id === setId)

    if (!selectedSet) return <p>Set not found.</p>

    return (
      <SetPage
        setId={selectedSet.id}
        title={selectedSet.title}
        onBack={() => navigate(`/collections/${group!.id}`)}
        onStudy={(id) => onStudySet?.(id)}
        navigate={navigate}
      />
    )
  }

  if (groupMatch) {
    const selectedGroup = groups.find(
      (group) => group.id === Number(groupMatch[1])
    )

    if (!selectedGroup) return <p>Collection not found.</p>

    return (
      <>
        <CollectionPage
          name={selectedGroup.name}
          sets={selectedGroup.sets}
          progress={setProgress}
          onBack={() => navigate('/collections')}
          onCreateSet={() =>
            setCreateTarget({
              type: 'set',
              groupId: selectedGroup.id,
            })
          }
          onOpenSet={(set) => navigate(`/sets/${set.id}`)}
          onRenameSet={(set) =>
            setRenameTarget({
              type: 'set',
              id: set.id,
              name: set.title,
            })
          }
          onMoveSet={(set) =>
            setMoveTarget({
              id: set.id,
              title: set.title,
              groupId: selectedGroup.id,
            })
          }
          onDeleteSet={(set) =>
            setDeleteTarget({
              type: 'set',
              id: set.id,
              name: set.title,
              groupId: selectedGroup.id,
            })
          }
        />

        {renameModal}
        {moveModal}
        {deleteModal}
        {createModal}
      </>
    )
  }



  return (
    <div className="collections-page">

      <div className="collections-page-header">
        <h2>My Collections</h2>

        <button
          type="button"
          className="collection-create-button"
          onClick={() => setCreateTarget({ type: 'group' })}
        >
          + New collection
        </button>
      </div>
      <p className="collections-subtitle">
        Click a card to browse its sets.
      </p>

      <div className="collections-grid">
        {groups.map((group) => {
          const position = positions[group.id] ?? 0
          const currentSet = group.sets[position]
          const nextSet = group.sets[(position + 1) % group.sets.length]
          const thirdSet = group.sets[(position + 2) % group.sets.length]

          return (
            <div className="deck-container" key={group.id}>
                <div className="deck-header">
                  <button
                    className="deck-label"
                    onClick={() => navigate(`/collections/${group.id}`)}
                  >
                    {group.name}
                  </button>

                  <CollectionContextMenu
                    onRename={() =>
                      setRenameTarget({
                        type: 'group',
                        id: group.id,
                        name: group.name,
                      })
                    }
                    onDelete={() =>
                      setDeleteTarget({
                        type: 'group',
                        id: group.id,
                        name: group.name,
                        groupId: group.id,
                        setCount: group.sets.length,
                      })
                    }
                  />
                </div>
                <div className={`deck-animation-wrapper ${
                animating[group.id] ? 'is-shuffling' : ''
                }`}>
                {group.sets.length > 2 && (
                    <div className="collection-card deck-third-card" aria-hidden="true">
                        <div className="set-card-main"> 
                            <div className="set-thumbnail">
                            <img
                                key={thirdSet.id}
                                src={`http://127.0.0.1:8000/api/collections/sets/${thirdSet.id}/images/cover`}
                                alt=""
                                className="set-thumbnail-image"
                                onLoad={(event) => {
                                    event.currentTarget.style.display = 'block'
                                    event.currentTarget.nextElementSibling?.setAttribute('hidden', '')
                                }}
                                onError={(event) => {
                                event.currentTarget.style.display = 'none'
                                event.currentTarget.nextElementSibling?.removeAttribute('hidden')
                                }}
                            />
                            <span hidden>🌸</span>
                        </div>

                        <div className="set-details">
                            <span className="set-next-title">{thirdSet.title}</span>
                        </div>
                        </div>

                        <div className="set-card-footer">
                            <ProgressBadges progress={setProgress[thirdSet.id]} />
                            </div>
                    </div>
                    )}
                {group.sets.length > 1 && (
                    <div className="collection-card deck-next-card" aria-hidden="true">
                    <div className="set-card-main">
                        <div className="set-thumbnail">       
                            <img
                                key={nextSet.id}
                                src={`http://127.0.0.1:8000/api/collections/sets/${nextSet.id}/images/cover`}
                                alt=""
                                className="set-thumbnail-image"
                                onLoad={(event) => {
                                    event.currentTarget.style.display = 'block'
                                    event.currentTarget.nextElementSibling?.setAttribute('hidden', '')
                                }}
                                onError={(event) => {
                                event.currentTarget.style.display = 'none'
                                event.currentTarget.nextElementSibling?.removeAttribute('hidden')
                                }}
                            />
                            <span hidden>🌸</span>
                        </div>

                        <div className="set-details">
                        <span className="set-next-title">{nextSet.title}</span>
                        </div>
                    </div>

                    <div className="set-card-footer">
                        <ProgressBadges progress={setProgress[nextSet.id]} />
                        </div>
                    </div>
                )}

                <div
                    className="collection-card collection-deck"
                onClick={() => shuffleDeck(group.id, group.sets.length)}

                onAnimationEnd={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.animationName !== 'shuffle-to-back') return

                    setPositions((previous) => ({
                        ...previous,
                        [group.id]: ((previous[group.id] ?? 0) + 1) % group.sets.length,
                    }))

                    setAnimating((previous) => ({
                        ...previous,
                        [group.id]: false,
                    }))
                }}

                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    shuffleDeck(group.id, group.sets.length)
                  }
                }}
              >
                {currentSet ? (
                  <>
                    <div className="set-card-main">                
                        <div
                        className="set-thumbnail"
                        onClick={(event) => {
                            event.stopPropagation()
                            navigate(`/sets/${currentSet.id}`)
                        }}
                        style={{ cursor: 'pointer' }}
                        >
                        <img

                            key={currentSet.id}
                            src={`http://127.0.0.1:8000/api/collections/sets/${currentSet.id}/images/cover`}
                            alt=""
                            className="set-thumbnail-image"
                            onLoad={(event) => {
                                event.currentTarget.style.display = 'block'
                                event.currentTarget.nextElementSibling?.setAttribute('hidden', '')
                            }}
                            onError={(event) => {
                            event.currentTarget.style.display = 'none'
                            event.currentTarget.nextElementSibling?.removeAttribute('hidden')
                            }}
                        />
                        <span key={`fallback-${currentSet.id}`} hidden>🌸</span>
                        </div>



                      <div className="set-details">  
                        <button
                        className="set-title-link"
                        onClick={(event) => {
                            event.stopPropagation()
                            navigate(`/sets/${currentSet.id}`)
                        }}
                        >
                        {currentSet.title}
                        </button>

                      </div>
                    </div>

                    <div className="set-card-footer">
                        <ProgressBadges progress={setProgress[currentSet.id]} />
                        </div>
                  </>
                ) : (
                  <p className="empty-deck">No sets yet</p>
                )}
              </div>
            </div>
            </div>
          )
        })}
      </div>

      {renameModal}
      {deleteModal}
      {createModal}
    </div>
  )
}

export default Collections
