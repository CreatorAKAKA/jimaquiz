import './ProgressBadges.css'

export type SetProgress = {
  mastered: number
  learning: number
  new: number
}

export type MasteryFilter = keyof SetProgress

type ProgressBadgesProps = {
  progress?: SetProgress | null
  activeFilter?: MasteryFilter | null
  onFilterChange?: (filter: MasteryFilter | null) => void
}

function ProgressBadges({
  progress,
  activeFilter,
  onFilterChange,
}: ProgressBadgesProps) {
  const badges: {
    key: MasteryFilter
    label: string
  }[] = [
    { key: 'mastered', label: '完璧' },
    { key: 'learning', label: 'まだ' },
    { key: 'new', label: '全然' },
  ]

  return (
    <div className="progress-badges">
      {badges.map(({ key, label }) =>
        onFilterChange ? (
          <button
            key={key}
            type="button"
            className={`progress-badge ${key} clickable ${
              activeFilter === key ? 'active' : ''
            }`}
            aria-pressed={activeFilter === key}
            onClick={() =>
              onFilterChange(activeFilter === key ? null : key)
            }
          >
            {label} {progress?.[key] ?? '—'}
          </button>
        ) : (
          <span key={key} className={`progress-badge ${key}`}>
            {label} {progress?.[key] ?? '—'}
          </span>
        )
      )}
    </div>
  )
}

export default ProgressBadges