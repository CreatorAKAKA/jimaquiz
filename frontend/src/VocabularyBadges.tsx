import './VocabularyBadges.css'

type VocabularyBadgesProps = {
  jlptLevels: string[]
  usefulness: number | null
}

export default function VocabularyBadges({
  jlptLevels,
  usefulness
}: VocabularyBadgesProps) {
  return (
    <div className="vocabulary-badges">
      {jlptLevels?.map(level => (
        <span
          key={level}
          className={`dictionary-badge jlpt-${level.toLowerCase()}`}
          title={`Estimated JLPT ${level}`}
        >
          {level}
        </span>
      ))}

      {usefulness != null && (
        <span
          className={`dictionary-badge usefulness-${usefulness}`}
          title={`Usefulness: ${usefulness}/5 (1 = most common)`}
        >
          U{usefulness}
        </span>
      )}
    </div>
  )
}