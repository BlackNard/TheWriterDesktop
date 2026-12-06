import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listBackups } from './backup'
import { bootstrap } from './bootstrap'
import { openDatabase, type Db } from './db/db'
import { currentVersion, runMigrations, type Migration } from './db/migrate'
import { MIGRATIONS } from './db/migrations'

vi.mock('./backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./backup')>()
  return { ...actual, listBackups: vi.fn(actual.listBackups) }
})

const LATEST = Math.max(...MIGRATIONS.map((migration) => migration.version))
const NEXT = LATEST + 1
const NOW = new Date(2026, 10, 28, 12, 0, 0)
const OLD_TIME = new Date(2020, 0, 1)

const addExtra: Migration = {
  version: NEXT,
  name: 'extra',
  up(db) {
    db.exec('CREATE TABLE extra (id INTEGER PRIMARY KEY)')
  }
}

const breaking: Migration = {
  version: NEXT,
  name: 'breaking',
  up(db) {
    db.exec('CREATE TABLE extra (id INTEGER PRIMARY KEY)')
    throw new Error('boom in migration')
  }
}

type Result = Awaited<ReturnType<typeof bootstrap>>
type Success = Extract<Result, { ok: true }>
type Failure = Extract<Result, { ok: false }>

let folder: string
let opened: Db[]

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-start-'))
  opened = []
})

afterEach(() => {
  for (const db of opened) db.close()
  rmSync(folder, { recursive: true, force: true })
})

const dbFile = () => join(folder, 'library.db')
const walFile = () => join(folder, 'library.db-wal')
const backupsDir = () => join(folder, 'backups')

async function start(options: Partial<Parameters<typeof bootstrap>[0]> = {}): Promise<Result> {
  const result = await bootstrap({ userDataDir: folder, now: () => NOW, ...options })
  if (result.ok) opened.push(result.db)
  return result
}

async function succeed(options: Partial<Parameters<typeof bootstrap>[0]> = {}): Promise<Success> {
  const result = await start(options)
  if (!result.ok) throw new Error(`bootstrap failed: ${result.kind}: ${result.detail}`)
  return result
}

async function fail(options: Partial<Parameters<typeof bootstrap>[0]> = {}): Promise<Failure> {
  const result = await start(options)
  if (result.ok) throw new Error('bootstrap succeeded')
  return result
}

async function createLibrary(migrations: Migration[] = MIGRATIONS): Promise<void> {
  const db = openDatabase(dbFile())
  await runMigrations(db, migrations)
  db.close()
}

function withDatabase<T>(file: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file)
  try {
    return read(db)
  } finally {
    db.close()
  }
}

function versionOf(file: string): number {
  return withDatabase(
    file,
    (db) => db.prepare('SELECT max(version) AS version FROM schema_migrations').get()!.version as number
  )
}

function hasTable(file: string, name: string): boolean {
  return withDatabase(
    file,
    (db) => db.prepare('SELECT 1 FROM sqlite_schema WHERE name = ?').get(name) !== undefined
  )
}

function snapshot(file: string): { bytes: Buffer; modified: number } {
  utimesSync(file, OLD_TIME, OLD_TIME)
  return { bytes: readFileSync(file), modified: statSync(file).mtimeMs }
}

function expectUnchanged(file: string, before: ReturnType<typeof snapshot>): void {
  expect(statSync(file).mtimeMs).toBe(before.modified)
  expect(readFileSync(file).equals(before.bytes)).toBe(true)
}

function expectReleased(file: string): void {
  renameSync(file, `${file}.moved`)
  renameSync(`${file}.moved`, file)
}

function backupNames(): string[] {
  return existsSync(backupsDir()) ? readdirSync(backupsDir()) : []
}

function addBackup(name = 'daily-2026-11-20.db'): void {
  mkdirSync(backupsDir(), { recursive: true })
  writeFileSync(join(backupsDir(), name), 'an earlier backup')
}

function failListing(): void {
  vi.mocked(listBackups).mockImplementationOnce(() => {
    throw Object.assign(new Error('EPERM: scandir'), { code: 'EPERM' })
  })
}

describe('bootstrap', () => {
  it('creates a library with a daily backup in a fresh folder', async () => {
    const result = await succeed()
    expect(existsSync(dbFile())).toBe(true)
    expect(currentVersion(result.db)).toBe(LATEST)
    expect(result.warnings).toEqual([])
    expect(backupNames()).toEqual(['daily-2026-11-28.db'])
    expect(result.paths).toEqual({
      root: folder,
      dbFile: dbFile(),
      assetsDir: join(folder, 'assets'),
      backupsDir: backupsDir()
    })
  })

  it('creates a user data folder that does not exist yet', async () => {
    const userDataDir = join(folder, 'new', 'place')
    const result = await succeed({ userDataDir })
    expect(existsSync(result.paths.dbFile)).toBe(true)
  })

  it('starts again on its own library', async () => {
    const first = await succeed()
    first.services.projects.create({ title: 'Kept', blueprintId: 'blank' })
    first.db.close()
    opened = []
    const second = await succeed()
    expect(second.services.projects.list().map((project) => project.title)).toEqual(['Kept'])
    expect(second.warnings).toEqual([])
  })

  it('works in a folder with Arabic characters and spaces', async () => {
    const userDataDir = join(folder, 'مكتبة الكاتب الجديدة', 'ملفاتي')
    const result = await succeed({ userDataDir })
    expect(result.warnings).toEqual([])
    expect(existsSync(join(userDataDir, 'library.db'))).toBe(true)
  })

  it('removes surplus daily backups', async () => {
    await createLibrary()
    for (let day = 10; day < 18; day += 1) addBackup(`daily-2026-11-${day}.db`)
    await succeed()
    expect(backupNames().sort()).toEqual([
      'daily-2026-11-12.db',
      'daily-2026-11-13.db',
      'daily-2026-11-14.db',
      'daily-2026-11-15.db',
      'daily-2026-11-16.db',
      'daily-2026-11-17.db',
      'daily-2026-11-28.db'
    ])
  })

  it('warns when the daily backup cannot be written', async () => {
    writeFileSync(backupsDir(), 'not a folder')
    const result = await succeed()
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('backup')
  })

  describe('services', () => {
    it.each<[string | undefined, string]>([
      ['ar-EG', 'ar'],
      ['ar', 'ar'],
      ['en-US', 'en'],
      ['fr', 'en'],
      [undefined, 'en']
    ])('takes the default language from the locale %s', async (locale, language) => {
      const { services } = await succeed({ locale })
      expect(services.settings.get()).toEqual({ language, theme: 'system' })
      expect(services.projects.create({ title: 'T', blueprintId: 'blank' }).language).toBe(language)
    })

    it('prefers the stored language over the locale', async () => {
      const first = await succeed({ locale: 'en-US' })
      first.services.settings.set({ language: 'en' })
      first.db.close()
      opened = []
      const { services } = await succeed({ locale: 'ar-EG' })
      expect(services.settings.get().language).toBe('en')
    })

    it('provides a working workspace service', async () => {
      const { services } = await succeed()
      const project = services.projects.create({ title: 'T', blueprintId: 'novel' })
      expect(services.workspace.get(project.id).modules.length).toBeGreaterThan(0)
    })
  })

  describe('upgrading', () => {
    it('backs up the old version before migrating', async () => {
      await createLibrary()
      const result = await succeed({ migrations: [...MIGRATIONS, addExtra] })
      const premigrate = backupNames().filter((name) =>
        name.startsWith(`premigrate-v${LATEST}-to-v${NEXT}-`)
      )
      expect(premigrate).toHaveLength(1)
      const copy = join(backupsDir(), premigrate[0])
      expect(versionOf(copy)).toBe(LATEST)
      expect(hasTable(copy, 'extra')).toBe(false)
      expect(currentVersion(result.db)).toBe(NEXT)
      expect(result.db.get("SELECT 1 FROM sqlite_schema WHERE name = 'extra'")).toBeDefined()
      expect(result.warnings).toEqual([])
    })

    it('takes no pre-migration backup for a new library', async () => {
      await succeed({ migrations: [...MIGRATIONS, addExtra] })
      expect(backupNames()).toEqual(['daily-2026-11-28.db'])
    })

    it('does not migrate when the backup fails', async () => {
      await createLibrary()
      writeFileSync(backupsDir(), 'not a folder')
      const result = await fail({ migrations: [...MIGRATIONS, addExtra] })
      expect(result).toMatchObject({ kind: 'backup-failed', backupsDir: backupsDir() })
      expect(result.detail).not.toBe('')
      expectReleased(dbFile())
      expect(versionOf(dbFile())).toBe(LATEST)
      expect(hasTable(dbFile(), 'extra')).toBe(false)
    })

    it('reports a throwing migration and keeps the old data', async () => {
      await createLibrary()
      const result = await fail({ migrations: [...MIGRATIONS, breaking] })
      expect(result).toMatchObject({ kind: 'migration-failed', backupsDir: backupsDir() })
      expect(result.detail).toBe('boom in migration')
      expectReleased(dbFile())
      expect(versionOf(dbFile())).toBe(LATEST)
      expect(hasTable(dbFile(), 'extra')).toBe(false)
      expect(backupNames()).toHaveLength(1)
      expect(backupNames()[0]).toMatch(/^premigrate-/)
    })

    it('reports an asynchronous migration as failed', async () => {
      await createLibrary()
      const result = await fail({
        migrations: [...MIGRATIONS, { version: NEXT, name: 'later', up: async () => {} }]
      })
      expect(result.kind).toBe('migration-failed')
      expect(versionOf(dbFile())).toBe(LATEST)
    })
  })

  describe('refusing to open', () => {
    it.each(['wal', 'delete'])(
      'leaves a newer library in %s journal mode untouched',
      async (mode) => {
        await createLibrary([...MIGRATIONS, addExtra])
        withDatabase(dbFile(), (db) => db.exec(`PRAGMA journal_mode = ${mode}`))
        const before = snapshot(dbFile())
        const result = await fail()
        expect(result).toMatchObject({ kind: 'newer-schema', backupsDir: backupsDir() })
        expectUnchanged(dbFile(), before)
        expect(backupNames()).toEqual([])
        expectReleased(dbFile())
      }
    )

    it('leaves a garbage library untouched', async () => {
      writeFileSync(dbFile(), 'this is not a database '.repeat(500))
      const before = snapshot(dbFile())
      const result = await fail()
      expect(result).toMatchObject({ kind: 'corrupt', backupsDir: backupsDir() })
      expectUnchanged(dbFile(), before)
      expect(backupNames()).toEqual([])
      expectReleased(dbFile())
    })

    it('does not create a library when it is missing but backups exist', async () => {
      addBackup()
      const result = await fail()
      expect(result).toMatchObject({ kind: 'corrupt', backupsDir: backupsDir() })
      expect(readdirSync(folder)).toEqual(['backups'])
      expect(backupNames()).toEqual(['daily-2026-11-20.db'])
    })

    it('leaves an empty library alone when backups exist', async () => {
      writeFileSync(dbFile(), '')
      addBackup('manual-20261120-101010-000.db')
      const before = snapshot(dbFile())
      const result = await fail()
      expect(result.kind).toBe('corrupt')
      expectUnchanged(dbFile(), before)
      expect(readdirSync(folder).sort()).toEqual(['backups', 'library.db'])
      expect(backupNames()).toEqual(['manual-20261120-101010-000.db'])
    })

    it('does not create a library when only its write-ahead log remains', async () => {
      writeFileSync(walFile(), 'unsaved pages')
      const result = await fail()
      expect(result.kind).toBe('corrupt')
      expect(readdirSync(folder)).toEqual(['library.db-wal'])
      expect(readFileSync(walFile(), 'utf8')).toBe('unsaved pages')
    })

    it('leaves an empty library and its write-ahead log untouched', async () => {
      writeFileSync(dbFile(), '')
      writeFileSync(walFile(), 'unsaved pages')
      const database = snapshot(dbFile())
      const log = snapshot(walFile())
      const result = await fail()
      expect(result.kind).toBe('corrupt')
      expectUnchanged(dbFile(), database)
      expectUnchanged(walFile(), log)
      expect(readdirSync(folder).sort()).toEqual(['library.db', 'library.db-wal'])
    })

    it('does not create a library when the backup folder cannot be listed', async () => {
      mkdirSync(backupsDir())
      failListing()
      const result = await fail()
      expect(result.kind).toBe('corrupt')
      expect(readdirSync(folder)).toEqual(['backups'])
    })
  })

  describe('starting normally', () => {
    it('accepts an empty library without backups', async () => {
      writeFileSync(dbFile(), '')
      const result = await succeed()
      expect(currentVersion(result.db)).toBe(LATEST)
    })

    it('accepts a missing library with an empty write-ahead log', async () => {
      writeFileSync(walFile(), '')
      await succeed()
    })

    it('does not count unrelated or empty files as backups', async () => {
      addBackup('notes.txt')
      writeFileSync(join(backupsDir(), 'daily-2026-11-20.db'), '')
      await succeed()
    })

    it('warns when listing fails and there is no backup folder', async () => {
      failListing()
      const result = await succeed()
      expect(result.warnings).toHaveLength(1)
    })

    it('warns when the backups of an existing library cannot be listed', async () => {
      await createLibrary()
      mkdirSync(backupsDir())
      failListing()
      const result = await succeed()
      expect(result.warnings).toHaveLength(1)
    })
  })

  describe('unexpected errors', () => {
    it('returns a failure and releases the library', async () => {
      const result = await fail({
        now: () => {
          throw new Error('clock broke')
        }
      })
      expect(result).toMatchObject({ kind: 'unexpected', backupsDir: backupsDir() })
      expect(result.detail).toContain('clock broke')
      expectReleased(dbFile())
    })

    it('does not throw for an unusable folder value', async () => {
      const result = await fail({ userDataDir: undefined as unknown as string })
      expect(result).toMatchObject({ kind: 'unexpected', backupsDir: '' })
    })

    it('reports a user data folder that is a file as unopenable', async () => {
      const userDataDir = join(folder, 'a-file')
      writeFileSync(userDataDir, 'content')
      const result = await fail({ userDataDir })
      expect(result.kind).toBe('corrupt')
      expect(readFileSync(userDataDir, 'utf8')).toBe('content')
    })
  })
})

describe('a writing sprint left open', () => {
  const SEEN = new Date(2026, 10, 28, 11, 0, 0).toISOString()

  async function leaveOpen(): Promise<void> {
    await createLibrary()
    withDatabase(dbFile(), (db) => {
      db.exec(`
        INSERT INTO projects (id, title, blueprint_id, created_at, updated_at)
        VALUES ('p1', 'Story', 'blank', '${SEEN}', '${SEEN}');
        INSERT INTO sprints (id, project_id, started_at, seconds, target_words, words, seen_at)
        VALUES ('s1', 'p1', '${SEEN}', 900, 0, 12, '${SEEN}');
      `)
    })
  }

  const ended = () =>
    withDatabase(dbFile(), (db) => db.prepare('SELECT words, ended_at AS endedAt FROM sprints').get())

  it('is ended at startup when it was last seen', async () => {
    await leaveOpen()
    const { services, warnings } = await succeed()
    expect(services.sprints.current()).toBeNull()
    expect(services.sprints.list('p1')).toMatchObject([{ words: 12, endedAt: SEEN }])
    expect(warnings).toEqual([])
  })

  it('is left alone when startup fails', async () => {
    await leaveOpen()
    const failure = await fail({ migrations: [...MIGRATIONS, breaking] })
    expect(failure.kind).toBe('migration-failed')
    expect(ended()).toEqual({ words: 12, endedAt: null })
  })

  it('only warns when it cannot be ended', async () => {
    await leaveOpen()
    withDatabase(dbFile(), (db) =>
      db.exec(
        "CREATE TRIGGER stuck BEFORE UPDATE ON sprints BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
      )
    )
    const { services, warnings } = await succeed()
    expect(warnings).toEqual([expect.stringContaining('forced failure')])
    expect(services.sprints.current()).toMatchObject({ id: 's1' })
  })
})
