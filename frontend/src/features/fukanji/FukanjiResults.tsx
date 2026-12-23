import { spawnButtonBubbles } from './buttonBubbles'
import VocabularyDiscovery from './VocabularyDiscovery'
import { getRarity } from './rarity'
import type { Rarity } from './rarity'
import type { GameMode, GuessResult } from './types'
import './FukanjiResults.css'

type Props = {
  history: GuessResult[]
  failedTarget?: string
  mode: GameMode
  onRestart: () => void
}

const RARITIES: Rarity[] = [
  'fuka',
  'fugu',
  'iruka',
  'shake',
  'maguro'
]

export default function FukanjiResults({
  history,
  failedTarget,
  mode,
  onRestart
}: Props) {
  const totalDepth = history.reduce(
    (sum, guess) => sum + (guess.depth ?? 0),
    0
  )

  const baseDepth = history.reduce(
    (sum, guess) =>
      sum + (guess.base_depth ?? guess.depth ?? 0),
    0
  )

  const bonusDepth = totalDepth - baseDepth

  const finalMultiplier =
    1 + history.filter(guess => guess.rarity === 'fuka').length

  const deepest = history.reduce<GuessResult | null>(
    (best, guess) =>
      !best || (guess.depth ?? 0) > (best.depth ?? 0)
        ? guess
        : best,
    null
  )

  return (
    <div className="fukanji-results">
      <header className="fukanji-results-header">
        <p>{mode === 'jlpt' ? 'JLPT MODE' : 'ORIGINAL MODE'}</p>
        <h1>DIVE COMPLETE</h1>
        <div className="fukanji-final-depth">
          {totalDepth.toLocaleString()} <small>m</small>
        </div>
        <p>Depth reached</p>
      </header>

      <div className="fukanji-depth-breakdown">
        <div>
          <span>Base depth</span>
          <strong>{baseDepth.toLocaleString()} m</strong>
        </div>

        <div className="fukanji-bonus-depth">
          <span>Bonus depth</span>
          <strong>+{bonusDepth.toLocaleString()} m</strong>
        </div>

        <div className="fukanji-bonus-depth">
          <span>Final multiplier</span>
          <strong>×{finalMultiplier}</strong>
        </div>
      </div>

      <div className="fukanji-results-stats">
        <div>
          <span>Words submitted</span>
          <strong>{history.length}</strong>
        </div>

        <div>
          <span>Deepest answer</span>
          <strong>{deepest?.word ?? '—'}</strong>
          <span>{deepest?.depth ?? 0} m</span>
        </div>
      </div>

      <div className="fukanji-rarity-summary">
        {RARITIES.map(rarity => (
          <div key={rarity} data-rarity={rarity}>
            <span>{getRarity(rarity)}</span>
            <strong>
              {history.filter(g => g.rarity === rarity).length}
            </strong>
          </div>
        ))}
      </div>

      <button
        className="fukanji-restart"
        onPointerEnter={event => {
            if (event.pointerType === 'mouse') {
              spawnButtonBubbles(event.currentTarget, 'hover')
            }
          }}
          onClick={event => {
            spawnButtonBubbles(event.currentTarget, 'press')
            onRestart()
          }}
      >
        Return to Surface
      </button>

      <h2>Vocabulary discovered</h2>

      <div className="fukanji-results-history">
        {[...history].reverse().map((guess, index) => (
          <VocabularyDiscovery
            key={index}
            guess={guess}
            mode={mode}
          />
        ))}

        {failedTarget && (
          <VocabularyDiscovery
            key="failed-target"
            guess={{
              valid: false,
              target: failedTarget,
              depth: 0,
            }}
            mode={mode}
          />
        )}
      </div>


    </div>
  )
}
