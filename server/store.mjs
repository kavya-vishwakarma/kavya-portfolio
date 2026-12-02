import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const now = () => new Date().toISOString()

export function createStore(filename = './data/portfolio.sqlite') {
  const path = filename === ':memory:' ? filename : resolve(filename)
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS portfolio_files (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      parent_id TEXT NOT NULL,
      folder_path TEXT NOT NULL,
      size INTEGER,
      modified_time TEXT,
      drive_version TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','rejected','unpublished')),
      discovered_at TEXT NOT NULL,
      last_synced_at TEXT NOT NULL,
      approved_at TEXT,
      last_review_modified_at TEXT,
      action_by TEXT,
      action_at TEXT,
      review_reason TEXT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      objective TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT '',
      contribution TEXT NOT NULL DEFAULT '',
      process TEXT NOT NULL DEFAULT '',
      deliverables TEXT NOT NULL DEFAULT '[]',
      cover_file_id TEXT,
      display_order INTEGER NOT NULL DEFAULT 999,
      shortcut_target_id TEXT,
      shortcut_target_mime_type TEXT,
      profile_json TEXT
    );
    CREATE INDEX IF NOT EXISTS portfolio_files_status_order ON portfolio_files(status, display_order, name);
    CREATE TABLE IF NOT EXISTS approval_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id TEXT NOT NULL,
      action TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      admin TEXT,
      reason TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS approval_events_file ON approval_events(file_id, id DESC);
    CREATE TABLE IF NOT EXISTS sync_state (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      configured INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT,
      last_error TEXT,
      drive_root_id TEXT,
      drive_id TEXT,
      drive_page_token TEXT
    );
    INSERT OR IGNORE INTO sync_state(singleton) VALUES (1);
    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      status TEXT NOT NULL,
      discovered_count INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );
  `)
  const syncColumns = new Set(db.prepare('PRAGMA table_info(sync_state)').all().map((column) => column.name))
  for (const column of ['drive_root_id', 'drive_id', 'drive_page_token']) {
    if (!syncColumns.has(column)) db.exec(`ALTER TABLE sync_state ADD COLUMN ${column} TEXT`)
  }
  return { db, close: () => db.close() }
}

export function addEvent(db, { fileId, action, fromStatus = null, toStatus = null, admin = null, reason = null }) {
  db.prepare(`INSERT INTO approval_events(file_id, action, from_status, to_status, admin, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(fileId, action, fromStatus, toStatus, admin, reason, now())
}

export function recordSyncStart(db) {
  const startedAt = now()
  const result = db.prepare('INSERT INTO sync_runs(started_at, status) VALUES (?, ?)').run(startedAt, 'running')
  return Number(result.lastInsertRowid)
}

export function finishSync(db, runId, { configured, error = null, discoveredCount = 0, rootId, driveId, pageToken }) {
  const completedAt = now()
  const publicError = error ? 'Drive synchronization failed. Existing approvals were preserved.' : null
  db.prepare('UPDATE sync_runs SET completed_at = ?, status = ?, discovered_count = ?, error = ? WHERE id = ?')
    .run(completedAt, error ? 'failed' : 'complete', discoveredCount, publicError, runId)
  if (error) {
    db.prepare('UPDATE sync_state SET configured = ?, last_error = ? WHERE singleton = 1')
      .run(configured ? 1 : 0, publicError)
  } else {
    db.prepare(`UPDATE sync_state SET configured = ?, synced_at = ?, last_error = NULL,
      drive_root_id = ?, drive_id = ?, drive_page_token = ? WHERE singleton = 1`)
      .run(configured ? 1 : 0, completedAt, rootId ?? null, driveId ?? null, pageToken ?? null)
  }
}

export function setUnconfigured(db) {
  db.prepare('UPDATE sync_state SET configured = 0, last_error = ? WHERE singleton = 1')
    .run('Drive is not configured.')
}

export function reconcileInventory(db, files) {
  const timestamp = now()
  const found = new Set()
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const file of files) {
      found.add(file.id)
      const previous = db.prepare('SELECT * FROM portfolio_files WHERE id = ?').get(file.id)
      const parsedSize = file.size == null ? null : Number(file.size)
      const size = Number.isSafeInteger(parsedSize) && parsedSize >= 0 ? parsedSize : null
      const changed = previous && (
        previous.name !== file.name ||
        previous.mime_type !== file.mimeType ||
        previous.parent_id !== file.parentId ||
        previous.folder_path !== file.folderPath ||
        Number(previous.size ?? -1) !== Number(size ?? -1) ||
        previous.modified_time !== (file.modifiedTime || null) ||
        previous.drive_version !== (file.version || null)
      )

      if (!previous) {
        db.prepare(`INSERT INTO portfolio_files
          (id, name, mime_type, parent_id, folder_path, size, modified_time, drive_version, discovered_at, last_synced_at, title, shortcut_target_id, shortcut_target_mime_type, review_reason)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(file.id, file.name, file.mimeType, file.parentId, file.folderPath, size, file.modifiedTime || null, file.version || null, timestamp, timestamp,
            file.name.replace(/\.[^.]+$/, ''), file.shortcutTargetId || null, file.shortcutTargetMimeType || null,
            file.shortcutTargetId ? 'Shortcut requires manual review.' : null)
        addEvent(db, { fileId: file.id, action: 'discovered', toStatus: 'pending', reason: 'New Drive files always require manual approval.' })
        continue
      }

      const status = changed && previous.status === 'published' ? 'pending' : previous.status
      const reviewReason = changed && previous.status === 'published'
        ? 'The Drive file changed or moved; approve the updated version again.'
        : previous.status === 'unpublished' && changed
          ? 'The file changed after it was unpublished; submit it for review.'
          : previous.review_reason
      db.prepare(`UPDATE portfolio_files SET name=?, mime_type=?, parent_id=?, folder_path=?, size=?, modified_time=?, drive_version=?, last_synced_at=?,
        status=?, approved_at=?, last_review_modified_at=?, review_reason=?, shortcut_target_id=?, shortcut_target_mime_type=? WHERE id=?`)
        .run(file.name, file.mimeType, file.parentId, file.folderPath, size, file.modifiedTime || null, file.version || null, timestamp,
          status, status === 'pending' && changed && previous.status === 'published' ? null : previous.approved_at,
          status === 'pending' && changed && previous.status === 'published' ? (file.modifiedTime || timestamp) : previous.last_review_modified_at,
          reviewReason, file.shortcutTargetId || null, file.shortcutTargetMimeType || null, file.id)
      if (status !== previous.status) addEvent(db, {
        fileId: file.id, action: 'drive_change_requires_review', fromStatus: previous.status, toStatus: status,
        reason: reviewReason,
      })
    }

    for (const previous of db.prepare('SELECT id, status FROM portfolio_files').all()) {
      if (found.has(previous.id) || previous.status === 'unpublished') continue
      const reason = 'File was deleted, moved outside the monitored Drive root, or became inaccessible.'
      db.prepare(`UPDATE portfolio_files SET status='unpublished', approved_at=NULL, last_review_modified_at=?, last_synced_at=?, review_reason=? WHERE id=?`)
        .run(timestamp, timestamp, reason, previous.id)
      addEvent(db, { fileId: previous.id, action: 'drive_file_removed', fromStatus: previous.status, toStatus: 'unpublished', reason })
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function markInventorySynced(db) {
  db.prepare('UPDATE portfolio_files SET last_synced_at=?').run(now())
}

export function audit(db, fileId, limit = 50) {
  return db.prepare('SELECT action, from_status AS fromStatus, to_status AS toStatus, admin, reason, created_at AS createdAt FROM approval_events WHERE file_id=? ORDER BY id DESC LIMIT ?')
    .all(fileId, limit)
}
