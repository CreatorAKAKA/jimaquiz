
import CollectionSetCard from './CollectionSetCard'
import type { SetProgress } from '../../components/ProgressBadges'
import './Collections.css'

type CollectionSet = {
  id: number
  title: string
}

type CollectionPageProps = {
  name: string
  sets: CollectionSet[]
  progress: Record<number, SetProgress>
  onBack: () => void
  onCreateSet: () => void
  onOpenSet: (set: CollectionSet) => void
  onRenameSet?: (set: CollectionSet) => void
  onMoveSet?: (set: CollectionSet) => void
  onDeleteSet?: (set: CollectionSet) => void
}

function CollectionPage({
  name,
  sets,
  progress,
  onBack,
  onCreateSet,
  onOpenSet,
  onRenameSet,
  onMoveSet,
  onDeleteSet,
}: CollectionPageProps) {
  return (
    <div className="collections-page">
      <button className="collections-back" onClick={onBack}>
        ← Back to My Collections
      </button>

      <div className="collections-page-header">
        <h2>{name}</h2>

        <button
          type="button"
          className="collection-create-button"
          onClick={onCreateSet}
        >
          + New set
        </button>
      </div>
      <p className="collections-subtitle">
        {sets.length} sets in this collection
      </p>

      <div className="collection-sets-grid">
        {sets.map((set) => (
          <CollectionSetCard
            key={set.id}
            title={set.title}
            progress={progress[set.id]}
            imageUrl={`http://127.0.0.1:8000/api/collections/sets/${set.id}/images/cover`}
            onOpen={() => onOpenSet(set)}
            onRename={onRenameSet ? () => onRenameSet(set) : undefined}
            onMove={onMoveSet ? () => onMoveSet(set) : undefined}
            onDelete={onDeleteSet ? () => onDeleteSet(set) : undefined}
          />
        ))}
      </div>
    </div>
  )
}

export default CollectionPage
