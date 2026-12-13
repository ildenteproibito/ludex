import { useEffect, useState } from 'react'
import { ArrowDownToLine, RefreshCw, ShieldCheck } from 'lucide-react'
import { Reveal } from '../lib/hooks'
import { useSiteLang, type LangKey } from '../lang'

type Manifest = { version: string; size: number }

const steps: Array<{ title: LangKey; copy: LangKey }> = [
  { title: 'dlStep1t', copy: 'dlStep1c' },
  { title: 'dlStep2t', copy: 'dlStep2c' },
  { title: 'dlStep3t', copy: 'dlStep3c' },
]

export function Download() {
  const { t } = useSiteLang()
  const [manifest, setManifest] = useState<Manifest | null>(null)

  useEffect(() => {
    let alive = true
    fetch('/update/manifest.json', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (alive && data && typeof data.version === 'string') setManifest(data)
      })
      .catch(() => {
        // Keep the static labels when the manifest is not reachable.
      })
    return () => {
      alive = false
    }
  }, [])

  const size = manifest && manifest.size > 0 ? (manifest.size / 1048576).toFixed(1) + ' MB' : '—'

  return (
    <section className="section download" id="download">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">
              <span className="eyebrow-num">04</span> {t('dlEyebrow')}
            </span>
            <h2>{t('dlTitle')}</h2>
            <p className="lead">{t('dlLead')}</p>
          </div>
        </Reveal>

        <div className="download-grid">
          <Reveal>
            <div className="dl-card">
              <div className="dl-row">
                <span>{t('dlVersion')}</span>
                <b>{manifest ? 'v' + manifest.version : '—'}</b>
              </div>
              <div className="dl-row">
                <span>{t('dlSize')}</span>
                <b>{size}</b>
              </div>
              <div className="dl-row">
                <span>{t('dlRequires')}</span>
                <b>Windows 10 / 11 · 64-bit</b>
              </div>

              <a className="btn btn-primary dl-btn" href="/download/Ludex-Setup.exe">
                <ArrowDownToLine size={17} />
                {t('dlBtn')}
              </a>

              <div className="dl-checks">
                <span>
                  <ShieldCheck size={13} /> {t('dlChecks')}
                </span>
                <span>
                  <RefreshCw size={13} /> {t('dlKeepData')}
                </span>
              </div>

              <p className="dl-note">{t('dlNote')}</p>
            </div>
          </Reveal>

          <Reveal delay={70}>
            <ol className="dl-steps">
              {steps.map((step) => (
                <li key={step.title}>
                  <div>
                    <h3>{t(step.title)}</h3>
                    <p>{t(step.copy)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
