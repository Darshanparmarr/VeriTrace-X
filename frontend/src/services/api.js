/**
 * Thin API client for the VeriTrace-X FastAPI backend.
 * Base URL: Vite dev server proxies `/api` -> backend (see vite.config.js).
 */
const API_PREFIX = '/api/v1'

const TOKEN_KEY = 'vtx_token'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

async function request(path, { method = 'GET', body, headers = {}, auth = true, raw = false } = {}) {
  const opts = { method, headers: { ...headers } }

  if (body instanceof FormData) {
    opts.body = body // browser sets multipart boundary
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(body)
  }

  if (auth) {
    const token = getToken()
    if (token) opts.headers['Authorization'] = `Bearer ${token}`
  }

  let res
  try {
    res = await fetch(`${API_PREFIX}${path}`, opts)
  } catch {
    throw new ApiError('Could not reach the server. Is the backend running?', 0, null)
  }

  if (raw) return res

  const text = await res.text()
  const data = text ? safeJson(text) : null

  if (!res.ok) {
    const detail = data?.detail || res.statusText || 'Request failed'
    throw new ApiError(typeof detail === 'string' ? detail : 'Request failed', res.status, data)
  }
  return data
}

function safeJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// ── Endpoints ──
export const api = {
  health: () => request('/health', { auth: false }),

  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload, auth: false }),
  me: () => request('/auth/me'),

  // Uses XHR so we can report real upload progress for large files.
  uploadDataset: (file, onProgress) => uploadWithProgress('/datasets/upload', file, onProgress),
  getDataset: (id) => request(`/datasets/${id}`),
  datasetSchema: () => request('/datasets/schema'),
  updateMapping: (id, mapping) => request(`/datasets/${id}/mapping`, { method: 'PUT', body: { mapping } }),
  sampleTemplateUrl: `${API_PREFIX}/datasets/sample/template`,
  sampleExampleUrl: `${API_PREFIX}/datasets/sample/example`,

  dashboardSummary: () => request('/dashboard/summary'),

  // Analyses
  createAnalysis: (datasetId) => request('/analyses', { method: 'POST', body: { dataset_id: datasetId } }),
  getAnalysis: (id) => request(`/analyses/${id}`),

  // Transactions
  listTransactions: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== ''),
    ).toString()
    return request(`/transactions${qs ? `?${qs}` : ''}`)
  },
  getTransaction: (id) => request(`/transactions/${id}`),
  getExplanation: (id) => request(`/transactions/${id}/explanation`),

  // Reviews
  getReviews: (id) => request(`/transactions/${id}/reviews`),
  createReview: (id, payload) =>
    request(`/transactions/${id}/reviews`, { method: 'POST', body: payload }),
  bulkReview: (payload) => request('/transactions/reviews/bulk', { method: 'POST', body: payload }),

  // Model card
  modelCard: () => request('/model'),

  // Traceability
  traceTransaction: (id) => request(`/transactions/${id}/trace`),

  // Blockchain audit
  listAuditEvents: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== ''),
    ).toString()
    return request(`/audit-events${qs ? `?${qs}` : ''}`)
  },
  verifyAuditEvent: (id) => request(`/audit-events/${id}/verify`),

  // Reports
  reportSummary: () => request('/reports/summary'),
  reportInsights: () => request('/reports/insights'),
  downloadReport: (kind, filename) => downloadFile(`/reports/${kind}.csv`, filename),
  downloadTransactionsCsv: (params = {}, filename = 'transactions.csv') => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== '' && v !== false),
    ).toString()
    return downloadFile(`/reports/transactions.csv${qs ? `?${qs}` : ''}`, filename)
  },

  // Settings
  getThresholds: () => request('/settings/thresholds'),
  updateThresholds: (payload) => request('/settings/thresholds', { method: 'PUT', body: payload }),

  // Users (admin only)
  listUsers: () => request('/users'),
  updateUserRole: (id, role) => request(`/users/${id}/role`, { method: 'PATCH', body: { role } }),
  updateUserActive: (id, isActive) =>
    request(`/users/${id}/active`, { method: 'PATCH', body: { is_active: isActive } }),
}

/**
 * Upload a file via XHR with real progress reporting.
 * onProgress receives an integer 0..100 while the bytes transfer.
 */
export function uploadWithProgress(path, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_PREFIX}${path}`)
    const token = getToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      const data = xhr.responseText ? safeJson(xhr.responseText) : null
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data)
      } else {
        const detail = data?.detail
        reject(new ApiError(typeof detail === 'string' ? detail : 'Upload failed', xhr.status, data))
      }
    }
    xhr.onerror = () => reject(new ApiError('Could not reach the server. Is the backend running?', 0, null))

    const fd = new FormData()
    fd.append('file', file)
    xhr.send(fd)
  })
}

/** Fetch a protected file with auth and trigger a browser download. */
export async function downloadFile(path, filename) {
  const res = await request(path, { raw: true })
  if (!res.ok) throw new ApiError('Download failed', res.status, null)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
