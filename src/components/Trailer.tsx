import { Reveal } from '../lib/hooks'
import { useSiteLang } from '../lang'

export function Trailer() {
  const { t } = useSiteLang()

  return (
    <section className="section" id="trailer">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">
              <span className="eyebrow-num">03</span> {t('trailEyebrow')}
            </span>
            <h2>{t('trailTitle')}</h2>
            <p className="lead">{t('trailLead')}</p>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="trailer-shell">
            <video
              className="trailer-video"
              controls
              playsInline
              preload="metadata"
              poster="/video/trailer-poster.jpg"
              width={1920}
              height={1080}
            >
              <source src="/video/ludex-trailer.mp4" type="video/mp4" />
            </video>

            <p className="trailer-credit">
              {t('trailMusic')}:{' '}
              <a href="https://incompetech.com/" target="_blank" rel="noreferrer">
                {t('trailMusicTrack')}
              </a>{' '}
              (<a href="https://incompetech.com/" target="_blank" rel="noreferrer">incompetech.com</a>),{' '}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                {t('trailMusicLic')}
              </a>
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
