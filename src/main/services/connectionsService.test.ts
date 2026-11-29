import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase } from '../db/testDatabase'
import { ItemsRepo } from '../repos/itemsRepo'
import { ConnectionsService } from './connectionsService'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'

let dispose: () => void
let connections: ConnectionsService
let manuscript: ManuscriptService
let search: ItemsRepo
let project: string
let first: string
let second: string
let foreign: string

beforeEach(async () => {
  const database = await createTestDatabase()
  dispose = database.dispose
  const projects = new ProjectService(database.db)
  manuscript = new ManuscriptService(database.db)
  connections = new ConnectionsService(database.db)
  search = new ItemsRepo(database.db)
  project = projects.create({ title: 'Book', blueprintId: 'novel' }).id
  const other = projects.create({ title: 'Other', blueprintId: 'novel' }).id
  const add = (owner: string, title: string) =>
    manuscript.create(owner, { typeKey: 'chapter', parentId: null, title }).id
  first = add(project, 'First')
  second = add(project, 'Second')
  foreign = add(other, 'Foreign')
})

afterEach(() => dispose())

const failing = (code: 'validation' | 'not_found') => expect.objectContaining({ code })

describe('tags', () => {
  it('replaces the tags of an item and keeps the search index in step', () => {
    expect(connections.setTags(first, [' #Storm ', 'storm', 'بَحْر'])).toEqual(['Storm', 'بَحْر'])
    expect(connections.tags(first)).toEqual(['Storm', 'بَحْر'])
    expect(search.search(project, 'storm')).toEqual([first])
    expect(search.search(project, 'بحر')).toEqual([first])

    expect(connections.setTags(first, ['calm'])).toEqual(['calm'])
    expect(search.search(project, 'storm')).toEqual([])
    expect(search.search(project, 'calm')).toEqual([first])

    connections.setTags(first, [])
    expect(search.search(project, 'calm')).toEqual([])
    expect(search.search(project, 'first')).toEqual([first])
  })

  it.each<[string, unknown]>([
    ['text', 'storm'],
    ['a number in the list', [1]],
    ['an empty tag', ['#']],
    ['a null character', ['a\u0000b']],
    ['a huge tag', ['a'.repeat(51)]],
    ['too many tags', Array.from({ length: 51 }, (_, index) => `t${index}`)]
  ])('refuses %s', (_name, tags) => {
    connections.setTags(first, ['kept'])
    expect(() => connections.setTags(first, tags)).toThrow(failing('validation'))
    expect(connections.tags(first)).toEqual(['kept'])
  })

  it('refuses an unknown item', () => {
    expect(() => connections.setTags('missing', [])).toThrow(failing('not_found'))
    expect(() => connections.tags('missing')).toThrow(failing('not_found'))
  })
})

describe('links', () => {
  const relation = (label: string) => ({ sourceId: first, targetId: second, kind: 'relation', label })

  it('adds, lists from both ends and removes a relation', () => {
    connections.link(first, second, ' Mentor ')
    connections.link(first, second, 'Mentor')
    expect(connections.links(first)).toEqual([relation('Mentor')])
    expect(connections.links(second)).toEqual([relation('Mentor')])
    expect(connections.unlink(first, second, 'Mentor')).toEqual([])
  })

  it('disappears when either end is deleted', () => {
    connections.link(first, second, '')
    manuscript.delete(second)
    expect(connections.links(first)).toEqual([])
  })

  it('refuses a link to itself, across projects or to nothing', () => {
    expect(() => connections.link(first, first, '')).toThrow(failing('validation'))
    expect(() => connections.link(first, foreign, '')).toThrow(failing('validation'))
    expect(() => connections.link(first, 'missing', '')).toThrow(failing('not_found'))
    expect(() => connections.link(first, second, 'a'.repeat(101))).toThrow(failing('validation'))
    expect(() => connections.link(first, second, 7)).toThrow(failing('validation'))
    expect(() => connections.link(first, second, 'a\u0000b')).toThrow(failing('validation'))
    expect(connections.links(first)).toEqual([])
  })
})
