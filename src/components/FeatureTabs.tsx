import { useState } from 'react'
import { Reveal } from '../lib/hooks'

type TabId = 'game' | 'library' | 'calendar' | 'store' | 'settings'

interface Tab {
  id: TabId
  label: string
  hint: string
  src: string
  alt: string
}

const tabs: Tab[] = [
  {
    id: 'game',
    label: 'Game page',
    hint: 'Hero art, media and specs',
    src: '/screens/game.png',
    alt: 'Ludex game page for Final Fantasy Resonance with hero art, play button and overview',
  },
  {
    id: 'library',
    label: 'Library',
    hint: 'Covers, search and launch',
    src: '/screens/library.png',
    alt: 'Ludex library grid with the game covers and store filters',
  },
  {
    id: 'calendar',
    label: 'Calendar',
    hint: 'Wishlist and releases',
    src: '/screens/calendar.png',
    alt: 'Ludex calendar with December releases, upcoming games and a wishlist',
  },
  {
    id: 'store',
    label: 'Store',
    hint: 'A store page in the app',
    src: '/screens/store.png',
    alt: 'Ludex store window with the Epic Games store open inside the launcher',
  },
  {
    id: 'settings',
    label: 'Settings',
    hint: 'Themes, library and startup',
    src: '/screens/settings.png',
    alt: 'Ludex settings window with the About panel, version and update buttons',
  },
]

export function FeatureTabs() {
  const [active, setActive] = useState<TabId>('game')
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]

  return (
    <section className="section" id="screens">
      <div className="container">
        <Reveal>
          <div className="section-head split">
            <div>
              <span className="eyebrow">
                <span className="eyebrow-num">02</span> Screens
              </span>
              <h2>The whole launcher, in five views.</h2>
              <p className="lead">
                Real screenshots from the app. Click a tab to look at the game page, the library,
                the release calendar, the store or the settings.
              </p>
            </div>
            <div className="tabs-hint">
              <kbd>Ctrl</kbd>
              <kbd>K</kbd>
              <span>jump anywhere</span>
            </div>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="tabs-shell">
            <div className="tablist" role="tablist" aria-label="Launcher screens">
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
                  <span className="tab-label">{tab.label}</span>
                  <span className="tab-hint">{tab.hint}</span>
                </button>
              ))}
            </div>

            <div className="tab-stage" role="tabpanel" id={`panel-${active}`} key={active}>
              <img
                className="shot"
                src={current.src}
                alt={current.alt}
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
