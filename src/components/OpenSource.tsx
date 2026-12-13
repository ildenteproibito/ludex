import { useState } from 'react'
import { Check, Copy, GitFork, Github, Star, Terminal } from 'lucide-react'
import { Reveal } from '../lib/hooks'
import { useSiteLang, type LangKey } from '../lang'
import { CLONE_COMMAND, HAS_REPO, ISSUES_URL, LICENSE_URL, REPO_URL } from '../site'

const points: LangKey[] = ['osPoint1', 'osPoint2', 'osPoint3']

export function OpenSource() {
  const { t } = useSiteLang()
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CLONE_COMMAND)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="section open-source" id="open-source">
      <div className="container">
        <div className="os-grid">
          <Reveal>
            <div>
              <span className="eyebrow">
                <span className="eyebrow-num">05</span> {t('osEyebrow')}
              </span>
              <h2>{t('osTitle')}</h2>
              <p className="lead">{t('osLead')}</p>

              <ul className="os-list">
                {points.map((point) => (
                  <li key={point}>
                    <span className="check">
                      <Check size={12} />
                    </span>
                    {t(point)}
                  </li>
                ))}
              </ul>

              {HAS_REPO ? (
                <div className="os-actions">
                  <a className="btn btn-accent" href={REPO_URL} target="_blank" rel="noreferrer">
                    <Star size={16} />
                    {t('starRepo')}
                  </a>
                  <a className="btn btn-ghost" href={ISSUES_URL} target="_blank" rel="noreferrer">
                    <Github size={16} />
                    {t('openIssue')}
                  </a>
                </div>
              ) : (
                <span className="soon-pill">
                  <span className="dot-live" /> {t('publicIssues')}
                </span>
              )}

              <div className="contrib-chips" aria-label={t('openSource')}>
                <span className="mini-chip">{t('chipBugs')}</span>
                <span className="mini-chip">{t('chipIdeas')}</span>
                <span className="mini-chip">{t('chipThemes')}</span>
                <span className="mini-chip">{t('chipDocs')}</span>
                <span className="mini-chip">{t('chipTranslations')}</span>
              </div>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <div className="terminal-wrap">
              {HAS_REPO ? (
                <div className="terminal">
                  <div className="terminal-bar">
                    <span className="terminal-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="terminal-title">
                      <Terminal size={12} /> zsh — ludex
                    </span>
                    <button type="button" className="terminal-copy" onClick={copy}>
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      {copied ? t('copiedLabel') : t('copyLabel')}
                    </button>
                  </div>
                  <pre className="terminal-code">
                    <code>
                      <span className="tok-prompt">$</span> {CLONE_COMMAND}
                      {'\n'}
                      <span className="tok-dim">{t('buildNote')}</span>
                    </code>
                  </pre>
                </div>
              ) : (
                <div className="terminal soon-card">
                  <div className="terminal-bar">
                    <span className="terminal-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="terminal-title">
                      <Terminal size={12} /> repository
                    </span>
                    <span className="soon-tag">pre-release</span>
                  </div>
                </div>
              )}

              <div className="os-badges">
                {HAS_REPO ? (
                  <a className="os-badge" href={LICENSE_URL} target="_blank" rel="noreferrer">
                    <GitFork size={13} /> {t('mitLicense')}
                  </a>
                ) : (
                  <span className="os-badge">
                    <GitFork size={13} /> {t('mitLicense')}
                  </span>
                )}
                <span className="os-badge">{HAS_REPO ? t('publicIssues') : t('prWelcome')}</span>
                <span className="os-badge">{t('prWelcome')}</span>
              </div>

              <div className="steps">
                {([
                  ['01', 'step1t', 'step1c'],
                  ['02', 'step2t', 'step2c'],
                  ['03', 'step3t', 'step3c'],
                ] as Array<[string, LangKey, LangKey]>).map(([num, title, copy]) => (
                  <div key={num} className="step">
                    <span className="step-num">{num}</span>
                    <strong>{t(title)}</strong>
                    <span>{t(copy)}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
