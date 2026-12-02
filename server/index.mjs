import express from 'express'
import { google } from 'googleapis'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { createStore, addEvent, audit } from './store.mjs'
import { syncDrive } from './drive-sync.mjs'

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'])
const DOCUMENT_TYPES = new Set([
  'application/pdf',
  'application/vnd.google-apps.document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PROFILE_TYPE = 'application/json'
const PROFILE_NAME = 'profile.json'
const GOOGLE_DOC = 'application/vnd.google-apps.document'
const MAX_IMAGE_BYTES = 40 * 1024 * 1024
const MAX_DOCUMENT_BYTES = 100 * 1024 * 1024
const MAX_VIDEO_BYTES = 12 * 1024 * 1024 * 1024
const MAX_PROFILE_BYTES = 64 * 1024
const MAX_TEXT_PREVIEW_BYTES = 2 * 1024 * 1024
const WORK_CATEGORIES = new Set(['Video work', 'Writing'])
const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000
const MAX_TRACKED_LOGIN_IPS = 10_000

const publicMime = (file) => file?.shortcut_target_id ? file.shortcut_target_mime_type : file?.mime_type
const publicSizeLimit = (mime) => IMAGE_TYPES.has(mime) ? MAX_IMAGE_BYTES : VIDEO_TYPES.has(mime) ? MAX_VIDEO_BYTES : MAX_DOCUMENT_BYTES
const publicTypeAllowed = (mime) => IMAGE_TYPES.has(mime) || VIDEO_TYPES.has(mime) || DOCUMENT_TYPES.has(mime)
const profileFile = (file) => file.name === PROFILE_NAME && file.mime_type === PROFILE_TYPE
const isFileId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(id)

function byteRange(range, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || !size) return null
  if (!match[1]) {
    const suffix = Number(match[2])
    return suffix ? { start: Math.max(0, size - suffix), end: size - 1 } : null
  }
  const start = Number(match[1])
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start < size && end >= start ? { start, end } : null
}

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && timingSafeEqual(a, b)
}

function envDriveClient(env) {
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  const key = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n')
  if (!env.PORTFOLIO_DRIVE_ROOT_ID || !email || !key) return null
  const auth = new google.auth.JWT({ email, key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] })
  return google.drive({ version: 'v3', auth })
}

function publicFile(db, id) {
  return db.prepare("SELECT * FROM portfolio_files WHERE id=? AND status='published'").get(id)
}

function effectiveFile(db, file, publishedOnly = true) {
  if (!file?.shortcut_target_id) return file
  const target = publishedOnly ? publicFile(db, file.shortcut_target_id) : driveFile(db, file.shortcut_target_id)
  return target ? { ...file, mime_type: target.mime_type, size: target.size, delivery_id: target.id } : null
}

function profileFor(db) {
  const row = db.prepare(`SELECT * FROM portfolio_files WHERE name=? AND mime_type=? AND status='published' AND profile_json IS NOT NULL ORDER BY approved_at DESC LIMIT 1`)
    .get(PROFILE_NAME, PROFILE_TYPE)
  if (!row) return {}
  let profile
  try { profile = JSON.parse(row.profile_json) } catch { return {} }
  const resume = profile.resumeFileId ? publicFile(db, profile.resumeFileId) : null
  return {
    email: profile.email || '',
    linkedin: profile.linkedin || '',
    instagram: profile.instagram || '',
    resume: resume && publicMime(resume) === 'application/pdf' ? `/api/assets/${encodeURIComponent(resume.id)}` : '',
  }
}

function projectsFor(db) {
  const rows = db.prepare(`SELECT * FROM portfolio_files WHERE status='published' AND NOT (name=? AND mime_type=?) ORDER BY display_order, name COLLATE NOCASE, id`)
    .all(PROFILE_NAME, PROFILE_TYPE)
  const projects = []
  for (const row of rows) {
    const file = effectiveFile(db, row)
    const mime = file && publicMime(file)
    if (!file || !publicTypeAllowed(mime) || !Number.isSafeInteger(file.size) || file.size > publicSizeLimit(mime)) continue
    if (!row.title.trim() || !row.category.trim()) continue
    let cover = row.cover_file_id ? publicFile(db, row.cover_file_id) : null
    if (!cover && IMAGE_TYPES.has(mime)) cover = file
    const coverEffective = effectiveFile(db, cover)
    const coverUrl = coverEffective && IMAGE_TYPES.has(publicMime(coverEffective)) ? `/api/assets/${encodeURIComponent(cover.id)}` : null
    const assets = IMAGE_TYPES.has(mime) ? [] : [{
      name: row.name,
      type: mime === GOOGLE_DOC ? 'application/pdf' : mime,
      url: `/api/assets/${encodeURIComponent(row.id)}`,
    }]
    projects.push({
      id: row.id,
      title: row.title,
      category: row.category,
      description: row.description,
      objective: row.objective,
      role: row.role,
      contribution: row.contribution,
      process: row.process,
      deliverables: JSON.parse(row.deliverables),
      displayOrder: row.display_order,
      coverImage: coverUrl,
      assets,
    })
  }
  return projects
}

function driveFile(db, id) {
  return db.prepare('SELECT * FROM portfolio_files WHERE id=?').get(id)
}

function serializeAdminFile(row, events) {
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mime_type,
    parentId: row.parent_id,
    folderPath: row.folder_path,
    size: row.size,
    modifiedTime: row.modified_time,
    version: row.drive_version,
    status: row.status,
    discoveredAt: row.discovered_at,
    lastSyncedAt: row.last_synced_at,
    approvedAt: row.approved_at,
    lastModificationRequiringReview: row.last_review_modified_at,
    actionBy: row.action_by,
    actionAt: row.action_at,
    reviewReason: row.review_reason,
    title: row.title,
    category: row.category,
    description: row.description,
    objective: row.objective,
    role: row.role,
    contribution: row.contribution,
    process: row.process,
    deliverables: JSON.parse(row.deliverables),
    coverFileId: row.cover_file_id,
    displayOrder: row.display_order,
    isShortcut: Boolean(row.shortcut_target_id),
    shortcutTargetId: row.shortcut_target_id,
    shortcutTargetMimeType: row.shortcut_target_mime_type,
    previewUrl: `/api/admin/files/${encodeURIComponent(row.id)}/preview`,
    events,
  }
}

function validateText(value, field, max) {
  if (typeof value !== 'string') throw Object.assign(new Error(`${field} must be text.`), { status: 400 })
  const text = value.trim()
  if (text.length > max) throw Object.assign(new Error(`${field} is too long.`), { status: 400 })
  return text
}

function validateProfile(raw, db) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Profile JSON must be an object.')
  const email = typeof raw.email === 'string' ? raw.email.trim() : ''
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Profile email is invalid.')
  const url = (value) => {
    if (!value) return ''
    if (typeof value !== 'string' || value.length > 2048) throw new Error('Profile URLs must be HTTPS links.')
    try { const parsed = new URL(value); return parsed.protocol === 'https:' ? parsed.href : '' }
    catch { return '' }
  }
  const resumeFileId = typeof raw.resume === 'string' ? raw.resume : ''
  if (resumeFileId && !isFileId(resumeFileId)) throw new Error('Resume must reference an inventoried Drive file ID.')
  if (resumeFileId && !driveFile(db, resumeFileId)) throw new Error('Resume must be inside the monitored Drive folder.')
  return JSON.stringify({ email, linkedin: url(raw.linkedin), instagram: url(raw.instagram), resumeFileId })
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((part) => {
    const separator = part.indexOf('=')
    return separator < 0 ? ['', ''] : [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())]
  }).filter(([name]) => name))
}

function setSessionCookie(res, name, token, secure, clear = false) {
  res.setHeader('Set-Cookie', `${name}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : SESSION_TTL_MS / 1000}${clear ? '; Expires=Thu, 01 Jan 1970 00:00:00 GMT' : ''}${secure ? '; Secure' : ''}`)
}

function allowedOrigin(req) {
  const origin = req.get('origin')
  if (!origin) return true
  try {
    const parsed = new URL(origin)
    if (parsed.host === req.get('host')) return true
    if (process.env.NODE_ENV === 'production') return false
    const loopback = new Set(['localhost', '127.0.0.1', '::1'])
    return loopback.has(parsed.hostname) && loopback.has(req.hostname)
  } catch {
    return false
  }
}

async function streamDriveThumbnail(drive, file, res) {
  const auth = drive.context?._options?.auth
  if (!auth?.getRequestHeaders) return false
  try {
    const { data } = await drive.files.get({ fileId: file.delivery_id || file.id, fields: 'thumbnailLink', supportsAllDrives: true })
    if (!data.thumbnailLink) return false
    const url = new URL(data.thumbnailLink)
    if (url.protocol !== 'https:' || !(url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'))) return false
    const response = await fetch(url, { headers: await auth.getRequestHeaders(url.href) })
    const finalUrl = new URL(response.url)
    const contentType = response.headers.get('content-type')?.split(';')[0]
    const size = Number(response.headers.get('content-length'))
    if (!response.ok || finalUrl.protocol !== 'https:' || !(finalUrl.hostname === 'googleusercontent.com' || finalUrl.hostname.endsWith('.googleusercontent.com')) || !/^image\/(jpeg|png|gif|webp)$/.test(contentType || '') || !size || size > 2 * 1024 * 1024 || !response.body) {
      await response.body?.cancel()
      return false
    }
    res.set('Content-Type', contentType)
    res.set('Content-Length', String(size))
    Readable.fromWeb(response.body).on('error', () => { if (!res.destroyed) res.destroy() }).pipe(res)
    return true
  } catch {
    return false
  }
}

export function createApp({ store, drive = null, rootId = '', sync = null, admin = {} }) {
  const { db } = store
  const app = express()
  const sessions = new Map()
  const loginAttempts = new Map()
  const proxySetting = process.env.TRUST_PROXY?.trim()
  const trustProxy = !proxySetting || proxySetting === 'false' ? false : /^\d+$/.test(proxySetting) ? Number(proxySetting) : proxySetting
  app.set('trust proxy', trustProxy)
  const sessionCookie = process.env.NODE_ENV === 'production' ? '__Host-kavya-admin' : 'kavya-admin'
  const secureCookie = process.env.NODE_ENV === 'production'
  const adminConfigured = Boolean(admin.username && admin.password && admin.sessionSecret?.length >= 32)
  app.locals.store = store

  app.disable('x-powered-by')
  app.use(express.json({ limit: '32kb', type: 'application/json' }))
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })

  function getSession(req) {
    if (!adminConfigured) return null
    const token = parseCookies(req.headers.cookie)[sessionCookie]
    const sessionKey = token && createHmac('sha256', admin.sessionSecret).update(token).digest('base64url')
    const session = sessionKey && sessions.get(sessionKey)
    if (!session) return null
    if (session.expiresAt <= Date.now()) { sessions.delete(sessionKey); return null }
    return { sessionKey, ...session }
  }

  function requireAdmin(req, res, next) {
    const session = getSession(req)
    if (!session) return res.status(401).json({ error: 'Administrator login required.' })
    req.adminSession = session
    next()
  }

  function requireCsrf(req, res, next) {
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next()
    if (!allowedOrigin(req)) return res.status(403).json({ error: 'Cross-origin request rejected.' })
    if (!constantTimeEqual(req.get('x-csrf-token') || '', req.adminSession.csrfToken)) return res.status(403).json({ error: 'CSRF validation failed.' })
    next()
  }

  app.get('/api/health', (_req, res) => {
    const state = db.prepare('SELECT configured, synced_at, last_error FROM sync_state WHERE singleton=1').get()
    res.set('Cache-Control', 'no-store').json({ configured: Boolean(state.configured), syncedAt: state.synced_at, error: state.last_error })
  })

  app.get('/api/portfolio', (_req, res) => {
    res.set('Cache-Control', 'no-store')
    const state = db.prepare('SELECT configured, last_error FROM sync_state WHERE singleton=1').get()
    if (!state.configured || state.last_error) return res.json({ projects: [], profile: {} })
    res.json({ projects: projectsFor(db), profile: profileFor(db) })
  })

  app.get('/api/projects/:id', (req, res) => {
    if (!isFileId(req.params.id)) return res.sendStatus(404)
    const state = db.prepare('SELECT configured,last_error FROM sync_state WHERE singleton=1').get()
    const project = state.configured && !state.last_error ? projectsFor(db).find((item) => item.id === req.params.id) : null
    res.set('Cache-Control', 'no-store')
    if (!project) return res.sendStatus(404)
    res.json(project)
  })

  app.post('/api/admin/login', (req, res) => {
    if (!adminConfigured) return res.status(503).json({ error: 'Administrator authentication is not configured.' })
    if (!allowedOrigin(req)) return res.status(403).json({ error: 'Cross-origin request rejected.' })
    const now = Date.now()
    while (loginAttempts.size) {
      const [oldestIp, oldestAttempt] = loginAttempts.entries().next().value
      if (now - oldestAttempt.lastAttempt < LOGIN_ATTEMPT_WINDOW_MS) break
      loginAttempts.delete(oldestIp)
    }
    const ip = req.ip || 'unknown'
    const attempt = loginAttempts.get(ip)
    if (attempt?.blockedUntil > now) return res.status(429).json({ error: 'Too many login attempts. Try again later.' })
    const username = typeof req.body?.username === 'string' ? req.body.username : ''
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    if (!constantTimeEqual(username, admin.username) || !constantTimeEqual(password, admin.password)) {
      const failures = (attempt?.failures || 0) + 1
      if (attempt) loginAttempts.delete(ip)
      else if (loginAttempts.size >= MAX_TRACKED_LOGIN_IPS) loginAttempts.delete(loginAttempts.keys().next().value)
      loginAttempts.set(ip, { failures, lastAttempt: now, blockedUntil: failures >= 8 ? now + LOGIN_ATTEMPT_WINDOW_MS : 0 })
      return res.status(401).json({ error: 'Invalid username or password.' })
    }
    loginAttempts.delete(ip)
    const token = randomBytes(32).toString('base64url')
    const csrfToken = randomBytes(32).toString('base64url')
    const sessionKey = createHmac('sha256', admin.sessionSecret).update(token).digest('base64url')
    sessions.set(sessionKey, { username: admin.username, csrfToken, expiresAt: Date.now() + SESSION_TTL_MS })
    setSessionCookie(res, sessionCookie, token, secureCookie)
    res.set('Cache-Control', 'no-store').json({ username: admin.username, csrfToken })
  })

  app.get('/api/admin/session', requireAdmin, (req, res) => {
    res.set('Cache-Control', 'no-store').json({ username: req.adminSession.username, csrfToken: req.adminSession.csrfToken })
  })

  app.post('/api/admin/logout', requireAdmin, requireCsrf, (req, res) => {
    sessions.delete(req.adminSession.sessionKey)
    setSessionCookie(res, sessionCookie, '', secureCookie, true)
    res.sendStatus(204)
  })

  app.use('/api/admin', requireAdmin, requireCsrf)

  app.get('/api/admin/status', (_req, res) => {
    const syncState = db.prepare('SELECT configured, synced_at, last_error FROM sync_state WHERE singleton=1').get()
    const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS count FROM portfolio_files GROUP BY status').all().map((row) => [row.status, row.count]))
    const runs = db.prepare('SELECT started_at AS startedAt, completed_at AS completedAt, status, discovered_count AS discoveredCount, error FROM sync_runs ORDER BY id DESC LIMIT 10').all()
    res.set('Cache-Control', 'no-store').json({ sync: { configured: Boolean(syncState.configured), syncedAt: syncState.synced_at, error: syncState.last_error }, counts, runs })
  })

  app.get('/api/admin/files', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : ''
    if (status && !['pending', 'published', 'rejected', 'unpublished'].includes(status)) return res.status(400).json({ error: 'Invalid status filter.' })
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || 100), 10) || 100))
    const offset = Math.max(0, Number.parseInt(String(req.query.offset || 0), 10) || 0)
    const where = status ? 'WHERE status=?' : ''
    const params = status ? [status] : []
    const files = db.prepare(`SELECT * FROM portfolio_files ${where} ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'published' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END, folder_path, name COLLATE NOCASE LIMIT ? OFFSET ?`)
      .all(...params, limit, offset)
      .map((row) => serializeAdminFile(row, audit(db, row.id, 10)))
    const total = db.prepare(`SELECT COUNT(*) AS count FROM portfolio_files ${where}`).get(...params).count
    res.set('Cache-Control', 'no-store').json({ files, total, limit, offset })
  })

  app.get('/api/admin/cover-options', (_req, res) => {
    const files = db.prepare("SELECT id,name,mime_type,folder_path,shortcut_target_id,shortcut_target_mime_type FROM portfolio_files WHERE status='published' ORDER BY name COLLATE NOCASE LIMIT 1000")
      .all().filter((file) => IMAGE_TYPES.has(publicMime(effectiveFile(db, file))))
      .map(({ id, name, folder_path }) => ({ id, name, folderPath: folder_path }))
    res.set('Cache-Control', 'no-store').json({ files })
  })

  app.get('/api/admin/files/:id', (req, res) => {
    if (!isFileId(req.params.id)) return res.sendStatus(404)
    const row = driveFile(db, req.params.id)
    if (!row) return res.sendStatus(404)
    res.set('Cache-Control', 'no-store').json(serializeAdminFile(row, audit(db, row.id, 50)))
  })

  app.patch('/api/admin/files/:id', (req, res) => {
    if (!isFileId(req.params.id)) return res.sendStatus(404)
    const row = driveFile(db, req.params.id)
    if (!row) return res.sendStatus(404)
    const input = req.body
    if (!input || typeof input !== 'object' || Array.isArray(input)) return res.status(400).json({ error: 'Expected a JSON object.' })
    try {
      const fields = {
        title: validateText(input.title, 'Title', 160),
        category: validateText(input.category, 'Category', 80),
        description: validateText(input.description, 'Description', 4000),
        objective: validateText(input.objective, 'Objective', 2000),
        role: validateText(input.role, 'Role', 1000),
        contribution: validateText(input.contribution, 'Contribution', 2000),
        process: validateText(input.process, 'Process', 3000),
      }
      if (!profileFile(row) && fields.category && !WORK_CATEGORIES.has(fields.category)) throw Object.assign(new Error('Choose a category from the approved work categories.'), { status: 400 })
      if (!Array.isArray(input.deliverables) || input.deliverables.length > 20) throw Object.assign(new Error('Deliverables must be a list of up to 20 items.'), { status: 400 })
      fields.deliverables = JSON.stringify(input.deliverables.map((item) => validateText(item, 'Deliverable', 240)).filter(Boolean))
      fields.display_order = Number(input.displayOrder)
      if (!Number.isSafeInteger(fields.display_order) || fields.display_order < 0 || fields.display_order > 10000) throw Object.assign(new Error('Display order must be an integer from 0 to 10000.'), { status: 400 })
      const coverId = input.coverFileId == null || input.coverFileId === '' ? null : input.coverFileId
      if (coverId && (!isFileId(coverId) || !driveFile(db, coverId))) throw Object.assign(new Error('Cover image must be in the monitored Drive inventory.'), { status: 400 })
      if (coverId) {
        const cover = driveFile(db, coverId)
        if (!IMAGE_TYPES.has(publicMime(cover))) throw Object.assign(new Error('Cover image must be a supported raster image.'), { status: 400 })
      }
      fields.cover_file_id = coverId
      const changed = Object.entries(fields).some(([key, value]) => String(row[key]) !== String(value))
      if (changed) {
        const status = row.status === 'published' ? 'pending' : row.status
        const reason = row.status === 'published' ? 'Published display details changed; approve them again.' : row.review_reason
        db.prepare(`UPDATE portfolio_files SET title=?,category=?,description=?,objective=?,role=?,contribution=?,process=?,deliverables=?,display_order=?,cover_file_id=?,
          status=?,approved_at=?,review_reason=?,profile_json=CASE WHEN status='published' THEN NULL ELSE profile_json END,
          action_by=?,action_at=? WHERE id=?`)
          .run(fields.title, fields.category, fields.description, fields.objective, fields.role, fields.contribution, fields.process, fields.deliverables,
            fields.display_order, fields.cover_file_id, status, status === 'pending' && row.status === 'published' ? null : row.approved_at,
            reason, req.adminSession.username, new Date().toISOString(), row.id)
        addEvent(db, { fileId: row.id, action: 'metadata_updated', fromStatus: row.status, toStatus: status, admin: req.adminSession.username, reason })
      }
      res.json(serializeAdminFile(driveFile(db, row.id), audit(db, row.id, 50)))
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message || 'Invalid file metadata.' })
    }
  })

  app.post('/api/admin/files/:id/approve', async (req, res) => {
    if (!isFileId(req.params.id)) return res.sendStatus(404)
    const row = driveFile(db, req.params.id)
    if (!row) return res.sendStatus(404)
    if (row.status !== 'pending') return res.status(409).json({ error: 'Only pending files can be approved. Submit the item for review first.' })
    const effective = effectiveFile(db, row, false)
    if (row.shortcut_target_id && !publicFile(db, row.shortcut_target_id)) return res.status(400).json({ error: 'Approve the inventoried shortcut target before approving this shortcut.' })
    const mime = effective && publicMime(effective)
    const isProfile = profileFile(row)
    if (!isProfile && !publicTypeAllowed(mime)) return res.status(415).json({ error: 'This file type cannot be published.' })
    if (!isProfile && (!Number.isSafeInteger(effective?.size) || effective.size > publicSizeLimit(mime))) return res.status(413).json({ error: 'This file must have a known size within the delivery limit.' })
    if (!isProfile && (!row.title.trim() || !row.category.trim())) return res.status(400).json({ error: 'Set a display title and manually assign a category before approval.' })
    if (row.cover_file_id && row.cover_file_id !== row.id) {
      const cover = publicFile(db, row.cover_file_id)
      if (!cover || !IMAGE_TYPES.has(publicMime(effectiveFile(db, cover)))) return res.status(400).json({ error: 'Approve the selected cover image before approving this item.' })
    }
    let approvedProfile = null
    if (isProfile) {
      if (!drive) return res.status(503).json({ error: 'Drive is not configured.' })
      if (!Number.isSafeInteger(row.size) || row.size > MAX_PROFILE_BYTES) return res.status(413).json({ error: 'Profile metadata file must have a known size of 64 KB or smaller.' })
      try {
        const { data } = await drive.files.get({ fileId: row.id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })
        const raw = typeof data === 'object' && data !== null ? data : JSON.parse(String(data))
        approvedProfile = validateProfile(raw, db)
      } catch (error) {
        return res.status(400).json({ error: error.message || 'Profile metadata could not be validated.' })
      }
    }
    const previous = row.status
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(`UPDATE portfolio_files SET status='published',approved_at=?,last_review_modified_at=NULL,review_reason=NULL,profile_json=?,action_by=?,action_at=? WHERE id=?`)
        .run(new Date().toISOString(), approvedProfile, req.adminSession.username, new Date().toISOString(), row.id)
      addEvent(db, { fileId: row.id, action: 'approved', fromStatus: previous, toStatus: 'published', admin: req.adminSession.username })
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
    res.json(serializeAdminFile(driveFile(db, row.id), audit(db, row.id, 50)))
  })

  for (const [action, status] of [['reject', 'rejected'], ['unpublish', 'unpublished'], ['resubmit', 'pending']]) {
    app.post(`/api/admin/files/:id/${action}`, (req, res) => {
      if (!isFileId(req.params.id)) return res.sendStatus(404)
      const row = driveFile(db, req.params.id)
      if (!row) return res.sendStatus(404)
      if (action === 'reject' && row.status !== 'pending') return res.status(409).json({ error: 'Only pending files can be rejected.' })
      if (action === 'resubmit' && !['rejected', 'unpublished'].includes(row.status)) return res.status(409).json({ error: 'Only rejected or unpublished files can be resubmitted.' })
      if (action === 'unpublish' && row.status !== 'published') return res.status(409).json({ error: 'Only published files can be unpublished.' })
      const reason = req.body?.reason == null ? null : validateText(req.body.reason, 'Reason', 1000)
      db.prepare('UPDATE portfolio_files SET status=?,approved_at=NULL,review_reason=?,action_by=?,action_at=?,profile_json=CASE WHEN ? THEN NULL ELSE profile_json END WHERE id=?')
        .run(status, reason, req.adminSession.username, new Date().toISOString(), action === 'unpublish' ? 1 : 0, row.id)
      addEvent(db, { fileId: row.id, action, fromStatus: row.status, toStatus: status, admin: req.adminSession.username, reason })
      res.json(serializeAdminFile(driveFile(db, row.id), audit(db, row.id, 50)))
    })
  }

  app.post('/api/admin/sync', async (_req, res) => {
    if (!sync || !drive || !rootId) return res.status(503).json({ error: 'Drive synchronization is not configured.' })
    try { res.json(await sync()) }
    catch { res.status(502).json({ error: 'Drive synchronization failed. Existing approval states were preserved.' }) }
  })

  app.get('/api/admin/files/:id/preview', async (req, res) => {
    if (!isFileId(req.params.id)) return res.sendStatus(404)
    const row = driveFile(db, req.params.id)
    if (!row || !drive) return res.sendStatus(404)
    const file = effectiveFile(db, row, false) || row
    const mime = publicMime(file)
    const previewable = publicTypeAllowed(mime) || mime === PROFILE_TYPE || mime.startsWith('text/')
    if (!previewable) return res.status(415).send('Preview unavailable for this file type.')
    const previewLimit = mime === PROFILE_TYPE ? MAX_PROFILE_BYTES : mime.startsWith('text/') ? MAX_TEXT_PREVIEW_BYTES : publicSizeLimit(mime)
    if (!Number.isSafeInteger(file.size) || file.size > previewLimit) return res.status(413).send('File must have a known size within the preview limit.')
    const download = req.query.download === '1' || (!IMAGE_TYPES.has(mime) && !VIDEO_TYPES.has(mime) && mime !== 'application/pdf' && mime !== GOOGLE_DOC && mime !== PROFILE_TYPE && !mime.startsWith('text/'))
    await streamAsset(drive, file, req, res, { privatePreview: true, download })
  })

  app.get('/api/assets/:id', async (req, res) => {
    if (!isFileId(req.params.id)) return res.sendStatus(404)
    const state = db.prepare('SELECT configured,last_error FROM sync_state WHERE singleton=1').get()
    if (!state.configured || state.last_error) return res.sendStatus(404)
    const row = publicFile(db, req.params.id)
    const file = effectiveFile(db, row)
    const mime = file && publicMime(file)
    if (!file || !drive || !publicTypeAllowed(mime) || !Number.isSafeInteger(file.size) || file.size > publicSizeLimit(mime)) {
      return res.sendStatus(404)
    }
    await streamAsset(drive, file, req, res, { download: mime === DOCX_TYPE })
  })

  return app
}

async function streamAsset(drive, file, req, res, { privatePreview = false, download = false } = {}) {
  const mime = publicMime(file)
  const isGoogleDoc = mime === GOOGLE_DOC
  const contentType = isGoogleDoc ? 'application/pdf' : mime
  const originalName = file.name.replace(/[\r\n"\\]/g, '_')
  const filename = isGoogleDoc ? `${originalName.replace(/\.[^.]+$/, '')}.pdf` : originalName
  const disposition = download ? 'attachment' : 'inline'
  res.set('Cache-Control', privatePreview ? 'private, no-store' : 'no-store')
  res.set('Content-Type', contentType)
  res.set('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(filename)}`)
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'")
  if (!isGoogleDoc && VIDEO_TYPES.has(mime)) res.set('Accept-Ranges', 'bytes')

  const range = req.get('range')
  const requestedRange = range ? byteRange(range, file.size) : null
  if (range && !requestedRange) {
    res.set('Content-Range', `bytes */${file.size}`)
    return res.status(416).end()
  }
  try {
    if (!range && IMAGE_TYPES.has(mime) && await streamDriveThumbnail(drive, file, res)) return
    let response
    if (isGoogleDoc) {
      response = await drive.files.export({ fileId: file.delivery_id || file.id, mimeType: 'application/pdf' }, { responseType: 'stream' })
    } else {
      response = await drive.files.get({ fileId: file.delivery_id || file.id, alt: 'media', supportsAllDrives: true }, {
        responseType: 'stream',
        ...(range ? { headers: { Range: range } } : {}),
      })
    }
    if (range && response.status !== 206) {
      response.data.destroy()
      return res.status(502).send('Drive did not honor the requested byte range.')
    }
    const upstreamHeaders = response.headers || {}
    if (range && response.status === 206) res.status(206)
    for (const header of ['content-range', 'content-length', 'accept-ranges']) {
      if (upstreamHeaders[header]) res.set(header, upstreamHeaders[header])
    }
    if (range) {
      res.set('Content-Range', `bytes ${requestedRange.start}-${requestedRange.end}/${file.size}`)
      res.set('Content-Length', String(requestedRange.end - requestedRange.start + 1))
    }
    response.data.on('error', () => { if (!res.destroyed) res.destroy() })
    response.data.pipe(res)
  } catch (error) {
    if (privatePreview) return res.status(502).send('Drive preview is unavailable.')
    if (range && error?.response?.status === 416) {
      if (file.size != null) res.set('Content-Range', `bytes */${file.size}`)
      return res.status(416).end()
    }
    if ([403, 404].includes(error?.response?.status)) {
      const previous = file.status
      const reason = 'Drive denied access to a published asset; it was removed from public delivery.'
      const db = req.app.locals.store.db
      db.prepare("UPDATE portfolio_files SET status='unpublished',approved_at=NULL,review_reason=?,action_at=? WHERE id=? AND status='published'")
        .run(reason, new Date().toISOString(), file.id)
      addEvent(db, { fileId: file.id, action: 'asset_became_inaccessible', fromStatus: previous, toStatus: 'unpublished', reason })
      return res.status(404).end()
    }
    if (res.headersSent) return res.destroy()
    res.sendStatus(502)
  }
}

export async function startServer(env = process.env) {
  const store = createStore(env.DATABASE_PATH || './data/portfolio.sqlite')
  const drive = envDriveClient(env)
  const rootId = env.PORTFOLIO_DRIVE_ROOT_ID || ''
  let activeSync
  const doSync = () => {
    if (activeSync) return activeSync
    activeSync = syncDrive(store, drive, rootId).finally(() => { activeSync = null })
    return activeSync
  }
  if (!drive || !rootId) {
    store.db.prepare('UPDATE sync_state SET configured=0,last_error=? WHERE singleton=1').run('Drive is not configured.')
  } else {
    try { await doSync() } catch { /* Keep prior approvals private while the API is unavailable. */ }
  }
  const app = createApp({ store, drive, rootId, sync: doSync, admin: {
    username: env.ADMIN_USERNAME,
    password: env.ADMIN_PASSWORD,
    sessionSecret: env.ADMIN_SESSION_SECRET,
  } })
  app.locals.store = store
  const interval = Math.max(60_000, Number(env.PORTFOLIO_SYNC_MS || 300_000))
  const timer = setInterval(() => { void doSync().catch(() => {}) }, interval)
  timer.unref()
  const port = Number(env.PORT || 3001)
  const host = env.HOST || '127.0.0.1'
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(port, host, () => resolve(listener))
    listener.once('error', reject)
  })
  console.log(`Portfolio API listening on :${port}`)
  return { app, server, store, stop: () => { clearInterval(timer); server.close(); store.close() } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await startServer()
