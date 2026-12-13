import { useEffect, useState } from 'react'
import { Download, Github, Menu, Search, X } from 'lucide-react'
import { HAS_REPO, REPO_URL } from '../site'
import { useSiteLang } from '../lang'
import { LanguageSwitcher } from './LanguageSwitcher'

export function Nav() {
  const { t } = useSiteLang()
  const [progress, setProgress] = useState(0)
  const [open, setOpen] = useState(false)
  const links = [
    { href: '#library', label: t('library') },
    { href: '#screens', label: t('screens') },
    { href: '#features', label: t('features') },
    { href: '#download', label: t('download') },
    { href: '#open-source', label: t('openSource') },
  ]

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <a className="skip" href="#main">
        {t('skip')}
      </a>
      <div className="scroll-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <header className="nav-wrap">
        <nav className="nav" aria-label="Main">
          <a className="brand" href="#top" aria-label="Ludex home">
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="brand-word">Ludex</span>
          </a>

          <div className="nav-links">
            {links.map((link) => (
              <a key={link.href} className="nav-link" href={link.href}>
                {link.label}
              </a>
            ))}
          </div>

          <div className="nav-actions">
            <button
              type="button"
              className="nav-search"
              onClick={() => window.dispatchEvent(new Event('ludex:palette'))}
              aria-label="Open quick search"
            >
              <Search size={15} />
              <span>{t('search')}</span>
              <kbd>Ctrl K</kbd>
            </button>
            <LanguageSwitcher />
            <a className="btn btn-primary btn-sm nav-dl" href="/download/Ludex-Setup.exe">
              <Download size={15} />
              <span>{t('download')}</span>
            </a>
            {HAS_REPO && (
              <a
                className="btn btn-ghost btn-sm nav-gh"
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
              >
                <Github size={15} />
                <span>GitHub</span>
              </a>
            )}
            <button
              type="button"
              className="nav-burger"
              onClick={() => setOpen((value) => !value)}
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </nav>

        {open && (
          <div className="nav-sheet">
            {links.map((link) => (
              <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
                {link.label}
              </a>
            ))}
            <a className="nav-sheet-dl" href="/download/Ludex-Setup.exe" onClick={() => setOpen(false)}>
              <Download size={15} /> {t('dlBtn')}
            </a>
            {HAS_REPO && (
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                GitHub ↗
              </a>
            )}
          </div>
        )}
      </header>
    </>
  )
}
