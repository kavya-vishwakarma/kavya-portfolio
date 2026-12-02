export type ApprovalStatus = 'pending' | 'published' | 'rejected' | 'unpublished'
export type AdminEvent = { action: string; fromStatus: string | null; toStatus: string | null; admin: string | null; reason: string | null; createdAt: string }
export type AdminFile = {
  id: string; name: string; mimeType: string; parentId: string; folderPath: string; size: number | null
  modifiedTime: string | null; version: string | null; status: ApprovalStatus; discoveredAt: string; lastSyncedAt: string
  approvedAt: string | null; lastModificationRequiringReview: string | null; actionBy: string | null; actionAt: string | null
  reviewReason: string | null; title: string; category: string; description: string; objective: string; role: string
  contribution: string; process: string; deliverables: string[]; coverFileId: string | null; displayOrder: number
  isShortcut: boolean; shortcutTargetId: string | null; shortcutTargetMimeType: string | null; previewUrl: string; events: AdminEvent[]
}
export type AdminStatus = {
  sync: { configured: boolean; syncedAt: string | null; error: string | null }
  counts: Partial<Record<ApprovalStatus, number>>
  runs: { startedAt: string; completedAt: string | null; status: string; discoveredCount: number; error: string | null }[]
}

async function request<T>(path: string, csrfToken?: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (csrfToken) headers.set('X-CSRF-Token', csrfToken)
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.error || `Request failed (${response.status}).`)
  }
  if (response.status === 204) return undefined as T
  return await response.json() as T
}

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

export const adminApi = {
  session: () => request<{ username: string; csrfToken: string }>('/api/admin/session'),
  login: (username: string, password: string) => request<{ username: string; csrfToken: string }>('/api/admin/login', undefined, json('POST', { username, password })),
  logout: (csrf: string) => request<void>('/api/admin/logout', csrf, json('POST', {})),
  status: (csrf: string) => request<AdminStatus>('/api/admin/status', csrf),
  files: (csrf: string, status: string, offset: number) => request<{ files: AdminFile[]; total: number; limit: number; offset: number }>(`/api/admin/files?status=${encodeURIComponent(status === 'all' ? '' : status)}&limit=100&offset=${offset}`, csrf),
  coverOptions: (csrf: string) => request<{ files: { id: string; name: string; folderPath: string }[] }>('/api/admin/cover-options', csrf),
  file: (csrf: string, id: string) => request<AdminFile>(`/api/admin/files/${encodeURIComponent(id)}`, csrf),
  save: (csrf: string, file: AdminFile, values: Partial<AdminFile>) => request<AdminFile>(`/api/admin/files/${encodeURIComponent(file.id)}`, csrf, json('PATCH', values)),
  action: (csrf: string, file: AdminFile, action: 'approve' | 'reject' | 'unpublish' | 'resubmit', reason?: string) => request<AdminFile>(`/api/admin/files/${encodeURIComponent(file.id)}/${action}`, csrf, json('POST', reason ? { reason } : {})),
  sync: (csrf: string) => request<{ configured: boolean; count: number }>('/api/admin/sync', csrf, json('POST', {})),
}
