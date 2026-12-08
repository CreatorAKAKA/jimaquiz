import { useEffect, useState } from 'react'
import './Dashboard.css'
import { getStats } from '../../strokle/src/strokleStats'

type DashboardStats = {
  total_words: number
  due_words: number
  mastery: {
    mastered: number
    learning: number
    new: number
  }
  total_groups: number
  total_sets: number
  forecast: {
    date: string
    count: number
  }[]
}

type DashboardProps = {
  navigate: (path: string) => void
  onReview: () => void
}

export default function Dashboard({
  navigate,
  onReview
}: DashboardProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState('')
  const [activeSegment, setActiveSegment] =
    useState<number | null>(null)

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/dashboard')
      .then(response => {
        if (!response.ok) {
          throw new Error('Failed to load dashboard')
        }
        return response.json()
      })
      .then(setStats)
      .catch(() => setError('Could not load dashboard'))
  }, [])

  if (error) return <p>{error}</p>
  if (!stats) return <p>Loading dashboard... 🌸</p>

  const total = stats.total_words
  const strokleStats = getStats()

  const segments = [
    {
      label: 'Mastered',
      count: stats.mastery.mastered,
      color: '#86cba0'
    },
    {
      label: 'Learning',
      count: stats.mastery.learning,
      color: '#e9c78d'
    },
    {
      label: 'New',
      count: stats.mastery.new,
      color: '#ce8caa'
    }
  ]

  const radius = 82
  const circumference = 2 * Math.PI * radius

  const active = activeSegment !== null
    ? segments[activeSegment]
    : null

  const maxForecast = Math.max(
    5,
    ...stats.forecast.map(day => day.count)
  )

  const weeklyTotal = stats.forecast.reduce(
    (sum, day) => sum + day.count,
    0
  )

  return (
    <main className="dashboard">
      <h1>Dashboard</h1>

      <section className="dashboard-panel">
        <h2>Vocabulary mastery</h2>

        <div className="mastery-layout">
            <div className="mastery-chart">
                <svg viewBox="0 0 220 220">
                <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke="#382e3c"
                    strokeWidth="24"
                />

                {segments.map((segment, index) => {
                    const length = total
                    ? segment.count / total * circumference
                    : 0

                    const offset = total
                    ? segments
                        .slice(0, index)
                        .reduce((sum, s) => sum + s.count, 0)
                        / total * circumference
                    : 0

                    if (!length) return null

                    return (
                    <circle
                        key={segment.label}
                        cx="110"
                        cy="110"
                        r={radius}
                        fill="none"
                        stroke={segment.color}
                        strokeWidth={
                        activeSegment === index ? 32 : 24
                        }
                        strokeDasharray={
                        `${length} ${circumference}`
                        }
                        strokeDashoffset={-offset}
                        transform="rotate(-90 110 110)"
                        opacity={
                        activeSegment === null ||
                        activeSegment === index ? 1 : 0.25
                        }
                        onMouseEnter={() =>
                        setActiveSegment(index)
                        }
                        onMouseLeave={() =>
                        setActiveSegment(null)
                        }
                        className="mastery-segment"
                    />
                    )
                })}
                </svg>

                <div className="mastery-chart-center">
                <strong style={{ color: active?.color }}>
                    {active && total
                    ? `${(active.count / total * 100).toFixed(1)}%`
                    : total}
                </strong>
                <span>
                    {active ? active.label : 'Total words'}
                </span>
                </div>
            </div>

          <div className="mastery-details">
            <div className="mastery-row mastered">
              <span>完璧 — Mastered</span>
              <strong>{stats.mastery.mastered}</strong>
            </div>

            <div className="mastery-row learning">
              <span>まだ — Learning</span>
              <strong>{stats.mastery.learning}</strong>
            </div>

            <div className="mastery-row unfamiliar">
              <span>全然 — New</span>
              <strong>{stats.mastery.new}</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="forecast-header">
          <h2>Upcoming reviews</h2>
          <span>Next 7 days</span>
        </div>

        <div className="forecast-chart">
          {stats.forecast.map((day, index) => (
            <div
              className="forecast-column"
              key={day.date}
            >
              <div className="forecast-track">
                <div
                  className={`forecast-bar ${
                    index === 0 ? 'today' : ''
                  }`}
                  style={{
                    height: `${day.count / maxForecast * 100}%`
                  }}
                  tabIndex={0}
                >
                  <span className="forecast-count">
                    {day.count}
                  </span>

                  <div className="forecast-tooltip">
                    {day.date} · {day.count} words
                  </div>
                </div>
              </div>

              <span className="forecast-day">
                {index === 0
                  ? 'Today'
                  : new Date(
                      day.date + 'T00:00:00'
                    ).toLocaleDateString('en-US', {
                      weekday: 'short'
                    })}
              </span>
            </div>
          ))}
        </div>

        <div className="forecast-summary">
          <div>
            <strong>{stats.forecast[0]?.count ?? 0}</strong>
            <span>Due today</span>
          </div>

          <div>
            <strong>{weeklyTotal}</strong>
            <span>Scheduled this week</span>
          </div>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="dashboard-strokle-header">
          <h2>Strokle statistics</h2>

          <button
            className="dashboard-browse"
            onClick={() => navigate('/strokle')}
          >
            Play Strokle →
          </button>
        </div>

        <div className="dashboard-kda">
          <div className="kda-kills" title="Wins">
            <strong>{strokleStats.wins}</strong>
            <span>K</span>
          </div>

          <span className="kda-separator">/</span>

          <div className="kda-deaths" title="Losses">
            <strong>{strokleStats.losses}</strong>
            <span>D</span>
          </div>

          <span className="kda-separator">/</span>

          <div className="kda-assists" title="Hints used">
            <strong>{strokleStats.assists}</strong>
            <span>A</span>
          </div>
        </div>

        <div className="dashboard-strokle-metrics">
          {[
            ['Games played', strokleStats.played],
            ['Win rate', `${strokleStats.winRate.toFixed(1)}%`],
            ['K/D ratio', strokleStats.kdRatio.toFixed(2)],
            ['Current streak', strokleStats.currentStreak],
            ['Best streak', strokleStats.bestStreak],
            ['Blind solves', strokleStats.soloWins],
            ['Unique kanji used', strokleStats.uniqueKanjiUsed],
            ['Unique kanji solved', strokleStats.uniqueKanjiSolved],
            ['Avg. guesses', strokleStats.wins
              ? strokleStats.averageGuesses.toFixed(1)
              : '—'],
          ].map(([label, value]) => (
            <div key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="dashboard-panel">
        <h2>My study tasks</h2>

        <div className="dashboard-tasks">
          <button onClick={onReview}>
            <div>
              <strong>Review vocabulary</strong>
              <span>{stats.due_words} words due</span>
            </div>
            <span>→</span>
          </button>

          <button onClick={() => navigate('/create')}>
            <div>
              <strong>Import vocabulary</strong>
              <span>Learn from your favorite anime</span>
            </div>
            <span>→</span>
          </button>

          <button onClick={() => navigate('/strokle')}>
            <div>
              <strong>Play Strokle</strong>
              <span>Challenge your kanji knowledge</span>
            </div>
            <span>→</span>
          </button>
        </div>
      </section>

      <section className="dashboard-panel">
        <h2>My collections</h2>

        <div className="dashboard-collection-stats">
          <div>
            <strong>{stats.total_groups}</strong>
            <span>Collections</span>
          </div>

          <div>
            <strong>{stats.total_sets}</strong>
            <span>Vocabulary sets</span>
          </div>
        </div>

        <button
          className="dashboard-browse"
          onClick={() => navigate('/collections')}
        >
          Browse collections →
        </button>
      </section>
    </main>
  )
}