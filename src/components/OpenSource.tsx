import { useState } from 'react'
import { Check, Copy, GitFork, Github, Star, Terminal } from 'lucide-react'
import { Reveal } from '../lib/hooks'
import { CLONE_COMMAND, HAS_REPO, ISSUES_URL, LICENSE_URL, REPO_URL } from '../site'

const points = [
  'MIT license — use it, fork it, ship it.',
  'The website source is public: read the code before you run it.',
  'Issues, ideas and pull requests are in the open.',
]

export function OpenSource() {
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
                <span className="eyebrow-num">04</span> Open source
              </span>
              <h2>Open by default.</h2>
              <p className="lead">
                Ludex is open source. The website source is public now; the launcher code joins
                the same repository with the first build.
              </p>

              <ul className="os-list">
                {points.map((point) => (
                  <li key={point}>
                    <span className="check">
                      <Check size={12} />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>

              {HAS_REPO ? (
                <div className="os-actions">
                  <a className="btn btn-accent" href={REPO_URL} target="_blank" rel="noreferrer">
                    <Star size={16} />
                    Star the repo
                  </a>
                  <a className="btn btn-ghost" href={ISSUES_URL} target="_blank" rel="noreferrer">
                    <Github size={16} />
                    Open an issue
                  </a>
                </div>
              ) : (
                <span className="soon-pill">
                  <span className="dot-live" /> Repository coming soon
                </span>
              )}

              <div className="contrib-chips" aria-label="Ways to contribute">
                <span className="mini-chip">bug reports</span>
                <span className="mini-chip">ideas</span>
                <span className="mini-chip">themes</span>
                <span className="mini-chip">docs</span>
                <span className="mini-chip">translations</span>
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
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="terminal-code">
                    <code>
                      <span className="tok-prompt">$</span> {CLONE_COMMAND}
                      {'\n'}
                      <span className="tok-dim"># build steps are in the README</span>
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
                  <div className="soon-body">
                    <strong>Before the first public build</strong>
                    <ul className="soon-list">
                      <li>
                        <Check size={12} /> README with build steps
                      </li>
                      <li>
                        <Check size={12} /> LICENSE (MIT)
                      </li>
                      <li>
                        <Check size={12} /> CONTRIBUTING and issue templates
                      </li>
                    </ul>
                    <p>Public links appear on this page when the repository is online.</p>
                  </div>
                </div>
              )}

              <div className="os-badges">
                {HAS_REPO ? (
                  <a className="os-badge" href={LICENSE_URL} target="_blank" rel="noreferrer">
                    <GitFork size={13} /> MIT license
                  </a>
                ) : (
                  <span className="os-badge">
                    <GitFork size={13} /> MIT license
                  </span>
                )}
                <span className="os-badge">{HAS_REPO ? 'Public issues' : 'Pre-release'}</span>
                <span className="os-badge">Pull requests welcome</span>
              </div>

              <div className="steps">
                {[
                  ['01', 'Fork', 'Copy the repository to your account.'],
                  ['02', 'Change', 'Make the fix or the feature on a branch.'],
                  ['03', 'Pull request', 'Describe the change and open a PR.'],
                ].map(([num, title, copy]) => (
                  <div key={num} className="step">
                    <span className="step-num">{num}</span>
                    <strong>{title}</strong>
                    <span>{copy}</span>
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
