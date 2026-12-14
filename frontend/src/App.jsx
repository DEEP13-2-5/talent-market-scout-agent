import { useEffect, useMemo, useState } from 'react'
import BriefView from './components/BriefView'
import ClarifyPanel from './components/ClarifyPanel'
import Icon from './components/Icon'
import LangGraphView from './components/LangGraphView'
import PlanApproval from './components/PlanApproval'
import RunProgress from './components/RunProgress'
import ScoutCharacter from './components/ScoutCharacter'
import { API_BASE, extractResume, resumeRun, startRun } from './lib/api'
import { activityFor, computeNodeStates, stageAfterResume } from './lib/pipeline'
import { SAMPLE_BRIEF } from './data/sampleBrief'

const PRESETS = [
  {
    label: 'Data Analyst · Bangalore',
    role: 'Data Analyst',
    location: 'Bangalore',
    details: '',
  },
  {
    label: 'Backend Engineer · Austin',
    role: 'Backend Engineer',
    location: 'Austin, TX',
    details: 'Python, FastAPI, 5+ years',
  },
  {
    label: 'Engineer · Texas (clarify demo)',
    role: 'Engineer',
    location: 'Texas',
    details: '',
  },
]

const RUNNING_TITLE = {
  intake: 'Normalizing the brief',
  plan: 'Planning the search',
  fetch: 'Fetching live postings',
  analyse: 'Computing market statistics',
  brief: 'Writing the structured brief',
}

const HOW_CARDS = [
  {
    icon: 'pause',
    title: 'Clarify vague briefs',
    copy: 'LangGraph interrupt() pauses on vague roles or locations, asks 1–3 targeted questions, then states any assumption it makes.',
  },
  {
    icon: 'search',
    title: 'Approve the search plan',
    copy: 'Review, edit or extend the planned Adzuna title variants and location before a single posting is fetched.',
  },
  {
    icon: 'chart',
    title: 'Deterministic market math',
    copy: 'Volume, freshness, employer concentration and annualized pay are computed in plain Python — never invented by the model.',
  },
  {
    icon: 'file',
    title: 'A brief you can act on',
    copy: 'Get confidence-tagged insights, ranked skill signals, a hiring outlook, sample postings and a full audit trail.',
  },
]

const emptyRun = () => ({
  status: 'idle',
  interruptType: null,
  threadId: null,
  questions: [],
  plannedQueries: [],
  originalQueries: [],
  brief: null,
  error: '',
  stage: 'intake',
  stageStartedAt: null,
  startedAt: null,
  clarifySeen: false,
  isDemo: false,
})

function scrollToId(id, delay = 60) {
  window.setTimeout(() => {
    const element = document.getElementById(id)
    if (!element) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }, delay)
}

function RunningBoard({ stage, activity }) {
  return (
    <section className="running-board" aria-live="polite">
      <div className="running-radar" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>
          <Icon name="target" size={24} />
        </span>
      </div>

      <div className="running-copy">
        <span className="eyebrow eyebrow-mint">
          <span className="live-dot" />
          Graph executing
        </span>
        <h3>{RUNNING_TITLE[stage] || 'Scouting the market'}</h3>
        <p>{activity}</p>
        <div className="running-meta">
          <span>
            <Icon name="zap" size={14} />
            The API returns when the graph finishes
          </span>
          <span>
            <Icon name="clock" size={14} />
            30–90s typical
          </span>
        </div>
      </div>

      <div className="running-skeleton" aria-hidden="true">
        <div className="sk-row">
          <span className="sk-square" />
          <span className="sk-stack">
            <i className="sk-line w-80" />
            <i className="sk-line w-55" />
          </span>
        </div>
        <div className="sk-row">
          <span className="sk-square" />
          <span className="sk-stack">
            <i className="sk-line w-65" />
            <i className="sk-line w-40" />
          </span>
        </div>
        <div className="sk-row">
          <span className="sk-square" />
          <span className="sk-stack">
            <i className="sk-line w-75" />
            <i className="sk-line w-50" />
          </span>
        </div>
      </div>
    </section>
  )
}

export default function App() {
  const [view, setView] = useState('scout')
  const [mobileNav, setMobileNav] = useState(false)
  const [role, setRole] = useState('')
  const [location, setLocation] = useState('')
  const [details, setDetails] = useState('')
  const [resumeName, setResumeName] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [answer, setAnswer] = useState('')
  const [run, setRun] = useState(emptyRun)
  const [elapsed, setElapsed] = useState(0)
  const [tick, setTick] = useState(0)

  const canSubmit = role.trim().length > 1 && location.trim().length > 1
  const derived = useMemo(
    () =>
      computeNodeStates({
        status: run.status,
        interruptType: run.interruptType,
        brief: run.brief,
        stage: run.stage,
        clarifySeen: run.clarifySeen,
      }),
    [run.status, run.interruptType, run.brief, run.stage, run.clarifySeen],
  )
  const activity = activityFor(run.stage, tick)

  useEffect(() => {
    if (run.status !== 'running' || !run.startedAt) return undefined
    const update = () => setElapsed(Math.floor((Date.now() - run.startedAt) / 1000))
    update()
    const interval = window.setInterval(update, 1000)
    return () => window.clearInterval(interval)
  }, [run.status, run.startedAt])

  useEffect(() => {
    setTick(0)
    if (run.status !== 'running') return undefined
    const interval = window.setInterval(() => setTick((value) => value + 1), 3000)
    return () => window.clearInterval(interval)
  }, [run.status, run.stage])

  useEffect(() => {
    if (run.status !== 'running' || !['fetch', 'analyse'].includes(run.stage)) return undefined
    const interval = window.setInterval(() => {
      setRun((prev) => {
        if (prev.status !== 'running') return prev
        const stageSeconds = (Date.now() - (prev.stageStartedAt || Date.now())) / 1000
        if (prev.stage === 'fetch' && stageSeconds > 16) {
          return { ...prev, stage: 'analyse', stageStartedAt: Date.now() }
        }
        if (prev.stage === 'analyse' && stageSeconds > 24) {
          return { ...prev, stage: 'brief', stageStartedAt: Date.now() }
        }
        return prev
      })
    }, 2000)
    return () => window.clearInterval(interval)
  }, [run.status, run.stage, run.stageStartedAt])

  useEffect(() => {
    if (view !== 'scout') return
    if (run.status === 'done' && run.brief) scrollToId('brief', 120)
    if (run.status === 'needs_input') scrollToId('interrupt-panel', 120)
  }, [view, run.status, run.interruptType, run.brief])

  const applyResponse = (data) => {
    if (!data) return
    if (data.status === 'needs_input') {
      const interruptType = data.interrupt_type || 'clarify'
      const plannedQueries = data.search_queries || []
      setRun((prev) => ({
        ...prev,
        status: 'needs_input',
        threadId: data.thread_id || prev.threadId,
        interruptType,
        questions: data.questions || [],
        plannedQueries: plannedQueries.length ? plannedQueries : prev.plannedQueries,
        originalQueries: plannedQueries.length
          ? plannedQueries.map((query) => ({ ...query }))
          : prev.originalQueries,
        clarifySeen: prev.clarifySeen || interruptType === 'clarify',
        error: '',
        isDemo: false,
      }))
      return
    }

    setRun((prev) => ({
      ...prev,
      status: 'done',
      interruptType: null,
      brief: data.brief,
      questions: [],
      plannedQueries: [],
      originalQueries: [],
      clarifySeen: prev.clarifySeen,
      error: '',
      isDemo: false,
      stage: 'brief',
    }))
  }

  const launchRun = async () => {
    if (!canSubmit || run.status === 'running') return
    setAnswer('')
    setUploadError('')
    setElapsed(0)
    setTick(0)
    setRun({
      ...emptyRun(),
      status: 'running',
      stage: 'intake',
      stageStartedAt: Date.now(),
      startedAt: Date.now(),
    })

    try {
      const data = await startRun({
        role: role.trim(),
        location: location.trim(),
        details: details.trim(),
      })
      applyResponse(data)
    } catch (error) {
      setRun((prev) => ({
        ...prev,
        status: 'error',
        error: error.message || 'The run failed before the graph could finish.',
      }))
    }
  }

  const handleStart = (event) => {
    event.preventDefault()
    launchRun()
  }

  const handleResume = async (answers) => {
    if (!run.threadId || run.status === 'running') return
    const nextStage = stageAfterResume(run.interruptType)
    setAnswer('')
    setTick(0)
    setRun((prev) => ({
      ...prev,
      status: 'running',
      error: '',
      stage: nextStage,
      stageStartedAt: Date.now(),
      clarifySeen: prev.clarifySeen || prev.interruptType === 'clarify',
    }))

    try {
      const data = await resumeRun(run.threadId, answers)
      applyResponse(data)
    } catch (error) {
      setRun((prev) => ({
        ...prev,
        status: 'needs_input',
        error: error.message || 'Could not resume this graph run.',
      }))
    }
  }

  const updateQuery = (index, patch) => {
    setRun((prev) => ({
      ...prev,
      plannedQueries: prev.plannedQueries.map((query, queryIndex) =>
        queryIndex === index ? { ...query, ...patch } : query,
      ),
    }))
  }

  const removeQuery = (index) => {
    setRun((prev) => ({
      ...prev,
      plannedQueries: prev.plannedQueries.filter((_, queryIndex) => queryIndex !== index),
    }))
  }

  const addQuery = () => {
    setRun((prev) => {
      const base = prev.plannedQueries[0] || {
        what: role || 'Job title variant',
        where: location,
        country: 'us',
        max_days_old: 30,
        target_count: 50,
      }
      return {
        ...prev,
        plannedQueries: [
          ...prev.plannedQueries,
          {
            ...base,
            what: base.what ? `${base.what} (variant)` : 'Job title variant',
          },
        ],
      }
    })
  }

  const resetPlan = () => {
    setRun((prev) => ({
      ...prev,
      plannedQueries: (prev.originalQueries || []).map((query) => ({ ...query })),
    }))
  }

  const handleReset = () => {
    setRun(emptyRun())
    setRole('')
    setLocation('')
    setDetails('')
    setResumeName('')
    setUploadError('')
    setAnswer('')
    setElapsed(0)
    setView('scout')
    setMobileNav(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const loadDemo = () => {
    setRun({
      ...emptyRun(),
      status: 'done',
      brief: SAMPLE_BRIEF,
      isDemo: true,
      clarifySeen: true,
      stage: 'brief',
    })
    setView('scout')
    setMobileNav(false)
    scrollToId('brief', 120)
  }

  const handleFile = async (event) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return

    setUploadError('')
    setResumeName(file.name)
    setUploading(true)

    try {
      let text = ''
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const data = await extractResume(file)
        text = data.text || ''
      } else {
        text = await file.text()
      }
      const clean = text.trim().slice(0, 1500)
      setDetails((prev) => (prev ? `${prev}\n${clean}` : clean))
    } catch (error) {
      setUploadError(error.message || 'Could not read that file.')
      setResumeName('')
    } finally {
      setUploading(false)
      input.value = ''
    }
  }

  const openStudio = () => {
    setView('pipeline')
    setMobileNav(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const openScout = (anchor) => {
    setView('scout')
    setMobileNav(false)
    if (anchor) scrollToId(anchor, 80)
  }

  const interruptPanel =
    run.status === 'needs_input' && run.interruptType === 'clarify' ? (
      <ClarifyPanel
        questions={run.questions}
        value={answer}
        onChange={setAnswer}
        onSubmit={(value) => handleResume(value)}
        busy={false}
      />
    ) : run.status === 'needs_input' && run.interruptType === 'approve_plan' ? (
      <PlanApproval
        queries={run.plannedQueries}
        onChange={updateQuery}
        onRemove={removeQuery}
        onAdd={addQuery}
        onReset={resetPlan}
        onApprove={() => handleResume({ search_queries: run.plannedQueries })}
        busy={false}
      />
    ) : null

  return (
    <div className="app-shell">
      <header className={`hero-shell ${view === 'pipeline' ? 'is-compact' : ''}`}>
        <div className="hero-grid-bg" aria-hidden="true" />
        <div className="container hero-container">
          <nav className="navbar" aria-label="Primary">
            <button
              type="button"
              className="brand"
              onClick={() => {
                setView('scout')
                setMobileNav(false)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
            >
              <span className="brand-badge">T</span>
              <span className="brand-copy">
                <strong>Talent Market Scout</strong>
                <small>LangGraph agent</small>
              </span>
            </button>

            <button
              type="button"
              className="nav-toggle"
              aria-expanded={mobileNav}
              aria-label={mobileNav ? 'Close navigation' : 'Open navigation'}
              onClick={() => setMobileNav((value) => !value)}
            >
              <Icon name={mobileNav ? 'close' : 'menu'} size={20} />
            </button>

            <div className={`nav-links ${mobileNav ? 'is-open' : ''}`}>
              <button
                type="button"
                className={`nav-btn ${view === 'scout' ? 'active' : ''}`}
                onClick={() => openScout()}
              >
                Scout
              </button>
              <button
                type="button"
                className={`nav-btn ${view === 'pipeline' ? 'active' : ''}`}
                onClick={openStudio}
              >
                Workflow
              </button>
              <button type="button" className="nav-btn" onClick={() => openScout('how-it-works')}>
                How it works
              </button>
              <a className="nav-btn nav-link" href={`${API_BASE}/docs`} target="_blank" rel="noreferrer">
                API docs
                <Icon name="arrowUpRight" size={13} />
              </a>
              <button type="button" className="nav-btn nav-btn-outline" onClick={handleReset}>
                <Icon name="refresh" size={14} />
                New run
              </button>
            </div>
          </nav>

          {view === 'pipeline' ? (
            <div className="studio-hero">
              <div>
                <span className="hero-pill">
                  <span className="live-dot" />
                  LangGraph Studio
                </span>
                <h1>
                  The agent workflow,
                  <br />
                  <span>fully exposed.</span>
                </h1>
                <p>
                  Every node, conditional edge, human interrupt and broaden loop — rendered live against your
                  checkpointed thread.
                </p>
              </div>

              <div className="studio-hero-stats">
                <div>
                  <strong>8</strong>
                  <span>graph nodes</span>
                </div>
                <div>
                  <strong>2</strong>
                  <span>interrupts</span>
                </div>
                <div>
                  <strong>2×</strong>
                  <span>broaden loop</span>
                </div>
                <div>
                  <strong>1</strong>
                  <span>checkpointed thread</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="hero-grid" id="scout">
              <div className="hero-copy">
                <span className="hero-pill">
                  <span className="live-dot" />
                  LangGraph + Adzuna + FastAPI
                </span>
                <h1>
                  Scout live <span>talent markets</span> before you write the job description.
                </h1>
                <p className="hero-subtitle">
                  A human-in-the-loop research agent that clarifies the brief, plans the search, fetches live
                  postings and returns a confidence-tagged hiring brief built on real math.
                </p>

                <form className="search-console" onSubmit={handleStart}>
                  <div className="console-head">
                    <span className="console-label">
                      <Icon name="target" size={15} />
                      Search console
                    </span>
                    <span className="console-hint">2 approvals · deterministic stats</span>
                  </div>

                  <div className="console-grid">
                    <label className="field" htmlFor="role">
                      <span className="field-label">
                        Role <em>*</em>
                      </span>
                      <span className="input-wrap">
                        <Icon name="briefcase" size={16} />
                        <input
                          id="role"
                          className="input-field with-icon"
                          placeholder="e.g. Data Analyst"
                          value={role}
                          onChange={(event) => setRole(event.target.value)}
                          disabled={run.status === 'running'}
                          autoComplete="off"
                        />
                      </span>
                    </label>

                    <label className="field" htmlFor="location">
                      <span className="field-label">
                        Location <em>*</em>
                      </span>
                      <span className="input-wrap">
                        <Icon name="pin" size={16} />
                        <input
                          id="location"
                          className="input-field with-icon"
                          placeholder="e.g. Bangalore or Austin, TX"
                          value={location}
                          onChange={(event) => setLocation(event.target.value)}
                          disabled={run.status === 'running'}
                          autoComplete="off"
                        />
                      </span>
                    </label>

                    <button
                      className="btn btn-primary console-submit"
                      type="submit"
                      disabled={!canSubmit || run.status === 'running'}
                    >
                      {run.status === 'running' ? (
                        <span className="btn-spinner" />
                      ) : (
                        <Icon name="search" size={17} />
                      )}
                      {run.status === 'running' ? 'Scouting…' : 'Scout market'}
                    </button>
                  </div>

                  <div className="console-details">
                    <label className="field" htmlFor="details">
                      <span className="field-label">Details, resume or job description (optional)</span>
                      <textarea
                        id="details"
                        className="input-field textarea"
                        rows={2}
                        placeholder="Paste a resume, job description, must-have skills or seniority notes. PDF, TXT and MD can be attached."
                        value={details}
                        onChange={(event) => setDetails(event.target.value)}
                        disabled={run.status === 'running'}
                      />
                    </label>

                    <div className="attach-stack">
                      <label className={`file-btn ${resumeName ? 'has-file' : ''}`}>
                        <Icon name={uploading ? 'refresh' : 'file'} size={16} className={uploading ? 'spin' : ''} />
                        <span>{uploading ? 'Reading…' : resumeName || 'Attach resume'}</span>
                        <input
                          type="file"
                          accept=".pdf,.txt,.md"
                          onChange={handleFile}
                          disabled={uploading || run.status === 'running'}
                          hidden
                        />
                      </label>
                      {details && (
                        <button type="button" className="text-btn subtle" onClick={() => setDetails('')}>
                          Clear notes
                        </button>
                      )}
                    </div>
                  </div>

                  {uploadError && (
                    <div className="inline-error">
                      <Icon name="alert" size={15} />
                      {uploadError}
                    </div>
                  )}
                </form>

                <div className="preset-row">
                  <span className="preset-label">Try a market</span>
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        setRole(preset.role)
                        setLocation(preset.location)
                        setDetails(preset.details)
                        setResumeName('')
                      }}
                      disabled={run.status === 'running'}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button type="button" className="preset-chip preset-demo" onClick={loadDemo}>
                    <Icon name="spark" size={13} />
                    Sample brief
                  </button>
                </div>

                <ul className="hero-proof">
                  <li>
                    <Icon name="check" size={14} strokeWidth={2.6} />
                    Live Adzuna postings
                  </li>
                  <li>
                    <Icon name="check" size={14} strokeWidth={2.6} />
                    Python-computed pay stats
                  </li>
                  <li>
                    <Icon name="check" size={14} strokeWidth={2.6} />
                    Approve before fetch
                  </li>
                </ul>
              </div>

              <div className="hero-visual">
                <ScoutCharacter status={run.status} />
                <div className="hero-metrics">
                  <div>
                    <strong>8</strong>
                    <span>graph nodes</span>
                  </div>
                  <div>
                    <strong>2</strong>
                    <span>human interrupts</span>
                  </div>
                  <div>
                    <strong>50</strong>
                    <span>postings per query</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="container main-content">
        {run.error && (
          <div className="error-banner" role="alert">
            <span className="error-icon">
              <Icon name="alert" size={18} />
            </span>
            <div>
              <strong>{run.status === 'error' ? 'The run could not start' : 'That resume attempt failed'}</strong>
              <p>{run.error}</p>
            </div>
            {run.status === 'error' ? (
              <button type="button" className="btn btn-ghost" onClick={launchRun} disabled={!canSubmit}>
                <Icon name="refresh" size={15} />
                Retry run
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={() => setRun((prev) => ({ ...prev, error: '' }))}>
                Dismiss
              </button>
            )}
          </div>
        )}

        {view === 'pipeline' ? (
          <LangGraphView
            run={run}
            states={derived.states}
            hadBroaden={derived.hadBroaden}
            onBackToScout={() => openScout()}
          />
        ) : (
          <>
            {run.status !== 'idle' && (
              <RunProgress
                states={derived.states}
                status={run.status}
                elapsed={elapsed}
                activity={activity}
                threadId={run.threadId}
                onInspect={openStudio}
              />
            )}

            {run.status === 'running' && <RunningBoard stage={run.stage} activity={activity} />}

            {interruptPanel && (
              <div id="interrupt-panel" className="interrupt-wrap">
                {interruptPanel}
                <p className="interrupt-footnote">
                  <Icon name="info" size={14} />
                  This run is checkpointed in memory. Restarting the FastAPI server clears suspended threads.
                </p>
              </div>
            )}

            {run.status !== 'running' && run.brief && (
              <BriefView
                brief={run.brief}
                isDemo={run.isDemo}
                onNewRun={handleReset}
                onOpenPipeline={openStudio}
              />
            )}

            {(run.status === 'idle' || run.status === 'error') && !run.brief && (
              <section className="how-section" id="how-it-works">
                <div className="section-head">
                  <div>
                    <span className="eyebrow">
                      <Icon name="layers" size={14} />
                      How the scout works
                    </span>
                    <h2>Two checkpoints. Zero guesswork.</h2>
                    <p>
                      The agent pauses for the decisions that matter and computes every number outside the model.
                    </p>
                  </div>
                  <button type="button" className="btn btn-ghost" onClick={openStudio}>
                    <Icon name="tree" size={16} />
                    Open workflow studio
                    <Icon name="arrowRight" size={15} />
                  </button>
                </div>

                <div className="how-grid">
                  {HOW_CARDS.map((card, index) => (
                    <article className="how-card" key={card.title}>
                      <div className="how-top">
                        <span className="how-icon">
                          <Icon name={card.icon} size={19} />
                        </span>
                        <span className="how-num">{String(index + 1).padStart(2, '0')}</span>
                      </div>
                      <h3>{card.title}</h3>
                      <p>{card.copy}</p>
                    </article>
                  ))}
                </div>

                <section className="studio-cta">
                  <div className="cta-glow" aria-hidden="true" />
                  <div className="cta-copy">
                    <span className="eyebrow eyebrow-light">
                      <Icon name="tree" size={14} />
                      LangGraph Studio
                    </span>
                    <h3>The workflow is the product.</h3>
                    <p>
                      Inspect the compiled state graph, conditional routing, two interrupt points, the broaden
                      loop and the checkpointed thread in real time.
                    </p>
                  </div>
                  <div className="cta-stats">
                    <div>
                      <strong>8</strong>
                      <span>nodes</span>
                    </div>
                    <div>
                      <strong>2</strong>
                      <span>interrupts</span>
                    </div>
                    <div>
                      <strong>2×</strong>
                      <span>retry loop</span>
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={openStudio}>
                    Open workflow studio
                    <Icon name="arrowRight" size={16} />
                  </button>
                </section>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <div className="brand">
              <span className="brand-badge">T</span>
              <span className="brand-copy">
                <strong>Talent Market Scout</strong>
                <small>LangGraph · FastAPI · Adzuna</small>
              </span>
            </div>
            <p>All market statistics are computed in Python. The model only writes the narrative.</p>
          </div>

          <div className="footer-tech" aria-label="Technology stack">
            <span>LangGraph</span>
            <span>MemorySaver</span>
            <span>Adzuna</span>
            <span>React</span>
          </div>

          <div className="footer-links">
            <button type="button" onClick={() => openScout()}>
              Scout
            </button>
            <button type="button" onClick={openStudio}>
              Workflow
            </button>
            <button type="button" onClick={() => openScout('how-it-works')}>
              How it works
            </button>
            <a href={`${API_BASE}/docs`} target="_blank" rel="noreferrer">
              API docs
              <Icon name="arrowUpRight" size={12} />
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
