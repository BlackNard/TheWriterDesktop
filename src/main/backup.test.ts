import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import type * as FileSystem from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBackup,
  ensureDailyBackup,
  listBackups,
  preMigrationBackup,
  pruneBackups,
  type BackupInfo,
  type BackupResult
} from './backup'
import { openDatabase, type Db } from './db/db'

const faults = vi.hoisted(() => ({ unreadable: '', undeletable: '' }))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof FileSystem>()
  const refuse = (path: unknown, blocked: string): void => {
    if (blocked && path === blocked) throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' })
  }
  return {
    ...actual,
    readdirSync: ((path: string, options?: never) => {
      refuse(path, faults.unreadable)
      return actual.readdirSync(path, options)
    }) as typeof actual.readdirSync,
    rmSync: ((path: string, options?: never) => {
      refuse(path, faults.undeletable)
      actual.rmSync(path, options)
    }) as typeof actual.rmSync
  }
})

const MORNING = new Date(2026, 10, 24, 9, 5, 7, 42)
const EVENING = new Date(2026, 10, 24, 23, 59, 59, 999)
const NEXT_DAY = new Date(2026, 10, 25, 0, 0, 0, 0)
const AFTER_ALL = new Date(2027, 0, 1)
const SIDECARS = ['-journal', '-wal', '-shm']

let folder: string
let backups: string
let db: Db

beforeEach(() => {
  faults.unreadable = ''
  faults.undeletable = ''
  folder = mkdtempSync(join(tmpdir(), 'thewriter-backup-'))
  backups = join(folder, 'نسخ احتياطية', 'backups')
  db = openDatabase(join(folder, 'library.db'))
  db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)')
  addNote('مرحبا 😀')
})

afterEach(() => {
  faults.unreadable = ''
  faults.undeletable = ''
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

function addNote(body: string): void {
  db.run('INSERT INTO notes (body) VALUES (?)', body)
}

function notesIn(file: string): string[] {
  const copy = new DatabaseSync(file, { readOnly: true })
  try {
    return copy
      .prepare('SELECT body FROM notes ORDER BY id')
      .all()
      .map((row) => String(row.body))
  } finally {
    copy.close()
  }
}

function put(name: string, content = 'x'): string {
  mkdirSync(backups, { recursive: true })
  const file = join(backups, name)
  writeFileSync(file, content)
  return file
}

function names(): string[] {
  return readdirSync(backups).sort()
}

function blockedFolder(): string {
  const blocker = join(folder, 'blocker')
  writeFileSync(blocker, 'not a folder')
  return blocker
}

function interrupted(): Db {
  return {
    ...db,
    async backupTo(target) {
      writeFileSync(target, 'partial')
      writeFileSync(`${target}-journal`, 'partial')
      throw new Error('disk is full')
    }
  }
}

function daily(day: number): string {
  return `daily-2026-11-${String(day).padStart(2, '0')}.db`
}

function stamped(prefix: string, second: number): string {
  return `${prefix}-20261124-1000${String(second).padStart(2, '0')}-000.db`
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1)
}

describe('createBackup', () => {
  it.each<[BackupInfo['kind'], string | undefined, string]>([
    ['daily', undefined, 'daily-2026-11-24.db'],
    ['manual', undefined, 'manual-20261124-090507-042.db'],
    ['manual', 'ignored', 'manual-20261124-090507-042.db'],
    ['premigrate', 'v3-to-v12', 'premigrate-v3-to-v12-20261124-090507-042.db'],
    ['preupdate', undefined, 'preupdate-20261124-090507-042.db']
  ])('names a %s backup with label %s from the local time', async (kind, label, name) => {
    await expect(createBackup(db, backups, kind, MORNING, label)).resolves.toEqual({
      ok: true,
      file: join(backups, name)
    })
    expect(names()).toEqual([name])
  })

  it('writes a single self-contained file holding every row', async () => {
    for (let index = 0; index < 2000; index += 1) addNote('x'.repeat(1000))
    const file = join(backups, 'manual-20261124-090507-042.db')

    await createBackup(db, backups, 'manual', MORNING)

    expect([...readFileSync(file).subarray(18, 20)]).toEqual([1, 1])
    expect(notesIn(file)).toEqual(['مرحبا 😀', ...Array(2000).fill('x'.repeat(1000))])
    expect(names()).toEqual(['manual-20261124-090507-042.db'])
  })

  it('creates a backup that opens as an application database', async () => {
    await createBackup(db, backups, 'manual', MORNING)
    const copy = openDatabase(join(backups, 'manual-20261124-090507-042.db'))
    expect(copy.all('SELECT body FROM notes')).toEqual([{ body: 'مرحبا 😀' }])
    copy.close()
  })

  it('replaces an older backup of the same name when it succeeds', async () => {
    await createBackup(db, backups, 'daily', MORNING)
    addNote('later')

    await createBackup(db, backups, 'daily', EVENING)

    expect(notesIn(join(backups, daily(24)))).toEqual(['مرحبا 😀', 'later'])
    expect(names()).toEqual([daily(24)])
  })

  it('removes sidecar files left behind for the same name', async () => {
    for (const suffix of SIDECARS) put(`${daily(24)}${suffix}`, 'stale')

    await createBackup(db, backups, 'daily', MORNING)

    expect(names()).toEqual([daily(24)])
    expect(notesIn(join(backups, daily(24)))).toEqual(['مرحبا 😀'])
  })

  it.each(SIDECARS)('leaves the existing backup untouched when its %s file cannot be removed', async (suffix) => {
    const existing = put(daily(24), 'good')
    mkdirSync(existing + suffix)

    await expect(createBackup(db, backups, 'daily', MORNING)).resolves.toMatchObject({ ok: false })

    expect(readFileSync(existing, 'utf8')).toBe('good')
    expect(names()).toEqual([daily(24), daily(24) + suffix])
  })

  it('is not disturbed by temporary files from an earlier crash', async () => {
    const stale = [`${daily(24)}.tmp`, `${daily(24)}.tmp-journal`, `${daily(24)}.crashed.tmp`]
    for (const name of stale) put(name, 'stale')

    await expect(createBackup(db, backups, 'daily', MORNING)).resolves.toMatchObject({ ok: true })

    expect(notesIn(join(backups, daily(24)))).toEqual(['مرحبا 😀'])
  })

  it('succeeds when the same backup is requested twice at once', async () => {
    const results = await Promise.all([
      createBackup(db, backups, 'daily', MORNING),
      createBackup(db, backups, 'daily', MORNING)
    ])

    expect(results.map((result) => result.ok)).toEqual([true, true])
    expect(names()).toEqual([daily(24)])
    expect(notesIn(join(backups, daily(24)))).toEqual(['مرحبا 😀'])
  })

  it('leaves an existing backup untouched and removes partial files when copying fails', async () => {
    await createBackup(db, backups, 'daily', MORNING)
    const file = join(backups, daily(24))
    const before = readFileSync(file)

    await expect(createBackup(interrupted(), backups, 'daily', EVENING)).resolves.toEqual({
      ok: false,
      error: 'disk is full'
    })

    expect(readFileSync(file).equals(before)).toBe(true)
    expect(names()).toEqual([daily(24)])
  })

  it('rejects a copy that is not a database', async () => {
    const existing = put(daily(24), 'good')
    const corrupting: Db = {
      ...db,
      async backupTo(target) {
        writeFileSync(target, 'garbage'.repeat(1000))
      }
    }

    await expect(createBackup(corrupting, backups, 'daily', MORNING)).resolves.toMatchObject({ ok: false })

    expect(readFileSync(existing, 'utf8')).toBe('good')
    expect(names()).toEqual([daily(24)])
  })

  it.each<[string, (target: string) => void]>([
    ['no file', () => undefined],
    ['an empty file', (target) => writeFileSync(target, '')]
  ])('rejects a copy that leaves %s', async (_label, copy) => {
    const existing = put(daily(24), 'good')
    const hollow: Db = {
      ...db,
      async backupTo(target) {
        copy(target)
      }
    }

    await expect(createBackup(hollow, backups, 'daily', MORNING)).resolves.toEqual({
      ok: false,
      error: expect.stringContaining('empty')
    })

    expect(readFileSync(existing, 'utf8')).toBe('good')
    expect(names()).toEqual([daily(24)])
  })

  it('backs up a database that has no tables yet', async () => {
    const fresh = openDatabase(join(folder, 'fresh.db'))

    await expect(createBackup(fresh, backups, 'manual', MORNING)).resolves.toMatchObject({ ok: true })

    fresh.close()
    expect(listBackups(backups)).toHaveLength(1)
  })

  it('removes the temporary file when it cannot be renamed into place', async () => {
    mkdirSync(join(backups, daily(24)), { recursive: true })

    await expect(createBackup(db, backups, 'daily', MORNING)).resolves.toMatchObject({ ok: false })

    expect(names()).toEqual([daily(24)])
  })

  it('reports a failure instead of throwing when the folder is a file', async () => {
    const blocker = blockedFolder()

    const result = await createBackup(db, blocker, 'manual', MORNING)

    expect(result).toEqual({ ok: false, error: expect.stringContaining('blocker') })
    expect(readFileSync(blocker, 'utf8')).toBe('not a folder')
  })

  it('reports a failure instead of throwing when the folder cannot be created', async () => {
    await expect(createBackup(db, join(blockedFolder(), 'backups'), 'manual', MORNING)).resolves.toMatchObject({
      ok: false
    })
  })

  it('reports a failure instead of throwing when the database is closed', async () => {
    const closed = openDatabase(join(folder, 'closed.db'))
    closed.close()

    await expect(createBackup(closed, backups, 'manual', MORNING)).resolves.toMatchObject({ ok: false })

    expect(names()).toEqual([])
  })

  it.each<[string, BackupInfo['kind'], Date, string | undefined]>([
    ['a pre-migration backup without a label', 'premigrate', MORNING, undefined],
    ['a label that leaves the folder', 'premigrate', MORNING, '../v1-to-v2'],
    ['an invalid date', 'manual', new Date(Number.NaN), undefined]
  ])('refuses %s because the file could never be listed', async (_label, kind, now, label) => {
    await expect(createBackup(db, backups, kind, now, label)).resolves.toMatchObject({ ok: false })
    expect(existsSync(backups)).toBe(false)
  })
})

describe('ensureDailyBackup', () => {
  it('creates one backup per local day', async () => {
    const file = join(backups, daily(24))
    await expect(ensureDailyBackup(db, backups, MORNING)).resolves.toEqual({ ok: true, file })
    addNote('later')

    await expect(ensureDailyBackup(db, backups, EVENING)).resolves.toEqual({ ok: true, skipped: true })

    expect(notesIn(file)).toEqual(['مرحبا 😀'])
    expect(names()).toEqual([daily(24)])
  })

  it('creates another backup on the next local day', async () => {
    await ensureDailyBackup(db, backups, EVENING)
    await ensureDailyBackup(db, backups, NEXT_DAY)
    expect(names()).toEqual([daily(24), daily(25)])
  })

  it('tries again after a failed backup on the same day', async () => {
    await expect(ensureDailyBackup(interrupted(), backups, MORNING)).resolves.toMatchObject({ ok: false })

    await expect(ensureDailyBackup(db, backups, EVENING)).resolves.toEqual({
      ok: true,
      file: join(backups, daily(24))
    })
  })

  it.each(SIDECARS)('does not count an attempt blocked by a %s file as the daily backup', async (suffix) => {
    const blocked = join(backups, daily(24) + suffix)
    mkdirSync(blocked, { recursive: true })

    await expect(ensureDailyBackup(db, backups, MORNING)).resolves.toMatchObject({ ok: false })
    expect(names()).toEqual([daily(24) + suffix])
    rmSync(blocked, { recursive: true })

    await expect(ensureDailyBackup(db, backups, EVENING)).resolves.toEqual({
      ok: true,
      file: join(backups, daily(24))
    })
  })

  it('does not count a temporary file as the daily backup', async () => {
    put(`${daily(24)}.tmp`, 'partial')

    await expect(ensureDailyBackup(db, backups, MORNING)).resolves.toEqual({
      ok: true,
      file: join(backups, daily(24))
    })
  })

  it('replaces an empty daily file', async () => {
    const file = put(daily(24), '')

    await expect(ensureDailyBackup(db, backups, MORNING)).resolves.toEqual({ ok: true, file })

    expect(notesIn(file)).toEqual(['مرحبا 😀'])
  })

  it('reports a failure when a folder occupies the daily name', async () => {
    mkdirSync(join(backups, daily(24)), { recursive: true })
    await expect(ensureDailyBackup(db, backups, MORNING)).resolves.toMatchObject({ ok: false })
  })

  it.each<[string, () => string]>([
    ['is a file', blockedFolder],
    ['cannot be created', () => join(blockedFolder(), 'backups')]
  ])('reports a failure instead of throwing when the folder %s', async (_label, target) => {
    await expect(ensureDailyBackup(db, target(), MORNING)).resolves.toMatchObject({ ok: false })
  })
})

describe('preMigrationBackup', () => {
  it('records both versions and the time in the name', async () => {
    const result: BackupResult = await preMigrationBackup(db, backups, { from: 1, to: 2 }, MORNING)

    const file = join(backups, 'premigrate-v1-to-v2-20261124-090507-042.db')
    expect(result).toEqual({ ok: true, file })
    expect(notesIn(file)).toEqual(['مرحبا 😀'])
  })

  it('keeps every backup taken on the same day', async () => {
    await preMigrationBackup(db, backups, { from: 1, to: 2 }, MORNING)
    await preMigrationBackup(db, backups, { from: 1, to: 2 }, EVENING)
    expect(names()).toHaveLength(2)
  })
})

describe('listBackups', () => {
  it('lists every kind newest first by the time in the name', () => {
    put('manual-20261123-120000-000.db', 'ab')
    put('daily-2026-11-24.db', 'abc')
    put('premigrate-v1-to-v2-20261124-000000-001.db', 'abcd')
    put('manual-20261125-080910-011.db', 'abcde')

    expect(listBackups(backups)).toEqual<BackupInfo[]>([
      {
        file: join(backups, 'manual-20261125-080910-011.db'),
        kind: 'manual',
        createdAt: new Date(2026, 10, 25, 8, 9, 10, 11).toISOString(),
        sizeBytes: 5
      },
      {
        file: join(backups, 'premigrate-v1-to-v2-20261124-000000-001.db'),
        kind: 'premigrate',
        createdAt: new Date(2026, 10, 24, 0, 0, 0, 1).toISOString(),
        sizeBytes: 4
      },
      {
        file: join(backups, 'daily-2026-11-24.db'),
        kind: 'daily',
        createdAt: new Date(2026, 10, 24).toISOString(),
        sizeBytes: 3
      },
      {
        file: join(backups, 'manual-20261123-120000-000.db'),
        kind: 'manual',
        createdAt: new Date(2026, 10, 23, 12).toISOString(),
        sizeBytes: 2
      }
    ])
  })

  it('reports the real size of a backup', async () => {
    await createBackup(db, backups, 'manual', MORNING)
    const [info] = listBackups(backups)
    expect(info.sizeBytes).toBe(statSync(info.file).size)
  })

  it('ignores names that do not match and folders that do', () => {
    for (const name of foreignNames) put(name)
    mkdirSync(join(backups, daily(24)))

    expect(listBackups(backups)).toEqual([])
  })

  it('ignores empty files', () => {
    put(daily(24), '')
    put(stamped('manual', 1), '')
    expect(listBackups(backups)).toEqual([])
  })

  it('finds nothing when there is no folder', () => {
    expect(listBackups(backups)).toEqual([])
    expect(listBackups(blockedFolder())).toEqual([])
    expect(listBackups(join(folder, 'blocker', 'backups'))).toEqual([])
  })

  it('does not pretend an unreadable folder is empty', () => {
    put(daily(24))
    faults.unreadable = backups
    expect(() => listBackups(backups)).toThrow('not permitted')
  })
})

const foreignNames = [
  'library.db',
  'notes.txt',
  'daily-2026-11-24.db.tmp',
  'daily-2026-11-24.db-wal',
  'daily-2026-11-24.db.bak',
  'daily-2026-11-24 (1).db',
  'daily-20261124.db',
  'daily-2026-13-01.db',
  'daily-2026-02-30.db',
  'old-daily-2026-11-24.db',
  'manual-20261124.db',
  'manual-20261124-256000-000.db',
  'premigrate-20261124-090507-042.db',
  'premigrate-v1-to-v2.db'
]

describe('pruneBackups', () => {
  it.each<[string, number, (index: number) => string]>([
    ['daily', 7, daily],
    ['manual', 10, (index) => stamped('manual', index)]
  ])('keeps the newest %s backups', (_kind, keep, name) => {
    const all = range(keep + 2).map(name)
    for (const entry of all) put(entry)

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual(all.slice(2))
  })

  it('counts each kind separately', () => {
    const all = [
      ...range(7).map(daily),
      ...range(2).map((index) => stamped('premigrate-v1-to-v2', index)),
      ...range(10).map((index) => stamped('manual', index))
    ]
    for (const entry of all) put(entry)

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual([...all].sort())
  })

  it('keeps the oldest and newest pre-migration backup of each starting version', () => {
    const first = range(7).map((index) => stamped('premigrate-v1-to-v2', index))
    const second = range(3).map((index) => stamped('premigrate-v1-to-v3', index + 20))
    const other = [stamped('premigrate-v2-to-v3', 40)]
    for (const entry of [...first, ...second, ...other]) put(entry)

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual([first[0], second[2], ...other].sort())
  })

  it('keeps pre-migration backups for the five most recently backed up starting versions', () => {
    const all = [2, 3, 4, 5, 6, 10].map((version) =>
      stamped(`premigrate-v${version}-to-v11`, 20 - version)
    )
    for (const entry of all) put(entry)

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual(all.slice(0, 5).sort())
  })

  it('never prunes the copy just made for an older starting version', () => {
    const earlier = [2, 3, 4, 5, 6].map((version) =>
      stamped(`premigrate-v${version}-to-v7`, version)
    )
    const latest = stamped('premigrate-v1-to-v7', 30)
    for (const entry of [...earlier, latest]) put(entry)

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual([latest, ...earlier.slice(1)].sort())
  })

  it('keeps the backups just created when future-dated files could fill the quota', async () => {
    const future = [
      ...range(7).map((index) => `daily-2027-01-0${index}.db`),
      ...range(5).map((index) => `premigrate-v1-to-v2-20270101-10000${index}-000.db`)
    ]
    for (const entry of future) put(entry)
    await ensureDailyBackup(db, backups, MORNING)
    await preMigrationBackup(db, backups, { from: 1, to: 2 }, MORNING)

    pruneBackups(backups, MORNING)

    expect(names()).toEqual([...future, daily(24), 'premigrate-v1-to-v2-20261124-090507-042.db'].sort())
  })

  it('neither counts nor deletes future backups beyond the quota', () => {
    const past = range(9).map(daily)
    const future = range(9).map((index) => `daily-2027-01-0${index}.db`)
    for (const entry of [...past, ...future]) put(entry)

    pruneBackups(backups, EVENING)

    expect(names()).toEqual([...past.slice(2), ...future])
  })

  it('counts the daily backup dated today', () => {
    const all = range(8).map((index) => daily(index + 16))
    for (const entry of all) put(entry)

    pruneBackups(backups, new Date(2026, 10, 24))

    expect(names()).toEqual(all.slice(1))
  })

  it('treats only a time later than now as future', () => {
    const past = range(11).map((index) => stamped('manual', index))
    const later = 'manual-20261124-100011-001.db'
    for (const entry of [...past, later]) put(entry)

    pruneBackups(backups, new Date(2026, 10, 24, 10, 0, 11, 0))

    expect(names()).toEqual([...past.slice(1), later])
  })

  it('keeps five copies taken before updates and leaves manual ones alone', () => {
    const updates = range(7).map((index) => stamped('preupdate', index))
    const manual = range(10).map((index) => stamped('manual', index))
    for (const entry of [...updates, ...manual]) put(entry)

    pruneBackups(backups, EVENING)

    expect(names()).toEqual([...manual, ...updates.slice(2)])
  })

  it('compares with the current time by default', () => {
    const past = range(8).map((index) => `daily-2000-01-0${index}.db`)
    const future = range(7).map((index) => `daily-9999-01-0${index}.db`)
    for (const entry of [...past, ...future]) put(entry)

    pruneBackups(backups)

    expect(names()).toEqual([...past.slice(1), ...future])
  })

  it('neither counts nor deletes empty files', () => {
    const all = range(9).map(daily)
    for (const entry of all) put(entry, Number(entry.slice(-5, -3)) > 7 ? '' : 'x')

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual(all)
  })

  it('never deletes files it does not recognise', () => {
    const all = range(9).map(daily)
    for (const entry of [...all, ...foreignNames]) put(entry)

    pruneBackups(backups, AFTER_ALL)

    expect(names()).toEqual([...all.slice(2), ...foreignNames].sort())
  })

  it('carries on past a backup that cannot be deleted', () => {
    const all = range(9).map(daily)
    for (const entry of all) put(entry)
    faults.undeletable = join(backups, daily(2))

    expect(() => pruneBackups(backups, AFTER_ALL)).not.toThrow()

    expect(names()).toEqual(all.slice(1))
  })

  it('does nothing when there is no folder', () => {
    expect(() => pruneBackups(backups, AFTER_ALL)).not.toThrow()
    expect(existsSync(backups)).toBe(false)
    const blocker = blockedFolder()
    expect(() => pruneBackups(blocker, AFTER_ALL)).not.toThrow()
    expect(readFileSync(blocker, 'utf8')).toBe('not a folder')
  })

  it('does nothing when the folder cannot be read', () => {
    const all = range(9).map(daily)
    for (const entry of all) put(entry)
    faults.unreadable = backups

    expect(() => pruneBackups(backups, AFTER_ALL)).not.toThrow()

    faults.unreadable = ''
    expect(names()).toEqual(all)
  })
})

describe('leftover temporary copies', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'

  it('removes old leftovers and keeps fresh ones and other files', () => {
    mkdirSync(backups, { recursive: true })
    const old = `daily-2026-11-20.db.${ID}.tmp`
    const sidecar = `${old}-journal`
    const fresh = `manual-20261124-090507-042.db.${ID}.tmp`
    for (const name of [old, sidecar, fresh, 'notes.tmp']) writeFileSync(join(backups, name), 'x')
    const past = new Date(2026, 10, 20)
    utimesSync(join(backups, old), past, past)
    utimesSync(join(backups, sidecar), past, past)
    utimesSync(join(backups, 'notes.tmp'), past, past)
    utimesSync(join(backups, fresh), EVENING, EVENING)

    pruneBackups(backups, EVENING)

    expect(readdirSync(backups).sort()).toEqual([fresh, 'notes.tmp'].sort())
  })
})
