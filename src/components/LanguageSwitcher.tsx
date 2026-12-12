import { useEffect, useRef, useState } from 'react'
import { Check, Globe } from 'lucide-react'
import { languages, useSiteLang } from '../lang'

export function LanguageSwitcher() {
  const { lang, setLang } = useSiteLang()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const current = languages.find((item) => item.code === lang) ?? languages[0]

  return <div className="lang" ref={ref}>
    <button
      type="button"
      className="nav-lang"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={`Language: ${current.name}`}
      onClick={() => setOpen((value) => !value)}
    >
      <Globe size={15}/>
      <span>{current.short}</span>
    </button>
    {open && <div className="lang-menu" role="listbox" aria-label="Language">
      {languages.map((item) => <button
        key={item.code}
        type="button"
        role="option"
        aria-selected={item.code === lang}
        className={item.code === lang ? 'is-on' : ''}
        onClick={() => { setLang(item.code); setOpen(false) }}
      >
        <span className="lang-name">{item.name}</span>
        <span className="lang-code">{item.short}</span>
        {item.code === lang && <Check size={14}/>}
      </button>)}
    </div>}
  </div>
}
