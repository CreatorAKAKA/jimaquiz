import { useEffect, useState, lazy, Suspense } from 'react'
import { toHiragana } from 'wanakana'
import './App.css'
import Navbar from './components/Navbar'
import { syncStrokleHistory } from './features/kanjidex/kanjidexSync'

const Collections = lazy(() => import('./features/collections/Collections'))
const CreatePage = lazy(() => import('./features/create/CreatePage'))
const Strokle = lazy(() => import('./strokle/src/Strokle'))
const Dashboard = lazy(() => import('./features/dashboard/Dashboard'))
const Dictionary = lazy(() => import('./features/dictionary/Dictionary'))
const KanjiDex = lazy(() => import('./features/kanjidex/KanjiDex'))
const FukanjiPage = lazy(() => import('./features/fukanji/FukanjiPage'))
const MajitoriPage = lazy(() => import('./features/majitori/MajitoriPage'))
const SuikanjiPage = lazy(() => import('./features/suikanji/SuikanjiPage'))

type Vocabulary = {
  id: number
  entry_id: number | null
  word: string
  reading: string
  meanings: string[][]
  example: string
  screenshot_id?: number | null
  contexts?: {
    screenshot_id: number
    sentence: string
    surface?: string
  }[]
}

function App() {

  const [vocabulary, setVocabulary] = useState<Vocabulary[]>([])
  const [, setReviewVocabulary] = useState<Vocabulary[]>([])
  const [, setReviewQueue] = useState<Vocabulary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [, setStudyMode] = useState<'review' | 'set'>('review')
  const [, setSelectedSetId] = useState<number | null>(null)
  const [strokleHotbar, setStrokleHotbar] =
    useState<(string | null)[]>([])
  const [strokleXP, setStrokleXP] =
    useState<Record<string, number>>({})


  const [location, setLocation] = useState(
    () => window.location.pathname + window.location.search
  )

  const pathname = location.split('?')[0]

  const [accountBonusXP, setAccountBonusXP] = useState(0)

  const accountXP = Number(
    Object.values(strokleXP)
      .reduce((sum, xp) => sum + xp, accountBonusXP)
      .toFixed(1)
  )

  function navigate(path: string) {
    const current =
      window.location.pathname + window.location.search

    if (current !== path) {
      window.history.pushState({}, '', path)
    }

    setLocation(path)
  }

  useEffect(() => {
    const handlePopState = () => {
      setLocation(
        window.location.pathname + window.location.search
      )
    }

    window.addEventListener('popstate', handlePopState)

    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let requestId = 0

    const synchronize = async () => {
      const currentRequest = ++requestId

      try {
        await syncStrokleHistory()

        const response = await fetch(
          'http://127.0.0.1:8000/api/kanjidex/hotbar'
        )

        if (!response.ok) {
          throw new Error('Failed to load Strokle profile')
        }

        const data = await response.json()

        if (cancelled || currentRequest !== requestId) return

        setStrokleHotbar(
          data.unlocked_slots > 0 ? data.slots : []
        )

        setStrokleXP(data.xp_by_kanji ?? {})
        setAccountBonusXP(data.account_bonus_xp ?? 0)
      } catch (error) {
        console.error('KanjiDex synchronization failed', error)
      }
    }

    window.addEventListener(
      'strokle:game-completed',
      synchronize
    )

    window.addEventListener(
      'fukanji:dive-completed',
      synchronize
    )

    window.addEventListener('online', synchronize)

    synchronize()

    return () => {
      cancelled = true

      window.removeEventListener(
        'strokle:game-completed',
        synchronize
      )

      window.removeEventListener(
        'fukanji:dive-completed',
        synchronize
      )

      window.removeEventListener('online', synchronize)
    }
  }, [pathname])

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/words')
      .then((response) => {
        if (!response.ok) throw new Error('Failed to load vocabulary')
        return response.json()
      })
      .then((data: Vocabulary[]) => {
        setReviewVocabulary(data)
        setReviewQueue(data)
        setVocabulary(data)
        setStudyQueue(data)
        setTotalCards(data.length)
      })
      .catch(() => setError('Could not connect to JimaQuiz backend'))
      .finally(() => setLoading(false))
  }, [])


  const [studyQueue, setStudyQueue] = useState<Vocabulary[]>([])
  const [totalCards, setTotalCards] = useState(0)
  const [snoozedWords, setSnoozedWords] = useState<number[]>([])
  const [flipped, setFlipped] = useState(false)
  const [contextIndex, setContextIndex] = useState(0)
  const [readingInput, setReadingInput] = useState('')
  const [collectionsReset] = useState(0)


  
  async function returnToReview() {
    navigate('/review')
    setStudyMode('review')
    setSelectedSetId(null)
    setLoading(true)
    setError('')

    try {
      const response = await fetch('http://127.0.0.1:8000/api/words')

      if (!response.ok) {
        throw new Error('Failed to load review vocabulary')
      }

      const words: Vocabulary[] = await response.json()

      setReviewVocabulary(words)
      setReviewQueue(words)
      setVocabulary(words)
      setStudyQueue(words)
      setTotalCards(words.length)
      setSnoozedWords([])
      setFlipped(false)
      setReadingInput('')
    } catch (error) {
      console.error(error)
      setError('Could not load review vocabulary')
    } finally {
      setLoading(false)
    }
  }



  const card = studyQueue[0]
  const contexts = card?.contexts ?? []
  const activeContext = contexts[contextIndex] ?? contexts[0]

  async function startSetStudy(setId: number) {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/api/collections/sets/${setId}/words`
      )

      if (!response.ok) {
        throw new Error('Failed to load collection set')
      }

      const words: Vocabulary[] = await response.json()

      setSelectedSetId(setId)
      setStudyMode('set')
      setVocabulary(words)
      setStudyQueue(words)
      setTotalCards(words.length)
      setSnoozedWords([])
      setFlipped(false)
      setReadingInput('')
      navigate('/review')
    } catch (error) {
      console.error(error)
      alert('Could not load this collection set. Please try again.')
    } finally {
      setLoading(false)
    }
  }




async function rateCard(rating: string) {
  if (!card) return

  if (rating !== 'Snooze') {
    try {
      const response = await fetch('http://127.0.0.1:8000/api/rate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          word_id: card.id,
          rating: rating,
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to save rating')
      }

      const result = await response.json()
      if (!result.success) {
        throw new Error('Rating was rejected')
      }
    } catch (error) {
      console.error(error)
      alert('Could not save your rating. Please try again.')
      return
    }
  }

  if (rating === 'Snooze') {
    setSnoozedWords((previous) =>
      previous.includes(card.id)
        ? previous
        : [...previous, card.id]
    )
  } else {
    setSnoozedWords((previous) =>
      previous.filter((wordId) => wordId !== card.id)
    )
  }

  setStudyQueue((previous) => {
    const remaining = previous.slice(1)

    if (rating === 'Snooze' || rating === 'Not yet') {
      return [...remaining, previous[0]]
    }

    return remaining
  })

  setContextIndex(0)
  setFlipped(false)
  setReadingInput('')
}

function renderPage() {

  if (pathname === '/dictionary') {
    return <Dictionary key={location} navigate={navigate} />
  }

  if (pathname === '/') {
    return (
      <Dashboard
        navigate={navigate}
        onReview={returnToReview}
      />
    )
  }

  if (pathname === '/kanjidex') {
    return <KanjiDex accountXP={accountXP} />
  }

  if (pathname === '/suikanji') {
    return <SuikanjiPage />
  }

  if (pathname === '/majitori') {
    return <MajitoriPage />
  }

  if (pathname === '/fukanji') {
    return <FukanjiPage />
  }

  if (pathname === '/strokle') {
    return (
      <main>

        <Strokle
          hotbar={strokleHotbar}
          xpByKanji={strokleXP}
        />
      </main>
    )
  }

  
  if (pathname === '/create') {
    return (
      <main>


        <CreatePage />
      </main>
    )
  }

  
  if (
    pathname === '/collections' ||
    /^\/collections\/\d+$/.test(pathname) ||
    /^\/sets\/\d+$/.test(pathname)
  ) {
    return (
      <main>
        <Collections
          key={collectionsReset}
          pathname={pathname}
          navigate={navigate}
          onStudySet={startSetStudy}
        />
      </main>
    )
  }




  if (loading) return <p>Loading vocabulary... 🌸</p>
  if (error) return <p>{error}</p>
  if (vocabulary.length === 0 || studyQueue.length === 0) {
    return (
      <main> 

        <h1>ジマクイズ 🌸</h1>
        <p>Learn Japanese through the stories you love.</p>

        <div className="flashcard">
          <div className="flashcard-content">
            <div className="empty-state">
              <span className="empty-state-icon">🌸</span>
              <h2>今日もお疲れ様！</h2>
              <p>You're all caught up!</p>
              <p className="empty-state-subtitle">
                No vocabulary is due for review right now.
                Come back when your next reviews are ready!
              </p>
            </div>
          </div>
        </div>
      </main>
    )
  }


  return (
    <main> 


      <h1>ジマクイズ 🌸</h1>
      <p>Learn Japanese through the stories you love.</p>

      <div className="flashcard">
        <div className="flashcard-content">
          <span className="card-progress">
            {totalCards - studyQueue.length} completed · {studyQueue.length} remaining
            {snoozedWords.length > 0 && ` (${snoozedWords.length} snoozed)`}
          </span>

          
          <div className="card-layout">
            <section className="vocabulary-side">
              <h2>{card.word}</h2>

              {flipped ? (
                <div className="card-answer">
                  <p className="reading">{toHiragana(card.reading)}</p>
                  <div className="meaning">
                    {card.meanings.slice(0, 3).map((sense, index) => (
                      <p key={index}>{sense.join('; ')}</p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="reading-section">
                  <input
                    key={card.id}
                    autoFocus
                    type="text"
                    placeholder="Type the reading..."
                    value={readingInput}
                    onChange={(event) => {
                      const converted = toHiragana(event.target.value, { IMEMode: true })
                      setReadingInput(converted)

                      if (converted === toHiragana(card.reading)) {
                        setFlipped(true)
                      }
                    }}
                    autoComplete="off"
                    spellCheck={false}
                  />

                  <button onClick={() => setFlipped(true)}>
                    Show Answer
                  </button>
                </div>
              )}
            </section>

            <section className="context-side">
              
              
              <div className="screenshot-placeholder">
                {activeContext?.screenshot_id != null ? (
                  <img
                    src={`http://127.0.0.1:8000/api/screenshots/${activeContext.screenshot_id}`}
                    alt={`Anime screenshot for ${card.word}`}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                    }}
                  />
                ) : (
                  <p>No screenshot available</p>
                )}
              </div>

              {contexts.length > 1 && (
                <div className="context-navigation">
                  <button
                    onClick={() =>
                      setContextIndex((index) =>
                        (index - 1 + contexts.length) % contexts.length
                      )
                    }
                  >
                    &lt;
                  </button>

                  <span>
                    {contextIndex + 1} / {contexts.length}
                  </span>

                  <button
                    onClick={() =>
                      setContextIndex((index) =>
                        (index + 1) % contexts.length
                      )
                    }
                  >
                    &gt;
                  </button>
                </div>
              )}



              <div className="example-sentence">
                <span>SENTENCE</span>
                <p>
                  {activeContext?.surface
                    ? (activeContext.sentence ?? card.example)
                        .split(activeContext.surface)
                        .map((part, index) => (
                          <span key={index}>
                            {index > 0 && (
                              <mark className="set-context-highlight">
                                {activeContext.surface}
                              </mark>
                            )}
                            {part}
                          </span>
                        ))
                    : activeContext?.sentence ?? card.example}
                </p>
              </div>
            </section>
          </div>
        </div>

        {flipped && (
          <div className="rating-footer">
            <button className="snooze" onClick={() => rateCard('Snooze')}>Snooze</button>
            <button className="not-yet" onClick={() => rateCard('Not yet')}>Not yet</button>
            <button className="only-just" onClick={() => rateCard('Only just')}>Only just</button>
            <button className="easy" onClick={() => rateCard('Easy')}>Easy</button>
          </div>
        )}
      </div>
    </main>
  )
  }

  return (
    <>
      <Navbar
        pathname={pathname}
        navigate={navigate}
        onReview={returnToReview}
      />

      <div className="app-content">
        <Suspense fallback={
          <div className="page-loading">
            <div className="page-loading-spinner" />
            <span>Loading...</span>
          </div>
        }>
          {renderPage()}
        </Suspense>
      </div>
    </>
  )
}

export default App
