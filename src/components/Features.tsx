import { CalendarDays, Library, Search, Sparkles, Store, Users } from 'lucide-react'
import { Reveal } from '../lib/hooks'
import { useSiteLang, type LangKey } from '../lang'

const features: Array<{ icon: typeof Library; title: LangKey; copy: LangKey }> = [
  { icon: Library, title: 'f1t', copy: 'f1c' },
  { icon: Sparkles, title: 'f2t', copy: 'f2c' },
  { icon: CalendarDays, title: 'f3t', copy: 'f3c' },
  { icon: Users, title: 'f4t', copy: 'f4c' },
  { icon: Search, title: 'f5t', copy: 'f5c' },
  { icon: Store, title: 'f6t', copy: 'f6c' },
]

const stats: Array<{ value: string; label: LangKey }> = [
  { value: '4', label: 'statStores' },
  { value: '1', label: 'statLibrary' },
  { value: '5', label: 'statScreens' },
  { value: 'MIT', label: 'statLicense' },
]

export function Features() {
  const { t } = useSiteLang()

  return (
    <section className="section" id="features">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">
              <span className="eyebrow-num">03</span> {t('featEyebrow')}
            </span>
            <h2>{t('featTitle')}</h2>
            <p className="lead">{t('featLead')}</p>
          </div>
        </Reveal>

        <div className="feature-grid">
          {features.map((feature, index) => {
            const Icon = feature.icon
            return (
              <Reveal key={feature.title} delay={index * 45}>
                <article className="feature-card">
                  <span className="feature-icon">
                    <Icon size={19} />
                  </span>
                  <h3>{t(feature.title)}</h3>
                  <p>{t(feature.copy)}</p>
                  <span className="feature-arrow" aria-hidden="true">
                    ↗
                  </span>
                </article>
              </Reveal>
            )
          })}
        </div>

        <Reveal delay={80}>
          <div className="stats-strip">
            {stats.map((stat) => (
              <div key={stat.label} className="stat">
                <span className="stat-number">{stat.value}</span>
                <span className="stat-caption">{t(stat.label)}</span>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
