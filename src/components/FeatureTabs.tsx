import { useState } from 'react'
import { Reveal } from '../lib/hooks'
import { useSiteLang, type LangKey } from '../lang'

type TabId = 'game' | 'library' | 'calendar' | 'store' | 'settings'

interface Tab {
  id: TabId
  label: LangKey
  hint: LangKey
  src: string
}

const tabs: Tab[] = [
  { id: 'game', label: 'tabGame', hint: 'tabGameHint', src: '/screens/game.png' },
  { id: 'library', label: 'tabLibrary', hint: 'tabLibraryHint', src: '/screens/library.png' },
  { id: 'calendar', label: 'tabCalendar', hint: 'tabCalendarHint', src: '/screens/calendar.png' },
  { id: 'store', label: 'tabStore', hint: 'tabStoreHint', src: '/screens/store.png' },
  { id: 'settings', label: 'tabSettings', hint: 'tabSettingsHint', src: '/screens/settings.png' },
]

export function FeatureTabs() {
  const { t } = useSiteLang()
  const [active, setActive] = useState<TabId>('game')
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]

  return (
    <section className="section" id="screens">
      <div className="container">
        <Reveal>
          <div className="section-head split">
            <div>
              <span className="eyebrow">
                <span className="eyebrow-num">02</span> {t('scrEyebrow')}
              </span>
              <h2>{t('scrTitle')}</h2>
              <p className="lead">{t('scrLead')}</p>
            </div>
            <div className="tabs-hint">
              <kbd>Ctrl</kbd>
              <kbd>K</kbd>
              <span>{t('scrHint')}</span>
            </div>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="tabs-shell">
            <div className="tablist" role="tablist" aria-label={t('scrEyebrow')}>
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active === tab.id}
                  aria-controls={`panel-${tab.id}`}
                  className={`tab ${active === tab.id ? 'is-active' : ''}`}
                  onClick={() => setActive(tab.id)}
                >
                  <span className="tab-label">{t(tab.label)}</span>
                  <span className="tab-hint">{t(tab.hint)}</span>
                </button>
              ))}
            </div>

            <div className="tab-stage" role="tabpanel" id={`panel-${active}`} key={active}>
              <img
                className="shot"
                src={current.src}
                alt={`Ludex — ${t(current.label)}`}
                width={1600}
                height={875}
              />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
