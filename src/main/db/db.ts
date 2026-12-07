import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'

export type SqlParam = string | number | bigint | null | Uint8Array

export interface Db {
  readonly file: string
  exec(sql: string): void
  run(sql: string, ...p: SqlParam[]): { changes: number; lastInsertRowid: number | bigint }
  get<T>(sql: string, ...p: SqlParam[]): T | undefined
  all<T>(sql: string, ...p: SqlParam[]): T[]
  transaction<T>(fn: () => T): T
  backupTo(file: string): Promise<void>
  close(): void
}

export class DatabaseOpenError extends Error {
  constructor(file: string, cause: unknown) {
    super(`Cannot open the database at ${file}`, { cause })
    this.name = 'DatabaseOpenError'
  }
}

const BUSY_TIMEOUT_MS = 5000
const SQLITE_READONLY_ROLLBACK = 776
const ASYNC_TRANSACTION_MESSAGE = 'A transaction function must be synchronous'
const ASYNC_FUNCTION_TAGS = ['[object AsyncFunction]', '[object AsyncGeneratorFunction]']

export function openDatabase(file: string): Db {
  try {
    mkdirSync(dirname(file), { recursive: true })
    return createDb(file, connect(file))
  } catch (cause) {
    throw new DatabaseOpenError(file, cause)
  }
}

function connect(file: string): DatabaseSync {
  const guard = openGuard(file)
  try {
    const connection = new DatabaseSync(file)
    try {
      connection.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
      assertHealthy(connection)
      connection.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
      return connection
    } catch (error) {
      connection.close()
      throw error
    }
  } finally {
    guard?.close()
  }
}

function openGuard(file: string): DatabaseSync | null {
  if (!existsSync(file)) return null
  const guard = new DatabaseSync(file, { readOnly: true, timeout: BUSY_TIMEOUT_MS })
  try {
    guard.prepare('SELECT count(*) FROM sqlite_schema').get()
    return guard
  } catch (error) {
    guard.close()
    if ((error as { errcode?: number }).errcode === SQLITE_READONLY_ROLLBACK) return null
    throw error
  }
}

function assertHealthy(connection: DatabaseSync): void {
  const report = connection
    .prepare('PRAGMA quick_check')
    .all()
    .map((row) => row.quick_check)
    .join('; ')
  if (report !== 'ok') throw new Error(`quick_check failed: ${report}`)
}

function createDb(file: string, connection: DatabaseSync): Db {
  let depth = 0

  function assertNotAborted(): void {
    if (depth > 0 && !connection.isTransaction) {
      throw new Error('The transaction was aborted by SQLite')
    }
  }

  function prepare(sql: string) {
    assertNotAborted()
    return connection.prepare(sql)
  }

  return {
    file,
    exec(sql) {
      assertNotAborted()
      connection.exec(sql)
    },
    run(sql, ...p) {
      const { changes, lastInsertRowid } = prepare(sql).run(...p)
      return { changes: Number(changes), lastInsertRowid }
    },
    get<T>(sql: string, ...p: SqlParam[]) {
      return prepare(sql).get(...p) as T | undefined
    },
    all<T>(sql: string, ...p: SqlParam[]) {
      return prepare(sql).all(...p) as T[]
    },
    transaction<T>(fn: () => T) {
      if (isAsyncFunction(fn)) throw new TypeError(ASYNC_TRANSACTION_MESSAGE)
      assertNotAborted()
      const nested = connection.isTransaction
      const savepoint = `nested_${depth}`
      connection.exec(nested ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE')
      depth += 1
      try {
        const result = fn()
        if (isThenable(result)) {
          if (result instanceof Promise) result.catch(() => undefined)
          throw new TypeError(ASYNC_TRANSACTION_MESSAGE)
        }
        assertNotAborted()
        connection.exec(nested ? `RELEASE ${savepoint}` : 'COMMIT')
        return result
      } catch (error) {
        try {
          if (connection.isTransaction) {
            connection.exec(nested ? `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}` : 'ROLLBACK')
          }
        } catch (rollbackError) {
          console.error('The rollback failed', rollbackError)
        }
        throw error
      } finally {
        depth -= 1
      }
    },
    async backupTo(target) {
      await backup(connection, target)
    },
    close() {
      connection.close()
    }
  }
}

export function isAsyncFunction(fn: Function): boolean {
  return ASYNC_FUNCTION_TAGS.includes(Object.prototype.toString.call(fn))
}

function isThenable(value: unknown): boolean {
  return typeof (value as { then?: unknown } | null | undefined)?.then === 'function'
}
