import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase } from '../db/testDatabase'
import { NotFoundError } from './errors'
import { IdeasService } from './ideasService'
import { ProjectService } from './projectService'

const FIRST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const SECOND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

let dispose: () => void
let time: Date
let projects: ProjectService
let ideas: IdeasService
let novel: string

beforeEach(async () => {
  const database = await createTestDatabase()
  dispose = database.dispose
  time = new Date('2026-03-10T09:00:00.000Z')
  const now = () => time
  projects = new ProjectService(database.db, { now })
  ideas = new IdeasService(database.db, { now })
  novel = projects.create({ title: 'Story', blueprintId: 'novel' }).id
})

afterEach(() => dispose())

const later = () => {
  time = new Date(time.getTime() + 60_000)
}

describe('the inbox', () => {
  it('starts empty', () => {
    expect(ideas.list()).toEqual([])
  })

  it('keeps an idea exactly as typed, for a novel or for none', () => {
    ideas.keep(FIRST, null, '  A lighthouse\nthat lies  ')
    later()
    ideas.keep(SECOND, novel, 'فكرة')
    expect(ideas.list()).toEqual([
      expect.objectContaining({ id: SECOND, projectId: novel, text: 'فكرة' }),
      expect.objectContaining({ id: FIRST, projectId: null, text: '  A lighthouse\nthat lies  ' })
    ])
  })

  it('rewrites and moves an idea without losing when it was captured', () => {
    const made = ideas.keep(FIRST, null, 'A')!
    later()
    ideas.keep(FIRST, novel, 'A better one')
    expect(ideas.list()).toEqual([
      {
        id: FIRST,
        projectId: novel,
        text: 'A better one',
        createdAt: made.createdAt,
        updatedAt: time.toISOString()
      }
    ])
  })

  it.each(['', '  \n '])('removes an idea left blank (%j)', (blank) => {
    ideas.keep(FIRST, null, 'A')
    expect(ideas.keep(FIRST, null, blank)).toBeNull()
    expect(ideas.keep(SECOND, null, blank)).toBeNull()
    expect(ideas.list()).toEqual([])
  })

  it('removes the ideas of a deleted novel only', () => {
    ideas.keep(FIRST, null, 'A')
    ideas.keep(SECOND, novel, 'B')
    projects.delete(novel)
    expect(ideas.list().map((idea) => idea.id)).toEqual([FIRST])
  })

  it.each<[string, unknown, unknown, unknown]>([
    ['a made-up id', 'one', null, 'A'],
    ['an id that is not text', 4, null, 'A'],
    ['text that is not text', FIRST, null, 4],
    ['text that is too long', FIRST, null, 'a'.repeat(10_001)],
    ['a null character', FIRST, null, 'a\u0000b'],
    ['a novel that is not text', FIRST, 4, 'A']
  ])('refuses %s', (_name, id, project, text) => {
    expect(() => ideas.keep(id, project, text)).toThrow()
    expect(ideas.list()).toEqual([])
  })

  it('refuses an unknown novel', () => {
    expect(() => ideas.keep(FIRST, SECOND, 'A')).toThrow(NotFoundError)
  })
})
