import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase, type Db } from './db'
import { runMigrations } from './migrate'
import { MIGRATIONS } from './migrations'

export async function createTestDatabase(): Promise<{ db: Db; dispose(): void }> {
  const folder = mkdtempSync(join(tmpdir(), 'thewriter-library-'))
  const db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS)
  return {
    db,
    dispose() {
      db.close()
      rmSync(folder, { recursive: true, force: true })
    }
  }
}

export const NON_STRING_IDS: [string, (existing: string) => unknown][] = [
  ['undefined', () => undefined],
  ['null', () => null],
  ['a boolean', () => true],
  ['a number', () => 7],
  ['an object', () => ({ a: 1 })],
  ['a list holding a real id', (existing) => [existing]],
  ['a boxed real id', (existing) => Object(existing)],
  ['an object without a prototype', () => Object.create(null)]
]

export function failInsertsInto(db: Db, table: string, condition = '1'): void {
  db.exec(
    `CREATE TRIGGER fail_${table} BEFORE INSERT ON ${table} WHEN ${condition} BEGIN SELECT RAISE(ABORT, 'forced failure'); END`
  )
}
