import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { SettingsRepo } from '../repos/settingsRepo'
import { BibleService } from '../services/bibleService'
import { NotesService } from '../services/notesService'
import { ProjectService } from '../services/projectService'
import { parseNote, resolveLinks } from './markdown'
import { VaultService } from './vaultService'

let folder: string
let db: Db
let project: string
let bible: BibleService
let notes: NotesService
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
  project = new ProjectService(db, { settings: new SettingsRepo(db) }).create({
    title: 'Tides',
    blueprintId: 'novel'
  }).id
  vault = new VaultService(db, { bible, notes }, async () => join(folder, 'Vault'))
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
  const load = async () => {
    await vault.scan()
    return vault.apply(project)
  }
  const all = () => notes.general(project)
  const named = (title: string) => all().find((entry) => entry.title === title)!
  const bodyOf = (title: string) => JSON.stringify(notes.get(named(title).id).body)

  it('reads only Markdown notes', async () => {
    const scan = (await vault.scan())!
    expect(scan.name).toBe('Vault')
    expect(scan.notes.map((note) => note.key)).toEqual([
      'Characters/Mara.md',
      'Harbour.md',
      'One.md',
      'Spark.md'
    ])
  })

  it('puts every note in the general section with its folders, tags and links', async () => {
    const mara = bible.create(project, { typeKey: 'character', title: 'Nobody', parentId: null }).id
    expect(await load()).toEqual({ added: 4, updated: 0, kept: 0, unchanged: 0 })
    expect(named('Mara')).toMatchObject({
      folderId: named('Characters').id,
      filedUnder: [],
      tags: ['hero']
    })
    expect(named('Characters').typeKey).toBe('folder')
    expect(bodyOf('Mara')).toContain(`"id":"${named('Harbour').id}"`)
    expect(bodyOf('Harbour')).toContain(`"id":"${mara}"`)
    expect(bible.list(project)).toHaveLength(1)
  })

  it('does not duplicate or lose anything when the vault is imported again', async () => {
    await load()
    const mara = bible.create(project, { typeKey: 'character', title: 'Keeper', parentId: null }).id
    notes.file(named('Mara').id, mara)
    const before = all()
    expect(await load()).toEqual({ added: 0, updated: 0, kept: 0, unchanged: 4 })
    expect(all()).toEqual(before)

    put('Spark.md', 'A lighthouse that tells the truth.')
    put('One.md', 'Rewritten in the vault.')
    notes.saveBody(named('One').id, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mine now' }] }]
    })
    put('New.md', 'See [[Spark]].')
    expect(await load()).toEqual({ added: 1, updated: 1, kept: 1, unchanged: 2 })
    expect(bodyOf('Spark')).toContain('tells the truth')
    expect(bodyOf('One')).toContain('Mine now')
    expect(bodyOf('New')).toContain(named('Spark').id)
    expect(all().filter((entry) => entry.typeKey === 'note')).toHaveLength(5)
    expect(named('Mara').filedUnder).toEqual([mara])
  })

  it('follows a file that moved and adopts a note from the earlier import', async () => {
    const mara = bible.create(project, { typeKey: 'character', title: 'Mara', parentId: null }).id
    const old = notes.create(mara, {
      typeKey: 'note',
      folderId: null,
      title: 'Spark',
      body: parseNote('A lighthouse that lies.').body
    }).id
    expect(await load()).toMatchObject({ added: 3, unchanged: 1 })
    expect(named('Spark').id).toBe(old)
    renameSync(join(folder, 'Vault', 'Harbour.md'), join(folder, 'Vault', 'Characters', 'Harbour.md'))
    expect(await load()).toEqual({ added: 0, updated: 0, kept: 0, unchanged: 4 })
    expect(all().filter((entry) => entry.title === 'Harbour')).toHaveLength(1)
  })

  it('refuses to import before the vault is read', () => {
    expect(() => vault.apply(project)).toThrow('Read the vault again')
  })

  it('keeps a note whose only change in the app is formatting', async () => {
    await load()
    const id = named('Spark').id
    notes.saveBody(id, {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'A lighthouse that lies.', marks: [{ type: 'bold' }] }]
        }
      ]
    })
    put('Spark.md', 'A lighthouse that tells the truth.')
    expect(await load()).toMatchObject({ updated: 0, kept: 1 })
    expect(bodyOf('Spark')).toContain('bold')
  })

  it('still updates a note whose link target was only renamed', async () => {
    await load()
    notes.rename(named('Mara').id, 'Mara Quill')
    put('One.md', 'It was [[Mara]] who sang.')
    expect(await load()).toMatchObject({ updated: 1, kept: 0 })
  })

  it('keeps the whole vault under one folder with its name', async () => {
    await load()
    const top = all().filter((entry) => entry.folderId === null)
    expect(top.map((entry) => [entry.typeKey, entry.title])).toEqual([['folder', 'Vault']])
    expect(named('Harbour').folderId).toBe(top[0].id)
    expect(named('Characters').folderId).toBe(top[0].id)
    put('Late.md', 'x')
    await load()
    expect(all().filter((entry) => entry.title === 'Vault')).toHaveLength(1)
  })

  it('follows every way Obsidian writes a link', async () => {
    mkdirSync(join(folder, 'Vault', 'My Places'), { recursive: true })
    put('My Places/Dock.md', '---\naliases: [The Wharf, رصيف]\n---\nPlanks.')
    put('My Places/Twin.md', 'near')
    put('Twin.md', 'far')
    put('My Places/Near.md', '[[Twin]]')
    put('Full.md', '[[My Places/Twin]]')
    put('Embed.md', '![[Dock]] and ![[photo.png]]')
    put('Markdown.md', '[go](My%20Places/Dock.md) and [site](https://a.test)')
    put('Alias.md', '[[the wharf]] [[رصيف]]')
    put('Table.md', '| a |\n| [[Dock\\|the dock]] |')
    put('Suffix.md', '[[Dock.md]] [[Dock#Planks|part]]')
    put('Property.md', '---\nrelated: "[[Dock]]"\n---\nText')
    await load()
    const under = (title: string, parent: string) =>
      all().find((entry) => entry.title === title && entry.folderId === named(parent).id)!.id
    const linked = (title: string) =>
      [...bodyOf(title).matchAll(/"id":"([^"]+)"/g)].map((match) => match[1])
    const dock = named('Dock').id
    expect(linked('Near')).toEqual([under('Twin', 'My Places')])
    expect(linked('Full')).toEqual([under('Twin', 'My Places')])
    expect(linked('Embed')).toEqual([dock])
    expect(bodyOf('Embed')).toContain('photo.png')
    expect(linked('Markdown')).toEqual([dock])
    expect(bodyOf('Markdown')).toContain('https://a.test')
    expect(linked('Alias')).toEqual([dock, dock])
    expect(linked('Table')).toEqual([dock])
    expect(linked('Suffix')).toEqual([dock, dock])
    expect(linked('Property')).toEqual([dock])
    const graph = notes.graph(project)
    expect(graph.edges.filter((edge) => edge.target === dock).length).toBeGreaterThanOrEqual(6)
  })

  it('links a note to one that arrives in a later import', async () => {
    put('Waiting.md', 'See [[Later]].')
    await load()
    put('Later.md', 'here')
    expect(await load()).toMatchObject({ added: 1, updated: 1 })
    expect(bodyOf('Waiting')).toContain(named('Later').id)
    expect(await load()).toMatchObject({ added: 0, updated: 0 })
  })

  it('never rewrites a note that was already in the app', async () => {
    const id = notes.createGeneral(project, {
      typeKey: 'note',
      folderId: null,
      title: 'Spark',
      body: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'A lighthouse that lies.' }]
          }
        ]
      }
    }).id
    await load()
    expect(await load()).toMatchObject({ updated: 0 })
    expect(JSON.stringify(notes.get(id).body)).toContain('heading')
    put('Spark.md', 'Changed in the vault.')
    expect(await load()).toMatchObject({ updated: 0, kept: 1 })
  })

  it('never takes a link away when the vault is imported again', async () => {
    const keeper = bible.create(project, { typeKey: 'character', title: 'Keeper', parentId: null }).id
    put('Waiting.md', '[[Keeper]] and [[Later]].')
    await load()
    bible.rename(keeper, 'Keeper Vale')
    expect(await load()).toMatchObject({ updated: 0 })
    expect(bodyOf('Waiting')).toContain(keeper)
    put('Later.md', 'here')
    await load()
    expect(bodyOf('Waiting')).toContain(named('Later').id)
    expect(bodyOf('Waiting')).toContain(keeper)
  })

  it('keeps the address of a file link that leads nowhere', async () => {
    put('Lost.md', '[see here](places/Missing.md)')
    await load()
    expect(bodyOf('Lost')).toContain('see here (places/Missing.md)')
  })
})
