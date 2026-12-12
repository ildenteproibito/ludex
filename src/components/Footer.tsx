import { Github } from 'lucide-react'
import { HAS_REPO, ISSUES_URL, LICENSE_URL, REPO_LABEL, REPO_URL } from '../site'

const productLinks: Array<[string, string]> = [
  ['Library', '#library'],
  ['Screens', '#screens'],
  ['Features', '#features'],
  ['Open source', '#open-source'],
]

const columns: Array<{ title: string; links: Array<[string, string | null]> }> = [
  { title: 'Product', links: productLinks },
  ...(HAS_REPO
    ? [
        {
          title: 'Community',
          links: [
            ['GitHub', REPO_URL],
            ['Issues', ISSUES_URL],
          ] as Array<[string, string | null]>,
        },
      ]
    : []),
  {
    title: 'Project',
    links: HAS_REPO
      ? ([
          ['MIT License', LICENSE_URL],
          ['Source code', REPO_URL],
        ] as Array<[string, string | null]>)
      : ([
          ['MIT license', null],
          ['Pre-release', null],
        ] as Array<[string, string | null]>),
  },
]

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-top">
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
              One launcher for every game.
              <br />
              <span className="muted-sm">From ludus (game) + index.</span>
            </p>
            {HAS_REPO && (
              <a className="footer-gh" href={REPO_URL} target="_blank" rel="noreferrer">
                <Github size={15} /> {REPO_LABEL}
              </a>
            )}
          </div>

          <div className={`footer-cols ${columns.length === 2 ? 'is-two' : ''}`}>
            {columns.map((column) => (
              <div key={column.title} className="footer-col">
                <span className="footer-title">{column.title}</span>
                {column.links.map(([label, href]) =>
                  href ? (
                    <a
                      key={label}
                      href={href}
                      {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}
                    >
                      {label}
                    </a>
                  ) : (
                    <span key={label} className="footer-text">
                      {label}
                    </span>
                  ),
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 Ludex contributors · MIT licensed</span>
          <span className="muted-sm">
            Not affiliated with Valve, Epic Games, CD Projekt or Microsoft. Game names shown are
            fictional demo data.
          </span>
        </div>
      </div>
    </footer>
  )
}
