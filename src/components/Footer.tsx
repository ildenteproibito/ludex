import { useState } from 'react'
import { ArrowUp, ArrowUpRight, Check, Copy, Github } from 'lucide-react'
import {
  CLONE_COMMAND,
  HAS_REPO,
  ISSUES_URL,
  LICENSE_URL,
  REPO_LABEL,
  REPO_URL,
} from '../site'
import { Reveal, useSpotlight } from '../lib/hooks'

const productLinks: Array<[string, string]> = [
  ['Library', '#library'],
  ['Screens', '#screens'],
  ['Features', '#features'],
  ['Open source', '#open-source'],
]

const projectLinks: Array<[string, string]> = HAS_REPO
  ? [
      ['GitHub', REPO_URL],
      ['Issues', ISSUES_URL],
      ['MIT License', LICENSE_URL],
    ]
  : []

export function Footer() {
  const glow = useSpotlight<HTMLElement>()
  const [copied, setCopied] = useState(false)

  const copyClone = async () => {
    if (!CLONE_COMMAND) return
    let done = false
    try {
      await navigator.clipboard.writeText(CLONE_COMMAND)
      done = true
    } catch {
      try {
        const area = document.createElement('textarea')
        area.value = CLONE_COMMAND
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        done = document.execCommand('copy')
        document.body.removeChild(area)
      } catch {
        done = false
      }
    }
    setCopied(done)
    if (done) window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <footer className="footer" ref={glow}>
      <div className="footer-glow" aria-hidden="true" />

      <div className="container footer-inner">
        <Reveal>
          <div className="footer-lead">
            <div>
              <span className="eyebrow">
                <span className="eyebrow-num">05</span> Ludex
              </span>
              <h2 className="footer-headline">
                Every game.
                <br />
                One shelf.
              </h2>
              <p className="lead">
                One launcher for Steam, Epic, GOG and Xbox. The project is open source and the
                website is part of it.
              </p>
            </div>

            <div className="footer-actions">
              <a className="btn btn-accent" href="#library">
                See the library <ArrowUpRight size={16} />
              </a>
              {HAS_REPO && (
                <a className="btn btn-ghost" href={REPO_URL} target="_blank" rel="noreferrer">
                  <Github size={16} /> Source
                </a>
              )}
            </div>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="footer-grid">
            <div className="footer-brand">
              <a className="brand" href="#top">
                <span className="brand-mark" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="brand-word">Ludex</span>
              </a>
              <p>
                From ludus (game) + index.
                <br />
                <span className="muted-sm">A quieter way to find your next game.</span>
              </p>
              <span className="footer-status">
                <span className="dot-live" /> Pre-release · built in the open
              </span>
              {HAS_REPO && (
                <a className="footer-gh" href={REPO_URL} target="_blank" rel="noreferrer">
                  <Github size={14} /> {REPO_LABEL}
                </a>
              )}
            </div>

            <nav className="footer-col" aria-label="Product">
              <span className="footer-title">Product</span>
              {productLinks.map(([label, href]) => (
                <a key={label} className="footer-link" href={href}>
                  {label}
                </a>
              ))}
            </nav>

            <nav className="footer-col" aria-label="Project">
              <span className="footer-title">Project</span>
              {projectLinks.map(([label, href]) => (
                <a
                  key={label}
                  className="footer-link"
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                >
                  {label}
                  <ArrowUpRight size={12} />
                </a>
              ))}
              <span className="footer-text">Status: pre-release</span>
            </nav>

            <div className="footer-terminal">
              <span className="footer-title">Clone</span>
              <button
                type="button"
                className="clone-box"
                onClick={() => void copyClone()}
                aria-label="Copy the git clone command"
              >
                <code>
                  <span>$</span> {CLONE_COMMAND}
                </code>
                {copied ? (
                  <Check size={15} className="is-copied" />
                ) : (
                  <Copy size={15} />
                )}
              </button>
              <span className="muted-sm">
                {copied ? 'Command copied' : 'Click to copy the command'}
              </span>
            </div>
          </div>
        </Reveal>

        <div className="footer-word" aria-hidden="true">
          LUDEX
        </div>

        <div className="footer-bottom">
          <span>© 2026 Ludex contributors · MIT</span>
          <span className="footer-legal">
            Game names and cover art belong to their owners. Not affiliated with Valve, Epic Games,
            CD Projekt or Microsoft.
          </span>
          <a className="footer-top-link" href="#top">
            Back to top <ArrowUp size={14} />
          </a>
        </div>
      </div>
    </footer>
  )
}
