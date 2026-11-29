import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase, type Db } from './db'
import {
  currentVersion,
  NewerSchemaError,
  pendingMigrations,
  runMigrations,
  type Migration
} from './migrate'

let folder: string
let file: string
let db: Db
let applied: number[]

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-migrate-'))
  file = join(folder, 'writer.db')
  db = openDatabase(file)
  applied = []
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

function migration(version: number): Migration {
  return {
    version,
    name: `step ${version}`,
    up(target) {
      applied.push(version)
      target.exec(`CREATE TABLE step_${version} (id INTEGER PRIMARY KEY)`)
    }
  }
}

function migrations(): Migration[] {
  return [migration(1), migration(2), migration(3)]
}

function tableNames(): string[] {
  return db
    .all<{ name: string }>("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
    .map((row) => row.name)
}

function recordVersion(version: number): void {
  db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)')
  db.run(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
    version,
    'future',
    new Date().toISOString()
  )
}

describe('currentVersion', () => {
  it('is 0 on an empty database and creates nothing', () => {
    expect(currentVersion(db)).toBe(0)
    expect(tableNames()).toEqual([])
  })

  it('is 0 when the version table is empty', () => {
    db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)')
    expect(currentVersion(db)).toBe(0)
  })
})

describe('pendingMigrations', () => {
  it('lists newer migrations in version order without changing the input', () => {
    recordVersion(1)
    const all = [migration(3), migration(1), migration(2)]
    expect(pendingMigrations(db, all).map((item) => item.version)).toEqual([2, 3])
    expect(all.map((item) => item.version)).toEqual([3, 1, 2])
  })
})

describe('runMigrations', () => {
  it('applies every migration in version order and records it', async () => {
    const result = await runMigrations(db, [migration(2), migration(3), migration(1)])

    expect(result).toEqual({ from: 0, to: 3 })
    expect(applied).toEqual([1, 2, 3])
    expect(currentVersion(db)).toBe(3)
    expect(db.all('SELECT version, name FROM schema_migrations ORDER BY version')).toEqual([
      { version: 1, name: 'step 1' },
      { version: 2, name: 'step 2' },
      { version: 3, name: 'step 3' }
    ])
    for (const row of db.all<{ applied_at: string }>('SELECT applied_at FROM schema_migrations')) {
      expect(new Date(row.applied_at).toISOString()).toBe(row.applied_at)
    }
  })

  it('does nothing when run again', async () => {
    await runMigrations(db, migrations())
    applied = []

    expect(await runMigrations(db, migrations())).toEqual({ from: 3, to: 3 })
    expect(applied).toEqual([])
  })

  it('applies only what is missing', async () => {
    await runMigrations(db, [migration(1)])
    applied = []

    expect(await runMigrations(db, migrations())).toEqual({ from: 1, to: 3 })
    expect(applied).toEqual([2, 3])
  })

  it('undoes every pending migration when one fails', async () => {
    const failing: Migration = {
      version: 2,
      name: 'broken',
      up(target) {
        target.exec('CREATE TABLE half_done (id INTEGER); INSERT INTO step_1 (id) VALUES (1)')
        throw new Error('broken migration')
      }
    }

    await expect(runMigrations(db, [migration(1), failing, migration(3)])).rejects.toThrow('broken migration')

    expect(currentVersion(db)).toBe(0)
    expect(tableNames()).toEqual([])
    expect(applied).toEqual([1])
    expect(await runMigrations(db, migrations())).toEqual({ from: 0, to: 3 })
  })

  it('leaves an empty database empty when the first migration fails', async () => {
    const failing: Migration = {
      version: 1,
      name: 'broken',
      up(target) {
        target.exec('CREATE TABLE half_done (id INTEGER)')
        throw new Error('broken migration')
      }
    }

    await expect(runMigrations(db, [failing])).rejects.toThrow('broken migration')

    expect(tableNames()).toEqual([])
  })

  const writeAroundAwait = async (write: () => void): Promise<void> => {
    write()
    await new Promise((resolve) => setTimeout(resolve, 0))
    write()
  }

  it.each<[string, (write: () => void) => Migration['up']]>([
    [
      'an async function',
      (write) => async () => {
        await writeAroundAwait(write)
      }
    ],
    ['a bound async function', (write) => writeAroundAwait.bind(null, write)],
    [
      'an async generator',
      (write) =>
        async function* () {
          await writeAroundAwait(write)
        }
    ]
  ])('refuses %s as a migration without running it', async (_label, build) => {
    const write = vi.fn(() => db.exec('CREATE TABLE IF NOT EXISTS stray (id INTEGER)'))

    await expect(runMigrations(db, [{ version: 1, name: 'asynchronous', up: build(write) }])).rejects.toThrow(
      TypeError
    )
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(write).not.toHaveBeenCalled()
    expect(currentVersion(db)).toBe(0)
    expect(tableNames()).toEqual([])
  })

  it('applies nothing when any pending migration is async', async () => {
    await runMigrations(db, [migration(1)])
    applied = []
    const up = vi.fn()
    const asynchronous: Migration = {
      version: 3,
      name: 'asynchronous',
      async up() {
        up()
      }
    }
    const beforeMigrate = vi.fn(async () => undefined)

    await expect(
      runMigrations(db, [migration(1), migration(2), asynchronous], { beforeMigrate })
    ).rejects.toThrow('Migration 3 (asynchronous)')

    expect(up).not.toHaveBeenCalled()
    expect(beforeMigrate).not.toHaveBeenCalled()
    expect(applied).toEqual([])
    expect(currentVersion(db)).toBe(1)
    expect(tableNames()).toEqual(['schema_migrations', 'step_1'])
  })

  it.each<[string, () => Promise<void>]>([
    ['resolves', () => Promise.resolve()],
    ['rejects', () => Promise.reject(new Error('late failure'))]
  ])('rolls back a migration that returns a promise which %s', async (_label, outcome) => {
    await runMigrations(db, [migration(1)])
    const promising: Migration = {
      version: 2,
      name: 'promising',
      up(target) {
        target.exec('CREATE TABLE half_done (id INTEGER)')
        return outcome()
      }
    }

    await expect(runMigrations(db, [migration(1), promising])).rejects.toThrow(TypeError)
    await new Promise((resolve) => setImmediate(resolve))

    expect(currentVersion(db)).toBe(1)
    expect(tableNames()).toEqual(['schema_migrations', 'step_1'])
  })

  it('waits for beforeMigrate before writing anything', async () => {
    const tablesDuringHook: string[][] = []
    const beforeMigrate = vi.fn(async () => {
      await new Promise((resolve) => setImmediate(resolve))
      tablesDuringHook.push(tableNames())
      expect(applied).toEqual([])
    })

    await runMigrations(db, migrations(), { beforeMigrate })

    expect(beforeMigrate).toHaveBeenCalledExactlyOnceWith({ from: 0, to: 3 })
    expect(tablesDuringHook).toEqual([[]])
    expect(applied).toEqual([1, 2, 3])
  })

  it('turns link enforcement off while migrating and on again afterwards, even after a failure', async () => {
    const seen: unknown[] = []
    const look: Migration = {
      version: 1,
      name: 'look',
      up(target) {
        seen.push(target.get('PRAGMA foreign_keys'))
      }
    }
    await runMigrations(db, [look])
    expect(seen).toEqual([{ foreign_keys: 0 }])
    expect(db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
    const failing: Migration = {
      version: 2,
      name: 'broken',
      up() {
        throw new Error('broken migration')
      }
    }
    await expect(runMigrations(db, [look, failing])).rejects.toThrow('broken migration')
    expect(db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
  })

  it('does not call beforeMigrate when nothing is pending', async () => {
    await runMigrations(db, migrations())
    const beforeMigrate = vi.fn(async () => undefined)

    await runMigrations(db, migrations(), { beforeMigrate })
    expect(beforeMigrate).not.toHaveBeenCalled()
  })

  it('does nothing without migrations', async () => {
    const beforeMigrate = vi.fn(async () => undefined)

    expect(await runMigrations(db, [], { beforeMigrate })).toEqual({ from: 0, to: 0 })
    expect(beforeMigrate).not.toHaveBeenCalled()
    expect(tableNames()).toEqual([])
  })

  it('runs nothing when beforeMigrate fails', async () => {
    const beforeMigrate = async () => {
      throw new Error('backup failed')
    }

    await expect(runMigrations(db, migrations(), { beforeMigrate })).rejects.toThrow('backup failed')

    expect(applied).toEqual([])
    expect(tableNames()).toEqual([])
  })
})

describe('runMigrations on a newer schema', () => {
  it('throws before running anything', async () => {
    recordVersion(5)
    const beforeMigrate = vi.fn(async () => undefined)

    const error = await runMigrations(db, migrations(), { beforeMigrate }).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(NewerSchemaError)
    expect(error).toMatchObject({ name: 'NewerSchemaError', found: 5, supported: 3 })
    expect(beforeMigrate).not.toHaveBeenCalled()
    expect(applied).toEqual([])
    expect(tableNames()).toEqual(['schema_migrations'])
    expect(currentVersion(db)).toBe(5)
  })

  it('leaves the database file unchanged', async () => {
    recordVersion(5)
    db.close()
    const before = readFileSync(file)
    db = openDatabase(file)

    await expect(runMigrations(db, migrations())).rejects.toThrow(NewerSchemaError)
    db.close()

    expect(readFileSync(file).equals(before)).toBe(true)
    expect(existsSync(`${file}-wal`)).toBe(false)
    db = openDatabase(file)
  })
})
