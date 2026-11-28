import { randomBytes } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DatabaseOpenError, openDatabase, type Db } from './db'

let folder: string
let opened: Db[]

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-db-'))
  opened = []
})

afterEach(() => {
  for (const db of opened) db.close()
  rmSync(folder, { recursive: true, force: true })
})

function open(file: string): Db {
  const db = openDatabase(file)
  opened.push(db)
  return db
}

function openWithNotes(): Db {
  const db = open(join(folder, 'writer.db'))
  db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)')
  return db
}

function addNote(db: Db, body: string): void {
  db.run('INSERT INTO notes (body) VALUES (?)', body)
}

function noteBodies(db: Db): string[] {
  return db.all<{ body: string }>('SELECT body FROM notes ORDER BY id').map((row) => row.body)
}

describe('openDatabase', () => {
  it('creates the file inside a missing folder with an Arabic name and a space', () => {
    const file = join(folder, 'مجلد اختبار', 'writer.db')
    open(file)
    expect(existsSync(file)).toBe(true)
  })

  it('configures every connection', () => {
    const file = join(folder, 'writer.db')
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const db = openDatabase(file)
      expect(db.file).toBe(file)
      expect(db.get('PRAGMA journal_mode')).toEqual({ journal_mode: 'wal' })
      expect(db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
      expect(db.get('PRAGMA busy_timeout')).toEqual({ timeout: 5000 })
      db.close()
    }
  })

  it('enforces foreign keys', () => {
    const db = open(join(folder, 'writer.db'))
    db.exec('CREATE TABLE parent (id INTEGER PRIMARY KEY); CREATE TABLE child (parent_id INTEGER REFERENCES parent (id))')
    expect(() => db.run('INSERT INTO child (parent_id) VALUES (?)', 9)).toThrow('FOREIGN KEY')
  })

  it('keeps committed writing after closing and opening again', () => {
    const file = join(folder, 'writer.db')
    const first = openDatabase(file)
    first.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)')
    addNote(first, 'kept')
    first.close()
    expect(noteBodies(open(file))).toEqual(['kept'])
  })
})

describe('Db queries', () => {
  it('round-trips Arabic text and emoji', () => {
    const db = openWithNotes()
    addNote(db, 'مرحبا 😀')
    expect(db.get('SELECT body FROM notes WHERE body = ?', 'مرحبا 😀')).toEqual({ body: 'مرحبا 😀' })
  })

  it('reports changes and the inserted row id', () => {
    const db = openWithNotes()
    expect(db.run('INSERT INTO notes (body) VALUES (?)', 'a')).toEqual({ changes: 1, lastInsertRowid: 1 })
    addNote(db, 'b')
    expect(db.run('UPDATE notes SET body = ?', 'c').changes).toBe(2)
  })

  it('binds every parameter type, including bytes in first position', () => {
    const db = open(join(folder, 'writer.db'))
    const bytes = new Uint8Array([1, 0, 255])
    expect(db.get('SELECT ? AS a, ? AS b, ? AS c, ? AS d', bytes, 7n, null, 1.5)).toEqual({
      a: bytes,
      b: 7,
      c: null,
      d: 1.5
    })
  })

  it('returns nothing when no row matches', () => {
    const db = openWithNotes()
    expect(db.get('SELECT body FROM notes')).toBeUndefined()
    expect(db.all('SELECT body FROM notes')).toEqual([])
  })
})

describe('Db transaction', () => {
  it('commits and returns the result', () => {
    const db = openWithNotes()
    const result = db.transaction(() => {
      addNote(db, 'a')
      return 'done'
    })
    expect(result).toBe('done')
    expect(noteBodies(db)).toEqual(['a'])
  })

  it('rolls back when the function throws', () => {
    const db = openWithNotes()
    const failure = new Error('stop')
    expect(() =>
      db.transaction(() => {
        addNote(db, 'a')
        throw failure
      })
    ).toThrow(failure)
    expect(noteBodies(db)).toEqual([])
  })

  it('supports nested transactions', () => {
    const db = openWithNotes()
    db.transaction(() => {
      addNote(db, 'outer')
      db.transaction(() => {
        addNote(db, 'middle')
        db.transaction(() => addNote(db, 'inner'))
      })
    })
    expect(noteBodies(db)).toEqual(['outer', 'middle', 'inner'])
  })

  it('rolls back only the inner work when an inner transaction throws', () => {
    const db = openWithNotes()
    db.transaction(() => {
      addNote(db, 'before')
      expect(() =>
        db.transaction(() => {
          addNote(db, 'inner')
          throw new Error('inner')
        })
      ).toThrow('inner')
      addNote(db, 'after')
    })
    expect(noteBodies(db)).toEqual(['before', 'after'])
  })

  it('rolls back committed inner work when the outer transaction throws', () => {
    const db = openWithNotes()
    expect(() =>
      db.transaction(() => {
        db.transaction(() => addNote(db, 'inner'))
        throw new Error('outer')
      })
    ).toThrow('outer')
    expect(noteBodies(db)).toEqual([])
  })

  const writeAroundAwait = async (write: () => void): Promise<void> => {
    write()
    await new Promise((resolve) => setTimeout(resolve, 0))
    write()
  }

  it.each<[string, (write: () => void) => () => unknown]>([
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
  ])('refuses %s without running it', async (_label, build) => {
    const db = openWithNotes()
    const write = vi.fn(() => addNote(db, 'stray'))

    expect(() => db.transaction(build(write))).toThrow(TypeError)
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(write).not.toHaveBeenCalled()
    expect(noteBodies(db)).toEqual([])
    db.transaction(() => addNote(db, 'later'))
    expect(noteBodies(db)).toEqual(['later'])
  })

  it('rejects a thenable and rolls back', () => {
    const db = openWithNotes()
    expect(() =>
      db.transaction(() => {
        addNote(db, 'a')
        return { then: () => undefined }
      })
    ).toThrow(TypeError)
    expect(noteBodies(db)).toEqual([])
  })

  it('does not leave a rejected promise unhandled', async () => {
    const db = openWithNotes()
    expect(() => db.transaction(() => Promise.reject(new Error('late')))).toThrow(TypeError)
    await new Promise((resolve) => setImmediate(resolve))
  })

  it('rolls back when the commit itself fails', () => {
    const db = openWithNotes()
    db.exec(
      'CREATE TABLE parent (id INTEGER PRIMARY KEY); CREATE TABLE child (parent_id INTEGER REFERENCES parent (id) DEFERRABLE INITIALLY DEFERRED)'
    )
    expect(() =>
      db.transaction(() => {
        addNote(db, 'a')
        db.run('INSERT INTO child (parent_id) VALUES (?)', 9)
      })
    ).toThrow('FOREIGN KEY')
    expect(noteBodies(db)).toEqual([])
    db.transaction(() => addNote(db, 'later'))
    expect(noteBodies(db)).toEqual(['later'])
  })

  it.each(['run', 'exec', 'get', 'all'] as const)(
    'refuses %s after SQLite has aborted the transaction',
    (method) => {
      const db = openWithNotes()
      addNote(db, 'first')
      expect(() =>
        db.transaction(() => {
          expect(() =>
            db.transaction(() => db.run('INSERT OR ROLLBACK INTO notes (id, body) VALUES (1, ?)', 'clash'))
          ).toThrow('UNIQUE')
          db[method]("INSERT INTO notes (body) VALUES ('stray') RETURNING id")
        })
      ).toThrow('aborted')
      expect(noteBodies(db)).toEqual(['first'])
      db.transaction(() => addNote(db, 'later'))
      expect(noteBodies(db)).toEqual(['first', 'later'])
    }
  )

  it('refuses a new nested transaction after SQLite has aborted the outer one', () => {
    const db = openWithNotes()
    addNote(db, 'first')
    expect(() =>
      db.transaction(() => {
        expect(() => db.run('INSERT OR ROLLBACK INTO notes (id, body) VALUES (1, ?)', 'clash')).toThrow('UNIQUE')
        db.transaction(() => addNote(db, 'stray'))
      })
    ).toThrow('aborted')
    expect(noteBodies(db)).toEqual(['first'])
  })

  it('fails when the function swallows an error that aborted the transaction', () => {
    const db = openWithNotes()
    addNote(db, 'first')
    expect(() =>
      db.transaction(() => {
        expect(() => db.run('INSERT OR ROLLBACK INTO notes (id, body) VALUES (1, ?)', 'clash')).toThrow('UNIQUE')
      })
    ).toThrow('aborted')
    db.transaction(() => addNote(db, 'later'))
    expect(noteBodies(db)).toEqual(['first', 'later'])
  })
})

describe('Db backupTo', () => {
  it('writes a database that opens and contains the data', async () => {
    const db = openWithNotes()
    addNote(db, 'مرحبا 😀')
    const copy = join(folder, 'نسخة احتياطية.db')
    await db.backupTo(copy)
    expect(noteBodies(open(copy))).toEqual(['مرحبا 😀'])
  })

  it('rejects when the backup cannot be written', async () => {
    const db = openWithNotes()
    await expect(db.backupTo(join(folder, 'missing', 'copy.db'))).rejects.toThrow()
  })
})

function buildDatabase(file: string, journalMode: 'wal' | 'delete', sql: string): void {
  const connection = new DatabaseSync(file)
  connection.exec(`PRAGMA journal_mode = ${journalMode}`)
  connection.exec(sql)
  connection.close()
}

const checkViolation =
  'CREATE TABLE t (n INTEGER CHECK (n > 0)); PRAGMA ignore_check_constraints = ON; INSERT INTO t VALUES (-1)'

const damagedFiles: [string, (file: string) => void][] = [
  ['random bytes', (file) => writeFileSync(file, randomBytes(8192))],
  ['a violated constraint', (file) => buildDatabase(file, 'wal', checkViolation)],
  ['a violated constraint outside WAL mode', (file) => buildDatabase(file, 'delete', checkViolation)],
  [
    'a wrong free page count',
    (file) => {
      buildDatabase(file, 'delete', 'CREATE TABLE t (n INTEGER)')
      const bytes = readFileSync(file)
      bytes.writeUInt32BE(7, 36)
      writeFileSync(file, bytes)
    }
  ],
  [
    'an overwritten table page',
    (file) => {
      buildDatabase(file, 'wal', "CREATE TABLE t (n TEXT); INSERT INTO t VALUES ('a')")
      const bytes = readFileSync(file)
      bytes.fill(0xff, 4096, 8192)
      writeFileSync(file, bytes)
    }
  ]
]

function openError(file: string): unknown {
  try {
    openDatabase(file).close()
  } catch (error) {
    return error
  }
  return undefined
}

describe('openDatabase on a file it cannot trust', () => {
  it.each(damagedFiles)('rejects a file with %s and leaves it untouched', (_label, damage) => {
    const file = join(folder, 'damaged.db')
    damage(file)
    const before = readFileSync(file)

    const error = openError(file)

    expect(error).toBeInstanceOf(DatabaseOpenError)
    expect((error as Error).message).toContain(file)
    expect((error as Error).cause).toBeInstanceOf(Error)
    expect(readFileSync(file).equals(before)).toBe(true)
  })

  it.each(damagedFiles)('releases a file with %s so it can be renamed and deleted', (_label, damage) => {
    const file = join(folder, 'damaged.db')
    damage(file)
    expect(openError(file)).toBeInstanceOf(DatabaseOpenError)

    const moved = join(folder, 'moved.db')
    renameSync(file, moved)
    rmSync(moved)
    expect(existsSync(moved)).toBe(false)
  })

  it('leaves the database and its write-ahead log untouched after a crash', () => {
    const source = join(folder, 'source.db')
    const file = join(folder, 'crashed.db')
    const connection = new DatabaseSync(source)
    connection.exec('PRAGMA journal_mode = wal')
    connection.exec(checkViolation)
    copyFileSync(source, file)
    copyFileSync(`${source}-wal`, `${file}-wal`)
    connection.close()
    const before = readFileSync(file)
    const logBefore = readFileSync(`${file}-wal`)

    expect(openError(file)).toBeInstanceOf(DatabaseOpenError)

    expect(readFileSync(file).equals(before)).toBe(true)
    expect(readFileSync(`${file}-wal`).equals(logBefore)).toBe(true)
    renameSync(file, join(folder, 'moved.db'))
    renameSync(`${file}-wal`, join(folder, 'moved.db-wal'))
  })

  it('reports a path that is not a file', () => {
    expect(openError(folder)).toBeInstanceOf(DatabaseOpenError)
  })

  it('reports a parent folder that cannot be created', () => {
    const blocker = join(folder, 'blocker')
    writeFileSync(blocker, '')
    expect(openError(join(blocker, 'writer.db'))).toBeInstanceOf(DatabaseOpenError)
  })
})

describe('openDatabase after an interrupted session', () => {
  it('keeps writing that was only in the write-ahead log', () => {
    const source = join(folder, 'source.db')
    const file = join(folder, 'crashed.db')
    const db = openDatabase(source)
    db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)')
    addNote(db, 'unsaved to the main file')
    copyFileSync(source, file)
    copyFileSync(`${source}-wal`, `${file}-wal`)
    db.close()

    expect(noteBodies(open(file))).toEqual(['unsaved to the main file'])
  })

  it('recovers a database interrupted in the middle of a rollback-journal write', () => {
    const source = join(folder, 'source.db')
    const file = join(folder, 'crashed.db')
    const connection = new DatabaseSync(source)
    connection.exec('PRAGMA cache_size = 1; CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)')
    const insert = connection.prepare('INSERT INTO notes (body) VALUES (?)')
    connection.exec('BEGIN')
    for (let index = 0; index < 100; index += 1) insert.run('x'.repeat(2000))
    connection.exec("COMMIT; BEGIN; UPDATE notes SET body = body || 'uncommitted'")
    copyFileSync(source, file)
    copyFileSync(`${source}-journal`, `${file}-journal`)
    connection.exec('ROLLBACK')
    connection.close()

    const db = open(file)

    expect(noteBodies(db)).toEqual(Array(100).fill('x'.repeat(2000)))
  })
})
