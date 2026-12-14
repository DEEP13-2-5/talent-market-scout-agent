import { useEffect, useMemo, useState } from 'react'
import Icon from './Icon'
import { GRAPH_NODES, nodeStatusLabel } from '../lib/pipeline'
import { copyText } from '../lib/brief'

const GEOMETRY = {
  start: { x: 450, y: 22, w: 104, h: 32 },
  intake: { x: 450, y: 96, w: 164, h: 48 },
  clarify: { x: 196, y: 190, w: 164, h: 48 },
  plan: { x: 704, y: 190, w: 164, h: 48 },
  approve_plan: { x: 450, y: 284, w: 176, h: 48 },
  fetch: { x: 450, y: 376, w: 164, h: 48 },
  analyse: { x: 450, y: 468, w: 164, h: 48 },
  broaden: { x: 742, y: 468, w: 156, h: 48 },
  brief: { x: 450, y: 560, w: 164, h: 48 },
  end: { x: 450, y: 632, w: 92, h: 30 },
}

const EDGES = [
  { id: 'start-intake', from: 'start', to: 'intake', d: 'M 450 54 L 450 96' },
  {
    id: 'intake-clarify',
    from: 'intake',
    to: 'clarify',
    d: 'M 450 144 C 450 170, 196 156, 196 190',
    label: 'vague',
    lx: 312,
    ly: 160,
  },
  {
    id: 'intake-plan',
    from: 'intake',
    to: 'plan',
    d: 'M 450 144 C 450 170, 704 156, 704 190',
    label: 'clear',
    lx: 588,
    ly: 160,
  },
  {
    id: 'clarify-plan',
    from: 'clarify',
    to: 'plan',
    d: 'M 278 214 L 622 214',
    label: 'answer',
    lx: 450,
    ly: 204,
  },
  {
    id: 'clarify-loop',
    from: 'clarify',
    to: 'clarify',
    d: 'M 114 204 C 66 180, 66 248, 114 224',
    label: 're-ask',
    lx: 52,
    ly: 214,
  },
  {
    id: 'plan-approve',
    from: 'plan',
    to: 'approve_plan',
    d: 'M 704 238 C 704 264, 450 250, 450 284',
  },
  {
    id: 'approve-fetch',
    from: 'approve_plan',
    to: 'fetch',
    d: 'M 450 332 L 450 376',
  },
  {
    id: 'fetch-analyse',
    from: 'fetch',
    to: 'analyse',
    d: 'M 450 424 L 450 468',
    label: '≥ 20',
    lx: 474,
    ly: 448,
  },
  {
    id: 'fetch-broaden',
    from: 'fetch',
    to: 'broaden',
    d: 'M 532 400 C 600 400, 620 492, 664 492',
    label: '< 20',
    lx: 586,
    ly: 430,
  },
  {
    id: 'analyse-brief',
    from: 'analyse',
    to: 'brief',
    d: 'M 450 516 L 450 560',
  },
  {
    id: 'brief-end',
    from: 'brief',
    to: 'end',
    d: 'M 450 608 L 450 632',
  },
  {
    id: 'broaden-fetch',
    from: 'broaden',
    to: 'fetch',
    d: 'M 820 492 C 884 492, 884 400, 532 400',
    label: 'retry ≤ 2',
    lx: 856,
    ly: 446,
    rotate: -90,
  },
]

const EDGE_STATES = ['pending', 'active', 'paused', 'done', 'skipped']

function edgeState(from, to, states) {
  const target = states[to]
  if (target === 'active') return 'active'
  if (target === 'paused') return 'paused'
  if (target === 'done') return 'done'
  if (target === 'skipped') return 'skipped'
  if (to === 'fetch' && states.fetch === 'done') return 'done'
  if (from === 'clarify' && to === 'clarify' && states.clarify === 'done') return 'done'
  return 'pending'
}

function findFocusNode(states, status) {
  const paused = Object.keys(states).find((id) => states[id] === 'paused')
  if (paused) return paused
  if (status === 'error') return 'intake'
  const active = Object.keys(states).find((id) => states[id] === 'active')
  if (active) return active
  if (status === 'done') return 'brief'
  return 'intake'
}

function nodeStatusText(state) {
  return nodeStatusLabel(state)
}

function buildEvents(run, states, brief) {
  const { status, interruptType, questions = [], plannedQueries = [], clarifySeen, error } = run
  const notes = brief?.run_notes
  const events = []

  if (status === 'idle') {
    return [
      {
        tone: 'muted',
        title: 'No active thread',
        detail: 'Start a scouting run and the graph will execute live on this canvas.',
      },
    ]
  }

  events.push({ tone: 'done', title: 'Graph invoked', detail: 'START → intake' })

  if (error) {
    events.push({ tone: 'error', title: 'Request failed', detail: error })
    return events
  }

  if (clarifySeen || (notes?.questions_asked?.length || 0) > 0) {
    const paused = status === 'needs_input' && interruptType === 'clarify'
    events.push({
      tone: paused ? 'paused' : 'done',
      title: paused ? 'clarify interrupt raised' : 'clarify answered',
      detail: paused
        ? `${questions.length} question${questions.length === 1 ? '' : 's'} waiting for your reply`
        : (notes?.answers || []).join(' | ') || 'Clarification resumed',
    })
  }

  if (states.plan === 'done' || states.plan === 'active') {
    events.push({
      tone: states.plan === 'active' ? 'active' : 'done',
      title: 'Search plan drafted',
      detail:
        states.plan === 'active'
          ? 'Building title variants and resolving country'
          : `${plannedQueries.length || 2} Adzuna queries prepared`,
    })
  }

  if (interruptType === 'approve_plan' && status === 'needs_input') {
    events.push({
      tone: 'paused',
      title: 'approve_plan interrupt raised',
      detail: `${plannedQueries.length} planned queries waiting for approval`,
    })
  } else if (states.approve_plan === 'done') {
    events.push({ tone: 'done', title: 'Search plan approved', detail: 'Proceeding to Adzuna fetch' })
  }

  if (states.fetch === 'active') {
    events.push({
      tone: 'active',
      title: 'Fetching postings',
      detail: 'Calling search_adzuna_jobs, deduplicating, filtering by title relevance',
    })
  } else if (states.fetch === 'done') {
    events.push({
      tone: 'done',
      title: 'Postings fetched',
      detail: `${notes?.postings_analysed ?? '—'} relevant postings kept`,
    })
  }

  if (states.broaden === 'done') {
    events.push({ tone: 'done', title: 'Broaden loop executed', detail: 'Query widened and re-fetched' })
  }

  if (states.analyse === 'active') {
    events.push({
      tone: 'active',
      title: 'Analysing market',
      detail: 'Python metrics + batched snippet skill extraction',
    })
  } else if (states.analyse === 'done') {
    events.push({ tone: 'done', title: 'Analysis complete', detail: 'Demand, pay and skill metrics computed' })
  }

  if (states.brief === 'active') {
    events.push({ tone: 'active', title: 'Writing brief', detail: 'Structured output + store persistence' })
  } else if (states.brief === 'done' || status === 'done') {
    events.push({
      tone: 'done',
      title: 'Brief ready',
      detail: brief?.outlook?.label
        ? `${brief.outlook.label} outlook · ${brief.sample_postings?.length || 0} sample cards`
        : 'Final brief returned',
    })
  }

  return events
}

function GraphCanvas({ states, selected, onSelect }) {
  return (
    <div className="graph-scroll">
      <svg
        className="graph-svg"
        viewBox="0 0 900 676"
        role="img"
        aria-label="LangGraph Talent Market Scout state graph"
      >
        <defs>
          <pattern id="graph-grid" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#1e293b" strokeWidth="1" />
          </pattern>
          {EDGE_STATES.map((state) => {
            const color = {
              pending: '#334155',
              active: '#b7f34d',
              paused: '#fbbf24',
              done: '#2f9e82',
              skipped: '#2a3a50',
            }[state]
            return (
              <marker
                key={state}
                id={`arrow-${state}`}
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill={color} />
              </marker>
            )
          })}
          <filter id="node-glow" x="-40%" y="-60%" width="180%" height="220%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect x="0" y="0" width="900" height="676" fill="url(#graph-grid)" opacity="0.55" />

        {EDGES.map((edge) => {
          const state = edgeState(edge.from, edge.to, states)
          return (
            <g key={edge.id} className={`g-edge is-${state}`}>
              <path
                d={edge.d}
                markerEnd={`url(#arrow-${state})`}
                className="g-edge-path"
                fill="none"
              />
              {edge.label && (
                <text
                  x={edge.lx}
                  y={edge.ly}
                  className={`g-edge-label is-${state}`}
                  textAnchor="middle"
                  transform={edge.rotate ? `rotate(${edge.rotate} ${edge.lx} ${edge.ly})` : undefined}
                >
                  {edge.label}
                </text>
              )}
            </g>
          )
        })}

        {Object.entries(GEOMETRY).map(([id, box]) => {
          const node = GRAPH_NODES[id]
          const state = states[id] || 'pending'
          const isTerminal = node.kind === 'terminal'
          const isSelected = selected === id
          const left = box.x - box.w / 2
          return (
            <g
              key={id}
              className={`g-node is-${state} kind-${node.kind} ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onSelect(id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(id)
                }
              }}
              tabIndex={0}
              role="button"
              aria-label={`${node.label} — ${nodeStatusText(state)}`}
            >
              {state === 'active' && (
                <rect
                  x={left - 5}
                  y={box.y - 5}
                  width={box.w + 10}
                  height={box.h + 10}
                  rx={isTerminal ? 21 : 17}
                  className="g-node-pulse"
                />
              )}
              <rect
                x={left}
                y={box.y}
                width={box.w}
                height={box.h}
                rx={isTerminal ? 16 : 12}
                className="g-node-box"
                filter={state === 'active' ? 'url(#node-glow)' : undefined}
              />
              {isTerminal ? (
                <text x={box.x} y={box.y + box.h / 2 + 4} className="g-node-title" textAnchor="middle">
                  {node.label}
                </text>
              ) : (
                <>
                  <circle
                    cx={left + 15}
                    cy={box.y + box.h / 2}
                    r="4"
                    className="g-node-kind-dot"
                  />
                  <text x={box.x + 6} y={box.y + 21} className="g-node-title" textAnchor="middle">
                    {node.label}
                  </text>
                  <text x={box.x + 6} y={box.y + 37} className="g-node-sub" textAnchor="middle">
                    {node.subtitle}
                  </text>
                </>
              )}
              {state === 'paused' && (
                <circle cx={left + box.w - 12} cy={box.y + 12} r="4" className="g-node-paused-dot" />
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export default function LangGraphView({ run, states, hadBroaden, onBackToScout }) {
  const [selected, setSelected] = useState('intake')
  const [copied, setCopied] = useState(false)
  const focusNode = useMemo(() => findFocusNode(states, run.status), [states, run.status])

  useEffect(() => {
    setSelected(focusNode)
  }, [focusNode])

  const node = GRAPH_NODES[selected] || GRAPH_NODES.intake
  const nodeState = states[selected] || 'pending'
  const events = buildEvents(run, states, run.brief)
  const notes = run.brief?.run_notes
  const failures = notes?.api_failures?.length || 0
  const hasStoreMemory = (notes?.assumptions || []).some((assumption) =>
    assumption.toLowerCase().includes('langgraph store'),
  )

  const handleCopy = async () => {
    if (!run.threadId) return
    try {
      await copyText(run.threadId)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const statusTone =
    run.status === 'done'
      ? 'done'
      : run.status === 'running'
        ? 'active'
        : run.status === 'needs_input'
          ? 'paused'
          : run.status === 'error'
            ? 'error'
            : 'idle'

  const statusLabel = {
    idle: 'Idle',
    running: 'Running',
    needs_input: run.interruptType === 'approve_plan' ? 'Paused · approve plan' : 'Paused · clarify',
    done: 'Complete',
    error: 'Error',
  }[run.status]

  return (
    <div className="studio">
      <div className="studio-top">
        <div>
          <span className="eyebrow">StateGraph · MemorySaver · InMemoryStore</span>
          <h2>LangGraph execution studio</h2>
          <p>
            Watch every node, conditional edge, interrupt and loop in the Talent Market Scout graph. Select any
            node to inspect its contract.
          </p>
        </div>
        <div className="studio-top-actions">
          {onBackToScout && (
            <button type="button" className="btn btn-ghost" onClick={onBackToScout}>
              <Icon name="arrowRight" size={16} className="flip-x" />
              Back to scout
            </button>
          )}
        </div>
      </div>

      <div className="studio-grid">
        <section className="canvas-card" aria-label="Graph canvas">
          <div className="canvas-head">
            <div className="canvas-title">
              <span className="window-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <strong>scout_graph.py</strong>
              <span className={`status-pill is-${statusTone}`}>
                <i />
                {statusLabel}
              </span>
            </div>
            <span className="canvas-thread mono">
              {run.threadId
                ? `thread ${run.threadId.slice(0, 8)}`
                : run.isDemo
                  ? 'sample run · no live thread'
                  : 'no thread yet'}
            </span>
          </div>

          <GraphCanvas states={states} selected={selected} onSelect={setSelected} />

          <div className="graph-legend">
            <span>
              <i className="legend-dot is-done" /> complete
            </span>
            <span>
              <i className="legend-dot is-active" /> running
            </span>
            <span>
              <i className="legend-dot is-paused" /> interrupt
            </span>
            <span>
              <i className="legend-dot is-skipped" /> skipped
            </span>
            <span className="legend-spacer" />
            <span className="mono">8 nodes · 2 interrupts · max 2 broaden loops</span>
          </div>
        </section>

        <aside className="inspector-stack">
          <section className="inspector-card node-inspector">
            <div className="inspector-head">
              <span className={`kind-pill kind-${node.kind}`}>{node.kind}</span>
              <span className={`node-state is-${nodeState}`}>{nodeStatusLabel(nodeState)}</span>
            </div>
            <h3 className="mono">{node.label}</h3>
            <p>{node.description}</p>
            <div className="inspector-source mono">
              <Icon name="code" size={14} />
              {node.source}
            </div>
          </section>

          <section className={`inspector-card run-card is-${statusTone}`}>
            <div className="inspector-head">
              <span className="inspector-label">Thread state</span>
              <span className={`status-pill is-${statusTone}`}>
                <i />
                {statusLabel}
              </span>
            </div>

            <div className="kv-grid">
              <div>
                <span>Thread ID</span>
                <strong className="mono">
                  {run.threadId ? run.threadId.slice(0, 13) : '—'}
                  {run.threadId && (
                    <button type="button" className="copy-btn" onClick={handleCopy} title="Copy full thread id">
                      <Icon name={copied ? 'check' : 'copy'} size={13} />
                    </button>
                  )}
                </strong>
              </div>
              <div>
                <span>Stage</span>
                <strong>{run.status === 'running' ? run.stage : run.status === 'done' ? 'brief' : '—'}</strong>
              </div>
              <div>
                <span>Postings analysed</span>
                <strong>{notes ? notes.postings_analysed : '—'}</strong>
              </div>
              <div>
                <span>Broaden retries</span>
                <strong>{hadBroaden ? 'used' : notes ? '0' : '—'}</strong>
              </div>
              <div>
                <span>Store memory</span>
                <strong>{hasStoreMemory ? 'hit' : run.status === 'done' ? 'persisted' : 'active'}</strong>
              </div>
              <div className={failures ? 'has-error' : ''}>
                <span>API failures</span>
                <strong>{notes ? failures : '—'}</strong>
              </div>
            </div>

            {run.error && (
              <div className="inspector-error">
                <Icon name="alert" size={15} />
                {run.error}
              </div>
            )}
          </section>

          <section className="inspector-card timeline-card">
            <div className="inspector-head">
              <span className="inspector-label">Execution timeline</span>
              <span className="timeline-count">{events.length} events</span>
            </div>
            <ol className="timeline">
              {events.map((event, index) => (
                <li key={`${event.title}-${index}`} className={`is-${event.tone}`}>
                  <span className="timeline-dot" />
                  <div>
                    <strong>{event.title}</strong>
                    <p>{event.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="inspector-card runtime-card">
            <div className="inspector-head">
              <span className="inspector-label">Runtime configuration</span>
            </div>
            <div className="runtime-list">
              <div>
                <span>Checkpointing</span>
                <strong className="mono">MemorySaver</strong>
              </div>
              <div>
                <span>Long-term memory</span>
                <strong className="mono">InMemoryStore</strong>
              </div>
              <div>
                <span>Tool</span>
                <strong className="mono">@tool search_adzuna_jobs</strong>
              </div>
              <div>
                <span>API</span>
                <strong className="mono">FastAPI · :8000</strong>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
