import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { BibleService } from './bibleService'
import { ConnectionsService } from './connectionsService'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'

let db: Db
let dispose: () => void
let bible: BibleService
let project: string
let other: string
let clock: number

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  clock = 0
  const now = () => new Date(Date.UTC(2026, 11, 6, 12, 0, clock++))
  const projects = new ProjectService(db, { now })
  bible = new BibleService(db, { now })
  project = projects.create({ title: 'Book', blueprintId: 'novel' }).id
  other = projects.create({ title: 'Other', blueprintId: 'novel' }).id
})

afterEach(() => dispose())

const failing = (code: 'validation' | 'not_found') => expect.objectContaining({ code })

function add(
  typeKey: 'character' | 'location' | 'term',
  title: string,
  parentId: string | null = null,
  owner = project
): string {
  return bible.create(owner, { typeKey, parentId, title }).id
}

describe('creating', () => {
  it('returns the new profile and every entry of the novel', () => {
    const result = bible.create(project, { typeKey: 'character', parentId: null, title: '  Mara  ' })
    expect(result.entries).toEqual([
      {
        id: result.id,
        projectId: project,
        typeKey: 'character',
        parentId: null,
        position: 0,
        title: 'Mara',
        tags: [],
        updatedAt: expect.any(String)
      }
    ])
  })

  it('lists characters, places and terms of one novel only', () => {
    add('character', 'Mara')
    add('location', 'Harbour')
    add('term', 'Tidewalker')
    add('character', 'Stranger', null, other)
    expect(bible.list(project).map((entry) => entry.title)).toEqual(['Mara', 'Harbour', 'Tidewalker'])
    expect(bible.list(other).map((entry) => entry.title)).toEqual(['Stranger'])
  })

  it('numbers siblings without gaps', () => {
    add('character', 'A')
    add('character', 'B')
    expect(bible.list(project).map((entry) => entry.position)).toEqual([0, 1])
  })

  it('keeps regions inside a place and nothing else inside anything', () => {
    const coast = add('location', 'Coast')
    const bay = add('location', 'Bay', coast)
    expect(bible.list(project).find((entry) => entry.id === bay)?.parentId).toBe(coast)
    const character = add('character', 'Mara')
    expect(() => add('location', 'Cove', bay)).toThrow(failing('validation'))
    expect(() => add('location', 'Cove', character)).toThrow(failing('validation'))
    expect(() => add('character', 'Kid', coast)).toThrow(failing('validation'))
    expect(() => add('term', 'Word', coast)).toThrow(failing('validation'))
  })

  it('refuses a parent from another novel or one that does not exist', () => {
    const foreign = add('location', 'Elsewhere', null, other)
    expect(() => add('location', 'Here', foreign)).toThrow(failing('validation'))
    expect(() => add('location', 'Here', 'missing')).toThrow(failing('not_found'))
  })

  it('refuses unknown novels, kinds and bad titles', () => {
    expect(() => bible.create('missing', { typeKey: 'term', parentId: null, title: 'x' })).toThrow(
      failing('not_found')
    )
    expect(() => bible.create(project, { typeKey: 'event', parentId: null, title: 'x' })).toThrow(
      failing('validation')
    )
    expect(() => bible.create(project, { typeKey: 'term', parentId: null, title: '   ' })).toThrow(
      failing('validation')
    )
    expect(() => bible.create(project, { typeKey: 'term', parentId: null, title: 'a\u0000b' })).toThrow(
      failing('validation')
    )
    expect(() => bible.create(project, null)).toThrow(failing('validation'))
    expect(() => bible.create(project, { typeKey: 'term', parentId: 3, title: 'x' })).toThrow(
      failing('validation')
    )
    expect(bible.list(project)).toEqual([])
  })

  it('creates nothing when saving fails', () => {
    failInsertsInto(db, 'items')
    expect(() => add('character', 'Mara')).toThrow()
    expect(bible.list(project)).toEqual([])
  })
})

describe('renaming', () => {
  it('changes the title and the search', () => {
    const id = add('character', 'Mara')
    expect(bible.rename(id, ' Marit ')).toMatchObject({ id, title: 'Marit' })
    expect(bible.search(project, 'marit')).toEqual([id])
    expect(bible.search(project, 'mara')).toEqual([])
  })

  it('refuses a bad title, an unknown id and anything that is not a profile', () => {
    const id = add('character', 'Mara')
    expect(() => bible.rename(id, '')).toThrow(failing('validation'))
    expect(() => bible.rename('missing', 'x')).toThrow(failing('not_found'))
    const manuscript = new ManuscriptService(db)
    const chapter = manuscript.create(project, { typeKey: 'chapter', parentId: null, title: 'One' }).id
    expect(() => bible.rename(chapter, 'x')).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) expect(() => bible.rename(make(id) as string, 'x')).toThrow(failing('not_found'))
  })
})

describe('moving a place', () => {
  it('moves a place into a region slot and back out', () => {
    const coast = add('location', 'Coast')
    const bay = add('location', 'Bay')
    expect(bible.move(bay, coast).find((entry) => entry.id === bay)?.parentId).toBe(coast)
    expect(bible.move(bay, null).find((entry) => entry.id === bay)?.parentId).toBeNull()
  })

  it('refuses to nest a place that holds regions or to make a place its own region', () => {
    const coast = add('location', 'Coast')
    const bay = add('location', 'Bay', coast)
    const inland = add('location', 'Inland')
    expect(() => bible.move(coast, inland)).toThrow(failing('validation'))
    expect(() => bible.move(inland, bay)).toThrow(failing('validation'))
    expect(() => bible.move(coast, coast)).toThrow(failing('validation'))
    expect(() => bible.move(add('character', 'Mara'), coast)).toThrow(failing('validation'))
  })
})

describe('deleting', () => {
  it('removes a profile with its tags and links', () => {
    const connections = new ConnectionsService(db)
    const mara = add('character', 'Mara')
    const kai = add('character', 'Kai')
    connections.setTags(mara, ['hero'])
    connections.link(mara, kai, 'sister of')
    expect(bible.delete(mara).map((entry) => entry.id)).toEqual([kai])
    expect(connections.links(kai)).toEqual([])
    expect(db.all('SELECT * FROM item_tags')).toEqual([])
  })

  it('lifts the regions of a deleted place to the top', () => {
    const coast = add('location', 'Coast')
    add('location', 'Bay', coast)
    add('location', 'Cliff', coast)
    add('character', 'Mara')
    const entries = bible.delete(coast)
    expect(entries.map((entry) => `${entry.title}@${entry.position}:${entry.parentId}`)).toEqual([
      'Mara@0:null',
      'Bay@1:null',
      'Cliff@2:null'
    ])
  })

  it('refuses unknown ids', () => {
    expect(() => bible.delete('missing')).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) expect(() => bible.delete(make('x') as string)).toThrow(failing('not_found'))
  })

  it('leaves a novel intact when another novel is deleted', () => {
    add('character', 'Mara')
    add('character', 'Stranger', null, other)
    db.run('DELETE FROM projects WHERE id = ?', other)
    expect(bible.list(project)).toHaveLength(1)
  })
})

describe('searching', () => {
  it('finds profiles by the start of a word in their name or tags', () => {
    const mara = add('character', 'Mara Lindqvist')
    const harbour = add('location', 'Old Harbour')
    new ConnectionsService(db).setTags(harbour, ['docks'])
    expect(bible.search(project, 'lind')).toEqual([mara])
    expect(bible.search(project, 'harb')).toEqual([harbour])
    expect(bible.search(project, 'dock')).toEqual([harbour])
    expect(bible.search(project, 'zzz')).toEqual([])
    expect(bible.search(project, '   ')).toEqual([])
  })

  it('finds Arabic names without vowel marks and ignores other novels and chapters', () => {
    const id = add('character', 'مَرْيَم')
    add('character', 'مريم', null, other)
    new ManuscriptService(db).create(project, { typeKey: 'chapter', parentId: null, title: 'مريم' })
    expect(bible.search(project, 'مريم')).toEqual([id])
  })

  it('refuses a search that is not text or is far too long', () => {
    expect(() => bible.search(project, 4)).toThrow(failing('validation'))
    expect(() => bible.search(project, 'x'.repeat(1000))).toThrow(failing('validation'))
    expect(() => bible.search('missing', 'x')).toThrow(failing('not_found'))
  })
})
