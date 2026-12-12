import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Copy, Search } from 'lucide-react'
import { CLONE_COMMAND, HAS_REPO, ISSUES_URL, REPO_LABEL, REPO_URL } from '../site'

type Item = {
  label: string
  hint: string
  target?: string
  external?: string
  copy?: string
  kind: string
}

const items: Item[] = [
  { label: 'Library demo', hint: 'One shelf for every store', target: '#library', kind: 'Section' },
  { label: 'Launcher screens', hint: 'Game page, calendar, store, friends', target: '#screens', kind: 'Section' },
  { label: 'Features', hint: 'What is inside the app', target: '#features', kind: 'Section' },
  { label: 'Open source', hint: 'MIT license and repository status', target: '#open-source', kind: 'Section' },
  ...(HAS_REPO
    ? [
        { label: 'Star the repository', hint: REPO_LABEL, external: REPO_URL, kind: 'Link' },
        { label: 'Clone command', hint: 'Copy git clone to clipboard', copy: CLONE_COMMAND, kind: 'Action' },
        { label: 'Report an issue', hint: 'Open the issues page', external: ISSUES_URL, kind: 'Link' },
      ]
    : []),
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(q))
  }, [query])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => !value)
        return
      }
      if (event.key === '/' && !typing && !open) {
        event.preventDefault()
        setOpen(true)
      }
      if (event.key === 'Escape') setOpen(false)
    }
    const onExternal = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('ludex:palette', onExternal)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('ludex:palette', onExternal)
    }
  }, [open])

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      setCopied(false)
      window.setTimeout(() => inputRef.current?.focus(), 40)
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  useEffect(() => {
    setCursor(0)
  }, [query])

  const run = (item: Item) => {
    if (item.copy) {
      navigator.clipboard?.writeText(item.copy).catch(() => undefined)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
      return
    }
    if (item.external) {
      window.open(item.external, '_blank', 'noreferrer')
      setOpen(false)
      return
    }
    if (item.target) {
      const el = document.querySelector(item.target)
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setOpen(false)
    }
  }

  if (!open) return null

  return (
    <div className="palette" role="dialog" aria-modal="true" aria-label="Quick search">
      <button type="button" className="palette-backdrop" onClick={() => setOpen(false)} aria-label="Close search" />
      <div className="palette-panel">
        <div className="palette-input">
          <Search size={17} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Jump to a section, copy the clone command…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setCursor((value) => Math.min(results.length - 1, value + 1))
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setCursor((value) => Math.max(0, value - 1))
              }
              if (event.key === 'Enter' && results[cursor]) run(results[cursor])
            }}
          />
          <kbd>Esc</kbd>
        </div>

        <div className="palette-list">
          {results.map((item, index) => (
            <button
              key={item.label}
              type="button"
              className={`palette-item ${index === cursor ? 'is-active' : ''}`}
              onMouseEnter={() => setCursor(index)}
              onClick={() => run(item)}
            >
              <span className="palette-kind">{item.kind}</span>
              <span className="palette-copy">
                <strong>{copied && item.copy ? 'Copied to clipboard' : item.label}</strong>
                <span>{item.hint}</span>
              </span>
              {item.copy ? <Copy size={14} /> : <ArrowRight size={14} />}
            </button>
          ))}
          {results.length === 0 && <p className="palette-empty">Nothing matches “{query}”.</p>}
        </div>

        <div className="palette-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> open
          </span>
          <span>
            <kbd>Ctrl</kbd> <kbd>K</kbd> toggle
          </span>
        </div>
      </div>
    </div>
  )
}
