export default function LangGraphView({ status, interruptType, threadId, brief }) {
  const notes = brief?.run_notes
  const hadClarify =
    (notes?.questions_asked?.length || 0) > 0 ||
    (status === 'needs_input' && interruptType === 'clarify')
  const hadBroaden = (notes?.assumptions || []).some((a) => a.toLowerCase().includes('broadened'))
  const hasStoreMemory = (notes?.assumptions || []).some((a) =>
    a.toLowerCase().includes('langgraph store')
  )

  const nodeClass = (name) => {
    if (status === 'idle') return 'node-pill'
    if (status === 'running') {
      if (name === 'fetch' || name === 'analyse') return 'node-pill active'
      if (name === 'intake' || name === 'plan' || name === 'approve_plan') return 'node-pill done'
      return 'node-pill'
    }
    if (status === 'needs_input') {
      if (name === 'intake') return 'node-pill done'
      if (interruptType === 'clarify' && name === 'clarify') return 'node-pill paused'
      if (interruptType === 'approve_plan') {
        if (name === 'plan') return 'node-pill done'
        if (name === 'approve_plan') return 'node-pill paused'
      }
      return 'node-pill'
    }
    if (status === 'done') {
      if (name === 'clarify' && !hadClarify) return 'node-pill'
      if (name === 'broaden' && !hadBroaden) return 'node-pill'
      return 'node-pill done'
    }
    return 'node-pill'
  }

  return (
    <div className="studio-panel" id="langgraph">
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
          <span style={{ fontWeight: 700, fontSize: '0.92rem', color: '#f8fafc' }}>
            StateGraph Execution (MemorySaver + InMemoryStore)
          </span>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            {threadId ? `thread: ${threadId.slice(0, 8)}...` : 'no active thread'}
          </span>
        </div>

        <div className="graph-flow">
          <div className={nodeClass('intake')}>START → intake</div>
          <div className="arrow-down">↓ router: clear or vague?</div>
          <div className="graph-row">
            <div className={nodeClass('clarify')}>clarify (interrupt #1)</div>
            <div className={nodeClass('plan')}>plan</div>
          </div>
          <div className="arrow-down">↓</div>
          <div className={nodeClass('approve_plan')}>approve_plan (interrupt #2)</div>
          <div className="arrow-down">↓</div>
          <div className="graph-row">
            <div className={nodeClass('fetch')}>fetch (@tool Adzuna)</div>
            <div className={nodeClass('broaden')}>broaden (max 2x)</div>
          </div>
          <div className="arrow-down">↓ router: &lt; 20 postings?</div>
          <div className={nodeClass('analyse')}>analyse (Python + batches)</div>
          <div className="arrow-down">↓</div>
          <div className={nodeClass('brief')}>brief → END</div>
        </div>
      </div>

      <div className="inspector">
        <h4>Live Graph Inspector</h4>
        <div className="inspector-kv">
          <span>Status</span>
          <strong>{status}</strong>
        </div>
        <div className="inspector-kv">
          <span>Interrupt</span>
          <strong>{status === 'needs_input' ? interruptType : 'none'}</strong>
        </div>
        <div className="inspector-kv">
          <span>LangGraph Store</span>
          <strong>{hasStoreMemory ? 'Prior memory hit' : 'Active'}</strong>
        </div>
        <div className="inspector-kv">
          <span>Postings Analysed</span>
          <strong>{notes ? notes.postings_analysed : '—'}</strong>
        </div>
        <div className="inspector-kv">
          <span>Questions Asked</span>
          <strong>{notes ? notes.questions_asked.length : '—'}</strong>
        </div>
        <div className="inspector-kv">
          <span>Assumptions</span>
          <strong>{notes ? notes.assumptions.length : '—'}</strong>
        </div>
        <div className="inspector-kv">
          <span>API Failures</span>
          <strong>{notes ? notes.api_failures.length : '—'}</strong>
        </div>

        {notes?.assumptions?.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div style={{ color: '#94a3b8', fontSize: '0.75rem', marginBottom: 4 }}>ASSUMPTIONS &amp; MEMORY</div>
            <ul style={{ paddingLeft: 16, color: '#cbd5e1' }}>
              {notes.assumptions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
