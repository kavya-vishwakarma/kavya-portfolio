import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './index.mjs'
import { scanDrive, syncDrive } from './drive-sync.mjs'
import { createStore, reconcileInventory } from './store.mjs'

const pdf = (id, options = {}) => ({
  id, name: `${id}.pdf`, mimeType: 'application/pdf', parentId: 'work', folderPath: 'Work', size: 3,
  modifiedTime: options.modifiedTime || '2026-01-01T00:00:00.000Z', version: options.version || '1',
})

test('new inventory is pending, changed published files return to pending, and removed files unpublish', () => {
  const store = createStore(':memory:')
  reconcileInventory(store.db, [pdf('file_1')])
  assert.equal(store.db.prepare('SELECT status FROM portfolio_files WHERE id=?').get('file_1').status, 'pending')
  store.db.prepare("UPDATE portfolio_files SET status='published',approved_at='2026-01-01' WHERE id='file_1'").run()

  reconcileInventory(store.db, [pdf('file_1', { version: '2', modifiedTime: '2026-02-01T00:00:00.000Z' })])
  const changed = store.db.prepare('SELECT status,last_review_modified_at FROM portfolio_files WHERE id=?').get('file_1')
  assert.equal(changed.status, 'pending')
  assert.equal(changed.last_review_modified_at, '2026-02-01T00:00:00.000Z')

  store.db.prepare("UPDATE portfolio_files SET status='published' WHERE id='file_1'").run()
  reconcileInventory(store.db, [])
  assert.equal(store.db.prepare('SELECT status FROM portfolio_files WHERE id=?').get('file_1').status, 'unpublished')
  store.close()
})

test('full Drive scan paginates recursively without downloading file content', async () => {
  const calls = []
  const drive = { files: {
    get: async () => ({ data: { id: 'root', name: 'KAVYA', mimeType: 'application/vnd.google-apps.folder' } }),
    list: async ({ q, pageToken }) => {
      calls.push({ q, pageToken })
      if (q.includes("'root'")) return pageToken
        ? { data: { files: [{ id: 'second', name: 'resume.pdf', mimeType: 'application/pdf', parents: ['root'], size: '9' }] } }
        : { data: { nextPageToken: 'next', files: [{ id: 'work', name: 'Work', mimeType: 'application/vnd.google-apps.folder' }] } }
      if (q.includes("'work'")) return { data: { files: [{ id: 'first', name: 'clip.mp4', mimeType: 'video/mp4', parents: ['work'], size: '12', version: '3' }] } }
      throw new Error('Unexpected folder query')
    },
  } }
  const { files } = await scanDrive(drive, 'root')
  assert.deepEqual(files.map((file) => file.id), ['first', 'second'])
  assert.equal(files[0].folderPath, 'Work')
  assert.equal(calls.length, 3)
  assert.equal(calls.find((call) => call.q.includes("'root'") && call.pageToken)?.pageToken, 'next')
})

test('Changes API cursor skips unchanged scans and changed inventory stays pending', async () => {
  const store = createStore(':memory:')
  let listings = 0
  let changeCalls = 0
  const drive = {
    files: {
      get: async () => ({ data: { id: 'root', name: 'KAVYA', mimeType: 'application/vnd.google-apps.folder', driveId: 'shared-drive' } }),
      list: async () => {
        listings += 1
        return { data: { files: listings === 1 ? [
          { id: 'first', name: 'first.pdf', mimeType: 'application/pdf', parents: ['root'], size: '3', version: '1' },
        ] : [
          { id: 'first', name: 'first.pdf', mimeType: 'application/pdf', parents: ['root'], size: '3', version: '1' },
          { id: 'second', name: 'second.pdf', mimeType: 'application/pdf', parents: ['root'], size: '4', version: '1' },
        ] } }
      },
    },
    changes: {
      getStartPageToken: async (params) => {
        assert.equal(params.driveId, 'shared-drive')
        return { data: { startPageToken: 'token-0' } }
      },
      list: async (params) => {
        changeCalls += 1
        assert.equal(params.supportsAllDrives, true)
        if (params.pageToken === 'token-0') return { data: { newStartPageToken: 'token-1', changes: [] } }
        return { data: { newStartPageToken: 'token-2', changes: [{ fileId: 'second' }] } }
      },
    },
  }

  assert.deepEqual(await syncDrive(store, drive, 'root'), { configured: true, count: 1 })
  assert.equal(store.db.prepare('SELECT drive_page_token FROM sync_state').get().drive_page_token, 'token-0')
  await syncDrive(store, drive, 'root')
  assert.equal(listings, 1)
  assert.equal(store.db.prepare('SELECT drive_page_token FROM sync_state').get().drive_page_token, 'token-1')
  await syncDrive(store, drive, 'root')
  assert.equal(listings, 2)
  assert.equal(store.db.prepare("SELECT status FROM portfolio_files WHERE id='second'").get().status, 'pending')
  assert.equal(changeCalls, 2)
  store.close()
})

test('failed synchronization preserves approval state but makes public assets unavailable', async (t) => {
  const store = createStore(':memory:')
  reconcileInventory(store.db, [pdf('file_1')])
  store.db.prepare("UPDATE portfolio_files SET status='published',approved_at='2026-01-01' WHERE id='file_1'").run()
  const drive = { files: {
    get: async () => ({ data: { id: 'root', mimeType: 'application/vnd.google-apps.folder' } }),
    list: async () => { throw new Error('temporary API failure') },
  } }
  await assert.rejects(syncDrive(store, drive, 'root'))
  assert.equal(store.db.prepare('SELECT status FROM portfolio_files WHERE id=?').get('file_1').status, 'published')
  assert.match(store.db.prepare('SELECT last_error FROM sync_state').get().last_error, /Existing approvals were preserved/)
  const app = createApp({ store, drive, rootId: 'root' })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); store.close() })
  const base = `http://127.0.0.1:${server.address().port}`
  assert.equal((await fetch(`${base}/api/assets/file_1`)).status, 404)
  assert.deepEqual((await (await fetch(`${base}/api/portfolio`)).json()).projects, [])
})

test('approval survives restart in SQLite', () => {
  const directory = mkdtempSync(join(tmpdir(), 'kavya-drive-'))
  const path = join(directory, 'portfolio.sqlite')
  const first = createStore(path)
  reconcileInventory(first.db, [pdf('file_1')])
  first.db.prepare("UPDATE portfolio_files SET status='published',approved_at='2026-01-01' WHERE id='file_1'").run()
  first.close()
  const second = createStore(path)
  assert.equal(second.db.prepare('SELECT status FROM portfolio_files WHERE id=?').get('file_1').status, 'published')
  second.close()
  rmSync(directory, { recursive: true, force: true })
})

test('existing SQLite databases gain persisted Changes API cursor fields', () => {
  const directory = mkdtempSync(join(tmpdir(), 'kavya-drive-migrate-'))
  const path = join(directory, 'portfolio.sqlite')
  const legacy = new DatabaseSync(path)
  legacy.exec(`CREATE TABLE sync_state (singleton INTEGER PRIMARY KEY, configured INTEGER NOT NULL DEFAULT 0, synced_at TEXT, last_error TEXT);
    INSERT INTO sync_state(singleton,configured,synced_at) VALUES (1,1,'2026-01-01T00:00:00.000Z');`)
  legacy.close()
  const store = createStore(path)
  const columns = store.db.prepare('PRAGMA table_info(sync_state)').all().map((column) => column.name)
  assert.ok(columns.includes('drive_root_id') && columns.includes('drive_id') && columns.includes('drive_page_token'))
  assert.equal(store.db.prepare('SELECT configured FROM sync_state').get().configured, 1)
  store.close()
  rmSync(directory, { recursive: true, force: true })
})

test('admin-only approval controls publishing and asset access', async (t) => {
  const store = createStore(':memory:')
  reconcileInventory(store.db, [pdf('file_1'), pdf('rejected_1'), {
    id: 'video_1', name: 'clip.mp4', mimeType: 'video/mp4', parentId: 'work', folderPath: 'Work', size: 10,
    modifiedTime: '2026-01-01T00:00:00.000Z', version: '1',
  }, {
    id: 'image_1', name: 'cover.jpg', mimeType: 'image/jpeg', parentId: 'work', folderPath: 'Work', size: 10,
    modifiedTime: '2026-01-01T00:00:00.000Z', version: '1',
  }, {
    id: 'profile_1', name: 'profile.json', mimeType: 'application/json', parentId: 'root', folderPath: '', size: 50,
    modifiedTime: '2026-01-01T00:00:00.000Z', version: '1',
  }])
  store.db.prepare('UPDATE sync_state SET configured=1,last_error=NULL').run()
  const drive = { files: {
    get: async (params, options) => params.fields === 'thumbnailLink'
      ? { data: { thumbnailLink: 'https://lh3.googleusercontent.com/thumbnail' } }
      : params.alt === 'media' && options?.responseType === 'json'
        ? { data: { email: 'public@example.com', resume: 'file_1' } }
      : options?.headers?.Range
      ? { data: Readable.from([Buffer.from('0123')]), status: 206, headers: { 'content-range': 'bytes 0-3/10', 'content-length': '4' } }
      : { data: Readable.from([Buffer.from('pdf')]), status: 200, headers: {} },
    export: async () => ({ data: Readable.from([Buffer.from('pdf')]), status: 200, headers: {} }),
  }, context: { _options: { auth: { getRequestHeaders: async () => ({ Authorization: 'Bearer test' }) } } } }
  const app = createApp({ store, drive, rootId: 'root', admin: {
    username: 'editor', password: 'this-is-a-long-test-password', sessionSecret: 's'.repeat(40),
  } })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); store.close() })
  const base = `http://127.0.0.1:${server.address().port}`

  assert.equal((await fetch(`${base}/api/admin/files`)).status, 401)
  assert.equal((await fetch(`${base}/api/admin/status`)).status, 401)
  assert.equal((await fetch(`${base}/api/admin/files/file_1/approve`, { method: 'POST' })).status, 401)
  assert.equal((await fetch(`${base}/api/assets/file_1`)).status, 404)
  assert.equal((await fetch(`${base}/api/assets/video_1`, { headers: { Range: 'bytes=0-3' } })).status, 404)
  assert.deepEqual((await (await fetch(`${base}/api/portfolio`)).json()).projects, [])

  const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'editor', password: 'this-is-a-long-test-password' }) })
  assert.equal(login.status, 200)
  const { csrfToken } = await login.json()
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const headers = { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://lh3.googleusercontent.com/thumbnail') {
      assert.equal(init.headers.Authorization, 'Bearer test')
      const response = new Response(Buffer.from('thumbnail'), { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '9' } })
      Object.defineProperty(response, 'url', { value: String(url) })
      return response
    }
    return realFetch(url, init)
  }
  try {
    const preview = await fetch(`${base}/api/admin/files/image_1/preview`, { headers: { Cookie: cookie } })
    assert.equal(preview.headers.get('content-type'), 'image/jpeg')
    assert.equal(await preview.text(), 'thumbnail')
  } finally { globalThis.fetch = realFetch }
  assert.equal((await fetch(`${base}/api/admin/files/profile_1/approve`, { method: 'POST', headers, body: '{}' })).status, 200)
  let profile = (await (await fetch(`${base}/api/portfolio`)).json()).profile
  assert.equal(profile.email, 'public@example.com')
  assert.equal(profile.resume, '')
  assert.equal((await fetch(`${base}/api/admin/files/file_1/reject`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' })).status, 403)
  const loopbackLogin = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'editor', password: 'this-is-a-long-test-password' }) })
  assert.equal(loopbackLogin.status, 200)
  const rejectedOrigin = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { Origin: 'https://untrusted.example', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'editor', password: 'this-is-a-long-test-password' }) })
  assert.equal(rejectedOrigin.status, 403)
  assert.equal((await fetch(`${base}/api/admin/files/rejected_1/reject`, { method: 'POST', headers, body: '{}' })).status, 200)
  assert.equal((await fetch(`${base}/api/assets/rejected_1`)).status, 404)
  assert.equal((await fetch(`${base}/api/admin/files/rejected_1/resubmit`, { method: 'POST', headers, body: '{}' })).status, 200)
  assert.equal((await fetch(`${base}/api/assets/rejected_1`)).status, 404)
  assert.equal((await fetch(`${base}/api/admin/files/rejected_1/reject`, { method: 'POST', headers, body: '{}' })).status, 200)
  const unsupportedCategory = await fetch(`${base}/api/admin/files/file_1`, { method: 'PATCH', headers, body: JSON.stringify({
    title: 'Approved sample', category: 'Research Writing', description: '', objective: '', role: '', contribution: '', process: '', deliverables: [], coverFileId: null, displayOrder: 1,
  }) })
  assert.equal(unsupportedCategory.status, 400)
  const patch = await fetch(`${base}/api/admin/files/file_1`, { method: 'PATCH', headers, body: JSON.stringify({
    title: 'Approved sample', category: 'Writing', description: 'Reviewed copy', objective: '', role: '', contribution: '', process: '', deliverables: [], coverFileId: null, displayOrder: 1,
  }) })
  assert.equal(patch.status, 200)
  const approve = await fetch(`${base}/api/admin/files/file_1/approve`, { method: 'POST', headers, body: '{}' })
  assert.equal(approve.status, 200)
  const published = await (await fetch(`${base}/api/portfolio`)).json()
  assert.equal(published.projects[0].title, 'Approved sample')
  assert.equal(published.profile.resume, '/api/assets/file_1')

  const asset = await fetch(`${base}/api/assets/file_1`)
  assert.equal(asset.status, 200)
  assert.equal(await asset.text(), 'pdf')

  const videoPatch = await fetch(`${base}/api/admin/files/video_1`, { method: 'PATCH', headers, body: JSON.stringify({
    title: 'Approved clip', category: 'Video work', description: '', objective: '', role: '', contribution: '', process: '', deliverables: [], coverFileId: null, displayOrder: 2,
  }) })
  assert.equal(videoPatch.status, 200)
  assert.equal((await fetch(`${base}/api/admin/files/video_1/approve`, { method: 'POST', headers, body: '{}' })).status, 200)
  const ranged = await fetch(`${base}/api/assets/video_1`, { headers: { Range: 'bytes=0-3' } })
  assert.equal(ranged.status, 206)
  assert.equal(ranged.headers.get('content-range'), 'bytes 0-3/10')
  assert.equal(await ranged.text(), '0123')
  assert.equal((await fetch(`${base}/api/assets/video_1`, { headers: { Range: 'bytes=-' } })).status, 416)

  const unpublish = await fetch(`${base}/api/admin/files/file_1/unpublish`, { method: 'POST', headers, body: '{}' })
  assert.equal(unpublish.status, 200)
  assert.equal((await fetch(`${base}/api/admin/files/video_1/unpublish`, { method: 'POST', headers, body: '{}' })).status, 200)
  assert.deepEqual((await (await fetch(`${base}/api/portfolio`)).json()).projects, [])
  assert.equal((await fetch(`${base}/api/assets/file_1`)).status, 404)
})

test('admin login throttling is per client behind a trusted local proxy', async (t) => {
  const store = createStore(':memory:')
  const password = 'this-is-a-long-test-password'
  const app = createApp({ store, admin: { username: 'editor', password, sessionSecret: 's'.repeat(40) } })
  app.set('trust proxy', 'loopback')
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); store.close() })
  const url = `http://127.0.0.1:${server.address().port}/api/admin/login`
  const attempt = (ip, loginPassword) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({ username: 'editor', password: loginPassword }),
  })

  for (let index = 0; index < 8; index += 1) assert.equal((await attempt('203.0.113.10', 'wrong')).status, 401)
  assert.equal((await attempt('203.0.113.10', 'wrong')).status, 429)
  assert.equal((await attempt('203.0.113.11', password)).status, 200)
})
