// Shared connection layer between the main Bookverse store and the separate
// admin website. Talks to the small local sync server (default port 8787).
// If the server is not running, every caller falls back to local browser data.

const API_BASE = (import.meta.env.VITE_SYNC_API || 'http://127.0.0.1:8787').replace(/\/$/, '')

export function syncUrl() {
  return API_BASE
}

function request(path, options = {}, timeoutMs = 2000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  return fetch(`${API_BASE}${path}`, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer))
}

let lastWrittenAt = null

export async function fetchSharedState(timeoutMs = 1800) {
  try {
    const response = await request('/api/state', {}, timeoutMs)
    if (!response.ok) return null
    const payload = await response.json()
    return payload?.state ? payload : null
  } catch {
    return null
  }
}

export async function saveSharedState(state, { patch = false } = {}) {
  try {
    const response = await request(
      '/api/state',
      {
        method: patch ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      },
      4000,
    )
    if (!response.ok) return null
    const result = await response.json()
    lastWrittenAt = result.updatedAt || null
    return lastWrittenAt
  } catch {
    return null
  }
}

export function subscribeSharedState(onUpdate) {
  let source = null
  let pollTimer = null
  let stopped = false

  const apply = (payload) => {
    if (!payload || stopped) return
    if (payload.type === 'file') {
      onUpdate(null, payload)
      return
    }
    if (!payload.state || payload.updatedAt === lastWrittenAt) return
    onUpdate(payload.state, payload)
  }

  const startPolling = () => {
    if (pollTimer || stopped) return
    pollTimer = setInterval(async () => {
      const payload = await fetchSharedState()
      if (payload) apply(payload)
    }, 2500)
  }

  try {
    source = new EventSource(`${API_BASE}/api/events`)
    source.onmessage = (event) => {
      try {
        apply(JSON.parse(event.data))
      } catch {
        // ignore malformed events
      }
    }
    source.onerror = () => {
      source?.close()
      source = null
      startPolling()
    }
  } catch {
    startPolling()
  }

  return () => {
    stopped = true
    source?.close()
    if (pollTimer) clearInterval(pollTimer)
  }
}

export async function saveSharedFile(bookId, record) {
  try {
    const response = await request(
      `/api/files/${encodeURIComponent(bookId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ record }),
      },
      15000,
    )
    return response.ok
  } catch {
    return false
  }
}

export async function fetchSharedFile(bookId) {
  try {
    const response = await request(`/api/files/${encodeURIComponent(bookId)}`, {}, 3000)
    if (!response.ok) return null
    const payload = await response.json()
    return payload?.record || null
  } catch {
    return null
  }
}

export async function deleteSharedFile(bookId) {
  try {
    await request(`/api/files/${encodeURIComponent(bookId)}`, { method: 'DELETE' }, 4000)
  } catch {
    // ignore offline errors
  }
}

export async function listSharedFiles() {
  try {
    const response = await request('/api/files', {}, 3000)
    if (!response.ok) return []
    const payload = await response.json()
    return payload?.records || []
  } catch {
    return []
  }
}
