import { useState } from 'react'
import BriefView from './components/BriefView'
import LangGraphView from './components/LangGraphView'
import ScoutCharacter from './components/ScoutCharacter'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const PRESETS = [
  { label: 'Data Analyst · Bangalore', role: 'Data Analyst', location: 'Bangalore', details: '' },
  { label: 'Backend Engineer · Austin, TX', role: 'Backend Engineer', location: 'Austin, TX', details: 'Python, FastAPI' },
  { label: 'Engineer · Texas (Clarify Demo)', role: 'Engineer', location: 'Texas', details: '' },
]

export default function App() {
  const [page, setPage] = useState('scout') // 'scout' | 'langgraph'
  const [role, setRole] = useState('')
  const [location, setLocation] = useState('')
  const [details, setDetails] = useState('')
  const [resumeName, setResumeName] = useState('')

  const [status, setStatus] = useState('idle') // idle | running | needs_input | done
  const [interruptType, setInterruptType] = useState(null) // 'clarify' | 'approve_plan' | null
  const [threadId, setThreadId] = useState(null)
  const [questions, setQuestions] = useState([])
  const [plannedQueries, setPlannedQueries] = useState([])
  const [answerInput, setAnswerInput] = useState('')
  const [brief, setBrief] = useState(null)
  const [error, setError] = useState('')

  const handleResumeUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setResumeName(file.name)

    if (file.name.toLowerCase().endsWith('.pdf')) {
      try {
        const formData = new FormData()
        formData.append('file', file)
        const resp = await fetch(`${API_BASE}/extract-resume`, { method: 'POST', body: formData })
        if (!resp.ok) throw new Error(`Resume extraction failed (${resp.status})`)
        const data = await resp.json()
        const text = (data.text || '').slice(0, 1500)
        setDetails((prev) => (prev ? `${prev}\n${text}` : text))
      } catch (err) {
        setError(err.message || 'Failed to extract PDF text')
      }
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '').slice(0, 1500)
      setDetails((prev) => (prev ? `${prev}\n${text}` : text))
    }
    reader.readAsText(file)
  }

  const handleReset = () => {
    setPage('scout')
    setRole('')
    setLocation('')
    setDetails('')
    setResumeName('')
    setStatus('idle')
    setInterruptType(null)
    setThreadId(null)
    setQuestions([])
    setPlannedQueries([])
    setBrief(null)
    setError('')
  }

  const applyBackendResponse = (data) => {
    if (data.status === 'needs_input') {
      setThreadId(data.thread_id)
      setInterruptType(data.interrupt_type || 'clarify')
      setQuestions(data.questions || [])
      setPlannedQueries(data.search_queries || [])
      setStatus('needs_input')
    } else {
      setInterruptType(null)
      setQuestions([])
      setPlannedQueries([])
      setBrief(data.brief)
      setStatus('done')
    }
  }

  const handleStart = async (e) => {
    e.preventDefault()
    setError('')
    setBrief(null)
    setQuestions([])
    setPlannedQueries([])
    setStatus('running')

    try {
      const resp = await fetch(`${API_BASE}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, location, details }),
      })
      if (!resp.ok) throw new Error(`Backend error (${resp.status})`)
      const data = await resp.json()
      applyBackendResponse(data)
    } catch (err) {
      setError(err.message || 'Failed to reach FastAPI backend at ' + API_BASE)
      setStatus('idle')
    }
  }

  const handleResume = async (payloadAnswers) => {
    if (!threadId) return
    setError('')
    setStatus('running')

    try {
      const resp = await fetch(`${API_BASE}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ thread_id: threadId, answers: payloadAnswers }),
      })
      if (!resp.ok) throw new Error(`Backend error (${resp.status})`)
      const data = await resp.json()
      setAnswerInput('')
      applyBackendResponse(data)
    } catch (err) {
      setError(err.message || 'Failed to resume run')
      setStatus('needs_input')
    }
  }

  const updateQueryTitle = (idx, value) => {
    setPlannedQueries((prev) => prev.map((q, i) => (i === idx ? { ...q, what: value } : q)))
  }

  return (
    <div>
      {/* Top Navbar + Hero */}
      <header className="hero-wrapper" style={{ paddingBottom: page === 'langgraph' ? 18 : 56 }}>
        <div className="container">
          <nav className="navbar">
            <div className="brand">
              <div className="brand-badge">T</div>
              <span>Talent Market Scout</span>
            </div>
            <div className="nav-links">
              <button
                type="button"
                className={`nav-btn ${page === 'scout' ? 'active' : ''}`}
                onClick={() => setPage('scout')}
              >
                Scout
              </button>
              <a
                className="nav-btn"
                href="#how-it-works"
                onClick={() => setPage('scout')}
              >
                How It Works
              </a>
              <button
                type="button"
                className={`nav-btn ${page === 'langgraph' ? 'active' : ''}`}
                onClick={() => setPage('langgraph')}
              >
                LangGraph Studio
              </button>
              {brief && (
                <a
                  className="nav-btn"
                  href="#brief"
                  onClick={() => setPage('scout')}
                >
                  Market Brief
                </a>
              )}
              <a className="nav-btn" href={`${API_BASE}/docs`} target="_blank" rel="noreferrer">
                API Docs ↗
              </a>
              <button
                type="button"
                className="nav-btn"
                style={{ borderColor: 'rgba(255,255,255,0.22)' }}
                onClick={handleReset}
              >
                New Search
              </button>
            </div>
          </nav>

          {page === 'scout' && (
            <div className="hero-grid" id="scout">
              <div>
                <h1 className="hero-title">
                  Scout Live <span>Talent Markets</span> in Seconds
                </h1>
                <p className="hero-subtitle">
                  Enter a role and location (plus optional resume/JD notes). Our LangGraph agent clarifies
                  ambiguities, lets you approve the search plan, and computes real pay &amp; skill stats.
                </p>

                <form className="search-card" onSubmit={handleStart}>
                  <div className="search-row">
                    <input
                      className="input-field"
                      placeholder="Role (e.g. Data Analyst)"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                    />
                    <input
                      className="input-field"
                      placeholder="Location (e.g. Bangalore or Austin, TX)"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                    <button className="btn-primary" type="submit" disabled={status === 'running'}>
                      {status === 'running' ? 'Scouting...' : 'Scout Market'}
                    </button>
                  </div>

                  <div className="details-row">
                    <input
                      className="input-field"
                      placeholder="Optional details or paste resume/JD notes..."
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                    />
                    <label className="file-label">
                      {resumeName ? `Attached: ${resumeName}` : '+ Attach Resume (.pdf/.txt/.md)'}
                      <input type="file" accept=".pdf,.txt,.md" hidden onChange={handleResumeUpload} />
                    </label>
                  </div>
                </form>

                <div className="quick-presets">
                  <span className="preset-label">Try:</span>
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        setRole(p.role)
                        setLocation(p.location)
                        setDetails(p.details)
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <ScoutCharacter status={status} />
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="container">
        {error && <div className="error-box">{error}</div>}

        {page === 'langgraph' ? (
          <section className="section">
            <div className="section-header">
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#059669', textTransform: 'uppercase' }}>
                  StateGraph + Checkpointer + Store
                </div>
                <h2 className="section-title">LangGraph Studio — Agent Pipeline</h2>
              </div>
              <button className="btn-secondary" onClick={() => setPage('scout')}>
                ← Back to Scout
              </button>
            </div>
            <LangGraphView status={status} interruptType={interruptType} threadId={threadId} brief={brief} />
          </section>
        ) : (
          <>
            {status === 'running' && (
              <div className="progress-banner">
                <div className="spinner" />
                <div>
                  <strong>Running LangGraph Scout Pipeline...</strong>
                  <div style={{ fontSize: '0.86rem', color: '#475569' }}>
                    Querying Adzuna search, deduplicating postings, computing Python stats, and extracting skills.
                  </div>
                </div>
              </div>
            )}

            {status === 'needs_input' && interruptType === 'clarify' && (
              <form
                className="clarify-box"
                onSubmit={(e) => {
                  e.preventDefault()
                  handleResume(answerInput)
                }}
              >
                <h3>Clarification Needed (Interrupt #1)</h3>
                <ul className="clarify-questions">
                  {questions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    className="input-field"
                    placeholder="Type your clarification answer..."
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    required
                  />
                  <button className="btn-primary" type="submit">
                    Resume Graph
                  </button>
                </div>
              </form>
            )}

            {status === 'needs_input' && interruptType === 'approve_plan' && (
              <div className="clarify-box">
                <h3>Approve or Edit Search Plan (Interrupt #2)</h3>
                <p style={{ fontSize: '0.88rem', color: '#78350f', marginBottom: 12 }}>
                  Review or edit the planned Adzuna search titles before fetching live postings:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                  {plannedQueries.map((q, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        className="input-field"
                        value={q.what}
                        onChange={(e) => updateQueryTitle(idx, e.target.value)}
                      />
                      <span style={{ fontSize: '0.82rem', color: '#78350f', whiteSpace: 'nowrap' }}>
                        {q.where} ({q.country})
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  className="btn-primary"
                  type="button"
                  onClick={() => handleResume({ search_queries: plannedQueries })}
                >
                  Approve &amp; Fetch Postings
                </button>
              </div>
            )}

            {status === 'idle' && !brief && (
              <section className="section" id="how-it-works">
                <div className="section-header">
                  <h2 className="section-title">How the Scout Agent Works</h2>
                  <button className="btn-secondary" onClick={() => setPage('langgraph')}>
                    Inspect LangGraph Pipeline →
                  </button>
                </div>
                <div className="how-grid">
                  <div className="how-card">
                    <div className="how-num">1</div>
                    <h3>Clarify &amp; Approve Plan</h3>
                    <p>
                      Detects vague roles or locations (Interrupt #1), then lets you review or edit the planned
                      Adzuna title variants before fetching (Interrupt #2).
                    </p>
                  </div>
                  <div className="how-card">
                    <div className="how-num">2</div>
                    <h3>Plain-Python Market Math</h3>
                    <p>
                      Deduplicates postings, filters relevance, annualizes pay, and computes median, Q1–Q3,
                      confidence tags, and demand-side hiring outlook in pure Python.
                    </p>
                  </div>
                  <div className="how-card">
                    <div className="how-num">3</div>
                    <h3>Live Brief &amp; Job Cards</h3>
                    <p>
                      Extracts snippet skills via LLM, persists run summaries in LangGraph Store, and outputs a
                      structured Market Brief with up to 10 recent postings.
                    </p>
                  </div>
                </div>
              </section>
            )}

            <BriefView brief={brief} />
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <div className="brand" style={{ color: '#ffffff', marginBottom: 4 }}>
              <div className="brand-badge">T</div>
              <span>Talent Market Scout Agent</span>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)' }}>
              Powered by LangGraph, FastAPI, and live Adzuna postings. All numbers computed in Python.
            </div>
          </div>
          <div className="footer-links">
            <button type="button" onClick={() => setPage('scout')}>Scout</button>
            <a href="#how-it-works" onClick={() => setPage('scout')}>How It Works</a>
            <button type="button" onClick={() => setPage('langgraph')}>LangGraph Studio</button>
            <a href={`${API_BASE}/docs`} target="_blank" rel="noreferrer">API Docs ↗</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
