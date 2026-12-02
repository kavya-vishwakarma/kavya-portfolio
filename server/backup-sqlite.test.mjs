import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { createStore } from './store.mjs'

test('SQLite backup is valid while the live database is open and retains seven snapshots', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'kavya-backup-'))
  const databasePath = join(directory, 'portfolio.sqlite')
  const backupDirectory = join(directory, 'backups')
  const store = createStore(databasePath)
  store.db.exec("CREATE TABLE backup_check (value TEXT); INSERT INTO backup_check VALUES ('saved');")
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }) })

  const script = fileURLToPath(new URL('./backup-sqlite.mjs', import.meta.url))
  mkdirSync(backupDirectory)
  for (let index = 0; index < 8; index += 1) {
    const timestamp = `2000-01-01T00-00-${String(index).padStart(2, '0')}-000Z-000000`
    writeFileSync(join(backupDirectory, `portfolio-${timestamp}.sqlite`), 'old')
  }
  execFileSync(process.execPath, [script], { env: { ...process.env, DATABASE_PATH: databasePath, SQLITE_BACKUP_DIR: backupDirectory } })

  const backups = readdirSync(backupDirectory).filter((name) => name.endsWith('.sqlite'))
  assert.equal(backups.length, 7)
  const snapshot = new DatabaseSync(join(backupDirectory, backups.find((name) => !name.startsWith('portfolio-2000'))), { readOnly: true })
  assert.equal(snapshot.prepare('SELECT value FROM backup_check').get().value, 'saved')
  snapshot.close()
})
