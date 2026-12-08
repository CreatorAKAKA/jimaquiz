import ProgressBadges, { type SetProgress } from '../../components/ProgressBadges'
import CollectionContextMenu from './CollectionContextMenu'

type CollectionSetCardProps = {
  title: string
  progress?: SetProgress | null
  imageUrl?: string
  onOpen?: () => void
  className?: string
  preview?: boolean
  onRename?: () => void
  onMove?: () => void
  onDelete?: () => void
}

function CollectionSetCard({
  title,
  progress,
  imageUrl,
  onOpen,
  className = '',
  preview = false,
  onRename,
  onMove,
  onDelete,
}: CollectionSetCardProps) {
  return (
    <div className={`collection-card ${className}`}>
      {!preview && onRename && onDelete && (
        <CollectionContextMenu
          onRename={onRename}
          onMove={onMove}
          onDelete={onDelete}
        />
      )}

      <div className="set-card-main">
        <div
          className="set-thumbnail"
          onClick={preview ? undefined : (event) => {
            event.stopPropagation()
            onOpen?.()
          }}
          style={{ cursor: preview ? 'default' : 'pointer' }}
        >
          {imageUrl ? (
            <>
              <img
                key={imageUrl}
                src={imageUrl}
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
              <span key={`fallback-${imageUrl}`} hidden>🌸</span>
            </>
          ) : (
            <span>🌸</span>
          )}
        </div>

        <div className="set-details">
          {preview ? (
            <span className="set-next-title">{title}</span>
          ) : (
            <button
              className="set-title-link"
              onClick={(event) => {
                event.stopPropagation()
                onOpen?.()
              }}
            >
              {title}
            </button>
          )}
        </div>
      </div>

      <div className="set-card-footer">
        <ProgressBadges progress={progress} />
      </div>
    </div>
  )
}

export default CollectionSetCard
