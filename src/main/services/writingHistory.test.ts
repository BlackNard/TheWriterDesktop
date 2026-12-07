import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { SettingsRepo } from '../repos/settingsRepo'
import { LibraryService } from './libraryService'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'

let folder: string
let db: Db
let clock: Date

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-history-'))
  db = openDatabase(join(folder, 'writer.db'))
  await runMigrations(db, MIGRATIONS)
  clock = new Date(2026, 2, 5, 23, 59)
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

describe('writing history', () => {
  it('keeps words and edited chapters on the local day they happened', () => {
    const now = () => clock
    const manuscript = new ManuscriptService(db, { now })
    const library = new LibraryService(db, { now })
    const project = new ProjectService(db, { settings: new SettingsRepo(db) }).create({
      title: 'One',
      blueprintId: 'novel'
    }).id
    const { id } = manuscript.create(project, { typeKey: 'chapter', parentId: null, title: 'Storm' })
    manuscript.saveBody(id, doc('one two three'))
    clock = new Date(2026, 2, 6, 0, 1)
    manuscript.saveBody(id, doc('one'))

    expect(library.history(2026).days).toEqual([{ day: '2026-03-05', words: 3 }])
    expect(library.history(2025).days).toEqual([])
    for (const day of ['2026-03-05', '2026-03-06']) {
      expect(library.edited(day)).toEqual([
        { chapterId: id, projectId: project, novel: 'One', title: 'Storm' }
      ])
    }
    expect(library.overview()).toMatchObject({ wordsToday: 0, streak: 1, best: 1 })
    manuscript.delete(id)
    expect(library.edited('2026-03-05')).toEqual([])
    expect(() => library.history('2026')).toThrow(ValidationError)
    expect(() => library.edited('yesterday')).toThrow(ValidationError)
  })
})
