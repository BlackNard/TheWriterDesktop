import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBackup } from './backup'
import { openDatabase, type Db } from './db/db'
import { createTestDatabase } from './db/testDatabase'
import { BibleService } from './services/bibleService'
import { ProfileImageService } from './services/profileImageService'
import { ProjectService } from './services/projectService'
import { pngOf } from './services/testPictures'

let db: Db
let dispose: () => void
let folder: string

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  folder = mkdtempSync(join(tmpdir(), 'thewriter-pictures-backup-'))
})

afterEach(() => {
  dispose()
  rmSync(folder, { recursive: true, force: true })
})

describe('backups', () => {
  it('hold the pictures of a profile, byte for byte', async () => {
    const project = new ProjectService(db).create({ title: 'Book', blueprintId: 'novel' }).id
    const profile = new BibleService(db).create(project, {
      typeKey: 'character',
      parentId: null,
      title: 'Mara'
    }).id
    const picture = pngOf(40, 30)
    new ProfileImageService(db).add(profile, picture, 'Portrait')

    const made = await createBackup(db, folder, 'manual', new Date(2026, 11, 6, 9, 0, 0))
    expect(made.ok).toBe(true)
    const file = made.ok ? made.file : ''

    const copy = openDatabase(file)
    const rows = copy.all<{ itemId: string; caption: string; bytes: Uint8Array }>(
      'SELECT item_id AS itemId, caption, bytes FROM item_images'
    )
    copy.close()
    expect(rows).toHaveLength(1)
    expect(rows[0].itemId).toBe(profile)
    expect(rows[0].caption).toBe('Portrait')
    expect([...rows[0].bytes]).toEqual([...picture])
  })
})
