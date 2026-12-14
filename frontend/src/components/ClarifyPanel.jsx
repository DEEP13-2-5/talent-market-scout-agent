import Icon from './Icon'

const SUGGESTIONS = [
  'Senior Backend Engineer in Austin, TX',
  '5+ years, Python, FastAPI and AWS',
  'Remote-friendly, full-time, immediate start',
]

export default function ClarifyPanel({ questions, value, onChange, onSubmit, busy }) {
  return (
    <section className="interrupt-card tone-amber" aria-labelledby="clarify-title">
      <div className="interrupt-head">
        <span className="interrupt-icon">
          <Icon name="pause" size={18} />
        </span>
        <div>
          <span className="eyebrow eyebrow-amber">Human in the loop · interrupt #1</span>
          <h3 id="clarify-title">Clarification needed</h3>
        </div>
        <span className="interrupt-tag">clarify()</span>
      </div>

      <p className="interrupt-lead">
        The graph paused before planning the search. Answer all of these in one message — if the reply is still
        vague, Scout asks once more before proceeding with a stated assumption.
      </p>

      <ol className="question-list">
        {questions.map((question, index) => (
          <li key={`${question}-${index}`}>
            <span>{String(index + 1).padStart(2, '0')}</span>
            <p>{question}</p>
          </li>
        ))}
      </ol>

      <form
        className="interrupt-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (value.trim()) onSubmit(value.trim())
        }}
      >
        <label className="field-label" htmlFor="clarify-answer">
          Your answer
        </label>
        <textarea
          id="clarify-answer"
          className="input-field textarea"
          rows={3}
          placeholder="e.g. Senior Backend Engineer in Austin, TX — 5+ years with Python, FastAPI and AWS."
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={busy}
          autoFocus
        />

        <div className="suggestion-row">
          <span>Try:</span>
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="suggestion-chip"
              onClick={() => onChange(suggestion)}
              disabled={busy}
            >
              {suggestion}
            </button>
          ))}
        </div>

        <div className="interrupt-actions">
          <span className="interrupt-hint">
            <Icon name="info" size={14} />
            Sent as the resume value for this thread.
          </span>
          <button className="btn btn-primary" type="submit" disabled={busy || !value.trim()}>
            {busy ? <span className="btn-spinner" /> : <Icon name="play" size={16} />}
            {busy ? 'Resuming graph…' : 'Resume graph'}
          </button>
        </div>
      </form>
    </section>
  )
}
