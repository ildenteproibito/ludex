import { useEffect, useState } from 'react'
import { ArrowDownToLine, RefreshCw, ShieldCheck } from 'lucide-react'
import { Reveal } from '../lib/hooks'
import { useSiteLang, type LangKey } from '../lang'

type Manifest = { version: string; size?: number; setupSize?: number }

const steps: Array<{ title: LangKey; copy: LangKey }> = [
  { title: 'dlStep1t', copy: 'dlStep1c' },
  { title: 'dlStep2t', copy: 'dlStep2c' },
  { title: 'dlStep3t', copy: 'dlStep3c' },
]

export function Download() {
  const { t } = useSiteLang()
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [setupBytes, setSetupBytes] = useState<number | null>(null)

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

  useEffect(() => {
    let alive = true
    fetch('/download/Ludex-Setup.exe', { method: 'HEAD', cache: 'no-store' })
      .then((response) => {
        const length = Number(response.headers.get('content-length'))
        if (alive && response.ok && length > 0) setSetupBytes(length)
      })
      .catch(() => {
        // The size from the manifest is the fallback.
      })
    return () => {
      alive = false
    }
  }, [])

  const bytes = setupBytes ?? (manifest && manifest.setupSize ? manifest.setupSize : 0)
  const size = bytes > 0 ? (bytes / 1048576).toFixed(2) + ' MB' : 'n/a'

  return (
    <section className="section download" id="download">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">
              <span className="eyebrow-num">05</span> {t('dlEyebrow')}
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
                <b>{manifest ? 'v' + manifest.version : 'n/a'}</b>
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
