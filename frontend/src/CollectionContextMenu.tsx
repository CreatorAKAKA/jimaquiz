import { useEffect, useRef, useState } from 'react'

type CollectionContextMenuProps = {
  onRename: () => void
  onMove?: () => void
  onDelete: () => void
}

function CollectionContextMenu({
  onRename,
  onMove,
  onDelete,
}: CollectionContextMenuProps) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handleOutsideClick(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function runAction(action: () => void) {
    setOpen(false)
    action()
  }

  return (
    <div
      ref={menuRef}
      className={`collection-context-menu ${open ? 'is-open' : ''}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="collection-menu-trigger"
        aria-label="More options"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </button>

      {open && (
        <div className="collection-menu-dropdown">
          <button onClick={() => runAction(onRename)}>
            Rename
          </button>

          {onMove && (
            <button onClick={() => runAction(onMove)}>
              Move to collection
            </button>
          )}

          <button
            className="collection-menu-delete"
            onClick={() => runAction(onDelete)}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  )
}

export default CollectionContextMenu