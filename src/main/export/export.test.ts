import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bookToHtml, chapterToMarkdown, fileNameFrom, type Book } from '@shared/exportDoc'
import type { DocNode } from '@shared/types'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { SettingsRepo } from '../repos/settingsRepo'
import { BibleService } from '../services/bibleService'
import { IdeaBoardService } from '../services/ideaBoardService'
import { IdeasService } from '../services/ideasService'
import { LibraryService } from '../services/libraryService'
import { ManuscriptService } from '../services/manuscriptService'
import { NotesService } from '../services/notesService'
import { PlotService } from '../services/plotService'
import { ProjectService } from '../services/projectService'
import { bookToDocx } from './docx'
import { ExportService, type FileChoices } from './exportService'

const body: DocNode = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'The <sea> & the ' },
        { type: 'text', text: 'boat', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' map', marks: [{ type: 'link', attrs: { href: 'https://a.test' } }] }
      ]
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'rope' }] }]
        }
      ]
    }
  ]
}

const book: Book = {
  title: 'Tides & <Salt>',
  author: 'Sara',
  language: 'ar',
  cover: null,
  titlePage: true,
  chapters: [{ title: 'One', direction: 'rtl', body }]
}

describe('book formats', () => {
  it('writes escaped HTML with direction, title page and page breaks', () => {
    const html = bookToHtml(book, '')
    expect(html).toContain('<h1>Tides &amp; &lt;Salt&gt;</h1>')
    expect(html).toContain('<section dir="rtl"><h2>One</h2>')
    expect(html).toContain('The &lt;sea&gt; &amp; the <strong>boat</strong>')
    expect(html).toContain('break-before: page')
  })

  it('writes Markdown that keeps formatting, links and direction', () => {
    expect(chapterToMarkdown(book.chapters[0])).toBe(
      '<div dir="rtl">\n\n# One\n\nThe \\<sea\\> & the **boat** [map](https://a.test)\n\n- rope\n\n</div>\n'
    )
  })

  it('writes a Word document that is a zip with the text, direction and links', () => {
    const file = bookToDocx(book)
    expect(file.subarray(0, 2).toString()).toBe('PK')
    const text = file.toString('utf8')
    expect(text).toContain('<w:bidi/>')
    expect(text).toContain('<w:b/>')
    expect(text).toContain('Target="https://a.test"')
    expect(text).toContain('word/document.xml')
  })

  it('makes safe file names', () => {
    expect(fileNameFrom('a/b: c?. ')).toBe('a b c')
    expect(fileNameFrom('CON')).toBe('novel')
  })
})

describe('ExportService', () => {
  let folder: string
  let db: Db
  let files: FileChoices
  let manuscript: ManuscriptService
  let library: LibraryService
  let exports: ExportService
  let project: string
  let chapter: string

  beforeEach(async () => {
    folder = mkdtempSync(join(tmpdir(), 'thewriter-export-'))
    db = openDatabase(join(folder, 'writer.db'))
    await runMigrations(db, MIGRATIONS)
    manuscript = new ManuscriptService(db)
    library = new LibraryService(db)
    project = new ProjectService(db, { settings: new SettingsRepo(db) }).create({
      title: 'Tides',
      blueprintId: 'novel'
    }).id
    chapter = manuscript.create(project, { typeKey: 'chapter', parentId: null, title: 'One' }).id
    manuscript.saveBody(chapter, body)
    files = {
      saveAs: vi.fn(async (name: string) => join(folder, name)),
      folder: vi.fn(async () => folder),
      open: vi.fn(async () => join(folder, 'Tides.twnovel')),
      printPdf: vi.fn(async () => Buffer.from('%PDF'))
    }
    exports = new ExportService(db, { manuscript, library }, files)
  })

  afterEach(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })

  it('saves PDF, Word and a Markdown folder without overwriting a folder', async () => {
    for (const format of ['pdf', 'docx', 'markdown', 'markdown']) {
      await expect(exports.book(project, { format, chapterId: null })).resolves.toEqual({
        saved: true
      })
    }
    expect(readFileSync(join(folder, 'Tides.pdf'), 'utf8')).toBe('%PDF')
    expect(readdirSync(join(folder, 'Tides'))).toEqual(['01 - One.md'])
    expect(readdirSync(join(folder, 'Tides (2)'))).toEqual(['01 - One.md'])
  })

  it('saves nothing when the dialog is cancelled and refuses an empty novel', async () => {
    vi.mocked(files.saveAs).mockResolvedValue(null)
    await expect(exports.book(project, { format: 'pdf', chapterId: chapter })).resolves.toEqual({
      saved: false
    })
    manuscript.delete(chapter)
    await expect(exports.book(project, { format: 'pdf', chapterId: null })).rejects.toThrow(
      ValidationError
    )
  })

  it('imports a saved novel as a new one with everything linked to its own items', async () => {
    const bible = new BibleService(db)
    const notes = new NotesService(db)
    const ideas = new IdeasService(db)
    const board = new IdeaBoardService(db, { manuscript, bible, notes })
    const plot = new PlotService(db)
    const scene = manuscript.create(project, { typeKey: 'scene', parentId: null, title: 'S' }).id
    ideas.keep('11111111-1111-4111-8111-111111111111', project, 'Lighthouse')
    ideas.keep('22222222-2222-4222-8222-222222222222', project, 'Storm')
    board.link(
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      true
    )
    board.turn('11111111-1111-4111-8111-111111111111', 'character', null)
    const thread = plot.add(project, 'thread', ['Love']).threads[0].id
    plot.assign(thread, scene, true)
    plot.arrange(project, [scene])
    await exports.save(project)

    const copy = (await exports.load()).projectId!
    expect(copy).not.toBe(project)
    const [first] = manuscript.list(copy)
    expect(first.id).not.toBe(chapter)
    expect(manuscript.get(first.id).body).toEqual(body)
    const copied = plot.get(copy)
    const copiedScene = manuscript.list(copy).find((item) => item.typeKey === 'scene')!.id
    expect(copied.threads[0].itemIds).toEqual([copiedScene])
    expect(copied.story.map((place) => place.itemId)).toEqual([copiedScene])
    expect(board.get(copy).links).toHaveLength(1)
    const made = board.get(copy).cards.find((card) => card.became)!.became!
    expect(bible.list(copy).map((entry) => entry.id)).toEqual([made.id])
    expect(plot.get(project).threads[0].itemIds).toEqual([scene])

    await exports.load()
    expect(db.all('SELECT id FROM projects')).toHaveLength(3)
  })

  it('keeps the page size through a saved novel file, and defaults old files to A4', async () => {
    library.update(project, { pageSize: 'letter' })
    await exports.save(project)
    const file = join(folder, 'Tides.twnovel')
    const copy = (await exports.load()).projectId!
    expect(db.get('SELECT page_size AS pageSize FROM projects WHERE id = ?', copy)).toEqual({
      pageSize: 'letter'
    })
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    delete parsed.tables.projects[0].page_size
    writeFileSync(file, JSON.stringify(parsed))
    const older = (await exports.load()).projectId!
    expect(db.get('SELECT page_size AS pageSize FROM projects WHERE id = ?', older)).toEqual({
      pageSize: 'a4'
    })
    parsed.tables.projects[0].page_size = 'a5'
    writeFileSync(file, JSON.stringify(parsed))
    await expect(exports.load()).rejects.toThrow(ValidationError)
  })

  it('imports a novel whose last chapter is gone and whose idea moved away', async () => {
    const ideas = new IdeasService(db)
    const board = new IdeaBoardService(db, {
      manuscript,
      bible: new BibleService(db),
      notes: new NotesService(db)
    })
    const first = '11111111-1111-4111-8111-111111111111'
    const second = '22222222-2222-4222-8222-222222222222'
    ideas.keep(first, project, 'Lighthouse')
    ideas.keep(second, project, 'Storm')
    board.link(first, second, true)
    ideas.keep(second, null, 'Storm')
    expect(db.all('SELECT * FROM idea_links')).toEqual([])
    db.run('UPDATE projects SET last_chapter_id = ?', second)
    await exports.save(project)
    await expect(exports.load()).resolves.toMatchObject({ projectId: expect.any(String) })
  })

  it('refuses a language that would reach the print page as markup', async () => {
    const path = join(folder, 'Tides.twnovel')
    await exports.save(project)
    const file = JSON.parse(readFileSync(path, 'utf8'))
    file.tables.projects[0].language = 'en"><img src="x">'
    writeFileSync(path, JSON.stringify(file))
    await expect(exports.load()).rejects.toThrow(ValidationError)
  })

  it('refuses files that are not novels or point outside themselves', async () => {
    const path = join(folder, 'Tides.twnovel')
    writeFileSync(path, 'not json')
    await expect(exports.load()).rejects.toThrow(ValidationError)
    await exports.save(project)
    const file = JSON.parse(readFileSync(path, 'utf8'))
    file.tables.tasks = [
      { id: 't', project_id: 'someone-else', text: 'x', done: 0, created_at: 'a', updated_at: 'a' }
    ]
    writeFileSync(path, JSON.stringify(file))
    await expect(exports.load()).rejects.toThrow(ValidationError)
    expect(db.all('SELECT id FROM projects')).toHaveLength(1)
  })
})
