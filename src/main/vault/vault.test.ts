import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { SettingsRepo } from '../repos/settingsRepo'
import { BibleService } from '../services/bibleService'
import { IdeasService } from '../services/ideasService'
import { ManuscriptService } from '../services/manuscriptService'
import { NotesService } from '../services/notesService'
import { ProjectService } from '../services/projectService'
import { parseNote, resolveLinks } from './markdown'
import { VaultService } from './vaultService'

let folder: string
let db: Db
let project: string
let bible: BibleService
let notes: NotesService
let ideas: IdeasService
let manuscript: ManuscriptService
let vault: VaultService

function put(path: string, text: string) {
  writeFileSync(join(folder, 'Vault', path), text)
}

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-vault-'))
  for (const name of ['Characters', '.obsidian']) {
    mkdirSync(join(folder, 'Vault', name), { recursive: true })
  }
  put('Characters/Mara.md', '---\ntags: [hero]\n---\n# Keeper\nSails from [[Harbour|the harbour]].')
  put('Harbour.md', 'A **grey** pier near [[Mara]] and [[Nobody]].')
  put('Spark.md', 'A lighthouse that lies.')
  put('One.md', 'It was [[Mara]] who spoke.')
  put('picture.png', 'x')
  put('.obsidian/settings.md', 'hidden')
  db = openDatabase(join(folder, 'writer.db'))
  await runMigrations(db, MIGRATIONS)
  bible = new BibleService(db)
  notes = new NotesService(db)
  ideas = new IdeasService(db)
  manuscript = new ManuscriptService(db)
  project = new ProjectService(db, { settings: new SettingsRepo(db) }).create({
    title: 'Tides',
    blueprintId: 'novel'
  }).id
  vault = new VaultService(db, { bible, notes, ideas, manuscript }, async () =>
    join(folder, 'Vault')
  )
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('parseNote', () => {
  it('keeps headings, marks, lists, quotes, links and tags', () => {
    const { body, type } = parseNote(
      '---\ntype: character\ntags:\n  - sea/salt\n---\n## Head\n- *one*\n- two [site](https://a.test)\n\n> said\n\n```\ncode\n```'
    )
    expect(type).toBe('character')
    expect(body.content!.map((node) => node.type)).toEqual([
      'heading',
      'bulletList',
      'blockquote',
      'codeBlock',
      'paragraph'
    ])
    expect(JSON.stringify(body)).toContain('two ')
    expect(JSON.stringify(body)).toContain('site (https://a.test)')
    expect(JSON.stringify(body)).toContain('#sea-salt')
  })
})

describe('parseNote safety', () => {
  it('keeps text between scene breaks and never makes empty text', () => {
    const scene = parseNote('---\nShe ran.\n---\nLater.')
    expect(JSON.stringify(scene.body)).toContain('She ran.')
    const alias = resolveLinks(parseNote('[[Bob|]] and [[Ann| ]]').body, () => null)
    expect(JSON.stringify(alias)).toContain('Bob')
    expect(JSON.stringify(alias)).not.toContain('"text":""')
  })

  it('reads a huge line of unclosed marks quickly', () => {
    const started = Date.now()
    parseNote('**a '.repeat(100_000))
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('VaultService', () => {
  it('reads only Markdown notes and suggests a place for each', async () => {
    const scan = (await vault.scan())!
    expect(scan.name).toBe('Vault')
    expect(scan.notes.map((note) => [note.key, note.suggestion])).toEqual([
      ['Characters/Mara.md', 'character'],
      ['Harbour.md', 'idea'],
      ['One.md', 'idea'],
      ['Spark.md', 'idea']
    ])
  })

  it('puts each note where chosen and links them to each other', async () => {
    await vault.scan()
    const result = vault.apply(project, [
      { key: 'Characters/Mara.md', kind: 'character' },
      { key: 'Harbour.md', kind: 'note', owner: { key: 'Characters/Mara.md' } },
      { key: 'Spark.md', kind: 'idea' },
      { key: 'One.md', kind: 'chapter' }
    ])
    expect(result).toEqual({ profiles: 1, notes: 2, ideas: 1, chapters: 1 })
    const [mara] = bible.list(project)
    const [first, harbour] = notes.list(mara.id)
    expect(JSON.stringify(notes.get(first.id).body)).toContain(`"id":"${harbour.id}"`)
    expect(JSON.stringify(notes.get(harbour.id).body)).toContain(`"id":"${mara.id}"`)
    expect(first.tags).toEqual(['hero'])
    expect(ideas.list()[0].text).toBe('Spark\nA lighthouse that lies.')
    const [chapter] = manuscript.list(project)
    expect(JSON.stringify(manuscript.get(chapter.id).body)).not.toContain('wikiLink')
    expect(db.all('SELECT * FROM writing_days')).toEqual([])
  })

  it('imports nothing when one choice cannot be done', async () => {
    await vault.scan()
    expect(() =>
      vault.apply(project, [
        { key: 'Spark.md', kind: 'idea' },
        { key: 'Harbour.md', kind: 'note', owner: { entryId: project } }
      ])
    ).toThrow(ValidationError)
    expect(ideas.list()).toEqual([])
    expect(() => vault.apply(project, [{ key: '../writer.db', kind: 'idea' }])).toThrow(
      ValidationError
    )
  })

  it('moves a note to another profile', async () => {
    const mara = bible.create(project, { typeKey: 'character', title: 'Mara', parentId: null }).id
    const jonas = bible.create(project, { typeKey: 'character', title: 'Jonas', parentId: null }).id
    const note = notes.create(mara, { typeKey: 'note', folderId: null, title: 'N' }).id
    expect(notes.transfer(note, jonas)).toEqual([])
    expect(notes.list(jonas).map((entry) => entry.id)).toEqual([note])
  })
})
