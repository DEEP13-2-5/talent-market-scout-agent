export const GRAPH_NODES = {
  start: {
    label: 'START',
    subtitle: 'graph entry',
    kind: 'terminal',
    description: 'LangGraph entrypoint. Every scouting run begins by invoking the compiled StateGraph with a fresh thread id.',
    source: 'core/graph.py',
  },
  intake: {
    label: 'intake',
    subtitle: 'normalize · memory',
    kind: 'node',
    description:
      'Normalizes role, location and details, initializes the audit trail, and checks the InMemoryStore for prior market memory.',
    source: 'core/graph.py · intake()',
  },
  clarify: {
    label: 'clarify',
    subtitle: 'interrupt #1',
    kind: 'interrupt',
    description:
      'Pauses with interrupt() when the role or location is too vague, asks 1–3 targeted questions, re-asks once, then proceeds with a stated assumption.',
    source: 'core/graph.py · clarify()',
  },
  plan: {
    label: 'plan',
    subtitle: 'title variants',
    kind: 'node',
    description:
      'Builds Adzuna search queries with close title variants, the resolved country, max_days_old=30 and a per-query target count.',
    source: 'core/graph.py · plan()',
  },
  approve_plan: {
    label: 'approve_plan',
    subtitle: 'interrupt #2',
    kind: 'interrupt',
    description:
      'Pauses so you can inspect and edit the planned search titles before any live postings are fetched.',
    source: 'core/graph.py · approve_plan()',
  },
  fetch: {
    label: 'fetch',
    subtitle: '@tool Adzuna',
    kind: 'tool',
    description:
      'Invokes the Adzuna search tool through the LLM, deduplicates results, and filters postings for title relevance (≥ 50% role words).',
    source: 'core/graph.py · fetch()',
  },
  broaden: {
    label: 'broaden',
    subtitle: 'retry ≤ 2',
    kind: 'loop',
    description:
      'Drops seniority words, widens the location and retries the search when fewer than 20 relevant postings come back.',
    source: 'core/graph.py · broaden()',
  },
  analyse: {
    label: 'analyse',
    subtitle: 'Python + skills',
    kind: 'compute',
    description:
      'Computes volume, 7-day freshness, employer concentration and annualized compensation in plain Python, then extracts snippet skills via LLM in batches of 100.',
    source: 'core/analysis.py · analyse_postings()',
  },
  brief: {
    label: 'brief',
    subtitle: 'structured output',
    kind: 'node',
    description:
      'Assigns Python-computed confidence tags and a demand-side outlook, uses structured output for narrative wording, and persists a compact summary to the store.',
    source: 'core/briefing.py · build_brief()',
  },
  end: {
    label: 'END',
    subtitle: 'brief ready',
    kind: 'terminal',
    description: 'Returns the final brief to FastAPI, including KPIs, insights, recommendations, sample postings and run notes.',
    source: 'core/schemas.py · Brief',
  },
}

export const FLOW_ORDER = [
  'intake',
  'clarify',
  'plan',
  'approve_plan',
  'fetch',
  'broaden',
  'analyse',
  'brief',
]

export const STAGE_ORDER = ['intake', 'plan', 'fetch', 'analyse', 'brief']

const ACTIVITY = {
  intake: [
    'Reading role, location and optional resume notes',
    'Checking InMemoryStore for prior market memory',
    'Initializing the audit trail',
  ],
  plan: [
    'Drafting close title variants',
    'Resolving country and 30-day search window',
    'Preparing the Adzuna search plan',
  ],
  fetch: [
    'Calling the Adzuna search tool',
    'Deduplicating live postings',
    'Filtering postings for title relevance',
    'Retrying with a broader query if volume is thin',
  ],
  analyse: [
    'Computing demand and 7-day freshness in Python',
    'Annualizing disclosed compensation',
    'Extracting skills from snippets in batches',
    'Scoring confidence tags',
  ],
  brief: [
    'Writing the structured brief',
    'Checking hiring-outlook heuristics',
    'Persisting market memory to the LangGraph store',
  ],
}

export function activityFor(stage, tick = 0) {
  const steps = ACTIVITY[stage] || ACTIVITY.intake
  return steps[tick % steps.length]
}

function blankStates() {
  return {
    start: 'pending',
    intake: 'pending',
    clarify: 'pending',
    plan: 'pending',
    approve_plan: 'pending',
    fetch: 'pending',
    broaden: 'pending',
    analyse: 'pending',
    brief: 'pending',
    end: 'pending',
  }
}

function markBefore(states, stage, clarifySeen, hadBroaden) {
  const stageIndex = STAGE_ORDER.indexOf(stage)
  const stageNode = STAGE_ORDER[stageIndex]

  states.start = 'done'
  states.intake = stageIndex > 0 ? 'done' : 'active'

  if (stageIndex >= 1) {
    states.clarify = clarifySeen ? 'done' : 'skipped'
    states.plan = stageIndex > 1 ? 'done' : 'active'
  }

  if (stageIndex >= 2) {
    states.approve_plan = 'done'
    states.fetch = stageIndex > 2 ? 'done' : 'active'
  }

  if (stageIndex >= 3) {
    states.broaden = hadBroaden === true ? 'done' : hadBroaden === false ? 'skipped' : 'pending'
    states.analyse = stageIndex > 3 ? 'done' : 'active'
  }

  if (stageIndex >= 4) {
    states.brief = 'active'
  }

  if (stageNode) states[stageNode] = 'active'
  return states
}

export function computeNodeStates({
  status,
  interruptType,
  brief,
  stage = 'intake',
  clarifySeen = false,
}) {
  const notes = brief?.run_notes
  const hadClarify =
    clarifySeen || (notes?.questions_asked?.length || 0) > 0 || (status === 'needs_input' && interruptType === 'clarify')
  const hadBroaden =
    notes === undefined
      ? undefined
      : (notes?.assumptions || []).some((assumption) =>
          assumption.toLowerCase().includes('broadened'),
        )
  const states = blankStates()

  if (status === 'idle' || status === 'error') {
    if (status === 'error') {
      states.start = 'done'
      states.intake = 'error'
    }
    return { states, hadClarify, hadBroaden }
  }

  if (status === 'running') {
    return {
      states: markBefore(states, stage, hadClarify, undefined),
      hadClarify,
      hadBroaden,
    }
  }

  if (status === 'needs_input') {
    states.start = 'done'
    states.intake = 'done'
    if (interruptType === 'approve_plan') {
      states.clarify = hadClarify ? 'done' : 'skipped'
      states.plan = 'done'
      states.approve_plan = 'paused'
    } else {
      states.clarify = 'paused'
    }
    return { states, hadClarify, hadBroaden }
  }

  if (status === 'done') {
    for (const node of FLOW_ORDER) states[node] = 'done'
    states.start = 'done'
    states.end = 'done'
    if (!hadClarify) states.clarify = 'skipped'
    if (!hadBroaden) states.broaden = 'skipped'
    return { states, hadClarify, hadBroaden }
  }

  return { states, hadClarify, hadBroaden }
}

export function stageAfterResume(interruptType) {
  return interruptType === 'approve_plan' ? 'fetch' : 'plan'
}

export function nodeStatusLabel(state) {
  if (state === 'done') return 'complete'
  if (state === 'active') return 'running'
  if (state === 'paused') return 'paused at interrupt'
  if (state === 'skipped') return 'skipped'
  if (state === 'error') return 'failed'
  return 'pending'
}
