import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { SettingsRepo } from '../repos/settingsRepo'
import { BibleService } from './bibleService'
import { IdeaBoardService } from './ideaBoardService'
import { IdeasService } from './ideasService'
import { ManuscriptService } from './manuscriptService'
import { NotesService } from './notesService'
import { ProjectService } from './projectService'

const FIRST = '11111111-1111-4111-8111-111111111111'
const SECOND = '22222222-2222-4222-8222-222222222222'

let folder: string
let db: Db
let board: IdeaBoardService
let ideas: IdeasService
let manuscript: ManuscriptService
let bible: BibleService
let notes: NotesService
let project: string

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-board-'))
  db = openDatabase(join(folder, 'writer.db'))
  await runMigrations(db, MIGRATIONS)
  manuscript = new ManuscriptService(db)
  bible = new BibleService(db)
  notes = new NotesService(db)
  ideas = new IdeasService(db)
  board = new IdeaBoardService(db, { manuscript, bible, notes })
  const projects = new ProjectService(db, { settings: new SettingsRepo(db) })
  project = projects.create({ title: 'One', blueprintId: 'novel' }).id
  ideas.keep(FIRST, project, 'A lighthouse\nthat counts ships')
  ideas.keep(SECOND, project, 'A second thought')
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('IdeaBoardService', () => {
  it('shows the ideas of the novel and keeps positions, colours, groups and links', () => {
    expect(board.get(project).cards.map((card) => [card.id, card.x])).toEqual([
      [FIRST, null],
      [SECOND, null]
    ])
    board.place(FIRST, { x: 40.4, y: -5, colour: 'blue', group: ' Sea ' })
    board.link(SECOND, FIRST, true)
    ideas.keep(FIRST, project, 'A lighthouse, edited')
    expect(board.get(project)).toMatchObject({
      cards: [{ x: 40, y: 0, colour: 'blue', group: 'Sea' }, {}],
      links: [[FIRST, SECOND]]
    })
    ideas.keep(SECOND, project, '')
    expect(board.get(project).links).toEqual([])
  })

  it('turns an idea into a chapter that keeps the text and the link', () => {
    const made = board.turn(FIRST, 'chapter', null).cards[0].became!
    expect(made.kind).toBe('chapter')
    expect(manuscript.get(made.id)).toMatchObject({ title: 'A lighthouse', wordCount: 5 })
    expect(() => board.turn(FIRST, 'scene', null)).toThrow(ValidationError)
    manuscript.delete(made.id)
    expect(board.get(project).cards[0].became).toBeNull()
  })

  it('turns ideas into a scene card, a profile or a note on a profile', () => {
    const scene = board.turn(FIRST, 'scene', null).cards[0].became!
    expect(manuscript.get(scene.id).synopsis).toBe('A lighthouse\nthat counts ships')
    const character = board.turn(SECOND, 'character', null).cards[1].became!
    expect(notes.list(character.id).map((note) => note.title)).toEqual(['A second thought'])
    ideas.keep(SECOND, project, '')
    ideas.keep(SECOND, project, 'Again')
    const noted = board.turn(SECOND, 'note', character.id).cards.at(-1)!.became!
    expect(noted.id).toBe(character.id)
    expect(notes.list(character.id)).toHaveLength(2)
  })
})
