import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Copy, Search } from 'lucide-react'
import { useSiteLang, type LangKey } from '../lang'
import { CLONE_COMMAND, HAS_REPO, ISSUES_URL, REPO_LABEL, REPO_URL } from '../site'

type Item = {
  label: LangKey
  hint: LangKey
  target?: string
  external?: string
  copy?: string
  kind: 'kindSection' | 'kindLink' | 'kindAction'
}

const baseItems: Item[] = [
  { label: 'pLibrary', hint: 'pLibraryHint', target: '#library', kind: 'kindSection' },
  { label: 'pScreens', hint: 'pScreensHint', target: '#screens', kind: 'kindSection' },
  { label: 'pFeatures', hint: 'pFeaturesHint', target: '#features', kind: 'kindSection' },
  { label: 'pSource', hint: 'pSourceHint', target: '#open-source', kind: 'kindSection' },
]

const repoItems: Item[] = [
  { label: 'pStar', hint: 'pStarHint', external: REPO_URL, kind: 'kindLink' },
  { label: 'pClone', hint: 'pCloneHint', copy: CLONE_COMMAND, kind: 'kindAction' },
  { label: 'pIssue', hint: 'pIssueHint', external: ISSUES_URL, kind: 'kindLink' },
]

export function CommandPalette() {
  const { t } = useSiteLang()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const items = HAS_REPO ? [...baseItems, ...repoItems] : baseItems

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => `${t(item.label)} ${t(item.hint)} ${REPO_LABEL}`.toLowerCase().includes(q))
  }, [items, query, t])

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
    <div className="palette" role="dialog" aria-modal="true" aria-label={t('search')}>
      <button type="button" className="palette-backdrop" onClick={() => setOpen(false)} aria-label={t('paletteToggle')} />
      <div className="palette-panel">
        <div className="palette-input">
          <Search size={17} />
          <input
            ref={inputRef}
            value={query}
            placeholder={t('palettePlaceholder')}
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
              <span className="palette-kind">{t(item.kind)}</span>
              <span className="palette-copy">
                <strong>{copied && item.copy ? t('paletteCopied') : t(item.label)}</strong>
                <span>{t(item.hint)}</span>
              </span>
              {item.copy ? <Copy size={14} /> : <ArrowRight size={14} />}
            </button>
          ))}
          {results.length === 0 && <p className="palette-empty">{t('paletteEmpty')}</p>}
        </div>

        <div className="palette-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> {t('paletteNav')}
          </span>
          <span>
            <kbd>↵</kbd> {t('paletteOpen')}
          </span>
          <span>
            <kbd>Ctrl</kbd> <kbd>K</kbd> {t('paletteToggle')}
          </span>
        </div>
      </div>
    </div>
  )
}
