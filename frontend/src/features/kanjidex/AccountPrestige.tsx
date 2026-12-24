import './AccountPrestige.css'
import type { CSSProperties } from 'react'
import { useEffect, useRef } from 'react'
import { getKanjiTier } from '../../strokle/src/kanjiTiers'


const ACCOUNT_TIERS = [
  { name: 'Unranked', displayName: 'アンランク', minXP: 0, color: '#999999' },
  { name: 'Silver', displayName: 'シルバー', minXP: 1000, color: '#c0c8d5' },
  { name: 'Gold', displayName: 'ゴールド', minXP: 5000, color: '#efce65' },
  { name: 'Diamond', displayName: 'ダイヤモンド', minXP: 20000, color: '#8ee3ed' },
  { name: 'Amethyst', displayName: 'アメジスト', minXP: 50000, color: '#c18aff' },
  { name: 'Sakurite', displayName: '桜晶', minXP: 100000, color: '#ff9fcf' },
] as const

export function getAccountTier(xp: number) {
  return [...ACCOUNT_TIERS]
    .reverse()
    .find(tier => xp >= tier.minXP)
    ?? ACCOUNT_TIERS[0]
}

export default function AccountPrestige({
  xp,
  xpByKanji,
}: {
  xp: number
  xpByKanji: Record<string, number>
}) {

  const emblemRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const emblem = emblemRef.current
    if (!emblem) return

    if (window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches) return

    let timeout: ReturnType<typeof setTimeout>

    function random(min: number, max: number) {
      return min + Math.random() * (max - min)
    }

    function updateGlow() {
      const duration = random(800, 2400)

      emblem!.style.setProperty('--glow-x', `${random(-5, 5)}px`)
      emblem!.style.setProperty('--glow-y', `${random(-5, 5)}px`)

      emblem!.style.setProperty('--glow-x2', `${random(-5, 5)}px`)
      emblem!.style.setProperty('--glow-y2', `${random(-5, 5)}px`)

      emblem!.style.setProperty('--glow-blur', `${random(8, 22)}px`)
      emblem!.style.setProperty('--glow-blur2', `${random(10, 24)}px`)

      emblem!.style.setProperty('--glow-opacity', `${random(0.25, 0.65)}`)
      emblem!.style.setProperty('--glow-duration', `${duration}ms`)

      timeout = setTimeout(updateGlow, duration)
    }

    updateGlow()

    return () => clearTimeout(timeout)
  }, [xpByKanji])

  const signatureKanji = Object.entries(xpByKanji)
    .filter(([, kanjiXP]) => kanjiXP > 0)
    .sort(([a, aXP], [b, bXP]) =>
      bXP - aXP || a.localeCompare(b, 'ja')
    )[0]

  const tier = getAccountTier(xp)

  const nextTier = ACCOUNT_TIERS.find(
    item => item.minXP > xp
  )

  const progress = nextTier
    ? (xp - tier.minXP) /
      (nextTier.minXP - tier.minXP) * 100
    : 100

  return (
    <section
      className={`account-prestige prestige-${tier.name.toLowerCase()}`}
      style={{ '--prestige-color': tier.color } as CSSProperties}
    >
      <div className="account-prestige-header">
        <div className="account-prestige-identity">
          {signatureKanji && (
            <div
              ref={emblemRef}
              className={`account-prestige-emblem kanji-prestige tier-${tier.name.toLowerCase()}`}
              title={`Signature Kanji · ${Math.floor(signatureKanji[1]).toLocaleString()} XP`}
              style={{
                '--signature-color': tier.color
              } as CSSProperties}
            >
              <span
                className="signature-kanji-character"
                style={{
                  color: ACCOUNT_TIERS.find(
                    item => item.name === getKanjiTier(signatureKanji[1]).name
                  )?.color ?? '#f4edf5'
                }}
              >
                {signatureKanji[0]}
              </span>
            </div>
          )}

          <div className="account-prestige-details">
            <span className="account-prestige-label">
              Prestige
            </span>

            <strong className="account-prestige-rank">
              {tier.name}
            </strong>

            <span className="account-prestige-xp">
              {Math.floor(xp).toLocaleString()} lifetime XP
            </span>
          </div>
        </div>

        {nextTier && (
          <div className="account-prestige-next">
            <span>Next Prestige</span>

            <strong style={{ color: '#999999' }}>
            ???
            </strong>

            <span>
              {nextTier.minXP.toLocaleString()} XP
            </span>
          </div>
        )}
      </div>

      <div className="account-prestige-track">
        <div
          className="account-prestige-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="account-prestige-footer">
        <span>
          {nextTier
            ? `${Math.ceil(nextTier.minXP - xp).toLocaleString()} XP remaining`
            : 'Maximum tier reached'}
        </span>

        <strong>
          {progress.toFixed(1)}%
        </strong>
      </div>
    </section>
  )
}