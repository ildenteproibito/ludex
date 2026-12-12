import { CalendarDays, Library, Search, Sparkles, Store, Users } from 'lucide-react'
import { Reveal } from '../lib/hooks'

const features = [
  {
    icon: Library,
    title: 'Unified library',
    copy: 'Steam, Epic, GOG and Xbox on a single shelf. Sort by name or playtime, filter by store, launch with one click.',
  },
  {
    icon: Sparkles,
    title: 'Full game pages',
    copy: 'Hero art, a media gallery, HowLongToBeat times, system requirements and your own notes for each game.',
  },
  {
    icon: CalendarDays,
    title: 'Release calendar',
    copy: 'Keep upcoming games on a wishlist with release dates, prices and a countdown for each one.',
  },
  {
    icon: Users,
    title: 'Friends bar',
    copy: 'Friend avatars sit in the top bar, so you can see who is around while you browse your library.',
  },
  {
    icon: Search,
    title: 'Quick search',
    copy: 'One search field for the whole library, with a keyboard shortcut.',
  },
  {
    icon: Store,
    title: 'Store inside',
    copy: 'Open store pages in a window inside the launcher, without a separate browser.',
  },
]

const stats = [
  { value: '04', label: 'store filters' },
  { value: '01', label: 'library' },
  { value: '04', label: 'launcher views' },
  { value: 'MIT', label: 'license' },
]

export function Features() {
  return (
    <section className="section" id="features">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">
              <span className="eyebrow-num">03</span> What is inside
            </span>
            <h2>Small app. Serious details.</h2>
            <p className="lead">
              Ludex started as a nicer way to find the next game to play. It now covers the whole
              desktop — with the details that matter and nothing else.
            </p>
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
                  <h3>{feature.title}</h3>
                  <p>{feature.copy}</p>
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
                <span className="stat-caption">{stat.label}</span>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
