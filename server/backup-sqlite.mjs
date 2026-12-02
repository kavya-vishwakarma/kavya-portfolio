import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'

const databasePath = resolve(process.env.DATABASE_PATH || './data/portfolio.sqlite')
const backupDirectory = resolve(process.env.SQLITE_BACKUP_DIR || join(dirname(databasePath), 'backups'))
if (!existsSync(databasePath)) throw new Error('SQLite database file does not exist.')
mkdirSync(backupDirectory, { recursive: true, mode: 0o700 })

const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const backupName = `portfolio-${timestamp}-${randomBytes(3).toString('hex')}.sqlite`
const backupPath = join(backupDirectory, backupName)
const database = new DatabaseSync(databasePath)
try {
  database.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`)
} finally {
  database.close()
}

const backup = new DatabaseSync(backupPath, { readOnly: true })
const integrity = backup.prepare('PRAGMA quick_check').get()
backup.close()
if (Object.values(integrity || {})[0] !== 'ok' || !statSync(backupPath).size) {
  rmSync(backupPath, { force: true })
  throw new Error('SQLite backup verification failed.')
}

const backups = readdirSync(backupDirectory)
  .filter((name) => /^portfolio-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f\d]{6}\.sqlite$/.test(name))
  .sort((left, right) => right.localeCompare(left))
for (const oldBackup of backups.slice(7)) rmSync(join(backupDirectory, oldBackup))
console.log(`SQLite backup created: ${backupName}`)
