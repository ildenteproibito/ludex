import { useSpotlight, useTilt } from '../lib/hooks'

export function Hero() {
  const spotlightRef = useSpotlight<HTMLElement>()
  const mockRef = useTilt<HTMLDivElement>(3.5)

  return (
    <section className="hero" id="top" ref={spotlightRef}>
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-grid-bg" aria-hidden="true" />

      <div className="container hero-inner">
        <a className="eyebrow eyebrow-pill" href="#open-source">
          <span className="dot-live" />
          Open source · MIT
        </a>

        <h1>
          Every game.
          <br />
          <span className="grad">One launcher.</span>
        </h1>

        <p className="hero-sub">
          Ludex puts your Steam, Epic, GOG and Xbox games on one dark shelf — with full game pages,
          a release calendar and a friends bar.
        </p>

        <div className="hero-actions">
          <a className="btn btn-primary" href="#screens">
            <span className="btn-dot" />
            Explore the screens
          </a>
          <a className="btn btn-ghost" href="#library">
            See the library
          </a>
        </div>

        <p className="hero-meta">
          Desktop app <span>·</span> Open source <span>·</span> One library for four stores
        </p>

        <div className="stage">
          <div className="mock" ref={mockRef}>
            <img
              className="shot shot-hero"
              src="/screens/home.png"
              alt="Ludex home screen with the Coloring Game 5 banner and a row of recently added games"
              width={1600}
              height={560}
            />
            <div className="mock-sheen" aria-hidden="true" />
          </div>

          <span className="float-chip float-chip-a">
            <span className="dot-live" /> 4 store filters
          </span>
          <span className="float-chip float-chip-b">One library</span>
          <span className="float-chip float-chip-c">
            <kbd>Ctrl</kbd>
            <kbd>K</kbd> quick jump
          </span>
        </div>
      </div>
    </section>
  )
}
