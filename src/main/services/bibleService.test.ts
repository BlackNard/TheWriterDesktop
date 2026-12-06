import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { BibleService } from './bibleService'
import { ConnectionsService } from './connectionsService'
import { ManuscriptService } from './manuscriptService'
import { NotesService } from './notesService'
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

describe('profiles', () => {
  it('starts with empty fields and answers in the language of the novel', () => {
    const id = add('character', 'Mara')
    expect(bible.get(id)).toMatchObject({ id, title: 'Mara', direction: 'ltr', fields: {}, answers: {} })
  })

  it('keeps the fields and answers that were filled in and ignores nothing else', () => {
    const id = add('character', 'Mara')
    const saved = bible.update(id, {
      fields: { role: 'Lighthouse keeper', background: 'Grew up on the coast' },
      answers: { fear: 'Fire' }
    })
    expect(saved.fields).toEqual({ role: 'Lighthouse keeper', background: 'Grew up on the coast' })
    expect(saved.answers).toEqual({ fear: 'Fire' })
    expect(bible.get(id)).toEqual(saved)
    const again = bible.update(id, { fields: { role: 'Captain' } })
    expect(again.fields).toEqual({ role: 'Captain' })
    expect(again.answers).toEqual({ fear: 'Fire' })
  })

  it('drops fields that were emptied', () => {
    const id = add('term', 'Tidewalker')
    bible.update(id, { fields: { definition: 'One who walks the tide' } })
    expect(bible.update(id, { fields: { definition: '  ' } }).fields).toEqual({})
  })

  it('changes the writing direction', () => {
    const id = add('character', 'Mara')
    expect(bible.update(id, { direction: 'rtl' }).direction).toBe('rtl')
    expect(() => bible.update(id, { direction: 'up' })).toThrow(failing('validation'))
  })

  it('finds a profile by what was written in it', () => {
    const id = add('location', 'Harbour')
    bible.update(id, { fields: { atmosphere: 'Salt and diesel' }, answers: { sounds: 'Gulls' } })
    expect(bible.search(project, 'diesel')).toEqual([id])
    expect(bible.search(project, 'gulls')).toEqual([id])
    bible.update(id, { fields: { atmosphere: '' }, answers: {} })
    expect(bible.search(project, 'diesel')).toEqual([])
  })

  it('refuses fields and answers a kind does not have', () => {
    const term = add('term', 'Tidewalker')
    const character = add('character', 'Mara')
    expect(() => bible.update(term, { answers: { fear: 'x' } })).toThrow(failing('validation'))
    expect(() => bible.update(character, { fields: { definition: 'x' } })).toThrow(failing('validation'))
    expect(() => bible.update(character, { answers: { sounds: 'x' } })).toThrow(failing('validation'))
    expect(() => bible.update(character, { extra: 1 })).toThrow(failing('validation'))
  })

  it('refuses values that are not text, hold a null character or are too long', () => {
    const id = add('character', 'Mara')
    expect(() => bible.update(id, { fields: { role: 7 } })).toThrow(failing('validation'))
    expect(() => bible.update(id, { fields: { role: 'a\u0000b' } })).toThrow(failing('validation'))
    expect(() => bible.update(id, { fields: { role: 'x'.repeat(201) } })).toThrow(failing('validation'))
    expect(() => bible.update(id, { fields: { background: 'x'.repeat(5001) } })).toThrow(failing('validation'))
    expect(() => bible.update(id, { answers: { fear: 'x'.repeat(5001) } })).toThrow(failing('validation'))
    expect(() => bible.update(id, { fields: [] })).toThrow(failing('validation'))
    expect(() => bible.update(id, null)).toThrow(failing('validation'))
    expect(bible.get(id).fields).toEqual({})
  })

  it('refuses unknown ids and ids that are not text', () => {
    expect(() => bible.get('missing')).toThrow(failing('not_found'))
    expect(() => bible.update('missing', {})).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) {
      expect(() => bible.get(make('x') as string)).toThrow(failing('not_found'))
      expect(() => bible.update(make('x') as string, {})).toThrow(failing('not_found'))
    }
  })

  it('keeps a failed save from changing anything', () => {
    const id = add('character', 'Mara')
    db.exec(
      "CREATE TRIGGER fail_update BEFORE UPDATE ON items WHEN new.attributes <> old.attributes BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
    )
    expect(() => bible.update(id, { fields: { role: 'Captain' } })).toThrow()
    expect(bible.get(id).fields).toEqual({})
  })
})

describe('appearances', () => {
  function chapter(title: string, text: string): string {
    const manuscript = new ManuscriptService(db)
    const id = manuscript.create(project, { typeKey: 'chapter', parentId: null, title }).id
    manuscript.saveBody(id, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
    })
    return id
  }

  it('lists the chapters that name the character in manuscript order', () => {
    const mara = add('character', 'Mara')
    const first = chapter('One', 'Mara walked to the pier.')
    chapter('Two', 'Nobody came.')
    const third = chapter('Three', 'Later, MARA sailed.')
    expect(bible.appearances(mara)).toEqual([
      { id: first, title: 'One', typeKey: 'chapter', position: 1 },
      { id: third, title: 'Three', typeKey: 'chapter', position: 2 }
    ])
  })

  it('also finds other names and ignores parts of longer words', () => {
    const mara = add('character', 'Mara')
    bible.update(mara, { fields: { aliases: 'the Captain; Skipper' } })
    const one = chapter('One', 'Skipper shouted.')
    chapter('Two', 'The Marathon began.')
    expect(bible.appearances(mara).map((found) => found.id)).toEqual([one])
  })

  it('finds a chapter by its title and Arabic names with prefixes', () => {
    const marit = add('character', 'ماريت')
    const one = chapter('الفصل', 'ذهبت لماريت صباحا')
    chapter('آخر', 'لا أحد')
    expect(bible.appearances(marit).map((found) => found.id)).toEqual([one])
  })

  it('finds nothing when no chapter mentions the profile, and refuses unknown ids', () => {
    const mara = add('character', 'Mara')
    expect(bible.appearances(mara)).toEqual([])
    expect(() => bible.appearances('missing')).toThrow(failing('not_found'))
  })

  it('does not look at other novels', () => {
    const mara = add('character', 'Mara')
    const manuscript = new ManuscriptService(db)
    const id = manuscript.create(other, { typeKey: 'chapter', parentId: null, title: 'X' }).id
    manuscript.saveBody(id, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mara' }] }]
    })
    expect(bible.appearances(mara)).toEqual([])
  })
})

describe('search with many chapters', () => {
  it('still finds a profile when more than the result cap of chapters match', () => {
    const mara = add('character', 'Mara')
    const manuscript = new ManuscriptService(db)
    for (let index = 0; index < 230; index += 1) {
      const id = manuscript.create(project, { typeKey: 'chapter', parentId: null, title: `Mara ${index}` }).id
      manuscript.saveBody(id, {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mara Mara Mara Mara' }] }]
      })
    }
    expect(bible.search(project, 'mara')).toEqual([mara])
  })
})

describe('graph', () => {
  it('returns the typed relationships between profiles of the novel only', () => {
    const mara = add('character', 'Mara')
    const jonas = add('character', 'Jonas')
    const foreign = add('character', 'Lena', null, other)
    const connections = new ConnectionsService(db)
    connections.link(mara, jonas, 'sister of')
    const manuscript = new ManuscriptService(db)
    const chapterId = manuscript.create(project, { typeKey: 'chapter', parentId: null, title: 'One' }).id
    connections.link(mara, chapterId, 'seen in')
    expect(bible.graph(project).relations).toEqual([
      { sourceId: mara, targetId: jonas, kind: 'relation', label: 'sister of' }
    ])
    expect(bible.graph(other).relations).toEqual([])
    expect(foreign).toBeTruthy()
  })

  it('turns links inside notes into links between their owner profiles, once each', () => {
    const mara = add('character', 'Mara')
    const harbour = add('location', 'Harbour')
    const notes = new NotesService(db)
    const folder = notes.create(mara, { typeKey: 'folder', folderId: null, title: 'F' }).id
    const note = notes.create(mara, { typeKey: 'note', folderId: folder, title: 'N' }).id
    const body = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: harbour, label: 'Harbour' } }] }
      ]
    }
    notes.saveBody(note, body)
    const second = notes.create(mara, { typeKey: 'note', folderId: null, title: 'M' }).id
    notes.saveBody(second, body)
    const selfNote = notes.create(mara, { typeKey: 'note', folderId: null, title: 'S' }).id
    notes.saveBody(selfNote, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: mara, label: 'Mara' } }] }]
    })
    expect(bible.graph(project).mentions).toEqual([
      { sourceId: mara, targetId: harbour, kind: 'mention', label: '' }
    ])
  })

  it('refuses unknown novels', () => {
    expect(() => bible.graph('missing')).toThrow(failing('not_found'))
  })
})
