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
  const from = currentVersion(db)
  const supported = Math.max(0, ...all.map((migration) => migration.version))
  if (from > supported) throw new NewerSchemaError(from, supported)

  const pending = pendingMigrations(db, all)
  if (pending.length === 0) return { from, to: from }
  assertSynchronous(pending)

  await hooks.beforeMigrate?.({ from, to: supported })
  for (const migration of pending) applyMigration(db, migration)
  return { from, to: supported }
}

function assertSynchronous(migrations: Migration[]): void {
  const refused = migrations.find((migration) => isAsyncFunction(migration.up))
  if (refused) {
    throw new TypeError(`Migration ${refused.version} (${refused.name}) must be synchronous`)
  }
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
