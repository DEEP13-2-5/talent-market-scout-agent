import { useMemo, useState } from 'react'
import Icon from './Icon'
import {
  confidenceLevel,
  confidenceTone,
  copyText,
  downloadBriefJson,
  downloadBriefMarkdown,
  extractPercentages,
  outlookTone,
} from '../lib/brief'

function initials(value = '') {
  return (
    value
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || '?'
  )
}

function Kpi({ icon, label, value, hint, tone = 'mint' }) {
  return (
    <div className={`kpi-card tone-${tone}`}>
      <span className="kpi-icon">
        <Icon name={icon} size={17} />
      </span>
      <span className="kpi-label">{label}</span>
      <strong className={`kpi-value ${String(value).length > 22 ? 'is-long' : ''}`}>{value}</strong>
      {hint && <span className="kpi-hint">{hint}</span>}
    </div>
  )
}

function ConfidenceMeter({ level }) {
  return (
    <span className="confidence-meter" aria-hidden="true">
      {[1, 2, 3].map((bar) => (
        <i key={bar} className={bar <= level ? 'is-on' : ''} />
      ))}
    </span>
  )
}

export default function BriefView({ brief, isDemo = false, onNewRun, onOpenPipeline }) {
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState('recent')
  const [onlySalary, setOnlySalary] = useState(false)
  const [onlyFresh, setOnlyFresh] = useState(false)
  const [copied, setCopied] = useState(false)

  const notes = brief?.run_notes || {}
  const postings = brief?.sample_postings || []
  const skills = brief?.recommendations?.top_skills || []
  const percentages = useMemo(() => extractPercentages(brief), [brief])

  const visiblePostings = useMemo(() => {
    const query = filter.trim().toLowerCase()
    let rows = postings.filter((posting) => {
      if (onlySalary && !posting.salary) return false
      if (onlyFresh && (posting.posted_days_ago === null || posting.posted_days_ago === undefined || posting.posted_days_ago > 7)) {
        return false
      }
      if (!query) return true
      const haystack = [
        posting.title,
        posting.company,
        posting.location,
        posting.why_apply,
        ...(posting.tech_required || []),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })

    if (sort === 'recent') {
      rows = [...rows].sort((a, b) => (a.posted_days_ago ?? 999) - (b.posted_days_ago ?? 999))
    } else if (sort === 'company') {
      rows = [...rows].sort((a, b) => (a.company || '').localeCompare(b.company || ''))
    } else if (sort === 'salary') {
      rows = [...rows].sort((a, b) => Number(Boolean(b.salary)) - Number(Boolean(a.salary)))
    }

    return rows
  }, [postings, filter, sort, onlySalary, onlyFresh])

  if (!brief) return null

  const handleCopy = async () => {
    try {
      await copyText(brief.summary || '')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const salaryBand = brief.recommendations?.salary_band || 'insufficient pay data'
  const topSkill = skills[0] || 'not stated'
  const freshValue = percentages.freshness === null ? '—' : `${percentages.freshness}%`
  const payValue = percentages.payDisclosure === null ? '—' : `${percentages.payDisclosure}%`

  return (
    <section className="brief" id="brief" aria-labelledby="brief-title">
      <div className="brief-head">
        <div className="brief-heading">
          <span className="eyebrow">
            <Icon name="spark" size={14} />
            Market intelligence brief
          </span>
          <h2 id="brief-title">{brief.recommendations?.job_title || 'Talent market brief'}</h2>
          <p>
            {notes.postings_analysed ?? 0} relevant postings analysed · {postings.length} sample cards · all
            numbers computed in Python
          </p>
        </div>

        <div className="brief-actions">
          <button type="button" className="btn btn-ghost" onClick={handleCopy}>
            <Icon name={copied ? 'check' : 'copy'} size={16} />
            {copied ? 'Copied' : 'Copy summary'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => downloadBriefJson(brief)}>
            <Icon name="download" size={16} />
            JSON
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => downloadBriefMarkdown(brief)}>
            <Icon name="file" size={16} />
            Markdown
          </button>
          {onNewRun && (
            <button type="button" className="btn btn-primary" onClick={onNewRun}>
              <Icon name="refresh" size={16} />
              New search
            </button>
          )}
        </div>
      </div>

      {isDemo && (
        <div className="demo-banner">
          <Icon name="info" size={16} />
          <span>
            Sample brief from a previous run — useful for exploring the dashboard without live API keys.
          </span>
          {onNewRun && (
            <button type="button" onClick={onNewRun}>
              Start a live run
              <Icon name="arrowRight" size={14} />
            </button>
          )}
        </div>
      )}

      <div className="kpi-grid">
        <Kpi
          icon="users"
          label="Postings analysed"
          value={notes.postings_analysed ?? 0}
          hint="deduplicated & relevance-filtered"
          tone="mint"
        />
        <Kpi
          icon="clock"
          label="7-day freshness"
          value={freshValue}
          hint={percentages.freshness === null ? 'not stated in brief' : 'posted within the last week'}
          tone="lime"
        />
        <Kpi
          icon="chart"
          label="Pay disclosure"
          value={payValue}
          hint={percentages.payDisclosure === null ? 'not stated in brief' : 'share of annual pay disclosed'}
          tone="amber"
        />
        <Kpi
          icon="briefcase"
          label="Annual salary band"
          value={salaryBand}
          hint="Q1–Q3 annualized where disclosed"
          tone="slate"
        />
      </div>

      <div className="brief-split">
        <article className="card summary-card">
          <div className="card-head">
            <span className="card-icon">
              <Icon name="spark" size={18} />
            </span>
            <div>
              <span className="eyebrow eyebrow-muted">Executive summary</span>
              <h3>What the market is saying</h3>
            </div>
          </div>
          <p className="summary-text">{brief.summary}</p>

          <div className="recommendation-grid">
            <div>
              <span>Job title</span>
              <strong>{brief.recommendations?.job_title || 'not stated'}</strong>
            </div>
            <div>
              <span>Salary band</span>
              <strong>{salaryBand}</strong>
            </div>
            <div>
              <span>Top skill signal</span>
              <strong>{topSkill}</strong>
            </div>
          </div>
        </article>

        <article className={`card outlook-card is-${outlookTone(brief.outlook?.label)}`}>
          <div className="card-head">
            <span className="card-icon">
              <Icon name="target" size={18} />
            </span>
            <div>
              <span className="eyebrow eyebrow-muted">Hiring outlook</span>
              <h3>Demand-side signal</h3>
            </div>
          </div>

          <div className="outlook-label">
            <span className="outlook-pulse" aria-hidden="true" />
            {brief.outlook?.label || 'not stated'}
          </div>

          <p className="outlook-reason">{brief.outlook?.reason}</p>

          <div className="outlook-foot">
            <Icon name="shield" size={14} />
            Heuristic based on volume, employer concentration and 7-day freshness — not candidate supply.
          </div>
        </article>
      </div>

      <div className="insight-grid">
        {(brief.insights || []).map((insight, index) => {
          const tone = confidenceTone(insight.confidence)
          return (
            <article className={`card insight-card is-${tone}`} key={`${insight.text}-${index}`}>
              <div className="insight-top">
                <span className={`badge badge-${tone}`}>
                  <ConfidenceMeter level={confidenceLevel(insight.confidence)} />
                  {insight.confidence} confidence
                </span>
                <span className="insight-n">n = {insight.n_postings}</span>
              </div>
              <p>{insight.text}</p>
            </article>
          )
        })}
      </div>

      <div className="brief-split lower">
        <article className="card skills-card">
          <div className="card-head">
            <span className="card-icon">
              <Icon name="layers" size={18} />
            </span>
            <div>
              <span className="eyebrow eyebrow-muted">Skill signals</span>
              <h3>Top skills from snippets</h3>
            </div>
            <span className="card-count">{skills.length}</span>
          </div>

          {skills.length ? (
            <ol className="skill-rank">
              {skills.map((skill, index) => (
                <li key={`${skill}-${index}`}>
                  <span className="skill-rank-num">{String(index + 1).padStart(2, '0')}</span>
                  <span className="skill-rank-name">{skill}</span>
                  <span className="skill-rank-tag">snippet</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="empty-copy">No skills were stated in the available snippets.</p>
          )}

          <p className="card-note">
            <Icon name="info" size={14} />
            Extracted from truncated Adzuna snippets, so skill confidence is automatically downgraded one level.
          </p>
        </article>

        <article className="card audit-card">
          <div className="card-head">
            <span className="card-icon">
              <Icon name="terminal" size={18} />
            </span>
            <div>
              <span className="eyebrow eyebrow-muted">Run log</span>
              <h3>Audit trail</h3>
            </div>
            {onOpenPipeline && (
              <button type="button" className="text-btn" onClick={onOpenPipeline}>
                Inspect graph
                <Icon name="arrowRight" size={14} />
              </button>
            )}
          </div>

          <div className="audit-grid">
            <div>
              <span>Postings analysed</span>
              <strong>{notes.postings_analysed ?? 0}</strong>
            </div>
            <div>
              <span>Clarification questions</span>
              <strong>{notes.questions_asked?.length || 0}</strong>
            </div>
            <div>
              <span>Assumptions</span>
              <strong>{notes.assumptions?.length || 0}</strong>
            </div>
            <div className={notes.api_failures?.length ? 'has-error' : ''}>
              <span>API failures</span>
              <strong>{notes.api_failures?.length || 0}</strong>
            </div>
          </div>

          {notes.questions_asked?.length > 0 && (
            <div className="audit-block">
              <span>Questions asked</span>
              <ul>
                {notes.questions_asked.map((question, index) => (
                  <li key={`${question}-${index}`}>{question}</li>
                ))}
              </ul>
            </div>
          )}

          {notes.assumptions?.length > 0 && (
            <div className="audit-block">
              <span>Assumptions &amp; memory</span>
              <ul>
                {notes.assumptions.map((assumption, index) => (
                  <li key={`${assumption}-${index}`}>{assumption}</li>
                ))}
              </ul>
            </div>
          )}

          {notes.api_failures?.length > 0 ? (
            <details className="failure-details">
              <summary>
                <Icon name="alert" size={15} />
                {notes.api_failures.length} API failure{notes.api_failures.length === 1 ? '' : 's'} recorded
                <Icon name="chevron" size={15} />
              </summary>
              <ul>
                {notes.api_failures.map((failure, index) => (
                  <li key={`${failure}-${index}`}>{failure}</li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="audit-clean">
              <Icon name="check" size={14} />
              No API failures recorded for this run.
            </p>
          )}
        </article>
      </div>

      <div className="postings-panel">
        <div className="postings-head">
          <div>
            <span className="eyebrow">Live sample</span>
            <h3>Recent postings</h3>
            <p>
              Showing {visiblePostings.length} of {postings.length} cards. Links open the original Adzuna posting.
            </p>
          </div>

          <div className="postings-controls">
            <label className="search-input">
              <Icon name="search" size={16} />
              <input
                type="search"
                placeholder="Filter title, company or tech…"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                aria-label="Filter postings"
              />
            </label>

            <select
              className="input-field compact"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              aria-label="Sort postings"
            >
              <option value="recent">Newest first</option>
              <option value="company">Company A–Z</option>
              <option value="salary">Salary disclosed</option>
            </select>

            <button
              type="button"
              className={`toggle-chip ${onlySalary ? 'is-on' : ''}`}
              onClick={() => setOnlySalary((value) => !value)}
              aria-pressed={onlySalary}
            >
              Pay disclosed
            </button>
            <button
              type="button"
              className={`toggle-chip ${onlyFresh ? 'is-on' : ''}`}
              onClick={() => setOnlyFresh((value) => !value)}
              aria-pressed={onlyFresh}
            >
              ≤ 7 days
            </button>
          </div>
        </div>

        {postings.length === 0 ? (
          <div className="empty-state">
            <span>
              <Icon name="search" size={22} />
            </span>
            <h4>No postings returned</h4>
            <p>
              The graph completed but Adzuna returned no relevant postings for this market. Try a broader title,
              a different city, or check the run log for API failures.
            </p>
          </div>
        ) : visiblePostings.length === 0 ? (
          <div className="empty-state">
            <span>
              <Icon name="search" size={22} />
            </span>
            <h4>No matching cards</h4>
            <p>Clear the filters or search a different skill to see the sample postings.</p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setFilter('')
                setOnlySalary(false)
                setOnlyFresh(false)
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="jobs-grid">
            {visiblePostings.map((job, index) => (
              <article className="job-card" key={`${job.url}-${index}`}>
                <div className="job-top">
                  <span className="job-logo">{initials(job.company)}</span>
                  <div className="job-title-wrap">
                    <h4>{job.title}</h4>
                    <p>
                      <Icon name="building" size={13} />
                      {job.company}
                    </p>
                  </div>
                  {job.posted_days_ago !== null && job.posted_days_ago !== undefined && (
                    <span className={`freshness-badge ${job.posted_days_ago <= 7 ? 'is-fresh' : ''}`}>
                      {job.posted_days_ago}d ago
                    </span>
                  )}
                </div>

                <div className="job-meta">
                  <span>
                    <Icon name="pin" size={14} />
                    {job.location}
                  </span>
                  {job.salary ? (
                    <span className="salary-pill">{job.salary}</span>
                  ) : (
                    <span className="salary-missing">pay not disclosed</span>
                  )}
                </div>

                <div className="skills-wrap">
                  {(job.tech_required || []).map((tech, techIndex) => (
                    <span className="skill-chip" key={`${tech}-${techIndex}`}>
                      {tech}
                    </span>
                  ))}
                </div>

                <p className="job-why">
                  {job.why_apply && job.why_apply !== 'not stated'
                    ? job.why_apply
                    : 'Snippet did not include a clear reason to apply.'}
                </p>

                <div className="job-foot">
                  <span>Adzuna posting</span>
                  {job.url ? (
                    <a href={job.url} target="_blank" rel="noreferrer" className="job-link">
                      View posting
                      <Icon name="arrowUpRight" size={15} />
                    </a>
                  ) : (
                    <span className="job-link is-disabled">No link</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
