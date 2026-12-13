import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { getLegalDoc, legalIds, type LegalId } from '../legal'
import { useSiteLang } from '../lang'

function isLegalId(value: string): value is LegalId {
  return (legalIds as string[]).includes(value)
}

export function LegalSheet() {
  const { t, lang } = useSiteLang()
  const [docId, setDocId] = useState<LegalId | null>(null)
  const [query, setQuery] = useState('')
  const [openSections, setOpenSections] = useState<string[]>([])
  const [cleared, setCleared] = useState(false)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.replace('#', '')
      setDocId(isLegalId(hash) ? hash : null)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  useEffect(() => {
    if (!docId) return
    setQuery('')
    setCleared(false)
    const first = document.querySelector<HTMLElement>('.legal-scroll')
    if (first) first.scrollTop = 0
    const timer = window.setTimeout(() => closeRef.current?.focus(), 40)
    document.body.style.overflow = 'hidden'
    return () => {
      window.clearTimeout(timer)
      document.body.style.overflow = ''
    }
  }, [docId])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const doc = docId ? getLegalDoc(lang, docId) : null

  const sections = useMemo(() => {
    if (!doc) return []
    const q = query.trim().toLowerCase()
    if (!q) return doc.sections
    return doc.sections.filter((section) =>
      `${section.title} ${(section.body ?? []).join(' ')} ${(section.list ?? []).join(' ')}`.toLowerCase().includes(q),
    )
  }, [doc, query])

  const close = () => {
    history.replaceState(null, '', window.location.pathname + window.location.search)
    setDocId(null)
  }

  const goTo = (id: LegalId) => {
    setDocId(id)
    if (window.location.hash !== `#${id}`) window.location.hash = id
  }

  const jump = (sectionId: string) => {
    const el = document.getElementById(`legal-${sectionId}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const clearLocal = () => {
    try {
      localStorage.removeItem('ludex_site_lang')
      localStorage.removeItem('ludex-favorites')
      setCleared(true)
    } catch {
      setCleared(false)
    }
  }

  if (!doc || !docId) return null

  return (
    <div className="legal" role="dialog" aria-modal="true" aria-label={doc.title}>
      <button type="button" className="legal-backdrop" onClick={close} aria-label={t('legalClose')} />
      <div className="legal-panel">
        <header className="legal-head">
          <div className="legal-head-text">
            <span className="eyebrow eyebrow-pill">
              <span className="dot-live" /> {t('legalFooter')}
            </span>
            <h2>{doc.title}</h2>
            <p>{doc.lead}</p>
            <span className="legal-updated">
              {t('legalUpdated')}: {doc.updated}
            </span>
          </div>
          <button ref={closeRef} type="button" className="legal-close" onClick={close} aria-label={t('legalClose')}>
            <X size={16} />
          </button>
        </header>

        <div className="legal-tabs" role="tablist" aria-label={t('legalFooter')}>
          {legalIds.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={docId === id}
              className={docId === id ? 'is-active' : ''}
              onClick={() => goTo(id)}
            >
              {getLegalDoc(lang, id).title}
            </button>
          ))}
        </div>

        <div className="legal-body">
          <aside className="legal-nav">
            <span className="legal-nav-title">{t('legalContents')}</span>
            <nav>
              {doc.sections.map((section) => (
                <button key={section.id} type="button" onClick={() => jump(section.id)}>
                  {section.title}
                </button>
              ))}
            </nav>
            {docId === 'cookies' && (
              <button type="button" className="legal-clear" onClick={clearLocal}>
                {cleared ? <RefreshCw size={13} /> : <Trash2 size={13} />}
                {cleared ? t('legalCleared') : t('legalClear')}
              </button>
            )}
          </aside>

          <div className="legal-scroll" ref={scrollRef}>
            <label className="legal-search">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('legalSearch')}
                aria-label={t('legalSearch')}
              />
            </label>

            {sections.map((section, index) => {
              const open = query.trim() !== '' || openSections.includes(section.id) || index === 0
              return (
                <article
                  key={section.id}
                  id={`legal-${section.id}`}
                  className={`legal-block ${open ? 'is-open' : ''}`}
                >
                  <button
                    type="button"
                    className="legal-block-head"
                    aria-expanded={open}
                    onClick={() =>
                      setOpenSections((current) =>
                        current.includes(section.id)
                          ? current.filter((item) => item !== section.id)
                          : [...current, section.id],
                      )
                    }
                  >
                    <span className="legal-num">{String(doc.sections.indexOf(section) + 1).padStart(2, '0')}</span>
                    <span>{section.title}</span>
                    <ChevronDown size={15} className="legal-chevron" />
                  </button>
                  {open && (
                    <div className="legal-content">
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
                    </div>
                  )}
                </article>
              )
            })}

            {sections.length === 0 && <p className="legal-empty">{t('legalNoResults')}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
