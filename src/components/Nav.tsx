import { useEffect, useState } from 'react'
import { Github, Menu, Search, X } from 'lucide-react'
import { HAS_REPO, REPO_URL } from '../site'

const links = [
  { href: '#library', label: 'Library' },
  { href: '#screens', label: 'Screens' },
  { href: '#features', label: 'Features' },
  { href: '#open-source', label: 'Open source' },
]

export function Nav() {
  const [progress, setProgress] = useState(0)
  const [open, setOpen] = useState(false)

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
              <span>Search</span>
              <kbd>Ctrl K</kbd>
            </button>
            {HAS_REPO && (
              <a
                className="btn btn-primary btn-sm nav-gh"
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
