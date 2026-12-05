import { WriterError } from '@shared/ipc'
import type { DocNode } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'
import { SprintService } from './sprintService'

let db: Db
let dispose: () => void
let projects: ProjectService
let manuscript: ManuscriptService
let sprints: SprintService
let failed: ReturnType<typeof vi.fn<(error: unknown) => void>>
let project: string
let chapter: string
let clock: number

const START = Date.UTC(2026, 11, 5, 10, 0, 0)
const now = () => new Date(clock)
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString()
const pass = (seconds: number) => {
  clock = START + seconds * 1000
}

const body = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

const refusal = (action: () => unknown) => {
  try {
    action()
  } catch (error) {
    return (error as WriterError).code
  }
  return 'ok'
}

const chapterIn = (owner: string) =>
  manuscript.create(owner, { typeKey: 'chapter', parentId: null, title: 'One' }).id

const write = (text: string, id = chapter) => manuscript.saveBody(id, body(text))

const start = (minutes = 1, targetWords = 0) => sprints.start(project, { minutes, targetWords })

const stored = () =>
  db.all('SELECT words, seen_at AS seenAt, ended_at AS endedAt FROM sprints ORDER BY seq')

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  clock = START
  failed = vi.fn()
  projects = new ProjectService(db)
  sprints = new SprintService(db, { now })
  manuscript = new ManuscriptService(db, { now, onSprintFailure: failed })
  project = projects.create({ title: 'Story', blueprintId: 'blank' }).id
  chapter = chapterIn(project)
})

afterEach(() => dispose())

describe('starting a sprint', () => {
  it('opens one with its length and target', () => {
    expect(sprints.current()).toBeNull()
    const sprint = start(15, 500)
    expect(sprint).toEqual({
      id: expect.any(String),
      projectId: project,
      startedAt: at(0),
      seconds: 900,
      targetWords: 500,
      words: 0,
      endedAt: null
    })
    expect(sprints.current()).toEqual(sprint)
    expect(stored()).toEqual([{ words: 0, seenAt: at(0), endedAt: null }])
  })

  it('is refused while another is open, also for another novel', () => {
    start()
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    expect(refusal(() => sprints.start(other, { minutes: 5, targetWords: 0 }))).toBe('validation')
    expect(refusal(() => start())).toBe('validation')
    expect(stored()).toHaveLength(1)
  })

  it('takes 1 to 180 whole minutes and a target of 0 to 100000 words', () => {
    const junk: unknown[] = [
      undefined,
      null,
      [],
      {},
      { minutes: 0, targetWords: 0 },
      { minutes: 181, targetWords: 0 },
      { minutes: 1.5, targetWords: 0 },
      { minutes: '5', targetWords: 0 },
      { minutes: Number.NaN, targetWords: 0 },
      { minutes: 5 },
      { minutes: 5, targetWords: -1 },
      { minutes: 5, targetWords: 100_001 },
      { minutes: 5, targetWords: 2.5 }
    ]
    for (const plan of junk) expect(refusal(() => sprints.start(project, plan))).toBe('validation')
    expect(stored()).toEqual([])
    expect(start(180, 100_000)).toMatchObject({ seconds: 10_800, targetWords: 100_000 })
  })

  it.each(NON_STRING_IDS)('does not know %s as a novel or a sprint', (_name, id) => {
    const sprint = start()
    expect(refusal(() => sprints.start(id(project) as string, { minutes: 1, targetWords: 0 }))).toBe(
      'not_found'
    )
    expect(refusal(() => sprints.list(id(project) as string))).toBe('not_found')
    expect(refusal(() => sprints.finish(id(sprint.id) as string))).toBe('not_found')
  })

  it('leaves nothing behind when it cannot be stored', () => {
    failInsertsInto(db, 'sprints')
    expect(() => start()).toThrow('forced failure')
    expect(sprints.current()).toBeNull()
  })
})

describe('words written during a sprint', () => {
  it('adds what each typed save gains and says the total', () => {
    write('before the sprint')
    start()
    pass(10)
    expect(write('before the sprint two more').sprintWords).toBe(2)
    pass(20)
    expect(write('short').sprintWords).toBe(2)
    pass(30)
    expect(write('short again now').sprintWords).toBe(4)
    expect(stored()).toEqual([{ words: 4, seenAt: at(30), endedAt: null }])
  })

  it('counts the free writing page but not text the writer did not type', () => {
    start()
    const page = manuscript.freePage(project).id
    expect(write('a loose thought', page).sprintWords).toBe(3)
    manuscript.makeChapter(project, 'Moved')
    expect(manuscript.replaceBody(chapter, body('restored from long ago')).sprintWords).toBeNull()
    expect(sprints.current()).toMatchObject({ words: 3 })
  })

  it('ignores another novel', () => {
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    start()
    pass(5)
    expect(write('elsewhere entirely', chapterIn(other)).sprintWords).toBeNull()
    expect(stored()).toEqual([{ words: 0, seenAt: at(0), endedAt: null }])
  })

  it('still counts a save up to 10 seconds after the time is up, and none later', () => {
    start(1)
    pass(70)
    expect(write('just in time').sprintWords).toBe(3)
    clock += 1
    expect(write('just in time but not this').sprintWords).toBeNull()
    expect(stored()).toEqual([{ words: 3, seenAt: at(70), endedAt: null }])
  })

  it('counts nothing once finished', () => {
    const sprint = start()
    sprints.finish(sprint.id)
    expect(write('too late').sprintWords).toBeNull()
    expect(sprints.list(project)).toMatchObject([{ words: 0 }])
  })

  it('never blocks or loses a save when the sprint cannot be updated', () => {
    start()
    db.exec(
      "CREATE TRIGGER stuck BEFORE UPDATE ON sprints BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
    )
    expect(write('precious words')).toMatchObject({ wordCount: 2, gained: 2, sprintWords: null })
    expect(manuscript.get(chapter).body).toEqual(body('precious words'))
    expect(db.all('SELECT words FROM writing_days')).toEqual([{ words: 2 }])
    expect(failed).toHaveBeenCalledTimes(1)
  })

  it('is not counted when the save itself fails', () => {
    start()
    failInsertsInto(db, 'writing_days')
    expect(() => write('lost words')).toThrow('forced failure')
    expect(stored()).toEqual([{ words: 0, seenAt: at(0), endedAt: null }])
  })

  it('goes back with the save when the transaction is lost', () => {
    start()
    db.exec(
      "CREATE TRIGGER lost BEFORE UPDATE ON sprints BEGIN SELECT RAISE(ROLLBACK, 'all gone'); END"
    )
    expect(() => write('precious words')).toThrow()
    expect(manuscript.get(chapter).body).toBeNull()
  })
})

describe('finishing a sprint', () => {
  it('ends it now, once', () => {
    const sprint = start()
    pass(20)
    const ended = sprints.finish(sprint.id)
    expect(ended).toMatchObject({ id: sprint.id, endedAt: at(20) })
    expect(sprints.current()).toBeNull()
    pass(40)
    expect(sprints.finish(sprint.id)).toEqual(ended)
  })

  it('never ends it after its time', () => {
    const sprint = start(1)
    pass(3600)
    expect(sprints.finish(sprint.id).endedAt).toBe(at(60))
  })

  it('does not know a sprint that is not there', () => {
    expect(refusal(() => sprints.finish('nothing'))).toBe('not_found')
  })

  it('lists the last 10 finished of a novel, newest first', () => {
    for (let index = 0; index < 12; index += 1) {
      pass(index * 100)
      sprints.finish(start().id)
    }
    pass(5000)
    start()
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    expect(sprints.list(other)).toEqual([])
    expect(sprints.list(project).map((sprint) => sprint.startedAt)).toEqual(
      Array.from({ length: 10 }, (_, index) => at((11 - index) * 100))
    )
  })

  it('goes with its novel', () => {
    start()
    projects.delete(project)
    expect(sprints.current()).toBeNull()
  })
})

describe('closing the app', () => {
  it('ends the open sprint now', () => {
    start(1)
    pass(25)
    sprints.close()
    expect(stored()).toEqual([{ words: 0, seenAt: at(0), endedAt: at(25) }])
  })

  it('ends it at its deadline when the time is already up', () => {
    start(1)
    pass(600)
    sprints.close()
    expect(stored()).toMatchObject([{ endedAt: at(60) }])
  })

  it('has nothing to do without an open sprint', () => {
    sprints.finish(start().id)
    pass(900)
    sprints.close()
    sprints.recover()
    expect(stored()).toMatchObject([{ endedAt: at(0) }])
  })
})

describe('after a crash', () => {
  it('ends the open sprint when it was last seen', () => {
    start(15)
    pass(30)
    write('seen here')
    pass(86_400)
    sprints.recover()
    expect(stored()).toEqual([{ words: 2, seenAt: at(30), endedAt: at(30) }])
  })

  it('never ends it after its time, also when it was seen in the grace seconds', () => {
    start(1)
    pass(68)
    write('just after')
    pass(86_400)
    sprints.recover()
    expect(stored()).toEqual([{ words: 2, seenAt: at(68), endedAt: at(60) }])
  })
})
