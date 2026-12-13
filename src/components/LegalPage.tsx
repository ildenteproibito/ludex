import { useEffect } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { getLegalDoc, legalIds, legalPaths, type LegalId } from '../legal'
import { useSiteLang } from '../lang'
import { LanguageSwitcher } from './LanguageSwitcher'

export function LegalPage({ id }: { id: LegalId }) {
  const { t, lang } = useSiteLang()
  const doc = getLegalDoc(lang, id)

  useEffect(() => {
    document.title = `${doc.title} — Ludex`
    window.scrollTo(0, 0)
  }, [doc.title])

  return (
    <div className="legal-page">
      <header className="legal-top">
        <div className="container legal-top-inner">
          <a className="brand" href="/" aria-label="Ludex home">
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="brand-word">Ludex</span>
          </a>
          <div className="legal-top-actions">
            <LanguageSwitcher />
            <a className="btn btn-ghost btn-sm" href="/">
              <ArrowLeft size={15} /> {t('backToSite')}
            </a>
          </div>
        </div>
      </header>

      <main className="container legal-main">
        <a className="legal-back" href="/">
          <ArrowLeft size={14} /> {t('backToSite')}
        </a>
        <span className="eyebrow eyebrow-pill">
          <span className="dot-live" /> {t('legalFooter')}
        </span>
        <h1>{doc.title}</h1>
        <p className="legal-lead">{doc.lead}</p>
        <span className="legal-updated">
          {t('legalUpdated')}: {doc.updated}
        </span>

        <div className="legal-page-grid">
          <aside className="legal-page-nav">
            <span className="legal-nav-title">{t('legalContents')}</span>
            <nav>
              {doc.sections.map((section, index) => (
                <a key={section.id} href={`#${section.id}`}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  {section.title}
                </a>
              ))}
            </nav>
            <div className="legal-others">
              {legalIds
                .filter((other) => other !== id)
                .map((other) => (
                  <a key={other} href={legalPaths[other]}>
                    {getLegalDoc(lang, other).title}
                    <ArrowUpRight size={12} />
                  </a>
                ))}
            </div>
          </aside>

          <div className="legal-page-body">
            {doc.sections.map((section, index) => (
              <article key={section.id} id={section.id} className="legal-page-block">
                <h2>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  {section.title}
                </h2>
                {section.body?.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.list && (
                  <ul>
                    {section.list.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </div>
      </main>

      <footer className="legal-page-foot">
        <div className="container legal-foot-inner">
          <span>© 2026 Ludex contributors · MIT</span>
          <nav aria-label={t('legalFooter')}>
            {legalIds.map((other) => (
              <a key={other} href={legalPaths[other]} aria-current={other === id ? 'page' : undefined}>
                {getLegalDoc(lang, other).title}
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  )
}
