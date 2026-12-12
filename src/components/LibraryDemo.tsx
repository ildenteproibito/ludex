import { useMemo, useState } from 'react'
import { Heart, Info, Play, SlidersHorizontal } from 'lucide-react'
import { games, stores } from '../data'
import { Reveal } from '../lib/hooks'

export function LibraryDemo() {
  const [active, setActive] = useState<(typeof stores)[number]>('All')
  const [liked, setLiked] = useState<string[]>([])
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
    setLiked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  return (
    <section className="section" id="library">
      <div className="container">
        <Reveal>
          <div className="section-head split">
            <div>
              <span className="eyebrow">
                <span className="eyebrow-num">01</span> Unified library
              </span>
              <h2>One shelf. Every store.</h2>
              <p className="lead">
                The real library from the launcher: eight Steam games with their official covers.
                Search, filter and hover a card.
              </p>
            </div>
            <div className="library-toolbar">
              <label className="field">
                <SlidersHorizontal size={14} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filter your shelf…"
                  aria-label="Filter games by name"
                />
              </label>
              <span className="count-pill">
                {String(visible.length).padStart(2, '0')} / {String(games.length).padStart(2, '0')} games
              </span>
            </div>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="filter-row" role="tablist" aria-label="Filter by store">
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

        <p className="library-note">
          <Info size={14} />
          <span>
            Demo data: this shelf holds Steam games only. The Epic, GOG and Xbox filters show an
            empty state by design.
          </span>
        </p>

        <div className="games-grid">
          {visible.map((game, index) => (
            <Reveal key={game.id} delay={40 + index * 35}>
              <article className="game-card">
                <div className="game-card-cover">
                  <img
                    className="game-cover"
                    src={game.cover}
                    alt={`${game.title} cover`}
                    width={600}
                    height={900}
                    loading="lazy"
                  />
                  <div className="game-hover">
                    <span className="game-hover-meta">{game.store}</span>
                    <span className="game-hover-play">
                      <Play size={12} fill="currentColor" /> Launch
                    </span>
                  </div>
                </div>
                <div className="game-info">
                  <div className="game-title-row">
                    <h3>{game.title}</h3>
                    <button
                      type="button"
                      className={`like ${liked.includes(game.id) ? 'is-on' : ''}`}
                      onClick={() => toggleLike(game.id)}
                      aria-label={`${liked.includes(game.id) ? 'Remove' : 'Add'} ${game.title} from wishlist`}
                    >
                      <Heart size={16} strokeWidth={1.5} fill={liked.includes(game.id) ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p>{game.store} · Not launched yet</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>

        {visible.length === 0 && (
          <p className="empty-note">
            No games match this filter. This demo loads only the eight Steam games from the real
            launcher library.
          </p>
        )}
      </div>
    </section>
  )
}
