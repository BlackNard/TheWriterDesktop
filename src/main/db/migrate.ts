import { isAsyncFunction, type Db } from './db'

export interface Migration {
  version: number
  name: string
  up(db: Db): void
}

export class NewerSchemaError extends Error {
  found: number
  supported: number

  constructor(found: number, supported: number) {
    super(`The database uses schema version ${found}, but only versions up to ${supported} are supported`)
    this.name = 'NewerSchemaError'
    this.found = found
    this.supported = supported
  }
}

export function currentVersion(db: Pick<Db, 'get'>): number {
  const table = db.get("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'schema_migrations'")
  if (!table) return 0
  const row = db.get<{ version: number | null }>('SELECT max(version) AS version FROM schema_migrations')
  return row?.version ?? 0
}

export function pendingMigrations(db: Db, all: Migration[]): Migration[] {
  const current = currentVersion(db)
  return all.filter((migration) => migration.version > current).sort((a, b) => a.version - b.version)
}

export async function runMigrations(
  db: Db,
  all: Migration[],
  hooks: { beforeMigrate?(info: { from: number; to: number }): Promise<void> } = {}
): Promise<{ from: number; to: number }> {
  assertConsecutive(all)
  const from = currentVersion(db)
  const supported = Math.max(0, ...all.map((migration) => migration.version))
  if (from > supported) throw new NewerSchemaError(from, supported)

  const pending = pendingMigrations(db, all)
  if (pending.length === 0) return { from, to: from }
  assertSynchronous(pending)

  await hooks.beforeMigrate?.({ from, to: supported })
  applyAll(db, pending)
  return { from, to: supported }
}

function assertSynchronous(migrations: Migration[]): void {
  const refused = migrations.find((migration) => isAsyncFunction(migration.up))
  if (refused) {
    throw new TypeError(`Migration ${refused.version} (${refused.name}) must be synchronous`)
  }
}

function assertConsecutive(migrations: Migration[]): void {
  const versions = migrations.map((migration) => migration.version).sort((a, b) => a - b)
  if (versions.some((version, index) => version !== index + 1)) {
    throw new TypeError(`Migration versions must run 1, 2, 3 without gaps: ${versions.join(', ')}`)
  }
}

function applyAll(db: Db, pending: Migration[]): void {
  db.exec('PRAGMA foreign_keys = OFF')
  try {
    db.transaction(() => {
      for (const migration of pending) applyMigration(db, migration)
      assertLinksIntact(db)
    })
  } finally {
    db.exec('PRAGMA foreign_keys = ON')
  }
}

const MISSING_PARENTS = `
  SELECT DISTINCT link."table" AS name
  FROM sqlite_schema AS child
  JOIN pragma_foreign_key_list(child.name) AS link
  WHERE child.type = 'table'
    AND NOT EXISTS (
      SELECT 1 FROM sqlite_schema AS parent
      WHERE parent.type = 'table' AND lower(parent.name) = lower(link."table")
    )
`

function assertLinksIntact(db: Db): void {
  const missing = db.all<{ name: string }>(MISSING_PARENTS).map((row) => row.name)
  if (missing.length > 0) {
    throw new Error(`The upgrade would leave links to missing tables: ${missing.join(', ')}`)
  }
  const broken = db.all<{ table: string }>('PRAGMA foreign_key_check')
  if (broken.length === 0) return
  const tables = [...new Set(broken.map((row) => row.table))].join(', ')
  throw new Error(`The upgrade would leave broken links in: ${tables}`)
}

function applyMigration(db: Db, migration: Migration): void {
  db.transaction(() => {
    db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)'
    )
    const outcome: unknown = migration.up(db)
    db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      migration.version,
      migration.name,
      new Date().toISOString()
    )
    return outcome
  })
}
