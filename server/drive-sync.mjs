import { finishSync, markInventorySynced, reconcileInventory, recordSyncStart, setUnconfigured } from './store.mjs'

const FOLDER = 'application/vnd.google-apps.folder'
const SHORTCUT = 'application/vnd.google-apps.shortcut'

export async function scanDrive(drive, rootId, rootMetadata = null) {
  const root = rootMetadata || (await drive.files.get({ fileId: rootId, fields: 'id,name,mimeType,driveId', supportsAllDrives: true })).data
  if (root.mimeType !== FOLDER) throw new Error('Configured Drive root is not a folder.')

  const files = new Map()
  async function walk(folderId, folderPath, ancestors) {
    if (ancestors.has(folderId)) throw new Error('Drive folder loop detected.')
    const nextAncestors = new Set(ancestors).add(folderId)
    let pageToken
    do {
      const { data } = await drive.files.list({
        q: `'${folderId}' in parents and trashed = false`,
        fields: 'nextPageToken,files(id,name,mimeType,parents,size,modifiedTime,version,shortcutDetails(targetId,targetMimeType))',
        pageSize: 1000,
        pageToken,
        corpora: 'allDrives',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      })
      for (const file of data.files || []) {
        if (!file.id || !file.name) continue
        if (file.mimeType === FOLDER) {
          await walk(file.id, folderPath ? `${folderPath}/${file.name}` : file.name, nextAncestors)
          continue
        }
        files.set(file.id, {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType || 'application/octet-stream',
          parentId: (file.parents || [folderId])[0],
          folderPath,
          size: file.size,
          modifiedTime: file.modifiedTime,
          version: file.version,
          shortcutTargetId: file.shortcutDetails?.targetId,
          shortcutTargetMimeType: file.shortcutDetails?.targetMimeType,
        })
      }
      pageToken = data.nextPageToken || undefined
    } while (pageToken)
  }
  await walk(rootId, '', new Set())
  return { files: [...files.values()], driveId: root.driveId || null }
}

const changeScope = (driveId) => ({
  ...(driveId ? { driveId } : {}),
  supportsAllDrives: true,
})

async function startPageToken(drive, driveId) {
  if (!drive.changes?.getStartPageToken) return null
  const { data } = await drive.changes.getStartPageToken(changeScope(driveId))
  return data.startPageToken || null
}

async function readChanges(drive, token, driveId) {
  let pageToken = token
  let changed = false
  let nextStartPageToken = null
  do {
    const { data } = await drive.changes.list({
      ...changeScope(driveId),
      pageToken,
      pageSize: 1000,
      includeRemoved: true,
      includeItemsFromAllDrives: true,
      fields: 'nextPageToken,newStartPageToken,changes(fileId,removed)',
    })
    changed ||= Boolean(data.changes?.length)
    pageToken = data.nextPageToken || undefined
    if (!pageToken) nextStartPageToken = data.newStartPageToken || null
  } while (pageToken)
  if (!nextStartPageToken) throw new Error('Drive did not return a new Changes API cursor.')
  return { changed, pageToken: nextStartPageToken }
}

export async function syncDrive(store, drive, rootId) {
  if (!drive || !rootId) {
    setUnconfigured(store.db)
    return { configured: false, count: 0 }
  }
  const runId = recordSyncStart(store.db)
  try {
    const state = store.db.prepare('SELECT drive_root_id,drive_id,drive_page_token FROM sync_state WHERE singleton=1').get()
    const root = (await drive.files.get({ fileId: rootId, fields: 'id,name,mimeType,driveId', supportsAllDrives: true })).data
    if (root.mimeType !== FOLDER) throw new Error('Configured Drive root is not a folder.')
    const driveId = root.driveId || null
    const scopeMatches = state.drive_root_id === rootId && state.drive_id === driveId
    let pageToken = null

    if (scopeMatches && state.drive_page_token && drive.changes?.list) {
      try {
        const changes = await readChanges(drive, state.drive_page_token, driveId)
        pageToken = changes.pageToken
        if (!changes.changed) {
          markInventorySynced(store.db)
          const count = store.db.prepare('SELECT COUNT(*) AS count FROM portfolio_files').get().count
          finishSync(store.db, runId, { configured: true, discoveredCount: count, rootId, driveId, pageToken })
          return { configured: true, count }
        }
      } catch {
        // A full metadata scan below recovers from an unavailable or stale Changes API cursor.
      }
    }

    const startToken = await startPageToken(drive, driveId).catch(() => null)
    const inventory = await scanDrive(drive, rootId, root)
    reconcileInventory(store.db, inventory.files)
    if (!pageToken) pageToken = startToken
    const count = inventory.files.length
    finishSync(store.db, runId, { configured: true, discoveredCount: count, rootId, driveId: inventory.driveId, pageToken })
    return { configured: true, count }
  } catch (error) {
    finishSync(store.db, runId, { configured: true, error: true })
    console.error('Drive sync failed.')
    throw error
  }
}
