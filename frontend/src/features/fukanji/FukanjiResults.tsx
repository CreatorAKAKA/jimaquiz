import { getMultiplierState } from './multiplier'
import { spawnButtonBubbles } from './buttonBubbles'
import VocabularyDiscovery from './VocabularyDiscovery'
import { getRarity } from './rarity'
import type { Rarity } from './rarity'
import type { GameMode, GuessResult } from './types'
import './FukanjiResults.css'

type Props = {
  diveId: string
  history: GuessResult[]
  failedTarget?: string
  mode: GameMode
  onRestart: () => void
  personalBest: number | null
  newRecord: boolean
  recordSaving: boolean
  recordError: boolean
  xpRewards: {
    total_xp: number
    depth_xp: number
    kanji_xp: Record<string, number>
    first_use_count: number
  } | null
}

const RARITIES: Rarity[] = [
  'fuka',
  'fugu',
  'iruka',
  'shake',
  'maguro'
]

export default function FukanjiResults({
  diveId,
  history,
  failedTarget,
  mode,
  onRestart,
  personalBest,
  newRecord,
  recordSaving,
  recordError,
  xpRewards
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

  const { multiplier: finalMultiplier } = getMultiplierState(history)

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

        {newRecord && (
          <div className="fukanji-new-record">
            ★ NEW RECORD! ★
          </div>
        )}

        <div className="fukanji-personal-best">
          {recordSaving
            ? 'Saving dive...'
            : recordError
              ? 'Unable to save dive record'
              : `Personal best · ${
                  personalBest?.toLocaleString() ?? '—'
                }${personalBest !== null ? ' m' : ''}`}
        </div>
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
        disabled={recordSaving}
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

      <div className="fukanji-results-columns">
        <section className="fukanji-vocabulary-panel">
          <h2>Vocabulary Used</h2>

          <div className="fukanji-results-history">
            {[...history].reverse().map((guess, index) => (
              <VocabularyDiscovery
                diveId={diveId}
                key={index}
                guess={guess}
                mode={mode}
              />
            ))}

            {failedTarget && (
              <VocabularyDiscovery
                diveId={diveId}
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
        </section>

        {xpRewards && (
          <section className="fukanji-xp-panel">
            <h2 className="fukanji-xp-heading">
              KanjiDex Progression
              <span
                className="fukanji-xp-info"
                tabIndex={0}
                aria-label="XP calculation information"
              >
                ⓘ
                <span className="fukanji-xp-tooltip" role="tooltip">
                  XP per kanji per word:
                  <br />
                  Base rarity XP + dive length bonus
                  + first-time word bonus.
                  <br /><br />
                  Longer dives award more XP per word.
                  First-time words add another 1 XP.
                  <br /><br />
                  Fractional XP is retained internally
                  but rounded down for display.
                </span>
              </span>
            </h2>

            <div className="fukanji-xp-total">
              +{(
                Object.values(xpRewards.kanji_xp)
                  .reduce((sum, xp) => sum + Math.floor(xp), 0)
                + Math.floor(xpRewards.depth_xp ?? 0)
              ).toLocaleString()} XP
            </div>

            <div className="fukanji-xp-total-label">
              Total account XP earned
            </div>

            <div className="fukanji-account-xp">
              <div>
                <span>Kanji XP</span>
                <strong>
                  +{Object.values(xpRewards.kanji_xp)
                    .reduce((sum, xp) => sum + Math.floor(xp), 0)
                    .toLocaleString()} XP
                </strong>
              </div>
              <div>
                <span>Depth bonus</span>
                <strong>
                  +{Math.floor(xpRewards.depth_xp ?? 0).toLocaleString()} XP
                </strong>
              </div>
            </div>

            <p>
              {Object.keys(xpRewards.kanji_xp).length} kanji used
              {' · '}
              {xpRewards.first_use_count} first-time words
            </p>

            <div className="fukanji-xp-grid">
              {Object.entries(xpRewards.kanji_xp)
                .sort((a, b) => b[1] - a[1])
                .map(([kanji, xp]) => (
                  <div
                    className="fukanji-xp-card"
                    key={kanji}
                    title={`${kanji} · +${xp.toFixed(1)} XP earned`}
                  >
                    <strong>{kanji}</strong>
                    <span>+{Math.floor(xp).toLocaleString()} XP</span>
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>


    </div>
  )
}
