import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'

const SCHEMA_4 = readFileSync(join(__dirname, '../fixtures/schema-4.sql'), 'utf8')

let folder: string
let db: Db

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-005-'))
  const seeded = new DatabaseSync(join(folder, 'library.db'))
  seeded.exec(SCHEMA_4)
  seeded.close()
  db = openDatabase(join(folder, 'library.db'))
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const items = () => db.all('SELECT * FROM items ORDER BY seq')

describe('migration 005', () => {
  it('adds the novel details without rewriting anything', async () => {
    const before = items()
    const project = db.get('SELECT * FROM projects')
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(items()).toEqual(before)
    expect(db.get('SELECT * FROM projects')).toEqual({
      ...(project as object),
      genre: '',
      period: '',
      target_words: 0,
      deadline: '',
      last_chapter_id: null,
      page_size: 'a4'
    })
    expect(db.all('SELECT * FROM writing_days')).toEqual([])
    expect(db.all('SELECT * FROM assets')).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('allows one cover for each novel', async () => {
    await runMigrations(db, MIGRATIONS)
    const add = (id: string, kind: string) =>
      db.run(
        `INSERT INTO assets (id, project_id, kind, mime, bytes, created_at)
         VALUES (?, '11111111-1111-4111-8111-111111111111', ?, 'image/png', x'00', 'now')`,
        id,
        kind
      )
    add('a', 'cover')
    expect(() => add('b', 'cover')).toThrow()
    expect(() => add('c', 'film')).toThrow()
  })
})
