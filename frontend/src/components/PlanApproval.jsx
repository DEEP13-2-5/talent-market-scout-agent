import Icon from './Icon'

export default function PlanApproval({
  queries,
  onChange,
  onRemove,
  onAdd,
  onReset,
  onApprove,
  busy,
}) {
  return (
    <section className="interrupt-card tone-mint" aria-labelledby="plan-title">
      <div className="interrupt-head">
        <span className="interrupt-icon">
          <Icon name="search" size={18} />
        </span>
        <div>
          <span className="eyebrow eyebrow-mint">Human in the loop · interrupt #2</span>
          <h3 id="plan-title">Approve the search plan</h3>
        </div>
        <span className="interrupt-tag">{queries.length} queries</span>
      </div>

      <p className="interrupt-lead">
        Scout has drafted these Adzuna searches. Edit titles, tighten the location, or add a variant before any
        live postings are fetched. Every query uses a 30-day window.
      </p>

      <div className="plan-list">
        {queries.map((query, index) => (
          <div className="plan-row" key={`${index}-${query.country}-${query.where}`}>
            <span className="plan-index">{String(index + 1).padStart(2, '0')}</span>

            <div className="plan-fields">
              <label className="field-label" htmlFor={`query-title-${index}`}>
                Search title
              </label>
              <input
                id={`query-title-${index}`}
                className="input-field"
                value={query.what}
                onChange={(event) => onChange(index, { what: event.target.value })}
                disabled={busy}
              />

              <div className="plan-inline">
                <div>
                  <label className="field-label" htmlFor={`query-where-${index}`}>
                    Where
                  </label>
                  <input
                    id={`query-where-${index}`}
                    className="input-field"
                    value={query.where}
                    placeholder="City or region"
                    onChange={(event) => onChange(index, { where: event.target.value })}
                    disabled={busy}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor={`query-country-${index}`}>
                    Country
                  </label>
                  <select
                    id={`query-country-${index}`}
                    className="input-field"
                    value={query.country}
                    onChange={(event) => onChange(index, { country: event.target.value })}
                    disabled={busy}
                  >
                    <option value="in">India (in)</option>
                    <option value="us">United States (us)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor={`query-days-${index}`}>
                    Max age
                  </label>
                  <input
                    id={`query-days-${index}`}
                    className="input-field"
                    type="number"
                    min="1"
                    max="90"
                    value={query.max_days_old ?? 30}
                    onChange={(event) =>
                      onChange(index, { max_days_old: Number(event.target.value) || 30 })
                    }
                    disabled={busy}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor={`query-target-${index}`}>
                    Target
                  </label>
                  <input
                    id={`query-target-${index}`}
                    className="input-field"
                    type="number"
                    min="1"
                    max="50"
                    value={query.target_count ?? 50}
                    onChange={(event) =>
                      onChange(index, { target_count: Number(event.target.value) || 50 })
                    }
                    disabled={busy}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              className="icon-btn danger"
              onClick={() => onRemove(index)}
              disabled={busy || queries.length <= 1}
              aria-label={`Remove query ${index + 1}`}
              title="Remove query"
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
        ))}
      </div>

      <div className="plan-actions">
        <button type="button" className="btn btn-ghost" onClick={onAdd} disabled={busy}>
          <Icon name="plus" size={16} />
          Add variant
        </button>
        <button type="button" className="btn btn-ghost" onClick={onReset} disabled={busy}>
          <Icon name="refresh" size={16} />
          Reset plan
        </button>

        <span className="plan-spacer" />

        <span className="interrupt-hint">
          <Icon name="shield" size={14} />
          Nothing is fetched until you approve.
        </span>
        <button type="button" className="btn btn-primary" onClick={onApprove} disabled={busy}>
          {busy ? <span className="btn-spinner" /> : <Icon name="zap" size={16} />}
          {busy ? 'Fetching postings…' : 'Approve & fetch'}
        </button>
      </div>
    </section>
  )
}
