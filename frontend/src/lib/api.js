export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')

const RUN_TIMEOUT_MS = 8 * 60 * 1000

async function request(path, options = {}) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), RUN_TIMEOUT_MS)

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
    })

    if (!response.ok) {
      let detail = ''
      try {
        const payload = await response.json()
        detail = payload?.detail || payload?.message || ''
      } catch {
        // The response body was not JSON; fall back to the status line.
      }
      throw new Error(detail || `Backend returned ${response.status} ${response.statusText}`)
    }

    return await response.json()
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('The run timed out after 8 minutes. Check the API logs and try again.')
    }
    if (error instanceof TypeError) {
      throw new Error(`Cannot reach the API at ${API_BASE}. Start the FastAPI server, then try again.`)
    }
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

export function startRun({ role, location, details }) {
  return request('/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, location, details }),
  })
}

export function resumeRun(threadId, answers) {
  return request('/resume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ thread_id: threadId, answers }),
  })
}

export function extractResume(file) {
  const body = new FormData()
  body.append('file', file)
  return request('/extract-resume', { method: 'POST', body })
}
