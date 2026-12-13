import { useMemo, useState } from 'react'
import { Heart, Play, SlidersHorizontal } from 'lucide-react'
import { games, stores } from '../data'
import { Reveal } from '../lib/hooks'
import { useSiteLang } from '../lang'

export function LibraryDemo() {
  const { t } = useSiteLang()
  const [active, setActive] = useState<(typeof stores)[number]>('All')
  const [liked, setLiked] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ludex-favorites')
      return saved ? (JSON.parse(saved) as string[]) : []
    } catch {
      return []
    }
  })
  const [query, setQuery] = useState('')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return games.filter((game) => {
      const matchesStore = active === 'All' || game.store === active
      const matchesQuery = game.title.toLowerCase().includes(q)
      return matchesStore && matchesQuery
    })
  }, [active, query])

  const toggleLike = (id: string) => {
    setLiked((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
      try {
        localStorage.setItem('ludex-favorites', JSON.stringify(next))
      } catch {
        // Storage can be blocked; the heart still works for this visit.
      }
      return next
    })
  }

  return (
    <section className="section" id="library">
      <div className="container">
        <Reveal>
          <div className="section-head split">
            <div>
              <span className="eyebrow">
                <span className="eyebrow-num">01</span> {t('libEyebrow')}
              </span>
              <h2>{t('libTitle')}</h2>
              <p className="lead">{t('libLead')}</p>
            </div>
            <div className="library-toolbar">
              <label className="field">
                <SlidersHorizontal size={14} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('filterPlaceholder')}
                  aria-label={t('filterPlaceholder')}
                />
              </label>
              <span className="count-pill">
                {String(visible.length).padStart(2, '0')} / {String(games.length).padStart(2, '0')} {t('gamesWord')}
              </span>
            </div>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="filter-row" role="tablist" aria-label={t('filterPlaceholder')}>
            {stores.map((store) => (
              <button
                key={store}
                type="button"
                role="tab"
                aria-selected={active === store}
                className={`chip ${active === store ? 'is-active' : ''}`}
                onClick={() => setActive(store)}
              >
                {store}
              </button>
            ))}
          </div>
        </Reveal>

        <div className="games-grid">
          {visible.map((game, index) => (
            <Reveal key={game.id} delay={40 + index * 35}>
              <article className="game-card">
                <div className="game-card-cover">
                  <img
                    className="game-cover"
                    src={game.cover}
                    alt={game.title}
                    width={600}
                    height={900}
                    loading="lazy"
                  />
                  <div className="game-hover">
                    <span className="game-hover-meta">{game.store}</span>
                    <span className="game-hover-play">
                      <Play size={12} fill="currentColor" /> {t('launch')}
                    </span>
                  </div>
                </div>
                <div className="game-info">
                  <div className="game-title-row">
                    <h3>{game.title}</h3>
                    <button
                      type="button"
                      className={`like ${liked.includes(game.id) ? 'is-on' : ''}`}
                      aria-pressed={liked.includes(game.id)}
                      onClick={() => toggleLike(game.id)}
                      aria-label={game.title}
                    >
                      <Heart size={16} strokeWidth={1.5} fill={liked.includes(game.id) ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p>{game.store} · {t('notLaunched')}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>

        {visible.length === 0 && <p className="empty-note">{t('emptyNote')}</p>}
      </div>
    </section>
  )
}
