import { useEffect, useState } from 'react'
import './KanjiDex.css'
import '../../strokle/src/kanjiTiers.css'
import {
  KANJI_TIERS,
  getKanjiTier
} from '../../strokle/src/kanjiTiers'
import AccountPrestige from './AccountPrestige'

type KanjiProgress = {
  xp: number
  encounters: number
  uses: number
  solves: number
  blind_solves: number
  flashcard_reviews: number
  state: 'encountered' | 'discovered'
}

type KanjiDexData = {
  joyo: string[]
  progress: Record<string, KanjiProgress | undefined>
  total_joyo: number
  total_supported: number
  joyo_encountered: number
  joyo_discovered: number
  extra_encountered: number
  extra_discovered: number
}

type HotbarData = {
  slots: (string | null)[]
  completed_games: number
  unlocked_slots: number
  max_slots: number
}


export default function KanjiDex({
  accountXP,
}: {
  accountXP: number
}) {
  const [data, setData] = useState<KanjiDexData | null>(null)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] =
    useState<'all' | 'joyo' | 'extra'>('all')

  const [searchQuery, setSearchQuery] = useState('')

  const [statusFilter, setStatusFilter] =
    useState<'all' | 'discovered' | 'encountered'>('all')

  const [sortKey, setSortKey] =
    useState<'default' | 'xp' | 'uses' | 'solves'>('default')

  const [hotbar, setHotbar] =
    useState<HotbarData | null>(null)

  const [hotbarSaving, setHotbarSaving] = useState(false)
  const [hotbarError, setHotbarError] = useState('')

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/kanjidex')
      .then(response => {
        if (!response.ok) {
          throw new Error('Failed to load KanjiDex')
        }

        return response.json()
      })
      .then(setData)
      .catch(() => setError('Could not load KanjiDex'))
  }, [])

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/kanjidex/hotbar')
      .then(response => {
        if (!response.ok) {
          throw new Error('Failed to load hotbar')
        }

        return response.json()
      })
      .then(setHotbar)
      .catch(() => setHotbarError('Could not load hotbar'))
  }, [])

  if (error) return <p>{error}</p>
  if (!data) return <p>Loading KanjiDex... 🌸</p>

  const joyoSet = new Set(data.joyo)

  const extraKanji = Object.keys(data.progress)
    .filter(kanji => !joyoSet.has(kanji))
    .sort((a, b) =>
      (data.progress[b]?.xp ?? 0) -
      (data.progress[a]?.xp ?? 0)
    )

  const allKanji = Object.keys(data.progress)
    .sort((a, b) =>
      (data.progress[b]?.xp ?? 0) -
      (data.progress[a]?.xp ?? 0)
    )

  const visibleKanji = (
    activeTab === 'all'
      ? allKanji
      : activeTab === 'joyo'
        ? data.joyo
        : extraKanji
  ).filter(kanji => {
    const progress = data.progress[kanji]
    const state = progress?.state ?? 'unknown'

    if (statusFilter !== 'all' && state !== statusFilter) {
      return false
    }

    if (searchQuery.trim()) {
      return state !== 'unknown' &&
        searchQuery.includes(kanji)
    }

    return true
  }).sort((a, b) => {
    if (sortKey === 'default') return 0

    return (data.progress[b]?.[sortKey] ?? 0)
      - (data.progress[a]?.[sortKey] ?? 0)
  })

  async function toggleHotbarKanji(kanji: string) {
    if (!hotbar || hotbarSaving) return
    if (hotbar.unlocked_slots === 0) return
    if (data?.progress[kanji]?.state !== 'discovered') return

    const slots = [...hotbar.slots]
    const existingIndex = slots.indexOf(kanji)

    if (existingIndex !== -1) {
      slots[existingIndex] = null
    } else {
      const emptyIndex = slots.indexOf(null)

      if (emptyIndex === -1) {
        setHotbarError('Your hotbar is full.')
        return
      }

      slots[emptyIndex] = kanji
    }

    setHotbarSaving(true)
    setHotbarError('')

    try {
      const response = await fetch(
        'http://127.0.0.1:8000/api/kanjidex/hotbar',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ slots })
        }
      )

      if (!response.ok) {
        throw new Error('Failed to update hotbar')
      }

      setHotbar(await response.json())
    } catch {
      setHotbarError('Could not update hotbar.')
    } finally {
      setHotbarSaving(false)
    }
  }

  function renderKanjiTile(kanji: string) {
    const progress = data!.progress[kanji]
    const state = progress?.state ?? 'unknown'
    const tier = getKanjiTier(progress?.xp ?? 0)
    const xp = progress?.xp ?? 0
    const equipped = hotbar?.slots.includes(kanji) ?? false

    const canEquip =
      state === 'discovered' &&
      (hotbar?.unlocked_slots ?? 0) > 0

    const nextTier = KANJI_TIERS
      .filter(item => item.minXP > xp)
      .at(-1)

    const tierProgress = nextTier
      ? (xp - tier.minXP) /
        (nextTier.minXP - tier.minXP) * 100
      : 100

    return (
      <div
        key={kanji}
        className={`kanjidex-tile ${state}${
          state === 'discovered'
            ? ` kanji-prestige tier-${tier.name.toLowerCase()}`
            : ''
        }${equipped ? ' equipped' : ''}${
          canEquip ? ' equippable' : ''
        }`}
        onClick={() => {
          if (canEquip) toggleHotbarKanji(kanji)
        }}
      >
        {equipped && (
          <span className="kanjidex-equipped-indicator">
            ✓
          </span>
        )}
        <span className="kanjidex-character">
          {state === 'unknown' ? '?' : kanji}
        </span>

        {progress?.state === 'discovered' && (
          <span className="kanjidex-xp">
            {Math.floor(progress.xp).toLocaleString()} XP
          </span>
        )}
        {progress && (
          <div className="kanjidex-tooltip">
            <div className="kanjidex-tooltip-header">
              <strong>{kanji}</strong>
              <span>{Math.floor(progress.xp).toLocaleString()} XP</span>
            </div>
            <div className="kanjidex-tier-progress">
              <div className="kanjidex-tier-label">
                <strong>{tier.name}</strong>
                <span>
                  {nextTier ? nextTier.name : 'MAX'}
                </span>
              </div>

              <div className="kanjidex-tier-track">
                <div
                  className="kanjidex-tier-fill"
                  style={{ width: `${tierProgress}%` }}
                />
              </div>

              <div className="kanjidex-tier-remaining">
                {nextTier
                  ? `${Math.ceil(nextTier.minXP - xp).toLocaleString()} XP remaining`
                  : 'Maximum tier reached'}
              </div>
            </div>

            {[
              ['Encounters', progress.encounters],
              ['Times used', progress.uses],
              ['Solves', progress.solves],
              ['Blind solves', progress.blind_solves],
              ['Flashcard reviews', progress.flashcard_reviews],
            ].map(([label, value]) => (
              <div
                className="kanjidex-tooltip-stat"
                key={label}
              >
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <main className="kanjidex">
      <h1>漢字図鑑</h1>

      <AccountPrestige
        xp={accountXP}
        xpByKanji={Object.fromEntries(
          Object.entries(data.progress).map(
            ([kanji, progress]) => [kanji, progress?.xp ?? 0]
          )
        )}
      />
      {hotbar && (
        <section className="kanjidex-hotbar">
          <div className="kanjidex-hotbar-header">
            <h2>Kanji Hotbar</h2>

            <span>
              {hotbar.unlocked_slots === 0
                ? `${hotbar.completed_games}/10 games`
                : `${hotbar.slots.filter(Boolean).length}/5 equipped`}
            </span>
          </div>

          <div className="kanjidex-hotbar-slots">
            {hotbar.slots.map((kanji, index) => (
              <div
                key={index}
                className={`kanjidex-hotbar-slot${
                  index >= hotbar.unlocked_slots
                    ? ' locked'
                    : ''
                }`}
              >
                {kanji
                  ? renderKanjiTile(kanji)
                  : index >= hotbar.unlocked_slots
                    ? '🔒'
                    : '+'}
              </div>
            ))}
          </div>
        </section>
      )}

      {hotbarError && (
        <p className="kanjidex-hotbar-error">
          {hotbarError}
        </p>
      )}
      <div className="kanjidex-tabs">
        <button
          className={activeTab === 'all' ? 'active' : ''}
          onClick={() => setActiveTab('all')}
        >
          All
          <span>
            {data.joyo_discovered + data.extra_discovered}
          </span>
        </button>
        <button
          className={activeTab === 'joyo' ? 'active' : ''}
          onClick={() => setActiveTab('joyo')}
        >
          常用漢字
          <span>{data.joyo_discovered} / {data.total_joyo}</span>
        </button>

        <button
          className={activeTab === 'extra' ? 'active' : ''}
          onClick={() => setActiveTab('extra')}
        >
          常用外漢字
          <span>{data.extra_discovered}</span>
        </button>
      </div>

      <div className="kanjidex-toolbar">
        <input
          type="text"
          placeholder="Search kanji..."
          value={searchQuery}
          onChange={event => setSearchQuery(event.target.value)}
        />

        <select
          value={statusFilter}
          onChange={event =>
            setStatusFilter(
              event.target.value as typeof statusFilter
            )
          }
        >
          <option value="all">All statuses</option>
          <option value="discovered">Discovered</option>
          <option value="encountered">Encountered</option>
        </select>

        <select
          value={sortKey}
          onChange={event =>
            setSortKey(event.target.value as typeof sortKey)
          }
        >
          <option value="default">Default order</option>
          <option value="xp">Highest XP</option>
          <option value="uses">Most used</option>
          <option value="solves">Most solved</option>
        </select>
      </div>

      <section className="kanjidex-collection">
        {visibleKanji.length === 0 && (
          <p className="kanjidex-empty">
            No matching kanji found.
          </p>
        )}
        <div className="kanjidex-grid">
          {visibleKanji.map(renderKanjiTile)}
        </div>
      </section>
    </main>
  )
}
