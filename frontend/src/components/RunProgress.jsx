import { Fragment } from 'react'
import Icon from './Icon'
import { FLOW_ORDER, GRAPH_NODES, nodeStatusLabel } from '../lib/pipeline'

const RUN_LABEL = {
  running: 'Graph executing',
  needs_input: 'Paused for input',
  done: 'Run complete',
  error: 'Run interrupted',
  idle: 'Ready',
}

function formatElapsed(seconds) {
  const safe = Math.max(0, Number(seconds) || 0)
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export default function RunProgress({
  states,
  status,
  elapsed = 0,
  activity,
  threadId,
  onInspect,
}) {
  const isLive = status === 'running'
  const doneCount = FLOW_ORDER.filter((id) => states[id] === 'done').length

  return (
    <section className={`run-progress is-${status}`} aria-label="LangGraph run progress">
      <div className="run-progress-head">
        <div className="run-status">
          <span className={`run-status-dot ${isLive ? 'is-pulsing' : ''}`} />
          <strong>{RUN_LABEL[status] || 'Ready'}</strong>
          <span className="run-status-sub">
            {doneCount}/{FLOW_ORDER.length} nodes complete
          </span>
        </div>

        <div className="run-meta">
          {status !== 'error' && status !== 'idle' && elapsed > 0 && (
            <span className="run-meta-chip">
              <Icon name="clock" size={14} />
              {formatElapsed(elapsed)}
            </span>
          )}
          {threadId && (
            <span className="run-meta-chip mono" title={threadId}>
              <Icon name="terminal" size={14} />
              {threadId.slice(0, 8)}
            </span>
          )}
          {onInspect && (
            <button type="button" className="run-inspect" onClick={onInspect}>
              Inspect graph
              <Icon name="arrowRight" size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="run-steps" role="list">
        {FLOW_ORDER.map((id, index) => {
          const state = states[id] || 'pending'
          const node = GRAPH_NODES[id]
          return (
            <Fragment key={id}>
              <div className={`run-step is-${state}`} role="listitem">
                <span className="run-step-dot" aria-hidden="true">
                  {state === 'done' && <Icon name="check" size={12} strokeWidth={3} />}
                  {state === 'paused' && <Icon name="pause" size={11} strokeWidth={3} />}
                  {state === 'skipped' && <span className="run-step-dash" />}
                  {state === 'active' && <span className="run-step-spinner" />}
                  {state === 'error' && <Icon name="alert" size={11} strokeWidth={3} />}
                </span>
                <span className="run-step-copy">
                  <strong>{node.label}</strong>
                  <small>{nodeStatusLabel(state)}</small>
                </span>
              </div>
              {index < FLOW_ORDER.length - 1 && (
                <span
                  className={`run-connector ${
                    state === 'done' && states[FLOW_ORDER[index + 1]] !== 'pending' ? 'is-done' : ''
                  }`}
                  aria-hidden="true"
                />
              )}
            </Fragment>
          )
        })}
      </div>

      {isLive && activity && (
        <div className="run-activity" aria-live="polite">
          <span className="activity-wave" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>{activity}</span>
          <span className="run-activity-hint">visual stage · the API returns once the graph finishes</span>
        </div>
      )}
    </section>
  )
}
