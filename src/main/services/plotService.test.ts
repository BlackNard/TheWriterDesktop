import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { SettingsRepo } from '../repos/settingsRepo'
import { NotFoundError } from './errors'
import { ManuscriptService } from './manuscriptService'
import { PlotService } from './plotService'
import { ProjectService } from './projectService'

let folder: string
let db: Db
let plot: PlotService
let manuscript: ManuscriptService
let projects: ProjectService
let project: string

const add = (typeKey: 'chapter' | 'scene', owner = project) =>
  manuscript.create(owner, { typeKey, parentId: null, title: typeKey }).id

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-plot-'))
  db = openDatabase(join(folder, 'writer.db'))
  await runMigrations(db, MIGRATIONS)
  plot = new PlotService(db)
  manuscript = new ManuscriptService(db)
  projects = new ProjectService(db, { settings: new SettingsRepo(db) })
  project = projects.create({ title: 'One', blueprintId: 'novel' }).id
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('PlotService', () => {
  it('adds beats and threads in order, edits, moves and removes them', () => {
    plot.add(project, 'beat', ['Setup', 'Climax'])
    plot.add(project, 'thread', ['Love'])
    const [setup, climax] = plot.get(project).beats
    plot.update(setup.id, { note: ' calm ', colour: 'red' })
    expect(plot.move(climax.id, -1).beats.map((beat) => beat.title)).toEqual(['Climax', 'Setup'])
    expect(plot.get(project).beats[1]).toMatchObject({ note: 'calm', colour: 'red' })
    expect(plot.remove(climax.id).beats).toHaveLength(1)
    expect(plot.get(project).threads.map((thread) => thread.title)).toEqual(['Love'])
  })

  it('links chapters and scenes to beats, only scenes to threads, and forgets deleted items', () => {
    const chapter = add('chapter')
    const scene = add('scene')
    const beat = plot.add(project, 'beat', ['Setup']).beats[0].id
    const thread = plot.add(project, 'thread', ['Love']).threads[0].id
    plot.assign(beat, chapter, true)
    plot.assign(beat, chapter, true)
    plot.assign(thread, scene, true)
    expect(() => plot.assign(thread, chapter, true)).toThrow(ValidationError)
    expect(plot.get(project).beats[0].itemIds).toEqual([chapter])
    manuscript.delete(chapter)
    expect(plot.get(project).beats[0].itemIds).toEqual([])
    expect(plot.assign(thread, scene, false).threads[0].itemIds).toEqual([])
  })

  it('keeps the story order and story times apart from the reading order', () => {
    const first = add('scene')
    const second = add('scene')
    plot.arrange(project, [second, first])
    plot.moment(first, 'Spring')
    expect(plot.arrange(project, [first, second]).story).toEqual([
      { itemId: first, moment: 'Spring' },
      { itemId: second, moment: '' }
    ])
    expect(plot.arrange(project, [second]).story).toEqual([{ itemId: second, moment: '' }])
    expect(() => plot.moment(first, 'x')).toThrow(NotFoundError)
  })

  it('refuses items of another novel and bad input', () => {
    const other = projects.create({ title: 'Two', blueprintId: 'novel' }).id
    const foreign = add('scene', other)
    const beat = plot.add(project, 'beat', ['Setup']).beats[0].id
    expect(() => plot.assign(beat, foreign, true)).toThrow(NotFoundError)
    expect(() => plot.arrange(project, [foreign])).toThrow(NotFoundError)
    expect(() => plot.add(project, 'other', ['x'])).toThrow(ValidationError)
    expect(() => plot.add(project, 'beat', ['  '])).toThrow(ValidationError)
    expect(() => plot.update(beat, { colour: 'pink' })).toThrow(ValidationError)
  })
})
