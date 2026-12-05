import { WriterError } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { ProjectService } from './projectService'
import { TaskService } from './taskService'

let db: Db
let dispose: () => void
let projects: ProjectService
let tasks: TaskService
let project: string
let clock: number

const now = () => new Date(Date.UTC(2026, 11, 5, 10, 0, clock++))

const texts = (id = project) => tasks.list(id).map((task) => task.text)

const refusal = (action: () => unknown) => {
  try {
    action()
  } catch (error) {
    return (error as WriterError).code
  }
  return 'ok'
}

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  clock = 0
  projects = new ProjectService(db)
  tasks = new TaskService(db, { now })
  project = projects.create({ title: 'Story', blueprintId: 'blank' }).id
})

afterEach(() => dispose())

describe('adding a to-do', () => {
  it('stores the trimmed text as open', () => {
    const added = tasks.add(project, '  Check the tides ')
    expect(added).toEqual({
      id: expect.any(String),
      projectId: project,
      text: 'Check the tides',
      done: false,
      createdAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-05T10:00:00.000Z'
    })
    expect(tasks.list(project)).toEqual([added])
  })

  it('takes 1 to 500 characters, counted as written', () => {
    expect(tasks.add(project, '\u{1f30a}'.repeat(500)).text).toHaveLength(1000)
    for (const text of ['', '   ', 'a'.repeat(501), 'a\u0000b', 7, null, undefined]) {
      expect(refusal(() => tasks.add(project, text))).toBe('validation')
    }
    expect(tasks.list(project)).toHaveLength(1)
  })

  it('needs a real novel', () => {
    expect(refusal(() => tasks.add('nowhere', 'x'))).toBe('not_found')
    expect(refusal(() => tasks.list('nowhere'))).toBe('not_found')
  })

  it.each(NON_STRING_IDS)('refuses %s as an id', (_name, make) => {
    const id = make(project) as string
    expect(refusal(() => tasks.add(id, 'x'))).toBe('not_found')
    expect(refusal(() => tasks.update(id, { done: true }))).toBe('not_found')
    expect(refusal(() => tasks.remove(id))).toBe('not_found')
  })

  it('keeps nothing when the insert fails', () => {
    failInsertsInto(db, 'tasks')
    expect(() => tasks.add(project, 'x')).toThrow('forced failure')
    expect(tasks.list(project)).toEqual([])
  })
})

describe('the list', () => {
  it('shows open to-dos first, then done ones, each oldest first', () => {
    const [first, second] = ['one', 'two', 'three', 'four'].map((text) => tasks.add(project, text))
    tasks.update(second.id, { done: true })
    tasks.update(first.id, { done: true })
    expect(texts()).toEqual(['three', 'four', 'one', 'two'])
    tasks.update(first.id, { done: false })
    expect(texts()).toEqual(['one', 'three', 'four', 'two'])
  })

  it('belongs to one novel and goes with it', () => {
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    tasks.add(project, 'mine')
    tasks.add(other, 'theirs')
    expect(texts()).toEqual(['mine'])
    projects.delete(project)
    expect(db.all('SELECT text FROM tasks')).toEqual([{ text: 'theirs' }])
  })
})

describe('changing a to-do', () => {
  it('changes the text or the tick and leaves the other', () => {
    const { id } = tasks.add(project, 'one')
    expect(tasks.update(id, { done: true })).toMatchObject({ text: 'one', done: true })
    expect(tasks.update(id, { text: ' two ' })).toMatchObject({
      text: 'two',
      done: true,
      updatedAt: '2026-12-05T10:00:02.000Z'
    })
  })

  it.each<[string, unknown]>([
    ['nothing', null],
    ['a list', []],
    ['an unknown field', { title: 'x' }],
    ['an empty text', { text: ' ' }],
    ['a long text', { text: 'a'.repeat(501) }],
    ['a tick that is not yes or no', { done: 1 }]
  ])('refuses %s and keeps what was there', (_name, patch) => {
    const added = tasks.add(project, 'one')
    expect(refusal(() => tasks.update(added.id, patch))).toBe('validation')
    expect(tasks.list(project)).toEqual([added])
  })

  it('removes it, and reports one that is gone', () => {
    const { id } = tasks.add(project, 'one')
    tasks.remove(id)
    expect(tasks.list(project)).toEqual([])
    expect(refusal(() => tasks.remove(id))).toBe('not_found')
    expect(refusal(() => tasks.update(id, { done: true }))).toBe('not_found')
  })
})
