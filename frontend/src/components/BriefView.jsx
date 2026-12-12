export default function BriefView({ brief }) {
  if (!brief) return null

  const confClass = (c) => {
    const low = (c || '').toLowerCase()
    if (low === 'high') return 'badge badge-high'
    if (low === 'medium') return 'badge badge-medium'
    return 'badge badge-low'
  }

  const outlookClass = (label) => {
    const low = (label || '').toLowerCase()
    if (low.includes('favour')) return 'badge badge-favourable'
    if (low.includes('comp')) return 'badge badge-competitive'
    return 'badge badge-hard'
  }

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(brief, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'brief.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const notes = brief.run_notes || {}

  return (
    <section className="section" id="brief">
      <div className="section-header">
        <div>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#059669', textTransform: 'uppercase' }}>
            Live Market Intelligence Brief
          </div>
          <h2 className="section-title">{brief.recommendations?.job_title}</h2>
        </div>
        <button className="btn-primary" onClick={downloadJson}>
          Download brief.json
        </button>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Postings Analysed</div>
          <div className="kpi-value">{notes.postings_analysed ?? 0}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Hiring Outlook</div>
          <div style={{ marginTop: 8 }}>
            <span className={outlookClass(brief.outlook?.label)}>{brief.outlook?.label}</span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Annual Salary Band</div>
          <div className="kpi-value" style={{ fontSize: '1rem' }}>
            {brief.recommendations?.salary_band}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Sample Postings</div>
          <div className="kpi-value">{(brief.sample_postings || []).length}</div>
        </div>
      </div>

      {/* Executive Summary */}
      <div className="card">
        <strong style={{ fontSize: '1rem', display: 'block', marginBottom: 8 }}>Executive Summary</strong>
        <p style={{ color: '#334155', marginBottom: 10 }}>{brief.summary}</p>
        <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
          <strong>Outlook rule basis:</strong> {brief.outlook?.reason}
        </p>
      </div>

      {/* Insights */}
      <div className="card-grid-3">
        {(brief.insights || []).map((ins, i) => (
          <div className="card" key={i}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span className={confClass(ins.confidence)}>{ins.confidence} Confidence</span>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
                n = {ins.n_postings}
              </span>
            </div>
            <p style={{ fontSize: '0.92rem', color: '#1e293b' }}>{ins.text}</p>
          </div>
        ))}
      </div>

      {/* Top Skills */}
      <div className="card" style={{ marginTop: 18 }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
          Top Skills Extracted (From Truncated Snippets)
        </div>
        <div className="skills-wrap">
          {(brief.recommendations?.top_skills || []).length > 0 ? (
            brief.recommendations.top_skills.map((skill) => (
              <span className="skill-chip" key={skill}>
                {skill}
              </span>
            ))
          ) : (
            <span style={{ color: '#64748b', fontSize: '0.88rem' }}>not stated</span>
          )}
        </div>
      </div>

      {/* Sample Postings (Job Cards) */}
      <div style={{ marginTop: 28 }}>
        <h3 style={{ fontSize: '1.18rem', fontWeight: 800 }}>
          Sample Postings ({(brief.sample_postings || []).length})
        </h3>
        {(brief.sample_postings || []).length === 0 ? (
          <p style={{ color: '#64748b', marginTop: 8 }}>No postings returned for this query.</p>
        ) : (
          <div className="jobs-grid">
            {brief.sample_postings.map((job, idx) => (
              <div className="job-card" key={idx}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong>{job.title}</strong>
                  {job.posted_days_ago !== null && job.posted_days_ago !== undefined && (
                    <span style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                      {job.posted_days_ago}d ago
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.86rem', color: '#475569' }}>
                  {job.company} · {job.location}
                </div>
                {job.salary && (
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#065f46' }}>{job.salary}</div>
                )}
                <div className="skills-wrap">
                  {(job.tech_required || []).map((t, ti) => (
                    <span className="skill-chip" key={ti}>
                      {t}
                    </span>
                  ))}
                </div>
                <p style={{ fontSize: '0.84rem', color: '#334155' }}>{job.why_apply}</p>
                {job.url && (
                  <a href={job.url} target="_blank" rel="noreferrer">
                    View Posting →
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Run Notes & Audit Trail */}
      <div className="card" style={{ marginTop: 24, background: '#f8fafc' }}>
        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: 10 }}>
          RUN NOTES &amp; AUDIT TRAIL
        </div>
        <div style={{ display: 'grid', gap: 6, fontSize: '0.86rem', color: '#334155' }}>
          <div>
            <strong>Questions Asked:</strong>{' '}
            {notes.questions_asked?.length ? notes.questions_asked.join(' | ') : 'None'}
          </div>
          <div>
            <strong>Answers:</strong> {notes.answers?.length ? notes.answers.join(' | ') : 'None'}
          </div>
          <div>
            <strong>Assumptions &amp; Memory:</strong>{' '}
            {notes.assumptions?.length ? notes.assumptions.join(' | ') : 'None'}
          </div>
          <div>
            <strong>API Failures:</strong>{' '}
            {notes.api_failures?.length ? notes.api_failures.join(' | ') : 'None'}
          </div>
        </div>
      </div>
    </section>
  )
}
