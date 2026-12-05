import type { DocNode } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase } from '../db/testDatabase'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'

let dispose: () => void
let manuscript: ManuscriptService
let project: string

const paragraph = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content })
const text = (value: string): DocNode => ({ type: 'text', text: value })
const doc = (...lines: string[]): DocNode => ({
  type: 'doc',
  content: lines.map((line) => paragraph(text(line)))
})

const add = (title: string, body?: DocNode, typeKey: 'chapter' | 'scene' = 'chapter') => {
  const { id } = manuscript.create(project, { typeKey, parentId: null, title })
  if (body) manuscript.saveBody(id, body)
  return id
}

const search = (query: unknown) => manuscript.search(project, query)

beforeEach(async () => {
  const database = await createTestDatabase()
  dispose = database.dispose
  const projects = new ProjectService(database.db)
  manuscript = new ManuscriptService(database.db)
  project = projects.create({ title: 'Story', blueprintId: 'blank' }).id
})

afterEach(() => dispose())

describe('searching the manuscript', () => {
  it('lists the chapters with a hit in reading order, with their numbers', () => {
    const first = add('Arrival', doc('The harbour slept.'))
    add('Quiet', doc('Nothing here'))
    const third = add('Harbour lights', doc('Dark'))
    manuscript.move(third, null, 0)
    expect(search('harbour')).toEqual([
      { chapterId: third, number: 1, title: 'Harbour lights', inTitle: true, matches: [], count: 0 },
      {
        chapterId: first,
        number: 2,
        title: 'Arrival',
        inTitle: false,
        matches: [{ occurrence: 0, before: 'The ', match: 'harbour', after: ' slept.' }],
        count: 1
      }
    ])
  })

  it('numbers the occurrences line by line, across blocks and hard breaks', () => {
    add('One', {
      type: 'doc',
      content: [
        paragraph(text('sea and sea'), { type: 'hardBreak' }, text('the se'), text('a')),
        { type: 'blockquote', content: [paragraph(text('Sea'))] }
      ]
    })
    const [hit] = search('sea')
    expect(hit.count).toBe(4)
    expect(hit.matches.map((match) => [match.occurrence, match.before, match.match, match.after])).toEqual([
      [0, '', 'sea', ' and sea'],
      [1, 'sea and ', 'sea', ''],
      [2, 'the ', 'sea', ''],
      [3, '', 'Sea', '']
    ])
  })

  it('finds Arabic with marks, hamza and the article, and keeps the original in the snippet', () => {
    add('\u0627\u0644\u0641\u0635\u0644', doc('\u0641\u064a \u0627\u0644\u0628\u064e\u064a\u0652\u062a\u0650 \u0623\u062d\u0645\u062f'))
    expect(search('\u0628\u064a\u062a')[0].matches[0].match).toBe('\u0628\u064e\u064a\u0652\u062a\u0650')
    expect(search('\u0627\u062d\u0645\u062f')[0].count).toBe(1)
  })

  it('shortens a long line around the match at word edges', () => {
    add('One', doc(`${'alpha '.repeat(30)}needle${' omega'.repeat(30)}`))
    const [{ before, after }] = search('needle')[0].matches
    expect(before).toBe(`\u2026${'alpha '.repeat(6)}`)
    expect(after).toBe(`${' omega'.repeat(6)}\u2026`)
  })

  it('shows at most 20 snippets a chapter and 200 in all, and still counts every match', () => {
    for (let index = 1; index <= 12; index += 1) add(`Chapter ${index}`, doc('x '.repeat(25)))
    const hits = search('x')
    expect(hits.map((hit) => hit.count)).toEqual(Array(12).fill(25))
    expect(hits.map((hit) => hit.matches.length)).toEqual([...Array(10).fill(20), 0, 0])
  })

  it('looks only in the chapters of this novel', () => {
    add('Loose scene', undefined, 'scene')
    const free = manuscript.freePage(project)
    manuscript.saveBody(free.id, doc('loose words'))
    expect(search('loose')).toEqual([])
  })

  it('finds nothing for a blank query', () => {
    add('One', doc('words'))
    expect(search('')).toEqual([])
    expect(search('  ')).toEqual([])
  })

  it('takes a query of up to 200 characters from a real novel', () => {
    expect(search('a'.repeat(200))).toEqual([])
    for (const query of ['a'.repeat(201), 7, null, undefined, ['a']]) {
      expect(() => search(query)).toThrow('search')
    }
    expect(() => manuscript.search('nowhere', 'a')).toThrow('Unknown project')
  })
})
