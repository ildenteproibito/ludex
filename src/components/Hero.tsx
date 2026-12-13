import { Download } from 'lucide-react'
import { useSpotlight, useTilt } from '../lib/hooks'
import { useSiteLang } from '../lang'

export function Hero() {
  const { t } = useSiteLang()
  const spotlightRef = useSpotlight<HTMLElement>()
  const mockRef = useTilt<HTMLDivElement>(3.5)

  return (
    <section className="hero" id="top" ref={spotlightRef}>
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-grid-bg" aria-hidden="true" />

      <div className="container hero-inner">
        <a className="eyebrow eyebrow-pill" href="#open-source">
          <span className="dot-live" />
          {t('heroBadge')}
        </a>

        <h1>
          {t('heroTitleA')}
          <br />
          <span className="grad">{t('heroTitleB')}</span>
        </h1>

        <p className="hero-sub">{t('heroLead')}</p>

        <div className="hero-actions">
          <a className="btn btn-primary" href="/download/Ludex-Setup.exe">
            <Download size={16} />
            {t('dlBtn')}
          </a>
          <a className="btn btn-ghost" href="#screens">
            {t('heroScreens')}
          </a>
        </div>

        <p className="hero-meta">{t('heroMeta')}</p>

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
            <span className="dot-live" /> {t('chipStores')}
          </span>
          <span className="float-chip float-chip-b">{t('chipLibrary')}</span>
          <span className="float-chip float-chip-c">
            <kbd>Ctrl</kbd>
            <kbd>K</kbd> {t('chipJump')}
          </span>
        </div>
      </div>
    </section>
  )
}
